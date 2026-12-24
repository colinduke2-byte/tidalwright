// Driftwood Key, the plan (layout wave W2): the shape of the home island, its terraces, its paths and its plant zones, as data and
// pure maths (no three.js), so world.js (the ground and the camp props), islands/home.js (the shore dressing), trails.js (the
// footpaths) and the tests read one plan.
//
// The Key from the sea. The wind blows from the north-west (home.js WIND_TOWARD), so:
//   - the landing cove on the north side, where the jetty runs out, is sheltered by a high rocky headland to its west (Gull Point
//     in the comments, no name in the game) with the ridge of the Key running up it from the summit;
//   - the weather shore, west and north-west, is narrow sand and rock, the ground rising fast behind it;
//   - the lee shore, east round to south, is a broad gentle beach (the boat yard, the jetty of the home and the aquarium stand on it);
//   - a low rocky point on the east side of the cove carries the diving stage (cliffdive.js, The Ladder), a smaller rocky point
//     reaches out to the south-west;
//   - the summit (the lookout) has a rock outcrop beside it, the landmark you steer for.
// Buildings stand on terraces cut into the slope (PADS), so no floor stands more than a metre over its ground.
//
// World units are metres; north is -z. Every function here is cheap and pure (it is called for every terrain vertex).
import { NUM } from './regs.js';
import { sm, mix, clamp, N, fbm, polyDist, segDist } from './islands/common.js';

const g = (d, w) => Math.exp(-(d * d) / (2 * w * w));
// (a and b are bearings from atan2, so one turn at most to take off. This file is asked for the sea bed under every fish and hull
// many hundred times a frame, so the sines and the bell curves too far off to count, under 1e-15, are left out)
const ang = (a, b) => { const d = a - b; return d > Math.PI ? d - 2 * Math.PI : d < -Math.PI ? d + 2 * Math.PI : d; };
/** The wind blows toward this bearing (home.js WIND_TOWARD); the weather side faces the other way. */
const WX = Math.sin(0.8), WZ = Math.cos(0.8);

// ───────────────────────── the outline ─────────────────────────
// Changes to the old round outline (world.js coastS), in metres of land added (+) or taken (-) at a bearing th = atan2(x, z):
// th = 0 is south (+z), pi/2 east, +-pi north, -pi/2 west.
export const COAST = [
  { th: -2.32, add: 21, w: 0.16 },    // the weather headland north-west of the cove (its tip about (-50, -48))
  { th: -2.02, add: 7, w: 0.22 },     // its broad root, so the ridge runs out along it
  { th: 2.42, add: 4.5, w: 0.07 },    // the low rocky point east of the cove, under the diving stage
  { th: -0.86, add: 10, w: 0.12 },    // the small rocky point to the south-west
  { th: -1.45, add: -6, w: 0.2 },     // a rocky bight on the weather shore between the two points
  { th: Math.PI, add: -3.6, w: 0.1 },  // the head of the landing cove, so the jetty's root stays where it was
];
/** 0..1: how much (x, z) faces the weather (west round to north-west), less inside the cove. */
export function weather(x, z) { return weatherAt(x, z, Math.hypot(x, z)); }
function weatherAt(x, z, r0) {   // (r0: how far (x, z) is from the middle)
  const r = r0 || 1, dot = (x * WX + z * WZ) / r;
  const f = clamp(-dot * 1.5 - 0.15, 0, 1); if (f === 0 || r >= 60) return f;
  return f * (1 - g(ang(Math.atan2(x, z), Math.PI), 0.42) * sm(60, 30, r));
}
/** Signed distance to the new coast (negative inland), from the old one s0 at (x, z). */
export function coast(x, z, s0) { NUM[0] = x; NUM[1] = z; NUM[2] = s0; coastIn(); return NUM[0]; }
/** The same with its numbers in NUM (regs.js). */
export function coastIn() {
  const x = NUM[0], z = NUM[1], s0 = NUM[2], r = Math.hypot(x, z), th = Math.atan2(x, z);
  let dR = 0;
  for (let i = 0; i < COAST.length; i++) { const c = COAST[i], d = ang(th, c.th); if (d < 8.5 * c.w && d > -8.5 * c.w) dR += c.add * g(d, c.w); }
  const w = weatherAt(x, z, r);
  if (w > 0) dR += 2.2 * w * N(Math.cos(th) * 6.1 + 3, Math.sin(th) * 6.1 - 1);   // the weather shore is ragged
  NUM[0] = s0 - dR * sm(3, 16, r);
}

