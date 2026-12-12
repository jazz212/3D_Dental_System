// Gives 10 baby teeth the Class 1 mark of the adult tooth they were made
// from, fitted onto the baby tooth's surface. See README.md in this folder.
//
// Why: the teammate drew the baby Class 1 marks separately, and they don't
// match the adult drawing (the baby upper canines only had a tiny dot).
//
// Why it works: each baby tooth was made from a copy of an adult tooth's
// mesh, then shrunk, tilted and reshaped. The copy keeps the same triangles
// in the same order, so triangle number N of the baby tooth is the same
// piece of the crown as triangle N of the adult tooth. Each corner of the
// adult mark is written as a spot on its nearest adult triangle plus a
// height above it; the same spot and height on the baby triangle with the
// same number gives the corner's new place.
//
// What changes: only the Class 1 mark in the 10 baby GLBs and its face list
// in presets.json. The STLs, the other marks, the adult files and every
// other tooth stay as they are. The source is always the adult mark, so
// running it again gives the same files. Re-exporting the baby teeth from
// the .blend brings the old marks back, so run this again after that.
//
// Usage, from the project folder:
//   node scripts/remodeled-teeth/transfer-adult-class1.mjs
import { readFileSync, writeFileSync } from "node:fs";

const MODELS_FOLDER = "public/models/bodyparts3d";
const PRESETS_FILE = `${MODELS_FOLDER}/presets.json`;

const GLB_MAGIC = 0x46546c67; // "glTF"
const JSON_CHUNK = 0x4e4f534a; // "JSON"
const BIN_CHUNK = 0x004e4942; // "BIN\0"

// glTF numbers for the data types the marks use.
const TRIANGLES_MODE = 4;
const FLOAT = 5126;
const BYTES_PER_COMPONENT = { 5121: 1, 5123: 2, 5125: 4, 5126: 4 };
const VALUES_PER_ELEMENT = { SCALAR: 1, VEC3: 3 };

// Each baby tooth and the adult tooth whose mesh it was made from. The baby
// FIRST molars (54, 64, 74, 84) were made from the adult SECOND molars, and
// the baby second molars from the adult first molars. The baby incisors
// (51, 52, 61, 62) aren't listed: the project's adult incisors came from a
// different file with another triangle order, so the order check would stop.
const TOOTH_PAIRS = [
  { babyNumber: 54, adultNumber: 17, adultFile: "FMA55697", presetName: "class1" },
  { babyNumber: 55, adultNumber: 16, adultFile: "FMA55698", presetName: "class1" },
  { babyNumber: 64, adultNumber: 27, adultFile: "FMA55700", presetName: "class1" },
  { babyNumber: 65, adultNumber: 26, adultFile: "FMA55699", presetName: "class1" },
  { babyNumber: 74, adultNumber: 37, adultFile: "FMA55703", presetName: "class1" },
  { babyNumber: 75, adultNumber: 36, adultFile: "FMA55704", presetName: "class1" },
  { babyNumber: 84, adultNumber: 47, adultFile: "FMA55706", presetName: "class1" },
  { babyNumber: 85, adultNumber: 46, adultFile: "FMA55705", presetName: "class1" },
  { babyNumber: 53, adultNumber: 13, adultFile: "FMA55798", presetName: "class1_lingual_pit" },
  { babyNumber: 63, adultNumber: 23, adultFile: "FMA55799", presetName: "class1_lingual_pit" },
];

// A baby tooth made from the adult mesh follows one overall stretch and
// tilt of it to within about 0.2-0.35 mm (root mean square). With a
// different triangle order the corners don't correspond and the fit is off
// by several mm. This check is needed because a wrong order would still put
// every corner just above SOME triangle, so a height check alone would pass.
const MAX_ORDER_FIT_ERROR = 1.0; // mm

// The adult marks sit 0.035-0.05 mm above their tooth. A corner farther
// than this from the adult tooth means the wrong adult file was paired.
const MAX_DISTANCE_TO_ADULT_TOOTH = 0.2; // mm

// Putting a corner back on its own adult triangle must give the corner
// again; a bigger difference would mean the spot-and-height maths is wrong.
const MAX_ROUND_TRIP_ERROR = 0.0001; // mm

// The same rule as UNDER_MARK_DISTANCE in export-teeth.py.
const UNDER_MARK_DISTANCE = 0.07; // mm

