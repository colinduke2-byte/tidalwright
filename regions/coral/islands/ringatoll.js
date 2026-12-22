// Ringwater (the far coral chain, regions/coral/; Phase 12 task 1.2): a large atoll. A reef ring about 3.5 km across (the reef
// flat's centre line is 0.8 r from the middle), three motu on the rim, a lagoon 15 to 30 m deep with scattered coral heads, and
// one deep pass on the lee side, the Gate: about 150 m wide and 20 m deep, the only way in for a keel boat. A bommie on the
// pass's flank (anchors.mantaRock) is the cleaning station of task 2.2. The windward outer face is the steep one: it drops past
// 300 m within 400 m of the reef crest (the Blue Edge); the lee face falls more gently.
//
// The islands/ contract: shape(I), build(I, ctx) (a generator), buildFar(I, ctx). Global kits only (shore.js, islands/common.js,
// ground-paint.js): no home-bound module.
//
// The island record: { id, name, kind: 'ringatoll', x, z, r, seed, wind?, floor?, rim?, gate?, motu? }. r = 2200 with rim 1750
// gives a 3.5 km ring (the shape is null past 1.6 r, as every island's). wind is the bearing the prevailing wind blows FROM (atlas
// CLIMATE.prevailingDir, the same convention; default WIND in plan.js): the Gate faces away from it. floor is the sea floor the
// outer faces level out on and edgeBlend falls to from 1.25 r (default -450, open ocean; layout.js gives the shelf, -34). rim,
// gate and motu are layout.js's word on the ring's radius, the pass's bearing and the motu (plan.js ringPlan reads them).
//
// Size and the frame ledger: the ring is about 15 times the area of the home islands, so nothing here walks the whole square at
// fine cells. The near build traces the waterline only round each motu (the reef flat is awash, never land), and the far build
// draws the reef crest's surf from the plan, not from a traced contour. Every loop yields through the kit's pace (shore.js
// makePace, which also stops when lod.js frameBudget.over()), so each step stays within the slice world.js gives it.
import * as THREE from 'three';
import { TAU, N, fbm, sm, mix, profile, edgeBlend, mulberry, angDiff } from '../../../islands/common.js';
import * as S from '../../../shore.js';
import { makeGroundPainter } from '../../../ground-paint.js';
import { ringPlan, GATE } from './plan.js';
import { STORY } from '../story.js';
import { prepareVillage, dressVillage, villageFar, villageClear, villageGround, setShape } from '../village.js';   // Brightwater (task 2.3): its dressing hooks

export { WIND, GATE, ringPlan as plan } from './plan.js';

// Outer faces from the reef flat's outer edge: the windward wall (the Blue Edge) and the gentler lee slope.
const wallW = profile([[0, -0.9], [12, -5], [45, -18], [90, -48], [150, -125], [230, -215], [330, -305], [450, -365], [700, -430]]);
const wallL = profile([[0, -0.9], [20, -5], [70, -16], [160, -38], [300, -95], [500, -185], [800, -285], [1100, -345]]);
// Lagoon side from the flat's inner edge, down to the lagoon floor.
const inner = profile([[0, -0.9], [10, -3.5], [35, -9], [90, -15.5], [180, -19]]);

/** How each motu looks (by its place in the plan: 0 the village motu, 1 the little motu, 2 the windward motu): outline taper toward
 *  one end (dir), raggedness, height, the pond, and the mix of what grows on it (palms, scrub, grass, relative to the old even mix). */
const MOTU_LOOK = [
  { taper: 0, dir: 1, rag: 0.12, ragF: 0.035, hk: 1, pond: null, palms: 1.2, scrub: 0.7, grass: 1, birds: 0 },
  { taper: 0.25, dir: -1, rag: 0.24, ragF: 0.05, hk: 0.85, pond: null, palms: 0.55, scrub: 2.2, grass: 0.6, birds: 16 },
  { taper: 0.55, dir: 1, rag: 0.08, ragF: 0.03, hk: 0.8, pond: { u: -0.3, r: 0.3 }, palms: 0.5, scrub: 0.6, grass: 1.6, birds: 0 },
];

