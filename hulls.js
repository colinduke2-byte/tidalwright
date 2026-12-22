// Tidewright: the character of each keelboat's hull (Phase 8 boat wave, docs/BOATS-REVIEW.md sections 4 and 6). ship.js
// draws the hulls; this file says how each one differs: her bow and stern, her wales and rubbing strakes, her keel and
// rudder, and her paint. Everything here is drawn only: the lines the sailing and the sea read (ship.js makeLines, the
// RIG numbers, the hull mask, the deck table) do not change, so she sails exactly as before.
// Boat space: +z bow, +x port, y up, waterline y = 0.
import * as THREE from 'three';

const { clamp, lerp } = THREE.MathUtils;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// ───────────────────────────── Per boat ─────────────────────────────
// By ship.js tier (always find a boat with shipyard.js tierOf(id)): 0 sloop, 1 cutter, 2 schooner, 3 three-master,
// 6 smack, 7 lugger. The ketch, junk, yacht, catamaran and the small boats have builders of their own.
//   bow     'clipper' (a hollow cutwater and knee reaching forward under the bowsprit), 'plumb' (an upright stem post),
//           'spoon' (a rounded forefoot, the stem raked)
//   stern   'counter' (the topsides carried aft over the rudder head and closed by a raked, curved transom),
//           'lute' (the bulwark carried aft past the transom as a skirt), 'transom' (upright, the rudder hung on it)
//   keel    the long keel in side view: fwd (where its leading edge leaves the hull, a share of the bow's z), toe (where
//           it reaches full depth), root, foot (half thickness at the garboard and at the bottom, m, before the scale)
//   wale    rubbing strakes besides the sheer wale: [height below the sheer in plank widths, proud (m), colour ('trim',
//           'stripe', 'hull'), height (m)] per strake; a thin one in the stripe's colour is a cove line
//           heel (optional) the z of the keel's after end, the sternpost (default -2.4)
//   knee    the clipper's knee: how far it reaches forward of the stem at its head (m, before the scale)
//   stemIron the stem band is iron (a working boat's)
//   band    (optional) the hull's own sheer stripe (ship.js buildBigHull's stripe rows), m below the sheer: [top, bottom]
//   ports   (optional, with band) painted ports along the band: z0, z1, step (m), w, h (m), color
//   transom (optional) 'hull': her counter's transom in her topsides' paint (a steel ship's), not varnished
//   paint   her default colours where the player has not painted her (hull, stripe, bottom, boot, trim)
export const HULLS = {
  0: { name: 'sloop', bow: 'spoon', stern: 'counter', wale: [],
    paint: { hull: '#fbf3e4', stripe: '#e8553d', bottom: '#1f5568', boot: '#ffffff' } },
  1: { name: 'cutter', bow: 'plumb', stern: 'counter', keel: { fwd: 0.7, toe: 0.42, root: 0.1, foot: 0.075 }, wale: [[2.5, 0.022], [1.0, 0.006, 'gilt', 0.022]], gilt: '#d9b45a',
    paint: { hull: '#2c4866', stripe: '#efe7d2', bottom: '#8a3328', boot: '#f3ead6' } },
  2: { name: 'schooner', bow: 'spoon', stern: 'counter', keel: { fwd: 0.62, toe: 0.3, root: 0.11, foot: 0.08 }, wale: [[3.4, 0.02]],
    paint: { hull: '#f6f1e4', stripe: '#1f4f6e', bottom: '#2c3a2f', boot: '#c9a24a' } },
  3: { name: 'three-master', bow: 'clipper', knee: 0.4, stern: 'counter', keel: { fwd: 0.55, toe: 0.22, root: 0.12, foot: 0.085 }, wale: [[2.78, 0.03, 'hull', 0.09], [1.1, 0.008, 'gilt', 0.025]], gilt: '#dcb24c',
    paint: { hull: '#26302c', stripe: '#ece3cb', bottom: '#9a4a2c', boot: '#efe6cf' } },
  6: { name: 'smack', bow: 'plumb', stemIron: true, stern: 'lute', keel: { fwd: 0.78, toe: 0.5, root: 0.12, foot: 0.095 }, wale: [[2.72, 0.035], [4.6, 0.03]],
    paint: { hull: '#2b2724', stripe: '#b8462e', bottom: '#5a3a28', boot: '#d8cdb4' } },
  7: { name: 'lugger', bow: 'plumb', stern: 'counter', keel: { fwd: 0.72, toe: 0.45, root: 0.09, foot: 0.07 }, wale: [[2.6, 0.02]],
    paint: { hull: '#eef0ea', stripe: '#2f7f86', bottom: '#4b2f24', boot: '#24302e' } },
};
export const hullOf = (tier) => HULLS[tier] || null;
// The long keels of the boats with builders of their own (same fields as HULLS[t].keel). The expedition ketch: deep and long,
// her forefoot kept down (no cut-away) so she tracks and lies quiet hove-to. The junk: a long shallow keel timber under her
// flat floors, reaching full depth early and running nearly her whole length (her deep rudder does the work).
export const OWN_KEELS = {
  ketch: { fwd: 0.86, toe: 0.62, root: 0.13, foot: 0.1, heel: -2.655 },   // (heel: her sternpost carried aft to the rudder's stock)
  junk: { fwd: 0.88, toe: 0.82, root: 0.15, foot: 0.12 },
};
/** The long keel's shape for a RIG entry (null: she has none of this kind). */
export const keelOf = (G) => HULLS[G.tier]?.keel || (G.ketch ? OWN_KEELS.ketch : G.junk ? OWN_KEELS.junk : null);

