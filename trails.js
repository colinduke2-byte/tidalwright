// Tidewright trails (Phase 8, plants): the walkable island trails of docs/drafts/phase8-land.md section 2.
//
//   Quay to cliff (Gullhaven), Garden ridge (Driftwood Key), Lagoon rim (Palm Ring), Root walk (Tangle Isles),
//   Ravine steps (Emberpeak), Windward rise (Whalebone).
//
// Build side (planIslandTrails, run by flora.js from shore.js's finishing hook): each trail finds its two ends on the island as it is
// built (a landing, a dock, a building plot, a high point over the sea, the fork of two channels), so it follows the island's real
// shape. The line between them is found over the ground with a grade limit, so a steep climb turns into switchbacks by itself, and it
// keeps clear of trunks, rocks, buildings and the water. Then:
//   - the path: a band of trodden ground on the terrain (coral sand, pale grit, black soil), cut steps where it climbs, or a
//     boardwalk of planks on sleepers over the Tangle Isles mud (all flush with the ground, so walking on it is the same as off it);
//   - the plants in its way are taken out (ground cover, shrubs and small rocks in the corridor), and flora.js keeps new ones off it;
//   - the end: a railed bench, a hide, an overlook rail or old stone steps, as the draft has it; a trail post at the start;
//   - the Tavari find: a carved stone in a low wall or a step, which you can look at (E).
// Gullhaven already has its lookout trail (islands-extra/gullhaven.js carves and paints it, town.js builds the steps and rails):
// Quay to cliff is that trail, and this adds only its find, its photo, its hazard note and the sea grape along the lower lane.
// The steps, boardwalk and furniture go into the island's merged props (one mesh already drawn); the trodden ground is painted by the
// terrain's own shader (ground-ways.js: no draw call). With GROUND_WAYS.on false it is the old band laid over the ground, one mesh.
//
// Runtime (createTrails, wired in index.html): discovering a trail (its name, how long on foot, its hazard), the photo spot at its
// end, the carved stone (E), the hazards when they apply (rain in the ravine, high water on Palm Ring, strong gusts on Whalebone),
// the manchineel (a do-not-touch prompt, a short sting if you touch it or stand under it in rain), and the wind in the leaves.
// Times on foot follow the real path length and climb (Naismith: 5 km an hour plus a minute for every 10 m of climb), as the draft asks.
// Save: state.g.trails = { found: { id: day }, finds: { id: day }, photos: { id: day }, pos: { id: [x, z] }, region: 'home' }  (region: which region pos is in; save v3).
import * as THREE from 'three';
import * as S from './shore.js';
import { makeToonMaterial } from './shared.js';
import { FOLIAGE_WIND } from './foliage.js';
import { GROUND_WAYS, registerWays } from './ground-ways.js';   // the ground draws the trodden ways itself
import { TAU, mulberry, sm, clamp, fbm } from './islands/common.js';
import { HOME_CLEAR as HOME_PLOTS } from './veg-kit.js';
import { ISLANDS } from './atlas.js';   // Driftwood Key's building plots (home.js PLOTS): the garden ridge keeps off them
import { PATHS as KEY_PATHS } from './keyplan.js';   // Driftwood Key's footpaths (layout wave W2): built below as plain trodden paths

const V3 = THREE.Vector3, C = S.C;

// ───────────────────────── numbers and words (one table) ─────────────────────────
/** Trail geometry: half width (m) of the trodden band, how far round it plants are cleared, the steepest grade it climbs before stepping. */
export const TRAIL = { hw: 0.75, clear: 1.6, step: 0.17, stepRise: 0.2, stair: 0.24, cell: 2, margin: 60, sample: 1.5, maxGrades: [0.2, 0.26, 0.34, 0.5] };
/** Walking pace for the times on foot (Naismith's rule). */
export const PACE = { kmh: 5, minPer10mClimb: 1 };
/** How near (m) counts as at the start, at the photo spot and at the find. */
export const NEAR = { start: 7, photo: 6, find: 2.0, hazard: 10 };
/** Ground colours of the trodden band by surface. */
export const SURF = {
  sand: ['#e3d1a2', '#cdb98a'], grit: ['#d9d3c2', '#b9b19c'], soil: ['#5a4a3c', '#3f342c'], coral: ['#efe2c0', '#d8c59a'],
};
/**
 * The trails (draft section 2). Names, ends, what is along the way, the photo, the Tavari find and the hazard are the draft's.
 * island: atlas id. surface: SURF key or 'boards'. ends: the anchor finder in ENDS. end: the furniture at the far end.
 */
export const TRAILS = [
  { id: 'quay-cliff', island: 'cliffs', name: 'Quay to cliff', from: 'the harbour office', to: 'the fenced lookout above the white stacks', ends: 'gull', end: 'none', surface: 'grit',
    along: 'Sea grape on the lower lane, then bare limestone and loose pale grit.',
    photo: 'The stacks end-on, with open water between them.',
    find: 'A reused stone in a low wall, carved with an oar.', findAt: 0.22, findIn: 'wall',
    hazard: 'The cliff lip crumbles. Take your photo from behind the rail.', hazardWhen: 'end' },
  { id: 'garden-ridge', island: 'home', name: 'Garden ridge', from: 'the village gardens', to: 'the lookout tower', ends: 'home', end: 'none', surface: 'sand',
    along: 'Garden beds, then sand with sea grape and beach morning glory.',
    photo: 'The smokehouse roof, with the boats in a line beyond.',
    find: 'A worn stone quern, lying face down in an old wall.', findAt: 0.3, findIn: 'wall',
    hazard: 'The sand is loose on the steep turn. Use the cut steps.', hazardWhen: 'steps' },
  { id: 'lagoon-rim', island: 'atoll', name: 'Lagoon rim', from: 'the inner dinghy landing', to: 'the old stone steps above the lagoon', ends: 'atoll', end: 'steps', surface: 'coral',
    along: 'Coral sand and low limestone, beach naupaka on the sea side and palms inland.',
    photo: 'Seagrass through pale water, beneath the drowned walls.',
    find: 'A squared block with a row of tide cuts.', findAt: 0.97, findIn: 'block',
    hazard: 'High water covers the low return. Take the upper track.', hazardWhen: 'tide' },
  { id: 'root-walk', island: 'mangrove', name: 'Root walk', from: 'the outer landing', to: 'the hide above the channel fork', ends: 'mangrove', end: 'hide', surface: 'boards',
    along: 'A boardwalk past red mangrove prop roots and the root tips of black mangrove.',
    photo: 'The two channels meeting under the roots at low water.',
    find: 'A landing post with a turning knot cut in it.', findAt: 0.02, findIn: 'post',
    hazard: 'The mud hides gaps between the roots. Stay on the boards.', hazardWhen: 'off' },
  { id: 'ravine-steps', island: 'volcano', name: 'Ravine steps', from: 'the east landing', to: 'the Fern fall overlook', ends: 'volcano', end: 'overlook', surface: 'soil',
    along: 'Black rock, then damp soil under tree ferns, with heliconias in the gaps.',
    photo: 'The white fall between dark rock and a crown of ferns.',
    find: 'A flat stone in the old steps, worn into a bowl.', findAt: 0.7, findIn: 'step',
    hazard: 'Rain upstream fills the ravine. Take the high path.', hazardWhen: 'rain' },
  { id: 'windward-rise', island: 'whalebone', name: 'Windward rise', from: 'the lee landing', to: 'the railed bench above the east cliffs', ends: 'whalebone', end: 'bench', surface: 'grit',
    along: 'Sea grape and morning glory, then rock, with gumbo-limbo in the hollows.',
    photo: 'White water lines below the headland.',
    find: 'A stone in the bench footing, carved with a boat that has an eye at the bow.', findAt: 1, findIn: 'bench',
    hazard: 'Sudden gusts come over the edge. Keep to the inland path.', hazardWhen: 'wind' },
];
/** Townsfolk lines about the trails (draft section 5), for the barks or the journal to use. */
export const TRAIL_LINES = {
  'lagoon-rim': ['Morwenna', 'Take the upper path round Palm Ring if the tide\'s coming in.'],
  'windward-rise': ['Old Tam', 'I used to come up Whalebone to look for blows, and you\'ll get much the same view from behind the rail.'],
  'garden-ridge': ['Kitto', 'At the garden ridge, stop where the last roof falls away and you can see the whole landing in the evening light.'],
};
/** Minutes on foot for a path of len metres with climb metres of ascent (rounded to 5 from 15 up). */
export function minutesOnFoot(len, climb) {
  const m = len / (PACE.kmh * 1000 / 60) + climb / 10 * PACE.minPer10mClimb;
  return m < 15 ? Math.max(1, Math.round(m)) : Math.round(m / 5) * 5;
}
export function timeText(len, climb) { const m = minutesOnFoot(len, climb); return m <= 1 ? 'about a minute on foot' : `about ${m} minutes on foot`; }

