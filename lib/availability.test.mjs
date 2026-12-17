// Checks which public booking windows are open, booked or passed, and when
// a whole date counts as fully booked (lib/availability.js). A window is
// booked only when none of its half-hour slots is free.
// Run with: node --test lib/availability.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { groupBookedSlots, hasNoTimesLeft, hasWholeDayClosure, isDateClosedAllDay, isDateFullyBooked, monthDateRange, windowStatuses } from "./availability.js";

const MORNING = "Morning (9:00 AM - 11:00 AM)";
const MIDDAY = "Midday (11:00 AM - 2:00 PM)";
const AFTERNOON = "Afternoon (2:00 PM - 5:00 PM)";

// A day before the dates below, so nothing counts as passed. Times are
// fixed Manila instants (+08:00) so the tests give the same result whatever
// time zone the computer running them is in.
const EARLIER = new Date("2026-12-01T08:00:00+08:00");

// Bookings on Dec 16, as "HH:MM:SS" pairs like the database sends.
function booked(...slots) {
  return groupBookedSlots(
    slots.map(([start_time, end_time]) => ({ appointment_date: "2026-12-16", start_time, end_time })),
  );
}

function statusesOn(bookedByDate, now = EARLIER) {
  return windowStatuses("2026-12-16", bookedByDate, now);
}

test("Dec 16 with 10:00-10:30 and 10:30-11:00 booked: Morning still open (9:00-10:00 free), date not full", () => {
  const bookedByDate = booked(["10:00:00", "10:30:00"], ["10:30:00", "11:00:00"]);
  assert.deepEqual(statusesOn(bookedByDate), { [MORNING]: "open", [MIDDAY]: "open", [AFTERNOON]: "open" });
  assert.equal(isDateFullyBooked("2026-12-16", bookedByDate, EARLIER), false);
});

test("a 10:00-11:00 booking (like Dec 18) leaves Morning open: 9:00-10:00 is free", () => {
  assert.equal(statusesOn(booked(["10:00:00", "11:00:00"]))[MORNING], "open");
});

test("a 9:00-11:00 booking makes Morning fully booked, and only Morning", () => {
  assert.deepEqual(statusesOn(booked(["09:00:00", "11:00:00"])), {
    [MORNING]: "booked",
    [MIDDAY]: "open",
    [AFTERNOON]: "open",
  });
});

test("a 9:00-17:00 booking fills all three windows, so the date is full", () => {
  const bookedByDate = booked(["09:00:00", "17:00:00"]);
  assert.deepEqual(statusesOn(bookedByDate), { [MORNING]: "booked", [MIDDAY]: "booked", [AFTERNOON]: "booked" });
  assert.equal(isDateFullyBooked("2026-12-16", bookedByDate, EARLIER), true);
});

test("two full windows and one free slot in the third: the date is not full", () => {
  const bookedByDate = booked(["09:00:00", "14:00:00"], ["14:00:00", "16:30:00"]);
  assert.deepEqual(statusesOn(bookedByDate), { [MORNING]: "booked", [MIDDAY]: "booked", [AFTERNOON]: "open" });
  assert.equal(isDateFullyBooked("2026-12-16", bookedByDate, EARLIER), false);
});

test("a booking that only partly covers a slot still takes that slot", () => {
  // 9:15-10:45 touches all four Morning slots, so none is free.
  assert.equal(statusesOn(booked(["09:15:00", "10:45:00"]))[MORNING], "booked");
  // 9:30-10:30 covers part of Morning: 9:00 and 10:30 are still free.
  assert.equal(statusesOn(booked(["09:30:00", "10:30:00"]))[MORNING], "open");
});

test("a booking across two windows takes slots in both without filling either", () => {
  assert.deepEqual(statusesOn(booked(["10:00:00", "12:00:00"])), {
    [MORNING]: "open",
    [MIDDAY]: "open",
    [AFTERNOON]: "open",
  });
});

test("back-to-back half-hour bookings filling the window make it fully booked", () => {
  const bookedByDate = booked(
    ["09:00:00", "09:30:00"],
    ["09:30:00", "10:00:00"],
    ["10:00:00", "10:30:00"],
    ["10:30:00", "11:00:00"],
  );
  assert.equal(statusesOn(bookedByDate)[MORNING], "booked");
});