// ───────────────────────────── Freeboard and sheer (drawn only) ─────────────────────────────
// The shape drawn over the lines the sailing reads (ship.js shapeLines; hullMaskProfile keeps the old lines, so the sea, the
// ride and the sailing do not change). By tier, the stretched keelboats:
//   dS     how far the sheer is raised at each of the eight hull stations, transom to stem (m): more freeboard, and a sheer
//          that sweeps up to the bow from its low point a little abaft amidships
//   deck   the deck follows a share of that rise from `from` (boat z, the forward end of the cockpit and the helm, whose deck
//          stays where it is) over `ramp` metres; abaft it the bulwark grows instead
//   counter  a counter or lute stern carried aft of the old transom, above the water: len (m aft of z -3.3 at the sheer),
//          knuckle (the height of its underside under the new transom), sweep (how quickly that underside lifts clear of the
//          water), taper (how much narrower the transom is), rake (its transom leans aft at the head, m per m of height).
//          The stern gear (taffrail, ensign staff, rod holders, grill, name, vane, platform) goes aft with it.
//   spoon    a drawn curve for the stem (fleet.js stemCurve): forward of `from` the forefoot is drawn `back` aft at the height `foot`
//          and carried `over` forward again above it, easing at `ease` per m. subs: stations drawn between each pair of the lines' own
export const SHAPES = {
  // The sloop: the deck is where it was (crew.js); a low bulwark that sweeps up to a spoon bow, a short raked counter aft.
  0: { dS: [0.09, 0.05, 0.03, 0.03, 0.045, 0.075, 0.105, 0.13], deck: null, spoon: { from: 1.9, foot: 0.35, back: 0.24, over: 0.27, ease: 3.2 }, subs: [2, 3, 3, 3, 3, 3, 4],
    counter: { len: 0.3, knuckle: 0.2, sweep: 1.35, taper: 0.07, rake: 0.42 } },
  // The cutter: a pilot cutter's upright stem, rounded at the forefoot, and her long, low counter with a small oval transom.
  1: { stem: { back: 0.13, over: 0.06, ease: 1, run: 1 }, dS: [0.17, 0.15, 0.17, 0.18, 0.19, 0.23, 0.27, 0.29], deck: { from: -0.45, ramp: 2.5, share: 0.5 },
    counter: { len: 0.7, knuckle: 0.42, sweep: 1.5, taper: 0.24, rake: 0.5 } },
  2: { stem: { back: 0.16, over: 0.3, ease: 0.75, run: 1.1 }, dS: [0.22, 0.18, 0.19, 0.18, 0.19, 0.23, 0.29, 0.34], deck: { from: -0.45, ramp: 3, share: 0.6 },
    counter: { len: 0.8, knuckle: 0.48, sweep: 1.6, taper: 0.3, rake: 0.55 } },
  3: { stem: { back: 0.14, over: 0.34, ease: 1.5, run: 1.1 }, dS: [0.23, 0.18, 0.18, 0.17, 0.16, 0.19, 0.26, 0.29], deck: { from: -0.45, ramp: 3, share: 0.6 },
    counter: { len: 0.9, knuckle: 0.5, sweep: 1.6, taper: 0.3, rake: 0.6 } },
  6: { stem: { back: 0.17, over: 0.06, ease: 1, run: 1 }, dS: [0.12, 0.1, 0.12, 0.14, 0.16, 0.2, 0.25, 0.28], deck: { from: -0.45, ramp: 3, share: 0.5 },
    counter: { len: 0.5, knuckle: 0.55, sweep: 1.4, taper: 0.15, rake: 0.25 } },
  7: { stem: { back: 0.18, over: 0.26, ease: 0.9, run: 1.1 }, dS: [0.08, 0.05, 0.05, 0.06, 0.09, 0.14, 0.2, 0.24], deck: { from: -0.45, ramp: 2.5, share: 0.6 },
    counter: { len: 0.6, knuckle: 0.42, sweep: 1.6, taper: 0.25, rake: 0.5 } },
  9: { stem: { back: 0.1, over: 0.3, ease: 0.85, run: 1.1 }, dS: [0.2, 0.15, 0.16, 0.16, 0.17, 0.22, 0.28, 0.32], deck: { from: -0.45, ramp: 3, share: 0.6 },
    counter: { len: 0.85, knuckle: 0.5, sweep: 1.6, taper: 0.3, rake: 0.6 } },
  11: { dS: [0.14, 0.09, 0.06, 0.05, 0.08, 0.15, 0.25, 0.32], deck: { from: -0.45, ramp: 3, share: 0.3 } },
};
// The stem's profile (SHAPES[t].stem), drawn: the lines' stem is a straight rise out of the water and an upright post, with a corner
// between them. back: how far that corner is drawn aft (m), so the forefoot is one curve; over: how far the stem head reaches forward
// of the lines' (m); ease: below 1 a round, spoon profile, 1 a straight rake, above 1 the hollow of a clipper's. p -> p, forward of
// `run` sloop metres from the stem, all of it at the stem itself.
export function stemProfile(S, bow, k, yk, yh) {
  const from = bow - (S.run ?? 1) * k, w = 0.42 * Math.sqrt(k);
  return (p) => {
    if (p.z <= from) return p;
    const u = sstep(from, bow, p.z), v = Math.max(0, (p.y - yk) / (yh - yk));
    p.z += u * ((S.over || 0) * Math.pow(Math.min(v, 1.15), S.ease || 1) - (S.back || 0) * Math.exp(-Math.pow((p.y - yk) / w, 2)));
    return p;
  };
}
export const shapeOf = (tier) => SHAPES[tier] || null;
/** Her paint as built, into ship.js's colour table C before the player's own paint (look) goes on: hull, bottom and boot
 *  top; her sheer stripe goes in C.wale (the hull's own stripe only: C.stripe also dyes sail bands, roofs and gear). */
