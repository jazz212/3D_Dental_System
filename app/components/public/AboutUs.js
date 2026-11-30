import { MapPin, Phone, Clock, ArrowRight } from "lucide-react";
import {
  CLINIC_ADDRESS,
  CLINIC_DIRECTIONS_URL,
  CLINIC_PHONE,
  CLINIC_PHONE_LINK,
} from "@/lib/clinicContact";
import ClinicHoursText from "./ClinicHoursText";
import {
  cardTitleClass,
  lightOatTintClass,
  pageIntroClass,
  pageTitleClass,
  primaryButtonClass,
  sandTintClass,
  softCardClass,
} from "./publicStyles";

const specialists = [
  { name: "Dr. Feliza Joy C. Taroy, DMD", role: "Doctor of Dental Medicine" },
  { name: "Dr. Justin Louis F. Valerio, DMD", role: "Doctor of Dental Medicine" },
];

export default function AboutUs() {
  return (
    <div>

      <section className="mx-auto max-w-7xl px-5 pt-12 pb-10 sm:px-8 sm:pt-16">
        <h1 className={pageTitleClass}>Elevating Dental Care.</h1>
        <p className={pageIntroClass}>
          At ToothPeak, we combine clinical precision with organic warmth to
          provide an unparalleled patient experience. Our modern facility and
          expert team are dedicated to ensuring your dental health is managed
          with the utmost care and transparency.
        </p>
      </section>

      {/* Facility + Mission. The facility card is the page's one dark card,
          like the home page's Book card. There is no clinic photo yet, so it
          shows only words instead of a stand-in picture. */}
      <section className="mx-auto max-w-7xl px-5 pb-4 sm:px-8 sm:pb-5">
        <div className="grid gap-3 sm:gap-4 md:grid-cols-3">
          <div className="flex min-h-[16rem] flex-col justify-end rounded-[1.75rem] bg-[#163A2F] p-7 text-white sm:p-10 md:col-span-2">
            <h2 className="font-display text-3xl sm:text-4xl">State-of-the-Art Facility</h2>
            <p className="mt-3 max-w-lg text-lg text-[#D3E5DA]">
              Designed to reduce cognitive load and anxiety, our spaces
              utilize natural lighting and premium aesthetics to create a
              calming clinical environment.
            </p>
          </div>

          <div className={`${softCardClass} ${lightOatTintClass}`}>
            <h2 className="font-display text-2xl text-[#1F2A24]">Our Mission</h2>
            <p className="mt-3 text-base text-[#3D4A44]">
              To provide trustworthy, restorative, and highly efficient
              dental care that bridges the gap between complex procedures
              and patient comfort.
            </p>
          </div>
        </div>
      </section>

      {/* Specialists: name cards only. The grey "Photo" boxes are gone until
          real photos of the dentists exist. */}
      <section className="mx-auto max-w-7xl px-5 pb-4 sm:px-8 sm:pb-5">
        <div className={`${softCardClass} ${lightOatTintClass} sm:p-8`}>
          <h2 className={cardTitleClass}>Meet Our Specialists</h2>
          <p className="mt-3 max-w-2xl text-base text-[#4A5149]">
            Expert care delivered by professionals committed to continuing
            education and compassionate treatment.
          </p>
          <ul className="mt-6 grid gap-x-10 sm:grid-cols-2">
            {specialists.map(({ name, role }) => (
              <li key={name} className="border-t-2 border-[#EDE4CF] py-4">
                <p className="font-display text-xl text-[#1F2A24]">{name}</p>
                <p className="mt-0.5 text-base text-[#5A5340]">{role}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Visit Us: a sand card, the colour of the cards for reaching the
          clinic, beside the map. */}
      <section className="mx-auto max-w-7xl px-5 pb-20 sm:px-8">
        <div className="grid gap-3 sm:gap-4 md:grid-cols-2">
          <div className={`${softCardClass} ${sandTintClass} sm:p-8`}>
            <h2 className={cardTitleClass}>Visit Our Clinic</h2>
            <p className="mt-3 text-base text-[#5A5340]">
              Conveniently located with ample parking, providing a seamless
              arrival experience for your appointments.
            </p>

            <div className="mt-6 space-y-5">
              <VisitDetail icon={MapPin} label="Address">
                {CLINIC_ADDRESS}
              </VisitDetail>
              <VisitDetail icon={Phone} label="Phone">
                <a href={CLINIC_PHONE_LINK} className="inline-flex min-h-11 items-center font-semibold text-[#1F4A3D] underline underline-offset-4">
                  {CLINIC_PHONE}
                </a>
              </VisitDetail>
              <VisitDetail icon={Clock} label="Hours">
                <ClinicHoursText />
              </VisitDetail>
            </div>

            <a
              href={CLINIC_DIRECTIONS_URL}
              target="_blank"
              rel="noopener noreferrer"
              className={primaryButtonClass + " mt-8"}
            >
              Get Directions
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </a>
          </div>

          <div className="min-h-[320px] overflow-hidden rounded-[1.375rem]">
            <iframe
              title="ToothPeak Dental Clinic location"
              src="https://maps.google.com/maps?q=ToothPeak%20Dental%20Clinic%2C%20FGC%20Building%2C%20Tagaytay-Nasugbu%20Road%2C%20Tagaytay%20City&output=embed"
              width="100%"
              height="100%"
              style={{ border: 0, minHeight: "320px" }}
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
            />
          </div>
        </div>
      </section>

    </div>
  );
}

// One line of the clinic's details: an icon, a label and the value.
function VisitDetail({ icon: Icon, label, children }) {
  return (
    <div className="flex gap-3">
      <Icon aria-hidden="true" className="mt-1 h-5 w-5 flex-shrink-0 text-[#1F4A3D]" />
      <div>
        <p className="font-semibold text-[#1F2A24]">{label}</p>
        <p className="text-base text-[#3A3528]">{children}</p>
      </div>
    </div>
  );
}
