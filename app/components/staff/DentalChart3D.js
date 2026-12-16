"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, CircleHelp, Maximize2, Minimize2, RotateCcw } from "lucide-react";
import { canMarkTooth, describeFinding, findClassOption, isBabyTooth, markableTeethText } from "@/lib/cavityClasses";
import { findingKey, newestPlacedFirst, placeOnTooth } from "@/lib/toothFindings";
import {
  deleteChartTreatmentRecord,
  fetchChartDates,
  fetchChartForDate,
  saveChartNote,
  saveToothFindings,
} from "@/lib/dentalCharts";
import {
  deleteOutcomeNotice,
  deleteQuestion,
  recordsToConfirmDeleting,
  treatmentSyncNotice,
} from "@/lib/chartTreatmentSync";
import { formatPeso } from "@/lib/treatmentRecords";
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
import ChartDateBanner from "./ChartDateBanner";
import ChartVisitNote, { MAX_NOTE_LENGTH } from "./ChartVisitNote";
import ChartChangesList from "./ChartChangesList";
import ConfirmModal from "./ConfirmModal";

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
// the chart of the date shown (lib/dentalCharts.js), and so is the date's
// visit note when staff press Save note.
// Any staff member changes today's chart. A past date is read-only; a
// dentist can correct it with "Edit this date" and a reason, which is saved
// with each change. The database enforces the same rules.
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
  // idle | saving | saved | failed. "failed": the last save run had a
  // failure. Only then does the page say "Not saved"; a later run that
  // succeeds says "Saved" again (the failure message stays, see below).
  const [saveState, setSaveState] = useState("idle");
  // Saves that failed: { kind: "tooth", date, toothNumber,
  // laterChangesDropped } or { kind: "note", date, noteKeptOnScreen }.
  // Shown until staff dismiss them, because a failed mark is gone from the
  // screen (the date is reloaded) and has to be made again by hand.
  const [saveFailures, setSaveFailures] = useState([]);
  // Bumped to load the shown date again (Retry, or after a failed save).
  const [loadAttempt, setLoadAttempt] = useState(0);
  // Saves waiting to be sent, in click order. Each is a tooth or a note:
  //   { kind: "tooth", toothNumber, toothFindings, ... }
  //   { kind: "note", note, noteBefore, isBabyTeeth, ... }
  // plus date, visit and correctionReason (see addToQueue). Refs, not
  // state, because the sending loop reads them between awaits and must see
  // what was added meanwhile.
  const saveQueueRef = useRef([]);
  const isSendingRef = useRef(false);
  // chartDate for the sending loop, which started on an older render.
  const shownDateRef = useRef(chartDate);
  // Goes up by one on every date change. A save remembers the number it was
  // queued under, so the sending loop can tell whether the screen still
  // shows the same visit of that date, even after switching away and back.
  const dateVisitRef = useRef(0);
  // Each load gets a number; only the newest may set the page's state, so an
  // answer that arrives late (after a date switch or a save) is dropped.
  const latestLoadRef = useRef(0);
  // Re-read on every render, so a page left open past midnight moves on
  // (today's chart then becomes a read-only past chart). The click handlers
  // read the clock again too (see isStillEditable).
  const today = getClinicDateString();
  const isPastDate = chartDate < today;
  // The shown date's visit note. saved: what the database has, or what is
  // queued to be sent; draft: the text in the box. They differ while there
  // are unsaved changes. A carried-forward date shows an empty note, because
  // a note belongs to its own visit.
  const [note, setNote] = useState({ saved: "", draft: "" });
  const isNoteUnsaved = note.draft !== note.saved;
  // A dentist's correction of a past date: { date, reason }, or null. Set by
  // the banner's "Edit this date" dialog; changing the date ends it.
  const [correction, setCorrection] = useState(null);
  const correctionReason = correction?.date === chartDate ? correction.reason : null;
  const canEdit = chartDate >= today || correctionReason !== null;
  // A drawing chosen on an editable chart isn't usable on a read-only one
  // (another date, or after midnight), so the picker and model get none.
  const activeFinding = canEdit ? selectedFinding : null;
  // null while the signed-in account loads; then { isDentist, ... }.
  const staff = useCurrentStaff();
  // Bumped when the save queue empties, so the changes list loads the
  // changes just saved.
  const [changesRefreshCount, setChangesRefreshCount] = useState(0);
  // A note about the last click, or null. tone "warning": it didn't add a
  // mark (class 2 on a front tooth, already marked). tone "info": it changed
  // what the tooth has (merged or replaced).
  const [notice, setNotice] = useState(null);
  // Treatment records the 3D chart made whose last tooth a save just
  // unmarked: the database kept them, and the pop-up asks whether to
  // delete them. { records, isDeleting }, or null.
  const [pendingDeletes, setPendingDeletes] = useState(null);
  // "Done today" (true) or "Already there" (false): whether marks added now
  // are work done on this date, which get a treatment record. Kept with the
  // patient and date it was chosen for, so another patient or date starts
  // at the default again.
  // The default is "Done today" on today's chart but "Already there" on a
  // past date (a dentist's correction): corrections are mostly marks that
  // were already there, and "Done" would make a billing record ("Price
  // pending") dated that past day. The option stays ("Done that day") for
  // work that really was done that day but never charted.
  const [workMode, setWorkMode] = useState({ patientId: null, date: null, doneToday: true });
  const workDoneToday =
    workMode.patientId === patientId && workMode.date === chartDate ? workMode.doneToday : !isPastDate;
  const chooseWorkDoneToday = (doneToday) => setWorkMode({ patientId, date: chartDate, doneToday });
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
  // The findings placed on this visit to the page, newest first, as
  // findingKey keys (lib/toothFindings.js). Not saved: after a reload the
  // list is in tooth order again. Emptied when the date changes, because the
  // order belongs to the date it was made on.
  const [recentlyPlacedKeys, setRecentlyPlacedKeys] = useState([]);
  // The "Marked findings" list shows the newest placed findings on top, so
  // the one just clicked is easy to find. Worked out each render, like
  // inspectedToothFindings, so it follows the database's answer after a
  // save. Only the list is sorted; the model and picker get `findings`.
  const listedFindings = newestPlacedFirst(findings, recentlyPlacedKeys);
  const hasBirthInfo = birthInfo !== undefined;
  const dentition = dentitionOn(chartDate, birthInfo);

  // Clears the chosen finding (and its tint), the double-clicked tooth's
  // highlight and the note.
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
  // Whether a press is outside is decided where it began (pointerdown), but
  // the clearing waits for its click. Clearing on pointerdown hid the notice
  // while the button was still held down, so the findings list jumped up
  // under the pointer: the release landed on another row, nothing was
  // removed, and the next press removed a different finding. Deciding at
  // pointerdown keeps the old rule for drags: one that turns the model and
  // ends outside it clears nothing; one that starts outside clears.
  useEffect(() => {
    let pressBeganOutside = false;
    const rememberWherePressBegan = (event) => {
      pressBeganOutside = !event.target.closest("[data-keeps-selection]");
    };
    const clearIfPressedOutside = (event) => {
      // detail 0: a click made with the keyboard (Enter or Space on a
      // button). Keys never cleared anything here, only Esc does.
      if (event.detail === 0) return;
      if (pressBeganOutside) clearSelection();
    };
    const clearOnEscape = (event) => {
      if (event.key === "Escape") clearSelection();
    };
    document.addEventListener("pointerdown", rememberWherePressBegan);
    // Capture phase: this runs before the page's own click handlers (React
    // handles clicks on the document too), so one that shows a new notice,
    // such as Keep record, isn't wiped straight after.
    document.addEventListener("click", clearIfPressedOutside, true);
    document.addEventListener("keydown", clearOnEscape);
    return () => {
      document.removeEventListener("pointerdown", rememberWherePressBegan);
      document.removeEventListener("click", clearIfPressedOutside, true);
      document.removeEventListener("keydown", clearOnEscape);
    };
  }, [clearSelection]);

  // Closing the tab or reloading would lose an unsaved note, and saves still
  // in the queue would never be sent, so the browser asks first.
  // Known limit: this only covers leaving the browser page. The Sidebar
  // links, the "Patient record" link and the browser's Back button move
  // inside the app without leaving the page, so the browser doesn't ask
  // there. Catching those would mean intercepting every link click on the
  // page, which is more machinery than this warning is worth.
  const hasWorkToKeep = isNoteUnsaved || saveState === "saving";
  useEffect(() => {
    if (!hasWorkToKeep) return;
    const askBeforeLeaving = (event) => {
      event.preventDefault();
      // Older browsers only ask when returnValue is set.
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", askBeforeLeaving);
    return () => window.removeEventListener("beforeunload", askBeforeLeaving);
  }, [hasWorkToKeep]);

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
        setOtherTeethMarksHidden(chart.savedDate !== chartDate && shownFindings.length !== chart.findings.length);
        // A note belongs to its own date, so a carried-forward chart's note
        // isn't shown. A reload (Retry, or after a failed save) never wipes
        // text that hasn't been saved yet: only `saved` is updated then.
        const loadedNote = chart.savedDate === chartDate ? chart.note : "";
        setNote((previous) =>
          previous.draft !== previous.saved
            ? { saved: loadedNote, draft: previous.draft }
            : { saved: loadedNote, draft: loadedNote }
        );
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
  // An unsaved visit note is asked about first; if staff keep it, the date
  // stays (the date fields show the old date again, as their value is
  // chartDate).
  const changeChartDate = (newDate) => {
    if (!newDate || newDate > today || newDate === chartDate) return;
    if (birthInfo?.dateOfBirth && newDate < birthInfo.dateOfBirth) return;
    if (isNoteUnsaved && !window.confirm("The visit note has changes that aren't saved. Change the date and lose them?")) {
      return;
    }
    if (selectedFinding?.pickerGroupId === "premolar" && dentitionOn(newDate, birthInfo) === "baby") {
      setSelectedFinding(null);
    }
    shownDateRef.current = newDate;
    dateVisitRef.current += 1;
    setChartDate(newDate);
    setFindings([]);
    setSavedDate(null);
    setNote({ saved: "", draft: "" });
    // A correction is for one date; coming back to it asks for a reason again.
    setCorrection(null);
    setOtherTeethMarksHidden(false);
    setLoadState("loading");
    setInspectedTooth(null);
    setRecentlyPlacedKeys([]);
    setNotice(null);
    // A save still on its way for the old date keeps "Saving…" up until it ends.
    if (!isSendingRef.current) setSaveState("idle");
  };

  // `today` comes from the last render, and a page left open over midnight
  // may not have rendered since. So a click that would change the chart
  // reads the clock again first: if today's chart has just become a past
  // one, nothing is queued and a notice says why. (The database would
  // refuse the save anyway; this says it before a failure does.)
  const isStillEditable = () => {
    if (chartDate >= getClinicDateString() || correctionReason !== null) return true;
    setNotice({
      tone: "warning",
      text: "It's past midnight, so this is now a past chart and read-only. That change wasn't saved.",
    });
    return false;
  };

  // Every save carries the date, the visit and the correction reason of
  // the moment it was queued, so a date change or "Stop editing" while it
  // waits doesn't change what it is sent with. correctionReason is null on
  // today's chart.
  const addToQueue = (save) => {
    saveQueueRef.current.push({ ...save, date: chartDate, visit: dateVisitRef.current, correctionReason });
    setSaveState("saving");
    if (!isSendingRef.current) sendQueuedSaves();
  };

  // The screen already shows the tooth's new findings; this sends them,
  // with the "Done today" / "Already there" choice of the moment.
  const queueToothSave = (toothNumber, toothFindings) => {
    addToQueue({ kind: "tooth", toothNumber, toothFindings, workDoneToday });
  };

  // Sends one queued save and resolves to the date's whole chart (its
  // findings), which both save functions return.
  // A tooth save also says what it did to the linked treatment records
  // (treatmentSync); a note save has none.
  const sendSave = async (save) => {
    if (save.kind === "note") {
      const chart = await saveChartNote(patientId, save.date, save.note, save.isBabyTeeth, save.correctionReason);
      return { findings: chart.findings, treatmentSync: null };
    }
    return saveToothFindings(patientId, save.date, save.toothNumber, save.toothFindings, save.correctionReason, {
      workDoneToday: save.workDoneToday,
    });
  };

  // Sends the queued saves one at a time, in click order, so an older save
  // can never land after a newer one. When the queue is empty, the shown
  // date's findings become what the database returned last (the database is
  // the truth). A save for a date that is no longer shown never touches the
  // shown findings.
  const sendQueuedSaves = async () => {
    isSendingRef.current = true;
    // date -> { findings, visit } of the newest answer for that date.
    const newestChartByDate = new Map();
    let hadFailure = false;
    const treatmentSyncs = [];

    while (saveQueueRef.current.length > 0) {
      const save = saveQueueRef.current.shift();
      try {
        const { findings: chartFindings, treatmentSync } = await sendSave(save);
        treatmentSyncs.push(treatmentSync);
        newestChartByDate.set(save.date, { findings: chartFindings, visit: save.visit });
        setChartDates((previous) => withChartDate(previous, save.date));
      } catch {
        // lib/dentalCharts.js has logged it.
        hadFailure = true;
        if (save.kind === "note") {
          // A note save sends the whole note, so nothing queued after it
          // depends on it, and the marks on screen are still right. If the
          // note box is still the one it was typed in, `saved` goes back,
          // so the text shows as not saved and can be sent again.
          const noteKeptOnScreen = save.visit === dateVisitRef.current;
          if (noteKeptOnScreen) setNote((previous) => ({ ...previous, saved: save.noteBefore }));
          setSaveFailures((previous) => [...previous, { kind: "note", date: save.date, noteKeptOnScreen }]);
        } else {
          // The date's later tooth saves were worked out from a screen that
          // included this failed one, so they are dropped too (a note save
          // doesn't depend on the marks, so it stays). reloadChart blanks
          // the date and stops clicks now; its load runs when the queue is
          // empty (see below).
          newestChartByDate.delete(save.date);
          const queuedBefore = saveQueueRef.current.length;
          saveQueueRef.current = saveQueueRef.current.filter(
            (queued) => queued.date !== save.date || queued.kind !== "tooth"
          );
          const laterChangesDropped = saveQueueRef.current.length < queuedBefore;
          setSaveFailures((previous) => [
            ...previous,
            { kind: "tooth", date: save.date, toothNumber: save.toothNumber, laterChangesDropped },
          ]);
          if (save.date === shownDateRef.current) reloadChart();
        }
      }
    }
    isSendingRef.current = false;

    const shownAnswer = newestChartByDate.get(shownDateRef.current);
    if (shownAnswer && shownAnswer.visit === dateVisitRef.current) {
      // Safety net: loads wait while saves are sent (see the load effect),
      // so none should be on its way now. If one ever were, it could have
      // been read before these saves, so it is marked out of date.
      latestLoadRef.current += 1;
      setFindings(shownAnswer.findings);
      setSavedDate(shownDateRef.current);
      setLoadState("ready");
    } else {
      // No answer for the shown date as it is on screen: the date was
      // changed while saving, even if away and back (its load waited, see
      // the load effect, and the note box was emptied), or its save
      // failed. Either way it is loaded now, with every save in the
      // database, so the marks and the note both come from there.
      reloadChart();
    }
    // The changes list loads again, to show what was just saved. Done after
    // every run, even one with a failure, because earlier saves of the run
    // may have landed; an extra load costs little.
    setChangesRefreshCount((count) => count + 1);
    // What the saves did to treatment records ("Added to treatment
    // records..."): one notice for the run, in place of the last one.
    const syncNotice = treatmentSyncNotice(treatmentSyncs, getClinicDateString(), formatChartDate);
    if (syncNotice) setNotice(syncNotice);
    // Records left with no tooth marked: ask whether to delete them.
    // isDeleting is kept: if a delete is running, the pop-up's buttons must
    // stay off; the records added here are asked about once it ends (see
    // confirmDeletes).
    const toConfirm = recordsToConfirmDeleting(treatmentSyncs);
    if (toConfirm.length > 0) {
      setPendingDeletes((previous) => {
        const asked = previous?.records ?? [];
        const added = toConfirm.filter((record) => !asked.some((each) => each.recordId === record.recordId));
        return { records: [...asked, ...added], isDeleting: previous?.isDeleting ?? false };
      });
    }
    // After a failure, "failed" shows "Not saved"; "Saved" would suggest
    // everything was kept.
    setSaveState(hadFailure ? "failed" : "saved");
  };

  // A click on a tooth places the chosen finding, then un-chooses it so the
  // tint goes away. Shift-click keeps it chosen, to mark several teeth in a
  // row. A tooth that can't take the class keeps the choice, so a right
  // tooth can be clicked next. Ignored until the date's chart has loaded,
  // and on a read-only chart (activeFinding is null there).
  const addFindingOn = (toothNumber, { keepChoice = false } = {}) => {
    if (loadState !== "ready" || !activeFinding) return;
    if (!isStillEditable()) return;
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
    // The findings this click made (those that didn't keep an old id) go to
    // the top of the "Marked findings" list.
    const placedKeys = withIds
      .filter((finding) => !toothFindings.some((old) => old.id === finding.id))
      .map((finding) => findingKey(finding));
    setRecentlyPlacedKeys((previous) => [...placedKeys, ...previous]);
    queueToothSave(toothNumber, nextToothFindings);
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
    if (!isStillEditable()) return;
    const nextToothFindings = findings.filter(
      (finding) => finding.toothNumber === removed.toothNumber && finding.id !== findingId
    );
    setFindings((previous) => previous.filter((finding) => finding.id !== findingId));
    queueToothSave(removed.toothNumber, nextToothFindings);
  };

  // The pop-up's "Delete": each record is deleted by the database only if
  // no tooth on it is marked and nothing is paid (checked again there).
  // A save run that ends meanwhile can add records to the pop-up. Only the
  // records shown when Delete was pressed are deleted and taken off it; any
  // added meanwhile stay, with the buttons on again, so staff are asked
  // about them instead of them being dropped.
  const confirmDeletes = async () => {
    const { records } = pendingDeletes;
    setPendingDeletes((previous) => ({ ...previous, isDeleting: true }));
    const results = [];
    for (const record of records) {
      try {
        results.push({ record, ...(await deleteChartTreatmentRecord(record.recordId)) });
      } catch {
        // lib/dentalCharts.js has logged it.
        results.push({ record, deleted: false, reason: "error" });
      }
    }
    const handledIds = records.map((record) => record.recordId);
    setPendingDeletes((previous) => {
      const stillToAsk = (previous?.records ?? []).filter((record) => !handledIds.includes(record.recordId));
      return stillToAsk.length > 0 ? { records: stillToAsk, isDeleting: false } : null;
    });
    setNotice(deleteOutcomeNotice(records, results, getClinicDateString(), formatChartDate));
  };

  // "Keep record": nothing is deleted; the notice says where to delete it.
  const keepRecords = () => {
    const { records } = pendingDeletes;
    setPendingDeletes(null);
    setNotice(deleteOutcomeNotice(records, null, getClinicDateString(), formatChartDate));
  };

  // Save note: the note goes through the same queue as the marks, so it
  // lands in click order with them, and on a date without its own chart the
  // database makes that chart (copying the earlier marks of the teeth set
  // this date shows, hence isBabyTeeth). The box shows it as saved at once,
  // like a mark; a failure puts `saved` back (see sendQueuedSaves).
  const saveNote = () => {
    if (loadState !== "ready" || !canEdit || !isNoteUnsaved) return;
    // maxLength on the box already stops longer text; checked again here
    // because the database refuses it.
    if (note.draft.length > MAX_NOTE_LENGTH) return;
    if (!isStillEditable()) return;
    // Spaces alone are no note: the database stores them as none, so the
    // box shows that straight away.
    const noteToSave = note.draft.trim() === "" ? "" : note.draft;
    addToQueue({ kind: "note", note: noteToSave, noteBefore: note.saved, isBabyTeeth: dentition === "baby" });
    setNote({ saved: noteToSave, draft: noteToSave });
  };

  // From the banner's reason dialog; the reason is already trimmed.
  const startCorrection = (reason) => {
    setCorrection({ date: chartDate, reason });
  };

  // Ends the correction; the chart is read-only again. Saves already queued
  // still go with the reason they were made under. An unsaved note is asked
  // about first, because a read-only chart has no box to keep it in.
  const stopEditing = () => {
    if (isNoteUnsaved && !window.confirm("The visit note has changes that aren't saved. Stop editing and lose them?")) {
      return;
    }
    setCorrection(null);
    setSelectedFinding(null);
    setNote((previous) => ({ saved: previous.saved, draft: previous.saved }));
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
          <div data-keeps-selection className="flex flex-wrap items-center gap-3">
            {canEdit && (
              <WorkModeSwitch doneToday={workDoneToday} isPastDate={isPastDate} onChange={chooseWorkDoneToday} />
            )}
            <ClassPickerHelp />
          </div>
        </div>

        <div data-keeps-selection className="min-w-0">
          <ClassPicker
            selected={activeFinding}
            onSelect={chooseFinding}
            inspectedTooth={inspectedTooth}
            toothFindings={inspectedToothFindings}
            arch={arch}
            dentition={dentition}
            isReadOnly={!canEdit}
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
              {/* Over the model, so it is seen even when the message in the
                  side column is out of view; that message is the alert.
                  Only after a failed run: once a later run succeeds, the
                  model is saved again, though the message stays. */}
              {saveState === "failed" && saveFailures.length > 0 && (
                <p
                  aria-hidden="true"
                  className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 rounded-md bg-red-600 px-3 py-1 text-sm font-semibold text-white shadow"
                >
                  Not saved
                </p>
              )}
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
                  <SaveStatus saveState={saveState} hasFailures={saveFailures.length > 0} />
                </div>
                {saveFailures.length > 0 && (
                  <SaveFailureMessage failures={saveFailures} onDismiss={() => setSaveFailures([])} />
                )}
                {/* Today's chart needs no explaining. */}
                {isPastDate && (
                  <ChartDateBanner
                    staff={staff}
                    dateLabel={formatChartDate(chartDate)}
                    correctionReason={correctionReason}
                    onStartCorrection={startCorrection}
                    onStopEditing={stopEditing}
                  />
                )}
              </div>
              <div className="flex flex-col gap-4 lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
                {notice && <Notice tone={notice.tone} text={notice.text} />}
                {loadState === "error" ? (
                  <ChartLoadError onRetry={reloadChart} />
                ) : (
                  <FindingsList
                    findings={listedFindings}
                    onRemove={canEdit ? removeFinding : null}
                    isLoading={loadState === "loading"}
                    highlightedTooth={inspectedTooth}
                  />
                )}
                {loadState === "ready" && (
                  <ChartVisitNote
                    savedNote={note.saved}
                    draftNote={note.draft}
                    canEdit={canEdit}
                    onDraftChange={(text) => setNote((previous) => ({ ...previous, draft: text }))}
                    onSave={saveNote}
                  />
                )}
                {/* Only a date with its own chart has changes; a
                    carried-forward date's changes belong to the earlier
                    date. A new key per date, so one date's list never
                    shows under another while it loads. */}
                {savedDate === chartDate && (
                  <ChartChangesList
                    key={chartDate}
                    patientId={patientId}
                    chartDate={chartDate}
                    refreshCount={changesRefreshCount}
                  />
                )}
              </div>
              <LicenceCredit />
            </div>
          </div>
        </div>
        {/* Inside the workspace: in full screen the browser shows only that
            element, so a pop-up outside it would stay hidden behind. It is
            fixed (Dialog.js), so it still covers the whole screen and
            doesn't take a place in this column. */}
        {pendingDeletes && (
          <ConfirmModal
            title={pendingDeletes.records.length === 1 ? "Delete treatment record?" : "Delete treatment records?"}
            message={deleteQuestion(pendingDeletes.records, getClinicDateString(), formatChartDate, formatPeso)}
            confirmLabel="Delete"
            cancelLabel="Keep record"
            loading={pendingDeletes.isDeleting}
            loadingLabel="Deleting…"
            onConfirm={confirmDeletes}
            onClose={keepRecords}
          />
        )}
      </div>
    </div>
  );
}

