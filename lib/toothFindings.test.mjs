// The placing rules for one tooth, including the extraction marks.
// Run with: node --test lib/toothFindings.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { placeOnTooth } from "./toothFindings.js";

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
