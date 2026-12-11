"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { CLINIC_PHONE, CLINIC_PHONE_LINK } from "@/lib/clinicContact";
import { hasAnyOpenDay } from "@/lib/clinicHours";
import { useClinicHours } from "@/lib/useClinicHours";
import DentistList from "./DentistList";
import FindUs, { ClinicMap } from "./FindUs";
import PhotoHeader from "./PhotoHeader";
import WeekHoursList from "./WeekHoursList";
import {
  focusRingClass,
  pageColumnsClass,
  pageContainerClass,
  pageIntroOnPhotoClass,
  pageTitleOnPhotoClass,
  primaryButtonClass,
  sectionHeadingClass,
} from "./publicStyles";

// About & Location: one page for who the clinic is (the dentists), how a
// visit works, and where and when to find it. It replaced the separate About
// Us and Location pages, in the home page's look (DESIGN.md, 2026-12-10).

export default function AboutUs() {
  const { weekHours, hoursFailed } = useClinicHours();
  const isLoadingHours = !weekHours && !hoursFailed;
  // Same rule as the home page: null shows the usual hours text instead (see
  // hasAnyOpenDay in lib/clinicHours.js).
  const savedHours = hasAnyOpenDay(weekHours) ? weekHours : null;

  return (
    <>
      {/* The photo header, like the home page's: the title and intro on the
          left and the map on the right from lg, under the intro on a phone.
          /location forwards to the map's id (next.config.mjs), so old links
          land on it; scroll-mt-24 keeps the sticky header (73px on phones,
          81px from md) from covering its top. */}
      <PhotoHeader
        imageSrc="/clinic/storefront.jpg"
        imageAlt="The clinic's storefront and ToothPeak Dental Clinic sign between Terminal Salon and Cofioca, with cars parked in front"
        objectPosition="38% 85%"
        side={
          <div id="find-us" className="scroll-mt-24">
            <ClinicMap />
          </div>
        }
      >
        <AboutIntro />
      </PhotoHeader>

      {/* Under the photo, on white, the same two columns as the home page
          (pageColumnsClass), so this right column lines up with the map
          above it. From lg the steps are on the wide left side and the
          address and hours on the right, both starting at the top. Below lg
          it is one column in page order; unlike the home page the steps
          come before the address, because they are three short lines and
          this keeps the phone order the page already had. A plain div, not
          an aside, around the address and hours: on this page they are main
          content. */}
      <div className={`${pageContainerClass} ${pageColumnsClass} gap-y-12 lg:items-start`}>
        <VisitSteps />
        <div className="flex flex-col gap-8 lg:col-start-2 lg:row-start-1">
          <FindUs headingId="about-find-us" />
          <WeekHoursList headingId="about-hours" weekHours={savedHours} isLoading={isLoadingHours} />
        </div>
      </div>

      <DentistsBand />
    </>
  );
}

// The page title and one plain line, in white on the photo header. Same look
// as the home page's title (Landing.js, HeroIntro); both classes come from
// publicStyles.js.
function AboutIntro() {
  return (
    <>
      <h1 className={pageTitleOnPhotoClass}>
        About ToothPeak
      </h1>
      <p className={pageIntroOnPhotoClass}>
        A dental clinic in Tagaytay City for kids and adults.
      </p>
    </>
  );
}

// The same dentists as the home page, on the same mint band. Like the home
// page's band it is the last one on the page, so it has only a top border:
// the footer's own top border closes it, so the two lines don't double up.
function DentistsBand() {
  return (
    <section aria-labelledby="about-dentists" className="border-t border-[#E5E7EB] bg-[#F0FDFA]">
      <div className="mx-auto max-w-7xl px-5 py-12 sm:px-8 lg:py-20">
        <h2 id="about-dentists" className={sectionHeadingClass}>
          Your dentists
        </h2>
        <DentistList />
      </div>
    </section>
  );
}

// What happens from asking to arriving, so nobody expects an instant booking:
// the form sends a request, and a dentist confirms it by email. Divided like
// the home page's "What we treat" list.
function VisitSteps() {
  return (
    <section aria-labelledby="about-visit" className="min-w-0 lg:col-start-1 lg:row-start-1">
      <h2 id="about-visit" className={sectionHeadingClass}>
        How a visit works
      </h2>
      <ol className="mt-5 border-b border-[#E5E7EB]">
        <VisitStep number={1}>
          Request a visit online, or call{" "}
          {/* Underlined all the time (not only on hover) because it sits
              inside a sentence, like the call link in ClinicInfoCard.js. */}
          <a
            href={CLINIC_PHONE_LINK}
            className={`inline-flex min-h-11 items-center rounded-lg font-bold text-[#00685F] underline underline-offset-4 tabular-nums transition-colors duration-200 hover:text-[#004D45] motion-reduce:transition-none ${focusRingClass}`}
          >
            {CLINIC_PHONE}
          </a>
          .
        </VisitStep>
        <VisitStep number={2}>A dentist confirms your day and time by email.</VisitStep>
        <VisitStep number={3}>Come in at that time.</VisitStep>
      </ol>
      <Link href="/appointments" className={primaryButtonClass + " mt-6"}>
        Request a visit
        <ArrowRight aria-hidden="true" className="h-5 w-5" />
      </Link>
    </section>
  );
}

// One numbered step. The number is real text, not hidden from screen readers:
// the list's own markers are switched off by Tailwind's base styles, so this
// is the only place the number is read. items-baseline keeps the number on
// the same line as the words, even when the tall phone link (44px tap area)
// makes the first line of step 1 taller.
function VisitStep({ number, children }) {
  return (
    <li className="flex items-baseline gap-4 border-t border-[#E5E7EB] py-4.5 text-xl">
      <span className="shrink-0 font-extrabold text-[#111827] tabular-nums">{number}</span>
      <p className="text-[#374151]">{children}</p>
    </li>
  );
}
