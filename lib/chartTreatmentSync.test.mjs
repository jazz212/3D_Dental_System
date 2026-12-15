// The 3D chart -> treatment records sync: the procedures list, the notice
// after saving, and the question before deleting a record left without
// marked teeth. The grouping itself runs in the database and is tested
// there (rolled-back test).
// Also checks the names in the database migration match the code's lists.
// Run with: node --test lib/chartTreatmentSync.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PROCEDURES, WORK_DONE_CONDITIONS, procedureForCondition } from "./procedures.js";
import { DENTISTS } from "./dentists.js";
import {
  deleteOutcomeNotice,
  deleteQuestion,
  recordsToConfirmDeleting,
  treatmentSyncNotice,
} from "./chartTreatmentSync.js";

const migration = readFileSync(
  new URL("../supabase/migrations/20261215170000_chart_treatment_sync.sql", import.meta.url),
  "utf8",
);
const safetyMigration = readFileSync(
  new URL("../supabase/migrations/20261215180000_chart_treatment_sync_safety.sql", import.meta.url),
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

test("older app versions: one save function, the new argument last and defaulted", () => {
  assert.match(safetyMigration, /drop function public\.save_tooth_findings\(uuid, date, smallint, jsonb, text\);/);
  assert.match(
    safetyMigration,
    /p_correction_reason text default null,\s+p_work_done_today boolean default null\s+\)/,
  );
  // An app that doesn't send the flag counts as "Done today", so it groups the same way.
  assert.match(safetyMigration, /v_done_today boolean := coalesce\(p_work_done_today, true\);/);
  // The save itself never deletes a treatment record.
  const sync = safetyMigration.slice(
    safetyMigration.indexOf("create function public.sync_chart_treatment_records"),
    safetyMigration.indexOf("create function public.delete_chart_treatment_record"),
  );
  assert.doesNotMatch(sync, /delete from public\.treatment_records/);
});

const today = "2026-12-16";
const formatDate = (date) => `[${date}]`;
const peso = (value) => `P${Number(value).toFixed(2)}`;
const event = (kind, extra = {}) => ({
  event: kind,
  record_id: "r1",
  procedure: "Filling (Pasta)",
  tooth_number: 15,
  total_amount: 0,
  amount_paid: 0,
  tooth_count: 1,
  ...extra,
});
const sync = (events, chartDate = today) => ({ chart_date: chartDate, events });

test("no notice when no record changed", () => {
  assert.equal(treatmentSyncNotice([], today, formatDate), null);
  assert.equal(treatmentSyncNotice([null, sync([])], today, formatDate), null);
});

test("a new record, then teeth joining it, in one notice", () => {
  assert.deepEqual(treatmentSyncNotice([sync([event("created")])], today, formatDate), {
    tone: "info",
    text: "Added to treatment records. Enter the price there.",
  });
  assert.deepEqual(
    treatmentSyncNotice(
      [sync([event("joined", { tooth_number: 16 })]), sync([event("joined", { tooth_number: 14 })])],
      today,
      formatDate,
    ),
    { tone: "info", text: "Teeth 14 and 16 added to today's Filling (Pasta) record." },
  );
});

test("a past date names the date", () => {
  assert.equal(
    treatmentSyncNotice([sync([event("joined")], "2026-12-10")], today, formatDate).text,
    "Tooth 15 added to the [2026-12-10] Filling (Pasta) record.",
  );
});

test("a price already entered must be checked", () => {
  assert.deepEqual(treatmentSyncNotice([sync([event("joined", { total_amount: "900.00" })])], today, formatDate), {
    tone: "warning",
    text: "Tooth 15 added to today's Filling (Pasta) record. Please check the price.",
  });
  assert.deepEqual(
    treatmentSyncNotice([sync([event("tooth_removed", { total_amount: "900.00" })])], today, formatDate),
    { tone: "warning", text: "Tooth 15 removed from today's Filling (Pasta) record. Please check the price." },
  );
  assert.equal(
    treatmentSyncNotice([sync([event("tooth_removed")])], today, formatDate).text,
    "Tooth 15 removed from today's Filling (Pasta) record.",
  );
  assert.deepEqual(
    treatmentSyncNotice(
      [
        sync([
          event("converted", {
            procedure: "Tooth Extraction",
            previous_procedure: "Filling (Pasta)",
            total_amount: "800.00",
          }),
        ]),
      ],
      today,
      formatDate,
    ),
    {
      tone: "warning",
      text: "Today's Filling (Pasta) record (tooth 15) is now Tooth Extraction. Please check the price.",
    },
  );
});

