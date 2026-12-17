// The CSV behind Patient Records' Export button (lib/patientExport.js).
// Run with: node --test lib/patientExport.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildPatientsCsv, patientsExportFileName } from "./patientExport.js";

const PATIENT = {
  patient_id: "0003-2026",
  full_name: "Ana Peña",
  sex: "female",
  date_of_birth: "1990-05-01",
  age: 36,
  contact_number: "09171234567",
  // 17:00 UTC on the 16th is already 1 AM on the 17th at the clinic.
  created_at: "2026-12-16T17:00:00+00:00",
  archived_at: null,
};

function dataLine(patient) {
  return buildPatientsCsv([patient]).split("\r\n")[1];
}

test("starts with the UTF-8 mark and a heading line, then one line per patient", () => {
  const csv = buildPatientsCsv([PATIENT, PATIENT]);
  assert.ok(csv.startsWith('\uFEFF"Patient ID","Patient name"'));
  assert.equal(csv.trimEnd().split("\r\n").length, 3);
});

test("the patient ID and phone number are kept as typed, not turned into a date or number", () => {
  assert.ok(dataLine(PATIENT).startsWith('"=""0003-2026""","Ana Peña","Female","1990-05-01"'));
  assert.ok(dataLine(PATIENT).includes('"=""09171234567"""'));
});

test("the registered date is the clinic's calendar day", () => {
  assert.ok(dataLine(PATIENT).endsWith('"2026-12-17","Active"'));
});

test("a name with a comma or quotes stays in one column", () => {
  assert.ok(dataLine({ ...PATIENT, full_name: 'Cruz, "Jun"' }).includes('"Cruz, ""Jun"""'));
});

test("a name that looks like a formula is written as text", () => {
  for (const name of ["=HYPERLINK(1)", "+1", "-1", "@SUM(1)"]) {
    assert.ok(dataLine({ ...PATIENT, full_name: name }).includes(`"'${name}"`));
  }
});

test("missing details are empty cells; an archived patient says so", () => {
  const line = dataLine({ ...PATIENT, sex: null, contact_number: null, archived_at: "2026-12-17T00:00:00Z" });
  assert.ok(line.includes('"Ana Peña","","1990-05-01"'));
  assert.ok(line.endsWith('"","2026-12-17","Archived"'));
});

test("the file is named with the clinic's date", () => {
  assert.equal(patientsExportFileName(new Date("2026-12-16T17:00:00Z")), "patients-2026-12-17.csv");
});
