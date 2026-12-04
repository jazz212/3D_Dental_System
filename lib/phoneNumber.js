// Contact numbers are optional, but one that is typed must be a Philippine
// number staff can actually call. Spaces, dashes, dots and brackets are
// allowed in between, as people write them ("0917-123-4567",
// "(046) 123 4567"). The database checks the same rule (constraints
// *_contact_number_format, migration 20261124150000).
//   Mobile:   09 + 9 digits, or +639 + 9 digits
//   Landline: 0 + area code + number, 10 digits in all (02 8123 4567,
//             046 123 4567)
const PHILIPPINE_NUMBER_PATTERN = /^(09\d{9}|\+639\d{9}|0[2-8]\d{8})$/;

export const PHONE_NUMBER_HINT =
  "Enter a Philippine number, e.g. 0917 123 4567 (mobile) or 046 123 4567 (landline).";

// null when the number is fine (or left empty); otherwise what to tell staff.
export function phoneNumberProblem(text) {
  const trimmed = (text || "").trim();
  if (!trimmed) return null;
  if (/[a-z]/i.test(trimmed)) return "A contact number can't contain letters.";
  const compact = trimmed.replace(/[\s().-]/g, "");
  if (!PHILIPPINE_NUMBER_PATTERN.test(compact)) return PHONE_NUMBER_HINT;
  return null;
}

// The online booking form asks for a mobile number, and it's required: it's
// the only way staff can call or text a first-time patient. Landlines are
// refused because they can't get a text. The database checks the same rule
// (submit_appointment_request, migration 20261124160000).
const PHILIPPINE_MOBILE_PATTERN = /^(09\d{9}|\+639\d{9})$/;

// null when the number is fine; otherwise what to tell the patient.
export function mobileNumberProblem(text) {
  const trimmed = (text || "").trim();
  if (!trimmed) return "Enter a mobile number so we can reach you.";
  if (/[a-z]/i.test(trimmed)) return "A mobile number can't contain letters.";
  const compact = trimmed.replace(/[\s().-]/g, "");
  if (!PHILIPPINE_MOBILE_PATTERN.test(compact)) return "Enter a mobile number, e.g. 0917 123 4567.";
  return null;
}

// True when a database error is the contact-number format check, so screens
// can show PHONE_NUMBER_HINT instead of a generic "not saved".
export function isPhoneNumberFormatError(error) {
  return error?.code === "23514" && (error.message || "").includes("contact_number_format");
}
