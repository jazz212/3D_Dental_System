"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import * as THREE from "three";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import {
  canMarkTooth,
  findClassOption,
  findCondition,
  isLowerTooth,
  presetNamesFor,
} from "@/lib/cavityClasses";
import { crownFaceRanges } from "@/lib/toothCrown";
import { makeWisdomTooth } from "./wisdomTeeth";
import {
  createOverlayMaterial,
  loadPresetOverlays,
  makeOverlayMeshes,
  overlayUrlFor,
  PRESETS_VERSION,
  sharedCopyOf,
} from "./presetOverlays";

// BodyParts3D 3.0 teeth, from Kevin Moerman's copy of the dataset
// (github.com/Kevin-Mattheus-Moerman/BodyParts3D). Each file is one tooth,
// named by its Foundational Model of Anatomy (FMA) id. The dataset has no
// wisdom teeth; 18, 28, 38 and 48 are made from the second molars instead.
const TEETH_FOLDER = "/models/bodyparts3d/teeth";

// FDI tooth number -> FMA file name.
const TOOTH_FILES = {
  11: "FMA55681", 12: "FMA55680", 13: "FMA55798", 14: "FMA55689",
  15: "FMA55688", 16: "FMA55698", 17: "FMA55697",
  21: "FMA55682", 22: "FMA55683", 23: "FMA55799", 24: "FMA55690",
  25: "FMA55691", 26: "FMA55699", 27: "FMA55700",
  31: "FMA57143", 32: "FMA57141", 33: "FMA55687", 34: "FMA55693",
  35: "FMA55692", 36: "FMA55704", 37: "FMA55703",
  41: "FMA57142", 42: "FMA57140", 43: "FMA55686", 44: "FMA55694",
  45: "FMA55695", 46: "FMA55705", 47: "FMA55706",
};

// FDI baby tooth number -> file name. The baby teeth were modelled by our
// team (scripts/remodeled-teeth), have no FMA id, and are named after their
// FDI number instead. Children have no wisdom teeth, so none are added.
const BABY_TOOTH_FILES = {
  51: "baby_51", 52: "baby_52", 53: "baby_53", 54: "baby_54", 55: "baby_55",
  61: "baby_61", 62: "baby_62", 63: "baby_63", 64: "baby_64", 65: "baby_65",
  71: "baby_71", 72: "baby_72", 73: "baby_73", 74: "baby_74", 75: "baby_75",
  81: "baby_81", 82: "baby_82", 83: "baby_83", 84: "baby_84", 85: "baby_85",
};

// The 3D class presets, made for these exact STL files. Findings are shown
// with each tooth's smooth preset overlays (see presetOverlays.js), loaded
// the first time a tooth gets a finding. presets.json lists, for each tooth
// (by FDI number) and preset, the triangles it covers as [firstTriangle, count]
// ranges: those triangles are coloured instead only if a tooth's overlays
// can't be loaded (the edges come out stair-stepped).
const PRESETS_URL = `/models/bodyparts3d/presets.json?v=${PRESETS_VERSION}`;

// How much wider the upper arch is shown than the lower one. The dentist
// asked for the upper arch to look slightly bigger, as in a real mouth where
// the upper teeth close over the lower ones. Our adult models have it the
// other way round (upper ~58 mm wide, lower ~62 mm), so the upper arch is
// scaled until it is this much wider than the lower (for the baby teeth too,
// whatever their own widths are).
const UPPER_ARCH_WIDTH_RATIO = 1.05;

// A press that moves further than this (in pixels) is a drag to rotate,
// not a click on a tooth.
const CLICK_MOVE_LIMIT = 5;

const ENAMEL_COLOR = "#F4EFE3";

// THREE.Color converts the sRGB hex codes to the linear values a colour
// attribute holds, so the teeth show the exact colours of the hex codes.
const colorCache = new Map();

function colorFor(hex) {
  if (!colorCache.has(hex)) colorCache.set(hex, new THREE.Color(hex));
  return colorCache.get(hex);
}

// How far the hint tint moves a tooth from enamel towards the condition's
// hintColor. Kept light so red and blue markings on a tinted tooth still
// stand out clearly.
const HINT_STRENGTH = 0.4;
const hintTintCache = new Map();

function hintTintFor(hex) {
  if (!hintTintCache.has(hex)) {
    hintTintCache.set(hex, colorFor(ENAMEL_COLOR).clone().lerp(colorFor(hex), HINT_STRENGTH));
  }
  return hintTintCache.get(hex);
}

