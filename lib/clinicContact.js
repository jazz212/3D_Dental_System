// The clinic's contact details in one place, so every page shows the same
// number, hours and address, and links to the same map.

export const CLINIC_PHONE = "0966 990 8551";

// tel: links need the international form (+63, without the leading 0) so
// a tap dials correctly from any phone.
export const CLINIC_PHONE_LINK = "tel:+639669908551";

export const CLINIC_ADDRESS =
  "FGC Building, Tagaytay-Nasugbu Road, Aguinaldo Highway, cor. Airborne St., Maharlika East, Tagaytay City.";

// Display text only. Booking rules use the hours saved in Settings ->
// Operating Hours (lib/clinicHours.js); keep this text in step with them.
export const CLINIC_HOURS = "Tue – Sat, 9:00 AM – 5:00 PM";
export const CLINIC_CLOSED_DAYS = "Closed Sunday and Monday";

// Opens turn-by-turn directions in Google Maps (the app on phones).
export const CLINIC_DIRECTIONS_URL =
  "https://www.google.com/maps/dir/?api=1&destination=ToothPeak%20Dental%20Clinic%2C%20FGC%20Building%2C%20Tagaytay-Nasugbu%20Road%2C%20Tagaytay%20City";

// The Google map shown in a page (home page and About & Location). Kept here
// so both show the same pin.
export const CLINIC_MAP_EMBED_URL =
  "https://maps.google.com/maps?q=ToothPeak%20Dental%20Clinic%2C%20FGC%20Building%2C%20Tagaytay-Nasugbu%20Road%2C%20Tagaytay%20City&output=embed";

// "0917 555-1234" -> "tel:+639175551234". Phone numbers are typed in freely,
// so everything but digits and a leading + is dropped, and a local leading 0
// becomes +63 (same rule as CLINIC_PHONE_LINK above). Returns null when
// there is nothing to dial.
export function toTelLink(phoneNumber) {
  const digitsOnly = (phoneNumber || "").replace(/[^\d+]/g, "");
  if (digitsOnly.length < 7) return null;
  const international = digitsOnly.startsWith("0")
    ? `+63${digitsOnly.slice(1)}`
    : digitsOnly;
  return `tel:${international}`;
}
