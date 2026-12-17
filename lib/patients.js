import { supabase } from "@/lib/supabase";
import { describeError } from "@/lib/errorLogging";
import { ageInYears } from "@/lib/age";
import { patientNameKey } from "@/lib/patientDuplicates";

// Form inputs hand back strings; the database wants real nulls, booleans
// and numbers so its check constraints and queries work.
function emptyToNull(text) {
  const trimmed = (text || "").trim();
  return trimmed === "" ? null : trimmed;
}

function yesNoToBoolean(answer) {
  if (answer === "yes") return true;
  if (answer === "no") return false;
  return null;
}

function toNumberOrNull(text) {
  const trimmed = (text || "").trim();
  return trimmed === "" ? null : Number(trimmed);
}

function buildPatientRow(patientId, profile) {
  // Lowercase so "Ana@Mail.com" and "ana@mail.com" are stored the same way
  // (confirm_appointment_request looks patients up by email)
  const email = emptyToNull(profile.email);
  return {
    id: patientId,
    full_name: profile.fullName.trim(),
    email: email ? email.toLowerCase() : null,
    date_of_birth: profile.birthDate || null,
    // Never typed in: whole years from the birth date (0 for babies), kept
    // for the age-group filter. Screens show the finer age from the birth date.
    age: ageInYears(profile.birthDate),
    sex: profile.sex || null,
    contact_number: emptyToNull(profile.contactNumber),
    address: emptyToNull(profile.address),
    occupation: emptyToNull(profile.occupation),
    civil_status: profile.civilStatus || null,
    nationality: emptyToNull(profile.nationality),
    religion: emptyToNull(profile.religion),
  };
}

function buildHistoryRow(patientId, history) {
  return {
    patient_id: patientId,
    chief_complaint: emptyToNull(history.chiefComplaint),
    present_illness: emptyToNull(history.presentIllness),
    conditions: history.conditions,
    takes_medication: yesNoToBoolean(history.takesMedication),
    medication_details: emptyToNull(history.medicationDetails),
    gums_bleed: yesNoToBoolean(history.gumsBleed),
    smokes: yesNoToBoolean(history.smokes),
    sticks_per_day: toNumberOrNull(history.sticksPerDay),
    has_allergies: yesNoToBoolean(history.hasAllergies),
    allergy_details: emptyToNull(history.allergyDetails),
    had_prophylaxis: yesNoToBoolean(history.hadProphylaxis),
    prophylaxis_when: emptyToNull(history.prophylaxisWhen),
    had_extraction: yesNoToBoolean(history.hadExtraction),
    extraction_when: emptyToNull(history.extractionWhen),
    denture_type: history.dentureType || null,
  };
}

function buildExaminationRow(patientId, exam) {
  return {
    patient_id: patientId,
    blood_pressure: emptyToNull(exam.bloodPressure),
    respiratory_rate: toNumberOrNull(exam.respiratoryRate),
    pulse_rate: toNumberOrNull(exam.pulseRate),
    temperature: toNumberOrNull(exam.temperature),
    head_normal: exam.headNormal,
    head_notes: emptyToNull(exam.headNotes),
    eyes_normal: exam.eyesNormal,
    eyes_notes: emptyToNull(exam.eyesNotes),
    tmj_normal: exam.tmjNormal,
    tmj_notes: emptyToNull(exam.tmjNotes),
    lips_normal: exam.lipsNormal,
    lips_notes: emptyToNull(exam.lipsNotes),
    palate_normal: exam.palateNormal,
    palate_notes: emptyToNull(exam.palateNotes),
    tongue_normal: exam.tongueNormal,
    tongue_notes: emptyToNull(exam.tongueNotes),
    mouth_floor_normal: exam.mouthFloorNormal,
    mouth_floor_notes: emptyToNull(exam.mouthFloorNotes),
    molar_relationship: emptyToNull(exam.molarRelationship),
    canine_relationship: emptyToNull(exam.canineRelationship),
    occlusion_classification: emptyToNull(exam.occlusionClassification),
    gingiva: exam.gingiva || null,
    gingiva_color: exam.gingivaColor || null,
    gingiva_consistency: exam.gingivaConsistency || null,
    oral_hygiene: exam.oralHygiene || null,
    hygiene_severity: exam.hygieneSeverity || null,
    soft_deposits: exam.softDeposits || null,
    hard_deposits: exam.hardDeposits || null,
  };
}