// The triangle grids find every triangle within this distance of a point.
// Every search here looks closer than that (0.2 mm at most).
const SEARCH_REACH = 0.25; // mm

const manifest = JSON.parse(readFileSync(PRESETS_FILE, "utf8"));

// All 10 teeth are worked out and checked before anything is written, so a
// failed check leaves every file as it was.
const preparedTeeth = TOOTH_PAIRS.map((pair) => prepareTooth(pair, manifest));

for (const prepared of preparedTeeth) {
  writeFileSync(prepared.babyGlbPath, prepared.newBabyGlb);
  prepared.babyEntry.presets[prepared.presetName] = prepared.faceRanges;
}
writeFileSync(PRESETS_FILE, JSON.stringify(manifest));
console.log(
  `Wrote ${preparedTeeth.length} baby GLBs and their Class 1 face lists in ${PRESETS_FILE}. ` +
    "Now raise PRESETS_VERSION in app/components/staff/presetOverlays.js.",
);

// Reads and checks one pair, builds the baby tooth's new GLB and face list
// in memory and prints the tooth's report. Writes nothing.
function prepareTooth({ babyNumber, adultNumber, adultFile, presetName }, manifest) {
  const label = `Baby ${babyNumber} from adult ${adultNumber} (${presetName})`;
  const babyEntry = manifest.teeth.find((tooth) => tooth.fdi === babyNumber && tooth.dentition === "baby");
  if (!babyEntry || !(presetName in babyEntry.presets)) throw new Error(`${PRESETS_FILE} has no ${presetName} for baby tooth ${babyNumber}`);

  const adultTooth = readToothSurface(`${MODELS_FOLDER}/teeth/${adultFile}.stl`);
  const babyTooth = readToothSurface(`${MODELS_FOLDER}/teeth/baby_${babyNumber}.stl`);
  const orderFitError = checkSameTriangleOrder(adultTooth.triangles, babyTooth.triangles, label);

  const adultGlbPath = `${MODELS_FOLDER}/glb/tooth_${adultNumber}_${adultFile}.glb`;
  const babyGlbPath = `${MODELS_FOLDER}/glb/tooth_${babyNumber}_baby_${babyNumber}.glb`;
  const adultGlb = readGlb(readFileSync(adultGlbPath), adultGlbPath);
  const babyGlb = readGlb(readFileSync(babyGlbPath), babyGlbPath);
  const adultMark = readMark(adultGlb, presetName, adultGlbPath);
  // Read only for its checks: the old baby mark must be laid out so that it
  // can be replaced in place.
  readMark(babyGlb, presetName, babyGlbPath);

  const { positions, roundTripError } = transferPositions(adultMark.positions, adultTooth, babyTooth, label);
  const normals = vertexNormals(positions, adultMark.indices, label);

  const otherMarksChecked = checkOtherMarksMatchPresets(babyGlb, babyGlbPath, babyTooth.triangles, babyEntry, presetName, label);
  const coveredTriangles = trianglesUnderMark(babyTooth.triangles, markTriangles(positions, adultMark.indices));
  const faceRanges = asRanges(coveredTriangles);

  const newBabyGlb = replaceMarkMesh(babyGlb, presetName, babyGlbPath, {
    positions,
    normals,
    indexBytes: adultMark.indexBytes,
    indexComponentType: adultMark.indexComponentType,
    indexCount: adultMark.indices.length,
  });

  const oldCoveredCount = babyEntry.presets[presetName].reduce((sum, [, count]) => sum + count, 0);
  console.log(label);
  console.log(`  same triangle order: fit off by ${orderFitError.toFixed(4)} mm rms; round trip error ${roundTripError.toExponential(2)} mm`);
  console.log(`  other marks match presets.json: ${otherMarksChecked} of ${otherMarksChecked}`);
  console.log(`  adult mark on adult tooth: ${describeHeights(heightsAboveTooth(adultMark.positions, adultTooth))}`);
  console.log(`  new mark on baby tooth:    ${describeHeights(heightsAboveTooth(positions, babyTooth))}`);
  console.log(`  mark: ${positions.length} corners, ${adultMark.indices.length / 3} triangles; covers ${coveredTriangles.length} baby triangles (was ${oldCoveredCount})`);

  return { babyGlbPath, newBabyGlb, babyEntry, presetName, faceRanges };
}

// ---------- Reading the files ----------