// Renders the teeth in a WebGL canvas that fills its parent, starting from
// the biting surfaces (occlusal view). Drag to rotate, scroll or pinch to zoom.
// arch: "upper", "lower" or "both". findings: marks to draw.
// dentition: "adult" (teeth 11-48) or "baby" (teeth 51-85). It is read when
// the teeth load, so give the viewer a new key to switch sets.
// selectedFinding: the chosen { classId, conditionId, pickerGroupId }, or null. While one
// is chosen, clicks place it and the teeth it can go on are tinted its colour.
// resetKey: change it to put the camera back to the starting view.
// Right-drag moves the model; that is the only way to move it with a mouse.
// onToothClick(toothNumber, { keepChoice }) / onToothDoubleClick(toothNumber):
// a tooth was clicked / double-clicked. keepChoice is true for Shift-click.
export default function ToothModelViewer({
  arch = "upper",
  dentition = "adult",
  findings = [],
  selectedFinding = null,
  resetKey = "",
  onToothClick,
  onToothDoubleClick,
}) {
  const containerRef = useRef(null);
  const viewerRef = useRef(null);
  // The click handlers are set up once, so they read the latest callbacks here.
  const onToothClickRef = useRef(onToothClick);
  const onToothDoubleClickRef = useRef(onToothDoubleClick);
  const [loadState, setLoadState] = useState("loading"); // loading | ready | error

  useEffect(() => {
    onToothClickRef.current = onToothClick;
    onToothDoubleClickRef.current = onToothDoubleClick;
  }, [onToothClick, onToothDoubleClick]);

  // A layout effect, not a plain effect, because of when its cleanup runs:
  // React runs a layout effect's cleanup while the canvas is still on the
  // page, a plain effect's cleanup only after the canvas has been taken out.
  // OrbitControls (three r186) adds a keydown listener to the document and,
  // in controls.dispose(), removes it from canvas.getRootNode(), which is
  // the document only while the canvas is still on the page. With a plain
  // effect the listener stayed on the document and kept every closed chart's
  // renderer (and its WebGL context) alive.
  useLayoutEffect(() => {
    let ignore = false;
    const viewer = createViewer(containerRef.current, {
      onClick: (toothNumber, options) => onToothClickRef.current?.(toothNumber, options),
      onDoubleClick: (toothNumber) => onToothDoubleClickRef.current?.(toothNumber),
    });
    viewerRef.current = viewer;

    loadToothTemplates(dentition)
      .then((toothTemplates) => {
        if (ignore) return;
        viewer.showModel(toothTemplates);
        setLoadState("ready");
      })
      .catch(() => {
        if (!ignore) setLoadState("error");
      });

    return () => {
      ignore = true;
      viewer.dispose();
    };
  }, [dentition]);

  useEffect(() => {
    if (loadState === "ready") viewerRef.current.showFindings(findings);
  }, [findings, loadState]);

  // A new resetKey (Reset view, or entering / leaving full screen) puts the
  // camera back to the starting view of the shown arch.
  useEffect(() => {
    if (loadState === "ready") viewerRef.current.showArch(arch);
  }, [arch, loadState, resetKey]);

  useEffect(() => {
    if (loadState === "ready") viewerRef.current.showHint(selectedFinding);
  }, [selectedFinding, loadState]);

  const cursorClass = selectedFinding !== null ? "cursor-crosshair" : "";

  return (
    <div
      ref={containerRef}
      className={`relative h-full w-full touch-none ${cursorClass}`}
    >
      {loadState === "loading" && (
        <p role="status" className="absolute inset-0 grid place-items-center text-gray-600">
          Loading 3D teeth...
        </p>
      )}
      {loadState === "error" && (
        <p role="alert" className="absolute inset-0 grid place-items-center p-6 text-center text-red-700">
          The 3D teeth couldn&apos;t be loaded. Check your internet connection, then reload the page.
        </p>
      )}
    </div>
  );
}

// dentition ("adult" or "baby") -> promise of its tooth templates, built
// once per page session (files downloaded and turned into geometry, normals,
// wisdom teeth, preset lookups). Opening the chart again, or switching the
// chart date back and forth across the 7th birthday, then reuses them
// instead of doing all of that again. Each viewer draws its own copies of
// the templates (see makeArches), never the templates themselves.
// The price: the vertex arrays stay in memory for the session (roughly
// 23 MB for the adult set, 16 MB for the baby set).
const dentitionCache = new Map();

