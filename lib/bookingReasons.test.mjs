// Checks that the booking form's reasons (lib/bookingReasons.js) match the
// database's list, public.allowed_booking_reasons(), in the newest
// migration that defines it, so a reason can't be offered that the
// database would refuse with "Invalid reason for visit".
// Run with: node --test lib/bookingReasons.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { BOOKING_REASONS, REASON_SEPARATOR } from "./bookingReasons.js";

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

test("the form's reasons are exactly the database's, in the same order", () => {
  assert.deepEqual(BOOKING_REASONS, databaseReasons());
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
