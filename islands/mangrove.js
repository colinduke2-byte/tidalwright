// Tangle Isles: low muddy islets (never more than about a metre and a half above the sea) laced with mangrove channels
// two to three metres deep that a boat can thread, ringed by mangroves standing on their prop roots, reeds and ferns on
// the mud, seagrass flats outside (the zone's seagrass and murky water come from zones.js).
import { TAU, N, fbm, sm, mix, polyDist, edgeBlend } from './common.js';
import * as S from '../shore.js';

// channels in local metres (x east, z south of the centre): two crossings and a loop, all at least 2.2 m deep
const CHANNELS = [
  [[-330, -40], [-220, -10], [-140, -40], [-60, -20], [10, 15], [90, 0], [170, 35], [250, 20], [340, 50]],
  [[-30, -330], [-10, -230], [-45, -140], [-20, -60], [10, 15], [-5, 100], [30, 180], [10, 260], [40, 340]],
  [[-140, -40], [-150, 60], [-90, 130], [-5, 100]],
  [[90, 0], [120, -90], [60, -170], [-45, -140]],
];

export function shape(I) {
  const R = I.r * 1.6, chans = CHANNELS.map((c) => c.map(([x, z]) => [I.x + x, I.z + z]));
  const boxes = chans.map((c) => { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const [x, z] of c) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); } return { x0: x0 - 30, x1: x1 + 30, z0: z0 - 30, z1: z1 + 30 }; });
  function chanDist(x, z) {
    let d = 1e9;
    for (let i = 0; i < chans.length; i++) { const b = boxes[i]; if (x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1) continue; const q = polyDist(x, z, chans[i]); if (q < d) d = q; }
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
    return edgeBlend(h, d, I.r, -8);
  }
  const paint = S.makePainter({ sand: '#8a7a5a', sandHi: '#9c8c66', wet: '#5e5240', shallow: '#7d7552', reef: '#6f7048', deep: '#5c6450', mud: '#6b5c44',
    grass: '#5f8a48', grassDark: '#3f6b3a', grassLight: '#86a85a', sandTop: 0.3, wetTop: 0.3, rockSlope: 0.5, grassVar: 1.4 });
  const sg = S.C('#5d7a46');
  function color(x, z, h, ny, out) {
    paint(x, z, h, ny, out);
    if (h < -0.4 && h > -4) out.lerp(sg, sm(0.0, 0.5, N(x * 0.04 + 3, z * 0.04)) * 0.6);   // seagrass patches on the flats
    return out;
  }
  return { height, color, chanDist, chans };
}

export function* build(I, ctx) {
  const shp = shape(I), H = shp.height;
  const K = yield* S.beginIsland(I, shp, ctx, { extent: 360, cell: 2 });
  const { sc, rng, obstacles } = K;
  // mangroves: a thick fringe along every islet edge (on their roots in the shallows), never in a channel
  const pts = S.coastPoints(K.lines, H, 7.5, 4), mang = [];
  for (let i = 0; i < pts.length; i += 4) {
    if (K.pace.due()) { yield; K.pace.resume(); }
    const x = pts[i], z = pts[i + 1], nx = pts[i + 2], nz = pts[i + 3];
    for (let k = 0; k < 2; k++) {
      if (k && rng() < 0.8) continue;
      const off = -1.5 + rng() * 5 + k * 3, px = x + nx * off + (rng() - 0.5) * 2 * nz, pz = z + nz * off - (rng() - 0.5) * 2 * nx, h = H(px, pz);
      if (h < -0.7 || h > 1.2 || shp.chanDist(px, pz) < 11 || mang.some((m) => Math.abs(m.x - px) < 4.5 && Math.abs(m.z - pz) < 4.5)) continue;
      mang.push({ x: px, z: pz, y: h, s: 1 });
      sc.add('mangrove', px, Math.max(h, -0.6) - 0.9, pz, { ry: rng() * TAU, s: 0.8 + rng() * 0.55, c: S.C(rng() < 0.5 ? '#ffffff' : '#e8f0d8') });
      if (h > -0.6) obstacles.push({ x: px, z: pz, r: 0.6 });
    }
  }
  yield 'mangroves';
  yield* S.dressShore(sc, K.lines, { rng, H, obstacles, anchors: K.anchors, rocks: 0.15, rockBias: -0.5, wrack: 0.15, pools: 0, grass: 'reeds', grassH: 0.4, grassK: 0.2,
    rockCols: ['#6f6656', '#5e584c'], shellCols: ['#e8dcc8', '#cfc0a8'], skip: (x, z) => shp.chanDist(x, z) < 9, seed: 4 });
  yield 'shore';
  // islet interiors: a few tall trees, ferns, reeds, shrubs on the mud; reeds in the shallows
  const box = { x0: I.x - 340, x1: I.x + 340, z0: I.z - 340, z1: I.z + 340 }, trees = [];
  yield* S.scatterLand(sc, rng, box, 80, 9000, H, (x, z, h) => {
    if (h < 0.5 || mang.some((m) => Math.abs(m.x - x) < 3 && Math.abs(m.z - z) < 3)) return null;
    trees.push({ x, z, y: h, s: 1.3 }); obstacles.push({ x, z, r: 0.5 });
    return { key: rng() < 0.4 ? 'mangrove' : 'palm' + ((rng() * 4) | 0), ry: rng() * TAU, s: 1.0 + rng() * 0.6, dy: -0.6 };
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
  const pts = S.coastPoints(lines, shp.height, 24, 20), trees = [];
  for (let i = 0; i < pts.length; i += 4) trees.push({ x: pts[i] + pts[i + 2] * 2, z: pts[i + 1] + pts[i + 3] * 2, y: -0.5, s: 1.3 });
  return S.runToEnd(S.farIsland(I, shp, { lines: [], extra: [S.farProps(trees, 'tree')] }));
}