function loadToothTemplates(dentition) {
  if (!dentitionCache.has(dentition)) {
    const loading = buildToothTemplates(dentition);
    // A failed load isn't kept, so the next open tries again.
    loading.catch(() => dentitionCache.delete(dentition));
    dentitionCache.set(dentition, loading);
  }
  return dentitionCache.get(dentition);
}

// Starts loading a tooth set before any chart is open. The chart then shares
// this same load, finished or still running, instead of starting its own.
// A failure is ignored here: the cache above drops a failed load, so the
// chart tries again and shows its own error.
export function preloadTeeth(dentition) {
  loadToothTemplates(dentition).catch(() => {});
}

// presets.json serves both dentitions, so it is fetched once per session and
// its parsed contents (about 0.5 MB) are kept for the session.
let presetManifestLoading = null;

function loadPresetManifest() {
  if (!presetManifestLoading) {
    presetManifestLoading = fetch(PRESETS_URL).then((response) => {
      if (!response.ok) throw new Error(`Could not load ${PRESETS_URL} (${response.status})`);
      return response.json();
    });
    // A failed load isn't kept, so the next open tries again.
    presetManifestLoading.catch(() => (presetManifestLoading = null));
  }
  return presetManifestLoading;
}

// Every tooth of the dentition, ready to be drawn by any viewer:
// [{ toothNumber, template, presetFaces, overlaySource }].
async function buildToothTemplates(dentition) {
  const isAdult = dentition === "adult";
  const toothFiles = isAdult ? TOOTH_FILES : BABY_TOOTH_FILES;
  const [geometryByNumber, presetManifest] = await Promise.all([
    loadToothGeometries(toothFiles),
    loadPresetManifest(),
  ]);
  // By FDI number, because baby entries have no FMA id.
  const presetsByNumber = new Map(presetManifest.teeth.map((entry) => [entry.fdi, entry]));
  if (isAdult) addWisdomTeeth(geometryByNumber);

  return [...geometryByNumber].map(([toothNumber, template]) => {
    template.computeVertexNormals();
    // Measured once here, so the copies every viewer draws get them without
    // walking the vertices again.
    template.computeBoundingBox();
    template.computeBoundingSphere();
    return {
      toothNumber,
      template,
      presetFaces: presetFacesFor(toothNumber, template, presetsByNumber),
      overlaySource: overlaySourceFor(toothNumber, template, toothFiles),
    };
  });
}

// Downloads the teeth files: Map(FDI number -> BufferGeometry). The only
// place that knows the teeth come as STL files.
async function loadToothGeometries(toothFiles) {
  const loader = new STLLoader();
  const entries = Object.entries(toothFiles);
  // The STLs carry PRESETS_VERSION too, so a browser never pairs a cached
  // old tooth with new overlays and face lists made for a remodeled one.
  const loaded = await Promise.all(
    entries.map(([, fileName]) => loader.loadAsync(`${TEETH_FOLDER}/${fileName}.stl?v=${PRESETS_VERSION}`))
  );
  return new Map(entries.map(([number], index) => [Number(number), loaded[index]]));
}

// One viewer's own tooth meshes, one group per arch: { upper, lower }. Each
// mesh is named "tooth-<FDI number>" so a tooth can be found by its chart
// number. Its geometry is a sharedCopyOf the template plus a colour
// attribute of its own, because each viewer paints its teeth (hint tint,
// findings) on its own.
function makeArches(toothTemplates, toothMaterial) {
  // BodyParts3D is Z-up with the face towards -Y; three.js is Y-up. Turning
  // -90 degrees about X stands the teeth upright, facing +Z (the camera).
  const arches = { upper: new THREE.Group(), lower: new THREE.Group() };
  Object.values(arches).forEach((arch) => (arch.rotation.x = -Math.PI / 2));

  toothTemplates.forEach(({ toothNumber, template, presetFaces, overlaySource }) => {
    const geometry = sharedCopyOf(template);
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(geometry.getAttribute("position").count * 3, 3));
    const tooth = new THREE.Mesh(geometry, toothMaterial);
    tooth.name = `tooth-${toothNumber}`;
    tooth.userData.presetFaces = presetFaces;
    tooth.userData.overlaySource = overlaySource;
    tooth.userData.overlayState = "none"; // none | loading | ready | failed
    paintTooth(tooth, colorFor(ENAMEL_COLOR), []);
    arches[isLowerTooth(toothNumber) ? "lower" : "upper"].add(tooth);
  });
  return arches;
}

