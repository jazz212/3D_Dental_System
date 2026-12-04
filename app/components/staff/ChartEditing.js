"use client";

import { useId, useState } from "react";
import { Pencil } from "lucide-react";
import Dialog, { dialogBodyClass, dialogFooterClass } from "./Dialog";
import { fieldClass, labelClass, primaryButtonClass, secondaryButtonClass } from "./staffStyles";

// Who may change the 3D chart, and how, said above the findings:
//   - not a dentist: view only, always
//   - a dentist on a past date: view only, with "Edit this date"
//   - a dentist correcting a past date: what is being logged, and a way out
// Nothing is said on today's chart for a dentist, or while the signed-in
// account is still loading (isStaffLoaded false). The database enforces the
// same rules; this only explains them.
export const MAX_REASON_LENGTH = 500;
export const MAX_NOTES_LENGTH = 2000;

export function ChartAccessBanner({
  isStaffLoaded,
  isDentist,
  isPastDate,
  correctionReason,
  dateLabel,
  onStartCorrection,
  onEndCorrection,
}) {
  if (!isStaffLoaded) return null;

  if (!isDentist) {
    return (
      <p role="status" className="rounded-lg bg-gray-50 p-3 text-sm text-gray-700">
        View only. Only a dentist can change dental charts.
      </p>
    );
  }

  if (correctionReason !== null) {
    return (
      <div role="status" className="flex flex-col items-start gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
        <p>
          Correcting the chart of {dateLabel}. Every change is logged with your name and the reason
          &ldquo;{correctionReason}&rdquo;. Later charts are not changed.
        </p>
        <button type="button" onClick={onEndCorrection} className={secondaryButtonClass}>
          Stop editing
        </button>
      </div>
    );
  }

  if (isPastDate) {
    return (
      <div role="status" className="flex flex-col items-start gap-2 rounded-lg bg-gray-50 p-3 text-sm text-gray-700">
        <p>This is a past chart, so it is read-only.</p>
        <button type="button" onClick={onStartCorrection} className={`${secondaryButtonClass} flex items-center gap-2`}>
          <Pencil className="h-4 w-4" aria-hidden="true" />
          Edit this date
        </button>
      </div>
    );
  }

  return null;
}

// Asks for the reason before a past date can be changed. The reason is
// required (1-500 characters, spaces trimmed), as in the database.
// onConfirm(reason) gets the trimmed reason.
export function CorrectionDialog({ dateLabel, onConfirm, onClose }) {
  const [reason, setReason] = useState("");
  const reasonId = useId();
  const hintId = useId();
  const trimmedReason = reason.trim();

  const handleSubmit = (event) => {
    event.preventDefault();
    if (trimmedReason) onConfirm(trimmedReason);
  };

  return (
    <Dialog title={`Edit the chart of ${dateLabel}?`} onClose={onClose}>
      <form onSubmit={handleSubmit}>
        <div className={dialogBodyClass}>
          <p className="text-gray-600">
            Past charts are read-only. A correction is saved in the audit log with your name, the time,
            what changed and the reason below. Charts of later dates are not changed.
          </p>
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
          <button type="submit" disabled={!trimmedReason} className={primaryButtonClass}>
            Edit this date
          </button>
        </div>
      </form>
    </Dialog>
  );
}

// The one note of the shown date's visit. Editable when canEdit, otherwise
// shown as text. savedNotes: the note in the database for this date (null
// when there is none, or when the shown chart is carried forward from an
// earlier date, since notes belong to their own visit). The page gives this
// a new key per date, so a draft never moves to another date.
// onSave(text) saves and resolves, or throws (it has been logged).
export function ChartNotes({ savedNotes, canEdit, onSave }) {
  const [draft, setDraft] = useState(savedNotes ?? "");
  const [seenNotes, setSeenNotes] = useState(savedNotes);
  const [saveState, setSaveState] = useState("idle"); // idle | saving | saved | error
  const notesId = useId();
  const countId = useId();

  // A new saved note (loaded, or just saved) replaces the draft.
  if (savedNotes !== seenNotes) {
    setSeenNotes(savedNotes);
    setDraft(savedNotes ?? "");
  }

  if (!canEdit) {
    return (
      <section aria-label="Visit note" className="flex flex-col gap-1">
        <h2 className="text-sm font-medium">Visit note</h2>
        <p className="whitespace-pre-wrap text-sm text-gray-700">{savedNotes || "No note for this date."}</p>
      </section>
    );
  }

  const isUnchanged = draft === (savedNotes ?? "");

  const handleSave = async () => {
    setSaveState("saving");
    try {
      await onSave(draft);
      setSaveState("saved");
    } catch {
      setSaveState("error");
    }
  };

  return (
    <section aria-label="Visit note" className="flex flex-col gap-1">
      <label htmlFor={notesId} className={labelClass}>
        Visit note
      </label>
      <textarea
        id={notesId}
        value={draft}
        onChange={(event) => {
          setDraft(event.target.value);
          setSaveState("idle");
        }}
        maxLength={MAX_NOTES_LENGTH}
        rows={3}
        aria-describedby={countId}
        className={fieldClass(saveState === "error")}
      />
      <div className="flex items-center justify-between gap-3 text-sm text-gray-600">
        <span id={countId}>
          {draft.length}/{MAX_NOTES_LENGTH} characters
        </span>
        <span role="status" className={saveState === "error" ? "text-red-700" : undefined}>
          {saveState === "saving" && "Saving…"}
          {saveState === "saved" && "Saved"}
          {saveState === "error" && "The note wasn't saved. Try again."}
        </span>
        <button
          type="button"
          onClick={handleSave}
          disabled={isUnchanged || saveState === "saving"}
          className={primaryButtonClass}
        >
          Save note
        </button>
      </div>
    </section>
  );
}
