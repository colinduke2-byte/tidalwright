// Longfjord (the cold north, regions/north/; Phase 13 task 1.2): one large island standing in for a mainland coast, cut by a fjord
// about 7 km long and 1200 to 600 m wide (islands/plan.js fjordPlan: the capsule, the channel, the town, the Ice Wall). Its walls rise
// from the water at 45 to 60 degrees, benched in places and cut by gullies, to a snowy plateau 400 to 700 m up. At the head a glacier
// tongue comes down from the ice field and meets the water in the Ice Wall, an ice front about 40 m high. Ravenhithe stands on a flat
// shelf under the wall just inside the mouth. From the open sea the island reads as a long snowy coast with coves and points.
//
// Who owns the ground (plan.js header): seabed.js owns every water depth, the channel's included. The shape returns null in the
// channel and well out from the coast, so terrain.js createField reads the seabed there; where it does give a height under water (the
// outer coast's first 300 m, the beach off Ravenhithe, the ice's foot) it meets seabed() at its foot. Its land is 0 at the waterline.
// Phase 14 (I-13): the side arms' water is the shape's own (a flat floor under steep walls, running out into the channel's floor
// within the walls' foot), as are the coves', the rocks' and the headland stack's off the outer coast.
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
import { strataMaterial, cliffFaces } from '../../../cliff-kit.js';
import { seabed } from '../seabed.js';
import { fjordPlan, GNEISS } from './plan.js';
import { dressTown, townFar, townWarm } from '../town.js';
import { STORY } from '../story.js';
import { DISCS } from '../discs.js';   // Ravenhithe (task 2.4): its dressing hooks

/** Ravenhithe's shelf: along-shore length, width from the waterline (m) and its height at the back (m). */
export const SHELF = { len: 560, depth: 230, top: 6.2 };
export const gneissMat = () => strataMaterial(GNEISS.bands.map(S.C), S.C(GNEISS.foot));
/** Programs this kind draws that the shore kit's own set does not hold (the region's warm list takes them), and a townsperson's rig
 *  (task 2.4, town.js townWarm: the character program, linked at sea rather than on arrival). */
export function warm() { return [gneissMat(), ...townWarm()]; }

const smin = (a, b, e) => 0.5 * (a + b - Math.sqrt((a - b) * (a - b) + e * e));
/** A smooth minimum that is exactly min(a, b) once they are k apart (so a feature leaves the ground away from it untouched). */
const qmin = (a, b, k) => { if (b - a >= k) return a; if (a - b >= k) return b; const h = clamp(0.5 + 0.5 * (b - a) / k, 0, 1); return mix(b, a, h) - k * h * (1 - h); };
const G0 = smin(0, 1, 0.25), GK = 1 / (smin(1e6, 1, 0.25) - G0);
/** The wall's rise c metres in from the water: steep (slope k) and rounding over into the plateau at T. */
export const wallRise = (c, T, k) => T * GK * (smin((c * k) / T, 1, 0.25) - G0);
/** The plateau's wind-scoured crests (0..1): where the wind strips the snow and the rock shows (the painter: about a tenth of the tops), and where the erratics and
 *  lichen lie (flora.js, Phase 14 I-14). A ridged field about 220 m across, so a crest is a long low rib, not a dot. */
