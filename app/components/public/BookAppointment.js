import { Phone } from "lucide-react";
import { CLINIC_PHONE, CLINIC_PHONE_LINK } from "@/lib/clinicContact";
import AppointmentForm from "./AppointmentForm";
import ClinicInfoCard from "./ClinicInfoCard";
import { focusRingClass, pageContainerClass, pageIntroClass, pageTitleClass } from "./publicStyles";

export default function BookAppointment() {
  return (
    // The container every restyled public page shares, so the title sits in
    // the same place as on Services and the others (DESIGN.md).
    <div className={pageContainerClass}>
      <h1 className={pageTitleClass}>
        Request an Appointment
      </h1>
      <p className={pageIntroClass}>
        Take the first step towards a healthier, brighter smile. Fill out the form below and
        our team will contact you to confirm your booking.
      </p>

      {/* minmax(0, 1fr) rather than 1fr lets the form column shrink below its
          content's width, so a long field never pushes the page sideways. */}
      <div className="mt-10 grid grid-cols-1 gap-6 lg:mt-12 lg:grid-cols-[minmax(0,1fr)_22.5rem] lg:gap-x-16">
        {/* Someone in severe pain should call, not wait for a reply to a
            request. This line sits above the form at every width (across both
            columns from lg) so it is read before any field is filled in. */}
        <a
          href={CLINIC_PHONE_LINK}
          className={`flex min-h-12 items-center gap-2 rounded-lg border border-[#F3D8D1] bg-[#FCEEEA] px-4 py-2 text-sm font-medium text-[#B4432E] lg:col-span-2 ${focusRingClass}`}
        >
          <Phone className="h-4 w-4 shrink-0" aria-hidden="true" />
          {/* nowrap: on a phone the number otherwise breaks across two lines,
              which makes it harder to read off and dial. */}
          <span>
            Severe pain, bleeding or trauma? Call{" "}
            <span className="whitespace-nowrap">{CLINIC_PHONE}</span>. Do not use this form.
          </span>
        </a>
        <AppointmentForm />

        {/* The wrapper keeps the card at its own height instead of stretching
            to the form's height in the grid row. */}
        <div>
          <ClinicInfoCard />
        </div>
      </div>
    </div>
  );
}
