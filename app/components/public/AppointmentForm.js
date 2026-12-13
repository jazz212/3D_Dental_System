"use client";

import { useState } from "react";
import { ArrowRight, Calendar, ChevronDown, Clock } from "lucide-react";
import { focusRingClass, primaryButtonClass, sideHeadingClass } from "./publicStyles";
import { submitAppointmentRequest } from "@/lib/appointmentRequests";
import { BOOKING_REASONS } from "@/lib/bookingReasons";
import { ageInYears, formatAge, isFutureDate, isValidDate } from "@/lib/age";
import { getLocalDateString, timeToMinutes } from "@/lib/appointmentTimes";
import { CLINIC_PHONE, CLINIC_PHONE_LINK } from "@/lib/clinicContact";
import { mobileNumberProblem } from "@/lib/phoneNumber";
import { describeOpenDays, hasAnyOpenDay, hoursForDate } from "@/lib/clinicHours";
import { useClinicHours } from "@/lib/useClinicHours";

// Postgres's code for a RAISE EXCEPTION without its own code: the friendly
// field checks inside submit_appointment_request.
const DATABASE_CHECK_FAILED = "P0001";

// label is also the value saved; the database accepts exactly these three.
// endTime lets today's windows that are already over be greyed out.
const TIME_WINDOWS = [
  { label: "Morning (9:00 AM - 11:00 AM)", endTime: "11:00" },
  { label: "Midday (11:00 AM - 2:00 PM)", endTime: "14:00" },
  { label: "Afternoon (2:00 PM - 5:00 PM)", endTime: "17:00" },
];

function minutesNow() {
  const now = new Date();
  return now.getHours() * 60 + now.getMinutes();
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

// Why a preferred date can't be requested, or null when it's fine. Compared
// with the visitor's own date, which is the clinic's (UTC+8) for patients.
// The open days and closing time come from the clinic's saved hours
// (weekHours); while they're still loading only the past-date check runs,
// and the database checks the rest when the request is sent.
function preferredDateProblem(date, weekHours) {
  if (!date) return "Choose a preferred date.";
  const todayString = getLocalDateString(new Date());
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
  return null;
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
    const dateProblem = preferredDateProblem(form.preferredDate, weekHours);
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
      await submitAppointmentRequest(form);

      setStatus("success");
      setForm(initialForm);
    } catch (err) {
      // Already logged in lib. Only the database function's own checks
      // (RAISE EXCEPTION, code P0001) are written for visitors; any other
      // error is technical text, so the generic message is shown instead.
      setErrorMessage(err?.code === DATABASE_CHECK_FAILED ? err.message : "");
      setStatus("error");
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
            readOnly
            tabIndex={-1}
            aria-readonly="true"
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
              e.target.max = getLocalDateString(new Date());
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
          <div className="relative">
            <Calendar className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B7280]" />
            <input
              id="booking-preferred-date"
              type="date"
              // No past dates: a request is always for a visit still to come.
              // Set when the picker opens, in the browser: the server runs in
              // UTC, so between midnight and 8 AM here its "today" is yesterday.
              onFocus={(e) => {
                e.target.min = getLocalDateString(new Date());
              }}
              value={form.preferredDate}
              onChange={(e) => {
                update("preferredDate", e.target.value);
                // Said right away: a phone's date picker can't grey out
                // the days the clinic is closed.
                const problem = e.target.value && preferredDateProblem(e.target.value, weekHours);
                if (problem) setErrors((prev) => ({ ...prev, preferredDate: problem }));
              }}
              aria-invalid={!!errors.preferredDate}
              aria-describedby="booking-preferred-date-hint"
              className={inputClass(!!errors.preferredDate) + " pl-9"}
            />
          </div>
          {/* Hidden only when the field's error is the same "booking is
              closed" sentence, so it isn't shown twice. Other date errors
              keep it, because the open days help pick another date. */}
          {errors.preferredDate !== NO_OPEN_DAY_MESSAGE && (
            <p id="booking-preferred-date-hint" className="mt-1.5 text-sm text-[#4B5563]">
              {openDaysHint(weekHours)}
            </p>
          )}
        </Field>
        <Field label="Preferred time" htmlFor="booking-preferred-time">
          <div className="relative">
            <Clock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B7280]" />
            <select
              id="booking-preferred-time"
              value={form.preferredTime}
              onChange={(e) => update("preferredTime", e.target.value)}
              className={inputClass(false) + " appearance-none pl-9 pr-9"}
            >
              <option value="">Select a time window</option>
              {/* On today's date, a window that has already ended can't be
                  asked for (the database refuses it too). */}
              {TIME_WINDOWS.map((timeWindow) => (
                <option
                  key={timeWindow.label}
                  value={timeWindow.label}
                  disabled={
                    form.preferredDate === getLocalDateString(new Date()) &&
                    minutesNow() >= timeToMinutes(timeWindow.endTime)
                  }
                >
                  {timeWindow.label}
                </option>
              ))}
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
          Reason for visit (select all that apply) <span className="text-red-600">*</span>
        </legend>
        <div
          className={`grid grid-cols-1 gap-1 rounded-lg border p-2 sm:grid-cols-2 ${
            errors.reasons ? "border-red-600" : "border-[#D1D5DB]"
          }`}
        >
          {BOOKING_REASONS.map((t, index) => (
            // Each row is at least 44px tall so it's easy to tap on a phone.
            <label
              key={t}
              htmlFor={`booking-reason-${index}`}
              className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2 py-2 text-base text-[#111827] hover:bg-[#F0FDFA]"
            >
              <input
                id={`booking-reason-${index}`}
                type="checkbox"
                checked={form.reasons.includes(t)}
                onChange={() => toggleReason(t)}
                className={`h-5 w-5 shrink-0 cursor-pointer accent-[#00685F] ${focusRingClass}`}
              />
              {t}
            </label>
          ))}
        </div>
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
          Something went wrong sending your request.
          {errorMessage ? (
            ` ${errorMessage}`
          ) : (
            <>
              {" "}Please try again, or call the clinic at{" "}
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
function inputClass(hasError) {
  return `w-full rounded-lg border ${
    hasError ? "border-red-600" : "border-[#D1D5DB]"
  } bg-white px-3.5 py-2.5 text-base text-[#111827] placeholder-[#6B7280] outline-none focus:border-[#00685F] focus:ring-1 focus:ring-[#00685F]`;
}

// The read-only Age field, written out in full instead of appended onto
// inputClass: it has its own fill and text colour, and a second bg- or text-
// class on the same field would clash with inputClass's (see publicStyles.js).
const readOnlyInputClass =
  "w-full cursor-not-allowed rounded-lg border border-[#D1D5DB] bg-[#F9FAFB] px-3.5 py-2.5 text-base text-[#4B5563] placeholder-[#6B7280] outline-none";