export function paintAsBuilt(C, tier, look = {}) {
  const P = paintOf(tier), L = LIVERY[tier];
  if (P) { C.hull = P.hull; C.bottom = P.bottom; C.boot = P.boot; }
  C.wale = look.stripe || P?.stripe || null;
  C.roof = look.stripe || L?.roof || null; C.bul = L?.bul || null;
}
// Each boat's own colours beyond her hull, as built (by tier; the sloop and the catamaran wear the red of ship.js's C):
//   roof   her deckhouse roofs' canvas (the player's trim colour dyes it, as it does the sloop's)
//   bul    the inside of her bulwarks (else white)
//   cloth  the sail cloth she comes with (ship.js CLOTHS: 1 tanbark), until the player chooses another cloth or a dye
//   jib    her headsails' cloth; band: the bands in her sails (and round the headsails' edge)
//   paint  hull, stripe, bottom and boot top of a boat that has no HULLS entry
export const LIVERY = {
  1: { roof: '#d6c39b', bul: '#efe2c4', jib: '#f1e6cb', band: '#2f5276' },                 // the pilot cutter: navy, buff decks, cream headsails
  2: { roof: '#7ea6b3', jib: '#f4f1e6', band: '#2d6a8f' },                 // the schooner: white and sea blue
  3: { roof: '#56705f', bul: '#e6e4cf', jib: '#efe3c6', band: '#41604f' },                 // the three-master: bottle green and gilt
  4: { band: '#2c4a6e', paint: { hull: '#efcb6a', stripe: '#2c4a6e', bottom: '#1f5568', boot: '#ffffff' } },   // the dinghy: butter yellow
  5: { band: '#3f9d98', paint: { hull: '#a5d3cc', stripe: '#f7f1e2', bottom: '#2f5f68', boot: '#ffffff' } },   // the flats skiff: shallow-water green
  6: { roof: '#7d8781', bul: '#cfb27a', cloth: 1, band: '#74301f' },                       // the smack: tarred black, lead-grey roof, bark-tanned sails
  7: { roof: '#3b8b92', jib: '#8cc5c4', band: '#2f7f86' },                 // the pearl lugger: teal
  9: { roof: '#dd8f3c', bul: '#e4e4d2', jib: '#e8a453', band: '#dd8f3c', paint: { hull: '#4a6f60', stripe: '#f0e4c6', bottom: '#8a3c2a', boot: '#f0e4c6' } },   // the expedition ketch: green, with a roof and headsails that show from far off
  10: { bul: '#efe4cb', jib: '#fbf8f0', band: '#76222e', paint: { hull: '#6e1f2b', stripe: '#d8b056', bottom: '#33454c', boot: '#f3ead6' } },   // the racing yacht: deep red under varnish and gilt
  11: { roof: '#47705f', bul: '#587d6b', cloth: 1, band: '#74301f', paint: { hull: '#8f5c37', stripe: '#b63c2b', bottom: '#2e2722', boot: '#e4d3a8' } },   // the junk: oiled wood, red and green, tanned sails
  12: { roof: '#90a09a', jib: '#efe6cf', band: '#3d5669' },                // the brigantine
  13: { roof: '#c4b088' },                                                 // the barque
};
/** Her hull's paint as built: { hull, stripe, bottom, boot }, or null for the sloop's own colours. */
export const paintOf = (tier) => HULLS[tier]?.paint || LIVERY[tier]?.paint || null;

