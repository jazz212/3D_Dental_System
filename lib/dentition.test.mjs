// Which teeth model a patient gets on a date (lib/dentition.js).
// Run with: node --test lib/dentition.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { dentitionOn } from "./dentition.js";

// Turns 7 on 17 Dec 2026. The stored age disagrees on purpose, to show the
// birth date wins.
const CHILD = { dateOfBirth: "2019-12-17", age: 30 };

test("the day before the 7th birthday is still baby teeth", () => {
  assert.equal(dentitionOn("2026-12-16", CHILD), "baby");
});

test("the 7th birthday switches to adult teeth", () => {
  assert.equal(dentitionOn("2026-12-17", CHILD), "adult");
});

test("an old chart date shows the teeth the patient had then", () => {
  const grownUp = { dateOfBirth: "2000-05-10", age: 26 };
  assert.equal(dentitionOn("2005-03-01", grownUp), "baby");
  assert.equal(dentitionOn("2026-12-17", grownUp), "adult");
});

test("without a birth date the stored age decides", () => {
  assert.equal(dentitionOn("2026-12-17", { dateOfBirth: null, age: 6 }), "baby");
  assert.equal(dentitionOn("2026-12-17", { dateOfBirth: null, age: 7 }), "adult");
});

test("with neither a birth date nor an age, adult teeth are shown", () => {
  assert.equal(dentitionOn("2026-12-17", { dateOfBirth: null, age: null }), "adult");
  assert.equal(dentitionOn("2026-12-17", null), "adult");
});
