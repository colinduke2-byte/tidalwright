// Tidewright: Gullhaven's town plan (layout wave W1, docs/LAYOUT-REVIEW.md problems 1 and 9). Pure data and pure helpers, no
// three.js: town.js computeLayout() turns it into positions on the real ground, and tests/town/plan-node.mjs checks the result.
//
// Coordinates are the harbour frame town.js lays out in: W(u, v), with u metres out along the inlet from the beach at its head
// (negative u is inland, up the combe) and v metres across it (negative v is the west bank, positive the east bank).
//
// The town:
//   the quay street  along the west bank from the quay root to the head of the inlet, across the hard at the head and up the east
//                    bank past the slip to the foot of the lookout trail (town.js builds it from the shore line, as before).
//                    The working front: fish market at the quay root, harbour office, cannery, chandlery, the Gull and Anchor
//                    and a net loft facing the water; on the east bank a net loft, the shipwright's shed, the ice house by the
//                    slip and two cottages.
//   the back lane    a terrace path behind the west bank row, reached by two flights of steps from the quay street, with
//                    cottages above it looking out over the roofs.
//   the combe street from the head of the inlet up the combe, through a small square (the harbour museum and the aquarium face
//                    each other across it) and on up the hill to the school, cottages on both sides.
// Buildings are placed relative to the street they front: `on` names the street, `at` is the u where the front meets it, `side`
// says which side of the street (+1 / -1 across the street's own left), `back` is the gap from the street's centre line to the
// front wall. `side` is the sign of the building's offset across the street in v (the frame's across-the-inlet axis): -1 toward the
// west, +1 toward the east. town.js searches a few metres round that for the best ground (least plinth, nothing buried), keeps the door on the
// street, and turns the front to face the street.

/** The quay and the slip stay where they were (TOWNS-AUDIT, LAYOUT-REVIEW): the quay root at u = 68 on the west bank, the slip at u = 15 on the east. */
export const QUAY_U = 68;
export const SLIP_U = 15;
/** How far a door's front step may be from a street's edge and still count as on the street (m). */
export const DOOR_REACH = 4.2;
/** Gap from the street's centre line to the front wall, unless a building says otherwise (m): half the street, a kerb, a verge, a step. */
export const BACK = 3.5;

// The extra streets (the quay street is built from the shore by town.js). Points are [u, v]; `from` names a street whose nearest
// point the first point joins (the walkers' network), `to` the same for the last point. hw: half the paved width. steps: lay
// stone steps where the street climbs steeper than about 1 in 9.
export const STREETS = [
  { id: 'combe', hw: 1.5, steps: true, from: 'quay',
    pts: [[-8, 0], [-14, 0.5], [-22, 1.5], [-30, 3], [-36, 4], [-42, 4], [-48, 4], [-54, 3.5], [-61, 2], [-68, 0.5], [-75, -1], [-82, -2.5], [-88, -1.5], [-92, 1.5], [-95, 5.5], [-96.5, 10]] },
  { id: 'lane', hw: 1.0, steps: true, from: 'stepsN', to: 'stepsS', pts: [[54.6, -66], [47, -65], [38, -63.5], [30, -61.5], [23, -59]] },
  { id: 'stepsN', hw: 0.85, steps: true, from: 'quay', pts: [[54.6, -53.3], [54.6, -59], [54.6, -66]] },
  { id: 'stepsS', hw: 0.85, steps: true, from: 'quay', pts: [[27.6, -46.5], [25, -53], [23, -59]] },
];
/** The square on the combe street: centre, half sizes along u and v (m). Paved, a pump and benches, a lamp at each corner. */
export const SQUARE = { u: -42, v: 4, hu: 8, hv: 8.5 };