// ───────────────────────── the land ─────────────────────────
/** The ridge: from the summit out along the weather headland, and a lower spur to the south-west point. [x, z, height of the crest]. */
export const RIDGES = [
  { w: 8, pts: [[-2, -3, 10], [-18, -10, 6.5], [-32, -24, 9], [-44, -40, 8.5], [-53, -50, 4.5]] },
  { w: 7.5, pts: [[-2, -3, 10], [-14, 9, 7.5], [-30, 23, 5], [-46, 38, 3]] },
];
/** The outcrop by the summit, and the rocks on the headland and the points: [x, z, radius]. Boulder clusters stand on them. */
export const OUTCROPS = [
  { x: -9, z: -6.5, r: 4, rise: 2.4, n: 9, big: 1 },    // the summit outcrop, west of the lookout: the landmark
  { x: -44, z: -42, r: 5, rise: 1.4, n: 7, big: 0.8 },  // on the weather headland
  { x: -55, z: -52, r: 4, rise: 0.6, n: 6, big: 0.7 },  // its tip
  { x: 38, z: -40, r: 3.2, rise: 1.6, n: 5, big: 0.6 }, // the point under the diving stage
  { x: -49, z: 39, r: 3.5, rise: 0.6, n: 5, big: 0.6 }, // the south-west point
  { x: -57, z: -6, r: 3, rise: 0, n: 4, big: 0.5 },     // the weather bight
];
function ridgeH(x, z) {
  let best = 0; const out = [0, 0];
  for (const R of RIDGES) for (let i = 0; i < R.pts.length - 1; i++) {
    const a = R.pts[i], b = R.pts[i + 1], d = segDist(x, z, a[0], a[1], b[0], b[1], out), crest = mix(a[2], b[2], out[1]);
    const h = crest * g(d, R.w * (0.75 + 0.25 * out[1]));
    if (h > best) best = h;
  }
  return best;
}
function rockRise(x, z) { let h = 0; for (const o of OUTCROPS) if (o.rise) h += o.rise * sm(o.r + 1.5, o.r * 0.3, Math.hypot(x - o.x, z - o.z)); return h; }
/** Land height t metres inland of the coast (before the terraces). */
function landRaw(x, z, t) {
  const w = weather(x, z), lee = 1 - w;
  const k = mix(8, 2.6, w) + 2.5 * lee * clamp(((x * WX + z * WZ) / (Math.hypot(x, z) || 1)) * 2, 0, 1);   // the lee beach rises slowest
  const beach = 1.55 * (1 - Math.exp(-t / k)) + 0.015 * t;
  const up = Math.max(5.2 * sm(6, 44, t), ridgeH(x, z)) + 1.1 * fbm(x * 0.035 + 4, z * 0.035 - 2, 2) * sm(4, 20, t) + 1.2 * g(Math.hypot(x + 2, z + 3), 7);
  const rise = mix(10, 3.5, w);   // where the beach gives way to the slope behind it: soon on the weather shore
  return beach + up * sm(rise * 0.35, rise + 8, t) + rockRise(x, z) * sm(0, 3, t) + 0.35 * N(x * 0.11, z * 0.11) * sm(3, 12, t);
}

// ───────────────────────── terraces ─────────────────────────
/**
 * Level ground for every building (home.js PLOTS and settlers.js PLOTS, the biggest house a plot takes) and the camp: a terrace of the
 * footprint plus `pad` m all round at height y (the mean of the ground under it when y is not given), blended out over `ease` m.
 * tests/layout/key-node.mjs checks there is one for every plot.
 */
