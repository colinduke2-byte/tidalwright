// Grey Skerry (the proving ground, regions/test/): a bare granite ridge about 120 by 60 m and 14 m high, stepped ledges on its
// flanks, boulders and tussock on top, standing in a kelp bed. The islands/ contract: shape(I), build(I, ctx) (a generator),
// buildFar(I, ctx). Global kits only (shore.js, islands/common.js, ground-paint.js): no home-bound module.
import { TAU, N, sm, mix, ridged, profile, edgeBlend, mulberry } from '../../../islands/common.js';
import * as S from '../../../shore.js';
import { makeGroundPainter } from '../../../ground-paint.js';

const flank = profile([[0, -0.6], [5, -3], [25, -9], [70, -15], [140, -19]]);

function frame(I) {
  const rng = mulberry(I.seed * 131 + 7), rot = rng() * TAU, c = Math.cos(rot), s = Math.sin(rot);
  const A = I.r * 0.55, B = I.r * 0.28;
  return { rot, A, B, c, s, local(x, z, out) {
    const dx = x - I.x, dz = z - I.z, u = dx * c + dz * s, v = -dx * s + dz * c, d = Math.hypot(u, v) + 1e-6;
    const cu = u / d, cv = v / d, Rd = 1 / Math.sqrt((cu / A) ** 2 + (cv / B) ** 2) * (1 + 0.16 * N(cu * 2.1 - I.seed, cv * 2.1 + 3));
    out.u = u; out.v = v; out.d = d; out.Rd = Rd; out.s = d - Rd; return out;
  } };
}

export function shape(I) {
  const F = frame(I), R = I.r * 1.6, _g = {};
  function height(x, z) {
    const dx = x - I.x, dz = z - I.z; if (dx * dx + dz * dz > R * R) return null;
    const g = F.local(x, z, _g), s = g.s;
    let h;
    if (s < 0) {
      const t = -s, k = Math.max(0, 1 - g.d / Math.max(g.Rd, 1));   // 1 on the spine, 0 at the coast
      let ridge = 14 * Math.pow(k, 0.7) * (0.8 + 0.2 * N(g.u * 0.03 + 2, 0.5)) + 3 * ridged(x * 0.05 + 1, z * 0.05 - 3) * sm(3, 16, t);
      const st = 2.2 * (Math.floor(ridge / 2.2) + sm(0.55, 1, ridge / 2.2 - Math.floor(ridge / 2.2)));   // granite ledges
      ridge = mix(ridge, st, 0.7 * sm(1, 4, ridge));
      h = -0.6 + Math.min(ridge + 0.6, 30 * sm(0, 16, t));
    } else h = flank(s) + 0.9 * N(x * 0.04, z * 0.04) * sm(3, 20, s);
    return edgeBlend(h, g.d, I.r, -18);
  }
  const paint = makeGroundPainter({ sand: '#cbbfa8', sandHi: '#d8cdb6', wet: '#8f857a', shallow: '#b2a690', reef: '#8a8f6a', deep: '#6f7262', rock: '#a09890', rockDark: '#7f7872', beach: 4, beachMax: 1.2, grass: '#8aa86a', grassDark: '#68884f', rockSlope: 0.8 });
  return { height, color: paint, frame: F };
}

export function* build(I, ctx) {
  const shp = shape(I), H = shp.height;
  const K = yield* S.beginIsland(I, shp, ctx, { extent: I.r * 0.85, cell: 1.5 });
  const { sc, rng, obstacles } = K;
  yield* S.dressShore(sc, K.lines, { pace: K.pace, rng, H, obstacles, anchors: K.anchors, rocks: 1.4, rockBias: 0.8, rockSize: 1.3, rockK: 0.6, wrack: 0.5, pools: 1,
    rockCols: ['#a49c95', '#8f8882', '#b3aaa2', '#857e78'], shellCols: ['#efe9e0', '#d9cbbd'], seed: 17 });
  yield 'shore';
  const ext = shp.frame.A + 8, box = { x0: I.x - ext, x1: I.x + ext, z0: I.z - ext, z1: I.z + ext };
  yield* S.scatterLand(sc, rng, box, 70, 3000, H, (x, z, h) => {
    if (h < 1.5) return null; const s = 0.6 + Math.pow(rng(), 2.2) * 2.8; if (s > 0.7) obstacles.push({ x, z, r: s * 0.9 });
    return { key: rng() < 0.6 ? 'rockC' : 'rockA', ry: rng() * TAU, s, sx: 1.1, sy: 0.7 + rng() * 0.3, dy: -s * 0.25, c: S.C(rng() < 0.5 ? '#aaa29b' : '#968e88') };
  });
  yield* S.scatterLand(sc, rng, box, 160, 3000, H, (x, z, h) => (h < 2.5 || S.slopeAt(H, x, z) > 0.6 ? null : { key: 'tussock', ry: rng() * TAU, s: 0.6 + rng() * 0.5 }));
  yield 'ridge';
  let top = { x: I.x, z: I.z, y: H(I.x, I.z) };
  for (let i = 0; i < 300; i++) { const x = I.x + (rng() - 0.5) * 110, z = I.z + (rng() - 0.5) * 110, y = H(x, z); if (y > top.y) top = { x, z, y }; }
  K.anchors.summit = top;
  K.landmarks.push({ name: 'Grey Skerry', x: top.x, y: top.y + 2, z: top.z });
  obstacles.push({ x: top.x, z: top.z, r: 1 });
  return yield* S.finishIsland(K, null);
}

/** Far version: the surf ring (the streamed tiles draw the rock). */
export function buildFar(I, ctx) {
  const shp = shape(I), { lines } = S.runToEnd(S.traceLines(shp.height, I, I.r * 0.85, 4));
  return S.runToEnd(S.farIsland(I, shp, { lines, surfDs: 8 }));
}
