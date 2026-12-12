import { CLINIC_CLOSED_DAYS, CLINIC_HOURS } from "@/lib/clinicContact";
import { dayNameOf } from "@/lib/clinicHours";
import { formatTime, getLocalDateString } from "@/lib/appointmentTimes";
import { sideHeadingClass } from "./publicStyles";

// The clinic's week of opening hours under a "Clinic hours" heading. Shared
// by the home page and About & Location, so both show the same list. The
// page loads the hours (useClinicHours) and passes them in. Each page passes
// its own headingId (home-…, about-…), matching the other ids on that page.

const DAYS_MONDAY_FIRST = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export default function WeekHoursList({ headingId, weekHours, isLoading }) {
  return (
    <section aria-labelledby={headingId}>
      <h2 id={headingId} className={sideHeadingClass}>
        Clinic hours
      </h2>
      <div className="mt-2.5">
        <WeekHoursRows weekHours={weekHours} isLoading={isLoading} />
      </div>
    </section>
  );
}

// The week as a list from Monday, with today filled mint and labelled
// "Today", so nobody has to work out the day. Shows the usual hours text when
// the saved hours can't be read, and a neutral line while they load, so a
// patient never sees the wrong days flash up.
function WeekHoursRows({ weekHours, isLoading }) {
  if (isLoading) {
    return <p className="text-base text-[#4B5563]">Loading this week&apos;s hours…</p>;
  }
  if (!weekHours) {
    return (
      <p className="text-[17px] leading-relaxed tabular-nums text-[#374151]">
        {CLINIC_HOURS}
        <br />
        {CLINIC_CLOSED_DAYS}
      </p>
    );
  }

  const todayName = dayNameOf(getLocalDateString(new Date()));
  return (
    <ul className="text-[17px] tabular-nums">
      {DAYS_MONDAY_FIRST.map((dayName) => {
        const openHours = weekHours.find((dayHours) => dayHours.day === dayName && dayHours.isOpen);
        const isToday = dayName === todayName;
        const rowLookClass = isToday
          ? "rounded-lg bg-[#F0FDFA] font-bold"
          : "border-b border-[#E5E7EB] last:border-b-0";
        return (
          <li
            key={dayName}
            aria-current={isToday ? "date" : undefined}
            className={`flex justify-between gap-3 px-3 py-2.5 text-[#111827] ${rowLookClass}`}
          >
            {/* On narrow phones the bold "Wednesday Today" and the hours don't
                fit on one line. The day takes only the space the hours leave
                (flex-1), so "Today" drops under the day name first; it never
                gets narrower than the day name itself. A real space (not a
                margin) before "Today" is what lets it wrap, and screen
                readers hear two words. */}
            <span className="flex-1">
              {dayName}
              {isToday && (
                <>
                  {" "}
                  <span className="text-sm text-[#00685F]">Today</span>
                </>
              )}
            </span>
            {/* Each time stays whole, so the hours can only break after the
                dash ("9:00 AM –" / "5:00 PM"), right-aligned. */}
            {openHours ? (
              <span className="text-right">
                <span className="whitespace-nowrap">{formatTime(openHours.openTime)} –</span>{" "}
                <span className="whitespace-nowrap">{formatTime(openHours.closeTime)}</span>
              </span>
            ) : (
              <span className="text-[#4B5563]">Closed</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
