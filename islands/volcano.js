// Emberpeak: a tall volcanic cone (about 150 m) with a steaming crater, lava-flow ridges down its flanks, jungle on the
// lower slopes, black-sand beaches in two coves, a lava-rock coast elsewhere with sea arches, a steaming vent by the
// shore, and a steep drop to deep water all round.
import * as THREE from 'three';
import { TAU, N, fbm, sm, mix, angDiff, ridged, profile, edgeBlend, waterline } from './common.js';
import * as S from '../shore.js';
import { emberShape, emberBuild } from '../islands-extra/emberpeak.js';   // Phase 4 (agent T): trail, crater lake, hot springs

const sea = profile([[0, -0.8], [5, -4], [22, -16], [70, -42], [180, -85], [330, -130]]);
const PEAK = 152, CRATER = 46;

function plan(I) {
  const thH = Math.atan2(-I.x, -I.z);
  const coves = [{ th: thH - 0.15, w: 0.26, d: 55 }, { th: thH + 2.55, w: 0.2, d: 42 }];
  const coast = (c, s, th) => {
    let R = 258 + 34 * N(c * 1.1 + 3, s * 1.1 - 6) + 12 * N(c * 3.3 + 1, s * 3.3 + 2);
    for (const v of coves) { const a = angDiff(th, v.th); R -= v.d * Math.exp(-(a * a) / (2 * v.w * v.w)); }
    return R;
  };
  const arches = [thH + 0.9, thH - 1.4].map((th) => ({ th }));
  return { thH, coves, coast, arches };
}

export function shape(I) {
  const P = plan(I), R = I.r * 1.6, _g = {};
  function geo(x, z) {
    const u = x - I.x, v = z - I.z, d = Math.hypot(u, v) + 1e-6, th = Math.atan2(u, v);
    let beach = 0; for (const c of P.coves) { const a = angDiff(th, c.th); beach = Math.max(beach, Math.exp(-(a * a) / (2 * (c.w * 0.8) ** 2))); }
    _g.d = d; _g.th = th; _g.cr = P.coast(v / d, u / d, th); _g.beach = sm(0.3, 0.8, beach); _g.c = v / d; _g.s = u / d; return _g;
  }
  function cone(x, z, g) { // the volcano itself as a function of distance from the centre
    const d = g.d, f = Math.max(0, 1 - d / (g.cr * 1.08));
    let h = PEAK * Math.pow(f, 1.45);
    h -= 30 * sm(CRATER + 4, CRATER - 22, d);                         // crater bowl
    h += 7 * Math.exp(-(((d - CRATER) / 9) ** 2));                     // rim lip
    const rib = ridged(g.c * 3.2 + d * 0.004, g.s * 3.2 - d * 0.004);  // lava-flow ridges and gullies down the flanks
    h += (rib * 14 - 5) * sm(CRATER, 110, d) * sm(g.cr, g.cr * 0.5, d);
    return h + 3 * fbm(x * 0.02, z * 0.02, 2) * sm(20, 120, d);
  }
  function height(x, z) {
    const dx = x - I.x, dz = z - I.z; if (dx * dx + dz * dz > R * R) return null;
    const g = geo(x, z), s = g.d - g.cr;
    let h;
    if (s < 0) {
      const t = -s, eh = 5 + 3.5 * N(g.c * 2.4 + 7, g.s * 2.4 - 1), edge = mix(Math.max(0.6, eh) * Math.pow(sm(0, 5, t), 0.7) + 0.04 * t + 1.2 * N(x * 0.08, z * 0.08) * sm(2, 6, t), 0.05 * t, Math.max(g.beach, sm(2.2, 0.8, eh) * 0.8));
      h = edge + cone(x, z, g) * sm(0, 40, t);
    } else {   // the floor meets the land at 0 (no lip at the waterline): gently in the black-sand coves, quickly under the lava rock
      h = mix(sea(s), mix(-0.4, -2.2, sm(0, 30, s)) + sea(Math.max(0, s - 25)), g.beach * sm(60, 0, s)) + 0.8 * N(x * 0.05, z * 0.05) * sm(4, 20, s);
      h = waterline(h, s, mix(4, 12, g.beach), mix(0.12, 0.07, g.beach));
    }
    return edgeBlend(h, g.d, I.r, -110);
  }
  const paint = S.makePainter({ sand: '#47423f', sandHi: '#57514c', wet: '#2b2928', shallow: '#4a4643', reef: '#5a5550', deep: '#3e4446',
    grass: '#4f8f45', grassDark: '#2f6a3a', grassLight: '#7ab05a', rock: '#4c4645', rockDark: '#3a3434', sandTop: 1.8, rockSlope: 0.72, wetTop: 0.4 });
  const ash = S.C('#857a72'), scoria = S.C('#8c5a48'), crater = S.C('#4a3d38'), sulphur = S.C('#d8c25a'), tc = new THREE.Color();
  function color(x, z, h, ny, out) {
    paint(x, z, h, ny, out);
    if (h > 40) { // above the jungle: ash, red scoria near the top, dark crater
      const n = N(x * 0.02 + 3, z * 0.02), up = sm(40 + 25 * n, 75 + 20 * n, h);
      tc.copy(ash).lerp(scoria, sm(95, 140, h + 15 * n)); out.lerp(tc, up);
      const g = geo(x, z); if (g.d < CRATER) out.lerp(crater, sm(CRATER, CRATER - 10, g.d)).lerp(sulphur, sm(0.55, 0.8, N(x * 0.12, z * 0.12)) * 0.5 * sm(CRATER - 6, CRATER - 20, g.d));
    }
    return out;
  }
  return emberShape(I, { height, color, plan: P, geo });
}

