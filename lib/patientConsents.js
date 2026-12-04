import { supabase } from "@/lib/supabase";
import { describeError } from "@/lib/errorLogging";

function emptyToNull(text) {
  const trimmed = (text || "").trim();
  return trimmed === "" ? null : trimmed;
}

// Saves the signed consent from the intake form's last step. Consents are
// never edited or deleted from the app; a new signing adds a new row.
export async function createPatientConsent(patientId, consent) {
  const { error } = await supabase.from("patient_consents").insert({
    patient_id: patientId,
    patient_name: consent.patientName.trim(),
    signature_png: consent.patientSignature,
    signed_on: consent.patientDate,
    witness_name: emptyToNull(consent.witnessName),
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
