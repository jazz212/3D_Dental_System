import { supabase } from "@/lib/supabase";
import { translateAppointmentError } from "@/lib/appointments";
import { describeError } from "@/lib/errorLogging";
import { ageInYears } from "@/lib/age";
import { REASON_SEPARATOR } from "@/lib/bookingReasons";
import { postAsStaff, routeError } from "@/lib/staffApi";

// Set on errors we raise ourselves, so the UI can tell them apart from
// Postgres errors.
export const ALREADY_HANDLED_CODE = "REQUEST_ALREADY_HANDLED";

// Turns a confirm error into a message staff can act on.
export function translateRequestError(error) {
  if (error?.code === ALREADY_HANDLED_CODE) {
    return "Someone already handled this request. The list has been refreshed.";
  }
  return translateAppointmentError(error);
}

// Postgres's code for a RAISE EXCEPTION without its own code, as in
// AppointmentForm.js (DATABASE_CHECK_FAILED).
const BOOKING_RULE_REFUSED = "P0001";

// Public booking form. Runs as a signed-out visitor, so it goes through the
// SECURITY DEFINER function instead of inserting into the tables directly.
export async function submitAppointmentRequest(form) {
  const { error } = await supabase.rpc("submit_appointment_request", {
    p_full_name: form.fullName,
    p_email: form.email,
    p_contact_number: form.contactNumber,
    // Whole years (0 for babies); screens show the finer age from the date of birth.
    p_age: ageInYears(form.dateOfBirth),
    p_date_of_birth: form.dateOfBirth,
    p_preferred_date: form.preferredDate,
    p_preferred_time_window: form.preferredTime || null,
    // Several services go in as one comma-separated string; the database
    // function checks each one against its list.
    p_reason: form.reasons.join(REASON_SEPARATOR),
    p_notes: form.notes || null,
  });

  if (error) {
    // P0001 is a RAISE EXCEPTION from the function's own checks ("That time
    // was just taken...", a closed day, a bad field): an expected refusal
    // the form shows the visitor, so only a warning, which doesn't open the
    // Next.js dev error overlay. Anything else is unexpected.
    if (error.code === BOOKING_RULE_REFUSED) {
      console.warn("Appointment request refused by the database:", describeError(error));
    } else {
      console.error(
        "Could not submit appointment request. Check the connection and that submit_appointment_request exists:",
        describeError(error),
      );
    }
    throw error;
  }
}

// The booked or closed times between two dates ("YYYY-MM-DD", both included,
// at most 62 days apart), for the public form to grey out taken windows. The
// database function returns only the date, start and end of each booking or
// clinic closure, so signed-out visitors never see who booked or why the
// clinic is closed.
export async function fetchBookedSlots(fromDate, toDate) {
  const { data, error } = await supabase.rpc("get_booked_slots", { p_from: fromDate, p_to: toDate });
  if (error) {
    console.error(
      `Could not load booked times for ${fromDate} to ${toDate}. Check that migration 20261215120000_booking_availability.sql has been applied:`,
      describeError(error),
    );
    throw error;
  }
  return data || [];
}

// Online requests carry the requester's details on the row itself; they
// aren't linked to a patients record.
export async function fetchPendingRequests() {
  const { data, error } = await supabase
    .from("appointments")
    .select(
      "id, requester_full_name, requester_email, requester_contact_number, requester_age, requester_date_of_birth, preferred_date, preferred_time_window, reason, notes, created_at",
    )
    .eq("status", "requested")
    .order("preferred_date", { ascending: true })
    .order("created_at", { ascending: true });

  if (error) {
    console.error(
      "Could not load pending requests. Check you're signed in and the appointments table exists:",
      describeError(error),
    );
    throw error;
  }
  return data;
}

// Enough to look one up when a patient calls; older ones stay in the database.
const DECLINED_REQUESTS_LIMIT = 30;