// ───────────────────────── planning ─────────────────────────
/** Built trails per island id (the runtime reads it; cleared when the island is disposed). */
export const LIVE = new Map();
/** Why a trail was not built (trail id -> reason), for tests and the console. */
export const FAILS = new Map();

/** A* over a grid with grade-limited steps; blocked(x, z, h) true where the path may not go. A generator (yields on pace). Returns [[x, z]] or null. */
export function* findPath(H, a, b, blocked, pace, o = {}) {
  const Cc = o.cell ?? TRAIL.cell, M = o.margin ?? TRAIL.margin;
  const x0 = Math.min(a.x, b.x) - M, z0 = Math.min(a.z, b.z) - M, nx = Math.ceil((Math.abs(b.x - a.x) + 2 * M) / Cc) + 1, nz = Math.ceil((Math.abs(b.z - a.z) + 2 * M) / Cc) + 1;
  const g = new Float32Array(nx * nz), bad = new Uint8Array(nx * nz);
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) { const x = x0 + i * Cc, z = z0 + j * Cc, h = H(x, z) ?? -50; g[j * nx + i] = h; bad[j * nx + i] = blocked(x, z, h) ? 1 : 0; }
    if (pace && pace.due()) { yield; pace.resume(); }
  }
  const cellOf = (p) => [clamp(Math.round((p.x - x0) / Cc), 0, nx - 1), clamp(Math.round((p.z - z0) / Cc), 0, nz - 1)];
  const [si, sj] = cellOf(a), [ti, tj] = cellOf(b), N8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1], [2, 1], [2, -1], [-2, 1], [-2, -1], [1, 2], [1, -2], [-1, 2], [-1, -2]];   // 16 headings: fine enough to traverse a slope at a gentle grade
  bad[sj * nx + si] = 0; bad[tj * nx + ti] = 0;
  for (const GR of o.grades ?? TRAIL.maxGrades) {
    const dist = new Float64Array(nx * nz).fill(1e9), prev = new Int32Array(nx * nz).fill(-1), hp = [];
    const push = (d, k) => { hp.push([d, k]); let i = hp.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (hp[p][0] <= hp[i][0]) break; [hp[p], hp[i]] = [hp[i], hp[p]]; i = p; } };
    const pop = () => { const t = hp[0], l = hp.pop(); if (hp.length) { hp[0] = l; let i = 0; for (;;) { const p = 2 * i + 1, q = p + 1; let m = i; if (p < hp.length && hp[p][0] < hp[m][0]) m = p; if (q < hp.length && hp[q][0] < hp[m][0]) m = q; if (m === i) break; [hp[m], hp[i]] = [hp[i], hp[m]]; i = m; } } return t; };
    dist[sj * nx + si] = 0; push(0, sj * nx + si); let pops = 0;
    while (hp.length) {
      const [d, k] = pop(); if (d > dist[k]) continue;
      const i = k % nx, j = (k / nx) | 0; if (i === ti && j === tj) break;
      if ((++pops & 255) === 0 && pace && pace.due()) { yield; pace.resume(); }
      for (const [di, dj] of N8) {
        const p = i + di, q = j + dj; if (p < 0 || q < 0 || p >= nx || q >= nz) continue;
        const k2 = q * nx + p; if (bad[k2]) continue;
        if ((di === 2 || di === -2 || dj === 2 || dj === -2) && (bad[(j + (dj > 0 ? Math.ceil(dj / 2) : Math.floor(dj / 2))) * nx + i + (di > 0 ? Math.ceil(di / 2) : Math.floor(di / 2))] || bad[(j + Math.trunc(dj / 2)) * nx + i + Math.trunc(di / 2)])) continue;   // a long step may not jump a blocked cell
        const len = Math.hypot(di, dj) * Cc, gr = Math.abs(g[k2] - g[k]) / len; if (gr > GR && !(p === ti && q === tj) && k !== sj * nx + si) continue;   // the ends may sit on a slope
        const nd = d + len * (1 + gr * 6 + (o.cost ? o.cost(x0 + p * Cc, z0 + q * Cc, g[k2]) : 0));
        if (nd < dist[k2]) { dist[k2] = nd; prev[k2] = k; push(nd, k2); }
      }
    }
    if (dist[tj * nx + ti] < 1e8) {
      const path = []; for (let k = tj * nx + ti; k >= 0; k = prev[k]) path.push([x0 + (k % nx) * Cc, z0 + ((k / nx) | 0) * Cc]);
      path.reverse(); path[0] = [a.x, a.z]; path[path.length - 1] = [b.x, b.z];
      return path;
    }
  }
  return null;
}
/** Resample a polyline every step m. */
export function resample(P, step) {
  const out = [P[0].slice()]; let acc = 0;
  for (let i = 1; i < P.length; i++) {
    let [ax, az] = P[i - 1]; const [bx, bz] = P[i]; let seg = Math.hypot(bx - ax, bz - az);
    while (acc + seg >= step) { const t = (step - acc) / seg; ax += (bx - ax) * t; az += (bz - az) * t; out.push([ax, az]); seg = Math.hypot(bx - ax, bz - az); acc = 0; }
    acc += seg;
  }
  if (Math.hypot(out[out.length - 1][0] - P[P.length - 1][0], out[out.length - 1][1] - P[P.length - 1][1]) > step * 0.3) out.push(P[P.length - 1].slice());
  return out;
}
/**
 * Smooth the corners (the ends stay put), then resample. With H, a point only moves along its own contour (it may not rise or fall
 * more than 0.2 m), so a switchback keeps its hairpin instead of being cut straight down the slope.
 */
export function smoothPath(P, step, it = 10, H = null) {
  let Q = resample(P, step);
  const h0 = H ? Q.map(([x, z]) => H(x, z) ?? 0) : null;
  for (let k = 0; k < it; k++) Q = Q.map((p, i) => {
    if (i === 0 || i === Q.length - 1) return p;
    const n = [p[0] * 0.5 + (Q[i - 1][0] + Q[i + 1][0]) * 0.25, p[1] * 0.5 + (Q[i - 1][1] + Q[i + 1][1]) * 0.25];
    return !H || Math.abs((H(n[0], n[1]) ?? 0) - h0[i]) < 0.2 ? n : p;
  });
  return resample(Q, step);
}
/** Distance from (x, z) to a trail's centre line (Infinity outside its box). */
export function distToTrail(T, x, z) {
  if (x < T.x0 || x > T.x1 || z < T.z0 || z > T.z1) return Infinity;
  let best = Infinity; const P = T.pts;
  for (let i = 0; i < P.length - 1; i++) {
    const ax = P[i][0], az = P[i][1], bx = P[i + 1][0] - ax, bz = P[i + 1][1] - az, l2 = bx * bx + bz * bz || 1;
    const t = clamp(((x - ax) * bx + (z - az) * bz) / l2, 0, 1), d = Math.hypot(x - ax - bx * t, z - az - bz * t);
    if (d < best) best = d;
  }
  return best;
}
/** True on the trodden band of a named trail or a footpath on a loaded island (pad m either side): player.js lets a walker climb its
 *  cut steps as a built stair (p14 I-05). Called only on ground steeper than the walking limit, so the scan is rare. */
export function onMarkedWay(x, z, pad = 0.6) {
  for (const m of [LIVE, FOOTPATHS]) for (const l of m.values()) for (const T of l) if (distToTrail(T, x, z) < TRAIL.hw + pad) return true;
  return false;
}
/** True when (x, z) with radius r is clear of every trail's corridor. */
export function trailClear(trails, x, z, r = 0) { for (const T of trails || []) if (distToTrail(T, x, z) < TRAIL.hw + r) return false; return true; }
function boxOf(T, pad) { T.x0 = Infinity; T.x1 = -Infinity; T.z0 = Infinity; T.z1 = -Infinity; for (const [x, z] of T.pts) { T.x0 = Math.min(T.x0, x - pad); T.x1 = Math.max(T.x1, x + pad); T.z0 = Math.min(T.z0, z - pad); T.z1 = Math.max(T.z1, z + pad); } }