// A tooth STL as a list of triangles ([a, b, c], each corner [x, y, z] in
// mm), plus a grid for finding the triangles near a point quickly.
function readToothSurface(stlPath) {
  const file = readFileSync(stlPath);
  const triangleCount = file.readUInt32LE(80);
  if (file.length !== 84 + 50 * triangleCount) throw new Error(`${stlPath} is not a binary STL.`);
  const triangles = [];
  for (let index = 0; index < triangleCount; index++) {
    // Each triangle is 50 bytes: a normal (skipped), 3 corners, 2 spare bytes.
    const cornersStart = 84 + 50 * index + 12;
    const corner = (number) => [0, 1, 2].map((axis) => file.readFloatLE(cornersStart + 12 * number + 4 * axis));
    triangles.push([corner(0), corner(1), corner(2)]);
  }
  return { triangles, grid: buildTriangleGrid(triangles) };
}

// A GLB is a 12-byte header, then a JSON chunk (the scene description) and a
// binary chunk (the numbers), each with an 8-byte length + type header.
// (Copied from strip-tooth-meshes.mjs.)
function readGlb(file, path) {
  if (file.readUInt32LE(0) !== GLB_MAGIC) throw new Error(`${path} is not a GLB file.`);
  const jsonLength = file.readUInt32LE(12);
  if (file.readUInt32LE(16) !== JSON_CHUNK) throw new Error(`${path} has no JSON chunk first.`);
  const json = JSON.parse(file.subarray(20, 20 + jsonLength).toString("utf8"));
  const binStart = 20 + jsonLength;
  if (file.readUInt32LE(binStart + 4) !== BIN_CHUNK) throw new Error(`${path} has no binary chunk after the JSON.`);
  const binLength = file.readUInt32LE(binStart);
  const bin = file.subarray(binStart + 8, binStart + 8 + binLength);
  return { json, bin };
}

// The one primitive of the mark named presetName (extras.preset), after
// checking the file is laid out the simple way Blender writes it. Anything
// else stops the script instead of producing a broken file.
function findMarkPrimitive(json, presetName, path) {
  for (const node of json.nodes) {
    // The marks must already be in the STL's coordinates.
    if (node.translation || node.rotation || node.scale || node.matrix) throw new Error(`${path}: node "${node.name}" has a transform.`);
  }
  if (json.buffers.length !== 1) throw new Error(`${path} has ${json.buffers.length} buffers, expected 1.`);
  const markNodes = json.nodes.filter((node) => node.extras?.preset === presetName && node.mesh !== undefined);
  if (markNodes.length !== 1) throw new Error(`${path} has ${markNodes.length} "${presetName}" marks, expected 1.`);
  const primitives = json.meshes[markNodes[0].mesh].primitives;
  if (primitives.length !== 1) throw new Error(`${path}: "${presetName}" has ${primitives.length} primitives, expected 1.`);
  const primitive = primitives[0];
  if (primitive.mode !== undefined && primitive.mode !== TRIANGLES_MODE) throw new Error(`${path}: "${presetName}" is not made of triangles.`);
  if (Object.keys(primitive.attributes).sort().join(",") !== "NORMAL,POSITION") {
    throw new Error(`${path}: "${presetName}" should have exactly POSITION and NORMAL.`);
  }
  if (primitive.indices === undefined) throw new Error(`${path}: "${presetName}" has no index list.`);
  return primitive;
}

// The mark's corner positions, its index list (3 per triangle) and the raw
// bytes of that index list.
function readMark({ json, bin }, presetName, path) {
  const primitive = findMarkPrimitive(json, presetName, path);
  const positionAccessor = checkedAccessor(json, primitive.attributes.POSITION, path, ["VEC3"]);
  checkedAccessor(json, primitive.attributes.NORMAL, path, ["VEC3"]);
  const indexAccessor = checkedAccessor(json, primitive.indices, path, ["SCALAR"]);

  const positionBytes = viewBytes(bin, json.bufferViews[positionAccessor.bufferView]);
  const positions = [];
  for (let index = 0; index < positionAccessor.count; index++) {
    positions.push([0, 1, 2].map((axis) => positionBytes.readFloatLE(12 * index + 4 * axis)));
  }

  const indexBytes = viewBytes(bin, json.bufferViews[indexAccessor.bufferView]);
  const readIndexAt = {
    5121: (offset) => indexBytes.readUInt8(offset),
    5123: (offset) => indexBytes.readUInt16LE(offset),
    5125: (offset) => indexBytes.readUInt32LE(offset),
  }[indexAccessor.componentType];
  if (!readIndexAt) throw new Error(`${path}: "${presetName}" has an index list of an unknown type.`);
  const indexSize = BYTES_PER_COMPONENT[indexAccessor.componentType];
  const indices = [];
  for (let number = 0; number < indexAccessor.count; number++) indices.push(readIndexAt(number * indexSize));
  if (indices.length % 3 !== 0 || indices.some((index) => index >= positions.length)) {
    throw new Error(`${path}: "${presetName}" has a broken index list.`);
  }

  return { positions, indices, indexBytes, indexComponentType: indexAccessor.componentType };
}

