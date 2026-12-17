import { supabase } from "@/lib/supabase";
import { describeError } from "@/lib/errorLogging";
import {
  formatTime,
  getClinicDateString,
  getClinicMinutesNow,
  getLocalDateString,
  minutesToTime,
  timeToMinutes,
} from "@/lib/appointmentTimes";

// The clinic's opening hours come from one place: Settings -> Operating
// Hours (clinic_settings.operating_hours). Every booking form builds its
// time choices from them here, and the database refuses anything outside
// them (trigger check_booking_within_clinic_hours), so the two always agree.
// Saved format, one entry per day:
// [{ day: "Tuesday", isOpen: true, openTime: "09:00", closeTime: "17:00" }, ...]

// Bookings are made in half-hour steps.
const SLOT_MINUTES = 30;

// Date.getDay() numbers the week from Sunday (0).
const DAY_NAMES_FROM_SUNDAY = [
  "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday",
];

// Read through a database function rather than the table, because the
// public booking form (signed out) needs the hours too.
export async function fetchClinicHours() {
  const { data, error } = await supabase.rpc("get_operating_hours");
  if (error) {
    console.error("Could not load the clinic's opening hours:", describeError(error));
    throw error;
  }
  return data || [];
}

// "2026-11-24" -> "Tuesday". Read from the date's own parts, so the time
// zone can't shift it to the day before.
export function dayNameOf(dateString) {
  const [year, month, day] = dateString.split("-").map(Number);
  return DAY_NAMES_FROM_SUNDAY[new Date(year, month - 1, day).getDay()];
}

// The hours for one date. A day missing from the settings counts as closed,
// the same rule as the database.
export function hoursForDate(weekHours, dateString) {
  const dayName = dayNameOf(dateString);
  const saved = weekHours.find((dayHours) => dayHours.day === dayName);
  if (!saved || !saved.isOpen) {
    return { dayName, isOpen: false, openTime: null, closeTime: null };
  }
  return { dayName, isOpen: true, openTime: saved.openTime, closeTime: saved.closeTime };
}

// Every half hour from `fromMinutes` to `toMinutes`, both included.
function buildSlots(fromMinutes, toMinutes) {
  const slots = [];
  for (let minutes = fromMinutes; minutes <= toMinutes; minutes += SLOT_MINUTES) {
    const value = minutesToTime(minutes);
    slots.push({ value, label: formatTime(value) });
  }
  return slots;
}

// The start and end choices for one date. A visit starts no earlier than
// opening and ends no later than closing. On today's date, start times that
// have already passed are marked isPast so the form can grey them out: the
// database refuses a start time before "now" (clinic time).
export function slotOptionsForDate(weekHours, dateString, now) {
  const hours = hoursForDate(weekHours, dateString);
  if (!hours.isOpen) {
    return { ...hours, startOptions: [], endOptions: [] };
  }
  const openMinutes = timeToMinutes(hours.openTime);
  const closeMinutes = timeToMinutes(hours.closeTime);
  const isToday = dateString === getClinicDateString(now);
  const nowMinutes = getClinicMinutesNow(now);

  const startOptions = buildSlots(openMinutes, closeMinutes - SLOT_MINUTES).map((slot) => ({
    ...slot,
    isPast: isToday && timeToMinutes(slot.value) < nowMinutes,
  }));
  const endOptions = buildSlots(openMinutes + SLOT_MINUTES, closeMinutes);
  return { ...hours, startOptions, endOptions };
}

// "Tuesday to Saturday" (or "Monday, Wednesday to Friday"): the open days,
// Monday first, with neighbouring days joined. For the public form's hint.
export function describeOpenDays(weekHours) {
  const mondayFirst = [...DAY_NAMES_FROM_SUNDAY.slice(1), DAY_NAMES_FROM_SUNDAY[0]];
  const runs = [];
  let currentRun = [];
  for (const dayName of mondayFirst) {
    const isOpen = weekHours.some((dayHours) => dayHours.day === dayName && dayHours.isOpen);
    if (isOpen) {
      currentRun.push(dayName);
    } else if (currentRun.length > 0) {
      runs.push(currentRun);
      currentRun = [];
    }
  }
  if (currentRun.length > 0) runs.push(currentRun);
  return runs
    .map((run) => (run.length === 1 ? run[0] : `${run[0]} to ${run[run.length - 1]}`))
    .join(", ");
}

