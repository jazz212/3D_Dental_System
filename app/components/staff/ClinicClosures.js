"use client";

import { useEffect, useRef, useState } from "react";
import AddClosureForm from "./AddClosureForm";
import ConfirmModal from "./ConfirmModal";
import { panelClass, secondaryButtonClass } from "./staffStyles";
import {
  describeClosureTime,
  fetchUpcomingClosures,
  removeClosure,
  translateClosureError,
} from "@/lib/clinicClosures";
import { getClinicDateString } from "@/lib/appointmentTimes";
import { useCurrentStaff } from "@/lib/currentStaff";

// "2026-12-24" -> "Thu, Dec 24, 2026". "T00:00" reads the date as local
// time; a bare date is parsed as UTC and can show the day before.
function formatClosureDate(dateString) {
  return new Date(`${dateString}T00:00`).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

// Days off and half days on top of the weekly hours (Settings -> Operating
// Hours). Every staff member sees the list; only a dentist can add or remove
// a closure. The database enforces both rules (it refuses bookings in a
// closure and closure changes from non-dentists); this panel only manages
// the list and explains it.
export default function ClinicClosures() {
  const staff = useCurrentStaff();
  const [closures, setClosures] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  // Bumped to re-run the loading effect: "Try again", and after a closure is
  // added or removed.
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [isAddFormOpen, setIsAddFormOpen] = useState(false);
  const [closureToRemove, setClosureToRemove] = useState(null);
  const [isRemoving, setIsRemoving] = useState(false);
  const [removeError, setRemoveError] = useState(null);
  const [statusMessage, setStatusMessage] = useState("");
  // Pop-ups don't hand focus back when they close, so it is put back by
  // hand: on the button that opened the pop-up, or on "Add closure" when
  // that button's row was just removed.
  const addButtonRef = useRef(null);
  const removeButtonRef = useRef(null);

  useEffect(() => {
    let ignore = false;

    const loadClosures = async () => {
      try {
        // Manila's date, the same "today" the database uses, so a computer
        // set to another time zone doesn't hide or show the wrong day.
        const upcomingClosures = await fetchUpcomingClosures(getClinicDateString());
        if (ignore) return;
        setClosures(upcomingClosures);
        setLoadFailed(false);
      } catch {
        // Already logged in lib.
        if (!ignore) setLoadFailed(true);
      } finally {
        if (!ignore) setIsLoading(false);
      }
    };

    loadClosures();
    return () => {
      ignore = true;
    };
  }, [loadAttempt]);

  // After a change the old list stays on screen until the new one arrives,
  // instead of flashing "Loading closures...".
  const reloadClosures = () => {
    setLoadAttempt((attempt) => attempt + 1);
  };

  const retryLoad = () => {
    setIsLoading(true);
    setLoadFailed(false);
    reloadClosures();
  };

  const openAddForm = () => {
    setStatusMessage("");
    setIsAddFormOpen(true);
  };

  const closeAddForm = () => {
    setIsAddFormOpen(false);
    addButtonRef.current?.focus();
  };

  const askToRemove = (closure, removeButton) => {
    removeButtonRef.current = removeButton;
    setStatusMessage("");
    setRemoveError(null);
    setClosureToRemove(closure);
  };

  const cancelRemove = () => {
    setClosureToRemove(null);
    setRemoveError(null);
    removeButtonRef.current?.focus();
  };

  const confirmRemove = async () => {
    setIsRemoving(true);
    setRemoveError(null);
    try {
      await removeClosure(closureToRemove.id);
      setClosureToRemove(null);
      setStatusMessage("Closure removed.");
      reloadClosures();
      addButtonRef.current?.focus();
    } catch (error) {
      setRemoveError(translateClosureError(error));
    } finally {
      setIsRemoving(false);
    }
  };

  // While the account is loading (staff is null) it isn't known yet whether
  // this is a dentist, so neither the buttons nor the "only a dentist" line
  // show, the same rule as the 3D chart's date banner.
  const isDentist = Boolean(staff?.isDentist);
  const showReadOnlyNote = staff !== null && !staff.isDentist;

  return (
    <section className={`${panelClass} p-5`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-bold text-lg">Days off and closures</h2>
          <p className="mt-1 text-sm text-gray-500">
            Dates the whole clinic is closed, on top of the weekly hours. Nobody can book
            these times.
          </p>
        </div>
        {isDentist && (
          <button
            ref={addButtonRef}
            type="button"
            onClick={openAddForm}
            className={secondaryButtonClass}
          >
            Add closure
          </button>
        )}
      </div>

      {showReadOnlyNote && (
        <p className="mt-2 text-sm text-gray-600">Only a dentist can add or remove closures.</p>
      )}

      {/* Always mounted, so screen readers announce text as it appears */}
      <p role="status" aria-live="polite" className="text-sm empty:hidden mt-2">
        {isLoading && <span className="text-gray-500">Loading closures...</span>}
        {statusMessage && <span className="text-gray-600">{statusMessage}</span>}
      </p>

      {loadFailed && (
        <p className="mt-4 text-sm text-red-600 bg-red-50 p-3 rounded">
          Closures couldn&apos;t be loaded.{" "}
          <button
            type="button"
            onClick={retryLoad}
            className="inline-flex items-center pointer-coarse:min-h-11 underline underline-offset-2 cursor-pointer hover:text-red-800"
          >
            Try again
          </button>
        </p>
      )}

      {!isLoading && !loadFailed && closures.length === 0 && (
        <p className="mt-4 text-sm text-gray-500">No closures planned.</p>
      )}

      {!isLoading && !loadFailed && closures.length > 0 && (
        <ul className="mt-2 divide-y divide-gray-200">
          {closures.map((closure) => (
            <ClosureRow
              key={closure.id}
              closure={closure}
              canRemove={isDentist}
              onRemove={askToRemove}
            />
          ))}
        </ul>
      )}

      {isAddFormOpen && <AddClosureForm onSaved={reloadClosures} onClose={closeAddForm} />}

      {closureToRemove && (
        <ConfirmModal
          title="Remove this closure?"
          message={
            <>
              <strong className="text-gray-900">
                {formatClosureDate(closureToRemove.closure_date)},{" "}
                {describeClosureTime(closureToRemove)}
              </strong>
              . Patients will be able to book this time again.
            </>
          }
          confirmLabel="Remove closure"
          loadingLabel="Removing..."
          loading={isRemoving}
          error={removeError}
          onConfirm={confirmRemove}
          onClose={cancelRemove}
          closeOnBackdropClick
        />
      )}
    </section>
  );
}

/* ---------- One closure: date, time, reason, and Remove for dentists ---------- */
function ClosureRow({ closure, canRemove, onRemove }) {
  const dateText = formatClosureDate(closure.closure_date);
  const timeText = describeClosureTime(closure);

  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
      <div className="min-w-0">
        <p className="font-medium tabular-nums">
          {dateText}
          <span className="font-normal text-gray-600"> · {timeText}</span>
        </p>
        {closure.reason && (
          <p className="text-sm text-gray-500 break-words">{closure.reason}</p>
        )}
      </div>
      {canRemove && (
        <button
          type="button"
          // Every row's button reads "Remove", so screen readers get the
          // date too; the label still starts with the visible word.
          aria-label={`Remove closure on ${dateText}, ${timeText}`}
          onClick={(event) => onRemove(closure, event.currentTarget)}
          className={secondaryButtonClass}
        >
          Remove
        </button>
      )}
    </li>
  );
}
