// Removes the tooth's own mesh from each preset GLB, keeping only the marks.
//
// Why: Blender exports each GLB with the tooth plus its marks, but the chart
// never uses that tooth mesh. It draws the tooth from the STL and takes only
// the marks from the GLB (overlayGeometriesOf in presetOverlays.js). The tooth
// mesh is about a third of every file, so removing it makes each tooth's
// first finding load faster.
//
// What stays the same: the tooth node itself (now without a mesh) stays as
// the marks' parent, with its name. Every mark keeps its node, name,
// extras.preset and material, and its numbers are copied byte for byte.
// Running it again on a file that has no tooth mesh changes nothing.
//
// Usage, from the project folder (default folder: public/models/bodyparts3d/glb):
//   node scripts/remodeled-teeth/strip-tooth-meshes.mjs [folder]
import { readdirSync, readFileSync, writeFileSync } from "node:fs";

const GLB_MAGIC = 0x46546c67; // "glTF"
const JSON_CHUNK = 0x4e4f534a; // "JSON"
const BIN_CHUNK = 0x004e4942; // "BIN\0"

const folder = process.argv[2] ?? "public/models/bodyparts3d/glb";

for (const fileName of readdirSync(folder).filter((name) => name.endsWith(".glb")).sort()) {
  const path = `${folder}/${fileName}`;
  const before = readFileSync(path);
  const { json, bin } = readGlb(before, path);
  const removed = removeToothMeshes(json);
  if (removed === 0) {
    console.log(`${fileName}: no tooth mesh, left as is`);
    continue;
  }
  const after = writeGlb(json, repackBinary(json, bin));
  writeFileSync(path, after);
  console.log(`${fileName}: ${before.length} -> ${after.length} bytes`);
}

// A GLB is a 12-byte header, then a JSON chunk (the scene description) and a
// binary chunk (the numbers), each with an 8-byte length + type header.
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

// Takes the mesh off every node that isn't a mark (no extras.preset), drops
// those meshes and any material only they used, and renumbers what's left.
// Returns how many meshes were removed.
function removeToothMeshes(json) {
  const toothMeshes = new Set();
  for (const node of json.nodes) {
    if (node.mesh !== undefined && !node.extras?.preset) {
      toothMeshes.add(node.mesh);
      delete node.mesh;
    }
  }
  if (toothMeshes.size === 0) return 0;

  // A mark sharing the tooth's mesh would lose it, so stop instead.
  for (const node of json.nodes) {
    if (node.mesh !== undefined && toothMeshes.has(node.mesh)) {
      throw new Error(`Mark "${node.name}" uses the tooth's mesh; not changing this file.`);
    }
  }

  const newMeshIndex = new Map();
  json.meshes = json.meshes.filter((mesh, oldIndex) => {
    if (toothMeshes.has(oldIndex)) return false;
    newMeshIndex.set(oldIndex, newMeshIndex.size);
    return true;
  });
  for (const node of json.nodes) {
    if (node.mesh !== undefined) node.mesh = newMeshIndex.get(node.mesh);
  }

  const usedMaterials = [...new Set(json.meshes.flatMap((mesh) => mesh.primitives.map((primitive) => primitive.material)))]
    .filter((material) => material !== undefined)
    .sort((a, b) => a - b);
  const newMaterialIndex = new Map(usedMaterials.map((oldIndex, newIndex) => [oldIndex, newIndex]));
  json.materials = usedMaterials.map((oldIndex) => json.materials[oldIndex]);
  for (const mesh of json.meshes) {
    for (const primitive of mesh.primitives) {
      if (primitive.material !== undefined) primitive.material = newMaterialIndex.get(primitive.material);
    }
  }
  return toothMeshes.size;
}

// Builds a new binary chunk holding only the data the remaining meshes use.
// Each buffer view is copied whole and byte for byte, so the accessors keep
// their own offsets; only their buffer view numbers change.
function repackBinary(json, bin) {
  const usedAccessors = [];
  for (const mesh of json.meshes) {
    for (const primitive of mesh.primitives) {
      usedAccessors.push(...Object.values(primitive.attributes));
      if (primitive.indices !== undefined) usedAccessors.push(primitive.indices);
    }
  }
  const accessorOrder = [...new Set(usedAccessors)].sort((a, b) => a - b);
  const newAccessorIndex = new Map(accessorOrder.map((oldIndex, newIndex) => [oldIndex, newIndex]));

  const chunks = [];
  let offset = 0;
  const bufferViews = [];
  const newViewIndex = new Map();
  const accessors = accessorOrder.map((oldIndex) => {
    const accessor = { ...json.accessors[oldIndex] };
    if (!newViewIndex.has(accessor.bufferView)) {
      const view = json.bufferViews[accessor.bufferView];
      // glTF asks for every buffer view to start on a 4-byte boundary.
      const padding = (4 - (offset % 4)) % 4;
      if (padding) {
        chunks.push(Buffer.alloc(padding));
        offset += padding;
      }
      const viewStart = view.byteOffset ?? 0;
      chunks.push(bin.subarray(viewStart, viewStart + view.byteLength));
      bufferViews.push({ ...view, byteOffset: offset });
      offset += view.byteLength;
      newViewIndex.set(accessor.bufferView, bufferViews.length - 1);
    }
    accessor.bufferView = newViewIndex.get(accessor.bufferView);
    return accessor;
  });

  for (const mesh of json.meshes) {
    for (const primitive of mesh.primitives) {
      for (const name of Object.keys(primitive.attributes)) {
        primitive.attributes[name] = newAccessorIndex.get(primitive.attributes[name]);
      }
      if (primitive.indices !== undefined) primitive.indices = newAccessorIndex.get(primitive.indices);
    }
  }

  const tailPadding = (4 - (offset % 4)) % 4;
  if (tailPadding) chunks.push(Buffer.alloc(tailPadding));
  const newBin = Buffer.concat(chunks);
  json.accessors = accessors;
  json.bufferViews = bufferViews;
  json.buffers = [{ byteLength: newBin.length }];
  return newBin;
}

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