// Required by the model's licence (CC BY-SA 2.1 JP), so it is always on the
// page. DBCLS made the models; Kevin Moerman's GitHub repo is only the copy
// we downloaded (its MIT licence covers his code, not the models). Our
// remodel is a changed version, so the licence asks us to say so and share
// it under the same terms. Meta text, so text-xs is allowed (DESIGN.md,
// Readable Floor Rule); gray-500 on white is about 4.8:1.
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
      , from Kevin M. Moerman&apos;s{" "}
      <a
        href="https://github.com/Kevin-Mattheus-Moerman/BodyParts3D"
        className="rounded-sm underline underline-offset-2 hover:text-[#00685F] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00685F]"
        target="_blank"
        rel="noreferrer"
      >
        GitHub copy
      </a>
      . Remodeled by the ToothPeak team and shared under the same licence.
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

// "Done today" / "Already there": whether new marks are work done on the
// shown date (they get a treatment record) or work the patient already had
// (chart only). Two radio buttons, so the choice on is always shown and
// read out. On a past date (a dentist's correction) "today" would be wrong,
// so the first option reads "Done that day" there.
const WORK_MODES = [
  { doneToday: true, label: "Done today", pastDateLabel: "Done that day" },
  { doneToday: false, label: "Already there", pastDateLabel: "Already there" },
];

