// Tangle Isles: low muddy islets (never more than about a metre and a half above the sea) laced with mangrove channels
// two to three metres deep that a boat can thread, ringed by mangroves standing on their prop roots, reeds and ferns on
// the mud, seagrass flats outside (the zone's seagrass and murky water come from zones.js).
import { TAU, N, fbm, sm, mix, polyDist, segDist, edgeBlend } from './common.js';
import * as S from '../shore.js';
import { dropOverCuts, keepWeight } from './landform.js';   // Phase 9 (isles): no prop left in the air over a cut
import { makeGroundPainter } from '../ground-paint.js';
import { dressForest, CLEARINGS } from '../mangroves.js';
import { palmSize } from '../veg-kit.js';
import { landPaint, inLand } from '../farmland.js';
import { addFarLand, farStands } from '../farmland-far.js';
import { LAND } from '../islands-extra/land-tangle.js';
import { tangleCamps } from '../islands-extra/tangle-camps.js';   // the hearths, dugouts and nets, and the green round them

// channels in local metres (x east, z south of the centre): two crossings and a loop, all at least 2.2 m deep. Phase 9 (isles): they
// were straight lines between a few points, so the islets read as city blocks from the air; now each winds through more points
// (smoothed, smoothLine below), wide at its mouth on the flats and narrowing as it goes in (CHAN_W), and dead-end creeks (CREEKS)
// branch off them into the islets. The crossing at (10, 15), the canal mouths and the Root Bridge dive (170, 43) are where they were.
const CHANNELS = [
  [[-340, -60], [-286, -36], [-224, -22], [-176, -34], [-140, -40], [-100, -14], [-60, -20], [-26, 6], [10, 15], [48, -6], [90, 0], [128, 28], [170, 35], [212, 14], [250, 20], [296, 54], [350, 40]],
  [[-48, -340], [-8, -284], [-26, -232], [-4, -186], [-45, -140], [-20, -60], [-12, -20], [10, 15], [3, 58], [-5, 100], [-22, 140], [30, 180], [38, 222], [10, 260], [16, 300], [52, 346]],
  [[-140, -40], [-170, 0], [-150, 60], [-128, 104], [-90, 130], [-46, 118], [-5, 100]],
  [[90, 0], [96, -50], [120, -90], [108, -134], [60, -170], [8, -148], [-45, -140]],
];
// the channel's half width relative to the old fixed one: 1.35 where it opens onto the flats, 0.8 deep among the islets
const CHAN_W = (d) => mix(0.8, 1.35, sm(120, 300, d));
// dead-end creeks: narrow, shallow (they dry at low springs), winding in from a channel or the flats, forking like a tidal creek and
// ending in the trees. [points (local m) from the mouth inward, half width at the mouth (m)]
const CREEKS = [
  [[[128, 28], [140, 62], [122, 92], [140, 122], [128, 148]], 4.5],
  [[[96, -50], [140, -60], [166, -40], [196, -58], [214, -44]], 4.5],
  [[[-22, 140], [-64, 158], [-80, 186], [-118, 194]], 4],
  [[[-176, -30], [-198, -50], [-185, -65], [-206, -75]], 4],   // stays north of Heron Run (its roots would pinch the canal)
  // the land head start (December 2026): the big middle islets were still solid blocks between the channels, so each has a creek of its own
  // that forks and narrows (the second line of each pair is the fork). They keep 75 m and more from the Still Pool, and off the canals
  [[[-46, -8], [-53, -23], [-43, -35], [-47, -49], [-37, -60]], 3.2],                                        // the north-west islet
  [[[60, -5], [53, -20], [57, -35], [46, -50], [49, -66], [38, -78]], 4], [[[56, -36], [67, -42], [69, -54]], 2.4],   // the north-east islet
  [[[-58, 121], [-52, 106], [-62, 95], [-52, 82], [-58, 70]], 3.8], [[[-56, 90], [-40, 86], [-32, 76]], 2.4],   // the south-west islet
  [[[-16, 128], [2, 122], [12, 132], [28, 124], [40, 134]], 3.6], [[[10, 130], [16, 114], [30, 106]], 2.4],     // the south-east islet
  [[[62, -170], [50, -184], [54, -198], [38, -208], [44, -224]], 3.8], [[[49, -202], [28, -196], [18, -184]], 2.4],   // the north islet
  [[[-150, 214], [-146, 190], [-160, 176], [-152, 160]], 3.6], [[[-156, 180], [-174, 172], [-184, 156]], 2.4],   // the far south-west islet
];
// Where two waters meet the point of land between them is worn round, not cut to a spear; the last few are coves in the longest plain
// banks: [x, z, m worn off the bank, radius of it] (local)
const MEETS = [[10, 15, 9, 40], [-45, -140, 6, 40], [90, 0, 8, 40], [-5, 100, 8, 40], [60, -170, 6, 40], [-12, -78, 11, 30], [16, 158, 9, 28]];
// Places on the banks that other modules fixed (local x, z, r): the banks there stay exactly as they were
const BANK_KEEP = [
  { x: 170, z: 46, r: 42, what: 'cliffdive.js Root Bridge' }, { x: -12, z: -134, r: 26, what: 'outposts.js Root landing' }, { x: -262, z: 5, r: 25, what: 'carvings.js the Sickle stone' },
  { x: 78, z: 26, r: 26, what: 'the Grandmother Tree and her pool' }, { x: -119, z: -70, r: 34, what: 'the Still Pool' },
  { x: -40, z: -98, r: 34, what: 'the end of Heron Run' }, { x: -2, z: 57, r: 30, what: 'the mouths of Eel Cut and Firefly Reach' }, { x: 138, z: 78, r: 30, what: 'Firefly Reach at the channel' },
  // guides.js siteLagoon picks the most enclosed shallow pool on a 40 m grid: the crossing, at (5, 5), which it finds shut in by mud on all 12
  // bearings at 35, 70 or 110 m. These four bits of bank shut it in where nothing else does (the oysters, the black pearl, the dolphins and
  // the map pin stand at that pool); the north-east islet's creek keeps off the third for the same reason
  { x: 5, z: 115, r: 5, what: 'guides.js lagoon, south' }, { x: 115, z: 5, r: 5, what: 'guides.js lagoon, east' },
  { x: 35, z: -12.5, r: 5, what: 'guides.js lagoon, east-north-east' }, { x: -30, z: -55.6, r: 5, what: 'guides.js lagoon, north-north-west' },
];
// Mangrove canals (agent U): narrow winding water lanes through the big islets, lined with prop roots, roofed by canopy in
// the tunnels (tun: [from, to] as fractions of the canal's length). Too tight to sail (the branches snag the sails); you row
// them. Local metres like CHANNELS.
//   half     the stands' distance from the centre line (m). It sets how wide the canal is: the clear water between the root zones at the
//            tightest place (the canal's pinch, measured when the forest is built, mangroves.js canalPinch) is less than 2 * half (the bends and the
//            root fringe eat into it, by different amounts per canal), so it is measured, not computed. Measured: Heron Run 12.4 m, Firefly Reach 9.0, Eel Cut 7.8, the Grandmother spur 6.7, the Still Pool spur 8.4.
//            The odd decimals are searched for, not chosen: the forest comes from one run of random numbers, so each half moves the other pinches too
//            A boat needs a pinch of at least BOATS[i].room (mangroves.js: 6.0 m sloop, 7.2 cutter, 8.4 schooner, 10.4 three-masted schooner)
//            or she is stopped at the mouth with a message that says so (tests/row/canals-node.mjs, tests/row/fit.mjs)
//   parent, mouth   a spur starts on the middle of another canal (parent); the narrow-canal rule shuts it only from mouth metres in
//            (3.5 on the others), beyond the water of the canal it leaves, so a big boat passing the junction is not stopped
//   depth    water depth on the centre line (m): the deeper hulls need more (trader draught 2.05)
export const CANALS = [
  { id: 'heron', name: 'Heron Run', half: 8.657, depth: 2.7, tun: [[0.18, 0.46], [0.6, 0.84]],
    pts: [[-282, -104], [-250, -96], [-222, -118], [-192, -112], [-164, -90], [-132, -100], [-104, -124], [-76, -110], [-50, -97], [-34, -96]] },
  { id: 'eel', name: 'Eel Cut', half: 5.654, depth: 1.95, tun: [[0.22, 0.7]],
    pts: [[-152, 42], [-122, 44], [-96, 30], [-68, 48], [-42, 38], [-20, 54], [-4, 57]] },
  { id: 'lantern', name: 'Firefly Reach', half: 6.266, depth: 2.4, tun: [[0.12, 0.4], [0.55, 0.78]],
    pts: [[10, 60], [36, 70], [62, 60], [88, 76], [114, 64], [140, 82], [166, 72], [194, 84]] },
  // short spurs to the hidden pools
  { id: 'still', name: 'Still Pool spur', parent: 'Heron Run', mouth: 13, half: 4.923, depth: 1.95, tun: [[0, 1]], pts: [[-132, -100], [-126, -88], [-121, -78]] },
  { id: 'grand', name: 'Grandmother spur', parent: 'Firefly Reach', mouth: 10, half: 4.749, depth: 1.95, tun: [[0, 1]], pts: [[62, 60], [70, 49], [76, 41]] },
];
// Hidden pools: round still water in the forest, reached only through a spur canal.
export const POOLS = [
  { id: 'still-pool', name: 'the Still Pool', x: -119, z: -70, r: 13, text: 'Clear, still water under a ring of old roots. Something has been feeding here.' },
  { id: 'grandmother', name: 'the Grandmother Tree', x: 78, z: 31, r: 14, text: 'The oldest mangrove on the isles stands in its own pool, roots like a cathedral.' },
];
function smoothLine(pts, ds) { // Catmull-Rom through the control points, resampled about every ds metres
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    const n = Math.max(1, Math.round(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / ds));
    for (let k = 0; k < n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t;
      const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  out.push(pts[pts.length - 1].slice());
  return out;
}

export function shape(I) {
  const R = I.r * 1.6, chans = CHANNELS.map((c) => smoothLine(c.map(([x, z]) => [I.x + x, I.z + z]), 6));
  const creeks = CREEKS.map(([c, w]) => { const pts = smoothLine(c.map(([x, z]) => [I.x + x, I.z + z]), 4); let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const [x, z] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); } return { pts, w, x0: x0 - 17, x1: x1 + 17, z0: z0 - 17, z1: z1 + 17 }; });
  const _cs = [0, 0];
  /** Height a creek cuts the ground to at (x, z), or Infinity off every creek: shallower and narrower toward its head. */
  function creekCut(x, z) {
    let best = Infinity;
    for (const C of creeks) {
      if (x < C.x0 || x > C.x1 || z < C.z0 || z > C.z1) continue;
      const P = C.pts; let d = Infinity, at = 0;
      for (let i = 0; i < P.length - 1; i++) { const q = segDist(x, z, P[i][0], P[i][1], P[i + 1][0], P[i + 1][1], _cs); if (q < d) { d = q; at = (i + _cs[1]) / (P.length - 1); } }
      const w = C.w * mix(1, 0.4, at) * (1 + 0.15 * N(x * 0.05, z * 0.05)); if (d > w * 3.1) continue;
      const bed = mix(-1.9, -1.05, at), c = bed + 1.6 * sm(w * 0.7, w * 2.2, d) + 1.7 * sm(w * 1.5, w * 3.1, d);   // up to the top of the mud, so the bank slopes and is not a step
      if (c < best) best = c;
    }
    return best;
  }
  const boxes = chans.map((c) => { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const [x, z] of c) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); } return { x0: x0 - 40, x1: x1 + 40, z0: z0 - 40, z1: z1 + 40 }; });
  // the smoothed lines have many short segments: each segment's box (grown by FAR m) is checked before the distance
  const FAR = 40, segBox = chans.map((c) => { const b = new Float32Array((c.length - 1) * 4); for (let i = 0; i < c.length - 1; i++) { b[i * 4] = Math.min(c[i][0], c[i + 1][0]) - FAR; b[i * 4 + 1] = Math.max(c[i][0], c[i + 1][0]) + FAR; b[i * 4 + 2] = Math.min(c[i][1], c[i + 1][1]) - FAR; b[i * 4 + 3] = Math.max(c[i][1], c[i + 1][1]) + FAR; } return b; });
  const _cd = [0, 0];
  function chanDist(x, z) {   // (1e9 or a distance over FAR m when no channel is that close)
    let d = 1e9;
    for (let i = 0; i < chans.length; i++) {
      const b = boxes[i]; if (x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1) continue;
      const P = chans[i], B = segBox[i];
      for (let k = 0; k < P.length - 1; k++) { const o = k * 4; if (x < B[o] || x > B[o + 1] || z < B[o + 2] || z > B[o + 3]) continue; const q = segDist(x, z, P[k][0], P[k][1], P[k + 1][0], P[k + 1][1], _cd); if (q < d) d = q; }
    }
    return d;
  }
  // canals: smoothed world polylines with their bounding boxes and running lengths
  const canals = CANALS.map((C) => {
    const pts = smoothLine(C.pts.map(([x, z]) => [I.x + x, I.z + z]), 4), cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const [x, z] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    const m = Math.max(12, C.half * 1.4 + 2);
    return { ...C, pts, cum, len: cum[cum.length - 1], x0: x0 - m, x1: x1 + m, z0: z0 - m, z1: z1 + m };
  });
  const pools = POOLS.map((P) => ({ ...P, x: I.x + P.x, z: I.z + P.z }));
  const near = { d: 0, c: -1, s: 0 };
  /** Distance to the nearest canal centre line (1e9 when none is within 12 m); near.c = canal index, near.s = metres along it. */
  function canalDist(x, z) {
    near.d = 1e9; near.c = -1;
    for (let c = 0; c < canals.length; c++) {
      const C = canals[c]; if (x < C.x0 || x > C.x1 || z < C.z0 || z > C.z1) continue;
      const P = C.pts;
      for (let i = 0; i < P.length - 1; i++) {
        const ax = P[i][0], az = P[i][1], dx = P[i + 1][0] - ax, dz = P[i + 1][1] - az, L2 = dx * dx + dz * dz;
        const u = L2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2)) : 0, ex = ax + dx * u - x, ez = az + dz * u - z, d = ex * ex + ez * ez;
        if (d < near.d) { near.d = d; near.c = c; near.s = C.cum[i] + u * Math.sqrt(L2); }
      }
    }
    if (near.c >= 0) near.d = Math.sqrt(near.d);
    return near.d;
  }
  /** Metres beyond the line of the stands: < 0 between the banks of the nearest canal, 1e9 where no canal is near. */
  function canalGap(x, z) { const d = canalDist(x, z); return near.c < 0 ? 1e9 : d - canals[near.c].half; }
  function poolDist(x, z) { // signed: < 0 inside the nearest pool
    let d = 1e9;
    for (const P of pools) { const q = Math.hypot(x - P.x, z - P.z) - P.r * (1 + 0.08 * N(x * 0.08, z * 0.08)); if (q < d) d = q; }
    return d;
  }
  const keeps = BANK_KEEP.map((k) => ({ x: I.x + k.x, z: I.z + k.z, r: k.r })), meets = MEETS.map(([x, z, w, r]) => [I.x + x, I.z + z, w, r]);
  /** How far (m) the bank of a sailing channel is worn back at (x, z): coves and slack bends of every size, points worn round where two
      waters meet, nothing at a kept place. It only ever widens the water, so every channel keeps its fairway. */
  function wornBack(x, z) {
    const n = N(x * 0.031 + 9, z * 0.031 - 2) + 0.35 * N(x * 0.09 - 3, z * 0.09 + 6); let w = 8.5 * sm(-0.05, 0.75, n);
    for (const [mx, mz, m, r] of meets) { const d = Math.hypot(x - mx, z - mz); if (d < r) w = Math.max(w, m * (1 - sm(r * 0.35, r, d))); }
    return w > 0 ? w * keepWeight(keeps, x, z, 16) : 0;
  }
  function land(x, z, d) { // > 0 on an islet
    return 0.75 * fbm(x * 0.0085 + 2, z * 0.0085 - 5, 3) + 0.55 * (1 - d / 250) - 0.12 + 0.12 * N(x * 0.05, z * 0.05);
  }
  function height(x, z) {
    const dx = x - I.x, dz = z - I.z, d2 = dx * dx + dz * dz; if (d2 > R * R) return null;
    const d = Math.sqrt(d2), L = land(x, z, d);
    let h = L > 0 ? -0.7 + 2.1 * sm(0, 0.3, L) + 0.15 * N(x * 0.15, z * 0.15) : mix(-1.1, -2.6, sm(0, 0.2, -L)) + 0.3 * N(x * 0.03, z * 0.03);
    h = mix(h, -3.2, sm(250, 420, d));                                   // flats deepen away from the islets
    const cd = chanDist(x, z);
    if (cd < 34) { const k = CHAN_W(d), w = 1 - sm((7 + 3 * N(x * 0.02, z * 0.02)) * k, 15 * k, cd > 5 ? Math.max(5, cd - wornBack(x, z)) : cd); h = mix(h, Math.min(h, -2.4 + 0.3 * N(x * 0.1, z * 0.1)), w); }
    if (h > -1.9) { const c = creekCut(x, z); if (c < h) h = c; }
    const kd = canalDist(x, z);
    if (kd < 14) {   // the water between the banks: wider and deeper on the broad canals (their half and depth)
      const Cn = canals[near.c], f = Cn.half / 6.4;
      if (kd < 9 * f) { const w = 1 - sm(3.4 * f, 8.5 * f, kd); h = mix(h, Math.min(h, -Cn.depth + 0.12 * N(x * 0.13, z * 0.13)), w); }
    }
    const pd = poolDist(x, z);
    if (pd < 7) { const w = 1 - sm(-1, 6, pd); h = mix(h, Math.min(h, -2.6 + 0.25 * N(x * 0.09, z * 0.09)), w); }
    return edgeBlend(h, d, I.r, -8);
  }
  const paint = makeGroundPainter({ sand: '#8a7a5a', sandHi: '#9c8c66', wet: '#5e5240', shallow: '#7d7552', reef: '#6f7048', deep: '#5c6450',
    grass: '#566a3a', grassDark: '#3c4d2c', grassLight: '#6f7c46', soil: '#5c4e3a', dry: '#6f7444', wrack: '#4a4234',
    beach: 6, beachMax: 1.2, highWater: 0.32, rockSlope: 0.5, grassVar: 1.4 });   // mud banks: the green starts just above the water
  // Under the canopy (islands review I-17): no lawn. Dark wet mud and leaf litter between the roots, a dull olive of sedge and
  // seedlings over it in places, and green only on the few dry hummocks (the higher ground, where the noise lifts it).
  const farm = landPaint(LAND);   // the clearings and their paths (land-tangle.js)
  const sg = S.C('#5d7a46'), mud = S.C('#5a4a36'), mudDark = S.C('#3f362a'), olive = S.C('#4d5233'), moss = S.C('#5f7a3c'), litter = S.C('#7a5a38');
  function color(x, z, h, ny, out) {
    paint(x, z, h, ny, out);
    if (h < -0.4 && h > -4) out.lerp(sg, sm(0.0, 0.5, N(x * 0.04 + 3, z * 0.04)) * 0.6);   // seagrass patches on the flats
    else if (h > -0.05 && h < 3.2) {
      const n1 = N(x * 0.025 - 4, z * 0.025 + 1) + 0.3 * N(x * 0.11, z * 0.11), dry = sm(1.4, 2.8, h + 0.9 * n1);   // a hummock: high and dry
      const m = (0.6 + 0.4 * sm(-0.3, 0.4, n1)) * (1 - dry) * sm(-0.05, 0.25, h);
      out.lerp(mud, m * 0.9).lerp(mudDark, m * 0.45 * sm(0.4, -0.3, N(x * 0.19 + 7, z * 0.19 - 3)));   // wet mud, darker in the hollows
      out.lerp(olive, (1 - dry) * 0.35 * sm(0.1, 0.6, N(x * 0.06 + 11, z * 0.06 + 5)) * sm(0.4, 1.0, h));   // sedge and seedlings over it in places
    }
    if (h > 0.6 && h < 5) {   // low green in drifts on the higher mud, and the fallen leaves of the trees
      const d1 = N(x * 0.09 - 5, z * 0.09 + 13) + 0.45 * N(x * 0.31 + 2, z * 0.31), d2 = N(x * 0.12 + 21, z * 0.12 - 9) + 0.5 * N(x * 0.5, z * 0.5 + 6), k = sm(0.6, 1.1, h), gr = sm(0.0, 0.45, d1) * sm(0.8, 1.4, h);
      out.lerp(moss, k * 0.65 * gr); out.lerp(litter, k * 0.4 * sm(0.2, 0.6, d2) * (1 - gr));
    }
    return farm(x, z, h, ny, out);
  }
  return { height, color, chanDist, chans, canals, canalDist, canalGap, canalNear: near, pools, poolDist, creekCut };
}

