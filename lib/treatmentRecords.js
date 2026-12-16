import { supabase } from "@/lib/supabase";
import { describeError } from "@/lib/errorLogging";

// Postgres error code raised by the table's check constraints.
const CHECK_ERROR_CODE = "23514";
// Thrown by updateTreatmentRecord when the record no longer exists (e.g.
// another staff member deleted it while the edit form was open).
const RECORD_MISSING_CODE = "treatment-record-missing";
// Our own code (trigger treatment_records_keep_chart_fields): signed-in
// staff tried to change the date, procedure or teeth of a record the 3D
// chart made.
const CHART_FIELDS_LOCKED_CODE = "TP008";

export function isRecordMissingError(error) {
  return error?.code === RECORD_MISSING_CODE;
}

// FDI numbering, the same sets the 3D chart shows: permanent teeth 11-48
// (quadrant 1-4 in the tens digit x position 1-8 in the ones digit) and
// primary (baby) teeth 51-85 (quadrant 5-8 x position 1-5).
export function isValidToothNumber(number) {
  const quadrant = Math.floor(number / 10);
  const position = number % 10;
  const isAdultTooth = quadrant >= 1 && quadrant <= 4 && position >= 1 && position <= 8;
  const isBabyTooth = quadrant >= 5 && quadrant <= 8 && position >= 1 && position <= 5;
  return Number.isInteger(number) && (isAdultTooth || isBabyTooth);
}

// "11, 12" -> { teeth: [11, 12], invalid: [] }. Empty text -> teeth: null
// (no specific tooth). Spaces, commas or semicolons separate the numbers;
// repeats are dropped and the rest sorted.
export function parseToothNumbers(text) {
  const parts = (text || "").split(/[\s,;]+/).filter(Boolean);
  if (parts.length === 0) return { teeth: null, invalid: [] };

  const invalid = parts.filter((part) => !/^\d{2}$/.test(part) || !isValidToothNumber(Number(part)));
  const teeth = [...new Set(parts.filter((part) => !invalid.includes(part)).map(Number))].sort(
    (first, second) => first - second,
  );
  return { teeth, invalid };
}

export function formatToothNumbers(teeth) {
  return teeth && teeth.length > 0 ? teeth.join(", ") : "";
}

// Money is typed as text; null when it isn't a number of pesos >= 0 with at
// most 2 decimals. At most 10 digits before the point: the column is
// numeric(12,2), and anything bigger would fail there with a generic error.
export function parsePesoAmount(text) {
  const trimmed = (text ?? "").toString().trim();
  if (!/^\d{1,10}(\.\d{1,2})?$/.test(trimmed)) return null;
  return Number(trimmed);
}

// Whole centavos, so sums don't drift (0.1 + 0.2 != 0.3 in floats).
// numeric columns can arrive as strings, so Number() first.
export function toCentavos(value) {
  return Math.round(Number(value || 0) * 100);
}

const pesoFormatter = new Intl.NumberFormat("en-PH", {
  style: "currency",
  currency: "PHP",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

// 1234.5 -> "₱1,234.50"
export function formatPeso(value) {
  return pesoFormatter.format(Number(value || 0));
}

export function translateTreatmentError(error) {
  if (isRecordMissingError(error)) {
    return "This record was deleted, so your changes weren't saved. The list has been refreshed.";
  }
  if (error?.code === CHART_FIELDS_LOCKED_CODE) {
    return "This record was made from the 3D chart, so its date, procedure and teeth can only be changed on the chart.";
  }
  if (error?.code === CHECK_ERROR_CODE) {
    return "Some values weren't accepted. Check the tooth numbers, that amounts aren't negative, and that the amount paid isn't more than the total.";
  }
  return "Treatment record wasn't saved. Check your connection and try again.";
}

// balance is computed by the database, so it's never sent.
function buildTreatmentRow(formData) {
  const dentist = formData.dentist.trim();
  return {
    procedure_date: formData.date,
    procedure: formData.procedure.trim(),
    tooth_numbers: parseToothNumbers(formData.toothNumbers).teeth,
    dentist: dentist === "" ? null : dentist,
    total_amount: parsePesoAmount(formData.totalAmount),
    amount_paid: parsePesoAmount(formData.amountPaid),
  };
}

// One patient's treatment records, latest first.
export async function fetchTreatmentRecords(patientId) {
  const { data, error } = await supabase
    .from("treatment_records")
    .select("*")
    .eq("patient_id", patientId)
    .order("procedure_date", { ascending: false })
    .order("created_at", { ascending: false });

  if (error) {
    console.error(
      `Could not load treatment records for patient ${patientId}. Check you're signed in and the table exists:`,
      describeError(error),
    );
    throw error;
  }
  return data;
}

// appointmentId links the record to the visit it was done at (set when the
// form opens from "Mark Completed"); null for records typed in on their own.
export async function createTreatmentRecord(patientId, formData, appointmentId) {
  const { error } = await supabase
    .from("treatment_records")
    .insert({
      patient_id: patientId,
      appointment_id: appointmentId || null,
      ...buildTreatmentRow(formData),
    });

  if (error) {
    console.error(`Could not save a treatment record for patient ${patientId}:`, describeError(error));
    throw error;
  }
}

// isFromChart: the record's created_from_chart. For those records only the
// dentist and the money are sent. The database refuses changes to their
// date, procedure and teeth (TP008), and the form's copy of the teeth could
// be stale: sending it would undo a tooth the chart joined while the form
// was open.
export async function updateTreatmentRecord(recordId, formData, isFromChart = false) {
  const row = buildTreatmentRow(formData);
  const changes = isFromChart
    ? { dentist: row.dentist, total_amount: row.total_amount, amount_paid: row.amount_paid }
    : row;

  // select("id") returns the updated rows: an update that matches nothing
  // isn't an error to Postgres, so an empty result is how a deleted record shows.
  const { data, error } = await supabase
    .from("treatment_records")
    .update(changes)
    .eq("id", recordId)
    .select("id");

  if (error) {
    console.error(`Could not update treatment record ${recordId}:`, describeError(error));
    throw error;
  }
  if (data.length === 0) {
    console.error(`Could not update treatment record ${recordId}: it no longer exists.`);
    const missing = new Error("Treatment record no longer exists");
    missing.code = RECORD_MISSING_CODE;
    throw missing;
  }
}

export async function deleteTreatmentRecord(recordId) {
  const { error } = await supabase
    .from("treatment_records")
    .delete()
    .eq("id", recordId);

  if (error) {
    console.error(
      `Could not delete treatment record ${recordId}. Check you're signed in:`,
      describeError(error),
    );
    throw error;
  }
}
