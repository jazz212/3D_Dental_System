// Cancels a booked appointment, then emails the patient.
//
// POST { bookingId, reason? } with the staff member's token. The browser
// sends only the id and the optional reason; the address and the email come
// from here.
//
// The status change is the same one the dashboard made before: only from
// requested or confirmed, as the signed-in staff member (RLS and the
// guard_appointment_status trigger still apply). Only the call that really
// changes the status sends, so a double click or a retry gets 409 and sends
// nothing. The email goes out after the cancel is saved and can never undo
// it. The reason is put in the email only; it isn't stored.
//
// 200 { email: "sent" | "failed" | "no_email" | "past_date" }
// 409 { error, code: "already_changed" }  the booking wasn't requested or confirmed any more
import { describeError } from "@/lib/errorLogging";
import { getClinicDateString } from "@/lib/appointmentTimes";
import { buildCancelledAppointmentEmail, isValidReason, REASON_MAX_LENGTH } from "@/lib/patientEmails";
import { bookingUrl, sendStatusChangeEmail } from "@/lib/mailer";
import { jsonResponse, readJson, staffClientFor } from "@/lib/staffRoute";

// nodemailer needs Node's networking, not the Edge runtime.
export const runtime = "nodejs";

export async function POST(req) {
  try {
    const { supabase, response } = await staffClientFor(req);
    if (response) return response;

    const body = await readJson(req);
    const { bookingId, reason } = body ?? {};
    if (typeof bookingId !== "string" || bookingId === "") {
      return jsonResponse({ error: "Send JSON: { bookingId, reason? }." }, 400);
    }
    if (!isValidReason(reason)) {
      return jsonResponse({ error: `The reason can be at most ${REASON_MAX_LENGTH} characters.` }, 400);
    }

    const { data: cancelled, error: cancelError } = await supabase
      .from("appointment_details")
      .update({ status: "cancelled" })
      .eq("id", bookingId)
      .in("status", ["requested", "confirmed"])
      .select("patient_name, email, appointment_date, start_time, end_time");
    if (cancelError) {
      console.error(`Could not cancel appointment ${bookingId}:`, describeError(cancelError));
      // The code lets the dashboard show a database rule's own message.
      return jsonResponse({ error: cancelError.message, code: cancelError.code }, 500);
    }
    if (cancelled.length === 0) {
      return jsonResponse(
        { error: `Appointment ${bookingId} wasn't requested or confirmed any more.`, code: "already_changed" },
        409,
      );
    }

    // The cancel is saved: from here on the answer is always 200, whatever
    // happens to the email.
    const booking = cancelled[0];
    let email;
    try {
      email = await sendStatusChangeEmail({
        to: booking.email,
        date: booking.appointment_date,
        today: getClinicDateString(),
        email: buildCancelledAppointmentEmail({
          patientName: booking.patient_name,
          appointmentDate: booking.appointment_date,
          startTime: booking.start_time,
          endTime: booking.end_time,
          reason,
          bookingUrl: bookingUrl(),
        }),
        logLabel: `Cancelled appointment ${bookingId}`,
      });
    } catch (emailError) {
      console.error(`Cancelled appointment ${bookingId}, but its email couldn't be built:`, describeError(emailError));
      email = "failed";
    }

    return jsonResponse({ email }, 200);
  } catch (error) {
    console.error("cancel-appointment failed unexpectedly:", describeError(error));
    return jsonResponse({ error: "Unexpected error cancelling the appointment." }, 500);
  }
}