export const PADS = [
  // home.js PLOTS (x, z, ry, w, d)
  { id: 'house', x: 11, z: -12, ry: 3.3, w: 7.6, d: 5.4, y: 4.6, pad: 1.0 },
  { id: 'trophy', x: -8, z: -14, ry: 2.9, w: 7.2, d: 3.8, y: 4.4 },
  { id: 'lookout', x: -1, z: -4, ry: 0, w: 3.4, d: 3.4, y: 8.6, pad: 0.8 },
  { id: 'garden', x: -11, z: 15, ry: 2.356, w: 9.4, d: 7.0 },
  { id: 'smokehouse', x: 25, z: 4, ry: 0.4, w: 4.2, d: 3.6 },
  { id: 'workshop', x: 37, z: 8, ry: 1.2, w: 7.2, d: 4.4 },
  { id: 'icehouse', x: 25, z: 27, ry: 0.57, w: 4.2, d: 3.8 },
  { id: 'netloft', x: 33, z: 19.5, ry: 0.57, w: 5.6, d: 4.2 },
  { id: 'carepen', x: -14, z: 39, ry: 0.15, w: 6.6, d: 5.2, y: 1.5 },
  // settlers.js PLOTS (the biggest house each takes)
  { id: 'p1', x: 32, z: -17, ry: 3.0, w: 7.0, d: 5.4 },
  { id: 'p2', x: 42, z: -5, ry: 1.75, w: 5.4, d: 4.4 },
  { id: 'p3', x: -24, z: -6, ry: -1.9, w: 5.4, d: 4.4 },
  { id: 'p4', x: -38, z: 3, ry: -1.45, w: 4.2, d: 3.6, y: 3.0 },
  { id: 'p5', x: -35, z: 18, ry: -1.2, w: 5.4, d: 4.4 },
  { id: 'p6', x: -26, z: 31, ry: -0.7, w: 7.0, d: 5.4 },
  { id: 'p7', x: -3, z: 33, ry: 0.05, w: 5.4, d: 4.4 },
  { id: 'p8', x: 7, z: 34, ry: 0.1, w: 5.4, d: 4.4 },
  { id: 'p9', x: 22, z: -15, ry: 3.1, w: 4.2, d: 3.6, y: 3.6 },
  { id: 'p10', x: -27, z: 10, ry: -1.4, w: 7.0, d: 5.4 },
  { id: 'p11', x: 21, z: -4, ry: 3.0, w: 5.4, d: 4.4, y: 5.0 },
  // the camp and the market stall (world.js and market.js place them on the flattest ground near these)
  { id: 'hut', x: -16, z: -27, ry: 0.9, w: 6, d: 6, y: 2.9, pad: 0.8, ease: 5, quay: true },
  { id: 'market', x: 10, z: -20.5, ry: 0, w: 5, d: 4, y: 3.1, quay: true },
].map((p) => ({ pad: 1.6, ease: 8, ...p }));
const padLocal = (p, x, z) => { const c = Math.cos(p.ry), s = Math.sin(p.ry), dx = x - p.x, dz = z - p.z; return [dx * c - dz * s, dx * s + dz * c]; };
// a terrace's height: the mean of the ground under its footprint, set once (the raw land, so terraces do not feed each other)
let PAD_Y = null;
function padYs(rawAt) {
  return PADS.map((p) => {
    if (p.y != null) return p.y;
    const c = Math.cos(p.ry), s = Math.sin(p.ry); let sum = 0, n = 0;
    for (let u = -1; u <= 1.001; u += 0.5) for (let v = -1; v <= 1.001; v += 0.5) { const lx = u * p.w / 2, lz = v * p.d / 2; sum += rawAt(p.x + lx * c + lz * s, p.z - lx * s + lz * c); n++; }
    return sum / n;
  });
}
/** Distance (m) from (x, z) to the outside of a pad's terrace (0 inside). */
function padDist(p, x, z) { const [lx, lz] = padLocal(p, x, z), ex = Math.abs(lx) - p.w / 2 - p.pad, ez = Math.abs(lz) - p.d / 2 - p.pad; return Math.hypot(Math.max(0, ex), Math.max(0, ez)); }

/**
 * The land height at (x, z), t metres inland of the new coast, with the terraces cut in. raw(x, z) gives the land without terraces
 * (world.js passes its own lookup so terrace heights are found on the same ground).
 */