test("back-to-back bookings at a window's edge don't spill into the next window", () => {
  // 10:30-11:00 ends where Midday starts, and 11:00-11:30 starts there.
  const statuses = statusesOn(booked(["10:30:00", "11:00:00"], ["11:00:00", "11:30:00"]));
  assert.deepEqual(statuses, { [MORNING]: "open", [MIDDAY]: "open", [AFTERNOON]: "open" });
});

test("bookings on another date don't take anything", () => {
  const statuses = windowStatuses("2026-12-17", booked(["09:00:00", "17:00:00"]), EARLIER);
  assert.deepEqual(statuses, { [MORNING]: "open", [MIDDAY]: "open", [AFTERNOON]: "open" });
});

test("today: a window whose slots have all started is passed", () => {
  // 10:45: the last Morning slot (10:30) has started.
  const statuses = statusesOn(booked(), new Date("2026-12-16T10:45:00+08:00"));
  assert.deepEqual(statuses, { [MORNING]: "passed", [MIDDAY]: "open", [AFTERNOON]: "open" });
  // 10:30 exactly: the 10:30 slot is still there, as in the dashboard.
  assert.equal(statusesOn(booked(), new Date("2026-12-16T10:30:00+08:00"))[MORNING], "open");
});

test("today: the only slot that hasn't started is booked, so the window is booked", () => {
  // 10:15: only the 10:30 slot is left, and it is taken.
  const statuses = statusesOn(booked(["10:30:00", "11:00:00"]), new Date("2026-12-16T10:15:00+08:00"));
  assert.equal(statuses[MORNING], "booked");
});

test("today: passed windows plus booked windows leave nothing, so the date is full", () => {
  const now = new Date("2026-12-16T12:00:00+08:00"); // noon on Dec 16 in Manila
  const bookedByDate = booked(["12:00:00", "17:00:00"]);
  assert.deepEqual(statusesOn(bookedByDate, now), {
    [MORNING]: "passed",
    [MIDDAY]: "booked",
    [AFTERNOON]: "booked",
  });
  assert.equal(isDateFullyBooked("2026-12-16", bookedByDate, now), true);
});

// A visitor whose device is on UTC: 23:00 UTC on Dec 17 is already 07:00 on
// Dec 18 in Manila, so "today" is Dec 18 and nothing has passed yet.
const UTC_EVENING_DEC_17 = new Date("2026-12-17T23:00:00Z");

test("clinic time: at 23:00 UTC Dec 17, Dec 18 is today in Manila and before opening, so all open", () => {
  assert.deepEqual(windowStatuses("2026-12-18", null, UTC_EVENING_DEC_17), {
    [MORNING]: "open",
    [MIDDAY]: "open",
    [AFTERNOON]: "open",
  });
});

test("clinic time: at 23:00 UTC Dec 17, Dec 17 is not treated as today (no 'passed' at 23:00)", () => {
  assert.deepEqual(windowStatuses("2026-12-17", null, UTC_EVENING_DEC_17), {
    [MORNING]: "open",
    [MIDDAY]: "open",
    [AFTERNOON]: "open",
  });
});

test("clinic time: at 03:30 UTC Dec 18 (11:30 in Manila), Morning has passed on Dec 18", () => {
  const statuses = windowStatuses("2026-12-18", null, new Date("2026-12-18T03:30:00Z"));
  assert.deepEqual(statuses, { [MORNING]: "passed", [MIDDAY]: "open", [AFTERNOON]: "open" });
});

// Clinic closures come from get_booked_slots as rows like bookings; a whole
// day is 00:00-24:00 (migration 20261216140000).
test("a whole-day closure (00:00-24:00) books every window, so the date is full", () => {
  const bookedByDate = booked(["00:00:00", "24:00:00"]);
  assert.deepEqual(statusesOn(bookedByDate), { [MORNING]: "booked", [MIDDAY]: "booked", [AFTERNOON]: "booked" });
  assert.equal(isDateFullyBooked("2026-12-16", bookedByDate, EARLIER), true);
});

