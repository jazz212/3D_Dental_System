"use client";
import { useState, useEffect } from "react";
import { fetchBookedRanges } from "@/lib/appointments";
import { formatStoredAge } from "@/lib/age";
import PhoneLink from "./PhoneLink";
import Dialog, { dialogBodyClass, dialogFooterClass } from "./Dialog";
import {
  fieldClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "./staffStyles";
import {
  ALREADY_HANDLED_CODE,
  confirmAppointmentRequest,
  translateRequestError,
} from "@/lib/appointmentRequests";
import {
  getLocalDateString,
  isStartSlotTaken,
  isEndSlotTaken,
} from "@/lib/appointmentTimes";
import { useClinicHours } from "@/lib/useClinicHours";
import TimeSlotSelects from "./TimeSlotSelects";

export default function ScheduleRequestPopup({ request, onClose, onRequestHandled }) {
  const todayString = getLocalDateString(new Date());
  // A preferred date that has already passed can't be booked, so start blank.
  const [slot, setSlot] = useState({
    date: request.preferred_date >= todayString ? request.preferred_date : "",
    startTime: "",
    endTime: "",
  });
  // Same pattern as AddAppointmentPopup: ranges from a previously picked
  // date are ignored instead of reset inside the effect.
  const [booked, setBooked] = useState({ date: "", ranges: [] });
  const bookedRanges = booked.date === slot.date ? booked.ranges : [];
  const { weekHours, hoursFailed } = useClinicHours();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  // The booking is saved but the email failed: keep the popup open with a
  // warning instead of closing, and stop it from being confirmed twice.
  const [emailFailed, setEmailFailed] = useState(false);
  // The request matched an archived patient, who is active again. Kept open
  // so staff see it instead of the archive changing silently.
  const [patientReactivated, setPatientReactivated] = useState(false);
  // Either notice means the booking is saved and only Close is left.
  const isConfirmed = emailFailed || patientReactivated;

  useEffect(() => {
    if (!slot.date) return;

    const loadBookedRanges = async () => {
      try {
        const ranges = await fetchBookedRanges(slot.date, null);
        setBooked({ date: slot.date, ranges });
      } catch {
        // Already logged in lib; the database constraint still blocks overlaps.
      }
    };

    loadBookedRanges();
  }, [slot.date]);

  // Times picked for one day mean nothing on another, so a new date clears them.
  const handleDateChange = (e) => {
    setSlot({ date: e.target.value, startTime: "", endTime: "" });
    setError(null);
  };

  const handleTimeChange = (e) => {
    const { name, value } = e.target;
    setSlot((prev) => ({ ...prev, [name]: value }));
    setError(null);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!slot.date || !slot.startTime || !slot.endTime) {
      setError("Pick a date, start time and end time.");
      return;
    }
    if (isStartSlotTaken(slot.startTime, bookedRanges)) {
      setError("This start time is inside another appointment or a clinic closure.");
      return;
    }
    if (isEndSlotTaken(slot.endTime, slot.startTime, bookedRanges)) {
      setError("End time must be after the start and can't run into another appointment or a clinic closure.");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const { emailSent, patientReactivated } = await confirmAppointmentRequest(request, slot);
      onRequestHandled();
      if (emailSent && !patientReactivated) {
        onClose();
      } else {
        setEmailFailed(!emailSent);
        setPatientReactivated(patientReactivated);
      }
    } catch (err) {
      setError(translateRequestError(err));
      // Someone else confirmed it: refresh so it leaves the pending list.
      if (err?.code === ALREADY_HANDLED_CODE) onRequestHandled();
    } finally {
      setSubmitting(false);
    }
  };


  return (
    <Dialog title="Schedule request" onClose={onClose} wide>
      <form onSubmit={handleSubmit}>
        <div className={dialogBodyClass}>
          {/* What the patient asked for, read-only */}
          <div className="rounded-lg border border-gray-200 bg-[#F0FDFA] p-4 text-sm text-gray-700 flex flex-col gap-1">
            <p className="font-semibold text-gray-900">{request.requester_full_name}</p>
            <p>
              {request.requester_email}
              {formatStoredAge(request.requester_date_of_birth, request.requester_age)
                ? ` · ${formatStoredAge(request.requester_date_of_birth, request.requester_age)}`
                : ""}
            </p>
            {request.requester_contact_number && (
              <p>
                <span className="font-medium text-gray-900">Mobile:</span>{" "}
                <PhoneLink number={request.requester_contact_number} />
              </p>
            )}
            <p>
              <span className="font-medium text-gray-900">Reason:</span> {request.reason}
            </p>
            <p>
              <span className="font-medium text-gray-900">Preferred:</span> {request.preferred_date}
              {request.preferred_time_window ? `, ${request.preferred_time_window}` : ""}
            </p>
            {request.notes && (
              <p>
                <span className="font-medium text-gray-900">Notes:</span> {request.notes}
              </p>
            )}
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="schedule-date" className={labelClass}>
              Date
            </label>
            <input
              id="schedule-date"
              type="date"
              min={todayString}
              value={slot.date}
              onChange={handleDateChange}
              className={fieldClass()}
            />
          </div>

          <TimeSlotSelects
            idPrefix="schedule"
            date={slot.date}
            weekHours={weekHours}
            hoursFailed={hoursFailed}
            startTime={slot.startTime}
            endTime={slot.endTime}
            bookedRanges={bookedRanges}
            onChange={handleTimeChange}
          />

          {error && (
            <p role="alert" className="text-sm text-red-600 bg-red-50 p-3 rounded">
              {error}
            </p>
          )}

          {emailFailed && (
            <p role="alert" className="text-sm text-amber-800 bg-amber-50 p-3 rounded">
              Confirmed, but the email couldn&apos;t be sent — contact the patient
              directly at {request.requester_email}
              {request.requester_contact_number ? ` or ${request.requester_contact_number}` : ""}.
            </p>
          )}

          {patientReactivated && (
            <p role="status" className="text-sm text-gray-700 bg-[#F0FDFA] p-3 rounded">
              Confirmed. {request.requester_full_name} was an archived patient, so their
              record is active again.
            </p>
          )}
        </div>

        <div className={dialogFooterClass}>
          <button type="button" onClick={onClose} className={secondaryButtonClass}>
            {isConfirmed ? "Close" : "Cancel"}
          </button>
          {!isConfirmed && (
            <button type="submit" disabled={submitting} className={primaryButtonClass}>
              {submitting ? "Confirming..." : "Confirm appointment"}
            </button>
          )}
        </div>
      </form>
    </Dialog>
  );
}
