import Link from "next/link";
import {
  CLINIC_ADDRESS,
  CLINIC_DIRECTIONS_URL,
  CLINIC_PHONE,
  CLINIC_PHONE_LINK,
} from "@/lib/clinicContact";
import ClinicHoursText from "./ClinicHoursText";
import { focusRingClass } from "./publicStyles";

// Read across in two columns: the patient pages first, the rest after.
// Home is left out because the header's logo already leads there.
// "/" is the public website, so Staff login is the staff's way in from here.
const footerLinks = [
  { label: "Services", href: "/services" },
  { label: "Request a visit", href: "/appointments" },
  { label: "About & Location", href: "/about-us" },
  { label: "Contact Support", href: "/contact-support" },
  { label: "Privacy Policy", href: "/privacy-policy" },
  { label: "Terms of Service", href: "/terms-of-service" },
  { label: "Staff login", href: "/login" },
];

// min-h-11 makes each link a comfortable tap target on phones (44px). The
// underline is always there but transparent, so it appears on hover without
// moving the text.
const footerLinkBaseClass = `inline-flex min-h-11 items-center rounded-lg text-[15px] underline decoration-transparent underline-offset-4 transition-colors duration-200 hover:decoration-current motion-reduce:transition-none ${focusRingClass}`;
const footerPageLinkClass = footerLinkBaseClass + " text-[#374151] hover:text-[#00685F]";
// The ways to reach the clinic stand out in teal, like the rest of the site's actions.
const footerContactLinkClass = footerLinkBaseClass + " font-bold text-[#00685F] hover:text-[#004D45]";

const footerHeadingClass = "font-heading text-lg font-semibold text-[#111827]";
const footerTextClass = "mt-2 text-[15px] text-[#4B5563]";

// Every public page ends with the clinic's essentials (where, when, how to
// reach it) side by side, then the page links, instead of a centred stack.
export default function Footer() {
  return (
    // Side padding sits inside the max-width box, as in the header, so the
    // footer's left edge lines up with the page content above it.
    <footer className="border-t border-[#E5E7EB] bg-white pt-12 pb-8">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <div className="grid gap-8 md:grid-cols-3 lg:gap-16">
          <div>
            <h2 className={footerHeadingClass}>ToothPeak Dental Clinic</h2>
            <p className={`${footerTextClass} max-w-xs`}>{CLINIC_ADDRESS}</p>
            <div className="mt-1 flex flex-col items-start">
              <a href={CLINIC_PHONE_LINK} className={footerContactLinkClass + " tabular-nums"}>
                {CLINIC_PHONE}
              </a>
              <a
                href={CLINIC_DIRECTIONS_URL}
                target="_blank"
                rel="noopener noreferrer"
                className={footerContactLinkClass}
              >
                Get directions
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            </div>
          </div>

          <div>
            <h2 className={footerHeadingClass}>Hours</h2>
            <p className={`${footerTextClass} tabular-nums`}>
              <ClinicHoursText />
            </p>
          </div>

          <nav aria-label="Footer">
            <ul className="grid grid-cols-2 gap-x-6">
              {footerLinks.map(({ label, href }) => (
                <li key={href}>
                  <Link href={href} className={footerPageLinkClass}>
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>

        {/* No tagline after the name: the clinic hasn't confirmed one (PRODUCT.md). */}
        <p className="mt-8 border-t border-[#E5E7EB] pt-5 text-sm text-[#4B5563]">
          © {new Date().getFullYear()} ToothPeak Dental Clinic
        </p>
      </div>
    </footer>
  );
}
