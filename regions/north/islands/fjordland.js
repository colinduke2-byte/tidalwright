// Longfjord (the cold north, regions/north/; Phase 13 task 1.2): one large island standing in for a mainland coast, cut by a fjord
// about 7 km long and 1200 to 600 m wide (islands/plan.js fjordPlan: the capsule, the channel, the town, the Ice Wall). Its walls rise
// from the water at 45 to 60 degrees, benched in places and cut by gullies, to a snowy plateau 400 to 700 m up. At the head a glacier
// tongue comes down from the ice field and meets the water in the Ice Wall, an ice front about 40 m high. Ravenhithe stands on a flat
// shelf under the wall just inside the mouth. From the open sea the island reads as a long snowy coast with coves and points.
//
// Who owns the ground (plan.js header): seabed.js owns every water depth, the channel's included. The shape returns null in the
// channel and well out from the coast, so terrain.js createField reads the seabed there; where it does give a height under water (the
// outer coast's first 300 m, the beach off Ravenhithe, the ice's foot) it meets seabed() at its foot. Its land is 0 at the waterline.
//
// The islands/ contract: shape(I), build(I, ctx) (a generator), buildFar(I, ctx), and warm() (the cliff faces' own material). Global
// kits only (shore.js, islands/common.js, ground-paint.js, cliff-kit.js) and the package's seabed: no home-bound module.
//
// The island record (layout.js): plan.js's fields (axis, half, wide, fjord, town, ice) and top [min, max] (the plateau with its peaks,
// default [400, 700]), snow (the snow line, m), glacier (m: the tongue's length behind the front, default 1250).
//
// The steepest ground the heightfield has drawn. The streamed tiles draw it with vertex colours, so a 50 degree wall smears whatever
// varies across it. What hides that: (1) the painter varies the rock with height as well as place, in level beds with dark seams, so
// nothing in it runs straight down the wall; (2) the shore kit's cliff faces (cliff-kit.js, a gneiss strata material) skin the lowest
// 30 m of the walls, the part seen close from a boat; (3) talus and scree of the shore kit's rocks at the wall's foot and under each
// gully, and outcrops (the rock kit's blocks, scaled up and sunk) on the walls, whose facets break up a far tile's long triangles;
// (4) the gullies and benches in the shape itself.
//
// The frame ledger: nothing here traces a contour over the island (it is 30 times the area of a home island). The coast lines come
// from the shape's own coast distances (the waterline is exactly where one is 0), every loop yields through the kit's pace, the cliff
// faces and the shore dressing are made in pieces under 1 km, and the far model is built from the plan alone, in a few milliseconds.
import * as THREE from 'three';
import { TAU, N, fbm, sm, mix, clamp, ridged, mulberry, profile } from '../../../islands/common.js';
import * as S from '../../../shore.js';
import { makeGroundPainter } from '../../../ground-paint.js';
import { cliffFaces, strataMaterial } from '../../../cliff-kit.js';
import { seabed } from '../seabed.js';
import { fjordPlan, GNEISS } from './plan.js';

/** Ravenhithe's shelf: along-shore length, width from the waterline (m) and its height at the back (m). */
export const SHELF = { len: 560, depth: 230, top: 6.2 };
export const gneissMat = () => strataMaterial(GNEISS.bands.map(S.C), S.C(GNEISS.foot));
/** Programs this kind draws that the shore kit's own set does not hold (the region's warm list takes them). */
export function warm() { return [gneissMat()]; }

const smin = (a, b, e) => 0.5 * (a + b - Math.sqrt((a - b) * (a - b) + e * e));
const G0 = smin(0, 1, 0.25), GK = 1 / (smin(1e6, 1, 0.25) - G0);
/** The wall's rise c metres in from the water: steep (slope k) and rounding over into the plateau at T. */
export const wallRise = (c, T, k) => T * GK * (smin((c * k) / T, 1, 0.25) - G0);
const FOOT = 60;   // m into the channel: the walls go on down under the water until they meet the seabed (it is 0 at the edge only inside the coast)
const OUTER = profile([[0, 0], [5, -2.5], [30, -14], [110, -42], [260, -200]]);   // the outer coast's first metres under water

/**
 * The generator's own view of the plan: plan.js fjordPlan (P: the frame, the capsule, the places) and what the walls need: the tops,
 * the walls' steepness and gullies, the outer coast's coves and points, the shelf, the glacier. geo(x, z) tells where a point lies:
 * s (m up the fjord from the mouth), u (across, from the bent centre line), t, side (+1 / -1), ice (behind the front), g (m behind
 * it), hw (the channel's or the tongue's half width there), cV (m from the channel's or tongue's edge, < 0 inside) and cE (m inside
 * the outer coast, < 0 at sea).
 */
