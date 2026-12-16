"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { describeTodayStatus, hasAnyOpenDay } from "@/lib/clinicHours";
import { useClinicHours } from "@/lib/useClinicHours";
import DentistStrip from "./DentistStrip";
import { ClinicMap } from "./FindUs";
import PhotoHeader from "./PhotoHeader";
import {
  pageIntroOnPhotoClass,
  primaryButtonOnPhotoClass,
  sideHeadingOnPhotoClass,
} from "./publicStyles";

// The home page answers what a patient comes for, in plain rows instead of
// a grid of cards: who we are and how to ask for a visit, whether the clinic
// is open and where it is (on the photo header), then why the dentists
// built the clinic, four taglines in big type, and the dentists. White with
// one teal,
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

      {/* Under the photo (the user's order, 2026-12-16): the dentists' quote
          on why they built the clinic, then taglines instead of the earlier
          joke sayings, then the dentists on a teal band. The "Our clinic"
          photos were taken off again at the user's request. The treatments,
          address and hours were taken off home, because they have their own
          pages (Services, About & Location). */}
      <FounderQuote />
      <Taglines />
      <DentistStrip headingId="home-dentists" />
    </>
  );
}

// The clinic's logo as the page title, and one plain line on what it treats,
// with the Filipino words patients use, in white on the photo header. Below
// md the header shows only the call and menu buttons, so a phone gets the
// Request a visit button here; from md the header's own button is always in
// view. The button stays teal; on the photo only its focus ring is white.
// The logo is a white line drawing traced from ToothPeakLogo.jpg into an SVG
// (the user's choice, 2026-12-16), so it stays sharp at any size. It is the
// h1, and its alt text is the clinic's name, so screen readers still hear
// "ToothPeak Dental Clinic" as the page title. unoptimized: an SVG is sent
// as it is; Next's image resizing is for photos. preload, like the photo
// (PhotoHeader.js), because it is the first thing on the page.
function HeroIntro() {
  return (
    <>
      <h1>
        <Image
          src="/Logo/ToothPeakLogo-outline-white.svg"
          alt="ToothPeak Dental Clinic"
          width={3276}
          height={1300}
          unoptimized
          preload
          className="h-auto w-full max-w-[22rem] sm:max-w-md lg:max-w-xl"
        />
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

/// The dentists' own words on why they started the clinic, with one phrase
// on the teal marker. A DRAFT written for them (the user's pick,
// 2026-12-16): it is shown as their quote, so they must approve or replace
// the words before the site goes live. Their names are written out here
// rather than taken from the dentists list (DentistList.js), because the
// quote is theirs: a dentist who joins later didn't say it.
const founderQuote = {
  before: "“We wanted a clinic in Tagaytay where kids and adults ",
  highlighted: "feel at ease in the chair",
  after: ", where every step is explained before we start, and where families can keep coming back for years.”",
  by: "Dr. Feliza Joy C. Taroy, DMD, and Dr. Justin Louis F. Valerio, DMD",
};

// Short marketing lines in the clinic's voice (the user asked for taglines
// like "reach the peak of your smile", 2026-12-16), each split so the second
// part gets the teal marker. They are not quotes, so no quotation marks.
// They only promise what the site already says: kids and adults, braces,
// Tagaytay.
const taglines = [
  { lead: "Reach the peak", highlighted: "of your smile." },
  { lead: "Tagaytay has the view.", highlighted: "We’ll take care of the smile." },
  { lead: "From baby teeth", highlighted: "to braces." },
  { lead: "One clinic", highlighted: "for the whole family." },
];

// True only in the browser once React has taken over the page. While React
// takes over the server's page it is false, so the browser's first draw
// matches the server's; on a page opened from a link inside the site it is
// true at once. useEntranceOnView uses it to hide a part only in the browser.
// Same pattern as the booking form's calendar (AppointmentForm.js).
const subscribeToNothing = () => () => {};
function useIsBrowser() {
  return useSyncExternalStore(subscribeToNothing, () => true, () => false);
}

// Plays a part's entrance once, the first time at least half of it is on
// screen: the part rises in, then its teal marker sweeps in from the left
// behind the white words (globals.css). Shared by the dentists' quote and
// each tagline; each watches itself, because on a phone they come into view
// at different times. Returns the ref to put on the part, and the classes
// for the part (revealClass) and for its marker (markerClass).
function useEntranceOnView() {
  const isBrowser = useIsBrowser();
  // False until the part has been at least half on screen once. It starts
  // false on the server too, so the first page the browser draws matches
  // the server's.
  const [hasEnteredView, setHasEnteredView] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        // The ratio, not isIntersecting: the first report comes at once and
        // says "intersecting" for even a sliver of the part at the bottom of
        // the screen, where nobody would see it play.
        if (entry.intersectionRatio >= 0.5) {
          setHasEnteredView(true);
          observer.disconnect();
        }
      },
      { threshold: 0.5 },
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);

  return { ref, ...entranceClasses(isBrowser, hasEnteredView) };
}

