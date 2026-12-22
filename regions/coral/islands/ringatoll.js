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
import { prepareVillage, dressVillage, villageFar, villageClear, villageGround, villagePlan, setShape } from '../village.js';   // Brightwater (task 2.3): its dressing hooks

export { WIND, GATE, ringPlan as plan } from './plan.js';

// Outer faces from the reef flat's outer edge: the windward wall (the Blue Edge) and the gentler lee slope.
const wallW = profile([[0, -0.9], [12, -5], [45, -18], [90, -48], [150, -125], [230, -215], [330, -305], [450, -365], [700, -430]]);
const wallL = profile([[0, -0.9], [20, -5], [70, -16], [160, -38], [300, -95], [500, -185], [800, -285], [1100, -345]]);
// Lagoon side from the flat's inner edge, down to the lagoon floor.
const inner = profile([[0, -0.9], [10, -3.5], [35, -9], [90, -15.5], [180, -19]]);

/** How each motu looks (by its place in the plan: 0 the village motu, 1 the little motu, 2 the windward motu): outline taper toward
 *  one end (dir), raggedness, height, the pond, and the mix of what grows on it (palms, scrub, grass, relative to the old even mix). */
const MOTU_LOOK = [
  { taper: 0, dir: 1, rag: 0.12, ragF: 0.035, hk: 1, pond: null, palms: 1.2, scrub: 0.7, grass: 1, birds: 0, wob: 0.34, hook: [46, 30], spit: [11, 15], ridge: 1.15, low: 1.0, ledge: 0.1, sump: { u: -0.66, r: 17, h: 0.5 } },
  { taper: 0.25, dir: -1, rag: 0.24, ragF: 0.05, hk: 0.85, pond: null, palms: 0.55, scrub: 2.2, grass: 0.6, birds: 16, wob: 0.3, hook: [16, 34], spit: [8, 13], ridge: 0.8, low: 0.7, ledge: -0.1, sump: null },
  { taper: 0.55, dir: 1, rag: 0.08, ragF: 0.03, hk: 0.8, pond: { u: -0.3, r: 0.3 }, palms: 0.5, scrub: 0.6, grass: 1.6, birds: 0, wob: 0.22, hook: [30, 52], spit: [9, 12], ridge: 1.5, low: 0.45, ledge: 0.35, sump: null },
];
// 22 Dec 2026, what the sea has done to them (motuLand): wob, how unevenly wide a motu is along its length; hook, how far each end bends in
// toward the lagoon (m, the ends at -da and +da); spit, the half width of the bare sand running on from each end; ridge, the storm
// ridge along the ocean side (m over the crown); low, the hollow behind it; ledge, how much of the ocean shore is old reef rock laid
// bare (-1 none to 1 all of it); sump, a low place behind the ridge that is mud at low water and a brackish pool on a high tide.

/** The part of the village motu that keeps the exact ground Brightwater was planned on (village.js): 0 there, 1 well clear of it. */
const villageFree = (m, da, ac) => (m.i === 0 && m.id === 'brightwater' ? Math.max(sm(140, 200, Math.abs(da)), sm(6, 20, ac)) : 1);

const RIM_N = 4096, RIMS = new WeakMap();
/**
 * The rim by bearing, worked out once per record (every ground sample reads it): R the flat's centre line, hw its half width as planned
 * (plan.js), hi and ho the half widths the sea has left on the lagoon side (lobes of sand and coral, and notches) and on the ocean
 * side (spurs and grooves), ap how far a sand apron runs out into the lagoon (0..1), hoa the depth of a channel across it. All of it
 * fades out round the Gate, and round the middle of the village motu on the lagoon side, so the pass, the jetty and the berths keep their water.
 */
