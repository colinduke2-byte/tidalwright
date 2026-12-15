// Shearwater Isle (the far coral chain, regions/coral/; Phase 12 task 1.2): a small, worn high island. An old volcano's stump,
// rounded and cut by radial valleys, about 0.55 km across and 120 m high at r = 450. Sea cliffs on the windward side, where the
// seabird colony nests on the cliff top (anchors.colony); a beach and a fringing reef flat on the lee side; and a freshwater
// spring at the head of a lee valley (anchors.spring), a still pool on a small level terrace with reeds and ferns round it.
//
// The islands/ contract: shape(I), build(I, ctx) (a generator), buildFar(I, ctx). Global kits only (shore.js, islands/common.js,
// ground-paint.js): no home-bound module.
//
// The island record: { id, name, kind: 'highisle', x, z, r, seed, wind?, peak? }. wind is the bearing the prevailing wind blows
// FROM (atlas CLIMATE.prevailingDir; default WIND below); peak the summit height (default 0.26 r). The shape is null past 1.6 r.
import { TAU, N, fbm, sm, mix, ridged, profile, edgeBlend } from '../../../islands/common.js';
import * as S from '../../../shore.js';
import { makeGroundPainter } from '../../../ground-paint.js';

export const WIND = 2.0;   // default FROM bearing (rad) when the record gives none

const slopeLee = profile([[0, -1.4], [10, -5], [40, -14], [100, -30], [220, -52]]);
const slopeWind = profile([[0, -1.4], [6, -9], [30, -24], [90, -42], [220, -62]]);

/** The plan: coast radius by bearing, wind, the spring and the colony sites (x = sin(th), z = cos(th) as everywhere). */
export function plan(I) {
  const Rc0 = I.r * 0.58, W = I.wind ?? WIND, P = I.peak ?? I.r * 0.26, sd = (I.seed || 1) * 0.43;
  const coastR = (th) => { const c = Math.cos(th), s = Math.sin(th); return Rc0 * (1 + 0.14 * N(c * 1.4 + sd, s * 1.4 - 2) + 0.07 * N(c * 3.3 - 1, s * 3.3 + sd)); };
  const windward = (th) => 0.5 + 0.5 * Math.cos(th - W);
  const site = (th, t) => { const R = coastR(th) * (1 - t); return { th, x: I.x + Math.sin(th) * R, z: I.z + Math.cos(th) * R }; };
  return { Rc0, W, P, coastR, windward, sd, spring: site(W + Math.PI + 0.5, 0.5), colony: site(W + 0.25, 0.1) };
}

export function shape(I) {
  const PL = plan(I), Rmax = I.r * 1.6, { P, sd } = PL;
  function raw(x, z) {
    const dx = x - I.x, dz = z - I.z, d = Math.hypot(dx, dz) + 1e-6, th = Math.atan2(dx, dz), Rc = PL.coastR(th), t = 1 - d / Rc, ww = PL.windward(th);
    if (t > 0) {
      // the worn cone: an S-shaped rise to a rounded top, cut by radial valleys that are deepest on the middle slopes
      let body = P * Math.pow(0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, t * 1.08)), 0.8);
      const ang = th * 6 + 1.3 * N(dx * 0.006 + sd, dz * 0.006 - 1), vf = Math.pow(0.5 + 0.5 * Math.cos(ang), 4);
      body *= 1 - 0.38 * vf * sm(0.06, 0.4, t) * (1 - sm(0.62, 0.92, t));
      body += 4 * ridged(x * 0.03 + sd, z * 0.03 - 2) * sm(0.05, 0.3, t) + 1.5 * fbm(x * 0.05, z * 0.05, 2) * sm(0.02, 0.15, t);
      const cliff = ww * ww * 26 * sm(0, 0.07, t);   // the windward sea cliffs
      return -0.5 + body + cliff;
    }
    const s = -t * Rc, flat = mix(0.22 * I.r, 8, Math.pow(ww, 1.2));   // metres out from the coast; the fringing flat
    if (s < flat) return mix(-0.5, -1.4, sm(0, 12, s)) + 0.2 * N(x * 0.08, z * 0.08);
    const e = s - flat;
    return mix(slopeLee(e), slopeWind(e), ww) + 0.8 * N(x * 0.03, z * 0.03) * sm(4, 30, e);
  }
  // the spring: a level terrace in the lee valley with a shallow dip for the pool
  const SP = PL.spring, hs = raw(SP.x, SP.z);
  function height(x, z) {
    const dx = x - I.x, dz = z - I.z; if (dx * dx + dz * dz > Rmax * Rmax) return null;
    let h = raw(x, z);
    const ds = Math.hypot(x - SP.x, z - SP.z);
    if (ds < 10) { h = mix(h, hs, 1 - sm(5, 10, ds)); h -= 0.5 * (1 - sm(1.5, 3.4, ds)); }
    return edgeBlend(h, Math.hypot(dx, dz), I.r, -70);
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
