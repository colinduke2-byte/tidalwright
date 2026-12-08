// Palm Ring (atoll): a ring of palm-covered sandy islets on a shallow reef flat around a turquoise lagoon, with one
// deep boat passage facing home. Calm lagoon inside (5 to 8 m, a few coral heads), reef wall dropping away outside.
// A small dock on the big islet next to the passage, on the lagoon side.
import { TAU, N, fbm, sm, mix, profile, edgeBlend, mulberry } from './common.js';
import * as S from '../shore.js';
import { makeGroundPainter } from '../ground-paint.js';

const outer = profile([[0, -0.55], [6, -2.6], [20, -9], [55, -19], [120, -30], [230, -44]]);
const inner = profile([[0, -0.55], [7, -2.2], [26, -5.6], [70, -7.4], [200, -8]]);

// ring radius and reef-flat half-width from the direction (cx, sx) = (cos, sin) of the bearing; no trig per sample
const ringR = (c, s) => 262 + 22 * N(c * 1.3 + 2, s * 1.3 - 1.4) + 8 * N(c * 3.1 + 5, s * 3.1 - 3.5);
const flatW = (c, s) => 40 + 9 * N(c * 2.2 + 8, s * 2.2 - 5.6);

function plan(I) {
  const thHome = Math.atan2(-I.x, -I.z), thP = thHome + 0.25;
  const frame = (th, off) => { const sx = Math.sin(th), cx = Math.cos(th), R = ringR(cx, sx) + off; return { th, R, cx: I.x + sx * R, cz: I.z + cx * R, nx: sx, nz: cx, tx: cx, tz: -sx }; };
  const islets = [ // angle offset from the passage (rad), half-length along the ring (m), half-width, height, across offset
    { a: 0.42, len: 95, w: 27, hmax: 3.6, off: -16 }, { a: 1.12, len: 70, w: 22, hmax: 2.6, off: 4 }, { a: 1.85, len: 120, w: 26, hmax: 3.4, off: -3 },
    { a: 2.65, len: 55, w: 18, hmax: 2.2, off: 6 }, { a: 3.35, len: 110, w: 25, hmax: 3.2, off: 0 }, { a: 4.2, len: 80, w: 21, hmax: 2.8, off: -4 },
    { a: 5.0, len: 60, w: 19, hmax: 2.4, off: 3 }, { a: 5.62, len: 38, w: 14, hmax: 1.8, off: 2 },
  ].map((o) => ({ ...o, ...frame(thP + o.a, o.off), reach2: (o.len * 1.35) ** 2 }));
  return { thP, islets, pass: frame(thP, 0) };
}

