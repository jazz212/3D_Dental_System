// The findings staff can mark on the 3D chart, taken from the class sheets
// the clinic's dentist sent (G.V. Black cavity classes). Every class comes
// in two colours: red for caries, blue for a restoration.

// color: the 3D presets' own red and blue (presets.json "colors").
// hintColor: the light tint on teeth that can take this finding while it is
// chosen. Picked by rendering candidates on a tooth under the viewer's
// lights: a light red with a touch of warmth (plain light reds look pink in
// 3D) and Tailwind blue-300 (indigo tints looked violet).
export const CONDITIONS = [
  { id: "caries", label: "Caries", localTerm: "Bulok / Sira", color: "#EE3B36", hintColor: "#F99B93" },
  { id: "restoration", label: "Restoration", localTerm: "Pasta", color: "#24109F", hintColor: "#93C5FD" },
];

// A dark red, well apart from the caries red, as the clinic's dentist asked:
// "a different shade" so an extraction is never read as a cavity.
export const EXTRACTION_RED = "#7F1D1D";

// The two extraction marks. Each has one fixed area of the tooth (classId),
// unlike caries and restoration, which go on a cavity class:
// - Missing: the tooth is already gone. The whole tooth is drawn in the
//   extraction red and see-through, so from the biting-side view it doesn't
//   look like a tooth for extraction (whose crown is the same red, solid).
// - For extraction: remnants are still there and need removal; only the
//   crown is red.
// The ids match the database's checks (dental_chart_findings_class_fits_condition).
export const EXTRACTION_CONDITIONS = [
  {
    id: "extracted",
    classId: "whole-tooth",
    label: "Missing (extracted)",
    buttonLabel: "Missing",
    color: EXTRACTION_RED,
    hintColor: "#D9A3A3",
    isSeeThrough: true,
  },
  {
    id: "planned_extraction",
    classId: "crown",
    label: "For extraction (remnants)",
    buttonLabel: "For extraction",
    color: EXTRACTION_RED,
    hintColor: "#D9A3A3",
  },
];

export function isExtractionCondition(conditionId) {
  return EXTRACTION_CONDITIONS.some((condition) => condition.id === conditionId);
}

// appliesTo: which teeth the class exists for on the dentist's sheets.
// "back" = premolars and molars, "front" = incisors and canines,
// "allButLowerFront" = every tooth but the lower incisors and canines
// (front teeth only have a Class 1 pit on the upper arch).
// shortLabel: the column heading in the picker strip ("2 MD").
// thumbnail: the picker drawing, when it isn't named after the id.
export const CLASS_OPTIONS = [
  { id: "class-1", label: "Class 1", shortLabel: "1", appliesTo: "allButLowerFront" },
  { id: "class-2-mesial", label: "Class 2 Mesial", shortLabel: "2 M", appliesTo: "back" },
  { id: "class-2-distal", label: "Class 2 Distal", shortLabel: "2 D", appliesTo: "back" },
  { id: "class-2-mesial-distal", label: "Class 2 Mesial and Distal", shortLabel: "2 MD", appliesTo: "back" },
  { id: "class-3-mesial", label: "Class 3 Mesial", shortLabel: "3 M", appliesTo: "front" },
  { id: "class-3-distal", label: "Class 3 Distal", shortLabel: "3 D", appliesTo: "front" },
  { id: "class-3-mesial-distal", label: "Class 3 Mesial and Distal", shortLabel: "3 MD", appliesTo: "front" },
  { id: "class-4-mesial", label: "Class 4 Mesial", shortLabel: "4 M", appliesTo: "front" },
  { id: "class-4-distal", label: "Class 4 Distal", shortLabel: "4 D", appliesTo: "front" },
  { id: "class-4-mesial-distal", label: "Class 4 Mesial and Distal", shortLabel: "4 MD", appliesTo: "front" },
  { id: "class-5-facial", label: "Class 5 Facial", shortLabel: "5 F", appliesTo: "all", thumbnail: "class-5" },
  { id: "class-5-lingual", label: "Class 5 Lingual", shortLabel: "5 L", appliesTo: "all", thumbnail: "class-5" },
  // The extraction marks' areas (see EXTRACTION_CONDITIONS); every tooth has both.
  { id: "whole-tooth", label: "Whole tooth", shortLabel: "Whole", appliesTo: "all" },
  { id: "crown", label: "Crown", shortLabel: "Crown", appliesTo: "all" },
];

// Presets the 3D viewer works out from the tooth itself instead of reading
// presets.json: every triangle, and the triangles of the crown.
export const COMPUTED_PRESET_NAMES = ["whole_tooth", "crown"];

// The picker's sections, grouped by the teeth they go on (G.V. Black).
// Class 1 and 2 are listed twice, under Molars and under Premolars, because
// the dentist drew them on both kinds of tooth; the section a drawing is
// picked from also decides which teeth it can go on. Saved findings keep the
// plain class id ("class-1"), so the 3D marks don't depend on the section.
// premolarDrawings: the section shows the dentist's premolar drawings
// ("...-premolar-upper.png" / "...-premolar-lower.png").
const BACK_TOOTH_CLASS_IDS = ["class-1", "class-2-mesial", "class-2-distal", "class-2-mesial-distal"];