// The red-footed booby's hide (nestclimb.js NESTS.sites 'redfoot'): the trees between the hide and the nest, and round the foot of its path, are
// taken out once the forest stands (world metres), or the hide looks into leaves
CLEARINGS.push({ ax: 2368.5, az: 2584, bx: 2391, bz: 2597, r: 4.5 }, { ax: 2368.5, az: 2584, bx: 2372.5, bz: 2580, r: 4 });
// The Still Pool spur has no width to spare (the sloop needs 6 m): a fringe tree dealt a step inside its banks is taken out too
CLEARINGS.push({ ax: 2171, az: 2406, bx: 2178, bz: 2420, r: 4.6 });
// The boatyard by the Root landing (shoreyards-look.js YARD_SITES): no prop roots over the hull, the shed or the saw horses
CLEARINGS.push({ ax: 2280, az: 2397, bx: 2282, bz: 2395, r: 13 });
/** In one of the forest's clearings (the hide's, cliffdive.js's Root Bridge), grown by r m. */
const inClearing = (x, z, r = 0) => CLEARINGS.some((c) => segDist(x, z, c.ax, c.az, c.bx, c.bz, _cl) < c.r + r), _cl = [0, 0];

/** Where no mangrove stands though the mud would carry one: the people's clearings and their paths (land-tangle.js), and here and there a
    stretch of bare bank or an open glade (never near the Still Pool), so the canopy breaks and the edge of an islet is not one even hedge. The canals keep their walls.
    The forest draws every stand from one run of random numbers, so any change here, to a creek or to the clearings re-deals the fringe round the
    canal mouths: run tests/row/canals-node.mjs after it and tests/row/fit.mjs after it (the pinches: Heron 12.4, Eel 7.8, Firefly 9.0, Still Pool 8.4, Grandmother 6.7). */
