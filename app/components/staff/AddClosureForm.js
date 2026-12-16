"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import Dialog, { dialogBodyClass, dialogFooterClass } from "./Dialog";
import {
  emptySelectClass,
  fieldClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
  selectOptionClass,
} from "./staffStyles";
import {
  addClosure,
  describeClosureTime,
  fetchBookingsDuringClosure,
  translateClosureError,
} from "@/lib/clinicClosures";
import { formatTime, getClinicDateString } from "@/lib/appointmentTimes";
import { hoursForDate, slotOptionsForDate } from "@/lib/clinicHours";
import { useClinicHours } from "@/lib/useClinicHours";

// A whole day is saved as midnight to midnight, the way lib/clinicClosures.js
// and the database store it, so every closure is one time range.
const WHOLE_DAY_START = "00:00";
const WHOLE_DAY_END = "24:00";

// The same limit as the clinic_closures_reason_check constraint.
const REASON_MAX_LENGTH = 100;

// fetchBookingsDuringClosure returns only visits still to come, so only
// these two statuses appear. Same words as the Dashboard's appointment table.
const STATUS_LABELS = {
  requested: "Requested",
  confirmed: "Confirmed",
};

// The links to the Dashboard under the saved closure's bookings.
const dashboardLinkClass =
  "text-sm text-[#00685F] underline underline-offset-2 hover:text-[#004D45] pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center";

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

// The form's own checks, run before anything is sent; the database checks
// again. Returns a message for the date and for the times, null where that
// part is fine, so each message sits under its own field. Same words as
// lib/clinicClosures.js. "YYYY-MM-DD" and "HH:MM" compare correctly as text.
function findFormProblems({ date, todayString, isWholeDay, fromTime, toTime }) {
  let dateProblem = null;
  if (!date) {
    dateProblem = "Pick a date for the closure.";
  } else if (date < todayString) {
    dateProblem = "That date has already passed. Pick today or a later date.";
  }

  let timeProblem = null;
  if (!isWholeDay) {
    if (!fromTime || !toTime) {
      timeProblem = "Pick a start and an end time.";
    } else if (toTime <= fromTime) {
      timeProblem = "End time must be after start time.";
    }
  }

  return { date: dateProblem, time: timeProblem };
}

