"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, ArrowUpRight, ChevronDown, Phone } from "lucide-react";
import {
  CLINIC_ADDRESS,
  CLINIC_CLOSED_DAYS,
  CLINIC_DIRECTIONS_URL,
  CLINIC_HOURS,
  CLINIC_PHONE,
  CLINIC_PHONE_LINK,
} from "@/lib/clinicContact";
import { dayNameOf, describeTodayStatus } from "@/lib/clinicHours";
import { formatTime, getLocalDateString } from "@/lib/appointmentTimes";
import { useClinicHours } from "@/lib/useClinicHours";
import { clinicalServices } from "./Services";
import { lightOatTintClass, sageTintClass, sandTintClass, softCardClass } from "./publicStyles";

// The home page is a set of soft cards laid on the paper of the header: each
// card answers one thing a patient comes for (book, is it open, call, how to
// get there, which days, which services). Each card leads with its answer
// (the status, the phone number, the road) rather than a generic label, and
// nothing inside a card is boxed again, so it reads as a clinic notice board
// rather than a template. On a phone they stack in this order.

const DAYS_MONDAY_FIRST = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

// Every card shares one shape (from publicStyles.js, so the inner pages
// match). The tint says what kind of card it is: sage for today's live
// status, sand for the cards you can tap to reach the clinic, light oat for
// the reference cards. Headings use Varela Round's single weight (no bold).
const cardClass = softCardClass;
const SAGE = sageTintClass;
const SAND = sandTintClass;
const LIGHT_OAT = lightOatTintClass;
const cardHeadingClass = "font-display text-xl text-[#1F2A24] sm:text-2xl";
// Cards that are links: the border turns green, the action underlines and its
// arrow nudges forward on hover. Nothing jumps or floats.
const linkCardClass =
  "group flex flex-col justify-between gap-6 border-2 border-transparent transition-colors duration-200 ease-smooth hover:border-[#1F4A3D] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#1F4A3D] motion-reduce:transition-none";
const cardActionClass =
  "inline-flex items-center gap-1.5 font-semibold text-[#1F4A3D] underline decoration-[#1F4A3D]/25 underline-offset-4 transition-colors duration-200 group-hover:decoration-[#1F4A3D]";
// The small arrow after an action moves 4px towards where it leads.
const nudgeArrowClass =
  "h-4 w-4 transition-transform duration-200 ease-smooth group-hover:translate-x-1 motion-reduce:transition-none";

export default function Landing() {
  const { weekHours, hoursFailed } = useClinicHours();
  const isLoadingHours = !weekHours && !hoursFailed;
  // Live status needs saved hours with at least one open day. Otherwise (load
  // failed, or nothing set yet) the usual hours text from clinicContact.js shows.
  const savedHours = weekHours && weekHours.some((dayHours) => dayHours.isOpen) ? weekHours : null;

  return (
    <div>
      {/* On wide screens the Today card takes only the height its status needs
          and the Call card below it fills the rest of the Book card's height. */}
      <div className="mx-auto grid max-w-7xl gap-3 px-4 py-5 sm:gap-4 sm:px-8 sm:py-8 lg:grid-cols-12 lg:grid-rows-[auto_1fr]">
        <BookCard />
        <TodayCard weekHours={savedHours} isLoading={isLoadingHours} />
        <CallCard />
        <DirectionsCard />
        <WeekCard weekHours={savedHours} isLoading={isLoadingHours} />
        <ServicesCard />
      </div>
    </div>
  );
}

// The page's main message and main action, on the clinic's deep green.
function BookCard() {
  return (
    <section
      aria-labelledby="home-title"
      className="flex min-h-[22rem] flex-col justify-between rounded-[1.75rem] bg-[#163A2F] p-7 text-white sm:p-10 lg:col-span-8 lg:row-span-2 lg:min-h-[30rem]"
    >
      <div>
        <h1
          id="home-title"
          className="max-w-[13ch] font-display text-[2.6rem] leading-[1.06] tracking-[-0.015em] text-balance sm:text-6xl lg:text-[4.5rem]"
        >
          Gentle dental care for all ages in Tagaytay City.
        </h1>
        <p className="mt-5 max-w-xl text-lg text-[#D3E5DA] sm:text-xl">
          Cleaning, fillings, extractions, braces, dentures and X-rays at our clinic on Aguinaldo Highway.
        </p>
      </div>
      <div className="mt-10 flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:gap-6">
        <Link
          href="/appointments"
          className="group inline-flex min-h-14 items-center gap-3 rounded-full bg-[#F8F4EB] px-7 text-lg font-bold text-[#163A2F] transition-colors duration-200 hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#F8F4EB] motion-reduce:transition-none"
        >
          Book a visit
          <ArrowRight aria-hidden="true" className={`${nudgeArrowClass} h-5 w-5`} />
        </Link>
        <p className="max-w-xs text-base text-[#C2D9CB]">
          Send a request online. We&apos;ll email you to confirm the time.
        </p>
      </div>
    </section>
  );
}