function openMud(shp) {
  const still = shp.pools.find((p) => p.id === 'still-pool');
  const paths = LAND.paths.filter((p) => !p.threads).map((p) => { const xs = p.pts.map((q) => q[0]), zs = p.pts.map((q) => q[1]); return { pts: p.pts, x0: Math.min(...xs) - 4, x1: Math.max(...xs) + 4, z0: Math.min(...zs) - 4, z1: Math.max(...zs) + 4 }; }), _o = [0, 0];
  return (x, z) => {
    if (shp.canalGap(x, z) < 6) return false;   // (these are planted first: the canals' clear water was measured against them)
    if (inLand(LAND, x, z, 3)) return true;
    for (const P of paths) if (x > P.x0 && x < P.x1 && z > P.z0 && z < P.z1) for (let i = 0; i + 1 < P.pts.length; i++) if (segDist(x, z, P.pts[i][0], P.pts[i][1], P.pts[i + 1][0], P.pts[i + 1][1], _o) < 3) return true;
    if (N(x * 0.037 + 21, z * 0.037 - 8) + 0.4 * N(x * 0.1, z * 0.1 + 4) < 0.46) return false;
    return shp.canalGap(x, z) > 9 && shp.poolDist(x, z) > 18 && Math.hypot(x - still.x, z - still.z) > 80;   // (no gap in the trees gives the Still Pool away)
  };
}

