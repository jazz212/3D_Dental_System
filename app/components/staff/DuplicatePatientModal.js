"use client";
import { useState } from "react";
import Dialog, { dialogBodyClass } from "./Dialog";
import { primaryButtonClass, secondaryButtonClass } from "./staffStyles";
import { existingPatientMessage, matchSummary, severalPatientsMessage } from "@/lib/patientDuplicates";

// Shown by Add Patient when create_patient_checked finds a patient with the
// same name and birth date: nothing has been saved yet. Built like
// ConfirmModal (same Dialog frame and footer).
//
// matches: patient rows from the database, active ones first.
// onUseExisting({ id, restore }): "Go to existing record" saves the entered
//   details to that record.
// onCreateSeparate(): "This is a different person".
// onClose(): Cancel, X or Escape; back to the form, nothing saved.
// saving: "existing" | "separate" | null; while set, everything is disabled.
// error / notice: shown inside the pop-up.
export default function DuplicatePatientModal({
  matches,
  onUseExisting,
  onCreateSeparate,
  onClose,
  saving = null,
  error = null,
  notice = null,
}) {
  const [selectedId, setSelectedId] = useState(matches[0].id);
  const [restore, setRestore] = useState(true);
  // The list can change (a colleague saved another match meanwhile); fall
  // back to the first one if the chosen record is no longer listed.
  const selected = matches.find((match) => match.id === selectedId) || matches[0];
  const isArchived = Boolean(selected.archived_at);
  const isBusy = saving !== null;

  const chooseRecord = (id) => {
    setSelectedId(id);
    setRestore(true);
  };

  return (
    <Dialog title="Existing patient found" onClose={isBusy ? () => {} : onClose}>
      <div className={dialogBodyClass}>
        <p className="text-gray-600">
          {matches.length === 1 ? existingPatientMessage(selected) : severalPatientsMessage(matches)}
        </p>

        {matches.length > 1 && (
          <fieldset>
            <legend className="sr-only">Records on file</legend>
            <div className="flex flex-col gap-1.5">
              {matches.map((match) => (
                <label
                  key={match.id}
                  className="flex items-center gap-2 rounded-lg border border-gray-200 px-3 py-2 text-sm pointer-coarse:min-h-11 has-checked:border-[#00685F] has-checked:bg-[#F0FDFA]"
                >
                  <input
                    type="radio"
                    name="existing-record"
                    value={match.id}
                    checked={match.id === selected.id}
                    onChange={() => chooseRecord(match.id)}
                    disabled={isBusy}
                    className="h-4 w-4 accent-[#00685F]"
                  />
                  <span>{matchSummary(match)}</span>
                  {match.archived_at && (
                    <span className="ml-auto rounded bg-gray-100 px-1.5 py-0.5 text-xs text-gray-600">Archived</span>
                  )}
                </label>
              ))}
            </div>
          </fieldset>
        )}

        {isArchived && (
          <label className="flex items-center gap-2 text-sm pointer-coarse:min-h-11">
            <input
              type="checkbox"
              checked={restore}
              onChange={(event) => setRestore(event.target.checked)}
              disabled={isBusy}
              className="h-4 w-4 accent-[#00685F]"
            />
            Restore this archived record
          </label>
        )}

        {notice && (
          <p role="status" className="text-sm text-amber-800 bg-amber-50 p-3 rounded">
            {notice}
          </p>
        )}
        {error && (
          <p role="alert" className="text-sm text-red-600 bg-red-50 p-3 rounded">
            {error}
          </p>
        )}
      </div>

      {/* Like dialogFooterClass, but two rows: the buttons, then the link. */}
      <div className="sticky bottom-0 flex flex-col gap-2 border-t border-gray-200 bg-white px-5 py-4">
        <div className="flex flex-wrap justify-end gap-3">
          <button type="button" onClick={onClose} disabled={isBusy} className={secondaryButtonClass}>
            Cancel
          </button>
          <button
            type="button"
            onClick={() => onUseExisting({ id: selected.id, restore: isArchived && restore })}
            disabled={isBusy}
            className={primaryButtonClass}
          >
            {saving === "existing" ? "Saving..." : "Go to existing record"}
          </button>
        </div>
        <button
          type="button"
          onClick={onCreateSeparate}
          disabled={isBusy}
          className="self-end text-sm text-gray-600 underline underline-offset-4 cursor-pointer pointer-coarse:min-h-11 hover:text-[#00685F] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {saving === "separate" ? "Creating a separate record..." : "This is a different person"}
        </button>
      </div>
    </Dialog>
  );
}
