import { supabase } from "@/lib/supabase";
import { timeToMinutes } from "@/lib/appointmentTimes";
import { ACTIVE_APPOINTMENT_STATUSES } from "@/lib/appointmentStatuses";
import { postAsStaff, routeError } from "@/lib/staffApi";
import { escapeLikePattern, UUID_PATTERN } from "@/lib/patients";
import { describeError } from "@/lib/errorLogging";
import { isPhoneNumberFormatError, PHONE_NUMBER_HINT } from "@/lib/phoneNumber";

// Postgres error codes raised by the constraints on appointment_details.
const OVERLAP_ERROR_CODE = "23P01";
const CHECK_ERROR_CODE = "23514";

// Shared by the Add and Edit popups so both always offer the same services.
export const SERVICE_OPTIONS = [
  "Dental cleaning",
  "X-ray / Radiograph",
  "Tooth filling",
  "Tooth extraction",
  "Root canal treatment",
  "Crown placement",
  "Orthodontic adjustment",
  "Teeth whitening",
  "Consultation",
  "Fluoride treatment",
  "Dental implant",
];

// appointment_details.visit_type values -> what staff read.
export const VISIT_TYPE_LABELS = {
  booked: "Booked",
  walk_in: "Walk-in",
};

// Usual chair time per service, in whole slots (30 minutes), used to fill
// in a walk-in's end time so the desk doesn't have to guess it. Estimates
// agreed with the clinic; staff can still change the time afterwards with
// Edit. A service missing here counts as one slot.
const SLOT_MINUTES = 30;
const SERVICE_DURATION_MINUTES = {
  "Dental cleaning": 30,
  "X-ray / Radiograph": 30,
  "Tooth filling": 60,
  "Tooth extraction": 60,
  "Root canal treatment": 90,
  "Crown placement": 60,
  "Orthodontic adjustment": 30,
  "Teeth whitening": 60,
  "Consultation": 30,
  "Fluoride treatment": 30,
  "Dental implant": 90,
};

// Several services done in one visit take the sum of their times.
export function estimateDurationMinutes(services) {
  const total = services.reduce(
    (sum, service) => sum + (SERVICE_DURATION_MINUTES[service] || SLOT_MINUTES),
    0,
  );
  return Math.max(total, SLOT_MINUTES);
}

// Raised by our own database checks, with messages written for staff, so
// they're shown as they are. check_booking_within_clinic_hours: closed day
// (TP002), outside opening hours (TP003), time already passed (TP004), a
// dentist closed the clinic then (TP009, clinic_closures).
// check_outcome_after_visit_starts: No Show before the start time (TP005),
// Completed before the visit's day (TP006).
const DATABASE_RULE_ERROR_CODES = ["TP002", "TP003", "TP004", "TP005", "TP006", "TP009"];

// The staff-facing message of one of those checks, or null for any other
// error (technical text that staff shouldn't see).
export function databaseRuleMessage(error) {
  return DATABASE_RULE_ERROR_CODES.includes(error?.code) ? error.message : null;
}

// Turns a database error into a message staff can act on.
export function translateAppointmentError(error) {
  const ruleMessage = databaseRuleMessage(error);
  if (ruleMessage) {
    return ruleMessage;
  }
  // Same Postgres code (23514) as the end-after-start check below, so the
  // phone number check is told apart by its constraint name.
  if (isPhoneNumberFormatError(error)) {
    return PHONE_NUMBER_HINT;
  }
  if (error?.code === OVERLAP_ERROR_CODE) {
    return "That time overlaps another appointment. Pick a different slot.";
  }
  if (error?.code === CHECK_ERROR_CODE) {
    return "End time must be after start time.";
  }
  return "Appointment wasn't saved. Check your connection and try again.";
}

