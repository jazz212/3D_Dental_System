// The placing rules for one tooth, including the extraction marks.
// Run with: node --test lib/toothFindings.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { findingKey, newestPlacedFirst, placeOnTooth } from "./toothFindings.js";

const MISSING = { classId: "whole-tooth", conditionId: "extracted" };
const FOR_EXTRACTION = { classId: "crown", conditionId: "planned_extraction" };
const CLASS_1_CARIES = { classId: "class-1", conditionId: "caries" };

// Saved findings carry their tooth number; placeOnTooth gets the tooth's own.
const onTooth = (toothNumber, ...findings) => findings.map((finding) => ({ ...finding, toothNumber }));

test("Missing on an empty tooth is simply added", () => {
  const result = placeOnTooth([], 21, MISSING);
  assert.deepEqual(result.findings, [MISSING]);
  assert.equal(result.change, "added");
});

test("Missing replaces every other finding on the tooth", () => {
  const existing = onTooth(16, CLASS_1_CARIES, { classId: "class-5-facial", conditionId: "restoration" });
  const result = placeOnTooth(existing, 16, MISSING);
  assert.deepEqual(result.findings, [MISSING]);
  assert.equal(result.change, "combined");
});

test("Missing on a tooth that is already Missing changes nothing", () => {
  const result = placeOnTooth(onTooth(21, MISSING), 21, MISSING);
  assert.deepEqual(result.findings, [MISSING]);
  assert.equal(result.change, "unchanged");
});

test("For extraction replaces Missing", () => {
  const result = placeOnTooth(onTooth(11, MISSING), 11, FOR_EXTRACTION);
  assert.deepEqual(result.findings, [FOR_EXTRACTION]);
  assert.equal(result.change, "combined");
});

test("A cavity finding on a Missing tooth replaces the Missing mark", () => {
  const result = placeOnTooth(onTooth(16, MISSING), 16, CLASS_1_CARIES);
  assert.deepEqual(result.findings, [CLASS_1_CARIES]);
  assert.equal(result.change, "combined");
});

test("Cavity classes still combine as before", () => {
  const result = placeOnTooth(onTooth(16, CLASS_1_CARIES), 16, { classId: "class-2-mesial", conditionId: "caries" });
  assert.deepEqual(result.findings, [{ classId: "class-2-mesial", conditionId: "caries" }]);
  assert.equal(result.change, "combined");
});

// newestPlacedFirst: the order of the 3D chart's "Marked findings" list.
// Saved findings in tooth order, as the database returns them.
const TOOTH_11 = { id: "a", toothNumber: 11, ...CLASS_1_CARIES };
const TOOTH_16 = { id: "b", toothNumber: 16, classId: "class-5-facial", conditionId: "restoration" };
const TOOTH_21 = { id: "c", toothNumber: 21, ...MISSING };
const TOOTH_36 = { id: "d", toothNumber: 36, classId: "class-2-mesial", conditionId: "caries" };
const savedInToothOrder = [TOOTH_11, TOOTH_16, TOOTH_21, TOOTH_36];
const idsOf = (findings) => findings.map((finding) => finding.id);

test("With nothing placed yet, the findings keep their order", () => {
  assert.deepEqual(idsOf(newestPlacedFirst(savedInToothOrder, [])), ["a", "b", "c", "d"]);
});

test("Placed findings come first, newest first; the rest keep their order", () => {
  const recentKeys = [findingKey(TOOTH_36), findingKey(TOOTH_16)];
  assert.deepEqual(idsOf(newestPlacedFirst(savedInToothOrder, recentKeys)), ["d", "b", "a", "c"]);
});

test("A key whose finding was removed is skipped", () => {
  const removed = { toothNumber: 47, classId: "class-1", conditionId: "restoration" };
  const recentKeys = [findingKey(removed), findingKey(TOOTH_21)];
  assert.deepEqual(idsOf(newestPlacedFirst(savedInToothOrder, recentKeys)), ["c", "a", "b", "d"]);
});

test("A finding placed twice counts where it is newest", () => {
  // Placed on 11, then 36, then on 11 again (after removing it): 11 is newest.
  const recentKeys = [findingKey(TOOTH_11), findingKey(TOOTH_36), findingKey(TOOTH_11)];
  assert.deepEqual(idsOf(newestPlacedFirst(savedInToothOrder, recentKeys)), ["a", "d", "b", "c"]);
});

test("A finding saved again under a new id keeps its place", () => {
  // The database re-inserts a tooth's findings on every save, with new ids.
  const recentKeys = [findingKey(TOOTH_36)];
  const afterSave = [TOOTH_11, TOOTH_16, TOOTH_21, { ...TOOTH_36, id: "d-saved" }];
  assert.deepEqual(idsOf(newestPlacedFirst(afterSave, recentKeys)), ["d-saved", "a", "b", "c"]);
});

test("The findings given are not changed", () => {
  const findings = [...savedInToothOrder];
  newestPlacedFirst(findings, [findingKey(TOOTH_36)]);
  assert.deepEqual(idsOf(findings), ["a", "b", "c", "d"]);
});
