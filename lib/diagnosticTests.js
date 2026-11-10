import { supabase } from "@/lib/supabase";
import { describeError } from "@/lib/errorLogging";

function emptyToNull(text) {
  const trimmed = (text || "").trim();
  return trimmed === "" ? null : trimmed;
}

// The six per-tooth fields of one row, in the form's order.
const ROW_FIELDS = ["toothNumber", "mobility", "palpation", "percussion", "hotTest", "coldTest"];

function isRowBlank(row) {
  return ROW_FIELDS.every((field) => !(row[field] || "").trim());
}

// Blank list items are dropped so the saved lists hold only what was typed.
function cleanList(items) {
  return items.map((item) => item.trim()).filter(Boolean);
}

// True when staff left the whole Diagnostic Tests step empty, so there is
// nothing worth a row in the database.
export function isDiagnosticsEmpty(data) {
  const hasRows = data.diagnosticTables.some((table) => table.rows.some((row) => !isRowBlank(row)));
  return (
    !hasRows &&
    !(data.radiographicInterpretation || "").trim() &&
    cleanList(data.tentativeDiagnosis).length === 0 &&
    cleanList(data.treatmentPlan).length === 0
  );
}

// Flattens the form's tables into result rows, numbered the way they were
// shown so the patient page can show them the same way. Blank rows are
// dropped but the numbering of the rest is kept.
function buildResultRows(diagnosticTestId, tables) {
  const rows = [];
  tables.forEach((table, tableIndex) => {
    table.rows.forEach((row, rowIndex) => {
      if (isRowBlank(row)) return;
      rows.push({
        diagnostic_test_id: diagnosticTestId,
        table_number: tableIndex + 1,
        row_number: rowIndex + 1,
        tooth_number: emptyToNull(row.toothNumber),
        mobility: emptyToNull(row.mobility),
        palpation: emptyToNull(row.palpation),
        percussion: emptyToNull(row.percussion),
        hot_test: emptyToNull(row.hotTest),
        cold_test: emptyToNull(row.coldTest),
      });
    });
  });
  return rows;
}

// Saves one Diagnostic Tests form: the header row, then its per-tooth rows.
// If the rows fail, the header is removed so a retry doesn't leave a second
// copy (same approach as createPatientWithHistory).
export async function createDiagnosticTest(patientId, data) {
  const { data: test, error: testError } = await supabase
    .from("diagnostic_tests")
    .insert({
      patient_id: patientId,
      radiographic_interpretation: emptyToNull(data.radiographicInterpretation),
      tentative_diagnosis: cleanList(data.tentativeDiagnosis),
      treatment_plan: cleanList(data.treatmentPlan),
    })
    .select("id")
    .single();

  if (testError) {
    console.error(`Could not save diagnostic tests for patient ${patientId}:`, describeError(testError));
    throw testError;
  }

  const resultRows = buildResultRows(test.id, data.diagnosticTables);
  if (resultRows.length === 0) return;

  const { error: rowsError } = await supabase.from("diagnostic_test_results").insert(resultRows);
  if (rowsError) {
    console.error(
      `Could not save the test rows for diagnostic test ${test.id}; removing the half-saved header:`,
      describeError(rowsError),
    );
    const { error: cleanupError } = await supabase.from("diagnostic_tests").delete().eq("id", test.id);
    if (cleanupError) {
      console.error(`Cleanup failed. Delete diagnostic test ${test.id} manually:`, describeError(cleanupError));
    }
    throw rowsError;
  }
}

// Every Diagnostic Tests form for a patient, newest first, each with its rows
// in table and row order.
export async function fetchDiagnosticTests(patientId) {
  const { data, error } = await supabase
    .from("diagnostic_tests")
    .select("*, diagnostic_test_results(*)")
    .eq("patient_id", patientId)
    .order("created_at", { ascending: false })
    .order("table_number", { referencedTable: "diagnostic_test_results", ascending: true })
    .order("row_number", { referencedTable: "diagnostic_test_results", ascending: true });

  if (error) {
    console.error(`Could not load diagnostic tests for patient ${patientId}:`, describeError(error));
    throw error;
  }
  return data;
}