// ───────────────────────── where each trail starts and ends ─────────────────────────
/** Walk from (x, z) toward (tx, tz) until the ground is at least minH (a landing's first dry ground). */
function landFrom(H, x, z, tx, tz, minH = 1.0, max = 80) {
  const d = Math.hypot(tx - x, tz - z) || 1, ux = (tx - x) / d, uz = (tz - z) / d;
  for (let s = 0; s < max; s += 0.5) { const px = x + ux * s, pz = z + uz * s; if ((H(px, pz) ?? -9) >= minH) return { x: px, z: pz }; }
  return null;
}
const coast = (K) => { const out = []; for (const L of K.lines) for (let i = 0; i + 1 < L.pts.length; i += 2) out.push([L.pts[i], L.pts[i + 1]]); return out; };   // lines: { pts: [x0, z0, x1, z1, ...] }
/** Grid cells (cell m) reachable from p over ground where ok(x, z, h), within R m: [[x, z]]. The trail ends are chosen among them. */
function* reach(H, p, ok, R, cell = 3, pace = null) {
  const n = Math.ceil(R / cell) * 2 + 1, c0 = (n - 1) / 2, seen = new Uint8Array(n * n), out = [], q = [c0 * n + c0]; seen[c0 * n + c0] = 1;
  while (q.length) {
    if (pace?.due()) { yield; pace.resume(); }
    const k = q.pop(), i = k % n, j = (k / n) | 0, x = p.x + (i - c0) * cell, z = p.z + (j - c0) * cell; out.push([x, z]);
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= n || b >= n || seen[b * n + a]) continue; seen[b * n + a] = 1;
      const x2 = p.x + (a - c0) * cell, z2 = p.z + (b - c0) * cell, h = H(x2, z2) ?? -9;
      if (ok(x2, z2, h) && (a - c0) ** 2 + (b - c0) ** 2 <= c0 * c0) q.push(b * n + a);
    }
  }
  return out;
}
const gullyAt = (H, x, z, e = 6) => ((H(x + e, z) + H(x - e, z) + H(x, z + e) + H(x, z - e)) / 4 - H(x, z)) / e;
const ENDS = {
  /** Gullhaven: the lookout trail gullhaven.js already carved; nothing to plan. */
  gull: () => null,
  /** Driftwood Key: the garden plot's gate to the lookout plot's door (home.js PLOTS; flora.js HOME_CLEAR mirrors them). */
  home: function* () { return { a: { x: -11 + Math.sin(2.356) * 8.2, z: 15 + Math.cos(2.356) * 8.2 }, b: { x: -1, z: -4 + 4.6 }, plots: true }; },
  /** Palm Ring: from the dinghy landing (the dock's root) along the islet to a point on its lagoon side far round from it. */
  *atoll(K) {
    const H = K.H, I = K.I, dk = K.docks[0]; if (!dk) return null;
    const a = landFrom(H, dk.x, dk.z, I.x + (dk.x - I.x) * 1.15, I.z + (dk.z - I.z) * 1.15, 1.0) || landFrom(H, dk.x, dk.z, I.x, I.z, 1.0); if (!a) return null;
    const cells = yield* reach(H, a, (x, z, h) => h > 0.9, 175, 3, K.pace);
    let best = null;
    for (const [x, z] of cells) {
      const r = Math.hypot(x - I.x, z - I.z) || 1, ux = (I.x - x) / r, uz = (I.z - z) / r;
      if ((H(x + ux * 9, z + uz * 9) ?? 0) > -0.4 || (H(x, z) ?? 0) > 2.2) continue;                 // on the lagoon shore: water 9 m toward the middle
      const d = Math.hypot(x - a.x, z - a.z); if (d < 60) continue;
      if (!best || d > best.d) best = { d, x, z, wx: x + ux * 9, wz: z + uz * 9 };
    }
    return best && { a, b: { x: best.x, z: best.z }, water: { x: best.wx, z: best.wz } };
  },
  /** Tangle Isles: the hide at the fork where the Still Pool spur leaves Heron Run, from the outer shore of the same islet. */
  *mangrove(K) {
    const H = K.H, I = K.I, fork = { x: I.x - 132, z: I.z - 100 }, sh = K.shape;
    const canal = (x, z) => (sh.canalDist ? sh.canalDist(x, z) : 99), ok = (x, z, h) => h > -0.15 && canal(x, z) > 7;
    // the hide stands on the islet beside the fork that reaches furthest to open water (some ground by the fork is a sliver between canals)
    let goal = null, start = null;
    for (const r of [12, 20, 30]) for (let q = 0; q < TAU; q += 0.55) {
      const gx = fork.x + Math.sin(q) * r, gz = fork.z + Math.cos(q) * r; if ((H(gx, gz) ?? -9) < 0.3 || canal(gx, gz) < 9) continue;
      for (const [x, z] of yield* reach(H, { x: gx, z: gz }, ok, 170, 3, K.pace)) {
        if (K.pace.due()) { yield; K.pace.resume(); }
        const d = Math.hypot(x - gx, z - gz); if (d < 45 || (H(x, z) ?? 0) < 0.2) continue;
        let wet = false; for (let k = 0; k < 8 && !wet; k++) { const w = k / 8 * TAU, wx = x + Math.sin(w) * 8, wz = z + Math.cos(w) * 8; wet = (H(wx, wz) ?? 0) < -0.5 && canal(wx, wz) > 10; }   // open water beside it (the sea or a channel), not a canal
        if (!wet) continue;
        const sc = Math.hypot(x - I.x, z - I.z) * 0.5 + d * 0.2 - r * 0.5; if (!start || sc > start.sc) { start = { sc, x, z }; goal = { x: gx, z: gz }; }
      }
    }
    return start && { a: { x: start.x, z: start.z }, b: goal, fork, minH: -0.15, avoid: (x, z) => canal(x, z) < 7 };
  },
  /** Emberpeak: from the east landing up the ravine to the Fern fall overlook (streams.js may set K.anchors.fernFall; else the deepest gully). */
  *volcano(K) {
    const H = K.H, I = K.I; let st = null;
    for (const [x, z] of coast(K)) { const b = Math.atan2(x - I.x, z - I.z), off = Math.abs(((b - Math.PI / 2 + Math.PI) % TAU + TAU) % TAU - Math.PI); if (off > 0.5) continue; const c = landFrom(H, x, z, I.x, I.z, 1.5, 30); if (c && S.slopeAt(H, c.x, c.z) < 0.35 && (!st || off < st.off)) st = { off, ...c }; }
    if (!st) return null;
    let fall = K.anchors.fernFall || null;
    if (!fall) {
      let best = null;
      for (let r = 120; r < 360; r += 12) for (let a = -0.9; a <= 0.9; a += 0.06) {
        if (K.pace.due()) { yield; K.pace.resume(); }
        const b = Math.PI / 2 + a, x = I.x + Math.sin(b) * r, z = I.z + Math.cos(b) * r, h = H(x, z) ?? 0; if (h < 45 || h > 95) continue;
        const sc = gullyAt(H, x, z, 8) * 40 - Math.abs(h - 70) * 0.05 - Math.hypot(x - st.x, z - st.z) * 0.01; if (!best || sc > best.sc) best = { sc, x, z };
      }
      fall = best;
    }
    if (!fall) return null;
    // the overlook: the ground beside the ravine, a few metres up its side, facing the fall
    let look = null;
    for (let r = 10; r <= 22 && !look; r += 3) for (let a = 0; a < TAU; a += 0.4) { const x = fall.x + Math.sin(a) * r, z = fall.z + Math.cos(a) * r; if (S.slopeAt(H, x, z) < 0.35 && (H(x, z) ?? 0) > (H(fall.x, fall.z) ?? 0) + 1) { look = { x, z }; break; } }
    return { a: { x: st.x, z: st.z }, b: look || { x: fall.x, z: fall.z }, fall };
  },
  /** Whalebone: from the lee landing (the old jetty's root) to high ground over the east cliffs. */
  *whalebone(K) {
    const H = K.H, I = K.I, dk = K.docks[0]; if (!dk) return null;
    const a = landFrom(H, dk.x, dk.z, I.x, I.z, 1.2); if (!a) return null;
    let best = null;
    for (let r = 0.35 * I.r; r < 1.1 * I.r; r += 10) for (let t = -0.8; t <= 0.8; t += 0.05) {
      if (K.pace.due()) { yield; K.pace.resume(); }
      const b = Math.PI / 2 + t, x = I.x + Math.sin(b) * r, z = I.z + Math.cos(b) * r, h = H(x, z) ?? 0; if (h < 10 || S.slopeAt(H, x, z) > 0.3) continue;
      const drop = h - (H(x + Math.sin(b) * 16, z + Math.cos(b) * 16) ?? 0); if (drop < 7) continue;   // the ground falls away seaward
      const sc = h + drop * 0.5; if (!best || sc > best.sc) best = { sc, x, z, b };
    }
    return best && { a, b: { x: best.x, z: best.z }, face: best.b };
  },
};

// ───────────────────────── building ─────────────────────────
let TRAIL_MAT = null;
function trailMat() {
  if (TRAIL_MAT) return TRAIL_MAT;
  TRAIL_MAT = makeToonMaterial({ vertexColors: true, key: 'tw-trail' });
  TRAIL_MAT.polygonOffset = true; TRAIL_MAT.polygonOffsetFactor = -2; TRAIL_MAT.polygonOffsetUnits = -6;   // drawn over the terrain it lies on
  return TRAIL_MAT;
}
const _gc = new THREE.Color();
const WOOD = C('#8a6a4a'), WOOD_D = C('#6a5038'), STONE = C('#b8b0a0'), STONE_D = C('#8e877a'), CARVE = C('#e8e2d2');

