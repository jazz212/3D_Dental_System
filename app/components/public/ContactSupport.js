import Link from "next/link";
import { Phone } from "lucide-react";
import { CLINIC_PHONE, CLINIC_PHONE_LINK } from "@/lib/clinicContact";
import ClinicHoursText from "./ClinicHoursText";
import {
  focusRingClass,
  outlineButtonClass,
  pageColumnsClass,
  pageContainerClass,
  pageIntroClass,
  pageTitleClass,
  primaryButtonClass,
  sideHeadingClass,
} from "./publicStyles";

// The ways to reach the clinic, as plain labelled rows split by thin lines
// like the hours list on the home page. No icon beside each label: the
// words are enough (the same choice as the booking page's headings).
const contactDetails = [
  {
    label: "Phone",
    value: (
      // The same call link as Clinic Information on the booking page.
      <a
        href={CLINIC_PHONE_LINK}
        className={`inline-flex min-h-11 items-center rounded-lg font-bold text-[#00685F] underline underline-offset-4 tabular-nums transition-colors duration-200 hover:text-[#004D45] motion-reduce:transition-none ${focusRingClass}`}
      >
        {CLINIC_PHONE}
      </a>
    ),
  },
  { label: "Email", value: "support@toothpeak.com" },
  // Read from Settings, the same hours bookings follow.
  { label: "Clinic Hours", value: <ClinicHoursText showClosedDays={false} /> },
];

export default function ContactSupport() {
  return (
    // The same container, title and two columns as the booking page
    // (DESIGN.md), so the page starts where every restyled public page does.
    <div className={pageContainerClass}>
      <h1 className={pageTitleClass}>Contact Support</h1>
      <p className={pageIntroClass}>
        Questions about your treatment or an appointment? We&apos;re here to help.
      </p>

      <div className={`${pageColumnsClass} mt-10 gap-y-10 lg:mt-12 lg:items-start`}>
        <section aria-labelledby="support-get-in-touch" className="min-w-0">
          <h2 id="support-get-in-touch" className={sideHeadingClass}>
            Get in Touch
          </h2>
          <p className="mt-3 text-[17px] leading-relaxed text-[#374151]">
            Reach our team during clinic hours and we&apos;ll get back to you as soon as possible.
          </p>
          <dl className="mt-6 border-t border-[#E5E7EB]">
            {contactDetails.map(({ label, value }) => (
              <div key={label} className="border-b border-[#E5E7EB] py-3">
                <dt className="font-bold text-[#111827]">{label}</dt>
                <dd className="mt-1 text-[17px] leading-relaxed text-[#374151] tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
        </section>

        {/* There was a message form here, but nothing stored or sent what
            people typed. Until there's a real inbox, point them to the ways
            that do reach the clinic. A bordered white box like the booking
            page's Clinic Information card. */}
        <section
          aria-labelledby="support-fastest"
          className="rounded-lg border border-[#E5E7EB] bg-white p-6"
        >
          <h2 id="support-fastest" className={sideHeadingClass}>
            The fastest way to reach us
          </h2>
          <p className="mt-3 text-[17px] leading-relaxed text-[#374151]">
            Call during clinic hours for questions about treatment, prices, or an
            existing appointment. To ask for a new visit, use the booking form and
            we&apos;ll email you to confirm.
          </p>
          <div className="mt-6 flex flex-col gap-3">
            <a href={CLINIC_PHONE_LINK} className={primaryButtonClass}>
              <Phone className="h-4 w-4" aria-hidden="true" />
              Call {CLINIC_PHONE}
            </a>
            <Link href="/appointments" className={outlineButtonClass}>
              Request an appointment
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