export function* build(I, ctx) {
  const shp = shape(I), H = shp.height;
  const K = yield* S.beginIsland(I, shp, ctx, { extent: 360, cell: 2 });
  const { sc, rng, obstacles } = K;
  // the mangrove forest (mangroves.js, agent U): fringe, canal banks and green tunnels, pool rims, interior canopy, prop
  // roots, snorkel roots, fiddler crabs, nursery fish, the Grandmother Tree and the Still Pool
  // (the forest asks chanDist how near the open water is before it plants: open mud answers as open water)
  const bare = openMud(shp), forest = yield* dressForest(K, { ...shp, chanDist: (x, z) => (bare(x, z) ? 0 : shp.chanDist(x, z)) });
  // the trees taken out of the clearings left their trunks' colliders standing; nothing else is on the island yet, so all there go. Nor may flora.js plant there
  for (let i = obstacles.length - 1; i >= 0; i--) if (inClearing(obstacles[i].x, obstacles[i].z)) obstacles.splice(i, 1);
  K.floraClear = inClearing;
  yield 'mangroves';
  yield* S.dressShore(sc, K.lines, { rng, H, obstacles, anchors: K.anchors, rocks: 0.15, rockBias: -0.5, wrack: 0.15, pools: 0, grass: 'reeds', grassH: 0.4, grassK: 0.2,
    rockCols: ['#6f6656', '#5e584c'], shellCols: ['#e8dcc8', '#cfc0a8'], skip: (x, z) => shp.chanDist(x, z) < 9 || shp.canalGap(x, z) < -0.4, seed: 4 });
  yield 'shore';
  // islet interiors: a few tall trees, ferns, reeds, shrubs on the mud; reeds in the shallows
  const box = { x0: I.x - 340, x1: I.x + 340, z0: I.z - 340, z1: I.z + 340 }, trees = [];
  yield* S.scatterLand(sc, rng, box, 46, 12000, H, (x, z, h) => {   // palms on the highest mud, in small groves (scatterLand clumps them), young and old
    if (h < 0.9 || !forest.free(x, z, 3) || inClearing(x, z, 1)) return null;
    const key = 'palm' + ((rng() * 4) | 0), s = palmSize(rng, key);
    trees.push({ x, z, y: h, s }); obstacles.push({ x, z, r: 0.5 });
    return { key, ry: rng() * TAU, s, dy: -0.6 };
  });
  yield* S.scatterLand(sc, rng, box, 650, 14000, H, (x, z, h) => {
    if (h < 0.15) return null; const r = rng();
    return { key: r < 0.5 ? 'fern' : r < 0.58 ? 'reeds' : r < 0.85 ? 'shrubA' : 'grass', ry: rng() * TAU, s: 0.7 + rng() * 0.7 };
  });
  yield* S.scatterLand(sc, rng, box, 160, 9000, H, (x, z, h) => (h > -0.2 || h < -0.9 || shp.chanDist(x, z) < 9 ? null : { key: 'reeds', ry: rng() * TAU, s: 0.8 + rng() * 0.6, dy: -0.1 }));
  yield 'veg';
  const up = S.birds(K.group, 7, { x: I.x + 40, z: I.z - 30, y: 18, r: 60, spread: 6 }, rng);
  K.updaters.push(up);
  K.anchors.channels = shp.chans.map((c) => c.map(([x, z]) => ({ x, z })));
  K.landmarks.push({ name: 'Tangle Isles channels', x: I.x + 10, y: 0, z: I.z + 15 });
  yield* tangleCamps(K, shp);
  yield* dropOverCuts(K);          // islands/landform.js: nothing left standing in the air over a cliff-dive pool or a carve
  return yield* S.finishIsland(K, null);
}

/** Far version: low dark-green mangrove mounds along the islet edges (the tiles draw the mud). */
export function buildFar(I, ctx) {
  const shp = shape(I);
  // the far forest: a mass of crowns to every few near stands, where they stand and as tall (islands-extra/far-stands.js), so the wood's top line holds
  return addFarLand(S.runToEnd(S.farIsland(I, shp, { lines: [], fur: false, extra: [farStands(I, shp.height)] })), I, shp.height, LAND);
}
