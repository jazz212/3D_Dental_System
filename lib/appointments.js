import { supabase } from "@/lib/supabase";
import { timeToMinutes } from "@/lib/appointmentTimes";
import { createPatientFromBooking, escapeLikePattern } from "@/lib/patients";
import { describeError } from "@/lib/errorLogging";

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

// Turns a database error into a message staff can act on.
export function translateAppointmentError(error) {
  if (error?.code === OVERLAP_ERROR_CODE) {
    return "That time overlaps another appointment. Pick a different slot.";
  }
  if (error?.code === CHECK_ERROR_CODE) {
    return "End time must be after start time.";
  }
  return "Appointment wasn't saved. Check your connection and try again.";
}

// Every visit belongs to a patient record: that is what puts it on their
// patient page and lets treatment be recorded against it. When staff typed a
// name instead of picking a registered patient, a basic record is created
// first. (The picker shows matches while typing, which keeps duplicates rare.)
async function ensurePatientId(formData) {
  if (formData.patientId) return formData.patientId;
  return createPatientFromBooking(formData.patientName, formData.contactNumber);
}

function buildAppointmentRow(formData) {
  return {
    patient_id: formData.patientId || null,
    patient_name: formData.patientName.trim(),
    contact_number: formData.contactNumber.trim(),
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
// the next visits in date order, whatever page the table is on.
export async function fetchUpcomingVisits(todayString, limit) {
  const { data, error } = await supabase
    .from("appointment_details")
    .select("id, patient_name, contact_number, appointment_date, start_time, end_time, service, notes, status")
    .gte("appointment_date", todayString)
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

// Top-bar search by patient name, latest date first. Returns full rows so
// the details popup can open straight from a result.
export async function searchAppointments(term, limit) {
  const { data, error } = await supabase
    .from("appointment_details")
    .select("id, patient_name, contact_number, appointment_date, start_time, end_time, service, notes, status, created_at")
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

// Returns the booked spans on a date as minutes, for disabling taken slots.
// Pass the appointment being edited as excludeId so it doesn't block itself.
export async function fetchBookedRanges(date, excludeId) {
  let query = supabase
    .from("appointment_details")
    .select("id, start_time, end_time")
    .eq("appointment_date", date);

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
  return data.map((appointment) => ({
    startMinutes: timeToMinutes(appointment.start_time),
    endMinutes: timeToMinutes(appointment.end_time),
  }));
}

export async function createAppointment(formData) {
  const patientId = await ensurePatientId(formData);
  const { error } = await supabase
    .from("appointment_details")
    .insert(buildAppointmentRow({ ...formData, patientId }));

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
  const patientId = await ensurePatientId(formData);
  const { error } = await supabase
    .from("appointment_details")
    .insert({ ...buildAppointmentRow({ ...formData, patientId }), visit_type: "walk_in" });

  if (error) {
    console.error("Could not create walk-in appointment:", describeError(error));
    throw error;
  }
}

export async function updateAppointment(appointmentId, formData) {
  const { error } = await supabase
    .from("appointment_details")
    .update(buildAppointmentRow(formData))
    .eq("id", appointmentId);

  if (error) {
    console.error(`Could not update appointment ${appointmentId}:`, describeError(error));
    throw error;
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
