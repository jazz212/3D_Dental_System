"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { describeTodayStatus, hasAnyOpenDay } from "@/lib/clinicHours";
import { useClinicHours } from "@/lib/useClinicHours";
import DentistList from "./DentistList";
import FindUs, { ClinicMap } from "./FindUs";
import PhotoHeader from "./PhotoHeader";
import { clinicalServices, ServiceRow } from "./Services";
import WeekHoursList from "./WeekHoursList";
import {
  arrowLinkClass,
  pageColumnsClass,
  pageContainerClass,
  pageIntroOnPhotoClass,
  pageTitleOnPhotoClass,
  primaryButtonOnPhotoClass,
  sectionHeadingClass,
  sideHeadingOnPhotoClass,
} from "./publicStyles";

// The home page answers what a patient comes for, in plain rows instead of
// a grid of cards: who we are and how to ask for a visit, whether the clinic
// is open and where it is (on the photo header), then the address and hours
// beside the list of treatments, then the dentists. White with one teal,
// like the staff dashboard (DESIGN.md, decided 2026-12-09).

export default function Landing() {
  const { weekHours, hoursFailed } = useClinicHours();
  const isLoadingHours = !weekHours && !hoursFailed;
  // null shows the usual hours text instead (see hasAnyOpenDay in lib/clinicHours.js).
  const savedHours = hasAnyOpenDay(weekHours) ? weekHours : null;

  return (
    <>
      {/* The photo header: the title and intro on the left, and "are you
          open, where are you" (status and map) on the right from lg, under
          the intro on a phone. */}
      <PhotoHeader
        imageSrc="/clinic/treatment-cubicle.jpg"
        imageAlt="A treatment cubicle with a teal dental chair, seen through its open glass door from the corridor"
        objectPosition="50% 60%"
        side={
          <div className="flex flex-col gap-8">
            <OpenStatus weekHours={savedHours} isLoading={isLoadingHours} />
            <ClinicMap />
          </div>
        }
      >
        <HeroIntro />
      </PhotoHeader>

      {/* Under the photo, on white, the same two columns (pageColumnsClass),
          so this right column lines up with the status and map above it.
          The address and hours come first in the page order, so on a phone
          they follow the map before the long treatment list; from lg they
          sit on the right and the treatments on the wide left side. */}
      <div className={`${pageContainerClass} ${pageColumnsClass} gap-y-12 lg:items-start`}>
        <aside aria-label="Hours and location" className="flex flex-col gap-8 lg:col-start-2 lg:row-start-1">
          <FindUs headingId="home-find-us" />
          <WeekHoursList headingId="home-hours" weekHours={savedHours} isLoading={isLoadingHours} />
        </aside>
        <ServicesList />
      </div>

      <DentistsBand />
    </>
  );
}

// The clinic's name as the page title, and one plain line on what it treats,
// with the Filipino words patients use, in white on the photo header. Below
// md the header shows only the call and menu buttons, so a phone gets the
// Request a visit button here; from md the header's own button is always in
// view. The button stays teal; on the photo only its focus ring is white.
function HeroIntro() {
  return (
    <>
      <h1 className={pageTitleOnPhotoClass}>
        ToothPeak Dental Clinic
      </h1>
      <p className={pageIntroOnPhotoClass}>
        A dental clinic in Tagaytay City for kids and adults: cleanings, fillings (pasta), extractions
        (bunot), braces, dentures (pustiso) and X-rays.
      </p>
      {/* A wrapper hides it, so no second display class goes on the button (see publicStyles.js). */}
      <div className="mt-6 md:hidden">
        <Link href="/appointments" className={primaryButtonOnPhotoClass + " w-full"}>
          Request a visit
          <ArrowRight aria-hidden="true" className="h-5 w-5" />
        </Link>
      </div>
    </>
  );
}

// Answers "can I go now?", in a dark see-through box on the photo header. A
// neutral line while the hours load; hidden when they can't be read, so a
// wrong "Open now" never shows. The hours list below then falls back to the
// usual hours text.
function OpenStatus({ weekHours, isLoading }) {
  const statusBoxClass = "rounded-lg border border-white/20 bg-[#111827]/75 px-5 py-4";

  if (isLoading) {
    return <p className={`${statusBoxClass} text-base text-[#E5E7EB]`}>Checking today&apos;s hours…</p>;
  }
  if (!weekHours) {
    return null;
  }

  const status = describeTodayStatus(weekHours, new Date());
  // No coloured dot (the user's choice, 2026-12-11): the words "Open now" or
  // "Closed now" carry the state on their own, so colour is never the cue.
  return (
    <section aria-labelledby="home-today" className={statusBoxClass}>
      <h2 id="home-today" className={sideHeadingOnPhotoClass}>
        {status.headline}
      </h2>
      <p className="mt-0.5 text-base tabular-nums text-[#E5E7EB]">{status.detail}</p>
    </section>
  );
}

// Every service with the Filipino word patients use and what it is, as one
// divided list. The descriptions are always shown: they are short, and a
// show/hide button was one more thing to find.
function ServicesList() {
  return (
    <section aria-labelledby="home-services" className="min-w-0 lg:col-start-1 lg:row-start-1">
      <h2 id="home-services" className={sectionHeadingClass}>
        What we treat
      </h2>
      <ul className="mt-5 border-b border-[#E5E7EB]">
        {clinicalServices.map(({ title, sub, desc }) => (
          <ServiceRow key={title} title={title} sub={sub} desc={desc} />
        ))}
      </ul>
      <Link href="/services" className={`${arrowLinkClass} mt-3`}>
        All services and X-rays
        <ArrowRight aria-hidden="true" className="h-4.5 w-4.5" />
      </Link>
    </section>
  );
}

// The clinic's dentists on a mint band (the list itself is shared with About
// & Location, see DentistList.js). The band has only a top border: the
// footer's own top border closes it, so the two lines don't double up.
function DentistsBand() {
  return (
    <section aria-labelledby="home-dentists" className="border-t border-[#E5E7EB] bg-[#F0FDFA]">
      <div className="mx-auto max-w-7xl px-5 py-12 sm:px-8 lg:py-20">
        <h2 id="home-dentists" className={sectionHeadingClass}>
          Your dentists
        </h2>
        <DentistList />
      </div>
    </section>
  );
}
