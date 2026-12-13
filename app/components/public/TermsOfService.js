import { pageContainerClass, pageIntroClass, pageTitleClass, sideHeadingClass } from "./publicStyles";

const sections = [
  {
    title: "Acceptance of Terms",
    body: [
      "By accessing this website or booking an appointment with ToothPeak Dental Clinic, you agree to be bound by these Terms of Service. If you do not agree with any part of these terms, please refrain from using our services.",
    ],
  },
  {
    title: "Appointment Booking Policy",
    body: [
      "Appointments may be requested through our website, by phone, or in person. A requested appointment is not confirmed until you receive confirmation from our staff. Please arrive on time; late arrivals may result in a shortened appointment or rescheduling.",
    ],
  },
  {
    title: "Cancellation Policy",
    body: [
      "We kindly request at least 24 hours' notice if you need to cancel or reschedule an appointment. This allows us to offer the time to other patients. Repeated missed appointments or late cancellations may affect your ability to book future appointments.",
    ],
  },
  {
    title: "Information You Provide",
    body: [
      "If you submit information through our website, please make sure it is accurate. If you book for a child or someone else, you confirm you are allowed to share their details with us. Let us know promptly if any of your details change.",
    ],
  },
  {
    title: "Limitation of Liability",
    body: [
      "Information provided on this website is for general guidance only and does not constitute professional dental advice. All clinical decisions remain with your dentist. To the fullest extent permitted by law, ToothPeak Dental Clinic is not liable for decisions made based on website content without a consultation.",
    ],
  },
  {
    title: "Changes to Terms",
    body: [
      "We may update these Terms of Service from time to time. Any changes will be posted on this page, and continued use of our services after changes are posted constitutes acceptance of the updated terms.",
    ],
  },
];

export default function TermsOfService() {
  return (
    // The same container and title as the booking page, so every restyled
    // public page starts in the same place (DESIGN.md). Left-aligned like
    // the others, and the text kept to a readable line length.
    <div className={pageContainerClass}>
      <h1 className={pageTitleClass}>Terms of Service</h1>
      <p className={pageIntroClass}>
        The terms governing your use of ToothPeak Dental Clinic&apos;s website and services.
      </p>

      <div className="mt-10 max-w-[46rem] space-y-10 lg:mt-12">
        {sections.map(({ title, body }) => (
          <section key={title}>
            <h2 className={sideHeadingClass}>{title}</h2>
            {body.map((paragraph) => (
              <p key={paragraph} className="mt-3 text-[17px] leading-relaxed text-[#374151]">
                {paragraph}
              </p>
            ))}
          </section>
        ))}
      </div>
    </div>
  );
}