// Answers "can I go now?" first. Shows the usual hours text when the saved
// hours can't be read, and a neutral line while they load, so a patient never
// sees the wrong days flash up.
function TodayCard({ weekHours, isLoading }) {
  const placement = `${SAGE} lg:col-span-4`;

  if (isLoading) {
    return (
      <section aria-label="Today" className={`${cardClass} ${placement}`}>
        <p className={cardHeadingClass}>Checking today&apos;s hours…</p>
      </section>
    );
  }
  if (!weekHours) {
    return (
      <section aria-labelledby="home-today" className={`${cardClass} ${placement}`}>
        <h2 id="home-today" className={cardHeadingClass}>
          Clinic hours
        </h2>
        <p className="mt-2 text-base tabular-nums text-[#3D4A44]">
          {CLINIC_HOURS}
          <br />
          {CLINIC_CLOSED_DAYS}
        </p>
      </section>
    );
  }

  // The week's hours are not repeated here: the This week card shows them.
  const status = describeTodayStatus(weekHours, new Date());
  return (
    <section aria-labelledby="home-today" className={`${cardClass} ${placement}`}>
      <h2 id="home-today" className="flex items-center gap-3 font-display text-3xl text-[#1F2A24] sm:text-4xl">
        <StatusDot isOpen={status.isOpenNow} />
        {status.headline}
      </h2>
      <p className="mt-2 text-lg text-[#3D4A44]">{status.detail}</p>
    </section>
  );
}

// Green and gently pulsing while the clinic is open, grey when it is closed.
// The words beside it always say the same thing, so colour isn't the only cue.
function StatusDot({ isOpen }) {
  if (!isOpen) {
    return <span aria-hidden="true" className="h-3.5 w-3.5 shrink-0 rounded-full bg-[#A8A08E]" />;
  }
  return (
    <span aria-hidden="true" className="relative flex h-3.5 w-3.5 shrink-0">
      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#1F4A3D] opacity-50 motion-reduce:hidden" />
      <span className="relative inline-flex h-3.5 w-3.5 rounded-full bg-[#1F4A3D]" />
    </span>
  );
}

// The whole card is the phone link: an easy target for an unsteady finger.
// The number itself is the heading, since it is what people come here for.
function CallCard() {
  return (
    <a href={CLINIC_PHONE_LINK} className={`${cardClass} ${linkCardClass} ${SAND} lg:col-span-4`}>
      <span>
        <span className="block font-display text-[2rem] leading-none whitespace-nowrap text-[#1F4A3D] tabular-nums sm:text-4xl">
          {CLINIC_PHONE}
        </span>
        <span className="mt-3 block text-base text-[#5A5340]">
          Call the clinic to ask a question or book by phone during clinic hours.
        </span>
      </span>
      <span className={cardActionClass}>
        <Phone aria-hidden="true" className="h-4 w-4" />
        Call now
      </span>
    </a>
  );
}

// Where the clinic is, with turn-by-turn directions one tap away.
function DirectionsCard() {
  return (
    <a
      href={CLINIC_DIRECTIONS_URL}
      target="_blank"
      rel="noopener noreferrer"
      className={`${cardClass} ${linkCardClass} ${SAND} lg:col-span-5`}
    >
      <span>
        {/* Names the road everyone in Tagaytay knows, then the exact address. */}
        <span className={`${cardHeadingClass} block`}>Find us on Aguinaldo Highway</span>
        <span className="mt-3 block text-lg leading-snug text-[#3A3528]">{CLINIC_ADDRESS}</span>
      </span>
      <span className={cardActionClass}>
        Open in Google Maps
        <ArrowUpRight aria-hidden="true" className={nudgeArrowClass} />
      </span>
    </a>
  );
}

// The week as a printed timetable, today filled green ("where you are"), so
// nobody has to work out the day.
function WeekCard({ weekHours, isLoading }) {
  return (
    <section aria-labelledby="home-week" className={`${cardClass} ${LIGHT_OAT} lg:col-span-7`}>
      <h2 id="home-week" className={cardHeadingClass}>
        This week
      </h2>
      <div className="mt-5">
        <WeekTimetable weekHours={weekHours} isLoading={isLoading} />
      </div>
    </section>
  );
}

