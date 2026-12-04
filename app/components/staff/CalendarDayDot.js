"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { VISIT_TYPE_LABELS } from "@/lib/appointments";
import { formatTime } from "@/lib/appointmentTimes";

// Same words and colours as the status pill in the Dashboard's appointment
// table, so a status reads the same everywhere. The word is always shown,
// so colour is never the only cue.
const STATUS_LABELS = {
  requested: "Requested",
  confirmed: "Confirmed",
  completed: "Completed",
  cancelled: "Cancelled",
  no_show: "No Show",
};

const STATUS_PILL_STYLES = {
  requested: "bg-amber-50 text-amber-800",
  confirmed: "bg-[#F0FDFA] text-[#004D45]",
  completed: "bg-gray-100 text-gray-700",
  cancelled: "bg-red-50 text-red-700",
  no_show: "bg-orange-50 text-orange-800",
};

// How long the card waits after the mouse leaves the dot, so the pointer
// can cross the small gap into the card without it closing.
const CLOSE_DELAY_MS = 200;
const CARD_MAX_WIDTH = 320; // w-80
const CARD_MAX_HEIGHT = 384; // a long day scrolls inside the card
const GAP_FROM_DOT = 8;
const SCREEN_MARGIN = 8;

// "2026-12-04" -> "Friday, December 4"
function formatLongDate(dateString) {
  return new Date(`${dateString}T00:00`).toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
}

// "14:00:00", "15:00:00" -> "2:00 – 3:00 PM". AM/PM is written once when
// both times share it; otherwise "11:30 AM – 12:30 PM".
function formatTimeRange(startTime, endTime) {
  const start = formatTime(startTime); // "2:00 PM"
  const end = formatTime(endTime);
  const startPeriod = start.slice(-2);
  const endPeriod = end.slice(-2);
  if (startPeriod === endPeriod) {
    return `${start.slice(0, -3)} – ${end}`;
  }
  return `${start} – ${end}`;
}

// Where the card goes on screen: under the dot, or above it when there's
// more room there (bottom rows). It is shifted left as far as needed to
// stay on screen (Saturday cells), and is never wider than the screen.
function computeCardPosition(dotRect, cardHeight) {
  const width = Math.min(CARD_MAX_WIDTH, window.innerWidth - 2 * SCREEN_MARGIN);
  const rightmostLeft = window.innerWidth - width - SCREEN_MARGIN;
  const left = Math.max(SCREEN_MARGIN, Math.min(dotRect.left, rightmostLeft));

  const spaceBelow = window.innerHeight - dotRect.bottom - GAP_FROM_DOT - SCREEN_MARGIN;
  const spaceAbove = dotRect.top - GAP_FROM_DOT - SCREEN_MARGIN;
  if (cardHeight <= spaceBelow || spaceBelow >= spaceAbove) {
    return { left, width, top: dotRect.bottom + GAP_FROM_DOT, maxHeight: spaceBelow };
  }
  const height = Math.min(cardHeight, spaceAbove);
  return { left, width, top: dotRect.top - GAP_FROM_DOT - height, maxHeight: spaceAbove };
}