function WorkModeSwitch({ doneToday, isPastDate, onChange }) {
  return (
    <fieldset className="flex items-center gap-2">
      <legend className="sr-only">New marks are</legend>
      <span aria-hidden="true" className="text-sm text-gray-600">
        New marks:
      </span>
      <div className="inline-flex rounded-lg border border-gray-300 p-0.5">
        {WORK_MODES.map((mode) => (
          <label
            key={mode.label}
            className="cursor-pointer rounded-md px-3 py-1 text-sm font-medium text-gray-700 pointer-coarse:min-h-11 has-checked:bg-[#00685F] has-checked:text-white has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-[#00685F]"
          >
            <input
              type="radio"
              name="work-mode"
              className="sr-only"
              checked={doneToday === mode.doneToday}
              onChange={() => onChange(mode.doneToday)}
            />
            {isPastDate ? mode.pastDateLabel : mode.label}
          </label>
        ))}
      </div>
    </fieldset>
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
// or birth date. "Saved for this date..." only when the chart can be
// changed (canEdit); on a read-only chart nothing will be saved.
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

// "Saving…", "Saved" or "Not saved". Always in the page (empty when idle)
// and role="status", so screen readers hear each change. "Not saved" only
// after a failed run whose message hasn't been dismissed.
function SaveStatus({ saveState, hasFailures }) {
  if (saveState === "failed" && hasFailures) {
    return <p role="status" className="ml-auto shrink-0 font-semibold text-red-700">Not saved</p>;
  }
  return (
    <p role="status" className="ml-auto shrink-0 text-gray-600">
      {saveState === "saving" && "Saving…"}
      {saveState === "saved" && "Saved"}
    </p>
  );
}

// Names each failed change by tooth (or the visit note) and date, because
// the date may no longer be the one shown. A failed mark has to be made
// again by hand (the page doesn't send it again: the screen it was made on
// is gone). A failed note is still in the box if that date's note is still
// on screen; otherwise it has to be written again.
// "Dismiss" only hides the message; the shown date was already reloaded.
function SaveFailureMessage({ failures, onDismiss }) {
  return (
    <div role="alert" className="flex flex-col items-start gap-2 rounded-lg bg-red-50 p-3 text-sm text-red-800">
      <p className="font-semibold">Not saved</p>
      {failures.map((failure, index) =>
        failure.kind === "note" ? (
          <p key={index}>
            {`The visit note on ${formatChartDate(failure.date)} wasn't saved.`}
            {failure.noteKeptOnScreen
              ? " It is still in the note box: press Save note to try again."
              : " Write it again."}
          </p>
        ) : (
          <p key={index}>
            {`The change to tooth ${failure.toothNumber} on ${formatChartDate(failure.date)} wasn't saved. Make it again.`}
            {failure.laterChangesDropped && " Later changes on that date weren't saved either."}
          </p>
        )
      )}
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

// "Class 2 Mesial caries, Class 5 restoration" or "Missing (extracted)"
function describeFindings(findingsToDescribe) {
  return findingsToDescribe
    .map((finding) => describeFinding(finding.classId, finding.conditionId))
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