export function shape(I) {
  const P = plan(I), R = I.r * 1.6, ps = P.pass;
  function geo(x, z, out) {
    const u = x - I.x, v = z - I.z, d = Math.hypot(u / 1.06, v) + 1e-6, sx = u / d / 1.06, cx = v / d, Rr = ringR(cx, sx);
    out.d = d; out.Rr = Rr; out.q = d - Rr; out.hw = flatW(cx, sx); return out;
  }
  const _g = {};
  function height(x, z) {
    const dx = x - I.x, dz = z - I.z; if (dx * dx + dz * dz > R * R) return null;
    const g = geo(x, z, _g), e = Math.abs(g.q) - g.hw;
    let h = -0.55 + 0.22 * N(x * 0.05, z * 0.05);
    if (e > 0) h = g.q > 0 ? outer(e) + 0.8 * N(x * 0.03, z * 0.03) * sm(4, 30, e) : inner(e) + 0.4 * N(x * 0.04 + 3, z * 0.04);
    else h += 0.15 * sm(-6, 0, e);
    if (g.q < -g.hw - 20) { // coral heads in the lagoon (stay deep enough to sail over)
      const k = sm(0.62, 0.9, N(x * 0.045 + 5, z * 0.045 - 2));
      if (k > 0) h = Math.max(h, mix(h, -2.5 + 0.4 * N(x * 0.2, z * 0.2), k));
    }
    // islets: local frame along the ring, bent to follow its curve
    if (Math.abs(g.q) < 60) for (let i = 0; i < P.islets.length; i++) {
      const s = P.islets[i], ex = x - s.cx, ez = z - s.cz; if (ex * ex + ez * ez > s.reach2) continue;
      const da = ex * s.tx + ez * s.tz, ac = ex * s.nx + ez * s.nz + (da * da) / (2 * s.R);
      const m = 1 - (da / s.len) ** 2 - (ac / s.w) ** 2 + 0.12 * N(x * 0.035 + s.a, z * 0.035);
      if (m > -0.25) {
        const land = -0.55 + (s.hmax + 0.6) * Math.pow(sm(-0.05, 0.7, m), 0.85) + 0.35 * fbm(x * 0.06, z * 0.06, 2) * sm(0.3, 0.7, m);
        if (land > h) h = land;
      }
    }
    // the passage: a deep, clean cut through the ring
    if (Math.abs(g.q) < 140) {
      const ex = x - ps.cx, ez = z - ps.cz, dp = Math.abs(ex * ps.tx + ez * ps.tz);
      if (dp < 70 && ex * ps.nx + ez * ps.nz > -150) { const w = 1 - sm(15, 34, dp + 4 * N(x * 0.05, z * 0.05)); h = mix(h, Math.min(h, -5.6 + 0.4 * N(x * 0.1, z * 0.1)), w); }
    }
    return edgeBlend(h, g.d, I.r);
  }
  const paint = makeGroundPainter({ sand: '#f5e3b6', sandHi: '#fbf0d2', wet: '#cfb383', shallow: '#f0e1b8', reef: '#d9c49a', deep: '#9a9886', beach: 14, beachMax: 2.4, grass: '#86c46a', grassDark: '#5aa458' });
  const rubble = S.C('#b89a78'), coral = S.C('#d89a8a'), algae = S.C('#8a9a5a');
  function color(x, z, h, ny, out) {
    paint(x, z, h, ny, out);
    if (h < -0.2 && h > -3.5) { // reef flat and coral heads: rubble, pink coral and algae patches
      const g = geo(x, z, _g);
      if (Math.abs(g.q) < g.hw + 6 || (h > -3 && g.q < -g.hw - 20)) {
        const n = N(x * 0.09, z * 0.09), n2 = N(x * 0.3 + 4, z * 0.3);
        out.lerp(rubble, 0.45 + 0.2 * n).lerp(coral, sm(0.2, 0.6, n2) * 0.45).lerp(algae, sm(0.3, 0.7, -n) * 0.4);
      }
    }
    return out;
  }
  return { height, color, plan: P };
}