export const AGE_GROUPS = [
  { value: "child", label: "Child (0-12)", minAge: 0, maxAge: 12 },
  { value: "teen", label: "Teen (13-17)", minAge: 13, maxAge: 17 },
  { value: "adult", label: "Adult (18-59)", minAge: 18, maxAge: 59 },
  { value: "senior", label: "Senior (60+)", minAge: 60, maxAge: 120 },
];

// % and _ are wildcards in ilike; escape them so a typed "%" is literal.
export function escapeLikePattern(text) {
  return text.replace(/[\\%_]/g, (character) => `\\${character}`);
}

// Top-bar search. Names never contain digits and Patient IDs ("0003-2026")
// are mostly digits, so a term with a digit searches the ID instead.
export async function searchPatients(term, limit) {
  const column = /\d/.test(term) ? "patient_id" : "full_name";
  const { data, error } = await supabase
    .from("patients")
    .select("id, patient_id, full_name, archived_at")
    .ilike(column, `%${escapeLikePattern(term)}%`)
    .order("full_name", { ascending: true })
    .limit(limit);

  if (error) {
    console.error("Could not search patients. Check you're signed in:", describeError(error));
    throw error;
  }
  return data;
}

// For the booking forms' patient picker: active patients whose name or
// contact number contains what was typed. Separate from searchPatients
// (top bar), which searches by Patient ID and includes archived patients.
// Commas and brackets are removed because they have special meaning
// inside Supabase's or() filter.
export async function searchPatientsForBooking(searchText, limit) {
  const cleaned = escapeLikePattern(searchText.trim().replace(/[,()]/g, " "));
  if (cleaned === "") return [];

  const { data, error } = await supabase
    .from("patients")
    .select("id, full_name, contact_number, email, date_of_birth, age")
    .is("archived_at", null)
    .or(`full_name.ilike.%${cleaned}%,contact_number.ilike.%${cleaned}%`)
    .order("full_name", { ascending: true })
    .limit(limit);

  if (error) {
    console.error("Could not search patients for the booking picker:", describeError(error));
    throw error;
  }
  return data;
}

export const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// One patient's full record for the detail page: profile, their most recent
// medical history (intake can be repeated) and every examination, newest first.
// Returns null when no patient has this id.
export async function fetchPatientRecord(patientId) {
  // A mistyped link isn't a valid uuid; the database would reject it with an
  // error, but to staff it simply means "no such patient".
  if (!UUID_PATTERN.test(patientId)) return null;

  const [patientResult, historyResult, examsResult] = await Promise.all([
    supabase.from("patients").select("*").eq("id", patientId).maybeSingle(),
    supabase
      .from("patient_medical_history")
      .select("*")
      .eq("patient_id", patientId)
      .order("created_at", { ascending: false })
      .limit(1),
    supabase
      .from("intraoral_examinations")
      .select("*")
      .eq("patient_id", patientId)
      .order("created_at", { ascending: false }),
  ]);

  const error = patientResult.error || historyResult.error || examsResult.error;
  if (error) {
    console.error(
      `Could not load the record for patient ${patientId}. Check you're signed in:`,
      describeError(error),
    );
    throw error;
  }
  if (!patientResult.data) return null;

  return {
    patient: patientResult.data,
    medicalHistory: historyResult.data[0] || null,
    examinations: examsResult.data,
  };
}

// True when the patient is archived. Used where a screen other than the
// patient record is about to add to it (Dashboard's Mark Completed), since
// an archived patient's treatment records are read-only.
export async function isPatientArchived(patientId) {
  const { data, error } = await supabase
    .from("patients")
    .select("archived_at")
    .eq("id", patientId)
    .single();

  if (error) {
    console.error(`Could not check whether patient ${patientId} is archived:`, describeError(error));
    throw error;
  }
  return Boolean(data.archived_at);
}

