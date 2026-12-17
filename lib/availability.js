import { getClinicDateString, getClinicMinutesNow, rangesOverlap, timeToMinutes } from "./appointmentTimes.js";

// Which of the public form's time windows can still be asked for on a date.
// The database makes the same check when the request is sent
// (submit_appointment_request, migration 20261215120000), so a page left
// open can't ask for a time that was booked in the meantime.

// label is also the value saved; the database accepts exactly these three.
export const TIME_WINDOWS = [
  { label: "Morning (9:00 AM - 11:00 AM)", startTime: "09:00", endTime: "11:00" },
  { label: "Midday (11:00 AM - 2:00 PM)", startTime: "11:00", endTime: "14:00" },
  { label: "Afternoon (2:00 PM - 5:00 PM)", startTime: "14:00", endTime: "17:00" },
];

// get_booked_slots rows ({ appointment_date, start_time, end_time }), each a
// booking or a clinic closure (a whole day comes as 00:00-24:00) ->
// { "2026-12-16": [{ startMinutes, endMinutes }, ...] }
export function groupBookedSlots(rows) {
  const byDate = {};
  for (const row of rows) {
    const ranges = (byDate[row.appointment_date] ??= []);
    ranges.push({ startMinutes: timeToMinutes(row.start_time), endMinutes: timeToMinutes(row.end_time) });
  }
  return byDate;
}

// Each window is split into half-hour slots, the same steps the dashboard
// books in: Morning has 4 (9:00, 9:30, 10:00, 10:30), Midday and Afternoon
// 6 each. The database counts them the same way
// (free_booking_slots_in_window, migration 20261215130000).
const SLOT_MINUTES = 30;

// The start of each half-hour slot in a window, in minutes since midnight.
function slotStarts(timeWindow) {
  const starts = [];
  for (
    let minutes = timeToMinutes(timeWindow.startTime);
    minutes + SLOT_MINUTES <= timeToMinutes(timeWindow.endTime);
    minutes += SLOT_MINUTES
  ) {
    starts.push(minutes);
  }
  return starts;
}

// True when the half-hour slot starting at startMinutes is inside the day's
// opening hours. hours is null until they have loaded: then every slot counts.
function isWithinHours(startMinutes, hours) {
  if (!hours) return true;
  return (
    startMinutes >= timeToMinutes(hours.openTime) &&
    startMinutes + SLOT_MINUTES <= timeToMinutes(hours.closeTime)
  );
}

// { [label]: "open" | "passed" | "booked" | "closed" } for one date.
// A slot is taken when a booking overlaps it, start included and end
// excluded: a 10:00-10:30 booking takes the 10:00 slot only. On today's
// date a slot that has started is gone too, as in the dashboard.
// - "open": at least one slot is free, so the window can be asked for.
// - "passed": every slot has started (today only).
// - "booked": no free slot, and at least one was taken by a booking.
// - "closed": the window is outside the day's opening hours (Settings).
// hours: the date's { openTime, closeTime } (hoursForDate), or null.
// bookedByDate is null while the bookings are loading or if they couldn't
// be loaded: then only "passed" is known, and the database checks the rest.
export function windowStatuses(dateString, bookedByDate, now, hours = null) {
  // Clinic (Manila) date and time, so a visitor whose device is on another
  // time zone sees the same passed windows the database enforces.
  const isToday = dateString === getClinicDateString(now);
  const nowMinutes = getClinicMinutesNow(now);
  const bookedRanges = bookedByDate?.[dateString] ?? [];
  const statuses = {};
  for (const timeWindow of TIME_WINDOWS) {
    const slotsInHours = slotStarts(timeWindow).filter((start) => isWithinHours(start, hours));
    const remaining = slotsInHours.filter((start) => !isToday || start >= nowMinutes);
    const hasFreeSlot = remaining.some(
      (start) =>
        !bookedRanges.some((range) =>
          rangesOverlap(start, start + SLOT_MINUTES, range.startMinutes, range.endMinutes),
        ),
    );
    if (slotsInHours.length === 0) {
      statuses[timeWindow.label] = "closed";
    } else if (remaining.length === 0) {
      statuses[timeWindow.label] = "passed";
    } else if (hasFreeSlot) {
      statuses[timeWindow.label] = "open";
    } else {
      statuses[timeWindow.label] = "booked";
    }
  }
  return statuses;
}

// True when no window has a free slot left and at least one is booked: the
// date shows "Full" and can't be picked. On a later date that means all
// three windows are booked; on today, windows that have passed count as
// gone too. A date whose windows have all only passed isn't full but over:
// see hasNoTimesLeft.
export function isDateFullyBooked(dateString, bookedByDate, now, hours = null) {
  const statuses = Object.values(windowStatuses(dateString, bookedByDate, now, hours));
  return statuses.includes("booked") && !statuses.includes("open");
}

// True when every window has passed or is outside the opening hours, without
// any being booked: today late in the afternoon, after the last bookable
// half hour but before closing. The database refuses such a date, so the
// form says so when the date is picked instead of after sending.
export function hasNoTimesLeft(dateString, bookedByDate, now, hours = null) {
  const statuses = Object.values(windowStatuses(dateString, bookedByDate, now, hours));
  return statuses.every((status) => status === "passed" || status === "closed");
}

// True when a dentist closed the clinic for the whole date. get_booked_slots
// sends a whole-day closure as 00:00-24:00, and no booking can look like
// that (bookings stay inside clinic hours), so the form can show the day as
// closed, like a weekly closed day, without the database saying which rows
// are closures. A part-day closure can't be told from bookings, so its
// windows still read as booked.
export function isDateClosedAllDay(dateString, bookedByDate) {
  return hasWholeDayClosure(bookedByDate?.[dateString] ?? []);
}

// The same 00:00-24:00 check for screens that already hold one date's
// booked ranges as a plain array, so the rule is written only here.
export function hasWholeDayClosure(bookedRanges) {
  return bookedRanges.some((range) => range.startMinutes === 0 && range.endMinutes === 24 * 60);
}

// "2026-12" -> the first and last dates of that month, "2026-12-01" and
// "2026-12-31", for one get_booked_slots call.
export function monthDateRange(monthString) {
  const [year, month] = monthString.split("-").map(Number);
  const lastDay = new Date(year, month, 0).getDate();
  return { from: `${monthString}-01`, to: `${monthString}-${String(lastDay).padStart(2, "0")}` };
}
