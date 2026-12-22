// Palm Ring (atoll): a ring of palm-covered sandy islets on a shallow reef flat around a turquoise lagoon, with one
// deep boat passage facing home. Calm lagoon inside (5 to 8 m, a few coral heads), reef wall dropping away outside.
// A small dock on the big islet next to the passage, on the lagoon side.
import { TAU, N, fbm, sm, mix, profile, edgeBlend, mulberry } from './common.js';
import * as S from '../shore.js';
import { dropOverCuts } from './landform.js';   // Phase 9 (isles): no prop left in the air over a cut
import { makeGroundPainter } from '../ground-paint.js';
import { landPaint } from '../farmland.js';
import { addFarLand } from '../farmland-far.js';
import { LAND } from '../islands-extra/land-palmring.js';

export const DOCK_LAT = 3.1;   // m of water alongside the dock head at the lowest spring tide (Phase 9: was 1.5)
const outer = profile([[0, -0.55], [6, -2.6], [20, -9], [55, -19], [120, -30], [230, -44]]);
const inner = profile([[0, -0.55], [7, -2.2], [26, -5.6], [70, -7.4], [200, -8]]);

// ring radius and reef-flat half-width from the direction (cx, sx) = (cos, sin) of the bearing; no trig per sample
const ringR = (c, s) => 262 + 22 * N(c * 1.3 + 2, s * 1.3 - 1.4) + 8 * N(c * 3.1 + 5, s * 3.1 - 3.5);
// Phase 9 (isles): the atoll is lopsided, as real ones are. The windward rim (toward atlas CLIMATE.prevailingDir, east-south-east)
// has the broad reef flat and the big, high motus; the lee rim is a narrow flat, broken by shallow gaps the surf does not fill,
// with only small, low motus. windward(c, s): 1 facing the wind, 0 in the lee.
const WIND = 1.2, WC = Math.cos(WIND), WS = Math.sin(WIND);
const windward = (c, s) => 0.5 + 0.5 * (c * WC + s * WS);
const flatW = (c, s) => mix(27, 58, windward(c, s)) + 9 * N(c * 2.2 + 8, s * 2.2 - 5.6);
// The lee rim (December 2026): from above the ring still read as compass work, eight motus evenly spaced round an even lagoon edge. In the lee,
// from past the reef edge hut round to short of the pass, the flat now runs in to the lagoon in lobes of sand, and the three small motus there
// are drawn together, two in a pair, with a long bare reach of reef between them and the pass. lee(c, s) is 0 at every place anything stands
// on (the hut, the pass, the dock and all the windward side); the outer edge and its slope are as they were all the way round.
// (Those three motus stand toward the lagoon side of the flat on purpose: nearer the outer edge, outposts.js findSite would choose one of
// them for the Reef edge hut, whose place is saved.)
const LEE_TH = -2.05, LC = Math.cos(LEE_TH), LS = Math.sin(LEE_TH);
const lee = (c, s) => sm(0.6, 0.88, c * LC + s * LS);
const apron = (c, s) => lee(c, s) * (14 + 42 * sm(-0.55, 0.75, N(c * 2.1 + 11, s * 2.1 - 3)) + 7 * N(c * 5 + 2, s * 5));
const flatW0 = (c, s) => 40 + 9 * N(c * 2.2 + 8, s * 2.2 - 5.6);   // the even ring as it was before Phase 9
// Sand bowl (glowbays.js, local 150, 172, its steps up to 202, 153) keeps the lagoon corner, the islet and the sand steps it was
// placed on: inside this circle the ring is the old even one, fading into the lopsided one over `fade` m (tests/glow/rules.mjs)
export const KEEP_SAND = { x: 168, z: 163, r: 62, fade: 45 };