// One visit in the card. The whole row is a button that opens the details popup.
function AppointmentRow({ appointment, onSelect }) {
  return (
    <li>
      <button
        type="button"
        onClick={() => onSelect(appointment)}
        className="w-full cursor-pointer rounded-md px-3 py-2 text-left transition-colors duration-150 ease-smooth hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#00685F] motion-reduce:transition-none"
      >
        <span className="flex items-center justify-between gap-2">
          <span className="text-sm text-gray-600 tabular-nums">
            {formatTimeRange(appointment.start_time, appointment.end_time)}
          </span>
          <span
            className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-sm font-medium ${
              STATUS_PILL_STYLES[appointment.status] || "bg-gray-100 text-gray-700"
            }`}
          >
            {STATUS_LABELS[appointment.status] || appointment.status}
          </span>
        </span>
        <span className="mt-0.5 block font-medium text-gray-900">
          {appointment.patient_name}
          {/* Bookings are the normal case, so only walk-ins get a tag (as in the table). */}
          {appointment.visit_type === "walk_in" && (
            <span className="ml-2 inline-block whitespace-nowrap rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-700 align-middle">
              {VISIT_TYPE_LABELS.walk_in}
            </span>
          )}
        </span>
        {appointment.service && (
          <span className="block text-sm text-gray-600">{appointment.service}</span>
        )}
      </button>
    </li>
  );
}

// A day's appointment count as a small green dot. Pointing at it (mouse) or
// reaching it with Tab (keyboard) shows a card with that day's visits; a tap
// opens and closes it on phones, where there is no hover.
// dateString: "YYYY-MM-DD". appointments: that day's rows, in start-time order.
// onAppointmentClick: called with the row when staff pick a visit in the card.
export default function CalendarDayDot({ dateString, appointments, onAppointmentClick }) {
  const [isOpen, setIsOpen] = useState(false);
  const [cardPosition, setCardPosition] = useState(null);
  const wrapperRef = useRef(null);
  const dotRef = useRef(null);
  const cardRef = useRef(null);
  const closeTimerRef = useRef(null);
  // Set on pointer down, read by the click that follows: a mouse click only
  // keeps the hover card open, while a tap or Enter toggles it.
  const lastPointerTypeRef = useRef("");
  // Escape hands focus back to the dot; that focus must not reopen the card.
  const skipFocusOpenRef = useRef(false);

  const longDate = formatLongDate(dateString);
  const count = appointments.length;
  const cardId = `calendar-day-${dateString}`;

  const cancelClose = () => clearTimeout(closeTimerRef.current);
  const open = () => {
    cancelClose();
    setIsOpen(true);
  };
  const close = () => {
    cancelClose();
    setIsOpen(false);
    setCardPosition(null);
  };

  const handlePointerEnter = (e) => {
    if (e.pointerType === "mouse") open();
  };
  const handlePointerLeave = (e) => {
    if (e.pointerType !== "mouse") return;
    cancelClose();
    closeTimerRef.current = setTimeout(close, CLOSE_DELAY_MS);
  };

  // A mouse click or a tap focuses the button too; only keyboard focus
  // (:focus-visible) should open the card here, the click handles the rest.
  const handleDotFocus = (e) => {
    if (skipFocusOpenRef.current) {
      skipFocusOpenRef.current = false;
      return;
    }
    if (e.currentTarget.matches(":focus-visible")) open();
  };

  const handleDotClick = () => {
    if (lastPointerTypeRef.current === "mouse") {
      open();
    } else if (isOpen) {
      close();
    } else {
      open();
    }
    lastPointerTypeRef.current = "";
  };

  // Tabbing past the last visit in the card closes it.
  const handleWrapperBlur = (e) => {
    if (!wrapperRef.current.contains(e.relatedTarget)) close();
  };

  const handleSelect = (appointment) => {
    close();
    onAppointmentClick(appointment);
  };

  // Measure the card before the browser paints it, then place it, so it
  // never flashes in the wrong spot.
  useLayoutEffect(() => {
    if (!isOpen || cardPosition) return;
    const dotRect = dotRef.current.getBoundingClientRect();
    setCardPosition(computeCardPosition(dotRect, cardRef.current.offsetHeight));
  }, [isOpen, cardPosition]);

  // Close on Escape, a click or tap elsewhere, scrolling or resizing (the
  // last two would leave the card floating away from its dot).
  useEffect(() => {
    if (!isOpen) return;
    const closeCard = () => {
      clearTimeout(closeTimerRef.current);
      setIsOpen(false);
      setCardPosition(null);
    };
    const handleKeyDown = (e) => {
      if (e.key !== "Escape") return;
      // Focus on a visit in the card would be lost when the card closes.
      const focusWasInCard = cardRef.current?.contains(document.activeElement);
      closeCard();
      if (focusWasInCard) {
        skipFocusOpenRef.current = true;
        dotRef.current.focus();
      }
    };
    const handlePointerDown = (e) => {
      if (!wrapperRef.current.contains(e.target)) closeCard();
    };
    const handleScroll = (e) => {
      // Scrolling a long list inside the card is fine.
      if (cardRef.current?.contains(e.target)) return;
      closeCard();
    };
    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("scroll", handleScroll, true);
    window.addEventListener("resize", closeCard);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("scroll", handleScroll, true);
      window.removeEventListener("resize", closeCard);
    };
  }, [isOpen]);

  // Don't leave a pending close running after the month changes.
  useEffect(() => {
    const closeTimer = closeTimerRef;
    return () => clearTimeout(closeTimer.current);
  }, []);

  return (
    <span
      ref={wrapperRef}
      onPointerEnter={handlePointerEnter}
      onPointerLeave={handlePointerLeave}
      onBlur={handleWrapperBlur}
    >
      <button
        ref={dotRef}
        type="button"
        aria-label={`${count} ${count === 1 ? "appointment" : "appointments"} on ${longDate}`}
        aria-expanded={isOpen}
        aria-controls={isOpen ? cardId : undefined}
        onPointerDown={(e) => {
          lastPointerTypeRef.current = e.pointerType;
        }}
        onFocus={handleDotFocus}
        onClick={handleDotClick}
        // pointer-coarse: an invisible 44px tap area around the 24px dot.
        className="relative inline-flex h-6 min-w-6 cursor-pointer items-center justify-center rounded-full bg-[#00685F] px-1.5 text-xs font-medium text-white tabular-nums transition-colors duration-150 ease-smooth hover:bg-[#004D45] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00685F] motion-reduce:transition-none pointer-coarse:after:absolute pointer-coarse:after:-inset-2.5"
      >
        {count}
      </button>

      {isOpen && (
        <div
          ref={cardRef}
          id={cardId}
          // Hidden for the moment between being drawn and being measured.
          style={
            cardPosition
              ? {
                  top: cardPosition.top,
                  left: cardPosition.left,
                  width: cardPosition.width,
                  maxHeight: Math.min(CARD_MAX_HEIGHT, cardPosition.maxHeight),
                }
              : { top: 0, left: 0, width: CARD_MAX_WIDTH, maxHeight: CARD_MAX_HEIGHT, visibility: "hidden" }
          }
          className="fixed z-50 flex flex-col overflow-hidden rounded-lg border border-gray-200 bg-white text-left text-base font-normal text-gray-900 shadow-[0_20px_25px_-5px_rgba(0,0,0,0.1),0_8px_10px_-6px_rgba(0,0,0,0.1)] transition-opacity duration-150 ease-smooth starting:opacity-0 motion-reduce:transition-none"
        >
          <p className="border-b border-gray-200 px-4 py-2.5 font-bold">{longDate}</p>
          <ul className="min-h-0 overflow-y-auto p-1">
            {appointments.map((appointment) => (
              <AppointmentRow key={appointment.id} appointment={appointment} onSelect={handleSelect} />
            ))}
          </ul>
        </div>
      )}
    </span>
  );
}