export const scour = (x, z) => sm(0.9, 1.0, ridged(x * 0.0045 + 1.7, z * 0.0045 - 0.6) + 0.18 * N(x * 0.03, z * 0.03));
/** A side arm's floor d m out from its nearest shore: the wall (slope k) going down into a flat floor D m deep. */
const armFloor = (d, D, k) => -D * (1 - Math.exp(-k * d / D));
const FOOT = 60;   // m into the channel: the walls go on down under the water until they meet the seabed (it is 0 at the edge only inside the coast)
const OUTER = profile([[0, 0], [5, -2.5], [30, -14], [110, -42], [260, -200]]);   // the outer coast's first metres under water
const CLIFFU = profile([[0, 0], [4, -7], [25, -21], [90, -45], [260, -200]]);    // ... under a cliff (Phase 14, I-13)
const BEACHU = profile([[0, 0], [35, -1.6], [110, -6], [220, -15], [330, -40]]);  // ... off a cove's beach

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
    // Phase 14 (I-13): the side arms (cA: m from an arm's water, < 0 inside; cL: from the nearest water of the fjord or an arm) and the
    // outer coast's coves (cE takes them in), and where the point is along the outer coast (ca: m from the mouth's headland, cs: side)
    armAt(x, z, g);
    g.cL = g.ice ? g.cV : qmin(g.cV, g.cA, 70);
    g.cove = 0; g.beach = 0; g.cq = 0;   // (cq: m out from the back of the cove, toward the sea)
    for (let i = 0; i < COVES.length; i++) {
      // (an uneven bowl, wider along the coast than it is deep: e is m from its edge, roughly)
      const C = COVES[i], ex = x - C.x, ez = z - C.z, dq = Math.sqrt(ex * ex + ez * ez), ou = ex * C.ox + ez * C.oz, al = ex * C.oz - ez * C.ox;
      const de = Math.sqrt(ou * ou + al * al * C.flat * C.flat), sa = al / (dq || 1), ca = ou / (dq || 1);
      const e = de - C.r * (1 + 0.2 * N(sa * 1.4 + i * 4.1, ca * 1.4 + 0.3) + 0.08 * N(sa * 4.2 - i, ca * 4.2 + i * 2.3));
      if (e < g.cE + 50) g.cE = qmin(g.cE, e, 50);
      if (dq < C.r + 280) { const k = sm(C.r + 280, C.r + 60, dq); if (k > g.cove) { g.cove = k; g.beach = k * C.beach; g.cq = C.r + ex * C.ox + ez * C.oz; } }
    }
    const th = Math.atan2(b, a); g.cs = th < 0 ? -1 : 1; g.ca = alongAt(th);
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
  // ---- the side arms: each a centre-line of 12 pieces from 80 m inside the fjord's wall, swinging `turn` along its length --------
  const tanAt = (s) => { const p = P.at(s - 5, 0), q = P.at(s + 5, 0), l = Math.hypot(q.x - p.x, q.z - p.z); return { x: (q.x - p.x) / l, z: (q.z - p.z) / l }; };
  const ARMS = (I.fjord?.arms || []).map((A) => {
    const t = tanAt(A.s), o = { x: A.side * t.z, z: -A.side * t.x }, K = 12, Lt = A.len + 80, st = Lt / K;
    const p0 = P.at(A.s, A.side * (P.halfW(A.s) - 80)), xs = [p0.x], zs = [p0.z];
    for (let k = 0; k < K; k++) {
      const th = A.ang + A.turn * (k + 0.5) / K, dx = Math.cos(th) * o.x + Math.sin(th) * t.x, dz = Math.cos(th) * o.z + Math.sin(th) * t.z;
      xs.push(xs[k] + dx * st); zs.push(zs[k] + dz * st);
    }
    // a circle round the whole arm: far from it, a cheap lower bound on the distance does (see armAt)
    let cx = 0, cz = 0; for (let k = 0; k <= K; k++) { cx += xs[k] / (K + 1); cz += zs[k] / (K + 1); }
    let rad = 0; for (let k = 0; k <= K; k++) rad = Math.max(rad, Math.hypot(xs[k] - cx, zs[k] - cz));
    return { ...A, xs, zs, st, Lt, K, cx, cz, rad: rad + Math.max(...A.width) / 2 };
  });
  const armW = (A, u) => mix(A.width[0], A.width[1], clamp((u - 80) / A.len, 0, 1)) / 2;
  function armAt(x, z, g) {
    g.cA = 1e6; g.aQ = 2; g.aD = 0; g.arm = -1;
    if (g.ice) return g;
    for (let i = 0; i < ARMS.length; i++) {
      const A = ARMS[i], ax0 = x - A.cx, az0 = z - A.cz, lb = Math.sqrt(ax0 * ax0 + az0 * az0) - A.rad;
      // far off: a lower bound is as good as the distance (cL takes cV once cA is 70 m past it; every test of cA is under 900 m)
      if (lb > 900 && lb > g.cV + 70) { if (lb < g.cA) { g.cA = lb; g.arm = i; g.aD = A.depth[0]; } continue; }
      let best = 1e12, bu = 0, lat = 0;
      for (let k = 0; k < A.K; k++) {
        const ax = A.xs[k], az = A.zs[k], ex = A.xs[k + 1] - ax, ez = A.zs[k + 1] - az, q = clamp(((x - ax) * ex + (z - az) * ez) / (A.st * A.st), 0, 1);
        const dx = x - ax - ex * q, dz = z - az - ez * q, dd = dx * dx + dz * dz;
        if (dd < best) { best = dd; bu = (k + q) * A.st; lat = (ex * (z - az) - ez * (x - ax)) / A.st; }
      }
      // each bank wanders on its own: bays and points along it, the two blended across the middle so the water has no seam
      const wob = (b) => 1 + 0.17 * N(bu * 0.0055 + i * 3.7 + b * 11.3, b * 2.1 + 0.4) + 0.07 * N(bu * 0.019 + b * 5.1, i + 0.7);
      const dist = Math.sqrt(best), w = armW(A, bu) * mix(wob(-1), wob(1), sm(-40, 40, lat)), c = dist - w;
      if (c < g.cA) { g.cA = c; g.aQ = dist / w; g.aD = mix(A.depth[0], A.depth[1], clamp((bu - 80) / A.len, 0, 1)); g.arm = i; }
    }
    return g;
  }
  /** Is s on this side of the fjord where an arm leaves it (its mouth, with `pad` m to spare)? */
  const armMouth = (s, side, pad = 0) => ARMS.some((A) => A.side === side && Math.abs(s - A.s) < A.width[0] / 2 + 120 + pad);
  // ---- the outer coast: a table of the waterline by bearing (the capsule's own stretched frame), measured from each mouth headland
  const NT = 720, TB = new Float32Array(NT + 1), tipAt = [0, 0], cpt = [];
  {
    let run = 0, prev = null; const gg = {};
    for (let i = 0; i <= NT; i++) {   // th from -PI (the mouth, round the -n side) to +PI (round the +n side back to the mouth)
      const w = coastAt(-Math.PI + (i / NT) * TAU);
      if (prev) run += Math.hypot(w.x - prev.x, w.z - prev.z); TB[i] = run; prev = w; cpt.push(w);
    }
    // the headlands: the first point off the fjord's water on each side
    for (let i = 0; i <= NT; i++) { const w = cpt[i]; geoRaw(w.x, w.z, gg); if (gg.cV > 2) { tipAt[0] = TB[i]; break; } }
    for (let i = NT; i >= 0; i--) { const w = cpt[i]; geoRaw(w.x, w.z, gg); if (gg.cV > 2) { tipAt[1] = TB[NT] - TB[i]; break; } }
  }
  function geoRaw(x, z, g) { const f = P.frame(x, z); g.cV = Math.abs(f.u) - P.halfW(Math.max(0, f.s)); return g; }
  /** m along the outer coast from the mouth's headland on its own side, for a bearing th (atan2(b, a) in the stretched frame). */
  function alongAt(th) {
    const f = ((th + Math.PI) / TAU) * NT, i = Math.min(NT - 1, Math.max(0, Math.floor(f))), v = mix(TB[i], TB[i + 1], f - i);
    return th < 0 ? v - tipAt[0] : TB[NT] - v - tipAt[1];
  }
  /** A place on the -n outer coast, `at` m along from the headland: the waterline and the way out to sea. */
  const onCoast = (at, side = -1) => {
    const v = side < 0 ? at + tipAt[0] : TB[NT] - at - tipAt[1]; let i = 0; while (i < NT - 1 && TB[i + 1] < v) i++;
    const a = cpt[Math.max(0, i - 2)], b = cpt[Math.min(NT, i + 3)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1, w = cpt[i];
    // the outward normal: square to the coast, away from the capsule's core line
    const ca = clamp((w.x - I.x) * P.d.x + (w.z - I.z) * P.d.z, -P.core, P.core), cx = I.x + P.d.x * ca, cz = I.z + P.d.z * ca;
    let ox = (b.z - a.z) / l, oz = -(b.x - a.x) / l; if (ox * (w.x - cx) + oz * (w.z - cz) < 0) { ox = -ox; oz = -oz; }
    return { x: w.x, z: w.z, ox, oz };
  };
  const CO = I.coast || {};
  const COVES = (CO.coves || []).map((C) => { const w = onCoast(C.at, C.side ?? -1); return { flat: 0.8, ...C, x: w.x - w.ox * C.r * 0.6, z: w.z - w.oz * C.r * 0.6, ox: w.ox, oz: w.oz }; });
  const ROCKS = (CO.rocks || []).map((R) => { const w = onCoast(R.at); return { ...R, x: w.x + w.ox * (R.off + R.r), z: w.z + w.oz * (R.off + R.r) }; });
  const STACK = CO.stack ? (() => { const w = onCoast(CO.stack.at); return { ...CO.stack, x: w.x + w.ox * CO.stack.off, z: w.z + w.oz * CO.stack.off, ox: w.ox, oz: w.oz,
    needle: { x: w.x + w.ox * (CO.stack.off + CO.stack.r * 1.25) - w.oz * CO.stack.r * 0.9, z: w.z + w.oz * (CO.stack.off + CO.stack.r * 1.25) + w.ox * CO.stack.r * 0.9, r: 5, top: 24 } }; })() : null;
  const CLIFF = CO.cliffs || { reach: 0, high: [0, 0] };
  return { P, I, sd, len, front, snow, tS, tSide, hwH, GL, hwG, tops, kWall, gully, shelfK, shelfRise, iceAt: ICE, geo, shore, coastAt,
    arms: ARMS, armW, armMouth, coves: COVES, rocks: ROCKS, stack: STACK, cliff: CLIFF, onCoast };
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
    // a side arm's water (Phase 14, I-13): steep walls on down to a flat floor, from the nearest shore of the arm or the fjord
    if (!chan && !g.ice && cE >= 0 && g.cL < 0) return armFloor(-g.cL, g.aD, G.kWall(s, side));
    if (cE < 0 || chan) {
      if (cE < -320) return null;
      const d = -cV, hO = cE < 0 ? outerU(-cE, g) : Infinity;
      if (cE >= 0 && d > FOOT) return null;
      const sb = seabed(x, z);
      if (!chan) return Math.max(sb, hO, offshore(x, z));
      const k = G.shelfK(s, side), wall = Math.min(hO, -G.kWall(s, side) * d);
      let h = wall <= sb && k <= 0 ? (cE < 0 ? sb : null)   // the seabed already meets the wall (inside the coast the trough's sides run up to 0)
        : mix(mix(Math.max(sb, wall), sb, sm(FOOT - 25, FOOT, d)), Math.max(sb, -0.25 * d - 0.02 * d * d), k);
      if (g.cA < 70 && d < FOOT) {   // an arm's mouth: its floor runs out into the fjord's and meets it at the walls' foot
        const b0 = h ?? sb, hA = armFloor(-qmin(0, g.cA, 70), g.aD, G.kWall(s, side));
        h = mix(Math.min(b0, hA), b0, sm(FOOT - 25, FOOT, d));
      }
      return h;
    }
    if (g.ice && cV < 0) return Math.min(glacier(x, z, g), land(x, z, s, side, cE, 0, g));
    return land(x, z, s, side, cE, cV, g);
  }
  // how much of a cliff the outer coast is here: f (0..1), its height Hc (m) and steepness kC (rise over run)
  const fcO = { f: 0, Hc: 0, kC: 1 };
  function cliffAt(gg) {
    const C = G.cliff, a = gg.ca;
    const fH = C.reach > 0 ? sm(C.reach, C.reach * 0.5, a) * (gg.side === G.tSide ? sm(420, 220, gg.s) : 1) : 0;   // (Ravenhithe's side: clear of the town's ground)
    const fP = gg.cs < 0 ? sm(400, 700, a) * sm(5800, 5300, a) * sm(-0.05, 0.25, N(a * 0.0019 + 7.7, 2.1)) * (1 - gg.cove) : 0;
    if (fH >= fP) { fcO.f = fH; fcO.Hc = mix(C.high[0], C.high[1], 0.5 + 0.5 * N(a * 0.004 + gg.cs * 3, 1.7)); fcO.kC = 2.2; }
    else { fcO.f = fP; fcO.Hc = 30 + 55 * sm(-0.3, 0.6, N(a * 0.004, 5.5)); fcO.kC = 1.9; }
    return fcO;
  }
  // the outer coast's first metres under water: deeper at once under the cliffs, shelving off the coves' beaches
  function outerU(e, gg) {
    const fc = cliffAt(gg), h = mix(OUTER(e), CLIFFU(e), fc.f);
    // (in a cove the floor shelves from its beach at the back, and its sides go down as steeply as the rest of the coast)
    return gg.beach > 0 ? mix(h, Math.max(BEACHU(Math.max(e, gg.cq)), -1.2 * e), gg.beach) : h;
  }
  // the off-lying rocks and the stack off the mouth's south-east headland (the landfall mark), over the outer coast's water
  function offshore(x, z) {
    let h = -1e9;
    for (const R of G.rocks) {
      const dx = x - R.x, dz = z - R.z, d2 = dx * dx + dz * dz; if (d2 > 16 * R.r * R.r) continue;
      const th = Math.atan2(dx, dz), d = Math.sqrt(d2) / (R.r * (1 + 0.18 * N(Math.sin(th) * 1.7 + R.at, Math.cos(th) * 1.7)));
      h = Math.max(h, d < 1 ? R.top * Math.pow(1 - d * d, 0.55) + 0.6 * N(x * 0.2, z * 0.2) : -(d - 1) * R.r * 0.6);
    }
    const st = G.stack;
    if (st) {
      const dx = x - st.x, dz = z - st.z;
      if (dx * dx + dz * dz < 16 * st.r * st.r) {
        const th = Math.atan2(dx, dz), R = st.r * (1 + 0.12 * N(Math.sin(th) * 2.2 + 3, Math.cos(th) * 2.2) + 0.05 * N(Math.sin(th) * 7, Math.cos(th) * 7 - 2)), d = Math.hypot(dx, dz) / R;
        let hs;
        if (d < 1) {   // sheer from the waterline (no ground to walk up behind its faces), the top leaning down to landward, a notch across it
          const f = Math.min(1, (1 - d) / 0.33), wall = 1 - (1 - f) * (1 - f), along = (dx * st.ox + dz * st.oz) / R, cu = (dx * st.oz - dz * st.ox) / R - 0.1;
          hs = (st.top + 4 * along - 2) * wall + 3 * Math.max(0, 1 - (d / 0.6) ** 2) - 6 * Math.exp(-cu * cu / 0.015) * sm(0.3, 0.9, f) + 1.4 * N(x * 0.15, z * 0.15) * sm(1, 0.7, d);
        } else hs = -(d - 1) * R * 0.55 + 1.2 * N(x * 0.1, z * 0.1);
        const nd = st.needle, e = Math.hypot(x - nd.x, z - nd.z) / nd.r;
        if (e < 1.6) hs = Math.max(hs, e < 1 ? nd.top * Math.sqrt(1 - e * e * e) + 0.8 * N(x * 0.4, z * 0.4) : -(e - 1) * nd.r * 2);
        h = Math.max(h, hs);
      }
    }
    return h;
  }
  // the ice: from the water at the front's foot up to its top in 6 m (the Ice Wall mesh stands over that ramp), then the tongue's convex back
  function glacier(x, z, gg) {
    const a = gg.g, q = Math.min(1, Math.abs(gg.u) / Math.max(1, gg.hw));
    // the convex back, hummocks and the crevasses' troughs (iceSurface), smoothed over up the valley where snow bridges them
    const I = iceSurface(x, z, a, gg.u / Math.max(1, gg.hw), gg.hw, G.sd);
    const top = G.iceAt(a) + 11 * (1 - q * q) * sm(0, 220, a) + (1.4 * N(x * 0.07, z * 0.07) + 2.2 * N(x * 0.022 - 4, z * 0.022) * (1 - 0.7 * I.snow) - 2.4 * I.crev) * sm(10, 60, a);
    return a < 6 ? mix(seabed(x, z), top, sm(0, 6, a)) : top;
  }
  // the land: the lower of the outer coast's rise and the wall's rise from the channel (or from the ice beside the tongue)
  function land(x, z, s, side, cE, cV0, gg) {
    const cV = gg.ice ? cV0 : gg.cL;   // (from the nearest water of the fjord or a side arm)
    const T = G.tops(s, side), kE = 0.78 + 0.1 * N(s * 0.0007, side + G.sd), fc = cliffAt(gg);
    // the outer coast (Phase 14, I-13): sea cliffs on the mouth's headlands and on the points between the coves, buttressed and
    // gullied, standing in front of the slope up to the tops; a shingle beach at the back of a cove, the slope standing back behind it
    let cR = cE;
    if (fc.f > 0) { const cr = cE + fc.f * 18 * (ridged(gg.ca * 0.013 + gg.cs * 3.1, G.sd) - 0.45) * sm(4, 40, cE), cc = fc.Hc / fc.kC; cR = mix(cE, qmin(cr * fc.kC / kE, fc.Hc / kE + cr - cc, 12), fc.f); }
    let hE = wallRise(cR, T, kE);
    if (gg.beach > 0) hE = mix(hE, wallRise(Math.max(0, cR - 50), T, kE) + 1.6 * sm(0, 50, cE), gg.beach);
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
    const c = Math.min(cE, cV < 0 ? cE : cV), tt = h / Math.max(T, 1);   // (cV: the nearest water's, above)
    // the rough of the wall (buttresses, slabs) and the plateau's peaks and hollows; none at the waterline, none on the shelf
    // (the rough is drawn out down the fall line: streaks along the shore, slower with height, not even lumps)
    h += ((3.6 * fbm(s * 0.045 + side * 3.3, h * 0.011 + c * 0.004, 2) + 1.6 * N(x * 0.03, z * 0.03)) * sm(8, 40, c) + sm(0.82, 0.99, tt) * (85 * ridged(x * 0.0017 + G.sd, z * 0.0017 - 3) + 22 * N(x * 0.006, z * 0.006) - 6)) * (1 - flat);
    return Math.max(h, 0.02 * Math.min(c, 10));
  }
  return { height, color: painter(G), plan: G, geo: (x, z, o = {}) => G.geo(x, z, o), fur: null, landR: I.r * 1.25, scour };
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
    snow: S.C('#f8fbfd'), snowShade: S.C('#d6e0ea'), ice: S.C('#d4e6ef'), iceBlue: S.C('#8fbfd8'), crev: S.C('#3f7aa3'), broken: S.C('#9fbccd'), moraine: S.C('#55524e'),
    heath: S.C('#5a4c3e'), lichen: S.C('#a9ad96'), drift: S.C('#e6edf4'),
  };
  const tc = new THREE.Color(), P = G.P, WX = Math.sin(G.I.wind ?? 0), WZ = Math.cos(G.I.wind ?? 0);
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
    // the plateau (islands review I-14): wind crust in long drifts across the wind, a little bluer in their lee, and on the scoured
    // crests the rock showing through, dark gneiss spotted pale with lichen
    if (sk > 0.4 && h > G.snow + 60) {
      const top = sm(G.snow + 60, G.snow + 160, h) * Math.min(1, sk);
      out.lerp(K.snowShade, top * 0.4 * sm(0.0, 0.55, N(x * 0.006 + 2.1, z * 0.02 - 1.3) + 0.3 * nB));
      // (Phase 14, I-14 re-check: at a walker's scale the plateau read as one flat sheet) drifts and sastrugi: thin crests about 20 m
      // apart lying along the wind in patches, bright on top and a pale blue-grey between
      const wa = x * WX + z * WZ, wb = x * WZ - z * WX, dr = ridged(wb * 0.045 + 0.7 * N(wa * 0.01, wb * 0.01), wa * 0.006);
      const field = top * sm(-0.25, 0.35, N(x * 0.0042 - 3.1, z * 0.0042 + 1.7));
      out.lerp(K.drift, field * 0.5 * (1 - dr)).lerp(K.snow, field * 0.35 * dr);
      const sc = scour(x, z) * sm(0.05, 0.3, t + 0.15 * nB);
      if (sc > 0) out.lerp(tc.copy(K.r3).lerp(K.r2, sm(-0.2, 0.5, nB)).lerp(K.lichen, sm(0.2, 0.7, N(x * 0.09, z * 0.09)) * 0.45), sc * top * 0.85);
    }
    // the glacier tongue: a broken, crevassed ice field, blue toward the front, rising up the valley into snow; crevasse fields across
    // the flow in arcs (iceSurface), the medial moraines down it in broken grey-brown streaks (moraineAt), the lateral ones at its edges
    if (f.s > G.len - 30) {
      const a = f.s - G.len, hw = Math.max(1, G.hwG(Math.max(0, a))), cV = Math.abs(f.u) - hw;
      if (cV < 25) {
        const q = f.u / hw, I = iceSurface(x, z, a, q, hw, G.sd);
        // (a crevasse field reads from afar as a bluer, greyer patch; the crevasses themselves are drawn by the fine tiles near by)
        tc.copy(K.ice).lerp(K.iceBlue, clamp((1 - sm(0, 300, a)) * 0.45 + 0.22 * I.tone, 0, 1)).lerp(K.broken, I.field * 0.35).lerp(K.crev, I.crev * 0.7);
        tc.lerp(K.snow, I.snow * (1 - 0.6 * I.crev));
        tc.lerp(K.moraine, Math.max(sm(-60, -12, cV) * 0.8 * (0.75 + 0.25 * nA), moraineAt(q, a, G.sd) * 0.7 * (1 - 0.6 * I.snow)));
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
export function* coastLines(G, ds, pace = null, o = {}) {
  const lines = [], g = {};
  const flush = (run, extra) => { if (run.length >= 8) lines.push(Object.assign({ pts: new Float32Array(run), closed: false }, extra)); };
  const n = Math.ceil((Math.PI * (G.P.half + G.P.wide) * 1.1) / ds), xs = new Float32Array(n * 2), keep = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const w = G.coastAt((i / n) * TAU); G.geo(w.x, w.z, g);
    // (Phase 14: not in a cove, whose own line is traced below, nor where a cove's edge has moved the waterline)
    xs[i * 2] = w.x; xs[i * 2 + 1] = w.z; keep[i] = (g.cV > 2 || g.ice) && Math.abs(g.cE) < 0.01 && !G.coves.some((C) => Math.hypot(w.x - C.x, w.z - C.z) < C.r + 60) ? 1 : 0;
    if (pace && (i & 31) === 31 && pace.due()) { yield; pace.resume(); }
  }
  const s0 = keep.indexOf(0);
  if (s0 < 0) lines.push({ pts: xs, closed: true, fjord: 0 });
  else { let run = []; for (let k = 1; k <= n; k++) { const i = (s0 + k) % n; if (keep[i]) run.push(xs[i * 2], xs[i * 2 + 1]); else { flush(run, { fjord: 0 }); run = []; } } flush(run, { fjord: 0 }); }
  for (const side of [-1, 1]) {
    let run = [];
    for (let s = -300; s <= G.len; s += ds) {
      const w = G.shore(s, side, 0); G.geo(w.x, w.z, g);
      if (g.cE > 2 && g.cA > 70) run.push(w.x, w.z); else { flush(run, { fjord: side }); run = []; }   // (not across a side arm's mouth)
      if (pace && (run.length & 127) === 0 && pace.due()) { yield; pace.resume(); }
    }
    const w = G.shore(G.len, side, 0); run.push(w.x, w.z);
    flush(run, { fjord: side });
  }
  // Phase 14 (I-13): the coves' and the side arms' own waterlines, found by bisection out from their water (arm: true; fjord: 0)
  const edge = (ox, oz, dx, dz, tMax, wet) => {   // the first point from (ox, oz) along (dx, dz) where wet() turns false, or null
    let a = 0, b = -1;
    const st = Math.max(6, ds * 0.4);
    for (let t = st; t <= tMax; t += st) { if (!wet(ox + dx * t, oz + dz * t)) { b = t; break; } a = t; }
    if (b < 0) return null;
    for (let i = 0; i < 26; i++) { const m = (a + b) / 2; if (wet(ox + dx * m, oz + dz * m)) a = m; else b = m; }
    return [ox + dx * b, oz + dz * b];
  };
  const coveWet = (x, z) => { G.geo(x, z, g); return g.cE < 0; };
  for (const C of G.coves) {
    let run = []; const n = Math.ceil((TAU * C.r * 1.3) / ds);
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * TAU, p = edge(C.x, C.z, Math.sin(a), Math.cos(a), C.r * 1.8, coveWet);
      if (pace && (i & 7) === 7 && pace.due()) { yield; pace.resume(); }
      if (p && Math.hypot(p[0] - C.x, p[1] - C.z) < C.r + 60) run.push(p[0], p[1]); else { flush(run, { fjord: 0, cove: C.beach + 0.01 }); run = []; }
    }
    flush(run, { fjord: 0, cove: C.beach + 0.01 });
  }
  const armWet = (x, z) => { G.geo(x, z, g); return g.cL < 0; };
  let pending = false;
  for (const A of o.arms === false ? [] : G.arms) {
    const pts = [], push = (p) => { if (pace && pace.due()) pending = true; if (p) { G.geo(p[0], p[1], g); if (g.cV > 2 && g.cA <= 0.5) pts.push(p); else if (pts.length) pts.push(null); } };
    const at = (u) => { const k = Math.min(A.K - 1, Math.floor(u / A.st)), q = u / A.st - k, ex = A.xs[k + 1] - A.xs[k], ez = A.zs[k + 1] - A.zs[k], l = Math.hypot(ex, ez);
      return { x: A.xs[k] + ex * q, z: A.zs[k] + ez * q, tx: ex / l, tz: ez / l }; };
    for (let u = 0; u <= A.Lt - 1; u += ds) { const c = at(u); push(edge(c.x, c.z, c.tz, -c.tx, A.width[0] * 1.5, armWet)); if (pending) { pending = false; yield; pace.resume(); } }
    const e = at(A.Lt - 1e-6), n = Math.ceil((Math.PI * A.width[1] * 0.5) / ds);
    for (let i = 1; i < n; i++) { const a = -Math.PI / 2 + (i / n) * Math.PI, dx = Math.cos(a) * e.tz + Math.sin(a) * e.tx, dz = -Math.cos(a) * e.tx + Math.sin(a) * e.tz; push(edge(A.xs[A.K], A.zs[A.K], dx, dz, A.width[1] * 1.5, armWet)); if (pending) { pending = false; yield; pace.resume(); } }
    for (let u = A.Lt - 1; u >= 0; u -= ds) { const c = at(u); push(edge(c.x, c.z, -c.tz, c.tx, A.width[0] * 1.5, armWet)); if (pending) { pending = false; yield; pace.resume(); } }
    let run = [];
    for (const p of pts) { if (p) run.push(p[0], p[1]); else { flush(run, { fjord: 0, arm: true }); run = []; } }
    flush(run, { fjord: 0, arm: true });
    if (pace && pace.due()) { yield; pace.resume(); }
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
      out.push({ ...L, pts: p.slice(s0 * 2, i * 2 + 2), closed: false }); s0 = i; run = 0;
    }
    out.push({ ...L, pts: p.slice(s0 * 2), closed: false });
  }
  return out;
}

