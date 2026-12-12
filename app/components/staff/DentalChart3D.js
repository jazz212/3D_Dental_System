"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, CircleHelp, Maximize2, Minimize2, RotateCcw } from "lucide-react";
import { canMarkTooth, findClassOption, findCondition, isBabyTooth, markableTeethText } from "@/lib/cavityClasses";
import { placeOnTooth } from "@/lib/toothFindings";
import { fetchChartDates, fetchChartForDate, saveChartNotes, saveToothFindings } from "@/lib/dentalCharts";
import { getClinicDateString } from "@/lib/appointmentTimes";
import { useCurrentStaff } from "@/lib/currentStaff";
import { fetchPatientBirthInfo } from "@/lib/patients";
import { ageInYears } from "@/lib/age";
import { panelClass, primaryButtonClass } from "./staffStyles";
import useFullscreen from "./useFullscreen";
import ToothModelViewer from "./ToothModelViewer";
import ClassPicker, { ClassPickerHelp } from "./ClassPicker";
import FindingsList from "./FindingsList";
import ChartDatePicker, { formatChartDate } from "./ChartDatePicker";
import { ChartAccessBanner, ChartNotes, CorrectionDialog } from "./ChartEditing";

// The clinic charts patients aged 6 and under on the baby-teeth model and
// patients aged 7 and over on the adult model. This is the clinic's decision:
// real mouths are mixed (some baby, some adult teeth) from about 6 to 12.
const LAST_BABY_TEETH_AGE = 6;

// "baby" or "adult": the teeth model for the patient's age on the chart's
// date, so an old chart shows the teeth the patient had then. The birth date
// is used when known and the chart date isn't before it; otherwise the age
// typed in before birth dates were required. With neither, the adult model
// is shown. birthInfo: { dateOfBirth, age } from lib/patients.js, or null.
function dentitionOn(chartDate, birthInfo) {
  const ageFromBirthDate = ageInYears(birthInfo?.dateOfBirth, new Date(`${chartDate}T00:00`));
  const ageOnChartDate = ageFromBirthDate ?? birthInfo?.age ?? null;
  return ageOnChartDate !== null && ageOnChartDate <= LAST_BABY_TEETH_AGE ? "baby" : "adult";
}

