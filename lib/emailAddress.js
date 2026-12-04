// An email on a staff booking is optional, but one that is typed must look
// like an address: something@something.something with no spaces. The
// database checks the same shape (appointment_details_email_format,
// migration 20261124160000). This only catches typos such as a missing @;
// whether the address really exists is only known once an email is sent.
const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

// null when the email is fine (or left empty); otherwise what to tell staff.
export function emailProblem(text) {
  const trimmed = (text || "").trim();
  if (!trimmed) return null;
  if (!EMAIL_PATTERN.test(trimmed)) return "Check the email address, e.g. jane@example.com.";
  return null;
}