function plan(I, even = false) {
  const thHome = Math.atan2(-I.x, -I.z), thP = thHome + 0.25;
  const frame = (th, off) => { const sx = Math.sin(th), cx = Math.cos(th), R = ringR(cx, sx) + off; return { th, R, cx: I.x + sx * R, cz: I.z + cx * R, nx: sx, nz: cx, tx: cx, tz: -sx }; };
  const islets = [ // angle offset from the passage (rad), half-length along the ring (m), half-width, height, across offset
    { a: 0.42, len: 95, w: 27, hmax: 3.6, off: -16 }, { a: 1.12, len: 70, w: 22, hmax: 2.6, off: 4 }, { a: 1.85, len: 120, w: 26, hmax: 3.4, off: -3 },
    { a: 2.65, len: 55, w: 18, hmax: 2.2, off: 6 }, { a: 3.35, len: 110, w: 25, hmax: 3.2, off: 0 }, { a: 4.12, len: 92, w: 22, hmax: 2.8, off: -14, rough: 0.34, hook: -1.5 },
    { a: 4.82, len: 66, w: 19, hmax: 2.4, off: -8, rough: 0.4, hook: 1.4 }, { a: 5.13, len: 36, w: 15, hmax: 1.9, off: -9, rough: 0.35 },   // rough: how ragged its shore is; hook: its end (- the near one, + the far one round the ring) curls in to the lagoon
  ].map((o) => {   // windward motus longer, wider and higher, lee ones small and low (the dock motu by the passage is about as it was)
    const th = thP + o.a, k = mix(0.66, 1.28, windward(Math.cos(th), Math.sin(th)));
    const q = even ? o : { ...o, len: o.len * k, w: o.w * mix(0.85, 1.15, (k - 0.66) / 0.62), hmax: o.hmax * mix(0.8, 1.2, (k - 0.66) / 0.62) };
    return { ...q, ...frame(th, o.off), wind: windward(Math.cos(th), Math.sin(th)), reach2: (q.len * 1.35) ** 2 };
  });
  return { thP, islets, pass: frame(thP, 0) };
}

