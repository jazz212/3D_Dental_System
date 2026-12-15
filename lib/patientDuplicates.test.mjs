// The "Existing patient found" pop-up's text and the link it opens
// (lib/patientDuplicates.js). The match itself runs in the database
// (create_patient_checked) and was tested there in a rolled-back block.
// Run with: node --test lib/patientDuplicates.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  existingPatientMessage,
  existingRecordHref,
  formatBirthDate,
  matchSummary,
  SAVED_TO_EXISTING_PARAM,
  SAVED_TO_EXISTING_VALUE,
  severalPatientsMessage,
} from "./patientDuplicates.js";

const MARIA = { id: "11111111-1111-4111-8111-111111111111", full_name: "Maria Santos", date_of_birth: "1999-03-04", patient_id: "0003-2026" };
const MARIA_TWO = { ...MARIA, id: "22222222-2222-4222-8222-222222222222", patient_id: "0011-2026" };

test("birth date reads as a calendar date, not shifted by time zone", () => {
  assert.equal(formatBirthDate("1999-03-04"), "Mar 4, 1999");
  assert.equal(formatBirthDate(""), "");
});

test("one match: name, birth date and record number, and where the details go", () => {
  assert.equal(
    existingPatientMessage(MARIA),
    "A patient named Maria Santos, born Mar 4, 1999, is already on file (Rec #0003-2026). " +
      "The details you entered will be saved to the existing record.",
  );
});

test("several matches: the count, then a list line per record", () => {
  assert.equal(
    severalPatientsMessage([MARIA, MARIA_TWO]),
    "2 patients named Maria Santos, born Mar 4, 1999, are already on file. " +
      "Choose the record to save the details you entered to.",
  );
  assert.equal(matchSummary(MARIA_TWO), "Maria Santos · born Mar 4, 1999 · Rec #0011-2026");
});

test("no sex in the message: it isn't part of the match", () => {
  const text = existingPatientMessage({ ...MARIA, sex: "female" });
  assert.ok(!/female|male|sex/i.test(text));
});

test("the record link carries the flag the record page shows its notice for", () => {
  const href = existingRecordHref(MARIA.id);
  assert.equal(href, `/dashboard/patient-records/${MARIA.id}?saved=existing`);
  const url = new URL(href, "http://localhost");
  assert.equal(url.searchParams.get(SAVED_TO_EXISTING_PARAM), SAVED_TO_EXISTING_VALUE);
});