// Dentists only (ClinicClosures shows the button to dentists, and the
// database refuses anyone else). First the form; once saved, the same
// pop-up lists the bookings and requests already in that time, so staff
// can move or cancel them on the Dashboard. Nothing is cancelled here.
// onSaved: called right after a closure is saved, so the list refreshes.
export default function AddClosureForm({ onSaved, onClose }) {
  // Manila's date, the same "today" the database uses.
  const todayString = getClinicDateString();
  const { weekHours, hoursFailed } = useClinicHours();
  const [date, setDate] = useState("");
  const [isWholeDay, setIsWholeDay] = useState(true);
  const [fromTime, setFromTime] = useState("");
  const [toTime, setToTime] = useState("");
  const [reason, setReason] = useState("");
  const [problems, setProblems] = useState({ date: null, time: null });
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);
  // The closure just saved; when set, the pop-up shows the bookings in it.
  const [savedClosure, setSavedClosure] = useState(null);

  const ids = {
    date: useId(),
    dateMessage: useId(),
    from: useId(),
    to: useId(),
    timeMessage: useId(),
    reason: useId(),
    reasonHint: useId(),
  };

  // The weekly hours for the chosen date (null until a date is picked and
  // the hours have loaded).
  const dayHours = date && weekHours ? hoursForDate(weekHours, date) : null;
  const isWeeklyClosedDay = dayHours !== null && !dayHours.isOpen;
  const slots = date && weekHours ? slotOptionsForDate(weekHours, date, new Date()) : null;
  // Today after the last start time: the day is open but nothing is left.
  const isOverForToday =
    Boolean(slots?.isOpen) && slots.startOptions.every((slot) => slot.isPast);
  const canPickTimes = Boolean(slots?.isOpen) && !isOverForToday;

  // A date problem from the last Save wins; otherwise the closed-day note.
  const dateMessage =
    problems.date ||
    (isWeeklyClosedDay ? `The clinic is already closed on ${dayHours.dayName}s.` : null);

  const handleDateChange = (event) => {
    setDate(event.target.value);
    // Times picked for one day may not exist on another (different hours).
    setFromTime("");
    setToTime("");
    setProblems({ date: null, time: null });
    setSaveError(null);
  };

  const handleDayPartChange = (event) => {
    setIsWholeDay(event.target.value === "whole");
    setProblems((previous) => ({ ...previous, time: null }));
    setSaveError(null);
  };

  const handleFromChange = (event) => {
    const newFromTime = event.target.value;
    setFromTime(newFromTime);
    // An end time that is no longer after the start would be refused anyway.
    if (toTime && toTime <= newFromTime) setToTime("");
    setProblems((previous) => ({ ...previous, time: null }));
    setSaveError(null);
  };

  const handleToChange = (event) => {
    setToTime(event.target.value);
    setProblems((previous) => ({ ...previous, time: null }));
    setSaveError(null);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const foundProblems = findFormProblems({ date, todayString, isWholeDay, fromTime, toTime });
    setProblems(foundProblems);
    if (foundProblems.date || foundProblems.time || isWeeklyClosedDay) return;

    const startTime = isWholeDay ? WHOLE_DAY_START : fromTime;
    const endTime = isWholeDay ? WHOLE_DAY_END : toTime;
    const trimmedReason = reason.trim();

    setIsSaving(true);
    setSaveError(null);
    try {
      // The saved row, as the database stored it, is what the bookings check
      // below looks up.
      const closure = await addClosure({ date, startTime, endTime, reason: trimmedReason });
      setSavedClosure(closure);
      onSaved();
    } catch (error) {
      setSaveError(translateClosureError(error));
    } finally {
      setIsSaving(false);
    }
  };

  // X, Escape and Cancel are ignored while saving, so the pop-up can't
  // vanish before the outcome is shown.
  const closeUnlessSaving = () => {
    if (!isSaving) onClose();
  };

  if (savedClosure) {
    return (
      <Dialog title="Closure saved" onClose={onClose}>
        <ClosureSavedResult closure={savedClosure} />
        <div className={dialogFooterClass}>
          <button type="button" onClick={onClose} className={primaryButtonClass}>
            Done
          </button>
        </div>
      </Dialog>
    );
  }

  return (
    <Dialog title="Add closure" onClose={closeUnlessSaving}>
      <form onSubmit={handleSubmit} noValidate>
        <div className={dialogBodyClass}>
          <p className="text-gray-600">
            Nobody can book the clinic during a closure. Bookings already in that time are
            kept; you&apos;ll see them after saving.
          </p>

          <div className="flex flex-col gap-1">
            <label htmlFor={ids.date} className={labelClass}>
              Date
            </label>
            <input
              id={ids.date}
              type="date"
              min={todayString}
              value={date}
              onChange={handleDateChange}
              disabled={isSaving}
              aria-invalid={Boolean(problems.date)}
              aria-describedby={dateMessage ? ids.dateMessage : undefined}
              className={fieldClass(Boolean(problems.date))}
            />
            {dateMessage && (
              <p id={ids.dateMessage} role="alert" className="text-sm text-red-600">
                {dateMessage}
              </p>
            )}
          </div>

          <fieldset className="flex flex-col gap-1.5" disabled={isSaving}>
            <legend className={`${labelClass} mb-1.5`}>Closed for</legend>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <DayPartChoice
                value="whole"
                label="Whole day"
                checked={isWholeDay}
                onChange={handleDayPartChange}
              />
              <DayPartChoice
                value="part"
                label="Part of the day"
                checked={!isWholeDay}
                onChange={handleDayPartChange}
              />
            </div>
          </fieldset>

          {!isWholeDay && (
            <div className="flex flex-col gap-2">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <TimeSelect
                  id={ids.from}
                  label="From"
                  value={fromTime}
                  placeholder={date ? "Select start time" : "Pick a date first"}
                  options={slots?.startOptions || []}
                  isOptionDisabled={(slot) => slot.isPast}
                  onChange={handleFromChange}
                  disabled={!canPickTimes || isSaving}
                  hasError={Boolean(problems.time)}
                  messageId={problems.time ? ids.timeMessage : undefined}
                />
                <TimeSelect
                  id={ids.to}
                  label="To"
                  value={toTime}
                  placeholder={
                    !date ? "Pick a date first" : fromTime ? "Select end time" : "Pick a start time first"
                  }
                  options={slots?.endOptions || []}
                  isOptionDisabled={(slot) => slot.value <= fromTime}
                  onChange={handleToChange}
                  disabled={!canPickTimes || !fromTime || isSaving}
                  hasError={Boolean(problems.time)}
                  messageId={problems.time ? ids.timeMessage : undefined}
                />
              </div>

              {problems.time && (
                <p id={ids.timeMessage} role="alert" className="text-sm text-red-600">
                  {problems.time}
                </p>
              )}
              {hoursFailed && (
                <p role="alert" className="text-sm text-red-600">
                  The clinic&apos;s opening hours couldn&apos;t be loaded, so times can&apos;t be
                  listed. Close a whole day instead, or reopen this form.
                </p>
              )}
              {isOverForToday && (
                <p role="alert" className="text-sm text-red-600">
                  Today&apos;s opening hours are over. Pick another date.
                </p>
              )}
              {canPickTimes && (
                <p className="text-sm text-gray-600">
                  Open {formatTime(slots.openTime)} to {formatTime(slots.closeTime)} on{" "}
                  {slots.dayName}s.
                </p>
              )}
            </div>
          )}

          <div className="flex flex-col gap-1">
            <label htmlFor={ids.reason} className={labelClass}>
              Reason (optional)
            </label>
            <input
              id={ids.reason}
              type="text"
              maxLength={REASON_MAX_LENGTH}
              placeholder="e.g. Dentist on leave"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              disabled={isSaving}
              aria-describedby={ids.reasonHint}
              className={fieldClass()}
            />
            <p id={ids.reasonHint} className="text-sm text-gray-500">
              Staff only. Don&apos;t enter patient details. {reason.length}/{REASON_MAX_LENGTH}
            </p>
          </div>

          {saveError && (
            <p role="alert" className="text-sm text-red-600 bg-red-50 p-3 rounded">
              {saveError}
            </p>
          )}
        </div>

        <div className={dialogFooterClass}>
          <button
            type="button"
            onClick={closeUnlessSaving}
            disabled={isSaving}
            className={secondaryButtonClass}
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSaving || isWeeklyClosedDay}
            className={primaryButtonClass}
          >
            {isSaving ? "Saving..." : "Save closure"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

/* ---------- "Whole day" / "Part of the day" ---------- */
function DayPartChoice({ value, label, checked, onChange }) {
  return (
    <label className="flex items-center gap-2 rounded-lg border border-gray-200 px-3 py-2 cursor-pointer pointer-coarse:min-h-11 has-checked:border-[#00685F] has-checked:bg-[#F0FDFA]">
      <input
        type="radio"
        name="closure-day-part"
        value={value}
        checked={checked}
        onChange={onChange}
        className="h-4 w-4 shrink-0 accent-[#00685F]"
      />
      {label}
    </label>
  );
}

/* ---------- From / To: the clinic's half-hour steps for the chosen date ---------- */
// The placeholder is a disabled, hidden option, shown in grey while nothing
// is chosen (see emptySelectClass in staffStyles.js).
function TimeSelect({
  id,
  label,
  value,
  placeholder,
  options,
  isOptionDisabled,
  onChange,
  disabled,
  hasError,
  messageId,
}) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className={labelClass}>
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={onChange}
        disabled={disabled}
        aria-invalid={hasError}
        aria-describedby={messageId}
        className={`${fieldClass(hasError)} ${value ? "" : emptySelectClass}`}
      >
        <option value="" disabled hidden>
          {placeholder}
        </option>
        {options.map((slot) => {
          const isUnavailable = isOptionDisabled(slot);
          return (
            <option
              key={slot.value}
              value={slot.value}
              disabled={isUnavailable}
              className={isUnavailable ? undefined : selectOptionClass}
            >
              {slot.label}
            </option>
          );
        })}
      </select>
    </div>
  );
}