// Each of the mark's accessors must fill its own buffer view from the start,
// tightly packed. Then the view's bytes are exactly the accessor's values,
// and replacing the view replaces only this mark.
function checkedAccessor(json, accessorIndex, path, allowedTypes) {
  const accessor = json.accessors[accessorIndex];
  const problem = `${path}: accessor ${accessorIndex}`;
  if (!allowedTypes.includes(accessor.type)) throw new Error(`${problem} is ${accessor.type}, expected ${allowedTypes.join(" or ")}.`);
  if (accessor.type === "VEC3" && accessor.componentType !== FLOAT) throw new Error(`${problem} is not made of floats.`);
  if (accessor.bufferView === undefined || accessor.sparse) throw new Error(`${problem} has no plain buffer view.`);
  if ((accessor.byteOffset ?? 0) !== 0) throw new Error(`${problem} doesn't start at the start of its buffer view.`);
  const view = json.bufferViews[accessor.bufferView];
  if (view.byteStride !== undefined) throw new Error(`${problem} uses a byteStride.`);
  const sharedBy = json.accessors.filter((other) => other.bufferView === accessor.bufferView).length;
  if (sharedBy !== 1) throw new Error(`${problem} shares its buffer view with another accessor.`);
  const expectedLength = accessor.count * VALUES_PER_ELEMENT[accessor.type] * BYTES_PER_COMPONENT[accessor.componentType];
  if (view.byteLength !== expectedLength) throw new Error(`${problem}'s buffer view holds more than its values.`);
  return accessor;
}

function viewBytes(bin, view) {
  const start = view.byteOffset ?? 0;
  return bin.subarray(start, start + view.byteLength);
}

// ---------- Checking the triangle order ----------

// Stops unless the two teeth have the same triangles in the same order (see
// MAX_ORDER_FIT_ERROR). Returns how far off the best overall fit is.
function checkSameTriangleOrder(adultTriangles, babyTriangles, label) {
  if (adultTriangles.length !== babyTriangles.length) {
    throw new Error(`${label}: the teeth have ${adultTriangles.length} and ${babyTriangles.length} triangles, so they don't match.`);
  }
  const fitError = affineFitError(adultTriangles.flat(), babyTriangles.flat());
  if (fitError >= MAX_ORDER_FIT_ERROR) {
    throw new Error(`${label}: the corners don't follow one overall fit (off by ${fitError.toFixed(2)} mm), so the triangle order differs.`);
  }
  return fitError;
}

// Finds the one stretch + tilt + move (an affine map: to = M · [from, 1])
// that best takes every "from" point to the "to" point with the same number
// (least squares), and returns how far off it still is (root mean square).
function affineFitError(fromPoints, toPoints) {
  // Normal equations: (Aᵀ A) m = Aᵀ b, where each row of A is [x, y, z, 1].
  // They are the same 4x4 matrix for all three axes; only b changes.
  const normalMatrix = [0, 1, 2, 3].map(() => [0, 0, 0, 0]);
  const rightSides = [0, 1, 2].map(() => [0, 0, 0, 0]);
  fromPoints.forEach((from, index) => {
    const row = [...from, 1];
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 4; j++) normalMatrix[i][j] += row[i] * row[j];
      for (let axis = 0; axis < 3; axis++) rightSides[axis][i] += row[i] * toPoints[index][axis];
    }
  });
  const mapRows = rightSides.map((rightSide) => solveLinearSystem(normalMatrix, rightSide));

  let sumOfSquares = 0;
  fromPoints.forEach((from, index) => {
    const row = [...from, 1];
    const predicted = mapRows.map((mapRow) => mapRow.reduce((sum, value, i) => sum + value * row[i], 0));
    sumOfSquares += dot(subtract(predicted, toPoints[index]), subtract(predicted, toPoints[index]));
  });
  return Math.sqrt(sumOfSquares / fromPoints.length);
}