// A visit is linked to a patient only when staff pick a registered patient
// from the list. Booking never creates a patient record: someone who books
// but never comes would leave one behind. An unlinked visit gets its patient
// at intake, when staff mark it completed (Add Patient, then
// linkVisitToPatient below).
function buildAppointmentRow(formData) {
  return {
    patient_id: formData.patientId || null,
    patient_name: formData.patientName.trim(),
    contact_number: formData.contactNumber.trim(),
    // Optional, and the walk-in form doesn't ask for it (the patient types
    // it at intake). Kept on the visit so intake starts with it filled in.
    email: (formData.email || "").trim(),
    appointment_date: formData.date,
    start_time: formData.startTime,
    end_time: formData.endTime,
    service: formData.service,
    notes: formData.notes.trim(),
  };
}

// Pass a status ("confirmed", ...) to show only that status; null shows all.
// Pass a visitType ("booked" or "walk_in") to show only that kind; null shows both.
// timeframe: "upcoming" = today onwards, soonest first; "past" = before
// today, latest first; "all" = every date, latest first.
export async function fetchAppointmentsPage(pageNumber, pageSize, status, timeframe, todayString, visitType) {
  const from = (pageNumber - 1) * pageSize;
  const to = from + pageSize - 1;

  let query = supabase
    .from("appointment_details")
    .select("*", { count: "exact" });

  if (status) {
    query = query.eq("status", status);
  }
  if (visitType) {
    query = query.eq("visit_type", visitType);
  }
  if (timeframe === "upcoming") {
    query = query.gte("appointment_date", todayString);
  }
  if (timeframe === "past") {
    query = query.lt("appointment_date", todayString);
  }

  // id last so rows with the same date and time keep a fixed order across pages.
  const ascending = timeframe === "upcoming";
  const { data, error, count } = await query
    .order("appointment_date", { ascending })
    .order("start_time", { ascending })
    .order("id", { ascending: true })
    .range(from, to);

  if (error) {
    console.error(
      `Could not load appointments page ${pageNumber} (status: ${status || "all"}, ${timeframe}). Check you're signed in and the table exists:`,
      describeError(error),
    );
    throw error;
  }
  return { appointments: data, total: count || 0 };
}

// Its own query (not the table's current page) so the panel always shows
// the next visits in date order, whatever page the table is on. Only visits
// still going to happen: cancelled, no-show and completed ones are left out.
export async function fetchUpcomingVisits(todayString, limit) {
  const { data, error } = await supabase
    .from("appointment_details")
    .select("id, patient_name, contact_number, email, appointment_date, start_time, end_time, service, notes, status")
    .gte("appointment_date", todayString)
    .in("status", ACTIVE_APPOINTMENT_STATUSES)
    .order("appointment_date", { ascending: true })
    .order("start_time", { ascending: true })
    .limit(limit);

  if (error) {
    console.error(
      "Could not load upcoming visits. Check you're signed in:",
      describeError(error),
    );
    throw error;
  }
  return data;
}

// For the dashboard calendar: every visit from startDate up to (not
// including) endDate, as "YYYY-MM-DD" strings. Cancelled visits are left out
// because the calendar shows who is coming, and a cancelled slot is free.
// Returns full rows so the details popup can open straight from a click.
export async function fetchAppointmentsBetween(startDate, endDate) {
  const { data, error } = await supabase
    .from("appointment_details")
    .select("*")
    .gte("appointment_date", startDate)
    .lt("appointment_date", endDate)
    .neq("status", "cancelled")
    .order("appointment_date", { ascending: true })
    .order("start_time", { ascending: true });

  if (error) {
    console.error(
      `Could not load the calendar's appointments from ${startDate} to ${endDate}. Check you're signed in:`,
      describeError(error),
    );
    throw error;
  }
  return data;
}

// Top-bar search by patient name, latest date first. Returns full rows so
// the details popup can open straight from a result.
export async function searchAppointments(term, limit) {
  const { data, error } = await supabase
    .from("appointment_details")
    .select("id, patient_name, contact_number, email, appointment_date, start_time, end_time, service, notes, status, created_at")
    .ilike("patient_name", `%${escapeLikePattern(term)}%`)
    .order("appointment_date", { ascending: false })
    .order("start_time", { ascending: false })
    .limit(limit);

  if (error) {
    console.error("Could not search appointments. Check you're signed in:", describeError(error));
    throw error;
  }
  return data;
}