// A patient's 3D dental chart: pick a finding (class + caries/restoration),
// then click a tooth. The dentist's drawing for that class appears on it.
// Each date has its own chart; every mark and removal is saved at once to
// the chart of the date shown (lib/dentalCharts.js).
// Only a dentist can change a chart, and only today's: a past date is
// read-only until the dentist chooses "Edit this date" and gives a reason
// (a logged correction). The database enforces the same rules.
export default function DentalChart3D({ patientId }) {
  const [arch, setArch] = useState("upper"); // which arch the model shows
  // { classId, conditionId, pickerGroupId }: pickerGroupId is the picker
  // section it was picked from (Molars, Premolars...), which decides the teeth.
  const [selectedFinding, setSelectedFinding] = useState(null);
  // The date whose chart is shown ("YYYY-MM-DD"); it opens on the clinic's
  // today (Manila), the same "today" the database uses.
  const [chartDate, setChartDate] = useState(() => getClinicDateString());
  const [chartDates, setChartDates] = useState([]); // dates with a saved chart, newest first
  const [findings, setFindings] = useState([]);
  // The date the shown findings were saved on: chartDate itself, an earlier
  // date when they are carried forward, or null when there is no chart yet.
  const [savedDate, setSavedDate] = useState(null);
  // True when the carried-forward (earlier) chart has marks on the other
  // teeth set (baby or adult), which this date doesn't show and the first
  // save won't copy, so the note can say where those marks are.
  const [otherTeethMarksHidden, setOtherTeethMarksHidden] = useState(false);
  const [loadState, setLoadState] = useState("loading"); // loading | ready | error
  // { dateOfBirth, age } for picking the baby or adult teeth model. undefined
  // until the first load answers; null if the patient wasn't found. Kept
  // when the date changes, so the model only reloads if the set changes.
  const [birthInfo, setBirthInfo] = useState(undefined);
  const [saveState, setSaveState] = useState("idle"); // idle | saving | saved
  // Saves that failed: { date, toothNumber, laterChangesDropped }. Shown
  // until staff dismiss them, because the failed change is gone from the
  // screen (the date is reloaded) and has to be made again by hand.
  const [saveFailures, setSaveFailures] = useState([]);
  // Bumped to load the shown date again (Retry, or after a failed save).
  const [loadAttempt, setLoadAttempt] = useState(0);
  // Saves waiting to be sent: { date, toothNumber, toothFindings }. Refs,
  // not state, because the sending loop reads them between awaits and must
  // see what was added meanwhile.
  const saveQueueRef = useRef([]);
  const isSendingRef = useRef(false);
  // chartDate for the sending loop, which started on an older render.
  const shownDateRef = useRef(chartDate);
  // Each load gets a number; only the newest may set the page's state, so an
  // answer that arrives late (after a date switch or a save) is dropped.
  const latestLoadRef = useRef(0);
  // Re-read on every render, so a page left open past midnight moves on
  // (and today's chart then becomes a read-only past chart).
  const today = getClinicDateString();
  // The visit note of the shown date's own chart; null when it has none or
  // the shown findings are carried forward from an earlier date.
  const [notes, setNotes] = useState(null);
  // A dentist's correction of a past date: { date, reason }, or null. Set by
  // the "Edit this date" dialog; changing the date ends it.
  const [correction, setCorrection] = useState(null);
  const [isCorrectionDialogOpen, setIsCorrectionDialogOpen] = useState(false);
  // null while the signed-in account loads; until then nothing is editable.
  const staff = useCurrentStaff();
  const isDentist = staff?.isDentist === true;
  const isPastDate = chartDate < today;
  const correctionReason = correction?.date === chartDate ? correction.reason : null;
  const canEdit = isDentist && (!isPastDate || correctionReason !== null);
  // A drawing chosen while the chart was editable doesn't stay usable on a
  // read-only one (another date, or after midnight).
  const activeFinding = canEdit ? selectedFinding : null;
  // A note about the last click, or null. tone "warning": it didn't add a
  // mark (class 2 on a front tooth, already marked). tone "info": it changed
  // what the tooth has (merged or replaced).
  const [notice, setNotice] = useState(null);
  // The workspace (switch, model, picker) is what goes full screen, so the
  // picker stays in reach there.
  const workspaceRef = useRef(null);
  const { canFullscreen, isFullscreen, toggleFullscreen } = useFullscreen(workspaceRef);
  // Counts presses of Reset view; with the full-screen state it forms the
  // viewer's resetKey, so both put the camera back to the starting view.
  const [viewResets, setViewResets] = useState(0);
  // The double-clicked tooth whose findings the picker highlights, or null.
  const [inspectedTooth, setInspectedTooth] = useState(null);
  // Worked out from `findings` each time, so it follows adds and removals.
  const inspectedToothFindings = findings.filter((finding) => finding.toothNumber === inspectedTooth);
  const hasBirthInfo = birthInfo !== undefined;
  const dentition = dentitionOn(chartDate, birthInfo);

  // Clears the chosen finding (and its tint), the tooth bar and the note.
  // Only uses state setters, which never change, so it is made once.
  const clearSelection = useCallback(() => {
    setSelectedFinding(null);
    setInspectedTooth(null);
    setNotice(null);
  }, []);

  // Pressing anywhere outside the 3D window, or Esc, clears the selection.
  // The picker (with its help line in the header) and the 3D window, which
  // holds the Upper / Lower / Both switch, Reset view and Full screen, are
  // marked data-keeps-selection, because choosing a finding, switching
  // arches or resetting the view before clicking a tooth must keep working.
  useEffect(() => {
    const clearIfOutside = (event) => {
      if (!event.target.closest("[data-keeps-selection]")) clearSelection();
    };
    const clearOnEscape = (event) => {
      if (event.key === "Escape") clearSelection();
    };
    document.addEventListener("pointerdown", clearIfOutside);
    document.addEventListener("keydown", clearOnEscape);
    return () => {
      document.removeEventListener("pointerdown", clearIfOutside);
      document.removeEventListener("keydown", clearOnEscape);
    };
  }, [clearSelection]);

  // Loads the shown date's chart and the list of saved dates. Whoever
  // changes chartDate or loadAttempt has already cleared the findings and
  // set "loading", so nothing old is shown or clickable meanwhile.
  useEffect(() => {
    // While saves are still being sent, the database may not have them yet,
    // and a later date copies its chart from earlier dates: loading now
    // could show (and let staff mark on) a chart without those saves. So
    // the date stays "loading" (clicks are ignored) and sendQueuedSaves
    // loads it once the queue is empty.
    if (isSendingRef.current) return;
    const loadNumber = latestLoadRef.current + 1;
    latestLoadRef.current = loadNumber;
    const isNewestLoad = () => latestLoadRef.current === loadNumber;

    const loadChart = async () => {
      try {
        // The birth info is loaded with the chart, so if it fails the page
        // offers the same Retry as for the chart.
        const [chart, dates, patientBirthInfo] = await Promise.all([
          fetchChartForDate(patientId, chartDate),
          fetchChartDates(patientId),
          fetchPatientBirthInfo(patientId),
        ]);
        if (!isNewestLoad()) return;
        setBirthInfo(patientBirthInfo);
        // Until the first load answers, the page shows the adult picker, so a
        // Premolars drawing can be chosen before the date turns out to show
        // baby teeth. That section is then hidden and no baby tooth takes it,
        // so the choice is dropped here. (changeChartDate does the same for a
        // date change, at once, without waiting for the load.)
        if (dentitionOn(chartDate, patientBirthInfo) === "baby") {
          setSelectedFinding((previous) => (previous?.pickerGroupId === "premolar" ? null : previous));
        }
        // A date without its own chart shows the newest earlier one. The
        // database copies only the teeth set of this date (baby or adult)
        // into the new chart on the first save, so only those are shown
        // here; otherwise marks would vanish after saving. A date with its
        // own chart is never filtered, so saved data is never hidden.
        let shownFindings = chart.findings;
        if (chart.savedDate !== chartDate) {
          const isBabyDate = dentitionOn(chartDate, patientBirthInfo) === "baby";
          shownFindings = chart.findings.filter((finding) => isBabyTooth(finding.toothNumber) === isBabyDate);
        }
        setFindings(shownFindings);
        setSavedDate(chart.savedDate);
        setNotes(chart.savedDate === chartDate ? chart.notes : null);
        setOtherTeethMarksHidden(chart.savedDate !== chartDate && shownFindings.length !== chart.findings.length);
        setChartDates(dates);
        setLoadState("ready");
      } catch {
        // lib/dentalCharts.js has logged it; the page offers Retry.
        if (isNewestLoad()) setLoadState("error");
      }
    };
    loadChart();
  }, [patientId, chartDate, loadAttempt]);

  const reloadChart = () => {
    setFindings([]);
    setLoadState("loading");
    setLoadAttempt((count) => count + 1);
  };

  // A new date shows that date's chart; the inspected tooth and the note
  // belonged to the old one. The chosen drawing stays, to mark on the new
  // date straight away, unless it is a Premolars drawing and the new date
  // shows baby teeth: that section is hidden there and no baby tooth takes
  // it. Empty (a half-typed date), dates after today and dates before the
  // patient's birth are ignored: the input's min and max don't stop typing
  // them, and the database refuses charts dated after today anyway.
  // "YYYY-MM-DD" text compares in date order.
  const changeChartDate = (newDate) => {
    if (!newDate || newDate > today || newDate === chartDate) return;
    if (birthInfo?.dateOfBirth && newDate < birthInfo.dateOfBirth) return;
    if (selectedFinding?.pickerGroupId === "premolar" && dentitionOn(newDate, birthInfo) === "baby") {
      setSelectedFinding(null);
    }
    shownDateRef.current = newDate;
    setChartDate(newDate);
    setFindings([]);
    setSavedDate(null);
    setNotes(null);
    // A correction is for one date; coming back to it asks for a reason again.
    setCorrection(null);
    setOtherTeethMarksHidden(false);
    setLoadState("loading");
    setInspectedTooth(null);
    setNotice(null);
    // A save still on its way for the old date keeps "Saving…" up until it ends.
    if (!isSendingRef.current) setSaveState("idle");
  };

  // The screen already shows the tooth's new findings; this sends them.
  // correctionReason goes with the save, so a correction ended (or a date
  // changed) while it waits in the queue is still sent as it was made.
  const queueSave = (toothNumber, toothFindings) => {
    saveQueueRef.current.push({ date: chartDate, toothNumber, toothFindings, correctionReason });
    setSaveState("saving");
    if (!isSendingRef.current) sendQueuedSaves();
  };

  // Sends the queued saves one at a time, in click order, so an older save
  // can never land after a newer one. When the queue is empty, the shown
  // date's findings become what the database returned last (the database is
  // the truth). A save for a date that is no longer shown never touches the
  // shown findings.
  const sendQueuedSaves = async () => {
    isSendingRef.current = true;
    const newestChartByDate = new Map();
    let hadFailure = false;

    while (saveQueueRef.current.length > 0) {
      const save = saveQueueRef.current.shift();
      try {
        const chart = await saveToothFindings(
          patientId,
          save.date,
          save.toothNumber,
          save.toothFindings,
          save.correctionReason,
        );
        newestChartByDate.set(save.date, chart);
        setChartDates((previous) => withChartDate(previous, save.date));
      } catch {
        // lib/dentalCharts.js has logged it. The date's later saves were
        // worked out from a screen that included this failed one, so they
        // are dropped too. reloadChart blanks the date and stops clicks
        // now; its load runs when the queue is empty (see below).
        hadFailure = true;
        newestChartByDate.delete(save.date);
        const queuedBefore = saveQueueRef.current.length;
        saveQueueRef.current = saveQueueRef.current.filter((queued) => queued.date !== save.date);
        const laterChangesDropped = saveQueueRef.current.length < queuedBefore;
        setSaveFailures((previous) => [
          ...previous,
          { date: save.date, toothNumber: save.toothNumber, laterChangesDropped },
        ]);
        if (save.date === shownDateRef.current) reloadChart();
      }
    }
    isSendingRef.current = false;

    const shownChart = newestChartByDate.get(shownDateRef.current);
    if (shownChart) {
      // Safety net: loads wait while saves are sent (see the load effect),
      // so none should be on its way now. If one ever were, it could have
      // been read before these saves, so it is marked out of date.
      latestLoadRef.current += 1;
      setFindings(shownChart);
      setSavedDate(shownDateRef.current);
      setLoadState("ready");
    } else {
      // No answer for the shown date: the date was changed while saving (its
      // load waited, see the load effect) or its save failed. Either way it
      // is loaded now, with every save in the database.
      reloadChart();
    }
    // After a failure the failure message speaks instead; "Saved" would
    // suggest everything was kept.
    setSaveState(hadFailure ? "idle" : "saved");
  };

  // A click on a tooth places the chosen finding, then un-chooses it so the
  // tint goes away. Shift-click keeps it chosen, to mark several teeth in a
  // row. A tooth that can't take the class keeps the choice, so a right
  // tooth can be clicked next. Ignored until the date's chart has loaded,
  // and on a read-only chart (activeFinding is null there).
  const addFindingOn = (toothNumber, { keepChoice = false } = {}) => {
    if (loadState !== "ready" || !activeFinding) return;
    const classOption = findClassOption(activeFinding.classId);
    const { pickerGroupId } = activeFinding;
    if (!canMarkTooth(classOption, toothNumber, pickerGroupId)) {
      setNotice({
        tone: "warning",
        text: `This ${classOption.label} drawing is only for ${markableTeethText(classOption, pickerGroupId)}. Tooth ${toothNumber} wasn't marked.`,
      });
      return;
    }
    setNotice(placeFinding(toothNumber));
    if (!keepChoice) setSelectedFinding(null);
  };

  // Marks don't stack (see lib/toothFindings.js): findings on the same part
  // of a tooth combine or replace each other. The tooth's findings are
  // swapped in place in the list; findings that didn't change keep their id.
  // Returns a note to show, or null when the finding was simply added.
  const placeFinding = (toothNumber) => {
    const toothFindings = findings.filter((finding) => finding.toothNumber === toothNumber);
    // Saved findings don't keep the picker section, only class and condition.
    const { classId, conditionId } = activeFinding;
    const { findings: nextToothFindings, change } = placeOnTooth(toothFindings, toothNumber, { classId, conditionId });
    if (change === "unchanged") {
      return { tone: "warning", text: `Tooth ${toothNumber} already has ${describeFindings(nextToothFindings)}.` };
    }

    const withIds = nextToothFindings.map((finding) => {
      const kept = toothFindings.find(
        (old) => old.classId === finding.classId && old.conditionId === finding.conditionId
      );
      return { id: kept ? kept.id : crypto.randomUUID(), toothNumber, ...finding };
    });
    setFindings((previous) => replaceToothFindings(previous, toothNumber, withIds));
    queueSave(toothNumber, nextToothFindings);
    return change === "combined"
      ? { tone: "info", text: `Tooth ${toothNumber} now has ${describeFindings(nextToothFindings)}.` }
      : null;
  };

  // Pressing the chosen drawing again un-chooses it (and clears the tint).
  const chooseFinding = (choice) => {
    setSelectedFinding((previous) =>
      previous?.classId === choice.classId &&
      previous?.conditionId === choice.conditionId &&
      previous?.pickerGroupId === choice.pickerGroupId
        ? null
        : choice
    );
  };

  // A save replaces a whole tooth, so the tooth's other findings are sent.
  // The list only offers removing on an editable chart.
  const removeFinding = (findingId) => {
    const removed = findings.find((finding) => finding.id === findingId);
    if (!canEdit || !removed) return;
    const nextToothFindings = findings.filter(
      (finding) => finding.toothNumber === removed.toothNumber && finding.id !== findingId
    );
    setFindings((previous) => previous.filter((finding) => finding.id !== findingId));
    queueSave(removed.toothNumber, nextToothFindings);
  };

  // Saves the shown date's visit note (ChartNotes shows saving / failure).
  // If the date had no chart of its own yet, the database has just made one
  // from the previous chart, so the date is loaded again to show that chart.
  const saveNotes = async (text) => {
    const date = chartDate;
    const hadOwnChart = savedDate === date;
    const savedNotes = await saveChartNotes(patientId, date, text, correctionReason);
    setChartDates((previous) => withChartDate(previous, date));
    if (shownDateRef.current !== date) return;
    setNotes(savedNotes);
    if (!hadOwnChart) reloadChart();
  };

  const startCorrection = (reason) => {
    setCorrection({ date: chartDate, reason });
    setIsCorrectionDialogOpen(false);
  };

  const endCorrection = () => {
    setCorrection(null);
    setSelectedFinding(null);
  };

  // On lg screens the page is one column as tall as the screen: header row,
  // picker strip, then the model takes whatever height is left (flex-1), so
  // it is as big as the screen allows whatever the strip's height is. The
  // model's controls (with the gesture help behind a button) sit on the
  // model itself and the licence line under the findings list, so no row of
  // the page is spent on them. The model keeps 16rem at least:
  // low enough that a 1366x768 laptop's browser window (about 650px tall)
  // never scrolls, even with a tooth's findings bar shown in the strip, yet
  // still tall enough to turn and click a whole arch.
  // Below lg the parts stack and the page scrolls, so heights come from the
  // screen there.
  return (
    <div className="flex w-full flex-col bg-white p-4 pt-2 lg:h-full">
      {/* The workspace goes full screen as a whole, so the switch, the
          buttons and the picker stay in reach there. The browser makes the
          full-screen element as tall as the screen, so the same flex column
          fills it. */}
      <div
        ref={workspaceRef}
        className={`flex flex-col gap-2 lg:flex-1 ${isFullscreen ? "overflow-y-auto bg-white p-4" : ""}`}
      >
        {/* One row instead of a back link, big title and description on
            lines of their own, so the model gets that height. The picker's
            how-to and colour key use the row's free right side, so the strip
            below needs no heading line; on a narrow screen they wrap under
            the title. */}
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <div className="flex items-center gap-3">
            {/* Hidden in full screen, which is only for marking teeth; the
                way out there is Exit full screen (or Esc). */}
            {!isFullscreen && (
              <>
                <Link
                  href={`/dashboard/patient-records/${patientId}`}
                  aria-label="Back to patient record"
                  className="inline-flex items-center gap-1 pointer-coarse:min-h-11 rounded text-sm text-gray-600 hover:text-[#00685F] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00685F]"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  Patient record
                </Link>
                <span aria-hidden="true" className="h-5 w-px bg-gray-200" />
              </>
            )}
            <h1 className="text-xl font-bold text-gray-900">3D Chart</h1>
          </div>
          {/* Part of the picker, so pressing it keeps the chosen drawing,
              as it did inside the strip. */}
          <div data-keeps-selection>
            <ClassPickerHelp />
          </div>
        </div>

        <div data-keeps-selection className="min-w-0">
          <ClassPicker
            selected={activeFinding}
            onSelect={chooseFinding}
            inspectedTooth={inspectedTooth}
            toothFindings={inspectedToothFindings}
            onCloseInspection={() => setInspectedTooth(null)}
            arch={arch}
            dentition={dentition}
            disabled={!canEdit}
          />
        </div>

        {/* The notice and findings list sit beside the model from lg. */}
        <div className="grid grid-cols-1 gap-4 lg:flex-1 lg:grid-cols-3">
          <div className="sticky top-0 z-10 flex min-w-0 flex-col bg-white pb-2 lg:col-span-2 lg:pb-0">
            <section
              data-keeps-selection
              aria-label="3D dental chart"
              className={`${panelClass} relative overflow-hidden lg:min-h-64 lg:flex-1 ${
                isFullscreen ? "h-[55dvh] lg:h-auto" : "h-[40dvh] lg:h-auto"
              }`}
            >
              {/* Absolute, so the canvas's own drawing size never counts
                  towards the section's height: only flex-1 and the floor
                  above decide it, and a canvas sized on a taller window
                  can't hold the page open. */}
              <div className="absolute inset-0">
                {/* Waits for the birth info, so the adult teeth aren't loaded
                    and then swapped for the baby ones. The key gives a new
                    viewer (which loads the other set) when a date change
                    crosses the 7th birthday. */}
                {hasBirthInfo ? (
                  <ToothModelViewer
                    key={dentition}
                    dentition={dentition}
                    arch={arch}
                    findings={findings}
                    selectedFinding={activeFinding}
                    resetKey={`${viewResets}-${isFullscreen}`}
                    onToothClick={addFindingOn}
                    onToothDoubleClick={setInspectedTooth}
                  />
                ) : (
                  <>
                    {loadState === "loading" && (
                      <p role="status" className="absolute inset-0 grid place-items-center text-gray-600">
                        Loading 3D teeth...
                      </p>
                    )}
                    {/* No role="alert": ChartLoadError beside the model is
                        the alert and holds the Retry button. */}
                    {loadState === "error" && (
                      <p className="absolute inset-0 grid place-items-center p-6 text-center text-red-700">
                        The 3D teeth couldn&apos;t be loaded. Use Retry to try again.
                      </p>
                    )}
                  </>
                )}
              </div>
              <ModelControls
                arch={arch}
                onArchChange={setArch}
                onResetView={() => setViewResets((count) => count + 1)}
                canFullscreen={canFullscreen}
                isFullscreen={isFullscreen}
                onToggleFullscreen={toggleFullscreen}
              />
            </section>
          </div>

          {/* From lg the column is absolute, so it doesn't count towards
              the row's height: a long list then never makes the model
              taller or the page scroll. Only the notice and list scroll
              (flex-1); the date stays at the column's top and the licence
              line at its bottom, so both are always in view. Below lg it
              simply follows the list.
              The date sits here rather than in the header row: on a 1366px
              laptop that row has no room left beside the picker help, and
              here the "carried forward" note is next to both the date and
              the findings it describes. data-keeps-selection: changing the
              date keeps the chosen drawing. */}
          <div className="min-w-0 lg:relative">
            <div className="flex flex-col gap-4 lg:absolute lg:inset-0">
              <div data-keeps-selection className="flex flex-col gap-2">
                <ChartDatePicker
                  date={chartDate}
                  chartDates={chartDates}
                  minDate={birthInfo?.dateOfBirth}
                  maxDate={today}
                  onChange={changeChartDate}
                />
                {/* Says which model is shown without showing the age. */}
                {hasBirthInfo && dentition === "baby" && <p className="text-sm text-gray-600">Baby teeth</p>}
                {/* min-h-5 keeps the row's height when the status comes
                    and goes, so the list below doesn't jump on each save. */}
                <div className="flex min-h-5 items-start justify-between gap-3 text-sm">
                  {loadState === "ready" && (
                    <ChartSourceNote
                      chartDate={chartDate}
                      savedDate={savedDate}
                      otherTeethMarksHidden={otherTeethMarksHidden}
                      dentition={dentition}
                      canEdit={canEdit}
                    />
                  )}
                  <SaveStatus saveState={saveState} />
                </div>
                {saveFailures.length > 0 && (
                  <SaveFailureMessage failures={saveFailures} onDismiss={() => setSaveFailures([])} />
                )}
                <ChartAccessBanner
                  isStaffLoaded={staff !== null}
                  isDentist={isDentist}
                  isPastDate={isPastDate}
                  correctionReason={correctionReason}
                  dateLabel={formatChartDate(chartDate)}
                  onStartCorrection={() => setIsCorrectionDialogOpen(true)}
                  onEndCorrection={endCorrection}
                />
              </div>
              <div className="flex flex-col gap-4 lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
                {notice && <Notice tone={notice.tone} text={notice.text} />}
                {loadState === "error" ? (
                  <ChartLoadError onRetry={reloadChart} />
                ) : (
                  <FindingsList
                    findings={findings}
                    onRemove={canEdit ? removeFinding : null}
                    isLoading={loadState === "loading"}
                  />
                )}
                {/* A new key per date, so a draft never carries over to
                    another date's note. */}
                {loadState === "ready" && (
                  <ChartNotes key={chartDate} savedNotes={notes} canEdit={canEdit} onSave={saveNotes} />
                )}
              </div>
              <LicenceCredit />
            </div>
          </div>
        </div>
      </div>
      {isCorrectionDialogOpen && (
        <CorrectionDialog
          dateLabel={formatChartDate(chartDate)}
          onConfirm={startCorrection}
          onClose={() => setIsCorrectionDialogOpen(false)}
        />
      )}
    </div>
  );
}

