// Checks the tooth rules for the adult and baby 3D charts, and that every
// preset name they ask for exists in presets.json.
// Run with: node --test lib/cavityClasses.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  CLASS_OPTIONS,
  COMPUTED_PRESET_NAMES,
  canMarkTooth,
  describeFinding,
  findClassOption,
  findCondition,
  isBabyTooth,
  isLowerTooth,
  presetNamesFor,
  toothTypeOf,
} from "./cavityClasses.js";
import { ageInYears } from "./age.js";

const presetManifest = JSON.parse(
  readFileSync(new URL("../public/models/bodyparts3d/presets.json", import.meta.url), "utf8")
);

// FDI numbers of one quadrant: teethOf(1, 8) -> [11, 12, ..., 18].
function teethOf(quadrant, lastPosition) {
  const numbers = [];
  for (let position = 1; position <= lastPosition; position++) numbers.push(quadrant * 10 + position);
  return numbers;
}

const UPPER_ADULT_TEETH = [...teethOf(1, 8), ...teethOf(2, 8)];
const LOWER_ADULT_TEETH = [...teethOf(3, 8), ...teethOf(4, 8)];
const UPPER_BABY_TEETH = [...teethOf(5, 5), ...teethOf(6, 5)];
const LOWER_BABY_TEETH = [...teethOf(7, 5), ...teethOf(8, 5)];

test("isLowerTooth: adult teeth 11-48 as before", () => {
  for (const toothNumber of UPPER_ADULT_TEETH) assert.equal(isLowerTooth(toothNumber), false, `tooth ${toothNumber}`);
  for (const toothNumber of LOWER_ADULT_TEETH) assert.equal(isLowerTooth(toothNumber), true, `tooth ${toothNumber}`);
});

test("isLowerTooth: baby 51-55 and 61-65 are upper, 71-75 and 81-85 lower", () => {
  for (const toothNumber of UPPER_BABY_TEETH) assert.equal(isLowerTooth(toothNumber), false, `tooth ${toothNumber}`);
  for (const toothNumber of LOWER_BABY_TEETH) assert.equal(isLowerTooth(toothNumber), true, `tooth ${toothNumber}`);
});

test("isBabyTooth: quadrants 5-8 are baby teeth, 1-4 adult", () => {
  for (const toothNumber of [51, 55, 61, 65, 71, 75, 81, 85]) assert.equal(isBabyTooth(toothNumber), true, `tooth ${toothNumber}`);
  for (const toothNumber of [11, 18, 21, 38, 48]) assert.equal(isBabyTooth(toothNumber), false, `tooth ${toothNumber}`);
});

test("toothTypeOf: adult 4-5 are premolars, baby 4-5 (D, E) are molars", () => {
  for (const toothNumber of [14, 15, 44, 45]) assert.equal(toothTypeOf(toothNumber), "premolar", `tooth ${toothNumber}`);
  for (const toothNumber of [54, 55, 64, 65, 74, 75, 84, 85]) {
    assert.equal(toothTypeOf(toothNumber), "molar", `tooth ${toothNumber}`);
  }
  for (const toothNumber of [51, 52, 53]) assert.equal(toothTypeOf(toothNumber), "anterior", `tooth ${toothNumber}`);
});

test("presetNamesFor: Class 1 on baby teeth", () => {
  assert.deepEqual(presetNamesFor("class-1", 51), ["class1_lingual_pit"]);
  assert.deepEqual(presetNamesFor("class-1", 71), []);
  assert.deepEqual(presetNamesFor("class-1", 55), ["class1"]);
});

test("canMarkTooth: a baby molar takes the Molars drawings, not the Premolars ones", () => {
  const classTwoMesial = findClassOption("class-2-mesial");
  assert.equal(canMarkTooth(classTwoMesial, 54, "molar"), true);
  assert.equal(canMarkTooth(classTwoMesial, 54, "premolar"), false);
});

// Wisdom teeth (x8) have no entry of their own: they use the second molar's.
const CHARTED_TEETH = [...UPPER_ADULT_TEETH, ...LOWER_ADULT_TEETH, ...UPPER_BABY_TEETH, ...LOWER_BABY_TEETH];

