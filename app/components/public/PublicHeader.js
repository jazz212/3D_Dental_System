"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { Menu, Phone, X } from "lucide-react";
import { CLINIC_PHONE, CLINIC_PHONE_LINK } from "@/lib/clinicContact";
import {
  focusRingClass,
  focusRingOnPhotoClass,
  outlineButtonClass,
  primaryButtonClass,
  primaryButtonOnPhotoClass,
} from "./publicStyles";

// The pages that open with a full-width photo (PhotoHeader.js). There the
// bar lies on the photo from the very top of the window, see-through with
// white links, and turns back into the white bar once the photo has
// scrolled away under it (the user's choice, 2026-12-16). Listed by path
// rather than looked up in the page, so the first paint (made on the
// server) already has the right look and nothing jumps when the page loads.
const PHOTO_HEADER_PATHS = ["/", "/services", "/about-us"];

// The logo is the link home, so Home is not repeated here. Booking is not in
// this list either: it is the filled "Request a visit" button, so it reads as
// the main action rather than one more page. "Request a visit" rather than
// "Book Appointment" because the form sends a request that staff confirm by
// email; the words promise only what actually happens.
const navLinks = [
  { label: "Services", href: "/services" },
  { label: "About & Location", href: "/about-us" },
];

// The current page's link is teal and underlined (with aria-current for
// screen readers); the others turn teal on hover. On the photo they are
// white, with the white focus ring (teal can't be seen on the dark photo).
// Same weight for every link, so the row doesn't shift between pages.
const desktopLinkBaseClass =
  "inline-flex min-h-11 items-center rounded-lg text-[17px] transition-colors duration-200 motion-reduce:transition-none";

function desktopLinkClass(isCurrent, isOnPhoto) {
  if (isOnPhoto) {
    const colourClass = isCurrent
      ? "text-white underline decoration-2 underline-offset-8"
      : "text-white hover:underline hover:decoration-2 hover:underline-offset-8";
    return `${desktopLinkBaseClass} ${focusRingOnPhotoClass} ${colourClass}`;
  }
  const colourClass = isCurrent
    ? "text-[#00685F] underline decoration-2 underline-offset-8"
    : "text-[#374151] hover:text-[#00685F]";
  return `${desktopLinkBaseClass} ${focusRingClass} ${colourClass}`;
}

// Tells whether the photo header has scrolled away under the bar. False on
// a page without one. Checked on scroll and resize, and again when the page
// changes, because the bar stays mounted between pages.
function useHasScrolledPastPhoto(headerRef, pathname) {
  const [hasScrolledPast, setHasScrolledPast] = useState(false);
  useEffect(() => {
    const photo = document.querySelector("[data-photo-header]");
    const check = () => {
      const isPast = photo !== null && photo.getBoundingClientRect().bottom <= headerRef.current.offsetHeight;
      setHasScrolledPast(isPast);
    };
    check();
    window.addEventListener("scroll", check, { passive: true });
    window.addEventListener("resize", check);
    return () => {
      window.removeEventListener("scroll", check);
      window.removeEventListener("resize", check);
    };
  }, [headerRef, pathname]);
  return hasScrolledPast;
}

