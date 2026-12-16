import { sideHeadingClass } from "./publicStyles";

// The clinic's dentists under a "Dentists" heading, as plain rows like the
// clinic hours beside it: the name plate by a clinic's door, on About &
// Location. The page passes its headingId (about-…), like WeekHoursList.
// No initials circles: the user found the old mint band with circles too
// AI-looking (2026-12-13). "DMD" after each name already says what they
// are, so no title line repeats it.
// The names are also used by the home page's dentists band (DentistStrip.js),
// so both pages always name the same people and a new dentist is added once.
// The photos are only shown on home, from the user's photos (2026-12-16):
// photoSrc is the whole photo, square, 640px, so it stays sharp at the
// band's largest size (288px) on a screen with twice the pixels.

export const dentists = [
  {
    name: "Dr. Feliza Joy C. Taroy, DMD",
    photoSrc: "/dentists/feliza-taroy.jpg",
  },
  {
    name: "Dr. Justin Louis F. Valerio, DMD",
    photoSrc: "/dentists/justin-valerio.jpg",
  },
];

export default function DentistList({ headingId }) {
  return (
    <section aria-labelledby={headingId}>
      <h2 id={headingId} className={sideHeadingClass}>
        Dentists
      </h2>
      <ul className="mt-2.5 text-[17px] text-[#111827]">
        {dentists.map(({ name }) => (
          <li key={name} className="border-b border-[#E5E7EB] px-3 py-2.5 last:border-b-0">
            {name}
          </li>
        ))}
      </ul>
    </section>
  );
}
