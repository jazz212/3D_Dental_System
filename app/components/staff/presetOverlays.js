import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

// The 3D class presets as smooth overlay meshes. Each tooth's GLB
// (public/models/bodyparts3d/glb) holds an empty tooth node with one hidden
// child mesh per preset, named after the preset (userData.preset), in the same
// coordinates as the tooth's STL. The tooth's own mesh was taken out of the
// files (scripts/remodeled-teeth/strip-tooth-meshes.mjs) because the viewer
// never used it. Only the overlays are used: the viewer
// keeps drawing its own STL tooth and hangs the overlays under it, so they
// move, turn and hide with it.
const GLB_FOLDER = "/models/bodyparts3d/glb";

// The model files are cached as immutable (next.config.mjs), so bump this
// whenever the STLs, GLBs or presets.json are replaced, or browsers keep the old ones.
export const PRESETS_VERSION = 7;

export const overlayUrlFor = (toothNumber, fmaFile) =>
  `${GLB_FOLDER}/tooth_${toothNumber}_${fmaFile}.glb?v=${PRESETS_VERSION}`;

// url -> promise of Map(presetName -> BufferGeometry). Each file is fetched
// once per page load; the wisdom teeth reuse their second molar's file.
// These cached geometries are templates: they are never drawn themselves,
// only through sharedCopyOf (see there for why).
const overlayCache = new Map();

export function loadPresetOverlays(url) {
  if (!overlayCache.has(url)) {
    const loading = new GLTFLoader().loadAsync(url).then((gltf) => overlayGeometriesOf(gltf.scene));
    // A failed load isn't kept, so the next visit tries again.
    loading.catch(() => overlayCache.delete(url));
    overlayCache.set(url, loading);
  }
  return overlayCache.get(url);
}

// presetName -> geometry of each overlay in a loaded GLB scene. The GLB's
// own tooth mesh (the one without userData.preset) is left out. Node
// transforms are baked in, so the geometry is in the tooth's STL coordinates
// even if a file ever comes with them.
export function overlayGeometriesOf(scene) {
  scene.updateMatrixWorld(true);
  const geometries = new Map();
  scene.traverse((object) => {
    const presetName = object.userData?.preset;
    if (!object.isMesh || !presetName) return;
    const geometry = object.geometry.clone();
    if (!object.matrixWorld.equals(IDENTITY)) geometry.applyMatrix4(object.matrixWorld);
    geometries.set(presetName, geometry);
  });
  return geometries;
}

const IDENTITY = new THREE.Matrix4();

// A new geometry for drawing the same shape as template, without copying
// its vertex arrays: it points at the template's index and attribute objects.
//
// Why the viewer never draws a cached template itself: three.js (r186) adds a
// "dispose" listener to every geometry and material it draws, and
// renderer.dispose() doesn't take those listeners off again. A geometry kept
// in a module-level cache would then keep every closed chart's renderer (and
// its WebGL context) alive for the whole session. A copy is drawn by one
// viewer only and is disposed when that viewer closes, which takes its
// listener off. The shared attribute objects carry no listeners: each renderer
// tracks their GPU buffers in its own table, so freeing them in one viewer
// doesn't touch another.
export function sharedCopyOf(template) {
  const copy = new THREE.BufferGeometry();
  copy.setIndex(template.index);
  for (const [name, attribute] of Object.entries(template.attributes)) {
    copy.setAttribute(name, attribute);
  }
  for (const group of template.groups) {
    copy.addGroup(group.start, group.count, group.materialIndex);
  }
  copy.boundingBox = template.boundingBox ? template.boundingBox.clone() : null;
  copy.boundingSphere = template.boundingSphere ? template.boundingSphere.clone() : null;
  return copy;
}

// One hidden mesh per preset, ready to be added under the tooth mesh. Every
// mesh gets a geometry of its own that the viewer disposes when it closes;
// the cached geometries are never drawn directly (see sharedCopyOf).
// placement: the matrix the viewer applied to the tooth's own geometry (a
// wisdom tooth made from the second molar), or null if it used the file
// as is. The overlays get exactly the same change so they stay on the surface.
// material: the viewer's own material to start with (they are hidden until
// a finding gives them a colour).
// Returns Map(presetName -> Mesh).
export function makeOverlayMeshes(geometries, placement, material) {
  const meshes = new Map();
  geometries.forEach((geometry, presetName) => {
    // A wisdom tooth's overlays are moved into a cloned geometry, as the tooth
    // itself is. Moving the mesh instead (mesh.applyMatrix4) would keep the
    // arrays shared, but the camera framing (frameTeeth) measures overlays
    // by their box, and the box of a turned mesh is looser than that of
    // turned vertices: the view would shift slightly once a wisdom tooth
    // has a mark.
    const ownGeometry = placement ? geometry.clone().applyMatrix4(placement) : sharedCopyOf(geometry);
    const mesh = new THREE.Mesh(ownGeometry, material);
    mesh.name = `preset-${presetName}`;
    mesh.userData.preset = presetName;
    mesh.visible = false;
    // Drawn after the tooth, so the polygon offset wins over its surface.
    mesh.renderOrder = 1;
    // Clicks go to the tooth underneath, never to an overlay.
    mesh.raycast = () => {};
    meshes.set(presetName, mesh);
  });
  return meshes;
}

// A new overlay material in one colour. The viewer keeps one per colour for
// as long as it is open and disposes them when it closes; they are not kept
// here at module level for the same reason as in sharedCopyOf. The polygon
// offset pulls the overlay towards the camera so it never z-fights with the
// tooth it lies on (it sits only ~0.035 mm above it).
export function createOverlayMaterial(hex) {
  return new THREE.MeshStandardMaterial({
    color: hex,
    roughness: 0.35,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    depthWrite: true,
  });
}