// Ringwater's own lighter shells and stranded weed (22 Dec 2026, the near budget): the kit's shell is a 24-triangle dome 7 to 15 cm
// across, and five of the weed tangle's floats are 20-triangle balls 5 cm across. Here a shell is a ribbed 9-triangle fan and a
// float 4 triangles; the weed's blades are the kit's. They take the kit's places (swapKey), so nothing moves and no draw call is added.
S.addProp('shellRing', () => {
  const b = new S.Builder(2), P = [], n = 9, v = (x, y, z) => new THREE.Vector3(x, y, z), top = v(0, 0.42, -0.12);
  for (let i = 0; i <= n; i++) { const a = (i / n) * TAU, k = i & 1 ? 1.08 : 0.94; P.push(v(Math.cos(a) * k, 0, Math.sin(a) * k * 0.85)); }
  for (let i = 0; i < n; i++) b.add(new THREE.BufferGeometry().setFromPoints([top, P[(i + 1) % n], P[i]]), null, S.C(i & 1 ? '#e6e6e6' : '#c2c2c2'));
  return b.geometry();
}, 'solid', false, null, 'flat');
S.addProp('weedRing', () => {
  const b = new S.Builder(9), r = b.rng, cs = ['#4d4a22', '#6b5d2a', '#3d4a2a', '#7a6a32'].map(S.C), V = THREE.Vector3;
  for (let i = 0; i < 6; i++) {
    const a = r() * TAU, L = 0.6 + r() * 0.9, ox = (r() - 0.5) * 1.2, oz = (r() - 0.5) * 0.5, c = [], sd = [], hw = [];
    for (let j = 0; j <= 3; j++) { const s = j / 3; c.push(new V(ox + Math.cos(a) * L * s + Math.sin(s * 6 + i) * 0.08, 0.03 + 0.02 * Math.sin(s * 9), oz + Math.sin(a) * L * s * 0.5)); sd.push(new V(-Math.sin(a), 0, Math.cos(a))); hw.push(0.07 * (1 - s * 0.6)); }
    b.add(S.bladeGeo(c, sd, hw), null, cs[i & 3], { jitter: 0.15 });
  }
  const ball = new THREE.TetrahedronGeometry(1);
  for (let i = 0; i < 5; i++) b.add(ball, S.mat((r() - 0.5) * 1.2, 0.045, (r() - 0.5) * 0.4, 0, i * 1.3, 0, 0.06), S.C('#8a7a3a'));
  return b.geometry();
}, 'solid2', false, null, 'flat');
/** Give everything placed so far under one prop key to another (same places, turns, sizes and tints). */
function swapKey(sc, from, to) { const l = sc.items.get(from); if (!l) return; sc.items.delete(from); const t = sc.items.get(to); if (t) for (const v of l) t.push(v); else sc.items.set(to, l); }

setShape(shape);   // village.js works out Brightwater's plan from this island's own ground (no import cycle)