// The buildings. key: the save-safe id (doors, spots, people's homes and workplaces use it; the old ids are kept). kind: what town.js
// builds (house spec family). on: the street; at: where along it (u, m); side: which side of it (the sign of v); end: past the street's
// end instead; dir: a set outward direction (u, v) in place of the street's normal; back: the gap from the street's line to the wall (m).
// w: width along the front, d: depth. door: false for the open market hall. Cottages are numbered on from the old six.
export const BUILDINGS = [
  // the west bank, facing the water across the quay street
  { key: 'office', kind: 'office', on: 'quay', bank: 'w', at: 60.1, side: -1, w: 5.6, d: 5.5 },
  { key: 'market', kind: 'market', on: 'quay', bank: 'w', at: 68.6, side: -1, w: 6.4, d: 5.6, back: 3.2, door: false },
  { key: 'cannery', kind: 'cannery', on: 'quay', bank: 'w', at: 46.5, side: -1, w: 12.5, d: 7.2 },
  { key: 'chandlery', kind: 'chandlery', on: 'quay', bank: 'w', at: 33.5, side: -1, w: 6, d: 5 },
  { key: 'tavern', kind: 'tavern', on: 'quay', bank: 'w', at: 19.5, side: -1, w: 9, d: 7 },
  { key: 'loft2', kind: 'loft', on: 'quay', bank: 'w', at: 8, side: -1, w: 5.5, d: 4.2 },
  // the back lane: cottages above the west bank row, facing the sea over its roofs
  { key: 'cottage0', kind: 'cottage', on: 'lane', at: 50.5, side: -1, w: 5.6, d: 4.4, back: 3.0 },
  { key: 'cottage2', kind: 'cottage', on: 'lane', at: 41.5, side: -1, w: 5, d: 4.4, back: 3.0 },
  { key: 'cottage4', kind: 'cottage', on: 'lane', at: 32.5, side: -1, w: 5.6, d: 4.4, back: 3.0 },
  // the east bank, facing the water across the quay street
  { key: 'loft1', kind: 'loft', on: 'quay', bank: 'e', at: 0, side: 1, w: 5.5, d: 4.2 },
  { key: 'slipShed', kind: 'slipShed', on: 'quay', bank: 'e', at: 25, side: 1, w: 7, d: 6 },
  { key: 'icehouse', kind: 'icehouse', on: 'quay', bank: 'e', at: 33.5, side: 1, w: 4.6, d: 4.4 },
  { key: 'cottage3', kind: 'cottage', on: 'quay', bank: 'e', at: 42, side: 1, w: 5, d: 4.4 },
  { key: 'cottage5', kind: 'cottage', on: 'quay', bank: 'e', at: 50.5, side: 1, w: 5.6, d: 4.4 },
  // the combe street, the square and the school
  { key: 'cottage1', kind: 'cottage', on: 'combe', at: -17, side: 1, w: 5.6, d: 4.4 },
  { key: 'cottage6', kind: 'cottage', on: 'combe', at: -16, side: -1, w: 5, d: 4.4 },
  { key: 'cottage7', kind: 'cottage', on: 'combe', at: -26, side: -1, w: 6.2, d: 4.4 },
  { key: 'museum', kind: 'museum', on: 'combe', at: -42, side: 1, w: 9, d: 6, back: SQUARE.hv + 3.6 },
  { key: 'aquarium', kind: 'aquarium', on: 'combe', at: -42, side: -1, w: 9.5, d: 6.4, back: SQUARE.hv + 3.6 },
  { key: 'cottage8', kind: 'cottage', on: 'combe', at: -62, side: 1, w: 5.6, d: 4.4 },
  { key: 'cottage9', kind: 'cottage', on: 'combe', at: -66, side: -1, w: 5, d: 4.4 },
  { key: 'cottage10', kind: 'cottage', on: 'combe', at: -76, side: 1, w: 6.2, d: 4.4 },
  { key: 'cottage11', kind: 'cottage', on: 'combe', at: -82, side: -1, w: 5.6, d: 4.4 },
  { key: 'school', kind: 'school', on: 'combe', at: -101, end: true, dir: [-1, 0], w: 9.5, d: 5, back: 3.2 },
];