// ---- the Ice Wall -----------------------------------------------------------------------------------------------------------------
const ICE_COL = {
  under: S.C('#1f5d86'), wet: S.C('#4c616b'), wetDark: S.C('#3a4b53'), white: S.C('#e8f2f7'), pale: S.C('#bcdbea'), blue: S.C('#86bbdb'),
  crev: S.C('#23608e'), scar: S.C('#4b94c6'), moraine: S.C('#776d61'), moraineDark: S.C('#5c554d'), top: S.C('#f4f8fb'),
  serac: S.C('#e6f1f7'), seracBlue: S.C('#9fcbe3'), brash: S.C('#eef5f8'),
};
/** The medial moraines: where the ice from the side valleys joins, as fractions of the tongue's half width (q = u / hw), each with
 *  its strength. The glacier's paint (the painter) and the Ice Wall's face read the same lines, so a streak on the surface runs on
 *  down the face. */
const MORAINES = [{ q: -0.36, k: 0.85, w: 0.085 }, { q: 0.34, k: 0.8, w: 0.075 }, { q: 0.07, k: 0.45, w: 0.045 }];
/** How much of the medial moraines is at (q across the tongue, a m behind the front): 0..1, broken and wandering down the flow. */
export function moraineAt(q, a, sd = 0) {
  let m = 0;
  for (const M of MORAINES) {
    const c = M.q + 0.04 * N(a * 0.004 + M.q * 9, sd) + 0.015 * N(a * 0.02, M.q * 5 + sd);
    m = Math.max(m, M.k * sm(M.w, M.w * 0.2, Math.abs(q - c)) * (0.6 + 0.4 * N(a * 0.012 + M.q * 3, 2.7 + sd)) * sm(-0.5, 0.05, N(a * 0.006 + M.q * 4, sd + 1.3)));
  }
  return m;
}
/**
 * The glacier's surface at (x, z), a m behind the front and q (u / hw) across the tongue: { crev (0..1, open crevasses), snow (0..1,
 * up-valley into the snow), tone (-1..1, a slow blue-white shade) }. Crevasse fields lie across the flow in arcs bowed toward the front
 * (the middle of the tongue runs fastest), spaced by noise, never in a regular rhythm; they come in patches and are densest over the
 * last few hundred metres; at the margins they slant up-glacier. Up the valley snow bridges them over.
 */
