// Every dropdown's "Select..." placeholder is only the closed box's hint:
// an <option value=""> must be disabled and hidden, so the open list holds
// only real choices. The exceptions are empty values that ARE a choice:
// the Patient Records filters' "Any", the image type "General image",
// Edit patient details' "Not recorded", which clears the sex or civil status,
// and Diagnostic Tests' "Not tested".
// Checks the source, since the forms have no browser tests.
// Run with: node --test lib/dropdownPlaceholders.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const APP_DIR = new URL("../app/", import.meta.url);
const REAL_EMPTY_CHOICES = new Set(["Any", "General image", "Not recorded", "Not tested"]);

function sourceFiles(dirUrl) {
  return readdirSync(dirUrl, { recursive: true })
    .filter((name) => name.endsWith(".js"))
    .map((name) => ({ name, text: readFileSync(new URL(join(".", name).replace(/\\/g, "/"), dirUrl), "utf8") }));
}

// Every <option value=""...>label</option> in the app.
function emptyValueOptions() {
  const found = [];
  for (const file of sourceFiles(APP_DIR)) {
    for (const match of file.text.matchAll(/<option\s+value=""([^>]*)>([\s\S]*?)<\/option>/g)) {
      found.push({ file: file.name, attributes: match[1], label: match[2].trim() });
    }
  }
  return found;
}

test("the check finds the dropdowns (guards against a regex that matches nothing)", () => {
  assert.ok(emptyValueOptions().length >= 8);
});

test("every empty-value option is a hidden placeholder, or a real choice on the allow list", () => {
  const problems = emptyValueOptions().filter(
    (option) =>
      !REAL_EMPTY_CHOICES.has(option.label) &&
      !(/\bdisabled\b/.test(option.attributes) && /\bhidden\b/.test(option.attributes)),
  );
  assert.deepEqual(problems, [], "placeholder options still in an open list");
});

test("the real empty choices stay choosable (not hidden)", () => {
  const realChoices = emptyValueOptions().filter((option) => REAL_EMPTY_CHOICES.has(option.label));
  assert.ok(realChoices.length >= 3);
  for (const option of realChoices) assert.doesNotMatch(option.attributes, /\bhidden\b/);
});

test("the dentist dropdown uses the hidden placeholder", () => {
  const dentist = emptyValueOptions().filter((option) => option.file.endsWith("DentistSelect.js"));
  assert.equal(dentist.length, 1);
  assert.match(dentist[0].attributes, /disabled hidden/);
  assert.equal(dentist[0].label, "Select dentist");
});
