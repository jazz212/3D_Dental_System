"use client";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Eraser, Printer } from "lucide-react";
import DentistSelect from "./DentistSelect";
import {
  fieldClass,
  labelClass,
  panelClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "@/app/components/staff/staffStyles";

const CLINIC_NAME = "ToothPeak Dental Clinic";

const INK_COLOR = "#1F2937";

// Today as YYYY-MM-DD in local time, which is what <input type="date"> wants.
const todayISO = () => {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

// "2026-11-05" -> "November 5, 2026" for the printed form. Built from the
// parts so the date is not shifted a day by time zones.
const formatDate = (iso) => {
  if (!iso) return "";
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
};

// Signatures are the drawn image as a PNG data URL ("" = unsigned).
// needsGuardian: a minor, or a patient who cannot sign for themselves, gets a
// parent/guardian signature as well.
// Exported so the intake page can hold the state and pre-fill the name.
export const createEmptyConsent = (patientName = "") => ({
  patientName,
  patientSignature: "",
  patientDate: todayISO(),
  needsGuardian: false,
  guardianName: "",
  guardianRelationship: "",
  guardianSignature: "",
  guardianDate: todayISO(),
  witnessName: "",
  witnessSignature: "",
  examinedBy: "",
  examinedDate: todayISO(),
});

/* ---------- Drawing surface: stylus, finger or mouse ---------- */
function SignaturePad({
  id,
  value,
  onChange,
  printedName,
  hasError,
  describedBy,
  signerLabel = "Patient's signature",
}) {
  const canvasRef = useRef(null);
  const activePointer = useRef(null);
  const lastPoint = useRef(null);
  const sizeRef = useRef({ width: 0, height: 0 });
  // The image currently on the canvas. Lets a value coming back in from the
  // parent skip a repaint over the strokes that made it, and lets a resize
  // repaint without reading props from a stale closure.
  const exported = useRef(value);

  // Clears the canvas and, if there is a saved signature, draws it back in.
  const repaint = (dataUrl) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const { width, height } = sizeRef.current;
    ctx.clearRect(0, 0, width, height);
    if (!dataUrl) return;
    const img = new Image();
    img.onload = () => {
      // Scaled to fit, so a signature drawn on a wider screen still shows whole.
      const scale = Math.min(width / img.width, height / img.height);
      ctx.drawImage(img, 0, 0, img.width * scale, img.height * scale);
    };
    img.src = dataUrl;
  };

  // Match the canvas pixels to its on-screen size (and the screen's pixel
  // density) so strokes stay sharp. Resizing wipes a canvas, so repaint after.
  useEffect(() => {
    const canvas = canvasRef.current;
    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width === sizeRef.current.width && rect.height === sizeRef.current.height) return;
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      canvas.getContext("2d").setTransform(dpr, 0, 0, dpr, 0, 0);
      sizeRef.current = { width: rect.width, height: rect.height };
      repaint(exported.current);
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);

  // A new value from outside (Clear, Discard changes) replaces what is drawn.
  useEffect(() => {
    if (value === exported.current) return;
    exported.current = value;
    repaint(value);
  }, [value]);

  const pointFrom = (e) => {
    const rect = canvasRef.current.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  // Pens report pressure, so a stylus gets thicker lines when pressed harder.
  // Mice and most fingers report a flat 0.5, which lands on a steady 2.5px.
  const lineWidthFor = (e) => (e.pointerType === "pen" ? 1 + e.pressure * 3 : 2.5);

  const strokeTo = (e) => {
    const ctx = canvasRef.current.getContext("2d");
    const p = pointFrom(e);
    ctx.strokeStyle = INK_COLOR;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = lineWidthFor(e);
    ctx.beginPath();
    ctx.moveTo(lastPoint.current.x, lastPoint.current.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    lastPoint.current = p;
  };

  const handlePointerDown = (e) => {
    // One stroke at a time: a resting palm or second finger is ignored.
    if (activePointer.current !== null) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.preventDefault();
    canvasRef.current.setPointerCapture(e.pointerId);
    activePointer.current = e.pointerId;
    lastPoint.current = pointFrom(e);
    // A tap with no movement still leaves a dot.
    const ctx = canvasRef.current.getContext("2d");
    ctx.fillStyle = INK_COLOR;
    ctx.beginPath();
    ctx.arc(lastPoint.current.x, lastPoint.current.y, lineWidthFor(e) / 2, 0, Math.PI * 2);
    ctx.fill();
  };

  const handlePointerMove = (e) => {
    if (e.pointerId !== activePointer.current) return;
    // Coalesced events are the in-between samples the browser batched up;
    // using them keeps fast stylus strokes smooth instead of jagged.
    const events = e.nativeEvent.getCoalescedEvents?.() ?? [];
    (events.length ? events : [e]).forEach(strokeTo);
  };

  const handlePointerEnd = (e) => {
    if (e.pointerId !== activePointer.current) return;
    activePointer.current = null;
    lastPoint.current = null;
    const dataUrl = canvasRef.current.toDataURL("image/png");
    exported.current = dataUrl;
    onChange(dataUrl);
  };

  return (
    <div
      className={`relative h-44 rounded-lg border bg-[#F0FDFA] ${
        hasError ? "border-red-500" : "border-gray-300"
      }`}
    >
      {!value && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-1/3 text-center text-sm text-gray-400 select-none"
        >
          Sign here
        </span>
      )}
      {/* Signature over printed name: the signing line with the name under it,
          as on the paper form. Drawn in the page, not into the saved image. */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-8 bottom-4 select-none">
        <div className="border-b border-gray-400" />
        <p className={`mt-1 truncate text-center text-sm ${printedName ? "font-medium text-gray-800" : "text-gray-400"}`}>
          {printedName || "Printed name"}
        </p>
      </div>
      {/* touch-none stops a finger or stylus from scrolling the page while signing */}
      <canvas
        id={id}
        ref={canvasRef}
        role="img"
        aria-label={`${signerLabel} drawing area. ${value ? "Signed." : "Not signed yet."}`}
        aria-describedby={describedBy}
        className="absolute inset-0 h-full w-full cursor-crosshair touch-none rounded-lg"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
      />
    </div>
  );
}

/* ---------- Labelled text or date field with its error line ---------- */
function Field({ id, label, error, className = "", ...inputProps }) {
  const errorId = `${id}-error`;
  return (
    <div className={className}>
      <label htmlFor={id} className={labelClass}>
        {label}
      </label>
      <input
        id={id}
        className={`${fieldClass(Boolean(error))} mt-1`}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? errorId : undefined}
        {...inputProps}
      />
      {error && (
        <p id={errorId} className="mt-1 text-sm text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}

/* ---------- The paper form's wording, shared by the page and the printout ---------- */
function ConsentStatement({ nameShown }) {
  return (
    <>
      <p>
        I,{" "}
        <span className="inline-block min-w-48 border-b border-gray-400 px-1 text-center font-semibold">
          {nameShown || " "}
        </span>
        , certify that the information that I have stated is true and
        correct to the best of my knowledge.
      </p>
      <p>
        I also consent to any dental procedure that will be rendered to me
        by any dentist of {CLINIC_NAME}. I understand the procedures,
        including the risks as the dentists explained to me. I also
        understand that no warranty or guarantee of success can be given
        and therefore, my attending dentist will not be liable to whatever
        may happen to me before, during and after any dental procedure that
        I will undertake.
      </p>
      <p>
        Furthermore, I hereby consent {CLINIC_NAME} to use my data for
        referrals to specialists. Also, I hereby allow/authorize{" "}
        {CLINIC_NAME} to use, collect and process information for
        legitimate purposes, specifically for consultation and allow
        authorized personnel to process the information, store and save in
        sufficiently secured and protected database, and even destroy the
        same in accordance with the law, rules and regulations.
      </p>
    </>
  );
}

/* ---------- Signature pad with its label, Clear button and error line ---------- */
function SignatureField({ id, label, signerLabel, value, printedName, error, onChange }) {
  const errorId = `${id}-error`;
  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className={labelClass}>
          {label}
        </label>
        <button
          type="button"
          onClick={() => onChange("")}
          disabled={!value}
          className={`${secondaryButtonClass} flex items-center gap-2 text-sm`}
        >
          <Eraser aria-hidden="true" className="w-4 h-4" />
          Clear
        </button>
      </div>
      <div className="mt-2">
        <SignaturePad
          id={id}
          value={value}
          printedName={printedName}
          signerLabel={signerLabel}
          hasError={Boolean(error)}
          describedBy={error ? errorId : undefined}
          onChange={onChange}
        />
      </div>
      {error && (
        <p id={errorId} className="mt-1 text-sm text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}

/* ---------- One signature line on the printout ---------- */
function PrintSignature({ signature, name, caption, extra }) {
  return (
    <div className="break-inside-avoid">
      <div className="flex h-20 items-end justify-center">
        {signature && (
          // eslint-disable-next-line @next/next/no-img-element -- a data URL, nothing to optimise
          <img src={signature} alt="" className="max-h-20 max-w-full object-contain" />
        )}
      </div>
      <div className="border-b border-black" />
      <p className="mt-1 text-center font-medium">{name || " "}</p>
      <p className="text-center text-xs text-gray-600">{caption}</p>
      {extra && <p className="mt-1 text-center text-xs">{extra}</p>}
    </div>
  );
}

/* ---------- Paper copy of the form, shown only when printing ----------
   Rendered straight into <body>: the dashboard layout scrolls inside a
   fixed-height box, which would otherwise cut the printout to one page. */
export function PrintableConsent({ data, nameShown }) {
  // document.body only exists in the browser: false on the server, true after.
  const inBrowser = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  );
  if (!inBrowser) return null;

  return createPortal(
    <div className="consent-print-sheet hidden print:block bg-white p-8 text-sm leading-relaxed text-black">
      {/* While printing, hide the rest of the app and leave only this sheet. */}
      <style>{`@media print { body > :not(.consent-print-sheet) { display: none !important; } }`}</style>
      <h1 className="text-center text-xl font-bold">{CLINIC_NAME}</h1>
      <h2 className="mt-1 text-center text-lg font-semibold">Patient Consent</h2>

      <div className="mt-6 flex flex-col gap-3 text-justify">
        <ConsentStatement nameShown={nameShown} />
      </div>

      <div className="mt-10 grid grid-cols-2 gap-x-12 gap-y-8">
        <PrintSignature
          signature={data.patientSignature}
          name={nameShown}
          caption="Patient's signature over printed name"
          extra={`Date: ${formatDate(data.patientDate)}`}
        />
        {data.needsGuardian && (
          <PrintSignature
            signature={data.guardianSignature}
            name={data.guardianName.trim()}
            caption={`Parent/guardian's signature over printed name${
              data.guardianRelationship.trim() ? ` (${data.guardianRelationship.trim()})` : ""
            }`}
            extra={`Date: ${formatDate(data.guardianDate)}`}
          />
        )}
        <PrintSignature
          signature={data.witnessSignature}
          name={data.witnessName.trim()}
          caption="Witness's signature over printed name"
        />
        <PrintSignature
          name={data.examinedBy.trim()}
          caption="Examined by"
          extra={`Date: ${formatDate(data.examinedDate)}`}
        />
      </div>
    </div>,
    document.body
  );
}

// saving disables the Save button while the parent writes to the database.
export default function PatientConsent({ value, onChange, onSave, onDiscard, saving = false }) {
  const [internal, setInternal] = useState(() => createEmptyConsent());
  const [errors, setErrors] = useState({});

  const data = value ?? internal;
  const update = (next) => (onChange ? onChange(next) : setInternal(next));
  const setField = (key, val) => update({ ...data, [key]: val });

  const handleSave = () => {
    const nextErrors = {};
    if (!data.patientName.trim()) nextErrors.patientName = "Enter the patient's full name.";
    // When a parent/guardian signs for the patient (e.g. a young child), the
    // patient's own signature becomes optional.
    if (!data.patientSignature && !data.needsGuardian) nextErrors.patientSignature = "The patient needs to sign.";
    if (!data.patientDate) nextErrors.patientDate = "Enter the date the patient signed.";
    if (data.needsGuardian) {
      if (!data.guardianName.trim()) nextErrors.guardianName = "Enter the parent/guardian's full name.";
      if (!data.guardianSignature) nextErrors.guardianSignature = "The parent/guardian needs to sign.";
      if (!data.guardianDate) nextErrors.guardianDate = "Enter the date the parent/guardian signed.";
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;
    onSave?.(data);
  };

  const handleDiscard = () => {
    setErrors({});
    if (onDiscard) onDiscard();
    else setInternal(createEmptyConsent());
  };

  const nameShown = data.patientName.trim();

  return (
    <div className="bg-white w-full p-4 pt-2 pb-6">
      <div>
        <h1 className="text-3xl sm:text-4xl font-bold">Patient Consent</h1>
        <p className="text-gray-500">
          Have the patient read the statement below and sign it.
        </p>
      </div>

      <div className="flex flex-col gap-4 mt-4">
        <section className={`${panelClass} p-5`}>
          <h2 className="font-bold text-lg">Consent statement</h2>

          <Field
            id="consent-patient-name"
            label="Patient's full name"
            className="mt-4 max-w-md"
            type="text"
            value={data.patientName}
            placeholder="Juan Dela Cruz"
            maxLength={120}
            error={errors.patientName}
            onChange={(e) => setField("patientName", e.target.value)}
          />

          {/* The paper form's wording, split at its natural breaks and
              justified like the printed page. */}
          <div className="mt-4 flex flex-col gap-3 rounded-lg border border-gray-200 bg-gray-50 p-5 leading-relaxed text-gray-800 sm:text-justify">
            <ConsentStatement nameShown={nameShown} />
          </div>
        </section>

        <section className={`${panelClass} p-5`}>
          <h2 className="font-bold text-lg">Signature</h2>

          <div className="grid grid-cols-1 gap-6 mt-4 lg:grid-cols-2">
            <div>
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="consent-patient-signature" className={labelClass}>
                  Patient&apos;s signature over printed name
                </label>
                <button
                  type="button"
                  onClick={() => setField("patientSignature", "")}
                  disabled={!data.patientSignature}
                  className={`${secondaryButtonClass} flex items-center gap-2 text-sm`}
                >
                  <Eraser aria-hidden="true" className="w-4 h-4" />
                  Clear
                </button>
              </div>
              <div className="mt-2">
                <SignaturePad
                  id="consent-patient-signature"
                  value={data.patientSignature}
                  printedName={nameShown}
                  hasError={Boolean(errors.patientSignature)}
                  describedBy={errors.patientSignature ? "consent-patient-signature-error" : undefined}
                  onChange={(sig) => setField("patientSignature", sig)}
                />
              </div>
              {errors.patientSignature && (
                <p id="consent-patient-signature-error" className="mt-1 text-sm text-red-600">
                  {errors.patientSignature}
                </p>
              )}
            </div>

            <div className="flex flex-col gap-4 lg:pt-9">
              <Field
                id="consent-patient-date"
                label="Date"
                type="date"
                value={data.patientDate}
                error={errors.patientDate}
                onChange={(e) => setField("patientDate", e.target.value)}
              />
              <Field
                id="consent-witness"
                label="Witness"
                type="text"
                value={data.witnessName}
                placeholder="Full name"
                maxLength={120}
                onChange={(e) => setField("witnessName", e.target.value)}
              />
            </div>
          </div>

          {/* Parent/guardian: for minors, or patients who cannot sign for themselves */}
          <div className="mt-6 border-t border-gray-200 pt-6">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                className="h-4 w-4 accent-[#00685F]"
                checked={data.needsGuardian}
                onChange={(e) => setField("needsGuardian", e.target.checked)}
              />
              <span className={labelClass}>
                Needs a parent/guardian signature (minor, or patient cannot sign)
              </span>
            </label>

            {data.needsGuardian && (
              <div className="grid grid-cols-1 gap-6 mt-4 lg:grid-cols-2">
                <SignatureField
                  id="consent-guardian-signature"
                  label="Parent/guardian's signature over printed name"
                  signerLabel="Parent/guardian's signature"
                  value={data.guardianSignature}
                  printedName={data.guardianName.trim()}
                  error={errors.guardianSignature}
                  onChange={(sig) => setField("guardianSignature", sig)}
                />
                <div className="flex flex-col gap-4 lg:pt-9">
                  <Field
                    id="consent-guardian-name"
                    label="Parent/guardian's full name"
                    type="text"
                    value={data.guardianName}
                    placeholder="Full name"
                    maxLength={120}
                    error={errors.guardianName}
                    onChange={(e) => setField("guardianName", e.target.value)}
                  />
                  <Field
                    id="consent-guardian-relationship"
                    label="Relationship to patient"
                    type="text"
                    value={data.guardianRelationship}
                    placeholder="Mother, Father, Legal guardian…"
                    maxLength={60}
                    onChange={(e) => setField("guardianRelationship", e.target.value)}
                  />
                  <Field
                    id="consent-guardian-date"
                    label="Date"
                    type="date"
                    value={data.guardianDate}
                    error={errors.guardianDate}
                    onChange={(e) => setField("guardianDate", e.target.value)}
                  />
                </div>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-6 mt-6 border-t border-gray-200 pt-6 lg:grid-cols-2">
            <SignatureField
              id="consent-witness-signature"
              label="Witness's signature over printed name"
              signerLabel="Witness's signature"
              value={data.witnessSignature}
              printedName={data.witnessName.trim()}
              onChange={(sig) => setField("witnessSignature", sig)}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 mt-6 border-t border-gray-200 pt-6 sm:grid-cols-2 lg:gap-6">
            <div>
              <label htmlFor="consent-examined-by" className={labelClass}>
                Examined by
              </label>
              <DentistSelect
                id="consent-examined-by"
                value={data.examinedBy}
                onChange={(e) => setField("examinedBy", e.target.value)}
                className="mt-1"
              />
            </div>
            <Field
              id="consent-examined-date"
              label="Date"
              type="date"
              value={data.examinedDate}
              onChange={(e) => setField("examinedDate", e.target.value)}
            />
          </div>

          <div className="mt-6 flex flex-wrap justify-end gap-2 border-t border-gray-200 pt-4 sm:gap-4">
            {/* Optional: a paper copy for the patient or the clinic's files */}
            <button
              type="button"
              onClick={() => window.print()}
              className={`${secondaryButtonClass} flex items-center gap-2`}
            >
              <Printer aria-hidden="true" className="w-4 h-4" />
              Print
            </button>
            <button type="button" onClick={handleDiscard} disabled={saving} className={secondaryButtonClass}>
              Discard changes
            </button>
            <button type="button" onClick={handleSave} disabled={saving} className={primaryButtonClass}>
              {saving ? "Saving..." : "Save"}
            </button>
          </div>
        </section>
      </div>

      <PrintableConsent data={data} nameShown={nameShown} />
    </div>
  );
}
