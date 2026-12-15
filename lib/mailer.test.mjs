// Checks when a cancel or decline email is sent, through nodemailer's JSON
// transport: it builds the message but sends nothing, so no real email goes
// out. Run with: node --test lib/mailer.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import nodemailer from "nodemailer";
import { bookingUrl, DEFAULT_BOOKING_URL, sendPatientEmail, sendStatusChangeEmail } from "./mailer.js";
import { buildCancelledAppointmentEmail } from "./patientEmails.js";

const TODAY = "2026-12-15";

const email = buildCancelledAppointmentEmail({
  patientName: "Maria Santos",
  appointmentDate: "2026-12-16",
  startTime: "09:00:00",
  endTime: "10:00:00",
  reason: "Dentist away",
  bookingUrl: DEFAULT_BOOKING_URL,
});

// A JSON transport that records what it was asked to send.
function recordingTransport() {
  const transport = nodemailer.createTransport({ jsonTransport: true });
  const sent = [];
  const sendMail = transport.sendMail.bind(transport);
  transport.sendMail = async (message) => {
    const info = await sendMail(message);
    sent.push(JSON.parse(info.message));
    return info;
  };
  return { transport, sent };
}

// A transport whose every send fails, like a rejected SMTP login.
const failingTransport = {
  sendMail: async () => {
    const error = new Error("Invalid login: patient@example.com");
    error.code = "EAUTH";
    error.responseCode = 535;
    throw error;
  },
};

test("sends one message to the patient with the email's subject, text and HTML", async () => {
  const { transport, sent } = recordingTransport();
  const outcome = await sendStatusChangeEmail({
    to: " patient@example.com ",
    date: "2026-12-16",
    today: TODAY,
    email,
    logLabel: "test",
    transport,
  });
  assert.equal(outcome, "sent");
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0].to, [{ address: "patient@example.com", name: "" }]);
  assert.equal(sent[0].subject, "Your ToothPeak appointment has been cancelled");
  assert.equal(sent[0].text, email.text);
  assert.equal(sent[0].html, email.html);
  assert.match(sent[0].from.name, /ToothPeak Dental Clinic/);
});

test("today's date still sends", async () => {
  const { transport, sent } = recordingTransport();
  const outcome = await sendStatusChangeEmail({ to: "p@example.com", date: TODAY, today: TODAY, email, logLabel: "test", transport });
  assert.equal(outcome, "sent");
  assert.equal(sent.length, 1);
});

test("a past date sends nothing", async () => {
  const { transport, sent } = recordingTransport();
  const outcome = await sendStatusChangeEmail({ to: "p@example.com", date: "2026-12-14", today: TODAY, email, logLabel: "test", transport });
  assert.equal(outcome, "past_date");
  assert.equal(sent.length, 0);
});

test("no address on file sends nothing", async () => {
  for (const to of [null, undefined, "", "   "]) {
    const { transport, sent } = recordingTransport();
    const outcome = await sendStatusChangeEmail({ to, date: "2026-12-16", today: TODAY, email, logLabel: "test", transport });
    assert.equal(outcome, "no_email");
    assert.equal(sent.length, 0);
  }
});

test("a failed send resolves to failed, never throws, and doesn't log the address", async (t) => {
  const logged = [];
  t.mock.method(console, "error", (...args) => logged.push(args.join(" ")));
  const outcome = await sendStatusChangeEmail({
    to: "patient@example.com",
    date: "2026-12-16",
    today: TODAY,
    email,
    logLabel: "Cancelled appointment test",
    transport: failingTransport,
  });
  assert.equal(outcome, "failed");
  assert.equal(logged.length, 1);
  assert.match(logged[0], /code: EAUTH, SMTP status: 535/);
  assert.ok(!logged[0].includes("patient@example.com"));
});

test("without SMTP settings and no transport given, nothing is sent and it says failed", async (t) => {
  const saved = { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS };
  delete process.env.SMTP_USER;
  delete process.env.SMTP_PASS;
  t.after(() => {
    if (saved.user !== undefined) process.env.SMTP_USER = saved.user;
    if (saved.pass !== undefined) process.env.SMTP_PASS = saved.pass;
  });
  t.mock.method(console, "error", () => {});
  const outcome = await sendStatusChangeEmail({ to: "p@example.com", date: "2026-12-16", today: TODAY, email, logLabel: "test" });
  assert.equal(outcome, "failed");
});

test("sendPatientEmail sends from the clinic's address", async (t) => {
  const saved = process.env.SMTP_USER;
  process.env.SMTP_USER = "clinic@example.com";
  t.after(() => {
    if (saved === undefined) delete process.env.SMTP_USER;
    else process.env.SMTP_USER = saved;
  });
  const { transport, sent } = recordingTransport();
  await sendPatientEmail(transport, "p@example.com", email);
  assert.deepEqual(sent[0].from, { address: "clinic@example.com", name: "ToothPeak Dental Clinic" });
});

test("BOOKING_URL: the live booking form unless set", (t) => {
  const saved = process.env.BOOKING_URL;
  t.after(() => {
    if (saved === undefined) delete process.env.BOOKING_URL;
    else process.env.BOOKING_URL = saved;
  });
  delete process.env.BOOKING_URL;
  assert.equal(bookingUrl(), "https://toothpeakdental.vercel.app/appointments");
  process.env.BOOKING_URL = "  ";
  assert.equal(bookingUrl(), DEFAULT_BOOKING_URL);
  process.env.BOOKING_URL = "https://example.com/book";
  assert.equal(bookingUrl(), "https://example.com/book");
});
