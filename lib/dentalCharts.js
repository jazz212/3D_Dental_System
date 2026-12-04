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
export async function fetchChartForDate(patientId, date) {
  const { data, error } = await supabase
    .from("dental_charts")
    .select("chart_date, dental_chart_findings(id, tooth_number, class_id, condition_id)")
    .eq("patient_id", patientId)
    .lte("chart_date", date)
    .order("chart_date", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    console.error(`Could not load the chart for patient ${patientId} on ${date}:`, describeError(error));
    throw error;
  }
  if (!data) return { findings: [], savedDate: null };

  // Same order the save function returns, so the list does not reshuffle.
  const sortedRows = [...data.dental_chart_findings].sort(
    (first, second) =>
      first.tooth_number - second.tooth_number ||
      first.class_id.localeCompare(second.class_id) ||
      first.condition_id.localeCompare(second.condition_id),
  );
  return { findings: sortedRows.map(toFinding), savedDate: data.chart_date };
}

// Replaces one tooth's findings on the chart for `date` (the database creates
// the chart, copying the previous one, if the date is new) and returns the
// whole chart for that date.
export async function saveToothFindings(patientId, date, toothNumber, toothFindings) {
  const { data, error } = await supabase.rpc("save_tooth_findings", {
    p_patient_id: patientId,
    p_chart_date: date,
    p_tooth_number: Number(toothNumber),
    p_findings: toothFindings.map((finding) => ({
      class_id: finding.classId,
      condition_id: finding.conditionId,
    })),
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
