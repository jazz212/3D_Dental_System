"use client";

import { useId, useState } from "react";
import { Pencil } from "lucide-react";
import Dialog, { dialogBodyClass, dialogFooterClass } from "./Dialog";
import { fieldClass, labelClass, primaryButtonClass, secondaryButtonClass } from "./staffStyles";

// Same limit as dental_chart_changes.correction_reason in the database.
const MAX_REASON_LENGTH = 500;

// Explains, next to the date picker, why a past chart can't be changed and
// who can correct it. Today's chart needs no banner (the page leaves it out).
// The database enforces these rules; this only explains them.
//   - account still loading (staff null): only that the chart is read-only,
//     because it isn't known yet whether this is a dentist
//   - not a dentist (or no staff profile): read-only, only a dentist corrects
//   - a dentist: read-only, with "Edit this date" (asks for a reason)
//   - a dentist correcting: the date, the reason and "Stop editing"
// correctionReason: the reason while correcting this date, otherwise null.
// onStartCorrection(reason) gets the trimmed reason.
export default function ChartDateBanner({ staff, dateLabel, correctionReason, onStartCorrection, onStopEditing }) {
  const [isReasonDialogOpen, setIsReasonDialogOpen] = useState(false);

  if (correctionReason !== null) {
    return (
      <div className="flex flex-col items-start gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
        <p role="status">
          Correcting the chart of {dateLabel}. Each change is saved with your name and the reason
          &ldquo;{correctionReason}&rdquo;. Later charts are not changed.
        </p>
        <button type="button" onClick={onStopEditing} className={secondaryButtonClass}>
          Stop editing
        </button>
      </div>
    );
  }

  const startCorrection = (reason) => {
    setIsReasonDialogOpen(false);
    onStartCorrection(reason);
  };

  return (
    <div className="flex flex-col items-start gap-2 rounded-lg bg-gray-50 p-3 text-sm text-gray-700">
      {/* role="status" on the text only, so the dialog below isn't inside
          a live region. */}
      <p role="status">
        This is a past chart, so it is read-only.
        {staff !== null && !staff.isDentist && " Only a dentist can correct a past chart."}
      </p>
      {staff?.isDentist && (
        <button
          type="button"
          onClick={() => setIsReasonDialogOpen(true)}
          className={`${secondaryButtonClass} flex items-center gap-2`}
        >
          <Pencil className="h-4 w-4" aria-hidden="true" />
          Edit this date
        </button>
      )}
      {/* Rendered here, inside the chart's workspace, so it also shows when
          the workspace is full screen (only the full-screen element and
          what is inside it are drawn then). */}
      {isReasonDialogOpen && (
        <CorrectionReasonDialog
          dateLabel={dateLabel}
          onStart={startCorrection}
          onClose={() => setIsReasonDialogOpen(false)}
        />
      )}
    </div>
  );
}

// Asks why a past chart is being corrected. The reason is required: spaces
// alone don't count, and it is trimmed before it is used, as the database
// expects (1-500 characters).
function CorrectionReasonDialog({ dateLabel, onStart, onClose }) {
  const [reason, setReason] = useState("");
  const reasonId = useId();
  const hintId = useId();
  const trimmedReason = reason.trim();

  const handleSubmit = (event) => {
    event.preventDefault();
    if (trimmedReason === "" || trimmedReason.length > MAX_REASON_LENGTH) return;
    onStart(trimmedReason);
  };

  return (
    <Dialog title={`Correct the chart of ${dateLabel}?`} onClose={onClose}>
      <form onSubmit={handleSubmit}>
        <div className={dialogBodyClass}>
          <p className="text-gray-700">
            This changes {dateLabel} only. Saved charts on later dates are not changed.
          </p>
          <p className="text-gray-600">Each change you make is saved with your name, the time and this reason.</p>
          <div className="flex flex-col gap-1">
            <label htmlFor={reasonId} className={labelClass}>
              Reason for the correction
            </label>
            <textarea
              id={reasonId}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              maxLength={MAX_REASON_LENGTH}
              rows={3}
              required
              aria-describedby={hintId}
              className={fieldClass()}
            />
            <p id={hintId} className="text-sm text-gray-600">
              Required. {reason.length}/{MAX_REASON_LENGTH} characters.
            </p>
          </div>
        </div>
        <div className={dialogFooterClass}>
          <button type="button" onClick={onClose} className={secondaryButtonClass}>
            Cancel
          </button>
          <button type="submit" disabled={trimmedReason === ""} className={primaryButtonClass}>
            Start editing
          </button>
        </div>
      </form>
    </Dialog>
  );
}
