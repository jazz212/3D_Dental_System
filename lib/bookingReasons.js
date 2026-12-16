// The reasons for visit a patient can tick on the online booking form, in
// the order shown. The one list for the app; the database has the same
// list in public.allowed_booking_reasons(), which both the
// appointments.reason check and submit_appointment_request use.
// lib/bookingReasons.test.mjs fails if the two drift apart.
// The same goes for MAX_BOOKING_REASONS, kept in submit_appointment_request.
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

// Professor's feedback: ticking all 12 reasons gave an estimated 11 hr 30 min
// visit, longer than the clinic's day. The database refuses more than this in
// submit_appointment_request, and lib/bookingReasons.test.mjs checks the two
// numbers match.
export const MAX_BOOKING_REASONS = 3;

// How long each reason usually takes, shown on the booking form so patients
// know roughly how long to set aside. Estimates only: nothing here is saved,
// and the clinic sets the real time. Where a reason matches a walk-in
// service, the number is copied from SERVICE_DURATION_MINUTES in
// lib/appointments.js; it isn't imported because this file is loaded
// directly by its node test and must stay import-free.
// Four reasons have no walk-in match, so their times come from published
// dental guides (2026-12-15), rounded up to the clinic's 30-minute slots.
// Not yet confirmed by the clinic:
// - Wisdom Tooth Surgery: 45-60 min in the chair, 60-90 min check-in to out.
// - Veneers / Crowns & Bridges: the first visit (preparing the tooth and
//   taking the impression) runs 60-90 min. The walk-in "Crown placement"
//   (60) is the later, shorter fitting visit, so it isn't used here.
// - Complete & Partial Dentures: impression and fitting visits run 30-60 min.
// - Other / Not Sure: the dentist has to examine first, and an exam with
//   X-rays runs 45-60 min.
export const BOOKING_REASON_MINUTES = {
  "General Checkup & Cleaning": 30,
  "Dental Filling": 60,
  "Tooth Extraction": 60,
  "Wisdom Tooth Surgery": 90,
  "Root Canal Treatment": 90,
  "Veneers / Crowns & Bridges": 90,
  "Complete & Partial Dentures": 60,
  "Braces / Orthodontics Consultation": 30,
  "Dental Implant Consultation": 30,
  "Teeth Whitening": 60,
  "X-Ray Services": 30,
  "Other / Not Sure": 60,
};

// The shortest visit, and what an unknown reason counts as; the same 30
// minutes estimateDurationMinutes in lib/appointments.js uses.
const MINIMUM_VISIT_MINUTES = 30;

// Several reasons in one visit take the sum of their times, like walk-ins.
export function estimateBookingMinutes(reasons) {
  const total = reasons.reduce(
    (sum, reason) => sum + (BOOKING_REASON_MINUTES[reason] || MINIMUM_VISIT_MINUTES),
    0,
  );
  return Math.max(total, MINIMUM_VISIT_MINUTES);
}

// 30 -> "30 min", 60 -> "1 hr", 90 -> "1 hr 30 min".
export function formatDuration(minutes) {
  const hours = Math.floor(minutes / 60);
  const leftoverMinutes = minutes % 60;
  if (hours === 0) return `${leftoverMinutes} min`;
  if (leftoverMinutes === 0) return `${hours} hr`;
  return `${hours} hr ${leftoverMinutes} min`;
}
