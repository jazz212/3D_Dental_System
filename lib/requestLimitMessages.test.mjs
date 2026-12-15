// Checks the two request-limit messages in submit_appointment_request (the
// newest migration that defines it): they name the clinic's number from
// lib/clinicContact.js, so a changed number is caught here, and they no
// longer tell visitors to "wait for our reply" (the limit is about time,
// not about pending requests).
// Run with: node --test lib/requestLimitMessages.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { CLINIC_PHONE } from "./clinicContact.js";

const MIGRATIONS = new URL("../supabase/migrations/", import.meta.url);

function newestSubmitFunction() {
  const files = readdirSync(MIGRATIONS).filter((name) => name.endsWith(".sql")).sort();
  for (const name of files.reverse()) {
    const sql = readFileSync(new URL(name, MIGRATIONS), "utf8");
    // Comments dropped: the header quotes the old wording.
    const code = sql.replace(/--.*$/gm, "");
    if (code.includes("create or replace function public.submit_appointment_request(")) return code;
  }
  throw new Error("No migration defines submit_appointment_request");
}

const sql = newestSubmitFunction();

test("the per-email limit message is about time and names the clinic's number", () => {
  assert.ok(
    sql.includes(
      `raise exception 'You''ve sent several requests from this email in the last hour. Please try again later, or call the clinic at ${CLINIC_PHONE}.';`,
    ),
  );
  assert.ok(!sql.includes("Please wait for our reply"));
});

test("the site-wide limit message names the clinic's number", () => {
  assert.ok(
    sql.includes(
      `raise exception 'We''re receiving a lot of requests right now. Please call the clinic at ${CLINIC_PHONE} to book.';`,
    ),
  );
});

test("the limits themselves are unchanged: 3 per email and 30 overall in a rolling hour", () => {
  assert.match(sql, /where requester_email = v_email\s+and created_at > now\(\) - interval '1 hour'\s+\) >= 3 then/);
  assert.match(sql, /where created_at > now\(\) - interval '1 hour'\s+\) >= 30 then/);
});
