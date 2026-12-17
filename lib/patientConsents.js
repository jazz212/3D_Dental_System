import { supabase } from "@/lib/supabase";
import { describeError } from "@/lib/errorLogging";

function emptyToNull(text) {
  const trimmed = (text || "").trim();
  return trimmed === "" ? null : trimmed;
}

// The form keeps "" for an empty field (and PrintableConsent calls .trim()
// on the names), so a saved consent's nulls become "" again.
function nullToEmpty(value) {
  return value ?? "";
}

// The parent/guardian part of the row, saved only when the "needs a
// parent/guardian" box is ticked. The form's guardianDate starts as today,
// and guardian fields typed before unticking the box stay in the form, so
// without this check an unticked form would still send a guardian: half of
// one (rejected by patient_consents_guardian_complete) or one staff removed.
function buildGuardianColumns(consent) {
  if (!consent.needsGuardian) {
    return {
      guardian_name: null,
      guardian_relationship: null,
      guardian_signature_png: null,
      guardian_signed_on: null,
    };
  }
  return {
    guardian_name: consent.guardianName.trim(),
    guardian_relationship: emptyToNull(consent.guardianRelationship),
    guardian_signature_png: consent.guardianSignature || null,
    guardian_signed_on: consent.guardianDate || null,
  };
}

// The same limit as the patient_consents signature checks.
const MAX_SIGNATURE_LENGTH = 1000000;

// True when a signature image is larger than the database accepts (a lot of
// scribbling on a high-resolution screen). Checked before saving, because
// the refusal would otherwise read as a connection problem.
export function hasOversizedSignature(consent) {
  const signatures = [consent.patientSignature, consent.witnessSignature];
  if (consent.needsGuardian) signatures.push(consent.guardianSignature);
  return signatures.some((signature) => (signature || "").length > MAX_SIGNATURE_LENGTH);
}

// Saves the signed consent from the intake form's last step. Consents are
// never edited or deleted from the app; a new signing adds a new row.
// A signature of "" means unsigned in the form and is saved as null.
export async function createPatientConsent(patientId, consent) {
  const { error } = await supabase.from("patient_consents").insert({
    patient_id: patientId,
    patient_name: consent.patientName.trim(),
    // The patient's own signature; null when a parent/guardian signed alone.
    signature_png: consent.patientSignature || null,
    signed_on: consent.patientDate,
    witness_name: emptyToNull(consent.witnessName),
    witness_signature_png: consent.witnessSignature || null,
    ...buildGuardianColumns(consent),
    examined_by: emptyToNull(consent.examinedBy),
    examined_on: consent.examinedDate || null,
  });

  if (error) {
    console.error(`Could not save the consent for patient ${patientId}:`, describeError(error));
    throw error;
  }
}

// The most recent signed consent, or null. The signature image is left out:
// the patient page only needs to show that consent is on file and when.
export async function fetchLatestConsent(patientId) {
  const { data, error } = await supabase
    .from("patient_consents")
    .select("id, patient_name, signed_on, witness_name, examined_by, examined_on, created_at")
    .eq("patient_id", patientId)
    .order("signed_on", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    console.error(`Could not load the consent for patient ${patientId}:`, describeError(error));
    throw error;
  }
  return data;
}

// One saved consent with its signature images, for printing. Returned in the
// consent form's own shape (createEmptyConsent in PatientConsent.js) so the
// form's printout can show it unchanged.
export async function fetchConsentForPrint(consentId) {
  const { data, error } = await supabase
    .from("patient_consents")
    .select("patient_name, signature_png, signed_on, guardian_name, guardian_relationship, guardian_signature_png, guardian_signed_on, witness_name, witness_signature_png, examined_by, examined_on")
    .eq("id", consentId)
    // .single(): the id comes from a consent already loaded, so no row
    // (or a row RLS hides) is an error, not "no consent".
    .single();

  if (error) {
    console.error(`Could not load consent ${consentId} for printing:`, describeError(error));
    throw error;
  }

  return {
    patientName: nullToEmpty(data.patient_name),
    patientSignature: nullToEmpty(data.signature_png),
    patientDate: nullToEmpty(data.signed_on),
    // A saved parent/guardian always has a name (patient_consents_guardian_complete).
    needsGuardian: data.guardian_name !== null,
    guardianName: nullToEmpty(data.guardian_name),
    guardianRelationship: nullToEmpty(data.guardian_relationship),
    guardianSignature: nullToEmpty(data.guardian_signature_png),
    guardianDate: nullToEmpty(data.guardian_signed_on),
    witnessName: nullToEmpty(data.witness_name),
    witnessSignature: nullToEmpty(data.witness_signature_png),
    examinedBy: nullToEmpty(data.examined_by),
    examinedDate: nullToEmpty(data.examined_on),
  };
}
