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

// Dates ("YYYY-MM-DD") on which a patient has a saved chart, newest first.
export async function fetchChartDates(patientId) {
  const { data, error } = await supabase
    .from("dental_charts")
    .select("chart_date")
    .eq("patient_id", patientId)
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
// note is the visit note of the chart found, so it belongs to savedDate,
// not necessarily to date; "" when there is none.
export async function fetchChartForDate(patientId, date) {
  const { data, error } = await supabase
    .from("dental_charts")
    .select("chart_date, notes, dental_chart_findings(id, tooth_number, class_id, condition_id)")
    .eq("patient_id", patientId)
    .lte("chart_date", date)
    .order("chart_date", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    console.error(`Could not load the chart for patient ${patientId} on ${date}:`, describeError(error));
    throw error;
  }
  if (!data) return { findings: [], savedDate: null, note: "" };

  // Same order the save function returns, so the list does not reshuffle.
  const sortedRows = [...data.dental_chart_findings].sort(
    (first, second) =>
      first.tooth_number - second.tooth_number ||
      first.class_id.localeCompare(second.class_id) ||
      first.condition_id.localeCompare(second.condition_id),
  );
  return { findings: sortedRows.map(toFinding), savedDate: data.chart_date, note: data.notes ?? "" };
}

// Adds p_correction_reason to the RPC arguments only when there is a reason.
// Leaving it out of an ordinary save keeps today's saves working against a
// database that still has the 4-argument save_tooth_findings (before the
// 20261213120000 migration is applied).
function withCorrectionReason(rpcArguments, correctionReason) {
  if (correctionReason === null) return rpcArguments;
  return { ...rpcArguments, p_correction_reason: correctionReason };
}

// Replaces one tooth's findings on the chart for `date` (the database creates
// the chart, copying the previous one, if the date is new). Returns
// { findings, treatmentSync }: the whole chart for that date, and what the
// save did to the treatment records linked to the tooth ({ created,
// updated, removed, kept_paid }, see lib/chartTreatmentSync.js).
// correctionReason: only when a dentist corrects a past date; the database
// refuses a past date without one.
export async function saveToothFindings(patientId, date, toothNumber, toothFindings, correctionReason = null) {
  const rpcArguments = {
    p_patient_id: patientId,
    p_chart_date: date,
    p_tooth_number: Number(toothNumber),
    p_findings: toothFindings.map((finding) => ({
      class_id: finding.classId,
      condition_id: finding.conditionId,
    })),
  };
  const { data, error } = await supabase.rpc(
    "save_tooth_findings",
    withCorrectionReason(rpcArguments, correctionReason),
  );

  if (error) {
    console.error(
      `Could not save tooth ${toothNumber} for patient ${patientId} on ${date}:`,
      describeError(error),
    );
    throw error;
  }
  return { findings: data.findings.map(toFinding), treatmentSync: data.treatment_sync ?? null };
}

// The treatment records made from marks on the patient's chart for `date`
// (only that date's own chart): [{ toothNumber, conditionId, amountPaid }].
// The chart uses them to ask before a change would delete one.
export async function fetchChartTreatmentLinks(patientId, date) {
  const { data, error } = await supabase
    .from("treatment_records")
    .select("chart_tooth_number, chart_condition_id, amount_paid, dental_charts!inner(chart_date)")
    .eq("patient_id", patientId)
    .eq("dental_charts.chart_date", date);

  if (error) {
    console.error(
      `Could not load the treatment records linked to the chart for patient ${patientId} on ${date}:`,
      describeError(error),
    );
    throw error;
  }
  return data.map((row) => ({
    toothNumber: row.chart_tooth_number,
    conditionId: row.chart_condition_id,
    amountPaid: row.amount_paid,
  }));
}

// Sets the visit note of the chart for `date` (blank text clears it) and
// returns { findings, note } for that date; note is "" when cleared.
// isBabyTeeth: the tooth set shown for this date, so a date that gets its
// first chart through the note copies only that set. correctionReason: same
// rule as saveToothFindings. The note and the reason are never logged:
// they can hold patient details.
export async function saveChartNote(patientId, date, note, isBabyTeeth, correctionReason = null) {
  const rpcArguments = {
    p_patient_id: patientId,
    p_chart_date: date,
    p_note: note,
    p_is_baby_teeth: isBabyTeeth,
  };
  const { data, error } = await supabase.rpc(
    "save_chart_note",
    withCorrectionReason(rpcArguments, correctionReason),
  );

  if (error) {
    console.error(`Could not save the visit note for patient ${patientId} on ${date}:`, describeError(error));
    throw error;
  }
  return { findings: data.findings.map(toFinding), note: data.note ?? "" };
}

// Every change made to the chart for `date`, newest first:
// [{ changedAt, changedByName, toothNumber, oldValue, newValue, correctionReason }].
// changedByName is null when the staff member has no profile. toothNumber
// is null for a change to the visit note. oldValue / newValue come as the
// database sends them: for a tooth, arrays of { class_id, condition_id };
// for the note, the text or null. correctionReason is set only for a
// dentist's correction of a past date.
export async function fetchChartChanges(patientId, date) {
  const { data, error } = await supabase.rpc("chart_changes", {
    p_patient_id: patientId,
    p_chart_date: date,
  });

  if (error) {
    console.error(`Could not load chart changes for patient ${patientId} on ${date}:`, describeError(error));
    throw error;
  }
  return data.map((row) => ({
    changedAt: row.changed_at,
    changedByName: row.changed_by_name,
    toothNumber: row.tooth_number,
    oldValue: row.old_value,
    newValue: row.new_value,
    correctionReason: row.correction_reason,
  }));
}
