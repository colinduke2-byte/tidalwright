// Tangle Isles: low muddy islets (never more than about a metre and a half above the sea) laced with mangrove channels
// two to three metres deep that a boat can thread, ringed by mangroves standing on their prop roots, reeds and ferns on
// the mud, seagrass flats outside (the zone's seagrass and murky water come from zones.js).
import { TAU, N, fbm, sm, mix, polyDist, edgeBlend } from './common.js';
import * as S from '../shore.js';
import { makeGroundPainter } from '../ground-paint.js';
import { dressForest } from '../mangroves.js';
import { palmSize } from '../veg-kit.js';

// channels in local metres (x east, z south of the centre): two crossings and a loop, all at least 2.2 m deep
const CHANNELS = [
  [[-330, -40], [-220, -10], [-140, -40], [-60, -20], [10, 15], [90, 0], [170, 35], [250, 20], [340, 50]],
  [[-30, -330], [-10, -230], [-45, -140], [-20, -60], [10, 15], [-5, 100], [30, 180], [10, 260], [40, 340]],
  [[-140, -40], [-150, 60], [-90, 130], [-5, 100]],
  [[90, 0], [120, -90], [60, -170], [-45, -140]],
];
// Mangrove canals (agent U): narrow winding water lanes through the big islets, lined with prop roots, roofed by canopy in
// the tunnels (tun: [from, to] as fractions of the canal's length). Too tight to sail (the branches snag the sails); you row
// them. Local metres like CHANNELS.
//   half     the stands' distance from the centre line (m). It sets how wide the canal is: the clear water between the root zones at the
//            tightest place (the canal's pinch, measured when the forest is built, mangroves.js canalPinch) is less than 2 * half (the bends and the
//            root fringe eat into it, by different amounts per canal), so it is measured, not computed. Measured: Heron Run 12.1 m, Firefly Reach 9.3, Eel Cut 7.8, the Grandmother spur 8.0, the Still Pool spur 6.5
//            A boat needs a pinch of at least BOATS[i].room (mangroves.js: 6.0 m sloop, 7.2 cutter, 8.4 schooner, 10.4 three-masted schooner)
//            or she is stopped at the mouth with a message that says so (tests/row/canals-node.mjs, tests/row/fit.mjs)
//   parent, mouth   a spur starts on the middle of another canal (parent); the narrow-canal rule shuts it only from mouth metres in
//            (3.5 on the others), beyond the water of the canal it leaves, so a big boat passing the junction is not stopped
//   depth    water depth on the centre line (m): the deeper hulls need more (trader draught 2.05)
export const CANALS = [
  { id: 'heron', name: 'Heron Run', half: 9.2, depth: 2.7, tun: [[0.18, 0.46], [0.6, 0.84]],
    pts: [[-282, -104], [-250, -96], [-222, -118], [-192, -112], [-164, -90], [-132, -100], [-104, -124], [-76, -110], [-50, -97], [-34, -96]] },
  { id: 'eel', name: 'Eel Cut', half: 5.4, depth: 1.95, tun: [[0.22, 0.7]],
    pts: [[-152, 42], [-122, 44], [-96, 30], [-68, 48], [-42, 38], [-20, 54], [-4, 57]] },
  { id: 'lantern', name: 'Firefly Reach', half: 6.3, depth: 2.4, tun: [[0.12, 0.4], [0.55, 0.78]],
    pts: [[10, 60], [36, 70], [62, 60], [88, 76], [114, 64], [140, 82], [166, 72], [194, 84]] },
  // short spurs to the hidden pools
  { id: 'still', name: 'Still Pool spur', parent: 'Heron Run', mouth: 13, half: 4.9, depth: 1.95, tun: [[0, 1]], pts: [[-132, -100], [-126, -88], [-121, -78]] },
  { id: 'grand', name: 'Grandmother spur', parent: 'Firefly Reach', mouth: 10, half: 4.86, depth: 1.95, tun: [[0, 1]], pts: [[62, 60], [70, 49], [76, 41]] },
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
  const R = I.r * 1.6, chans = CHANNELS.map((c) => c.map(([x, z]) => [I.x + x, I.z + z]));
  const boxes = chans.map((c) => { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const [x, z] of c) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); } return { x0: x0 - 30, x1: x1 + 30, z0: z0 - 30, z1: z1 + 30 }; });
  function chanDist(x, z) {
    let d = 1e9;
    for (let i = 0; i < chans.length; i++) { const b = boxes[i]; if (x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1) continue; const q = polyDist(x, z, chans[i]); if (q < d) d = q; }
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
  function land(x, z, d) { // > 0 on an islet
    return 0.75 * fbm(x * 0.0085 + 2, z * 0.0085 - 5, 3) + 0.55 * (1 - d / 250) - 0.12 + 0.12 * N(x * 0.05, z * 0.05);
  }
  function height(x, z) {
    const dx = x - I.x, dz = z - I.z, d2 = dx * dx + dz * dz; if (d2 > R * R) return null;
    const d = Math.sqrt(d2), L = land(x, z, d);
    let h = L > 0 ? -0.7 + 2.1 * sm(0, 0.3, L) + 0.15 * N(x * 0.15, z * 0.15) : mix(-1.1, -2.6, sm(0, 0.2, -L)) + 0.3 * N(x * 0.03, z * 0.03);
    h = mix(h, -3.2, sm(250, 420, d));                                   // flats deepen away from the islets
    const cd = chanDist(x, z);
    if (cd < 24) { const w = 1 - sm(7 + 3 * N(x * 0.02, z * 0.02), 15, cd); h = mix(h, Math.min(h, -2.4 + 0.3 * N(x * 0.1, z * 0.1)), w); }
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
    grass: '#5f8a48', grassDark: '#3f6b3a', grassLight: '#86a85a', soil: '#6b5c44', dry: '#7a8a4a', wrack: '#4a4234',
    beach: 6, beachMax: 1.2, highWater: 0.32, rockSlope: 0.5, grassVar: 1.4 });   // mud banks: the green starts just above the water
  const sg = S.C('#5d7a46'), mud = S.C('#6b5c44');
  function color(x, z, h, ny, out) {
    paint(x, z, h, ny, out);
    if (h < -0.4 && h > -4) out.lerp(sg, sm(0.0, 0.5, N(x * 0.04 + 3, z * 0.04)) * 0.6);   // seagrass patches on the flats
    else if (h > -0.05 && h < 1.6) out.lerp(mud, sm(0.05, 0.45, N(x * 0.025 - 4, z * 0.025 + 1) + 0.3 * N(x * 0.11, z * 0.11)) * sm(1.6, 0.5, h) * 0.75);   // bare mud between the trees on the low ground
    return out;
  }
  return { height, color, chanDist, chans, canals, canalDist, canalGap, canalNear: near, pools, poolDist };
}

