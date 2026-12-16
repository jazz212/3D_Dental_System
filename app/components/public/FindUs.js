import { ArrowRight } from "lucide-react";
import {
  CLINIC_ADDRESS,
  CLINIC_DIRECTIONS_URL,
  CLINIC_MAP_EMBED_URL,
  CLINIC_PHONE,
  CLINIC_PHONE_LINK,
} from "@/lib/clinicContact";
import { arrowLinkClass, sideHeadingClass } from "./publicStyles";

// Where the clinic is, in two pieces: the map is shared by the home page and
// About & Location, so both show the same pin; the words are on About only:
// - FindUs: the address, turn-by-turn directions one tap away (Google Maps
//   opens in a new tab or its app) and a Call link, on white under the photo
//   header. The page passes its headingId (about-…), matching the other ids
//   on that page.
// - ClinicMap: the Google map, darkened, on the photo header itself.
// They are separate because the map sits on the photo while the text stays
// below it.
export default function FindUs({ headingId }) {
  return (
    <section aria-labelledby={headingId}>
      <h2 id={headingId} className={sideHeadingClass}>
        Find us
      </h2>
      <p className="mt-2 text-[17px] leading-relaxed text-[#374151]">{CLINIC_ADDRESS}</p>
      <a href={CLINIC_DIRECTIONS_URL} target="_blank" rel="noopener noreferrer" className={`${arrowLinkClass} mt-1`}>
        Get directions
        <span className="sr-only"> (opens in a new tab)</span>
        <ArrowRight aria-hidden="true" className="h-4.5 w-4.5" />
      </a>
      <p>
        <a href={CLINIC_PHONE_LINK} className={arrowLinkClass + " tabular-nums"}>
          Call {CLINIC_PHONE}
        </a>
      </p>
    </section>
  );
}

// The map in dark mode, for the photo header.
// - Google's embed has no dark style of its own, so its colours are flipped
//   in the browser: invert turns the light map dark, and hue-rotate turns
//   the colours back round, so the pin stays red. Written as an arbitrary
//   property so the two filters run in exactly this order.
// - The border sits on the wrapper, not the iframe: the filter would invert
//   it too, turning the faint white border dark.
// - No focus ring of our own: Tab goes straight to Google's links inside the
//   frame (another site, which the page can't style), and the wrapper never
//   counts as focused (focus-within was tried; it never matched in Edge,
//   2026-12-12). Google's own ring shows on its links, still visible through
//   the filter.
// - Still loaded lazily: an iframe in view loads at once anyway (desktop),
//   and on phones the map is below the first screen.
export function ClinicMap() {
  return (
    <div className="overflow-hidden rounded-lg border border-white/20">
      <iframe
        title="ToothPeak Dental Clinic location"
        src={CLINIC_MAP_EMBED_URL}
        loading="lazy"
        referrerPolicy="no-referrer-when-downgrade"
        className="block h-50 w-full [filter:invert(90%)_hue-rotate(180deg)]"
      />
    </div>
  );
}