export function iceSurface(x, z, a, q, hw, sd = 0) {
  const w1 = N(x * 0.0035 + sd, z * 0.0035 - 1.7), aq = Math.min(1, Math.abs(q));
  const aa = a + 0.55 * hw * (1 - aq * aq) + 55 * w1;   // the arcs
  const field = Math.max(sm(-0.12, 0.3, N(aa * 0.005 + 7.1, q * 1.1 + sd)), sm(320, 100, a));
  const wp = N(x * 0.012, z * 0.012);
  const lines = Math.max(sm(0.84, 0.97, ridged(aa * 0.045 + 0.9 * wp, q * 0.9 + sd * 1.7)), sm(0.86, 0.97, ridged(aa * 0.1 + 1.6 * wp + 5, q * 1.7 - sd)) * sm(420, 120, a));
  const marg = sm(0.6, 0.95, aq) * sm(0.85, 0.97, ridged((a - (1 - aq) * hw) * 0.05 + 0.5 * N(x * 0.02, z * 0.02), sd + 3 * q));
  const snow = sm(350, 950, a + 140 * w1), open = sm(0, 30, a) * (1 - 0.8 * snow);
  return { crev: Math.max(lines * field, marg) * open, field: field * open, snow, tone: N(x * 0.012 + 3.3, z * 0.012 - sd) };
}