// presetName -> face ranges for one tooth. A wisdom tooth is a moved copy of
// the second molar with its triangles in the same order, so it uses the
// second molar's presets. Face numbers only fit the exact file they were
// made from, so a tooth whose triangle count doesn't match gets none rather
// than colours in the wrong places.
// Besides presets.json's own presets, every tooth gets two worked out here
// for the extraction marks: "whole_tooth" (every triangle) and "crown" (see
// lib/toothCrown.js). The crown is measured along the tooth's biting
// direction: presets.json's frame for adult teeth, and straight up (lower)
// or down (upper) for baby teeth, which have no frame. A wisdom tooth keeps
// its second molar's triangle order, so the faces found on it still fit.
function presetFacesFor(toothNumber, geometry, presetsByNumber) {
  const sourceNumber = toothNumber % 10 === 8 ? toothNumber - 1 : toothNumber;
  const entry = presetsByNumber.get(sourceNumber);
  const triangleCount = geometry.getAttribute("position").count / 3;
  const wholeTooth = [[0, triangleCount]];
  if (!entry || entry.triangle_count !== triangleCount) {
    console.warn(`No 3D presets for tooth ${toothNumber}: presets.json doesn't match its model file.`);
    // The whole tooth needs no presets, so Missing still shows.
    return { whole_tooth: wholeTooth };
  }
  const occlusalDirection = entry.frame?.occlusal ?? (isLowerTooth(toothNumber) ? [0, 0, 1] : [0, 0, -1]);
  const gumLine = [...(entry.presets.class5_facial ?? []), ...(entry.presets.class5_lingual ?? [])];
  return {
    ...entry.presets,
    whole_tooth: wholeTooth,
    crown: crownFaceRanges(geometry.getAttribute("position").array, gumLine, occlusalDirection),
  };
}

// Where a tooth's preset overlays come from: { url, placement }. The
// overlays are in the file's STL coordinates, so placement is the change
// made to this tooth's geometry, to be made to the overlays too: none for
// the real teeth (their geometry is used as loaded), and for a wisdom
// tooth the move from its second molar (see wisdomTeeth.js).
// toothFiles: the loaded set's FDI -> file map (adult or baby).
function overlaySourceFor(toothNumber, geometry, toothFiles) {
  const isWisdomTooth = toothNumber % 10 === 8;
  const sourceNumber = isWisdomTooth ? toothNumber - 1 : toothNumber;
  return {
    url: overlayUrlFor(sourceNumber, toothFiles[sourceNumber]),
    placement: isWisdomTooth ? geometry.userData.fromSecondMolar : null,
  };
}

// Colours a tooth: baseColor everywhere, then each mark's triangles.
// marks: [{ faces: [[firstTriangle, count], ...], color }]. STL geometry
// isn't indexed, so triangle i is vertices 3i, 3i + 1 and 3i + 2.
function paintTooth(tooth, baseColor, marks) {
  const colors = tooth.geometry.getAttribute("color");
  for (let vertex = 0; vertex < colors.count; vertex++) {
    colors.setXYZ(vertex, baseColor.r, baseColor.g, baseColor.b);
  }
  for (const { faces, color } of marks) {
    for (const [firstTriangle, count] of faces) {
      for (let vertex = firstTriangle * 3; vertex < (firstTriangle + count) * 3; vertex++) {
        colors.setXYZ(vertex, color.r, color.g, color.b);
      }
    }
  }
  colors.needsUpdate = true;
}

// Adds 18, 28, 38 and 48, made from the second molars (see wisdomTeeth.js).
function addWisdomTeeth(geometryByNumber) {
  // Arch centres from the real teeth only, measured before any are added.
  const archBoxes = { upper: new THREE.Box3(), lower: new THREE.Box3() };
  geometryByNumber.forEach((geometry, toothNumber) => {
    geometry.computeBoundingBox();
    archBoxes[isLowerTooth(toothNumber) ? "lower" : "upper"].union(geometry.boundingBox);
  });

  for (const quadrant of [1, 2, 3, 4]) {
    const isUpper = quadrant <= 2;
    geometryByNumber.set(
      quadrant * 10 + 8,
      makeWisdomTooth({
        secondMolar: geometryByNumber.get(quadrant * 10 + 7),
        firstMolar: geometryByNumber.get(quadrant * 10 + 6),
        archCenter: archBoxes[isUpper ? "upper" : "lower"].getCenter(new THREE.Vector3()),
        isUpper,
      })
    );
  }
}