// ───────────────────────────── The deck table (read by the deck, rig and cabin agents; only this file writes it) ─────────────
// Per tier: the hull stations Z (boat frame, from the transom to the stem), the deck's height Y at each (what the crew walks
// on, ship.js G.deck), its half breadth W inside the rail, and the stretch of deck the crew walk (zmin to zmax). Read
// between stations with deckAt / breadthAt (linear, as ship.js does). The deck follows the drawn sheer (SHAPES below):
// abaft z -0.45 it is where it always was (the helm, the cockpit), forward of that it rises with the sheer. W is the sailing
// lines' and did not move. tests/hulls/hulls-node.mjs checks these still match ship.js.
export const DECKS = {
  0: { Z: [-3.3, -2.6, -1.5, 0, 1.4, 2.5, 3.2, 3.7],
    Y: [0.67, 0.64, 0.61, 0.63, 0.7, 0.8, 0.88, 0.95],
    W: [0.774, 0.954, 1.115, 1.175, 0.997, 0.614, 0.283, 0.018],
    zmin: -2.6, zmax: 2.8 },
  1: { Z: [-3.3, -2.36, -0.883, 1.131, 3.011, 4.489, 5.429, 6.1],
    Y: [0.67, 0.64, 0.612, 0.717, 0.886, 1.132, 1.327, 1.44],
    W: [0.942, 1.168, 1.371, 1.447, 1.228, 0.747, 0.341, 0.02],
    zmin: -2.6, zmax: 5.2 },
  2: { Z: [-3.3, -2, 0.043, 2.829, 5.429, 7.471, 8.771, 9.7],
    Y: [0.67, 0.64, 0.623, 0.784, 0.964, 1.252, 1.508, 1.67],
    W: [1.079, 1.353, 1.599, 1.693, 1.435, 0.856, 0.384, 0.018],
    zmin: -2.6, zmax: 8.8 },
  3: { Z: [-3.3, -1.84, 0.454, 3.583, 6.503, 8.797, 10.257, 11.3],
    Y: [0.67, 0.64, 0.639, 0.795, 0.992, 1.305, 1.603, 1.76],
    W: [1.047, 1.433, 1.755, 1.861, 1.554, 0.875, 0.348, 0.016],
    zmin: -2.6, zmax: 10.4 },
  6: { Z: [-3.3, -2.08, -0.163, 2.451, 4.891, 6.809, 8.029, 8.9],
    Y: [0.67, 0.64, 0.617, 0.761, 0.973, 1.297, 1.575, 1.73],
    W: [1.018, 1.381, 1.675, 1.777, 1.506, 0.871, 0.391, 0.014],
    zmin: -2.6, zmax: 8 },
  7: { Z: [-3.3, -2.3, -0.729, 1.414, 3.414, 4.986, 5.986, 6.7],
    Y: [0.67, 0.64, 0.612, 0.677, 0.811, 1.017, 1.204, 1.33],
    W: [1.007, 1.303, 1.564, 1.652, 1.443, 0.946, 0.465, 0.022],
    zmin: -2.6, zmax: 5.8 },
};
const lin = (Z, A, z) => { const n = Z.length; if (z <= Z[0]) return A[0]; for (let i = 1; i < n; i++) if (z <= Z[i]) return A[i - 1] + (A[i] - A[i - 1]) * (z - Z[i - 1]) / (Z[i] - Z[i - 1]); return A[n - 1]; };
/** The deck's height at z on tier t (null for a boat this file does not hold). */
export const deckAt = (t, z) => (DECKS[t] ? lin(DECKS[t].Z, DECKS[t].Y, z) : null);
/** The deck's half breadth inside the rail at z on tier t. */
export const breadthAt = (t, z) => (DECKS[t] ? lin(DECKS[t].Z, DECKS[t].W, z) : null);

