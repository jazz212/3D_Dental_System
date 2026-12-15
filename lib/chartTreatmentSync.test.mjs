// The 3D chart -> treatment records sync: the procedures list, what a save
// would delete (so the chart asks first), and the notice after saving.
// Also checks the names in the database migration match the code's lists.
// Run with: node --test lib/chartTreatmentSync.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PROCEDURES, WORK_DONE_CONDITIONS, procedureForCondition } from "./procedures.js";
import { DENTISTS } from "./dentists.js";
import { recordsRemovedBySave, treatmentSyncNotice } from "./chartTreatmentSync.js";

const migration = readFileSync(
  new URL("../supabase/migrations/20261215170000_chart_treatment_sync.sql", import.meta.url),
  "utf8",
);

test("only fillings and extractions are work done", () => {
  assert.deepEqual([...WORK_DONE_CONDITIONS].sort(), ["extracted", "restoration"]);
  assert.equal(procedureForCondition("restoration"), "Filling (Pasta)");
  assert.equal(procedureForCondition("extracted"), "Tooth Extraction");
  assert.equal(procedureForCondition("caries"), null);
  assert.equal(procedureForCondition("planned_extraction"), null);
});

test("the procedures list has unique labels, one Other, and teeth for mapped ones", () => {
  const labels = PROCEDURES.map((procedure) => procedure.label);
  assert.equal(new Set(labels).size, labels.length);
  assert.equal(PROCEDURES.filter((procedure) => procedure.isOther).length, 1);
  for (const procedure of PROCEDURES.filter((p) => p.conditionId)) assert.equal(procedure.needsTooth, true);
  for (const label of ["Cleaning", "Check-up"]) {
    const procedure = PROCEDURES.find((p) => p.label === label);
    assert.equal(procedure.conditionId, null);
    assert.equal(procedure.needsTooth, false);
  }
});

test("the migration uses the same procedure labels and dentist names", () => {
  for (const conditionId of WORK_DONE_CONDITIONS) {
    assert.ok(
      migration.includes(`when '${conditionId}' then '${procedureForCondition(conditionId)}'`),
      `chart_condition_procedure maps ${conditionId}`,
    );
  }
  assert.ok(migration.includes(`array[${DENTISTS.map((name) => `'${name}'`).join(", ")}]`));
});

const filling = { classId: "class-1", conditionId: "restoration" };
const filling2 = { classId: "class-2-mesial", conditionId: "restoration" };
const caries = { classId: "class-1", conditionId: "caries" };
const extracted = { classId: "whole-tooth", conditionId: "extracted" };
const unpaidFilling = { toothNumber: 16, conditionId: "restoration", amountPaid: 0 };

test("removing a filling with an unpaid record would delete it", () => {
  assert.deepEqual(recordsRemovedBySave(16, [filling], [], [unpaidFilling]), [unpaidFilling]);
  assert.deepEqual(recordsRemovedBySave("16", [filling], [caries], [unpaidFilling]), [unpaidFilling]);
});

test("nothing is deleted when", () => {
  // a paid record is kept
  assert.deepEqual(recordsRemovedBySave(16, [filling], [], [{ ...unpaidFilling, amountPaid: "500.00" }]), []);
  // one of two filling marks is removed: the tooth still has a filling
  assert.deepEqual(recordsRemovedBySave(16, [filling, filling2], [filling], [unpaidFilling]), []);
  // the filling becomes an extraction: the record changes instead
  assert.deepEqual(recordsRemovedBySave(16, [filling], [extracted], [unpaidFilling]), []);
  // the mark has no record (copied from an earlier date)
  assert.deepEqual(recordsRemovedBySave(16, [filling], [], []), []);
  // another tooth's record
  assert.deepEqual(recordsRemovedBySave(17, [filling], [], [unpaidFilling]), []);
  // only caries removed
  assert.deepEqual(recordsRemovedBySave(16, [caries, filling], [filling], [unpaidFilling]), []);
});

test("the notice after saving", () => {
  const none = { created: [], updated: [], removed: [], kept_paid: [] };
  assert.equal(treatmentSyncNotice([]), null);
  assert.equal(treatmentSyncNotice([none, undefined]), null);
  assert.deepEqual(
    treatmentSyncNotice([{ ...none, created: [{ procedure: "Filling (Pasta)", tooth_number: 16 }] }]),
    { tone: "info", text: "Added to treatment records. Enter the price there." },
  );
  assert.deepEqual(
    treatmentSyncNotice([{ ...none, updated: [{ procedure: "Tooth Extraction", tooth_number: 16 }] }]),
    { tone: "info", text: "Treatment record changed to Tooth Extraction on tooth 16." },
  );
  assert.deepEqual(
    treatmentSyncNotice([{ ...none, removed: [{ procedure: "Filling (Pasta)", tooth_number: 26 }] }]),
    { tone: "info", text: "Treatment record removed: Filling (Pasta) on tooth 26." },
  );
  const kept = treatmentSyncNotice([
    { ...none, created: [{ procedure: "Filling (Pasta)", tooth_number: 11 }] },
    { ...none, kept_paid: [{ procedure: "Tooth Extraction", tooth_number: 16 }] },
  ]);
  assert.equal(kept.tone, "warning");
  assert.equal(
    kept.text,
    "Treatment record kept because it has a payment: Tooth Extraction on tooth 16. Check it in treatment records. Added to treatment records. Enter the price there.",
  );
});