/** Plan, build and record the island's trails. Returns the trail records (empty when the island has none). */
export function* planIslandTrails(K) {
  const defs = TRAILS.filter((d) => d.island === K.I.id), out = [];
  for (const D of defs) {
    let T = null;
    try { T = yield* buildTrail(K, D); if (!T) FAILS.set(D.id, 'its ends were not found on the island'); } catch (e) { console.info(`Trail ${D.name}: not built (${e.message})`); FAILS.set(D.id, e.message); T = null; }
    if (T) FAILS.delete(D.id);
    if (T) out.push(T);
  }
  if (out.length) {
    LIVE.set(K.I.id, out);
    K.disposers.push(() => { if (LIVE.get(K.I.id) === out) LIVE.delete(K.I.id); });
  }
  const foot = yield* buildFootpaths(K);
  K.ways = out.concat(foot); const ways = K.ways.filter((T) => T.way);
  if (ways.length) K.disposers.push(registerWays(K.I.id, { ways: ways.map((T) => ({ pts: T.pts, hw: T.way.hw })), colours: SURF[ways[0].way.surface] }));   // one surface an island
  return foot.length ? out.concat(foot) : out;   // the plants keep off the footpaths too; only the named trails are LIVE (found, timed)
}

/** Footpaths per island id: [{ id, name, pts, ys }] (Driftwood Key: keyplan.js PATHS). Not trails to find: just the trodden ways. */
export const FOOTPATHS = new Map();
/** Footpaths of the other islands' worked land, by island id (farmland.js registerLand): [{ id, name, pts, surface }]. */
export const LAND_PATHS = new Map();
/** Loose triangles (flat arrays) as a flat-shaded geometry. */
export function* soupSteps(pos, col) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); yield; g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); yield; g.computeVertexNormals(); return g; }
/** Draw only the triangles of m (loose ones) within far m of the focus: its index is packed again when the focus has moved 12 m, by squares of 40 m. */
export function drawNear(K, m, far) {
  const g = m.geometry, p = g.attributes.position.array, S2 = 40, by = new Map(); g.computeBoundingSphere();
  for (let i = 0; i < p.length; i += 9) { const x = Math.floor(p[i] / S2), z = Math.floor(p[i + 2] / S2), k = x + ',' + z; let c = by.get(k); if (!c) by.set(k, c = { x: (x + 0.5) * S2, z: (z + 0.5) * S2, l: [] }); c.l.push(i / 3); }
  const ix = new THREE.BufferAttribute(new Uint32Array(p.length / 3), 1), a = ix.array, cells = [...by.values()], R2 = (far + S2 * 0.75) ** 2; let lx = Infinity, lz = Infinity; g.setIndex(ix); for (let i = 0; i < a.length; i++) a[i] = i;
  K.updaters.push((dt, t, f) => {
    if (!f || (f.x - lx) ** 2 + (f.z - lz) ** 2 < 144) return; lx = f.x; lz = f.z; let n = 0;
    for (const c of cells) if ((c.x - lx) ** 2 + (c.z - lz) ** 2 < R2) for (const v of c.l) { a[n++] = v; a[n++] = v + 1; a[n++] = v + 2; }
    g.setDrawRange(0, n); m.visible = n > 0; if (m.isInstancedMesh) m.count = 1; ix.clearUpdateRanges(); ix.addUpdateRange(0, n); ix.needsUpdate = true;
  });
}
/** Driftwood Key's footpaths: each follows its plan points (smoothed), a trodden sand band with cut steps where it climbs. */
function* buildFootpaths(K) {
  const list = K.I.kind === 'home' ? KEY_PATHS : LAND_PATHS.get(K.I.id);
  if (!list || !list.length) return [];
  const H = K.H, rng = mulberry(4411), out = [], b = K.builder, n0 = b.pos.length;
  for (const P of list) {
    const pts = smoothPath(P.pts, TRAIL.sample, 4), ys = pts.map(([x, z]) => H(x, z));
    const T = { id: 'path-' + P.id, name: P.name, footpath: true, island: K.I.id, pts, ys, steps: [] };
    boxOf(T, TRAIL.clear + 2);
    const rest = K.I.kind !== 'home';   // (between the parts of each path: the worked land has many)
    yield* clearCorridor(K, T); if (rest && K.pace.due()) { yield; K.pace.resume(); }
    trodden(K, T, P.surface || 'sand', rng); if (rest && K.pace.due()) { yield; K.pace.resume(); }
    yield* cutSteps(K, T, rng);
    out.push(T);
    if (K.pace.due()) { yield; K.pace.resume(); }
  }
  { // The trodden ground is the terrain's to draw (ground-ways.js). What is left of the worked land's ways, the cut steps' timbers, is one mesh of its own, drawn
    // within 320 m of the focus only: the paths cross a whole island, and in its merged mesh each timber was drawn twice in every view. With GROUND_WAYS.on
    // false the old bands go in here too, and beyond the 320 m the ground's own colour shows them (farmland.js landPaint).
    const home = K.I.kind === 'home', pos = home ? [] : b.pos.splice(n0), col = home ? [] : b.col.splice(n0); b.sway.length = b.pos.length / 3;
    for (const T of out) if (T.mesh) { const g = T.mesh.geometry; for (const v of g.attributes.position.array) pos.push(v); for (const v of g.attributes.color.array) col.push(v); K.group.remove(T.mesh); g.dispose(); }
    if (pos.length) {
      yield; K.pace.resume(); const m = new THREE.Mesh(yield* soupSteps(pos, col), trailMat()); yield; K.pace.resume(); m.name = GROUND_WAYS.on ? 'isle-path-steps' : 'isle-footpaths'; m.receiveShadow = true; K.group.add(m);
      if (!home) { drawNear(K, m, 320); yield; K.pace.resume(); } for (const T of out) T.mesh = m;
    }
  }
  FOOTPATHS.set(K.I.id, out);
  K.disposers.push(() => { if (FOOTPATHS.get(K.I.id) === out) FOOTPATHS.delete(K.I.id); });
  return out;
}

function* buildTrail(K, D) {
  const H = K.H, rng = mulberry(D.id.length * 977 + 31);
  let pts;
  const e = D.ends === 'gull' ? null : yield* ENDS[D.ends](K);   // (generators, as all of the build)
  if (D.ends === 'gull') {
    const G = K.shape.gull?.trail; if (!G) return null;
    pts = G.pts.map((p) => p.slice());
  } else {
    if (!e) return null;
    const minH = e.minH ?? 0.6, extra = K.ctx?.obstacles || [], pad = K.I.kind === 'home' ? 0.55 : 0.9;
    const blocked = (x, z, h) => {
      if (h < minH || (e.avoid && e.avoid(x, z))) return true;
      for (const o of K.obstacles) if ((o.x - x) ** 2 + (o.z - z) ** 2 < ((o.r || 0) + pad) ** 2) return true;
      for (const o of extra) if (!o.bush && (o.x - x) ** 2 + (o.z - z) ** 2 < ((o.r || 0) + pad) ** 2) return true;   // a soft bush may overhang the path
      for (const b of K.boxes) { const dx = x - b.x, dz = z - b.z, c = Math.cos(b.rot || 0), s = Math.sin(b.rot || 0); if (Math.abs(dx * c - dz * s) < b.hw + 1 && Math.abs(dx * s + dz * c) < b.hd + 1) return true; }
      for (const w of K.walk) if (x > w.x0 - 1 && x < w.x1 + 1 && z > w.z0 - 1 && z < w.z1 + 1) return true;
      if (e.plots) for (const [px, pz, pr] of HOME_PLOTS) if (Math.hypot(px - x, pz - z) < pr - 0.5) return true;
      return false;
    };
    const raw = yield* findPath(H, e.a, e.b, blocked, K.pace, { cell: K.I.kind === 'home' ? 1 : TRAIL.cell, margin: K.I.kind === 'home' ? 14 : TRAIL.margin });
    if (!raw) throw new Error('no walkable line between its ends');
    pts = smoothPath(raw, TRAIL.sample, 10, H);
  }
  const ys = pts.map(([x, z]) => H(x, z));
  let len = 0, climb = 0;
  for (let i = 1; i < pts.length; i++) { len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); climb += Math.max(0, ys[i] - ys[i - 1]); }
  const T = { id: D.id, def: D, island: K.I.id, pts, ys, len, climb, minutes: minutesOnFoot(len, climb), steps: [], start: { x: pts[0][0], z: pts[0][1] }, goal: { x: pts[pts.length - 1][0], z: pts[pts.length - 1][1] }, ends: e };
  boxOf(T, TRAIL.clear + 2);
  if (D.ends !== 'gull') {
    yield* clearCorridor(K, T);
    if (D.surface === 'boards') yield* boardwalk(K, T, rng); else { trodden(K, T, D.surface, rng); yield* cutSteps(K, T, rng); }
    if (K.pace.due()) { yield; K.pace.resume(); }
    trailPost(K, T);
  } else seaGrapeLane(K, T, rng);
  if (K.pace.due()) { yield; K.pace.resume(); }
  endFurniture(K, T, D, rng); if (K.pace.due()) { yield; K.pace.resume(); }
  T.find = findStone(K, T, D, rng);
  T.photo = { x: T.goal.x, z: T.goal.z };
  K.landmarks.push({ name: D.name, x: T.start.x, y: ys[0] + 1.5, z: T.start.z });
  if (K.pace.due()) { yield; K.pace.resume(); }
  return T;
}