// Shared by every public page. It reads the URL to know which link is
// current, so pages don't pass anything in.
export default function PublicHeader() {
  const pathname = usePathname();
  // Phones get a menu button instead of the row of links, which doesn't fit.
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const headerRef = useRef(null);
  const hasScrolledPastPhoto = useHasScrolledPastPhoto(headerRef, pathname);
  const isPhotoPage = PHOTO_HEADER_PATHS.includes(pathname);
  // An open phone menu needs the white bar behind its links.
  const isOnPhoto = isPhotoPage && !hasScrolledPastPhoto && !isMenuOpen;
  // Home shows the big logo on its photo, so the bar's small one is hidden
  // there until the photo has scrolled away. "invisible" keeps its place
  // (the links stay on the right) and takes it out of the Tab order.
  const isLogoHidden = isOnPhoto && pathname === "/";

  // Escape closes the phone menu, like any other pop-over.
  useEffect(() => {
    if (!isMenuOpen) return;
    const handleKey = (event) => {
      if (event.key === "Escape") setIsMenuOpen(false);
    };
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [isMenuOpen]);

  return (
    // Sticky (fixed on a photo page) so the menu (and Request a visit) is
    // always one tap away, even deep in the Services list or the booking
    // form. Fixed takes the bar out of the page's flow, so the photo starts
    // at the very top of the window, under it.
    <header
      ref={headerRef}
      className={`${isPhotoPage ? "fixed inset-x-0 top-0" : "sticky top-0"} z-40 border-b transition-colors duration-200 motion-reduce:transition-none ${
        isOnPhoto ? "border-transparent bg-transparent" : "border-[#E5E7EB] bg-white"
      }`}
    >
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-6 px-5 py-3 sm:px-8">
        {/* The clinic's logo is the link home. Its alt text names the clinic,
            so screen readers still hear "ToothPeak Dental Clinic". */}
        <Link
          href="/"
          className={`inline-flex shrink-0 items-center rounded-lg ${isOnPhoto ? focusRingOnPhotoClass : focusRingClass} ${
            isLogoHidden ? "invisible" : ""
          }`}
        >
          {isOnPhoto ? (
            // The white line drawing of the logo (an SVG, sharp at any size),
            // because the green one can't be read on the dark photo.
            <Image
              src="/Logo/ToothPeakLogo-outline-white.svg"
              alt="ToothPeak Dental Clinic"
              width={3276}
              height={1300}
              unoptimized
              className="h-12 w-auto md:h-14"
              priority
            />
          ) : (
            <Image
              // A copy of the logo with its cream background made see-through
              // (ToothPeakLogo.jpg is the original), so it sits on the white
              // header with no box around it.
              src="/Logo/ToothPeakLogo-transparent.png"
              alt="ToothPeak Dental Clinic"
              width={1024}
              height={426}
              className="h-12 w-auto md:h-14"
              priority
            />
          )}
        </Link>

        {/* Desktop: the page links and the main action together on the right. */}
        <nav aria-label="Main" className="hidden items-center gap-6 md:flex lg:gap-8">
          {navLinks.map(({ label, href }) => {
            const isCurrent = pathname === href;
            return (
              <Link
                key={href}
                href={href}
                aria-current={isCurrent ? "page" : undefined}
                className={desktopLinkClass(isCurrent, isOnPhoto)}
              >
                {label}
              </Link>
            );
          })}
          <Link
            href="/appointments"
            className={(isOnPhoto ? primaryButtonOnPhotoClass : primaryButtonClass) + " whitespace-nowrap"}
          >
            Request a visit
          </Link>
        </nav>

        {/* Phones: a call button beside the menu, so calling the clinic is
            one tap from any page. */}
        <div className="flex items-center gap-2 md:hidden">
          <a
            href={CLINIC_PHONE_LINK}
            aria-label={`Call ${CLINIC_PHONE}`}
            className={`flex h-12 w-12 items-center justify-center rounded-lg transition-colors duration-200 motion-reduce:transition-none ${
              isOnPhoto
                ? `text-white hover:bg-white/10 ${focusRingOnPhotoClass}`
                : `text-[#00685F] hover:bg-[#F0FDFA] ${focusRingClass}`
            }`}
          >
            <Phone className="h-5 w-5" aria-hidden="true" />
          </a>
          <button
            type="button"
            onClick={() => setIsMenuOpen((previous) => !previous)}
            aria-expanded={isMenuOpen}
            aria-controls="phone-menu"
            aria-label={isMenuOpen ? "Close menu" : "Open menu"}
            className={`flex h-12 w-12 cursor-pointer items-center justify-center rounded-lg border transition-colors duration-200 motion-reduce:transition-none ${
              isOnPhoto
                ? `border-white/70 bg-transparent text-white hover:bg-white/10 ${focusRingOnPhotoClass}`
                : `border-[#D1D5DB] bg-white text-[#00685F] hover:bg-[#F0FDFA] ${focusRingClass}`
            }`}
          >
            {isMenuOpen ? <X className="h-6 w-6" aria-hidden="true" /> : <Menu className="h-6 w-6" aria-hidden="true" />}
          </button>
        </div>
      </div>

      {isMenuOpen && (
        <PhoneMenu pathname={pathname} onNavigate={() => setIsMenuOpen(false)} />
      )}
    </header>
  );
}

// The phone menu: every page as a large tap target, with Request a visit as
// the one filled button so it stands out, and calling right under it.
function PhoneMenu({ pathname, onNavigate }) {
  return (
    <nav
      id="phone-menu"
      aria-label="Main"
      className="border-t border-[#E5E7EB] px-5 pt-2 pb-5 transition-opacity duration-200 ease-smooth starting:opacity-0 motion-reduce:transition-none sm:px-8 md:hidden"
    >
      <ul className="divide-y divide-[#E5E7EB] border-b border-[#E5E7EB]">
        {navLinks.map(({ label, href }) => {
          const isCurrent = pathname === href;
          return (
            <li key={href}>
              <Link
                href={href}
                onClick={onNavigate}
                aria-current={isCurrent ? "page" : undefined}
                className={`flex min-h-12 items-center text-lg ${focusRingClass} ${
                  isCurrent
                    ? "font-bold text-[#00685F] underline decoration-2 underline-offset-8"
                    : "text-[#111827] hover:text-[#00685F]"
                }`}
              >
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
      <Link
        href="/appointments"
        onClick={onNavigate}
        className={primaryButtonClass + " mt-4 w-full"}
      >
        Request a visit
      </Link>
      <a href={CLINIC_PHONE_LINK} className={outlineButtonClass + " mt-3 w-full tabular-nums"}>
        Call {CLINIC_PHONE}
      </a>
    </nav>
  );
}
