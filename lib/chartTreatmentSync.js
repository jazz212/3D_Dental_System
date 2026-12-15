// The 3D chart's side of the chart -> treatment records sync. The sync
// itself runs in the database, inside save_tooth_findings
// (20261215170000_chart_treatment_sync.sql); these helpers only decide what
// to ask and what to say.
import { WORK_DONE_CONDITIONS } from "./procedures.js";

function workConditions(toothFindings) {
  return new Set(
    toothFindings
      .map((finding) => finding.conditionId)
      .filter((conditionId) => WORK_DONE_CONDITIONS.includes(conditionId)),
  );
}

// The linked treatment records a save of one tooth would delete: the
// tooth's work-done marks that the save takes away, with a record that has
// no payment. When the same save adds other work (a filling changed to an
// extraction) the record is changed to it instead, so nothing is deleted.
// links: [{ toothNumber, conditionId, amountPaid }] of the shown date.
export function recordsRemovedBySave(toothNumber, oldToothFindings, newToothFindings, links) {
  const before = workConditions(oldToothFindings);
  const after = workConditions(newToothFindings);
  const added = [...after].filter((conditionId) => !before.has(conditionId));
  if (added.length > 0) return [];
  return links.filter(
    (link) =>
      link.toothNumber === Number(toothNumber) &&
      before.has(link.conditionId) &&
      !after.has(link.conditionId) &&
      Number(link.amountPaid) === 0,
  );
}

function describeRecords(records) {
  return records.map((record) => `${record.procedure} on tooth ${record.tooth_number}`).join(", ");
}

// The notice after saves, from the treatment_sync the database returned
// for each one: { created, updated, removed, kept_paid }. Null when the
// saves changed no treatment record. A kept record with a payment is a
// warning; the rest is information.
export function treatmentSyncNotice(syncs) {
  const all = { created: [], updated: [], removed: [], kept_paid: [] };
  for (const sync of syncs) {
    if (!sync) continue;
    for (const key of Object.keys(all)) all[key].push(...(sync[key] ?? []));
  }

  const texts = [];
  if (all.kept_paid.length > 0) {
    texts.push(
      `Treatment record kept because it has a payment: ${describeRecords(all.kept_paid)}. Check it in treatment records.`,
    );
  }
  if (all.created.length > 0) texts.push("Added to treatment records. Enter the price there.");
  if (all.updated.length > 0) texts.push(`Treatment record changed to ${describeRecords(all.updated)}.`);
  if (all.removed.length > 0) texts.push(`Treatment record removed: ${describeRecords(all.removed)}.`);
  if (texts.length === 0) return null;
  return { tone: all.kept_paid.length > 0 ? "warning" : "info", text: texts.join(" ") };
}
