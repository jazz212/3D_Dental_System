// The clinic's dentists as a row of names. Shared by the home page and About
// & Location, so both always name the same people; each page adds its own
// band and heading around it. No photos yet, so each dentist gets an
// initials circle, like the patient record in the dashboard.

const specialists = [
  { name: "Dr. Feliza Joy C. Taroy, DMD", role: "Doctor of Dental Medicine" },
  { name: "Dr. Justin Louis F. Valerio, DMD", role: "Doctor of Dental Medicine" },
];

export default function DentistList() {
  return (
    <ul className="mt-6 flex flex-wrap gap-x-14 gap-y-5">
      {specialists.map(({ name, role }) => (
        <li key={name} className="flex min-w-0 items-center gap-4">
          <span
            aria-hidden="true"
            className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full border border-[#E5E7EB] bg-white text-lg font-extrabold text-[#004D45]"
          >
            {initialsOf(name)}
          </span>
          <div className="min-w-0">
            <p className="text-xl font-bold text-[#111827]">{name}</p>
            <p className="mt-0.5 text-base text-[#4B5563]">{role}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

// "Dr. Feliza Joy C. Taroy, DMD" -> "FT": the first and last name only,
// skipping the "Dr." title in front and the degree after the comma.
function initialsOf(fullName) {
  const nameBeforeComma = fullName.split(",")[0];
  const nameWords = nameBeforeComma.split(" ").filter((word) => word !== "" && word !== "Dr.");
  if (nameWords.length === 0) return "";

  const firstInitial = nameWords[0][0];
  if (nameWords.length === 1) return firstInitial.toUpperCase();
  const lastInitial = nameWords[nameWords.length - 1][0];
  return (firstInitial + lastInitial).toUpperCase();
}
