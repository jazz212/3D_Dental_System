import { MapPin, Phone, Clock } from "lucide-react";
import { CLINIC_ADDRESS, CLINIC_PHONE, CLINIC_PHONE_LINK } from "@/lib/clinicContact";
import ClinicHoursText from "./ClinicHoursText";
import { focusRingClass, sideHeadingClass } from "./publicStyles";

export default function ClinicInfoCard() {
  return (
    <div className="rounded-lg border border-[#E5E7EB] bg-white p-6">
      <h3 className={`${sideHeadingClass} mb-4`}>Clinic Information</h3>

      <SidebarItem icon={<MapPin className="h-4 w-4" />} label="Location">
        {CLINIC_ADDRESS}
      </SidebarItem>

      <SidebarItem icon={<Phone className="h-4 w-4" />} label="Phone">
        {/* The same call link as About & Location's "How a visit works". */}
        <a
          href={CLINIC_PHONE_LINK}
          className={`inline-flex min-h-11 items-center rounded-lg font-bold text-[#00685F] underline underline-offset-4 tabular-nums transition-colors duration-200 hover:text-[#004D45] motion-reduce:transition-none ${focusRingClass}`}
        >
          {CLINIC_PHONE}
        </a>
      </SidebarItem>

      <SidebarItem icon={<Clock className="h-4 w-4" />} label="Hours" last>
        <ClinicHoursText />
      </SidebarItem>
    </div>
  );
}

function SidebarItem({ icon, label, children, last }) {
  return (
    <div className={last ? "flex gap-3" : "mb-5 flex gap-3"}>
      <span className="mt-0.5 text-[#6B7280]">{icon}</span>
      <div>
        <p className="mb-1 font-bold text-[#111827]">{label}</p>
        <p className="text-[17px] leading-relaxed text-[#374151]">{children}</p>
      </div>
    </div>
  );
}
