import { formatStoredAge } from "./age.js";
import { getClinicDateString } from "./appointmentTimes.js";

// Builds the file behind Patient Records' Export button: a CSV, which Excel,
// Google Sheets and LibreOffice all open.

const HEADERS = [
  "Patient ID",
  "Patient name",
  "Sex",
  "Birth date",
  "Age",
  "Contact number",
  "Registered",
  "Status",
];

const SEX_LABELS = { male: "Male", female: "Female" };

// Quotes around every value, so a comma or line break inside one can't split
// it into two columns. A quote inside a value is written twice (CSV's rule).
function quoted(text) {
  return `"${text.replaceAll('"', '""')}"`;
}

// Names can come from the public booking form. A spreadsheet runs a value
// starting with one of these as a formula, so an apostrophe in front keeps it
// as plain text.
function plainTextCell(value) {
  const text = value || "";
  return quoted(/^[=+\-@\t\r]/.test(text) ? `'${text}` : text);
}

// For values that look like a number or a date but aren't: Excel would turn
// "09171234567" into 9171234567 and the ID "0003-2026" into March 2026.
// Written as ="0003-2026", a spreadsheet shows it exactly as it is.
function keepAsTypedCell(value) {
  if (!value) return quoted("");
  return quoted(`="${value.replaceAll('"', '""')}"`);
}

function buildPatientLine(patient) {
  return [
    keepAsTypedCell(patient.patient_id),
    plainTextCell(patient.full_name),
    plainTextCell(SEX_LABELS[patient.sex]),
    plainTextCell(patient.date_of_birth),
    plainTextCell(formatStoredAge(patient.date_of_birth, patient.age)),
    keepAsTypedCell(patient.contact_number),
    plainTextCell(getClinicDateString(new Date(patient.created_at))),
    plainTextCell(patient.archived_at ? "Archived" : "Active"),
  ].join(",");
}

// patients: rows from fetchPatientsForExport. The mark at the start (a "BOM")
// tells Excel the file is UTF-8, so names like "Peña" aren't garbled.
export function buildPatientsCsv(patients) {
  const lines = [HEADERS.map(quoted).join(","), ...patients.map(buildPatientLine)];
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

// "patients-2026-12-17.csv", the clinic's date.
export function patientsExportFileName(today = new Date()) {
  return `patients-${getClinicDateString(today)}.csv`;
}
