import { ArrowRight, MapPin, Phone, Clock } from "lucide-react";
import {
  CLINIC_ADDRESS,
  CLINIC_DIRECTIONS_URL,
  CLINIC_PHONE,
  CLINIC_PHONE_LINK,
} from "@/lib/clinicContact";
import ClinicHoursText from "./ClinicHoursText";
import {
  cardTitleClass,
  pageIntroClass,
  pageTitleClass,
  primaryButtonClass,
  sandTintClass,
  softCardClass,
} from "./publicStyles";

// href makes a detail tappable: the number dials, the address opens the map.
const locationDetails = [
  { icon: MapPin, label: "Address", value: CLINIC_ADDRESS, href: CLINIC_DIRECTIONS_URL },
  { icon: Phone, label: "Phone", value: CLINIC_PHONE, href: CLINIC_PHONE_LINK },
  // Read from Settings, the same hours bookings follow.
  { icon: Clock, label: "Clinic Hours", value: <ClinicHoursText showClosedDays={false} /> },
];

export default function Location() {
  return (
    <div>

      <section className="mx-auto max-w-7xl px-5 pt-12 pb-10 sm:px-8 sm:pt-16">
        <h1 className={pageTitleClass}>Location</h1>
        <p className={pageIntroClass}>
          Find us in the heart of Tagaytay — convenient access with ample parking for a seamless visit.
        </p>
      </section>

      {/* The clinic's details on a sand card (the colour of the cards for
          reaching the clinic), beside the map. */}
      <section className="mx-auto max-w-7xl px-5 pb-20 sm:px-8">
        <div className="grid gap-3 sm:gap-4 md:grid-cols-2">
          <div className={`${softCardClass} ${sandTintClass} sm:p-8`}>
            <h2 className={cardTitleClass}>ToothPeak Dental Clinic</h2>

            <div className="mt-6 space-y-5">
              {locationDetails.map(({ icon: Icon, label, value, href }) => (
                <div key={label} className="flex gap-3">
                  <Icon aria-hidden="true" className="mt-1 h-5 w-5 flex-shrink-0 text-[#1F4A3D]" />
                  <div>
                    <p className="font-semibold text-[#1F2A24]">{label}</p>
                    <p className="text-base text-[#3A3528]">
                      {href ? (
                        <a href={href} className="inline-flex min-h-11 items-center font-semibold text-[#1F4A3D] underline underline-offset-4">
                          {value}
                        </a>
                      ) : (
                        value
                      )}
                    </p>
                  </div>
                </div>
              ))}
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
