// Time slots are "HH:MM" (24-hour) because that's what the Postgres `time`
// column accepts. The slots for a date are built from the clinic's opening
// hours in lib/clinicHours.js.

// "13:30:00" or "13:30" -> 810
export function timeToMinutes(timeText) {
  const [hours, minutes] = timeText.split(":").map(Number);
  return hours * 60 + minutes;
}

// 810 -> "13:30", the reverse of timeToMinutes.
export function minutesToTime(totalMinutes) {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

// "13:30:00" -> "1:30 PM"
export function formatTime(timeText) {
  if (!timeText) return "";
  const [hours, minutes] = timeText.split(":").map(Number);
  const period = hours >= 12 ? "PM" : "AM";
  const hours12 = hours % 12 === 0 ? 12 : hours % 12;
  return `${hours12}:${String(minutes).padStart(2, "0")} ${period}`;
}

// The database sends "13:30:00" but the dropdowns use "13:30".
export function toSlotValue(timeText) {
  return timeText ? timeText.slice(0, 5) : "";
}

// Build "YYYY-MM-DD" from a Date's own year, month and day (device time
// zone). Right for calendar arithmetic on a date built from parts, like
// new Date(2026, 11, 17 + 1); for the clinic's "today" use
// getClinicDateString, since the device may not be on Manila time.
// toISOString() would use UTC and could give the day before.
export function getLocalDateString(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

// The clinic's own date ("YYYY-MM-DD", Asia/Manila), whatever time zone this
// computer is set to. The database judges "today" by the Manila date (the
// dental chart save functions), so screens that must agree with it use this
// instead of getLocalDateString. "en-CA" formats a date as YYYY-MM-DD.
const clinicDateFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Manila",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function getClinicDateString(date = new Date()) {
  return clinicDateFormat.format(date);
}

// The clinic's time of day as minutes since midnight (Asia/Manila), whatever
// time zone this computer is set to, so "has this slot passed?" agrees with
// the database. hourCycle "h23" makes midnight 0; some engines give "24"
// with hour12: false.
const clinicTimeFormat = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Manila",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export function getClinicMinutesNow(date = new Date()) {
  const parts = clinicTimeFormat.formatToParts(date);
  const hours = Number(parts.find((part) => part.type === "hour").value);
  const minutes = Number(parts.find((part) => part.type === "minute").value);
  return hours * 60 + minutes;
}

// Two spans overlap when each starts before the other ends. Matches the
// database's '[)' rule, so back-to-back bookings are allowed.
export function rangesOverlap(startA, endA, startB, endB) {
  return startA < endB && startB < endA;
}

// A start slot is taken if it falls inside any existing booking.
export function isStartSlotTaken(slotValue, bookedRanges) {
  const slotMinutes = timeToMinutes(slotValue);
  return bookedRanges.some(
    (range) => slotMinutes >= range.startMinutes && slotMinutes < range.endMinutes,
  );
}

// The first free span for a walk-in who is at the desk now: the earliest
// start slot that hasn't passed, whose end (start + duration) is still one
// of today's end slots (so it doesn't run past closing) and that doesn't
// overlap a booking. null when nothing fits today.
// startOptions / endOptions are today's slots (lib/clinicHours.js);
// nowMinutes is minutes since midnight; bookedRanges as in isStartSlotTaken.
export function suggestWalkInSlot(startOptions, endOptions, nowMinutes, durationMinutes, bookedRanges) {
  const endSlotValues = new Set(endOptions.map((slot) => slot.value));

  for (const slot of startOptions) {
    const startMinutes = timeToMinutes(slot.value);
    if (startMinutes < nowMinutes) continue;

    const endMinutes = startMinutes + durationMinutes;
    const endValue = minutesToTime(endMinutes);
    if (!endSlotValues.has(endValue)) continue;

    const overlapsBooking = bookedRanges.some((range) =>
      rangesOverlap(startMinutes, endMinutes, range.startMinutes, range.endMinutes),
    );
    if (overlapsBooking) continue;

    return { startTime: slot.value, endTime: endValue };
  }
  return null;
}

// An end slot is unusable if it's not after the chosen start, or if the
// span from start to this end would cover an existing booking.
export function isEndSlotTaken(slotValue, startValue, bookedRanges) {
  const endMinutes = timeToMinutes(slotValue);
  if (!startValue) {
    return bookedRanges.some(
      (range) => endMinutes > range.startMinutes && endMinutes <= range.endMinutes,
    );
  }
  const startMinutes = timeToMinutes(startValue);
  if (endMinutes <= startMinutes) return true;
  return bookedRanges.some((range) =>
    rangesOverlap(startMinutes, endMinutes, range.startMinutes, range.endMinutes),
  );
}

// The end time to fill in after a start is picked: start + duration, but
// only if that end is one of the date's end slots (so it isn't past
// closing) and the span doesn't run into a booking. null when it doesn't
// fit, so the screen leaves the end for staff to choose.
// endOptions are the date's end slots (lib/clinicHours.js); bookedRanges as
// in isStartSlotTaken.
export function suggestEndTime(startValue, durationMinutes, endOptions, bookedRanges) {
  if (!startValue) return null;

  const endValue = minutesToTime(timeToMinutes(startValue) + durationMinutes);

  const endSlotValues = endOptions.map((slot) => slot.value);
  if (!endSlotValues.includes(endValue)) return null;

  if (isEndSlotTaken(endValue, startValue, bookedRanges)) return null;

  return endValue;
}
