import Link from "next/link";
import {
  CLINIC_ADDRESS,
  CLINIC_DIRECTIONS_URL,
  CLINIC_PHONE,
  CLINIC_PHONE_LINK,
} from "@/lib/clinicContact";
import ClinicHoursText from "./ClinicHoursText";

// The main pages come first: on phones the footer is the second place to
// find them, after the header menu.
const footerLinks = [
  { label: "Home", href: "/" },
  { label: "Services", href: "/services" },
  { label: "About Us", href: "/about-us" },
  { label: "Book Appointment", href: "/appointments" },
  { label: "Location", href: "/location" },
  { label: "Contact Support", href: "/contact-support" },
  { label: "Privacy Policy", href: "/privacy-policy" },
  { label: "Terms of Service", href: "/terms-of-service" },
];

// min-h-11 makes each link a comfortable tap target on phones (44px).
const footerLinkClass =
  "inline-flex min-h-11 items-center text-sm text-[#1F2D28] underline decoration-transparent underline-offset-4 transition-all duration-200 hover:text-[#1F4A3D] hover:decoration-[#1F4A3D]";

const footerHeadingClass = "font-display text-lg text-[#1F4A3D]";

// Every public page ends with the clinic's essentials (where, when, how to
// reach it) side by side, then the page links, instead of a centred stack.
export default function Footer() {
  return (
    // Side padding sits inside the max-width boxes, as in the header, so the
    // footer's left edge lines up with the page content above it.
    <footer className="paper border-t border-[#E6DFCB] pt-10 pb-6">
      <div className="mx-auto grid max-w-7xl gap-8 px-5 sm:px-8 md:grid-cols-3">
        <div>
          <h2 className={footerHeadingClass}>ToothPeak Dental Clinic</h2>
          <p className="mt-2 max-w-xs text-sm text-gray-700">{CLINIC_ADDRESS}</p>
          <a
            href={CLINIC_DIRECTIONS_URL}
            target="_blank"
            rel="noopener noreferrer"
            className={footerLinkClass + " font-semibold"}
          >
            Get directions
          </a>
        </div>

        <div>
          <h2 className={footerHeadingClass}>Hours</h2>
          <p className="mt-2 text-sm tabular-nums text-gray-700">
            <ClinicHoursText />
          </p>
          <a href={CLINIC_PHONE_LINK} className={footerLinkClass + " font-semibold"}>
            Call {CLINIC_PHONE}
          </a>
        </div>

        <nav aria-label="Footer">
          <h2 className={footerHeadingClass}>Pages</h2>
          <ul className="mt-1 grid grid-cols-2 gap-x-6">
            {footerLinks.map(({ label, href }) => (
              <li key={label}>
                <Link href={href} className={footerLinkClass}>
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>

      <div className="mx-auto mt-8 max-w-7xl px-5 sm:px-8">
        <div className="flex flex-col gap-1 border-t border-[#E6DFCB] pt-4 sm:flex-row sm:items-center sm:justify-between">
          <span className="text-sm text-gray-700">
            © {new Date().getFullYear()} ToothPeak Dental Clinic. Precision Care, Natural Smiles.
          </span>
          {/* "/" is the public website, so staff need a way in from here.
              Kept apart from the patient links so patients don't mistake it
              for something meant for them. */}
          <Link href="/login" className={footerLinkClass}>
            Staff login
          </Link>
        </div>
      </div>
    </footer>
  );
}
