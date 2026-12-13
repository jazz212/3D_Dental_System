// Finding a tooth's crown for the "For extraction" mark.
// Run with: node --test lib/toothCrown.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { crownFaceRanges } from "./toothCrown.js";

// A flat triangle at height z (along +Z).
const triangleAt = (z) => [0, 0, z, 1, 0, z, 0, 1, z];

test("triangles on the biting side of the gum line are the crown", () => {
  const positions = new Float32Array([0, 1, 2, 3].flatMap(triangleAt));
  // Triangle 1 is the gum line; up (+Z) is the biting side.
  assert.deepEqual(crownFaceRanges(positions, [[1, 1]], [0, 0, 1]), [[1, 3]]);
});

test("pointing down turns it round: the low triangles are the crown", () => {
  const positions = new Float32Array([0, 1, 2, 3].flatMap(triangleAt));
  assert.deepEqual(crownFaceRanges(positions, [[2, 1]], [0, 0, -1]), [[0, 3]]);
});

test("no gum line means no crown", () => {
  const positions = new Float32Array([0, 1].flatMap(triangleAt));
  assert.deepEqual(crownFaceRanges(positions, [], [0, 0, 1]), []);
});

// Binary STL: 80-byte header, triangle count, then 50 bytes per triangle
// (normal, three vertices, 2 spare bytes).
function readStlPositions(path) {
  const bytes = readFileSync(path);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const triangleCount = view.getUint32(80, true);
  const positions = new Float32Array(triangleCount * 9);
  for (let triangle = 0; triangle < triangleCount; triangle++) {
    for (let value = 0; value < 9; value++) {
      positions[triangle * 9 + value] = view.getFloat32(84 + triangle * 50 + 12 + value * 4, true);
    }
  }
  return positions;
}

test("baby tooth 54 (no frame, upper): a believable crown that holds the gum-line band", () => {
  const manifest = JSON.parse(readFileSync(new URL("../public/models/bodyparts3d/presets.json", import.meta.url), "utf8"));
  const entry = manifest.teeth.find((tooth) => tooth.fdi === 54);
  const positions = readStlPositions(new URL("../public/models/bodyparts3d/teeth/baby_54.stl", import.meta.url));
  const gumLine = [...entry.presets.class5_facial, ...entry.presets.class5_lingual];

  const crown = crownFaceRanges(positions, gumLine, [0, 0, -1]);
  const crownTriangles = new Set(crown.flatMap(([first, count]) => Array.from({ length: count }, (_, i) => first + i)));
  // Measured by height, not triangle count: the crown is modelled in more
  // detail than the roots, so it has most of the triangles (68% here).
  const heights = [];
  for (let vertex = 0; vertex < positions.length / 3; vertex++) heights.push(-positions[vertex * 3 + 2]);
  const top = Math.max(...heights);
  const bottom = Math.min(...heights);
  const crownBottom = Math.min(
    ...[...crownTriangles].map((triangle) => (heights[triangle * 3] + heights[triangle * 3 + 1] + heights[triangle * 3 + 2]) / 3)
  );
  const share = (top - crownBottom) / (top - bottom);
  assert.ok(share > 0.2 && share < 0.6, `crown is ${Math.round(share * 100)}% of the tooth's height`);
  for (const [first, count] of gumLine) {
    for (let triangle = first; triangle < first + count; triangle++) {
      assert.ok(crownTriangles.has(triangle), `gum-line triangle ${triangle} is outside the crown`);
    }
  }
});
