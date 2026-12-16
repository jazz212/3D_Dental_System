import { X } from "lucide-react";
import { describeFinding, findCondition } from "@/lib/cavityClasses";
import { panelClass, rowActionButtonClass } from "./staffStyles";

// The marks placed on the 3D chart, written out, so a finding can be read
// (and removed) without hunting for it on the model.
// isLoading: the date's chart is still on its way, so "None yet" would be
// wrong; a loading line shows instead.
// onRemove: null when the chart is read-only (a past date not being
// corrected); the remove buttons are then not shown.
// highlightedTooth: the tooth double-clicked on the model, or null. Its rows
// get a tinted background, so its findings can be read here instead of in a
// line above the picker.
export default function FindingsList({ findings, onRemove = null, isLoading = false, highlightedTooth = null }) {
  const highlightedFindings = findings.filter((finding) => finding.toothNumber === highlightedTooth);
  return (
    <section aria-label="Marked findings" className={`${panelClass} p-5`}>
      <h2 className="font-bold text-lg">Marked findings</h2>
      {/* The tint can't be heard, so a screen reader is told which tooth
          was double-clicked and what is on it. A tooth with nothing on it
          has no row to tint, so that one is also written out. */}
      {highlightedTooth !== null && !isLoading && (
        <p role="status" className={highlightedFindings.length === 0 ? "mt-1 text-sm text-gray-600" : "sr-only"}>
          {highlightedFindings.length === 0
            ? `Tooth ${highlightedTooth} has no findings yet.`
            : `Tooth ${highlightedTooth}: ${highlightedFindings
                .map((finding) => describeFinding(finding.classId, finding.conditionId))
                .join(", ")}.`}
        </p>
      )}
      {isLoading ? (
        <p className="mt-1 text-sm text-gray-600">Loading chart…</p>
      ) : findings.length === 0 ? (
        <p className="mt-1 text-sm text-gray-600">
          {onRemove ? "None yet. Choose a finding, then click a tooth." : "None on this chart."}
        </p>
      ) : (
        <ul className="mt-2 divide-y divide-gray-100">
          {findings.map((finding) => {
            const condition = findCondition(finding.conditionId);
            const name = describeFinding(finding.classId, finding.conditionId);
            const isHighlighted = finding.toothNumber === highlightedTooth;
            // -mx-2 px-2 on every row: the tint reaches past the text, and
            // the text doesn't move when a row is tinted.
            return (
              <li
                key={finding.id}
                className={`-mx-2 flex items-center gap-2 rounded-md px-2 py-1 text-sm ${
                  isHighlighted ? "bg-[#F0FDFA] font-medium text-[#004D45]" : ""
                }`}
              >
                <span
                  aria-hidden="true"
                  className="h-3 w-3 shrink-0 rounded-full"
                  style={{ backgroundColor: condition.color }}
                />
                <span className="flex-1">
                  Tooth {finding.toothNumber} · {name}
                </span>
                {onRemove && (
                  <button
                    type="button"
                    onClick={() => onRemove(finding.id)}
                    aria-label={`Remove tooth ${finding.toothNumber} ${name}`}
                    className={rowActionButtonClass}
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