test("an afternoon closure (13:00-17:00) books Afternoon; Midday keeps 11:00-13:00 open", () => {
  const bookedByDate = booked(["13:00:00", "17:00:00"]);
  assert.deepEqual(statusesOn(bookedByDate), { [MORNING]: "open", [MIDDAY]: "open", [AFTERNOON]: "booked" });
  assert.equal(isDateFullyBooked("2026-12-16", bookedByDate, EARLIER), false);
});

test("only a 00:00-24:00 range makes the date closed all day; bookings filling the day don't", () => {
  assert.equal(isDateClosedAllDay("2026-12-16", booked(["00:00:00", "24:00:00"])), true);
  assert.equal(isDateClosedAllDay("2026-12-16", booked(["09:00:00", "17:00:00"])), false);
  assert.equal(isDateClosedAllDay("2026-12-16", booked(["13:00:00", "17:00:00"])), false);
  assert.equal(isDateClosedAllDay("2026-12-17", booked(["00:00:00", "24:00:00"])), false);
  assert.equal(isDateClosedAllDay("2026-12-16", null), false);
});

test("hasWholeDayClosure: only a 0-1440 minute range counts as closed all day", () => {
  assert.equal(hasWholeDayClosure([{ startMinutes: 0, endMinutes: 1440 }]), true);
  // Part-day closure (13:00-17:00).
  assert.equal(hasWholeDayClosure([{ startMinutes: 780, endMinutes: 1020 }]), false);
  // A normal booking (10:00-10:30).
  assert.equal(hasWholeDayClosure([{ startMinutes: 600, endMinutes: 630 }]), false);
  assert.equal(hasWholeDayClosure([]), false);
});

test("while bookings are loading (null), only passed windows are known", () => {
  assert.deepEqual(windowStatuses("2026-12-16", null, EARLIER), {
    [MORNING]: "open",
    [MIDDAY]: "open",
    [AFTERNOON]: "open",
  });
  assert.equal(isDateFullyBooked("2026-12-16", null, EARLIER), false);
});

test("a month's date range covers the whole month, leap years included", () => {
  assert.deepEqual(monthDateRange("2026-12"), { from: "2026-12-01", to: "2026-12-31" });
  assert.deepEqual(monthDateRange("2027-02"), { from: "2027-02-01", to: "2027-02-28" });
  assert.deepEqual(monthDateRange("2028-02"), { from: "2028-02-01", to: "2028-02-29" });
});

// The day's opening hours, as hoursForDate gives them.
const HALF_DAY_HOURS = { openTime: "09:00", closeTime: "13:00" };

test("a window outside the day's opening hours is closed; one partly inside stays open", () => {
  assert.deepEqual(windowStatuses("2026-12-16", {}, EARLIER, HALF_DAY_HOURS), {
    [MORNING]: "open",
    [MIDDAY]: "open",
    [AFTERNOON]: "closed",
  });
});

test("only the half hours inside the opening hours count as free", () => {
  // 13:00-14:00 is free but the clinic closes at 13:00, so Midday is taken.
  const bookedByDate = booked(["11:00:00", "13:00:00"]);
  assert.equal(windowStatuses("2026-12-16", bookedByDate, EARLIER, HALF_DAY_HOURS)[MIDDAY], "booked");
});

test("a short day is full once its own hours are booked", () => {
  const bookedByDate = booked(["09:00:00", "13:00:00"]);
  assert.equal(isDateFullyBooked("2026-12-16", bookedByDate, EARLIER, HALF_DAY_HOURS), true);
});

test("after the last bookable half hour today, no times are left, and that isn't 'full'", () => {
  const lateToday = new Date("2026-12-16T16:45:00+08:00");
  assert.equal(hasNoTimesLeft("2026-12-16", {}, lateToday), true);
  assert.equal(isDateFullyBooked("2026-12-16", {}, lateToday), false);
  assert.equal(hasNoTimesLeft("2026-12-16", {}, new Date("2026-12-16T16:15:00+08:00")), false);
});