export function* build(I, ctx) {
  const shp = shape(I), H = shp.height;
  const K = yield* S.beginIsland(I, shp, ctx, { extent: 360, cell: 2 });
  const { sc, rng, obstacles } = K;
  // the mangrove forest (mangroves.js, agent U): fringe, canal banks and green tunnels, pool rims, interior canopy, prop
  // roots, snorkel roots, fiddler crabs, nursery fish, the Grandmother Tree and the Still Pool
  const forest = yield* dressForest(K, shp);
  yield 'mangroves';
  yield* S.dressShore(sc, K.lines, { rng, H, obstacles, anchors: K.anchors, rocks: 0.15, rockBias: -0.5, wrack: 0.15, pools: 0, grass: 'reeds', grassH: 0.4, grassK: 0.2,
    rockCols: ['#6f6656', '#5e584c'], shellCols: ['#e8dcc8', '#cfc0a8'], skip: (x, z) => shp.chanDist(x, z) < 9 || shp.canalGap(x, z) < -0.4, seed: 4 });
  yield 'shore';
  // islet interiors: a few tall trees, ferns, reeds, shrubs on the mud; reeds in the shallows
  const box = { x0: I.x - 340, x1: I.x + 340, z0: I.z - 340, z1: I.z + 340 }, trees = [];
  yield* S.scatterLand(sc, rng, box, 46, 12000, H, (x, z, h) => {   // palms on the highest mud, in small groves (scatterLand clumps them), young and old
    if (h < 0.9 || !forest.free(x, z, 3)) return null;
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
  return yield* S.finishIsland(K, null);
}

/** Far version: low dark-green mangrove mounds along the islet edges (the tiles draw the mud). */
export function buildFar(I, ctx) {
  const shp = shape(I), { lines } = S.runToEnd(S.traceLines(shp.height, I, 360, 10));
  // the far fringe: S.farFur (shore.js) puts low dark mangrove crowns in groves along the islets, thickest at the rim
  return S.runToEnd(S.farIsland(I, shp, { lines: [], furLines: lines, fur: { kind: 'mangrove', count: 650, rim: 0.9 } }));
}