// ───────────────────────────── Foils ─────────────────────────────
// Half thickness of a foil section at u along the chord (0 leading edge, 1 trailing edge), 1 at its thickest.
export const foil = (u) => { u = clamp(u, 0, 1); return Math.max(0, (0.2969 * Math.sqrt(u) - 0.126 * u - 0.3516 * u * u + 0.2843 * u * u * u - 0.1015 * u * u * u * u) / 0.1); };
// A long keel's section along her length: a round leading edge, parallel sides, a squared heel where the rudder hangs.
const longFoil = (u) => (u < 0.28 ? foil(u * 0.3 / 0.28) : lerp(1, 0.55, sstep(0.7, 1, u)));

// A lofted solid of the port side and its mirror. P(i, j) -> [x, y, z]: i across the rows (top to bottom), j along the
// chord (leading to trailing). Every point with x = 0 closes the solid there. Smooth normals from the grid.
function loft(B, ni, nj, P, color, flag = 0) {
  const V = (a) => new THREE.Vector3(a[0], a[1], a[2]), pt = [];
  for (let i = 0; i < ni; i++) { const r = []; for (let j = 0; j < nj; j++) r.push(V(P(i, j))); pt.push(r); }
  const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3();
  const nor = pt.map((row, i) => row.map((p, j) => {
    tmpA.subVectors(pt[Math.min(ni - 1, i + 1)][j], pt[Math.max(0, i - 1)][j]);
    tmpB.subVectors(row[Math.min(nj - 1, j + 1)], row[Math.max(0, j - 1)]);
    const n = new THREE.Vector3().crossVectors(tmpB, tmpA);
    if (n.x < 0) n.negate();
    if (n.lengthSq() < 1e-12) n.set(1, 0, 0);
    n.normalize(); n.x = Math.max(n.x, 0.05); return n.normalize();
  }));
  const m = (p) => new THREE.Vector3(-p.x, p.y, p.z);
  for (let i = 0; i < ni - 1; i++) for (let j = 0; j < nj - 1; j++) {
    const a = pt[i][j], b = pt[i + 1][j], c = pt[i + 1][j + 1], d = pt[i][j + 1];
    const na = nor[i][j], nb = nor[i + 1][j], nc = nor[i + 1][j + 1], nd = nor[i][j + 1];
    B.quad(a, b, c, d, color, na, nb, nc, nd, flag);
    B.quad(m(a), m(b), m(c), m(d), color, m(na), m(nb), m(nc), m(nd), flag);
  }
}

// ───────────────────────────── Keels ─────────────────────────────
// The long keel of a stretched hull, faired into the garboards: its root runs inside the hull along the keel line, its
// leading edge sweeps down from the forefoot in a curve to the toe, its bottom is the old keel's underside (the keel
// upgrades bolt on there), and its heel ends square at the sternpost (z0) ahead of the rudder. K: ship.js KIT.
export function buildLongKeel(B, G, K, color, flag = 0) {
  const k = keelOf(G), kq = Math.sqrt(G.keelK), bow = G.bow;
  const z0 = k.heel ?? -2.4, zf = bow * k.fwd, zt = lerp(z0, zf, k.toe + (1 - k.toe) * 0.25), kd = 0.3 * G.keelK;
  const yk = K.keelAt((-2.4 + bow * 0.62) / 2) - kd + 0.06;   // the underside the old plate keel had: the upgrades fit there
  const NI = 7, NJ = 19, root = (z) => K.keelAt(z) + 0.05;
  // Row i: v from the root (0) to the bottom (1), then a closing row on the centre line.
  const vs = [0, 0.12, 0.3, 0.55, 0.8, 1, 1];
  loft(B, NI, NJ, (i, j) => {
    const v = vs[i], u = Math.min(1, j / (NJ - 2));   // (the last column closes the heel on the centre line)
    const zl = lerp(zf, zt, Math.pow(v, 0.55)), z = lerp(zl, z0, u);   // the leading edge curves down and aft
    const yb = Math.min(yk, root(z) - 0.05), y = lerp(root(z), yb, v) - (i === NI - 1 ? 0.035 * kq : 0);
    const T = (k.foot + (k.root - k.foot) * (1 - v) * (1 - v) + 0.06 * Math.pow(1 - v, 6)) * kq;   // a fillet into the garboards
    return [i === NI - 1 ? 0 : T * longFoil(u) * (j === NJ - 1 ? 0.0 : 1), y, z];
  }, color, flag);
  return { yk, z0, zf };
}