/**
 * The ice front: one continuous tidewater cliff across the head of the fjord, 38 to 60 m high (the seracs on its lip stand higher). In plan it
 * wanders 6 to 35 m out in front of the ice's ramp in the height field, in bays and buttresses; its top is ragged with serac teeth; vertical crevasse
 * grooves of uneven depth, width and spacing cut it, some from the top to the water, some only part way down; fresh calving scars are
 * set back and deep blue. It is white and pale blue, bluer low down and in the grooves; the medial moraines (MORAINES) run down it in
 * grey-brown streaks, the lateral ones at its ends; a dark wet band at the waterline; deep blue under the water. A cap runs back from
 * its lip into the ice. Seracs stand on the lip and the tongue behind; fallen blocks and brash ice float at its foot, thickest close in.
 * The face is one smooth-shaded grid (no slats between columns), the blocks the kit's flat-shaded ones; one mesh in the kit's solid
 * material (no program of its own). o: { ds (m between columns), fine (insert the grooves' own columns), cap (rows of the cap),
 * seracs, blocks, brash (how many), seed }.
 * Returns the mesh; mesh.userData.blocks lists the fallen blocks and mesh.userData.face the face's foot ({ x, z, r }) for the obstacles.
 */
export function iceWallMesh(G, H, o = {}) { return S.runToEnd(iceWallGen(G, H, o, null)); }
/** The Ice Wall's plan (pure: no three.js): the front's line, its grooves, scars and top. Shared by the mesh and the tests. */
export function iceWallPlan(G, seed = 7) {
  const rng = mulberry(seed * 131 + 5), P = G.P, F = G.front, hw = G.hwH + 10, sd = seed * 0.37;
  // the front's line: m out in front of the ramp (s = len - out), in bays and buttresses; it comes in to meet the rock at each end
  const out = (v) => {
    const e = sm(hw, hw - 70, Math.abs(v));
    return 6 + e * Math.max(0, 15 + 16 * N(v * 0.0062 + sd, 2.1) + 6 * N(v * 0.021 - sd, 7.3) + 1.2 * N(v * 0.08, 1.9));
  };
  // grooves: crevasses down the face, spaced 5 to 55 m apart with no rhythm; c (m along), w (half width), d (depth), lo (how far
  // down, as a fraction of the height: 0 to the water)
  const grooves = [];
  for (let v = -hw + 6 + rng() * 10; v < hw - 6;) {
    grooves.push({ c: v, w: 0.9 + Math.pow(rng(), 1.4) * 3.6, d: 1 + Math.pow(rng(), 1.6) * 7, lo: rng() < 0.25 ? 0 : 0.25 + rng() * 0.6, ph: rng() * 9 });
    v += 5 + Math.pow(rng(), 1.5) * 50;
  }
  // calving scars: fresh faces, set back and blue, some from the top down, some from the water up
  const scars = [];
  for (let i = 0; i < 9; i++) {
    const c = (rng() - 0.5) * 2 * (hw - 40), w = 12 + rng() * 45, fromTop = rng() < 0.6;
    scars.push({ c, w, y0: fromTop ? 8 + rng() * 25 : -2, y1: fromTop ? 99 : 14 + rng() * 22, d: 1.5 + rng() * 3.5, ph: rng() * 7 });   // (d: drawn, not yet read; the face sets each scar back 3 m)
  }
  const groove = (v, fy) => {
    let g = 0;
    for (const q of grooves) {
      const w = q.w * (0.45 + 0.75 * fy), dv = Math.abs(v - q.c - 0.4 * q.w * N(fy * 2.2, q.ph));
      if (dv < w) g = Math.max(g, q.d * sm(w, w * 0.15, dv) * sm(q.lo - 0.08, q.lo + 0.06, fy));
    }
    return g;
  };
  const scar = (v, y) => {
    let k = 0;
    for (const q of scars) {
      const dv = Math.abs(v - q.c) + 4 * N(y * 0.06, q.ph);
      if (dv < q.w / 2) k = Math.max(k, sm(q.w / 2, q.w / 2 - 6, dv) * sm(q.y0 - 3, q.y0 + 2, y) * sm(q.y1 + 3, q.y1 - 2, y));
    }
    return k;
  };
  // the top: 38 to about 65 m, ragged with serac teeth; a groove notches it
  const top = (v) => {
    const teeth = 14 * Math.pow(ridged(v * 0.06 + sd, 3.3), 2.5) * (0.25 + 0.75 * sm(-0.35, 0.4, N(v * 0.017, 9.1 + sd))) + 4 * Math.pow(ridged(v * 0.19 - sd, 1.7), 3);
    return clamp(F + 3 + 8 * N(v * 0.007 + sd, 4.4) + 3 * N(v * 0.035, 6.2) + teeth - 0.8 * groove(v, 1), F - 2, F + 28);
  };
  return { P, F, hw, sd, out, grooves, scars, groove, scar, top };
}
/** iceWallMesh as a generator that yields through the kit's pace (the near build's). */
export function* iceWallGen(G, H, o = {}, pace = null) {
  const step = function* () { if (pace && pace.due()) { yield; pace.resume(); } }, brk = function* () { if (pace) { yield; pace.resume(); } };   // brk: before a lump of work
  const seed = o.seed ?? 7, ds = o.ds ?? 3, capN = o.cap ?? 4, rng = mulberry(seed * 977 + 3), b = new S.Builder(seed), L = G.len;
  const W = iceWallPlan(G, seed), { P, hw, sd } = W, tc = new THREE.Color(), ground = (x, z) => H(x, z) ?? seabed(x, z);
  // the columns: an even spacing, and each groove's own edges and middle when fine (so no groove falls between two columns)
  let vs = []; for (let v = -hw; v <= hw + 0.01; v += ds) vs.push(v);
  if (o.fine ?? true) for (const q of W.grooves) for (const k of [-1.15, -0.5, 0, 0.5, 1.15]) vs.push(q.c + k * q.w);
  vs = vs.filter((v) => v >= -hw && v <= hw).sort((p, q) => p - q).filter((v, i, a) => !i || v - a[i - 1] > 0.35);
  // the rows: under water, then up the face (closer at the waterline and the lip), then the cap back into the ice
  const UP = o.rows ?? [0, 0.03, 0.08, 0.16, 0.27, 0.4, 0.53, 0.66, 0.78, 0.88, 0.95, 1], DOWN = o.under ?? 3;
  const nr = DOWN + UP.length + capN, nc = vs.length, pos = new Float32Array(nc * nr * 3), col = new Float32Array(nc * nr * 3);
  const capY = (v, t, yTop, yBack) => mix(yTop + 0.6, yBack, sm(0, 1, t)) + 1.6 * (1 - t) * N(v * 0.11 + t * 3, 5.1 + sd);
  const lips = [], face = [];
  for (let c = 0; c < nc; c++) {
    const v = vs[c], o0 = W.out(v), yTop = W.top(v), foot = P.at(L - o0 - 2, v), yb = Math.max(ground(foot.x, foot.z), -95) - 2;
    const back = 22 + 10 * N(v * 0.02, 3.7 + sd), bp = P.at(L + back, v), yBack = ground(bp.x, bp.z) - 0.8;
    const lat = sm(hw - 45, hw - 5, Math.abs(v)), q0 = v / Math.max(1, G.hwH);
    let i = c * nr;
    const put = (s, y, cl) => { const p = P.at(s, v); pos[i * 3] = p.x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = p.z; col[i * 3] = cl.r; col[i * 3 + 1] = cl.g; col[i * 3 + 2] = cl.b; i++; };
    // under water: deep blue, the face a little further out at its toe
    for (let r = 0; r < DOWN; r++) { const y = mix(yb, -1.5, r / DOWN); put(L - o0 - 1.5 * (1 - r / DOWN) - 0.6 * N(v * 0.1, y * 0.1), y, tc.copy(ICE_COL.under).lerp(ICE_COL.wetDark, sm(-25, -1.5, y) * 0.5)); }
    // the face
    const wetTop = 3.4 + 1.6 * N(v * 0.045, 1.3) + 0.8 * N(v * 0.19, 4.2);
    for (const g of UP) {
      const y = mix(-1.5, yTop, g), fy = clamp(y / yTop, 0, 1), gr = W.groove(v, fy), sk = W.scar(v, y);
      const rough = 1.1 * N(v * 0.12 + sd, y * 0.012) + 0.7 * N(v * 0.05, y * 0.02 - sd) + 0.3 * N(v * 0.5, y * 0.15);   // fluted: long down the face, short along it
      const hang = 1.6 * sm(0.8, 0.97, fy) * sm(-0.1, 0.5, N(v * 0.03 + 4, 2.2));   // the lip overhangs a little in places
      put(L - o0 - rough + gr + 3 * sk - hang + (g === 1 ? 1.2 : 0), y, faceColour(v, y, fy, gr, sk, wetTop, lat, q0));
    }
    // the cap: from the lip back into the ice, ragged
    const lipS = L - o0 + 1.2;
    for (let k = 1; k <= capN; k++) {
      const t = k / capN;
      put(mix(lipS, L + back, Math.pow(t, 1.3)), capY(v, t, yTop, yBack), tc.copy(ICE_COL.top).lerp(ICE_COL.pale, 0.25 * (1 - t) + 0.2 * Math.max(0, N(v * 0.05, t * 2))).lerp(ICE_COL.moraine, Math.max(moraineAt(q0, 0, sd), lat * 0.7) * 0.6));
    }
    lips.push({ v, o0, yTop, back, yBack });
    if (c % 3 === 0) { const f = P.at(L - o0 + 3, v); face.push({ x: f.x, z: f.z, r: 5 }); }
    yield* step();
  }
  function faceColour(v, y, fy, gr, sk, wetTop, lat, q0) {
    if (y < 0) return tc.copy(ICE_COL.wetDark).lerp(ICE_COL.under, sm(0, -6, y));
    // white to pale blue, bluer low down; a slow shade that moves with height too (no column of its own colour)
    tc.copy(ICE_COL.white).lerp(ICE_COL.pale, clamp(0.2 + 0.45 * sm(-0.35, 0.55, N(v * 0.011 + sd, y * 0.018)) + 0.3 * (1 - fy), 0, 1));
    tc.lerp(ICE_COL.blue, 0.35 * sm(0.2, 0.7, N(v * 0.03 - sd, y * 0.04 + 2)));
    tc.lerp(ICE_COL.scar, sk * 0.85);
    tc.lerp(ICE_COL.crev, sm(0.3, 5.5, gr) * 0.9);   // a shallow groove only a shade bluer, a deep one deep blue
    // the moraines down the face (wandering a little as they go down), the lateral ones at its ends
    const m = Math.max(moraineAt(q0 + 0.01 * N(y * 0.04, v * 0.01), 0, sd) * (0.8 + 0.2 * N(y * 0.03, q0 * 7)), lat * (0.6 + 0.3 * N(y * 0.05, v * 0.05)));
    tc.lerp(m > 0.5 ? ICE_COL.moraineDark : ICE_COL.moraine, m * (1 - 0.5 * sk) * 0.85);
    tc.lerp(ICE_COL.top, sm(0.94, 1, fy) * 0.5 * (1 - sk));
    // the wet band at the waterline, an uneven top
    return tc.lerp(y < wetTop * 0.5 ? ICE_COL.wetDark : ICE_COL.wet, sm(wetTop, wetTop - 1.5, y) * 0.95);
  }
  yield* brk();
  const idx = [];
  for (let c = 0; c < nc - 1; c++) for (let r = 0; r < nr - 1; r++) {
    const a = c * nr + r, bb = (c + 1) * nr + r, c1 = a + 1, d = bb + 1;
    idx.push(a, c1, bb, bb, c1, d);   // facing down the fjord (and up, on the cap)
  }
  yield* brk();
  const fg = new THREE.BufferGeometry();
  fg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); fg.setAttribute('color', new THREE.BufferAttribute(col, 3)); fg.setIndex(idx);
  fg.computeVertexNormals();
  yield* step();
  // seracs: towers and broken blocks along the lip, and more on the tongue's back, thinning out up the glacier
  const n = o.seracs ?? 80;
  for (let i = 0; i < n; i++) {
    const onLip = i < n * 0.3, a = onLip ? rng() * 16 : 20 + Math.pow(rng(), 2) * 220, v = (rng() - 0.5) * 2 * G.hwG(Math.max(0, a)) * 0.92;
    const l = lips[Math.min(lips.length - 1, Math.max(0, vs.findIndex((q) => q >= v)))];
    const s = onLip ? L - l.o0 + 3 + a : L + a, p = P.at(s, v);
    const t = clamp((s - (L - l.o0 + 1.2)) / (L + l.back - (L - l.o0 + 1.2)), 0, 1), y = s < L + l.back ? capY(v, t, l.yTop, l.yBack) : ground(p.x, p.z);
    const w = (onLip ? 2.5 + rng() * 4.5 : 3 + rng() * 8) * (1 - Math.min(a, 380) / 400), h = (onLip ? 5 + rng() * 9 : 4 + rng() * 9) * (1 - Math.min(a, 280) / 300);
    b.add(onLip || rng() < 0.35 ? S.unitIco : S.unitBox, S.mat(p.x, y + h * (onLip ? 0.05 : 0.2), p.z, (rng() - 0.5) * 0.5, rng() * TAU, (rng() - 0.5) * 0.5, w, h, w * (0.5 + rng() * 0.7)), tc.copy(ICE_COL.serac).lerp(ICE_COL.seracBlue, rng() * 0.7).lerp(ICE_COL.moraine, moraineAt(v / G.hwH, a, sd) * 0.5).clone());
    yield* step();
  }
  // fallen blocks and brash ice on the water at the foot, thickest close in and thinning out down the fjord
  const blocks = [], nb = o.blocks ?? 18, nbr = o.brash ?? 220;
  for (let i = 0; i < nb + nbr; i++) {
    const big = i < nb, v = (rng() - 0.5) * 2 * (G.hwH - 15), d = (big ? 4 + Math.pow(rng(), 1.3) * 70 : 1 + Math.pow(rng(), 2.2) * 240), p = P.at(L - W.out(v) - d, v);
    const w = big ? 4 + rng() * 7 : 0.5 + Math.pow(rng(), 2) * 3, h = big ? w * (0.5 + rng() * 0.5) : w * (0.3 + rng() * 0.3);
    b.add(big || rng() < 0.5 ? S.unitIco : S.unitBox, S.mat(p.x, h * (big ? 0.15 : 0.05), p.z, (rng() - 0.5) * 0.5, rng() * TAU, (rng() - 0.5) * 0.5, w, h, w * (0.6 + rng() * 0.5)),
      tc.copy(ICE_COL.brash).lerp(ICE_COL.seracBlue, rng() * (big ? 0.7 : 0.35)).clone());
    if (big) blocks.push({ x: p.x, z: p.z, r: w * 0.8 });
    yield* step();
  }
  // one mesh: the smooth face and the kit's flat blocks
  yield* brk();
  const bg = b.geometry();
  yield* brk();
  const fn = fg.toNonIndexed(), geo = new THREE.BufferGeometry();
  for (const k of ['position', 'color', 'normal']) {
    const A = fn.attributes[k].array, B = bg.attributes[k].array, C = new Float32Array(A.length + B.length);
    C.set(A); C.set(B, A.length); geo.setAttribute(k, new THREE.BufferAttribute(C, 3));
  }
  fg.dispose(); fn.dispose(); bg.dispose();
  geo.computeBoundingSphere();
  const m = new THREE.Mesh(geo, S.mats().solid); m.name = 'north-ice-wall'; m.castShadow = true; m.receiveShadow = true;
  m.userData.blocks = blocks; m.userData.face = face; m.updateMatrix(); m.matrixAutoUpdate = false;
  return m;
}

