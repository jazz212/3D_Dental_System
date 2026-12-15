import { CLINIC_ADDRESS, CLINIC_PHONE } from "./clinicContact.js";

// The emails ToothPeak sends to patients: what they say, as plain text and
// HTML. No sending here (lib/mailer.js does that), so these can be tested
// without a mail server.
//
// Privacy: only what the patient needs (their name, the date and time, the
// clinic's contact details). Never a diagnosis, treatment, notes, internal
// ids or status codes.

// The longest staff reason a cancel or decline email may carry. The pop-ups
// stop typing there, and the routes refuse anything longer.
export const REASON_MAX_LENGTH = 300;

// Patient names come from the public booking form and reasons are typed by
// staff, so neither may inject HTML into an email.
export function escapeHtml(text) {
  return String(text)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

// "2026-09-22" -> "Tuesday, September 22, 2026". Read and printed as UTC so
// the server's timezone can't shift it to the day before.
export function formatEmailDate(dateText) {
  return new Date(`${dateText}T00:00:00Z`).toLocaleDateString("en-US", {
    timeZone: "UTC",
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

// "13:30:00" -> "1:30 PM"
export function formatEmailTime(timeText) {
  const [hours, minutes] = timeText.split(":").map(Number);
  const period = hours >= 12 ? "PM" : "AM";
  const hours12 = hours % 12 === 0 ? 12 : hours % 12;
  return `${hours12}:${String(minutes).padStart(2, "0")} ${period}`;
}

// A staff reason as it goes into an email: trimmed, and null when there is
// nothing to say, so the email leaves the reason line out.
export function cleanReason(reason) {
  if (typeof reason !== "string") return null;
  const trimmed = reason.trim();
  return trimmed === "" ? null : trimmed;
}

// What a route accepts as a reason: nothing, or text of at most
// REASON_MAX_LENGTH characters once trimmed.
export function isValidReason(reason) {
  return reason == null || (typeof reason === "string" && reason.trim().length <= REASON_MAX_LENGTH);
}

// Sent when staff confirm an online request (send-appointment-confirmation).
// Unchanged from when it was written inside that route.
export function buildConfirmationEmail(patientName, booking) {
  const date = formatEmailDate(booking.appointment_date);
  const time = `${formatEmailTime(booking.start_time)} - ${formatEmailTime(booking.end_time)}`;

  const text = [
    `Hi ${patientName},`,
    "",
    "Your appointment at ToothPeak Dental Clinic is confirmed.",
    "",
    `Date: ${date}`,
    `Time: ${time}`,
    `Service: ${booking.service}`,
    "",
    "See you then!",
  ].join("\n");

  const html = `
    <p>Hi ${escapeHtml(patientName)},</p>
    <p>Your appointment at ToothPeak Dental Clinic is confirmed.</p>
    <p>
      <strong>Date:</strong> ${escapeHtml(date)}<br />
      <strong>Time:</strong> ${escapeHtml(time)}<br />
      <strong>Service:</strong> ${escapeHtml(booking.service)}
    </p>
    <p>See you then!</p>
  `;

  return { subject: "Your ToothPeak appointment is confirmed", text, html };
}

// The end shared by the cancel and decline emails: how to book again, the
// clinic's contact details, and the optional note from staff before them.
function closingParts({ reason, bookingUrl }) {
  const note = cleanReason(reason);
  const text = [
    ...(note ? [`Note from the clinic: ${note}`, ""] : []),
    `To book a new appointment, send a request here: ${bookingUrl}`,
    `Or call us at ${CLINIC_PHONE}.`,
    "",
    "ToothPeak Dental Clinic",
    CLINIC_ADDRESS,
  ];
  const html = `
    ${note ? `<p><strong>Note from the clinic:</strong> ${escapeHtml(note)}</p>` : ""}
    <p>
      To book a new appointment, <a href="${escapeHtml(bookingUrl)}">send a request on our website</a>,
      or call us at ${escapeHtml(CLINIC_PHONE)}.
    </p>
    <p>
      ToothPeak Dental Clinic<br />
      ${escapeHtml(CLINIC_ADDRESS)}
    </p>
  `;
  return { text, html };
}

// Sent when staff decline a pending online request. timeWindow is the
// window the patient chose ("Morning (9:00 AM - 11:00 AM)") or null.
export function buildDeclinedRequestEmail({ patientName, preferredDate, timeWindow, reason, bookingUrl }) {
  const date = formatEmailDate(preferredDate);
  const requested = timeWindow ? `${date}, ${timeWindow}` : date;
  const closing = closingParts({ reason, bookingUrl });

  const text = [
    `Hi ${patientName},`,
    "",
    "Thank you for your appointment request. We're sorry, but we can't accommodate the date and time you asked for:",
    "",
    `Requested: ${requested}`,
    "",
    ...closing.text,
  ].join("\n");

  const html = `
    <p>Hi ${escapeHtml(patientName)},</p>
    <p>Thank you for your appointment request. We're sorry, but we can't accommodate the date and time you asked for:</p>
    <p><strong>Requested:</strong> ${escapeHtml(requested)}</p>
    ${closing.html}
  `;

  return { subject: "Update on your ToothPeak appointment request", text, html };
}

// Sent when staff cancel a booked appointment.
export function buildCancelledAppointmentEmail({ patientName, appointmentDate, startTime, endTime, reason, bookingUrl }) {
  const date = formatEmailDate(appointmentDate);
  const time = `${formatEmailTime(startTime)} - ${formatEmailTime(endTime)}`;
  const closing = closingParts({ reason, bookingUrl });

  const text = [
    `Hi ${patientName},`,
    "",
    "Your appointment at ToothPeak Dental Clinic has been cancelled.",
    "",
    `Date: ${date}`,
    `Time: ${time}`,
    "",
    ...closing.text,
  ].join("\n");

  const html = `
    <p>Hi ${escapeHtml(patientName)},</p>
    <p>Your appointment at ToothPeak Dental Clinic has been cancelled.</p>
    <p>
      <strong>Date:</strong> ${escapeHtml(date)}<br />
      <strong>Time:</strong> ${escapeHtml(time)}
    </p>
    ${closing.html}
  `;

  return { subject: "Your ToothPeak appointment has been cancelled", text, html };
}