// Saved hours only count when at least one day is set as open. False while
// loading, if loading failed, or when no day is open; the public pages then
// show the usual hours text instead of "closed every day".
export function hasAnyOpenDay(weekHours) {
  return Boolean(weekHours) && weekHours.some((dayHours) => dayHours.isOpen);
}

// The public pages' two lines, from the saved hours:
//   hoursText:  "Tue – Sat, 9:00 AM – 5:00 PM" (days in a row with the same
//               hours are joined; different hours are separated by "; ")
//   closedText: "Closed Sunday and Monday" ("" when open every day)
export function describeWeekHours(weekHours) {
  const mondayFirst = [...DAY_NAMES_FROM_SUNDAY.slice(1), DAY_NAMES_FROM_SUNDAY[0]];
  const shortName = (dayName) => dayName.slice(0, 3);
  const openDayHours = (dayName) =>
    weekHours.find((dayHours) => dayHours.day === dayName && dayHours.isOpen) || null;

  // Neighbouring open days with the same hours form one run.
  const runs = [];
  let currentRun = null;
  for (const dayName of mondayFirst) {
    const dayHours = openDayHours(dayName);
    const sameAsRun =
      currentRun &&
      dayHours &&
      dayHours.openTime === currentRun.openTime &&
      dayHours.closeTime === currentRun.closeTime;
    if (sameAsRun) {
      currentRun.lastDay = dayName;
    } else {
      if (currentRun) runs.push(currentRun);
      currentRun = dayHours
        ? { firstDay: dayName, lastDay: dayName, openTime: dayHours.openTime, closeTime: dayHours.closeTime }
        : null;
    }
  }
  if (currentRun) runs.push(currentRun);

  const hoursText = runs
    .map((run) => {
      const days =
        run.firstDay === run.lastDay
          ? shortName(run.firstDay)
          : `${shortName(run.firstDay)} – ${shortName(run.lastDay)}`;
      return `${days}, ${formatTime(run.openTime)} – ${formatTime(run.closeTime)}`;
    })
    .join("; ");

  // Listed from Sunday, as the pages always have ("Sunday and Monday").
  const closedDays = DAY_NAMES_FROM_SUNDAY.filter((dayName) => !openDayHours(dayName));
  const closedText =
    closedDays.length === 0
      ? ""
      : closedDays.length === 1
        ? `Closed ${closedDays[0]}`
        : `Closed ${closedDays.slice(0, -1).join(", ")} and ${closedDays[closedDays.length - 1]}`;

  return { hoursText, closedText };
}

// The home page's "today" status, from the saved hours and the clinic's clock
// (Manila time), whatever time zone the visitor's device is set to:
//   during opening hours -> { isOpenNow: true,  headline: "Open now",   detail: "Until 5:00 PM today" }
//   before opening       -> { isOpenNow: false, headline: "Closed now", detail: "Opens today at 9:00 AM" }
//   after closing, or a closed day -> the detail names the next open day.
export function describeTodayStatus(weekHours, now) {
  const today = hoursForDate(weekHours, getClinicDateString(now));
  const nowMinutes = getClinicMinutesNow(now);

  if (today.isOpen && nowMinutes < timeToMinutes(today.closeTime)) {
    if (nowMinutes >= timeToMinutes(today.openTime)) {
      return { isOpenNow: true, headline: "Open now", detail: `Until ${formatTime(today.closeTime)} today` };
    }
    return { isOpenNow: false, headline: "Closed now", detail: `Opens today at ${formatTime(today.openTime)}` };
  }

  return { isOpenNow: false, headline: "Closed now", detail: describeNextOpening(weekHours, now) };
}

// "Opens tomorrow at 9:00 AM" or "Opens Tuesday at 9:00 AM": the first open
// day after today, looking up to a week ahead.
function describeNextOpening(weekHours, now) {
  // Start from the clinic's date, then count days on its parts only (as
  // dayNameOf does), so the device's time zone can't shift the day.
  const [year, month, day] = getClinicDateString(now).split("-").map(Number);
  for (let daysAhead = 1; daysAhead <= 7; daysAhead += 1) {
    const date = new Date(year, month - 1, day + daysAhead);
    const hours = hoursForDate(weekHours, getLocalDateString(date));
    if (hours.isOpen) {
      const when = daysAhead === 1 ? "tomorrow" : hours.dayName;
      return `Opens ${when} at ${formatTime(hours.openTime)}`;
    }
  }
  return "Call us to ask when we next open";
}

// What staff read when the chosen date is a closed day.
export function closedDayMessage(dayName) {
  return `The clinic is closed on ${dayName}s. Pick another date.`;
}
