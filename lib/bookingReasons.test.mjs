// Checks that the booking form's reasons (lib/bookingReasons.js) match the
// database's list, public.allowed_booking_reasons(), in the newest
// migration that defines it, so a reason can't be offered that the
// database would refuse with "Invalid reason for visit".
// Run with: node --test lib/bookingReasons.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import {
  BOOKING_REASONS,
  BOOKING_REASON_MINUTES,
  MAX_BOOKING_REASONS,
  REASON_SEPARATOR,
  estimateBookingMinutes,
  formatDuration,
} from "./bookingReasons.js";

const MIGRATIONS = new URL("../supabase/migrations/", import.meta.url);

function databaseReasons() {
  // Migration names start with their timestamp, so the last one wins.
  const files = readdirSync(MIGRATIONS).filter((name) => name.endsWith(".sql")).sort();
  for (const name of files.reverse()) {
    const sql = readFileSync(new URL(name, MIGRATIONS), "utf8");
    const definition = sql.match(/function public\.allowed_booking_reasons\(\)[\s\S]*?array\[([\s\S]*?)\]::text\[\]/);
    if (definition) {
      return [...definition[1].matchAll(/'((?:[^']|'')*)'/g)].map((match) => match[1].replaceAll("''", "'"));
    }
  }
  throw new Error("No migration defines public.allowed_booking_reasons()");
}

function databaseMaxReasons() {
  // Only the newest definition counts, as above: an older migration's limit
  // no longer applies once a later one replaces the function.
  const files = readdirSync(MIGRATIONS).filter((name) => name.endsWith(".sql")).sort();
  for (const name of files.reverse()) {
    const sql = readFileSync(new URL(name, MIGRATIONS), "utf8");
    if (sql.includes("function public.submit_appointment_request(")) {
      const limit = sql.match(/cardinality\(string_to_array\(p_reason, ', '\)\) > (\d+)/);
      if (!limit) {
        throw new Error(`${name} defines submit_appointment_request without the "cardinality(...) > N" reasons limit`);
      }
      return Number(limit[1]);
    }
  }
  throw new Error("No migration defines public.submit_appointment_request()");
}

test("the form's reasons are exactly the database's, in the same order", () => {
  assert.deepEqual(BOOKING_REASONS, databaseReasons());
});

test("the form allows as many reasons as the database accepts", () => {
  assert.equal(MAX_BOOKING_REASONS, databaseMaxReasons());
});

test("no reason contains the separator the reasons are joined with", () => {
  for (const reason of BOOKING_REASONS) assert.ok(!reason.includes(REASON_SEPARATOR), reason);
});

test("every reason the form offered before is still accepted", () => {
  const earlier = [
    "General Checkup & Cleaning",
    "Teeth Whitening",
    "Dental Filling",
    "Root Canal Treatment",
    "Tooth Extraction",
    "Braces / Orthodontics Consultation",
    "Dental Implant Consultation",
    "Other / Not Sure",
  ];
  for (const reason of earlier) assert.ok(databaseReasons().includes(reason), reason);
});

test("every reason has an estimated time, and no time is for a reason that doesn't exist", () => {
  assert.deepEqual(Object.keys(BOOKING_REASON_MINUTES).sort(), [...BOOKING_REASONS].sort());
  for (const reason of BOOKING_REASONS) assert.ok(BOOKING_REASON_MINUTES[reason] > 0, reason);
});

test("several reasons take the sum of their times, and a visit is at least 30 minutes", () => {
  assert.equal(estimateBookingMinutes(["Dental Filling", "Root Canal Treatment"]), 150);
  assert.equal(estimateBookingMinutes(["General Checkup & Cleaning"]), 30);
  assert.equal(estimateBookingMinutes([]), 30);
});

test("durations read as hours and minutes", () => {
  assert.equal(formatDuration(30), "30 min");
  assert.equal(formatDuration(60), "1 hr");
  assert.equal(formatDuration(90), "1 hr 30 min");
  assert.equal(formatDuration(120), "2 hr");
  assert.equal(formatDuration(150), "2 hr 30 min");
});