// Returns the booked or closed spans on a date as minutes, for disabling
// taken slots. Pass the appointment being edited as excludeId so it doesn't
// block itself.
export async function fetchBookedRanges(date, excludeId) {
  let query = supabase
    .from("appointment_details")
    .select("id, start_time, end_time")
    .eq("appointment_date", date)
    // The statuses that still hold a time slot, the same as the database's
    // no-overlap rule, so the forms and the database agree on which times are free.
    .in("status", ACTIVE_APPOINTMENT_STATUSES);

  if (excludeId) {
    query = query.neq("id", excludeId);
  }

  const { data, error } = await query;

  if (error) {
    console.error(
      `Could not load booked times for ${date}; slots will look free but the database still blocks overlaps:`,
      describeError(error),
    );
    throw error;
  }

  // A dentist's closure (clinic_closures) blocks its time like a booking; the
  // database refuses a booking inside one (check_booking_within_clinic_hours).
  // A whole day is stored as 00:00-24:00, and "24:00:00" counts as 1440 minutes.
  const { data: closures, error: closuresError } = await supabase
    .from("clinic_closures")
    .select("start_time, end_time")
    .eq("closure_date", date);

  if (closuresError) {
    console.error(
      `Could not load clinic closures for ${date}; slots will look free but the database still blocks closed times:`,
      describeError(closuresError),
    );
    throw closuresError;
  }

  return [...data, ...closures].map((takenSpan) => ({
    startMinutes: timeToMinutes(takenSpan.start_time),
    endMinutes: timeToMinutes(takenSpan.end_time),
  }));
}

export async function createAppointment(formData) {
  const { error } = await supabase
    .from("appointment_details")
    .insert(buildAppointmentRow(formData));

  if (error) {
    console.error("Could not create appointment:", describeError(error));
    throw error;
  }
}

// A walk-in is a booking made at the desk for right now. visit_type is set
// only here (never in buildAppointmentRow) so editing a visit later can't
// turn a walk-in back into a booking. The row keeps the default status,
// confirmed: the patient is already here, so the slot is taken.
export async function createWalkInAppointment(formData) {
  const { error } = await supabase
    .from("appointment_details")
    .insert({ ...buildAppointmentRow(formData), visit_type: "walk_in" });

  if (error) {
    console.error("Could not create walk-in appointment:", describeError(error));
    throw error;
  }
}

export async function updateAppointment(appointmentId, formData) {
  const row = buildAppointmentRow(formData);
  // Typing in the name box (even to fix a typo) clears the picked patient.
  // Saving null would silently take the visit off that patient's page, so
  // with no patient picked the visit keeps the patient it already has.
  // Picking someone else from the list still moves it to them.
  if (!formData.patientId) {
    delete row.patient_id;
  }
  const { error } = await supabase
    .from("appointment_details")
    .update(row)
    .eq("id", appointmentId);

  if (error) {
    console.error(`Could not update appointment ${appointmentId}:`, describeError(error));
    throw error;
  }
}

// One visit, for registering its patient at intake (Add Patient opened from
// Mark Completed or Register patient). The whole row, because the treatment form that follows
// intake reads the visit's date, service and name. Returns null when no
// visit has this id.
export async function fetchVisitForIntake(visitId) {
  // A mistyped link isn't a valid uuid; the database would reject it with an
  // error, but to staff it simply means "no such visit".
  if (!UUID_PATTERN.test(visitId)) return null;
  const { data, error } = await supabase
    .from("appointment_details")
    .select("*")
    .eq("id", visitId)
    .maybeSingle();

  if (error) {
    console.error(`Could not load visit ${visitId} for intake:`, describeError(error));
    throw error;
  }
  return data;
}

// Set when a visit already had a patient by the time intake tried to link it
// (for example another staff member registered the same visit first).
export const VISIT_ALREADY_LINKED_CODE = "VISIT_ALREADY_LINKED";