function rimOf(I, P) {
  let T = RIMS.get(I); if (T) return T;
  T = { R: new Float32Array(RIM_N + 2), hw: new Float32Array(RIM_N + 2), hi: new Float32Array(RIM_N + 2), ho: new Float32Array(RIM_N + 2), ap: new Float32Array(RIM_N + 2), hoa: new Float32Array(RIM_N + 2), wnd: new Float32Array(RIM_N + 2) };
  const v = P.motu[0], village = v.id === 'brightwater', R0 = P.R0;
  for (let i = 0; i <= RIM_N; i++) {
    const th = (i / RIM_N) * TAU - Math.PI, s = Math.sin(th), c = Math.cos(th), X = c * R0, Z = s * R0;
    const dg = Math.abs(angDiff(th, P.thG)) * R0, gk = sm(470, 700, dg), vk = village ? sm(210, 420, Math.abs(angDiff(th, v.th)) * R0) : 1, ki = gk * vk;
    const R = P.ringR(c, s), hw = P.flatW(c, s, th);
    let hoa = 0, delta = 0; const rel = angDiff(th, P.thG);
    for (const H of P.hoa) { let d = Math.abs(rel - H.a); if (d > Math.PI) d = TAU - d; d *= R0; if (d < H.hw * 6) { hoa = Math.max(hoa, H.d * sm(H.hw * 1.25, H.hw * 0.6, d)); delta = Math.max(delta, Math.min(1, H.hw / 22) * sm(H.hw * 5, H.hw * 0.8, d + 14 * N(X * 0.02, Z * 0.02))); } }
    T.R[i] = R; T.hw[i] = hw; T.hoa[i] = hoa;
    T.hi[i] = hw + ki * (24 * N(X * 0.0061 + 3, Z * 0.0061) + 12 * N(X * 0.019, Z * 0.019 + 7) + 5 * N(X * 0.055 + 1, Z * 0.055));
    T.ho[i] = hw + gk * (9 * N(X * 0.0085, Z * 0.0085 - 4) + 12 * sm(-0.35, 0.5, N(X * 0.007 - 6, Z * 0.007)) * N(X * 0.036 + 6, Z * 0.036));
    T.ap[i] = Math.max(ki * sm(0.05, 0.55, N(X * 0.0036 - 8, Z * 0.0036 + 2)), gk * delta);
    T.wnd[i] = Math.pow(P.windward(th), 1.5);
  }
  for (const k in T) T[k][RIM_N + 1] = T[k][1];   // (a bearing of exactly PI reads one past the end)
  RIMS.set(I, T); return T;
}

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
  const T = rimOf(I, P);
  /** where (x, z) lies on the ring: d, th, q (radial offset from the flat's centre line, > 0 outside), hw (flat half width as planned),
   *  e (metres outside the flat's own edge on that side, negative on it), i and f (the place in the rim table) */
  function geo(x, z, out) {
    const u = x - I.x, v = z - I.z, d = Math.sqrt(u * u + v * v) + 1e-6, th = Math.atan2(u, v), t = (th + Math.PI) * (RIM_N / TAU), i = t | 0, f = t - i, R = T.R[i] + (T.R[i + 1] - T.R[i]) * f, q = d - R, E = q > 0 ? T.ho : T.hi;
    out.d = d; out.th = th; out.R = R; out.q = q; out.hw = T.hw[i] + (T.hw[i + 1] - T.hw[i]) * f; out.i = i; out.f = f;
    out.e = Math.abs(q) - (E[i] + (E[i + 1] - E[i]) * f); return out;
  }
  const rim = (A, g) => A[g.i] + (A[g.i + 1] - A[g.i]) * g.f;
  const lagoonFloor = (x, z) => Math.max(-28.5, Math.min(-16.5, -22.5 + 4.5 * fbm(x * 0.0025 + sd, z * 0.0025 - 3, 2) + 1.2 * N(x * 0.02 + 1, z * 0.02 + sd)));
  const rimAtTh = (A, th) => { let t = (th + Math.PI) * (RIM_N / TAU); if (t < 0) t += RIM_N; else if (t >= RIM_N) t -= RIM_N; const i = t | 0; return A[i] + (A[i + 1] - A[i]) * (t - i); };
  const _m = { ax: 0, wd: 1, k: 0 };
  /** where a place lies on a motu: ax, across it from its (hooked) middle line, > 0 toward the ocean; wd, its half width there on that side; k, 1 on the
   *  crown to about 0.12 at the waterline. The village keeps the old outline exactly (villageFree). */
  function motuAt(m, x, z, da, ac, out) {
    const MS = MOTU_LOOK[m.i] || MOTU_LOOK[0], u = da / m.len, vf = villageFree(m, da, ac), bend = sm(0.55, 1.15, Math.abs(u));
    const ax = ac + MS.hook[u < 0 ? 0 : 1] * bend * bend;
    const wd = m.w * (1 - MS.taper * sm(0.1, 1, u * MS.dir)) * (1 + (ax > 0 && m.i === 0 ? vf * sm(15, 70, Math.abs(da)) : vf) * MS.wob * N(da * 0.0125 + m.i * 9.7, ax > 0 ? 3.3 : 11.8));
    out.ax = ax; out.wd = wd; out.vf = vf; out.k = 1 - u * u - (ax / wd) ** 2 + MS.rag * N(x * MS.ragF + m.a, z * MS.ragF); return out;
  }
  /** The ground of a motu at (x, z), da along it and ac across it from the middle of its place on the rim; -999 where it has none. */
  // p14 (I-08): the three differ: the village motu a broad palm-forested crown, the little motu ragged and scrubby with a
  // bird colony, the windward motu a sand spit tapering away with a brackish pond behind its beach. Since 22 Dec 2026 each is also a
  // thing the swell built: a storm ridge toward the ocean, a hollow behind it, old reef rock along that shore, sand hooks at the ends.
  function motuLand(m, x, z, da, ac) {
    const MS = MOTU_LOOK[m.i] || MOTU_LOOK[0], u = da / m.len, q = motuAt(m, x, z, da, ac, _m), k = q.k, vf = q.vf;
    let land = -999;
    if (k > -0.25) {
      land = -0.85 + (m.hmax * MS.hk + 0.85) * Math.pow(sm(-0.05, 0.7, k), 0.85) + 0.35 * fbm(x * 0.06, z * 0.06, 2) * sm(0.3, 0.7, k);
      if (vf > 0) {
        const kin = vf * sm(0.2, 0.55, k), r = (q.ax - 0.64 * q.wd) / (0.16 * q.wd), l = (q.ax - 0.1 * q.wd) / (0.34 * q.wd);
        if (kin > 0) land += kin * (MS.ridge * (0.7 + 0.6 * N(da * 0.024 + 5, m.i * 3.1)) * Math.exp(-r * r) - MS.low * Math.exp(-l * l));
        if (MS.sump) { const b = Math.hypot((u - MS.sump.u) * m.len * 0.6, q.ax - 0.08 * q.wd) / MS.sump.r; if (b < 1.5) land = Math.min(land, mix(land, MS.sump.h + 0.12 * N(x * 0.2, z * 0.2), sm(1.5, 0.6, b))); }
        if (q.ax > 0 && k < 0.3 && k > -0.2) {   // the ledge of old reef rock along the ocean shore, broken into stretches
          const st = sm(-0.05, 0.2, N(da * 0.017 + m.i * 5.3, 4.4) + MS.ledge) * sm(1.02, 0.85, Math.abs(u)) * vf;
          if (st > 0) land = Math.max(land, mix(-0.85, 0.3 + 0.13 * N(x * 0.33, z * 0.33), st * sm(0, 0.045, k + 0.13 + 0.09 * N(da * 0.09, 1.7))));
        }
      }
      if (MS.pond) { const pu = (u - MS.pond.u) * m.len, pv = ac + m.w * 0.12, e = Math.hypot(pu / 1.6, pv) / (m.w * MS.pond.r); if (e < 1.4) land = mix(land, -0.35 + 0.1 * N(x * 0.2, z * 0.2), sm(1.4, 0.75, e)); }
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
    if (e <= 0) h = -0.85 + 0.2 * N(x * 0.05, z * 0.05) - 0.2 * sm(-8, 0, e);   // the reef flat, awash at low water
    else if (g.q > 0) h = shelf(mix(wallL(e), wallW(e), T.wnd[g.i]) + 0.8 * N(x * 0.03, z * 0.03) * sm(4, 30, e));
    else {
      const run = 48 * rim(T.ap, g), fall = 1.3 * sm(0, 16, run), top = e < run ? -0.9 - fall * e / run : inner(e - run) - (fall > 0 ? fall * Math.exp((run - e) / 50) : 0);   // a sand apron, then the slope
      h = (e > 260 ? lagoonFloor(x, z) : e < 120 ? top : mix(top, lagoonFloor(x, z), sm(120, 260, e))) + 0.4 * N(x * 0.04 + 3, z * 0.04) * sm(2, 20, e);
      if (e > 140) {   // coral heads in the lagoon, their tops 4.5 m or more under the surface; none in the lane in from the Gate
        const ca = Math.cos(g.th - P.thG), lane = ca > 0 && g.d > P.R0 - 900 ? sm(140, 220, g.d * Math.abs(Math.sin(g.th - P.thG))) : 1;
        const k = sm(0.62, 0.84, N(x * 0.011 + 5 + sd, z * 0.011 - 2)) * lane;
        if (k > 0) h = Math.max(h, mix(h, -6 + 1.2 * N(x * 0.15, z * 0.15), k));
      }
    }
    if (e < 30) {   // the hoa: channels across the flat, winding a little
      const w = rimAtTh(T.hoa, g.th + (7 * Math.sin(g.q * 0.031) + 5 * Math.sin(g.q * 0.083 + 2)) / P.R0) * sm(30, 0, e);
      if (w > 0.05) h = Math.min(h, mix(h, -w + 0.12 * N(x * 0.07 + 2, z * 0.07), sm(0.05, 0.6, w)));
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
  // ---- the footpath of the village motu -------------------------------------------------------------------------------------------
  // One trodden line along the lagoon side, 12 m in from the water, carrying on from both ends of the village's own path to the sand
  // at the motu's two tips, and three tracks across to the ocean beach: over the ridge by the village lookout, and one toward each end.
  // Worked out from the ground the first time it is asked for: at(da) is the line's place across the motu, k(da, ac) how trodden (0..1).
  let _trail;
  const toXZ = (m, da, ac) => { const th = m.th + da / P.R0, sx = Math.sin(th), cx = Math.cos(th), R = P.ringR(cx, sx) + m.off + ac; return { x: I.x + sx * R, z: I.z + cx * R }; };
  function trail() {
    if (_trail !== undefined) return _trail;
    const m = P.motu[0]; if (m.id !== 'brightwater') return _trail = null;
    const MS = MOTU_LOOK[0], st = 6, half = Math.ceil(m.len * 1.04 / st), n = 2 * half + 1, raw = new Float32Array(n), F = new Float32Array(n);
    for (let j = 0; j < n; j++) {
      const da = (j - half) * st, au = Math.abs(da / m.len), bend = sm(0.55, 1.15, au), mid = -MS.hook[da < 0 ? 0 : 1] * bend * bend;
      let ac = mid; for (let q = 0; q < 45; q++) { const p = toXZ(m, da, ac - 2); if (height(p.x, p.z) < 0.3) break; ac -= 2; }
      raw[j] = mix(Math.min(mid, ac + 12), mid, sm(0.78, 0.92, au));
    }
    for (let j = 0; j < n; j++) { let v = 0, w = 0; for (let k = -4; k <= 4; k++) if (raw[j + k] !== undefined) { v += raw[j + k]; w++; } F[j] = v / w; }
    const at = (da) => { const t = Math.max(0, Math.min(n - 1.001, da / st + half)), i = t | 0; return F[i] + (F[i + 1] - F[i]) * (t - i); };
    const cross = [{ da: -6, from: -12, to: 62 }, { da: 322, from: at(322), to: 54 }, { da: -258, from: at(-258), to: 58 }];
    const crossDa = (c, ac) => c.da + 5 * Math.sin(ac * 0.07 + c.da) * sm(c.from, c.from + 15, ac);
    const k = (da, ac) => {
      let v = 0; const a = Math.abs(da);
      if (a > 84 && a < m.len * 1.03) { const d = Math.abs(ac - at(da)); if (d < 1.5) v = sm(1.5, 0.7, d); }
      for (const c of cross) if (ac > c.from - 1 && ac < c.to && Math.abs(da - c.da) < 8) { const d = Math.abs(da - crossDa(c, ac)); if (d < 1.4) v = Math.max(v, sm(1.4, 0.65, d)); }
      return v;
    };
    return _trail = { m, at, cross, crossDa, k, xz: (da, ac) => toXZ(m, da, ac), half: m.len * 1.02 };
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
        const MS = MOTU_LOOK[m.i] || MOTU_LOOK[0], q = motuAt(m, x, z, da, ac, _q), r = q.ax / q.wd, n = N(x * 0.47, z * 0.47), gv = N(x * 0.028 + 7, z * 0.028 - 2);   // gv: the palms' own groves (build)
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
            if (a < 104) w = Math.max(w, worn(x, z));
            if (yd > 0) {
              // open swept ground round the green and the houses; the grass keeps to a ragged verge either side of the path (dp: metres off it) and
              // to broad islands, and closes up toward the palms
              const dg = Math.hypot(x - vp.centre.x, z - vp.centre.z), lq = vp.frame.loc(x, z), dp = lq.c - vp.shoreC(lq.s) - 12, open = sm(-28, -46, ac), verge = dp > 0 ? sm(1.5, 3.2, dp) * sm(10, 6.5, dp) : sm(-1.5, -2.6, dp) * sm(-7, -5, dp), gi = N(x * 0.085 + 3, z * 0.085) + 0.16 * n - 0.6 * w - 0.42 * open + 0.3 * sm(-40, -22, ac) + 0.62 * verge - 0.7 * sm(16, 8, dg);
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
    const n = N(x * 0.3 + 4, z * 0.3);
    if (g.e > 45) {   // the lagoon's coral heads
      const nb = N(x * 0.09, z * 0.09); return out.lerp(col.rubble, 0.45 + 0.2 * nb).lerp(col.coral, sm(0.2, 0.6, n) * 0.45).lerp(col.algae, sm(0.3, 0.7, -nb) * 0.4);
    }
    // the reef flat, from the sea to the lagoon: the pink and ochre lip the surf breaks on, tongues of rubble the storms have thrown
    // back from it, sand and weed, and the lagoon's own coral edge; streaked across the flat, the way the water runs
    const hw = Math.abs(g.q) - g.e, t = g.q / hw, s = g.th * P.R0, na = 0.7 * N(s * 0.021, g.q * 0.013 + 9) + 0.45 * N(s * 0.052, g.q * 0.019 - 5), nb = N(x * 0.017 + 2, z * 0.017);
    const rub = sm(-0.02, 0.3, t - 0.36 - 0.5 * na + 0.1 * n) * sm(45, 20, g.e), lip = sm(0.78, 0.95, t + 0.07 * n) * sm(45, 14, g.e), wd = sm(0.1, 0.42, nb + 0.35 * n) * sm(0.5, 0.2, t) * sm(30, -8, g.e), lag = sm(-0.88, -0.98, t + 0.08 * n) * sm(24, 6, g.e);
    out.lerp(col.sandy, 0.5 * (1 - rub) * sm(20, 0, g.e));
    if (rub > 0) out.lerp(_t.copy(col.rubble).lerp(col.rubbleLo, sm(-0.1, 0.5, n)), rub * 0.72);
    if (wd > 0) out.lerp(col.weed, wd * 0.7);
    if (lip > 0) out.lerp(n > 0 ? col.coral : col.algae, lip * 0.62);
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
    shp.geo(I.x + sx * (R + 6), I.z + cx * (R + 6), g);
    const Rc = g.d - g.e - 2; crest.push(I.x + sx * Rc, I.z + cx * Rc);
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