// ---- waterfalls -------------------------------------------------------------------------------------------------------------------
/** Where the falls come down: the deepest gullies on the walls, away from Ravenhithe and the ice. [{ s, side, top }] */
export function fallsPlan(G, n = 4) {
  const out = [];
  for (let k = 0; k < 2 * n && out.length < n; k++) {
    const side = k % 2 ? 1 : -1, j = Math.floor(k / 2), lo = mix(500, G.len - 700, (j + 0.15) / n), hi = mix(500, G.len - 700, (j + 0.85) / n);
    let best = null;
    for (let s = lo; s < hi; s += 10) { if (G.shelfK(s, side) > 0 || Math.abs(s - G.tS) < SHELF.len || G.armMouth?.(s, side, 200)) continue; const g = G.gully(s, side); if (!best || g > best.g) best = { s, g }; }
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
  // Phase 14 (I-13): the coves' beaches, the rocks off the outer coast and the stack off the mouth's south-east headland
  const sw2 = yield* S.swashMesh(lines.filter((L) => L.cove > 0.3), H, { pace, ds: 3.4 }); if (sw2) K.group.add(sw2);
  if (G.stack) {
    const st = G.stack, { lines: stl } = yield* S.traceLines(H, st, st.r * 1.6, 2, pace, 0.6);
    for (const piece of splitShores(null, stl, 160)) {
      const faces = yield* cliffFaces([piece], H, { pace, bands: GNEISS.bands, foot: GNEISS.foot, lip: GNEISS.lip, minTop: 6, steep: 0.6, maxRun: 30, maxTop: st.top + 6, ds: 2.6, rows: 10, jag: 1.1, ledge: 0.6, minRun: 4, gap: 2, taper: 3, seed: 47 });
      if (faces) { faces.name = 'north-headland-stack-faces'; K.group.add(faces); }
      yield 'stack';
    }
    obstacles.push({ x: st.x, z: st.z, r: st.r * 0.85 }, { x: st.needle.x, z: st.needle.z, r: st.needle.r });
  }
  yield 'swash';
  // talus along the walls' foot, weed and wrack on the few gentle stretches; fewer rocks on the long outer coast
  const shoreOpts = { pace, rng, H, obstacles, anchors: K.anchors, rockKit: ['rockA', 'rockB', 'graniteA'], rockCols: GN_COLS, rockSink: 0.3, wrack: 0.35, pools: 0, grass: 'tussock', grassH: 2, grassK: 0.2, seed: 31 };
  // (piece by piece: dressShore resamples its lines in one step)
  for (const piece of fjordP) { yield* S.dressShore(sc, [piece], { ...shoreOpts, rocks: 0.75, rockK: 0.09, rockBias: 0.3, rockSize: 1.4, skip: (x, z) => inTown(x, z, 10) || nearFront(x, z) }); yield 'shore'; }
  for (const piece of outerP) { yield* S.dressShore(sc, [piece], { ...shoreOpts, rocks: piece.arm ? 0 : 0.5, rockK: 0.05, rockBias: 0.1, rockSize: 1.3, wrack: piece.arm ? 0 : piece.cove ? 0.1 : shoreOpts.wrack, grassK: piece.arm ? 0.04 : piece.cove ? 0.08 : shoreOpts.grassK }); yield 'shore'; }
  yield 'shore';
  // scree under every deep gully: a fan of fallen blocks at the wall's foot (only on the shape's own ground: the channel is seabed.js's)
  let scree = 0;
  for (const side of [-1, 1]) for (let s = 120; s < G.len - 100; s += 9) {
    const gs = G.gully(s, side);
    if (G.armMouth(s, side, 40)) continue;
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
    G.geo(p.x, p.z, g); if ((g.ice && g.cV < 30) || g.cE < 20 || g.cA < 30) continue;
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
  const ice = yield* iceWallGen(G, H, { ds: 3, seracs: 150, blocks: 18, brash: 360, seed: I.seed || 7 }, pace); K.group.add(ice);
  for (const q of ice.userData.blocks) obstacles.push(q);
  for (const q of ice.userData.face) obstacles.push(q);   // the face, where it stands out over the water in front of the ice's ramp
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
  K.floraClear = (x, z, r) => inTown(x, z, 12 + r) || STORY.cairns.some((c) => Math.hypot(c.x - x, c.z - z) < 7 + r) || DISCS.some((d) => d.site?.land && Math.hypot(d.site.x - x, d.site.z - z) < 4 + r);   // flora.js: Ravenhithe, the cairns and a disc on the ground stay clear
  return yield* S.finishIsland(K, null);
}

// ---- the far model ----------------------------------------------------------------------------------------------------------------
/** Far version: the surf on the outer coast, the Ice Wall and the seracs (coarse), groves of birch and pine on the lower slopes. Built
 *  from the plan alone (no contour): a few milliseconds. The streamed tiles draw the land and its snow. */
export function buildFar(I, ctx) { return S.runToEnd(farOnly(I)); }
function* farOnly(I) {
  const shp = shape(I), H = shp.height, G = shp.plan;
  const lines = yield* coastLines(G, 40, null, { arms: false }), outer = lines.filter((L) => !L.fjord && !L.arm);
  const ice = iceWallMesh(G, H, { ds: 9, fine: false, rows: [0, 0.12, 0.4, 0.7, 0.9, 1], under: 1, cap: 2, seracs: 24, blocks: 6, brash: 0, seed: I.seed || 7 }); ice.name = 'far-ice-wall'; ice.castShadow = false;
  const fur = S.farFur(I, shp, { kind: 'wind', count: 320, minH: 2.5, maxH: 220, slope: 0.75, colors: ['#2c4632', '#55704a'], rim: 0.8, lines: lines.filter((L) => L.fjord) });
  const town = townFar(I, H);   // Ravenhithe's far model (task 2.4)
  // the stack off the mouth's south-east headland as a cheap column (a coarse far tile would round it into a hill)
  let stack = null;
  if (G.stack) {
    const st = G.stack, b = new S.Builder(5), R = st.r * 0.82, nd = st.needle;
    b.add(new THREE.CylinderGeometry(R * 0.7, R, st.top + 2, 9, 3), S.mat(st.x, st.top / 2 - 1, st.z), (v) => (v.y > st.top - 4 ? S.C(GNEISS.lip) : v.y > 3 ? S.C(GNEISS.bands[1]) : S.C(GNEISS.foot)));
    b.add(new THREE.CylinderGeometry(nd.r * 0.55, nd.r, nd.top, 6, 1), S.mat(nd.x, nd.top / 2 - 0.5, nd.z), (v) => (v.y > 3 ? S.C(GNEISS.bands[0]) : S.C(GNEISS.foot)));
    stack = new THREE.Mesh(b.geometry(), S.mats().solid); stack.name = 'far-headland-stack'; stack.updateMatrix(); stack.matrixAutoUpdate = false;
  }
  return yield* S.farIsland(I, shp, { lines: outer, surfDs: 40, fur: false, extra: [ice, fur, town, stack].filter(Boolean) });
}
