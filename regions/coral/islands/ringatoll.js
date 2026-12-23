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
import { UNDER } from '../grove.js';
import * as THREE from 'three';
import { TAU, N, fbm, sm, mix, profile, edgeBlend, mulberry, angDiff } from '../../../islands/common.js';
import * as S from '../../../shore.js';
import { makeGroundPainter } from '../../../ground-paint.js';
import { ringPlan, GATE } from './plan.js';
import { STORY } from '../story.js';
import { prepareVillage, dressVillage, villageFar, villageClear, villageGround, villagePlan, setShape } from '../village.js';   // Brightwater (task 2.3): its dressing hooks
import { shiftOf } from '../../../places.js';
const { x: OX, z: OZ } = shiftOf('coral-ringwater');   // the ground's noise is read in the metres the island was made in

export { WIND, GATE, ringPlan as plan } from './plan.js';

// Outer faces from the reef flat's outer edge: the windward wall (the Blue Edge) and the gentler lee slope.
const wallW = profile([[0, -0.9], [12, -5], [45, -18], [90, -48], [150, -125], [230, -215], [330, -305], [450, -365], [700, -430]]);
const wallL = profile([[0, -0.9], [20, -5], [70, -16], [160, -38], [300, -95], [500, -185], [800, -285], [1100, -345]]);
// Lagoon side from the flat's inner edge, down to the lagoon floor.
const inner = profile([[0, -0.9], [10, -3.5], [35, -9], [90, -15.5], [180, -19]]);

/** How each motu looks (by its place in the plan: 0 the village motu, 1 the little motu, 2 the windward motu): outline taper toward
 *  one end (dir), raggedness, height, the pond, and the mix of what grows on it (palms, scrub, grass, relative to the old even mix). */
const MOTU_LOOK = [
  { taper: 0, dir: 1, rag: 0.12, ragF: 0.035, hk: 1, pond: null, palms: 1.45, scrub: 0.6, grass: 1, birds: 0, wob: 0.34, hook: [46, 30], spit: [11, 15], ridge: 1.15, low: 1.0, ledge: 0.1, sump: { u: -0.66, r: 17, h: 0.5 } },
  { taper: 0.25, dir: -1, rag: 0.24, ragF: 0.05, hk: 0.85, pond: null, palms: 0.55, scrub: 0.6, grass: 0.6, birds: 16, wob: 0.3, hook: [16, 34], spit: [8, 13], ridge: 0.8, low: 0.7, ledge: -0.1, sump: null },
  { taper: 0.55, dir: 1, rag: 0.08, ragF: 0.03, hk: 0.8, pond: { u: -0.3, r: 0.3 }, palms: 0.55, scrub: 0, grass: 1.2, birds: 0, wob: 0.22, hook: [30, 52], spit: [9, 12], ridge: 1.5, low: 0.45, ledge: 0.35, sump: null },
];
// 22 Dec 2026, what the sea has done to them (motuLand): wob, how unevenly wide a motu is along its length; hook, how far each end bends in
// toward the lagoon (m, the ends at -da and +da); spit, the half width of the bare sand running on from each end; ridge, the storm
// ridge along the ocean side (m over the crown); low, the hollow behind it; ledge, how much of the ocean shore is old reef rock laid
// bare (-1 none to 1 all of it); sump, a low place behind the ridge that is mud at low water and a brackish pool on a high tide.

/** The part of the village motu that keeps the exact ground Brightwater was planned on (village.js): 0 there, 1 well clear of it. */
const villageFree = (m, da, ac) => (m.i === 0 && m.id === 'brightwater' ? Math.max(sm(140, 200, Math.abs(da)), sm(6, 20, ac)) : 1);

const TRACKS = [-6, 322, -258];   // m along the village motu: where the footpath's three tracks come over to the ocean beach (the ledge is broken there)
const RIM_N = 4096, RIMS = new WeakMap();
/**
 * The rim by bearing, once per record (every ground sample reads it): R the flat's centre line, hw its half width as planned
 * (plan.js), hi and ho the half widths the sea has left on the lagoon side (lobes of sand and coral, and notches) and on the ocean
 * side (spurs and grooves), ap how far a sand apron runs out into the lagoon (0..1), hoa the depth of a channel across it. All of it
 * fades out round the Gate, and round the middle of the village motu on the lagoon side, so the pass, the jetty and the berths keep their water.
 * Each block of 64 bearings is worked out the first time a sample falls in it (T.need(i), under a millisecond), so arriving in the region pays
 * for none of it up front; every entry is a function of the record and its own bearing alone, so the order they are asked for in changes nothing.
 */
function rimOf(I, P) {
  let T = RIMS.get(I); if (T) return T;
  T = { R: new Float32Array(RIM_N + 2), hw: new Float32Array(RIM_N + 2), hi: new Float32Array(RIM_N + 2), ho: new Float32Array(RIM_N + 2), ap: new Float32Array(RIM_N + 2), hoa: new Float32Array(RIM_N + 2), wnd: new Float32Array(RIM_N + 2) };
  const v = P.motu[0], village = v.id === 'brightwater', R0 = P.R0;
  // the plan's own slow curves are read at every fourth bearing and drawn through (Catmull-Rom, within a centimetre)
  const NC = RIM_N / 4, cr = new Float64Array(NC), cw = new Float64Array(NC), cd = new Float64Array(NC), have = new Uint8Array(NC), done = new Uint8Array((RIM_N >> 6) + 1);
  const knot = (k) => { if (have[k]) return; have[k] = 1; const th = (k / NC) * TAU - Math.PI, s = Math.sin(th), c = Math.cos(th); cr[k] = P.ringR(c, s); cw[k] = P.flatW(c, s, th); cd[k] = Math.pow(P.windward(th), 1.5); };
  const curve = (A, i) => { const k = i >> 2, f = (i & 3) / 4, a = A[(k + NC - 1) % NC], b = A[k % NC], c = A[(k + 1) % NC], d = A[(k + 2) % NC]; return f ? b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a))) : b; };
  const one = (i, j) => {   // bearing i's values into place j
    for (let q = -1; q < 3; q++) knot(((i >> 2) + q + NC) % NC);
    const th = (i / RIM_N) * TAU - Math.PI, s = Math.sin(th), c = Math.cos(th), X = c * R0, Z = s * R0;
    const dg = Math.abs(angDiff(th, P.thG)) * R0, gk = sm(470, 700, dg), vk = village ? sm(210, 420, Math.abs(angDiff(th, v.th)) * R0) : 1, ki = gk * vk;
    const R = curve(cr, i), hw = curve(cw, i);
    let hoa = 0, delta = 0; const rel = angDiff(th, P.thG);
    for (const H of P.hoa) { let d = Math.abs(rel - H.a); if (d > Math.PI) d = TAU - d; d *= R0; if (d < H.hw * 6) { hoa = Math.max(hoa, H.d * sm(H.hw * 1.25, H.hw * 0.6, d)); delta = Math.max(delta, Math.min(1, H.hw / 22) * sm(H.hw * 5, H.hw * 0.8, d + 14 * N(X * 0.02, Z * 0.02))); } }
    T.R[j] = R; T.hw[j] = hw; T.hoa[j] = hoa;
    T.hi[j] = hw + ki * (24 * N(X * 0.0061 + 3, Z * 0.0061) + 12 * N(X * 0.019, Z * 0.019 + 7) + 5 * N(X * 0.055 + 1, Z * 0.055));
    T.ho[j] = hw + gk * (9 * N(X * 0.0085, Z * 0.0085 - 4) + 12 * sm(-0.35, 0.5, N(X * 0.007 - 6, Z * 0.007)) * N(X * 0.036 + 6, Z * 0.036));
    T.ap[j] = Math.max(ki * sm(0.05, 0.55, N(X * 0.0036 - 8, Z * 0.0036 + 2)), gk * delta);
    T.wnd[j] = curve(cd, i);
  };
  const fill = (b) => { done[b] = 1; const lo = b << 6; if (lo === RIM_N) { one(RIM_N, RIM_N); one(1, RIM_N + 1); return; } for (let i = lo; i <= lo + 64; i++) one(i, i); };   // (a bearing of exactly PI reads one past the end)
  T.need = (i) => { if (!done[i >> 6]) fill(i >> 6); };
  RIMS.set(I, T); return T;
}

// Ringwater's own lighter shells and stranded weed (22 Dec 2026, the near budget): the kit's shell is a 24-triangle dome 7 to 15 cm
// across, and five of the weed tangle's floats are 20-triangle balls 5 cm across. Here a shell is a ribbed 9-triangle fan and a
// float 4 triangles (two of the five floats kept; the weed's blades are the kit's), and a coconut has 10 triangles for the kit's 20. They take the kit's places (swapKey), so nothing moves and no draw call is added.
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
  for (let i = 0; i < 2; i++) b.add(ball, S.mat((r() - 0.5) * 1.2, 0.045, (r() - 0.5) * 0.4, 0, i * 1.3, 0, 0.06), S.C('#8a7a3a'));
  return b.geometry();
}, 'solid2', false, null, 'flat');
S.addProp('nutRing', () => {   // a fallen coconut: a squat 10-triangle nut (the kit's has 20) 30 cm long
  const g = new THREE.BufferGeometry(), P = [], n = 5, R = 0.16;
  for (let i = 0; i < n; i++) { const a = i / n * TAU, c = (i + 1) / n * TAU, p = [Math.sin(a) * R, 0.13, Math.cos(a) * R], q = [Math.sin(c) * R, 0.13, Math.cos(c) * R]; P.push(...p, ...q, 0.02, 0.29, 0, ...q, ...p, 0, -0.03, 0.02); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); return new S.Builder(4).add(g, null, S.C('#6a4a2c'), { jitter: 0.25 }).geometry();
}, 'solid', false, null, 'flat');
/** Give everything placed so far under one prop key to another (same places, turns, sizes and tints). */
function swapKey(sc, from, to) { const l = sc.items.get(from); if (!l) return; sc.items.delete(from); const t = sc.items.get(to); if (t) for (const v of l) t.push(v); else sc.items.set(to, l); }