function WeekTimetable({ weekHours, isLoading }) {
  if (isLoading) {
    return <p className="text-base text-[#56635C]">Loading this week&apos;s hours…</p>;
  }
  if (!weekHours) {
    return (
      <p className="text-base tabular-nums text-[#3D4A44]">
        {CLINIC_HOURS}. {CLINIC_CLOSED_DAYS}.
      </p>
    );
  }

  const todayName = dayNameOf(getLocalDateString(new Date()));
  return (
    // One strip for the whole week (not seven boxes), split by thin lines,
    // with today filled green. Phones: a column, one row per day.
    // Wider: seven columns side by side.
    <ul className="grid overflow-hidden rounded-2xl bg-[#EDE4CF] divide-y divide-[#FBF7EE] sm:grid-cols-7 sm:divide-x-2 sm:divide-y-0">
      {DAYS_MONDAY_FIRST.map((dayName) => {
        const openHours = weekHours.find((dayHours) => dayHours.day === dayName && dayHours.isOpen);
        const isToday = dayName === todayName;
        const dayClass = isToday ? "bg-[#1F4A3D] text-white" : openHours ? "text-[#1F2A24]" : "bg-[#F5EFE0] text-[#7D7564]";
        return (
          <li
            key={dayName}
            className={`flex items-baseline justify-between gap-3 px-4 py-3 sm:flex-col sm:items-start sm:gap-1 sm:px-3 ${dayClass}`}
          >
            <span className="font-display text-base">
              {dayName.slice(0, 3)}
              {isToday && <span className="ml-2 text-sm font-semibold sm:ml-0 sm:block">Today</span>}
            </span>
            <span className="text-sm tabular-nums">
              {openHours ? (
                <>
                  <span className="whitespace-nowrap">{formatTime(openHours.openTime)}</span>
                  <span className="sm:block">
                    <span className="sm:hidden"> – </span>
                    <span className="whitespace-nowrap">{formatTime(openHours.closeTime)}</span>
                  </span>
                </>
              ) : (
                "Closed"
              )}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

// All nine services in three columns, each with the Filipino word patients
// use. They sit on the card itself, divided by thin lines, instead of being
// boxed again as nine identical cards. Descriptions stay folded so the names
// read as one short list; one button opens them all in place.
function ServicesCard() {
  const [showDescriptions, setShowDescriptions] = useState(false);

  return (
    <section
      aria-labelledby="home-services"
      className={`${cardClass} ${LIGHT_OAT} sm:p-8 lg:col-span-12`}
    >
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
        <h2 id="home-services" className="font-display text-3xl text-[#1F2A24] sm:text-4xl">
          What we do
        </h2>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
          <button
            type="button"
            onClick={() => setShowDescriptions((shown) => !shown)}
            aria-expanded={showDescriptions}
            aria-controls="home-services-list"
            className="inline-flex min-h-11 items-center gap-2 rounded-md text-base font-semibold text-[#1F4A3D] transition-colors duration-200 hover:text-[#163A2F] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1F4A3D]"
          >
            {showDescriptions ? "Hide what each one is" : "Show what each one is"}
            <ChevronDown
              aria-hidden="true"
              className={`h-5 w-5 transition-transform duration-300 ease-smooth motion-reduce:transition-none ${showDescriptions ? "rotate-180" : ""}`}
            />
          </button>
          <Link
            href="/services"
            className="group inline-flex min-h-11 items-center gap-2 rounded-md font-semibold text-[#1F4A3D] underline decoration-[#1F4A3D]/25 underline-offset-4 transition-colors duration-200 hover:decoration-[#1F4A3D] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1F4A3D]"
          >
            All services and X-rays
            <ArrowRight aria-hidden="true" className={nudgeArrowClass} />
          </Link>
        </div>
      </div>

      <ul id="home-services-list" className="mt-4 grid gap-x-10 sm:grid-cols-2 lg:grid-cols-3">
        {clinicalServices.map(({ title, sub, desc }) => (
          <li key={title} className="border-t-2 border-[#EDE4CF] py-4">
            <p className="font-display text-lg text-[#1F2A24]">{title}</p>
            {sub && <p className="text-base text-[#56635C]">{sub}</p>}
            {/* Hidden from screen readers while folded, as it is on screen. */}
            <div
              aria-hidden={!showDescriptions}
              className={`grid transition-all duration-300 ease-smooth motion-reduce:transition-none ${
                showDescriptions ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
              }`}
            >
              <div className="min-h-0 overflow-hidden">
                <p className="max-w-[60ch] pt-2 text-base text-[#3D4A44]">{desc}</p>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
