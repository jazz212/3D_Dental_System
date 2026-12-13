"use client";

import { useId } from "react";
import { fieldClass, panelClass, primaryButtonClass } from "./staffStyles";

// Same limit as dental_charts.notes in the database.
export const MAX_NOTE_LENGTH = 2000;

// The visit note of the shown date: one free-text note per chart date.
// The page owns the text, because the note is sent through the same save
// queue as the tooth marks (see DentalChart3D.js); this only shows it.
// savedNote: what the database has for this date ("" when none).
// draftNote: what is in the box now. They differ while there are unsaved
// changes.
// canEdit false (a past date not being corrected): the note is plain text.
// onSave(): sends draftNote; the page shows "Saving…" / "Saved" and any
// failure, like for the marks.
export default function ChartVisitNote({ savedNote, draftNote, canEdit, onDraftChange, onSave }) {
  const noteId = useId();
  const countId = useId();

  if (!canEdit) {
    return (
      <section aria-label="Visit note" className={`${panelClass} p-5`}>
        <h2 className="font-bold text-lg">Visit note</h2>
        <p className="mt-1 whitespace-pre-wrap text-sm text-gray-700">{savedNote || "No note for this date."}</p>
      </section>
    );
  }

  const hasUnsavedChanges = draftNote !== savedNote;

  return (
    <section aria-label="Visit note" className={`${panelClass} flex flex-col gap-2 p-5`}>
      {/* The heading is also the box's label, so it isn't said twice. */}
      <h2 className="font-bold text-lg">
        <label htmlFor={noteId}>Visit note</label>
      </h2>
      <textarea
        id={noteId}
        value={draftNote}
        onChange={(event) => onDraftChange(event.target.value)}
        maxLength={MAX_NOTE_LENGTH}
        rows={3}
        aria-describedby={countId}
        className={fieldClass()}
      />
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-gray-600">
        <p id={countId}>
          {draftNote.length}/{MAX_NOTE_LENGTH} characters
          {hasUnsavedChanges && <span className="font-medium text-amber-800"> · Not saved yet</span>}
        </p>
        <button type="button" onClick={onSave} disabled={!hasUnsavedChanges} className={primaryButtonClass}>
          Save note
        </button>
      </div>
    </section>
  );
}