export function* build(I, ctx) {
  const shp = shape(I), H = shp.height, P = shp.plan;
  const K = yield* S.beginIsland(I, shp, ctx, { extent: 340 });
  const { sc, rng, obstacles } = K;
  // dock on the passage islet, lagoon side: axis chosen closest to "toward the centre"
  const s0 = P.islets[0], cx = s0.cx, cz = s0.cz;
  const tx = I.x - cx, tz = I.z - cz, dir = Math.abs(tx) > Math.abs(tz) ? (tx > 0 ? 'e' : 'w') : (tz > 0 ? 's' : 'n');
  const dv = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] }[dir];
  let rx = cx, rz = cz; for (let i = 0; i < 120 && H(rx, rz) > 0.55; i++) { rx += dv[0]; rz += dv[1]; }
  let len = 6; while (len < 30 && H(rx + dv[0] * len, rz + dv[1] * len) > -2.4) len += 1;
  const dk = S.addDock(K.builder, rng, H, rx - dv[0] * 2, rz - dv[1] * 2, dir, len + 4);
  K.walk.push(...dk.walk); K.docks.push(dk.dock); obstacles.push(...dk.obstacles);
  const nearDock = (x, z) => Math.hypot(x - rx, z - rz) < 9 || Math.hypot(x - dk.end.x, z - dk.end.z) < len * 0.5 + 6;
  yield 'dock';

  const sw = yield* S.swashMesh(K.lines, H, { skip: nearDock, pace: K.pace }); if (sw) K.group.add(sw);
  yield 'swash';
  yield* S.dressShore(sc, K.lines, { pace: K.pace, rng, H, obstacles, anchors: K.anchors, skip: nearDock, rocks: 0.35, rockBias: -0.3, coconuts: true, grass: 'dunegrass', grassH: 1.2, grassK: 0.35,
    rockCols: ['#d8cbb0', '#c9bca0', '#bfb59f', '#e0d6c0'], seed: 3 });
  yield 'shore';

  // islet vegetation: palms on the crown, a skirt of shrubs and ferns, grass and flowers in the clearings
  const palms = [];
  for (const s of P.islets) {
    const scx = s.cx, scz = s.cz, ext = s.len + 10;
    const box = { x0: scx - ext, x1: scx + ext, z0: scz - ext, z1: scz + ext };
    const area = s.len * s.w;
    yield* S.scatterLand(sc, rng, box, Math.round(area / 95), 4000, H, (x, z, h) => {
      if (h < 0.8 || nearDock(x, z) || palms.some((p) => Math.abs(p.x - x) < 4.2 && Math.abs(p.z - z) < 4.2)) return null;
      const gx = H(x + 1.5, z) - H(x - 1.5, z), gz = H(x, z + 1.5) - H(x, z - 1.5);
      const p = { key: 'palm' + ((rng() * 4) | 0), ry: Math.atan2(-gz, gx) + (rng() - 0.5) * 1.4, s: 0.8 + rng() * 0.45, dy: -0.1 };
      palms.push({ x, z, y: h, s: p.s }); obstacles.push({ x, z, r: 0.45 }); return p;
    });
    yield* S.scatterLand(sc, rng, box, Math.round(area / 140), 3000, H, (x, z, h) => (h < 1.4 || nearDock(x, z) ? null : { key: rng() < 0.6 ? 'shrubA' : 'shrubB', ry: rng() * TAU, s: 0.7 + rng() * 0.7 }));
    yield* S.scatterLand(sc, rng, box, Math.round(area / 120), 3000, H, (x, z, h) => (h < 1.6 ? null : { key: 'fern', ry: rng() * TAU, s: 0.8 + rng() * 0.6 }));
    yield* S.scatterLand(sc, rng, box, Math.round(area / 45), 4000, H, (x, z, h) => (h < 1.1 || nearDock(x, z) ? null : { key: rng() < 0.85 ? 'grass' : 'flowers', ry: rng() * TAU, s: 0.8 + rng() * 0.6 }));
    yield 'islet';
  }
  // litter under the palms: fallen coconuts in twos and threes, a few split open, and a dry frond or two (their own random sequence, so nothing else moves)
  const lit = mulberry(6113);
  for (const p of palms) {
    const n = 1 + ((lit() * 4) | 0);
    for (let i = 0; i < n; i++) {
      const a = lit() * TAU, d = 0.7 + lit() * 2.6, x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d, h = H(x, z);
      if (h < 0.7 || nearDock(x, z)) continue;
      sc.add('coconut', x, h - 0.03, z, { ry: lit() * 6, s: 0.9 + lit() * 0.35, c: S.C(lit() < 0.3 ? '#e6d6a8' : '#ffffff') });
      if (lit() < 0.35) sc.add('coconut', x + 0.22, H(x + 0.22, z + 0.1) - 0.03, z + 0.1, { ry: lit() * 6, s: 0.8 + lit() * 0.3 });
    }
    if (lit() < 0.5) { const a = lit() * TAU, x = p.x + Math.cos(a) * (1.6 + lit() * 1.5), z = p.z + Math.sin(a) * 2, h = H(x, z); if (h > 0.7 && !nearDock(x, z)) sc.add('fern', x, h, z, { ry: lit() * TAU, s: 0.5 + lit() * 0.3 }); }
  }
  yield 'litter';
  K.anchors.lagoon = { x: I.x, z: I.z, r: 200 };
  K.anchors.passage = { x: P.pass.cx, z: P.pass.cz, heading: P.thP + Math.PI };
  K.landmarks.push({ name: 'Palm Ring lagoon', x: I.x, y: 0, z: I.z }, { name: 'Palm Ring passage', x: K.anchors.passage.x, y: 0, z: K.anchors.passage.z },
    { name: 'Palm Ring dock', x: dk.dock.x, y: dk.dock.y, z: dk.dock.z });

  yield 'veg';
  return yield* S.finishIsland(K, null);   // the far version comes from buildFar
}

/** Far version (A builds it once when the island comes into view; the terrain tiles draw the land): surf and palms. */
export function buildFar(I, ctx) { return S.runToEnd(farOnly(I)); }
function* farOnly(I) {
  const shp = shape(I), H = shp.height, P = shp.plan;
  const { lines } = yield* S.traceLines(H, I, 340, 10);
  const palms = [];
  for (const s of P.islets) for (let k = -2; k <= 2; k++) {
    const th = s.th + (k * s.len * 0.3) / s.R, x = I.x + Math.sin(th) * s.R, z = I.z + Math.cos(th) * s.R, y = H(x, z);
    if (y > 0.8) palms.push({ x: x + k * 2, z, y, s: 0.9 + 0.2 * Math.abs(k % 2) });
  }
  return yield* S.farIsland(I, shp, { lines, extra: [S.farProps(palms, 'palm')] });
}
