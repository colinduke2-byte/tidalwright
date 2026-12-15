// Tern Cay (the proving ground, regions/test/): a low sand cay, an oval about 160 by 90 m and 2.5 m high, with a few palms and
// dune grass, on a reef flat 60 to 75 m wide that drops to 40 m outside. The islands/ contract: shape(I), build(I, ctx) (a
// generator), buildFar(I, ctx). Global kits only (shore.js, islands/common.js, ground-paint.js): no home-bound module.
import { TAU, N, fbm, sm, mix, profile, edgeBlend, mulberry } from '../../../islands/common.js';
import * as S from '../../../shore.js';
import { makeGroundPainter } from '../../../ground-paint.js';

const reefWall = profile([[0, -1.6], [8, -4], [30, -11], [80, -22], [160, -34]]);

/** The cay's frame: an oval turned by the seed, with a wobbling coast. coast(u, v) -> { d, Rd } (distance, coast radius that way). */
function frame(I) {
  const rng = mulberry(I.seed * 131 + 7), rot = rng() * TAU, c = Math.cos(rot), s = Math.sin(rot);
  const A = I.r * 0.55, B = I.r * 0.3;
  return { rot, A, B, local(x, z, out) {
    const dx = x - I.x, dz = z - I.z, u = dx * c + dz * s, v = -dx * s + dz * c, d = Math.hypot(u, v) + 1e-6;
    const cu = u / d, cv = v / d, Rd = 1 / Math.sqrt((cu / A) ** 2 + (cv / B) ** 2) * (1 + 0.12 * N(cu * 1.7 + I.seed, cv * 1.7 - 2));
    out.d = d; out.Rd = Rd; out.s = d - Rd; out.cu = cu; out.cv = cv; return out;
  } };
}

export function shape(I) {
  const F = frame(I), R = I.r * 1.6, _g = {};
  function height(x, z) {
    const dx = x - I.x, dz = z - I.z; if (dx * dx + dz * dz > R * R) return null;
    const g = F.local(x, z, _g), s = g.s;
    let h;
    if (s < 0) h = -0.4 + 2.9 * Math.pow(sm(0, 34, -s), 0.8) + 0.35 * fbm(x * 0.05, z * 0.05, 2) * sm(6, 22, -s);   // beach to the crown
    else {
      const W = 62 + 14 * N(g.cu * 2.3 + 4, g.cv * 2.3 - 1);   // the reef flat, a little wider on one side
      h = s < W ? mix(-0.4, -1.6, sm(0, 14, s)) + 0.2 * N(x * 0.08, z * 0.08) : reefWall(s - W) + 0.8 * N(x * 0.03, z * 0.03) * sm(4, 30, s - W);
    }
    return edgeBlend(h, g.d, I.r, -40);
  }
  const paint = makeGroundPainter({ sand: '#f6e6bc', sandHi: '#fcf2d6', wet: '#d2b789', shallow: '#efe0b6', reef: '#d6c296', deep: '#98977f', beach: 16, beachMax: 2.6, grass: '#8cc86e', grassDark: '#62a85a' });
  return { height, color: paint, frame: F };
}

export function* build(I, ctx) {
  const shp = shape(I), H = shp.height;
  const K = yield* S.beginIsland(I, shp, ctx, { extent: I.r * 0.9, cell: 2 });
  const { sc, rng, obstacles } = K;
  const sw = yield* S.swashMesh(K.lines, H, { pace: K.pace }); if (sw) K.group.add(sw);
  yield 'swash';
  yield* S.dressShore(sc, K.lines, { pace: K.pace, rng, H, obstacles, anchors: K.anchors, rocks: 0.2, rockBias: -0.4, coconuts: true, grass: 'dunegrass', grassH: 1.1, grassK: 0.4,
    rockCols: ['#d8cbb0', '#c9bca0', '#e0d6c0', '#bfb59f'], seed: 11 });
  yield 'shore';
  // palms on the crown, dune grass round them
  const ext = shp.frame.A + 10, box = { x0: I.x - ext, x1: I.x + ext, z0: I.z - ext, z1: I.z + ext }, palms = [];
  yield* S.scatterLand(sc, rng, box, 26, 3000, H, (x, z, h) => {
    if (h < 1 || palms.some((p) => Math.abs(p.x - x) < 5 && Math.abs(p.z - z) < 5)) return null;
    palms.push({ x, z }); obstacles.push({ x, z, r: 0.45 });
    return { key: 'palm' + ((rng() * 4) | 0), ry: rng() * TAU, s: 0.8 + rng() * 0.4, dy: -0.1 };
  });
  yield* S.scatterLand(sc, rng, box, 90, 3000, H, (x, z, h) => (h < 0.7 ? null : { key: 'dunegrass', ry: rng() * TAU, s: 0.7 + rng() * 0.5 }));
  yield 'crown';
  let top = { x: I.x, z: I.z, y: H(I.x, I.z) };
  for (let i = 0; i < 200; i++) { const x = I.x + (rng() - 0.5) * 120, z = I.z + (rng() - 0.5) * 120, y = H(x, z); if (y > top.y) top = { x, z, y }; }
  K.anchors.crown = top;
  K.landmarks.push({ name: 'Tern Cay', x: top.x, y: top.y + 2, z: top.z });
  return yield* S.finishIsland(K, null);
}

/** Far version: the surf ring round the reef flat's waterline (the streamed tiles draw the sand). */
export function buildFar(I, ctx) {
  const shp = shape(I), { lines } = S.runToEnd(S.traceLines(shp.height, I, I.r * 0.9, 5));
  return S.runToEnd(S.farIsland(I, shp, { lines, surfDs: 10 }));
}