// Requests staff declined, latest first. Declining is the only thing that
// sets a request to 'cancelled' (cancelling a booked visit changes
// appointment_details instead), and nothing edits it afterwards, so
// updated_at is when it was declined.
export async function fetchDeclinedRequests() {
  const { data, error } = await supabase
    .from("appointments")
    .select(
      "id, requester_full_name, requester_email, requester_contact_number, preferred_date, preferred_time_window, reason, updated_at",
    )
    .eq("status", "cancelled")
    .order("updated_at", { ascending: false })
    .limit(DECLINED_REQUESTS_LIMIT);

  if (error) {
    console.error("Could not load declined requests. Check you're signed in:", describeError(error));
    throw error;
  }
  return data;
}

// SQLSTATE raised by confirm_appointment_request() when the request was no
// longer 'requested' (someone else confirmed or declined it first, or the
// caller can't see it).
const REQUEST_NOT_PENDING_SQLSTATE = "TP001";

// Books the request into appointment_details and marks it confirmed in one
// database call, so both writes succeed or fail together: an overlap or a
// request someone else already handled leaves nothing half-saved.
// Resolves to { emailSent, patientReactivated } once the booking is saved; a
// failed email never undoes the booking. patientReactivated is true when the
// request matched an archived patient, who is now active again.
export async function confirmAppointmentRequest(request, slot) {
  const { data: result, error } = await supabase.rpc("confirm_appointment_request", {
    p_request_id: request.id,
    p_appointment_date: slot.date,
    p_start_time: slot.startTime,
    p_end_time: slot.endTime,
  });

  if (error) {
    if (error.code === REQUEST_NOT_PENDING_SQLSTATE) {
      const handledError = new Error(`Request ${request.id} was no longer pending`);
      handledError.code = ALREADY_HANDLED_CODE;
      throw handledError;
    }
    // Overlap (23P01) and bad time range (23514) pass through unchanged, so
    // translateRequestError shows the same messages as before.
    console.error(`Could not confirm request ${request.id}:`, describeError(error));
    throw error;
  }

  // Sent only after the database call succeeded, so a patient is never
  // emailed about a booking that wasn't saved.
  const emailSent = await sendConfirmationEmail(request.id, result.booking_id);
  return { emailSent, patientReactivated: result.patient_reactivated };
}

// Never throws: the booking is already saved, so a failed email is only
// logged and reported back as false.
async function sendConfirmationEmail(requestId, bookingId) {
  try {
    // The API route acts as the signed-in staff member, so it needs their token.
    const { data: sessionData } = await supabase.auth.getSession();
    const accessToken = sessionData.session?.access_token;
    if (!accessToken) throw new Error("Not signed in");

    const response = await fetch("/api/send-appointment-confirmation", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ requestId, bookingId }),
    });
    if (!response.ok) {
      const result = await response.json().catch(() => null);
      throw new Error(result?.error || `Email route returned ${response.status}`);
    }
    return true;
  } catch (error) {
    console.error(
      `Appointment confirmed but the email for request ${requestId} wasn't sent. Check the server logs (Vercel, or the terminal running next dev), then contact the patient directly:`,
      describeError(error),
    );
    return false;
  }
}

// Declines a request and emails the requester, in one server call
// (app/api/decline-request). It only declines rows still 'requested', so it
// can't overwrite a request someone else already scheduled or declined, and
// only that call sends the email; a failed email never undoes the decline.
// reason: optional, put in the email only. Resolves to what happened to the
// email: "sent" | "failed" | "no_email" | "past_date".
export async function declineAppointmentRequest(requestId, reason) {
  let result;
  try {
    result = await postAsStaff("/api/decline-request", { requestId, reason: reason || null });
  } catch (error) {
    console.error(
      `Could not decline request ${requestId}. Check you're signed in and try again:`,
      describeError(error),
    );
    throw error;
  }
  if (result.status === 409) {
    const handledError = new Error(`Request ${requestId} was no longer pending`);
    handledError.code = ALREADY_HANDLED_CODE;
    throw handledError;
  }
  if (!result.ok) {
    const error = routeError(result, `Decline route returned ${result.status}`);
    console.error(`Could not decline request ${requestId}:`, describeError(error));
    throw error;
  }
  return result.data?.email ?? "failed";
}