/* ---------- After saving: what is already booked in that time ---------- */
// Loads once for the saved closure. Staff move or cancel these on the
// Dashboard; cancelling there emails the patient.
function ClosureSavedResult({ closure }) {
  const [found, setFound] = useState(null); // { bookings, requests }
  const [loadFailed, setLoadFailed] = useState(false);
  // The Save button that had focus is gone, so focus moves to the outcome
  // and a screen reader reads it from the start.
  const summaryRef = useRef(null);

  useEffect(() => {
    summaryRef.current?.focus();
  }, []);

  useEffect(() => {
    let ignore = false;

    const loadBookings = async () => {
      try {
        const bookingsAndRequests = await fetchBookingsDuringClosure(closure);
        if (!ignore) setFound(bookingsAndRequests);
      } catch {
        // Already logged in lib.
        if (!ignore) setLoadFailed(true);
      }
    };

    loadBookings();
    return () => {
      ignore = true;
    };
  }, [closure]);

  const closureText = `${formatClosureDate(closure.closure_date)}, ${describeClosureTime(closure)}`;
  const isEmpty =
    found !== null && found.bookings.length === 0 && found.requests.length === 0;
  const hasBookings = found !== null && !isEmpty;

  return (
    <div className={dialogBodyClass}>
      <p ref={summaryRef} tabIndex={-1} className="text-gray-700 outline-none">
        Closed: <strong className="text-gray-900">{closureText}</strong>. Nobody can book this
        time now.
      </p>

      <div>
        <h3 className="font-semibold">Bookings in this time</h3>
        {/* Always mounted, so screen readers announce text as it appears */}
        <div role="status" aria-live="polite" className="mt-1 text-sm">
          {found === null && !loadFailed && (
            <p className="text-gray-500">Checking for bookings...</p>
          )}
          {isEmpty && <p className="text-gray-600">No bookings or requests fall in this time.</p>}
        </div>

        {loadFailed && (
          <p role="alert" className="mt-1 text-sm text-red-600 bg-red-50 p-3 rounded">
            Couldn&apos;t check for bookings in this time. The closure is saved; look at the
            Dashboard for {formatClosureDate(closure.closure_date)}.
          </p>
        )}

        {hasBookings && (
          <>
            <p className="mt-1 text-sm text-gray-600">
              These were booked before the closure and are still on. Move or cancel them on the
              Dashboard. Cancelling emails the patient.
            </p>
            {found.bookings.length > 0 && <AppointmentsInClosure appointments={found.bookings} />}
            {found.requests.length > 0 && <RequestsInClosure requests={found.requests} />}
          </>
        )}
      </div>
    </div>
  );
}