setShape(shape);   // village.js works out Brightwater's plan from this island's own ground (no import cycle)

/** One shape a record: the terrain field, the island build and the village's own plan (village.js brightwater) share it, and so its tables and plan. */
const SHAPES = new WeakMap();
export function shape(I) { let s = SHAPES.get(I); if (!s) SHAPES.set(I, s = makeShape(I)); return s; }
function makeShape(I) {
  const P = ringPlan(I), Rmax = I.r * 1.6, floor = I.floor ?? -450, sd = (I.seed || 1) * 0.61;
  const shelf = (h) => (h < floor + 6 ? floor + 6 * Math.exp((h - floor) / 6 - 1) : h);   // the outer faces level out on the floor
  const MR = P.mantaRock, G = P.gate;
  const MX = MR.x, MZ = MR.z, MRR = MR.r, MTOP = MR.top;   // (plain numbers: V8 threw height() away again and again on the record's shape)
  const T = rimOf(I, P);
  /** where (x, z) lies on the ring: d, th, q (radial offset from the flat's centre line, > 0 outside), hw (flat half width as planned),
   *  e (metres outside the flat's own edge on that side, negative on it), i and f (the place in the rim table) */
  function geo(x, z, out) {
    const u = x - I.x, v = z - I.z, d = Math.sqrt(u * u + v * v) + 1e-6, th = Math.atan2(u, v), t = (th + Math.PI) * (RIM_N / TAU), i = t | 0, f = t - i; T.need(i); const R = T.R[i] + (T.R[i + 1] - T.R[i]) * f, q = d - R, E = q > 0 ? T.ho : T.hi;
    out.d = d; out.th = th; out.R = R; out.q = q; out.hw = T.hw[i] + (T.hw[i + 1] - T.hw[i]) * f; out.i = i; out.f = f;
    out.e = Math.abs(q) - (E[i] + (E[i + 1] - E[i]) * f); return out;
  }
  const rim = (A, g) => A[g.i] + (A[g.i + 1] - A[g.i]) * g.f;
  const lagoonFloor = (x, z) => Math.max(-28.5, Math.min(-16.5, -22.5 + 4.5 * fbm((x - OX) * 0.0025 + sd, (z - OZ) * 0.0025 - 3, 2) + 1.2 * N((x - OX) * 0.02 + 1, (z - OZ) * 0.02 + sd)));
  const rimAtTh = (A, th) => { let t = (th + Math.PI) * (RIM_N / TAU); if (t < 0) t += RIM_N; else if (t >= RIM_N) t -= RIM_N; const i = t | 0; T.need(i); return A[i] + (A[i + 1] - A[i]) * (t - i); };
  const _m = { ax: 0, wd: 1, k: 0 };
  /** where a place lies on a motu: ax, across it from its (hooked) middle line, > 0 toward the ocean; wd, its half width there on that side; k, 1 on the
   *  crown to about 0.12 at the waterline. The village keeps the old outline exactly (villageFree). */
  function motuAt(m, x, z, da, ac, out) {
    const MS = MOTU_LOOK[m.i] || MOTU_LOOK[0], u = da / m.len, vf = villageFree(m, da, ac), bend = sm(0.55, 1.15, Math.abs(u));
    const ax = ac + MS.hook[u < 0 ? 0 : 1] * bend * bend;
    const wd = m.w * (1 - MS.taper * sm(0.1, 1, u * MS.dir)) * (1 + (ax > 0 && m.i === 0 ? vf * sm(15, 70, Math.abs(da)) : vf) * MS.wob * N(da * 0.0125 + m.i * 9.7, ax > 0 ? 3.3 : 11.8));
    out.ax = ax; out.wd = wd; out.vf = vf; out.k = 1 - u * u - (ax / wd) ** 2 + MS.rag * N((x - OX) * MS.ragF + m.a, (z - OZ) * MS.ragF); return out;
  }
  /** The ground of a motu at (x, z), da along it and ac across it from the middle of its place on the rim; -999 where it has none. */
  // p14 (I-08): the three differ: the village motu a broad palm-forested crown, the little motu ragged and scrubby with a
  // bird colony, the windward motu a sand spit tapering away with a brackish pond behind its beach. Since 22 Dec 2026 each is also a
  // thing the swell built: a storm ridge toward the ocean, a hollow behind it, old reef rock along that shore, sand hooks at the ends.
  function motuLand(m, x, z, da, ac) {
    const MS = MOTU_LOOK[m.i] || MOTU_LOOK[0], u = da / m.len, q = motuAt(m, x, z, da, ac, _m), k = q.k, vf = q.vf;
    let land = -999;
    if (k > -0.25) {
      land = -0.85 + (m.hmax * MS.hk + 0.85) * Math.pow(sm(-0.05, 0.7, k), 0.85) + 0.35 * fbm((x - OX) * 0.06, (z - OZ) * 0.06, 2) * sm(0.3, 0.7, k);
      if (vf > 0) {
        const kin = vf * sm(0.2, 0.55, k), r = (q.ax - 0.64 * q.wd) / (0.16 * q.wd), l = (q.ax - 0.1 * q.wd) / (0.34 * q.wd);
        if (kin > 0) land += kin * (MS.ridge * (0.7 + 0.6 * N(da * 0.024 + 5, m.i * 3.1)) * Math.exp(-r * r) - MS.low * Math.exp(-l * l));
        if (MS.sump) { const b = Math.hypot((u - MS.sump.u) * m.len * 0.6, q.ax - 0.08 * q.wd) / MS.sump.r; if (b < 1.5) land = Math.min(land, mix(land, MS.sump.h + 0.12 * N((x - OX) * 0.2, (z - OZ) * 0.2), sm(1.5, 0.6, b))); }
        if (q.ax > 0 && k < 0.3 && k > -0.2) {   // the ledge of old reef rock along the ocean shore, broken into stretches
          const st = sm(-0.05, 0.2, N(da * 0.017 + m.i * 5.3, 4.4) + MS.ledge) * sm(1.02, 0.85, Math.abs(u)) * vf;
          let gap = 1; if (vf > 0 && m.id === 'brightwater') for (let i = 0; i < 3; i++) { const d = Math.abs(da - TRACKS[i]); if (d < 15) gap = sm(7, 15, d); }
          if (st * gap > 0) land = Math.max(land, mix(-0.85, 0.3 + 0.13 * N((x - OX) * 0.33, (z - OZ) * 0.33), st * gap * sm(0, 0.045, k + 0.13 + 0.09 * N(da * 0.09, 1.7))));
        }
      }
      if (MS.pond) { const pu = (u - MS.pond.u) * m.len, pv = ac + m.w * 0.12, e = Math.hypot(pu / 1.6, pv) / (m.w * MS.pond.r); if (e < 1.4) land = mix(land, -0.35 + 0.1 * N((x - OX) * 0.2, (z - OZ) * 0.2), sm(1.4, 0.75, e)); }
    }
    const au = Math.abs(u);
    if (au > 0.8) {   // the sand spit running on from each end, bending in with it: dry at its root, awash past its tip
      const ws = MS.spit[u < 0 ? 0 : 1] * (1 - 0.55 * sm(0.9, 1.2, au)) * (1 + 0.3 * N(da * 0.05, 2.2)), d = (q.ax + 4 * N(da * 0.022 + m.i, 6.1)) / ws;
      if (d * d < 4) land = Math.max(land, mix(-1, mix(1.15, -0.3, sm(0.96, 1.15, au)), sm(0.8, 0.93, au) * sm(1.29, 1.17, au)) + 0.12 * N(da * 0.06, 8.8) - 0.55 * d * d);
    }
    return land;
  }
  const _g = {};
  function height(x, z) {
    const dx = x - I.x, dz = z - I.z; if (dx * dx + dz * dz > Rmax * Rmax) return null;
    const g = geo(x, z, _g), e = g.e;
    let h;
    if (e <= 0) h = -0.85 + 0.2 * N((x - OX) * 0.05, (z - OZ) * 0.05) - 0.2 * sm(-8, 0, e);   // the reef flat, awash at low water
    else if (g.q > 0) h = shelf(mix(wallL(e), wallW(e), T.wnd[g.i]) + 0.8 * N((x - OX) * 0.03, (z - OZ) * 0.03) * sm(4, 30, e));
    else {
      const run = 48 * rim(T.ap, g), fall = 1.3 * sm(0, 16, run), top = e < run ? -0.9 - fall * e / run : inner(e - run) - (fall > 0 ? fall * Math.exp((run - e) / 50) : 0);   // a sand apron, then the slope
      h = (e > 260 ? lagoonFloor(x, z) : e < 120 ? top : mix(top, lagoonFloor(x, z), sm(120, 260, e))) + 0.4 * N((x - OX) * 0.04 + 3, (z - OZ) * 0.04) * sm(2, 20, e);
      if (e > 140) {   // coral heads in the lagoon, their tops 4.5 m or more under the surface; none in the lane in from the Gate
        const ca = Math.cos(g.th - P.thG), lane = ca > 0 && g.d > P.R0 - 900 ? sm(140, 220, g.d * Math.abs(Math.sin(g.th - P.thG))) : 1;
        const k = sm(0.62, 0.84, N((x - OX) * 0.011 + 5 + sd, (z - OZ) * 0.011 - 2)) * lane;
        if (k > 0) h = Math.max(h, mix(h, -6 + 1.2 * N((x - OX) * 0.15, (z - OZ) * 0.15), k));
      }
    }
    if (e < 30) {   // the hoa: channels across the flat, winding a little
      const w = rimAtTh(T.hoa, g.th + (7 * Math.sin(g.q * 0.031) + 5 * Math.sin(g.q * 0.083 + 2)) / P.R0) * sm(30, 0, e);
      if (w > 0.05) h = Math.min(h, mix(h, -w + 0.12 * N((x - OX) * 0.07 + 2, (z - OZ) * 0.07), sm(0.05, 0.6, w)));
    }
    // the motu: an oval in the ring's own frame (along it by arc length, across it by q)
    if (Math.abs(g.q) < g.hw + 60) for (let i = 0; i < P.motu.length; i++) {
      const m = P.motu[i], da = angDiff(g.th, m.th) * P.R0; if (Math.abs(da) > m.len * 1.3) continue;
      const land = motuLand(m, x, z, da, g.q - m.off); if (land > h) h = land;
    }
    // the Gate: a cut through the ring, flat-floored, from the lagoon floor out to the lee slope. p14 (I-08): its lips are ragged
    // and it flares as it meets the open sea, and two marks stand by it: the reef spur (awash) and the palm islet (GI)
    if (g.q > -g.hw - 320 && g.q < g.hw + 400) {
      const dl = angDiff(g.th, P.thG) * g.d, dp = Math.abs(dl), out = g.q - g.hw, flare = sm(0, 260, out);
      const SP = P.gateSpur, sl = dl * SP.side - SP.lat;   // across the spur's line (m)
      if (out > -25 && out < SP.len && Math.abs(sl) < 26) {
        const tw = 12 * (1 - 0.55 * sm(0, SP.len, out)), top = -0.45 + 0.3 * N((x - OX) * 0.08, (z - OZ) * 0.08) - 1.8 * sm(SP.len * 0.6, SP.len, out);
        h = Math.max(h, mix(h, top, sm(tw * 1.6, tw * 0.6, Math.abs(sl + 4 * N((x - OX) * 0.03 + 9, (z - OZ) * 0.03)))));
      }
      if (dp < GATE.edge + 120) {
        const ed = GATE.edge + 70 * flare, hw0 = GATE.halfWidth + 30 * sm(40, 300, out);
        const w = (1 - sm(hw0, ed, dp + 9 * N((x - OX) * 0.035, (z - OZ) * 0.035) + 4 * N((x - OX) * 0.12 + 2, (z - OZ) * 0.12))) * sm(-g.hw - 320, -g.hw - 220, g.q);   // fades out on the lagoon floor
        if (w > 0) h = mix(h, Math.min(h, -GATE.depth + 1.2 * N((x - OX) * 0.03 + 4, (z - OZ) * 0.03)), w);
      }
      const mx = x - MX, mz = z - MZ, dm = Math.hypot(mx, mz);   // Manta Rock, a bommie on the pass's flank
      if (dm < MRR + 4) h = Math.max(h, mix(h, MTOP + 0.6 * N((x - OX) * 0.2, (z - OZ) * 0.2), 1 - sm(8, MRR, dm)));
    }
    const GI = P.gateIslet, gx = x - GI.x, gz = z - GI.z;   // the Gate's palm islet (a small sand cay on the flat)
    if (gx * gx + gz * gz < (GI.r * 1.6) ** 2) {
      const nx = P.gate.nx, nz = P.gate.nz, du = gx * nz - gz * nx, dv = gx * nx + gz * nz;   // longer along the rim than across it, ragged, a little tail of sand to the lagoon
      const k = 1 - (du * du * 0.72 + dv * dv * (dv < 0 ? 1.0 : 1.5)) / (GI.r * GI.r) + 0.32 * N((x - OX) * 0.058 + 3, (z - OZ) * 0.058);
      if (k > -0.25) h = Math.max(h, -0.85 + (GI.h + 0.85) * Math.pow(sm(-0.05, 0.75, k), 0.85));
    }
    return edgeBlend(h, g.d, I.r, floor);
  }
  const paint = makeGroundPainter({ at: { x: OX, z: OZ }, sand: '#f7e8c2', sandHi: '#fdf4dc', wet: '#d6bc8e', shallow: '#f1e3bc', reef: '#dcc8a0', deep: '#a19f8c', beach: 16, beachMax: 2.4, grass: '#86c46a', grassDark: '#5aa458' });
  // ---- the footpath of the village motu -------------------------------------------------------------------------------------------
  // One trodden line along the lagoon side, 12 m in from the water, carrying on from both ends of the village's own path to the sand
  // at the motu's two tips, and three tracks across to the ocean beach: over the ridge by the village lookout, and one toward each end.
  // Worked out from the ground the first time it is asked for: at(da) is the line's place across the motu, k(da, ac) how trodden (0..1).
  let _trail;
  const toXZ = (m, da, ac) => { const th = m.th + da / P.R0, sx = Math.sin(th), cx = Math.cos(th), R = P.ringR(cx, sx) + m.off + ac; return { x: I.x + sx * R, z: I.z + cx * R }; };
  function trail() {
    if (_trail !== undefined) return _trail;
    const m = P.motu[0]; if (m.id !== 'brightwater') return _trail = null;
    // each entry of the line is worked out when it is first read (raw: from the ground; F: smoothed, and drawn to the village's own path)
    const MS = MOTU_LOOK[0], st = 6, half = Math.ceil(m.len * 1.04 / st), n = 2 * half + 1, raw = new Float32Array(n).fill(NaN), F = new Float32Array(n).fill(NaN), g = {};
    const rawAt = (j) => {
      if (raw[j] === raw[j]) return raw[j];
      const da = (j - half) * st, au = Math.abs(da / m.len), bend = sm(0.55, 1.15, au), mid = -MS.hook[da < 0 ? 0 : 1] * bend * bend;
      const wet = (q) => { const p = toXZ(m, da, mid - 2 * q); return height(p.x, p.z) < 0.3; };
      let k = 1; while (k < 45 && !wet(k)) k += 4; if (k > 45) k = 45; let ac = k;   // the last dry place within 90 m, in 2 m steps: found by strides of 8 m, then back over the last one
      for (let q = Math.max(1, k - 3); q <= k; q++) if (wet(q)) { ac = q - 1; break; }
      ac = mid - 2 * ac;
      return raw[j] = mix(Math.min(mid, ac + 12), mid, sm(0.78, 0.92, au)), raw[j];
    };
    const smooth = (j) => { let v = 0, w = 0; for (let k = -4; k <= 4; k++) if (j + k >= 0 && j + k < n) { v += rawAt(j + k); w++; } return v / w; };
    const between = (f, da) => { const t = Math.max(0, Math.min(n - 1.001, da / st + half)), i = t | 0, a = f(i); return a + (f(i + 1) - a) * (t - i); };
    const vpl = villagePlan(I, height), offs = [0, 0], ends = [-1, 1].map((sd, i) => {   // it leaves the village exactly where the village's own path stops
      const p = vpl ? vpl.pathAt(90 * sd) : null; if (!p) return 90 * sd;
      geo(p.x, p.z, g); const e = angDiff(g.th, m.th) * P.R0; offs[i] = g.q - m.off - between(smooth, e); return e;
    });
    const lineAt = (j) => { if (F[j] === F[j]) return F[j]; const da = (j - half) * st, i = da < 0 ? 0 : 1; F[j] = smooth(j) + (da ? offs[i] * sm(70, 0, Math.abs(da) - Math.abs(ends[i])) : 0); return F[j]; };
    const at = (da) => between(lineAt, da);
    const lane = vpl && vpl.lane, cross = TRACKS.map((da, i) => ({ da, from: i ? at(da) : lane ? lane.from : -25, to: [62, 54, 58][i], line: i ? null : lane }));   // the middle one is the village's own way to the lookout (village.js lane), carried on to the sand
    const crossDa = (c, ac) => c.line ? c.line.s(ac) : c.da + 5 * Math.sin(ac * 0.07 + c.da) * sm(c.from, c.from + 15, ac);
    for (const c of cross) { let ac = 30; for (; ac < c.to; ac += 1) { const p = toXZ(m, crossDa(c, ac), ac); if (height(p.x, p.z) < 0.8) break; } c.to = ac; }   // to the top of the ocean beach
    const k = (da, ac) => {
      let v = 0; const a = Math.abs(da);
      if ((da > ends[1] - 1 || da < ends[0] + 1) && a < m.len * 1.03) { const d = Math.abs(ac - at(da)); if (d < 1.5) v = sm(1.5, 0.7, d); }
      for (const c of cross) if (ac > c.from - 1 && ac < c.to && Math.abs(da - c.da) < 8) { const d = Math.abs(da - crossDa(c, ac)); if (d < 1.4) v = Math.max(v, sm(1.4, 0.65, d)); }
      return v;
    };
    // within r metres of a line of it (for what must be kept clear)
    const near = (x, z, r) => { geo(x, z, g); if (Math.abs(g.q) > g.hw) return false; const da = angDiff(g.th, m.th) * P.R0, ac = g.q - m.off; if (Math.abs(da) > m.len * 1.06) return false;
      return ((da > ends[1] || da < ends[0]) && Math.abs(ac - at(da)) < r) || cross.some((c) => ac > c.from - r && ac < c.to && Math.abs(da - crossDa(c, ac)) < r); };
    return _trail = { m, at, cross, crossDa, ends, near, k, xz: (da, ac) => toXZ(m, da, ac), half: m.len * 1.02 };
  }
  // ---- the ground's colours (one colour a vertex, 1 m apart on the finest tiles, so nothing here is drawn finer than about 2 m) --------
  const col = Object.fromEntries(Object.entries({ rubble: '#b3967a', rubbleHi: '#d8ccb6', rubbleLo: '#9c8b7c', coral: '#d8917f', algae: '#8a9a58', sandy: '#f4e7c2', weed: '#7c9458', ledge: '#8f8271', ledgeHi: '#b8a78c',
    litter: '#8f7a52', mud: '#6f5f45', sedge: '#8aa055', trod: '#e6d3a4', edge: '#a88d60', yard: '#f0e0b8', yardLo: '#d9c492', isle: '#7cb85c', isleD: '#569848', soil: '#6a5238', ash: '#8b7f72' }).map(([k, v]) => [k, S.C(v)]));
  const _c = {}, _q = {}, _t = S.C('#000000'), _u = S.C('#000000');
  let worn, vp;   // Brightwater's trodden paths (village.js villageGround) and its plan, worked out the first time land near it is painted
  function color(x, z, h, ny, out) {
    paint(x, z, h, ny, out);
    if (h < -7 || h > 8) return out;
    const g = geo(x, z, _c);
    if (g.e > 45 && (g.q > 0 || g.e < 120)) return out;
    if (h > -0.05) {   // the motu
      for (let i = 0; i < P.motu.length; i++) {
        const m = P.motu[i], da = angDiff(g.th, m.th) * P.R0, ac = g.q - m.off; if (Math.abs(da) > m.len * 1.25) continue;
        const MS = MOTU_LOOK[m.i] || MOTU_LOOK[0], q = motuAt(m, x, z, da, ac, _q), r = q.ax / q.wd, n = N((x - OX) * 0.47, (z - OZ) * 0.47), gv = N((x - OX) * 0.028 + 7, (z - OZ) * 0.028 - 2);   // gv: the palms' own groves (build)
        const rb = q.vf * sm(0.4, 0.58, r + 0.13 * n) * sm(0.7, 1.3, h);   // the storm ridge: coral rubble, pale and grey, thrown up by the sea
        if (h > 0.9) {
          const lt = sm(-0.35, 0.2, gv + 0.25 * n) * sm(0.7, 0.3, r) * sm(1.6, 2.4, h) * m.wind;   // brown litter and bare soil under the palms
          if (lt > 0) out.lerp(col.litter, lt * (0.42 + 0.3 * n));
          if (q.k > 0.32) { const dm = sm(2.0, 1.35, h) * (MS.pond || MS.sump ? 1 : 0.4); if (dm > 0) out.lerp(n > 0.1 ? col.sedge : col.mud, dm * 0.8); }   // the damp hollow's rim
        } else if (MS.sump && q.k > 0.4) out.lerp(col.mud, 0.75 + 0.2 * n);
        if (rb > 0) out.lerp(_t.copy(col.rubble).lerp(n > 0 ? col.rubbleHi : col.rubbleLo, Math.min(1, Math.abs(n) * 1.6 + 0.25)), rb * 0.8);
        if (r > 0.55 && h < 0.62 && q.k < 0.3 && ny > 0.9) out.lerp(_t.copy(col.ledge).lerp(col.ledgeHi, sm(-0.4, 0.5, n)), 0.75 * sm(0.62, 0.45, h) * sm(0.05, 0.2, h) * sm(1.05, 0.9, Math.abs(da / m.len)));   // the ledge of old reef rock
        if (m.i !== 0 || h < 0.5) return out;
        const T = trail(), a = Math.abs(da); let w = T ? T.k(da, ac) : 0;
        if (a < 140 && ac < -4) {   // Brightwater: swept coral sand with islands of grass left standing, darker soil where things grow or burn
          if (worn === undefined) { worn = villageGround(I, height) || null; vp = worn ? villagePlan(I, height) : null; }
          if (worn) {
            const yd = sm(136, 104, a) * sm(-10, -24, ac + 5 * n) * sm(0.7, 1.1, h);
            if (a < 104 && ac < -24) w = Math.max(w, worn(x, z));   // (none of the village's own paths reach further in than the meeting house, at -31)
            if (yd > 0) {
              // open swept ground round the green and the houses; the grass keeps to a ragged verge either side of the path (dp: metres off it) and
              // to broad islands, and closes up toward the palms
              const dg = Math.hypot(x - vp.centre.x, z - vp.centre.z), lq = vp.frame.loc(x, z), dp = lq.c - vp.shoreC(lq.s) - 12, open = sm(-28, -46, ac), verge = dp > 0 ? sm(1.5, 3.2, dp) * sm(10, 6.5, dp) : sm(-1.5, -2.6, dp) * sm(-7, -5, dp), gi = N((x - OX) * 0.085 + 3, (z - OZ) * 0.085) + 0.16 * n - 0.6 * w - 0.42 * open + 0.3 * sm(-40, -22, ac) + 0.62 * verge - 0.7 * sm(16, 8, dg);
              const gk = sm(-0.06, 0.05, gi);   // a crisp edge: it turns within a cell or two
              _t.copy(col.yard).lerp(col.yardLo, sm(-0.3, 0.6, n) * 0.6).lerp(col.trod, 0.35 * sm(-0.16, -0.05, gi));   // sand, scuffed darker in places, bare along the grass
              if (dg < 15) _t.multiplyScalar(1 + 0.06 * Math.sin(dg * 1.45) * sm(15, 9, dg));   // rake marks, ring within ring round the green
              if (gk > 0) _t.lerp(_u.copy(col.isleD).lerp(col.isle, sm(-0.25, 0.3, n)), gk * 0.92);
              out.lerp(_t, yd * 0.94);
              for (const [p, R, c] of [[vp.taro, 8.5, col.soil], [vp.oven, 3.2, col.ash], [vp.fire, 2.4, col.ash]]) { const d = Math.hypot(x - p.x, z - p.z); if (d < R) out.lerp(c, 0.72 * sm(R, R * 0.6, d + 0.8 * n)); }
            }
          }
        }
        if (w > 0) { const ed = 4 * w * (1 - w); out.lerp(col.trod, Math.min(1, w * 1.05) * 0.88); if (ed > 0.3) out.lerp(col.edge, (ed - 0.3) * 0.5); }   // trodden pale, its edges darker
        return out;
      }
      return out;
    }
    if (h > -0.2) return out;
    const n = N((x - OX) * 0.3 + 4, (z - OZ) * 0.3);
    if (g.e > 45) {   // the lagoon's coral heads
      const nb = N((x - OX) * 0.09, (z - OZ) * 0.09); return out.lerp(col.rubble, 0.45 + 0.2 * nb).lerp(col.coral, sm(0.2, 0.6, n) * 0.45).lerp(col.algae, sm(0.3, 0.7, -nb) * 0.4);
    }
    // the reef flat, from the sea to the lagoon: the pink and ochre lip the surf breaks on, tongues of rubble the storms have thrown
    // back from it, sand and weed, and the lagoon's own coral edge; streaked across the flat, the way the water runs
    const hw = Math.abs(g.q) - g.e, t = g.q / hw, s = g.th * P.R0, na = 0.7 * N(s * 0.021, g.q * 0.013 + 9) + 0.45 * N(s * 0.052, g.q * 0.019 - 5), nb = N((x - OX) * 0.017 + 2, (z - OZ) * 0.017);
    const rub = sm(-0.02, 0.3, t - 0.36 - 0.5 * na + 0.1 * n) * sm(45, 20, g.e), lip = sm(0.78, 0.95, t + 0.07 * n) * sm(45, 14, g.e), wd = sm(0.1, 0.42, nb + 0.35 * n) * sm(0.5, 0.2, t) * sm(30, -8, g.e), lag = sm(-0.88, -0.98, t + 0.08 * n) * sm(24, 6, g.e);
    out.lerp(col.sandy, 0.5 * (1 - rub) * sm(20, 0, g.e));
    if (rub > 0) out.lerp(_t.copy(col.rubble).lerp(col.rubbleLo, sm(-0.1, 0.5, n)), rub * 0.72);
    if (wd > 0) out.lerp(col.weed, wd * 0.7);
    if (lip > 0) out.lerp(_t.copy(col.coral).lerp(col.algae, sm(0.15, -0.3, n)), lip * 0.6);
    if (lag > 0) out.lerp(n > 0.1 ? col.coral : col.rubble, lag * 0.55);
    { const c = T.hoa[g.i]; if (c > 0.2 && h < -0.95) out.lerp(col.sandy, 0.8 * sm(0.2, 0.9, c) * sm(-0.95, -1.2, h) * sm(40, 5, g.e)); }   // clean sand on the floor of a channel
    return out;
  }
  return { height, color, plan: P, geo, trail, motuAt, toXZ };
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
  const sw = yield* S.swashMesh(lines, H, { pace: K.pace, ds: 3.5 }); if (sw) K.group.add(sw);   // ds: the waterline is traced in 2.5 m cells, so a finer ribbon only cut the same straight runs smaller
  yield 'swash';
  yield* S.dressShore(sc, lines, { at: [OX, OZ], pace: K.pace, rng, H, obstacles, anchors: K.anchors, rocks: 0.3, rockBias: -0.3, coconuts: true, wrack: 0.28, grass: 'dunegrass', grassH: 1.2, grassK: 0.11,
    rockCols: ['#dccfb4', '#cdbfa3', '#c2b8a2', '#e2d8c2'], seed: 23 });
  swapKey(sc, 'shell', 'shellRing'); swapKey(sc, 'seaweed', 'weedRing');
  yield 'shore';
  // palms on the crown and the lagoon side, salt scrub facing the surf, grass and flowers in the clearings (as Palm Ring's motu)
  // (the counts go by area, thinned when the motu are larger than the default three, so the near group keeps to its budget)
  const tall = (x, z) => 1 + 0.75 * sm(0.45, 0.75, Math.abs(Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1);   // (two palms in five are old ones that stand half as high again: the skyline a pilot steers for)
  const palms = [], grove = (x, z) => N((x - OX) * 0.028 + 7, (z - OZ) * 0.028 - 2) + 0.35 * N((x - OX) * 0.09, (z - OZ) * 0.09);
  const thin = Math.min(1, 28000 / P.motu.reduce((a, m) => a + m.len * m.w, 0));
  yield* prepareVillage(I, H, K.pace);   // Brightwater's plan, measured in slices
  yield 'trail'; const TR = shp.trail(), offTrail = (x, z, r) => !(TR && TR.near(x, z, r));
  if (TR) {   // no shore rock or log lies across the footpath
    for (const key of ['rockA', 'rockB', 'rockC', 'slab', 'driftwood', 'pebbles']) { const l = sc.items.get(key); if (!l) continue; let w = 0; for (let i = 0; i < l.length; i += 13) if (offTrail(l[i], l[i + 2], 0.8 + 1.5 * l[i + 4])) { for (let k = 0; k < 13; k++) l[w + k] = l[i + k]; w += 13; } l.length = w; }
    for (const key of ['rockA', 'slab']) { const l = sc.items.get(key), to = sc.items.get('rockB'); if (l && to && l.length > 11 * 13) to.push(...l.splice(11 * 13)); }   // (a dozen of a kind would cast from a shadow set of its own: one more draw call)
    let w = 0; for (const o of obstacles) if (offTrail(o.x, o.z, 0.8 + 1.4 * o.r)) obstacles[w++] = o; obstacles.length = w;
  }
  { const vp = villagePlan(I, H), sl = vp && vp.shed.slip; if (sl) {   // no boulder or driftwood on the canoe slip, nor where a hull is run down it
    const off = (x, z, r) => Math.hypot(x - sl.x, z - sl.z) > 4 + r;
    for (const key of ['rockA', 'rockB', 'rockC', 'slab', 'driftwood']) { const l = sc.items.get(key); if (!l) continue; let w = 0; for (let i = 0; i < l.length; i += 13) if (off(l[i], l[i + 2], 0.6 * l[i + 4])) { for (let k = 0; k < 13; k++) l[w + k] = l[i + k]; w += 13; } l.length = w; }
    let w = 0; for (const o of obstacles) if (off(o.x, o.z, o.r)) obstacles[w++] = o; obstacles.length = w; } }
  const vClear0 = villageClear(I, H), vClear = Object.assign((x, z) => vClear0(x, z) || !offTrail(x, z, 1.7), { on: vClear0.on });   // Brightwater's footprint: no palms or scrub where the village stands (task 2.3)
  for (const m of P.motu) {
    const ext = m.len + 10, box = { x0: m.x - ext, x1: m.x + ext, z0: m.z - ext, z1: m.z + ext }, area = m.len * m.w * thin * (m.i === 0 && vClear.on ? 0.78 : 1);   // less to scatter where the village stands
    const sea = (x, z) => ((x - m.x) * m.nx + (z - m.z) * m.nz) / m.w;   // across the motu: > 0 toward the ocean
    const palmBias = (x, z) => sm(-0.45, 0.15, grove(x, z)) * sm(0.75, 0.2, sea(x, z)) * mix(0.6, 1, m.wind);
    const scrubBias = (x, z) => Math.max(sm(0.0, 0.6, sea(x, z)), 0.35 * sm(0.1, -0.4, grove(x, z)));
    const clearBias = (x, z) => 0.25 + 0.75 * sm(0.1, -0.35, grove(x, z));
    const MS = MOTU_LOOK[m.i] || MOTU_LOOK[0];
    yield* S.scatterLand(sc, rng, box, Math.round(area / 200 * MS.palms), 6000, H, (x, z, h) => {
      if (h < 0.8 || vClear(x, z) || !offTrail(x, z, 2.4) || palms.some((p) => Math.abs(p.x - x) < 4.2 && Math.abs(p.z - z) < 4.2)) return null;
      const gx = H(x + 1.5, z) - H(x - 1.5, z), gz = H(x, z + 1.5) - H(x, z - 1.5);
      const p = { key: 'palm' + ((rng() * 4) | 0), ry: Math.atan2(-gz, gx) + (rng() - 0.5) * 1.4, s: (0.8 + rng() * 0.45) * tall(x, z), dy: -0.1 };
      palms.push({ x, z, y: h, s: p.s }); obstacles.push({ x, z, r: 0.45 }); return p;
    }, undefined, { bias: palmBias, under: false, ...(m.i === 0 ? { clump: 0.36, clumpR: 20 } : null) });   // bare sand under the palms (and the triangles for the village to come)
    yield* S.scatterLand(sc, rng, box, Math.round(area / 280 * MS.scrub), 4000, H, (x, z, h) => (h < (MS.scrub > 1 ? 1.0 : 1.4) || vClear(x, z) ? null : { key: rng() < (m.i ? 1 : 0.6) ? 'shrubA' : 'shrubB', ry: rng() * TAU, s: (0.7 + rng() * 0.7) * (MS.scrub > 1 ? 1.3 : 1) }), undefined, { bias: MS.scrub > 1 ? undefined : scrubBias });
    yield* S.scatterLand(sc, rng, box, Math.round(area / (m.i ? 900 : 240)), 3000, H, (x, z, h) => (h < 1.6 || vClear(x, z) ? null : { key: 'fern', ry: rng() * TAU, s: 0.8 + rng() * 0.6 }), undefined, { bias: palmBias });
    yield* S.scatterLand(sc, rng, box, Math.round(area / 110 * MS.grass), 5000, H, (x, z, h) => (h < 1.1 || vClear(x, z) ? null : { key: MS.pond ? (rng() < 0.6 ? 'dunegrass' : 'grass') : rng() < 0.75 ? 'grass' : 'flowers', ry: rng() * TAU, s: 0.8 + rng() * 0.6 }), undefined, { bias: MS.pond ? undefined : clearBias });
    if (MS.birds) K.updaters.push(S.birds(K.group, MS.birds, { x: m.x, z: m.z, y: m.hmax + 14, r: m.len * 0.5, spread: 10 }, mulberry((I.seed || 1) * 37 + m.i)));   // terns over the scrub
    yield 'motu';
  }
  { // the Gate's islet: a few palms leaning out over the pass, the mark a pilot looks for (their own random sequence)
    const gr = mulberry((I.seed || 1) * 977 + 5), GI = P.gateIslet, lean = Math.atan2(P.gate.x - GI.x, P.gate.z - GI.z);
    for (let i = 0; i < 15; i++) {
      const a = gr() * TAU, d = gr() * GI.r * 0.68, x = GI.x + Math.sin(a) * d, z = GI.z + Math.cos(a) * d, h = H(x, z); if (h < 0.9) continue;
      sc.add('palm' + ((gr() * 4) | 0), x, h - 0.1, z, { ry: lean + (gr() - 0.5) * 0.8, s: 1.35 + gr() * 0.5, tilt: 0.16 + gr() * 0.14 });
      palms.push({ x, z, y: h, s: 1 }); obstacles.push({ x, z, r: 0.45 });
    }
    for (let i = 0; i < 9; i++) { const a = gr() * TAU, d = gr() * GI.r * 0.7, x = GI.x + Math.sin(a) * d, z = GI.z + Math.cos(a) * d, h = H(x, z); if (h > 1.1) sc.add(gr() < 0.5 ? 'shrubA' : 'dunegrass', x, h, z, { ry: gr() * TAU, s: 0.7 + gr() * 0.5 }); }
  }
  { // the two wild motu's hedge: beach naupaka and tree heliotrope crowd the crest of the ocean beach in broken runs, waist high at the salt side and
    // over a man's head behind, with grey driftwood thrown in against their feet (their own random sequence)
    const hr = mulberry((I.seed || 1) * 419 + 7);
    for (const m of P.motu) if (m.i > 0) for (const sd of [1, -1]) for (let da = -m.len * 0.94; da < m.len * 0.94; da += 5.6 + hr() * 2.8) {
      const run = N(da * 0.021 + m.i * 5.3, sd * 3.1); if (run < (sd > 0 ? -0.18 : 0.16)) continue;   // gaps where the sand runs through
      let ac = 0; while (Math.abs(ac) < m.w * 1.8) { const o = shp.toXZ(m, da, ac + sd * 1.5); if (H(o.x, o.z) < 1.35) break; ac += sd * 1.5; }
      const back = hr() < 0.4 ? 3.2 + hr() * 3 : 0, p = shp.toXZ(m, da, ac - sd * (1.6 + hr() * 1.4 + back)), h = H(p.x, p.z); if (h < 1.1 || vClear(p.x, p.z) || S.slopeAt(H, p.x, p.z) > 0.4) continue;
      const tall = back && run > 0.05; sc.add('shrubA', p.x, h - 0.08, p.z, { ry: hr() * TAU, s: (tall ? 1.7 : 1.3) + hr() * 0.6, sy: tall ? 1.15 : 0.8, c: S.C(['#d6e6b4', '#e6eec8', '#c4dca4'][(hr() * 3) | 0]) });
      if (tall) obstacles.push({ x: p.x, z: p.z, r: 0.5 });
      if (sd > 0 && hr() < 0.13) { const o = shp.toXZ(m, da, ac + 1.2), y = H(o.x, o.z); if (y > 0.7) sc.addOn(H, 'driftwood', o.x, o.z, { ry: Math.atan2(m.nx, m.nz) + Math.PI / 2 + (hr() - 0.5) * 0.7, s: 0.9 + hr() * 0.6, sink: 0.15 }); }
      if (K.pace.due()) { yield; K.pace.resume(); }
    }
    yield 'hedge';
  }
  yield* dressMotu(K, shp, palms);   // rubble on the storm ridges, blocks on the reef, palms over the water, and what stands along the footpath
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
  const v0 = P.motu[0], kept = v0.id === 'brightwater' ? (x, z) => Math.hypot(x - v0.x, z - v0.z) < 185 && N((x - OX) * 0.045 + 3, (z - OZ) * 0.045 + 8) > 0 : () => false;   // round the village the thickets are cut back to stands (and their near models with them)
  K.floraClear = (x, z, r) => vClear(x, z) || kept(x, z) || !offTrail(x, z, 1.5 + r) || K.anchors.sights.some((s) => Math.hypot(s.x - x, s.z - z) < s.r + r) || STORY.stones.some((s) => Math.hypot(s.x - x, s.z - z) < 4 + r) || Math.hypot(x - P.gateIslet.x, z - P.gateIslet.z) < P.gateIslet.r * 1.3 + r;   // flora.js: Brightwater's ground, the stones and the Gate's palm islet (a pilot's mark) stay clear
  UNDER.clear = (x, z, r) => vClear(x, z) || !offTrail(x, z, 1.1 + r) || K.anchors.sights.some((s) => Math.hypot(s.x - x, s.z - z) < s.r + r) || STORY.stones.some((s) => Math.hypot(s.x - x, s.z - z) < 4 + r);   // grove.js
  yield* bakeProps(K.builder, K.pace);
  const res = yield* S.finishIsland(K, null);   // the far version comes from buildFar
  // the coconuts take their lighter nut here, not by key: flora.js sets its seedlings beside the fallen 'coconut's as the island is finished
  for (const o of res.group.children) if (o.name === 'isle-coconut') { o.geometry = S.libGeo('nutRing').geo; res.stats.near = S.stats(res.group); }
  return res;
}

/**
 * The merged props' arrays made ready in slices (finishIsland turns them into the mesh in one step, which was the build's longest): positions,
 * colours and the flat face normals of what is in builder b so far. Anything a finishing hook adds after this is put on the end.
 */
function* bakeProps(b, pace) {
  if (b.lf.length) return;   // (leaf cards carry normals of their own: the kit's way)
  const n0 = b.pos.length, A = [0, 1, 2].map(() => new Float32Array(n0));
  const run = ([P, C, M], i0, i1) => {
    const p = b.pos, c = b.col;
    for (let i = i0; i < i1; i += 9) {
      for (let k = i; k < i + 9; k++) { P[k] = p[k]; C[k] = c[k]; }
      const ax = P[i + 6] - P[i + 3], ay = P[i + 7] - P[i + 4], az = P[i + 8] - P[i + 5], bx = P[i] - P[i + 3], by = P[i + 1] - P[i + 4], bz = P[i + 2] - P[i + 5];
      const x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx, l = Math.hypot(x, y, z) || 1;
      for (let k = i; k < i + 9; k += 3) { M[k] = x / l; M[k + 1] = y / l; M[k + 2] = z / l; }
    }
  };
  for (let i = 0; i < n0; i += 18000) { run(A, i, Math.min(n0, i + 18000)); if (pace.due()) { yield 'props'; pace.resume(); } }
  b.geometry = function (sway) {
    if (sway || this.lf.length || this.pos.length < n0) return Object.getPrototypeOf(this).geometry.call(this, sway);
    let B = A; const n = this.pos.length; if (n > n0) { B = A.map((a) => { const t = new Float32Array(n); t.set(a); return t; }); run(B, n0, n); }
    const g = new THREE.BufferGeometry(); ['position', 'color', 'normal'].forEach((k, j) => g.setAttribute(k, new THREE.BufferAttribute(B[j], 3))); return g;
  };
}

// ---- what lies and stands on the motu -----------------------------------------------------------------------------------------------
const ROCKS = { pale: '#ddd2bd', grey: '#a89f93', dark: '#7f776c', pink: '#d2b0a0', lime: '#eadfc6' };
const TIMBER = { grey: '#a3988a', dark: '#6b5a48', pale: '#c9bda8', hull: '#7d6a56', hullIn: '#5d4c3c', cloth: '#c2593c', water: '#33524c' };
/** A rough block of coral rock, 10 triangles and no underside: x, y, z the middle of its foot, turned by ry, tipped by tx and tz. */
function chunk(b, r, x, y, z, sx, sy, sz, ry, c, tx = 0, tz = 0) {
  const M = S.mat(x, y, z, tx, ry, tz), v = new THREE.Vector3(), P = [], k = 0.55 + r() * 0.3;
  for (let j = 0; j < 2; j++) for (let i = 0; i < 4; i++) {
    const a = i * TAU / 4 + 0.78 + (r() - 0.5) * 0.5, w = (j ? k : 1) * (0.62 + r() * 0.16);
    v.set(Math.cos(a) * sx * w, j ? sy * (0.85 + r() * 0.3) : -0.12, Math.sin(a) * sz * w).applyMatrix4(M); P.push([v.x, v.y, v.z]);
  }
  const f = [];
  for (let i = 0; i < 4; i++) { const n = (i + 1) & 3; f.push(i, i + 4, n, n, i + 4, n + 4); }
  f.push(4, 6, 5, 4, 7, 6);
  for (let t = 0; t < f.length; t += 3) { const s = 0.88 + r() * 0.2 + (t >= 24 ? 0.06 : 0); for (let q = 0; q < 3; q++) { const p = P[f[t + q]]; b.pos.push(p[0], p[1], p[2]); b.col.push(c.r * s, c.g * s, c.b * s); b.sway.push(0); } }
}
/** Round timber from a to b ([x, y, z] each), 5-sided. */
const spar = (b, a, c, r0, r1, col) => b.add(S.tubeGeo([new THREE.Vector3(...a), new THREE.Vector3(...c)], [r0, r1], 5, true), null, col, { jitter: 0.12 });

/**
 * The land's own dressing, all of it in the island's merged props mesh or as more of props it already draws (no new draw call): coral
 * rubble on each storm ridge and slabs prised off the ledge; storm blocks out on the reef flat; palms leaning over the lagoon; and
 * along the village motu's footpath a well in the hollow, a log seat and an old outrigger at one tip, a hearth and a net rack toward
 * the other, a fish weir of coral stone in the shallows between, and a line of stakes from each tip toward the story stone beyond it, to wade by. Its own random sequences.
 */
function* dressMotu(K, shp, palms) {
  const { I, H, sc, builder: b, obstacles, boxes } = K, P = shp.plan, r = mulberry((I.seed || 1) * 431 + 17), C = Object.fromEntries(Object.entries({ ...ROCKS, ...TIMBER }).map(([k, v]) => [k, S.C(v)]));
  const TR = shp.trail(), q = {}, clearOf = (x, z, d) => !(TR && TR.near(x, z, d)), pick = () => { const v = r(); return v < 0.42 ? C.pale : v < 0.7 ? C.grey : v < 0.88 ? C.pink : C.dark; };
  const sights = K.anchors.sights = [];   // { x, z, r }: kept clear of plants (floraClear)
  for (const m of P.motu) {
    // coral rubble along the storm ridge, thickest on its crest and spilling down the ocean face, a few blocks big enough to walk round
    const n = Math.round(m.len * 1.45); let cd = 0, cc = 0, put = 0;
    for (let i = 0; i < n * 4 && put < n; i++) {
      if ((i & 15) === 15 && K.pace.due()) { yield; K.pace.resume(); }
      if (i % 11 === 0) { cd = (r() * 2 - 1) * m.len * 0.93; cc = m.w * (0.52 + 0.45 * r() * r()); }   // in drifts, as the sea drops them
      const da = cd + (r() + r() - 1) * 7, ac0 = cc + (r() + r() - 1) * 4.5, p = shp.toXZ(m, da, ac0), a = shp.motuAt(m, p.x, p.z, da, ac0, q), t = a.ax / a.wd, h = H(p.x, p.z);
      if (t < 0.44 || t > 1.02 || h < 0.25 || !clearOf(p.x, p.z, 1.5)) continue;
      put++; const big = r() < 0.07, s = big ? 0.6 + r() * 0.5 : 0.17 + r() * r() * 0.5;
      chunk(b, r, p.x, h - s * 0.12, p.z, s * (1 + r() * 0.5), s * (0.45 + r() * 0.35), s, r() * TAU, pick(), (r() - 0.5) * 0.5, (r() - 0.5) * 0.5);
      if (big) obstacles.push({ x: p.x, z: p.z, r: s * 0.85 });
    }
    yield 'rubble';
    // slabs of the ledge, broken off and stacked against the beach by the swell, leaning up from the sea
    for (let i = 0, k = 0; i < 160 && k < m.len * 0.075; i++) {
      const da = (r() * 2 - 1) * m.len * 0.85, ac0 = m.w * (0.8 + 0.5 * r()), p = shp.toXZ(m, da, ac0), h = H(p.x, p.z); if (h < 0.18 || h > 0.75 || !clearOf(p.x, p.z, 2)) continue;
      const w = 0.7 + r() * 0.8; chunk(b, r, p.x, h - 0.1, p.z, w * 1.2, 0.2 + r() * 0.1, w * 0.8, Math.atan2(m.nx, m.nz) + (r() - 0.5) * 0.9, r() < 0.5 ? C.grey : C.dark, -0.1 - r() * 0.16, (r() - 0.5) * 0.15); k++;
    }
    // palms at the lagoon's edge that have grown out over the water after the light
    const want = [9, 3, 2][m.i] ?? 2; let got = 0;
    for (let i = 0; i < 90 && got < want; i++) {
      const da = (r() * 2 - 1) * m.len * 0.82; if (m.i === 0 && Math.abs(da) < 128) continue;
      let ac = 0; while (ac > -m.w * 1.7) { const p = shp.toXZ(m, da, ac - 1); if (H(p.x, p.z) < 1.25) break; ac -= 1; }
      const p = shp.toXZ(m, da, ac), h = H(p.x, p.z), gx = p.x - (shp.toXZ(m, da, ac - 3)).x, gz = p.z - (shp.toXZ(m, da, ac - 3)).z;
      if (h < 1 || !clearOf(p.x, p.z, 2.2) || palms.some((o) => Math.hypot(o.x - p.x, o.z - p.z) < 5)) continue;
      const lie = 0.34 + r() * 0.3;   // the kit's palms lean along their own +x: turn that to the water, then lay the trunk further over
      sc.add(r() < 0.5 ? 'palm1' : 'palm3', p.x, h - 0.15, p.z, { ry: Math.atan2(gz, -gx) + (r() - 0.5) * 0.7, s: 0.72 + r() * 0.24, tz: -lie, c: S.C('#f4f7ea') });
      palms.push({ x: p.x, z: p.z, y: h, s: 0.9 }); obstacles.push({ x: p.x, z: p.z, r: 0.45 }); got++;
    }
    yield 'ledge';
  }
  // sedge and beach grass round the low place that floods, thickest at its rim
  for (const m of P.motu) { const Q = MOTU_LOOK[m.i]?.sump; if (Q) for (let i = 0, k = 0; i < 160 && k < 34; i++) {
    const a = r() * TAU, d = Q.r * (0.75 + 0.6 * r()), da = Q.u * m.len + Math.sin(a) * d / 0.6, p = shp.toXZ(m, da, Math.cos(a) * d - 4), h = H(p.x, p.z); if (h < 0.75 || h > 2.4 || !clearOf(p.x, p.z, 1.6)) continue;
    sc.addOn(H, 'dunegrass', p.x, p.z, { ry: r() * TAU, s: 0.7 + r() * 0.6, c: S.C(r() < 0.5 ? '#c4d89a' : '#e0e6b4') }); k++;
  } }
  // storm blocks: heads of old coral the size of a cart, torn off the reef's outer face and left at the foot of the ocean beaches
  {
    const near = (x, z, d) => P.hoa.some((h) => Math.hypot(x - I.x - Math.sin(P.thG + h.a) * P.R0, z - I.z - Math.cos(P.thG + h.a) * P.R0) < 160) || STORY.stones.some((s) => Math.hypot(x - s.x, z - s.z) < d);
    for (const m of P.motu) for (let i = 0, k = 0; i < 60 && k < [7, 4, 7][m.i]; i++) {
      const da = (r() * 2 - 1) * m.len * 0.98, p0 = 2 + r() * 4; const dry = (v) => { const o = shp.toXZ(m, da, v); return H(o.x, o.z) > 0.02; };
      let ac = m.w * 0.4; if (!dry(ac)) continue; while (ac < m.w * 2 && dry(ac)) ac += 0.5;   // the waterline on the ocean side
      const p = shp.toXZ(m, da, ac + p0), h = H(p.x, p.z); if (h > -0.4 || h < -1.05 || near(p.x, p.z, 60)) continue;
      const s = 0.8 + r() * r() * 1.5; sc.add(r() < 0.5 ? 'rockB' : 'rockC', p.x, h + s * 0.2, p.z, { ry: r() * TAU, s, sx: 1 + r() * 0.3, sy: 0.8 + r() * 0.35, tilt: (r() - 0.5) * 0.5, c: S.C(['#c9bca6', '#a99f90', '#b8a79a'][k % 3]) });
      obstacles.push({ x: p.x, z: p.z, r: s * 1.05 }); k++; yield 'block';
    }
  }
  if (!TR) return;
  const m = P.motu[0], at = (da, ac) => { const p = shp.toXZ(m, da, ac); p.y = H(p.x, p.z); return p; };
  // pale stones set along the footpath where it leaves the village at each end, thinning out
  for (const sd of [0, 1]) for (let i = 0; i < 26; i++) {
    const d = 3 + 2.1 * i + r(), e = TR.ends[sd], da = e + Math.sign(e) * d; if (r() < i / 34) continue;
    const p = at(da, TR.at(da) + (i & 1 ? 1.5 : -1.5)), s = 0.17 + r() * 0.1; chunk(b, r, p.x, p.y - 0.03, p.z, s, s * 0.8, s, r() * TAU, C.lime);
  }
  // the well in the hollow, by the track to the far ocean beach: a kerb of coral blocks round dark water, a pole and a coconut-shell dipper
  {
    const c = TR.cross[2], ac = 6, p = at(TR.crossDa(c, ac) + 3.6, ac); sights.push({ x: p.x, z: p.z, r: 3.4 });
    for (let j = 0; j < 2; j++) for (let i = 0; i < 9; i++) { const a = (i + j * 0.5) / 9 * TAU; chunk(b, r, p.x + Math.sin(a) * 0.95, p.y - 0.05 + j * 0.23, p.z + Math.cos(a) * 0.95, 0.62, 0.27, 0.42, a, j ? C.lime : C.pale); }
    b.add(new THREE.CircleGeometry(0.8, 9).rotateX(-Math.PI / 2), S.mat(p.x, p.y + 0.1, p.z), C.water);
    spar(b, [p.x + 1.5, p.y - 0.4, p.z + 0.2], [p.x + 1.3, p.y + 1.9, p.z + 0.1], 0.06, 0.045, C.grey); spar(b, [p.x + 1.34, p.y + 1.7, p.z + 0.12], [p.x + 0.15, p.y + 1.95, p.z], 0.035, 0.03, C.grey);
    spar(b, [p.x + 0.2, p.y + 1.93, p.z], [p.x + 0.2, p.y + 0.95, p.z], 0.012, 0.012, C.pale); b.add(S.unitIco, S.mat(p.x + 0.2, p.y + 0.88, p.z, 0, 0, 0, 0.1), C.dark);
    obstacles.push({ x: p.x, z: p.z, r: 1.3 }, { x: p.x + 1.45, z: p.z + 0.2, r: 0.12 });
  }
  yield 'well';
  // the tip toward the knot stone: a log seat facing down the reef, and an old outrigger pulled up on the sand and never put back
  {
    const da = m.len * 0.985, s = at(da, TR.at(da) + 2.6), f = at(da + 30, TR.at(da)), yaw = Math.atan2(f.x - s.x, f.z - s.z), cx = Math.cos(yaw), cz = -Math.sin(yaw); sights.push({ x: s.x, z: s.z, r: 4 });
    for (const u of [-0.85, 0.85]) chunk(b, r, s.x + cx * u, s.y - 0.05, s.z + cz * u, 0.42, 0.24, 0.4, yaw, C.pale);
    b.add(S.tubeGeo([new THREE.Vector3(-1.35, 0, 0), new THREE.Vector3(0, 0.03, 0.02), new THREE.Vector3(1.4, -0.01, 0)], [0.2, 0.185, 0.165], 7, true), S.mat(s.x, s.y + 0.32, s.z, 0, yaw, 0), C.grey, { jitter: 0.12 });
    boxes.push({ x: s.x, z: s.z, hw: 1.35, hd: 0.22, rot: yaw });
    const dh = m.len * 0.9, h = at(dh, TR.at(dh) - 5.2), ry = Math.atan2(m.tx, m.tz) + 0.5; sights.push({ x: h.x, z: h.z, r: 4.6 });
    oldHull(b, h, ry, H, C); boxes.push({ x: h.x, z: h.z, hw: 0.42, hd: 2.7, rot: ry });
  }
  yield 'tip';
  // the fish weir under the far shore: two arms of piled coral stone leading to a round pen, just under the water at half tide. The stones
  // stand less than a step off the flat, so nobody is stopped by them.
  {
    const da0 = -m.len * 0.5, sh0 = TR.at(da0) - 12, pen = [da0, sh0 - 46]; let k = 0;
    const lay = function* (pts) { for (let i = 0; i + 1 < pts.length; i++) { const [a, c] = [pts[i], pts[i + 1]], L = Math.hypot(c[0] - a[0], c[1] - a[1]), nn = Math.ceil(L / 0.62);
      for (let j = 0; j < nn; j++) { if (r() < 0.05) continue; const t = (j + r() * 0.4) / nn, p = at(mix(a[0], c[0], t) + (r() - 0.5) * 0.3, mix(a[1], c[1], t) + (r() - 0.5) * 0.3); if (p.y > 0.2 || p.y < -1.3) continue;
        chunk(b, r, p.x, p.y, p.z, 0.46 + r() * 0.16, 0.26 + r() * 0.12, 0.4, r() * TAU, k++ % 4 ? C.grey : C.dark); if ((k & 31) === 0 && K.pace.due()) { yield; K.pace.resume(); } } } };
    const ring = []; for (let i = 0; i <= 9; i++) { const a = 0.32 + i / 9 * (TAU - 0.64); ring.push([pen[0] + Math.sin(a) * 6.5, pen[1] + Math.cos(a) * 6.5]); }
    yield* lay(ring);
    yield* lay([[pen[0] + 2, pen[1] + 6.2], [da0 + 13, sh0 - 24], [da0 + 27, sh0 - 7]]);
    yield* lay([[pen[0] - 2, pen[1] + 6.2], [da0 - 9, sh0 - 26], [da0 - 34, sh0 - 12]]);
    for (const [u, v] of [[2.2, 6.3], [-2.2, 6.3], [0, -6.6]]) { const p = at(pen[0] + u, pen[1] + v); spar(b, [p.x, p.y - 0.4, p.z], [p.x + (r() - 0.5) * 0.2, 1.35 + r() * 0.5, p.z + (r() - 0.5) * 0.2], 0.06, 0.04, C.dark); obstacles.push({ x: p.x, z: p.z, r: 0.12 }); }
  }
  // toward the other tip, where the weir's catch comes ashore: a hearth of coral stones, a log to sit on, and a rack with a net over it
  {
    const da = -m.len * 0.84, h = at(da, TR.at(da) - 4.6), d = Math.atan2(m.tx, m.tz), ux = Math.sin(d), uz = Math.cos(d), vx = uz, vz = -ux; sights.push({ x: h.x, z: h.z, r: 4.4 });
    const put = (u, v) => { const x = h.x + ux * u + vx * v, z = h.z + uz * u + vz * v; return [x, H(x, z), z]; };
    for (let i = 0; i < 8; i++) { const a = i / 8 * TAU, p = put(Math.sin(a) * 0.62, Math.cos(a) * 0.62); chunk(b, r, p[0], p[1] - 0.05, p[2], 0.3, 0.2, 0.24, a + d, i % 3 ? C.grey : C.dark); }
    b.add(new THREE.CircleGeometry(0.55, 8).rotateX(-Math.PI / 2), S.mat(h.x, h.y + 0.04, h.z), S.C('#4a4440'));
    for (const e of [0.3, 1.9, 3.3]) { const p = put(Math.cos(e) * 0.4, Math.sin(e) * 0.4); spar(b, [p[0], p[1] + 0.05, p[2]], [h.x - (p[0] - h.x) * 0.5, h.y + 0.16, h.z - (p[2] - h.z) * 0.5], 0.05, 0.04, S.C('#2f2822')); }
    const l0 = put(-1.2, 1.7), l1 = put(1.1, 1.9); spar(b, [l0[0], l0[1] + 0.14, l0[2]], [l1[0], l1[1] + 0.13, l1[2]], 0.19, 0.16, C.grey);
    const p0 = put(-1.5, -2.3), p1 = put(1.5, -2.5), top = Math.max(p0[1], p1[1]) + 1.55;
    for (const p of [p0, p1]) { spar(b, [p[0], p[1] - 0.4, p[2]], [p[0], top + 0.12, p[2]], 0.06, 0.05, C.dark); obstacles.push({ x: p[0], z: p[2], r: 0.13 }); }
    spar(b, [p0[0] - ux * 0.3, top, p0[2] - uz * 0.3], [p1[0] + ux * 0.3, top, p1[2] + uz * 0.3], 0.045, 0.04, C.grey);
    const net = S.C('#8fa39a'), P2 = [], n = 9;   // the net, hung over the bar to dry in uneven folds
    for (let i = 0; i <= n; i++) { const t = i / n, x = mix(p0[0], p1[0], t), z = mix(p0[2], p1[2], t), len = 0.75 + 0.3 * Math.sin(i * 1.9) + 0.25 * Math.sin(t * Math.PI); P2.push([x, z, len]); }
    for (let i = 0; i < n; i++) { const [x0, z0, a0] = P2[i], [x1, z1, a1] = P2[i + 1], q = [[x0, top + 0.03, z0], [x0, top - a0, z0], [x1, top + 0.03, z1], [x1, top + 0.03, z1], [x0, top - a0, z0], [x1, top - a1, z1]]; b.add(new THREE.BufferGeometry().setFromPoints(q.map((v) => new THREE.Vector3(...v))), null, i % 3 === 1 ? S.C('#7c9087') : net, { double: true, jitter: 0.22 }); }
  }
  yield 'hearth';
  // stakes to wade by, from each tip across the awash flat to the story stone beyond, a strip of red cloth on each
  for (const [sd, id] of [[1, 'knot'], [-1, 'home']]) {
    const st = STORY.stones.find((s) => s.id === id), a = at(sd * m.len * 1.02, TR.at(sd * m.len * 1.02)); if (!st) continue;
    const L = Math.hypot(st.x - a.x, st.z - a.z); if (L > 500) continue;   // (a record whose stones lie elsewhere)
    const n = Math.max(2, Math.round((L - 14) / 44)), dx = (st.x - a.x) / L, dz = (st.z - a.z) / L;
    for (let i = 0; i < n; i++) {
      const d = 8 + (L - 22) * i / (n - 1) , o = (i & 1 ? 1 : -1) * (2.1 + r()), x = a.x + dx * d - dz * o, z = a.z + dz * d + dx * o, g = H(x, z), lx = (r() - 0.5) * 0.28, lz = (r() - 0.5) * 0.28, y = 1.75 + r() * 0.45;
      spar(b, [x, g - 0.4, z], [x + lx, y, z + lz], 0.065, 0.045, i & 1 ? C.grey : C.dark);
      b.add(new THREE.PlaneGeometry(0.5, 0.22), S.mat(x + lx * 0.92 + 0.25 * dx, y - 0.2, z + lz * 0.92 + 0.25 * dz, 0, Math.atan2(-dz, dx), -0.35), C.cloth, { double: true });
      for (let j = 0; j < 3; j++) chunk(b, r, x + (r() - 0.5) * 0.7, g - 0.04, z + (r() - 0.5) * 0.7, 0.3, 0.24, 0.28, r() * TAU, C.grey);
      obstacles.push({ x, z, r: 0.16 });
    }
  }
}

/** An old outrigger canoe on the sand, 5.2 m, grey with weather: an open hull settled over on one side, two booms, one still lashed to its float. */
function oldHull(b, p, ry, H, C) {
  const L = 2.6, n = 8, st = [], M = S.mat(p.x, p.y + 0.3, p.z, 0, ry, 0.2), V = THREE.Vector3;
  for (let i = 0; i <= n; i++) { const t = i / n * 2 - 1, w = 0.36 * Math.pow(Math.max(0.02, 1 - t * t * t * t), 0.7), y = 0.32 * t * t; st.push([[-w, 0.32 + y * 0.8], [-w * 0.8, -0.05 + y], [0, -0.26 + y * 0.9], [w * 0.8, -0.05 + y], [w, 0.32 + y * 0.8]].map(([x, yy]) => new V(x, yy, t * L))); }
  const quad = (a, c, d, e, col) => b.add(new THREE.BufferGeometry().setFromPoints([a, c, d, a, d, e]), M, col, { jitter: 0.14 });
  for (let i = 0; i < n; i++) for (let j = 0; j < 4; j++) {
    if (i === 5 && j === 3) continue;   // a strake gone
    const a = st[i][j], c = st[i][j + 1], d = st[i + 1][j + 1], e = st[i + 1][j]; quad(a, c, d, e, C.hull); quad(e, d, c, a, C.hullIn);
  }
  const w = (x, y, z) => { const v = new V(x, y, z).applyMatrix4(M); return [v.x, v.y, v.z]; }, on = (x, z, up) => { const v = w(x, 0, z), g = H(v[0], v[2]); return [v[0], (g ?? p.y) + up, v[2]]; };
  for (const z of [-0.95, 1.05]) spar(b, w(-0.45, 0.4, z), on(1.95, z, z < 0 ? 0.2 : 0.06), 0.045, 0.035, C.grey);
  const f0 = on(1.95, -1.9, 0.08), f1 = on(1.9, 0.2, 0.1); spar(b, f0, f1, 0.1, 0.085, C.grey);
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
    shp.geo(I.x + sx * (R + 6), I.z + cx * (R + 6), g);
    const Rc = g.d - g.e - 2; crest.push(I.x + sx * Rc, I.z + cx * Rc);
  }
  const lines = [...motuLines, { pts: new Float32Array(crest), closed: false }];
  for (const m of P.motu) {   // a grove per motu (farFur reads I.r for its spacing, so it gets the motu's own size)
    const f = S.farFur({ id: `${I.id}-motu${m.i}`, x: m.x, z: m.z, r: m.len, seed: (I.seed || 1) * 7 + m.i }, shp, { kind: 'palm', count: Math.round(m.len * 0.6), lines: motuLines, rim: 0.5, scale: 1.6 });
    if (f) fur.push(f);
  }
  { const GI = P.gateIslet, f = S.farFur({ id: `${I.id}-gate`, x: GI.x, z: GI.z, r: GI.r, seed: (I.seed || 1) * 7 + 9 }, shp, { kind: 'palm', count: 16, scale: 1.5, lines: motuLines, rim: 0.3 }); if (f) fur.push(f); }   // the Gate's palm islet
  const vf = villageFar(I, H); if (vf) fur.push(vf);   // Brightwater's far model (task 2.3)
  return yield* S.farIsland(I, shp, { lines, surfDs: 14, fur: false, extra: fur });
}