/** Take the plants out of the path's corridor: ground cover, shrubs, small rocks and stones (trees with a collider were routed round). */
function* clearCorridor(K, T) {
  const gone = T.footpath && K.I.kind !== 'home' ? new Set() : null;   // the worked land's footpaths: the colliders of what is taken out go too (nothing unseen to walk into)
  for (const [key, l] of K.sc.items) {
    const f = S.footOf(key); if (f.kind === 'tree' && key !== 'pneumato') continue;
    if (f.kind === 'rock' && f.r > 1.2) continue;
    const keep = new Uint8Array(l.length / 13); let kept = 0;   // (which stay; then closed up in place)
    for (let i = 0; i < l.length; i += 13) { if (i % 208 === 0 && K.pace.due()) { yield; K.pace.resume(); } const x = l[i], z = l[i + 2], r = (f.r || 0.3) * l[i + 4]; if (distToTrail(T, x, z) < TRAIL.clear + r * 0.6) { if (gone) gone.add(x.toFixed(2) + ',' + z.toFixed(2)); continue; } keep[i / 13] = 1; kept++; }
    if (kept * 13 !== l.length) { let n = 0; for (let i = 0; i < keep.length; i++) if (keep[i]) { if (n !== i) for (let k = 0; k < 13; k++) l[n * 13 + k] = l[i * 13 + k]; n++; } l.length = n * 13; }
  }
  if (gone && gone.size) K.obstacles = K.obstacles.filter((o) => !gone.has(o.x.toFixed(2) + ',' + o.z.toFixed(2)));
}
/** The trodden way: left for the ground to draw (T.way; planIslandTrails hands an island's ways to ground-ways.js). The old way of it, with
 *  GROUND_WAYS.on false: five rows of vertices across the path, laid on the ground, a little darker at the edges, its own surface colour. */
function trodden(K, T, surface, rng) {
  if (GROUND_WAYS.on) { T.way = { hw: TRAIL.hw, surface: SURF[surface] ? surface : 'sand' }; return; }
  const H = K.H, [cA, cB] = SURF[surface] || SURF.sand, A = C(cA), B = C(cB), tc = new THREE.Color(), pos = [], col = [], n = T.pts.length;
  const paint = typeof K.shape?.color === 'function' ? K.shape.color.bind(K.shape) : null;
  const rows = [];
  for (let i = 0; i < n; i++) {
    const p = T.pts[i], q = T.pts[Math.min(n - 1, i + 1)], o = T.pts[Math.max(0, i - 1)], dx = q[0] - o[0], dz = q[1] - o[1], l = Math.hypot(dx, dz) || 1, sx = -dz / l, sz = dx / l;
    const w = TRAIL.hw * (0.9 + (T.footpath ? 0.45 : 0.25) * fbm(p[0] * 0.2, p[1] * 0.2, 2)), row = [];
    for (const k of [-1.25, -0.6, 0, 0.6, 1.25]) {
      const x = p[0] + sx * w * k, z = p[1] + sz * w * k, y = (H(x, z) ?? 0) + 0.035, edge = Math.abs(k) > 1;
      const c = tc.copy(A).lerp(B, clamp(0.5 + 0.8 * fbm(x * 0.7, z * 0.7, 2), 0, 1));
      if (T.footpath) c.multiplyScalar(k === 0 ? 1.03 : 0.95);   // trodden pale down the middle
      if (edge && paint) { paint(x, z, y, 1, _gc); c.lerp(_gc, 0.85); }   // the outer edge takes the ground's own colour: no hard border
      else if (Math.abs(k) > 0.5 && paint) { paint(x, z, y, 1, _gc); c.lerp(_gc, 0.3); }
      row.push([x, y, z, c.r, c.g, c.b]);
    }
    // inside a tight bend an offset point can land behind the last one and fold the band over: it stays where the last one was
    if (rows.length) {
      const last = rows[rows.length - 1], ex = p[0] - o[0], ez = p[1] - o[1];
      for (let k = 0; k < 5; k++) if ((row[k][0] - last[k][0]) * ex + (row[k][2] - last[k][2]) * ez < 0) { row[k][0] = last[k][0]; row[k][2] = last[k][2]; row[k][1] = last[k][1]; }
    }
    rows.push(row);
  }
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < 4; k++) {
    const a = rows[i][k], b = rows[i][k + 1], c = rows[i + 1][k], d = rows[i + 1][k + 1];
    for (const v of [a, b, c, b, d, c]) { pos.push(v[0], v[1], v[2]); col.push(v[3], v[4], v[5]); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals();
  const m = new THREE.Mesh(g, trailMat()); m.name = 'isle-trail'; m.receiveShadow = true; m.castShadow = false; K.group.add(m);
  T.mesh = m;
}
/** The ground as the finest tiles draw it: straight between the heights of a 1 m grid (never above the true ground by more than the grid's own error). */
function drawn(H, x, z) {
  const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, a = H(i, j) ?? 0, b = H(i + 1, j) ?? 0, c = H(i, j + 1) ?? 0, d = H(i + 1, j + 1) ?? 0;
  return Math.min((a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v, H(x, z) ?? 0);
}
/** Timber steps across the path where it climbs faster than TRAIL.step: one every TRAIL.stepRise of rise, sunk into the slope. */
/**
 * One step on Stillwater Rock: three or four rough slabs side by side, each lying on its own bit of ground (across a slope they go down it with the
 * ground, one below the other), a little out of level the way you walk, their foot in the rock and rubble packed against the low side. dn: which way along ry is down hill.
 */
function rockStep(K, x, z, ry, dn, rng) {
  const H = K.H, b = K.builder, c = Math.cos(ry), sn = Math.sin(ry), n = rng() < 0.35 ? 3 : 4, W = TRAIL.hw * 2.1, at = (u, v) => drawn(H, x + c * u + sn * v, z - sn * u + c * v); let u = -W / 2;   // (u across the way, v along it)
  const cross = (at(0.8, 0) - at(-0.8, 0)) / 1.6;
  for (let k = 0; k < n; k++) {
    const w = (W / n) * (0.84 + rng() * 0.3), q = u + W / n / 2, d = 0.44 + rng() * 0.16, dv = (rng() - 0.5) * 0.16; u += W / n;
    const kx = clamp((at(q + w * 0.45, dv) - at(q - w * 0.45, dv)) / (w * 0.9), -0.5, 0.5), kv = clamp((at(q, dv + 0.3) - at(q, dv - 0.3)) / 0.6, -0.3, 0.3), f = dn * d * 0.5;   // it leans with the cross fall, as far as a foot still likes it
    let g = -9; for (const i of [-0.4, 0, 0.4]) g = Math.max(g, at(q + i * w, dv) - kx * i * w); const top = g + 0.035 + rng() * 0.035;
    const V = [], N = 8, col = ROCKS[(rng() * 3) | 0]; let foot = 9; const lo = [];
    for (let i = 0; i < N; i++) {   // the outline: a rough rectangle with its corners off
      const a = (i + 0.5) / N * TAU, m = 1 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))), r = Math.min(m, 1.2) * (0.92 + 0.14 * rng()), du = Math.cos(a) * r * w * 0.5, v = Math.sin(a) * r * d * 0.5; V.push([du, v]); lo.push(Math.min(at(q + du * 1.05, dv + v * 1.05), top + kx * du + kv * v - 0.02) - 0.12);
    }
    stone(b, x + c * q + sn * dv, z - sn * q + c * dv, c, sn, V, (du, v) => top + kx * du + kv * v, lo, col, rng);
    // rubble in the angle under the low edge, where the riser shows
    for (let j = 0, m = 1 + ((rng() * 2) | 0); j < m; j++) { const pu = q + (rng() - 0.5) * w * 0.9, pv = dv + f * (1.05 + rng() * 0.35), h = at(pu, pv), s = 0.09 + rng() * 0.1; if (top + kx * (pu - q) + kv * (pv - dv) - h < 0.09) continue;
      const R = [], L = []; for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + rng() * 0.5, r = s * (0.8 + rng() * 0.5); R.push([Math.cos(a) * r, Math.sin(a) * r]); L.push(h - 0.1); }
      stone(b, x + c * pu + sn * pv, z - sn * pu + c * pv, c, sn, R, () => h + s * (0.5 + 0.3 * rng()), L, ROCKS[(rng() * 3) | 0], rng); }
  }
  if (Math.abs(cross) > 0.25) { const s = cross > 0 ? -1 : 1, pu = s * (W / 2 + 0.12), h = at(pu, 0), L = [], R = []; for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + rng() * 0.4, r = 0.17 * (0.8 + rng() * 0.5); R.push([Math.cos(a) * r, Math.sin(a) * r * 1.3]); L.push(h - 0.2); } stone(b, x + c * pu, z - sn * pu, c, sn, R, () => h + 0.08, L, ROCKS[0], rng); }   // a chock below it on a cross slope
}
const ROCKS = ['#bdb2a6', '#b0a699', '#c6bbad'].map((c) => C(c)), ROCK_LO = C('#8d847a');
/** A rough stone standing in the ground: outline V ([across, along] from its middle, going round), topY(across, along) its upper face, lo[i] where each side goes down to; the edges worn off. */
function stone(b, x, z, c, sn, V, topY, lo, col, rng) {
  const n = V.length, p = [], ix = [], put = (u, y, v) => p.push(x + c * u + sn * v, y, z - sn * u + c * v), dip = V.map(() => (rng() - 0.5) * 0.02);
  V.forEach(([u, v], i) => put(u * 1.05, lo[i], v * 1.05)); V.forEach(([u, v]) => put(u, topY(u, v) - 0.045, v)); V.forEach(([u, v], i) => put(u * 0.88, topY(u * 0.88, v * 0.88) + dip[i], v * 0.88));
  for (let r = 0; r < 2; r++) for (let k = 0; k < n; k++) { const a = r * n + k, q = r * n + (k + 1) % n; ix.push(a, a + n, q, q, a + n, q + n); } for (let k = 1; k < n - 1; k++) ix.push(2 * n, 2 * n + k + 1, 2 * n + k);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); const t = topY(0, 0);
  b.add(g, null, (v) => S.lerpC(ROCK_LO, col, (v.y - t + 0.4) / 0.36, new THREE.Color()), { jitter: 0.07 }); g.dispose();
}
/** Where timbers belong: in flights. The way must climb in earnest over some 6 m (a dip or a bump under one sample is no stair), and three or more must follow
 *  one another; one or two by themselves on nearly level ground looked like timbers somebody had dropped. A set of point indices. */