// Required by the model's licence (CC BY-SA 2.1 JP), so it is always on the
// page. Meta text, so text-xs is allowed (DESIGN.md, Readable Floor Rule);
// gray-500 on white is about 4.8:1.
function LicenceCredit() {
  return (
    <p className="text-xs text-gray-500">
      3D teeth: BodyParts3D, © The Database Center for Life Science, licensed
      under{" "}
      <a
        href="https://creativecommons.org/licenses/by-sa/2.1/jp/deed.en"
        className="rounded-sm underline underline-offset-2 hover:text-[#00685F] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00685F]"
        target="_blank"
        rel="noreferrer"
      >
        CC Attribution-Share Alike 2.1 Japan
      </a>
      .
    </p>
  );
}

// The controls sit over the canvas, which must still get every drag and
// click around them. So the row ignores the pointer (pointer-events-none)
// and only the controls take it back (pointer-events-auto).
// Arch switch top-left; gesture help, Reset view and Full screen top-right.
// White with a grey border so they read over the grey canvas and the teeth;
// no shadow (DESIGN.md, Flat Staff Rule).
function ModelControls({ arch, onArchChange, onResetView, canFullscreen, isFullscreen, onToggleFullscreen }) {
  return (
    <div className="pointer-events-none absolute inset-x-2 top-2 flex flex-wrap items-start justify-between gap-2">
      <div className="pointer-events-auto">
        <ArchSwitch arch={arch} onChange={onArchChange} />
      </div>
      {/* ml-auto: on a phone the buttons wrap under the switch and stay on
          the right. relative: the help panel hangs from this group's right
          edge, so it never runs off a narrow model. */}
      <div className="pointer-events-auto relative ml-auto flex gap-2">
        <GestureHelp />
        <ModelIconButton label="Reset view" Icon={RotateCcw} onClick={onResetView} />
        {canFullscreen && (
          <ModelIconButton
            label={isFullscreen ? "Exit full screen" : "Full screen"}
            Icon={isFullscreen ? Minimize2 : Maximize2}
            onClick={onToggleFullscreen}
          />
        )}
      </div>
    </div>
  );
}

