"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { ArrowRight, ChevronDown, Clock } from "lucide-react";
import { focusRingClass, primaryButtonClass, sideHeadingClass } from "./publicStyles";
import BookingCalendar from "./BookingCalendar";
import { fetchBookedSlots, submitAppointmentRequest } from "@/lib/appointmentRequests";
import {
  TIME_WINDOWS,
  groupBookedSlots,
  hasNoTimesLeft,
  isDateClosedAllDay,
  isDateFullyBooked,
  monthDateRange,
  windowStatuses,
} from "@/lib/availability";
import {
  BOOKING_REASONS,
  BOOKING_REASON_MINUTES,
  MAX_BOOKING_REASONS,
  estimateBookingMinutes,
  formatDuration,
} from "@/lib/bookingReasons";
import { ageInYears, formatAge, isFutureDate, isValidDate } from "@/lib/age";
import {
  getClinicDateString,
  getClinicMinutesNow,
  timeToMinutes,
} from "@/lib/appointmentTimes";
import { CLINIC_PHONE, CLINIC_PHONE_LINK } from "@/lib/clinicContact";
import { mobileNumberProblem } from "@/lib/phoneNumber";
import { describeOpenDays, hasAnyOpenDay, hoursForDate } from "@/lib/clinicHours";
import { useClinicHours } from "@/lib/useClinicHours";

// Postgres's code for a RAISE EXCEPTION without its own code: the friendly
// field checks inside submit_appointment_request.
const DATABASE_CHECK_FAILED = "P0001";

// The clinic's clock (Asia/Manila), not the device's: a visitor whose device is
// set to another zone must still see "closed for today" at the clinic's closing time.
function minutesNow() {
  return getClinicMinutesNow();
}

// When no day is set as open (Settings -> Operating Hours), there are no open
// days to name, and the database refuses every date.
const NO_OPEN_DAY_MESSAGE = "Online booking is closed right now. Please call the clinic.";

// Form fields in the order they appear, so a failed submit can jump to the
// first one with a problem (on a phone it may be far above the button).
const FIELD_ORDER = ["fullName", "contactNumber", "email", "dateOfBirth", "preferredDate", "reasons", "consent"];

// The element to focus for each field; reasons focuses its first checkbox.
const FOCUS_TARGET_ID = {
  fullName: "booking-full-name",
  contactNumber: "booking-contact-number",
  email: "booking-email",
  dateOfBirth: "booking-date-of-birth",
  preferredDate: "booking-preferred-date",
  reasons: "booking-reason-0",
  consent: "booking-consent",
};

const initialForm = {
  fullName: "",
  contactNumber: "",
  email: "",
  dateOfBirth: "",
  preferredDate: "",
  preferredTime: "",
  reasons: [],
  notes: "",
  consent: false,
  // Honeypot: hidden from people, so only a bot fills it in.
  website: "",
};

// The date's opening hours for the time windows, or null while the hours are
// still loading or on a closed day (which has its own message).
function openHoursOn(weekHours, date) {
  if (!weekHours) return null;
  const hours = hoursForDate(weekHours, date);
  return hours.isOpen ? hours : null;
}

// Why a preferred date can't be requested, or null when it's fine. Compared
// with the clinic's date (Asia/Manila), whatever zone the visitor's device is
// set to, so the form agrees with the database.
// The open days and closing time come from the clinic's saved hours
// (weekHours); while they're still loading only the past-date check runs,
// and the database checks the rest when the request is sent. bookedByDate
// (lib/availability.js) is null until the month's bookings have loaded.
function preferredDateProblem(date, weekHours, bookedByDate) {
  if (!date) return "Choose a preferred date.";
  const todayString = getClinicDateString();
  if (date < todayString) return "Choose today or a later date.";
  if (!weekHours) return null;
  if (!hasAnyOpenDay(weekHours)) return NO_OPEN_DAY_MESSAGE;
  const hours = hoursForDate(weekHours, date);
  if (!hours.isOpen) {
    return `The clinic is closed on ${hours.dayName}s. We're open ${describeOpenDays(weekHours)}.`;
  }
  if (date === todayString && minutesNow() >= timeToMinutes(hours.closeTime)) {
    return "The clinic has closed for today. Choose another date.";
  }
  // A day off the dentist set: said as closed, the way a weekly closed day is.
  if (isDateClosedAllDay(date, bookedByDate)) {
    return "The clinic is closed on that date. Choose another date.";
  }
  if (isDateFullyBooked(date, bookedByDate, new Date(), hours)) {
    return "That date is fully booked. Choose another date.";
  }
  if (hasNoTimesLeft(date, bookedByDate, new Date(), hours)) {
    return "There are no booking times left on that date. Choose another date.";
  }
  return null;
}

