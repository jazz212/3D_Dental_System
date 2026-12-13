import Image from "next/image";
import { Check, X } from "lucide-react";
import { CONDITIONS, EXTRACTION_CONDITIONS, PICKER_GROUPS, canMarkTooth, describeFinding, findClassOption } from "@/lib/cavityClasses";
import { panelClass, rowActionButtonClass } from "./staffStyles";

// The dentist's own drawings, cut from the class sheets (one example tooth
// per class, in red and in blue).
const THUMBNAIL_FOLDER = "/models/cavity-marks/thumbnails";

// The "paint box" for the 3D chart: every class, each as the dentist's red
// (caries) and blue (restoration) drawing. Staff pick one, then click a tooth.
// inspectedTooth / toothFindings: a double-clicked tooth and the findings
// on it; those findings are highlighted. onCloseInspection stops that.
// arch: the chart's Upper / Lower / Both view; the Premolars section shows
// the lower premolar drawings while the lower arch is shown, else the upper.
// dentition: "baby" or "adult", the teeth model the chart shows.
// selected / onSelect: { classId, conditionId, pickerGroupId }.
// isReadOnly: the chart can't be changed (a past date not being corrected),
// so the drawings can't be chosen; a double-clicked tooth's bar and its
// highlighted drawings still work, so staff can still read a tooth.
export default function ClassPicker({ selected, onSelect, inspectedTooth, toothFindings, onCloseInspection, arch, dentition, isReadOnly = false }) {
  // Only the section that fits the inspected tooth is highlighted, so a
  // premolar's Class 1 doesn't light up the Molars section too.
  const isOnTooth = (classOption, condition, pickerGroupId) =>
    inspectedTooth !== null &&
    canMarkTooth(classOption, inspectedTooth, pickerGroupId) &&
    toothFindings.some((finding) => finding.classId === classOption.id && finding.conditionId === condition.id);

  // Laid out as a strip above the model: sections side by side, each class a
  // column with its red drawing on top and its blue one below, so every
  // drawing is in view at once without making the page tall.
  // The how-to line and colour key (ClassPickerHelp) are shown by the page
  // in its header row, so the strip starts with the sections and its
  // heading is for screen readers only.
  // The strip is a container (@container): on a wide strip (@6xl, 72rem,
  // enough for all four sections plus a readable bar) a double-clicked
  // tooth's bar sits to the right of the sections, in room that is empty
  // anyway; on a narrower strip it goes on a line above them. It switches
  // on the strip's own width, not the screen's, because the sidebar open or
  // closed changes how wide the strip is.
  return (
    <section aria-label="Choose a finding" className={`${panelClass} @container px-3 py-2`}>
      <h2 className="sr-only">Choose a finding</h2>
      <div className="flex flex-col gap-2 @6xl:flex-row @6xl:items-start @6xl:gap-5">
        {inspectedTooth !== null && (
          <div className="min-w-0 @6xl:order-last @6xl:flex-1">
            <InspectedToothBar toothNumber={inspectedTooth} toothFindings={toothFindings} onClose={onCloseInspection} />
          </div>
        )}

        <div className="flex flex-wrap gap-x-5 gap-y-2">
          {/* Children have no premolars, so no baby tooth takes the
              Premolars drawings (canMarkTooth): the section is left out
              rather than offering drawings that can't be placed. */}
          {PICKER_GROUPS.filter(
            (pickerGroup) => !(dentition === "baby" && pickerGroup.id === "premolar")
          ).map((pickerGroup) => (
            <PickerSection
              key={pickerGroup.id}
              pickerGroup={pickerGroup}
              arch={arch}
              selected={selected}
              onSelect={onSelect}
              isOnTooth={isOnTooth}
              inspectedTooth={inspectedTooth}
              isReadOnly={isReadOnly}
            />
          ))}
        </div>
      </div>
    </section>
  );
}

// How to use the picker and which row is which. The page shows it in its
// header row, next to the title, so the strip itself spends no height on it.
export function ClassPickerHelp() {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
      {/* Starts with "Pick a drawing" because the strip's visible heading
          ("Choose a finding") that this line used to follow is gone. Kept
          short so title, line and key fit one row on a 1366px laptop. */}
      <p className="text-sm text-gray-600">
        <span className="pointer-coarse:hidden">Pick a drawing, then a tooth. Hold Shift for several; Esc clears.</span>
        <span className="hidden pointer-coarse:inline">Pick a drawing, then tap a tooth.</span>
      </p>
      <ConditionLegend />
    </div>
  );
}

