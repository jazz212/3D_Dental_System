// The clinic's dentists, as staff pick them in the Dentist (treatment
// record) and Examined by (consent) dropdowns. The name is saved as this
// exact text. To add a dentist, add one line here.
// (The public pages list them with "DMD" in app/components/public/DentistList.js.)
export const DENTISTS = [
  "Dr. Feliza Joy C. Taroy",
  "Dr. Justin Louis F. Valerio",
];

export const PREVIOUS_ENTRY_SUFFIX = " (previous entry)";

// The choices for a dentist dropdown showing currentValue. A record saved
// before the dropdown existed may hold a name typed by hand ("Dr. Johnny");
// it's offered first, marked "(previous entry)", so opening and saving the
// form keeps it. Once a listed dentist is chosen it's no longer the current
// value, and the extra choice is gone.
// Returns [{ value, label, isPrevious }].
export function dentistOptions(currentValue) {
  const options = DENTISTS.map((name) => ({ value: name, label: name, isPrevious: false }));
  const saved = (currentValue ?? "").trim();
  if (saved === "" || DENTISTS.includes(saved)) return options;
  return [{ value: currentValue, label: `${saved}${PREVIOUS_ENTRY_SUFFIX}`, isPrevious: true }, ...options];
}