export function longfjord(I) {
  const P = fjordPlan(I), sd = (I.seed || 1) * 0.53, len = P.len, top = I.top ?? [400, 700], GL = I.glacier ?? 1250, front = P.iceFront.height;
  const snow = I.snow ?? 280, tS = P.town.s, tSide = P.town.side, hwH = P.halfW(len);
  const hwG = (g) => hwH * (1 - sm(0, GL, g)) * (1 - 0.15 * sm(0, GL * 0.5, g));   // the tongue narrows into the ice field
  const tops = (s, side) => clamp(mix(top[0] + 30, top[1] - 120, sm(0, len + 400, s)) + 55 * N(s * 0.0008 + sd + side * 3.3, 1.1 + side), top[0], top[1] - 90);
  const kWall = (s, side) => 1.24 + 0.12 * N(s * 0.0011 + side * 5.1, sd);
  const gully = (s, side) => { const r = ridged(s * 0.0042 + side * 11.3, sd * 2 + 0.7); return r * r * r * r; };
  const wob = (ca, sa) => 70 * N(ca * 2.1 + sd, sa * 2.1 - 1.3) + 28 * N(ca * 6.3 - 2, sa * 6.3 + sd);   // coves and points, by bearing
  const shelfK = (s, side) => (side !== tSide ? 0 : sm(tS - SHELF.len / 2 - 130, tS - SHELF.len / 2, s) * sm(tS + SHELF.len / 2 + 130, tS + SHELF.len / 2, s));
  const shelfRise = (c) => (c < 14 ? 1.8 * sm(0, 14, c) : 1.8 + (SHELF.top - 1.8) * Math.min(1, (c - 14) / (SHELF.depth - 14)));
  const ICE = profile([[0, front], [200, front + 25], [450, front + 90], [700, front + 200], [900, front + 300], [1100, front + 380], [1400, front + 440], [1900, front + 500]]);
  function geo(x, z, g = {}) {
    const f = P.frame(x, z); g.s = f.s; g.u = f.u; g.t = f.t;
    g.side = f.u >= 0 ? 1 : -1; g.ice = f.s > len; g.g = f.s - len;
    g.hw = g.ice ? hwG(g.g) : P.halfW(Math.max(0, f.s));
    g.cV = Math.abs(f.u) - g.hw;
    const px = x - I.x, pz = z - I.z, a = (px * P.d.x + pz * P.d.z) / P.half, b = (px * P.n.x + pz * P.n.z) / P.wide, l = Math.hypot(a, b) || 1;
    g.cE = wob(a / l, b / l) - P.coast(x, z);
    return g;
  }
  /** A point s up the fjord on a shore (side +1 / -1), c metres inland from its waterline (negative: out in the water). */
  const shore = (s, side, c = 0) => P.at(s, side * ((s > len ? hwG(s - len) : P.halfW(Math.max(0, s))) + c));
  /** The outer coast's waterline on the ray at bearing th (in the capsule's own stretched frame), by bisection: { x, z }. */
  const coastAt = (th) => {
    const ca = Math.cos(th), sa = Math.sin(th), w = wob(ca, sa), dx = ca * P.half * P.d.x + sa * P.wide * P.n.x, dz = ca * P.half * P.d.z + sa * P.wide * P.n.z;
    let lo = 0.2, hi = 1.6;
    for (let i = 0; i < 28; i++) { const m = (lo + hi) / 2; if (w - P.coast(I.x + dx * m, I.z + dz * m) > 0) lo = m; else hi = m; }
    return { x: I.x + dx * lo, z: I.z + dz * lo };
  };
  return { P, I, sd, len, front, snow, tS, tSide, hwH, GL, hwG, tops, kWall, gully, shelfK, shelfRise, iceAt: ICE, geo, shore, coastAt };
}

