import { isExtractionCondition, toothTypeOf } from "./cavityClasses.js";

// Keeps findings on one tooth from stacking. A tooth is split into areas
// that don't overlap, and each class covers one or more of them:
//
//   back teeth:  "biting"  - the chewing surface: its groove, plus the mesial
//                            and/or distal edge for class 2
//   front teeth: "mesial" / "distal" - the sides, class 3 or 4 (the grade)
//                "pit"    - the tongue-side pit, class 1
//   every tooth: "gum-facial" / "gum-lingual" - the gum line, class 5
//
// Placing a finding, area by area:
//   - empty area: the finding goes in
//   - same colour: they combine (edges add up, the higher grade wins, so
//     class 2 covers class 1 and class 4 covers class 3)
//   - other colour: the new finding replaces what was there
// The tooth's findings are then written back from its areas, so the list
// always reads the way the dentist would chart it (one "Mesial and Distal"
// instead of a mesial plus a distal, for example).

const isBackTooth = (toothNumber) => toothTypeOf(toothNumber) !== "anterior";

// The areas one finding covers: { areaName: { edges, grade } }.
// edges only matter on the biting surface (which class 2 edges it reaches).
function areasOf(classId, toothNumber) {
  const [, classNumber, ...sideWords] = classId.split("-");
  const grade = Number(classNumber);
  const side = sideWords.join("-"); // "mesial", "distal", "mesial-distal", "facial", "lingual" or ""
  const sides = side === "mesial-distal" ? ["mesial", "distal"] : side ? [side] : [];

  if (grade === 5) return { [`gum-${side}`]: { edges: [], grade } };
  if (grade === 1) return isBackTooth(toothNumber) ? { biting: { edges: [], grade } } : { pit: { edges: [], grade } };
  if (grade === 2) return { biting: { edges: sides, grade } };
  // Class 3 and 4: one area per side of a front tooth.
  return Object.fromEntries(sides.map((sideName) => [sideName, { edges: [], grade }]));
}

// Area name -> { conditionId, edges, grade } for everything on the tooth.
function toothAreas(toothFindings) {
  const areas = {};
  for (const finding of toothFindings) {
    for (const [name, part] of Object.entries(areasOf(finding.classId, finding.toothNumber))) {
      areas[name] = mergeArea(areas[name], { conditionId: finding.conditionId, ...part });
    }
  }
  return areas;
}

// Same colour combines; another colour replaces.
function mergeArea(existing, incoming) {
  if (!existing || existing.conditionId !== incoming.conditionId) return incoming;
  return {
    conditionId: existing.conditionId,
    edges: [...new Set([...existing.edges, ...incoming.edges])],
    grade: Math.max(existing.grade, incoming.grade),
  };
}

// Writes the tooth's areas back as findings ({ classId, conditionId }).
function findingsFromAreas(areas) {
  const findings = [];

  if (areas.biting) {
    const { edges, conditionId } = areas.biting;
    const hasMesial = edges.includes("mesial");
    const hasDistal = edges.includes("distal");
    const classId =
      hasMesial && hasDistal ? "class-2-mesial-distal"
      : hasMesial ? "class-2-mesial"
      : hasDistal ? "class-2-distal"
      : "class-1";
    findings.push({ classId, conditionId });
  }
  if (areas.pit) findings.push({ classId: "class-1", conditionId: areas.pit.conditionId });

  // Both sides alike (same grade and colour) read as one "Mesial and Distal".
  const { mesial, distal } = areas;
  if (mesial && distal && mesial.grade === distal.grade && mesial.conditionId === distal.conditionId) {
    findings.push({ classId: `class-${mesial.grade}-mesial-distal`, conditionId: mesial.conditionId });
  } else {
    if (mesial) findings.push({ classId: `class-${mesial.grade}-mesial`, conditionId: mesial.conditionId });
    if (distal) findings.push({ classId: `class-${distal.grade}-distal`, conditionId: distal.conditionId });
  }

  for (const side of ["facial", "lingual"]) {
    const gum = areas[`gum-${side}`];
    if (gum) findings.push({ classId: `class-5-${side}`, conditionId: gum.conditionId });
  }
  return findings;
}

const sameFindings = (first, second) =>
  first.length === second.length &&
  first.every((finding) =>
    second.some((other) => other.classId === finding.classId && other.conditionId === finding.conditionId)
  );

// Places { classId, conditionId } on a tooth that already has toothFindings.
// Returns the tooth's findings afterwards (without ids) and what happened:
//   "added"     - it simply joined the tooth's findings
//   "unchanged" - the tooth already had it (or a finding that covers it)
//   "combined"  - it merged with or replaced something already there
//
// The extraction marks (Missing, For extraction) are about the whole tooth,
// so they don't share it with anything: placing one replaces every other
// finding on the tooth, and placing a cavity finding on a tooth with one
// replaces that mark (the dentist charts what is there now).
export function placeOnTooth(toothFindings, toothNumber, newFinding) {
  if (isExtractionCondition(newFinding.conditionId)) {
    return placeExtractionMark(toothFindings, newFinding);
  }

  const cavityFindings = toothFindings.filter((finding) => !isExtractionCondition(finding.conditionId));
  const droppedExtractionMark = cavityFindings.length < toothFindings.length;
  const before = findingsFromAreas(toothAreas(cavityFindings));
  const after = findingsFromAreas(toothAreas([...cavityFindings, { ...newFinding, toothNumber }]));

  if (droppedExtractionMark) return { findings: after, change: "combined" };
  if (sameFindings(before, after)) return { findings: after, change: "unchanged" };
  const isPlainAdd = sameFindings([...before, newFinding], after);
  return { findings: after, change: isPlainAdd ? "added" : "combined" };
}

// The tooth ends up with only the extraction mark.
function placeExtractionMark(toothFindings, newFinding) {
  const mark = { classId: newFinding.classId, conditionId: newFinding.conditionId };
  if (toothFindings.length === 0) return { findings: [mark], change: "added" };
  if (sameFindings(toothFindings, [mark])) return { findings: [mark], change: "unchanged" };
  return { findings: [mark], change: "combined" };
}

// The 3D chart lists the findings placed most recently first. A finding's
// id can't be used to remember which ones those are: it changes every time
// its tooth is saved (save_tooth_findings deletes and re-inserts the
// tooth's findings, and the first save on a carried-forward date copies the
// whole chart). So a finding is named by what it is: tooth, class and
// condition.
export const findingKey = (finding) => `${finding.toothNumber}|${finding.classId}|${finding.conditionId}`;

// The findings with the ones named in recentKeys (keys from findingKey,
// newest first) at the top, newest first. The others keep the order they
// came in (tooth order, from the database). Keys with no finding (it was
// removed) are skipped; a key listed twice counts where it is newest.
// A copy is sorted, because `findings` is React state and must not change.
// sort() keeps equal items in their order, which keeps the others in place.
export function newestPlacedFirst(findings, recentKeys) {
  const rankOf = (finding) => {
    const position = recentKeys.indexOf(findingKey(finding));
    return position === -1 ? recentKeys.length : position;
  };
  const sorted = [...findings];
  sorted.sort((first, second) => rankOf(first) - rankOf(second));
  return sorted;
}
