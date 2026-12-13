// Which triangles of a tooth model are its crown, for the "For extraction"
// mark (only the crown is painted red).
//
// Why the gum-line band: every tooth model, adult and baby, has the Class 5
// presets, which sit on the tooth just above the gum. Their root-side edge is
// where the crown ends. Measured on teeth 11, 16, 36 and 41 it lies within
// about 1 mm of presets.json's crown_length_mm, and baby teeth (which have no
// crown length) have the band too.
//
// positions: the tooth's non-indexed xyz values (triangle i is vertices
//   3i, 3i + 1 and 3i + 2).
// gumLineRanges: [[firstTriangle, count], ...] of the Class 5 presets.
// occlusalDirection: [x, y, z] pointing from the root to the biting side.
// Returns the crown as [[firstTriangle, count], ...], in triangle order.
export function crownFaceRanges(positions, gumLineRanges, occlusalDirection) {
  const [dirX, dirY, dirZ] = occlusalDirection;
  const heightOfVertex = (vertex) =>
    positions[vertex * 3] * dirX + positions[vertex * 3 + 1] * dirY + positions[vertex * 3 + 2] * dirZ;

  // The band's root-side edge: its lowest vertex along the biting direction.
  let crownStart = Infinity;
  for (const [firstTriangle, count] of gumLineRanges) {
    for (let triangle = firstTriangle; triangle < firstTriangle + count; triangle++) {
      for (let corner = 0; corner < 3; corner++) {
        crownStart = Math.min(crownStart, heightOfVertex(triangle * 3 + corner));
      }
    }
  }
  if (crownStart === Infinity) return [];

  const ranges = [];
  const triangleCount = positions.length / 9;
  for (let triangle = 0; triangle < triangleCount; triangle++) {
    const centreHeight =
      (heightOfVertex(triangle * 3) + heightOfVertex(triangle * 3 + 1) + heightOfVertex(triangle * 3 + 2)) / 3;
    if (centreHeight < crownStart) continue;
    // Neighbouring crown triangles join one range, as the presets store them.
    const lastRange = ranges[ranges.length - 1];
    if (lastRange && lastRange[0] + lastRange[1] === triangle) {
      lastRange[1] += 1;
    } else {
      ranges.push([triangle, 1]);
    }
  }
  return ranges;
}