function flights(T) {
  const P = T.pts, n = P.length, on = [], hard = new Set(), out = new Set(); let rise = 0, run = [];
  for (let i = 1; i < n; i++) {
    const a = Math.max(0, i - 2), b = Math.min(n - 1, i + 2); let d = 0; for (let k = a + 1; k <= b; k++) d += Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1]);
    const dy = Math.abs(T.ys[i] - T.ys[i - 1]), gr = dy / (Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]) || 1);
    if (gr < TRAIL.step) { rise = 0; continue; } rise += dy; if (rise < TRAIL.stepRise) continue; rise = 0;   // (the very places cutSteps comes to)
    if (Math.abs(T.ys[b] - T.ys[a]) / (d || 1) >= TRAIL.stair || gr > 0.45) on.push(i); if (gr > 0.45) hard.add(i);   // (a bump that steep has its step, alone or not)
  }
  const close = () => { if (run.length > 2 || run.some((i) => hard.has(i))) for (const i of run) out.add(i); run = []; };
  for (const i of on) { if (run.length && i - run[run.length - 1] > 2) close(); run.push(i); } close(); return out;
}
const STEP_Q = [-1, -0.5, 0, 0.5, 1], STEP_BENT = 0.16;   // where across a timber the ground is measured; m the ground may bend under one
function* cutSteps(K, T, rng) {
  const H = K.H, b = K.builder, P = T.pts, laid = K.stepsLaid || (K.stepsLaid = []), timber = K.I.id !== 'kelprock' ? flights(T) : null; let rise = 0;
  for (let i = 1; i < P.length; i++) {
    const d = Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]) || 1, dy = T.ys[i] - T.ys[i - 1], gr = Math.abs(dy) / d;
    if (gr < TRAIL.step) { rise = 0; continue; }
    rise += Math.abs(dy); if (rise < TRAIL.stepRise) continue; rise = 0; if (timber && !timber.has(i)) continue;
    const [x, z] = P[i], e = P[Math.min(P.length - 1, i + 1)], ry = Math.atan2(e[0] - P[i - 1][0], e[1] - P[i - 1][1]);   // square to the way as it goes on, not to the last metre of it
    if (laid.some((q) => q[2] !== T && Math.hypot(q[0] - x, q[1] - z) < TRAIL.hw * 2)) continue;   // where two ways meet the first one's steps serve both: timbers never cross
    laid.push([x, z, T]); if (K.pace.due()) { yield; K.pace.resume(); }
    if (K.I.id === 'kelprock') { rockStep(K, x, z, ry, dy > 0 ? -1 : 1, mulberry(Math.round(x * 13 + z * 31))); T.steps.push(i); continue; }   // (nobody carries timber to a bare rock: its steps are its own stone)
    // the timber lies along the ground's own cross fall (the straight line that fits it best over the timber's length), with its top just clear
    // of the ground all along; where the ground is too crooked for one straight timber, or another way comes in, there is none
    const col = rng() < 0.5 ? WOOD : WOOD_D, dn = dy > 0 ? -1 : 1, c = Math.cos(ry), sn = Math.sin(ry), w = TRAIL.hw * 1.05, gs = STEP_Q.map((q) => Math.max(drawn(H, x + c * w * q, z - sn * w * q), H(x + c * w * q, z - sn * w * q) ?? 0));
    if (laid.some((q) => q !== laid[laid.length - 1] && q[2] !== T && Math.hypot(q[0] - x, q[1] - z) < TRAIL.hw * 3.6)) { laid.pop(); continue; }
    let m = 0, kk = 0, sq = 0; STEP_Q.forEach((q, j) => { m += gs[j] / gs.length; kk += gs[j] * q * w; sq += q * q * w * w; }); const k = clamp(kk / sq, -0.48, 0.48), rz = Math.atan(k);
    let up = -9, lo = 9; STEP_Q.forEach((q, j) => { const e = gs[j] - m - k * q * w; up = Math.max(up, e); lo = Math.min(lo, e); }); if (up - lo > STEP_BENT) { laid.pop(); continue; }
    const y = m + up - 0.02;   // (the top is 55 mm over this line: 35 mm clear where the ground comes highest)
    // it is a riser, not a rail: its foot goes down to the lowest ground that is drawn under it, so on rough rock no daylight shows beneath it
    let deep = 0.1; for (const q of [-0.9, -0.45, 0, 0.45, 0.9]) for (const f of [-0.08, 0.12]) { const gx = x + c * w * q + sn * dn * f, gz = z - sn * w * q + c * dn * f; deep = Math.max(deep, y + k * w * q - drawn(H, gx, gz) + 0.05); }
    deep = Math.min(deep, 0.55); S.box(b, x, y + 0.055 - (deep + 0.055) / 2, z, w * 2, deep + 0.055, 0.16, col, ry, 0, rz);
    // two pegs hold it on the downhill side
    if (T.footpath) for (const q of [-0.62, 0.62]) { const px = x + c * q + sn * dn * 0.11, pz = z - sn * q + c * dn * 0.11, g = drawn(H, px, pz), t = y + k * q + 0.075; S.box(b, px, (t + Math.min(g, t) - 0.16) / 2, pz, 0.06, t - Math.min(g, t) + 0.16, 0.06, WOOD_D, ry); }
    T.steps.push(i);
  }
}
/** The Tangle Isles boardwalk: planks across low sleepers, posts at the sides, flush enough with the mud to walk on as ground. */
function* boardwalk(K, T, rng) {
  const H = K.H, b = K.builder, P = T.pts; let acc = 0;
  for (let i = 1; i < P.length; i++) {
    const ax = P[i - 1][0], az = P[i - 1][1], dx = P[i][0] - ax, dz = P[i][1] - az, L = Math.hypot(dx, dz) || 1, ry = Math.atan2(dx, dz); if (K.pace.due()) { yield; K.pace.resume(); }
    for (let s = 0; s < L; s += 0.42) {
      const x = ax + dx * s / L, z = az + dz * s / L, y = Math.max(H(x, z) ?? 0, -0.15) + 0.07;
      S.box(b, x, y, z, 1.5, 0.05, 0.36, rng() < 0.3 ? WOOD_D : WOOD, ry + (rng() - 0.5) * 0.04);
      acc += 0.42;
      if (acc > 3) {
        acc = 0;
        for (const sd of [-1, 1]) { const px = x + Math.cos(ry) * 0.85 * sd, pz = z - Math.sin(ry) * 0.85 * sd; S.box(b, px, y + 0.25, pz, 0.1, 0.8, 0.1, WOOD_D); }
      }
    }
  }
}
/** A trail post at the start: a squared post with a weathered board. */
function trailPost(K, T) {
  const H = K.H, P = T.pts, [x, z] = P[0], q = P[Math.min(P.length - 1, 2)], dx = q[0] - x, dz = q[1] - z, l = Math.hypot(dx, dz) || 1;
  const px = x - dz / l * 1.4, pz = z + dx / l * 1.4, y = H(px, pz) ?? 0, ry = Math.atan2(dx, dz);
  S.box(K.builder, px, y + 0.7, pz, 0.14, 1.5, 0.14, WOOD_D, ry);
  S.box(K.builder, px, y + 1.25, pz, 0.08, 0.32, 0.7, WOOD, ry + Math.PI / 2);
  K.obstacles.push({ x: px, z: pz, r: 0.15 });
}
/** Gullhaven's lower lane: sea grape both sides of the first stretch of the trail. */
function seaGrapeLane(K, T, rng) {
  const H = K.H, P = T.pts, n = Math.floor(P.length * 0.35);
  for (let i = 2; i < n; i += 3) {
    const [x, z] = P[i], q = P[i + 1], dx = q[0] - x, dz = q[1] - z, l = Math.hypot(dx, dz) || 1, sd = rng() < 0.5 ? -1 : 1, off = 3.2 + rng() * 1.5;
    const px = x - dz / l * off * sd, pz = z + dx / l * off * sd, h = H(px, pz) ?? 0; if (h < 1.5 || S.slopeAt(H, px, pz) > 0.5) continue;
    K.sc.addOn(H, 'seagrape', px, pz, { ry: rng() * TAU, s: 0.6 + rng() * 0.4 });
  }
}
/** The end of the trail, as the draft has it. */
function endFurniture(K, T, D, rng) {
  const H = K.H, b = K.builder, P = T.pts, n = P.length, [gx, gz] = P[n - 1], [px, pz] = P[Math.max(0, n - 3)];
  const dx = gx - px, dz = gz - pz, l = Math.hypot(dx, dz) || 1, ux = dx / l, uz = dz / l, ry = Math.atan2(ux, uz), y = H(gx, gz) ?? 0;
  const rail = (cx, cz, along, len) => {   // a post-and-rail fence of len m centred at (cx, cz), running at angle along
    const sx = Math.sin(along), sz = Math.cos(along), k = Math.max(2, Math.round(len / 1.6));
    for (let i = 0; i <= k; i++) { const t = (i / k - 0.5) * len, x = cx + sx * t, z = cz + sz * t, h = H(x, z) ?? y; S.box(b, x, h + 0.5, z, 0.1, 1.1, 0.1, WOOD_D, along); K.obstacles.push({ x, z, r: 0.12 }); }
    const h0 = H(cx, cz) ?? y; S.box(b, cx, h0 + 0.98, cz, 0.06, 0.08, len, WOOD, along); S.box(b, cx, h0 + 0.55, cz, 0.05, 0.07, len, WOOD, along);
  };
  if (D.end === 'bench') {   // Whalebone: the railed bench, the rail on the cliff side
    const fx = Math.sin(T.ends.face), fz = Math.cos(T.ends.face), rx = gx + fx * 2.6, rz = gz + fz * 2.6;
    rail(rx, rz, T.ends.face + Math.PI / 2, 6.4);
    const bx = gx - fx * 0.6, bz = gz - fz * 0.6, by = H(bx, bz) ?? y, bry = T.ends.face + Math.PI / 2;
    S.box(b, bx, by + 0.45, bz, 0.42, 0.07, 1.9, WOOD, bry); S.box(b, bx - fx * 0.2, by + 0.75, bz - fz * 0.2, 0.06, 0.32, 1.9, WOOD, bry);
    for (const sd of [-0.8, 0.8]) S.box(b, bx + Math.sin(bry) * sd, by + 0.2, bz + Math.cos(bry) * sd, 0.4, 0.5, 0.3, STONE, bry);   // stone footings
    K.boxes.push({ x: bx, z: bz, hw: 0.95, hd: 0.25, rot: -bry + Math.PI / 2 });
    T.bench = { x: bx, z: bz };
  } else if (D.end === 'hide') {   // Tangle Isles: a timber hide with a viewing slot toward the fork
    const f = T.ends.fork, fry = Math.atan2(f.x - gx, f.z - gz), cx = gx + Math.sin(fry) * 2.2, cz = gz + Math.cos(fry) * 2.2, h = Math.max(H(cx, cz) ?? 0, 0) + 0.07;
    S.box(b, cx, h + 0.04, cz, 3.2, 0.08, 2.6, WOOD, fry);                                              // floor
    S.box(b, cx + Math.sin(fry) * 1.25, h + 0.5, cz + Math.cos(fry) * 1.25, 3.2, 0.9, 0.08, WOOD_D, fry + Math.PI / 2 * 0 + 0);   // front wall below the slot
    S.box(b, cx + Math.sin(fry) * 1.25, h + 2.0, cz + Math.cos(fry) * 1.25, 3.2, 0.5, 0.08, WOOD_D, fry);
    for (const sd of [-1, 1]) S.box(b, cx + Math.cos(fry) * 1.55 * sd, h + 1.15, cz - Math.sin(fry) * 1.55 * sd, 0.08, 2.3, 2.6, WOOD, fry);
    S.box(b, cx, h + 2.35, cz, 3.5, 0.1, 3.0, C('#7a6a4a'), fry, 0.12);                                // roof
    K.boxes.push({ x: cx + Math.sin(fry) * 1.25, z: cz + Math.cos(fry) * 1.25, hw: 1.6, hd: 0.08, rot: -fry });
    for (const sd of [-1, 1]) K.boxes.push({ x: cx + Math.cos(fry) * 1.55 * sd, z: cz - Math.sin(fry) * 1.55 * sd, hw: 0.08, hd: 1.3, rot: -fry });
  } else if (D.end === 'overlook') {   // Emberpeak: a timber rail on the ravine side of the overlook
    const f = T.ends.fall, fry = Math.atan2(f.x - gx, f.z - gz);
    rail(gx + Math.sin(fry) * 1.8, gz + Math.cos(fry) * 1.8, fry + Math.PI / 2, 4.8);
  } else if (D.end === 'steps') {   // Palm Ring: old stone steps down to the lagoon, worn and a little skewed
    const w = T.ends.water, wd = Math.hypot(w.x - gx, w.z - gz) || 1, sx = (w.x - gx) / wd, sz = (w.z - gz) / wd, sry = Math.atan2(sx, sz);
    for (let i = 0; i < 6; i++) {
      const t = 0.6 + i * 0.55, x = gx + sx * t, z = gz + sz * t, h = H(x, z) ?? 0;
      S.box(b, x, h - 0.05, z, 1.8 + (rng() - 0.5) * 0.2, 0.22, 0.6, rng() < 0.5 ? STONE : STONE_D, sry + (rng() - 0.5) * 0.08);
    }
    T.steps.push(T.pts.length - 1);
  }
  void ry;
}
/** The Tavari find: a carved stone (in a low wall beside the path, a step, a post or the bench footing), with a pale carving on its face. */
function findStone(K, T, D, rng) {
  const H = K.H, b = K.builder, P = T.pts, i = clamp(Math.round(D.findAt * (P.length - 1)), 1, P.length - 2), [x, z] = P[i], q = P[i + 1];
  const dx = q[0] - x, dz = q[1] - z, l = Math.hypot(dx, dz) || 1, ry = Math.atan2(dx, dz), side = 1.6;
  let fx = x - dz / l * side, fz = z + dx / l * side;
  if (D.findIn === 'bench' && T.bench) { fx = T.bench.x; fz = T.bench.z; }
  else if (D.findIn === 'post') {   // the old landing post by the boardwalk
    const y = Math.max(H(fx, fz) ?? 0, -0.2); S.box(b, fx, y + 0.6, fz, 0.26, 1.6, 0.26, WOOD_D, ry); S.box(b, fx, y + 1.1, fz, 0.28, 0.1, 0.28, CARVE, ry); K.obstacles.push({ x: fx, z: fz, r: 0.2 });
  } else if (D.findIn === 'step') { fx = x; fz = z; S.box(b, x, (H(x, z) ?? 0) - 0.03, z, TRAIL.hw * 2, 0.14, 0.7, STONE_D, ry); S.box(b, x, (H(x, z) ?? 0) + 0.045, z, 0.32, 0.01, 0.32, CARVE, ry); }
  else {   // a low dry-stone wall of six stones along the path, the carved one in the middle
    for (let k = -3; k <= 2; k++) {
      const t = (k + 0.5) * 0.62, wx = fx + Math.sin(ry) * t, wz = fz + Math.cos(ry) * t, h = H(wx, wz) ?? 0, s = 0.5 + rng() * 0.15;
      S.box(b, wx, h + s * 0.35, wz, s * 1.1, s * 0.75, s, k === 0 ? STONE_D : rng() < 0.5 ? STONE : STONE_D, ry + (rng() - 0.5) * 0.2);
      if (k === 0) S.box(b, wx - Math.cos(ry) * s * 0.56, h + s * 0.38, wz + Math.sin(ry) * s * 0.56, 0.02, s * 0.4, s * 0.55, CARVE, ry);   // the carving on its path-side face
    }
    K.boxes.push({ x: fx, z: fz, hw: 0.4, hd: 1.9, rot: -ry });
  }
  return { x: fx, z: fz };
}
/** Manchineel trees on record per island id: [{ x, z, y, s, post }] (flora.js fills it as islands are built; the runtime reads it). */
export const MANCHINEEL_TREES = new Map();