// Scene, camera, lights, controls, tooth clicks and the render loop.
// toothHandlers: { onClick(toothNumber, { keepChoice }), onDoubleClick(toothNumber) }.
function createViewer(container, toothHandlers) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  // Light grey (Tailwind gray-100) so the cream teeth stand off the background.
  renderer.setClearColor("#F3F4F6");
  // The canvas fills its box through CSS. A width in pixels would hold the
  // page layout open at whatever size it first had (too wide on phones).
  Object.assign(renderer.domElement.style, { display: "block", width: "100%", height: "100%" });
  container.appendChild(renderer.domElement);

  // This viewer's own materials, disposed when it closes. Not shared at
  // module level: three.js (r186) adds a "dispose" listener to every material
  // it draws, and renderer.dispose() doesn't take it off, so a shared material
  // kept every closed chart's renderer alive (see sharedCopyOf).
  // One material for every tooth: each triangle's colour (enamel, the hint
  // tint or a finding) comes from the tooth's own colour attribute.
  const toothMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35 });
  // A missing tooth: the same colours, see-through, so it reads as "no
  // longer there" next to a tooth for extraction (a solid red crown).
  // depthWrite off so the teeth behind it still show through.
  const seeThroughToothMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.35,
    transparent: true,
    opacity: 0.35,
    depthWrite: false,
  });
  // One overlay material per colour (hex -> material), made when first needed.
  const overlayMaterials = new Map();
  const overlayMaterialFor = (hex) => {
    if (!overlayMaterials.has(hex)) overlayMaterials.set(hex, createOverlayMaterial(hex));
    return overlayMaterials.get(hex);
  };

  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight("#FFFFFF", "#B0B0B0", 1.6));
  const keyLight = new THREE.DirectionalLight("#FFFFFF", 1.8);
  keyLight.position.set(40, 60, 100);
  scene.add(keyLight);

  // Units are millimetres, so near/far are set for a ~100 mm model.
  const camera = new THREE.PerspectiveCamera(35, 1, 1, 2000);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;

  // OrbitControls also moves the model on Shift-, Ctrl- or Cmd-drag with the
  // left button. Only right-drag should move it, and Shift is already used
  // for "Shift-click to mark several teeth". So, just before OrbitControls
  // reads a press, panning is turned off for a left press with one of those
  // keys (such a drag then does nothing) and back on for every other press.
  // The listener is on the container in the capture phase, because that runs
  // before the canvas's own listeners, including OrbitControls'.
  const blockModifierPan = (event) => {
    const isLeftButton = event.button === 0;
    const hasPanModifier = event.shiftKey || event.ctrlKey || event.metaKey;
    controls.enablePan = !(isLeftButton && hasPanModifier);
  };
  container.addEventListener("pointerdown", blockModifierPan, { capture: true });

  // Each arch hangs from a pivot at its own centre, so each can be turned to
  // show its biting side and moved into place on its own. Findings hang
  // under the teeth (overlays), so they turn and hide with them.
  const pivots = { upper: new THREE.Group(), lower: new THREE.Group() };
  Object.values(pivots).forEach((pivot) => scene.add(pivot));
  let teeth = [];
  let teethByArch = null; // { upper: [...meshes], lower: [...meshes] }
  let archCenters = null; // each arch's centre while standing upright
  let archDepths = null; // each arch's front-to-back size
  let currentArch = "upper";
  let shownFindings = [];
  let hintFinding = null;

  // Drawing a still picture 60 times a second wastes battery, so a frame is
  // only drawn when something on screen has changed. Camera moves are picked
  // up by the render loop; every other change asks for a frame here.
  let needsRender = true;
  const requestRender = () => (needsRender = true);

  // Height (px) kept free at the top of the canvas for the controls; 0 when
  // the canvas is wide enough for them to sit beside the arch.
  let topInset = 0;

  const resize = () => {
    const { clientWidth, clientHeight } = container;
    // false: set the drawing size only, leave the CSS size at 100%.
    renderer.setSize(clientWidth, clientHeight, false);
    camera.aspect = clientWidth / clientHeight;
    topInset = clientWidth < NARROW_CANVAS_WIDTH ? CONTROLS_TOP_INSET : 0;
    if (topInset > 0) {
      // Moves the picture's centre down by half the inset, to the middle of
      // the free part below the controls. A negative y shifts the drawn
      // window up over the scene, so the scene appears lower on screen.
      camera.setViewOffset(clientWidth, clientHeight, 0, -topInset / 2, clientWidth, clientHeight);
    } else {
      camera.clearViewOffset();
    }
    camera.updateProjectionMatrix();
    requestRender();
  };
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(container);
  resize();

  const shownTeeth = () => teeth.filter((tooth) => tooth.visible);
  const stopClickTracking = trackToothClicks(renderer.domElement, camera, shownTeeth, toothHandlers);

  // "change" fires on every camera move. Listening for it, rather than
  // checking what the loop's own controls.update() returns, matters for zoom:
  // the wheel and pinch handlers apply the whole zoom in their own update()
  // call, so the loop's call afterwards sees nothing left to move.
  controls.addEventListener("change", requestRender);

  // update() is still called every frame to play out the glide (damping)
  // after the user lets go; each step of it fires "change".
  renderer.setAnimationLoop(() => {
    controls.update();
    if (needsRender) {
      renderer.render(scene, camera);
      needsRender = false;
    }
  });

  // Starts loading a tooth's preset overlays (once) and repaints when they
  // arrive. They hang under the tooth mesh, so they take its position, turn
  // and visibility. While they load, and if they can't be loaded, the tooth's
  // own triangles are coloured instead, so the finding still shows.
  let isDisposed = false;
  const loadOverlays = (tooth) => {
    const { userData } = tooth;
    if (userData.overlayState !== "none") return;
    userData.overlayState = "loading";
    loadPresetOverlays(userData.overlaySource.url)
      .then((geometries) => {
        if (isDisposed) return;
        // White until repaint() gives each shown overlay its finding's colour.
        userData.overlays = makeOverlayMeshes(geometries, userData.overlaySource.placement, overlayMaterialFor("#FFFFFF"));
        userData.overlays.forEach((overlay) => tooth.add(overlay));
        userData.overlayState = "ready";
        repaint();
      })
      .catch((error) => {
        if (isDisposed) return;
        console.warn(
          `Couldn't load the preset overlays for tooth ${toothNumberOf(tooth)} (${userData.overlaySource.url}); colouring its triangles instead.`,
          error
        );
        userData.overlayState = "failed";
        repaint();
      });
  };

  // Shows every tooth's findings from shownFindings: each one turns on its
  // preset overlay in the finding's colour; the rest stay hidden. Teeth that
  // can take the chosen hintFinding (the same rule the page uses to accept a
  // click) get a light tint of its colour. The tint is on the tooth
  // only, so the overlays on top always show in full colour.
  const repaint = () => {
    const classOption = hintFinding && findClassOption(hintFinding.classId);
    const hintColor = hintFinding && hintTintFor(findCondition(hintFinding.conditionId).hintColor);
    teeth.forEach((tooth) => {
      const toothNumber = toothNumberOf(tooth);
      const isMarkable = classOption && canMarkTooth(classOption, toothNumber, hintFinding.pickerGroupId);
      const toothFindings = shownFindings.filter((finding) => finding.toothNumber === toothNumber);
      tooth.material = toothFindings.some((finding) => findCondition(finding.conditionId).isSeeThrough)
        ? seeThroughToothMaterial
        : toothMaterial;
      const marks = toothFindings
        .flatMap((finding) => {
          const color = findCondition(finding.conditionId).color;
          return presetNamesFor(finding.classId, toothNumber).map((presetName) => ({ presetName, color }));
        });
      if (marks.length > 0) loadOverlays(tooth);

      const { overlays, overlayState, presetFaces } = tooth.userData;
      overlays?.forEach((overlay, presetName) => {
        const mark = marks.findLast((candidate) => candidate.presetName === presetName);
        overlay.visible = Boolean(mark);
        if (mark) overlay.material = overlayMaterialFor(mark.color);
      });
      // Until the overlays are ready (still downloading, or failed), colour the
      // tooth's own triangles so a finding shows the moment it is placed. The
      // whole tooth and the crown have no overlay at all, so they are always
      // coloured this way.
      const faceMarks = marks
        .filter(({ presetName }) => overlayState !== "ready" || !overlays.has(presetName))
        .map(({ presetName, color }) => ({ faces: presetFaces[presetName] ?? [], color: colorFor(color) }));
      paintTooth(tooth, isMarkable ? hintColor : colorFor(ENAMEL_COLOR), faceMarks);
    });
    requestRender();
  };

  // Shows "upper", "lower" or "both" from the biting side, front teeth
  // pointing away from the other arch (upper: front teeth at the top, lower:
  // at the bottom) and the patient's right on the left, like a dental chart.
  // With both, the upper arch sits above the lower one. Doesn't move the
  // camera, so adding a mark keeps the view the user turned to.
  const layOut = (archChoice) => {
    const gap = 6; // millimetres between the two arches
    for (const arch of ["upper", "lower"]) {
      const isShown = archChoice === "both" || archChoice === arch;
      teethByArch[arch].forEach((tooth) => (tooth.visible = isShown));
      // Lower teeth bite upwards, upper teeth downwards: a quarter turn about
      // the left-right axis points either biting side at the camera.
      pivots[arch].rotation.x = arch === "lower" ? Math.PI / 2 : -Math.PI / 2;
      const offset = archChoice === "both" ? archDepths[arch] / 2 + gap / 2 : 0;
      pivots[arch].position.set(0, arch === "upper" ? offset : -offset, 0);
      pivots[arch].updateMatrixWorld(true);
    }
  };

  return {
    // toothTemplates: from loadToothTemplates; this viewer draws its own
    // copies of them.
    showModel(toothTemplates) {
      const arches = makeArches(toothTemplates, toothMaterial);
      teethByArch = { upper: [...arches.upper.children], lower: [...arches.lower.children] };
      teeth = [...teethByArch.upper, ...teethByArch.lower];
      archCenters = {};
      archDepths = {};
      const archWidths = {};
      for (const arch of ["upper", "lower"]) {
        // pivot -> centring group -> arch: the centring group moves the
        // arch's centre onto the pivot, so turning the pivot turns the arch
        // about its own middle.
        arches[arch].updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(arches[arch]);
        archCenters[arch] = box.getCenter(new THREE.Vector3());
        archDepths[arch] = box.getSize(new THREE.Vector3()).z;
        archWidths[arch] = box.getSize(new THREE.Vector3()).x;
        const centring = new THREE.Group();
        centring.position.copy(archCenters[arch]).negate();
        centring.add(arches[arch]);
        pivots[arch].add(centring);
      }
      // Scaling the pivot scales the whole arch about its centre, overlays
      // included. Its depth is scaled too, so "both" still spaces the arches
      // by the gap.
      const upperScale = (archWidths.lower * UPPER_ARCH_WIDTH_RATIO) / archWidths.upper;
      pivots.upper.scale.setScalar(upperScale);
      archDepths.upper *= upperScale;
      requestRender();
    },
    // Tints the teeth the chosen finding can go on, so staff can see where
    // it may be placed. null puts every tooth back to plain enamel.
    showHint(selectedFinding) {
      hintFinding = selectedFinding;
      repaint();
    },
    // Switching arches also re-frames the camera on what is now shown.
    showArch(archChoice) {
      // Measure first: after entering full screen the canvas may have grown
      // before the resize observer has run, and framing needs the new shape.
      resize();
      currentArch = archChoice;
      layOut(archChoice);
      const { clientHeight } = container;
      // At least 0.3: on a tiny panel (shorter than the inset) the share
      // would be zero or negative and the camera would fly off. A panel with
      // no height yet uses the full share, as before the phone inset.
      const freeHeightShare =
        clientHeight > 0 ? Math.max((clientHeight - topInset) / clientHeight, 0.3) : 1;
      frameTeeth(shownTeeth(), camera, controls, freeHeightShare);
      requestRender();
    },
    // Repaints every tooth from the findings list, so the model always
    // matches the list exactly (adding and removing work the same way).
    // Several presets can be on one tooth at once.
    showFindings(findings) {
      shownFindings = findings;
      repaint();
    },
    dispose() {
      isDisposed = true;
      renderer.setAnimationLoop(null);
      stopClickTracking();
      container.removeEventListener("pointerdown", blockModifierPan, { capture: true });
      resizeObserver.disconnect();
      // Frees everything this viewer put on the graphics card, so nothing
      // keeps the renderer alive after it closes. Only this viewer's own
      // copies and materials are disposed: the cached templates stay for the
      // next open (disposing a copy frees this renderer's GPU buffers only,
      // never the shared vertex arrays).
      teeth.forEach((tooth) => {
        tooth.geometry.dispose();
        tooth.userData.overlays?.forEach((overlay) => overlay.geometry.dispose());
      });
      toothMaterial.dispose();
      seeThroughToothMaterial.dispose();
      overlayMaterials.forEach((material) => material.dispose());
      controls.dispose();
      renderer.dispose();
      // Browsers allow only a few live WebGL contexts (Chrome: 16) and free a
      // dropped one only when garbage collection gets to it. Losing it now
      // hands it back at once, so opening and closing the chart many times
      // never reaches "Too many active WebGL contexts".
      renderer.forceContextLoss();
      renderer.domElement.remove();
    },
  };
}

