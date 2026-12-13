import { sideHeadingClass } from "./publicStyles";

// The clinic's dentists under a "Dentists" heading, as plain rows like the
// clinic hours beside it: the name plate by a clinic's door. Shared by the
// home page and About & Location, so both always name the same people. Each
// page passes its own headingId (home-…, about-…), like WeekHoursList.
// No photos and no initials circles: the user found the old mint band with
// circles too AI-looking (2026-12-13). "DMD" after each name already says
// what they are, so no title line repeats it.

const dentists = [
  "Dr. Feliza Joy C. Taroy, DMD",
  "Dr. Justin Louis F. Valerio, DMD",
];

export default function DentistList({ headingId }) {
  return (
    <section aria-labelledby={headingId}>
      <h2 id={headingId} className={sideHeadingClass}>
        Dentists
      </h2>
      <ul className="mt-2.5 text-[17px] text-[#111827]">
        {dentists.map((name) => (
          <li key={name} className="border-b border-[#E5E7EB] px-3 py-2.5 last:border-b-0">
            {name}
          </li>
        ))}
      </ul>
    </section>
  );
}