// Gaussian elimination with row swaps (largest value first, for accuracy).
function solveLinearSystem(matrix, rightSide) {
  const size = rightSide.length;
  const rows = matrix.map((row, index) => [...row, rightSide[index]]);
  for (let column = 0; column < size; column++) {
    let pivotRow = column;
    for (let row = column + 1; row < size; row++) {
      if (Math.abs(rows[row][column]) > Math.abs(rows[pivotRow][column])) pivotRow = row;
    }
    [rows[column], rows[pivotRow]] = [rows[pivotRow], rows[column]];
    for (let row = column + 1; row < size; row++) {
      const factor = rows[row][column] / rows[column][column];
      for (let k = column; k <= size; k++) rows[row][k] -= factor * rows[column][k];
    }
  }
  const solution = new Array(size).fill(0);
  for (let row = size - 1; row >= 0; row--) {
    let remainder = rows[row][size];
    for (let k = row + 1; k < size; k++) remainder -= rows[row][k] * solution[k];
    solution[row] = remainder / rows[row][row];
  }
  return solution;
}

// ---------- Moving the mark ----------

// Moves each corner of the adult mark onto the baby tooth: written as a
// spot on its nearest adult triangle plus a height above it, then put at
// the same spot and height on the baby triangle with the same number. The
// result is rounded to float32, the precision the GLB stores.
function transferPositions(adultPositions, adultTooth, babyTooth, label) {
  let roundTripError = 0;
  const positions = adultPositions.map((point) => {
    const nearest = nearestTriangle(point, adultTooth);
    if (!nearest || nearest.distance > MAX_DISTANCE_TO_ADULT_TOOTH) {
      throw new Error(`${label}: a mark corner is more than ${MAX_DISTANCE_TO_ADULT_TOOTH} mm from the adult tooth; wrong adult file?`);
    }
    const adultTriangle = adultTooth.triangles[nearest.index];
    const babyTriangle = babyTooth.triangles[nearest.index];
    if (triangleArea(babyTriangle) === 0) throw new Error(`${label}: baby triangle ${nearest.index} has no area.`);

    const spot = surfaceCoordinates(point, adultTriangle);
    const backOnAdult = pointFromSurfaceCoordinates(spot, adultTriangle);
    roundTripError = Math.max(roundTripError, length(subtract(backOnAdult, point)));
    return pointFromSurfaceCoordinates(spot, babyTriangle).map((value) => Math.fround(value));
  });
  if (roundTripError > MAX_ROUND_TRIP_ERROR) throw new Error(`${label}: round trip error ${roundTripError} mm is too big.`);
  return { positions, roundTripError };
}

// Writes the point as p = a + u·(b − a) + v·(c − a) + height·n, where n is
// the triangle's unit normal: (u, v) is the spot on the triangle's plane,
// height the distance above it.
function surfaceCoordinates(point, [a, b, c]) {
  const edge1 = subtract(b, a);
  const edge2 = subtract(c, a);
  const fromA = subtract(point, a);
  // n is at right angles to both edges, so the height is the part of p − a
  // along n, and n drops out of the dot products with the edges below.
  const height = dot(fromA, unitNormal([a, b, c]));
  const edge1Squared = dot(edge1, edge1);
  const edge2Squared = dot(edge2, edge2);
  const edgesDot = dot(edge1, edge2);
  const alongEdge1 = dot(edge1, fromA);
  const alongEdge2 = dot(edge2, fromA);
  // Solves the 2x2 system [edge1Squared edgesDot; edgesDot edge2Squared] [u; v] = [alongEdge1; alongEdge2].
  const determinant = edge1Squared * edge2Squared - edgesDot * edgesDot;
  const u = (edge2Squared * alongEdge1 - edgesDot * alongEdge2) / determinant;
  const v = (edge1Squared * alongEdge2 - edgesDot * alongEdge1) / determinant;
  return { u, v, height };
}

function pointFromSurfaceCoordinates({ u, v, height }, [a, b, c]) {
  const onPlane = add(a, add(scale(subtract(b, a), u), scale(subtract(c, a), v)));
  return add(onPlane, scale(unitNormal([a, b, c]), height));
}

