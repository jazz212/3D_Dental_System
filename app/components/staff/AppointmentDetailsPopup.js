"use client";
import { formatTime } from "@/lib/appointmentTimes";
import { VISIT_TYPE_LABELS } from "@/lib/appointments";
import Dialog, { dialogBodyClass, dialogFooterClass } from "./Dialog";
import { secondaryButtonClass } from "./staffStyles";
import PhoneLink from "./PhoneLink";

// "T00:00" reads a bare "YYYY-MM-DD" as local time (alone it is parsed as
// UTC). Only bare dates get it: created_at is a full timestamp, and adding
// "T00:00" to that made "Invalid Date".
function formatDate(dateString) {
  if (!dateString) return "";
  const options = { year: "numeric", month: "long", day: "numeric" };
  const value = dateString.length === 10 ? `${dateString}T00:00` : dateString;
  return new Date(value).toLocaleDateString(undefined, options);
}

export default function AppointmentDetailsPopup({ onClose, appointment }) {
  const details = [
    { label: "Patient name", value: appointment.patient_name || "N/A" },
    { label: "Contact number", value: <PhoneLink number={appointment.contact_number} fallback="N/A" /> },
    { label: "Email", value: appointment.email || "N/A" },
    { label: "Date", value: formatDate(appointment.appointment_date) },
    {
      label: "Time",
      value: `${formatTime(appointment.start_time)} – ${formatTime(appointment.end_time)}`,
    },
    { label: "Service", value: appointment.service || "N/A" },
    // Rows saved before visit_type existed have none in memory; they were bookings.
    { label: "Visit type", value: VISIT_TYPE_LABELS[appointment.visit_type] || "Booked" },
    { label: "Notes", value: appointment.notes || "No notes" },
  ];

  return (
    <Dialog title="Appointment details" onClose={onClose}>
      <div className={dialogBodyClass}>
        <dl className="divide-y divide-gray-200">
          {details.map(({ label, value }) => (
            <div
              key={label}
              className="grid grid-cols-1 gap-1 py-3 first:pt-0 sm:grid-cols-[9rem_1fr] sm:gap-4"
            >
              <dt className="text-sm text-gray-500">{label}</dt>
              <dd className="whitespace-pre-line">{value}</dd>
            </div>
          ))}
        </dl>
        <p className="text-xs text-gray-500">
          Created {formatDate(appointment.created_at)}
        </p>
      </div>

      <div className={dialogFooterClass}>
        <button type="button" onClick={onClose} className={secondaryButtonClass}>
          Close
        </button>
      </div>
    </Dialog>
  );
}
