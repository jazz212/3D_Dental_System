// Checks the patient emails' subjects and bodies (lib/patientEmails.js):
// the reason line, HTML escaping, and that the confirmation email is the
// same as before it moved out of its route.
// Run with: node --test lib/patientEmails.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildCancelledAppointmentEmail,
  buildConfirmationEmail,
  buildDeclinedRequestEmail,
  cleanReason,
  escapeHtml,
  isValidReason,
  REASON_MAX_LENGTH,
} from "./patientEmails.js";
import { CLINIC_ADDRESS, CLINIC_PHONE } from "./clinicContact.js";

const BOOKING_URL = "https://toothpeakdental.vercel.app/appointments";

const cancelled = (overrides = {}) =>
  buildCancelledAppointmentEmail({
    patientName: "Maria Santos",
    appointmentDate: "2026-12-16",
    startTime: "09:00:00",
    endTime: "10:00:00",
    reason: null,
    bookingUrl: BOOKING_URL,
    ...overrides,
  });

const declined = (overrides = {}) =>
  buildDeclinedRequestEmail({
    patientName: "Maria Santos",
    preferredDate: "2026-12-16",
    timeWindow: "Morning (9:00 AM - 11:00 AM)",
    reason: null,
    bookingUrl: BOOKING_URL,
    ...overrides,
  });

test("the confirmation email is unchanged", () => {
  const email = buildConfirmationEmail("Maria Santos", {
    appointment_date: "2026-12-16",
    start_time: "13:30:00",
    end_time: "14:00:00",
    service: "Consultation",
  });
  assert.equal(email.subject, "Your ToothPeak appointment is confirmed");
  assert.equal(
    email.text,
    [
      "Hi Maria Santos,",
      "",
      "Your appointment at ToothPeak Dental Clinic is confirmed.",
      "",
      "Date: Wednesday, December 16, 2026",
      "Time: 1:30 PM - 2:00 PM",
      "Service: Consultation",
      "",
      "See you then!",
    ].join("\n"),
  );
  assert.equal(
    email.html,
    `
    <p>Hi Maria Santos,</p>
    <p>Your appointment at ToothPeak Dental Clinic is confirmed.</p>
    <p>
      <strong>Date:</strong> Wednesday, December 16, 2026<br />
      <strong>Time:</strong> 1:30 PM - 2:00 PM<br />
      <strong>Service:</strong> Consultation
    </p>
    <p>See you then!</p>
  `,
  );
});

test("cancelled email: subject, date and time, booking link and clinic contact", () => {
  const email = cancelled();
  assert.equal(email.subject, "Your ToothPeak appointment has been cancelled");
  assert.match(email.text, /^Hi Maria Santos,/);
  assert.match(email.text, /has been cancelled/);
  assert.match(email.text, /Date: Wednesday, December 16, 2026/);
  assert.match(email.text, /Time: 9:00 AM - 10:00 AM/);
  assert.ok(email.text.includes(BOOKING_URL));
  assert.ok(email.text.includes(CLINIC_PHONE));
  assert.ok(email.text.includes(CLINIC_ADDRESS));
  assert.ok(email.html.includes(`href="${BOOKING_URL}"`));
  assert.ok(email.html.includes("Wednesday, December 16, 2026"));
});

test("declined email: subject, requested date and window, booking link and phone", () => {
  const email = declined();
  assert.equal(email.subject, "Update on your ToothPeak appointment request");
  assert.match(email.text, /can't accommodate/);
  assert.match(email.text, /Requested: Wednesday, December 16, 2026, Morning \(9:00 AM - 11:00 AM\)/);
  assert.ok(email.text.includes(BOOKING_URL));
  assert.ok(email.text.includes(CLINIC_PHONE));
  assert.ok(email.html.includes(`href="${BOOKING_URL}"`));
});

test("declined email without a time window names only the date", () => {
  const email = declined({ timeWindow: null });
  assert.match(email.text, /Requested: Wednesday, December 16, 2026\n/);
  assert.ok(!email.text.includes("null"));
});

test("no reason: no reason line at all", () => {
  for (const reason of [null, undefined, "", "   "]) {
    for (const email of [cancelled({ reason }), declined({ reason })]) {
      assert.ok(!email.text.includes("Note from the clinic"), `text with reason ${JSON.stringify(reason)}`);
      assert.ok(!email.html.includes("Note from the clinic"), `html with reason ${JSON.stringify(reason)}`);
    }
  }
});

test("a reason is included, trimmed", () => {
  const email = cancelled({ reason: "  The dentist is away that day.  " });
  assert.match(email.text, /Note from the clinic: The dentist is away that day\.\n/);
  assert.ok(email.html.includes("<strong>Note from the clinic:</strong> The dentist is away that day."));
});

test("a reason and a patient name are escaped in the HTML", () => {
  const email = declined({
    patientName: `<b>Eve</b> & "Co"`,
    reason: `<script>alert("x")</script> & <a href="https://evil.example">click</a>`,
  });
  assert.ok(!email.html.includes("<script>"));
  assert.ok(!email.html.includes("<b>Eve</b>"));
  assert.ok(!email.html.includes(`<a href="https://evil.example">`));
  assert.ok(email.html.includes("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &lt;a href="));
  assert.ok(email.html.includes("Hi &lt;b&gt;Eve&lt;/b&gt; &amp; &quot;Co&quot;,"));
});

test("emails carry no internal ids, status codes, service or notes", () => {
  for (const email of [cancelled({ reason: "Rescheduling" }), declined({ reason: "Fully booked" })]) {
    const whole = `${email.subject}\n${email.text}\n${email.html}`;
    for (const word of ["cancelled_", "status", "requested", "confirmed", "Service:", "uuid"]) {
      assert.ok(!whole.includes(word), `found "${word}"`);
    }
  }
});

test("reason rules: optional, at most 300 characters once trimmed", () => {
  assert.equal(REASON_MAX_LENGTH, 300);
  assert.equal(isValidReason(undefined), true);
  assert.equal(isValidReason(null), true);
  assert.equal(isValidReason(""), true);
  assert.equal(isValidReason("x".repeat(300)), true);
  assert.equal(isValidReason(` ${"x".repeat(300)} `), true);
  assert.equal(isValidReason("x".repeat(301)), false);
  assert.equal(isValidReason(42), false);
  assert.equal(cleanReason("   "), null);
  assert.equal(cleanReason(" ok "), "ok");
});

test("escapeHtml covers the five HTML special characters", () => {
  assert.equal(escapeHtml(`<a href="x">'&'</a>`), "&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;");
});
