"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, ChevronDown } from "lucide-react";
import {
  cardTitleClass,
  lightOatTintClass,
  pageIntroClass,
  pageTitleClass,
  primaryButtonClass,
  softCardClass,
} from "./publicStyles";

// Also listed on the home page, so both pages always name the same services.
export const clinicalServices = [
  { title: "Oral Prophylaxis", sub: "(Cleaning)", desc: "Routine cleaning to remove plaque and tartar, essential for maintaining healthy gums and teeth." },
  { title: "Tooth Restoration", sub: "(Pasta)", desc: "Repairing damaged or decayed teeth using high-quality filling materials to restore function and appearance." },
  { title: "Tooth Extraction", sub: "(Bunot)", desc: "Safe and painless removal of severely damaged, decayed, or problematic teeth." },
  { title: "Wisdom Tooth Surgery", sub: null, desc: "Surgical extraction of impacted or problematic wisdom teeth by experienced professionals." },
  { title: "Veneers, Crowns and Bridges", sub: null, desc: "Cosmetic and restorative solutions to enhance your smile and replace missing teeth with durable prosthetics." },
  { title: "Complete & Partial Dentures", sub: "(Pustiso)", desc: "Custom-fitted removable appliances to replace missing teeth and surrounding tissues." },
  { title: "Braces", sub: "Metal, Ceramic and Clear", desc: "Orthodontic treatments to align and straighten teeth for improved function and aesthetics." },
  { title: "Root Canal Treatment", sub: "(RCT)", desc: "Endodontic therapy to save severely infected or decayed teeth by removing the damaged nerve and pulp." },
  { title: "Teeth Whitening", sub: null, desc: "Professional bleaching procedures to safely and effectively brighten your smile." },
];

const panoramicItems = ["Standard", "Child Projection", "Orthogonal Mention", "Lateral View of TMJ"];

const cephalometricItems = ["Latero-Lateral (LL)", "Antero-Posterior (AP)", "Postero-Anterior (PA)", "Submento-Vertex (SV)", "Caldwell Luc", "Waters View"];

const additionalImaging = [
  { title: "Periapical / Bitewing", desc: "Detailed views of specific teeth and surrounding bone." },
  { title: "Occlusal", sub: "(Upper / Lower)", desc: "Captures full arch views of the jaw." },
  { title: "Transcranial X-Ray", desc: "Specialized imaging for the temporomandibular joint (TMJ)." },
];

// A subheading inside the imaging card, sitting on a thin wheat line.
const imagingHeadingClass = "border-b-2 border-[#EDE4CF] pb-3 font-display text-xl text-[#1F4A3D]";

export default function Services() {
  const [openService, setOpenService] = useState(null);

  const toggleService = (title) =>
    setOpenService((current) => (current === title ? null : title));

  return (
    <div>

      <section className="mx-auto max-w-7xl px-5 pt-12 pb-10 sm:px-8 sm:pt-16">
        <h1 className={pageTitleClass}>Our Services</h1>
        <p className={pageIntroClass}>
          Comprehensive dental care tailored to your needs. From routine cleanings to advanced diagnostic imaging, our team is dedicated to your oral health and comfort.
        </p>
        <Link href="/appointments" className={primaryButtonClass + " mt-8"}>
          Book an Appointment
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </section>

      {/* The services sit on one card, divided by thin lines, like the home
          page, instead of nine identical boxes. */}
      <section className="mx-auto max-w-7xl px-5 pb-4 sm:px-8 sm:pb-5">
        <div className={`${softCardClass} ${lightOatTintClass} sm:p-8`}>
          <h2 className={cardTitleClass}>Clinical Services</h2>
          <ul className="mt-5 grid gap-x-10 sm:grid-cols-2 lg:grid-cols-3">
            {clinicalServices.map(({ title, sub, desc }) => (
              <li key={title} className="border-t-2 border-[#EDE4CF]">
                <ServiceItem
                  title={title}
                  sub={sub}
                  desc={desc}
                  isOpen={openService === title}
                  onToggle={() => toggleService(title)}
                />
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-5 pb-20 sm:px-8">
        <div className={`${softCardClass} ${lightOatTintClass} sm:p-8`}>
          <h2 className={cardTitleClass}>Diagnostic Imaging</h2>
          <div className="mt-6 grid gap-10 md:grid-cols-2">
            <ImagingList title="Digital Panoramic X-Ray" items={panoramicItems} />
            <ImagingList title="Digital Cephalometric X-Ray" items={cephalometricItems} />
          </div>
          <div className="mt-12">
            <h3 className={imagingHeadingClass}>Additional Imaging Services</h3>
            <ul className="grid gap-x-10 sm:grid-cols-3">
              {additionalImaging.map(({ title, sub, desc }, index) => (
                // The heading's line already sits above the first row.
                <li key={title} className={index === 0 ? "" : "border-t-2 border-[#EDE4CF] sm:border-t-0"}>
                  <ServiceItem
                    title={title}
                    sub={sub}
                    desc={desc}
                    isOpen={openService === title}
                    onToggle={() => toggleService(title)}
                  />
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

    </div>
  );
}

// One kind of X-ray and the views it covers.
function ImagingList({ title, items }) {
  return (
    <div>
      <h3 className={imagingHeadingClass}>{title}</h3>
      <ul className="mt-4 space-y-2">
        {items.map((item) => (
          <li key={item} className="flex items-center gap-2.5 text-base text-[#3D4A44]">
            <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#1F4A3D]" />
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
}

// A service that opens to show its description. It is a real button so it
// can be reached with the keyboard and screen readers hear "collapsed" or
// "expanded".
function ServiceItem({ title, sub, desc, isOpen, onToggle }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={isOpen}
      className="group block min-h-11 w-full py-4 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1F4A3D]"
    >
      <span className="flex items-start justify-between gap-3">
        <span>
          <span className="block font-display text-lg text-[#1F2A24] transition-colors duration-200 group-hover:text-[#1F4A3D]">
            {title}
          </span>
          {sub && <span className="mt-0.5 block text-base text-[#5A5340]">{sub}</span>}
        </span>
        {/* Without it a closed item looks like a plain label, and nobody
            knows it opens. It turns over like the staff "Show …" toggles. */}
        <ChevronDown
          aria-hidden="true"
          className={`mt-1 h-5 w-5 shrink-0 text-[#1F4A3D] transition-transform duration-200 ease-smooth motion-reduce:transition-none ${
            isOpen ? "rotate-180" : ""
          }`}
        />
      </span>
      {/* Hidden from screen readers while collapsed, like it is on screen. */}
      <span
        aria-hidden={!isOpen}
        className={`grid transition-all duration-300 ease-in-out motion-reduce:transition-none ${
          isOpen ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
        }`}
      >
        <span className="block min-h-0 overflow-hidden">
          <span className="block pt-3 text-base text-[#3D4A44]">{desc}</span>
        </span>
      </span>
    </button>
  );
}
