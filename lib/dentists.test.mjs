// The dentist dropdown's choices (lib/dentists.js), including a name typed
// by hand on an older record, which must stay selectable when editing.
// Run with: node --test lib/dentists.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { DENTISTS, dentistOptions, PREVIOUS_ENTRY_SUFFIX } from "./dentists.js";

test("the clinic's two dentists, exactly as they're saved", () => {
  assert.deepEqual(DENTISTS, ["Dr. Feliza Joy C. Taroy", "Dr. Justin Louis F. Valerio"]);
});

test("a new form (nothing chosen): only the listed dentists", () => {
  for (const empty of ["", null, undefined, "   "]) {
    assert.deepEqual(
      dentistOptions(empty).map((option) => option.value),
      DENTISTS,
    );
  }
});

test("a record with a listed dentist: no extra choice", () => {
  const options = dentistOptions("Dr. Justin Louis F. Valerio");
  assert.deepEqual(options.map((option) => option.value), DENTISTS);
  assert.ok(options.every((option) => !option.isPrevious));
});

test("an older record's typed name stays selectable, marked as a previous entry", () => {
  for (const legacy of ["Dr. Johnny", "asdawd"]) {
    const options = dentistOptions(legacy);
    assert.equal(options.length, DENTISTS.length + 1);
    // Its value is the saved text unchanged, so saving the form keeps it.
    assert.deepEqual(options[0], { value: legacy, label: `${legacy}${PREVIOUS_ENTRY_SUFFIX}`, isPrevious: true });
    assert.equal(options[0].label, `${legacy} (previous entry)`);
    assert.deepEqual(options.slice(1).map((option) => option.value), DENTISTS);
  }
});

test("once a listed dentist is chosen, the previous entry is gone", () => {
  // The form's value changes from the typed name to a listed one; the
  // choices are worked out from the current value.
  assert.equal(dentistOptions("Dr. Johnny").length, DENTISTS.length + 1);
  assert.equal(dentistOptions(DENTISTS[0]).length, DENTISTS.length);
});