// Icon-only, so the label is given to screen readers (aria-label) and shown
// on hover (title). 36px square, 44px on touch screens.
// isExpanded / controlsId: only for a button that opens a panel.
function ModelIconButton({ label, Icon, onClick, isExpanded, controlsId }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      aria-expanded={isExpanded}
      aria-controls={controlsId}
      className="flex h-9 w-9 items-center justify-center rounded-lg border border-gray-300 bg-white text-gray-700 cursor-pointer transition-colors duration-150 ease-smooth hover:bg-gray-50 hover:text-[#00685F] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00685F] pointer-coarse:h-11 pointer-coarse:w-11"
    >
      <Icon className="h-4.5 w-4.5" aria-hidden="true" />
    </button>
  );
}

// How to move the model, behind a "?" button so the hint doesn't sit on the
// teeth all the time. Closed by default; the button or Esc closes it. The
// panel hangs under the button group (ModelControls positions it), inside
// the model section, so opening it keeps the chosen drawing
// (data-keeps-selection).
function GestureHelp() {
  const [isOpen, setIsOpen] = useState(false);
  const panelId = useId();

  // Listens only while open. The page's own Esc handler also clears the
  // chosen drawing; both happening on one Esc is fine.
  useEffect(() => {
    if (!isOpen) return;
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setIsOpen(false);
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [isOpen]);

  return (
    <>
      <ModelIconButton
        label="How to move the model"
        Icon={CircleHelp}
        onClick={() => setIsOpen((wasOpen) => !wasOpen)}
        isExpanded={isOpen}
        controlsId={panelId}
      />
      {/* Kept in the page while closed (hidden), so aria-controls always
          points at it. The mouse or touch list shows, whichever this screen
          has. */}
      <div
        id={panelId}
        hidden={!isOpen}
        className="absolute right-0 top-full mt-2 w-max max-w-72 rounded-lg border border-gray-300 bg-white p-3 text-sm text-gray-700"
      >
        <ul className="space-y-1 pointer-coarse:hidden">
          <li>Drag to turn</li>
          <li>Right-drag to move</li>
          <li>Scroll to zoom</li>
          <li>Double-click a tooth to see what it has</li>
        </ul>
        <ul className="hidden space-y-1 pointer-coarse:block">
          <li>Drag to turn</li>
          <li>Two fingers to move</li>
          <li>Pinch to zoom</li>
          <li>Double-tap a tooth to see what it has</li>
        </ul>
      </div>
    </>
  );
}

// Amber when a click didn't add a mark; mint when it changed what the tooth
// has. role="status" so screen readers read it out.
const NOTICE_TONES = {
  warning: "bg-amber-50 text-amber-800",
  info: "bg-[#F0FDFA] text-[#004D45]",
};

function Notice({ tone, text }) {
  return (
    <p role="status" className={`rounded-lg p-3 text-sm ${NOTICE_TONES[tone]}`}>
      {text}
    </p>
  );
}

// Says where the shown findings come from when the date has no chart of its
// own yet: the newest earlier chart, or nothing at all. Nothing is said when
// the date has its own chart. When the earlier chart has marks on the other
// teeth set (baby or adult), those are not carried forward (see the load
// effect), so the note says where they are instead. It never shows the age
// or birth date. "Saved for this date..." only when the chart can be changed.
function ChartSourceNote({ chartDate, savedDate, otherTeethMarksHidden, dentition, canEdit }) {
  if (savedDate === chartDate) return null;
  let text;
  if (savedDate === null) {
    text = "No chart before this date.";
  } else if (otherTeethMarksHidden && dentition === "adult") {
    text = `This date uses the adult teeth. Baby-teeth marks stay on the earlier charts (latest: ${formatChartDate(savedDate)}).`;
  } else if (otherTeethMarksHidden) {
    text = `This date uses the baby teeth. Adult-teeth marks stay on the earlier charts (latest: ${formatChartDate(savedDate)}).`;
  } else {
    text = `Carried forward from ${formatChartDate(savedDate)}.${canEdit ? " Saved for this date when you change something." : ""}`;
  }
  return <p className="text-gray-600">{text}</p>;
}

// "Saving…" or "Saved". Always in the page (empty when idle) and
// role="status", so screen readers hear each change.
function SaveStatus({ saveState }) {
  return (
    <p role="status" className="ml-auto shrink-0 text-gray-600">
      {saveState === "saving" && "Saving…"}
      {saveState === "saved" && "Saved"}
    </p>
  );
}

// Names each failed change by tooth and date, because the date may no
// longer be the one shown, and the change has to be made again by hand
// (the page doesn't send it again: the screen it was made on is gone).
// "Dismiss" only hides the message; the shown date was already reloaded.
function SaveFailureMessage({ failures, onDismiss }) {
  return (
    <div role="alert" className="flex flex-col items-start gap-2 rounded-lg bg-red-50 p-3 text-sm text-red-800">
      {failures.map((failure, index) => (
        <p key={index}>
          {`The change to tooth ${failure.toothNumber} on ${formatChartDate(failure.date)} wasn't saved. Make it again.`}
          {failure.laterChangesDropped && " Later changes on that date weren't saved either."}
        </p>
      ))}
      <button
        type="button"
        onClick={onDismiss}
        className="rounded font-medium text-[#00685F] cursor-pointer hover:text-[#004D45] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00685F] pointer-coarse:min-h-11"
      >
        Dismiss
      </button>
    </div>
  );
}

// Shown instead of the findings list when the date's chart couldn't be
// loaded, like the load errors on the other staff pages.
function ChartLoadError({ onRetry }) {
  return (
    <div role="alert" className="flex flex-col items-start gap-3 rounded-lg bg-red-50 p-4 text-sm text-red-800">
      <p>This chart couldn&apos;t be loaded. Check your internet connection, then try again.</p>
      <button type="button" onClick={onRetry} className={primaryButtonClass}>
        Retry
      </button>
    </div>
  );
}

// The saved dates after a save on `date`, which now has a chart. Newest
// first; "YYYY-MM-DD" text sorts in date order.
function withChartDate(chartDates, date) {
  if (chartDates.includes(date)) return chartDates;
  return [...chartDates, date].sort().reverse();
}

// "Class 2 Mesial caries, Class 5 restoration"
function describeFindings(findingsToDescribe) {
  return findingsToDescribe
    .map((finding) => `${findClassOption(finding.classId).label} ${findCondition(finding.conditionId).label.toLowerCase()}`)
    .join(", ");
}

// The list with one tooth's findings swapped for new ones, placed where that
// tooth's first finding was (or at the end if it had none), so the list
// doesn't jump around.
function replaceToothFindings(allFindings, toothNumber, newToothFindings) {
  const firstIndex = allFindings.findIndex((finding) => finding.toothNumber === toothNumber);
  const others = allFindings.filter((finding) => finding.toothNumber !== toothNumber);
  const insertAt = firstIndex === -1 ? others.length : firstIndex;
  return [...others.slice(0, insertAt), ...newToothFindings, ...others.slice(insertAt)];
}

const ARCHES = [
  { id: "upper", label: "Upper" },
  { id: "lower", label: "Lower" },
  { id: "both", label: "Both" },
];

// Upper / Lower / Both switch for the model, in the staff pill-toggle style
// (grey track, white pill for the chosen one), same as the Dashboard filter.
// It sits on the model, whose canvas is the same grey as the track, so a 1px
// grey border outlines the track there.
function ArchSwitch({ arch, onChange }) {
  return (
    <div role="group" aria-label="Arch shown" className="flex rounded-full border border-gray-300 bg-gray-100 p-1">
      {ARCHES.map(({ id, label }) => (
        <button
          key={id}
          type="button"
          onClick={() => onChange(id)}
          aria-pressed={arch === id}
          className={`px-4 py-1.5 pointer-coarse:min-h-11 text-sm rounded-full cursor-pointer transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00685F] ${
            arch === id ? "bg-white shadow-sm font-medium text-[#00685F]" : "text-gray-500 hover:text-gray-800"
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
