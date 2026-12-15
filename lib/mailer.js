import nodemailer from "nodemailer";

// Sends patient emails through SMTP with nodemailer (Gmail by default).
// Server only: imported by the app/api routes, never by a page, so the mail
// password never reaches the browser. Set these in .env.local and in the
// Vercel project settings:
//   SMTP_USER    the sending address, e.g. toothpeak.clinic@gmail.com
//   SMTP_PASS    a Gmail App Password (not the normal account password)
//   SMTP_HOST    optional, defaults to smtp.gmail.com
//   SMTP_PORT    optional, defaults to 465
//   BOOKING_URL  optional, the public booking form linked from the cancel
//                and decline emails; defaults to the live site.

// The live booking form. Used when BOOKING_URL isn't set, so an email sent
// while testing on localhost never links to a localhost page a patient
// can't open.
export const DEFAULT_BOOKING_URL = "https://toothpeakdental.vercel.app/appointments";

export function bookingUrl() {
  return process.env.BOOKING_URL?.trim() || DEFAULT_BOOKING_URL;
}

export function isMailConfigured() {
  return Boolean(process.env.SMTP_USER && process.env.SMTP_PASS);
}

export function createMailTransport() {
  const port = Number(process.env.SMTP_PORT || 465);
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST || "smtp.gmail.com",
    port,
    secure: port === 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  });
}

// email: { subject, text, html } from lib/patientEmails.js. The transport
// is passed in so tests can use nodemailer's JSON transport, which sends
// nothing.
export function sendPatientEmail(transport, to, email) {
  return transport.sendMail({
    from: `"ToothPeak Dental Clinic" <${process.env.SMTP_USER}>`,
    to,
    subject: email.subject,
    text: email.text,
    html: email.html,
  });
}

// What to log when a send fails. Only the codes: an SMTP error's message can
// repeat the recipient's address.
export function describeSendError(sendError) {
  return `code: ${sendError?.code ?? "unknown"}, SMTP status: ${sendError?.responseCode ?? "none"}`;
}

// The email after a cancel or decline that has already been saved. Never
// throws, so a mail problem can't undo or block the status change. Resolves
// to what happened, for the notice staff see:
//   "past_date"  the visit's date is before today (clinic time): cleaning up
//                old data sends nothing
//   "no_email"   no address on file
//   "sent"
//   "failed"     mail isn't configured, or the send failed (logged)
// date: "YYYY-MM-DD"; today: the clinic's date, from getClinicDateString.
// transport: leave out to send through SMTP; tests pass a JSON transport.
export async function sendStatusChangeEmail({ to, date, today, email, logLabel, transport }) {
  if (date < today) return "past_date";
  const address = typeof to === "string" ? to.trim() : "";
  if (address === "") return "no_email";
  if (!transport && !isMailConfigured()) {
    console.error(`${logLabel}: no email sent, SMTP_USER or SMTP_PASS is not set.`);
    return "failed";
  }
  try {
    await sendPatientEmail(transport ?? createMailTransport(), address, email);
    return "sent";
  } catch (sendError) {
    console.error(`${logLabel}: the email wasn't sent (${describeSendError(sendError)}).`);
    return "failed";
  }
}
