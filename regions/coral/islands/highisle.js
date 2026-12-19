// Shearwater Isle (the far coral chain, regions/coral/; Phase 12 task 1.2): a small, worn high island. An old volcano's stump,
// rounded and cut by radial valleys, about 0.55 km across and 120 m high at r = 450. Sea cliffs on the windward side, where the
// seabird colony nests on the cliff top (anchors.colony); a beach and a fringing reef flat on the lee side; and a freshwater
// spring at the head of a lee valley (anchors.spring), a still pool on a small level terrace with reeds and ferns round it.
//
// The islands/ contract: shape(I), build(I, ctx) (a generator), buildFar(I, ctx). Global kits only (shore.js, islands/common.js,
// ground-paint.js): no home-bound module.
//
// The island record: { id, name, kind: 'highisle', x, z, r, seed, wind?, top?, spring?, colony?, floor? }. wind is the bearing the
// prevailing wind blows FROM (atlas CLIMATE.prevailingDir; default WIND in plan.js); top the summit height (default 0.26 r); spring
// and colony the bearings to them (plan.js highPlan); floor the sea floor the slopes level out on (default -70; layout.js gives
// the shelf, -34). The shape is null past 1.6 r.
import { TAU, N, fbm, sm, mix, ridged, profile, edgeBlend, angDiff } from '../../../islands/common.js';
import * as S from '../../../shore.js';
import { makeGroundPainter } from '../../../ground-paint.js';
import { highPlan } from './plan.js';

export { highPlan as plan } from './plan.js';

const slopeLee = profile([[0, -1.4], [10, -5], [40, -14], [100, -30], [220, -52]]);
const slopeWind = profile([[0, -1.4], [6, -9], [30, -24], [90, -42], [220, -62]]);

export function shape(I) {
  const PL = highPlan(I), Rmax = I.r * 1.6, { P, sd } = PL, floor = I.floor ?? -70, W = PL.W;
  const spr = Math.atan2(PL.spring.x - I.x, PL.spring.z - I.z), aS = W - 0.7, aH = aS + 2.6;
  const VS = { sx: Math.sin(aS), sz: Math.cos(aS), hx: Math.sin(aH) * 0.42, hz: Math.cos(aH) * 0.42, k: 1, valleys: [
    { a: spr, w: 0.32, k: 0.44 },              // the spring's valley, in the lee
    { a: W + Math.PI - 1.15, w: 0.26, k: 0.4 },
    { a: W + 1.3, w: 0.2, k: 0.42, hang: true },   // the hanging valley through the windward cliffs
    { a: W - 2.0, w: 0.12, k: 0.22 },
    { a: W + 2.45, w: 0.1, k: 0.2 },
  ] };
  const shelf = (h) => (h < floor + 6 ? floor + 6 * Math.exp((h - floor) / 6 - 1) : h);   // the slopes level out on the floor
  function raw(x, z) {
    const dx = x - I.x, dz = z - I.z, d = Math.hypot(dx, dz) + 1e-6, th = Math.atan2(dx, dz), Rc = PL.coastR(th), t = 1 - d / Rc, ww = PL.windward(th);
    if (t > 0) {
      // the worn cone: an S-shaped rise to a rounded top, cut by radial valleys that are deepest on the middle slopes
      // p14 (I-10): the summit stands off the middle toward the windward cliffs (aS), a lower shoulder across a saddle on the other
      // side, and five valleys of different size and depth (three big, two small) in place of six even ones
      const ux = dx / Rc, uz = dz / Rc, along = ux * VS.sx + uz * VS.sz;
      let body = P * VS.k * Math.pow(0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, t * 1.08)), 0.8) * (1 + 0.13 * along);
      const shx = ux - VS.hx, shz = uz - VS.hz;
      body += P * 0.16 * Math.exp(-(shx * shx + shz * shz) / 0.045) * sm(0.15, 0.45, t);   // the shoulder
      const thw = th + 0.35 * N(dx * 0.006 + sd, dz * 0.006 - 1);
      let vf = 0, hang = 0;
      for (const V of VS.valleys) { const e = angDiff(thw, V.a) / V.w, v = V.k * Math.exp(-e * e); if (v > vf) vf = v; if (V.hang) hang = Math.max(hang, Math.exp(-e * e)); }
      body *= 1 - vf * sm(0.06, 0.4, t) * (1 - sm(0.66, 0.95, t));
      body += 4 * ridged(x * 0.03 + sd, z * 0.03 - 2) * sm(0.05, 0.3, t) + 1.5 * fbm(x * 0.05, z * 0.05, 2) * sm(0.02, 0.15, t);
      // the windward sea cliffs: they lift the shore, not the whole windward half (the summit stays at the layout's top), and the
      // hanging valley breaks them
      const cliff = ww * ww * 26 * sm(0, 0.07, t) * (1 - sm(0.12, 0.45, t)) * (1 - 0.75 * hang);
      return -0.5 + body + cliff;
    }
    const s = -t * Rc, flat = mix(0.22 * I.r, 8, Math.pow(ww, 1.2));   // metres out from the coast; the fringing flat
    if (s < flat) return mix(-0.5, -1.4, sm(0, 12, s)) + 0.2 * N(x * 0.08, z * 0.08);
    const e = s - flat;
    return shelf(mix(slopeLee(e), slopeWind(e), ww) + 0.8 * N(x * 0.03, z * 0.03) * sm(4, 30, e));
  }
  { // the summit at the record's top (the layout's word, and the charts'): scale the cone to it once
    let top = -1e9; const st = PL.Rc0 / 24;
    for (let i = -24; i <= 24; i++) for (let j = -24; j <= 24; j++) { const h = raw(I.x + i * st, I.z + j * st); if (h > top) top = h; }
    VS.k = (P - 0.5) / (top + 0.5);
  }
  // the spring: a level terrace in the lee valley with a shallow dip for the pool
  const SP = PL.spring, hs = raw(SP.x, SP.z);
  function height(x, z) {
    const dx = x - I.x, dz = z - I.z; if (dx * dx + dz * dz > Rmax * Rmax) return null;
    let h = raw(x, z);
    const ds = Math.hypot(x - SP.x, z - SP.z);
    if (ds < 10) { h = mix(h, hs, 1 - sm(5, 10, ds)); h -= 0.5 * (1 - sm(1.5, 3.4, ds)); }
    return edgeBlend(h, Math.hypot(dx, dz), I.r, floor);
  }
  const paint = makeGroundPainter({ sand: '#e8d6ac', sandHi: '#f2e4c2', wet: '#bfa57c', shallow: '#e0cfa6', reef: '#cdb88f', deep: '#8f8c7a',
    rock: '#6f6a62', rockDark: '#57534d', beach: 10, beachMax: 2.4, grass: '#6fae5a', grassDark: '#4a8c48', grassLight: '#93c56e', rockSlope: 0.7 });
  return { height, color: paint, plan: PL, spring: { x: SP.x, y: hs, z: SP.z }, fur: { kind: 'jungle', count: Math.round(I.r * 0.8) } };
}

