// The reasons for visit a patient can tick on the online booking form, in
// the order shown. The one list for the app; the database has the same
// list in public.allowed_booking_reasons(), which both the
// appointments.reason check and submit_appointment_request use.
// lib/bookingReasons.test.mjs fails if the two drift apart.
//
// The chosen reasons are saved as one text, joined with REASON_SEPARATOR,
// and the database splits them on it, so no reason may contain ", ".
// Adding a reason needs a migration that adds it to the database list too.
// Never remove one: saved appointments keep the reasons they were made with.
export const BOOKING_REASONS = [
  "General Checkup & Cleaning",
  "Dental Filling",
  "Tooth Extraction",
  "Wisdom Tooth Surgery",
  "Root Canal Treatment",
  "Veneers / Crowns & Bridges",
  "Complete & Partial Dentures",
  "Braces / Orthodontics Consultation",
  "Dental Implant Consultation",
  "Teeth Whitening",
  "X-Ray Services",
  "Other / Not Sure",
];

export const REASON_SEPARATOR = ", ";