// Only the birth date and stored age, for the 3D chart to pick the adult or
// baby teeth model. fetchPatientRecord would also load the medical history
// and every examination, which the chart doesn't need.
// Returns null when no patient has this id.
export async function fetchPatientBirthInfo(patientId) {
  const { data, error } = await supabase
    .from("patients")
    .select("date_of_birth, age")
    .eq("id", patientId)
    .maybeSingle();

  if (error) {
    console.error(`Could not load birth info for patient ${patientId}:`, describeError(error));
    throw error;
  }
  if (!data) return null;
  return { dateOfBirth: data.date_of_birth, age: data.age };
}

const PATIENT_LIST_COLUMNS =
  "id, patient_id, full_name, date_of_birth, age, sex, contact_number, created_at, archived_at";

// Narrows a patients query to the Patient Records filters. Shared by the
// table and its export, so the file always holds what the table lists.
// filters: { status: "all" | "active" | "archived", nameSearch, sex, ageGroup }
function applyPatientFilters(patientsQuery, filters) {
  let query = patientsQuery;

  if (filters.status === "active") {
    query = query.is("archived_at", null);
  }
  if (filters.status === "archived") {
    query = query.not("archived_at", "is", null);
  }

  const nameSearch = filters.nameSearch.trim();
  if (nameSearch) {
    query = query.ilike("full_name", `%${escapeLikePattern(nameSearch)}%`);
  }

  if (filters.sex) {
    query = query.eq("sex", filters.sex);
  }

  const ageGroup = AGE_GROUPS.find((group) => group.value === filters.ageGroup);
  if (ageGroup) {
    query = query.gte("age", ageGroup.minAge).lte("age", ageGroup.maxAge);
  }
  return query;
}

// Filtering runs in the database so it covers every page, not just this one.
export async function fetchPatientsPage(pageNumber, pageSize, filters) {
  const from = (pageNumber - 1) * pageSize;
  const to = from + pageSize - 1;

  const query = supabase.from("patients").select(PATIENT_LIST_COLUMNS, { count: "exact" });
  const { data, error, count } = await applyPatientFilters(query, filters)
    .order("created_at", { ascending: false })
    .range(from, to);

  if (error) {
    console.error(
      `Could not load patients page ${pageNumber}. Check you're signed in:`,
      describeError(error),
    );
    throw error;
  }
  return { patients: data, total: count || 0 };
}

// Supabase returns at most this many rows per request.
const EXPORT_BATCH_SIZE = 1000;

// Every patient the filters match, not just one page, for the Export button.
export async function fetchPatientsForExport(filters) {
  const patients = [];
  let batch;
  do {
    const query = supabase.from("patients").select(PATIENT_LIST_COLUMNS);
    const { data, error } = await applyPatientFilters(query, filters)
      .order("created_at", { ascending: false })
      // id last, so patients saved at the same moment keep a fixed order
      // and none is skipped or repeated between batches.
      .order("id", { ascending: true })
      .range(patients.length, patients.length + EXPORT_BATCH_SIZE - 1);

    if (error) {
      console.error("Could not load patients for the export. Check you're signed in:", describeError(error));
      throw error;
    }
    batch = data;
    patients.push(...batch);
  } while (batch.length === EXPORT_BATCH_SIZE);
  return patients;
}

// Archive sets the date; restore clears it back to null (active).
// The date comes from the staff's computer; fine for an "archived on" note.
export async function setPatientArchived(patientId, shouldArchive) {
  const { error } = await supabase
    .from("patients")
    .update({ archived_at: shouldArchive ? new Date().toISOString() : null })
    .eq("id", patientId);

  if (error) {
    console.error(
      `Could not ${shouldArchive ? "archive" : "restore"} patient ${patientId}. Check you're signed in:`,
      describeError(error),
    );
    throw error;
  }
}