export function* build(I, ctx) {
  const shp = shape(I), H = shp.height, PL = shp.plan;
  const K = yield* S.beginIsland(I, shp, ctx, { extent: PL.Rc0 * 1.35, cell: 2.5 });
  const { sc, rng, obstacles } = K;
  const sw = yield* S.swashMesh(K.lines, H, { pace: K.pace }); if (sw) K.group.add(sw);
  yield 'swash';
  yield* S.dressShore(sc, K.lines, { pace: K.pace, rng, H, obstacles, anchors: K.anchors, rocks: 1.0, rockBias: 0.4, rockSize: 1.2, coconuts: true, wrack: 0.4, pools: 1,
    rockCols: ['#6f6a62', '#7d776e', '#5f5b55', '#8a8378'], seed: 29 });
  yield 'shore';
  const ext = PL.Rc0 * 1.25, box = { x0: I.x - ext, x1: I.x + ext, z0: I.z - ext, z1: I.z + ext };
  const lee = (x, z) => 1 - PL.windward(Math.atan2(x - I.x, z - I.z));
  const near = (x, z, r) => Math.hypot(x - shp.spring.x, z - shp.spring.z) < r;
  // palms on the lee shore, windswept trees and scrub up the slopes, fern in the valleys, tussock on the bare tops
  yield* S.scatterLand(sc, rng, box, 60, 5000, H, (x, z, h) => {
    if (h < 0.9 || h > 18 || S.slopeAt(H, x, z) > 0.5) return null;
    obstacles.push({ x, z, r: 0.45 }); return { key: 'palm' + ((rng() * 4) | 0), ry: rng() * TAU, s: 0.8 + rng() * 0.4, dy: -0.1 };
  }, undefined, { bias: (x, z) => 0.2 + 0.8 * lee(x, z) });
  yield 'palms';
  yield* S.scatterLand(sc, rng, box, 85, 6000, H, (x, z, h) => {
    if (h < 6 || S.slopeAt(H, x, z) > 0.75 || near(x, z, 9)) return null;
    obstacles.push({ x, z, r: 0.6 }); return { key: 'windtree', ry: PL.W + Math.PI + (rng() - 0.5) * 0.6, s: 0.8 + rng() * 0.5 };
  });
  yield* S.scatterLand(sc, rng, box, 130, 6000, H, (x, z, h) => (h < 3 || S.slopeAt(H, x, z) > 0.8 || near(x, z, 6) ? null : { key: rng() < 0.5 ? 'shrubA' : 'shrubB', ry: rng() * TAU, s: 0.7 + rng() * 0.6 }));
  yield* S.scatterLand(sc, rng, box, 130, 5000, H, (x, z, h) => (h < 4 || S.slopeAt(H, x, z) > 0.9 ? null : { key: 'fern', ry: rng() * TAU, s: 0.8 + rng() * 0.6 }), undefined, { bias: (x, z) => 0.3 + 0.7 * lee(x, z) });
  yield* S.scatterLand(sc, rng, box, 100, 4000, H, (x, z, h) => (h < PL.P * 0.55 ? null : { key: 'tussock', ry: rng() * TAU, s: 0.6 + rng() * 0.5 }));
  // p14 (I-10): boulders up to the top, so the upper slopes are not bare grass (the plants up there are flora.js's layers)
  yield* S.scatterLand(sc, rng, box, 40, 3000, H, (x, z, h) => {
    if (h < PL.P * 0.4 || near(x, z, 8)) return null;
    obstacles.push({ x, z, r: 0.5 }); return { key: rng() < 0.6 ? 'rockB' : 'slab', ry: rng() * TAU, s: 0.5 + rng() * 0.9, sy: 0.7, c: S.C(rng() < 0.5 ? '#6f6a62' : '#7d776e') };
  }, undefined, { clump: 0.35 });
  yield 'slopes';
  // the spring: a pool on its terrace, a ring of mossy stones, reeds and fern round it
  const sp = shp.spring;
  sc.add('pool', sp.x, sp.y - 0.12, sp.z, { s: 2.6, ry: rng() * TAU });
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU + rng() * 0.4, d = 3.2 + rng() * 0.8, x = sp.x + Math.sin(a) * d, z = sp.z + Math.cos(a) * d;
    sc.addOn(H, rng() < 0.5 ? 'slab' : 'rockB', x, z, { ry: rng() * TAU, s: 0.35 + rng() * 0.3, sy: 0.6, c: S.C(rng() < 0.5 ? '#6f7a5a' : '#7d776e') });
  }
  for (let i = 0; i < 14; i++) {
    const a = rng() * TAU, d = 4 + rng() * 4, x = sp.x + Math.sin(a) * d, z = sp.z + Math.cos(a) * d;
    sc.addOn(H, rng() < 0.55 ? 'reeds' : 'fern', x, z, { ry: rng() * TAU, s: 0.7 + rng() * 0.5 });
  }
  yield 'spring';
  // the colony: the windward cliff top streaked white, tussock and nest stones, and birds wheeling over it
  const co = PL.colony, cy = H(co.x, co.z);
  yield* S.scatterLand(sc, rng, { x0: co.x - 45, x1: co.x + 45, z0: co.z - 45, z1: co.z + 45 }, 70, 2000, H, (x, z, h) => {
    if (h < 8 || Math.hypot(x - co.x, z - co.z) > 45) return null;
    return rng() < 0.55 ? { key: 'rockB', ry: rng() * TAU, s: 0.3 + rng() * 0.4, sy: 0.6, c: S.C(rng() < 0.6 ? '#ecebe4' : '#d9d6cc') } : { key: 'tussock', ry: rng() * TAU, s: 0.6 + rng() * 0.4 };
  }, undefined, { clump: 0.3 });
  K.updaters.push(S.birds(K.group, 24, { x: co.x, z: co.z, y: cy + 22, r: 45, spread: 18 }, rng));
  yield 'colony';
  let top = { x: I.x, z: I.z, y: H(I.x, I.z) };
  for (let i = 0; i < 400; i++) { const x = I.x + (rng() - 0.5) * PL.Rc0, z = I.z + (rng() - 0.5) * PL.Rc0, y = H(x, z); if (y > top.y) top = { x, z, y }; }
  K.anchors.summit = top;
  K.anchors.spring = { x: sp.x, y: sp.y, z: sp.z, r: 2.6 };
  K.anchors.colony = { x: co.x, y: cy, z: co.z, r: 45 };
  K.landmarks.push({ name: I.name || 'The high island', x: top.x, y: top.y + 2, z: top.z }, { name: 'The spring', x: sp.x, y: sp.y + 1, z: sp.z });
  return yield* S.finishIsland(K, null);
}

/** Far version: the surf ring and the trees on its green slopes (the streamed tiles draw the land). */
export function buildFar(I, ctx) {
  const shp = shape(I), { lines } = S.runToEnd(S.traceLines(shp.height, I, shp.plan.Rc0 * 1.35, 6));
  return S.runToEnd(S.farIsland(I, shp, { lines, surfDs: 10 }));
}
