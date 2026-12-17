"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { useIsBrowser } from "@/lib/useIsBrowser";
import { dentists } from "./DentistList";
import { focusRingClass, homeSectionTitleClass } from "./publicStyles";

// The home page's dentists on a teal band across the full width, one at a
// time (the user's sketch, 2026-12-16): a big photo on the left and the name
// beside it in white. Every 5 seconds the dentist slides out to the left
// and the next slides in from the right; after the last comes the first
// again, still moving left.
// - Teal Green, the site's one strong colour; white words on it are about
//   6.7:1. The band is shorter than the photo, so the photo sticks out a
//   little above and below it.
// - Names only, no quote or intro under them (the user, 2026-12-16).
// - Some flair so the band doesn't look flat (the user's pick "B",
//   2026-12-16): a big, faint outline of the logo's tooth drifts slowly on
//   the right of the band, each dentist's photo zooms out slowly while it is
//   shown, and the name comes in word by word.
// - It starts the first time the band scrolls into view, so the first
//   dentist's zoom and words play where people can see them. Before that
//   the browser holds the first dentist at the entrance's first frame
//   (photo zoomed in, name hidden), so the entrance starts without a jump.
//   Showing it still at normal size, as before, made the photo jump to
//   zoomed in and the name blink out when the band reached half way
//   (2026-12-16). The server still draws it in full, so it shows even if
//   JavaScript never runs.
// - Moving content that runs for more than 5 seconds must be stoppable
//   (WCAG 2.2.2), so a Pause button stops it: the slide, the tooth's drift
//   and the photo's zoom. The next slide also waits while the pointer is on
//   the section or a keyboard user's focus is in it, so a name can be read;
//   those holds leave the drift and zoom running. A word rise (about 1.2
//   seconds) or a slide that has already started still finishes.
// - It slides even when the phone or computer asks for "reduce motion" (the
//   user's choice, 2026-12-16): the slide is the point of the band, and the
//   Pause button is the way to stop it. The flair moves anyway too. The page
//   entrance (globals.css) and the home page's taglines (Landing.js) also
//   play anyway; the rest of the site still follows that setting.
// - Screen readers get a plain list with each name once; the moving band,
//   tooth included, is hidden from them, so they never hear the dentist
//   sliding away.
export default function DentistStrip({ headingId }) {
  // current: the dentist in view. previous: the one sliding out, or null
  // until the first slide, so the first dentist doesn't slide in on load.
  const [slide, setSlide] = useState({ current: 0, previous: null });
  const [isPausedByButton, setIsPausedByButton] = useState(false);
  const [isPointerOver, setIsPointerOver] = useState(false);
  const [hasKeyboardFocus, setHasKeyboardFocus] = useState(false);
  // False until the band has been at least half on screen once. It starts
  // false on the server too, so the first page the browser draws matches
  // the server's.
  const [hasEnteredView, setHasEnteredView] = useState(false);
  const isBrowser = useIsBrowser();
  const bandRef = useRef(null);

  const isHeld = isPausedByButton || isPointerOver || hasKeyboardFocus;
  const isMoving = hasEnteredView && dentists.length > 1 && !isHeld;
  // The tooth's drift and the photo's zoom stop only for the Pause button.
  // If the pointer also froze them, a band that scrolls into view under a
  // resting pointer would show its first photo frozen zoomed in until the
  // pointer moved away. They don't wait for isMoving either: with only one
  // dentist nothing slides, but its photo should still zoom out.
  const playState = isPausedByButton ? "paused" : "running";

  // While it may move, the next dentist slides in every 5 seconds. Any pause
  // stops the timer, so after it the dentist in view gets a full 5 seconds.
  useEffect(() => {
    if (!isMoving) return;
    const timer = setInterval(() => {
      setSlide(({ current }) => ({ current: (current + 1) % dentists.length, previous: current }));
    }, 5000);
    return () => clearInterval(timer);
  }, [isMoving]);

  // Watch for the band coming into view, once: after that it never needs
  // to start again.
  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        // The ratio, not isIntersecting: the first report comes at once and
        // says "intersecting" for even a sliver of the band at the bottom of
        // the screen, where nobody would see the entrance.
        if (entry.intersectionRatio >= 0.5) {
          setHasEnteredView(true);
          observer.disconnect();
        }
      },
      { threshold: 0.5 },
    );
    observer.observe(bandRef.current);
    return () => observer.disconnect();
  }, []);

  function togglePause() {
    // Pressing Play should start it at once, even though the pointer (or
    // the keyboard focus) is still on the button that was just pressed.
    if (isPausedByButton) {
      setIsPointerOver(false);
      setHasKeyboardFocus(false);
    }
    setIsPausedByButton(!isPausedByButton);
  }

  return (
    <section
      aria-labelledby={headingId}
      onMouseEnter={() => setIsPointerOver(true)}
      onMouseLeave={() => setIsPointerOver(false)}
      // Only keyboard focus pauses it (:focus-visible): a mouse click on
      // Pause already pauses it with the button.
      onFocus={(event) => setHasKeyboardFocus(event.target.matches(":focus-visible"))}
      onBlur={() => setHasKeyboardFocus(false)}
      className="pt-16 pb-16 lg:pt-24 lg:pb-24"
    >
      {/* The same big heading as the home page's other sections (Landing.js),
          so this one reads as their equal, not a step below. It has no small
          label over it: "Our dentists" over "Meet the dentists" said the same
          thing twice (the user, 2026-12-16). */}
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-5 sm:px-8">
        <h2 id={headingId} className={homeSectionTitleClass}>
          Our dentists
        </h2>
        <button
          type="button"
          onClick={togglePause}
          className={`inline-flex min-h-11 cursor-pointer items-center rounded-lg px-2 text-[17px] font-bold text-[#00685F] underline decoration-transparent underline-offset-4 transition-colors duration-200 hover:text-[#004D45] hover:decoration-current motion-reduce:transition-none ${focusRingClass}`}
        >
          {isPausedByButton ? "Play" : "Pause"}
          <span className="sr-only"> the moving list of dentists</span>
        </button>
      </div>
      <MovingDentists
        slide={slide}
        isBrowser={isBrowser}
        hasEnteredView={hasEnteredView}
        playState={playState}
        bandRef={bandRef}
      />
    </section>
  );
}