export function shape(I) {
  const P = ringPlan(I), Rmax = I.r * 1.6, floor = I.floor ?? -450, sd = (I.seed || 1) * 0.61;
  const shelf = (h) => (h < floor + 6 ? floor + 6 * Math.exp((h - floor) / 6 - 1) : h);   // the outer faces level out on the floor
  const MR = P.mantaRock, G = P.gate;
  /** where (x, z) lies on the ring: d, th, q (radial offset from the flat's centre line, > 0 outside), hw (flat half width) */
  function geo(x, z, out) {
    const u = x - I.x, v = z - I.z, d = Math.hypot(u, v) + 1e-6, sx = u / d, cx = v / d, th = Math.atan2(u, v), R = P.ringR(cx, sx);
    out.d = d; out.th = th; out.R = R; out.q = d - R; out.hw = P.flatW(cx, sx, th); return out;
  }
  const lagoonFloor = (x, z) => Math.max(-28.5, Math.min(-16.5, -22.5 + 4.5 * fbm(x * 0.0025 + sd, z * 0.0025 - 3, 2) + 1.2 * N(x * 0.02 + 1, z * 0.02 + sd)));
  const _g = {};
  function height(x, z) {
    const dx = x - I.x, dz = z - I.z; if (dx * dx + dz * dz > Rmax * Rmax) return null;
    const g = geo(x, z, _g), e = Math.abs(g.q) - g.hw;
    let h;
    if (e <= 0) h = -0.85 + 0.2 * N(x * 0.05, z * 0.05) - 0.2 * sm(-8, 0, e);   // the reef flat, awash at low water
    else if (g.q > 0) h = shelf(mix(wallL(e), wallW(e), Math.pow(P.windward(g.th), 1.5)) + 0.8 * N(x * 0.03, z * 0.03) * sm(4, 30, e));
    else {
      h = mix(inner(e), lagoonFloor(x, z), sm(120, 260, e)) + 0.4 * N(x * 0.04 + 3, z * 0.04) * sm(2, 20, e);
      if (e > 140) {   // coral heads in the lagoon, their tops 4.5 m or more under the surface; none in the lane in from the Gate
        const ca = Math.cos(g.th - P.thG), lane = ca > 0 && g.d > P.R0 - 900 ? sm(140, 220, g.d * Math.abs(Math.sin(g.th - P.thG))) : 1;
        const k = sm(0.62, 0.84, N(x * 0.011 + 5 + sd, z * 0.011 - 2)) * lane;
        if (k > 0) h = Math.max(h, mix(h, -6 + 1.2 * N(x * 0.15, z * 0.15), k));
      }
    }
    // the motu: an oval in the ring's own frame (along it by arc length, across it by q)
    if (Math.abs(g.q) < g.hw + 60) for (let i = 0; i < P.motu.length; i++) {
      const m = P.motu[i], da = angDiff(g.th, m.th) * P.R0; if (Math.abs(da) > m.len * 1.3) continue;
      const ac = g.q - m.off, u = da / m.len, MS = MOTU_LOOK[m.i] || MOTU_LOOK[0];
      // p14 (I-08): the three differ: the village motu a broad palm-forested crown, the little motu ragged and scrubby with a
      // bird colony, the windward motu a sand spit tapering away with a brackish pond behind its beach
      const wv = m.w * (1 - MS.taper * sm(0.1, 1, u * MS.dir)), k = 1 - u * u - (ac / wv) ** 2 + MS.rag * N(x * MS.ragF + m.a, z * MS.ragF);
      if (k > -0.25) {
        let land = -0.85 + (m.hmax * MS.hk + 0.85) * Math.pow(sm(-0.05, 0.7, k), 0.85) + 0.35 * fbm(x * 0.06, z * 0.06, 2) * sm(0.3, 0.7, k);
        if (MS.pond) { const pu = (u - MS.pond.u) * m.len, pv = ac + m.w * 0.12, e = Math.hypot(pu / 1.6, pv) / (m.w * MS.pond.r); if (e < 1.4) land = mix(land, -0.35 + 0.1 * N(x * 0.2, z * 0.2), sm(1.4, 0.75, e)); }
        if (land > h) h = land;
      }
    }
    // the Gate: a cut through the ring, flat-floored, from the lagoon floor out to the lee slope. p14 (I-08): its lips are ragged
    // and it flares as it meets the open sea, and two marks stand by it: the reef spur (awash) and the palm islet (GI)
    if (g.q > -g.hw - 320 && g.q < g.hw + 400) {
      const dl = angDiff(g.th, P.thG) * g.d, dp = Math.abs(dl), out = g.q - g.hw, flare = sm(0, 260, out);
      const SP = P.gateSpur, sl = dl * SP.side - SP.lat;   // across the spur's line (m)
      if (out > -25 && out < SP.len && Math.abs(sl) < 26) {
        const tw = 12 * (1 - 0.55 * sm(0, SP.len, out)), top = -0.45 + 0.3 * N(x * 0.08, z * 0.08) - 1.8 * sm(SP.len * 0.6, SP.len, out);
        h = Math.max(h, mix(h, top, sm(tw * 1.6, tw * 0.6, Math.abs(sl + 4 * N(x * 0.03 + 9, z * 0.03)))));
      }
      if (dp < GATE.edge + 120) {
        const ed = GATE.edge + 70 * flare, hw0 = GATE.halfWidth + 30 * sm(40, 300, out);
        const w = (1 - sm(hw0, ed, dp + 9 * N(x * 0.035, z * 0.035) + 4 * N(x * 0.12 + 2, z * 0.12))) * sm(-g.hw - 320, -g.hw - 220, g.q);   // fades out on the lagoon floor
        if (w > 0) h = mix(h, Math.min(h, -GATE.depth + 1.2 * N(x * 0.03 + 4, z * 0.03)), w);
      }
      const mx = x - MR.x, mz = z - MR.z, dm = Math.hypot(mx, mz);   // Manta Rock, a bommie on the pass's flank
      if (dm < MR.r + 4) h = Math.max(h, mix(h, MR.top + 0.6 * N(x * 0.2, z * 0.2), 1 - sm(8, MR.r, dm)));
    }
    const GI = P.gateIslet, gx = x - GI.x, gz = z - GI.z;   // the Gate's palm islet (a small sand cay on the flat)
    if (gx * gx + gz * gz < (GI.r * 1.6) ** 2) {
      const k = 1 - (gx * gx + gz * gz) / (GI.r * GI.r) + 0.15 * N(x * 0.08 + 3, z * 0.08);
      if (k > -0.25) h = Math.max(h, -0.85 + (GI.h + 0.85) * Math.pow(sm(-0.05, 0.75, k), 0.85));
    }
    return edgeBlend(h, g.d, I.r, floor);
  }
  const paint = makeGroundPainter({ sand: '#f7e8c2', sandHi: '#fdf4dc', wet: '#d6bc8e', shallow: '#f1e3bc', reef: '#dcc8a0', deep: '#a19f8c', beach: 16, beachMax: 2.4, grass: '#86c46a', grassDark: '#5aa458' });
  const rubble = S.C('#bc9e7c'), coral = S.C('#dc9c8c'), algae = S.C('#8c9c5c'), trod = S.C('#e4d3a8'), _c = {};
  let worn;   // Brightwater's trodden paths (village.js villageGround), worked out the first time land near it is painted
  function color(x, z, h, ny, out) {
    paint(x, z, h, ny, out);
    if (h > 0.5) {
      if (worn === undefined) worn = villageGround(I, height) || null;
      if (worn) { const k = worn(x, z); if (k > 0) out.lerp(trod, k * 0.7); }
    }
    if (h < -0.2 && h > -7) {   // the reef flat and the coral heads: rubble, pink coral and algae
      const g = geo(x, z, _c);
      if (Math.abs(g.q) < g.hw + 8 || (h > -7 && g.q < -g.hw - 120)) {
        const n = N(x * 0.09, z * 0.09), n2 = N(x * 0.3 + 4, z * 0.3);
        out.lerp(rubble, 0.45 + 0.2 * n).lerp(coral, sm(0.2, 0.6, n2) * 0.45).lerp(algae, sm(0.3, 0.7, -n) * 0.4);
      }
    }
    return out;
  }
  return { height, color, plan: P, geo };
}

