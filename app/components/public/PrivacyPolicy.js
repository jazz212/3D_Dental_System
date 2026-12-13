import { pageContainerClass, pageIntroClass, pageTitleClass, sideHeadingClass } from "./publicStyles";

const sections = [
  {
    title: "Information We Collect",
    body: [
      "We collect personal information you provide when scheduling appointments, including your name, contact details, date of birth, and medical or dental history. When you request an appointment online we collect the patient's name, email address, mobile number, date of birth, the reason for the visit, and any notes you add. Treatment records are created by our staff during your visits.",
    ],
  },
  {
    title: "How We Use Your Information",
    body: [
      "Your information is used to schedule and manage appointments, deliver and coordinate dental care, and communicate with you about your treatment. We may also use anonymized data to improve our services and patient experience.",
    ],
  },
  {
    title: "Data Storage & Security",
    body: [
      "Patient records are stored securely and access is limited to authorized clinical and administrative staff. We apply appropriate technical and organizational safeguards to protect your information against unauthorized access, alteration, disclosure, or destruction.",
    ],
  },
  {
    title: "Sharing of Information",
    body: [
      "We do not sell your personal information. We may share information with third-party providers who assist in operating our practice — such as dental laboratories, specialist referrals, or the service that sends our appointment emails — only as necessary to provide care, and always under confidentiality obligations.",
    ],
  },
  {
    title: "Maps on Our Website",
    body: [
      "The home page and the About & Location page show a map from Google Maps. When the map loads, your browser connects to Google, which receives your IP address and browser details and may set cookies under Google's own Privacy Policy. Nothing you type into our forms is sent to Google.",
    ],
  },
  {
    title: "Data Privacy Act of 2012",
    body: [
      "We process personal and health information in line with the Data Privacy Act of 2012 (Republic Act No. 10173) and the rules of the National Privacy Commission. Health information is sensitive personal information, so we only collect what we need to arrange and provide your care, and we ask for your consent before you send an appointment request. If you believe your data has been mishandled, you may also file a complaint with the National Privacy Commission.",
    ],
  },
  {
    title: "Patient Rights",
    body: [
      "You may request access to, correction of, or a copy of your personal and health records at any time. You may also withdraw consent for non-essential communications. To exercise these rights, contact our clinic using the details below.",
    ],
  },
  {
    title: "Contact Us",
    body: [
      "If you have questions about this Privacy Policy or how your information is handled, or to use any of your rights above, call ToothPeak Dental Clinic during clinic hours or visit us at the clinic. Details are on our Contact Support page.",
    ],
  },
];

export default function PrivacyPolicy() {
  return (
    // The same container and title as the booking page, so every restyled
    // public page starts in the same place (DESIGN.md). Left-aligned like
    // the others, and the text kept to a readable line length.
    <div className={pageContainerClass}>
      <h1 className={pageTitleClass}>Privacy Policy</h1>
      <p className={pageIntroClass}>
        How ToothPeak Dental Clinic collects, uses, and protects your personal and health information.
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
