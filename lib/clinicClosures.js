import { supabase } from "@/lib/supabase";
import { describeError } from "@/lib/errorLogging";
import { formatTime, getClinicDateString, rangesOverlap, timeToMinutes } from "@/lib/appointmentTimes";
import { ACTIVE_APPOINTMENT_STATUSES } from "@/lib/appointmentStatuses";
import { TIME_WINDOWS } from "@/lib/availability";

// Clinic closures (table clinic_closures, migration 20261216140000): a
// dentist closes the whole clinic on one date, for the whole day or a time
// range, on top of the weekly hours. The database keeps everyone out of that
// time: check_booking_within_clinic_hours refuses staff bookings (TP009) and
// get_booked_slots shows the time as taken on the public form. Only dentists
// add or remove closures (the table's policies); all staff can see them.

// A whole day is stored as 00:00-24:00, so every closure is one time range
// and one overlap test covers both kinds. "24:00" is a valid Postgres time.
const WHOLE_DAY_START_MINUTES = 0;
const WHOLE_DAY_END_MINUTES = 24 * 60;

const CLOSURE_COLUMNS = "id, closure_date, start_time, end_time, reason";

// The same limit as the clinic_closures_reason_check constraint.
const MAX_REASON_LENGTH = 100;

// Postgres codes: a row-level security refusal (not a dentist, a past date)
// and a failed check constraint.
const PERMISSION_ERROR_CODE = "42501";
const CHECK_ERROR_CODE = "23514";

// Set on errors raised here, before anything is sent: their message is
// written for the dentist, so it's shown as it is.
const CLOSURE_INPUT_ERROR_CODE = "CLOSURE_INPUT";

// Set when a remove matched no row. The delete policy hides the row from
// anyone who isn't a dentist, so this is either that or someone else
// removed it first.
const CLOSURE_NOT_REMOVED_CODE = "CLOSURE_NOT_REMOVED";

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^\d{2}:\d{2}(:\d{2})?$/;

function isTimeOfDay(timeText) {
  return TIME_PATTERN.test(timeText || "") && timeToMinutes(timeText) <= WHOLE_DAY_END_MINUTES;
}

// null when the closure can be sent; otherwise what to tell the dentist. The
// database checks the same rules (the table's checks and its insert policy);
// checking here first gives each one its own clear message, because the
// database refuses a past date and a non-dentist with the same error.
function closureInputProblem({ date, startTime, endTime, reason }) {
  if (!DATE_PATTERN.test(date || "")) {
    return "Pick a date for the closure.";
  }
  // "YYYY-MM-DD" strings compare in date order. The clinic's own date, as
  // the database's insert policy judges it.
  if (date < getClinicDateString()) {
    return "That date has already passed. Pick today or a later date.";
  }
  if (!isTimeOfDay(startTime) || !isTimeOfDay(endTime)) {
    return "Pick a start and an end time.";
  }
  if (timeToMinutes(endTime) <= timeToMinutes(startTime)) {
    return "End time must be after start time.";
  }
  if (reason.length > MAX_REASON_LENGTH) {
    return `Keep the reason to ${MAX_REASON_LENGTH} characters or fewer.`;
  }
  return null;
}

// Closures from todayString ("YYYY-MM-DD", the clinic's date) on, by date
// then start time. Past closures are left out: they no longer block anything.
export async function fetchUpcomingClosures(todayString) {
  const { data, error } = await supabase
    .from("clinic_closures")
    .select(CLOSURE_COLUMNS)
    .gte("closure_date", todayString)
    .order("closure_date", { ascending: true })
    .order("start_time", { ascending: true });

  if (error) {
    console.error(
      `Could not load clinic closures from ${todayString}. Check you're signed in and migration 20261216140000_clinic_closures.sql has been applied:`,
      describeError(error),
    );
    throw error;
  }
  return data;
}

