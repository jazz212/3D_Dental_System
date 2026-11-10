import AddPatient from "@/app/components/staff/AddPatient";

// Intake for a patient who already has a basic record (made when their online
// request was confirmed, or when they were booked by name at the desk). Same
// form as Add Patient, but it fills in that record instead of making a new one.
export default async function CompleteIntakePage({ params }) {
  const { id } = await params;
  return <AddPatient patientId={id} completingIntake />;
}