const toothNumberOf = (toothMesh) => Number(toothMesh.name.replace("tooth-", ""));

// Reports the FDI number of a clicked or double-clicked tooth. getShownTeeth
// leaves out the hidden arch, so its teeth can't catch clicks.
function trackToothClicks(canvas, camera, getShownTeeth, { onClick, onDoubleClick }) {
  const raycaster = new THREE.Raycaster();
  let pressStart = null;

  // FDI number of the shown tooth under the pointer, or null.
  const toothAt = (event) => {
    const bounds = canvas.getBoundingClientRect();
    const pointer = new THREE.Vector2(
      ((event.clientX - bounds.left) / bounds.width) * 2 - 1,
      -((event.clientY - bounds.top) / bounds.height) * 2 + 1
    );
    raycaster.setFromCamera(pointer, camera);
    // false: the teeth only, not their preset overlays (children).
    const [hit] = raycaster.intersectObjects(getShownTeeth(), false);
    return hit ? toothNumberOf(hit.object) : null;
  };

  // Only a left press (or a finger/pen tap, which also reports button 0) can
  // mark a tooth. Right-drag moves the model, so a short right-click must not
  // place a mark by accident.
  const handlePointerDown = (event) => {
    if (event.button !== 0) {
      pressStart = null;
      return;
    }
    pressStart = { x: event.clientX, y: event.clientY };
  };

  const handlePointerUp = (event) => {
    if (!pressStart) return;
    const moved = Math.hypot(event.clientX - pressStart.x, event.clientY - pressStart.y);
    pressStart = null;
    if (moved > CLICK_MOVE_LIMIT) return;
    const toothNumber = toothAt(event);
    // Shift-click: place the finding but keep it chosen for the next tooth.
    if (toothNumber !== null) onClick(toothNumber, { keepChoice: event.shiftKey });
  };

  const handleDoubleClick = (event) => {
    const toothNumber = toothAt(event);
    if (toothNumber !== null) onDoubleClick(toothNumber);
  };

  canvas.addEventListener("pointerdown", handlePointerDown);
  canvas.addEventListener("pointerup", handlePointerUp);
  canvas.addEventListener("dblclick", handleDoubleClick);
  return () => {
    canvas.removeEventListener("pointerdown", handlePointerDown);
    canvas.removeEventListener("pointerup", handlePointerUp);
    canvas.removeEventListener("dblclick", handleDoubleClick);
  };
}