// Area-weighted corner normals: each triangle adds its cross product (whose
// length is twice its area) to its 3 corners. The mark's split corners
// (same place, different number) keep their own normals, so its hard edges
// stay hard.
function vertexNormals(positions, indices, label) {
  const sums = positions.map(() => [0, 0, 0]);
  for (let first = 0; first < indices.length; first += 3) {
    const corners = [indices[first], indices[first + 1], indices[first + 2]];
    const faceNormal = triangleNormal(corners.map((index) => positions[index]));
    for (const index of corners) sums[index] = add(sums[index], faceNormal);
  }
  return sums.map((sum, index) => {
    if (length(sum) === 0) throw new Error(`${label}: mark corner ${index} has no normal (not part of any triangle with area).`);
    return scale(sum, 1 / length(sum));
  });
}

// ---------- Measuring ----------

// The nearest triangle to the point (within SEARCH_REACH; null if none),
// how far it is and the closest point on it. Zero-area triangles are
// skipped: they have no normal to measure a height along.
function nearestTriangle(point, tooth) {
  let nearest = null;
  for (const index of trianglesNear(tooth.grid, point)) {
    const triangle = tooth.triangles[index];
    if (triangleArea(triangle) === 0) continue;
    const closest = closestPointOnTriangle(point, triangle);
    const distance = length(subtract(point, closest));
    if (!nearest || distance < nearest.distance) nearest = { index, distance, closest };
  }
  return nearest;
}

// Signed distance of each point to the tooth: positive outside, negative
// below the surface (the side comes from the nearest triangle's normal).
// null when no triangle is within SEARCH_REACH.
function heightsAboveTooth(points, tooth) {
  return points.map((point) => {
    const nearest = nearestTriangle(point, tooth);
    if (!nearest) return null;
    const side = dot(triangleNormal(tooth.triangles[nearest.index]), subtract(point, nearest.closest));
    return side < 0 ? -nearest.distance : nearest.distance;
  });
}

function describeHeights(heights) {
  const measured = heights.filter((height) => height !== null).sort((a, b) => a - b);
  const median = measured[Math.floor((measured.length - 1) / 2)];
  const belowCount = measured.filter((height) => height < 0).length;
  const farCount = heights.length - measured.length;
  const farText = farCount ? `, ${farCount} more than ${SEARCH_REACH} mm away` : "";
  return (
    `height min ${measured[0].toFixed(4)} / median ${median.toFixed(4)} / max ${measured[measured.length - 1].toFixed(4)} mm, ` +
    `${belowCount} of ${heights.length} corners below the surface${farText}`
  );
}

// ---------- Face lists (the backup lists in presets.json) ----------

// Recomputes every other mark of the baby tooth from its GLB and stops
// unless the result equals presets.json. Those lists came from Blender, so
// this proves the port of triangles_under_mark gives Blender's answer.
function checkOtherMarksMatchPresets({ json, bin }, path, toothTriangles, babyEntry, presetName, label) {
  let checkedCount = 0;
  for (const node of json.nodes) {
    const otherName = node.extras?.preset;
    if (!otherName || otherName === presetName) continue;
    const mark = readMark({ json, bin }, otherName, path);
    const ranges = asRanges(trianglesUnderMark(toothTriangles, markTriangles(mark.positions, mark.indices)));
    if (JSON.stringify(ranges) !== JSON.stringify(babyEntry.presets[otherName])) {
      throw new Error(`${label}: recomputed ${otherName} differs from ${PRESETS_FILE}, so the face list rule doesn't match Blender's.`);
    }
    checkedCount += 1;
  }
  return checkedCount;
}

function markTriangles(positions, indices) {
  const triangles = [];
  for (let first = 0; first < indices.length; first += 3) {
    triangles.push([positions[indices[first]], positions[indices[first + 1]], positions[indices[first + 2]]]);
  }
  return triangles;
}