// The teal band behind the photos. It starts lower and ends higher than the
// photos (24px on a phone, 32px from sm, 40px from lg), so each photo sticks
// out above and below it. Its own overflow-hidden cuts off the big tooth at
// the band's top and bottom edges, while the photos still stick out.
const tealBandClass =
  "absolute inset-x-0 top-6 bottom-6 overflow-hidden bg-[#00685F] sm:top-8 sm:bottom-8 lg:top-10 lg:bottom-10";

// The moving version. All dentists sit in the same grid cell, on top of each
// other, so the band is as tall as the tallest and never jumps. Only the
// dentist in view and the one sliding out are seen; the slide itself is the
// animate-dentist-in / -out keyframes in globals.css. overflow-hidden cuts
// off a dentist outside the band, so the page never scrolls sideways.
// - bandRef: DentistStrip watches this wrapper to start the band when it
//   comes into view.
// - The tooth on the band is the logo's tooth alone, white at 14%, taller
//   than the band (180% of its height), so the band cuts it off. Its size
//   follows the band's height, so it shrinks on a phone by itself. It is
//   decoration only: alt="" and inside the aria-hidden wrapper.
// - The tooth's play state is an inline style, not a class: the
//   animate-dentist-tooth class sets the whole animation shorthand, which
//   could undo a play-state class depending on the order Tailwind writes
//   them in.
// - The dentists come after the tooth in the page, so they are drawn on
//   top of it.
function MovingDentists({ slide, isBrowser, hasEnteredView, playState, bandRef }) {
  return (
    <>
      <ul className="sr-only">
        {dentists.map(({ name }) => (
          <li key={name}>{name}</li>
        ))}
      </ul>
      <div ref={bandRef} aria-hidden="true" className="relative mt-6 overflow-hidden">
        <div className={tealBandClass}>
          <Image
            src="/Logo/ToothPeakTooth-outline-white.svg"
            alt=""
            width={1160}
            height={1300}
            unoptimized
            className="absolute top-[-40%] right-[6%] h-[180%] w-auto max-w-none opacity-14 animate-dentist-tooth"
            style={{ animationPlayState: playState }}
          />
        </div>
        <div className="relative grid">
          {dentists.map(({ name, photoSrc }, index) => (
            <div key={name} className={`col-start-1 row-start-1 ${slideClass(index, slide)}`}>
              <DentistRow
                name={name}
                photoSrc={photoSrc}
                entrance={entranceOf(index, slide.current, isBrowser, hasEnteredView)}
                playState={playState}
              />
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

// Which part of the slide one dentist plays right now. The first dentist
// gets no animation until the first slide, so it doesn't slide in on load.
function slideClass(index, slide) {
  if (index === slide.current) {
    return slide.previous === null ? "" : "animate-dentist-in";
  }
  if (index === slide.previous) {
    return "animate-dentist-out";
  }
  return "invisible";
}

// Which part of its entrance one dentist shows right now (see DentistRow):
// - "playing": the dentist in view, once the band has come into view.
// - "waiting": the dentist in view, in the browser, before the band has come
//   into view: held at the entrance's first frame.
// - "still": every other dentist, and the server's first draw: shown in full.
function entranceOf(index, currentIndex, isBrowser, hasEnteredView) {
  if (index !== currentIndex || !isBrowser) {
    return "still";
  }
  return hasEnteredView ? "playing" : "waiting";
}

// The classes for each entrance state. "waiting" is exactly the first frame
// of the animations in globals.css (photo at 1.14, each word 28px lower and
// see-through), so switching to "playing" moves nothing at that moment.
const photoEntranceClasses = {
  still: "",
  waiting: "scale-[1.14]",
  playing: "animate-dentist-zoom",
};
const wordEntranceClasses = {
  still: "",
  waiting: "translate-y-7 opacity-0",
  playing: "animate-dentist-word",
};

// One dentist: the photo, then the name in the heading font at its regular
// weight, big and calm on the teal.
// - alt="": the name is right beside the photo, so a screen reader would
//   only hear it twice.
// - The band is below the photo header, so the photos load lazily
//   (next/image's default), when the band comes near.
// - entrance ("still", "waiting" or "playing", see entranceOf): while
//   "playing" the photo zooms out slowly inside its rounded frame, which
//   cuts off the zoomed-in edges, and the name's words rise in one after
//   another, 80ms apart, starting 300ms in, while the slide is still
//   settling. "waiting" holds both at their first frame. The classes come
//   off when the dentist slides away and back on when it is in view again,
//   so every slide-in plays them anew.
// - Each word is inline-block, because a transform doesn't move a plain
//   inline word. The spaces stay outside the words, so a long name still
//   wraps between them.
// - Only the zoom gets playState: it lasts longer than 5 seconds, so Pause
//   must stop it. The word rise is over in about 1.2 seconds.
function DentistRow({ name, photoSrc, entrance, playState }) {
  return (
    <div className="mx-auto flex max-w-7xl items-center gap-5 px-5 sm:gap-10 sm:px-8">
      <div className="h-36 w-36 shrink-0 overflow-hidden rounded-lg sm:h-56 sm:w-56 lg:h-72 lg:w-72">
        <Image
          src={photoSrc}
          alt=""
          width={640}
          height={640}
          sizes="(min-width: 1024px) 288px, (min-width: 640px) 224px, 144px"
          className={`h-full w-full ${photoEntranceClasses[entrance]}`}
          style={{ animationPlayState: playState }}
        />
      </div>
      <p className="font-heading text-2xl font-normal tracking-[-0.01em] text-balance text-white sm:text-4xl lg:text-5xl">
        {name.split(" ").map((word, wordIndex) => (
          <Fragment key={wordIndex}>
            {wordIndex > 0 && " "}
            <span
              className={`inline-block ${wordEntranceClasses[entrance]}`}
              style={{ animationDelay: `${300 + wordIndex * 80}ms` }}
            >
              {word}
            </span>
          </Fragment>
        ))}
      </p>
    </div>
  );
}
