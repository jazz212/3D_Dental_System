import MedicalRecords from "@/app/components/staff/MedicalRecords";
import { SAVED_TO_EXISTING_PARAM, SAVED_TO_EXISTING_VALUE } from "@/lib/patientDuplicates";

// [id] in the folder name makes this page match /dashboard/patient-records/<any id>.
// Next.js hands the id over as a promise, so it's awaited here.
// ?saved=existing: Add Patient just saved details to this existing record
// (see existingRecordHref), so the page says so.
export default async function MedicalRecordsPage({ params, searchParams }) {
  const { id } = await params;
  const query = await searchParams;
  return (
    <MedicalRecords
      patientId={id}
      savedToExisting={query[SAVED_TO_EXISTING_PARAM] === SAVED_TO_EXISTING_VALUE}
    />
  );
}
