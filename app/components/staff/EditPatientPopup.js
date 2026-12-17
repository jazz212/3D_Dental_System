"use client";
import { useState } from "react";
import Link from "next/link";
import Dialog, { dialogBodyClass, dialogFooterClass } from "./Dialog";
import {
  fieldClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "./staffStyles";
import { findPatientsWithSameIdentity, updatePatientDetails } from "@/lib/patients";
import { identityChanged, matchSummary } from "@/lib/patientDuplicates";
import { birthDateProblem } from "@/lib/age";
import { getLocalDateString } from "@/lib/appointmentTimes";
import { isPhoneNumberFormatError, PHONE_NUMBER_HINT, phoneNumberProblem } from "@/lib/phoneNumber";
import { emailProblem } from "@/lib/emailAddress";

// What to tell staff, by where it belongs. "save" is for a failed save that
// isn't about one field.
const NO_PROBLEMS = { fullName: null, birthDate: null, contactNumber: null, email: null, save: null };

// The database has null for a detail that was never given; inputs need "".
function toFormDetails(patient) {
  return {
    fullName: patient.full_name || "",
    birthDate: patient.date_of_birth || "",
    sex: patient.sex || "",
    contactNumber: patient.contact_number || "",
    email: patient.email || "",
    address: patient.address || "",
    civilStatus: patient.civil_status || "",
    occupation: patient.occupation || "",
    nationality: patient.nationality || "",
    religion: patient.religion || "",
  };
}

function findFieldProblems(details) {
  return {
    ...NO_PROBLEMS,
    fullName: details.fullName.trim() ? null : "Enter the patient's full name.",
    birthDate: birthDateProblem(details.birthDate),
    contactNumber: phoneNumberProblem(details.contactNumber),
    email: emailProblem(details.email),
  };
}

function describeSaveFailure(error) {
  if (isPhoneNumberFormatError(error)) {
    return { ...NO_PROBLEMS, contactNumber: PHONE_NUMBER_HINT };
  }
  return {
    ...NO_PROBLEMS,
    save: "Details weren't saved. Check your connection and try again.",
  };
}

// The form is taller than a phone screen, so a message at its end could
// appear out of sight. Used as a ref: runs once, when the message appears.
function bringIntoView(element) {
  element?.scrollIntoView({ block: "center" });
}

// Name and birth date are how the clinic tells patients apart, so changing
// them first looks for another patient who already has the same ones. It only
// warns, because twins and namesakes are real.
export default function EditPatientPopup({ patient, onClose, onSaved }) {
  const [details, setDetails] = useState(() => toFormDetails(patient));
  const [problems, setProblems] = useState(NO_PROBLEMS);
  // Other patients with the same name and birth date. While they are listed,
  // the button reads "Save anyway", so pressing it is the confirmation.
  const [matches, setMatches] = useState([]);
  const [isSaving, setIsSaving] = useState(false);

  const handleChange = (event) => {
    // Typing during the lookup would let "Save anyway" save a name or birth
    // date that was never checked.
    if (isSaving) return;
    const { name, value } = event.target;
    setDetails((previous) => ({ ...previous, [name]: value }));
    setProblems((previous) => ({ ...previous, [name]: null, save: null }));
    // A different name or birth date needs its own check.
    if (name === "fullName" || name === "birthDate") setMatches([]);
  };

  const findUnconfirmedMatches = async () => {
    const isConfirmed = matches.length > 0;
    if (isConfirmed || !identityChanged(patient, details)) return [];
    return findPatientsWithSameIdentity(patient.id, details.fullName, details.birthDate);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const fieldProblems = findFieldProblems(details);
    setProblems(fieldProblems);
    if (Object.values(fieldProblems).some(Boolean)) return;

    setIsSaving(true);
    let updatedPatient;
    try {
      const unconfirmedMatches = await findUnconfirmedMatches();
      if (unconfirmedMatches.length > 0) {
        setMatches(unconfirmedMatches);
        return;
      }
      updatedPatient = await updatePatientDetails(patient, details);
    } catch (error) {
      // The pop-up stays open so nothing typed is lost.
      setProblems(describeSaveFailure(error));
      return;
    } finally {
      setIsSaving(false);
    }
    // Closes straight away: the new details showing on the page behind it
    // are the confirmation.
    onSaved(updatedPatient);
    onClose();
  };

  const saveLabel = matches.length > 0 ? "Save anyway" : "Save changes";

  return (
    // Can't be closed while saving: the lookup would finish and the save go
    // ahead after staff had pressed Cancel.
    <Dialog title="Edit patient details" onClose={isSaving ? () => {} : onClose} wide>
      {/* noValidate: the browser's own email message would stop the form
          before our checks run, and it shows only one problem at a time. */}
      <form onSubmit={handleSubmit} noValidate>
        <div className={dialogBodyClass}>
          <FieldGroup legend="Identity">
            <div className="sm:col-span-2">
              <TextField
                label="Full name"
                name="fullName"
                placeholder="Last, First, M.I."
                isRequired
                value={details.fullName}
                onChange={handleChange}
                hasProblem={Boolean(problems.fullName)}
              />
            </div>
            <TextField
              label="Birth date"
              name="birthDate"
              type="date"
              isRequired
              // No future dates: the picker greys them out. Set when it
              // opens, like Add Patient, so a page left open overnight still
              // offers the right "today".
              onFocus={(event) => {
                event.target.max = getLocalDateString(new Date());
              }}
              value={details.birthDate}
              onChange={handleChange}
              hasProblem={Boolean(problems.birthDate)}
            />
            <SelectField label="Sex" name="sex" value={details.sex} onChange={handleChange}>
              <option value="male">Male</option>
              <option value="female">Female</option>
            </SelectField>
          </FieldGroup>

          <FieldGroup legend="Contact and personal">
            <TextField
              label="Mobile / phone"
              name="contactNumber"
              type="tel"
              inputMode="tel"
              placeholder="+63 9XX XXX XXXX"
              value={details.contactNumber}
              onChange={handleChange}
              hasProblem={Boolean(problems.contactNumber)}
            />
            <TextField
              label="Email"
              name="email"
              type="email"
              inputMode="email"
              placeholder="Optional, e.g. jane@example.com"
              maxLength={254}
              value={details.email}
              onChange={handleChange}
              hasProblem={Boolean(problems.email)}
            />
            <div className="sm:col-span-2">
              <TextField
                label="Address"
                name="address"
                value={details.address}
                onChange={handleChange}
              />
            </div>
            <SelectField
              label="Civil status"
              name="civilStatus"
              value={details.civilStatus}
              onChange={handleChange}
            >
              <option value="single">Single</option>
              <option value="married">Married</option>
              <option value="widowed">Widowed</option>
              <option value="separated">Separated</option>
            </SelectField>
            <TextField
              label="Occupation"
              name="occupation"
              value={details.occupation}
              onChange={handleChange}
            />
            <TextField
              label="Nationality"
              name="nationality"
              value={details.nationality}
              onChange={handleChange}
            />
            <TextField
              label="Religion"
              name="religion"
              value={details.religion}
              onChange={handleChange}
            />
          </FieldGroup>

          <SameIdentityNotice matches={matches} />
          <ProblemMessages problems={problems} />

          {/* Each booking keeps its own copy. The phone and email can differ
              on purpose (a parent booking for a child). */}
          <p className="text-sm text-gray-600">
            Appointments already booked keep their old name, phone and email.
          </p>
        </div>

        <div className={dialogFooterClass}>
          <button type="button" onClick={onClose} disabled={isSaving} className={secondaryButtonClass}>
            Cancel
          </button>
          <button type="submit" disabled={isSaving} className={primaryButtonClass}>
            {isSaving ? "Saving..." : saveLabel}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function FieldGroup({ legend, children }) {
  return (
    <fieldset className="min-w-0">
      <legend className="mb-2 text-sm font-bold text-gray-900">{legend}</legend>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">{children}</div>
    </fieldset>
  );
}

// autoComplete is off because the browser would offer the staff member's own
// phone, email and address, not the patient's.
function TextField({ label, name, isRequired = false, hasProblem = false, ...inputProps }) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={`edit-patient-${name}`} className={labelClass}>
        {label}
        {/* The star is only for sighted users; aria-required tells screen readers. */}
        {isRequired && <span aria-hidden="true" className="text-red-600"> *</span>}
      </label>
      <input
        type="text"
        {...inputProps}
        id={`edit-patient-${name}`}
        name={name}
        autoComplete="off"
        aria-required={isRequired}
        aria-invalid={hasProblem}
        aria-describedby={hasProblem ? `edit-patient-${name}-problem` : undefined}
        className={fieldClass(hasProblem)}
      />
    </div>
  );
}

// children: the real choices, after "Not recorded".
function SelectField({ label, name, value, onChange, children }) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={`edit-patient-${name}`} className={labelClass}>
        {label}
      </label>
      <select
        id={`edit-patient-${name}`}
        name={name}
        autoComplete="off"
        value={value}
        onChange={onChange}
        className={fieldClass()}
      >
        {/* Can be chosen, unlike Add Patient's "Select" hint: it's the only
            way to clear an answer saved by mistake. */}
        <option value="">Not recorded</option>
        {children}
      </select>
    </div>
  );
}