/** Each motu's box for tracing its waterline: half size m.len + m.w + 30 round its middle. */
const motuExt = (m) => m.len + m.w + 30;

export function* build(I, ctx) {
  const shp = shape(I), H = shp.height, P = shp.plan;
  // the kit's start with a token extent round the lagoon's middle (no land there), then the waterline motu by motu
  const K = yield* S.beginIsland(I, shp, ctx, { extent: 8, cell: 4 });
  const { sc, rng, obstacles } = K, lines = [];
  for (const m of P.motu) { const r = yield* S.traceLines(H, m, motuExt(m), 2.5, K.pace); lines.push(...r.lines); yield 'trace'; }
  { const r = yield* S.traceLines(H, P.gateIslet, P.gateIslet.r * 1.7, 2, K.pace); lines.push(...r.lines); yield 'trace'; }
  K.lines = lines;
  const sw = yield* S.swashMesh(lines, H, { pace: K.pace, ds: 2.5 }); if (sw) K.group.add(sw);   // ds: the waterline is traced in 2.5 m cells, so a finer ribbon only cut the same straight runs smaller
  yield 'swash';
  yield* S.dressShore(sc, lines, { pace: K.pace, rng, H, obstacles, anchors: K.anchors, rocks: 0.3, rockBias: -0.3, coconuts: true, wrack: 0.28, grass: 'dunegrass', grassH: 1.2, grassK: 0.13,
    rockCols: ['#dccfb4', '#cdbfa3', '#c2b8a2', '#e2d8c2'], seed: 23 });
  swapKey(sc, 'shell', 'shellRing'); swapKey(sc, 'seaweed', 'weedRing');
  yield 'shore';
  // palms on the crown and the lagoon side, salt scrub facing the surf, grass and flowers in the clearings (as Palm Ring's motu)
  // (the counts go by area, thinned when the motu are larger than the default three, so the near group keeps to its budget)
  const palms = [], grove = (x, z) => N(x * 0.028 + 7, z * 0.028 - 2) + 0.35 * N(x * 0.09, z * 0.09);
  const thin = Math.min(1, 28000 / P.motu.reduce((a, m) => a + m.len * m.w, 0));
  yield* prepareVillage(I, H, K.pace);   // Brightwater's plan, measured in slices
  const vClear = villageClear(I, H);   // Brightwater's footprint: no palms or scrub where the village stands (task 2.3)
  for (const m of P.motu) {
    const ext = m.len + 10, box = { x0: m.x - ext, x1: m.x + ext, z0: m.z - ext, z1: m.z + ext }, area = m.len * m.w * thin * (m.i === 0 && vClear.on ? 0.78 : 1);   // less to scatter where the village stands
    const sea = (x, z) => ((x - m.x) * m.nx + (z - m.z) * m.nz) / m.w;   // across the motu: > 0 toward the ocean
    const palmBias = (x, z) => sm(-0.45, 0.15, grove(x, z)) * sm(0.75, 0.2, sea(x, z)) * mix(0.6, 1, m.wind);
    const scrubBias = (x, z) => Math.max(sm(0.0, 0.6, sea(x, z)), 0.35 * sm(0.1, -0.4, grove(x, z)));
    const clearBias = (x, z) => 0.25 + 0.75 * sm(0.1, -0.35, grove(x, z));
    const MS = MOTU_LOOK[m.i] || MOTU_LOOK[0];
    yield* S.scatterLand(sc, rng, box, Math.round(area / 200 * MS.palms), 6000, H, (x, z, h) => {
      if (h < 0.8 || vClear(x, z) || palms.some((p) => Math.abs(p.x - x) < 4.2 && Math.abs(p.z - z) < 4.2)) return null;
      const gx = H(x + 1.5, z) - H(x - 1.5, z), gz = H(x, z + 1.5) - H(x, z - 1.5);
      const p = { key: 'palm' + ((rng() * 4) | 0), ry: Math.atan2(-gz, gx) + (rng() - 0.5) * 1.4, s: 0.8 + rng() * 0.45, dy: -0.1 };
      palms.push({ x, z, y: h, s: p.s }); obstacles.push({ x, z, r: 0.45 }); return p;
    }, undefined, { bias: palmBias, under: false });   // bare sand under the palms (and the triangles for the village to come)
    yield* S.scatterLand(sc, rng, box, Math.round(area / 280 * MS.scrub), 4000, H, (x, z, h) => (h < (MS.scrub > 1 ? 1.0 : 1.4) || vClear(x, z) ? null : { key: rng() < 0.6 ? 'shrubA' : 'shrubB', ry: rng() * TAU, s: (0.7 + rng() * 0.7) * (MS.scrub > 1 ? 1.3 : 1) }), undefined, { bias: MS.scrub > 1 ? undefined : scrubBias });
    yield* S.scatterLand(sc, rng, box, Math.round(area / 240), 3000, H, (x, z, h) => (h < 1.6 || vClear(x, z) ? null : { key: 'fern', ry: rng() * TAU, s: 0.8 + rng() * 0.6 }), undefined, { bias: palmBias });
    yield* S.scatterLand(sc, rng, box, Math.round(area / 110 * MS.grass), 5000, H, (x, z, h) => (h < 1.1 || vClear(x, z) ? null : { key: MS.pond ? (rng() < 0.6 ? 'dunegrass' : 'grass') : rng() < 0.75 ? 'grass' : 'flowers', ry: rng() * TAU, s: 0.8 + rng() * 0.6 }), undefined, { bias: MS.pond ? undefined : clearBias });
    if (MS.birds) K.updaters.push(S.birds(K.group, MS.birds, { x: m.x, z: m.z, y: m.hmax + 14, r: m.len * 0.5, spread: 10 }, mulberry((I.seed || 1) * 37 + m.i)));   // terns over the scrub
    yield 'motu';
  }
  { // the Gate's islet: a few palms leaning out over the pass, the mark a pilot looks for (their own random sequence)
    const gr = mulberry((I.seed || 1) * 977 + 5), GI = P.gateIslet, lean = Math.atan2(P.gate.x - GI.x, P.gate.z - GI.z);
    for (let i = 0; i < 7; i++) {
      const a = gr() * TAU, d = gr() * GI.r * 0.55, x = GI.x + Math.sin(a) * d, z = GI.z + Math.cos(a) * d, h = H(x, z); if (h < 0.9) continue;
      sc.add('palm' + ((gr() * 4) | 0), x, h - 0.1, z, { ry: lean + (gr() - 0.5) * 0.8, s: 0.9 + gr() * 0.35, tilt: 0.16 + gr() * 0.14 });
      palms.push({ x, z, y: h, s: 1 }); obstacles.push({ x, z, r: 0.45 });
    }
    for (let i = 0; i < 9; i++) { const a = gr() * TAU, d = gr() * GI.r * 0.7, x = GI.x + Math.sin(a) * d, z = GI.z + Math.cos(a) * d, h = H(x, z); if (h > 1.1) sc.add(gr() < 0.5 ? 'shrubA' : 'dunegrass', x, h, z, { ry: gr() * TAU, s: 0.7 + gr() * 0.5 }); }
  }
  // fallen coconuts under the palms (their own random sequence, so nothing else moves)
  const lit = mulberry((I.seed || 1) * 613 + 11);
  for (let i = 0; i < palms.length; i++) {
    const p = palms[i], n = 1 + ((lit() * 3) | 0);
    for (let k = 0; k < n; k++) {
      const a = lit() * TAU, d = 0.7 + lit() * 2.6, x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d, h = H(x, z);
      if (h > 0.7) sc.add('coconut', x, h - 0.03, z, { ry: lit() * 6, s: 0.9 + lit() * 0.35, c: S.C(lit() < 0.3 ? '#e6d6a8' : '#ffffff') });
    }
    if ((i & 31) === 31 && K.pace.due()) { yield; K.pace.resume(); }
  }
  yield 'litter';
  yield* dressVillage(K, I);   // Brightwater on the largest motu (task 2.3; only for the record whose first motu is 'brightwater')
  // anchors for the tasks that dress the atoll: the village (2.3), the station and the whale sharks (2.2), the reef (2.1)
  const v = P.motu[0], vin = { x: v.x - v.nx * (v.w + 6), z: v.z - v.nz * (v.w + 6) };   // the village motu's lagoon shore
  K.anchors.lagoon = { x: I.x, z: I.z, r: P.R0 - 160 };
  K.anchors.gate = { x: P.gate.x, z: P.gate.z, heading: P.thG + Math.PI, halfWidth: GATE.halfWidth, depth: GATE.depth };   // heading: the way in
  K.anchors.mantaRock = { x: P.mantaRock.x, y: H(P.mantaRock.x, P.mantaRock.z), z: P.mantaRock.z, r: P.mantaRock.r };
  K.anchors.motu = P.motu.map((m) => ({ id: m.id, name: m.name, x: m.x, z: m.z, th: m.th, len: m.len, w: m.w, hmax: m.hmax }));
  K.anchors.village = { x: vin.x, z: vin.z, motu: 0 };
  K.landmarks.push({ name: `${I.name || 'The atoll'} lagoon`, x: I.x, y: 0, z: I.z }, { name: 'The Gate', x: P.gate.x, y: 0, z: P.gate.z });
  yield 'anchors';
  K.floraClear = (x, z, r) => vClear(x, z) || STORY.stones.some((s) => Math.hypot(s.x - x, s.z - z) < 4 + r) || Math.hypot(x - P.gateIslet.x, z - P.gateIslet.z) < P.gateIslet.r * 1.3 + r;   // flora.js: Brightwater's ground, the stones and the Gate's palm islet (a pilot's mark) stay clear
  return yield* S.finishIsland(K, null);   // the far version comes from buildFar
}