// The sloop's fin: a foil fin from z -0.55 to 0.95 at the root, upright edges (the deep keel upgrade's plates join
// them), down to y -1.43, with a faired lead bulb in place of the old block.
export function buildSloopFin(B, color, lead, flag = 0) {
  const NI = 6, NJ = 12, zl = 0.95, zt = -0.55, vs = [0, 0.25, 0.55, 0.85, 1, 1];
  loft(B, NI, NJ, (i, j) => {
    const v = vs[i], u = j / (NJ - 1), y = lerp(-0.47, -1.36, v) - (i === NI - 1 ? 0.02 : 0);
    const c0 = zl - 0.08 * v, c1 = zt + 0.12 * v, z = lerp(c0, c1, u);   // a little taper to the tip
    return [i === NI - 1 ? 0 : lerp(0.075, 0.05, v) * foil(u), y, z];
  }, color, flag);
  // The bulb: a lead torpedo under the tip, longer than the fin's tip chord, round nose, fine tail.
  const NB = 7, NZ = 10, len = 1.25, zc = 0.22, yc = -1.39, r = 0.085;
  loft(B, NB, NZ, (i, j) => {
    const a = Math.PI * (i / (NB - 1)), u = j / (NZ - 1), rr = r * Math.pow(foil(u) / 1.0, 0.9);
    return [Math.sin(a) * rr * 1.1, yc + Math.cos(a) * rr, zc + len * 0.4 - len * u];
  }, lead, flag);
}

// ───────────────────────────── Rudders ─────────────────────────────
// A rudder blade in the tiller's frame, inside the box the old plate filled (centre zc, yc; height h; chord w): a foil
// section, an upright leading edge on the stock, the trailing edge raked and the lower aft corner well rounded.
export function buildRudderBlade(TB, color, zc, yc, h, w, thick = 0.07, flag = 0) {
  const NI = 7, NJ = 10, top = yc + h / 2, bot = yc - h / 2, zL = zc + w / 2, vs = [0, 0.2, 0.45, 0.7, 0.88, 1, 1];
  loft(TB, NI, NJ, (i, j) => {
    const v = vs[i], u = j / (NJ - 1), y = lerp(top, bot, v) - (i === NI - 1 ? 0.01 : 0);
    const round = 1 - Math.sqrt(Math.max(0, 1 - Math.pow(sstep(0.55, 1, v), 2)));   // 0 above, rising to 1 at the bottom
    const chord = w * (1 - 0.1 * v) * (1 - 0.55 * round), z = lerp(zL - 0.02 * round, zL - chord, u);
    return [i === NI - 1 ? 0 : (thick / 2) * (1 - 0.3 * v) * foil(0.04 + 0.96 * u), y, z];
  }, color, flag);
  // The stock along the leading edge, from the head of the blade to its foot.
  TB.geo(new THREE.CylinderGeometry(thick * 0.6, thick * 0.55, h - 0.02, 6, 1, false), color, TB.at(0, yc + 0.01, zL - 0.015));
}

