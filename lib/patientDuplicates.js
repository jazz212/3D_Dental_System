// Text and links for the "Existing patient found" pop-up. The match itself
// (same name ignoring case and extra spaces, same birth date) is decided in
// the database by create_patient_checked when a patient is added. Editing a
// patient uses the same rule, with names compared by patientNameKey below.

// "  Maria   SANTOS " -> "maria santos". Must match patient_name_key in
// migration 20261215150000, or adding and editing a patient would disagree
// on who has the same name.
export function patientNameKey(name) {
  return (name || "").replace(/\s+/g, " ").trim().toLowerCase();
}

// True when an edit changes who the record says the patient is, so it's
// worth looking for others with the same name and birth date. Fixing only
// capitals or spaces doesn't count.
export function identityChanged(patient, details) {
  const nameChanged = patientNameKey(details.fullName) !== patientNameKey(patient.full_name);
  const birthDateChanged = details.birthDate !== (patient.date_of_birth || "");
  return nameChanged || birthDateChanged;
}

// "1999-03-04" -> "Mar 4, 1999". "T00:00" makes the browser read the date as
// local time; a bare "YYYY-MM-DD" is read as UTC and can show the day before.
export function formatBirthDate(dateString) {
  if (!dateString) return "";
  return new Date(`${dateString}T00:00`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

// The pop-up's message for one match.
export function existingPatientMessage(match) {
  return (
    `A patient named ${match.full_name}, born ${formatBirthDate(match.date_of_birth)}, ` +
    `is already on file (Rec #${match.patient_id}). ` +
    "The details you entered will be saved to the existing record."
  );
}

// The message when several records match.
export function severalPatientsMessage(matches) {
  const first = matches[0];
  return (
    `${matches.length} patients named ${first.full_name}, born ${formatBirthDate(first.date_of_birth)}, ` +
    "are already on file. Choose the record to save the details you entered to."
  );
}

// One line per record in that list.
export function matchSummary(match) {
  return `${match.full_name} · born ${formatBirthDate(match.date_of_birth)} · Rec #${match.patient_id}`;
}

// After "Go to existing record" the record page shows "Details saved to
// this existing record." once; this query flag tells it to.
export const SAVED_TO_EXISTING_PARAM = "saved";
export const SAVED_TO_EXISTING_VALUE = "existing";

export function existingRecordHref(patientId) {
  return `/dashboard/patient-records/${patientId}?${SAVED_TO_EXISTING_PARAM}=${SAVED_TO_EXISTING_VALUE}`;
}
