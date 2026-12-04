import { supabase } from "@/lib/supabase";
import { describeError } from "@/lib/errorLogging";

// Database rows are snake_case; the chart page uses camelCase.
function toFinding(row) {
  return {
    id: row.id,
    toothNumber: row.tooth_number,
    classId: row.class_id,
    conditionId: row.condition_id,
  };
}

// The arguments that make a save a dentist's logged correction of a past
// date. Left out entirely for an ordinary save, so the call still matches
// the database function when it only takes the first four arguments.
function correctionArguments(correctionReason) {
  return correctionReason ? { p_is_correction: true, p_reason: correctionReason } : {};
}

// Dates ("YYYY-MM-DD") on which a patient has a saved chart, newest first.
// Archived charts are left out.
export async function fetchChartDates(patientId) {
  const { data, error } = await supabase
    .from("dental_charts")
    .select("chart_date")
    .eq("patient_id", patientId)
    .is("archived_at", null)
    .order("chart_date", { ascending: false });

  if (error) {
    console.error(`Could not load chart dates for patient ${patientId}:`, describeError(error));
    throw error;
  }
  return data.map((row) => row.chart_date);
}

// The chart that applies on `date`: the patient's newest chart dated on or
// before it. A date without its own chart therefore shows the earlier chart
// (savedDate is earlier than date); savedDate is null when there is none.
// notes is the visit note of the chart found, so it belongs to savedDate.
// Archived charts are skipped.
export async function fetchChartForDate(patientId, date) {
  const { data, error } = await supabase
    .from("dental_charts")
    .select("chart_date, notes, dental_chart_findings(id, tooth_number, class_id, condition_id)")
    .eq("patient_id", patientId)
    .is("archived_at", null)
    .lte("chart_date", date)
    .order("chart_date", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    console.error(`Could not load the chart for patient ${patientId} on ${date}:`, describeError(error));
    throw error;
  }
  if (!data) return { findings: [], savedDate: null, notes: null };

  // Same order the save function returns, so the list does not reshuffle.
  const sortedRows = [...data.dental_chart_findings].sort(
    (first, second) =>
      first.tooth_number - second.tooth_number ||
      first.class_id.localeCompare(second.class_id) ||
      first.condition_id.localeCompare(second.condition_id),
  );
  return { findings: sortedRows.map(toFinding), savedDate: data.chart_date, notes: data.notes };
}

// Replaces one tooth's findings on the chart for `date` (the database creates
// the chart, copying the previous one, if the date is new) and returns the
// whole chart for that date. correctionReason: set only when a dentist is
// correcting a past date; the database refuses a past date without one.
export async function saveToothFindings(patientId, date, toothNumber, toothFindings, correctionReason = null) {
  const { data, error } = await supabase.rpc("save_tooth_findings", {
    p_patient_id: patientId,
    p_chart_date: date,
    p_tooth_number: Number(toothNumber),
    p_findings: toothFindings.map((finding) => ({
      class_id: finding.classId,
      condition_id: finding.conditionId,
    })),
    ...correctionArguments(correctionReason),
  });

  if (error) {
    console.error(
      `Could not save tooth ${toothNumber} for patient ${patientId} on ${date}:`,
      describeError(error),
    );
    throw error;
  }
  return data.findings.map(toFinding);
}

// Sets the visit note of the chart for `date` (empty text clears it) and
// returns the saved note, or null. Same rules as saveToothFindings: the
// database creates the date's chart if needed and refuses a past date
// unless correctionReason is given.
export async function saveChartNotes(patientId, date, notes, correctionReason = null) {
  const { data, error } = await supabase.rpc("save_chart_notes", {
    p_patient_id: patientId,
    p_chart_date: date,
    p_notes: notes,
    ...correctionArguments(correctionReason),
  });

  if (error) {
    console.error(`Could not save the note for patient ${patientId} on ${date}:`, describeError(error));
    throw error;
  }
  return data.notes;
}