test("a paid record isn't changed, and says so", () => {
  assert.deepEqual(treatmentSyncNotice([sync([event("kept_paid", { amount_paid: "100.00" })])], today, formatDate), {
    tone: "warning",
    text: "Today's Filling (Pasta) record has a payment, so it wasn't changed (tooth 15). Check it in treatment records.",
  });
});

test("filling to extraction on one of three teeth: both records named", () => {
  const notice = treatmentSyncNotice(
    [
      sync([
        event("tooth_removed", { tooth_count: 2 }),
        event("created", { record_id: "r2", procedure: "Tooth Extraction" }),
      ]),
    ],
    today,
    formatDate,
  );
  assert.equal(
    notice.text,
    "Added to treatment records. Enter the price there. Tooth 15 removed from today's Filling (Pasta) record.",
  );
});

test("a record left without marked teeth is asked about, unless marked again in the same run", () => {
  const kept = event("kept_last", { total_amount: "700.00" });
  assert.deepEqual(recordsToConfirmDeleting([sync([kept])]), [
    { recordId: "r1", procedure: "Filling (Pasta)", date: today, toothNumber: 15, totalAmount: "700.00" },
  ]);
  assert.deepEqual(recordsToConfirmDeleting([sync([kept]), sync([event("relinked")])]), []);
  assert.deepEqual(recordsToConfirmDeleting([sync([event("tooth_removed")])]), []);
  // the kept_last notice itself is the pop-up, not a line in the notice
  assert.equal(treatmentSyncNotice([sync([kept])], today, formatDate), null);
});

test("the pop-up shows a price already entered", () => {
  const [record] = recordsToConfirmDeleting([sync([event("kept_last", { total_amount: "700.00" })])]);
  assert.equal(
    deleteQuestion([record], today, formatDate, peso),
    "The mark was removed, so today's Filling (Pasta) record (tooth 15, price P700.00, nothing paid) has no teeth marked on the chart. Delete that treatment record?",
  );
  const [unpriced] = recordsToConfirmDeleting([sync([event("kept_last")], "2026-12-10")]);
  assert.equal(
    deleteQuestion([unpriced], today, formatDate, peso),
    "The mark was removed, so the [2026-12-10] Filling (Pasta) record (tooth 15) has no teeth marked on the chart. Delete that treatment record?",
  );
});

test("after the pop-up", () => {
  const [record] = recordsToConfirmDeleting([sync([event("kept_last")])]);
  assert.deepEqual(deleteOutcomeNotice([record], null, today, formatDate), {
    tone: "warning",
    text: "Treatment record kept: today's Filling (Pasta) record (tooth 15). Delete it in treatment records if it's no longer needed.",
  });
  assert.deepEqual(deleteOutcomeNotice([record], [{ record, deleted: true }], today, formatDate), {
    tone: "info",
    text: "Treatment record deleted: today's Filling (Pasta) record (tooth 15).",
  });
  assert.equal(
    deleteOutcomeNotice([record], [{ record, deleted: false, reason: "paid" }], today, formatDate).text,
    "Not deleted, because it has a payment: today's Filling (Pasta) record (tooth 15).",
  );
});

test("joining takes off teeth no longer marked, and says so", () => {
  assert.deepEqual(
    treatmentSyncNotice([sync([event("joined", { tooth_number: 15, taken_off: [14] })])], today, formatDate),
    {
      tone: "info",
      text: "Tooth 15 added to today's Filling (Pasta) record. Tooth 14 was taken off because it is no longer marked.",
    },
  );
  assert.deepEqual(
    treatmentSyncNotice(
      [sync([event("joined", { tooth_number: 16, taken_off: [13, 14], total_amount: "900.00" })])],
      today,
      formatDate,
    ),
    {
      tone: "warning",
      text: "Tooth 16 added to today's Filling (Pasta) record. Teeth 13 and 14 were taken off because they are no longer marked. Please check the price.",
    },
  );
});

test("the link table is read-only for signed-in staff; only the functions write it", () => {
  const policies = [...safetyMigration.matchAll(/create policy "[^"]+"\s+on public\.treatment_record_chart_links for (\w+)/g)].map(
    (match) => match[1],
  );
  assert.deepEqual(policies, ["select"]);
  assert.match(
    safetyMigration,
    /revoke insert, update, delete, truncate on public\.treatment_record_chart_links from authenticated;/,
  );
});