// Puts an unlinked visit on the newly registered patient's record. Only
// changes a visit that still has no patient, so it can never move a visit
// away from someone else.
export async function linkVisitToPatient(visitId, patientId) {
  const { data: updated, error } = await supabase
    .from("appointment_details")
    .update({ patient_id: patientId })
    .eq("id", visitId)
    .is("patient_id", null)
    .select("id");

  if (error) {
    console.error(`Could not link visit ${visitId} to patient ${patientId}:`, describeError(error));
    throw error;
  }
  if (updated.length === 0) {
    const linkedError = new Error(`Visit ${visitId} already has a patient`);
    linkedError.code = VISIT_ALREADY_LINKED_CODE;
    throw linkedError;
  }
}

// Every booking linked to one patient, newest first, for their patient page.
export async function fetchPatientAppointments(patientId) {
  const { data, error } = await supabase
    .from("appointment_details")
    .select("*")
    .eq("patient_id", patientId)
    .order("appointment_date", { ascending: false })
    .order("start_time", { ascending: false });

  if (error) {
    console.error(`Could not load appointments for patient ${patientId}:`, describeError(error));
    throw error;
  }
  return data;
}

// Set on errors we raise ourselves when the row's status changed before
// ours was applied, so the UI can tell it apart from Postgres errors.
export const STATUS_ALREADY_CHANGED_CODE = "STATUS_ALREADY_CHANGED";

// Which statuses each quick action may start from. Mirrors the
// guard_appointment_status trigger, which rejects any other change.
export const STATUS_ACTION_FROM = {
  completed: ["confirmed"],
  no_show: ["confirmed"],
  cancelled: ["requested", "confirmed"],
};

// Only updates the row if it's still in an allowed status, so it can't
// overwrite a change someone else just made.
export async function changeAppointmentStatus(appointmentId, newStatus) {
  const { data: updated, error } = await supabase
    .from("appointment_details")
    .update({ status: newStatus })
    .eq("id", appointmentId)
    .in("status", STATUS_ACTION_FROM[newStatus])
    .select("id");

  if (error) {
    console.error(
      `Could not set appointment ${appointmentId} to ${newStatus}. Check you're signed in:`,
      describeError(error),
    );
    throw error;
  }
  if (updated.length === 0) {
    const changedError = new Error(`Appointment ${appointmentId} status had already changed`);
    changedError.code = STATUS_ALREADY_CHANGED_CODE;
    throw changedError;
  }
}

// Cancels a booking and emails the patient, in one server call
// (app/api/cancel-appointment): the email goes out only if this call is the
// one that cancelled it, and a failed email never undoes the cancel.
// reason: optional, put in the email only. Resolves to what happened to the
// email: "sent" | "failed" | "no_email" | "past_date". Throws like
// changeAppointmentStatus when the cancel itself didn't happen.
export async function cancelAppointment(appointmentId, reason) {
  let result;
  try {
    result = await postAsStaff("/api/cancel-appointment", { bookingId: appointmentId, reason: reason || null });
  } catch (error) {
    console.error(`Could not cancel appointment ${appointmentId}. Check you're signed in and online:`, describeError(error));
    throw error;
  }
  if (result.status === 409) {
    const changedError = new Error(`Appointment ${appointmentId} status had already changed`);
    changedError.code = STATUS_ALREADY_CHANGED_CODE;
    throw changedError;
  }
  if (!result.ok) {
    const error = routeError(result, `Cancel route returned ${result.status}`);
    console.error(`Could not cancel appointment ${appointmentId}:`, describeError(error));
    throw error;
  }
  return result.data?.email ?? "failed";
}

export async function deleteAppointment(appointmentId) {
  const { error } = await supabase
    .from("appointment_details")
    .delete()
    .eq("id", appointmentId);

  if (error) {
    console.error(
      `Could not delete appointment ${appointmentId}. Check you're signed in:`,
      describeError(error),
    );
    throw error;
  }
}
