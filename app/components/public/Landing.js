"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { describeTodayStatus, hasAnyOpenDay } from "@/lib/clinicHours";
import { useClinicHours } from "@/lib/useClinicHours";
import { useIsBrowser } from "@/lib/useIsBrowser";
import { HappyEmojiIcon, MessageTextIcon, PeopleIcon, ShieldTickIcon } from "./CareIcons";
import DentistStrip from "./DentistStrip";
import { ClinicMap } from "./FindUs";
import PhotoHeader from "./PhotoHeader";
import {
  homeSectionLabelClass,
  homeSectionTitleClass,
  pageIntroOnPhotoClass,
  primaryButtonOnPhotoClass,
  sideHeadingOnPhotoClass,
} from "./publicStyles";

// The home page answers what a patient comes for: who we are and how to ask
// for a visit, whether the clinic is open and where it is (on the photo
// header), then a short "about us", how we care for you, and the dentists.
// White with one teal, like the staff dashboard (DESIGN.md, decided
// 2026-12-09).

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

      {/* Under the photo, the sections of a usual clinic home page (the
          teammate's reference, 2026-12-16; they replaced the taglines), then
          the dentists on a teal band. A services section was tried here and
          taken off again at the user's request: the treatments are on
          Services, and the full address and hours on About & Location. */}
      <AboutStatement />
      <CarePoints />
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

// The home page's sections under the photo follow the usual order of a
// clinic's home page (the teammate's reference picture, 2026-12-16): who we
// are, how we care for you, then the dentists. Each one goes from big to
// small, so the eye knows where to start: a big heading
// (homeSectionTitleClass), then a grey lead line or the content, smaller
// again (sectionLeadClass). The words are drafts for the clinic to confirm;
// they promise only what the site already says.
const sectionLeadClass = "text-lg leading-relaxed text-pretty text-[#4B5563]";

// How the clinic cares for patients: four short points, each with an
// Iconsax icon (CareIcons.js) that matches its words.
const carePoints = [
  {
    Icon: MessageTextIcon,
    title: "Every step explained",
    text: "We tell you what we are going to do before we start, and answer your questions along the way.",
  },
  {
    Icon: HappyEmojiIcon,
    title: "Gentle with kids",
    text: "Young patients get time to settle in, so their first visits feel safe and familiar.",
  },
  {
    Icon: ShieldTickIcon,
    title: "Clean and careful",
    text: "Every room and instrument is cleaned and made ready for each patient.",
  },
  {
    Icon: PeopleIcon,
    title: "Care for the whole family",
    text: "Kids and adults are treated here, so your family's care can stay in one place.",
  },
];

// The middle text's entrance (About us and the care points, the user's
// request, 2026-12-17: the text looked static). Each part plays once, the
// first time at least half of it is on screen. Returns the ref to put on the
// part and its entrance state, one of:
// - "still": on the server and the browser's first draw: shown in full, so
//   the text shows even if JavaScript never runs.
// - "waiting": in the browser, before the part comes into view: hidden at
//   the animation's first frame (see the *EntranceClasses below), so
//   switching to "playing" moves nothing at that moment.
// - "playing": the part has come into view and plays its animation.
// Same states as the dentists band (entranceOf in DentistStrip.js).
function useEntranceOnView() {
  const isBrowser = useIsBrowser();
  const [hasEnteredView, setHasEnteredView] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        // The ratio, not isIntersecting: the first report comes at once and
        // says "intersecting" for even a sliver at the bottom of the screen,
        // where nobody would see it play.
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

  if (!isBrowser) {
    return { ref, entrance: "still" };
  }
  return { ref, entrance: hasEnteredView ? "playing" : "waiting" };
}

// The classes for each entrance state (see useEntranceOnView); the
// animations are in globals.css.
const textEntranceClasses = {
  still: "",
  waiting: "opacity-0",
  playing: "animate-text-focus-in",
};
const fadeEntranceClasses = {
  still: "",
  waiting: "opacity-0",
  playing: "animate-text-fade-in",
};
const lineEntranceClasses = {
  still: "",
  waiting: "scale-x-0",
  playing: "animate-line-draw",
};

