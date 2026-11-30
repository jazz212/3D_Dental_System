"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { Menu, Phone, X } from "lucide-react";
import { CLINIC_PHONE, CLINIC_PHONE_LINK } from "@/lib/clinicContact";
import { outlineButtonClass, primaryButtonClass } from "./publicStyles";

// Booking is not in this list: it is the filled button on the right, so it
// reads as the main action rather than one more page.
const navLinks = [
  { label: "Home", href: "/" },
  { label: "Services", href: "/services" },
  { label: "About Us", href: "/about-us" },
  { label: "Location", href: "/location" },
];

// The current page's link stays underlined; the others grow an underline
// on hover.
const activeLinkClass =
  "relative text-[15px] font-medium text-[#1F4A3D] after:absolute after:-bottom-1 after:left-0 after:h-[2px] after:w-full after:bg-[#1F4A3D]";
const inactiveLinkClass =
  "relative text-[15px] font-medium text-[#1F2D28] transition-colors duration-200 hover:text-[#1F4A3D] after:absolute after:-bottom-1 after:left-0 after:h-[2px] after:w-0 after:bg-[#1F4A3D] after:transition-all after:duration-300 hover:after:w-full";

// Shared by every public page. It reads the URL to know which link is
// current, so pages don't pass anything in.
export default function PublicHeader() {
  const pathname = usePathname();
  // Phones get a menu button instead of the row of links, which doesn't fit.
  const [isMenuOpen, setIsMenuOpen] = useState(false);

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
    // Sticky so the menu (and Book Appointment) is always one tap away,
    // even deep in the Services list or the booking form.
    <header className="paper sticky top-0 z-40 border-b border-[#E6DFCB]">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-6 px-5 py-3 sm:px-8">
        {/* The clinic's logo is the link home. Its alt text names the clinic,
            so screen readers still hear "ToothPeak Dental Clinic". */}
        <Link
          href="/"
          className="inline-flex shrink-0 items-center rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1F4A3D]"
        >
          <Image
            // A copy of the logo with its cream background made see-through
            // (ToothPeakLogo.jpg is the original), so it sits on the paper
            // header with no box around it.
            src="/Logo/ToothPeakLogo-transparent.png"
            alt="ToothPeak Dental Clinic"
            width={1024}
            height={426}
            className="h-12 w-auto md:h-14"
            priority
          />
        </Link>

        <nav
          aria-label="Main"
          className="hidden items-center gap-8 md:flex md:flex-1 md:justify-center lg:gap-10"
        >
          {navLinks.map(({ label, href }) => {
            const isCurrent = pathname === href;
            return (
              <Link
                key={href}
                href={href}
                aria-current={isCurrent ? "page" : undefined}
                className={isCurrent ? activeLinkClass : inactiveLinkClass}
              >
                {label}
              </Link>
            );
          })}
        </nav>

        {/* The phone number joins from lg, where there is room for it; on
            smaller screens it is in the phone menu and on the home page. */}
        <div className="hidden items-center gap-6 md:flex">
          <a
            href={CLINIC_PHONE_LINK}
            className="hidden min-h-11 items-center gap-2 text-[15px] font-semibold whitespace-nowrap text-[#1F4A3D] transition-colors duration-200 hover:text-[#163A2F] lg:inline-flex"
          >
            <Phone className="h-4 w-4" aria-hidden="true" />
            {CLINIC_PHONE}
          </a>
          <Link href="/appointments" className={primaryButtonClass + " whitespace-nowrap"}>
            Book Appointment
          </Link>
        </div>

        {/* Phones: a call button beside the menu, so calling the clinic is
            one tap from any page. */}
        <div className="-mr-2 flex items-center gap-1 md:hidden">
          <a
            href={CLINIC_PHONE_LINK}
            aria-label={`Call ${CLINIC_PHONE}`}
            className="flex h-11 w-11 items-center justify-center rounded-md text-[#1F4A3D] hover:bg-[#EDEFEE] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1F4A3D]"
          >
            <Phone className="h-5 w-5" aria-hidden="true" />
          </a>
          <button
            type="button"
            onClick={() => setIsMenuOpen((previous) => !previous)}
            aria-expanded={isMenuOpen}
            aria-controls="phone-menu"
            aria-label={isMenuOpen ? "Close menu" : "Open menu"}
            className="flex h-11 w-11 items-center justify-center rounded-md text-[#1F4A3D] hover:bg-[#EDEFEE] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1F4A3D]"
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

// The phone menu: every page as a large tap target, with booking as the
// one filled button so it stands out, and calling right under it.
function PhoneMenu({ pathname, onNavigate }) {
  return (
    <nav
      id="phone-menu"
      aria-label="Main"
      className="border-t border-[#E6DFCB] px-5 pb-5 transition-opacity duration-200 ease-smooth starting:opacity-0 motion-reduce:transition-none md:hidden"
    >
      <ul className="divide-y divide-gray-100">
        {navLinks.map(({ label, href }) => {
          const isCurrent = pathname === href;
          return (
            <li key={href}>
              <Link
                href={href}
                onClick={onNavigate}
                aria-current={isCurrent ? "page" : undefined}
                className={`flex min-h-12 items-center text-base ${
                  isCurrent ? "font-semibold text-[#1F4A3D]" : "font-medium text-[#1F2D28]"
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
        className={primaryButtonClass + " mt-3 w-full"}
      >
        Book Appointment
      </Link>
      <a href={CLINIC_PHONE_LINK} className={outlineButtonClass + " mt-3 w-full"}>
        <Phone className="h-4 w-4" aria-hidden="true" />
        Call {CLINIC_PHONE}
      </a>
    </nav>
  );
}
