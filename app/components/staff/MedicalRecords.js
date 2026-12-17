"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeft, ChevronDown } from "lucide-react";
import { fetchPatientRecord } from "@/lib/patients";
import { formatStoredAge } from "@/lib/age";
import { dentitionOn } from "@/lib/dentition";
import { fetchPatientAppointments } from "@/lib/appointments";
import { formatTime, getClinicDateString } from "@/lib/appointmentTimes";
import { fetchPatientImages } from "@/lib/patientImages";
import { fetchConsentForPrint, fetchLatestConsent } from "@/lib/patientConsents";
import { fetchDiagnosticTests } from "@/lib/diagnosticTests";
import { buildPatientTimeline } from "@/lib/patientTimeline";
import AddAppointmentPopup from "./AddAppointmentPopup";
import AppointmentDetailsPopup from "./AppointmentDetailsPopup";
import EditAppointmentPopup from "./EditAppointmentPopup";
import EditPatientPopup from "./EditPatientPopup";
import PatientImagingGallery, { ImageLightbox, ImageThumbnail } from "./PatientImagingGallery";
import { PrintableConsent } from "./PatientConsent";
import {
  panelClass,
  primaryButtonClass,
  secondaryButtonClass,
  tableCellClass,
  tableHeaderCellClass,
} from "./staffStyles";
import PhoneLink from "./PhoneLink";

// Started from Zyrel's MedicalRecords design (part-ni-zyrel branch), filled
// from the database. Organised as a visit timeline: each day on it carries
// that day's visits, exam and images, so staff don't match them up by date.