/** Where the boats are drawn up on the hard at the head of the inlet ([u, v, yaw offset]), and the net racks on the turf above it.
 *  Clear of the streets (tests/town/plan-node.mjs): the walkers' route along the quay street passes between them. */
export const HARD = {
  boats: [[3, -14, 0.3, 'punt', '#c8513d'], [3.5, -9, -0.2, 'punt', '#5f8a6a'], [2.5, 12, 0.25, 'gig', '#2f5f7a'], [3.5, 17, -0.35, 'punt', '#e0c36a']],
  racks: [[-2, -21.6, 0.4], [0.4, -26.4, -0.3]],
};

/** Things in the town that are not the town's: the Scorpion carved stone by the quay (carvings.js, site). World x, z; no wall within r m. */
export const STANDING = [{ x: -1550, z: -3048, r: 1.2, what: 'the Scorpion stone (carvings.js)' }];

/** The built-up ground in the harbour frame ([u0, u1, v0, v1]): islands/cliffs.js keeps its grass tufts, gorse, trees and boulders off it. */
export const BUILT = [[0, 82, -82, -28], [-12, 10, -40, 40], [-10, 64, 14, 68], [-114, -8, -24, 28]];
export const keepClear = (u, v) => BUILT.some(([u0, u1, v0, v1]) => u >= u0 && u <= u1 && v >= v0 && v <= v1);

// ───────────────────────── pure helpers (used by town.js and the tests) ─────────────────────────
/** Nearest point of polyline pts ([{x, z}]) to (x, z): { d, i, t, x, z } (segment i, fraction t along it). */
export function nearestOnLine(pts, x, z) {
  let best = { d: Infinity, i: 0, t: 0, x: pts[0].x, z: pts[0].z };
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1], dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz;
    const t = L2 > 0 ? Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / L2)) : 0, px = a.x + dx * t, pz = a.z + dz * t, d = Math.hypot(x - px, z - pz);
    if (d < best.d) best = { d, i, t, x: px, z: pz };
  }
  return best;
}
/** Oriented footprint corners of a building record { x, z, ry, w, d } (front faces (sin ry, cos ry)), padded by pad. */
export function corners(b, pad = 0) {
  const c = Math.cos(b.ry || 0), s = Math.sin(b.ry || 0), hw = b.w / 2 + pad, hd = b.d / 2 + pad;
  return [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([lx, lz]) => [b.x + lx * c + lz * s, b.z - lx * s + lz * c]);
}
/** Do two convex quads overlap (separating axis)? */
export function overlap(A, B) {
  for (const P of [A, B]) for (let i = 0; i < P.length; i++) {
    const [x0, z0] = P[i], [x1, z1] = P[(i + 1) % P.length], nx = z1 - z0, nz = x0 - x1;
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (const [x, z] of A) { const d = x * nx + z * nz; a0 = Math.min(a0, d); a1 = Math.max(a1, d); }
    for (const [x, z] of B) { const d = x * nx + z * nz; b0 = Math.min(b0, d); b1 = Math.max(b1, d); }
    if (a1 < b0 || b1 < a0) return false;
  }
  return true;
}
/**
 * Ground under a footprint on a 9 x 9 grid (the layout review's sampling): { lo, hi }. over(lo, hi) (optional) is asked after each row of the grid with
 * the least and most so far: true gives the footprint up (null), for a caller that already knows it cannot win.
 */
export function footGround(H, b, over = null) {
  let lo = Infinity, hi = -Infinity; const c = Math.cos(b.ry || 0), s = Math.sin(b.ry || 0);
  for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) {
    const lx = (i / 4 - 1) * b.w / 2, lz = (j / 4 - 1) * b.d / 2, h = H(b.x + lx * c + lz * s, b.z - lx * s + lz * c);
    if (h < lo) lo = h; if (h > hi) hi = h;
    if (j === 8 && over && over(lo, hi)) return null;
  }
  return { lo, hi };
}
