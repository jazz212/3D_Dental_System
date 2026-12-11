import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import PhotoHeader from "./PhotoHeader";
import {
  pageContainerClass,
  pageIntroOnPhotoClass,
  pageTitleOnPhotoClass,
  primaryButtonOnPhotoClass,
  sectionHeadingClass,
  sectionHeadingOnPhotoClass,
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

// The Services page: every treatment and every X-ray the clinic takes, in the
// home page's look (DESIGN.md, 2026-12-10). The descriptions are always
// shown, like the home page's list, so there is nothing to open.

export default function Services() {
  return (
    <>
      {/* The photo header, like the home page's: the title, intro and the
          Request a visit button in white on the photo, with no right column.
          It uses the home page's chair photo, because the X-ray room photo
          is already behind "X-rays we take" lower on this page. */}
      <PhotoHeader
        imageSrc="/clinic/treatment-cubicle.jpg"
        imageAlt="A treatment cubicle with a teal dental chair, seen through its open glass door from the corridor"
        objectPosition="50% 60%"
      >
        <h1 className={pageTitleOnPhotoClass}>Our Services</h1>
        <p className={pageIntroOnPhotoClass}>Treatments and X-rays for kids and adults at ToothPeak Dental Clinic.</p>
        <Link href="/appointments" className={primaryButtonOnPhotoClass + " mt-8"}>
          Request a visit
          <ArrowRight aria-hidden="true" className="h-5 w-5" />
        </Link>
      </PhotoHeader>

      <div className={pageContainerClass}>
        <TreatmentsList />
      </div>

      <XraysBand />
    </>
  );
}

// One service or X-ray as a divided row: its name in bold, the Filipino word
// (or other detail) beside it, and its description. Shared by the home page's
// list and both lists on this page. Each row draws only its top line and
// each list adds one closing line, so two lines never sit on top of each other.
// onPhoto is for the X-rays photo, where the greys of the white page would
// not read: there the line is white at 20% and every word pure white (see
// XraysBand). Without it the colours stay those of the white page.
export function ServiceRow({ title, sub, desc, onPhoto = false }) {
  const topLineColourClass = onPhoto ? "border-white/20" : "border-[#E5E7EB]";
  const titleColourClass = onPhoto ? "text-white" : "text-[#111827]";
  const subColourClass = onPhoto ? "text-white" : "text-[#4B5563]";
  const descriptionColourClass = onPhoto ? "text-white" : "text-[#374151]";

  return (
    <li className={`border-t ${topLineColourClass} py-4.5`}>
      <h3 className={`text-xl font-bold ${titleColourClass}`}>
        {title}
        {sub && <span className={`font-normal ${subColourClass}`}> {sub}</span>}
      </h3>
      <p className={`mt-1.5 max-w-[65ch] text-[17px] leading-relaxed ${descriptionColourClass}`}>{desc}</p>
    </li>
  );
}

// All nine services. Two columns from lg, where one column would leave the
// right half of a wide screen empty. From lg the list drops its closing line:
// with nine rows the last one sits alone, and a full-width line would run
// under the empty cell beside it. The X-rays photo's top edge below closes
// it instead.
function TreatmentsList() {
  return (
    <section aria-labelledby="services-treatments">
      <h2 id="services-treatments" className={sectionHeadingClass}>
        What we treat
      </h2>
      <ul className="mt-5 border-b border-[#E5E7EB] lg:grid lg:grid-cols-2 lg:gap-x-12 lg:border-b-0">
        {clinicalServices.map(({ title, sub, desc }) => (
          <ServiceRow key={title} title={title} sub={sub} desc={desc} />
        ))}
      </ul>
    </section>
  );
}

// The X-rays on a dark photo background: the clinic's X-ray room, edge to
// edge, under the photo header's flat dark layer (Gray Ink at 60%), with
// every word in white. Pure white only: the light grey of the open-status
// box (#E5E7EB) would be about 3.8:1 on the photo's brightest wall, below
// the 4.5:1 that text needs. No border: the photo's own edge marks the start
// of the section, as with the photo header, and the footer's top border
// closes it (this is the last section).
// - Written out instead of reusing PhotoHeader: this photo loads lazily
//   (it is below the fold, while the header photo is preloaded), it has no
//   columns, and this is only the second copy of photo and layer; the project
//   extracts a part on the third.
// - 85% 50% keeps the X-ray tube head on the wall and the doorway with the
//   panoramic machine in view on a tall phone section, and the photo's middle
//   band on a wide desktop section.
// - The content box is "relative" so it paints above the photo and the layer.
function XraysBand() {
  return (
    <section aria-labelledby="services-xrays" className="relative">
      <Image
        src="/clinic/xray-room.jpg"
        alt="A treatment room with an X-ray arm on the wall and a sink, and the panoramic X-ray machine through the doorway"
        fill
        sizes="100vw"
        loading="lazy"
        className="object-cover"
        style={{ objectPosition: "85% 50%" }}
      />
      <div aria-hidden="true" className="absolute inset-0 bg-[#111827]/60" />
      <div className="relative mx-auto max-w-7xl px-5 py-12 sm:px-8 lg:py-20">
        <h2 id="services-xrays" className={sectionHeadingOnPhotoClass}>
          X-rays we take
        </h2>
        <div className="mt-6 grid gap-8 md:grid-cols-2 md:gap-12">
          <XrayViewList title="Digital Panoramic X-Ray" views={panoramicItems} />
          <XrayViewList title="Digital Cephalometric X-Ray" views={cephalometricItems} />
        </div>
        <ul className="mt-10 border-b border-white/20">
          {additionalImaging.map(({ title, sub, desc }) => (
            <ServiceRow key={title} title={title} sub={sub} desc={desc} onPhoto />
          ))}
        </ul>
      </div>
    </section>
  );
}

// One kind of X-ray and the views it covers, as a plain bulleted list, in
// white on the X-rays photo. The bullets are white like the text, not teal:
// they are structure, not something to press.
function XrayViewList({ title, views }) {
  return (
    <div>
      <h3 className="text-xl font-bold text-white">{title}</h3>
      <ul className="mt-3 list-disc space-y-1.5 pl-5 text-[17px] leading-relaxed text-white">
        {views.map((view) => (
          <li key={view}>{view}</li>
        ))}
      </ul>
    </div>
  );
}
