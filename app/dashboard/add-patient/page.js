import { connection } from "next/server";
import AddPatient from "@/app/components/staff/AddPatient";

// ?visit=<appointment id> is set when staff come here from Mark Completed on
// a visit with no patient yet: the form is pre-filled from that visit and
// links it to the new patient. Only the visit's id is in the URL, no
// patient details.
export default async function AddPatientPage({ searchParams }) {
  // Render on every visit; otherwise the page is built once and every
  // new patient would be handed the same id.
  await connection();
  const { visit } = await searchParams;
  // Created here (server) rather than in the form so the id shown in the
  // browser matches the one rendered on the server.
  const newPatientId = crypto.randomUUID();
  return <AddPatient patientId={newPatientId} visitId={visit || null} />;
}