test("presets.json has every preset the rules ask for, on every tooth", () => {
  const entriesByNumber = new Map(presetManifest.teeth.map((entry) => [entry.fdi, entry]));
  for (const toothNumber of CHARTED_TEETH) {
    const isWisdomTooth = toothNumber % 10 === 8;
    const entry = entriesByNumber.get(isWisdomTooth ? toothNumber - 1 : toothNumber);
    assert.ok(entry, `presets.json has no entry for tooth ${toothNumber}`);
    for (const classOption of CLASS_OPTIONS) {
      for (const presetName of presetNamesFor(classOption.id, toothNumber)) {
        // The whole tooth and its crown are worked out by the viewer, not
        // stored in presets.json.
        if (COMPUTED_PRESET_NAMES.includes(presetName)) continue;
        assert.ok(entry.presets[presetName], `tooth ${toothNumber} has no preset ${presetName} (${classOption.id})`);
      }
    }
  }
});

test("presets.json baby entries: 9 upper front, 8 lower front, 6 molar presets, none empty", () => {
  const babyEntries = presetManifest.teeth.filter((entry) => entry.dentition === "baby");
  assert.equal(babyEntries.length, 20);
  for (const entry of babyEntries) {
    const toothType = toothTypeOf(entry.fdi);
    let expectedCount = 6;
    if (toothType === "anterior") expectedCount = isLowerTooth(entry.fdi) ? 8 : 9;
    const presetNames = Object.keys(entry.presets);
    assert.equal(presetNames.length, expectedCount, `tooth ${entry.fdi}`);
    for (const presetName of presetNames) {
      assert.ok(entry.presets[presetName].length >= 1, `tooth ${entry.fdi} preset ${presetName} covers no triangles`);
    }
  }
});

// The chart picks baby or adult teeth from the age on the chart's date.
test("ageInYears on a chart date: turns 7 on the birthday, null before birth", () => {
  assert.equal(ageInYears("2019-06-15", new Date("2026-06-14T00:00")), 6);
  assert.equal(ageInYears("2019-06-15", new Date("2026-06-15T00:00")), 7);
  assert.equal(ageInYears("2019-06-15", new Date("2019-06-14T00:00")), null);
});

test("describeFinding: extraction marks have their own names", () => {
  assert.equal(describeFinding("whole-tooth", "extracted"), "Missing (extracted)");
  assert.equal(describeFinding("crown", "planned_extraction"), "For extraction (remnants)");
});

test("describeFinding: cavity classes read as class then condition", () => {
  assert.equal(describeFinding("class-2-mesial", "caries"), "Class 2 Mesial caries");
  assert.equal(describeFinding("class-5-facial", "restoration"), "Class 5 Facial restoration");
});

test("describeFinding: unknown ids are shown as they are", () => {
  assert.equal(describeFinding("class-9", "mystery"), "class-9 mystery");
});

test("presetNamesFor: extraction marks use the computed whole_tooth and crown", () => {
  for (const toothNumber of [11, 16, 41, 54, 75]) {
    assert.deepEqual(presetNamesFor("whole-tooth", toothNumber), ["whole_tooth"], `tooth ${toothNumber}`);
    assert.deepEqual(presetNamesFor("crown", toothNumber), ["crown"], `tooth ${toothNumber}`);
  }
});

test("canMarkTooth: the Extraction section takes any tooth", () => {
  for (const toothNumber of [11, 14, 16, 41, 53, 85]) {
    assert.equal(canMarkTooth(findClassOption("whole-tooth"), toothNumber, "extraction"), true, `tooth ${toothNumber}`);
    assert.equal(canMarkTooth(findClassOption("crown"), toothNumber, "extraction"), true, `tooth ${toothNumber}`);
  }
});

test("findCondition: extraction conditions are found, with the see-through flag on Missing only", () => {
  assert.equal(findCondition("extracted").isSeeThrough, true);
  assert.equal(Boolean(findCondition("planned_extraction").isSeeThrough), false);
  assert.notEqual(findCondition("extracted").color, findCondition("caries").color);
});