// Why a day in the calendar is greyed out, or null when it can be chosen.
// Short, because a screen reader says it after every such day.
function calendarDayProblem(date, weekHours, bookedByDate) {
  const todayString = getClinicDateString();
  if (date < todayString) return { reason: "past date", shortLabel: null };
  if (weekHours) {
    const hours = hoursForDate(weekHours, date);
    if (!hours.isOpen) return { reason: "clinic closed", shortLabel: null };
    if (date === todayString && minutesNow() >= timeToMinutes(hours.closeTime)) {
      return { reason: "clinic closed for today", shortLabel: null };
    }
  }
  // A day off the dentist set looks like a weekly closed day, not "Full".
  if (isDateClosedAllDay(date, bookedByDate)) return { reason: "clinic closed", shortLabel: null };
  const openHours = openHoursOn(weekHours, date);
  if (isDateFullyBooked(date, bookedByDate, new Date(), openHours)) {
    return { reason: "fully booked", shortLabel: "Full" };
  }
  if (hasNoTimesLeft(date, bookedByDate, new Date(), openHours)) {
    return { reason: "no booking times left", shortLabel: null };
  }
  return null;
}

// The calendar is drawn only in the browser: the server runs in UTC, so
// between midnight and 8 AM here its "today" is yesterday and the greyed-out
// days would differ from the page the visitor's browser draws.
const subscribeToNothing = () => () => {};
function useIsBrowser() {
  return useSyncExternalStore(subscribeToNothing, () => true, () => false);
}

// The line under the preferred date.
function openDaysHint(weekHours) {
  if (!weekHours) return "Loading the clinic's open days...";
  if (!hasAnyOpenDay(weekHours)) return NO_OPEN_DAY_MESSAGE;
  return `Open ${describeOpenDays(weekHours)}.`;
}

