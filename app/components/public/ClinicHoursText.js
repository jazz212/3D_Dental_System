"use client";
import { CLINIC_CLOSED_DAYS, CLINIC_HOURS } from "@/lib/clinicContact";
import { describeWeekHours, hasAnyOpenDay } from "@/lib/clinicHours";
import { useClinicHours } from "@/lib/useClinicHours";

// The clinic's hours as the public pages show them, read from Settings ->
// Operating Hours so the website always matches what can be booked. Until
// they load (or if they can't, or no day is set as open), the usual hours
// from lib/clinicContact.js are shown, so the line is never empty.
// showClosedDays adds the second line ("Closed Sunday and Monday").
export default function ClinicHoursText({ showClosedDays = true }) {
  const { weekHours } = useClinicHours();
  const { hoursText, closedText } = hasAnyOpenDay(weekHours)
    ? describeWeekHours(weekHours)
    : { hoursText: CLINIC_HOURS, closedText: CLINIC_CLOSED_DAYS };

  return (
    <>
      {hoursText}
      {showClosedDays && closedText && (
        <>
          <br />
          {closedText}
        </>
      )}
    </>
  );
}
