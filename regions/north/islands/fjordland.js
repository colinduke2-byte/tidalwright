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
// varies across it. What hides that: (1) the painter varies the rock with height as well as place, in level beds with dark seams, and
// stains it down the fall line, so nothing smears evenly; (2) a dark wet band and a weed line at the water with uneven tops, and
// clusters of big fallen blocks along the walls' foot (the kit's rocks; a cliff-face skin there read as a level grey stripe);
// (3) scree under each gully and outcrops (the rock kit's blocks, scaled up and sunk) on the walls, whose facets break up a far
// tile's long triangles;
// (4) gullies, ribs, buttresses and benches in the shape itself.
//
// The frame ledger: nothing here traces a contour over the island (it is 30 times the area of a home island). The coast lines come
// from the shape's own coast distances (the waterline is exactly where one is 0), every loop yields through the kit's pace, the
// shore dressing is made in pieces under 1 km, the Ice Wall is paced, and the far model is built from the plan alone, in a few milliseconds.
import * as THREE from 'three';
import { TAU, N, fbm, sm, mix, clamp, ridged, mulberry, profile } from '../../../islands/common.js';
import * as S from '../../../shore.js';
import { makeGroundPainter } from '../../../ground-paint.js';
import { strataMaterial } from '../../../cliff-kit.js';
import { seabed } from '../seabed.js';
import { fjordPlan, GNEISS } from './plan.js';
import { dressTown, townFar, townWarm } from '../town.js';   // Ravenhithe (task 2.4): its dressing hooks

/** Ravenhithe's shelf: along-shore length, width from the waterline (m) and its height at the back (m). */
export const SHELF = { len: 560, depth: 230, top: 6.2 };
export const gneissMat = () => strataMaterial(GNEISS.bands.map(S.C), S.C(GNEISS.foot));
/** Programs this kind draws that the shore kit's own set does not hold (the region's warm list takes them), and a townsperson's rig
 *  (task 2.4, town.js townWarm: the character program, linked at sea rather than on arrival). */
export function warm() { return [gneissMat(), ...townWarm()]; }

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
      // gullies cut back into the wall; buttresses and ribs stand out from it between them, slanting a little as they climb
      const rib = ridged(s * 0.0105 + cV * 0.0016 + side * 7.1, G.sd + 2.3), Tl = Math.max(T - base, 60);
      const c2 = cV - 26 * G.gully(s, side) * sm(10, 120, cV) + 16 * (rib - 0.45) * sm(6, 60, cV) * (1 - sm(Tl * 0.55, Tl * 0.9, cV * G.kWall(s, side)));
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
    // (the rough is drawn out down the fall line: streaks along the shore, slower with height, not even lumps)
    h += ((3.6 * fbm(s * 0.045 + side * 3.3, h * 0.011 + c * 0.004, 2) + 1.6 * N(x * 0.03, z * 0.03)) * sm(8, 40, c) + sm(0.82, 0.99, tt) * (85 * ridged(x * 0.0017 + G.sd, z * 0.0017 - 3) + 22 * N(x * 0.006, z * 0.006) - 6)) * (1 - flat);
    return Math.max(h, 0.02 * Math.min(c, 10));
  }
  return { height, color: painter(G), plan: G, geo: (x, z, o = {}) => G.geo(x, z, o), fur: null, landR: I.r * 1.25 };
}