// Who we are, centred, in one big statement: its first sentence in dark grey
// and the second in a lighter grey (about 4.8:1, still readable), so the
// first lands first. "About us" is the heading here, as a small teal label,
// because the statement is a sentence rather than a title. It is plain text:
// a link here, and a button under the statement before it, were both taken
// off at the user's request (2026-12-16).
// - Entrance (useEntranceOnView): the label, then the statement come into
//   focus, and the grey sentence fades in last, about when the first one has
//   settled, so it is read second.
function AboutStatement() {
  const { ref, entrance } = useEntranceOnView();

  return (
    <section
      ref={ref}
      aria-labelledby="home-about"
      className="mx-auto max-w-7xl px-5 py-20 text-center sm:px-8 lg:py-28"
    >
      <h2 id="home-about" className={`${homeSectionLabelClass} ${textEntranceClasses[entrance]}`}>
        About us
      </h2>
      <p
        className={`mx-auto mt-4 max-w-4xl font-heading text-[1.75rem] leading-[1.25] font-medium tracking-[-0.02em] text-balance text-[#111827] sm:text-[2.25rem] lg:text-[2.75rem] ${textEntranceClasses[entrance]}`}
        style={{ animationDelay: "120ms" }}
      >
        Good dental care should feel calm, clear and close to home.{" "}
        <span className={`text-[#6B7280] ${fadeEntranceClasses[entrance]}`} style={{ animationDelay: "650ms" }}>
          We treat kids and adults in Tagaytay City, from routine cleanings to braces and dentures.
        </span>
      </p>
    </section>
  );
}

// How we care for you: the heading first, then the four points under it, so
// people know what the points are about before they read them. The heading
// and its lead line are centred like the About us statement right above: a
// left-aligned heading under a centred one looked off (the user,
// 2026-12-17). The points stay left-aligned, as short text reads best. The points
// sit straight on the white page, with a teal icon and a thin grey line
// above each, not in boxes: the earlier solid teal boxes were the heaviest
// thing on the page, read like a template, and took a lot of scrolling on a
// phone (the user agreed to lighten them, 2026-12-17). Four in a row from
// lg, two from sm, one on a phone. It has no small "How we care for you"
// label over the heading: the user took that line off (2026-12-16).
// - It sits on a full-width pale mint band (the public site's light teal,
//   used for hovers and today's hours) so it clearly starts where the About
//   us statement ends: on plain white, the two big centred blocks of text
//   read as one (the user, 2026-12-17). The About us section got matching
//   space under it for the same reason. The lines above the points are a
//   faint teal so they still show on the mint.
// - Entrance (useEntranceOnView): the heading, then its lead line come into
//   focus. The points watch themselves (CarePoint), because on a phone they
//   come into view one at a time.
function CarePoints() {
  const { ref, entrance } = useEntranceOnView();

  return (
    <section aria-labelledby="home-care" className="bg-[#F0FDFA]">
      <div className="mx-auto max-w-7xl px-5 py-20 sm:px-8 lg:py-24">
        <div ref={ref}>
          <h2 id="home-care" className={`${homeSectionTitleClass} text-center ${textEntranceClasses[entrance]}`}>
            A visit that puts you at ease
          </h2>
          <p
            className={`${sectionLeadClass} mx-auto mt-4 max-w-[36em] text-center text-balance ${textEntranceClasses[entrance]}`}
            style={{ animationDelay: "120ms" }}
          >
            Whether it is your child&apos;s first check-up or your own cleaning, this is what you can expect from every
            visit.
          </p>
        </div>
        <ul className="mt-10 grid grid-cols-1 gap-x-10 gap-y-8 sm:grid-cols-2 lg:mt-12 lg:grid-cols-4">
          {carePoints.map((carePoint, index) => (
            <CarePoint key={carePoint.title} carePoint={carePoint} index={index} />
          ))}
        </ul>
      </div>
    </section>
  );
}

// One care point: its thin line draws itself from the left, and the icon,
// title and text come into focus just behind it. On a wide screen all four
// come into view together, so each starts 90ms after the one before
// (index), left to right; at most 270ms, so the last never feels late.
// - The line is its own element instead of a border, because only an
//   element can be scaled to draw it in. origin-left makes it grow from the
//   left edge.
function CarePoint({ carePoint, index }) {
  const { ref, entrance } = useEntranceOnView();
  const { Icon, title, text } = carePoint;
  const delayMs = index * 90;

  return (
    <li ref={ref} className="relative pt-6">
      <span
        aria-hidden="true"
        className={`absolute inset-x-0 top-0 h-px origin-left bg-[#00685F]/20 ${lineEntranceClasses[entrance]}`}
        style={{ animationDelay: `${delayMs}ms` }}
      />
      <div className={textEntranceClasses[entrance]} style={{ animationDelay: `${delayMs + 150}ms` }}>
        <Icon className="h-8 w-8 text-[#00685F]" />
        <h3 className="mt-4 font-heading text-xl font-semibold text-[#111827]">{title}</h3>
        <p className="mt-2 text-base leading-relaxed text-[#4B5563]">{text}</p>
      </div>
    </li>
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
