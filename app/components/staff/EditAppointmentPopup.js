"use client";
import { useState, useEffect } from "react";
import Dialog, { dialogBodyClass, dialogFooterClass } from "./Dialog";
import {
  fieldClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "./staffStyles";
import {
  updateAppointment,
  fetchBookedRanges,
  translateAppointmentError,
  SERVICE_OPTIONS,
} from "@/lib/appointments";
import {
  getLocalDateString,
  isStartSlotTaken,
  isEndSlotTaken,
  toSlotValue,
} from "@/lib/appointmentTimes";
import { useClinicHours } from "@/lib/useClinicHours";
import { phoneNumberProblem } from "@/lib/phoneNumber";
import { emailProblem } from "@/lib/emailAddress";
import PatientPicker from "./PatientPicker";
import TimeSlotSelects from "./TimeSlotSelects";

export default function EditAppointment({ onClose, onSave, appointment }) {
  // Past dates are greyed out, except that an appointment already in the past
  // may keep its own date (e.g. fixing a typo in its notes). It still can't be
  // moved to another past date.
  const todayString = getLocalDateString(new Date());
  const savedDate = appointment?.appointment_date || todayString;
  const earliestDate = savedDate < todayString ? savedDate : todayString;
  const [formData, setFormData] = useState({
    patientId: appointment?.patient_id || "",
    patientName: appointment?.patient_name || "",
    contactNumber: appointment?.contact_number || "",
    // Always sent back on save, so an email copied from an online request
    // is kept unless staff change it.
    email: appointment?.email || "",
    date: appointment?.appointment_date || "",
    startTime: toSlotValue(appointment?.start_time),
    endTime: toSlotValue(appointment?.end_time),
    // Saved as one comma-separated value; split it so each box can be ticked.
    services: appointment?.service ? appointment.service.split(", ") : [],
    notes: appointment?.notes || "",
  });
  // Online requests use the public form's service names, which aren't in
  // SERVICE_OPTIONS. Show them as extra boxes so saving doesn't drop them.
  const [serviceChoices] = useState(() => {
    const savedServices = appointment?.service ? appointment.service.split(", ") : [];
    const extraServices = savedServices.filter((service) => !SERVICE_OPTIONS.includes(service));
    return [...SERVICE_OPTIONS, ...extraServices];
  });
  // Remember which date the ranges belong to, so ranges from a previously
  // picked date are ignored instead of reset inside the effect.
  const [booked, setBooked] = useState({ date: "", ranges: [] });
  const bookedRanges = booked.date === formData.date ? booked.ranges : [];
  const { weekHours, hoursFailed } = useClinicHours();

  useEffect(() => {
    if (!formData.date) return;

    const loadBookedRanges = async () => {
      try {
        // Exclude this appointment so its own slot doesn't block it.
        const ranges = await fetchBookedRanges(formData.date, appointment?.id);
        setBooked({ date: formData.date, ranges });
      } catch {
        // Already logged in lib; the database constraint still blocks overlaps.
      }
    };

    loadBookedRanges();
  }, [formData.date, appointment?.id]);

  const [fieldErrors, setFieldErrors] = useState({
    patientName: false,
    contactNumber: false,
    email: false,
    date: false,
    startTime: false,
    endTime: false,
    service: false,
    notes: false,
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(false);

  const handleChange = (e) => {
    const { name, value } = e.target;
    // Times picked for one day may not exist on another (different hours,
    // or a closed day), so moving the visit to a new date clears them.
    if (name === "date" && value !== formData.date) {
      setFormData((prev) => ({ ...prev, date: value, startTime: "", endTime: "" }));
    } else {
      setFormData((prev) => ({ ...prev, [name]: value }));
    }
    setFieldErrors((prev) => ({ ...prev, [name]: false }));
    setError(null);
    setSuccess(false);
  };

  const toggleService = (service) => {
    setFormData((prev) => ({
      ...prev,
      services: prev.services.includes(service)
        ? prev.services.filter((s) => s !== service)
        : [...prev.services, service],
    }));
    setFieldErrors((prev) => ({ ...prev, service: false }));
    setError(null);
    setSuccess(false);
  };

  // Typing clears the picked patient and choosing from the list picks one.
  // Unlike the New appointment form, saving with none picked keeps the
  // visit's current patient (lib/appointments.js updateAppointment).
  const handlePatientNameTyped = (text) => {
    setFormData((prev) => ({ ...prev, patientName: text, patientId: "" }));
    setFieldErrors((prev) => ({ ...prev, patientName: false }));
    setError(null);
    setSuccess(false);
  };

  // Relinking to another patient must bring their number, not keep the old
  // patient's; the existing number stays only when the patient has none on file.
  // The same goes for the email, so a confirmation never reaches the old
  // patient. The visit's saved email is only a fallback when it can't belong
  // to someone else: the visit had no patient yet (e.g. an online request)
  // or the same patient was picked again.
  const handlePatientSelected = (patient) => {
    const savedEmailFitsPatient =
      !appointment?.patient_id || appointment.patient_id === patient.id;
    const fallbackEmail = savedEmailFitsPatient ? appointment?.email || "" : "";
    setFormData((prev) => ({
      ...prev,
      patientId: patient.id,
      patientName: patient.full_name,
      contactNumber: patient.contact_number || prev.contactNumber,
      email: patient.email || fallbackEmail,
    }));
    setFieldErrors((prev) => ({ ...prev, patientName: false }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    // Clear field errors at start of submit; will set if invalid
    setFieldErrors({
      patientName: false,
      contactNumber: false,
      email: false,
      date: false,
      startTime: false,
      endTime: false,
      service: false,
      notes: false,
    });

    // Validation
    let isValid = true;
    if (!formData.patientName.trim()) {
      setFieldErrors((prev) => ({ ...prev, patientName: true }));
      isValid = false;
    }
    const phoneProblem = phoneNumberProblem(formData.contactNumber);
    if (phoneProblem) {
      setFieldErrors((prev) => ({ ...prev, contactNumber: true }));
      setError(phoneProblem);
      isValid = false;
    }
    const emailCheck = emailProblem(formData.email);
    if (emailCheck) {
      setFieldErrors((prev) => ({ ...prev, email: true }));
      setError(emailCheck);
      isValid = false;
    }
    if (!formData.date) {
      setFieldErrors((prev) => ({ ...prev, date: true }));
      isValid = false;
    }
    else if (formData.date < earliestDate) {
      setFieldErrors((prev) => ({ ...prev, date: true }));
      setError("That date has already passed. Pick today or a later date.");
      isValid = false;
    }
    // A visit that keeps its saved date and times skips the taken-slot
    // checks. A clinic closure added after it was booked covers its own
    // slot (such visits are kept on purpose, so staff can call the patient),
    // and that must not stop staff saving its notes, number or services.
    // The database follows the same rule: it checks closures only when the
    // date or times change. No other appointment can overlap the saved slot
    // (the database never allowed it), so nothing else is missed.
    const isTimeUnchanged =
      formData.date === appointment?.appointment_date &&
      formData.startTime === toSlotValue(appointment?.start_time) &&
      formData.endTime === toSlotValue(appointment?.end_time);
    if (!formData.startTime) {
      setFieldErrors((prev) => ({ ...prev, startTime: true }));
      isValid = false;
    }
    else if (!isTimeUnchanged && isStartSlotTaken(formData.startTime, bookedRanges)) {
      setFieldErrors((prev) => ({ ...prev, startTime: true }));
      setError("This start time is inside another appointment or a clinic closure.");
      isValid = false;
    }
    if (!formData.endTime) {
      setFieldErrors((prev) => ({ ...prev, endTime: true }));
      isValid = false;
    }
    else if (!isTimeUnchanged && isEndSlotTaken(formData.endTime, formData.startTime, bookedRanges)) {
      setFieldErrors((prev) => ({ ...prev, endTime: true }));
      setError("End time must be after the start and can't run into another appointment or a clinic closure.");
      isValid = false;
    }
    if (formData.services.length === 0) {
      setFieldErrors((prev) => ({ ...prev, service: true }));
      isValid = false;
    }

    if (!isValid) {
      setSubmitting(false);
      return;
    }

    try {
      // Several services are saved as one comma-separated value, the same
      // way online requests store them.
      await updateAppointment(appointment.id, { ...formData, service: formData.services.join(", ") });

      setSuccess(true);
      // Notify parent that an appointment was updated
      if (onSave) {
        onSave();
      }
      // Close after a short delay to show success
      setTimeout(() => {
        onClose();
      }, 1500);
    } catch (err) {
      setError(translateAppointmentError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog title="Edit appointment" onClose={onClose} wide>
      <form onSubmit={handleSubmit}>
        <div className={dialogBodyClass}>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="flex flex-col gap-1">
              <label htmlFor="edit-patient-name" className={labelClass}>
                Patient name
              </label>
              <PatientPicker
                id="edit-patient-name"
                patientName={formData.patientName}
                linkedPatientId={formData.patientId}
                onTypeName={handlePatientNameTyped}
                onSelectPatient={handlePatientSelected}
                inputClassName={fieldClass(fieldErrors.patientName)}
                unlinkedHint={
                  appointment?.patient_id
                    ? "Stays on its current patient's record unless you pick someone else from the list."
                    : undefined
                }
              />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="edit-contact-number" className={labelClass}>
                Contact number
              </label>
              <input
                id="edit-contact-number"
                name="contactNumber"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                placeholder="+63 9XX XXX XXXX"
                value={formData.contactNumber}
                onChange={handleChange}
                className={fieldClass(fieldErrors.contactNumber)}
              />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="edit-email" className={labelClass}>
                Email
              </label>
              <input
                id="edit-email"
                name="email"
                type="email"
                inputMode="email"
                autoComplete="email"
                placeholder="Optional, e.g. jane@example.com"
                maxLength={254}
                value={formData.email}
                onChange={handleChange}
                className={fieldClass(fieldErrors.email)}
              />
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="edit-date" className={labelClass}>
              Date
            </label>
            <input
              id="edit-date"
              name="date"
              type="date"
              min={earliestDate}
              value={formData.date}
              onChange={handleChange}
              className={fieldClass(fieldErrors.date)}
            />
          </div>

          <TimeSlotSelects
            idPrefix="edit"
            date={formData.date}
            weekHours={weekHours}
            hoursFailed={hoursFailed}
            startTime={formData.startTime}
            endTime={formData.endTime}
            bookedRanges={bookedRanges}
            onChange={handleChange}
            startError={fieldErrors.startTime}
            endError={fieldErrors.endTime}
          />

          {/* Services — tick all that apply */}
          <div className="flex flex-col gap-1.5">
            <label className={labelClass}>
              Services (select all that apply)
            </label>
            <div
              className={`grid grid-cols-1 sm:grid-cols-2 gap-1 bg-[#F0FDFA] border rounded-xl p-3 ${fieldErrors.service ? "border-red-500" : "border-gray-300"}`}
            >
              {serviceChoices.map((service) => (
                <label
                  key={service}
                  className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 pointer-coarse:min-h-11 text-sm text-gray-900 cursor-pointer hover:bg-white"
                >
                  <input
                    type="checkbox"
                    checked={formData.services.includes(service)}
                    onChange={() => toggleService(service)}
                    className="w-4 h-4 pointer-coarse:w-5 pointer-coarse:h-5 shrink-0 cursor-pointer accent-[#00685F]"
                  />
                  {service}
                </label>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="edit-notes" className={labelClass}>
              Notes
            </label>
            <textarea
              id="edit-notes"
              name="notes"
              rows={4}
              placeholder="Optional notes or special instructions..."
              value={formData.notes}
              onChange={handleChange}
              className={`${fieldClass(fieldErrors.notes)} resize-none`}
            />
          </div>

          {error && (
            <p role="alert" className="text-sm text-red-600 bg-red-50 p-3 rounded">
              {error}
            </p>
          )}
        </div>

        <div className={dialogFooterClass}>
          <button type="button" onClick={onClose} className={secondaryButtonClass}>
            Cancel
          </button>
          <button type="submit" disabled={submitting} className={primaryButtonClass}>
            {submitting ? "Saving..." : success ? "Saved" : "Save changes"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
