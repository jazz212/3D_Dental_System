"use client";

import { useEffect, useState } from "react";
import { findClassOption, findCondition } from "@/lib/cavityClasses";
import { fetchChartChanges } from "@/lib/dentalCharts";
import { panelClass, secondaryButtonClass } from "./staffStyles";

// A busy day can have many changes. The newest few are enough to answer
// "who just changed this?"; "Show all" opens the rest.
const ROWS_SHOWN_AT_FIRST = 10;

// "Dec 12, 2026, 3:04 PM", in the clinic's time zone, the same clock the
// database uses for "today".
function formatChangedAt(changedAt) {
  return new Date(changedAt).toLocaleString("en-US", {
    timeZone: "Asia/Manila",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

// "Class 2 Mesial caries". The log keeps the raw database ids, so an id
// this screen doesn't know (a class added or renamed later) is shown as it
// is instead of breaking the list.
function describeLoggedFinding(finding) {
  const classOption = findClassOption(finding.class_id);
  const condition = findCondition(finding.condition_id);
  const classText = classOption ? classOption.label : finding.class_id;
  const conditionText = condition ? condition.label.toLowerCase() : finding.condition_id;
  return `${classText} ${conditionText}`;
}

// The findings in `list` that `otherList` doesn't have; a finding is its
// class and condition together.
function findingsMissingFrom(list, otherList) {
  return list.filter(
    (finding) =>
      !otherList.some((other) => other.class_id === finding.class_id && other.condition_id === finding.condition_id)
  );
}

// "Tooth 16: added Class 2 Mesial caries; removed Class 1 restoration".
// The log stores the tooth's findings before and after the save, so the
// words come from comparing the two.
function describeToothChange(toothNumber, oldFindings, newFindings) {
  const added = findingsMissingFrom(newFindings ?? [], oldFindings ?? []);
  const removed = findingsMissingFrom(oldFindings ?? [], newFindings ?? []);
  const parts = [];
  if (added.length > 0) parts.push(`added ${added.map(describeLoggedFinding).join(", ")}`);
  if (removed.length > 0) parts.push(`removed ${removed.map(describeLoggedFinding).join(", ")}`);
  // The database only logs real changes, so this is just a safe fallback.
  if (parts.length === 0) parts.push("changed");
  return `Tooth ${toothNumber}: ${parts.join("; ")}`;
}

// The note's text is not repeated here: the note box above shows it.
function describeNoteChange(oldNote, newNote) {
  if (!oldNote) return "Visit note added";
  if (!newNote) return "Visit note cleared";
  return "Visit note changed";
}

// Every change saved to the shown date's own chart, newest first: when,
// who and what, so staff can always find who changed what. A correction of
// a past date is marked as one and shows its reason.
// It loads on its own, apart from the chart, so a failure here (for
// example before the change-log migration is applied) shows one short line
// and never blocks the chart. The page shows it only for a date with its
// own chart, gives it a new key per date (so a list never shows under
// another date), and raises refreshCount when saves for the date are done.
export default function ChartChangesList({ patientId, chartDate, refreshCount }) {
  const [changes, setChanges] = useState(null); // null until the first answer
  const [loadFailed, setLoadFailed] = useState(false);
  const [isShowingAll, setIsShowingAll] = useState(false);

  useEffect(() => {
    // Set when this load is replaced (a refresh) or the list goes away, so
    // a late answer is dropped.
    let isOutdated = false;
    const loadChanges = async () => {
      try {
        const rows = await fetchChartChanges(patientId, chartDate);
        if (isOutdated) return;
        setChanges(rows);
        setLoadFailed(false);
      } catch {
        // lib/dentalCharts.js has logged it.
        if (!isOutdated) setLoadFailed(true);
      }
    };
    loadChanges();
    return () => {
      isOutdated = true;
    };
  }, [patientId, chartDate, refreshCount]);

  if (loadFailed) {
    return <p className="text-sm text-gray-600">The changes of this date couldn&apos;t be loaded.</p>;
  }
  // Nothing until the first answer, so "No changes" never flashes up first.
  if (changes === null) return null;

  const shownChanges = isShowingAll ? changes : changes.slice(0, ROWS_SHOWN_AT_FIRST);

  return (
    <section aria-label="Changes" className={`${panelClass} p-5`}>
      <h2 className="font-bold text-lg">Changes</h2>
      {changes.length === 0 ? (
        <p className="mt-1 text-sm text-gray-600">
          No changes recorded for this date. Changes are recorded from Dec 13, 2026; charts saved before then
          have no history.
        </p>
      ) : (
        <>
          <ul className="mt-2 divide-y divide-gray-100">
            {/* The rows have no id; the list is only ever replaced whole,
                so the position is a safe key. */}
            {shownChanges.map((change, index) => (
              <ChangeRow key={index} change={change} />
            ))}
          </ul>
          {!isShowingAll && changes.length > ROWS_SHOWN_AT_FIRST && (
            <button type="button" onClick={() => setIsShowingAll(true)} className={`${secondaryButtonClass} mt-2 text-sm`}>
              Show all {changes.length} changes
            </button>
          )}
        </>
      )}
    </section>
  );
}

// One change: when and who, then what changed. A correction gets a
// "Correction" label (in words, not only a colour) and its reason.
function ChangeRow({ change }) {
  const whatChanged =
    change.toothNumber === null
      ? describeNoteChange(change.oldValue, change.newValue)
      : describeToothChange(change.toothNumber, change.oldValue, change.newValue);
  return (
    <li className="flex flex-col gap-0.5 py-2 text-sm">
      <p className="text-gray-600">
        {formatChangedAt(change.changedAt)} · {change.changedByName ?? "Unknown staff"}
      </p>
      <p className="text-gray-900">{whatChanged}</p>
      {change.correctionReason && (
        <p className="text-gray-700">
          <span className="mr-1.5 rounded-full bg-amber-50 px-2.5 py-0.5 font-medium text-amber-800">Correction</span>
          <span className="whitespace-pre-wrap">{change.correctionReason}</span>
        </p>
      )}
    </li>
  );
}