// Closures from startDate up to (not including) endDate, for the dashboard
// calendar, which also shows past days.
export async function fetchClosuresBetween(startDate, endDate) {
  const { data, error } = await supabase
    .from("clinic_closures")
    .select(CLOSURE_COLUMNS)
    .gte("closure_date", startDate)
    .lt("closure_date", endDate)
    .order("closure_date", { ascending: true })
    .order("start_time", { ascending: true });

  if (error) {
    console.error(`Could not load clinic closures from ${startDate} to ${endDate}:`, describeError(error));
    throw error;
  }
  return data;
}

// The first closure already on that date that overlaps the new one, or null.
async function findOverlappingClosure({ date, startTime, endTime }) {
  const { data, error } = await supabase
    .from("clinic_closures")
    .select(CLOSURE_COLUMNS)
    .eq("closure_date", date)
    .lt("start_time", endTime)
    .gt("end_time", startTime)
    .order("start_time", { ascending: true })
    .limit(1);

  if (error) {
    console.error(`Could not check for other closures on ${date}:`, describeError(error));
    throw error;
  }
  return data[0] || null;
}

// An error whose message is written for the dentist, shown as it is.
function closureInputError(message) {
  const inputError = new Error(message);
  inputError.code = CLOSURE_INPUT_ERROR_CODE;
  return inputError;
}

// Adds a closure and returns it ({ id, closure_date, start_time, end_time,
// reason }), so the screen can then show who it lands on
// (fetchBookingsDuringClosure). date: "YYYY-MM-DD". startTime / endTime:
// "HH:MM"; the whole day is "00:00" to "24:00". reason: optional text.
// Existing bookings in that time are not touched; the database only refuses
// new ones. created_by is left to the database default (the signed-in
// dentist), which the insert policy checks.
export async function addClosure({ date, startTime, endTime, reason }) {
  const trimmedReason = (reason || "").trim();
  const problem = closureInputProblem({ date, startTime, endTime, reason: trimmedReason });
  if (problem) throw closureInputError(problem);

  // Two closures over the same hours would list that time twice, and after
  // removing one the clinic would still be closed then.
  const overlapping = await findOverlappingClosure({ date, startTime, endTime });
  if (overlapping) {
    throw closureInputError(
      `There is already a closure in that time (${describeClosureTime(overlapping)}). Remove it first, or pick another time.`,
    );
  }

  const { data, error } = await supabase
    .from("clinic_closures")
    .insert({
      closure_date: date,
      start_time: startTime,
      end_time: endTime,
      // The database refuses an empty reason; no reason is saved as null.
      reason: trimmedReason || null,
    })
    .select(CLOSURE_COLUMNS)
    .single();

  if (error) {
    console.error(
      `Could not add a clinic closure on ${date} (${startTime}-${endTime}). Check you're signed in as a dentist:`,
      describeError(error),
    );
    throw error;
  }
  return data;
}

// Removes one closure. .select("id") is how a remove that matched no row is
// noticed: without it, deleting nothing still "succeeds".
export async function removeClosure(closureId) {
  const { data: removed, error } = await supabase
    .from("clinic_closures")
    .delete()
    .eq("id", closureId)
    .select("id");

  if (error) {
    console.error(`Could not remove clinic closure ${closureId}:`, describeError(error));
    throw error;
  }
  if (removed.length === 0) {
    const notRemovedError = new Error(`Clinic closure ${closureId} was not removed`);
    notRemovedError.code = CLOSURE_NOT_REMOVED_CODE;
    console.error(
      `Clinic closure ${closureId} was not removed: not signed in as a dentist, or it was already removed.`,
    );
    throw notRemovedError;
  }
}