export function land(x, z, t, rawAt) {
  let h = landRaw(x, z, t);
  if (x < -75 || x > 75 || z < -75 || z > 75) return h;
  if (!PAD_Y) PAD_Y = padYs(rawAt);
  // each terrace pulls the ground to its height, fading out over its ease; where two meet, the nearer one wins (soft weights, so the
  // ground stays continuous, but inside a terrace's own footprint the others count for nothing)
  let wmax = 0, sw = 0, sy = 0;
  for (let i = 0; i < PADS.length; i++) {
    const p = PADS[i]; if (Math.abs(x - p.x) > 14 || Math.abs(z - p.z) > 14) continue;
    const d = padDist(p, x, z); if (d >= p.ease) continue;
    const w = sm(p.ease, 0, d) * (p.quay ? 1 : sm(0, COAST_EASE, t)), k = w / ((d + 0.05) * (d + 0.05));
    wmax = Math.max(wmax, w); sw += k; sy += k * PAD_Y[i];
  }
  return wmax > 0 ? mix(h, sy / sw, wmax) : h;
}
// A terrace's pull fades out over the last COAST_EASE m to the coast, so a terrace near the shore never leaves a step at the
// waterline (the sea side of the coast is not the Key's land, so the fill used to run out over the beach and stop in a bank of bare
// sand: the brown cut faces seen from the west under p4 and p5, and on the north shore under the care pen). Pads marked quay keep
// their bank: the landing by the jetty root and the camp, whose jetty, water and hammock palm were laid out on it.
const COAST_EASE = 5;
export { landRaw };
/** The terrace height of a pad by id (null before the ground is first asked for). */
export const padY = (id) => { const i = PADS.findIndex((p) => p.id === id); return PAD_Y && i >= 0 ? PAD_Y[i] : null; };

/** The camp (world.js): the hut on its terrace under the headland, the fire on the sand below it, the rowboat drawn up east of the jetty,
 *  the palm the hammock hangs from. */
export const CAMP = { hut: { x: -16, z: -27 }, fire: { x: -7, z: -28 }, boat: { x: 19, z: -27 },
  palm: { x: -30.79, z: -31.23 } };   // the hammock's palm on the headland above the hut (planted, so the hammock never depends on where the strand's palms fall)

// ───────────────────────── rock, paths and plant zones ─────────────────────────
/** 0..1 bare rock on the land at (x, z) of height h (the outcrops, the headland, the weather shore just above the sand). */
export function rockAt(x, z, h) {
  let r = 0;
  for (const o of OUTCROPS) r = Math.max(r, sm(o.r + 2.5, o.r * 0.4, Math.hypot(x - o.x, z - o.z)));
  const w = weather(x, z);
  r = Math.max(r, w * sm(0.5, 0.9, w) * sm(0.6, 1.4, h) * sm(4.5, 2.2, h) * sm(-0.2, 0.3, N(x * 0.18 + 2, z * 0.18)));
  return clamp(r * (0.75 + 0.35 * N(x * 0.5, z * 0.5)), 0, 1);
}
/**
 * The footpaths (trails.js builds them as trodden sand, flush with the ground): the shore path round the landing and the lee side, and the
 * paths from the jetty to the hut, the house, the market stall and the settler rows. Points are [x, z]; the path follows them
 * (smoothed). doors: the doors each one serves (the tests check every door is within reach of a path).
 */
const TRUNK = [
  { id: 'landing', name: 'the landing path', pts: [[0.5, -23], [1, -19], [2, -15.5], [5, -14.5], [7, -16.5]] },
  { id: 'shore-west', name: 'the shore path to the hut', pts: [[0.5, -21], [-4, -19.5], [-9, -19.8], [-14, -20.5], [-18, -24.5], [-20.5, -25.5]] },
  { id: 'shore-east', name: 'the shore path to the market and the east row', pts: [[2, -15.5], [8, -17.5], [14, -18.5], [18, -21], [21.5, -20], [26, -16], [31, -14], [36, -11], [40, -5], [42, 1], [41, 6]] },
  { id: 'yard', name: 'the path down to the boat yard', pts: [[41, 6], [38, 13], [35, 16], [31, 22], [33, 26]] },
  { id: 'lee', name: 'the shore path along the lee', pts: [[31, 22], [27, 22], [24, 23.5], [21, 29], [16, 33], [7, 31], [-3, 30], [-10, 33], [-15, 34]] },
  { id: 'up', name: 'the path up from the landing', pts: [[2, -15.5], [3, -11], [8, -7.5], [14, -6], [19, -2], [22, 1.5]] },
  { id: 'summit', name: 'the path to the lookout', pts: [[3, -11], [6, -9], [6.8, -6], [6.2, -2.4], [2.6, -2.6]] },
  { id: 'west', name: 'the path over to the west row', pts: [[-9, -19.8], [-14, -14], [-18, -9], [-22, -3], [-26, 2], [-31, 6], [-33, 12], [-30, 20], [-27, 25]] },
  { id: 'smoke', name: 'the path from the smokehouse to the yard', pts: [[22, 1.5], [26, 7], [30, 10], [35, 16]] },
];
// the doorsteps: a short spur from each building's door (or a shore building's landward end) to the nearest trunk path
const nearestOn = (x, z, pts) => {
  let best = null, bd = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i], vx = bx - ax, vz = bz - az, L = vx * vx + vz * vz || 1;
    const t = clamp(((x - ax) * vx + (z - az) * vz) / L, 0, 1), px = ax + vx * t, pz = az + vz * t, d = Math.hypot(x - px, z - pz);
    if (d < bd) { bd = d; best = [px, pz]; }
  }
  return [best, bd];
};
const DOORS = [
  ...PADS.filter((p) => p.id !== 'hut' && p.id !== 'market').map((p) => ({ id: p.id, x: p.x + Math.sin(p.ry) * (p.d / 2 + 1.5), z: p.z + Math.cos(p.ry) * (p.d / 2 + 1.5) })),
  // the shore buildings (home.js PLOTS docks, boatshed, aquarium) open to the sea; the path comes to their landward end
  { id: 'docks', x: 37.6, z: 25.8 }, { id: 'boatshed', x: 49.5, z: 17.5 }, { id: 'aquarium', x: 16.6, z: 37.2 },
];
const SPURS = [];
for (const D of DOORS) {
  let best = null, bd = Infinity;
  for (const P of TRUNK) { const [q, d] = nearestOn(D.x, D.z, P.pts); if (d < bd) { bd = d; best = q; } }
  if (bd > 1.5) SPURS.push({ id: 'to-' + D.id, name: 'the step to the door', spur: true, pts: [[D.x, D.z], best] });
}
export const PATHS = TRUNK.concat(SPURS);