// Port of triangles_under_mark in export-teeth.py, so the lists match what
// the Blender export gives: a tooth triangle counts when at least 3 of 4
// points spread over it (its centre, and a third of the way from the centre
// to each corner) are within UNDER_MARK_DISTANCE of the mark.
function trianglesUnderMark(toothTriangles, markTriangleList) {
  const markGrid = buildTriangleGrid(markTriangleList);
  const covered = [];
  toothTriangles.forEach(([a, b, c], index) => {
    const centre = [0, 1, 2].map((axis) => (a[axis] + b[axis] + c[axis]) / 3);
    const towardsCorners = [a, b, c].map((corner) => [0, 1, 2].map((axis) => (2 * centre[axis] + corner[axis]) / 3));
    // Blender turns each point into a float32 vector before measuring (see
    // isCloseToMark for why that matters).
    const samples = [centre, ...towardsCorners].map((point) => point.map((value) => Math.fround(value)));
    const underCount = samples.filter((point) => isCloseToMark(point, markTriangleList, markGrid)).length;
    if (underCount >= 3) covered.push(index);
  });
  return covered;
}

// Like Blender's BVHTree.find_nearest(point, UNDER_MARK_DISTANCE): a hit
// only when the mark is closer than the distance. Blender also keeps the
// closest point as float32. Near 1470 mm a float32 step is about 0.00012 mm,
// enough to move a sample just across the 0.07 mm limit, so without the
// rounding a few triangles came out differently from presets.json.
function isCloseToMark(point, markTriangleList, markGrid) {
  for (const index of trianglesNear(markGrid, point)) {
    const closest = closestPointOnTriangle(point, markTriangleList[index]).map((value) => Math.fround(value));
    if (length(subtract(point, closest)) < UNDER_MARK_DISTANCE) return true;
  }
  return false;
}

// [5, 6, 7, 12] -> [[5, 3], [12, 1]], the [firstTriangle, count] form of
// presets.json. (Port of as_ranges in export-teeth.py.)
function asRanges(indices) {
  const ranges = [];
  for (const index of indices) {
    const last = ranges[ranges.length - 1];
    if (last && last[0] + last[1] === index) last[1] += 1;
    else ranges.push([index, 1]);
  }
  return ranges;
}

// ---------- Writing the GLB ----------

// Puts the new mark into the baby GLB in place of its old one. The mark
// keeps its three accessors (so its node, mesh, name and material stay as
// they are); they get the new counts and their buffer views the new bytes.
// Every other buffer view is copied byte for byte.
function replaceMarkMesh({ json, bin }, presetName, path, newMark) {
  const primitive = findMarkPrimitive(json, presetName, path);
  const positionAccessor = json.accessors[primitive.attributes.POSITION];
  const normalAccessor = json.accessors[primitive.attributes.NORMAL];
  const indexAccessor = json.accessors[primitive.indices];

  positionAccessor.count = newMark.positions.length;
  positionAccessor.max = [0, 1, 2].map((axis) => Math.max(...newMark.positions.map((point) => point[axis])));
  positionAccessor.min = [0, 1, 2].map((axis) => Math.min(...newMark.positions.map((point) => point[axis])));
  normalAccessor.count = newMark.normals.length;
  indexAccessor.componentType = newMark.indexComponentType;
  indexAccessor.count = newMark.indexCount;

  const newViewBytes = new Map([
    [positionAccessor.bufferView, floatBytes(newMark.positions)],
    [normalAccessor.bufferView, floatBytes(newMark.normals)],
    [indexAccessor.bufferView, newMark.indexBytes],
  ]);

  const chunks = [];
  let offset = 0;
  for (const [viewIndex, view] of json.bufferViews.entries()) {
    // Read before this view's offset is overwritten below.
    const bytes = newViewBytes.get(viewIndex) ?? viewBytes(bin, view);
    // glTF asks for every buffer view to start on a 4-byte boundary.
    const padding = (4 - (offset % 4)) % 4;
    if (padding) {
      chunks.push(Buffer.alloc(padding));
      offset += padding;
    }
    chunks.push(bytes);
    view.byteOffset = offset;
    view.byteLength = bytes.length;
    offset += bytes.length;
  }
  const tailPadding = (4 - (offset % 4)) % 4;
  if (tailPadding) chunks.push(Buffer.alloc(tailPadding));
  const newBin = Buffer.concat(chunks);
  json.buffers[0].byteLength = newBin.length;
  return writeGlb(json, newBin);
}

// [x, y, z] points as little-endian float32 bytes, the GLB's format.
function floatBytes(points) {
  const bytes = Buffer.alloc(points.length * 12);
  points.forEach((point, index) => {
    point.forEach((value, axis) => bytes.writeFloatLE(value, 12 * index + 4 * axis));
  });
  return bytes;
}

