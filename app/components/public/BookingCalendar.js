"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { focusRingClass } from "./publicStyles";

// The public form's month calendar for the preferred date. A native
// <input type="date"> can't grey out single days, so this one is drawn by
// hand: days that can't be asked for (past, closed, fully booked) are
// greyed out and can't be chosen.
//
// month: "YYYY-MM" shown; minMonth: the earliest month the back arrow reaches.
// dayProblem(date): null when the date can be chosen, otherwise
//   { reason: "Fully booked", shortLabel: "Full" | null }.
// Keyboard: Tab reaches one day (the chosen one, or the first free one), the
// arrow keys move between days of the month, Enter or Space chooses.

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function pad(number) {
  return String(number).padStart(2, "0");
}

function shiftMonth(monthString, offset) {
  const [year, month] = monthString.split("-").map(Number);
  const shifted = new Date(year, month - 1 + offset, 1);
  return `${shifted.getFullYear()}-${pad(shifted.getMonth() + 1)}`;
}

function monthTitle(monthString) {
  const [year, month] = monthString.split("-").map(Number);
  return new Date(year, month - 1, 1).toLocaleDateString("en-US", { month: "long", year: "numeric" });
}

function longDate(dateString) {
  const [year, month, day] = dateString.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
}

export default function BookingCalendar({
  id,
  month,
  minMonth,
  onMonthChange,
  value,
  onSelect,
  dayProblem,
  hasError,
  describedBy,
}) {
  const [focusedDate, setFocusedDate] = useState(null);

  const [year, monthNumber] = month.split("-").map(Number);
  const daysInMonth = new Date(year, monthNumber, 0).getDate();
  const leadingBlanks = new Date(year, monthNumber - 1, 1).getDay();
  const dates = Array.from({ length: daysInMonth }, (_, index) => `${month}-${pad(index + 1)}`);
  const problems = Object.fromEntries(dates.map((date) => [date, dayProblem(date)]));

  // The one day in the tab order.
  const tabStop =
    (focusedDate && dates.includes(focusedDate) && focusedDate) ||
    (value && dates.includes(value) && value) ||
    dates.find((date) => !problems[date]) ||
    dates[0];

  function moveFocus(fromDate, dayOffset) {
    const index = dates.indexOf(fromDate) + dayOffset;
    if (index < 0 || index >= dates.length) return;
    document.getElementById(`${id}-day-${dates[index]}`)?.focus();
  }

  function handleKeyDown(event, date) {
    const offsets = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    if (event.key in offsets) {
      event.preventDefault();
      moveFocus(date, offsets[event.key]);
    }
  }

  const canGoBack = month > minMonth;

  return (
    <div
      id={id}
      tabIndex={-1}
      role="group"
      aria-label="Preferred date"
      aria-describedby={describedBy}
      className={`rounded-lg border bg-white p-3 outline-none ${hasError ? "border-red-600" : "border-[#D1D5DB]"}`}
    >
      <div className="mb-2 flex items-center justify-between">
        <button
          type="button"
          onClick={() => onMonthChange(shiftMonth(month, -1))}
          disabled={!canGoBack}
          aria-label="Previous month"
          className={`flex h-11 w-11 items-center justify-center rounded-lg text-[#111827] hover:bg-[#F0FDFA] disabled:cursor-not-allowed disabled:text-[#D1D5DB] disabled:hover:bg-transparent ${focusRingClass}`}
        >
          <ChevronLeft className="h-5 w-5" aria-hidden="true" />
        </button>
        <p className="text-base font-bold text-[#111827]" aria-live="polite">
          {monthTitle(month)}
        </p>
        <button
          type="button"
          onClick={() => onMonthChange(shiftMonth(month, 1))}
          aria-label="Next month"
          className={`flex h-11 w-11 items-center justify-center rounded-lg text-[#111827] hover:bg-[#F0FDFA] ${focusRingClass}`}
        >
          <ChevronRight className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center">
        {WEEKDAYS.map((weekday) => (
          <div key={weekday} aria-hidden="true" className="pb-1 text-xs font-medium text-[#4B5563]">
            {weekday}
          </div>
        ))}
        {Array.from({ length: leadingBlanks }, (_, index) => (
          <div key={`blank-${index}`} aria-hidden="true" />
        ))}
        {dates.map((date) => {
          const problem = problems[date];
          const isSelected = date === value;
          const dayNumber = Number(date.slice(8));
          return (
            <button
              key={date}
              id={`${id}-day-${date}`}
              type="button"
              tabIndex={date === tabStop ? 0 : -1}
              // aria-disabled instead of disabled, so the arrow keys can
              // still pass over the day and a screen reader says why.
              aria-disabled={problem ? "true" : undefined}
              aria-pressed={isSelected}
              aria-label={`${longDate(date)}${problem ? `, ${problem.reason}` : ""}`}
              title={problem?.reason}
              onFocus={() => setFocusedDate(date)}
              onKeyDown={(event) => handleKeyDown(event, date)}
              onClick={() => {
                if (!problem) onSelect(date);
              }}
              className={`flex h-11 flex-col items-center justify-center rounded-lg text-sm leading-none ${focusRingClass} ${
                isSelected
                  ? "bg-[#00685F] font-bold text-white"
                  : problem
                    ? "cursor-not-allowed bg-[#F3F4F6] text-[#9CA3AF]"
                    : "text-[#111827] hover:bg-[#F0FDFA]"
              }`}
            >
              {dayNumber}
              {problem?.shortLabel && (
                <span aria-hidden="true" className="mt-0.5 text-[10px] font-medium">
                  {problem.shortLabel}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