function AppointmentsInClosure({ appointments }) {
  return (
    <div className="mt-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h4 className="text-sm font-medium">Appointments ({appointments.length})</h4>
        <Link href="/dashboard" className={dashboardLinkClass}>
          Open the Dashboard
        </Link>
      </div>
      <ul className="mt-1 divide-y divide-gray-200">
        {appointments.map((appointment) => (
          <li key={appointment.id} className="py-2">
            <p className="font-medium break-words">{appointment.patient_name}</p>
            <p className="text-sm text-gray-600 break-words tabular-nums">
              {formatTime(appointment.start_time)} – {formatTime(appointment.end_time)}
              {appointment.service ? ` · ${appointment.service}` : ""}
              {" · "}
              {STATUS_LABELS[appointment.status] || appointment.status}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}

function RequestsInClosure({ requests }) {
  return (
    <div className="mt-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h4 className="text-sm font-medium">Requests ({requests.length})</h4>
        <Link href="/dashboard#pending-requests" className={dashboardLinkClass}>
          Open Pending Requests
        </Link>
      </div>
      <ul className="mt-1 divide-y divide-gray-200">
        {requests.map((request) => (
          <li key={request.id} className="py-2">
            <p className="font-medium break-words">{request.requester_full_name}</p>
            <p className="text-sm text-gray-600 break-words">
              {request.preferred_time_window
                ? `Prefers ${request.preferred_time_window}`
                : "No preferred time"}
              {request.reason ? ` · ${request.reason}` : ""}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}