// (writeGlb and chunkHeader copied from strip-tooth-meshes.mjs.)
function writeGlb(json, bin) {
  // The JSON chunk is padded with spaces to a multiple of 4 bytes.
  let jsonText = JSON.stringify(json);
  jsonText += " ".repeat((4 - (Buffer.byteLength(jsonText) % 4)) % 4);
  const jsonBytes = Buffer.from(jsonText, "utf8");
  const header = Buffer.alloc(12);
  header.writeUInt32LE(GLB_MAGIC, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + 8 + jsonBytes.length + 8 + bin.length, 8);
  return Buffer.concat([header, chunkHeader(jsonBytes.length, JSON_CHUNK), jsonBytes, chunkHeader(bin.length, BIN_CHUNK), bin]);
}

function chunkHeader(length, type) {
  const bytes = Buffer.alloc(8);
  bytes.writeUInt32LE(length, 0);
  bytes.writeUInt32LE(type, 4);
  return bytes;
}

// ---------- Geometry helpers ----------

// Splits space into cubes SEARCH_REACH wide and lists, per cube, the
// triangles whose bounding box touches it. A triangle within SEARCH_REACH
// of a point always touches the point's cube or one of its 26 neighbours.
function buildTriangleGrid(triangles) {
  const grid = new Map();
  triangles.forEach((triangle, index) => {
    const low = [0, 1, 2].map((axis) => cellOf(Math.min(...triangle.map((corner) => corner[axis]))));
    const high = [0, 1, 2].map((axis) => cellOf(Math.max(...triangle.map((corner) => corner[axis]))));
    for (let x = low[0]; x <= high[0]; x++) {
      for (let y = low[1]; y <= high[1]; y++) {
        for (let z = low[2]; z <= high[2]; z++) {
          const key = `${x},${y},${z}`;
          if (!grid.has(key)) grid.set(key, []);
          grid.get(key).push(index);
        }
      }
    }
  });
  return grid;
}

function trianglesNear(grid, point) {
  const [cellX, cellY, cellZ] = point.map(cellOf);
  const found = new Set();
  for (let x = cellX - 1; x <= cellX + 1; x++) {
    for (let y = cellY - 1; y <= cellY + 1; y++) {
      for (let z = cellZ - 1; z <= cellZ + 1; z++) {
        for (const index of grid.get(`${x},${y},${z}`) ?? []) found.add(index);
      }
    }
  }
  return found;
}

function cellOf(value) {
  return Math.floor(value / SEARCH_REACH);
}

// The point of the triangle closest to p, following Ericson, "Real-Time
// Collision Detection" (section 5.1.5; the d1-d6, va-vc names are the
// book's): it checks which corner or edge region p falls in, else projects
// p onto the face.
function closestPointOnTriangle(p, [a, b, c]) {
  const ab = subtract(b, a);
  const ac = subtract(c, a);
  const ap = subtract(p, a);
  const d1 = dot(ab, ap);
  const d2 = dot(ac, ap);
  if (d1 <= 0 && d2 <= 0) return a;

  const bp = subtract(p, b);
  const d3 = dot(ab, bp);
  const d4 = dot(ac, bp);
  if (d3 >= 0 && d4 <= d3) return b;

  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return add(a, scale(ab, d1 / (d1 - d3)));

  const cp = subtract(p, c);
  const d5 = dot(ab, cp);
  const d6 = dot(ac, cp);
  if (d6 >= 0 && d5 <= d6) return c;

  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) return add(a, scale(ac, d2 / (d2 - d6)));

  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) return add(b, scale(subtract(c, b), (d4 - d3) / (d4 - d3 + (d5 - d6))));

  const denominator = va + vb + vc;
  return add(a, add(scale(ab, vb / denominator), scale(ac, vc / denominator)));
}

// Not unit length: its length is twice the triangle's area.
function triangleNormal([a, b, c]) {
  return cross(subtract(b, a), subtract(c, a));
}

function unitNormal(triangle) {
  const normal = triangleNormal(triangle);
  return scale(normal, 1 / length(normal));
}

function triangleArea(triangle) {
  return length(triangleNormal(triangle)) / 2;
}

function add(a, b) {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

function subtract(a, b) {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function scale(vector, factor) {
  return [vector[0] * factor, vector[1] * factor, vector[2] * factor];
}

function dot(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function cross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function length(vector) {
  return Math.sqrt(dot(vector, vector));
}
