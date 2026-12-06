// Puts the export's fallback.json into public/models/bodyparts3d/presets.json:
// each tooth's triangle_count and the triangles each mark covers. Everything
// else in presets.json is kept. A baby tooth (51-85) that presets.json
// doesn't list yet is added as a new entry. See README.md in this folder.
//
// Usage, from the project folder:
//   node scripts/remodeled-teeth/update-presets.mjs <export folder>
import { readFileSync, writeFileSync } from "node:fs";

const PRESETS_FILE = "public/models/bodyparts3d/presets.json";

const exportFolder = process.argv[2];
if (!exportFolder) throw new Error("Give the export folder, e.g. node scripts/remodeled-teeth/update-presets.mjs <folder>");

const manifest = JSON.parse(readFileSync(PRESETS_FILE, "utf8"));
const fallback = JSON.parse(readFileSync(`${exportFolder}/fallback.json`, "utf8"));

for (const tooth of manifest.teeth) {
  const exported = fallback[String(tooth.fdi)];
  // Adult entries name their file by its FMA id ("fma"), baby entries by "file".
  const fileName = tooth.fma ?? tooth.file;
  if (!exported || exported.file !== fileName) throw new Error(`The export has no tooth ${tooth.fdi} (${fileName})`);
  // A mark that is missing or extra means the Blender file no longer matches
  // the presets the app knows (lib/cavityClasses.js), so stop instead of guessing.
  const knownNames = Object.keys(tooth.presets).sort().join(",");
  const exportedNames = Object.keys(exported.presets).sort().join(",");
  if (knownNames !== exportedNames) throw new Error(`Tooth ${tooth.fdi} marks differ: ${exportedNames} vs ${knownNames}`);

  tooth.triangle_count = exported.triangle_count;
  for (const presetName of Object.keys(tooth.presets)) tooth.presets[presetName] = exported.presets[presetName];
}

// Baby teeth are FDI 51-55, 61-65, 71-75 and 81-85 (quadrants 5-8). Their
// file names follow the export (teeth/baby_51.stl, glb/tooth_51_baby_51.glb).
const listedNumbers = new Set(manifest.teeth.map((tooth) => tooth.fdi));
for (const [numberText, exported] of Object.entries(fallback)) {
  const toothNumber = Number(numberText);
  const isBabyTooth = toothNumber >= 51 && toothNumber <= 85;
  if (!isBabyTooth || listedNumbers.has(toothNumber)) continue;
  manifest.teeth.push({
    fdi: toothNumber,
    dentition: "baby",
    file: exported.file,
    stl: `teeth/${exported.file}.stl`,
    glb: `glb/tooth_${toothNumber}_${exported.file}.glb`,
    triangle_count: exported.triangle_count,
    presets: exported.presets,
  });
}

writeFileSync(PRESETS_FILE, JSON.stringify(manifest));
console.log(`Updated ${manifest.teeth.length} teeth in ${PRESETS_FILE}. Now raise PRESETS_VERSION in app/components/staff/presetOverlays.js.`);