// ---- the shape --------------------------------------------------------------------------------------------------------------------
export function shape(I) {
  const G = longfjord(I), R1 = I.r * 1.6, g = {};
  function height(x, z) {
    const dx = x - I.x, dz = z - I.z; if (dx * dx + dz * dz > R1 * R1) return null;
    G.geo(x, z, g);
    const { s, side, cE, cV } = g;
    // under water: the outer coast's first metres (outside the coast) and the walls' foot (in the channel), each down until it
    // meets the seabed, then the seabed's own; off Ravenhithe a shelving beach
    const chan = !g.ice && cV < 0;
    if (cE < 0 || chan) {
      if (cE < -320) return null;
      const d = -cV, hO = cE < 0 ? OUTER(-cE) : Infinity;
      if (cE >= 0 && d > FOOT) return null;
      const sb = seabed(x, z);
      if (!chan) return Math.max(sb, hO);
      const k = G.shelfK(s, side), wall = Math.min(hO, -G.kWall(s, side) * d);
      if (wall <= sb && k <= 0) return cE < 0 ? sb : null;   // the seabed already meets the wall (inside the coast the trough's sides run up to 0)
      return mix(mix(Math.max(sb, wall), sb, sm(FOOT - 25, FOOT, d)), Math.max(sb, -0.25 * d - 0.02 * d * d), k);
    }
    if (g.ice && cV < 0) return Math.min(glacier(x, z, g), land(x, z, s, side, cE, 0, g));
    return land(x, z, s, side, cE, cV, g);
  }
  // the ice: from the water at the front's foot up to its top in 6 m (the Ice Wall mesh stands over that ramp), then the tongue's convex back
  function glacier(x, z, gg) {
    const a = gg.g, q = Math.min(1, Math.abs(gg.u) / Math.max(1, gg.hw));
    const top = G.iceAt(a) + 11 * (1 - q * q) * sm(0, 220, a) + 1.4 * N(x * 0.07, z * 0.07) * sm(10, 60, a);
    return a < 6 ? mix(seabed(x, z), top, sm(0, 6, a)) : top;
  }
  // the land: the lower of the outer coast's rise and the wall's rise from the channel (or from the ice beside the tongue)
  function land(x, z, s, side, cE, cV, gg) {
    const T = G.tops(s, side), hE = wallRise(cE, T, 0.78 + 0.1 * N(s * 0.0007, side + G.sd));
    let hV = Infinity, flat = 0;
    if (cV > 0 || !gg.ice) {
      let base = 0;
      if (gg.ice) { const a = gg.g; base = G.iceAt(a) * mix(sm(0, 6, a), sm(0, 90, a), sm(0, 60, cV)); }
      const c2 = cV - 26 * G.gully(s, side) * sm(10, 120, cV), Tl = Math.max(T - base, 60);
      hV = base + wallRise(c2, Tl, G.kWall(s, side));
      // benches: soft steps up the wall in places (steeper risers, gentler treads)
      const tk = 0.22 * sm(-0.15, 0.35, N(s * 0.0013 + side * 2.7, G.sd + 4)) * sm(15, 40, hV) * (1 - sm(T * 0.75, T * 0.95, hV));
      if (tk > 0) { const q = hV / 70, f = q - Math.floor(q); hV = mix(hV, 70 * (Math.floor(q) + sm(0.3, 0.7, f)), tk); }
      const k = gg.ice ? 0 : G.shelfK(s, side);
      if (k > 0) {   // Ravenhithe's shelf: the wall stands back behind a flat shore
        const sh = cV < SHELF.depth ? G.shelfRise(cV) : SHELF.top + wallRise(cV - SHELF.depth, T - SHELF.top, G.kWall(s, side));
        hV = mix(hV, sh, k); flat = k * (1 - sm(SHELF.depth - 20, SHELF.depth + 20, cV));
      }
    }
    let h = Math.min(hE, hV);
    const c = Math.min(cE, cV < 0 ? cE : cV), tt = h / Math.max(T, 1);
    // the rough of the wall (buttresses, slabs) and the plateau's peaks and hollows; none at the waterline, none on the shelf
    h += (5 * fbm(x * 0.028 + h * 0.01, z * 0.028 - h * 0.012, 2) * sm(8, 40, c) + sm(0.82, 0.99, tt) * (85 * ridged(x * 0.0017 + G.sd, z * 0.0017 - 3) + 22 * N(x * 0.006, z * 0.006) - 6)) * (1 - flat);
    return Math.max(h, 0.02 * Math.min(c, 10));
  }
  return { height, color: painter(G), plan: G, geo: (x, z, o = {}) => G.geo(x, z, o), fur: null, landR: I.r * 1.25 };
}

// ---- the painter ------------------------------------------------------------------------------------------------------------------
// The ground painter for the shingle shores, the grass and heath of the shelf and the lower slopes, and the sea floor; over it, the
// gneiss of the walls in level beds (they wander with place and never run down the wall), snow above the snow line (patchy below it,
// gone from faces too steep to hold it, lying in the gullies), and the glacier's ice with its crevasses and moraine stripes.
function painter(G) {
  const base = makeGroundPainter({ sand: '#8f8a7e', sandHi: '#a39e92', wet: '#57544c', shallow: '#6f6c60', reef: '#5f5d53', deep: '#3f403e',
    rock: '#6a6e72', rockDark: '#4a4f54', grass: '#5f7f46', grassDark: '#3f5e36', grassLight: '#879c58', soil: '#5e5040', dry: '#8c8658', wrack: '#3f3a2e',
    beach: 6, beachMax: 1.6, rockSlope: 0.8 });
  const K = {
    r1: S.C('#5d6268'), r2: S.C('#757a80'), r3: S.C('#4a4f56'), seam: S.C('#33373c'), wet: S.C('#3a3f44'),
    snow: S.C('#eef3f8'), snowShade: S.C('#c9d6e4'), ice: S.C('#d4e6ef'), iceBlue: S.C('#8fbfd8'), crev: S.C('#4f88ad'), moraine: S.C('#55524e'),
    heath: S.C('#6b5a48'),
  };
  const tc = new THREE.Color(), P = G.P;
  return (x, z, h, ny, out) => {
    base(x, z, h, ny, out);
    if (h < 0.3) return out;
    const t = Math.sqrt(Math.max(0, 1 - ny * ny)) / Math.max(ny, 0.05);   // slope: rise over run
    const nA = N(x * 0.011 + h * 0.017, z * 0.011 - h * 0.013), nB = N(x * 0.05 + h * 0.06, z * 0.05 - h * 0.05);   // noise that moves with height too
    if (h > 60) out.lerp(K.heath, sm(60, 200, h) * 0.45 * sm(0.9, 0.3, t));   // heath browns the higher slopes
    // the gneiss: beds about 11 m thick that wander with place, each its own shade, a dark seam at each bed's foot
    const rk = sm(0.62, 1.0, t + 0.12 * nA);
    if (rk > 0) {
      const q = (h + 7 * N(x * 0.0035 + 1, z * 0.0035 - 2) + 2 * nB) / 11, k = Math.floor(q), f = q - k, hb = (Math.sin(k * 12.9898 + 4.1) * 43758.5453) % 1;
      tc.copy(K.r1).lerp(hb > 0 ? K.r2 : K.r3, Math.abs(hb)).multiplyScalar(0.92 + 0.12 * nA);
      tc.lerp(K.seam, (1 - sm(0.0, 0.14, f)) * 0.55);
      tc.lerp(K.wet, sm(8, 0.5, h) * 0.6);   // wet and dark at the foot
      out.lerp(tc, rk * sm(0.3, 2.5, h));
    }
    // snow: from the snow line up, patchy for 90 m below it; steep faces shed it, gullies and benches hold it
    const sl = G.snow + 55 * N(x * 0.0021 + 5, z * 0.0021) + 25 * nA, sk = sm(sl - 90, sl + 60, h + 50 * N(x * 0.012, z * 0.012)) * sm(1.25 + 0.2 * nB, 0.7, t);
    if (sk > 0) out.lerp(tc.copy(K.snowShade).lerp(K.snow, sm(0.3, 0.9, ny)), Math.min(1, sk * 1.15));
    // the glacier tongue: white on its back, blue toward the front, crevasses across the flow, moraine stripes along its edges
    const f = P.frame(x, z);
    if (f.s > G.len - 30) {
      const a = f.s - G.len, hw = Math.max(1, G.hwG(Math.max(0, a))), cV = Math.abs(f.u) - hw;
      if (cV < 25) {
        const crev = sm(0.82, 0.95, 0.5 + 0.5 * Math.sin(a * 0.33 + 3 * N(x * 0.01, z * 0.01))) * sm(0, 40, a) * (1 - sm(500, 900, a));
        tc.copy(K.ice).lerp(K.iceBlue, (1 - sm(0, 260, a)) * 0.6).lerp(K.crev, crev * 0.75);
        tc.lerp(K.moraine, sm(-60, -12, cV) * 0.8 + sm(0.06, 0.0, Math.abs(Math.abs(f.u) - hw * 0.35) / hw) * 0.35);
        out.lerp(tc, sm(25, -15, cV));
      }
    }
    return out;
  };
}