// Below this canvas width (px) the arch fills the width and would sit under
// DentalChart3D's ModelControls, which then wrap to two touch-size rows.
const NARROW_CANVAS_WIDTH = 480;
// Height (px) of ModelControls when wrapped to two touch-size rows, plus a
// little room. Keep in step with ModelControls if its size changes.
const CONTROLS_TOP_INSET = 120;

// Puts the camera straight in front of the given teeth, just far enough back
// for them to fit the canvas in both width and height (phones are narrow).
// freeHeightShare: the part of the canvas height not covered by the controls
// (1 = all of it), so the teeth fit in the free part only.
function frameTeeth(teethToShow, camera, controls, freeHeightShare) {
  const box = new THREE.Box3();
  teethToShow.forEach((tooth) => box.expandByObject(tooth));
  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());

  const halfViewHeight = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const distanceForHeight = size.y / 2 / (halfViewHeight * freeHeightShare);
  const distanceForWidth = size.x / 2 / (halfViewHeight * camera.aspect);
  const distance = Math.max(distanceForHeight, distanceForWidth) * 1.15 + size.z / 2;

  camera.position.set(center.x, center.y, center.z + distance);
  camera.lookAt(center);
  controls.target.copy(center);
  controls.minDistance = distance * 0.3;
  controls.maxDistance = distance * 3;
  controls.update();
}