export const PICKER_GROUPS = [
  { id: "molar", label: "Molars", classIds: BACK_TOOTH_CLASS_IDS },
  { id: "premolar", label: "Premolars", classIds: BACK_TOOTH_CLASS_IDS, premolarDrawings: true },
  {
    id: "front",
    label: "Front teeth",
    classIds: [
      "class-3-mesial",
      "class-3-distal",
      "class-3-mesial-distal",
      "class-4-mesial",
      "class-4-distal",
      "class-4-mesial-distal",
    ],
  },
  { id: "any", label: "Any tooth", classIds: ["class-5-facial", "class-5-lingual"] },
  // Shown as two worded buttons (EXTRACTION_CONDITIONS), not drawings: the
  // dentist's sheets have no drawing for these.
  { id: "extraction", label: "Extraction", isExtraction: true, classIds: [] },
];

export function findCondition(conditionId) {
  return [...CONDITIONS, ...EXTRACTION_CONDITIONS].find((condition) => condition.id === conditionId);
}

export function findClassOption(classId) {
  return CLASS_OPTIONS.find((option) => option.id === classId);
}

// A finding's name, the same everywhere it is shown: "Class 2 Mesial caries",
// or "Missing (extracted)" for an extraction mark, which names its own area.
// An id this code doesn't know (a class added or renamed later) is shown as
// it is instead of breaking the screen.
export function describeFinding(classId, conditionId) {
  const condition = findCondition(conditionId);
  if (condition && isExtractionCondition(conditionId)) return condition.label;
  const classOption = findClassOption(classId);
  const classText = classOption ? classOption.label : classId;
  const conditionText = condition ? condition.label.toLowerCase() : conditionId;
  return `${classText} ${conditionText}`;
}

// FDI numbers: the tens digit is the quadrant, the ones digit the position
// from the middle. Adult teeth are quadrants 1-2 (upper) and 3-4 (lower):
// 1-3 front teeth, 4-5 premolars, 6-8 molars. Baby teeth are quadrants 5-6
// (upper) and 7-8 (lower): 1-3 front teeth (A-C) and 4-5 molars (D-E),
// because children have no premolars.
const BABY_QUADRANTS = [5, 6, 7, 8];
const LOWER_QUADRANTS = [3, 4, 7, 8];

const quadrantOf = (toothNumber) => Math.floor(toothNumber / 10);

export function toothTypeOf(toothNumber) {
  const position = toothNumber % 10;
  if (position <= 3) return "anterior";
  if (position <= 5) return BABY_QUADRANTS.includes(quadrantOf(toothNumber)) ? "molar" : "premolar";
  return "molar";
}

export const isLowerTooth = (toothNumber) => LOWER_QUADRANTS.includes(quadrantOf(toothNumber));

export const isBabyTooth = (toothNumber) => BABY_QUADRANTS.includes(quadrantOf(toothNumber));

export function classAppliesToTooth(classOption, toothNumber) {
  const isFrontTooth = toothTypeOf(toothNumber) === "anterior";
  if (classOption.appliesTo === "back") return !isFrontTooth;
  if (classOption.appliesTo === "front") return isFrontTooth;
  if (classOption.appliesTo === "allButLowerFront") return !(isFrontTooth && isLowerTooth(toothNumber));
  return true;
}

// The one rule for "can this tooth take the drawing picked from this picker
// section", used both to tint the teeth and to accept a click. Class 1 on an
// upper front tooth (the lingual pit) has no drawing of its own yet, so it
// stays with the Molars section, as it was before the sections were split.
export function canMarkTooth(classOption, toothNumber, pickerGroupId) {
  if (!classAppliesToTooth(classOption, toothNumber)) return false;
  const toothType = toothTypeOf(toothNumber);
  if (pickerGroupId === "premolar") return toothType === "premolar";
  if (pickerGroupId === "molar") return toothType !== "premolar";
  return true;
}

// "premolars": the teeth a picker section's drawing can go on, for the note
// shown when a click doesn't fit (see canMarkTooth).
export function markableTeethText(classOption, pickerGroupId) {
  if (pickerGroupId === "premolar") return "premolars";
  if (pickerGroupId === "molar") return classOption.id === "class-1" ? "molars and upper front teeth" : "molars";
  if (pickerGroupId === "front") return "front teeth (incisors and canines)";
  return "any tooth";
}

// The 3D presets (public/models/bodyparts3d/presets.json) that show a class
// on a tooth: "class-2-mesial-distal" -> ["class2_mesial_distal"]. Class 1
// is the fissures on back teeth and the lingual pit on upper front teeth.
// Returns [] where the class doesn't exist (see classAppliesToTooth).
export function presetNamesFor(classId, toothNumber) {
  const classOption = findClassOption(classId);
  if (!classOption || !classAppliesToTooth(classOption, toothNumber)) return [];
  if (classId === "whole-tooth") return ["whole_tooth"];
  if (classId === "crown") return ["crown"];
  if (classId === "class-1") {
    return [toothTypeOf(toothNumber) === "anterior" ? "class1_lingual_pit" : "class1"];
  }
  const [, classNumber, ...sideWords] = classId.split("-");
  return [`class${classNumber}_${sideWords.join("_")}`];
}