// ---- the coast ----------------------------------------------------------------------------------------------------------------------
/**
 * The waterline as kit lines ({ pts: Float32Array [x, z, ...], closed }): the outer coast (broken at the mouth) and the fjord's two
 * shores from the mouth to the Ice Wall (each carries `fjord: side`; the outer coast `fjord: 0`). From the shape's own coast distances:
 * the outer coast by bisection along rays, the shores straight from the plan. A generator (it yields through pace, if given); ds is
 * the spacing in metres.
 */
export function* coastLines(G, ds, pace = null) {
  const lines = [], g = {};
  const flush = (run, extra) => { if (run.length >= 8) lines.push(Object.assign({ pts: new Float32Array(run), closed: false }, extra)); };
  const n = Math.ceil((Math.PI * (G.P.half + G.P.wide) * 1.1) / ds), xs = new Float32Array(n * 2), keep = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const w = G.coastAt((i / n) * TAU); G.geo(w.x, w.z, g);
    xs[i * 2] = w.x; xs[i * 2 + 1] = w.z; keep[i] = g.cV > 2 || g.ice ? 1 : 0;
    if (pace && (i & 31) === 31 && pace.due()) { yield; pace.resume(); }
  }
  const s0 = keep.indexOf(0);
  if (s0 < 0) lines.push({ pts: xs, closed: true, fjord: 0 });
  else { let run = []; for (let k = 1; k <= n; k++) { const i = (s0 + k) % n; if (keep[i]) run.push(xs[i * 2], xs[i * 2 + 1]); else { flush(run, { fjord: 0 }); run = []; } } flush(run, { fjord: 0 }); }
  for (const side of [-1, 1]) {
    let run = [];
    for (let s = -300; s <= G.len; s += ds) {
      const w = G.shore(s, side, 0); G.geo(w.x, w.z, g);
      if (g.cE > 2) run.push(w.x, w.z); else { flush(run, { fjord: side }); run = []; }
      if (pace && (run.length & 127) === 0 && pace.due()) { yield; pace.resume(); }
    }
    const w = G.shore(G.len, side, 0); run.push(w.x, w.z);
    flush(run, { fjord: side });
  }
  return lines;
}

/** Cut kit lines into open pieces about len metres long (a closed line is opened at its first point). A fjord shore is cut at the
 *  next deep gully past that length (the cliff faces taper away into it, as they would anyway); the pieces share their cut point.
 *  G (the longfjord() view) is read only for fjord shores. */
export function splitShores(G, lines, len) {
  const out = [];
  for (const L of lines) {
    const p = L.closed ? Float32Array.from([...L.pts, L.pts[0], L.pts[1]]) : L.pts, n = p.length / 2; let s0 = 0, run = 0;
    for (let i = 1; i < n; i++) {
      run += Math.hypot(p[i * 2] - p[i * 2 - 2], p[i * 2 + 1] - p[i * 2 - 1]);
      if (run < len || i > n - 40) continue;
      if (L.fjord) { const s = G.P.frame(p[i * 2], p[i * 2 + 1]).s, a = G.gully(s + 3, L.fjord), b = G.gully(s, L.fjord), c = G.gully(s - 3, L.fjord); if (!(b > 0.5 && b >= a && b >= c) && run < len * 1.6) continue; }
      out.push({ pts: p.slice(s0 * 2, i * 2 + 2), closed: false, fjord: L.fjord }); s0 = i; run = 0;
    }
    out.push({ pts: p.slice(s0 * 2), closed: false, fjord: L.fjord });
  }
  return out;
}

