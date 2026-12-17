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
  createWalkInAppointment,
  estimateDurationMinutes,
  fetchBookedRanges,
  translateAppointmentError,
  SERVICE_OPTIONS,
} from "@/lib/appointments";
import {
  formatTime,
  getClinicDateString,
  getClinicMinutesNow,
  suggestWalkInSlot,
} from "@/lib/appointmentTimes";
import { hasWholeDayClosure } from "@/lib/availability";
import { slotOptionsForDate } from "@/lib/clinicHours";
import { useClinicHours } from "@/lib/useClinicHours";
import { phoneNumberProblem } from "@/lib/phoneNumber";
import PatientPicker from "./PatientPicker";

// For a patient standing at the desk. Unlike New appointment, the date and
// times are not typed: the visit is today, starting at the next free slot
// and lasting the usual time for the chosen services. Staff only say who
// the patient is and what they came for.
export default function AddWalkInPopup({ onClose, onAppointmentAdded }) {
  const [formData, setFormData] = useState({
    patientId: "",
    patientName: "",
    contactNumber: "",
    services: [],
    notes: "",
  });
  const [bookedRanges, setBookedRanges] = useState([]);
  const [fieldErrors, setFieldErrors] = useState({
    patientName: false,
    contactNumber: false,
    service: false,
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(false);

  const todayString = getClinicDateString();

  // Today's bookings, so the suggested slot skips taken times. Loaded once:
  // the pop-up is open for a moment, and the database still blocks overlaps.
  useEffect(() => {
    let ignore = false;

    const loadBookedRanges = async () => {
      try {
        const ranges = await fetchBookedRanges(todayString, null);
        if (!ignore) setBookedRanges(ranges);
      } catch {
        // Already logged in lib; the database constraint still blocks overlaps.
      }
    };

    loadBookedRanges();
    return () => {
      ignore = true;
    };
  }, [todayString]);

  // Recomputed on every render so ticking a longer service moves the end time.
  // No time is suggested until a service is ticked: the duration depends on
  // it, and showing a time first reads as if a choice was already made.
  const now = new Date();
  const nowMinutes = getClinicMinutesNow(now);
  const hasServices = formData.services.length > 0;
  const durationMinutes = estimateDurationMinutes(formData.services);
  // Today's slots from the clinic's opening hours (Settings).
  const { weekHours, hoursFailed } = useClinicHours();
  const todaySlots = weekHours ? slotOptionsForDate(weekHours, todayString, now) : null;
  const slot =
    hasServices && todaySlots?.isOpen
      ? suggestWalkInSlot(todaySlots.startOptions, todaySlots.endOptions, nowMinutes, durationMinutes, bookedRanges)
      : null;
  // Why no time can be suggested, in the order staff need to know it.
  const noSlotReason = hoursFailed
    ? "The clinic's opening hours couldn't be loaded. Check your connection and reopen this form."
    : !todaySlots
      ? "Loading the clinic's hours..."
      : !todaySlots.isOpen
        ? `The clinic is closed today (${todaySlots.dayName}). Book an appointment for another day instead.`
        : hasWholeDayClosure(bookedRanges)
          ? "The clinic is closed all day today (Settings, Closures). Book an appointment for another day instead."
          : todaySlots.startOptions.every((startSlot) => startSlot.isPast)
            ? "The clinic has closed for today. Book an appointment for another day instead."
            : "No free slot is left today for this visit. Book an appointment instead.";

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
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

  // Same patient handling as New appointment: typing unlinks a chosen
  // patient; choosing one fills in their contact number.
  const handlePatientNameTyped = (text) => {
    setFormData((prev) => ({ ...prev, patientName: text, patientId: "" }));
    setFieldErrors((prev) => ({ ...prev, patientName: false }));
    setError(null);
    setSuccess(false);
  };

  const handlePatientSelected = (patient) => {
    setFormData((prev) => ({
      ...prev,
      patientId: patient.id,
      patientName: patient.full_name,
      contactNumber: patient.contact_number || prev.contactNumber,
    }));
    setFieldErrors((prev) => ({ ...prev, patientName: false }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);

    const phoneProblem = phoneNumberProblem(formData.contactNumber);
    const nextErrors = {
      patientName: !formData.patientName.trim(),
      contactNumber: Boolean(phoneProblem),
      service: formData.services.length === 0,
    };
    setFieldErrors(nextErrors);
    if (phoneProblem) setError(phoneProblem);
    if (Object.values(nextErrors).some(Boolean)) return;

    if (!slot) {
      setError(noSlotReason);
      return;
    }

    setSubmitting(true);
    try {
      await createWalkInAppointment({
        ...formData,
        date: todayString,
        startTime: slot.startTime,
        endTime: slot.endTime,
        // Several services are saved as one comma-separated value, the same
        // way bookings store them.
        service: formData.services.join(", "),
      });
      setSuccess(true);
      if (onAppointmentAdded) onAppointmentAdded();
      // Close after a short delay to show success, like New appointment.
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
    <Dialog title="Walk-in visit" onClose={onClose} wide>
      <form onSubmit={handleSubmit}>
        <div className={dialogBodyClass}>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="flex flex-col gap-1">
              <label htmlFor="walk-in-patient-name" className={labelClass}>
                Patient name
              </label>
              <PatientPicker
                id="walk-in-patient-name"
                patientName={formData.patientName}
                linkedPatientId={formData.patientId}
                onTypeName={handlePatientNameTyped}
                onSelectPatient={handlePatientSelected}
                inputClassName={fieldClass(fieldErrors.patientName)}
              />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="walk-in-contact-number" className={labelClass}>
                Contact number
              </label>
              <input
                id="walk-in-contact-number"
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
          </div>

          <div className="flex flex-col gap-1.5">
            <label className={labelClass}>
              Services (select all that apply)
            </label>
            <div
              className={`grid grid-cols-1 sm:grid-cols-2 gap-1 bg-[#F0FDFA] border rounded-xl p-3 ${fieldErrors.service ? "border-red-500" : "border-gray-300"}`}
            >
              {SERVICE_OPTIONS.map((service) => (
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

          {/* The time is shown, not chosen: the desk sees where the visit
              lands before saving. role="status" reads out changes. */}
          <p
            role="status"
            className={`rounded-lg px-3 py-2 text-sm tabular-nums ${
              !hasServices
                ? "bg-gray-50 text-gray-600"
                : slot
                  ? "bg-[#F0FDFA] text-[#004D45]"
                  : "bg-amber-50 text-amber-800"
            }`}
          >
            {!hasServices
              ? "Pick the services to see when the visit fits today."
              : slot
                ? `Today · ${formatTime(slot.startTime)} – ${formatTime(slot.endTime)} (about ${durationMinutes} minutes)`
                : noSlotReason}
          </p>

          <div className="flex flex-col gap-1">
            <label htmlFor="walk-in-notes" className={labelClass}>
              Notes
            </label>
            <textarea
              id="walk-in-notes"
              name="notes"
              rows={3}
              placeholder="Optional notes or special instructions..."
              value={formData.notes}
              onChange={handleChange}
              className={`${fieldClass(false)} resize-none`}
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
          <button type="submit" disabled={submitting || !slot} className={primaryButtonClass}>
            {submitting ? "Saving..." : success ? "Saved" : "Save walk-in"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