function arch(b, rng, x, z, th, H) { // a lava-rock sea arch standing in the shallows, parallel to the coast
  const tx = Math.cos(th), tz = -Math.sin(th), span = 11, rise = 8, col = S.C('#3f3a3a'), colL = S.C('#5d5552'), tc = new THREE.Color();
  for (let i = 0; i <= 12; i++) {
    const f = i / 12, a = f * Math.PI, px = x + tx * (f - 0.5) * span * 1.3, pz = z + tz * (f - 0.5) * span * 1.3, y = Math.sin(a) * rise - 2;
    const r = 2.0 + 0.9 * (1 - Math.sin(a)) + rng() * 0.4;
    const geo = S.blobGeo(1, 0.3, i * 2.1 + x * 0.01);
    b.add(geo, S.mat(px, y, pz, rng(), rng() * TAU, rng(), r, r * 0.9, r), (v) => tc.copy(col).lerp(colL, (v.y + 2) / (rise + 4)), { jitter: 0.12 });
    geo.dispose();
  }
  return [{ x: x - tx * span * 0.65, z: z - tz * span * 0.65, r: 3 }, { x: x + tx * span * 0.65, z: z + tz * span * 0.65, r: 3 }];
}

export function* build(I, ctx) {
  const shp = shape(I), H = shp.height, P = shp.plan;
  const K = yield* S.beginIsland(I, shp, ctx, { extent: 330, cell: 2.5 });
  const { sc, rng, obstacles } = K;
  // sea arches off the lava coast
  for (const a of P.arches) {
    const c = Math.cos(a.th), s = Math.sin(a.th), R = P.coast(c, s, a.th) + 12, x = I.x + s * R, z = I.z + c * R;
    obstacles.push(...arch(K.builder, rng, x, z, a.th, H));
    K.landmarks.push({ name: 'Lava arch', x, y: 6, z });
  }
  yield 'arches';
  const cl = (yield* S.traceLines(H, I, 330, 2.5, K.pace, 0.8)).lines;
  const cliffs = yield* S.cliffMesh(cl, H, { pace: K.pace, minTop: 3.5, maxTop: 11, maxRun: 12, ds: 2.8, rows: 6, jag: 1.4, seed: 3, bands: ['#3f3a3a', '#4a4442', '#353131', '#565050'], lip: '#3d6a38', foot: '#2a2727',
    skip: (x, z) => shp.geo(x, z).beach > 0.3 });
  if (cliffs) K.group.add(cliffs);
  yield 'cliffs';
  const sw = yield* S.swashMesh(K.lines, H, { pace: K.pace }); if (sw) K.group.add(sw);
  yield* S.dressShore(sc, K.lines, { rng, H, obstacles, anchors: K.anchors, rocks: 1.2, rockBias: 0.4, rockSize: 1.2, wrack: 0.5, pools: 0.8, coconuts: true,
    rockCols: ['#3d3838', '#4a4444', '#332f2f', '#585150'], shellCols: ['#f0e6da', '#e8c9b0'], grass: 'fern', grassH: 2.2, grassK: 0.5, seed: 9 });
  yield 'shore';
  // jungle on the lower slopes: palms near the coves, dense shrubs and ferns, then thinning scrub and dead trees
  const box = { x0: I.x - 300, x1: I.x + 300, z0: I.z - 300, z1: I.z + 300 }, palms = [], trees = [];
  yield* S.scatterLand(sc, rng, box, 520, 14000, H, (x, z, h) => {
    if (h < 1.6 || h > 55) return null; const sl = S.slopeAt(H, x, z); if (sl > 0.75) return null;
    const g = shp.geo(x, z), r = rng();
    if (h < 14 && (g.beach > 0.2 || r < 0.3)) { if (palms.some((p) => Math.abs(p.x - x) < 4 && Math.abs(p.z - z) < 4)) return null; palms.push({ x, z, y: h, s: 1 }); obstacles.push({ x, z, r: 0.45 }); return { key: 'palm' + ((rng() * 4) | 0), ry: rng() * TAU, s: 0.85 + rng() * 0.4, dy: -0.1 }; }
    trees.push({ x, z, y: h, s: 1.2 }); obstacles.push({ x, z, r: 0.9 });
    return { key: 'shrubA', ry: rng() * TAU, s: 1.6 + rng() * 1.4 };
  });
  yield 'trees';
  yield* S.scatterLand(sc, rng, box, 1300, 16000, H, (x, z, h) => {
    if (h < 2 || h > 60 || S.slopeAt(H, x, z) > 0.8) return null;
    const r = rng(); return { key: r < 0.45 ? 'fern' : r < 0.75 ? 'shrubB' : r < 0.9 ? 'grass' : 'flowers', ry: rng() * TAU, s: 0.8 + rng() * 0.8 };
  });
  yield* S.scatterLand(sc, rng, box, 90, 6000, H, (x, z, h) => (h < 55 || h > 110 || S.slopeAt(H, x, z) > 0.9 ? null : { key: rng() < 0.6 ? 'deadtree' : 'tussock', ry: rng() * TAU, s: 0.8 + rng() * 0.5 }));
  yield* S.scatterLand(sc, rng, box, 220, 8000, H, (x, z, h) => {
    if (h < 20) return null; const s = 0.6 + Math.pow(rng(), 2) * 2.6; if (h < 70 && s > 0.9) obstacles.push({ x, z, r: s * 0.9 });
    return { key: ['rockA', 'rockB', 'rockC'][(rng() * 3) | 0], ry: rng() * TAU, s, sy: 0.6 + rng() * 0.5, dy: -s * 0.3, c: S.C(rng() < 0.5 ? '#4a4444' : '#6a5048') };
  });
  yield 'scrub';
  // steam: the crater and a vent beside the second cove
  const crater = S.plume(I.x + 8, PEAK - 22, I.z - 6, { count: 46, rise: 60, spread: 26, size: 28, life: 14, opacity: 0.5, windX: 0.5, windZ: 0.25 });
  const c2 = P.coves[1], vR = P.coast(Math.cos(c2.th + 0.22), Math.sin(c2.th + 0.22), c2.th + 0.22) - 6;
  const vx = I.x + Math.sin(c2.th + 0.22) * vR, vz = I.z + Math.cos(c2.th + 0.22) * vR, vy = H(vx, vz);
  const vent = S.plume(vx, vy + 0.2, vz, { count: 26, rise: 12, spread: 4, size: 5, life: 5, opacity: 0.55 });
  for (let i = 0; i < 9; i++) { const a = rng() * TAU, d = 1 + rng() * 2.5; sc.add('rockB', vx + Math.sin(a) * d, H(vx + Math.sin(a) * d, vz + Math.cos(a) * d) - 0.2, vz + Math.cos(a) * d, { s: 0.4 + rng() * 0.5, ry: rng() * 6, c: S.C(i % 3 ? '#4a4444' : '#c9b04a') }); }
  obstacles.push({ x: vx, z: vz, r: 1.6 });
  K.group.add(crater.obj, vent.obj);
  K.updaters.push((dt, t) => { crater.update(dt, t); vent.update(dt, t); });
  K.disposers.push(() => { crater.dispose(); vent.dispose(); });
  K.landmarks.push({ name: 'Emberpeak crater', x: I.x, y: PEAK, z: I.z }, { name: 'Steam vent', x: vx, y: vy, z: vz },
    ...P.coves.map((c, i) => { const R = P.coast(Math.cos(c.th), Math.sin(c.th), c.th); return { name: i ? 'Black sand cove' : 'Ember beach', x: I.x + Math.sin(c.th) * R, y: 0.5, z: I.z + Math.cos(c.th) * R }; }));
  K.anchors.vent = { x: vx, y: vy, z: vz };
  yield* emberBuild(K);   // islands-extra/emberpeak.js
  return yield* S.finishIsland(K, null);
}

/** Far version: surf and a steam plume over the crater (the tiles draw the cone). */
export function buildFar(I, ctx) {
  const shp = shape(I), { lines } = S.runToEnd(S.traceLines(shp.height, I, 330, 10));
  const grp = S.runToEnd(S.farIsland(I, shp, { lines, surfDs: 16 }));
  const steam = S.plume(I.x + 8, PEAK - 20, I.z - 6, { count: 18, rise: 60, spread: 26, size: 34, life: 14, opacity: 0.45 });
  grp.add(steam.obj);
  grp.userData.update = (dt, t) => steam.update(dt, t);   // optional: animate if the world calls it
  return grp;
}