// ---- the Ice Wall -----------------------------------------------------------------------------------------------------------------
const ICE_COL = { deep: S.C('#2f6f95'), dirty: S.C('#8fa6ad'), face: S.C('#cfe5ef'), rib: S.C('#78b6d9'), top: S.C('#f1f6f9'), serac: S.C('#e4f0f6'), seracBlue: S.C('#a9d2e6') };
/**
 * The ice front: a fluted face standing just in front of the ice's ramp in the height field, from under the water to its broken top,
 * deep blue below the water, grey-white at the tide, white and blue in its ribs above, with seracs on the tongue behind it. A Builder's
 * geometry in the kit's solid material (no program of its own). o: { ds (m between columns), rows, seracs (how many), seed }.
 */
export function iceWallMesh(G, H, o = {}) {
  const ds = o.ds ?? 3, rows = o.rows ?? 7, rng = mulberry((o.seed ?? 7) * 131 + 5), b = new S.Builder(o.seed ?? 7), P = G.P, L = G.len, F = G.front;
  const V3 = THREE.Vector3, tc = new THREE.Color(), hw = G.hwH + 10, cols = [];
  const ground = (x, z) => H(x, z) ?? seabed(x, z);
  for (let v = -hw; v <= hw + 0.01; v += ds) {
    const flute = Math.abs(Math.sin(v * 0.31 + 2.2 * N(v * 0.05, 3.1))), lean = 1.5 + 1.2 * N(v * 0.03, 7.7);
    const yTop = F + 2.2 * N(v * 0.04, 1.3) + 5 * Math.pow(ridged(v * 0.06, 2.9), 3);
    const foot = P.at(L - 4, v), yb = Math.max(ground(foot.x, foot.z), -95) - 2;
    const col = [];
    for (let r = 0; r <= rows; r++) {
      const f = r / rows, y = mix(yb, yTop, f), out = lean + 1.4 * flute + 0.6 * N(v * 0.2 + r, y * 0.1) - (r === rows ? 2.5 : 0) + (y < 0 ? 1.2 * (1 - f) : 0);
      const p = P.at(L - out, v); col.push(new V3(p.x, y, p.z));
    }
    cols.push({ col, flute });
  }
  const colAt = (fl) => (v) => {
    if (v.y < -1) return tc.copy(ICE_COL.deep).lerp(ICE_COL.dirty, sm(-25, -1, v.y) * 0.5);
    if (v.y < 3) return tc.copy(ICE_COL.dirty);
    return tc.copy(ICE_COL.face).lerp(ICE_COL.rib, (1 - fl) * 0.7 * sm(F, 6, v.y)).lerp(ICE_COL.top, sm(F - 6, F + 1, v.y));
  };
  for (let i = 1; i < cols.length; i++) {
    const A = cols[i - 1].col, B = cols[i].col, fl = Math.min(cols[i - 1].flute, cols[i].flute);
    for (let r = 0; r < rows; r++) { const g = new THREE.BufferGeometry().setFromPoints([A[r], A[r + 1], B[r], B[r], A[r + 1], B[r + 1]]); b.add(g, null, colAt(fl), { double: true }); g.dispose(); }
  }
  // seracs: broken blocks on the tongue's back behind the front, thinning out up the glacier
  const n = o.seracs ?? 80;
  for (let i = 0; i < n; i++) {
    const a = 5 + Math.pow(rng(), 1.6) * 170, v = (rng() - 0.5) * 2 * G.hwG(a) * 0.85, p = P.at(L + a, v), y = ground(p.x, p.z);
    const w = 3 + rng() * 6, h = 3 + rng() * 7 * (1 - a / 260);
    b.add(S.unitBox, S.mat(p.x, y + h * 0.3, p.z, (rng() - 0.5) * 0.5, rng() * TAU, (rng() - 0.5) * 0.5, w, h, w * (0.6 + rng() * 0.6)), tc.copy(ICE_COL.serac).lerp(ICE_COL.seracBlue, rng() * 0.6).clone());
  }
  const m = new THREE.Mesh(b.geometry(), S.mats().solid); m.name = 'north-ice-wall'; m.castShadow = true; m.receiveShadow = true;
  m.updateMatrix(); m.matrixAutoUpdate = false;
  return m;
}