// ───────────────────────────── Hull dress ─────────────────────────────
// Drawn on the hull after ship.js buildBigHull, from the lines in use (K: ship.js KIT): the rubbing strakes and the cove
// line, the stem (a post, a band, or a clipper's knee and trailboard), the transom's crown. The strakes are tagged 'hull'; the stem 'hullsstem',
// 'hullsknee', 'hullscrown' (tests/ship/clip.mjs mounts 'hulls*' on the hull, rail, keel and the gear that is bolted through them).
export function buildHullDress(B, G, K) {
  const H = HULLS[G.tier]; if (!H) return;
  const { V, C } = K, dk = K.dk, bow = G.bow, stern = K.stern ?? -3.3, k = (bow + 3.3) / 7;   // (stern: a counter's transom, aft of -3.3)
  const hb = (z, y) => K.halfBreadth(z, y);
  const pick = (c) => (c === 'trim' ? C.trim : c === 'stripe' ? C.wale || C.stripe : c === 'hull' ? C.hull : c === 'gilt' ? H.gilt || '#d4ac4e' : c || C.trim);
  // A strip standing proud of the hull along a line that follows the sheer: rubbing strakes and the cove line.
  B.tag('hull');   // (part of the hull: boatlooks.js reads anything else near the rail as an obstacle for its lines)
  for (const w of H.wale) {
    const [hPl, proud, col = 'trim', hh0 = 0.07] = w, hh = hh0 * dk, zEnd = bow - 0.03, n = Math.max(12, Math.round((zEnd - stern) / Math.max(0.3, (zEnd - stern) / 80)));
    const color = pick(col);
    const row = (z) => {
      const yc = K.sheerAt(z) - hPl * 0.15 * dk, yb = yc - hh / 2, yt = yc + hh / 2, p = proud * dk * (1 - 0.85 * sstep(zEnd - 1.4 * dk, zEnd, z));
      const xb = hb(z, yb), xt = hb(z, yt), dy = (xt - xb) / hh, dz = (hb(z + 0.05, yc) - hb(z - 0.05, yc)) / 0.1;
      const n0 = new THREE.Vector3(1, -dy, -dz).normalize();
      return { bi: V(xb - 0.004, yb, z), bo: V(xb + p, yb, z), to: V(xt + p, yt, z), ti: V(xt - 0.004, yt, z), n: n0 };
    };
    let a = row(stern + 0.06);
    for (let i = 1; i <= n; i++) {
      const b = row(lerp(stern + 0.06, zEnd, i / n));
      for (const sx of [1, -1]) {
        const m = (p) => V(sx * p.x, p.y, p.z), mn = (q) => new THREE.Vector3(sx * q.x, q.y, q.z), up = V(0, 1, 0), dn = V(0, -1, 0);
        B.quad(m(a.bo), m(a.to), m(b.to), m(b.bo), color, mn(a.n), mn(a.n), mn(b.n), mn(b.n));
        if (proud * dk < 0.02) continue;   // (a painted line: its face only)
        B.quad(m(a.ti), m(a.to), m(b.to), m(b.ti), color, up, up, up, up);
        B.quad(m(a.bi), m(a.bo), m(b.bo), m(b.bi), color, dn, dn, dn, dn);
      }
      a = b;
    }
  }
  // Painted ports (a steel ship's): black squares along her band (H.band: m below the sheer, ship.js draws it as the hull's
  // own stripe, standing proud 0.028 dk), just outside its face.
  if (H.ports && H.band) {
    const P = H.ports, yo = (H.band[0] + H.band[1]) / 2, n = Math.floor((P.z1 - P.z0) / P.step + 1e-6);
    for (let i = 0; i <= n; i++) {
      const z = P.z0 + i * P.step, yc = K.sheerAt(z) - yo, out = 0.028 * dk + 0.012;
      const x = (zz, y) => hb(zz, y) + out, za = z - P.w / 2, zb = z + P.w / 2, ya = yc - P.h / 2, yb = yc + P.h / 2;
      for (const sx of [1, -1]) {
        const nn = V(sx, 0, 0);
        B.quad(V(sx * x(za, ya), ya, za), V(sx * x(za, yb), yb, za), V(sx * x(zb, yb), yb, zb), V(sx * x(zb, ya), ya, zb), P.color, nn, nn, nn, nn);
      }
    }
  }
  // The stem: the keel line up round the forefoot to the stem head, as a post or a band.
  const sHead = Math.max(K.sheerAt(bow) - 0.3 * dk, G.tier < 2 && K.spritAt ? Math.min(K.sheerAt(bow) - 0.05, (G.tier ? K.spritAt(G, bow) : 1.02) - 0.13) : -9);   // (the stem head stops under the bowsprit's heel)
  if (H.bow === 'plumb' || H.bow === 'spoon') {
    B.tag('hullsstem');
    const plumb = H.bow === 'plumb', r = (plumb ? 0.045 : 0.03) * dk, color = H.stemIron ? '#3b3a38' : C.trim, pts = [];
    for (let i = 0; i <= 12; i++) { const z = bow - 1.7 * k * Math.pow(1 - i / 12, 1.7); pts.push(V(0, K.keelAt(z) - 0.01, z + 0.012 * i / 12)); }   // (closer together where she turns up into the stem)
    for (let i = 1; i <= 6; i++) pts.push(V(0, lerp(K.keelAt(bow), sHead, i / 6), bow + 0.012));
    for (let i = 0; i + 1 < pts.length; i++) B.rod(pts[i], pts[i + 1], r, r, color, 6, i + 2 === pts.length);
  }
  if (H.bow === 'clipper') {
    // The knee of the head: a hollow cutwater from the waterline reaching forward under the bowsprit, its upper part the
    // trailboard (in the stripe's colour: the carver's gilt goes there), a stem band up its leading edge.
    const yw = Math.max(0.1, K.keelAt(bow) - 0.05), yt = Math.min(K.sheerAt(bow) - 0.16 * dk, K.spritAt ? K.spritAt(G, bow) - 0.2 : 9), reach = H.knee * dk, ys = lerp(yw, yt, 0.62);
    const zF = (y) => bow + reach * Math.pow(clamp((y - yw) / (yt - yw), 0, 1), 1.7), T = 0.045 * dk;
    const part = (y0, y1, color, tag) => {
      B.tag(tag);
      const NI = 6, NJ = 4;
      loft(B, NI, NJ, (i, j) => {
        const v = clamp((i - 1) / (NI - 3), 0, 1), y = lerp(y1, y0, v), u = j / (NJ - 1), z = lerp(zF(y), bow - 0.18 * dk, u);
        return [i === 0 || i === NI - 1 ? 0 : T * (j === 0 ? 0.35 : lerp(0.8, 1, u)), y, z];
      }, color);
    };
    // the knee is her own colour from the water to the bowsprit; the trailboard is let into its head between two gilded mouldings,
    // a vine carved along it, and the head ends in a scroll (the billet) under the bowsprit
    const gilt = pick('gilt'), ym = lerp(ys, yt, 0.5);
    part(yw, yt, C.hull, 'hullsknee');
    const edge = (v, r, col, n = 2) => { for (const sx of [1, -1]) { let a = null; for (let i = 0; i <= n; i++) { const u = i / n, zz = lerp(bow - 0.16 * dk, zF(v) - 0.03 * dk, u), p = V(sx * (T * (u > 0.8 ? lerp(0.85, 0.4, (u - 0.8) / 0.2) : 1 - 0.2 * u) + 0.004), v - 0.05 * dk * (1 - u), zz); if (a) B.rod(a, p, r, r, col, 4); a = p; } } };
    edge(ys, 0.013 * dk, gilt); edge(yt - 0.015 * dk, 0.013 * dk, gilt);
    for (const sx of [1, -1]) for (let i = 0; i < 4; i++) {   // the leaves of the vine
      const u = 0.24 + 0.17 * i, zz = lerp(bow - 0.16 * dk, zF(ym) - 0.03 * dk, u), x = sx * (T * (1.02 - 0.2 * u) + 0.006), s2 = 0.05 * dk * (1.15 - 0.4 * u), up = i % 2 ? 1 : -1, n = V(sx, 0, 0), yy = ym - 0.03 * dk * (1 - u);
      B.quad(V(x, yy - up * s2 * 0.35, zz - s2 * 1.3), V(x, yy + up * s2 * 0.5, zz - s2 * 0.1), V(x, yy + up * s2 * 0.6, zz + s2 * 1.1), V(x, yy - up * s2 * 0.12, zz + s2 * 0.15), gilt, n, n, n, n);
    }
    const pts = []; for (let i = 0; i <= 5; i++) { const y = lerp(yw - 0.02, yt + 0.02, i / 5); pts.push(V(0, y, zF(y) + 0.008)); }
    for (let i = 0; i + 1 < pts.length; i++) B.rod(pts[i], pts[i + 1], 0.022 * dk, 0.022 * dk, C.trim, 5);
    const zb = zF(yt) - 0.005 * dk, rb = 0.075 * dk;   // the billet: two turns of a scroll curling back on itself
    for (let i = 0; i < 6; i++) { const f = (q) => { const a = 0.9 - q * 1.05, r = rb * (1 - q * 0.12); return V(0, yt - rb * 0.55 + r * Math.sin(a), zb - rb * 0.2 + r * Math.cos(a)); }; B.rod(f(i), f(i + 1), 0.03 * dk * (1 - i * 0.07), 0.03 * dk * (1 - (i + 1) * 0.07), gilt, 4); }
  }
  // The transom's crown: a shaped board across the head of the transom, higher in the middle (a counter's or a lute's).
  if (H.stern !== 'transom') {
    B.tag('hullscrown');
    const s = K.sheerAt(stern), x0 = Math.min(0.5, Math.max(0.2, K.beamAt(stern) - 0.06 * dk)),   // (inboard of the wind vane's tower)
      lift = (H.stern === 'lute' ? 0.03 : 0.045) * dk, th = 0.05 * dk, n = 8;
    const back = V(0, 0, -1), fwd = V(0, 0, 1), up = V(0, 1, 0);
    for (let i = 0; i < n; i++) {
      const xa = lerp(-x0, x0, i / n), xb = lerp(-x0, x0, (i + 1) / n), ya = s + lift * (1 - Math.pow(xa / x0, 2)), yb = s + lift * (1 - Math.pow(xb / x0, 2)), z1 = stern - 0.004, z0 = z1 - th;   // on the transom's face, aft of the rudder head
      B.quad(V(xa, s - 0.06 * dk, z0), V(xa, ya, z0), V(xb, yb, z0), V(xb, s - 0.06 * dk, z0), C.trim, back, back, back, back);
      B.quad(V(xa, s - 0.06 * dk, z1), V(xa, ya, z1), V(xb, yb, z1), V(xb, s - 0.06 * dk, z1), C.trim, fwd, fwd, fwd, fwd);
      B.quad(V(xa, ya, z0), V(xa, ya, z1), V(xb, yb, z1), V(xb, yb, z0), C.trim, up, up, up, up);
      B.quad(V(xa, ya - 0.035 * dk, z0 - 0.006), V(xa, ya - 0.012 * dk, z0 - 0.006), V(xb, yb - 0.012 * dk, z0 - 0.006), V(xb, yb - 0.035 * dk, z0 - 0.006), pick(H.gilt ? 'gilt' : 'stripe'), back, back, back, back);   // a gilt or painted line under its edge
    }
  }
}