// Visits still going to happen (requested / confirmed) on the closure's date
// whose time overlaps it, start included and end excluded, as in the
// database check.
async function fetchActiveBookingsDuringClosure(closure) {
  const { data, error } = await supabase
    .from("appointment_details")
    .select("id, patient_name, appointment_date, start_time, end_time, service, status")
    .eq("appointment_date", closure.closure_date)
    .in("status", ACTIVE_APPOINTMENT_STATUSES)
    .lt("start_time", closure.end_time)
    .gt("end_time", closure.start_time)
    .order("start_time", { ascending: true });

  if (error) {
    console.error(
      `Could not load the visits during clinic closure ${closure.id} (${closure.closure_date}):`,
      describeError(error),
    );
    throw error;
  }
  return data;
}

// A request has a time window, not an exact time. One with no window (or a
// window this app doesn't know) could mean any time that day, so it counts.
function requestOverlapsClosure(request, closure) {
  const timeWindow = TIME_WINDOWS.find((option) => option.label === request.preferred_time_window);
  if (!timeWindow) return true;
  return rangesOverlap(
    timeToMinutes(timeWindow.startTime),
    timeToMinutes(timeWindow.endTime),
    timeToMinutes(closure.start_time),
    timeToMinutes(closure.end_time),
  );
}

// Online requests still waiting for staff on the closure's date that fall in
// its time (see requestOverlapsClosure).
async function fetchPendingRequestsDuringClosure(closure) {
  const { data, error } = await supabase
    .from("appointments")
    .select("id, requester_full_name, preferred_date, preferred_time_window, reason")
    .eq("status", "requested")
    .eq("preferred_date", closure.closure_date)
    .order("created_at", { ascending: true });

  if (error) {
    console.error(
      `Could not load the requests during clinic closure ${closure.id} (${closure.closure_date}):`,
      describeError(error),
    );
    throw error;
  }
  return data.filter((request) => requestOverlapsClosure(request, closure));
}

// Who a closure lands on, so the dentist can have them contacted; nothing is
// cancelled automatically. closure: a row from fetchUpcomingClosures or
// addClosure. Returns { bookings, requests }:
//   bookings: [{ id, patient_name, appointment_date, start_time, end_time,
//               service, status }]
//   requests: [{ id, requester_full_name, preferred_date,
//               preferred_time_window, reason }]
export async function fetchBookingsDuringClosure(closure) {
  const [bookings, requests] = await Promise.all([
    fetchActiveBookingsDuringClosure(closure),
    fetchPendingRequestsDuringClosure(closure),
  ]);
  return { bookings, requests };
}

// "Whole day", or the time range as staff read it: "1:00 PM – 5:00 PM".
// formatTime would show 24:00 as "12:00 PM", so an end at the end of the
// day is written as midnight, "12:00 AM".
export function describeClosureTime(closure) {
  const startMinutes = timeToMinutes(closure.start_time);
  const endMinutes = timeToMinutes(closure.end_time);
  if (startMinutes === WHOLE_DAY_START_MINUTES && endMinutes === WHOLE_DAY_END_MINUTES) {
    return "Whole day";
  }
  const endText = endMinutes === WHOLE_DAY_END_MINUTES ? formatTime("00:00") : formatTime(closure.end_time);
  return `${formatTime(closure.start_time)} – ${endText}`;
}

// Turns an add or remove error into a message the dentist can act on.
export function translateClosureError(error) {
  if (error?.code === CLOSURE_INPUT_ERROR_CODE) {
    return error.message;
  }
  if (error?.code === CLOSURE_NOT_REMOVED_CODE) {
    return "Closure wasn't removed. Only a dentist can remove closures, or it was already removed.";
  }
  if (error?.code === PERMISSION_ERROR_CODE) {
    return "Only a dentist can add or remove closures.";
  }
  // Two checks share the code; the reason check is told apart by its name.
  if (error?.code === CHECK_ERROR_CODE) {
    if ((error.message || "").includes("clinic_closures_reason_check")) {
      return `Keep the reason to ${MAX_REASON_LENGTH} characters or fewer.`;
    }
    return "End time must be after start time.";
  }
  return "Closure wasn't saved. Check your connection and try again.";
}