// "coral_pink" -> "Coral pink", for the fixed choices saved by the intake form.
function toReadable(value) {
  if (!value) return null;
  const words = value.replace(/_/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

// Intake yes/no questions are saved as true, false or null (skipped).
function toYesNo(answer) {
  if (answer === true) return "Yes";
  if (answer === false) return "No";
  return null;
}

function formatDate(dateOrTimestamp) {
  if (!dateOrTimestamp) return null;
  // A timestamp is shown as the clinic's calendar day, like the timeline.
  const dateString =
    dateOrTimestamp.length === 10 ? dateOrTimestamp : getClinicDateString(new Date(dateOrTimestamp));
  // A bare "YYYY-MM-DD" is parsed as UTC; "T00:00" keeps it on the right day.
  return new Date(`${dateString}T00:00`).toLocaleDateString("en-PH", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

// savedToExisting: arrived from Add Patient's "Go to existing record".
export default function MedicalRecords({ patientId, savedToExisting = false }) {
  const [record, setRecord] = useState(null);
  // Kept in state: the flag is taken out of the address below (so a refresh
  // or a shared link doesn't repeat it), and the notice stays meanwhile.
  const [showSavedNotice] = useState(savedToExisting);

  useEffect(() => {
    if (savedToExisting) {
      window.history.replaceState(null, "", window.location.pathname);
    }
  }, [savedToExisting]);
  const [loadState, setLoadState] = useState("loading"); // loading | ready | not-found | error
  // Bumped by "Try again" to re-run the load effect.
  const [loadAttempt, setLoadAttempt] = useState(0);

  // `ignore` drops a response that arrives after the page was left.
  useEffect(() => {
    let ignore = false;

    const loadRecord = async () => {
      try {
        const result = await fetchPatientRecord(patientId);
        if (ignore) return;
        setRecord(result);
        setLoadState(result ? "ready" : "not-found");
      } catch {
        if (!ignore) setLoadState("error");
      }
    };

    loadRecord();
    return () => {
      ignore = true;
    };
  }, [patientId, loadAttempt]);

  const retryLoad = () => {
    setLoadState("loading");
    setLoadAttempt((previous) => previous + 1);
  };

  // The save already returns the updated row, so only the patient part is
  // replaced and the rest of the record doesn't load again.
  const handlePatientUpdated = (updatedPatient) => {
    setRecord((previous) => ({ ...previous, patient: updatedPatient }));
  };

  return (
    <div className="bg-white w-full p-4 pt-2 pb-8">
      <Link
        href="/dashboard/patient-records"
        className="inline-flex items-center gap-1 pointer-coarse:min-h-11 rounded text-sm text-gray-600 hover:text-[#00685F] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00685F]"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Patient Records
      </Link>

      {showSavedNotice && loadState === "ready" && (
        <p role="status" className="mt-3 rounded-lg bg-[#F0FDFA] p-3 text-sm text-[#00685F]">
          Details saved to this existing record.
        </p>
      )}

      {loadState === "loading" && (
        <p role="status" className="mt-6 text-gray-600">
          Loading patient record...
        </p>
      )}

      {loadState === "not-found" && (
        <div className="mt-6">
          <h1 className="text-3xl font-bold">Patient not found</h1>
          <p className="mt-2 text-gray-600">
            This link doesn&apos;t match any patient. Go back to Patient Records
            and search for them by name.
          </p>
        </div>
      )}

      {loadState === "error" && (
        <div
          role="alert"
          className="mt-6 flex flex-col items-start gap-3 rounded-lg bg-red-50 p-4 text-red-800"
        >
          <p>
            This patient record couldn&apos;t be loaded. Check your internet
            connection, then try again.
          </p>
          <button
            type="button"
            onClick={retryLoad}
            className={primaryButtonClass}
          >
            Try again
          </button>
        </div>
      )}

      {loadState === "ready" && (
        <PatientRecordView record={record} onPatientUpdated={handlePatientUpdated} />
      )}
    </div>
  );
}

// The 3D chart's teeth are about 16 MB, downloaded on the first visit. Staff
// usually open the chart from this page, so the patient's set (adult or baby)
// starts loading here in the background. It waits for canStart (this page's
// own data goes first) and then for the browser to be idle.
function usePreloadedTeeth(dentition, canStart) {
  useEffect(() => {
    if (!canStart) return;

    // Imported only now, so three.js isn't added to this page's own code. A
    // failed import is ignored: the chart page loads the viewer itself.
    const startPreload = () => {
      import("./ToothModelViewer").then(({ preloadTeeth }) => preloadTeeth(dentition)).catch(() => {});
    };

    // Safari has no requestIdleCallback.
    if (!window.requestIdleCallback) {
      const timeoutId = setTimeout(startPreload, 1000);
      return () => clearTimeout(timeoutId);
    }
    const idleId = window.requestIdleCallback(startPreload);
    return () => window.cancelIdleCallback(idleId);
  }, [dentition, canStart]);
}

/* ---------- The loaded record ---------- */
function PatientRecordView({ record, onPatientUpdated }) {
  const { patient, medicalHistory, examinations } = record;
  const [appointments, setAppointments] = useState([]);
  const [appointmentsState, setAppointmentsState] = useState("loading"); // loading | ready | error
  // Bumped after booking or editing to reload the visits.
  const [visitsRefreshKey, setVisitsRefreshKey] = useState(0);
  // Images are loaded here, not in the gallery, because the timeline also
  // shows them under the day they were taken.
  const [images, setImages] = useState([]);
  const [imagesState, setImagesState] = useState("loading"); // loading | ready | error
  const [imagesRefreshKey, setImagesRefreshKey] = useState(0);
  const [isBooking, setIsBooking] = useState(false);
  const [isEditingDetails, setIsEditingDetails] = useState(false);
  const [activeTab, setActiveTab] = useState("visits"); // visits | details | images
  const [appointmentToView, setAppointmentToView] = useState(null);
  const [appointmentToEdit, setAppointmentToEdit] = useState(null);
  // Saved by the intake form's last two steps. Loaded together: both are
  // shown as look-ups in the side column and a failure only hides them.
  const [intakeExtras, setIntakeExtras] = useState({ consent: null, diagnosticTests: [] });
  const [intakeExtrasState, setIntakeExtrasState] = useState("loading"); // loading | ready | error

  useEffect(() => {
    let ignore = false;
    const loadIntakeExtras = async () => {
      try {
        const [consent, diagnosticTests] = await Promise.all([
          fetchLatestConsent(patient.id),
          fetchDiagnosticTests(patient.id),
        ]);
        if (ignore) return;
        setIntakeExtras({ consent, diagnosticTests });
        setIntakeExtrasState("ready");
      } catch {
        if (!ignore) setIntakeExtrasState("error");
      }
    };
    loadIntakeExtras();
    return () => {
      ignore = true;
    };
  }, [patient.id]);

  useEffect(() => {
    let ignore = false;
    const loadAppointments = async () => {
      try {
        const found = await fetchPatientAppointments(patient.id);
        if (ignore) return;
        setAppointments(found);
        setAppointmentsState("ready");
      } catch {
        if (!ignore) setAppointmentsState("error");
      }
    };
    loadAppointments();
    return () => {
      ignore = true;
    };
  }, [patient.id, visitsRefreshKey]);

  useEffect(() => {
    let ignore = false;
    const loadImages = async () => {
      try {
        const found = await fetchPatientImages(patient.id);
        if (ignore) return;
        setImages(found);
        setImagesState("ready");
      } catch {
        if (!ignore) setImagesState("error");
      }
    };
    loadImages();
    return () => {
      ignore = true;
    };
  }, [patient.id, imagesRefreshKey]);

  const hasPageDataSettled =
    appointmentsState !== "loading" && imagesState !== "loading" && intakeExtrasState !== "loading";
  const dentitionToday = dentitionOn(getClinicDateString(), {
    dateOfBirth: patient.date_of_birth,
    age: patient.age,
  });
  usePreloadedTeeth(dentitionToday, hasPageDataSettled);

  const refreshVisits = () => setVisitsRefreshKey((previous) => previous + 1);
  const refreshImages = () => setImagesRefreshKey((previous) => previous + 1);
  const timeline = buildPatientTimeline(
    appointments,
    examinations,
    images,
    getClinicDateString(),
    intakeExtras.diagnosticTests,
  );
  const tabs = [
    { id: "visits", label: "Visits" },
    { id: "details", label: "Patient details" },
    { id: "images", label: imagesState === "ready" ? `Images (${images.length})` : "Images" },
  ];

  // Reading order follows what the dentist needs first: who this is, what
  // could make treatment unsafe, then the visits. The rest of the record
  // waits behind tabs instead of a long side column: on a phone that column
  // used to stack under the timeline and made the page very long.
  return (
    <>
      <PatientHeader patient={patient} onBook={() => setIsBooking(true)} />

      <div className="mt-6 flex flex-col gap-6">
        <MedicalStatus
          patient={patient}
          medicalHistory={medicalHistory}
          consent={intakeExtras.consent}
          consentState={intakeExtrasState}
        />

        <div>
          <RecordTabs tabs={tabs} activeTab={activeTab} onChange={setActiveTab} />
          <div
            role="tabpanel"
            id={`record-panel-${activeTab}`}
            aria-labelledby={`record-tab-${activeTab}`}
            className="mt-4"
          >
            {activeTab === "visits" && (
              <VisitTimeline
                timeline={timeline}
                appointmentsState={appointmentsState}
                imagesState={imagesState}
                diagnosticTestsState={intakeExtrasState}
                onRetryVisits={refreshVisits}
                onView={setAppointmentToView}
                onEdit={setAppointmentToEdit}
                onImagesChanged={refreshImages}
              />
            )}
            {activeTab === "details" && (
              <div className="flex flex-col gap-4">
                <PersonalDetails patient={patient} onEdit={() => setIsEditingDetails(true)} />
                <DentalHistory medicalHistory={medicalHistory} />
              </div>
            )}
            {activeTab === "images" && (
              <PatientImagingGallery
                patientId={patient.id}
                images={images}
                loadState={imagesState}
                onReload={refreshImages}
              />
            )}
          </div>
        </div>
      </div>

      {isBooking && (
        <AddAppointmentPopup
          onClose={() => setIsBooking(false)}
          onAppointmentAdded={refreshVisits}
          initialPatient={patient}
        />
      )}
      {isEditingDetails && (
        <EditPatientPopup
          patient={patient}
          onClose={() => setIsEditingDetails(false)}
          onSaved={onPatientUpdated}
        />
      )}
      {appointmentToView && (
        <AppointmentDetailsPopup
          appointment={appointmentToView}
          onClose={() => setAppointmentToView(null)}
        />
      )}
      {appointmentToEdit && (
        <EditAppointmentPopup
          appointment={appointmentToEdit}
          onClose={() => setAppointmentToEdit(null)}
          onSave={refreshVisits}
        />
      )}
    </>
  );
}

// Underlined tabs for the record's three parts. Arrow keys move between
// them, as keyboard and screen-reader users expect from tabs; only the
// chosen tab is in the Tab order.
function RecordTabs({ tabs, activeTab, onChange }) {
  const handleKeyDown = (event) => {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    event.preventDefault();
    const currentIndex = tabs.findIndex((tab) => tab.id === activeTab);
    const step = event.key === "ArrowRight" ? 1 : -1;
    const nextTab = tabs[(currentIndex + step + tabs.length) % tabs.length];
    onChange(nextTab.id);
    document.getElementById(`record-tab-${nextTab.id}`)?.focus();
  };

  return (
    <div
      role="tablist"
      aria-label="Patient record"
      onKeyDown={handleKeyDown}
      className="flex gap-2 overflow-x-auto border-b border-gray-200"
    >
      {tabs.map((tab) => {
        const isActive = tab.id === activeTab;
        return (
          <button
            key={tab.id}
            id={`record-tab-${tab.id}`}
            type="button"
            role="tab"
            aria-selected={isActive}
            aria-controls={`record-panel-${tab.id}`}
            tabIndex={isActive ? 0 : -1}
            onClick={() => onChange(tab.id)}
            className={`-mb-px shrink-0 whitespace-nowrap border-b-2 px-3 py-2.5 pointer-coarse:min-h-11 text-sm cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#00685F] ${
              isActive
                ? "border-[#00685F] font-semibold text-[#004D45]"
                : "border-transparent text-gray-600 hover:text-gray-900"
            }`}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}

/* ---------- Page header ---------- */
// A page header rather than a card, like the other staff pages: who this is
// on the left, the actions on the right. No avatar or "Active" badge: the
// name and facts line already say who it is, and only an archived patient
// gets a label, because that changes what staff can do. One filled button,
// for the action that makes something new; the two pages are plain buttons.
// Kept compact so the allergy notice below is still on a phone's first screen.
function PatientHeader({ patient, onBook }) {
  const factsLine = [
    `ID ${patient.patient_id}`,
    toReadable(patient.sex),
    describeAge(patient),
    patient.contact_number,
    `Registered ${formatDate(patient.created_at)}`,
  ].filter(Boolean);
  // secondaryButtonClass styles hover with "enabled:", which only works on
  // buttons, so the links add their own hover.
  const pageLinkClass = `${secondaryButtonClass} shrink-0 text-center text-gray-800 hover:bg-gray-50`;

  return (
    // Side by side only from lg: with the sidebar open, a tablet is too narrow
    // for a long name and the buttons on one row.
    <header className="mt-4 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
      <div className="min-w-0">
        {patient.archived_at && (
          <p className="mb-1 text-sm font-medium text-gray-600">Archived patient</p>
        )}
        <h1 className="text-2xl font-bold text-gray-900 break-words sm:text-3xl">
          {patient.full_name}
        </h1>
        {/* Each fact stays on one line, so a phone number never splits in two. */}
        <p className="mt-1 flex flex-wrap gap-x-2 text-sm text-gray-600 tabular-nums">
          {factsLine.map((fact, index) => (
            <span key={fact} className="whitespace-nowrap">
              {index > 0 && <span aria-hidden="true">· </span>}
              {fact}
            </span>
          ))}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-3 lg:justify-end">
        {/* Both pages stay available for archived patients: their chart,
            past treatment and balances can still be viewed. */}
        <Link href={`/dashboard/patient-records/${patient.id}/3d-chart`} className={pageLinkClass}>
          3D Chart
        </Link>
        <Link
          href={`/dashboard/patient-records/${patient.id}/treatment-records`}
          className={pageLinkClass}
        >
          Treatment Records
        </Link>
        {/* The booking forms' patient list leaves archived patients out, so
            this page doesn't offer booking for them either. */}
        {patient.archived_at ? (
          <p className="max-w-xs text-sm text-gray-600 lg:text-right">
            Archived patients can&apos;t be booked. Restore them in Patient Records
            to book a visit.
          </p>
        ) : (
          <button type="button" onClick={onBook} className={`${primaryButtonClass} shrink-0`}>
            Add Appointment
          </button>
        )}
      </div>
    </header>
  );
}

// "47 years old" or "8 months old", or nothing when neither a birth date nor
// an age was given. The birth date itself is listed under Personal and Contact.
function describeAge(patient) {
  const age = formatStoredAge(patient.date_of_birth, patient.age);
  return age ? `${age} old` : null;
}

/* ---------- Medical status ---------- */
// Allergies lead because the dentist must see them before treating, not
// scroll to find them.
function MedicalStatus({ patient, medicalHistory, consent, consentState }) {
  const rows = medicalHistory
    ? [
        ["Allergies", <AllergyValue key="allergies" medicalHistory={medicalHistory} />],
        ["Medication", medicalHistory.takes_medication ? medicalHistory.medication_details || "Yes (not specified)" : "None reported"],
        ["Conditions", medicalHistory.conditions.length > 0 ? medicalHistory.conditions.join(", ") : "None reported"],
        ["Smoking", describeSmoking(medicalHistory)],
      ]
    : [];

  return (
    // One row of safety facts, allergies first, so the strip stays short
    // enough to leave the visits on the first screen.
    <Panel title="Medical Status">
      {medicalHistory ? (
        <DetailGrid rows={rows} columnsClass="grid-cols-2 lg:grid-cols-4" />
      ) : (
        <p className="text-sm text-amber-900">
          <span className="font-semibold">No medical history on file.</span> Ask about
          allergies and medication before treatment.
        </p>
      )}
      <ConsentLine consent={consent} loadState={consentState} />
    </Panel>
  );
}

// Whether a signed consent is on file. Treatment without one is the
// clinic's risk, so a missing consent is called out, not shown as a dash.
function ConsentLine({ consent, loadState }) {
  if (loadState === "loading") return null;
  if (loadState === "error") {
    return <p className="mt-4 text-sm text-gray-600">Consent status couldn&apos;t be loaded.</p>;
  }
  if (!consent) {
    return (
      <p className="mt-4 text-sm text-amber-900">
        <span className="font-semibold">No signed consent on file.</span> It is the last step of
        the intake form.
      </p>
    );
  }
  const details = [
    `Signed ${formatDate(consent.signed_on)}`,
    consent.witness_name ? `witness ${consent.witness_name}` : null,
    consent.examined_by ? `examined by ${consent.examined_by}` : null,
  ].filter(Boolean);
  return (
    <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
      <p className="text-sm text-gray-700">Consent on file: {details.join(", ")}.</p>
      <PrintConsentButton consentId={consent.id} />
    </div>
  );
}

// Prints the saved consent on the same paper form the intake page prints.
// The signatures are fetched only when staff click: with up to three
// signature images a consent can be about 3 MB, too heavy to load with
// every record page.
function PrintConsentButton({ consentId }) {
  const [isFetching, setIsFetching] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  // The consent in the intake form's shape while its paper copy is on the
  // page, null the rest of the time.
  const [printData, setPrintData] = useState(null);

  useEffect(() => {
    if (!printData) return;
    // Set when staff leave the page before the images finish loading.
    let cancelled = false;

    // The sheet is removed when the print dialog closes, not right after
    // window.print(): some browsers (e.g. iPad Safari) return from print()
    // while the dialog is still open. Once it's gone, Ctrl+P prints the
    // record page as before.
    const removeSheet = () => setPrintData(null);
    window.addEventListener("afterprint", removeSheet);

    // The sheet is hidden on screen, so its signature images may still be
    // loading when it's added; printing then can show blank signatures in the
    // first preview. An image that fails to decode doesn't block the print.
    const printWhenSignaturesLoaded = async () => {
      const signatureImages = document.querySelectorAll(".consent-print-sheet img");
      await Promise.all(
        Array.from(signatureImages).map((image) => image.decode().catch(() => {})),
      );
      if (!cancelled) window.print();
    };
    printWhenSignaturesLoaded();

    return () => {
      cancelled = true;
      window.removeEventListener("afterprint", removeSheet);
    };
  }, [printData]);

  const handlePrintClick = async () => {
    setIsFetching(true);
    setLoadFailed(false);
    try {
      const consentForPrint = await fetchConsentForPrint(consentId);
      setPrintData(consentForPrint);
    } catch {
      setLoadFailed(true);
    } finally {
      setIsFetching(false);
    }
  };

  // Disabled until the print dialog closes, so a second click can't fetch
  // the consent again.
  const isBusy = isFetching || printData !== null;

  return (
    <div>
      <button
        type="button"
        onClick={handlePrintClick}
        disabled={isBusy}
        className={`${secondaryButtonClass} text-sm`}
      >
        {isFetching ? "Loading..." : "Print consent"}
      </button>
      {loadFailed && (
        <p role="alert" className="mt-1 text-sm text-red-600">
          The consent couldn&apos;t be loaded for printing. Check your connection and try again.
        </p>
      )}
      {printData && <PrintableConsent data={printData} nameShown={printData.patientName.trim()} />}
    </div>
  );
}

const DIAGNOSTIC_COLUMNS = [
  ["tooth_number", "Tooth"],
  ["mobility", "Mobility"],
  ["palpation", "Palpation"],
  ["percussion", "Percussion"],
  ["hot_test", "Hot"],
  ["cold_test", "Cold"],
];

// One Diagnostic Tests form, under the day it was recorded: per-tooth
// results, then the dentist's interpretation, diagnosis and plan. It used to
// sit in the narrow side column, where the table was cut off after
// "Percussion"; at the visit list's full width all six columns fit.
function DiagnosticTestDetails({ test }) {
  const results = test.diagnostic_test_results;
  // Numbered on their own lines, as they were typed in the form.
  const numbered = (items) =>
    items.length > 0 ? items.map((item, index) => `${index + 1}. ${item}`).join("\n") : null;

  return (
    <section aria-label="Diagnostic tests">
      <h4 className="mb-3 text-base font-bold text-gray-900">Diagnostic tests</h4>
      {results.length > 0 && (
        <div className="mb-3 overflow-x-auto rounded-lg border border-gray-200">
          <table className="w-full min-w-[28rem] border-collapse text-sm">
            <thead>
              <tr>
                {DIAGNOSTIC_COLUMNS.map(([key, label]) => (
                  <th key={key} scope="col" className={`${tableHeaderCellClass} whitespace-nowrap`}>
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {results.map((row) => (
                <tr key={row.id}>
                  {DIAGNOSTIC_COLUMNS.map(([key]) => (
                    <td key={key} className={`${tableCellClass} whitespace-nowrap`}>
                      {row[key] || "—"}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <FactList
        emptyText="No interpretation, diagnosis or plan was written."
        rows={[
          ["Radiographic interpretation", test.radiographic_interpretation],
          ["Tentative diagnosis", numbered(test.tentative_diagnosis)],
          ["Treatment plan", numbered(test.treatment_plan)],
        ]}
      />
    </section>
  );
}

function describeSmoking(medicalHistory) {
  if (!medicalHistory.smokes) return "No";
  const sticks = medicalHistory.sticks_per_day;
  return sticks ? `Yes, ${sticks} sticks a day` : "Yes";
}

// Allergies are in the same row as the other facts, without a red card
// (the user found it heavy). A known allergy is still set apart in bold red,
// and the "Allergies" label says what it is, so colour is not the only cue.
// Typed details count even when "Yes" wasn't ticked: hiding them would tell the
// dentist there is no allergy. A skipped question isn't a "No" either.
function AllergyValue({ medicalHistory }) {
  if (!medicalHistory.has_allergies && !medicalHistory.allergy_details) {
    return medicalHistory.has_allergies === false ? "None reported" : "Not answered";
  }
  return (
    <span className="font-semibold text-red-700">
      {medicalHistory.allergy_details || "Yes (not specified)"}
    </span>
  );
}

/* ---------- Visit timeline ---------- */
// Older days wait behind a button so years of visits don't bury the page.
const DAYS_SHOWN_AT_FIRST = 6;

// "1 exam", "2 images"
function countLabel(count, singular, plural) {
  return `${count} ${count === 1 ? singular : plural}`;
}

function VisitTimeline({
  timeline,
  appointmentsState,
  imagesState,
  diagnosticTestsState,
  onRetryVisits,
  onView,
  onEdit,
  onImagesChanged,
}) {
  const [showAllDays, setShowAllDays] = useState(false);
  const { upcoming, days } = timeline;
  const visibleDays = showAllDays ? days : days.slice(0, DAYS_SHOWN_AT_FIRST);
  const hiddenDayCount = days.length - visibleDays.length;

  const visitCount = upcoming.length + days.reduce((total, day) => total + day.visits.length, 0);
  const examCount = days.reduce((total, day) => total + day.exams.length, 0);
  const imageCount = days.reduce((total, day) => total + day.images.length, 0);
  // Only count what actually loaded: "0 visits" after a failed load would
  // wrongly say the patient has none.
  const summaryParts = [];
  if (appointmentsState === "loading") summaryParts.push("Loading visits...");
  if (appointmentsState === "ready") summaryParts.push(countLabel(visitCount, "visit", "visits"));
  summaryParts.push(countLabel(examCount, "exam", "exams"));
  if (imagesState === "ready") summaryParts.push(countLabel(imageCount, "image", "images"));
  const summary = summaryParts.join(" · ");
  const isEmpty = appointmentsState === "ready" && upcoming.length === 0 && days.length === 0;

  return (
    // No panel title: the "Visits" tab above already names it.
    <Panel subtitle={summary} isContainer>
      {appointmentsState === "error" && (
        <p role="alert" className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-800">
          Visits couldn&apos;t be loaded, so only{" "}
          {imagesState === "ready" ? "exams and images are" : "exams are"} shown.{" "}
          <button
            type="button"
            onClick={onRetryVisits}
            className="font-medium underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-[#00685F]"
          >
            Try again
          </button>
        </p>
      )}

      {diagnosticTestsState === "error" && (
        <p className="mb-4 text-sm text-gray-600">
          Diagnostic tests couldn&apos;t be loaded, so they are missing from the days below.
        </p>
      )}

      {upcoming.length > 0 && <UpcomingVisits visits={upcoming} onView={onView} onEdit={onEdit} />}

      {isEmpty && (
        <p className="text-sm text-gray-600">
          Nothing here yet. Visits booked for this patient, their exams and
          their images will line up here by day.
        </p>
      )}

      {visibleDays.length > 0 && (
        <ol aria-label="Past and other visits, newest first" className="divide-y divide-gray-200">
          {visibleDays.map((day, index) => (
            <TimelineDay
              key={day.date}
              day={day}
              startsOpen={index === 0}
              onView={onView}
              onEdit={onEdit}
              onImagesChanged={onImagesChanged}
            />
          ))}
        </ol>
      )}

      {days.length > DAYS_SHOWN_AT_FIRST && (
        <button
          type="button"
          onClick={() => setShowAllDays((previous) => !previous)}
          aria-expanded={showAllDays}
          className={`${secondaryButtonClass} mt-5 w-full text-sm`}
        >
          {showAllDays ? "Show fewer days" : `Show ${hiddenDayCount} earlier days`}
        </button>
      )}
    </Panel>
  );
}

// Pinned above the timeline: what's coming is what staff act on next.
function UpcomingVisits({ visits, onView, onEdit }) {
  return (
    <section aria-labelledby="upcoming-visits-heading" className="mb-6 rounded-lg bg-[#F0FDFA] px-4 py-3">
      <h3 id="upcoming-visits-heading" className="text-sm font-medium text-[#004D45]">
        Upcoming
      </h3>
      <ul className="divide-y divide-[#00685F]/15">
        {visits.map((appointment) => (
          <VisitRow
            key={appointment.id}
            appointment={appointment}
            showDate
            onTint
            onView={() => onView(appointment)}
            onEdit={() => onEdit(appointment)}
          />
        ))}
      </ul>
    </section>
  );
}

// One day: the date on the left (above it when the panel is narrow), then
// that day's visits, and its exam, diagnostic tests and images behind a
// button. The newest day starts open, because its exam is what the dentist
// checks before treating; older days stay closed so the list stays short.
function TimelineDay({ day, startsOpen, onView, onEdit, onImagesChanged }) {
  const [isOpen, setIsOpen] = useState(startsOpen);
  const [lightboxIndex, setLightboxIndex] = useState(null);
  const detailsId = `day-${day.date}-details`;
  const hasDetails =
    day.exams.length > 0 || day.diagnosticTests.length > 0 || day.images.length > 0;

  return (
    <li className="grid grid-cols-1 gap-x-6 gap-y-1 py-5 first:pt-0 last:pb-0 @xl:grid-cols-[8rem_minmax(0,1fr)]">
      <h3 className="font-semibold text-gray-900 tabular-nums">{formatDate(day.date)}</h3>

      <div className="min-w-0">
        {day.visits.length > 0 && (
          // The first row's top padding is dropped so it lines up with the date.
          <ul className="divide-y divide-gray-100 [&>li:first-child]:pt-0">
            {day.visits.map((appointment) => (
              <VisitRow
                key={appointment.id}
                appointment={appointment}
                onView={() => onView(appointment)}
                onEdit={() => onEdit(appointment)}
              />
            ))}
          </ul>
        )}
        {day.visits.length === 0 && (
          <p className="text-sm text-gray-600">{describeRecordsOnly(day)}</p>
        )}

        {hasDetails && (
          <>
            <DisclosureButton
              isOpen={isOpen}
              onToggle={() => setIsOpen((previous) => !previous)}
              controls={detailsId}
            >
              {isOpen ? "Hide" : "Show"} {describeAttachments(day)}
            </DisclosureButton>

            {isOpen && (
              <div
                id={detailsId}
                className="mt-3 flex flex-col gap-6 rounded-lg border border-gray-200 p-4 transition-opacity duration-200 ease-smooth starting:opacity-0 motion-reduce:transition-none"
              >
                {day.exams.map((exam) => (
                  <ExamDetails key={exam.id} exam={exam} />
                ))}
                {day.diagnosticTests.map((test) => (
                  <DiagnosticTestDetails key={test.id} test={test} />
                ))}
                {day.images.length > 0 && (
                  <section aria-label="Images">
                    <h4 className="mb-3 text-base font-bold text-gray-900">Images</h4>
                    <ul className="grid grid-cols-[repeat(auto-fill,minmax(120px,1fr))] gap-3">
                      {day.images.map((image, index) => (
                        <li key={image.id}>
                          <ImageThumbnail image={image} onOpen={() => setLightboxIndex(index)} />
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {lightboxIndex !== null && day.images[lightboxIndex] && (
        <ImageLightbox
          images={day.images}
          index={lightboxIndex}
          onChangeIndex={setLightboxIndex}
          onClose={() => setLightboxIndex(null)}
          onDeleted={() => {
            setLightboxIndex(null);
            onImagesChanged();
          }}
        />
      )}
    </li>
  );
}

// ["exam"] -> "exam"; ["exam", "2 images"] -> "exam and 2 images";
// three or more -> "exam, diagnostic tests and 2 images"
function joinWithAnd(parts) {
  if (parts.length <= 2) return parts.join(" and ");
  return `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

// What a day holds besides its visits: "exam", "diagnostic tests", "2 images"
function listAttachments(day) {
  const parts = [];
  if (day.exams.length > 0) parts.push(day.exams.length === 1 ? "exam" : `${day.exams.length} exams`);
  if (day.diagnosticTests.length > 0) parts.push("diagnostic tests");
  if (day.images.length > 0) parts.push(countLabel(day.images.length, "image", "images"));
  return parts;
}

// For the "Show ..." button: "exam and 2 images"
function describeAttachments(day) {
  return joinWithAnd(listAttachments(day));
}

// For a day with records but no booked visit, e.g. an exam done at intake:
// "Exam and diagnostic tests recorded"
function describeRecordsOnly(day) {
  const sentence = `${describeAttachments(day)} recorded`;
  return sentence.charAt(0).toUpperCase() + sentence.slice(1);
}

// Plain-word View and Edit buttons instead of eye and pencil icons: the words
// are clearer, and the row has room for them.
const rowTextButtonClass =
  "pointer-coarse:min-h-11 rounded px-2 py-1 text-sm font-medium text-[#00685F] cursor-pointer hover:bg-[#F0FDFA] hover:text-[#004D45] focus-visible:outline-2 focus-visible:outline-[#00685F]";

function VisitRow({ appointment, showDate = false, onTint = false, onView, onEdit }) {
  const description = `${appointment.service} on ${formatDate(appointment.appointment_date)}`;
  const when = showDate
    ? `${formatDate(appointment.appointment_date)} · ${formatTime(appointment.start_time)}`
    : formatTime(appointment.start_time);

  return (
    // Goes side by side only when the panel itself is wide enough (@xl, a
    // container query), not when the screen is: with the sidebar open, a
    // tablet's panel is too narrow and the service name got crushed.
    <li className="flex flex-col gap-2 py-3 @xl:flex-row @xl:items-center @xl:gap-4">
      <p className={`text-sm text-gray-600 tabular-nums @xl:shrink-0 ${showDate ? "@xl:w-44" : "@xl:w-20"}`}>
        {when}
      </p>
      <div className="min-w-0 flex-1 @xl:min-w-40">
        <p className="font-medium text-gray-900 break-words">{appointment.service}</p>
        {appointment.notes && (
          <p className="text-sm text-gray-600 break-words">{appointment.notes}</p>
        )}
      </div>
      <div className="flex items-center justify-between gap-2 @xl:justify-end">
        <StatusPill status={appointment.status} onTint={onTint} />
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onView}
            aria-label={`View ${description}`}
            className={rowTextButtonClass}
          >
            View
          </button>
          <button
            type="button"
            onClick={onEdit}
            aria-label={`Edit ${description}`}
            className={rowTextButtonClass}
          >
            Edit
          </button>
        </div>
      </div>
    </li>
  );
}

// Same labels and colours as the Dashboard's appointment table, so a status
// reads the same everywhere. The word is always shown, so colour is never
// the only cue.
const STATUS_LABELS = {
  requested: "Requested",
  confirmed: "Confirmed",
  completed: "Completed",
  cancelled: "Cancelled",
  no_show: "No Show",
};

const STATUS_PILL_STYLES = {
  requested: "bg-amber-50 text-amber-800",
  confirmed: "bg-[#F0FDFA] text-[#004D45]",
  completed: "bg-gray-100 text-gray-700",
  cancelled: "bg-red-50 text-red-700",
  no_show: "bg-orange-50 text-orange-800",
};

// onTint: the pill sits on the mint Upcoming block, where the mint
// "Confirmed" pill would vanish and read as link text, so it gets a white fill.
function StatusPill({ status, onTint = false }) {
  return (
    <span
      className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-sm font-medium ${
        STATUS_PILL_STYLES[status] || "bg-gray-100 text-gray-700"
      } ${onTint ? "bg-white!" : ""}`}
    >
      {STATUS_LABELS[status] || status}
    </span>
  );
}

/* ---------- Dental history (intake form) ---------- */
// Shown in full: it has its own tab now, so there is room for every answer
// without hiding them behind a button.
function DentalHistory({ medicalHistory }) {
  if (!medicalHistory) {
    return (
      <Panel title="Dental History">
        <p className="text-sm text-gray-600">No intake form has been completed yet.</p>
      </Panel>
    );
  }

  return (
    <Panel title="Dental History" subtitle={`Intake form, ${formatDate(medicalHistory.created_at)}`}>
      <DetailGrid
        rows={[
          ["Reason for visit", medicalHistory.chief_complaint],
          ["Present illness", medicalHistory.present_illness],
          ["Gums bleed", toYesNo(medicalHistory.gums_bleed)],
          [
            "Previous cleaning",
            withWhen(toYesNo(medicalHistory.had_prophylaxis), medicalHistory.prophylaxis_when),
          ],
          [
            "Previous extraction",
            withWhen(toYesNo(medicalHistory.had_extraction), medicalHistory.extraction_when),
          ],
          ["Denture", toReadable(medicalHistory.denture_type)],
        ]}
      />
    </Panel>
  );
}

// The small green "Show ... / Hide ..." toggle used by the visit days.
function DisclosureButton({ isOpen, onToggle, controls, children }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={isOpen}
      aria-controls={controls}
      className="mt-2 inline-flex items-center gap-1 pointer-coarse:min-h-11 rounded text-sm font-medium text-[#00685F] hover:text-[#004D45] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00685F]"
    >
      <ChevronDown
        aria-hidden="true"
        className={`h-4 w-4 transition-transform duration-200 ease-smooth motion-reduce:transition-none ${isOpen ? "rotate-180" : ""}`}
      />
      {children}
    </button>
  );
}

// "Yes" + "last year" -> "Yes, last year"
function withWhen(answer, when) {
  if (answer === "Yes" && when) return `Yes, ${when}`;
  return answer;
}

/* ---------- Examinations ---------- */
const EXAM_AREAS = [
  { label: "Head", key: "head" },
  { label: "Eyes", key: "eyes" },
  { label: "TMJ", key: "tmj" },
  { label: "Lips", key: "lips" },
  { label: "Palate", key: "palate" },
  { label: "Tongue", key: "tongue" },
  { label: "Floor of mouth", key: "mouth_floor" },
];

// The form saves an unticked "Normal" box as false, which could mean
// "abnormal" or "not checked", so the page says exactly what was saved.
function describeExamArea(exam, areaKey) {
  const notes = exam[`${areaKey}_notes`];
  if (exam[`${areaKey}_normal`]) return notes ? `Normal. ${notes}` : "Normal";
  return notes || "Not marked normal";
}

// "Bright red" -> "colour bright red"; nothing when the answer is blank.
function labelled(label, value) {
  return value ? `${label} ${value.toLowerCase()}` : null;
}

// Joins the parts that were recorded, or null when none were.
function joinRecorded(parts) {
  const recorded = parts.filter(Boolean);
  return recorded.length > 0 ? recorded.join(" · ") : null;
}

// One exam as short lines a dentist can scan, instead of 22 boxes:
// - blank answers are left out (they were not recorded), not shown as dashes;
// - the areas ticked Normal with no note share one "Normal" line, so an area
//   that needs attention stands on its own line.
// Which answers count as normal is the form's own Normal tick, never guessed.
function ExamDetails({ exam }) {
  const plainNormalAreas = EXAM_AREAS.filter(
    (area) => exam[`${area.key}_normal`] && !exam[`${area.key}_notes`],
  );
  const otherAreaRows = EXAM_AREAS.filter((area) => !plainNormalAreas.includes(area)).map(
    (area) => [area.label, describeExamArea(exam, area.key)],
  );
  const hygiene = [toReadable(exam.oral_hygiene), toReadable(exam.hygiene_severity)]
    .filter(Boolean)
    .join(", ");

  return (
    <section aria-label="Exam">
      <h4 className="mb-3 text-base font-bold text-gray-900">Exam</h4>
      <FactList
        emptyText="Nothing was recorded in this exam."
        rows={[
          [
            "Vital signs",
            joinRecorded([
              exam.blood_pressure && `BP ${exam.blood_pressure} mmHg`,
              exam.pulse_rate && `pulse ${exam.pulse_rate}/min`,
              exam.respiratory_rate && `respiration ${exam.respiratory_rate}/min`,
              exam.temperature && `temperature ${exam.temperature} °C`,
            ]),
          ],
          ["Normal", plainNormalAreas.map((area) => area.label).join(", ") || null],
          ...otherAreaRows,
          [
            "Gums",
            joinRecorded([
              labelled("gingiva", toReadable(exam.gingiva)),
              labelled("colour", toReadable(exam.gingiva_color)),
              labelled("consistency", toReadable(exam.gingiva_consistency)),
            ]),
          ],
          ["Oral hygiene", hygiene || null],
          [
            "Deposits",
            joinRecorded([
              labelled("soft", toReadable(exam.soft_deposits)),
              labelled("hard", toReadable(exam.hard_deposits)),
            ]),
          ],
          [
            "Occlusion",
            joinRecorded([
              exam.molar_relationship && `molar ${exam.molar_relationship}`,
              exam.canine_relationship && `canine ${exam.canine_relationship}`,
              exam.occlusion_classification,
            ]),
          ],
        ]}
      />
    </section>
  );
}

/* ---------- Personal details ---------- */
// In the narrow side column an email may not fit on one line. <wbr> offers a
// line break just before the "@", so it splits as "maria.santos / @example.com"
// instead of mid-word.
function formatEmailForWrapping(email) {
  if (!email || !email.includes("@")) return email;
  const atIndex = email.indexOf("@");
  return (
    <>
      {email.slice(0, atIndex)}
      <wbr />
      {email.slice(atIndex)}
    </>
  );
}

function PersonalDetails({ patient, onEdit }) {
  // An archived patient must be restored before their details can change.
  const editButton = patient.archived_at ? null : (
    <button
      type="button"
      onClick={onEdit}
      aria-label="Edit patient details"
      className={`${secondaryButtonClass} shrink-0 text-sm`}
    >
      Edit
    </button>
  );

  return (
    <Panel title="Personal and Contact" action={editButton}>
      <DetailGrid
        rows={[
          ["Mobile / phone", <PhoneLink key="phone" number={patient.contact_number} />],
          ["Email", formatEmailForWrapping(patient.email)],
          ["Address", patient.address],
          ["Birth date", formatDate(patient.date_of_birth)],
          ["Civil status", toReadable(patient.civil_status)],
          ["Occupation", patient.occupation],
          ["Nationality", patient.nationality],
          ["Religion", patient.religion],
        ]}
      />
    </Panel>
  );
}

/* ---------- Shared building blocks ---------- */
// A flat staff panel (DESIGN.md: 1px border, 8px corners, 20px padding, no
// shadow). Headings carry no icon: the words are enough, and an icon on every
// heading is decoration. isContainer lets children size to the panel (@xl).
// title is optional, for a panel a tab already names. action is an optional
// button on the right of the heading.
function Panel({ title, subtitle, action = null, isContainer = false, children }) {
  const heading = (
    <>
      {title && <h2 className="text-lg font-bold text-gray-900">{title}</h2>}
      {subtitle && <p className="mt-0.5 text-sm text-gray-600">{subtitle}</p>}
    </>
  );

  return (
    <section className={`${panelClass} p-5 ${isContainer ? "@container" : ""}`}>
      {action ? (
        <div className="mb-4 flex items-center justify-between gap-4">
          <div className="min-w-0">{heading}</div>
          {action}
        </div>
      ) : (
        <div className="mb-4">{heading}</div>
      )}
      {children}
    </section>
  );
}

// rows: [[label, value], ...] shown as label-above-value pairs. On wider
// screens they flow into 2-3 columns so short answers don't leave most of
// the panel empty. An empty value shows a dash so a blank answer is visibly
// blank rather than a missing line. columnsClass overrides the columns, e.g.
// four across for Medical Status's four facts.
function DetailGrid({ rows, singleColumn = false, columnsClass = null }) {
  // Two columns even on phones: most answers are a word or two ("Normal",
  // "Class I"), and one column made the exam a very long scroll.
  const defaultColumns = singleColumn ? "grid-cols-1" : "grid-cols-2 xl:grid-cols-3";
  const columns = columnsClass || defaultColumns;
  return (
    <dl className={`grid ${columns} gap-x-6 gap-y-4`}>
      {rows.map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className="text-sm font-semibold text-gray-800">{label}</dt>
          <dd className="mt-0.5 whitespace-pre-line text-gray-900 [overflow-wrap:anywhere]">
            {value === null || value === undefined || value === "" ? "—" : value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

// rows: [[label, value], ...] as one line each, the label in a fixed column
// on the left (above the value on a phone), so a day's exam reads top to
// bottom like a list. Unlike DetailGrid, blank answers are left out.
function FactList({ rows, emptyText }) {
  const recordedRows = rows.filter(([, value]) => value !== null && value !== undefined && value !== "");
  if (recordedRows.length === 0) {
    return <p className="text-sm text-gray-600">{emptyText}</p>;
  }
  return (
    <dl className="flex flex-col gap-2">
      {recordedRows.map(([label, value]) => (
        <div key={label} className="grid grid-cols-1 gap-x-4 sm:grid-cols-[13rem_minmax(0,1fr)]">
          <dt className="text-sm font-semibold text-gray-800">{label}</dt>
          <dd className="whitespace-pre-line text-gray-900 [overflow-wrap:anywhere]">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
