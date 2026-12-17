// Checks getClinicDateString: the clinic's date in Manila (UTC+8, no
// daylight saving), whatever time zone the computer running it is in.
// Also checks suggestEndTime: the end filled in after a start is picked.
// Run with: node --test lib/appointmentTimes.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { getClinicDateString, getClinicMinutesNow, suggestEndTime } from "./appointmentTimes.js";

test("late evening in Manila is still the same Manila day", () => {
  // 15:59:59 UTC is 23:59:59 in Manila.
  assert.equal(getClinicDateString(new Date("2026-12-13T15:59:59Z")), "2026-12-13");
});

test("Manila midnight starts the next day while UTC is still on the day before", () => {
  // 16:00 UTC is 00:00 the next day in Manila.
  assert.equal(getClinicDateString(new Date("2026-12-13T16:00:00Z")), "2026-12-14");
});

test("early morning in Manila is the Manila date, not the UTC date", () => {
  // 07:30 in Manila is 23:30 the day before in UTC, the case toISOString() gets wrong.
  assert.equal(getClinicDateString(new Date("2026-12-12T23:30:00Z")), "2026-12-13");
});

test("the new year starts at Manila midnight", () => {
  assert.equal(getClinicDateString(new Date("2026-12-31T16:00:00Z")), "2027-01-01");
  assert.equal(getClinicDateString(new Date("2026-12-31T15:59:59Z")), "2026-12-31");
});

test("a leap day is kept", () => {
  assert.equal(getClinicDateString(new Date("2028-02-29T04:00:00Z")), "2028-02-29");
});

test("with no argument it gives today as YYYY-MM-DD", () => {
  assert.match(getClinicDateString(), /^\d{4}-\d{2}-\d{2}$/);
});

test("getClinicMinutesNow: the Manila time of day, not the device's", () => {
  // 23:00 UTC is 07:00 the next morning in Manila.
  assert.equal(getClinicMinutesNow(new Date("2026-12-17T23:00:00Z")), 420);
  // 03:30 UTC is 11:30 in Manila.
  assert.equal(getClinicMinutesNow(new Date("2026-12-18T03:30:00Z")), 690);
});

test("getClinicMinutesNow: Manila midnight is 0, not 24 hours", () => {
  assert.equal(getClinicMinutesNow(new Date("2026-12-17T16:00:00Z")), 0);
});

// End slots for a 9:00 AM - 5:00 PM day, every half hour, as {value} like
// the dropdown options from lib/clinicHours.js.
const END_OPTIONS = ["09:30", "10:00", "10:30", "11:00", "11:30", "12:00", "12:30", "13:00",
  "13:30", "14:00", "14:30", "15:00", "15:30", "16:00", "16:30", "17:00"].map((value) => ({ value }));

test("suggestEndTime: start + duration when it fits", () => {
  assert.equal(suggestEndTime("10:00", 60, END_OPTIONS, []), "11:00");
});

test("suggestEndTime: null when the end would be past closing", () => {
  assert.equal(suggestEndTime("16:30", 60, END_OPTIONS, []), null);
});

test("suggestEndTime: null when the span runs into a booking", () => {
  const bookedRanges = [{ startMinutes: 630, endMinutes: 690 }]; // 10:30-11:30
  assert.equal(suggestEndTime("10:00", 60, END_OPTIONS, bookedRanges), null);
});

test("suggestEndTime: a booking starting exactly at the end is fine (back-to-back)", () => {
  const bookedRanges = [{ startMinutes: 660, endMinutes: 720 }]; // 11:00-12:00
  assert.equal(suggestEndTime("10:00", 60, END_OPTIONS, bookedRanges), "11:00");
});