/** 0..1 grass (not sand) t metres inland: a narrow beach on the weather shore, a broad one on the lee, sand on the paths' sides. */
export function grassAt(x, z, t, n = 0) {
  const lee = clamp(((x * WX + z * WZ) / (Math.hypot(x, z) || 1)) * 1.5, 0, 1), bw = mix(mix(8, 11, lee), 4, weather(x, z)) + 2.5 * n;
  return sm(bw, bw + 4, t);
}
/** -1..1 for the grass colour (world.js paint): below 0 the darker green of the scrub and the weather slopes, above 0 the open grass of
 *  the clearings, terraces and the lee slope. */
export function groundZone(x, z, h) {
  let open = 0;
  for (const c of CLEARINGS) open = Math.max(open, sm(c.r + 4, c.r * 0.5, Math.hypot(x - c.x, z - c.z)));
  for (const p of PADS) { if (Math.abs(x - p.x) > 12 || Math.abs(z - p.z) > 12) continue; open = Math.max(open, sm(4, 0, padDist(p, x, z))); }
  const scrub = Math.max(weather(x, z) * sm(3, 6, h), sm(5, 9, ridgeH(x, z)) * 0.8);
  return clamp(open * 0.8 - scrub * 0.7 + 0.15, -1, 1);
}
/** Distance from (x, z) to the nearest footpath's centre line. */
export function pathDist(x, z) { let d = Infinity; for (const P of PATHS) d = Math.min(d, polyDist(x, z, P.pts)); return d; }

/**
 * Plant zones: where the Key's own palms, bushes and boulders go (world.js) and how thick the shore dressing grows (islands/home.js).
 *   grove:     a coconut grove on the lee flats (palms close together, shade, ferns under them)
 *   strand:    the beach strand: coconut palms leaning out over the sand, sea grape and naupaka behind the wrack line
 *   scrub:     denser bush and trees on the ridge flanks and the weather slopes
 *   clearing:  open grass round the buildings, the paths and the summit (nothing tall)
 */
export const GROVES = [{ x: 16, z: 16, r: 11 }, { x: -6, z: 22, r: 8 }, { x: -33, z: -30, r: 6 }];
export const CLEARINGS = [{ x: 4, z: -14, r: 9 }, { x: -1, z: -4, r: 6 }, { x: -11, z: 15, r: 8 }];
export function zoneAt(x, z, h) {
  const t = pathDist(x, z);
  if (t < 2.4) return 'path';
  for (const p of PADS) { const d = padDist(p, x, z); if (d < 1.2) return 'clearing'; }
  for (const c of CLEARINGS) if (Math.hypot(x - c.x, z - c.z) < c.r) return 'clearing';
  for (const G of GROVES) if (Math.hypot(x - G.x, z - G.z) < G.r) return 'grove';
  if (h < 2.6) return 'strand';
  return weather(x, z) > 0.35 || ridgeH(x, z) > 6 ? 'scrub' : 'meadow';
}