// The links open in a new tab so staff can compare the records without
// losing what they typed here.
function SameIdentityNotice({ matches }) {
  if (matches.length === 0) return null;
  return (
    <div
      ref={bringIntoView}
      role="alert"
      className="flex flex-col gap-1 text-sm text-amber-800 bg-amber-50 p-3 rounded"
    >
      <p>Another patient already has this name and birth date:</p>
      <ul>
        {matches.map((match) => (
          <li key={match.id}>
            <Link
              href={`/dashboard/patient-records/${match.id}`}
              target="_blank"
              className="inline-flex items-center pointer-coarse:min-h-11 rounded font-medium underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-[#00685F]"
            >
              {matchSummary(match)}
              {match.archived_at ? " · Archived" : ""}
              <span className="sr-only"> (opens in a new tab)</span>
            </Link>
          </li>
        ))}
      </ul>
      <p>Save only if this is a different person.</p>
    </div>
  );
}

// Lists every problem found, so staff can fix them all in one go.
function ProblemMessages({ problems }) {
  const foundProblems = Object.entries(problems).filter(([, message]) => message);
  if (foundProblems.length === 0) return null;
  return (
    <div
      ref={bringIntoView}
      role="alert"
      className="flex flex-col gap-1 text-sm text-red-600 bg-red-50 p-3 rounded"
    >
      {foundProblems.map(([name, message]) => (
        <p key={name} id={`edit-patient-${name}-problem`}>
          {message}
        </p>
      ))}
    </div>
  );
}