/** Far version: the surf on the reef crest all round (open at the Gate), the motu's own surf and palm groves. The streamed
 *  terrain tiles draw the land and the reef. Cheap: three coarse traces of the motu and a crest line from the plan. */
export function buildFar(I, ctx) { return S.runToEnd(farOnly(I)); }
function* farOnly(I) {
  const shp = shape(I), H = shp.height, P = shp.plan, motuLines = [], fur = [];
  for (const m of P.motu) { const r = yield* S.traceLines(H, m, motuExt(m), 8); motuLines.push(...r.lines); }
  { const r = yield* S.traceLines(H, P.gateIslet, P.gateIslet.r * 1.7, 4); motuLines.push(...r.lines); }
  // the crest: the flat's outer edge, from just past the Gate's north side round to its south side
  const g = {}, crest = [], halfGap = (GATE.edge + 30) / P.gate.R, n = Math.ceil(TAU * P.R0 / 14);
  for (let i = 0; i <= n; i++) {
    const th = P.thG + halfGap + (TAU - 2 * halfGap) * (i / n), sx = Math.sin(th), cx = Math.cos(th), R = P.ringR(cx, sx);
    shp.geo(I.x + sx * R, I.z + cx * R, g);
    const Rc = R + g.hw - 2; crest.push(I.x + sx * Rc, I.z + cx * Rc);
  }
  const lines = [...motuLines, { pts: new Float32Array(crest), closed: false }];
  for (const m of P.motu) {   // a grove per motu (farFur reads I.r for its spacing, so it gets the motu's own size)
    const f = S.farFur({ id: `${I.id}-motu${m.i}`, x: m.x, z: m.z, r: m.len, seed: (I.seed || 1) * 7 + m.i }, shp, { kind: 'palm', count: Math.round(m.len * 0.5), lines: motuLines, rim: 0.5 });
    if (f) fur.push(f);
  }
  { const GI = P.gateIslet, f = S.farFur({ id: `${I.id}-gate`, x: GI.x, z: GI.z, r: GI.r, seed: (I.seed || 1) * 7 + 9 }, shp, { kind: 'palm', count: 7, lines: motuLines, rim: 0.3 }); if (f) fur.push(f); }   // the Gate's palm islet
  const vf = villageFar(I, H); if (vf) fur.push(vf);   // Brightwater's far model (task 2.3)
  return yield* S.farIsland(I, shp, { lines, surfDs: 14, fur: false, extra: fur });
}