// ---- waterfalls -------------------------------------------------------------------------------------------------------------------
/** Where the falls come down: the deepest gullies on the walls, away from Ravenhithe and the ice. [{ s, side, top }] */
export function fallsPlan(G, n = 4) {
  const out = [];
  for (let k = 0; k < 2 * n && out.length < n; k++) {
    const side = k % 2 ? 1 : -1, j = Math.floor(k / 2), lo = mix(500, G.len - 700, (j + 0.15) / n), hi = mix(500, G.len - 700, (j + 0.85) / n);
    let best = null;
    for (let s = lo; s < hi; s += 10) { if (G.shelfK(s, side) > 0 || Math.abs(s - G.tS) < SHELF.len) continue; const g = G.gully(s, side); if (!best || g > best.g) best = { s, g }; }
    if (best && best.g > 0.5 && !out.some((q) => Math.abs(q.s - best.s) < 600)) out.push({ s: best.s, side, top: G.tops(best.s, side) * 0.82 });
  }
  return out;
}
function fallMesh(b, G, H, f) {
  const V3 = THREE.Vector3, k = G.kWall(f.s, f.side), cTop = (f.top / k) * 1.25, white = S.C('#f3f7f9'), blue = S.C('#c4d9e6'), tc = new THREE.Color();
  let prev = null, topY = 0;
  for (let c = cTop; c >= -1; c -= 3) {
    const p = G.shore(f.s, f.side, c), y = (H(p.x, p.z) ?? 0) + (c < 2 ? 0.15 : 1.4), w = 1.6 + 2.6 * sm(cTop, 0, c);
    const a = G.shore(f.s - w, f.side, c), bb = G.shore(f.s + w, f.side, c), row = [new V3(a.x, y, a.z), new V3(bb.x, y, bb.z)];
    if (!prev) topY = y;
    else { const g = new THREE.BufferGeometry().setFromPoints([prev[0], row[0], prev[1], prev[1], row[0], row[1]]); b.add(g, null, (v) => tc.copy(white).lerp(blue, 0.5 + 0.5 * Math.sin(v.y * 0.7 + v.x * 0.3)), { double: true }); g.dispose(); }
    prev = row;
  }
  const foot = G.shore(f.s, f.side, -4);
  b.add(S.unitIco, S.mat(foot.x, 0.05, foot.z, 0, 0, 0, 7, 0.25, 7), S.C('#eef4f6'));   // the foam where it meets the fjord
  return { x: foot.x, z: foot.z, y: topY };
}

// ---- the near build ---------------------------------------------------------------------------------------------------------------
const GN_COLS = ['#6a6f75', '#7b7f84', '#5b6066', '#868a8e'];
/** Tilt and sink a big rock into a wall (Scatter.addOn refuses a footprint on ground this steep, so the tilt is worked out here). */
function wallRock(sc, H, key, x, z, s, ry, c, sink = 0.45) {
  const e = 2, h = H(x, z); if (h == null) return null;
  const gx = (H(x + e, z) - H(x - e, z)) / (2 * e), gz = (H(x, z + e) - H(x, z - e)) / (2 * e), ny = 1 / Math.hypot(gx, 1, gz), nx = -gx * ny, nz = -gz * ny;
  if (!Number.isFinite(gx + gz)) return null;
  const cr = Math.cos(ry), sr = Math.sin(ry), lx = cr * nx - sr * nz, lz = sr * nx + cr * nz;
  sc.add(key, x, h - s * sink, z, { ry, s, sx: 1.1, sy: 0.8, sz: 1, c, tz: -Math.asin(clamp(lx, -0.95, 0.95)), tilt: Math.atan2(lz, ny) });
  return h;
}

