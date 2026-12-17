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
  createAppointment,
  estimateDurationMinutes,
  fetchBookedRanges,
  translateAppointmentError,
  SERVICE_OPTIONS,
} from "@/lib/appointments";
import {
  getLocalDateString,
  isStartSlotTaken,
  isEndSlotTaken,
  suggestEndTime,
} from "@/lib/appointmentTimes";
import { slotOptionsForDate } from "@/lib/clinicHours";
import { useClinicHours } from "@/lib/useClinicHours";
import { phoneNumberProblem } from "@/lib/phoneNumber";
import { emailProblem } from "@/lib/emailAddress";
import PatientPicker from "./PatientPicker";
import TimeSlotSelects from "./TimeSlotSelects";

// initialPatient ({ id, full_name, contact_number }) comes from "Book
// appointment" on a patient's page. Without it the form starts empty.
export default function NewAppointment({ onClose, onAppointmentAdded, initialPatient }) {
  // A booking is always for a visit still to come, so past dates are greyed
  // out in the picker (min) and refused on submit in case one is typed.
  const todayString = getLocalDateString(new Date());
  const [formData, setFormData] = useState({
    patientId: initialPatient?.id || "",
    patientName: initialPatient?.full_name || "",
    contactNumber: initialPatient?.contact_number || "",
    email: "",
    date: "",
    startTime: "",
    endTime: "",
    services: [],
    notes: "",
  });
  // Remember which date the ranges belong to, so ranges from a previously
  // picked date are ignored instead of reset inside the effect.
  const [booked, setBooked] = useState({ date: "", ranges: [] });
  const bookedRanges = booked.date === formData.date ? booked.ranges : [];
  const { weekHours, hoursFailed } = useClinicHours();
  // The end time is filled in from the ticked services until staff pick one
  // themselves; after that their choice is never overwritten.
  const [endTimeChosenByHand, setEndTimeChosenByHand] = useState(false);
  const daySlots =
    formData.date && weekHours ? slotOptionsForDate(weekHours, formData.date, new Date()) : null;

  // Start time + how long the ticked services usually take. "" when there is
  // nothing to base it on or the result doesn't fit (past closing, or into
  // another booking), so the end is left for staff to choose.
  const suggestedEndFor = (startTime, services) => {
    if (!startTime || services.length === 0 || !daySlots?.isOpen) return "";
    const durationMinutes = estimateDurationMinutes(services);
    return suggestEndTime(startTime, durationMinutes, daySlots.endOptions, bookedRanges) || "";
  };

  useEffect(() => {
    if (!formData.date) return;

    const loadBookedRanges = async () => {
      try {
        const ranges = await fetchBookedRanges(formData.date, null);
        setBooked({ date: formData.date, ranges });
      } catch {
        // Already logged in lib; the database constraint still blocks overlaps.
      }
    };

    loadBookedRanges();
  }, [formData.date]);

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
    // or a closed day), so a new date clears them.
    if (name === "date") {
      setFormData((prev) => ({ ...prev, date: value, startTime: "", endTime: "" }));
      setEndTimeChosenByHand(false);
    } else if (name === "endTime") {
      setFormData((prev) => ({ ...prev, endTime: value }));
      setEndTimeChosenByHand(true);
    } else if (name === "startTime" && !endTimeChosenByHand) {
      setFormData((prev) => ({
        ...prev,
        startTime: value,
        endTime: suggestedEndFor(value, prev.services),
      }));
    } else {
      setFormData((prev) => ({ ...prev, [name]: value }));
    }
    setFieldErrors((prev) => ({ ...prev, [name]: false }));
    setError(null);
    setSuccess(false);
  };

  const toggleService = (service) => {
    const nextServices = formData.services.includes(service)
      ? formData.services.filter((s) => s !== service)
      : [...formData.services, service];
    // A different set of services takes a different time, so an end that was
    // filled in automatically follows along (and clears when none are ticked).
    if (!endTimeChosenByHand && formData.startTime) {
      setFormData((prev) => ({
        ...prev,
        services: nextServices,
        endTime: suggestedEndFor(prev.startTime, nextServices),
      }));
    } else {
      setFormData((prev) => ({ ...prev, services: nextServices }));
    }
    setFieldErrors((prev) => ({ ...prev, service: false }));
    setError(null);
    setSuccess(false);
  };

  // Typing a name (instead of choosing from the list) unlinks any patient
  // chosen before, because the text may no longer be that person.
  const handlePatientNameTyped = (text) => {
    setFormData((prev) => ({ ...prev, patientName: text, patientId: "" }));
    setFieldErrors((prev) => ({ ...prev, patientName: false }));
    setError(null);
    setSuccess(false);
  };

  // Choosing a registered patient puts their own contact number in, so a
  // number left over from a previously chosen patient can't stay behind.
  // The typed number is kept only when the patient has none on file.
  // The email is always replaced: it is optional, so leaving it blank is
  // safe, while a leftover email would send the confirmation to someone else.
  const handlePatientSelected = (patient) => {
    setFormData((prev) => ({
      ...prev,
      patientId: patient.id,
      patientName: patient.full_name,
      contactNumber: patient.contact_number || prev.contactNumber,
      email: patient.email || "",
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
    else if (formData.date < todayString) {
      setFieldErrors((prev) => ({ ...prev, date: true }));
      setError("That date has already passed. Pick today or a later date.");
      isValid = false;
    }
    if (!formData.startTime) {
      setFieldErrors((prev) => ({ ...prev, startTime: true }));
      isValid = false;
    }
    else if (isStartSlotTaken(formData.startTime, bookedRanges)) {
      setFieldErrors((prev) => ({ ...prev, startTime: true }));
      setError("This start time is inside another appointment or a clinic closure.");
      isValid = false;
    }
    if (!formData.endTime) {
      setFieldErrors((prev) => ({ ...prev, endTime: true }));
      isValid = false;
    }
    else if (isEndSlotTaken(formData.endTime, formData.startTime, bookedRanges)) {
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
      await createAppointment({ ...formData, service: formData.services.join(", ") });

      setSuccess(true);
      // Notify parent that an appointment was added
      if (onAppointmentAdded) {
        onAppointmentAdded();
      }
      // Optionally reset form
      setFormData({
        patientId: "",
        patientName: "",
        contactNumber: "",
        email: "",
        date: "",
        startTime: "",
        endTime: "",
        services: [],
        notes: "",
      });
      setEndTimeChosenByHand(false);
      // Clear field errors after successful submit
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

  const clearForm = () => {
    setFormData({
      patientId: "",
      patientName: "",
      contactNumber: "",
      email: "",
      date: "",
      startTime: "",
      endTime: "",
      services: [],
      notes: "",
    });
    setEndTimeChosenByHand(false);
    setError(null);
    setSuccess(false);
  };

  // Shown under the times once services are ticked, so staff can see where a
  // filled-in end time came from, or why none was filled in.
  const durationMinutes = estimateDurationMinutes(formData.services);
  const endDoesNotFit =
    Boolean(formData.startTime) &&
    !endTimeChosenByHand &&
    suggestedEndFor(formData.startTime, formData.services) === "";

  return (
    <Dialog title="New appointment" onClose={onClose} wide>
      <form onSubmit={handleSubmit}>
        <div className={dialogBodyClass}>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="flex flex-col gap-1">
              <label htmlFor="new-patient-name" className={labelClass}>
                Patient name
              </label>
              <PatientPicker
                id="new-patient-name"
                patientName={formData.patientName}
                linkedPatientId={formData.patientId}
                onTypeName={handlePatientNameTyped}
                onSelectPatient={handlePatientSelected}
                inputClassName={fieldClass(fieldErrors.patientName)}
                maxLength={100}
              />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="new-contact-number" className={labelClass}>
                Contact number
              </label>
              <input
                id="new-contact-number"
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
            {/* Optional. Saved on the visit so the patient form starts with it. */}
            <div className="flex flex-col gap-1">
              <label htmlFor="new-email" className={labelClass}>
                Email
              </label>
              <input
                id="new-email"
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
            <label htmlFor="new-date" className={labelClass}>
              Date
            </label>
            <input
              id="new-date"
              name="date"
              type="date"
              min={todayString}
              value={formData.date}
              onChange={handleChange}
              className={fieldClass(fieldErrors.date)}
            />
          </div>

          <TimeSlotSelects
            idPrefix="new"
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
          {formData.services.length > 0 && (
            <p className="text-sm text-gray-600">
              Ticked services take about {durationMinutes} minutes.
              {endDoesNotFit &&
                " That doesn't fit after this start time, so pick the end time yourself."}
            </p>
          )}

          {/* Services — tick all that apply */}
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

          <div className="flex flex-col gap-1">
            <label htmlFor="new-notes" className={labelClass}>
              Notes
            </label>
            <textarea
              id="new-notes"
              name="notes"
              rows={4}
              maxLength={1000}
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
          <button type="button" onClick={clearForm} className={secondaryButtonClass}>
            Clear
          </button>
          <button type="submit" disabled={submitting} className={primaryButtonClass}>
            {submitting ? "Saving..." : success ? "Saved" : "Save appointment"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