/** > 0 in a palm grove, < 0 in a clearing: groves 25 to 40 m through with open ground between them, near and far version alike. */
export const groveAt = (x, z) => N(x * 0.028 + 7, z * 0.028 - 2) + 0.35 * N(x * 0.09, z * 0.09);
export function shape(I) {
  const P = plan(I), P0 = plan(I, true), R = I.r * 1.6, ps = P.pass;
  function geo(x, z, out, fw = flatW) {
    const u = x - I.x, v = z - I.z, d = Math.hypot(u / 1.06, v) + 1e-6, sx = u / d / 1.06, cx = v / d, Rr = ringR(cx, sx);
    out.d = d; out.Rr = Rr; out.q = d - Rr; out.hw = fw(cx, sx); out.cx = cx; out.sx = sx; out.ap = fw === flatW && out.q < 0 ? apron(cx, sx) : 0; return out;
  }
  const _g = {}, KS = KEEP_SAND;
  function height(x, z) {
    const dx = x - I.x, dz = z - I.z; if (dx * dx + dz * dz > R * R) return null;
    const ks = Math.hypot(dx - KS.x, dz - KS.z), w = 1 - sm(KS.r, KS.r + KS.fade, ks);
    if (w <= 0) return raw(x, z, P, flatW, true);
    const h0 = raw(x, z, P0, flatW0, false);
    return w >= 1 ? h0 : mix(raw(x, z, P, flatW, true), h0, w);
  }
  function raw(x, z, P, fw, gaps) {
    const g = geo(x, z, _g, fw), e = Math.abs(g.q) - g.hw - g.ap;
    let h = -0.55 + 0.22 * N(x * 0.05, z * 0.05);
    if (e > 0) h = g.q > 0 ? outer(e) + 0.8 * N(x * 0.03, z * 0.03) * sm(4, 30, e) : inner(e) + 0.4 * N(x * 0.04 + 3, z * 0.04);
    else {
      h += 0.15 * sm(-6, 0, e);
      if (g.ap > 0) h -= 0.75 * sm(-4, g.ap, -g.q - g.hw);   // the sand lobes shelve toward the lagoon
      // the lee flat is broken: shallow gaps across it (a dinghy at half tide, never a keel boat: the passage stays the one way in)
      const lee = gaps ? 1 - sm(0.25, 0.55, windward(g.cx, g.sx)) : 0;
      if (lee > 0) { const gap = sm(0.15, 0.5, N(g.cx * 6.5 + 3, g.sx * 6.5 + 1.7) + 0.3 * N(x * 0.05, z * 0.05)) * lee; if (gap > 0) h = mix(h, -1.7 + 0.25 * N(x * 0.1, z * 0.1), gap); }
    }
    if (g.q < -g.hw - g.ap - 20) { // coral heads in the lagoon (stay deep enough to sail over)
      const k = sm(0.62, 0.9, N(x * 0.045 + 5, z * 0.045 - 2));
      if (k > 0) h = Math.max(h, mix(h, -2.5 + 0.4 * N(x * 0.2, z * 0.2), k));
    }
    // islets: local frame along the ring, bent to follow its curve
    if (Math.abs(g.q) < 60) for (let i = 0; i < P.islets.length; i++) {
      const s = P.islets[i], ex = x - s.cx, ez = z - s.cz; if (ex * ex + ez * ez > s.reach2) continue;
      const da = ex * s.tx + ez * s.tz; let ac = ex * s.nx + ez * s.nz + (da * da) / (2 * s.R);
      if (s.hook) ac += Math.abs(s.hook) * s.w * Math.max(0, Math.sign(s.hook) * da / s.len - 0.3) ** 2 * 1.6;
      const m = 1 - (da / s.len) ** 2 - (ac / s.w) ** 2 + (s.rough || 0.12) * N(x * 0.035 + s.a, z * 0.035);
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
  const rubble = S.C('#b89a78'), coral = S.C('#d89a8a'), algae = S.C('#8a9a5a'), land = landPaint(LAND);   // land: the copra yard, the garden pit and the paths (land-palmring.js)
  function color(x, z, h, ny, out) {
    paint(x, z, h, ny, out);
    if (h < -0.2 && h > -3.5) { // reef flat and coral heads: rubble, pink coral and algae patches
      const g = geo(x, z, _g);
      if (Math.abs(g.q) < g.hw + 6 || (h > -3 && g.q < -g.hw - g.ap - 20)) {
        const n = N(x * 0.09, z * 0.09), n2 = N(x * 0.3 + 4, z * 0.3);
        const k = g.ap > 0 ? sm(g.hw + 6, g.hw - 14, Math.abs(g.q) + 9 * n) : 1;   // the lee's coral thins out into the sand lobes
        out.lerp(rubble, (0.45 + 0.2 * n) * k).lerp(coral, sm(0.2, 0.6, n2) * 0.45 * k).lerp(algae, sm(0.3, 0.7, -n) * 0.4 * k);
      }
    }
    return land(x, z, h, ny, out);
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
  // Phase 9 (isles): long enough that the water alongside the head is 3 m deep at the lowest spring tide (LAT, 1.15 m under the
  // mean level), so every boat but the racing yacht (2.65 m) lies there at any tide (tests/dock/depths-node.mjs)
  const deepAt = (L) => { const a = L + 2 - 1.5, px = -dv[1], pz = dv[0]; return Math.max(H(rx + dv[0] * a + px * 4.3, rz + dv[1] * a + pz * 4.3), H(rx + dv[0] * a - px * 4.3, rz + dv[1] * a - pz * 4.3)); };
  let len = 6; while (len < 70 && (H(rx + dv[0] * len, rz + dv[1] * len) > -2.4 || deepAt(len) > -1.15 - DOCK_LAT)) len += 1;
  const dk = S.addDock(K.builder, rng, H, rx - dv[0] * 2, rz - dv[1] * 2, dir, len + 4);
  K.walk.push(...dk.walk); K.docks.push(dk.dock); obstacles.push(...dk.obstacles);
  const nearDock = (x, z) => { const a = Math.max(-4, Math.min(len + 4, (x - rx) * dv[0] + (z - rz) * dv[1])); return Math.hypot(x - rx - dv[0] * a, z - rz - dv[1] * a) < 7; };
  yield 'dock';

  const sw = yield* S.swashMesh(K.lines, H, { skip: nearDock, pace: K.pace }); if (sw) K.group.add(sw);
  yield 'swash';
  yield* S.dressShore(sc, K.lines, { pace: K.pace, rng, H, obstacles, anchors: K.anchors, skip: nearDock, rocks: 0.35, rockBias: -0.3, coconuts: true, grass: 'dunegrass', grassH: 1.2, grassK: 0.35,
    rockCols: ['#d8cbb0', '#c9bca0', '#bfb59f', '#e0d6c0'], seed: 3 });
  yield 'shore';

  // islet vegetation in zones (Phase 9): palm groves on the crown and the lagoon side with clearings between them, a hedge of salt
  // scrub on the ocean side facing the surf, grass and flowers in the clearings; the windward motus are thick with palms, the lee
  // ones thin. grove(x, z): > 0 in a grove, < 0 in a clearing
  const palms = [], grove = groveAt;
  for (const s of P.islets) {
    const scx = s.cx, scz = s.cz, ext = s.len + 10;
    const box = { x0: scx - ext, x1: scx + ext, z0: scz - ext, z1: scz + ext };
    const area = s.len * s.w, sea = (x, z) => ((x - scx) * s.nx + (z - scz) * s.nz) / s.w;   // across the motu: > 0 toward the ocean
    const palmBias = (x, z) => (0.03 + 0.97 * sm(-0.12, 0.3, grove(x, z))) * sm(0.8, 0.25, sea(x, z)) * mix(0.55, 1, s.wind);   // (0.03: a few palms stand alone)
    const scrubBias = (x, z) => Math.max(sm(0.0, 0.6, sea(x, z)), 0.35 * sm(0.1, -0.4, grove(x, z)));
    const clearBias = (x, z) => 0.25 + 0.75 * sm(0.1, -0.35, grove(x, z));
    yield* S.scatterLand(sc, rng, box, Math.round(area / 95 * mix(0.6, 1.15, s.wind)), 5000, H, (x, z, h) => {
      if (h < 0.8 || nearDock(x, z) || palms.some((p) => { const q = grove(x, z) > 0.25 ? 3.2 : 4.6; return Math.abs(p.x - x) < q && Math.abs(p.z - z) < q; })) return null;
      const gx = H(x + 1.5, z) - H(x - 1.5, z), gz = H(x, z + 1.5) - H(x, z - 1.5);
      const p = { key: 'palm' + ((rng() * 4) | 0), ry: Math.atan2(-gz, gx) + (rng() - 0.5) * 1.4, s: 0.78 + rng() * 0.36 + 0.3 * sm(0.1, 0.6, grove(x, z)), dy: -0.1 };   // the tall old palms in the heart of a grove, young ones round it
      palms.push({ x, z, y: h, s: p.s }); obstacles.push({ x, z, r: 0.45 }); return p;
    }, undefined, { bias: palmBias });
    yield* S.scatterLand(sc, rng, box, Math.round(area / 140), 4000, H, (x, z, h) => (h < 1.4 || nearDock(x, z) ? null : { key: rng() < 0.6 ? 'shrubA' : 'shrubB', ry: rng() * TAU, s: 0.7 + rng() * 0.7 }), undefined, { bias: scrubBias });
    yield* S.scatterLand(sc, rng, box, Math.round(area / 120), 3000, H, (x, z, h) => (h < 1.6 ? null : { key: 'fern', ry: rng() * TAU, s: 0.8 + rng() * 0.6 }), undefined, { bias: palmBias });
    yield* S.scatterLand(sc, rng, box, Math.round(area / 45), 5000, H, (x, z, h) => (h < 1.1 || nearDock(x, z) ? null : { key: rng() < 0.75 ? 'grass' : 'flowers', ry: rng() * TAU, s: 0.8 + rng() * 0.6 }), undefined, { bias: clearBias });
    yield 'islet';
  }
  // the landmark you steer for from outside the reef: a stand of old, very tall palms on the crown of the windward motu, leaning
  // away from the trade wind, over the canopy of the rest
  { const s = P.islets.reduce((a, b) => (b.wind * b.len > a.wind * a.len ? b : a)), lean = Math.atan2(-WS, -WC);
    for (let k = 0, n = 0; k < 60 && n < 9; k++) {
      const da = (rng() - 0.5) * s.len * 0.5, ac = (rng() - 0.6) * s.w * 0.5, x = s.cx + s.tx * da + s.nx * ac, z = s.cz + s.tz * da + s.nz * ac, h = H(x, z);
      if (h < 1.6 || palms.some((p) => Math.hypot(p.x - x, p.z - z) < 3.2)) continue;
      const sz = 1.45 + rng() * 0.35; sc.add('palm' + ((rng() * 4) | 0), x, h - 0.15, z, { ry: lean + (rng() - 0.5) * 0.5, s: sz, tilt: 0.1, c: S.C('#ffffff') });
      palms.push({ x, z, y: h, s: sz }); obstacles.push({ x, z, r: 0.5 }); n++;
    }
    K.anchors.tallPalms = { x: s.cx, z: s.cz };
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
  dropOverCuts(K);          // islands/landform.js: nothing left standing in the air over a cliff-dive pool or a carve
  return yield* S.finishIsland(K, null);   // the far version comes from buildFar
}

/** Far version (A builds it once when the island comes into view; the terrain tiles draw the land): surf and palms. */
export function buildFar(I, ctx) { return S.runToEnd(farOnly(I)); }
function* farOnly(I) {
  const shp = shape(I), H = shp.height, P = shp.plan;
  const { lines } = yield* S.traceLines(H, I, 340, 10);
  // far palms where the near groves stand and as many (they were five to a motu, evenly spaced, with 200 more of the default far fur along the rims), thinned toward the lee as the near ones are
  const palms = [], r = mulberry(4177);
  for (const s of P.islets) for (let k = 0, n = 0, want = Math.round(s.len * s.w / 98 * mix(0.6, 1.15, s.wind)); k < 900 && n < want; k++) {
    const th = s.th + (r() - 0.5) * 1.8 * s.len / s.R, R = s.R + (r() - 0.6) * 1.2 * s.w, x = I.x + Math.sin(th) * R, z = I.z + Math.cos(th) * R, y = H(x, z), g = groveAt(x, z);
    if (!(y > 1.1) || g < 0.05 || palms.some((p) => Math.hypot(p.x - x, p.z - z) < 3.6)) continue;
    palms.push({ x, z, y, s: 1.15 + 0.35 * r() + 0.45 * sm(0.1, 0.6, g) }); n++;
  }
  const fp = S.farProps(palms, 'palm'); fp.userData.trees = palms.length;
  return addFarLand(yield* S.farIsland(I, shp, { lines, fur: false, extra: [fp] }), I, H, LAND);
}