// "Edit" on the patient record. Unlike the intake form's update below, a
// blank here clears the saved detail. The age is worked out again from the
// birth date, so the age-group filter stays right when the date is corrected.
// Only what staff changed is sent: their page may have been open for a while,
// and sending every detail would undo a colleague's newer change to another one.
// patient: the row as it was when the page loaded.
// Returns the updated patient row.
export async function updatePatientDetails(patient, details) {
  const editedRow = buildPatientRow(patient.id, details);
  const changedColumns = Object.keys(editedRow).filter(
    (column) => editedRow[column] !== patient[column],
  );
  if (changedColumns.length === 0) return patient;

  const changes = {};
  for (const column of changedColumns) {
    changes[column] = editedRow[column];
  }

  const { data, error } = await supabase
    .from("patients")
    .update(changes)
    .eq("id", patient.id)
    .select("*")
    .single();

  if (error) {
    console.error(
      `Could not update the details of patient ${patient.id}. Check you're signed in:`,
      describeError(error),
    );
    throw error;
  }
  return data;
}

// Other patients with this name and birth date, for the warning before an
// edit makes two records look like the same person. Archived ones count too,
// as they do in create_patient_checked. The database narrows it down to the
// birth date; names are compared here, because a plain query can't ignore
// extra spaces.
export async function findPatientsWithSameIdentity(patientId, fullName, birthDate) {
  const { data, error } = await supabase
    .from("patients")
    .select("id, patient_id, full_name, date_of_birth, archived_at")
    .eq("date_of_birth", birthDate)
    .neq("id", patientId);

  if (error) {
    console.error(
      `Could not check for other patients like patient ${patientId}. Check you're signed in:`,
      describeError(error),
    );
    throw error;
  }
  const nameKey = patientNameKey(fullName);
  return data.filter((other) => patientNameKey(other.full_name) === nameKey);
}

// update_patient_from_intake's own error code: the chosen record was
// deleted after the duplicate pop-up opened.
export const PATIENT_GONE_CODE = "TP007";

// Saves a new patient and their intake history together (one database
// transaction), unless a patient with the same name and birth date is
// already on file. The uuid is created up front (in the page); the
// staff-facing patient_id ("0001-2026") is assigned by the database.
// confirmedIds: matches staff already said are a different person.
// Returns { status: "created", id, patient_id } or
// { status: "matches", matches: [patient rows] } (nothing saved).
export async function createPatientChecked(patientId, profile, history, confirmedIds = []) {
  const { data, error } = await supabase.rpc("create_patient_checked", {
    p_patient: buildPatientRow(patientId, profile),
    p_history: buildHistoryRow(patientId, history),
    p_confirmed_ids: confirmedIds,
  });

  if (error) {
    console.error("Could not create patient. Check you're signed in:", describeError(error));
    throw error;
  }
  return data;
}

// "Go to existing record" in the duplicate pop-up: the chosen patient keeps
// their id (and so every visit, chart and treatment record). Filled-in
// details replace the old ones, blanks change nothing, name and birth date
// stay. The intake's medical history is added as a new entry.
// restore: un-archive. replaceSex: staff confirmed changing a different sex.
// Returns { id, patient_id, restored }.
export async function updatePatientFromIntake(existingId, profile, history, { restore, replaceSex }) {
  const { data, error } = await supabase.rpc("update_patient_from_intake", {
    p_patient_id: existingId,
    p_patient: buildPatientRow(existingId, profile),
    p_history: buildHistoryRow(existingId, history),
    p_restore: restore,
    p_replace_sex: replaceSex,
  });

  if (error) {
    console.error(`Could not update patient ${existingId} from the intake form:`, describeError(error));
    throw error;
  }
  return data;
}

export async function createExamination(patientId, exam) {
  const { error } = await supabase
    .from("intraoral_examinations")
    .insert(buildExaminationRow(patientId, exam));

  if (error) {
    console.error(
      `Could not save examination for patient ${patientId}. Check the vital sign values are numbers:`,
      describeError(error),
    );
    throw error;
  }
}