// The strip has no row labels (they would not repeat when sections wrap to a
// second line), so this key says which colour is which condition. No "top
// row" / "bottom row" words: the drawings are red and blue themselves, so
// the colour already says which row is which. Square swatches, to echo the
// drawings' marks rather than look like status dots. The Filipino term stays
// next to each clinical name, in grey.
function ConditionLegend() {
  return (
    <p className="flex flex-wrap gap-x-4 text-sm text-gray-600">
      {CONDITIONS.map((condition) => (
        <span key={condition.id} className="flex items-center gap-1.5">
          <span aria-hidden="true" className="h-3 w-3 rounded-[2px]" style={{ backgroundColor: condition.color }} />
          <span>
            <span className="font-medium" style={{ color: condition.color }}>{condition.label}</span> {condition.localTerm}
          </span>
        </span>
      ))}
    </p>
  );
}

// A heading ("Premolars"), then one column per class in that section.
function PickerSection({ pickerGroup, arch, selected, onSelect, isOnTooth, inspectedTooth, isReadOnly }) {
  return (
    <div role="group" aria-label={pickerGroup.label}>
      <h3 className="pb-1 text-sm font-medium text-gray-600">{pickerGroup.label}</h3>
      {pickerGroup.isExtraction ? (
        // Two worded buttons, one above the other like a class's red and
        // blue drawings, under the same kind of heading.
        <div className="flex flex-col gap-1">
          {EXTRACTION_CONDITIONS.map((condition) => (
            <ExtractionButton
              key={condition.id}
              condition={condition}
              pickerGroup={pickerGroup}
              isSelected={
                selected?.classId === condition.classId &&
                selected?.conditionId === condition.id &&
                selected?.pickerGroupId === pickerGroup.id
              }
              isOnTooth={isOnTooth(findClassOption(condition.classId), condition, pickerGroup.id)}
              inspectedTooth={inspectedTooth}
              onSelect={onSelect}
              isReadOnly={isReadOnly}
            />
          ))}
        </div>
      ) : (
      // flex-wrap: on a phone the six Front teeth columns are wider than
      // the strip, so they wrap instead of pushing the page sideways.
      <div className="flex flex-wrap gap-1">
        {pickerGroup.classIds.map((classId) => (
          <FindingColumn
            key={classId}
            classOption={findClassOption(classId)}
            pickerGroup={pickerGroup}
            arch={arch}
            selected={selected}
            onSelect={onSelect}
            isOnTooth={isOnTooth}
            inspectedTooth={inspectedTooth}
            isReadOnly={isReadOnly}
          />
        ))}
      </div>
      )}
    </div>
  );
}

// "Missing" or "For extraction", written in the extraction red. Same states
// as a drawing (FindingButton): a thick dark ring when chosen, a light
// background and a check badge when it is on the double-clicked tooth, and
// disabled on a read-only chart. No drawing: the dentist's sheets have none.
function ExtractionButton({ condition, pickerGroup, isSelected, isOnTooth, inspectedTooth, onSelect, isReadOnly }) {
  const label = `${pickerGroup.label}: ${condition.label}${isOnTooth ? `, on tooth ${inspectedTooth}` : ""}`;
  return (
    <button
      type="button"
      onClick={() => onSelect({ classId: condition.classId, conditionId: condition.id, pickerGroupId: pickerGroup.id })}
      aria-label={label}
      title={label}
      aria-pressed={isSelected}
      disabled={isReadOnly}
      style={{ color: condition.color, ...(isOnTooth ? { backgroundColor: condition.hintColor } : {}) }}
      className={`relative h-11 rounded-lg border border-gray-300 bg-white px-3 text-sm font-semibold whitespace-nowrap cursor-pointer transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00685F] disabled:cursor-not-allowed ${
        isOnTooth ? "" : "disabled:opacity-50"
      } ${isSelected ? "ring-2 ring-offset-1 ring-gray-900" : "enabled:hover:bg-gray-100"}`}
    >
      {condition.buttonLabel}
      {isOnTooth && (
        <span
          aria-hidden="true"
          className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full text-white"
          style={{ backgroundColor: condition.color }}
        >
          <Check className="h-3.5 w-3.5" strokeWidth={3} />
        </span>
      )}
    </button>
  );
}