// Which look a part and its marker have right now. The server and the
// browser's first draw get no classes, so everything shows, markers and
// all, even if JavaScript never runs. Then the browser keeps a part
// see-through until it comes into view (opacity-0, not invisible: screen
// readers still read it), and then plays its rise and its marker's sweep.
// A part already on screen when the page opens (a tall window) plays at
// once.
function entranceClasses(isBrowser, hasEnteredView) {
  if (!isBrowser) {
    return { revealClass: "", markerClass: "" };
  }
  if (!hasEnteredView) {
    return { revealClass: "opacity-0", markerClass: "" };
  }
  return { revealClass: "animate-rise-in", markerClass: "animate-marker-sweep" };
}

// Why the dentists built the clinic, first under the photo header, in their
// words: light Oswald a size below the taglines, so the two don't compete,
// with their names under it. A figure, so the names belong to the quote.
// - No visible heading in the design (the names say whose words these are),
//   so a heading only screen readers hear names the section.
function FounderQuote() {
  const { ref, revealClass, markerClass } = useEntranceOnView();

  return (
    <section aria-labelledby="home-why">
      <div className="mx-auto max-w-7xl px-5 pt-14 sm:px-8 sm:pt-16 lg:pt-24">
        <h2 id="home-why" className="sr-only">
          Why we built ToothPeak
        </h2>
        <figure ref={ref} className={`max-w-5xl ${revealClass}`}>
          <blockquote className="font-heading text-[1.75rem] leading-[1.3] font-light text-pretty text-[#111827] sm:text-4xl lg:text-5xl">
            <p>
              {founderQuote.before}
              <span className={`marker-highlight text-white ${markerClass}`}>{founderQuote.highlighted}</span>
              {founderQuote.after}
            </p>
          </blockquote>
          <figcaption className="mt-6 text-[17px] text-[#4B5563]">{founderQuote.by}</figcaption>
        </figure>
      </div>
    </section>
  );
}

// The four taglines at once, in big light Oswald straight on the white
// page, with no cards (the user found cards plain, with too much empty
// space around them, 2026-12-16): the words themselves fill the width. From
// lg two columns, 48px apart: the grid fills them left, right, left, right,
// so 1 and 3 sit on the left and 2 and 4 on the right, right-aligned and set
// 80px lower (Tagline), so they zigzag 1, 2, 3, 4 without one row each,
// which left half the width empty beside these short lines. Below lg one
// column, all on the left.
// - No visible heading in the design, so a heading only screen readers
//   hear names the section, like the page's other sections.
// - lg:pb-20 makes room under the grid for the lowered right ones: moving
//   a line with top doesn't make the grid taller. No other bottom padding:
//   the dentists band right under it starts with its own space, and the
//   two together made too big a gap.
function Taglines() {
  return (
    <section aria-labelledby="home-taglines">
      <div className="mx-auto max-w-7xl px-5 pt-16 sm:px-8 lg:pt-24">
        <h2 id="home-taglines" className="sr-only">
          What we stand for
        </h2>
        <div className="grid grid-cols-1 gap-10 sm:gap-12 lg:grid-cols-2 lg:gap-x-12 lg:gap-y-14 lg:pb-20">
          {taglines.map((tagline, index) => (
            <Tagline key={tagline.lead} tagline={tagline} side={index % 2 === 0 ? "left" : "right"} />
          ))}
        </div>
      </div>
    </section>
  );
}

// One tagline: the lead in dark grey, and under it the second part in white
// on the teal marker, so the line lands there. side ("left" or "right") is
// the column it sits in from lg. The marker is a plain inline span, so in a
// narrow column the words wrap like any text and each line gets its own
// teal strip.
// - 3rem on lg, where a column is only about 450px wide, and 3.75rem from xl.
// - lg:relative lg:top-20 lowers a right one 80px from lg: a position
//   offset, not a translate class, so it can't mix with the rise's
//   transform.
function Tagline({ tagline, side }) {
  const { ref, revealClass, markerClass } = useEntranceOnView();
  const sideClass = side === "right" ? "lg:relative lg:top-20 lg:text-right" : "";

  return (
    <div
      ref={ref}
      className={`font-heading text-[2rem] leading-[1.2] font-light text-balance text-[#111827] sm:text-5xl xl:text-[3.75rem] ${sideClass} ${revealClass}`}
    >
      <p>{tagline.lead}</p>
      <p className="mt-1 leading-[1.3]">
        <span className={`marker-highlight text-white ${markerClass}`}>{tagline.highlighted}</span>
      </p>
    </div>
  );
}

// Answers "can I go now?", in a dark see-through box on the photo header. A
// neutral line while the hours load; hidden when they can't be read, so a
// wrong "Open now" never shows.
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
