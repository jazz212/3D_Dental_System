// What staff are told about a birth date (lib/age.js birthDateProblem).
// Run with: node --test lib/age.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { birthDateProblem } from "./age.js";

const TODAY = new Date("2026-12-17T00:00");

test("a birth date is required", () => {
  assert.equal(birthDateProblem("", TODAY), "Enter the patient's birth date.");
  assert.equal(birthDateProblem(null, TODAY), "Enter the patient's birth date.");
});

test("an impossible or half-typed date is not valid", () => {
  assert.equal(birthDateProblem("2025-02-30", TODAY), "Enter a valid birth date.");
  assert.equal(birthDateProblem("1999-03", TODAY), "Enter a valid birth date.");
});

test("tomorrow is in the future, today is fine (a newborn)", () => {
  assert.equal(birthDateProblem("2026-12-18", TODAY), "Birth date can't be in the future.");
  assert.equal(birthDateProblem("2026-12-17", TODAY), null);
});

test("over 120 years old is probably a typo, exactly 120 is accepted", () => {
  assert.equal(birthDateProblem("1905-12-17", TODAY), "Check the birth date.");
  assert.equal(birthDateProblem("1905-12-18", TODAY), null);
  assert.equal(birthDateProblem("1906-12-17", TODAY), null);
});

test("an ordinary birth date has no problem", () => {
  assert.equal(birthDateProblem("1999-03-04", TODAY), null);
});