export function* build(I, ctx) {
  const shp = shape(I), H = shp.height, G = shp.plan, P = G.P;
  const K = yield* S.beginIsland(I, shp, ctx, { extent: 8, cell: 4 });   // a token extent: the coast comes from the shape, not a contour
  const { sc, rng, obstacles } = K, pace = K.pace, g = {}, cols = GN_COLS.map(S.C), tc = new THREE.Color();
  const lines = yield* coastLines(G, 3, pace); K.lines = lines;
  const fjordL = lines.filter((L) => L.fjord), outerL = lines.filter((L) => !L.fjord);
  yield 'coast';
  // Ravenhithe's footprint (task 2.4 builds the town): no rocks, trees or cliff faces on the shelf or its waterfront
  const inTown = (x, z, pad = 0) => { G.geo(x, z, g); return g.side === G.tSide && !g.ice && Math.abs(g.s - G.tS) < SHELF.len / 2 + pad && g.cV > -40 && g.cV < SHELF.depth - 15 + pad; };
  const nearFront = (x, z) => P.frame(x, z).s > G.len - 25;
  // the cliff faces: the lowest 30 m of the walls in gneiss beds, the outer coast's in fewer, coarser columns (in pieces: cliffFaces
  // merges and smooths its whole mesh in one step, so each call gets under 800 m of shore, the outer coast's 1.6 km)
  const faceOpts = { bands: GNEISS.bands, foot: GNEISS.foot, lip: GNEISS.lip, steep: 0.6, maxRun: 24, maxTop: 34, ledge: 0.55, gap: 3, taper: 4, seed: 13 };
  const fjordP = splitShores(G, fjordL, 500), outerP = splitShores(G, outerL, 1600);
  for (const piece of fjordP) {
    const m = yield* cliffFaces([piece], H, { ...faceOpts, pace, minTop: 8, ds: 3.6, rows: 6, jag: 0.9, minRun: 5, skip: (x, z) => inTown(x, z, 60) || nearFront(x, z) });
    if (m) { m.name = 'north-fjord-faces'; K.group.add(m); }
    yield 'faces';
  }
  for (const piece of outerP) {
    const m = yield* cliffFaces([piece], H, { ...faceOpts, pace, minTop: 8, ds: 7, rows: 3, jag: 0.7, minRun: 4, maxTop: 26, seed: 17 });
    if (m) { m.name = 'north-outer-faces'; K.group.add(m); }
    yield 'outer faces';
  }
  // Ravenhithe's beach: the only swash (the walls drop straight into deep water)
  const townLines = lines.map((L) => { const pts = []; for (let i = 0; i < L.pts.length; i += 2) if (inTown(L.pts[i], L.pts[i + 1], 120)) pts.push(L.pts[i], L.pts[i + 1]); return { pts: new Float32Array(pts), closed: false }; }).filter((L) => L.pts.length >= 8);
  const sw = yield* S.swashMesh(townLines, H, { pace }); if (sw) K.group.add(sw);
  yield 'swash';
  // talus along the walls' foot, weed and wrack on the few gentle stretches; fewer rocks on the long outer coast
  const shoreOpts = { pace, rng, H, obstacles, anchors: K.anchors, rockKit: ['rockA', 'rockB', 'graniteA'], rockCols: GN_COLS, rockSink: 0.3, wrack: 0.2, pools: 0.4, grass: 'tussock', grassH: 2, grassK: 0.2, seed: 31 };
  // (piece by piece: dressShore resamples its lines in one step)
  for (const piece of fjordP) { yield* S.dressShore(sc, [piece], { ...shoreOpts, rocks: 0.75, rockK: 0.09, rockBias: 0.3, rockSize: 1.4, skip: (x, z) => inTown(x, z, 10) || nearFront(x, z) }); yield 'shore'; }
  for (const piece of outerP) { yield* S.dressShore(sc, [piece], { ...shoreOpts, rocks: 0.5, rockK: 0.05, rockBias: 0.1, rockSize: 1.3 }); yield 'shore'; }
  yield 'shore';
  // scree under every deep gully: a fan of fallen blocks at the wall's foot (only on the shape's own ground: the channel is seabed.js's)
  let scree = 0;
  for (const side of [-1, 1]) for (let s = 120; s < G.len - 100; s += 9) {
    const gs = G.gully(s, side);
    if (gs < 0.55 || gs < G.gully(s - 9, side) || gs < G.gully(s + 9, side) || G.shelfK(s, side) > 0) continue;
    for (let i = 0; i < 16; i++) {
      const c = Math.pow(rng(), 1.5) * 38, d = (rng() - 0.5) * (10 + c * 0.9), p = G.shore(s + d, side, c);
      const sz = 0.4 + Math.pow(rng(), 2) * (c < 10 ? 2.2 : 1.2), key = rng() < 0.6 ? 'rockC' : rng() < 0.5 ? 'rockA' : 'slab';
      if (H(p.x, p.z) == null) continue;
      if (sc.addOn(H, key, p.x, p.z, { ry: rng() * TAU, s: sz, sy: 0.6 + rng() * 0.4, c: tc.copy(cols[(rng() * 4) | 0]).multiplyScalar(0.9 + rng() * 0.2).clone(), sink: 0.3 }) != null) { scree++; if (sz > 1) obstacles.push({ x: p.x, z: p.z, r: sz }); }
    }
    if (pace.due()) { yield; pace.resume(); }
  }
  yield 'scree';
  // outcrops on the walls: big blocks of the rock kit, sunk into the slope, whose facets break up the far tiles' long triangles
  let outcrops = 0;
  for (let i = 0; i < 520 && outcrops < 300; i++) {
    const side = rng() < 0.5 ? -1 : 1, s = mix(0, G.len + 300, rng()), T = G.tops(s, side), c = 35 + rng() * (T / G.kWall(s, side)) * 1.1, p = G.shore(s, side, c);
    if (inTown(p.x, p.z, 40)) continue;
    G.geo(p.x, p.z, g); if ((g.ice && g.cV < 30) || g.cE < 20) continue;
    const sz = 2.5 + Math.pow(rng(), 1.7) * 7, key = rng() < 0.45 ? 'graniteA' : rng() < 0.6 ? 'rockB' : 'slab';
    if (wallRock(sc, H, key, p.x, p.z, sz, Math.atan2(P.d.x, P.d.z) + (rng() - 0.5) * 0.8, tc.copy(cols[(rng() * 4) | 0]).multiplyScalar(0.85 + rng() * 0.2).clone()) != null) outcrops++;
    if ((i & 15) === 15 && pace.due()) { yield; pace.resume(); }
  }
  yield 'outcrops';
  // birch and pine on the lower slopes and the benches, thicker toward the milder mouth; tussock and fern higher up
  let trees = 0;
  for (let i = 0; i < 2600 && trees < 170; i++) {
    const side = rng() < 0.5 ? -1 : 1, s = mix(G.len - 400, -200, Math.sqrt(rng())), c = 6 + rng() * 260, p = G.shore(s, side, c), h = H(p.x, p.z);
    if (h == null || h < 2.5 || h > 230 || inTown(p.x, p.z, 8)) continue;
    if (S.slopeAt(H, p.x, p.z, 1.5) > 0.75) continue;
    const pine = rng() < 0.45 + 0.3 * sm(60, 200, h);
    if (sc.addOn(H, pine ? 'pine' : 'windtree', p.x, p.z, { ry: rng() * TAU, s: (pine ? 0.8 : 0.65) + rng() * 0.4, c: tc.setRGB(0.85 + rng() * 0.2, 0.9 + rng() * 0.15, 0.85 + rng() * 0.15).clone() }) != null) { trees++; obstacles.push({ x: p.x, z: p.z, r: 0.5 }); }
    if ((i & 31) === 31 && pace.due()) { yield; pace.resume(); }
  }
  let cover = 0;
  for (let i = 0; i < 2400 && cover < 300; i++) {
    const side = rng() < 0.5 ? -1 : 1, s = mix(0, G.len, rng()), c = 4 + rng() * 420, p = G.shore(s, side, c), h = H(p.x, p.z);
    if (h == null || h < 1.5 || h > 380 || inTown(p.x, p.z, 0)) continue;
    if (S.slopeAt(H, p.x, p.z, 1.5) > 0.9) continue;
    if (sc.addOn(H, rng() < 0.7 ? 'tussock' : 'fern', p.x, p.z, { ry: rng() * TAU, s: 0.7 + rng() * 0.6 }) != null) cover++;
    if ((i & 31) === 31 && pace.due()) { yield; pace.resume(); }
  }
  yield 'slopes';
  // the Ice Wall and the seracs on the tongue
  K.group.add(iceWallMesh(G, H, { ds: 3, rows: 7, seracs: 90, seed: I.seed || 7 }));
  yield 'ice';
  // waterfalls down the deepest gullies
  const fb = new S.Builder((I.seed || 1) * 3 + 1), falls = fallsPlan(G).map((f) => ({ ...f, ...fallMesh(fb, G, H, f) }));
  if (fb.tris) { const m = new THREE.Mesh(fb.geometry(), S.mats().solid); m.name = 'north-falls'; m.updateMatrix(); m.matrixAutoUpdate = false; K.group.add(m); }
  yield 'falls';
  // anchors: for Ravenhithe (2.4), the ice (2.2, 3.3), the big animals in the fjord (2.3), its boats (2.7)
  const ground = (x, z) => H(x, z) ?? seabed(x, z), heading = Math.atan2(P.d.x, P.d.z);
  const quay = (() => { for (let c = 0; c > -120; c -= 2) { const p = G.shore(G.tS, G.tSide, c), h = ground(p.x, p.z); if (h < -5) return { x: p.x, z: p.z, depth: -h, out: -c }; } return null; })();
  K.anchors.town = { x: P.town.x, z: P.town.z, y: ground(P.town.x, P.town.z), side: P.town.side, len: SHELF.len, depth: SHELF.depth, facing: Math.atan2(-G.tSide * P.n.x, -G.tSide * P.n.z), quay };
  K.anchors.mouth = { x: P.M.x, z: P.M.z, heading };   // heading: the way in, up the fjord
  K.anchors.sill = { x: P.sill.x, z: P.sill.z, y: ground(P.sill.x, P.sill.z) };
  K.anchors.iceWall = { x: P.head.x, z: P.head.z, y: G.front, heading, halfWidth: G.hwH, height: G.front };
  const gl = P.at(G.len + 600, 0); K.anchors.glacier = { x: gl.x, z: gl.z, y: ground(gl.x, gl.z) };
  K.anchors.fjord = []; for (let s = 0; s <= G.len; s += 250) { const c = P.at(s, 0); K.anchors.fjord.push({ x: c.x, z: c.z, s, hw: P.halfW(s), depth: -ground(c.x, c.z) }); }
  K.anchors.falls = falls.map((f) => ({ x: f.x, z: f.z, y: f.y, side: f.side }));
  K.stats = { scree, outcrops, trees, cover };
  const mid = P.at(G.tS, 0);
  K.landmarks.push({ name: 'The Ice Wall', x: P.head.x, y: G.front, z: P.head.z }, { name: I.name || 'The fjord', x: mid.x, y: 0, z: mid.z });
  yield 'anchors';
  return yield* S.finishIsland(K, null);
}

// ---- the far model ----------------------------------------------------------------------------------------------------------------
/** Far version: the surf on the outer coast, the Ice Wall and the seracs (coarse), groves of birch and pine on the lower slopes. Built
 *  from the plan alone (no contour): a few milliseconds. The streamed tiles draw the land and its snow. */
export function buildFar(I, ctx) { return S.runToEnd(farOnly(I)); }
function* farOnly(I) {
  const shp = shape(I), H = shp.height, G = shp.plan;
  const lines = yield* coastLines(G, 40), outer = lines.filter((L) => !L.fjord);
  const ice = iceWallMesh(G, H, { ds: 14, rows: 3, seracs: 14, seed: I.seed || 7 }); ice.name = 'far-ice-wall'; ice.castShadow = false;
  const fur = S.farFur(I, shp, { kind: 'wind', count: 320, minH: 2.5, maxH: 220, slope: 0.75, colors: ['#2c4632', '#55704a'], rim: 0.8, lines: lines.filter((L) => L.fjord) });
  return yield* S.farIsland(I, shp, { lines: outer, surfDs: 40, fur: false, extra: fur ? [ice, fur] : [ice] });
}