// ───────────────────────── runtime ─────────────────────────
const CSS = `.twt-sting { position: fixed; inset: 0; pointer-events: none; z-index: 19; opacity: 0; transition: opacity .25s;
  background: radial-gradient(ellipse at center, rgba(255,80,40,0) 45%, rgba(220,40,20,0.38) 100%); }
.twt-sting.on { opacity: 1; }`;
/**
 * createTrails({ world, state, player, ocean, weather, ui, tides }): the trails at play time.
 *   trails.update(dt, t, focus)   every frame (after the player)
 *   trails.places                 [{ id, name, kind: 'trail', x, z, found }] for the journal and map
 *   trails.onFind(fn)             fn(place) the first time a trail is found
 *   trails.live()                 the built trails of loaded islands (tests)
 */
export function createTrails({ world = null, state, player = null, ocean = null, weather = null, ui = null, tides = null } = {}) {
  const say = (title, sub, warn = false) => { if (ui && ui.toast) ui.toast(title, sub, warn); };
  const G = () => { const g = state.g; if (!g.trails || typeof g.trails !== 'object') g.trails = {}; const T = g.trails; T.found ??= {}; T.finds ??= {}; T.photos ??= {}; T.pos ??= {}; T.region ??= 'home'; return T; };
  const day = () => state.g.day || 1;
  const findFns = [], onFoot = () => player && player.mode === 'walk';
  const all = () => { const out = []; for (const l of LIVE.values()) out.push(...l); return out; };
  const isl = (D) => ISLANDS.find((I) => I.id === D.island) || { x: 0, z: 0 };
  const places = TRAILS.map((D) => ({ id: 'trail-' + D.id, name: D.name, kind: 'trail', note: D.along,
    get x() { return G().pos[D.id]?.[0] ?? isl(D).x; }, get z() { return G().pos[D.id]?.[1] ?? isl(D).z; }, get found() { return !!G().found[D.id]; } }));
  let sting = null;
  if (typeof document !== 'undefined') { const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st); sting = document.createElement('div'); sting.className = 'twt-sting'; document.body.appendChild(sting); }
  // the carved stones: E to look
  const finds = TRAILS.map((D) => {
    const it = { id: 'trail-find-' + D.id, r: NEAR.find, T: null,
      get x() { return it.T ? it.T.find.x : 1e9; }, get z() { return it.T ? it.T.find.z : 1e9; },
      get label() { return G().finds[D.id] ? 'E look at the carved stone again' : 'E look at the carved stone'; },
      enabled: () => !!it.T && onFoot(),
      use() { const first = !G().finds[D.id]; G().finds[D.id] = G().finds[D.id] || day(); state.save && state.save(); say(first ? 'A Tavari find' : 'The carved stone', D.find); state.emit && state.emit('change'); } };
    state.addInteractable && state.addInteractable(it);
    return it;
  });
  // the manchineel: a warning you can read at each tree
  const near = { tree: null, d: Infinity };
  const trees = () => { const out = []; for (const l of MANCHINEEL_TREES.values()) out.push(...l); return out; };
  const warn = { id: 'manchineel', r: 4.2, get x() { return near.tree ? near.tree.x : 1e9; }, get z() { return near.tree ? near.tree.z : 1e9; },
    label: 'E read the warning: manchineel, do not touch', enabled: () => !!near.tree && onFoot(),
    use() { say('Manchineel: do not touch', 'Every part of this tree is poisonous. The sap burns skin, the little apples are deadly, and even rain dripping from it stings. Never shelter under it.', true); } };
  state.addInteractable && state.addInteractable(warn);
  let stingT = 0, stingSaid = -1e9, hazSaid = {}, photoNear = {}, startNear = {};
  const api = {
    places, TRAILS, LIVE, FAILS,
    onFind(fn) { findFns.push(fn); return () => { const i = findFns.indexOf(fn); if (i >= 0) findFns.splice(i, 1); }; },
    live: all,
    /** Strength of the hazard of trail T at the moment (0 none), and whether the player is where it applies. */
    hazardNow(T, p) {
      const D = T.def, w = D.hazardWhen;
      if (w === 'rain') return (weather?.state?.rain ?? 0) > 0.3 ? 1 : 0;
      if (w === 'wind') return (ocean?.wind?.speed ?? 7) > 11 && Math.hypot(p.x - T.goal.x, p.z - T.goal.z) < 30 ? 1 : 0;
      if (w === 'tide') return tides && tides.height ? (tides.height() > 0.25 ? 1 : 0) : 0;
      if (w === 'end') return Math.hypot(p.x - T.goal.x, p.z - T.goal.z) < NEAR.hazard ? 1 : 0;
      if (w === 'steps') return T.steps.some((i) => Math.hypot(p.x - T.pts[i][0], p.z - T.pts[i][1]) < 4) ? 1 : 0;
      if (w === 'off') return distToTrail(T, p.x, p.z) > TRAIL.hw + 1.2 && distToTrail(T, p.x, p.z) < 12 ? 1 : 0;
      return 0;
    },
    update(dt, t) {
      // the wind in the leaves
      if (ocean && ocean.wind) FOLIAGE_WIND.value.set(Math.sin(ocean.wind.dir), Math.cos(ocean.wind.dir), (ocean.wind.speed ?? 7) / 7);
      const L = all();
      for (const it of finds) it.T = L.find((T) => T.id === it.id.slice(11)) || null;
      if (!player) return;
      const p = player.position, Tg = G();
      // the manchineel
      near.tree = null; near.d = Infinity;
      if (onFoot()) for (const tr of trees()) { const d = Math.hypot(p.x - tr.x, p.z - tr.z); if (d < near.d) { near.d = d; near.tree = tr; } }
      if (near.tree && near.d > 6) near.tree = null;
      if (near.tree) {
        const raining = (weather?.state?.rain ?? 0) > 0.2, under = near.d < 3.2 * near.tree.s, touch = near.d < 1.1 * near.tree.s + 0.4;
        if ((touch || (raining && under)) && t - stingSaid > 15) {
          stingSaid = t; stingT = 1.6;
          say('The manchineel stings', touch ? 'Its sap burns where it touched your skin. Step away and leave the tree alone.' : 'Rain dripping off the manchineel burns your skin. Do not shelter under it.', true);
        }
      }
      if (stingT > 0) stingT = Math.max(0, stingT - dt);
      if (sting) { const on = stingT > 0.2; if (on !== sting.classList.contains('on')) sting.classList.toggle('on', on); }
      if (!onFoot()) return;
      for (const T of L) {
        const D = T.def, ds = Math.hypot(p.x - T.start.x, p.z - T.start.z);
        if (ds < NEAR.start) {
          if (!startNear[T.id]) {
            startNear[T.id] = true;
            const first = !Tg.found[T.id];
            if (first) { Tg.found[T.id] = day(); Tg.pos[T.id] = [Math.round(T.start.x), Math.round(T.start.z)]; state.save && state.save(); for (const fn of findFns) { try { fn(places.find((q) => q.id === 'trail-' + T.id)); } catch (e) { console.error(e); } } }
            say(`${D.name}: ${timeText(T.len, T.climb)}`, `From ${D.from} to ${D.to}. ${D.along}`);
          }
        } else if (ds > NEAR.start + 6) startNear[T.id] = false;
        const dp = Math.hypot(p.x - T.photo.x, p.z - T.photo.z);
        if (dp < NEAR.photo) { if (!photoNear[T.id]) { photoNear[T.id] = true; if (!Tg.photos[T.id]) Tg.photos[T.id] = day(); say('A good place for a photo', D.photo); } }
        else if (dp > NEAR.photo + 8) photoNear[T.id] = false;
        if (distToTrail(T, p.x, p.z) < 14 && api.hazardNow(T, p) && t - (hazSaid[T.id] ?? -1e9) > 90) { hazSaid[T.id] = t; say('Take care', D.hazard, true); }
      }
    },
  };
  if (state.on) state.on('load', () => { startNear = {}; photoNear = {}; hazSaid = {}; });
  return api;
}