// ---- the painter ------------------------------------------------------------------------------------------------------------------
// The ground painter for the shores, the grass of the shelf and the sea floor; over it, the walls' gneiss: dark cool grey in level beds
// that wander with place (never running straight down the wall), darker in water stains down the fall line, a little lighter with
// height and warmer on the sunny shore; birch scrub and grass ledges on the gentler lower slopes; a dark wet band at the water with
// an uneven weed line; snow, the brightest thing, from the snow line up, patchy below it, shed by steep faces and lying in the gullies;
// the glacier's ice with its crevasses and moraine stripes.
function painter(G) {
  const base = makeGroundPainter({ sand: '#6f6b62', sandHi: '#837f74', wet: '#3c3b36', shallow: '#5d5b51', reef: '#4f4e46', deep: '#3a3b39',
    rock: '#575c62', rockDark: '#3d4248', grass: '#4f6e3c', grassDark: '#36522e', grassLight: '#6f8a4a', soil: '#4e4436', dry: '#7c7850', wrack: '#3a3527',
    beach: 3, beachMax: 0.8, rockSlope: 0.8 });
  const K = {
    r1: S.C('#4a5057'), r2: S.C('#5a6169'), r3: S.C('#3b4148'), seam: S.C('#262b30'), wet: S.C('#22272b'), weed: S.C('#3d3a25'), stain: S.C('#2e3338'),
    warm: S.C('#5a5852'), scrub: S.C('#3f5a31'), grass: S.C('#5f7c43'), birch: S.C('#6b7f45'),
    snow: S.C('#f8fbfd'), snowShade: S.C('#d6e0ea'), ice: S.C('#d4e6ef'), iceBlue: S.C('#8fbfd8'), crev: S.C('#4f88ad'), moraine: S.C('#55524e'),
    heath: S.C('#5a4c3e'),
  };
  const tc = new THREE.Color(), P = G.P;
  return (x, z, h, ny, out) => {
    base(x, z, h, ny, out);
    if (h < 0.3) return out;
    const f = P.frame(x, z), side = f.u >= 0 ? 1 : -1;
    const t = Math.sqrt(Math.max(0, 1 - ny * ny)) / Math.max(ny, 0.05);   // slope: rise over run
    const nA = N(x * 0.011 + h * 0.017, z * 0.011 - h * 0.013), nB = N(x * 0.05 + h * 0.06, z * 0.05 - h * 0.05);   // noise that moves with height too
    if (h > 60) out.lerp(K.heath, sm(60, 200, h) * 0.4 * sm(0.9, 0.3, t));   // heath browns the higher slopes
    // the gneiss: beds about 11 m thick, each its own shade, a dark seam at each bed's foot
    const rk = sm(0.62, 1.0, t + 0.12 * nA);
    if (rk > 0) {
      const q = (h + 7 * N(x * 0.0035 + 1, z * 0.0035 - 2) + 2 * nB) / 11, k = Math.floor(q), fq = q - k, hb = (Math.sin(k * 12.9898 + 4.1) * 43758.5453) % 1;
      tc.copy(K.r1).lerp(hb > 0 ? K.r2 : K.r3, Math.abs(hb)).multiplyScalar(0.9 + 0.14 * nA);
      tc.lerp(K.seam, (1 - sm(0.0, 0.14, fq)) * 0.5);
      tc.lerp(K.stain, sm(0.25, 0.75, N(f.s * 0.07 + side * 9.1, h * 0.0035 + x * 0.0004)) * 0.55);   // water stains down the fall line
      if (side > 0) tc.lerp(K.warm, 0.25);                                                           // the sunny shore a little warmer
      tc.multiplyScalar(0.92 + 0.16 * sm(0, 500, h));                                                // a little paler with height (lichen)
      out.lerp(tc, rk);
    }
    // the lower slopes: birch scrub and grass on whatever ground is gentle enough to hold it
    const green = sm(1.15, 0.6, t + 0.15 * nB) * sm(190, 70, h + 40 * nA) * sm(0.8, 3, h);
    if (green > 0) out.lerp(tc.copy(K.scrub).lerp(nA > 0 ? K.grass : K.birch, Math.abs(nA) * 1.4), green * 0.9);
    // the water's edge: dark wet rock up to an uneven line, the weed below it
    const wetTop = 1.6 + 1.4 * N(x * 0.045, z * 0.045) + 0.8 * N(x * 0.21, z * 0.21), weedTop = 0.6 + 0.5 * N(x * 0.09 + 3, z * 0.09);
    out.lerp(K.wet, sm(wetTop, wetTop - 0.8, h) * 0.75 * sm(0.3, 0.8, t + 0.4));
    out.lerp(K.weed, sm(weedTop, weedTop - 0.25, h) * 0.8);
    // snow: from the snow line up, patchy for 90 m below it; steep faces shed it, gullies hold it down to 120 m
    const sl = G.snow + 55 * N(x * 0.0021 + 5, z * 0.0021) + 25 * nA;
    let sk = sm(sl - 90, sl + 60, h + 50 * N(x * 0.012, z * 0.012)) * sm(1.25 + 0.2 * nB, 0.7, t);
    if (f.s > -200 && f.s < G.len + 200) sk = Math.max(sk, sm(0.6, 0.9, G.gully(f.s, side) + 0.12 * nB) * sm(130, 230, h + 40 * nA) * sm(1.9, 1.1, t) * sm(-0.2, 0.3, N(f.s * 0.04 + side, h * 0.012)));
    if (sk > 0) out.lerp(tc.copy(K.snowShade).lerp(K.snow, sm(0.3, 0.9, ny)), Math.min(1, sk * 1.15));
    // the glacier tongue: white on its back, blue toward the front, crevasses across the flow, moraine stripes along its edges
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
const ICE_COL = {
  deep: S.C('#1f5d86'), dirty: S.C('#7d857f'), grime: S.C('#5f6461'), face: S.C('#d3e6ef'), blue: S.C('#6aa6cf'), crev: S.C('#2c6d9c'),
  top: S.C('#f4f8fb'), serac: S.C('#e6f1f7'), seracBlue: S.C('#9fcbe3'), brash: S.C('#eef5f8'),
};
/**
 * The ice front: a broken tidewater face standing in front of the ice's ramp in the height field. It is cut into slabs 12 to 40 m
 * wide, each its own height (30 to 48 m), set back where a slab has calved or jutting out over a step above; deep blue clefts open at
 * irregular places between slabs; it is deep blue under the water, grimy grey at the tide, white and blue above, and its top runs
 * back into the ice. Seracs stand on the tongue behind it, fallen blocks and brash ice float at its foot. A Builder's geometry in
 * the kit's solid material (no program of its own). o: { ds (m between columns), rows, seracs, blocks, brash (how many), seed }.
 * Returns the mesh; mesh.userData.blocks lists the fallen blocks ({ x, z, r }) for the obstacles.
 */
export function iceWallMesh(G, H, o = {}) { return S.runToEnd(iceWallGen(G, H, o, null)); }
/** iceWallMesh as a generator that yields through the kit's pace (the near build's). */
export function* iceWallGen(G, H, o = {}, pace = null) {
  const step = function* () { if (pace && pace.due()) { yield; pace.resume(); } };
  const ds = o.ds ?? 3, rows = o.rows ?? 7, rng = mulberry((o.seed ?? 7) * 131 + 5), b = new S.Builder(o.seed ?? 7), P = G.P, L = G.len, F = G.front;
  const V3 = THREE.Vector3, tc = new THREE.Color(), hw = G.hwH + 10, cols = [];
  const ground = (x, z) => H(x, z) ?? seabed(x, z);
  // the slabs along the front, and the clefts between some of them
  const slabs = [];
  for (let v = -hw - 5; v < hw + 5;) {
    const w = 8 + Math.pow(rng(), 1.3) * 48, h0 = clamp(F + (rng() - 0.45) * 17, F - 10, F + 8), h1 = clamp(h0 + (rng() - 0.5) * 12, F - 10, F + 8);
    slabs.push({ v0: v, v1: v + w, h0, h1, top: Math.max(h0, h1), back: rng() < 0.4 ? 2 + rng() * 5 : rng() * 1.2, jut: rng() < 0.45 ? 2 + rng() * 5 : 0,
      jutAt: 0.35 + rng() * 0.45, drop: rng() < 0.35 ? { at: 0.2 + rng() * 0.6, by: 4 + rng() * 8 } : null, tint: rng(),
      cleft: slabs.length > 0 && rng() < 0.6, cw: 3 + rng() * 5, cd: 5 + rng() * 6 });
    v += w;
  }
  const slabAt = (v) => slabs.find((q) => v < q.v1) || slabs[slabs.length - 1];
  for (let v = -hw; v <= hw + 0.01; v += ds) {
    const q = slabAt(v), e = Math.min(v - q.v0, q.v1 - v), u = (v - q.v0) / (q.v1 - q.v0), cl = q.cleft ? sm(q.cw, 0, v - q.v0) : 0;   // cl: in the cleft at the slab's start
    const jag = 1.4 * N(v * 0.13, 5.5) + 0.6 * N(v * 0.5, 1.1), drop = q.drop && u > q.drop.at ? q.drop.by : 0;
    const yTop = mix(q.h0, q.h1, u) - drop - 2 * sm(3, 0, e) + jag - cl * 8, foot = P.at(L - 8, v), yb = Math.max(ground(foot.x, foot.z), -95) - 2;
    const col = [], wob = 1.2 * N(v * 0.09, 8.8);   // smooth along the front: no slat from one column to the next
    for (let r = 0; r <= rows; r++) {
      const f = r / rows, y = mix(yb, yTop, f);
      let out = 8 + wob - q.back * sm(0.25, 0.9, f) + q.jut * sm(q.jutAt, q.jutAt + 0.06, f) - (drop ? 2.5 * sm(0.6, 1, f) : 0) - cl * q.cd + 0.8 * N(v * 0.25 + r * 1.7, y * 0.08) + (y < 0 ? 1.5 * (1 - f) : 0);
      if (r === rows) out -= 2 + 1.2 * N(v * 0.2, 3.3);
      const p = P.at(L - out, v); col.push(new V3(p.x, y, p.z));
    }
    const back = P.at(L + 7, v); col.push(new V3(back.x, yTop - 1, back.z));   // the top runs back into the ice
    cols.push({ col, q, cl });
    yield* step();
  }
  const colAt = (q, cl) => (p) => {
    if (p.y < -1) return tc.copy(ICE_COL.deep).lerp(ICE_COL.dirty, sm(-20, -1, p.y) * 0.4);
    const band = 2.5 + 1.8 * N(p.x * 0.08, p.z * 0.08);   // the grimy band at the tide: uneven, not a level stripe
    if (p.y < band) return tc.copy(ICE_COL.grime).lerp(ICE_COL.dirty, sm(-1, band, p.y));
    tc.copy(ICE_COL.face).lerp(ICE_COL.blue, 0.1 + 0.6 * q.tint * sm(q.top, 6, p.y) + 0.3 * sm(0.15, 0.7, N(p.x * 0.11, p.y * 0.05 + q.tint * 9)));
    tc.lerp(ICE_COL.crev, cl * 0.9);
    return tc.lerp(ICE_COL.top, sm(q.top - 5, q.top + 0.5, p.y) * (1 - cl) * 0.8);
  };
  for (let i = 1; i < cols.length; i++) {
    const A = cols[i - 1].col, B = cols[i].col, q = cols[i].q, cl = Math.max(cols[i - 1].cl, cols[i].cl);
    for (let r = 0; r < A.length - 1; r++) { const g = new THREE.BufferGeometry().setFromPoints([A[r], A[r + 1], B[r], B[r], A[r + 1], B[r + 1]]); b.add(g, null, colAt(q, cl), { double: true }); g.dispose(); }
    yield* step();
  }
  // seracs: big broken blocks on the tongue's back, most just behind the front, thinning out up the glacier
  const n = o.seracs ?? 80;
  for (let i = 0; i < n; i++) {
    const a = 3 + Math.pow(rng(), 2) * 220, v = (rng() - 0.5) * 2 * G.hwG(a) * 0.9, p = P.at(L + a, v), y = ground(p.x, p.z);
    const w = 4 + rng() * 10 * (1 - a / 400), h = 4 + rng() * 9 * (1 - a / 300);
    yield* step();
    b.add(rng() < 0.3 ? S.unitIco : S.unitBox, S.mat(p.x, y + h * 0.25, p.z, (rng() - 0.5) * 0.6, rng() * TAU, (rng() - 0.5) * 0.6, w, h, w * (0.5 + rng() * 0.7)), tc.copy(ICE_COL.serac).lerp(ICE_COL.seracBlue, rng() * 0.7).clone());
  }
  // fallen blocks and brash ice on the water at the foot, thinning out down the fjord
  const blocks = [], nb = o.blocks ?? 18, nr = o.brash ?? 220;
  for (let i = 0; i < nb + nr; i++) {
    const big = i < nb, d = 10 + Math.pow(rng(), big ? 1.3 : 1.8) * (big ? 70 : 240), v = (rng() - 0.5) * 2 * (G.hwH - 15), p = P.at(L - d, v);
    const w = big ? 4 + rng() * 7 : 0.6 + Math.pow(rng(), 2) * 3, h = big ? w * (0.5 + rng() * 0.5) : w * (0.3 + rng() * 0.3);
    b.add(big || rng() < 0.5 ? S.unitIco : S.unitBox, S.mat(p.x, h * (big ? 0.15 : 0.05), p.z, (rng() - 0.5) * 0.5, rng() * TAU, (rng() - 0.5) * 0.5, w, h, w * (0.6 + rng() * 0.5)),
      tc.copy(ICE_COL.brash).lerp(ICE_COL.seracBlue, rng() * (big ? 0.7 : 0.35)).clone());
    if (big) blocks.push({ x: p.x, z: p.z, r: w * 0.8 });
    yield* step();
  }
  const m = new THREE.Mesh(b.geometry(), S.mats().solid); m.name = 'north-ice-wall'; m.castShadow = true; m.receiveShadow = true;
  m.userData.blocks = blocks; m.updateMatrix(); m.matrixAutoUpdate = false;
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
  // (the shores in pieces: dressShore resamples its lines in one step)
  const fjordP = splitShores(G, fjordL, 500), outerP = splitShores(G, outerL, 1600);
  // the walls' foot: an uneven apron of big fallen blocks, some awash, some standing in the water, in clusters with gaps between
  // (no cliff-face skin here: from out on the water a skin of level strata read as a grey stripe along the whole shore)
  let apron = 0;
  for (const L of fjordP) {
    const p = L.pts;
    for (let i = 0; i < p.length; i += 6) {
      const x = p[i], z = p[i + 1], dens = sm(-0.3, 0.5, N(x * 0.013 + 2.2, z * 0.013 - 0.7));
      if (rng() > dens * 0.7 || inTown(x, z, 30) || nearFront(x, z)) continue;
      const f = P.frame(x, z), side = f.u >= 0 ? 1 : -1, k = 1 + ((rng() * 2.4) | 0);
      for (let j = 0; j < k; j++) {
        const c = -5 + Math.pow(rng(), 1.4) * 14, q = G.shore(f.s + (rng() - 0.5) * 8, side, c), sz = 1.3 + Math.pow(rng(), 1.6) * 4.5;
        const key = rng() < 0.45 ? 'graniteA' : 'rockB';
        const y = wallRock(sc, H, key, q.x, q.z, sz, rng() * TAU, tc.copy(cols[(rng() * 4) | 0]).multiplyScalar(0.7 + rng() * 0.2).clone(), 0.3);
        if (y != null) { apron++; if (y + sz * 0.5 > -0.3 && sz > 1.2) obstacles.push({ x: q.x, z: q.z, r: sz * 0.9 }); }
      }
    }
    if (pace.due()) { yield; pace.resume(); }
  }
  yield 'apron';
  // Ravenhithe's beach: the only swash (the walls drop straight into deep water)
  const townLines = lines.map((L) => { const pts = []; for (let i = 0; i < L.pts.length; i += 2) if (inTown(L.pts[i], L.pts[i + 1], 120)) pts.push(L.pts[i], L.pts[i + 1]); return { pts: new Float32Array(pts), closed: false }; }).filter((L) => L.pts.length >= 8);
  const sw = yield* S.swashMesh(townLines, H, { pace }); if (sw) K.group.add(sw);
  yield 'swash';
  // talus along the walls' foot, weed and wrack on the few gentle stretches; fewer rocks on the long outer coast
  const shoreOpts = { pace, rng, H, obstacles, anchors: K.anchors, rockKit: ['rockA', 'rockB', 'graniteA'], rockCols: GN_COLS, rockSink: 0.3, wrack: 0.35, pools: 0, grass: 'tussock', grassH: 2, grassK: 0.2, seed: 31 };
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
  for (let i = 0; i < 6000 && trees < 250; i++) {
    const side = rng() < 0.5 ? -1 : 1, s = mix(G.len - 400, -200, Math.sqrt(rng())), c = 6 + rng() * 300, p = G.shore(s, side, c), h = H(p.x, p.z);
    if (h == null || h < 2.5 || h > 260 || inTown(p.x, p.z, 8)) continue;
    if (S.slopeAt(H, p.x, p.z, 1.5) > 0.85) continue;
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
  const ice = yield* iceWallGen(G, H, { ds: 3, rows: 7, seracs: 110, blocks: 18, brash: 220, seed: I.seed || 7 }, pace); K.group.add(ice);
  for (const q of ice.userData.blocks) obstacles.push(q);
  yield 'ice';
  // waterfalls down the deepest gullies
  const fb = new S.Builder((I.seed || 1) * 3 + 1), falls = fallsPlan(G).map((f) => ({ ...f, ...fallMesh(fb, G, H, f) }));
  if (fb.tris) { const m = new THREE.Mesh(fb.geometry(), S.mats().solid); m.name = 'north-falls'; m.updateMatrix(); m.matrixAutoUpdate = false; K.group.add(m); }
  yield 'falls';
  yield* dressTown(K, I);   // Ravenhithe on the shelf (task 2.4; only for a record with a `town`)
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
  K.stats = { apron, scree, outcrops, trees, cover };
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
  const ice = iceWallMesh(G, H, { ds: 8, rows: 3, seracs: 18, blocks: 6, brash: 0, seed: I.seed || 7 }); ice.name = 'far-ice-wall'; ice.castShadow = false;
  const fur = S.farFur(I, shp, { kind: 'wind', count: 320, minH: 2.5, maxH: 220, slope: 0.75, colors: ['#2c4632', '#55704a'], rim: 0.8, lines: lines.filter((L) => L.fjord) });
  const town = townFar(I, H);   // Ravenhithe's far model (task 2.4)
  return yield* S.farIsland(I, shp, { lines: outer, surfDs: 40, fur: false, extra: [ice, fur, town].filter(Boolean) });
}