export default function AppointmentForm() {
  const { weekHours } = useClinicHours();
  const [form, setForm] = useState(initialForm);
  const [errors, setErrors] = useState({});
  const [status, setStatus] = useState("idle"); // idle | submitting | success | error
  const [errorMessage, setErrorMessage] = useState("");

  // The calendar's month ("YYYY-MM"): this month until the visitor moves it.
  const isBrowser = useIsBrowser();
  const thisMonth = isBrowser ? getClinicDateString().slice(0, 7) : null;
  const [chosenMonth, setChosenMonth] = useState(null);
  const shownMonth = chosenMonth ?? thisMonth;

  // The shown month's bookings, fetched whole so full dates can be greyed
  // out, and fetched again when the month changes or a request is refused
  // (reloadCount). Loading while `availability` is for another month or count.
  const [reloadCount, setReloadCount] = useState(0);
  const [availability, setAvailability] = useState(null); // { key, failed, bookedByDate }
  const availabilityKey = shownMonth && `${shownMonth}#${reloadCount}`;
  const availabilityLoaded = availability !== null && availability.key === availabilityKey;
  const availabilityFailed = availabilityLoaded && availability.failed;
  const bookedByDate = availabilityLoaded && !availability.failed ? availability.bookedByDate : null;

  useEffect(() => {
    if (!shownMonth) return undefined;
    let ignore = false;
    const key = `${shownMonth}#${reloadCount}`;
    const { from, to } = monthDateRange(shownMonth);

    const loadBookedSlots = async () => {
      try {
        const rows = await fetchBookedSlots(from, to);
        if (!ignore) setAvailability({ key, failed: false, bookedByDate: groupBookedSlots(rows) });
      } catch {
        // Already logged in lib. The form still works; the database checks
        // the time when the request is sent.
        if (!ignore) setAvailability({ key, failed: true, bookedByDate: null });
      }
    };

    loadBookedSlots();
    return () => {
      ignore = true;
    };
  }, [shownMonth, reloadCount]);

  // A window that is booked or already over on the chosen date can't stay
  // chosen: the time field goes back to "Select a time window". Worked out
  // here rather than stored, so it also applies when bookings load after
  // the window was picked.
  const statusOfWindow = form.preferredDate
    ? windowStatuses(form.preferredDate, bookedByDate, new Date(), openHoursOn(weekHours, form.preferredDate))
    : null;
  const preferredTime =
    form.preferredTime && statusOfWindow && statusOfWindow[form.preferredTime] !== "open"
      ? ""
      : form.preferredTime;

  function update(key, value) {
    setForm((f) => ({ ...f, [key]: value }));
    if (errors[key]) setErrors((e) => ({ ...e, [key]: undefined }));
  }

  function toggleReason(treatment) {
    update(
      "reasons",
      form.reasons.includes(treatment)
        ? form.reasons.filter((r) => r !== treatment)
        : [...form.reasons, treatment],
    );
  }

  // Age is never typed in; it always comes from the date of birth, so the two can't disagree.
  // Newborns are accepted, so a baby shows as e.g. "8 months".
  const ageText = formatAge(form.dateOfBirth);

  // Once this many reasons are ticked, the rest are disabled (see the
  // reason checkboxes below). The database refuses more as well.
  const isAtReasonLimit = form.reasons.length >= MAX_BOOKING_REASONS;

  function validate() {
    const next = {};
    if (!form.fullName.trim()) next.fullName = "Enter the patient's full name.";
    const mobileProblem = mobileNumberProblem(form.contactNumber);
    if (mobileProblem) next.contactNumber = mobileProblem;
    if (!form.email.trim()) next.email = "Enter an email address.";
    else if (!/^\S+@\S+\.\S+$/.test(form.email)) next.email = "Enter a valid email address.";
    if (!form.dateOfBirth) next.dateOfBirth = "Enter the patient's date of birth.";
    else if (!isValidDate(form.dateOfBirth)) next.dateOfBirth = "Enter a valid date of birth.";
    else if (isFutureDate(form.dateOfBirth)) next.dateOfBirth = "Date of birth can't be in the future.";
    // Same 0-120 range the database accepts.
    else if (ageInYears(form.dateOfBirth) > 120) next.dateOfBirth = "Check the date of birth.";
    const dateProblem = preferredDateProblem(form.preferredDate, weekHours, bookedByDate);
    if (dateProblem) next.preferredDate = dateProblem;
    if (form.reasons.length === 0) next.reasons = "Select at least one reason for visit.";
    if (!form.consent) next.consent = "Please agree so we can process your request.";
    setErrors(next);
    return next;
  }

  function focusFirstError(foundErrors) {
    const firstField = FIELD_ORDER.find((field) => foundErrors[field]);
    const element = firstField && document.getElementById(FOCUS_TARGET_ID[firstField]);
    if (!element) return;
    element.focus({ preventScroll: true });
    element.scrollIntoView({ block: "center", behavior: "smooth" });
  }

  async function handleSubmit(e) {
    e.preventDefault();
    const foundErrors = validate();
    if (Object.keys(foundErrors).length > 0) {
      focusFirstError(foundErrors);
      return;
    }

    // A bot filled the hidden field: act as if it worked so it doesn't retry,
    // but send nothing. The database function has its own limits for bots
    // that skip this form.
    if (form.website) {
      setStatus("success");
      setForm(initialForm);
      return;
    }

    setStatus("submitting");
    setErrorMessage("");
    try {
      // preferredTime, not form.preferredTime: a window that has since been
      // booked was already cleared on screen.
      await submitAppointmentRequest({ ...form, preferredTime });

      setStatus("success");
      setForm(initialForm);
    } catch (err) {
      // Already logged in lib. Only the database function's own checks
      // (RAISE EXCEPTION, code P0001) are written for visitors; any other
      // error is technical text, so the generic message is shown instead.
      setErrorMessage(err?.code === DATABASE_CHECK_FAILED ? err.message : "");
      setStatus("error");
      // The refusal may be "That time was just taken": load the month again
      // so the newly booked window greys out.
      setReloadCount((count) => count + 1);
    }
  }

  function handleClear() {
    setForm(initialForm);
    setErrors({});
    setStatus("idle");
    setErrorMessage("");
  }

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="rounded-lg border border-[#E5E7EB] bg-white p-5 sm:p-8"
    >
      <SectionHeading title="Patient Information" />

      <div className="mb-6">
        <Field label="Full name" htmlFor="booking-full-name" required error={errors.fullName}>
          <input
            id="booking-full-name"
            type="text"
            autoComplete="name"
            placeholder="Jane Doe"
            maxLength={100}
            value={form.fullName}
            onChange={(e) => update("fullName", e.target.value)}
            aria-invalid={!!errors.fullName}
            className={inputClass(!!errors.fullName)}
          />
        </Field>
      </div>

      {/* The two ways the clinic reaches the patient, side by side. */}
      <div className="mb-6 grid grid-cols-1 gap-6 sm:grid-cols-2">
        <Field label="Mobile number" htmlFor="booking-contact-number" required error={errors.contactNumber}>
          <input
            id="booking-contact-number"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder="0917 123 4567"
            maxLength={20}
            value={form.contactNumber}
            onChange={(e) => update("contactNumber", e.target.value)}
            aria-invalid={!!errors.contactNumber}
            className={inputClass(!!errors.contactNumber)}
          />
        </Field>
        <Field label="Email address" htmlFor="booking-email" required error={errors.email}>
          <input
            id="booking-email"
            type="email"
            autoComplete="email"
            placeholder="jane@example.com"
            maxLength={254}
            value={form.email}
            onChange={(e) => update("email", e.target.value)}
            aria-invalid={!!errors.email}
            className={inputClass(!!errors.email)}
          />
        </Field>
      </div>

      <div className="mb-8 grid grid-cols-1 gap-6 sm:grid-cols-2">
        <Field label="Age" htmlFor="booking-age">
          <input
            id="booking-age"
            type="text"
            // disabled rather than readOnly: a readOnly field still takes a
            // click and shows a focus box, which looks like it can be typed in.
            disabled
            placeholder="Calculated from date of birth"
            value={ageText}
            className={readOnlyInputClass}
          />
        </Field>
        <Field label="Date of birth" htmlFor="booking-date-of-birth" required error={errors.dateOfBirth}>
          <input
            id="booking-date-of-birth"
            type="date"
            autoComplete="bday"
            // No future dates: the picker greys them out. Set when it opens,
            // in the browser, for the same UTC reason as the preferred date.
            onFocus={(e) => {
              e.target.max = getClinicDateString();
            }}
            value={form.dateOfBirth}
            onChange={(e) => {
              update("dateOfBirth", e.target.value);
              // A date can still be typed in by hand, so say so right away.
              if (isFutureDate(e.target.value)) {
                setErrors((prev) => ({ ...prev, dateOfBirth: "Date of birth can't be in the future." }));
              }
            }}
            aria-invalid={!!errors.dateOfBirth}
            className={inputClass(!!errors.dateOfBirth)}
          />
        </Field>
      </div>

      <hr className="mb-8 border-[#E5E7EB]" />

      <SectionHeading title="Appointment Details" />

      <div className="mb-6 grid grid-cols-1 gap-6 sm:grid-cols-2">
        <Field label="Preferred date" htmlFor="booking-preferred-date" required error={errors.preferredDate}>
          {/* Past, closed and fully booked days are greyed out and can't
              be chosen. Drawn only in the browser (see useIsBrowser). */}
          {shownMonth ? (
            <BookingCalendar
              id="booking-preferred-date"
              month={shownMonth}
              minMonth={thisMonth}
              onMonthChange={setChosenMonth}
              value={form.preferredDate}
              onSelect={(date) => {
                // A window that is taken on the new date goes back to the
                // placeholder.
                const newStatuses = windowStatuses(date, bookedByDate, new Date(), openHoursOn(weekHours, date));
                setForm((f) => ({
                  ...f,
                  preferredDate: date,
                  preferredTime: f.preferredTime && newStatuses[f.preferredTime] !== "open" ? "" : f.preferredTime,
                }));
                // Days are only greyed out once the clinic's hours have
                // loaded, so a closed day can still be picked before that.
                const problem = preferredDateProblem(date, weekHours, bookedByDate);
                setErrors((prev) => ({ ...prev, preferredDate: problem || undefined }));
              }}
              dayProblem={(date) => calendarDayProblem(date, weekHours, bookedByDate)}
              hasError={!!errors.preferredDate}
              describedBy="booking-preferred-date-hint"
            />
          ) : (
            <div className="flex h-72 items-center justify-center rounded-lg border border-[#D1D5DB] text-sm text-[#4B5563]">
              Loading the calendar...
            </div>
          )}
          {/* Hidden only when the field's error is the same "booking is
              closed" sentence, so it isn't shown twice. Other date errors
              keep it, because the open days help pick another date. */}
          {errors.preferredDate !== NO_OPEN_DAY_MESSAGE && (
            <p id="booking-preferred-date-hint" className="mt-1.5 text-sm text-[#4B5563]">
              {openDaysHint(weekHours)}
            </p>
          )}
          {/* Polite: announced when it changes, without interrupting. */}
          <p aria-live="polite" className="mt-1 text-sm text-[#4B5563]">
            {!shownMonth || availabilityLoaded
              ? availabilityFailed
                ? "We couldn't check which times are already booked. You can still send your request; we'll confirm the time with you."
                : ""
              : "Checking availability..."}
          </p>
        </Field>
        <Field label="Preferred time" htmlFor="booking-preferred-time">
          <div className="relative">
            <Clock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B7280]" />
            <select
              id="booking-preferred-time"
              value={preferredTime}
              onChange={(e) => update("preferredTime", e.target.value)}
              className={inputClass(false, !preferredTime) + " appearance-none pl-9 pr-9"}
            >
              {/* The closed box's hint while no window is chosen (also after
                  the chosen one became unavailable and was reset); hidden,
                  so it isn't one of the choices. */}
              <option value="" disabled hidden>
                Select a time window
              </option>
              {/* A window that is already booked on the chosen date, or (on
                  today's date) has already ended, can't be asked for; the
                  database refuses both too. Open windows are set back to
                  normal text (the list inherits the box's grey hint colour);
                  unavailable ones keep the grey. */}
              {/* "Not available", not "Fully booked": a part-day clinic closure
                  blocks a window too, and can't be told from bookings here. */}
              {TIME_WINDOWS.map((timeWindow) => {
                const windowStatus = statusOfWindow?.[timeWindow.label] ?? "open";
                return (
                  <option
                    key={timeWindow.label}
                    value={timeWindow.label}
                    disabled={windowStatus !== "open"}
                    className={windowStatus === "open" ? "text-[#111827]" : undefined}
                  >
                    {windowStatus === "booked" || windowStatus === "closed"
                      ? `${timeWindow.label} - Not available`
                      : timeWindow.label}
                  </option>
                );
              })}
            </select>
            {/* appearance-none removes the browser's arrow, so draw one to
                show this is a dropdown, not a text box. */}
            <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#4B5563]" />
          </div>
        </Field>
      </div>

      {/* A group of checkboxes gets a fieldset + legend instead of a label, so
          screen readers announce the question before each option. */}
      <fieldset className="mb-6">
        <legend className="mb-2 block text-sm font-medium text-[#111827]">
          Reason for visit (pick up to {MAX_BOOKING_REASONS}) <span className="text-red-600">*</span>
        </legend>
        <div
          className={`grid grid-cols-1 gap-1 rounded-lg border p-2 sm:grid-cols-2 ${
            errors.reasons ? "border-red-600" : "border-[#D1D5DB]"
          }`}
        >
          {BOOKING_REASONS.map((reason, index) => {
            const isTicked = form.reasons.includes(reason);
            // At the limit the unticked reasons are disabled, so the patient
            // sees the limit before trying instead of getting an error after.
            // The ticked ones stay enabled, so one can be unticked to make room.
            const isDisabled = isAtReasonLimit && !isTicked;
            return (
              // Each row is at least 44px tall so it's easy to tap on a phone.
              // A disabled row has no hover tint, so it doesn't look clickable.
              <label
                key={reason}
                htmlFor={`booking-reason-${index}`}
                className={`flex min-h-11 items-center gap-3 rounded-lg px-2 py-2 text-base ${
                  isDisabled
                    ? "cursor-not-allowed text-[#6B7280]"
                    : "cursor-pointer text-[#111827] hover:bg-[#F0FDFA]"
                }`}
              >
                {/* A disabled checkbox drops out of the Tab order, so the hint
                    below is tied to every checkbox to say why some are greyed. */}
                <input
                  id={`booking-reason-${index}`}
                  type="checkbox"
                  checked={isTicked}
                  disabled={isDisabled}
                  onChange={() => toggleReason(reason)}
                  aria-describedby="booking-reasons-limit-hint"
                  className={`h-5 w-5 shrink-0 accent-[#00685F] ${
                    isDisabled ? "cursor-not-allowed" : "cursor-pointer"
                  } ${focusRingClass}`}
                />
                {/* The label is a flex row, so the reason and its estimate share
                    one span; apart they would sit side by side as two columns.
                    nowrap keeps "about 1 hr 30 min" together on a phone. */}
                <span>
                  {reason}{" "}
                  <span
                    className={`whitespace-nowrap text-sm ${
                      isDisabled ? "text-[#6B7280]" : "text-[#4B5563]"
                    }`}
                  >
                    about {formatDuration(BOOKING_REASON_MINUTES[reason])}
                  </span>
                </span>
              </label>
            );
          })}
        </div>
        {/* Always in the page (empty, with no margin, when nothing is ticked)
            so screen readers hear the line when it first appears, not only
            when it changes. Not hidden: display:none would take it out of
            what screen readers track. Shown only; the estimate is never sent. */}
        <p role="status" className="mt-2 text-sm text-[#4B5563] empty:mt-0">
          {form.reasons.length > 0 &&
            `Estimated visit length: about ${formatDuration(estimateBookingMinutes(form.reasons))}. The clinic confirms the exact time.`}
        </p>
        {/* Same always-in-the-page, no-space-when-empty approach as the line
            above. Placed under it so appearing at the limit pushes nothing
            the patient is about to tap: the checkboxes and estimate stay put. */}
        <p
          id="booking-reasons-limit-hint"
          role="status"
          className="mt-1.5 text-sm text-[#4B5563] empty:mt-0"
        >
          {isAtReasonLimit &&
            `You can pick up to ${MAX_BOOKING_REASONS}. Untick one to choose another.`}
        </p>
        {errors.reasons && (
          <p role="alert" className="mt-1.5 text-sm text-red-600">
            {errors.reasons}
          </p>
        )}
      </fieldset>

      <div className="mb-8">
        <Field label="Additional notes (optional)" htmlFor="booking-notes">
          <textarea
            id="booking-notes"
            rows={4}
            placeholder="Please describe any specific symptoms or concerns..."
            maxLength={1000}
            value={form.notes}
            onChange={(e) => update("notes", e.target.value)}
            className={inputClass(false) + " resize-none"}
          />
        </Field>
      </div>

      {/* Off screen rather than display:none, which some bots know to skip.
          Out of the tab order and hidden from screen readers. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label htmlFor="booking-website">Website (leave blank)</label>
        <input
          id="booking-website"
          type="text"
          name="website"
          tabIndex={-1}
          autoComplete="off"
          value={form.website}
          onChange={(e) => update("website", e.target.value)}
        />
      </div>

      {/* Required by the Data Privacy Act: the form collects health details. */}
      <div className="mb-8">
        <label
          htmlFor="booking-consent"
          className="flex min-h-11 cursor-pointer items-start gap-3 text-sm text-[#111827]"
        >
          <input
            id="booking-consent"
            type="checkbox"
            checked={form.consent}
            onChange={(e) => update("consent", e.target.checked)}
            aria-invalid={!!errors.consent}
            className={`mt-0.5 h-5 w-5 shrink-0 cursor-pointer accent-[#00685F] ${focusRingClass}`}
          />
          <span>
            I agree that ToothPeak Dental Clinic may use these details to arrange this visit, as
            described in the{" "}
            {/* Opens in a new tab: following it in this tab would unmount the
                form and lose everything the patient has typed. */}
            <a
              href="/privacy-policy"
              target="_blank"
              rel="noopener noreferrer"
              className={`font-bold text-[#00685F] underline underline-offset-2 hover:text-[#004D45] ${focusRingClass}`}
            >
              Privacy Policy
            </a>
            . <span className="text-red-600">*</span>
          </span>
        </label>
        {errors.consent && (
          <p role="alert" className="mt-1.5 text-sm text-red-600">
            {errors.consent}
          </p>
        )}
      </div>

      <hr className="mb-6 border-[#E5E7EB]" />

      {/* The one main action is full width on phones. "Clear form" is a quiet
          text button kept away from it, because a mis-tap wipes the form. */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center justify-between gap-4 sm:justify-start">
          <p className="text-sm text-[#4B5563]">
            <span className="text-red-600">*</span> Required
          </p>
          <button
            type="button"
            onClick={handleClear}
            className={`min-h-11 rounded-lg px-2 text-sm font-medium text-[#4B5563] underline underline-offset-4 hover:text-[#00685F] ${focusRingClass}`}
          >
            Clear form
          </button>
        </div>
        <button
          type="submit"
          disabled={status === "submitting"}
          className={primaryButtonClass + " w-full sm:w-auto"}
        >
          {status === "submitting" ? (
            "Submitting…"
          ) : (
            <>
              Request Booking
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </>
          )}
        </button>
      </div>

      {status === "success" && (
        <p role="status" className="mt-4 text-base font-medium text-[#00685F]">
          Request sent. We&apos;ll email you to confirm your booking.
        </p>
      )}
      {status === "error" && (
        <p role="alert" className="mt-4 text-sm text-red-600">
          {/* A refusal by the database's own checks (errorMessage, code
              P0001: a taken time, the request limit) is expected, so it is
              shown on its own; "Something went wrong" is for real failures. */}
          {errorMessage ? (
            errorMessage
          ) : (
            <>
              Something went wrong sending your request. Please try again, or call the clinic at{" "}
              <a href={CLINIC_PHONE_LINK} className={`font-medium underline underline-offset-2 ${focusRingClass}`}>
                {CLINIC_PHONE}
              </a>
              .
            </>
          )}
        </p>
      )}
    </form>
  );
}

