// The 3D chart's side of the chart -> treatment records sync. The sync
// itself runs in the database, inside save_tooth_findings
// (20261215180000_chart_treatment_sync_safety.sql), which returns
// treatment_sync: { chart_date, events } for each tooth save. These helpers
// turn the events of a run of saves into the notice and the delete question.
// The save never deletes a record: a record whose last tooth was unmarked
// is kept (event kept_last) until staff confirm, and then
// delete_chart_treatment_record deletes it.

// "today's" or "the 10 Dec 2026" (formatDate: formatChartDate).
function dayRecord(date, today, formatDate, capital) {
  if (date === today) return capital ? "Today's" : "today's";
  return `${capital ? "The" : "the"} ${formatDate(date)}`;
}

function teethText(teeth) {
  const sorted = [...new Set(teeth)].sort((first, second) => first - second);
  if (sorted.length === 1) return `Tooth ${sorted[0]}`;
  return `Teeth ${sorted.slice(0, -1).join(", ")} and ${sorted[sorted.length - 1]}`;
}

const isPriced = (event) => Number(event.total_amount) > 0;

// Every event of the run with its chart date, in save order.
function eventsOf(syncs) {
  return syncs.flatMap((sync) => (sync ? sync.events.map((event) => ({ ...event, date: sync.chart_date })) : []));
}

// Events of one kind, grouped by record (in order of first appearance).
function byRecord(events, kind) {
  const groups = new Map();
  for (const event of events.filter((each) => each.event === kind)) {
    const group = groups.get(event.record_id) ?? { ...event, teeth: [], takenOff: [] };
    group.teeth.push(event.tooth_number);
    group.takenOff.push(...(event.taken_off ?? []));
    group.total_amount = event.total_amount;
    groups.set(event.record_id, group);
  }
  return [...groups.values()];
}

// The one notice after a run of saves, or null when no treatment record
// changed. A warning when staff should check something: a price already
// entered on a changed record, or a paid record left as it was.
export function treatmentSyncNotice(syncs, today, formatDate) {
  const events = eventsOf(syncs);
  const day = (group, capital = false) => dayRecord(group.date, today, formatDate, capital);
  const checkPrice = (group) => (isPriced(group) ? " Please check the price." : "");
  const texts = [];
  let isWarning = false;

  for (const group of byRecord(events, "kept_paid")) {
    isWarning = true;
    texts.push(
      `${day(group, true)} ${group.procedure} record has a payment, so it wasn't changed (${teethText(group.teeth).toLowerCase()}). Check it in treatment records.`,
    );
  }
  if (events.some((event) => event.event === "created")) {
    texts.push("Added to treatment records. Enter the price there.");
  }
  for (const group of byRecord(events, "joined")) {
    isWarning ||= isPriced(group);
    // Teeth the record kept after their marks were removed come off when
    // another tooth joins it.
    const takenOff =
      group.takenOff.length === 0
        ? ""
        : ` ${teethText(group.takenOff)} ${group.takenOff.length === 1 ? "was" : "were"} taken off because ${group.takenOff.length === 1 ? "it is" : "they are"} no longer marked.`;
    texts.push(
      `${teethText(group.teeth)} added to ${day(group)} ${group.procedure} record.${takenOff}${checkPrice(group)}`,
    );
  }
  for (const group of byRecord(events, "relinked")) {
    texts.push(`${teethText(group.teeth)} linked again to ${day(group)} ${group.procedure} record.`);
  }
  for (const group of byRecord(events, "tooth_removed")) {
    isWarning ||= isPriced(group);
    texts.push(`${teethText(group.teeth)} removed from ${day(group)} ${group.procedure} record.${checkPrice(group)}`);
  }
  for (const group of byRecord(events, "converted")) {
    isWarning ||= isPriced(group);
    texts.push(
      `${day(group, true)} ${group.previous_procedure} record (${teethText(group.teeth).toLowerCase()}) is now ${group.procedure}.${checkPrice(group)}`,
    );
  }

  if (texts.length === 0) return null;
  return { tone: isWarning ? "warning" : "info", text: texts.join(" ") };
}

// The records to ask about deleting: those whose last tooth a save of the
// run unmarked (kept_last), unless a later save of the run marked a tooth
// on them again. [{ recordId, procedure, date, toothNumber, totalAmount }].
export function recordsToConfirmDeleting(syncs) {
  const latest = new Map();
  for (const event of eventsOf(syncs)) latest.set(event.record_id, event);
  return [...latest.values()]
    .filter((event) => event.event === "kept_last")
    .map((event) => ({
      recordId: event.record_id,
      procedure: event.procedure,
      date: event.date,
      toothNumber: event.tooth_number,
      totalAmount: event.total_amount,
    }));
}

function describeRecord(record, today, formatDate) {
  const price = Number(record.totalAmount) > 0 ? `, price ${record.formattedPrice}, nothing paid` : "";
  return `${dayRecord(record.date, today, formatDate, false)} ${record.procedure} record (tooth ${record.toothNumber}${price})`;
}

// The pop-up's question. A price already entered is shown, so staff know
// what they would delete. formatPrice: formatPeso.
export function deleteQuestion(records, today, formatDate, formatPrice) {
  const described = records
    .map((record) => describeRecord({ ...record, formattedPrice: formatPrice(record.totalAmount) }, today, formatDate))
    .join(" and ");
  return records.length === 1
    ? `The mark was removed, so ${described} has no teeth marked on the chart. Delete that treatment record?`
    : `The marks were removed, so ${described} have no teeth marked on the chart. Delete those treatment records?`;
}

// The notice after the pop-up. results: [{ record, deleted, reason }]
// (reason from delete_chart_treatment_record), or null when staff chose
// to keep the records.
export function deleteOutcomeNotice(records, results, today, formatDate) {
  const describe = (record) => describeRecord({ ...record, totalAmount: 0 }, today, formatDate);
  if (results === null) {
    return {
      tone: "warning",
      text: `Treatment record kept: ${records.map(describe).join(", ")}. Delete it in treatment records if it's no longer needed.`,
    };
  }
  const texts = results.map(({ record, deleted, reason }) => {
    if (deleted) return `Treatment record deleted: ${describe(record)}.`;
    if (reason === "paid") return `Not deleted, because it has a payment: ${describe(record)}.`;
    if (reason === "marked") return `Not deleted, because a tooth on it is marked again: ${describe(record)}.`;
    return `Not deleted: ${describe(record)}. Check treatment records.`;
  });
  const allDeleted = results.every((result) => result.deleted);
  return { tone: allDeleted ? "info" : "warning", text: texts.join(" ") };
}