// "class-2-mesial-caries-premolar-lower.png". With "Both" shown, the
// Premolars section uses the upper drawings.
function thumbnailFileFor(classOption, condition, pickerGroup, arch) {
  const baseName = `${classOption.thumbnail ?? classOption.id}-${condition.id}`;
  if (!pickerGroup.premolarDrawings) return `${THUMBNAIL_FOLDER}/${baseName}.png`;
  const archWord = arch === "lower" ? "lower" : "upper";
  return `${THUMBNAIL_FOLDER}/${baseName}-premolar-${archWord}.png`;
}

// "Tooth 16: Class 1 caries, Class 5 restoration" with a close button.
// role="status" so screen readers announce it when a tooth is double-clicked.
function InspectedToothBar({ toothNumber, toothFindings, onClose }) {
  const summary =
    toothFindings.length === 0
      ? "No findings yet."
      : toothFindings
          .map((finding) => describeFinding(finding.classId, finding.conditionId))
          .join(", ");
  return (
    <div role="status" className="flex w-full items-start gap-2 rounded-lg bg-gray-50 p-2 text-sm">
      <p className="flex-1">
        <span className="font-semibold">Tooth {toothNumber}:</span> {summary}
      </p>
      <button type="button" onClick={onClose} aria-label={`Stop showing tooth ${toothNumber}`} className={rowActionButtonClass}>
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}

// One class: its short name ("2 MD", full name on hover), then its red and
// blue drawings as buttons, one above the other.
function FindingColumn({ classOption, pickerGroup, arch, selected, onSelect, isOnTooth, inspectedTooth, isReadOnly }) {
  return (
    <div className="flex flex-col items-center gap-1">
      <span title={classOption.label} className="text-sm font-medium text-gray-700">
        {classOption.shortLabel}
      </span>
      {CONDITIONS.map((condition) => (
        <FindingButton
          key={condition.id}
          classOption={classOption}
          condition={condition}
          pickerGroup={pickerGroup}
          isSelected={
            selected?.classId === classOption.id &&
            selected?.conditionId === condition.id &&
            selected?.pickerGroupId === pickerGroup.id
          }
          isOnTooth={isOnTooth(classOption, condition, pickerGroup.id)}
          inspectedTooth={inspectedTooth}
          thumbnailFile={thumbnailFileFor(classOption, condition, pickerGroup, arch)}
          onSelect={onSelect}
          isReadOnly={isReadOnly}
        />
      ))}
    </div>
  );
}

// The chosen drawing gets a thick dark ring. A drawing already on the
// double-clicked tooth gets a light background in its colour and a check
// badge, so "chosen" and "already on the tooth" never look the same.
// The label names the section, because Class 1 and 2 appear in two of them.
// isReadOnly: the button is disabled and dimmed, except a drawing that is on
// the double-clicked tooth, which keeps full strength so its highlight still
// reads on a read-only chart.
function FindingButton({ classOption, condition, pickerGroup, isSelected, isOnTooth, inspectedTooth, thumbnailFile, onSelect, isReadOnly }) {
  const label = `${pickerGroup.label}: ${classOption.label}, ${condition.label}${isOnTooth ? `, on tooth ${inspectedTooth}` : ""}`;
  return (
    <button
      type="button"
      onClick={() => onSelect({ classId: classOption.id, conditionId: condition.id, pickerGroupId: pickerGroup.id })}
      aria-label={label}
      title={label}
      aria-pressed={isSelected}
      disabled={isReadOnly}
      style={isOnTooth ? { backgroundColor: condition.hintColor } : undefined}
      className={`relative h-11 w-14 rounded-lg bg-white cursor-pointer transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00685F] disabled:cursor-not-allowed ${
        isOnTooth ? "" : "disabled:opacity-50"
      } ${isSelected ? "ring-2 ring-offset-1 ring-gray-900" : "enabled:hover:bg-gray-100"}`}
    >
      <Image
        src={thumbnailFile}
        alt=""
        fill
        sizes="56px"
        className="object-contain p-0.5"
      />
      {isOnTooth && (
        <span
          aria-hidden="true"
          className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full text-white"
          style={{ backgroundColor: condition.color }}
        >
          <Check className="h-3.5 w-3.5" strokeWidth={3} />
        </span>
      )}
    </button>
  );
}