// No icon beside the heading, like the staff panel headings (DESIGN.md): the
// words are enough, and an icon on every heading reads as decoration.
function SectionHeading({ title }) {
  return (
    <div className="mb-5 border-b border-[#E5E7EB] pb-4">
      <h2 className={sideHeadingClass}>{title}</h2>
    </div>
  );
}

// htmlFor ties the label to its input, so tapping the label focuses the
// field and screen readers read the label out.
function Field({ label, htmlFor, required, error, children }) {
  return (
    <div>
      <label htmlFor={htmlFor} className="mb-2 block text-sm font-medium text-[#111827]">
        {label} {required && <span className="text-red-600">*</span>}
      </label>
      {children}
      {error && (
        <p role="alert" className="mt-1.5 text-sm text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}

// red-600 rather than a lighter red so an error border still stands out
// (3:1 contrast) against the white page.
// showsHint: a dropdown with nothing chosen, whose closed box shows its
// placeholder; the text is the same grey as a text box's placeholder. The
// colour is chosen here, not added on top: two text- classes would clash.
function inputClass(hasError, showsHint = false) {
  return `w-full rounded-lg border ${
    hasError ? "border-red-600" : "border-[#D1D5DB]"
  } bg-white px-3.5 py-2.5 text-base ${
    showsHint ? "text-[#6B7280]" : "text-[#111827]"
  } placeholder-[#6B7280] outline-none focus:border-[#00685F] focus:ring-1 focus:ring-[#00685F]`;
}

// The read-only Age field, written out in full instead of appended onto
// inputClass: it has its own fill and text colour, and a second bg- or text-
// class on the same field would clash with inputClass's (see publicStyles.js).
// The field is disabled; iPhone Safari fades disabled text through opacity
// and -webkit-text-fill-color, so both are set back to keep the age readable.
// The placeholder would inherit that fill colour, so it gets its own back.
const readOnlyInputClass =
  "w-full cursor-not-allowed rounded-lg border border-[#D1D5DB] bg-[#F9FAFB] px-3.5 py-2.5 text-base text-[#4B5563] placeholder-[#6B7280] outline-none disabled:opacity-100 [-webkit-text-fill-color:#4B5563] placeholder:[-webkit-text-fill-color:#6B7280]";
