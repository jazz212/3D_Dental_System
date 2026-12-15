"use client";
import { emptySelectClass, fieldClass, labelClass, selectOptionClass } from "./staffStyles";
import { closedDayMessage, slotOptionsForDate } from "@/lib/clinicHours";
import { formatTime, isEndSlotTaken, isStartSlotTaken } from "@/lib/appointmentTimes";

// The Start time / End time pair shared by New appointment, Edit appointment
// and Schedule request. The choices come from the clinic's opening hours for
// the chosen date (Settings -> Operating Hours): nothing on a closed day,
// nothing before opening or after closing, and on today's date the start
// times that have already passed are greyed out. Times inside another
// booking are greyed out too. The database checks the same rules again.
//
// onChange receives the select's change event; the selects are named
// "startTime" and "endTime", like the forms' own fields.
export default function TimeSlotSelects({
  idPrefix,
  date,
  weekHours,
  hoursFailed,
  startTime,
  endTime,
  bookedRanges,
  onChange,
  startError = false,
  endError = false,
}) {
  const slots = date && weekHours ? slotOptionsForDate(weekHours, date, new Date()) : null;
  // Today after the last start time: the day is open but nothing is left.
  const isClosedForToday =
    Boolean(slots?.isOpen) && slots.startOptions.every((slot) => slot.isPast);
  const canPickTime = Boolean(slots?.isOpen) && !isClosedForToday;
  // An end time means nothing without a start, so it waits for one.
  const canPickEnd = canPickTime && Boolean(startTime);

  // An existing visit may hold a time that isn't a choice any more (booked
  // before the hours changed). It's shown as "(current)" so the select
  // doesn't look empty; keeping it unchanged is allowed.
  const startChoices = withCurrentValue(slots?.startOptions || [], startTime);
  const endChoices = withCurrentValue(slots?.endOptions || [], endTime);

  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="flex flex-col gap-1">
          <label htmlFor={`${idPrefix}-start-time`} className={labelClass}>
            Start time
          </label>
          <select
            id={`${idPrefix}-start-time`}
            name="startTime"
            value={startTime}
            onChange={onChange}
            disabled={!canPickTime}
            className={`${fieldClass(startError)} ${startTime ? "" : emptySelectClass}`}
          >
            {/* The hint shown in the closed box while no time is chosen;
                disabled and hidden, so it isn't one of the choices. */}
            <option value="" disabled hidden>
              {date ? "Select start time" : "Pick a date first"}
            </option>
            {startChoices.map((slot) => {
              const isUnavailable = slot.isPast || isStartSlotTaken(slot.value, bookedRanges);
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
        <div className="flex flex-col gap-1">
          <label htmlFor={`${idPrefix}-end-time`} className={labelClass}>
            End time
          </label>
          <select
            id={`${idPrefix}-end-time`}
            name="endTime"
            value={endTime}
            onChange={onChange}
            disabled={!canPickEnd}
            className={`${fieldClass(endError)} ${endTime ? "" : emptySelectClass}`}
          >
            <option value="" disabled hidden>
              {!date ? "Pick a date first" : startTime ? "Select end time" : "Pick a start time first"}
            </option>
            {endChoices.map((slot) => {
              const isUnavailable = isEndSlotTaken(slot.value, startTime, bookedRanges);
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
      </div>

      {hoursFailed && (
        <p role="alert" className="text-sm text-red-600">
          The clinic&apos;s opening hours couldn&apos;t be loaded. Check your connection and
          reopen this form.
        </p>
      )}
      {slots && !slots.isOpen && (
        <p role="alert" className="text-sm text-red-600">
          {closedDayMessage(slots.dayName)}
        </p>
      )}
      {isClosedForToday && (
        <p role="alert" className="text-sm text-red-600">
          The clinic has closed for today. Pick another date.
        </p>
      )}
      {slots?.isOpen && !isClosedForToday && (
        <p className="text-sm text-gray-600">
          Open {formatTime(slots.openTime)} to {formatTime(slots.closeTime)} on {slots.dayName}s.
        </p>
      )}
    </div>
  );
}

function withCurrentValue(options, currentValue) {
  if (!currentValue || options.some((slot) => slot.value === currentValue)) return options;
  return [{ value: currentValue, label: `${formatTime(currentValue)} (current)` }, ...options];
}
