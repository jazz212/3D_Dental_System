// Checks getClinicDateString: the clinic's date in Manila (UTC+8, no
// daylight saving), whatever time zone the computer running it is in.
// Run with: node --test lib/appointmentTimes.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { getClinicDateString } from "./appointmentTimes.js";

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
