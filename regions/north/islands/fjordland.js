// Longfjord (the cold north, regions/north/; Phase 13 task 1.2): one large island standing in for a mainland coast, cut by a fjord
// about 7 km long and 1200 to 600 m wide (islands/plan.js fjordPlan: the capsule, the channel, the town, the Ice Wall). Its walls rise
// from the water at 45 to 60 degrees, benched in places and cut by gullies, to a snowy plateau 400 to 700 m up. At the head a glacier
// tongue comes down from the ice field and meets the water in the Ice Wall, an ice front about 40 m high. Ravenhithe stands on a flat
// shelf under the wall just inside the mouth. From the open sea the island reads as a long snowy coast with coves and points.
//
// Who owns the ground (plan.js header): seabed.js owns every water depth, the channel's included. The shape returns null in the
// channel and well out from the coast, so terrain.js createField reads the seabed there; where it does give a height under water (the
// outer coast's first 300 m, the beach off Ravenhithe, the ice's foot) it meets seabed() at its foot. Its land is 0 at the waterline.
// The outer coast (islands review I-13; the record's `coast`, outerCoast below) adds coves, geos, sea cliffs on the points and the
// mouth's headlands, off-lying rocks and the landfall stack; their water is the shape's own.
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
const WALLS = new WeakMap(), SLOW = new WeakMap(), STEP = 8, WS0 = -400;   // the walls' tables, once a record: a sample every STEP metres along the fjord from s = WS0
/** The wall's rise c metres in from the water: steep (slope k) and rounding over into the plateau at T. */
export const wallRise = (c, T, k) => T * GK * (smin((c * k) / T, 1, 0.25) - G0);
/** The plateau's wind-scoured crests (0..1): where the wind strips the snow and the rock shows. On an island with no `tors` in its record also where the blocks and
 *  lichen lie (flora.js, Phase 14 I-14, through the shape's `scour`); Longfjord's piles lie on its tors, whose places are the record's, so no change to the shore's
 *  planting can move them. A ridged field about 220 m across, so a crest is a long low rib, not a dot. */
export const scour = (x, z) => sm(0.9, 1.0, ridged(x * 0.0045 + 1.7, z * 0.0045 - 0.6) + 0.18 * N(x * 0.03, z * 0.03));
/** scour() as the painter shows it: in some stretches of the tops only, and wider there (k 0..1), so the bare rock lies in ragged patches and not in
 *  thin loops drawn over the snow. */
const crest = (x, z, k) => sm(0.9 - 0.14 * k, 1.0 - 0.03 * k, ridged(x * 0.0045 + 1.7, z * 0.0045 - 0.6) + 0.24 * N(x * 0.03, z * 0.03) - 0.03);
const FOOT = 60;   // m into the channel: the walls go on down under the water until they meet the seabed (it is 0 at the edge only inside the coast)
const OUTER = profile([[0, 0], [5, -2.5], [30, -14], [110, -42], [260, -200]]);   // the outer coast's first metres under water
const CLIFFU = profile([[0, 0], [4, -7], [25, -21], [90, -45], [260, -200]]);    // ... under a sea cliff
const BEACHU = profile([[0, 0], [35, -1.6], [110, -6], [220, -15], [330, -40]]);  // ... off a cove's beach
const WOB = 150;      // m: more than the outer coast ever strays from the capsule (wob, below: 98 m of noise that stays under 1.5)
const INLAND = 1400;  // m in from the outer coast: past this nothing of its coves is left in the ground (they fade out from 1000) ...
const SHEERLAND = 850;   // ... and past this nothing of its cliffs (from 500) or its small bays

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
  // (the three slow noises every point on land reads are tables along s, a sample every STEP metres: a few millimetres from the noise itself)
  const slow = (f) => { const n = Math.ceil((len + 2800) / STEP) + 2, T = [new Float64Array(n).fill(NaN), new Float64Array(n).fill(NaN)];   // (each worked out the first time it is asked for)
    return (s, side) => {
      const q = (s - WS0) / STEP; if (!(q >= 0 && q < n - 1)) return f(s, side); const i = q | 0, t = T[side > 0 ? 1 : 0]; let a = t[i], b = t[i + 1];
      if (a !== a) a = t[i] = f(WS0 + i * STEP, side > 0 ? 1 : -1); if (b !== b) b = t[i + 1] = f(WS0 + (i + 1) * STEP, side > 0 ? 1 : -1); return a + (b - a) * (q - i);
    }; };
  const LINES = SLOW.get(I) || { tops: slow((s, side) => clamp(mix(top[0] + 30, top[1] - 120, sm(0, len + 400, s)) + 55 * N(s * 0.0008 + sd + side * 3.3, 1.1 + side), top[0], top[1] - 90)),
    kWall: slow((s, side) => 1.24 + 0.12 * N(s * 0.0011 + side * 5.1, sd)), kOut: slow((s, side) => 0.78 + 0.1 * N(s * 0.0007, side + sd)) };
  SLOW.set(I, LINES); const { tops, kWall, kOut } = LINES;
  const gully = (s, side) => { const r = ridged(s * 0.0042 + side * 11.3, sd * 2 + 0.7); return r * r * r * r; };
  /** How far a gully has wandered along the wall (m of s) by c metres in from the water: none at the foot, so the shore, its scree and falls stay
   *  where they are; none by the town. A gully leans and crooks as it climbs instead of standing as a ruled line. */
  const crook = (s, side, c) => (c <= 10 || (side === tSide && s < 1900) ? 0 : (34 * N(c * 0.0058 + side * 3.7, s * 0.0021 + 1.3) + 6 * Math.sin(c * 0.046 + s * 0.007 - side)) * sm(10, 130, c) * (side === tSide ? sm(1900, 2200, s) : 1));
  const HANG = I.fjord?.hanging || [];
  /** How much lower (m) the wall's top stands at s on this side, c m in from the water, where a hanging valley comes down to the fjord: a trough whose
   *  floor climbs back to the plateau over a kilometre, running in at a slant. */
  const hang = (s, side, c) => {
    if (c > 1100) return 0; let d = 0;
    for (const V of HANG) { const q = Math.abs(s - V.s - V.lean * c) / V.w; if (V.side === side && q < 1) d = Math.max(d, V.drop * sm(1, 0.2, q) * sm(60, 400, c) * sm(1100, 400, c)); }
    return d;
  };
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
    OC.at(x, z, a, b, g);
    return g;
  }
  /** A point s up the fjord on a shore (side +1 / -1), c metres inland from its waterline (negative: out in the water). */
  const shore = (s, side, c = 0) => P.at(s, side * ((s > len ? hwG(s - len) : P.halfW(Math.max(0, s))) + c));
  /** The capsule's own waterline (before the coves) on the ray at bearing th (in its stretched frame): { x, z }. The wobble is one number along a ray,
   *  so this is where the ray leaves a capsule that much wider: its straight side, or its round end (a hair inside, so the point is never at sea). */
  const coastAt = (th) => {
    const ca = Math.cos(th), sa = Math.sin(th), R = P.wide + wob(ca, sa), A = Math.abs(ca) * P.half, B = Math.abs(sa) * P.wide;
    let m = B > 0 ? R / B : Infinity;
    if (m * A > P.core) { const q = A * A + B * B, h = A * P.core; m = (h + Math.sqrt(h * h - q * (P.core * P.core - R * R))) / q; }
    m *= 1 - 2e-9;
    const a = ca * P.half * m, b = sa * P.wide * m; return { x: I.x + a * P.d.x + b * P.n.x, z: I.z + a * P.d.z + b * P.n.z };
  };
  let WL = WALLS.get(I); if (!WL) WALLS.set(I, WL = innerWalls(I, { P, len, tS, tSide, sd, gully }));
  let OC = COASTS.get(I); if (!OC) COASTS.set(I, OC = outerCoast(I, { P, wob, coastAt, tSide, sd }));   // (once a record: the shape is made for the field, the build and the far model)
  return { P, I, sd, len, front, snow, tS, tSide, hwH, GL, hwG, tops, kWall, kOut, gully, crook, hang, shelfK, shelfRise, iceAt: ICE, wob, geo, shore, coastAt,
    walls: WL, outer: OC, coves: OC.coves, rocks: OC.rocks, stack: OC.stack };
}

// ---- the inner walls (the fjord's own two sides) --------------------------------------------------------------------------------------
/**
 * What gives the fjord's walls their shape, each side its own: buttresses that stand out at uneven distances (one set low on the wall, another high, so a
 * buttress ends at a shoulder), gullies some deep and some slight, broken cliff bands with a ledge at the foot of each, and avalanche chutes (the record's
 * `fjord.chutes`: { s, side, w (half width at the foot, m), cone (how high its debris cone stands, m), lean (m along the fjord per m inland) }), each a cut
 * back into the wall that narrows to a neck over a cone of debris running down to the water.
 *
 * The waterline is the plan's (halfW) whatever stands over it, and nothing here moves the ground within 8 m of it but a chute. None of it by Ravenhithe
 * (`near` is 0 there), at the mouth's tips or by the ice.
 *
 * What keeps it cheap: all that depends on s alone is worked out once a record, in tables every STEP metres along each side (a height reads them, no noise).
 */
const NB = 3, CUTMAX = 90;   // (CUTMAX: more than the walls are ever cut back, m)
function innerWalls(I, { P, len, tS, tSide, sd, gully }) {
  const n = Math.ceil((len + 800) / STEP) + 2, F = () => [new Float32Array(n), new Float32Array(n)], low = F(), high = F(), gul = F(), Y = [F(), F(), F()], A = [F(), F(), F()];
  const CH = (I.fjord?.chutes || []).map((C) => { const cone = C.cone ?? 40, cA = cone / 0.78; return { w: 80, lean: 0, up: 420, fork: 0, snow: 110, ...C, cone, cA, cut: cA - cone / 1.3, ph: C.s * 0.37, neck: Math.min(0.35, 0.12 + 17 / (C.w ?? 80)) }; }), who = [new Int8Array(n).fill(-1), new Int8Array(n).fill(-1)];
  const keep = STORY.cairns.map((c) => P.frame(c.x, c.z));   // (the cairns' own ground and the way up to it stay as they were)
  const near = (s, side) => keep.reduce((m, k) => (k.u * side > 0 && Math.abs(s - k.s) < 90 ? m * sm(30, 90, Math.abs(s - k.s)) : m), 1) * sm(40, 160, s) * sm(len - 30, len - 170, s) * (side === tSide ? 1 - sm(tS - 540, tS - 430, s) * sm(tS + 570, tS + 460, s) : 1);
  const done = [new Uint8Array(n), new Uint8Array(n)];
  const fill = (j, i) => {   // (a sample is worked out the first time a height near it is asked for: all at once they were 20 ms of the region's import)
    const side = j ? 1 : -1; done[j][i] = 1;
    const s = WS0 + i * STEP, m = near(s, side), m1 = side === tSide && s < tS + 600 ? sm(40, 160, s) : m, v = side * 40 + sd, rib = 13 * (ridged(s * 0.0105 + side * 7.1, sd + 2.3) - 0.45);
    const b1 = N(s * 0.0036 + v, 1.7 + side) + 0.4 * N(s * 0.0083 - v, 5.2), b2 = N(s * 0.0039 - v, 8.3 - side) + 0.35 * N(s * 0.0097 + v, 2.6);
    low[j][i] = rib + m * (26 * sm(0.05, 0.17, b1) - 11 * sm(0.08, 0.22, -b1));   // (behind Ravenhithe only the high ones: its shelf and the slope at its back keep their shape)
    high[j][i] = rib + m1 * (48 * sm(0.03, 0.19, b2) - 22 * sm(0.08, 0.25, -b2));
    gul[j][i] = (26 + m * (5 + 24 * N(s * 0.0024 - v, 3.9))) * gully(s, side);
    for (let b = 0; m1 > 0 && b < NB; b++) {
      Y[b][j][i] = Math.max(52, [66, 160, 295][b] + 42 * N(s * 0.0013 + v + b * 9.1, b * 3.3) + 14 * N(s * 0.0065 - v, b * 5.1 + 1) + [34, 48, 60][b] * (sm(-0.05, 0.05, N(s * 0.0021 + b * 5.7 - v, 6.6 + b)) - 0.5));   // (broken by faults: a band goes on higher or lower past one)
      A[b][j][i] = (b ? m1 : m) * (1 - 0.55 * sm(0.05, 0.17, b ? b2 : b1)) * (8.5 + 3 * N(s * 0.004 + b, v)) * sm(-0.02, 0.24, N(s * 0.0041 + v * 0.7 + b * 13.7, 4.4 + b));
    }
  };
  CH.forEach((C, k) => {   // which chute can matter at each sample: the nearest
    const w = who[C.side > 0 ? 1 : 0];
    for (let i = Math.max(0, Math.ceil((C.s - C.w - 130 - WS0) / STEP)); i < n && WS0 + i * STEP <= C.s + C.w + 130; i++) {
      const s = WS0 + i * STEP, o = CH[w[i]]; if (!o || Math.abs(s - C.s) - C.w < Math.abs(s - o.s) - o.w) w[i] = k;
    }
  });
  const at = (T, j, f) => { const i = f | 0; return T[j][i] + (T[j][i + 1] - T[j][i]) * (f - i); };
  /** Where s lies in side j's tables (both samples round it worked out). */
  const row = (s, j) => { const f = ix(s), i = f | 0; if (!done[j][i]) fill(j, i); if (!done[j][i + 1]) fill(j, i + 1); return f; };
  const ix = (s) => { const f = (s - WS0) / STEP; return f < 0 ? 0 : f > n - 2 ? n - 2 : f; };
  const o = { p: 0.5, cone: 0.5, snow: 0.5, fan: 0.5, ph: 0.5 };   // chute()'s answer: p, how far into a chute (0..1, 1 on its bed), and cone, the height of its debris there
  /** The chute at (s, side), c m in from the water: how much of its cut (m) is taken there; o tells the rest. */
  function chute(s, side, c) {
    o.p = 0; o.cone = -1; const k = who[side > 0 ? 1 : 0][ix(s) | 0]; if (k < 0 || c <= 0) return 0;
    const C = CH[k]; if (c >= C.up) return 0;
    const up = c / C.cA, d = s - C.s - C.lean * c; let q = d - C.w * (up < 0.5 ? up : 0.5) * (0.16 * Math.sin(c * 0.017 + C.ph) + 0.05 * Math.sin(c * 0.047 + C.ph));
    if (C.fork && c > C.cA * 1.5) q = Math.abs(q) - C.fork * (c - C.cA * 1.5);   // (two arms higher up)
    q = Math.abs(q); const w = C.w * (up < 1 ? 1 - 0.25 * up : Math.max(C.neck, 1 - 0.25 * up) * (1 + 0.28 * sm(1, 2.6, up) * Math.sin(c * 0.041 + C.ph) + 0.5 * sm(C.up * 0.5, C.up, c))); if (q >= w) return 0;
    o.p = sm(1, 0.1, q / w); o.snow = C.snow; o.ph = C.ph; o.fan = d / (C.cA * 1.5 - (up < 1.2 ? c : 1.2 * C.cA)) + C.ph; const e = d / C.w - 0.12 * Math.sin(C.ph);
    if (up < 1.25) o.cone = Math.min(C.cone * 1.04, c * (0.58 + 0.2 * up) * (1 - 0.5 * e * e) * sm(1, 0.6, q / w));
    return C.cut * o.p * (up < 0.5 ? sm(0, 0.5, up) : 1 - 0.55 * sm(1, 3.4, up)) * sm(C.up, C.up * 0.6, c);
  }
  /** How far the wall stands out (+) or back (-) at (s, side), c m in from the water, and gu m of its gully cut: all but the chutes'. */
  const stand = (s, side, c) => {
    const j = side > 0 ? 1 : 0, f = row(s + 0.15 * c, j), k = sm(70, 370, c); return k <= 0 ? at(low, j, f) : k >= 1 ? at(high, j, f) : mix(at(low, j, f), at(high, j, f), k);
  };
  /** The cliff bands: the wall's height h as they have it: gentler for 15 m up to a band's foot (a ledge), steeper up its face. */
  const bands = (s, side, h) => {
    const j = side > 0 ? 1 : 0, f = row(s, j); let d = 0;
    for (let b = 0; b < NB; b++) {
      const y = h - Y[b][j][f | 0]; if (y < -36 || y > 66) continue;
      const a = at(A[b], j, f); if (a <= 0) continue; const v = h - at(Y[b], j, f);
      if (v > -15 && v < 45) d -= a * (v < 0 ? 1 + v / 15 : 1 - v / 45);
    }
    return h + d;
  };
  // strands: raised beaches at the wall's foot, wide enough to walk (the record's `fjord.strands`: side, s [from, to], w: how far the wall stands back, m)
  const SR = I.fjord?.strands || [];
  const strand = (s, side) => { for (const R of SR) if (R.side === side && s > R.s[0] && s < R.s[1]) return R.w * sm(R.s[0], R.s[0] + 30, s) * sm(R.s[1], R.s[1] - 30, s) * (1 + 0.28 * N(s * 0.021 + side, 7.4)); return 0; };
  return { chutes: CH, strand, near, chute, o, stand, bands, gully: (s, side) => { const j = side > 0 ? 1 : 0; return at(gul, j, row(s, j)); } };
}

// ---- the outer coast (islands review I-13) --------------------------------------------------------------------------------------------
/**
 * The outer coast's features, from the record's `coast` (layout.js): coves and geos, the points' and headlands' sea cliffs, the rocks
 * off it and the landfall stack. Everything is placed along the coast: `at` metres from the mouth's headland on its side (-1: the
 * south-east coast a ship comes in from, +1: the north-west one behind Ravenhithe), so it follows the plan wherever the island goes.
 *
 * What keeps it cheap: the cliffs' share, height and steepness are tables along the coast, and a grid of CELL metres over the island
 * says which coves, rocks and cliffs can matter in a cell (bits: a cove each, ROCKY, SHEER, COAST, TOR). A point whose cell is 0, or that lies
 * INLAND of the coast, pays for one look-up (the channel, the town, the plateau and the ice field pay not even that).
 *   at(x, z, a, b, g)   takes the features into a point's g: cE (the coves' shores), f, Hc, kC (the cliff there: share 0..1, m, rise
 *                       over run), beach (0..1), cq (m out from the cove's back), ca, cs (m along the coast, and its side), w (the fade
 *                       inland), off (rocks near)
 */
const CELL = 96, ROCKY = 1 << 30, SHEER = 1 << 29, COVY = (1 << 27) - 1, COAST = 1 << 28, TOR = 1 << 27, NEW = 0xffffffff;   // (NEW: a cell nobody has asked about yet)
const COASTS = new WeakMap();
function outerCoast(I, G) {
  const { P, wob, coastAt, tSide, sd } = G, CO = I.coast;
  const none = { coves: [], rocks: [], stack: null, tors: [], tor: () => 0, torAt: () => 0, at(x, z, a, b, g) { g.f = 0; g.beach = 0; g.cove = 0; g.off = false; g.w = 0; g.ca = 0; g.cs = -1; }, bits: () => 0, sandy: 0, rocky: ROCKY };
  if (!CO) return none;
  // the waterline by bearing (the stretched frame's), measured from each side's headland: the first point off the fjord's own water
  const NT = 720, TB = new Float32Array(NT + 1), pt = [], tip = [0, 0];
  for (let i = 0, run = 0; i <= NT; i++) {   // th from -PI (the mouth, round the -n side) to +PI (round the +n side back to the mouth)
    const w = coastAt(-Math.PI + (i / NT) * TAU), q = pt[i - 1];   // (th = -PI and PI are the same place)
    if (q) run += Math.sqrt((w.x - q.x) ** 2 + (w.z - q.z) ** 2); TB[i] = run; pt.push(w);
  }
  const dry = (w) => { const f = P.frame(w.x, w.z); return Math.abs(f.u) - P.halfW(Math.max(0, f.s)) > 2; };
  for (let i = 0; i <= NT; i++) if (dry(pt[i])) { tip[0] = TB[i]; break; }
  for (let i = NT; i >= 0; i--) if (dry(pt[i])) { tip[1] = TB[NT] - TB[i]; break; }
  /** A place on the outer coast, `at` m along from the headland on `side`: the waterline and the way out to sea (ox, oz). */
  const onCoast = (at, side = -1) => {
    const v = side < 0 ? at + tip[0] : TB[NT] - at - tip[1]; let i = 0; while (i < NT - 1 && TB[i + 1] < v) i++;
    const a = pt[Math.max(0, i - 2)], b = pt[Math.min(NT, i + 3)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1, w = pt[i];
    const ca = clamp((w.x - I.x) * P.d.x + (w.z - I.z) * P.d.z, -P.core, P.core), cx = I.x + P.d.x * ca, cz = I.z + P.d.z * ca;
    let ox = (b.z - a.z) / l, oz = -(b.x - a.x) / l; if (ox * (w.x - cx) + oz * (w.z - cz) < 0) { ox = -ox; oz = -oz; }
    return { x: w.x, z: w.z, ox, oz };
  };
  const coves = (CO.coves || []).map((C) => { const w = onCoast(C.at, C.side); return { flat: 0.8, beach: 0, way: 0.1, side: -1, ...C, x: w.x - w.ox * C.r * 0.6, z: w.z - w.oz * C.r * 0.6, ox: w.ox, oz: w.oz }; });
  const rocks = (CO.rocks || []).map((R) => { const w = onCoast(R.at, R.side); return { ...R, x: w.x + w.ox * (R.off + R.r), z: w.z + w.oz * (R.off + R.r) }; });
  const ST = CO.stack; let stack = null;
  if (ST) { const w = onCoast(ST.at), o = ST.off + ST.r * 1.25, v = ST.r * 0.9; stack = { ...ST, x: w.x + w.ox * ST.off, z: w.z + w.oz * ST.off, ox: w.ox, oz: w.oz, needle: { x: w.x + w.ox * o - w.oz * v, z: w.z + w.oz * o + w.ox * v, r: 5, top: 24 } }; }
  // the cliffs along the coast: high on the mouth's headlands, lower on the points between the coves, gone in between
  const C = { reach: 0, high: [0, 0], points: [0, 0], from: [0, 0], to: [0, 0], bays: CO.bays ?? 0, ...CO.cliffs };
  const cF = new Float32Array(NT + 1), cH = new Float32Array(NT + 1), cK = new Float32Array(NT + 1);
  const along = (i, cs) => (cs < 0 ? TB[i] - tip[0] : TB[NT] - TB[i] - tip[1]);
  for (let i = 0; i <= NT; i++) {
    const cs = i < NT / 2 ? -1 : 1, k = cs < 0 ? 0 : 1, a = along(i, cs);
    const fH = C.reach > 0 ? sm(C.reach, C.reach * 0.5, a) : 0, fP = sm(C.from[k], C.from[k] + 300, a) * sm(C.to[k], C.to[k] - 500, a) * sm(-0.12, 0.2, N(a * 0.0019 + 7.7 + k * 3.1, 2.1)), h = sm(C.reach * 0.45, C.reach * 1.1, a);
    cF[i] = Math.max(fH, fP); cK[i] = mix(2.2, 1.9, h);
    cH[i] = mix(mix(C.high[0], C.high[1], 0.5 + 0.5 * N(a * 0.004 + cs * 3, 1.7)), mix(C.points[0], C.points[1], sm(-0.3, 0.6, N(a * 0.004 + k * 5, 5.5))), h);
  }
  const FX = I.x - 500, FZ = I.z + 500;   // the small bays' noise is read from the island's own place, so the same bays go with it wherever its record puts it (500, -500: where it stood when they were drawn)
  function at(x, z, a, b, g, bits = bitsAt(x, z)) {
    g.f = 0; g.beach = 0; g.cove = 0; g.way = 0; g.off = false; g.w = 0;
    const e0 = g.cE;
    if (bits === 0 || bits === TOR || e0 > INLAND) return;
    g.off = (bits & ROCKY) !== 0;
    if (e0 < -130 || (e0 > SHEERLAND && !(bits & COVY))) return;   // (that far out the coves' beaches are behind, and every foot is under the seabed)
    // small bays bitten into the coast all along it (never out past it: the water a boat may lie in stays water), so it is nowhere the
    // capsule's smooth line: none by the mouth, nor behind Ravenhithe
    let bay = 0;
    if (e0 < 640 && e0 > -50) {
      const m = g.side === tSide ? sm(1900, 2500, g.s) : sm(120, 480, g.s);
      if (m > 0) { const X = x - FX, Z = z - FZ; let q = N(X * 0.0026 + 3.1, Z * 0.0026 - 1.4) + 0.08; if (e0 < 230 && q > -0.6) q += 0.42 * N(X * 0.0083, Z * 0.0083 + 5.2) * sm(230, 120, e0); if (q > 0) bay = C.bays * q * m * (e0 > 260 ? sm(640, 260, e0) : e0 < 0 ? sm(-50, 0, e0) : 1); }
    }
    if (!(bits & (COVY | SHEER))) { g.cE = e0 - bay; return; }
    g.w = e0 > 1000 ? sm(INLAND, 1000, e0) : 1;
    let way = 0, mark = 0, cE = e0;
    for (let k = 0; k < coves.length; k++) {
      if (!(bits & (1 << k))) continue;
      // (an uneven bowl, wider along the coast than it is deep when flat < 1, a slot when it is over 1: e is m from its edge, roughly)
      const W = coves[k], ex = x - W.x, ez = z - W.z, dq = Math.sqrt(ex * ex + ez * ez), ou = ex * W.ox + ez * W.oz, al = ex * W.oz - ez * W.ox, d1 = dq || 1;
      const dE = Math.sqrt(ou * ou + al * al * W.flat * W.flat);
      if (dE - W.r * 1.36 > cE + 50 && dq > W.r + 280) continue;
      const e = dE - W.r * (1 + sm(0, W.r * 0.7, dq) * 0.24 * N((al / d1) * 1.5 + k * 4.1, (ou / d1) * 1.5 + 0.3));
      if (e < cE + 50) cE = qmin(cE, e, 50);
      if (dq < W.r + 280) { const m = sm(W.r + 280, W.r + 60, dq); if (m > mark) { mark = m; g.beach = W.beach > 0 ? m * W.beach * sm(W.r * 1.3, W.r * 0.85, Math.abs(al)) * sm(W.r * 0.5, W.r * 0.05, ou) : 0; g.cq = W.r + ou; } }
      if (W.beach > 0 && ou < 0 && dq < W.r + 450) { const v = sm(W.r * 0.5, W.r * 0.18, Math.abs(al - W.way * W.r)); if (v > 0) way = Math.max(way, v * sm(W.r + 450, W.r + 60, dq)); }
    }
    g.cove = mark; g.way = way; g.cE = e0 + (cE - e0) * g.w - bay;
    if ((g.cE < 0 && g.beach <= 0 && (g.cE < -130 || OUTER(-g.cE) <= g.sb)) || e0 > SHEERLAND) return;   // (deep water off a foot, or inland of the cliffs)
    const fr = ((Math.atan2(b, a) + Math.PI) / TAU) * NT, i = Math.min(NT - 1, fr | 0), q = fr - i;
    g.cs = fr < NT / 2 ? -1 : 1; const v = TB[i] + (TB[i + 1] - TB[i]) * q; g.ca = g.cs < 0 ? v - tip[0] : TB[NT] - v - tip[1];
    // the cliff: the coast's own, a lower one round a cove, with a way up through it behind a beach
    let f = cF[i] + (cF[i + 1] - cF[i]) * q, Hc = cH[i] + (cH[i + 1] - cH[i]) * q; const fN = mark * (1 - way);
    if (mark > 0) { Hc = mix(Hc, Math.min(Hc, C.points[1]), mark); f = mix(f, fN, mark); }
    if (g.ca < C.reach) { f *= sm(25, 95, g.ca); if (g.cs > 0 && g.side === tSide) f *= sm(420, 220, g.s); }   // (off the headlands' very tips, where the last cairn stands, and clear of the town's ground)
    g.f = e0 > 500 ? f * sm(SHEERLAND, 500, e0) : e0 < -90 ? f * sm(-130, -90, e0) : f; g.Hc = Hc; g.kC = cK[i] + (cK[i + 1] - cK[i]) * q;
  }
  // the plateau's tors: knolls of split rock the wind keeps bare, at fixed places in the fjord's frame (the record's `tors`)
  const tors = (CO.tors || []).map((T) => { const p = P.at(T.s, T.u); return { r: 60, top: 12, ...T, x: p.x, z: p.z }; });
  /** How much of a tor (x, z) lies on (0..1, ragged at its edge), and the ground it raises there (m, in ledges). */
  const tor = (x, z) => {
    if (!(bitsAt(x, z) & TOR)) return 0;
    let k = 0; torO.top = 0;
    for (const T of tors) {
      const dx = x - T.x, dz = z - T.z, d2 = dx * dx + dz * dz; if (d2 > T.r * T.r * 2.2) continue;
      const q = sm(1, 0.25, Math.sqrt(d2) / T.r + 0.42 * N(x * 0.021 + T.r, z * 0.021) + 0.05 * N(x * 0.06, z * 0.06)); if (q > k) { k = q; torO.top = T.top; }
    }
    return k;
  };
  const torO = { top: 0 };
  const torAt = (x, z) => {
    const k = tor(x, z); if (k <= 0) return 0;
    const y = (torO.top * k * (0.55 + 0.6 * ridged(x * 0.019 + 2, z * 0.019))) / 3.4, f = Math.floor(y);   // ledges 3.4 m high
    return 3.4 * (f + mix(y - f, sm(0.2, 0.8, y - f), 0.3));
  };
  // the grid: which features can matter in a cell. Judged at its middle, with room for its corners, the first time anything asks about the cell (it depends on
  // the record alone, so it is the same whoever asks first; worked out all at once it was most of a 50 ms block when the region was imported).
  const near = new Uint8Array(NT + 1); for (let i = 0; i <= NT; i++) if (cF[i] > 0) near.fill(1, Math.max(0, i - 4), Math.min(NT, i + 4) + 1);
  const X0 = I.x - I.r * 1.25, Z0 = I.z - I.r * 1.25, NX = Math.ceil((I.r * 2.5) / CELL), spots = new Uint32Array(NX * NX), grid = new Uint32Array(NX * NX).fill(NEW), pad = CELL * 0.75;
  for (const R of [...rocks, ...(stack ? [stack] : [])]) {
    const m = R.r * 4 + pad;
    for (let j = Math.max(0, ((R.z - m - Z0) / CELL) | 0); j <= Math.min(NX - 1, ((R.z + m - Z0) / CELL) | 0); j++) for (let i = Math.max(0, ((R.x - m - X0) / CELL) | 0); i <= Math.min(NX - 1, ((R.x + m - X0) / CELL) | 0); i++) spots[j * NX + i] |= ROCKY;
  }
  for (const T of tors) {
    const m = T.r * 1.5 + 1; for (let j = ((T.z - m - Z0) / CELL) | 0; j <= ((T.z + m - Z0) / CELL) | 0; j++) for (let i = ((T.x - m - X0) / CELL) | 0; i <= ((T.x + m - X0) / CELL) | 0; i++) if (i >= 0 && j >= 0 && i < NX && j < NX) spots[j * NX + i] |= TOR;
  }
  const cell = (i, j) => {
    const at = j * NX + i, x = X0 + (i + 0.5) * CELL, z = Z0 + (j + 0.5) * CELL, px = x - I.x, pz = z - I.z, a = px * P.d.x + pz * P.d.z, b = px * P.n.x + pz * P.n.z, a1 = Math.max(0, Math.abs(a) - P.core);
    const cE = P.wide - Math.sqrt(a1 * a1 + b * b);   // (without its wobble: WOB more or less)
    if (cE > INLAND + WOB + pad || cE < -330 - WOB - pad) return grid[at] = spots[at];
    const a2 = a / P.half, b2 = b / P.wide, l2 = Math.sqrt(a2 * a2 + b2 * b2) || 1, cW = cE + wob(a2 / l2, b2 / l2);   // (and with it)
    let m = cE < SHEERLAND + WOB + pad ? COAST : 0;
    for (let k = 0; k < coves.length; k++) {   // a cove matters where its edge is nearer than the coast's (or its beach's bay reaches)
      const W = coves[k], ex = x - W.x, ez = z - W.z, ou = ex * W.ox + ez * W.oz, al = ex * W.oz - ez * W.ox;
      if (Math.sqrt(ou * ou + al * al * W.flat * W.flat) - W.r * 1.36 < cW + 50 + 2.4 * pad || ex * ex + ez * ez < (W.r + 280 + pad) ** 2) m |= 1 << k;
    }
    if (cE < SHEERLAND + WOB + pad && near[Math.round(((Math.atan2(b / P.wide, a / P.half) + Math.PI) / TAU) * NT)]) m |= SHEER;
    return grid[at] = (spots[at] | m) >>> 0;
  };
  const bitsAt = (x, z) => { const i = Math.floor((x - X0) / CELL), j = Math.floor((z - Z0) / CELL); if (i < 0 || j < 0 || i >= NX || j >= NX) return 0; const v = grid[j * NX + i]; return v !== NEW ? v : cell(i, j); };
  /** How much of a cove's shingle lies at (x, z) (0..1): for the painter. */
  const shingle = (x, z) => { const bits = bitsAt(x, z); let k = 0; if (bits & 0xffff) for (let i = 0; i < coves.length; i++) if (bits & (1 << i) && coves[i].beach > 0) { const W = coves[i], ex = x - W.x, ez = z - W.z, r = W.r * 1.5 + 60, d2 = ex * ex + ez * ez; if (d2 < r * r) k = Math.max(k, W.beach * sm(r, r - 60, Math.sqrt(d2))); } return k; };
  let sandy = 0; coves.forEach((W, k) => { if (W.beach > 0) sandy |= 1 << k; });   // the bits of the coves with a beach
  return { sandy, rocky: ROCKY, coves, rocks, stack, tors, tor, torAt, cliff: C, onCoast, at, bits: bitsAt, shingle };
}
/** The outer coast's floor e metres out from the waterline: deeper at once under a cliff, shelving off a cove's beach. */
function outerFloor(e, g) {
  let h = OUTER(e); if (g.f > 0 && (h > -45 || g.beach > 0)) h = mix(h, CLIFFU(e), g.f);   // (deeper than that both lie under the seabed)
  // (in a cove the floor shelves from its beach at the back, and its sides go down as steeply as the rest of the coast)
  return g.beach > 0 ? mix(h, Math.max(BEACHU(Math.max(e, g.cq)), -1.2 * e), g.beach) : h;
}
/** The off-lying rocks and the stack off the mouth's south-east headland (the landfall mark), over the outer coast's water. From 2.5 to 4 radii out
 *  the foot of each eases down into sb, the seabed there, so a diver or a sounding meets no rim where its ground ends. */
function offshore(G, x, z, sb) {
  let h = -1e9;
  for (const R of G.rocks) {
    const dx = x - R.x, dz = z - R.z, d2 = dx * dx + dz * dz; if (d2 > 16 * R.r * R.r) continue;
    const l = Math.sqrt(d2), sa = dx / (l || 1), ca = dz / (l || 1), R1 = R.r * (1 + 0.24 * N(sa * 1.7 + R.at, ca * 1.7) + 0.1 * N(sa * 4.3, ca * 4.3 + R.at)), d = l / R1;
    // (split and tilted, not a dome: higher to one side, a cleft across it)
    const lean = 1 + 0.35 * (sa * Math.sin(R.at) + ca * Math.cos(R.at)) * d, cl = (dx * Math.cos(R.at) - dz * Math.sin(R.at)) / R.r + 0.15;
    const v = d < 1 ? R.top * lean * Math.pow(1 - d * d * d, 0.6) - 0.45 * R.top * Math.exp(-cl * cl / 0.02) + 0.9 * N(x * 0.13, z * 0.13) * sm(1, 0.7, d) : -(l - R1) * 0.6 + 2 * N(x * 0.06, z * 0.06) * sm(1, 1.4, d);
    h = Math.max(h, l > 2.5 * R.r ? mix(v, Math.min(v, sb), sm(2.5, 4, l / R.r)) : v);
  }
  const st = G.stack;
  if (st) {
    const dx = x - st.x, dz = z - st.z, d2 = dx * dx + dz * dz;
    if (d2 < 16 * st.r * st.r) {
      // a fin, longer along the coast than across it, its long sides uneven
      const out = dx * st.ox + dz * st.oz, al = dx * st.oz - dz * st.ox, l = Math.sqrt(d2) || 1, sa = al / l, co = out / l;
      const R = (st.r / Math.sqrt((sa * sa) / 1.5 + co * co * 1.5)) * (1 + 0.16 * N(sa * 2.2 + 3, co * 2.2) + 0.07 * N(sa * 6, co * 6 - 2)), d = l / R;
      let hs;
      if (d < 1) {   // sheer from the waterline (no ground to walk up behind its faces), the top falling away to one end, a cleft across it, a broken shoulder at the low end
        const f = Math.min(1, (1 - d) / 0.3), wall = 1 - (1 - f) * (1 - f), v = al / st.r, cu = v - 0.35 + 0.12 * N(out * 0.08, 4.4);
        const top = mix(st.top, st.top * 0.42, sm(0.42, 0.58, v)) - 9 * sm(-0.2, 1, -v) + 0.12 * out;
        hs = top * wall - 12 * Math.exp((-cu * cu) / 0.006) * sm(0.3, 0.9, f) + 2 * N(x * 0.11, z * 0.11) * sm(1, 0.7, d);
      } else hs = -(l - R) * 0.55 + 1.6 * N(x * 0.07, z * 0.07) * sm(1, 1.3, d);
      const nd = st.needle, ex = x - nd.x, ez = z - nd.z, e = Math.sqrt(ex * ex + ez * ez) / nd.r;
      if (e < 5) hs = Math.max(hs, e < 1 ? nd.top * Math.sqrt(1 - e * e * e) + 0.8 * N(x * 0.4, z * 0.4) : -(e - 1) * nd.r * 2);
      h = Math.max(h, l > 2.5 * st.r ? mix(hs, Math.min(hs, sb), sm(2.5, 4, l / st.r)) : hs);
    }
  }
  return h;
}

// ---- the shape --------------------------------------------------------------------------------------------------------------------
export function shape(I) {
  const G = longfjord(I), P = G.P, M = P.M, d = P.d, n = P.n, len = G.len, R1 = I.r * 1.6;
  // (the point's own record, every field there from the start: one shape for the engine, whichever way a point goes)
  const g = { s: 0.5, u: 0.5, side: 1, ice: false, g: 0.5, hw: 0.5, cV: 0.5, cE: 0.5, x: 0.5, z: 0.5, co: 0.5, a: 0.5, b: 0.5, f: 0.5, Hc: 0.5, kC: 0.5, beach: 0.5, cove: 0.5, way: 0.5, cq: 0.5, ca: 0.5, cs: 1, w: 0.5, off: false, sb: 0.5 };
  const WL = G.walls;
  function height(x, z) {
    const dx = x - I.x, dz = z - I.z; if (dx * dx + dz * dz > R1 * R1) return null;
    // where the point lies: G.geo, written out so that each place pays only for what it needs
    const mx = x - M.x, mz = z - M.z, s = mx * d.x + mz * d.z, u = mx * n.x + mz * n.z - P.bend(s), ice = s > len, side = u >= 0 ? 1 : -1;
    const hw = ice ? G.hwG(s - len) : P.halfW(Math.max(0, s)), cV = Math.abs(u) - hw, chan = !ice && cV < 0, off = P.coast(x, z);
    if (off > 320 + WOB) return null;                       // out past the outer coast's foot
    if (chan && off < -WOB && cV < -FOOT) return null;      // the channel, clear of its walls: seabed.js's
    g.s = s; g.u = u; g.side = side; g.ice = ice; g.g = s - len; g.hw = hw; g.cV = cV; g.x = dx; g.z = dz; g.co = off; g.cE = NaN;
    if (off < -INLAND - WOB && !chan) {   // far inland: the outer coast is only worked out where its slope could be the lower one (coastIn)
      g.f = 0; g.beach = 0; g.off = false;
      return ice && cV < 0 ? glacierOrRock(x, z, s, side, g) : land(x, z, s, side, cV, g);
    }
    const e0 = coastIn(g), bits = G.outer.bits(x, z); let sb = NaN;
    if (e0 < 0 && (e0 >= -320 || bits & ROCKY)) {
      // off the coast and off every beach: where the coast's own foot is under the seabed there, so is all that the coves and cliffs make of it
      sb = seabed(x, z);
      if (!(bits & G.outer.sandy) && OUTER(-e0) <= sb && (!chan || G.shelfK(s, side) <= 0)) return bits & G.outer.rocky && !chan ? Math.max(sb, offshore(G, x, z, sb)) : e0 < -320 ? null : sb;
    }
    g.sb = sb; G.outer.at(x, z, g.a, g.b, g, bits);
    return near(x, z, s, side, cV, chan, g.cE, g, sb);
  }
  /** Metres in from the capsule's own coast (worked out once a point). */
  function coastIn(gg) {
    if (gg.cE === gg.cE) return gg.cE;
    const a = gg.a = (gg.x * d.x + gg.z * d.z) / P.half, b = gg.b = (gg.x * n.x + gg.z * n.z) / P.wide, l = Math.hypot(a, b) || 1;
    return gg.cE = G.wob(a / l, b / l) - gg.co;
  }
  const KE = 0.6, KW = 1.04, TMIN = (I.top ?? [400, 700])[0];   // the least the outer slope's and the walls' steepness, and the tops, ever are
  function near(x, z, s, side, cV, chan, cE, gg, sb) {   // (sb: the seabed here, if it is worked out already)
    // under water: the outer coast's first metres (outside the coast) and the walls' foot (in the channel), each down until it
    // meets the seabed, then the seabed's own; off Ravenhithe a shelving beach
    if (cE < 0 || chan) {
      if (cE < -320) return null;
      const e = -cV, hO = cE < 0 ? outerFloor(-cE, gg) : Infinity;
      if (cE >= 0 && e > FOOT) return null;
      if (sb !== sb) sb = seabed(x, z);
      if (!chan) return gg.off ? Math.max(sb, hO, offshore(G, x, z, sb)) : Math.max(sb, hO);
      const k = G.shelfK(s, side);
      if (k <= 0 && (hO <= sb || -KW * e <= sb)) return cE < 0 ? sb : null;   // (the wall is under the seabed even at its gentlest)
      const wall = Math.min(hO, -G.kWall(s, side) * e);
      if (wall <= sb && k <= 0) return cE < 0 ? sb : null;   // the seabed already meets the wall (inside the coast the trough's sides run up to 0)
      return mix(mix(Math.max(sb, wall), sb, sm(FOOT - 25, FOOT, e)), Math.max(sb, -0.25 * e - 0.02 * e * e), k);
    }
    return gg.ice && cV < 0 ? glacierOrRock(x, z, s, side, gg) : land(x, z, s, side, cV, gg);
  }
  // the ice: from the water at the front's foot up to its top in 6 m (the Ice Wall mesh stands over that ramp), then the tongue's convex back
  function glacier(x, z, gg) {
    const a = gg.g, q = Math.min(1, Math.abs(gg.u) / Math.max(1, gg.hw));
    // the convex back, hummocks and the crevasses' troughs (iceSurface), smoothed over up the valley where snow bridges them
    const I = iceSurface(x, z, a, gg.u / Math.max(1, gg.hw), gg.hw, G.sd, false, iceO), k = sm(10, 60, a);
    const top = G.iceAt(a) + 11 * (1 - q * q) * sm(0, 220, a) + (k > 0 ? (1.4 * N(x * 0.07, z * 0.07) + 2.2 * N(x * 0.022 - 4, z * 0.022) * (1 - 0.7 * I.snow) - 2.4 * I.crev) * k : 0);
    return a < 6 ? mix(seabed(x, z), top, sm(0, 6, a)) : top;
  }
  const iceO = {};
  /** The lower of the tongue's ice and the outer coast's slope (land() on the tongue: cV 0, so no wall and none of its rough). */
  function glacierOrRock(x, z, s, side, gg) {
    const ice = glacier(x, z, gg);
    if (gg.f <= 0 && gg.beach <= 0 && ice < wallRise(-gg.co - WOB, TMIN, KE) - 40) return ice;   // (far from the coast: the ice is the lower, whatever the rest is)
    const T = G.tops(s, side), cE = coastIn(gg);
    let h = outerRise(cE, T, G.kOut(s, side), gg); const tt = h / Math.max(T, 1);
    if (ice < h - 40) return ice;   // (the peaks' relief below takes 36 m off at most)
    const k = sm(0.82, 0.99, tt); if (k > 0) h += k * peaks(x, z);
    return Math.min(ice, Math.max(h, 0.02 * Math.min(cE, 0)));
  }
  const peaks = (x, z) => 85 * ridged(x * 0.0017 + G.sd, z * 0.0017 - 3) + 22 * N(x * 0.006, z * 0.006) - 6;
  // the outer coast's rise cE metres in: the slope up to the tops; sea cliffs on the headlands and the points between the coves,
  // buttressed and gullied, standing in front of it; a shingle beach at the back of a cove, all of that standing back behind it
  function outerRise(cE, T, kE, gg) {
    if (gg.f <= 0 && gg.beach <= 0) return wallRise(cE, T, kE);
    const c0 = Math.max(0, cE - 50 * gg.beach) * (1 - 0.5 * gg.way); let c = c0;   // (way: a little valley runs up behind the beach)
    if (gg.f > 0) {
      const br = sm(4, 40, c0) * sm(260, 140, c0), cr = br > 0 ? c0 + gg.f * 18 * (ridged(gg.ca * 0.013 + gg.cs * 3.1, G.sd) - 0.45) * br : c0;   // (the noise only near the face)
      c = mix(c0, qmin((cr * gg.kC) / kE, gg.Hc / kE + cr - gg.Hc / gg.kC, 12), gg.f);
    }
    return wallRise(c, T, kE) + (gg.beach > 0 ? gg.beach * (1.1 * sm(0, 50, cE) + 0.03 * Math.min(cE, 70)) : 0);
  }
  // the land: the lower of the outer coast's rise and the wall's rise from the channel (or from the ice beside the tongue). Only the lower one
  // counts, so where one is surely higher (its least steepness still puts it over the other) its noise is not worked out.
  function land(x, z, s, side, cV, gg) {
    const T = G.tops(s, side), k = gg.ice ? 0 : G.shelfK(s, side), plain = gg.f <= 0 && gg.beach <= 0;
    let hE = NaN, hV = Infinity, flat = 0;
    // (first the slope from the nearer water; known: the outer coast's distance is worked out already, else only the least it can be)
    const known = gg.cE === gg.cE, first = known && !(plain && gg.cE > cV); if (first) hE = outerRise(gg.cE, T, G.kOut(s, side), gg);
    const Tw = gg.ice || k > 0 ? T : T - G.hang(s, side, cV);   // (the wall's own top: lower where a hanging valley comes in)
    if (!first || gg.ice || k > 0 || hE >= wallRise(cV - CUTMAX, Tw, KW) - 20) {
      const kW = G.kWall(s, side); let base = 0;
      if (gg.ice) { const a = gg.g; base = G.iceAt(a) * mix(sm(0, 6, a), sm(0, 90, a), sm(0, 60, cV)); }
      // gullies cut back into the wall; buttresses and ribs stand out from it between them, slanting a little as they climb
      const Tl = Math.max(Tw - base, 60), cut = sm(10, 120, cV), o1 = cV < 6 ? 0 : cV < 116 ? (cV - 6) / 110 : 1, o2 = 1 - sm(Tl * 0.55, Tl * 0.9, cV * kW);
      const cc = WL.chute(s, side, cV), cp = WL.o.p, cone = WL.o.cone, st = cV < 700 ? WL.strand(s, side) : 0; let c2 = cV - cc - st;
      if (cut > 0 && cp < 1) c2 -= WL.gully(s + G.crook(s, side, cV), side) * cut * (1 - cp);
      if (o1 > 0 && o2 > 0) c2 += WL.stand(s, side, cV) * o1 * o2 * (1 - 0.8 * cp);
      hV = base + wallRise(c2, Tl, kW);
      if (hV > 15 && cp < 1) hV += (WL.bands(s, side, hV) - hV) * (1 - cp);   // the cliff bands and their ledges
      if (st > 0) hV = Math.max(hV, Math.min(0.17 * cV, 0.17 * st + 0.04 * (cV - st)));   // a strand: a low bank of stones and turf under the wall
      if (cone > hV) hV = cone;                  // a chute's debris, down to the water
      if (k > 0) {   // Ravenhithe's shelf: the wall stands back behind a flat shore
        let sh = cV < SHELF.depth ? G.shelfRise(cV) : NaN;
        if (sh !== sh) {   // (from 70 m behind it on, the wall over the town has its buttresses, gullies and bands as well)
          const b = cV - SHELF.depth, q = b > 70 ? sm(70, 160, b) : 0;
          sh = SHELF.top + wallRise(q > 0 ? b + q * (WL.stand(s, side, b) - WL.gully(s, side)) : b, T - SHELF.top, kW); if (q > 0) sh += (WL.bands(s, side, sh) - sh) * q;
        }
        hV = mix(hV, sh, k); flat = k * (1 - sm(SHELF.depth - 20, SHELF.depth + 20, cV));
      }
    }
    const lo = known ? gg.cE : -gg.co - WOB; let c = cV;   // (lo: the least cE can be here)
    if (!first && plain && lo > cV && hV <= wallRise(lo, T, KE)) hE = hV;   // (far inland and on the walls: the wall is the lower)
    else { if (!first) hE = outerRise(coastIn(gg), T, G.kOut(s, side), gg); c = Math.min(gg.cE, cV); }
    let h = Math.min(hE, hV); const tt = h / Math.max(T, 1);
    // the rough of the wall (buttresses, slabs) and the plateau's peaks and hollows; none at the waterline, none on the shelf
    // (the rough is drawn out down the fall line: streaks along the shore, slower with height, not even lumps)
    if (flat < 1) {
      const kr = sm(8, 40, c), kp = sm(0.82, 0.99, tt);
      const r = kr > 0 ? (3.6 * fbm(s * 0.045 + side * 3.3, h * 0.011 + c * 0.004, 2) + 1.6 * N(x * 0.03, z * 0.03)) * kr : 0;
      h += (kp > 0 ? r + kp * peaks(x, z) + kp * G.outer.torAt(x, z) : r) * (1 - flat);
    }
    return Math.max(h, 0.02 * Math.min(c, 10));
  }
  /** How sharply the ground bends at (x, z) (m over 1.6 m each way: a ledge's edge, a cliff's lip). */
  function bent(x, z) { const h = height(x, z), e = 1.6; return Math.abs(height(x + e, z) + height(x - e, z) - 2 * h) + Math.abs(height(x, z + e) + height(x, z - e) - 2 * h); }
  return { height, color: painter(G), plan: G, geo: (x, z, o = {}) => G.geo(x, z, o), fur: null, bent, landR: I.r * 1.25, scour: G.outer.tors.length ? G.outer.tor : scour };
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
    heath: S.C('#5a4c3e'), lichen: S.C('#a9ad96'), drift: S.C('#dfe8f1'), crust: S.C('#ffffff'), stone: S.C('#8b8b84'), stoneDark: S.C('#66675f'), rubble: S.C('#7f8080'),
  };
  const tc = new THREE.Color(), P = G.P, WL = G.walls, WX = Math.sin(G.I.wind ?? 0), WZ = Math.cos(G.I.wind ?? 0), iceO = {};
  return (x, z, h, ny, out) => {
    if (h < 0.3) return base(x, z, h, ny, out);
    const f = P.frame(x, z), side = f.u >= 0 ? 1 : -1;
    // what covers the ground whole is worked out first: under the glacier's ice or full snow nothing else shows, so nothing else is painted
    const gl = f.s > G.len - 30, ga = f.s - G.len, ghw = gl ? Math.max(1, G.hwG(Math.max(0, ga))) : 1, gcV = Math.abs(f.u) - ghw;
    const nA = N(x * 0.011 + h * 0.017, z * 0.011 - h * 0.013);   // noise that moves with height too
    if (gl && gcV <= -15) return ice(x, z, f.u / ghw, ga, ghw, gcV, nA, 1, out);
    const t = Math.sqrt(Math.max(0, 1 - ny * ny)) / Math.max(ny, 0.05), nB = N(x * 0.05 + h * 0.06, z * 0.05 - h * 0.05);   // t: slope, rise over run
    // snow: from the snow line up, patchy for 90 m below it; steep faces shed it, gullies hold it down to 120 m
    let sk = 0;
    if (h + 70 > G.snow - 200) {
      const sl = G.snow + 55 * N(x * 0.0021 + 5, z * 0.0021) + 25 * nA;
      if (h + 70 > sl - 90) sk = sm(sl - 90, sl + 60, h + 50 * N(x * 0.012, z * 0.012)) * sm(1.25 + 0.2 * nB, 0.7, t);
      if (sk < 1 && h > 70 && f.s > -200 && f.s < G.len + 200) sk = Math.max(sk, sm(0.6, 0.9, G.gully(f.s + G.crook(f.s, side, Math.abs(f.u) - P.halfW(Math.max(0, f.s))), side) + 0.12 * nB) * sm(130, 230, h + 40 * nA) * sm(1.9, 1.1, t) * sm(-0.2, 0.3, N(f.s * 0.04 + side, h * 0.012)));
    }
    // a chute: its bed holds the winter's snow from the snow line down to its neck, and below lies its debris (in bare())
    let cp = 0, cone = -1;
    if (h < 420 && f.s > 0 && f.s < G.len) { const c = Math.abs(f.u) - P.halfW(f.s); const cc = WL.chute(f.s, side, c); if (cc > 0) { cp = WL.o.p; cone = WL.o.cone; if (h > 60 && h > cone + 6) sk = Math.max(sk, sm(0.55, 1.0, cp + 0.5 * nB) * sm(4, 14, cc) * sm(WL.o.snow, WL.o.snow + 80, h + 60 * nA) * sm(-0.55, -0.1, nA + 0.4 * nB)); } }
    const deb = cp > 0 && cone > h - 7 ? sm(0.05, 0.4, cp) * sm(-7, -2, cone - h) : 0;
    if (sk * 1.15 < 1) { base(x, z, h, ny, out); bare(x, z, h, t, f, side, nA, nB, deb, out); }
    if (sk > 0) { tc.copy(K.snowShade).lerp(K.snow, sm(0.3, 0.9, ny)); if (sk * 1.15 < 1) out.lerp(tc, sk * 1.15); else out.copy(tc); }
    // the plateau (islands review I-14): wind crust in long drifts across the wind, a little bluer in their lee, and on the scoured
    // crests the rock showing through, dark gneiss spotted pale with lichen
    if (sk > 0.4 && h > G.snow + 60) {
      const top = sm(G.snow + 60, G.snow + 160, h) * Math.min(1, sk);
      out.lerp(K.snowShade, top * 0.4 * sm(0.0, 0.55, N(x * 0.006 + 2.1, z * 0.02 - 1.3) + 0.3 * nB));
      // at a walker's scale: drifts and sastrugi, thin white crests some 20 m apart lying along the wind, in patches, a blue-grey hollow between
      const field = top * sm(-0.25, 0.35, N(x * 0.0042 - 3.1, z * 0.0042 + 1.7));
      if (field > 0) { const wa = x * WX + z * WZ, wb = x * WZ - z * WX, dr = ridged(wb * 0.045 + 0.7 * N(wa * 0.01, wb * 0.01), wa * 0.006); out.lerp(K.drift, field * 0.6 * (1 - dr)).lerp(K.crust, field * 0.4 * dr * dr); }
      const pk = sm(-0.05, 0.4, N(x * 0.0031 + 9.2, z * 0.0031 - 4.7)), tr = G.outer.tor(x, z);
      const sc = Math.max(pk > 0 ? crest(x, z, pk) * pk * sm(0.05, 0.3, t + 0.15 * nB) : 0, tr > 0 ? sm(0.12, 0.45, tr + 0.35 * nB) * sm(0.02, 0.22, t + 0.12 * nB) : 0);
      if (sc > 0) out.lerp(tc.copy(K.r3).lerp(K.r2, sm(-0.2, 0.5, nB)).lerp(K.lichen, sm(0.2, 0.7, N(x * 0.09, z * 0.09)) * 0.45), sc * top * 0.85);
    }
    if (gl && gcV < 25) ice(x, z, f.u / ghw, ga, ghw, gcV, nA, sm(25, -15, gcV), out);
    return out;
  };
  // the bare ground, from the water to the snow line (over the base painter's)
  function bare(x, z, h, t, f, side, nA, nB, deb, out) {
    // on the outer coast (nearer to it than to the fjord) the fall line runs to the sea, not to the channel: `al` is the distance along the shore
    let al = f.s, sea = false;
    if (h < 420) {
      const px = x - G.I.x, pz = z - G.I.z, a = px * P.d.x + pz * P.d.z, b = px * P.n.x + pz * P.n.z, a1 = Math.abs(a) - P.core, r = a1 > 0 ? Math.sqrt(a1 * a1 + b * b) : Math.abs(b);
      sea = P.wide - r < Math.abs(f.u) - P.halfW(Math.max(0, f.s)) || f.s > G.len + 400;
      if (sea) al = a1 > 0 ? (a < 0 ? -1 : 1) * (P.core + P.wide * Math.atan2(a1, Math.abs(b))) : a;
    }
    // a cove's shingle: grey stones from the wet line up over the storm beach, coarser and darker in bars along it
    if (h < 4.5 && t < 0.5) {
      const q = G.outer.shingle ? G.outer.shingle(x, z) * sm(4.2, 2.6, h + 0.5 * nB) * sm(0.45, 0.25, t) : 0;
      if (q > 0) out.lerp(tc.copy(K.stone).lerp(K.stoneDark, sm(-0.2, 0.6, N(x * 0.11 + 2, z * 0.11) + 0.6 * N(h * 1.4, 3.3 + x * 0.006)) * 0.75).multiplyScalar(0.95 + 0.12 * nB), q * 0.9);
    }
    if (h > 60) out.lerp(K.heath, sm(60, 200, h) * 0.4 * sm(0.9, 0.3, t));   // heath browns the higher slopes
    // the gneiss: beds about 11 m thick, each its own shade, a dark seam at each bed's foot
    const rk = sm(0.62, 1.0, t + 0.12 * nA);
    if (rk > 0) {
      const q = (h + 7 * N(x * 0.0035 + 1, z * 0.0035 - 2) + 2 * nB) / 11, k = Math.floor(q), fq = q - k, hb = (Math.sin(k * 12.9898 + 4.1) * 43758.5453) % 1;
      tc.copy(K.r1).lerp(hb > 0 ? K.r2 : K.r3, Math.abs(hb)).multiplyScalar(0.9 + 0.14 * nA);
      tc.lerp(K.seam, (1 - sm(0.0, 0.14, fq)) * 0.5);
      tc.lerp(K.stain, sm(0.25, 0.75, N(al * 0.07 + side * 9.1, h * 0.0035 + x * 0.0004)) * 0.55);   // water stains down the fall line
      if (side > 0) tc.lerp(K.warm, 0.25);                                                           // the sunny shore a little warmer
      tc.multiplyScalar(0.92 + 0.16 * sm(0, 500, h));                                                // a little paler with height (lichen)
      out.lerp(tc, rk);
    }
    // the lower slopes: birch scrub and grass on whatever ground is gentle enough to hold it
    let green = (0.55 + 0.45 * sm(-0.4, 0.15, nB)) * sm(1.15, 0.6, t + 0.15 * nB) * sm(190, 70, h + 40 * nA) * (sea ? sm(5, 17, h + 4 * nB) : sm(0.8, 3, h));   // (none in reach of the open sea's spray)
    if (deb > 0) {   // debris: fresh grey rubble in tongues down the cone, brown and grown over between them, coarser and darker toward the water
      const q = N(WL.o.fan * 5.5, h * 0.012 + 0.4 * nB), fresh = sm(-0.12, 0.3, q + 0.25 * nB + 0.25 * Math.sin(WL.o.ph * 5));
      out.lerp(tc.copy(K.heath).lerp(K.rubble, 0.35 + 0.65 * fresh).lerp(K.stoneDark, sm(16, 2, h) * 0.5).multiplyScalar(0.94 + 0.16 * nB), deb * 0.95);
      green *= 1 - deb * (0.25 + 0.75 * fresh);
    }
    if (green > 0) out.lerp(tc.copy(K.scrub).lerp(nA > 0 ? K.grass : K.birch, Math.abs(nA) * 1.4), green * 0.9);
    // the water's edge: dark wet rock up to an uneven line, the weed below it
    if (h > 5) return;
    const wetTop = 1.6 + 1.4 * N(x * 0.045, z * 0.045) + 0.8 * N(x * 0.21, z * 0.21), weedTop = 0.6 + 0.5 * N(x * 0.09 + 3, z * 0.09);
    out.lerp(K.wet, sm(wetTop, wetTop - 0.8, h) * 0.75 * sm(0.3, 0.8, t + 0.4));
    out.lerp(K.weed, sm(weedTop, weedTop - 0.25, h) * 0.8);
  }
  // the glacier tongue (k: how much of it shows): a broken, crevassed ice field, blue toward the front, rising up the valley into snow; crevasse
  // fields across the flow in arcs (iceSurface), the medial moraines down it in broken grey-brown streaks (moraineAt), the lateral ones at its edges
  function ice(x, z, q, a, hw, cV, nA, k, out) {
    const I = iceSurface(x, z, a, q, hw, G.sd, true, iceO);
    // (a crevasse field reads from afar as a bluer, greyer patch; the crevasses themselves are drawn by the fine tiles near by)
    tc.copy(K.ice).lerp(K.iceBlue, clamp((1 - sm(0, 300, a)) * 0.45 + 0.22 * I.tone, 0, 1)).lerp(K.broken, I.field * 0.35).lerp(K.crev, I.crev * 0.7);
    tc.lerp(K.snow, I.snow * (1 - 0.6 * I.crev));
    tc.lerp(K.moraine, Math.max(sm(-60, -12, cV) * 0.8 * (0.75 + 0.25 * nA), moraineAt(q, a, G.sd) * 0.7 * (1 - 0.6 * I.snow)));
    return k < 1 ? out.lerp(tc, k) : out.copy(tc);
  }
}

// ---- the coast ----------------------------------------------------------------------------------------------------------------------
/**
 * The waterline as kit lines ({ pts: Float32Array [x, z, ...], closed }): the outer coast (broken at the mouth) and the fjord's two
 * shores from the mouth to the Ice Wall (each carries `fjord: side`; the outer coast `fjord: 0`, a cove's own shore also `cove`, its beach
 * plus 0.01). From the shape's own coast distances:
 * the outer coast by bisection along rays, the shores straight from the plan. A generator (it yields through pace, if given); ds is
 * the spacing in metres.
 */
export function* coastLines(G, ds, pace = null) {
  const lines = [], g = { s: 0.5, u: 0.5, t: 0.5, side: 1, ice: false, g: 0.5, hw: 0.5, cV: 0.5, cE: 0.5, f: 0.5, beach: 0.5, cove: 0.5, way: 0.5, off: false, w: 0.5, cq: 0.5, ca: 0.5, cs: 1, Hc: 0.5, kC: 0.5 };   // (every field from the start: one shape for the engine)
  const gap = Math.max(20, ds * 3) ** 2, apart = (run, x, z) => run.length > 1 && (x - run[run.length - 2]) ** 2 + (z - run[run.length - 1]) ** 2 > gap;   // (a ray can jump over a bay's mouth: the line breaks there)
  const flush = (run, extra) => { if (run.length >= 8) lines.push(Object.assign({ pts: new Float32Array(run), closed: false }, extra)); };
  // The far model's lines (ds over 20 m) are coarse and made in one go, so they are found in strides: cE is about the distance to the shore, so each step goes
  // most of the way to it, and the crossing is taken from the straight line between the last two places. { m along the ray to the shore, or -1 }
  const far = ds > 20, stride = (x, z, ux, uz, max, d) => {
    let lo = 0, a = -d;
    for (let k = 0, t = Math.max(12, d * 0.8); k < 40 && t < max; k++) {
      const b = G.geo(x + ux * t, z + uz * t, g).cE;
      if (b >= 0) { const m = lo + (t - lo) * (a / (a - b)), c = G.geo(x + ux * m, z + uz * m, g).cE; return c < 0 ? m + (t - m) * (c / (c - b)) : lo + (m - lo) * (a / (a - c)); }
      lo = t; a = b; t += Math.max(12, -b * 0.8);
    }
    return -1;
  };
  const n = Math.ceil((Math.PI * (G.P.half + G.P.wide) * 1.1) / ds), xs = new Float32Array(n * 2), keep = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const w = G.coastAt((i / n) * TAU); G.geo(w.x, w.z, g);
    if (g.cE < 0 && g.cE > -400 && (g.cV > 2 || g.ice)) {   // in a small bay: the waterline lies a little way in along the ray
      const l = Math.hypot(w.x - G.I.x, w.z - G.I.z), ux = (G.I.x - w.x) / l, uz = (G.I.z - w.z) / l; let lo = 0, hi = -1;
      if (far) hi = stride(w.x, w.z, ux, uz, 420, -g.cE);
      else for (let t = 12; t < 420; t += 12) { if (G.geo(w.x + ux * t, w.z + uz * t, g).cE >= 0) { hi = t; break; } lo = t; }
      if (hi > 0) { for (let k = 0; !far && k < 13; k++) { const m = (lo + hi) / 2; if (G.geo(w.x + ux * m, w.z + uz * m, g).cE < 0) lo = m; else hi = m; } w.x += ux * hi; w.z += uz * hi; G.geo(w.x, w.z, g); }
    }
    xs[i * 2] = w.x; xs[i * 2 + 1] = w.z;
    // (not in a cove, whose own line is traced below, nor where a cove's edge has moved the waterline)
    keep[i] = (g.cV > 2 || g.ice) && Math.abs(g.cE) < (far ? 2 : 0.01) && !G.coves.some((C) => (w.x - C.x) ** 2 + (w.z - C.z) ** 2 < (C.r + 60) ** 2) ? 1 : 0;
    if (pace && (i & 31) === 31 && pace.due()) { yield; pace.resume(); }
  }
  const s0 = keep.indexOf(0);
  if (s0 < 0) lines.push({ pts: xs, closed: true, fjord: 0 });
  else { let run = []; for (let k = 1; k <= n; k++) { const i = (s0 + k) % n; if (!keep[i] || apart(run, xs[i * 2], xs[i * 2 + 1])) { flush(run, { fjord: 0 }); run = []; } if (keep[i]) run.push(xs[i * 2], xs[i * 2 + 1]); } flush(run, { fjord: 0 }); }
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
  // the coves' own waterlines, by bisection out from their water
  const wet = (x, z) => G.geo(x, z, g).cE < 0;
  for (const C of G.coves) {
    let run = []; const n = Math.ceil((TAU * C.r * 1.3) / ds), st = Math.max(6, ds * 0.4), d0 = far ? -G.geo(C.x, C.z, g).cE : 0, end = () => { flush(run, { fjord: 0, cove: C.beach + 0.01 }); run = []; };
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * TAU, dx = Math.sin(a), dz = Math.cos(a); let lo = 0, hi = -1;
      if (far) hi = d0 > 0 ? stride(C.x, C.z, dx, dz, C.r * 1.8, d0) : -1;
      else for (let t = st; t <= C.r * 1.8; t += st) { if (!wet(C.x + dx * t, C.z + dz * t)) { hi = t; break; } lo = t; }
      if (pace && (i & 7) === 7 && pace.due()) { yield; pace.resume(); }
      if (hi < 0) { end(); continue; }
      for (let k = 0; !far && k < 24; k++) { const m = (lo + hi) / 2; if (wet(C.x + dx * m, C.z + dz * m)) lo = m; else hi = m; }
      if (hi >= C.r + 60 || apart(run, C.x + dx * hi, C.z + dz * hi)) end();
      if (hi < C.r + 60) run.push(C.x + dx * hi, C.z + dz * hi);
    }
    end();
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
    if (Math.abs(q - M.q) > M.w + 0.09) continue;   // (they wander 0.08 at most)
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
export function iceSurface(x, z, a, q, hw, sd = 0, tone = true, o = {}) {
  // (tone: false leaves out the shade, which only the painter reads; o: written into and returned. Nothing is worked out that a zero would cancel.)
  const w1 = N(x * 0.0035 + sd, z * 0.0035 - 1.7), aq = Math.min(1, Math.abs(q));
  const snow = sm(350, 950, a + 140 * w1), open = sm(0, 30, a) * (1 - 0.8 * snow);
  let crev = 0, field = 0;
  if (open > 0) {
    const aa = a + 0.55 * hw * (1 - aq * aq) + 55 * w1;   // the arcs
    field = Math.max(sm(-0.12, 0.3, N(aa * 0.005 + 7.1, q * 1.1 + sd)), sm(320, 100, a));
    let lines = 0;
    if (field > 0) {
      const wp = N(x * 0.012, z * 0.012), near = sm(420, 120, a);
      lines = sm(0.84, 0.97, ridged(aa * 0.045 + 0.9 * wp, q * 0.9 + sd * 1.7));
      if (near > 0) lines = Math.max(lines, sm(0.86, 0.97, ridged(aa * 0.1 + 1.6 * wp + 5, q * 1.7 - sd)) * near);
    }
    const mk = sm(0.6, 0.95, aq), marg = mk > 0 ? mk * sm(0.85, 0.97, ridged((a - (1 - aq) * hw) * 0.05 + 0.5 * N(x * 0.02, z * 0.02), sd + 3 * q)) : 0;
    crev = Math.max(lines * field, marg);
  }
  o.crev = crev * open; o.field = field * open; o.snow = snow; o.tone = tone ? N(x * 0.012 + 3.3, z * 0.012 - sd) : 0;
  return o;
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
    for (let s = lo; s < hi; s += 10) { if (G.shelfK(s, side) > 0 || Math.abs(s - G.tS) < SHELF.len) continue; const g = G.gully(s, side); if (!best || g > best.g) best = { s, g }; }
    if (best && best.g > 0.5 && !out.some((q) => Math.abs(q.s - best.s) < 600)) out.push({ s: best.s, side, top: G.tops(best.s, side) * 0.82 });
  }
  return out;
}
function fallMesh(b, G, H, f) {
  const V3 = THREE.Vector3, k = G.kWall(f.s, f.side), cTop = (f.top / k) * 1.25, white = S.C('#f3f7f9'), blue = S.C('#c4d9e6'), tc = new THREE.Color();
  let prev = null, topY = 0;
  for (let c = cTop; c >= -1; c -= 3) {
    let s = f.s; for (let i = 0; i < 4; i++) s = f.s - G.crook(s, f.side, c);   // (down the gully's own bed, which wanders)
    const p = G.shore(s, f.side, c), y = (H(p.x, p.z) ?? 0) + (c < 2 ? 0.15 : 1.4), w = 1.6 + 2.6 * sm(cTop, 0, c);
    const a = G.shore(s - w, f.side, c), bb = G.shore(s + w, f.side, c), row = [new V3(a.x, y, a.z), new V3(bb.x, y, bb.z)];
    if (!prev) topY = y;
    else { const g = new THREE.BufferGeometry().setFromPoints([prev[0], row[0], prev[1], prev[1], row[0], row[1]]); b.add(g, null, (v) => tc.copy(white).lerp(blue, 0.5 + 0.5 * Math.sin(v.y * 0.7 + v.x * 0.3)), { double: true }); g.dispose(); }
    prev = row;
  }
  const foot = G.shore(f.s, f.side, -4);
  b.add(S.unitIco, S.mat(foot.x, 0.05, foot.z, 0, 0, 0, 7, 0.25, 7), S.C('#eef4f6'));   // the foam where it meets the fjord
  return { x: foot.x, z: foot.z, y: topY };
}

// ---- the near build ---------------------------------------------------------------------------------------------------------------
const TOR_COLS = ['#4d5359', '#5a6168', '#646a70', '#8e9384'];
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
  const strandy = (s, side) => G.walls.strand(s, side) > 3;   // the strand under the wall: the way along it stays clear of rocks
  const onStrand = (x, z) => { const f = P.frame(x, z), side = f.u >= 0 ? 1 : -1, c = Math.abs(f.u) - P.halfW(Math.max(0, f.s)); return c > 1.5 && c < 14 && strandy(f.s, side); };
  const slide = (s, side, c, k = 0.4) => G.walls.chute(s, side, c) > 0 && G.walls.o.p > k;   // where the avalanches run nothing tall stands
  // the walls' foot: an uneven apron of big fallen blocks, some awash, some standing in the water, in clusters with gaps between
  // (no cliff-face skin here: from out on the water a skin of level strata read as a grey stripe along the whole shore)
  let apron = 0;
  for (const L of fjordP) {
    const p = L.pts;
    for (let i = 0; i < p.length; i += 6) {
      const x = p[i], z = p[i + 1], dens = sm(-0.3, 0.5, N(x * 0.013 + 2.2, z * 0.013 - 0.7));
      if (rng() > dens * 0.7 || inTown(x, z, 30) || nearFront(x, z)) continue;
      const f = P.frame(x, z), side = f.u >= 0 ? 1 : -1; if (slide(f.s, side, 3)) continue;   // (a chute's cone has its own)
      const k = 1 + ((rng() * 2.4) | 0);
      for (let j = 0; j < k; j++) {
        const c = Math.min(-5 + Math.pow(rng(), 1.4) * 14, strandy(f.s, side) ? 0.5 : 99), q = G.shore(f.s + (rng() - 0.5) * 8, side, c), sz = 1.3 + Math.pow(rng(), 1.6) * 4.5;
        const key = rng() < 0.12 ? 'graniteA' : 'rockB';
        const y = wallRock(sc, H, key, q.x, q.z, sz, rng() * TAU, tc.copy(cols[(rng() * 4) | 0]).multiplyScalar(0.7 + rng() * 0.2).clone(), 0.3);
        if (y != null) { apron++; if (y + sz * 0.5 > -0.3 && sz > 1.2) obstacles.push({ x: q.x, z: q.z, r: sz * 0.9 }); }
      }
    }
    if (pace.due()) { yield; pace.resume(); }
  }
  yield 'apron';
  // Ravenhithe's beach and the coves': the only swash (the walls drop straight into deep water)
  const townLines = fjordL.map((L) => { const pts = []; for (let i = 0; i < L.pts.length; i += 2) if (inTown(L.pts[i], L.pts[i + 1], 120)) pts.push(L.pts[i], L.pts[i + 1]); return { pts: new Float32Array(pts), closed: false }; }).filter((L) => L.pts.length >= 8);
  const beaches = [];   // (the coves': only where the floor shelves, not under a bay's steep sides)
  for (const C of G.coves) if (C.beach > 0.3) for (const L of lines) {
    if (!L.cove) continue;
    let run = [];
    for (let i = 0; i < L.pts.length; i += 4) {   // (every other point: 6 m apart)
      const x = L.pts[i], z = L.pts[i + 1], dx = C.x - x, dz = C.z - z, l = Math.sqrt(dx * dx + dz * dz) || 1;
      if (l < C.r * 1.6 && (H(x + (dx / l) * 14, z + (dz / l) * 14) ?? -9) > -1.7) run.push(x, z);
      else { if (run.length >= 12) beaches.push({ pts: new Float32Array(run), closed: false }); run = []; }
      if ((i & 63) === 0 && pace.due()) { yield; pace.resume(); }
    }
    if (run.length >= 12) beaches.push({ pts: new Float32Array(run), closed: false });
    if (pace.due()) { yield; pace.resume(); }
  }
  const sw = yield* S.swashMesh(townLines, H, { pace }); if (sw) K.group.add(sw);
  const sw2 = yield* S.swashMesh(beaches, H, { pace, ds: 5 }); if (sw2) { sw2.name = 'isle-swash-coves'; K.group.add(sw2); }
  yield 'swash';
  // the landfall stack off the mouth's south-east headland: the cliff kit's faces on its sheer sides
  if (G.stack) {
    const st = G.stack, { lines: stl } = yield* S.traceLines(H, st, st.r * 1.6, 2, pace, 0.6);
    for (const piece of splitShores(null, stl.map((L) => ({ ...L, fjord: 0 })), 160)) {
      const faces = yield* cliffFaces([piece], H, { pace, bands: GNEISS.bands, foot: GNEISS.foot, lip: GNEISS.lip, minTop: 6, steep: 0.6, maxRun: 30, maxTop: st.top + 6, ds: 2.6, rows: 10, jag: 1.1, ledge: 0.6, minRun: 4, gap: 2, taper: 3, seed: 47 });
      if (faces) { faces.name = 'north-headland-stack-faces'; K.group.add(faces); }
      yield 'stack';
    }
    obstacles.push({ x: st.x, z: st.z, r: st.r * 0.85 }, { x: st.needle.x, z: st.needle.z, r: st.needle.r });
  }
  // talus along the walls' foot, weed and wrack on the few gentle stretches; fewer rocks on the long outer coast
  const shoreOpts = { pace, rng, H, obstacles, anchors: K.anchors, rockKit: ['rockA', 'rockB', 'graniteA'], rockCols: GN_COLS, rockSink: 0.3, wrack: 0.35, pools: 0, grass: 'tussock', grassH: 2, grassK: 0.2, seed: 31 };
  // (piece by piece: dressShore resamples its lines in one step)
  for (const piece of fjordP) { yield* S.dressShore(sc, [piece], { ...shoreOpts, rocks: 0.75, rockK: 0.09, rockBias: 0.3, rockSize: 1.4, skip: (x, z) => inTown(x, z, 10) || nearFront(x, z) || onStrand(x, z) }); yield 'shore'; }
  for (const piece of outerP) { yield* S.dressShore(sc, [piece], { ...shoreOpts, rocks: piece.cove ? 0.3 : 0.5, rockK: 0.05, rockBias: 0.1, rockSize: 1.3, wrack: piece.cove ? 0.03 : 0.08, grassK: piece.cove ? 0.008 : 0.04 }); yield 'shore'; }
  yield 'shore';
  // scree under every deep gully: a fan of fallen blocks at the wall's foot (only on the shape's own ground: the channel is seabed.js's)
  let scree = 0;
  for (const side of [-1, 1]) for (let s = 120; s < G.len - 100; s += 9) {
    const gs = G.gully(s, side);
    if (gs < 0.55 || gs < G.gully(s - 9, side) || gs < G.gully(s + 9, side) || G.shelfK(s, side) > 0) continue;
    for (let i = 0; i < 9; i++) {
      const c = Math.pow(rng(), 1.5) * 38, d = (rng() - 0.5) * (10 + c * 0.9), p = G.shore(s + d, side, c);
      const sz = 0.4 + Math.pow(rng(), 2) * (c < 10 ? 2.2 : 1.2), key = rng() < 0.6 ? 'rockC' : rng() < 0.5 ? 'rockA' : 'slab';
      if (H(p.x, p.z) == null || onStrand(p.x, p.z)) continue;
      if (sc.addOn(H, key, p.x, p.z, { ry: rng() * TAU, s: sz, sy: 0.6 + rng() * 0.4, c: tc.copy(cols[(rng() * 4) | 0]).multiplyScalar(0.9 + rng() * 0.2).clone(), sink: 0.3 }) != null) { scree++; if (sz > 1) obstacles.push({ x: p.x, z: p.z, r: sz }); }
    }
    if (pace.due()) { yield; pace.resume(); }
  }
  // the chutes' debris: blocks that rolled down the cones, the biggest furthest, so each cone ends in a shore of boulders; a few big ones perched higher up
  let debris = 0;
  for (const [k, C] of G.walls.chutes.entries()) {
    const cr = mulberry((I.seed || 1) * 271 + k * 101 + 5), n = Math.round(C.cone * 0.44 + 4);
    for (let i = 0; i < n; i++) {
      const foot = i < n * 0.55, c = foot ? -2.5 + cr() * 9 : 6 + Math.pow(cr(), 0.8) * (C.cA - 10), d = (cr() - 0.5) * 2 * C.w * (foot ? 0.72 : 0.6 * (1 - 0.6 * c / C.cA)), p = G.shore(C.s + d + C.lean * c, C.side, c);
      const h = H(p.x, p.z), big = i % 9 === 3; if (h == null) continue;
      const sz = big ? 2.4 + cr() * 2 : foot ? 0.7 + Math.pow(cr(), 1.6) * 2 : 0.5 + Math.pow(cr(), 2) * 1.4; tc.copy(cols[(cr() * 4) | 0]).multiplyScalar(foot ? 0.76 + cr() * 0.2 : 0.95 + cr() * 0.2);
      if (big) { if (wallRock(sc, H, 'rockB', p.x, p.z, sz, cr() * TAU, tc.clone(), 0.28) == null) continue; }
      else K.builder.add(cr() < 0.75 ? S.unitIco : S.unitBox, S.mat(p.x, h + sz * 0.12, p.z, cr() * TAU, cr() * TAU, cr() * TAU, sz * (1.1 + cr() * 0.5), sz * (0.8 + cr() * 0.4), sz * (0.9 + cr() * 0.4)), tc.clone());   // (into the merged props: no draw of its own)
      debris++; if (sz > 0.9) obstacles.push({ x: p.x, z: p.z, r: sz * 0.8 });
    }
    if (pace.due()) { yield; pace.resume(); }
  }
  yield 'scree';
  // outcrops on the walls: big blocks of the rock kit, sunk into the slope, whose facets break up the far tiles' long triangles
  let outcrops = 0;
  for (let i = 0; i < 520 && outcrops < 250; i++) {
    if ((i & 7) === 7 && pace.due()) { yield; pace.resume(); }   // (at the top of the loop: a place that is turned down has cost as much as one that is not)
    const side = rng() < 0.5 ? -1 : 1, s = mix(0, G.len + 300, rng()), T = G.tops(s, side), c = 35 + rng() * (T / G.kWall(s, side)) * 1.1, p = G.shore(s, side, c);
    if (inTown(p.x, p.z, 40)) continue;
    G.geo(p.x, p.z, g); if ((g.ice && g.cV < 30) || g.cE < 20) continue;
    const sz = 2.5 + Math.pow(rng(), 1.7) * 7, key = rng() < 0.2 ? 'graniteA' : rng() < 0.7 ? 'rockB' : 'slab';
    if (wallRock(sc, H, key, p.x, p.z, sz, Math.atan2(P.d.x, P.d.z) + (rng() - 0.5) * 0.8, tc.copy(cols[(rng() * 4) | 0]).multiplyScalar(0.85 + rng() * 0.2).clone()) != null) outcrops++;
  }
  yield 'outcrops';
  // the plateau's rock piles: split blocks and slabs on the tors (the record's places, a sequence of its own: nothing planted on the shore moves them)
  let piled = 0;
  for (const [ti, T] of G.outer.tors.entries()) {
    const tr = mulberry((I.seed || 1) * 613 + ti * 97 + 11), n = T.blocks ?? 7;
    for (let i = 0, k = 0; k < n && i < n * 90; i++) {
      const a = tr() * TAU, d = Math.pow(tr(), 0.8) * T.r * 0.85, big = k < n * 0.25, x = T.x + Math.sin(a) * d * (big ? 0.5 : 1), z = T.z + Math.cos(a) * d * (big ? 0.5 : 1), key = tr() < 0.55 ? 'graniteA' : tr() < 0.5 ? 'slab' : 'rockB', sz = big ? 2.4 + tr() * 2.2 : 0.7 + tr() * tr() * 2.2;
      if ((i & 7) === 7 && pace.due()) { yield; pace.resume(); }
      if (G.outer.tor(x, z) < 0.3) continue;
      if (sc.addOn(H, key, x, z, { ry: tr() * TAU, s: sz, sy: 0.6 + tr() * 0.4, c: tc.set(TOR_COLS[(tr() * TOR_COLS.length) | 0]).multiplyScalar(0.92 + tr() * 0.2).clone(), sink: 0.3 }) == null) continue;
      k++; piled++; if (sz > 0.8) obstacles.push({ x, z, r: sz * 0.9 });
    }
    if (pace.due()) { yield; pace.resume(); }
  }
  yield 'tors';
  // birch and pine on the lower slopes and the benches, thicker toward the milder mouth; tussock and fern higher up
  let trees = 0;
  for (let i = 0; i < 6000 && trees < 215; i++) {
    if ((i & 31) === 31 && pace.due()) { yield; pace.resume(); }
    const side = rng() < 0.5 ? -1 : 1, s = mix(G.len - 400, -200, Math.sqrt(rng())), c = 6 + rng() * 300, p = G.shore(s, side, c), h = H(p.x, p.z);
    if (h == null || h < 2.5 || h > 260 || inTown(p.x, p.z, 8) || slide(s, side, c) || onStrand(p.x, p.z)) continue;
    if (S.slopeAt(H, p.x, p.z, 1.5) > 0.85) continue;
    const pine = rng() < 0.74 + 0.16 * sm(60, 200, h);   // (the birches are flora.js's)
    if (sc.addOn(H, pine ? 'pine' : 'windtree', p.x, p.z, { ry: rng() * TAU, s: (pine ? 0.8 : 0.65) + rng() * 0.4, c: tc.setRGB(0.85 + rng() * 0.2, 0.9 + rng() * 0.15, 0.85 + rng() * 0.15).clone() }) != null) { trees++; obstacles.push({ x: p.x, z: p.z, r: 0.5 }); }
  }
  let cover = 0;
  for (let i = 0; i < 2400 && cover < 170; i++) {
    if ((i & 31) === 31 && pace.due()) { yield; pace.resume(); }
    const side = rng() < 0.5 ? -1 : 1, s = mix(0, G.len, rng()), c = 4 + rng() * 420, p = G.shore(s, side, c), h = H(p.x, p.z);
    if (h == null || h < 1.5 || h > 380 || inTown(p.x, p.z, 0)) continue;
    if (S.slopeAt(H, p.x, p.z, 1.5) > 0.9) continue;
    if (sc.addOn(H, rng() < 0.7 ? 'tussock' : 'fern', p.x, p.z, { ry: rng() * TAU, s: 0.7 + rng() * 0.6 }) != null) cover++;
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
  K.stats = { apron, scree, debris, outcrops, trees, cover, piled };
  const mid = P.at(G.tS, 0);
  K.landmarks.push({ name: 'The Ice Wall', x: P.head.x, y: G.front, z: P.head.z }, { name: I.name || 'The fjord', x: mid.x, y: 0, z: mid.z });
  yield 'anchors';
  const run = (x, z, k) => { const f = P.frame(x, z); return f.s > 0 && f.s < G.len && slide(f.s, f.u >= 0 ? 1 : -1, Math.abs(f.u) - P.halfW(f.s), k); };
  K.floraClear = (x, z, r) => inTown(x, z, 12 + r) || (r > 0 && run(x, z, r > 0.5 ? 0.4 : 0.8)) || (r > 0.5 && onStrand(x, z)) || STORY.cairns.some((c) => Math.hypot(c.x - x, c.z - z) < 7 + r) || DISCS.some((d) => d.site?.land && Math.hypot(d.site.x - x, d.site.z - z) < 4 + r)
    || (r > 0 && (H(x, z) > 300 ? r < 0.55 && S.slopeAt(H, x, z, r / 0.6) * r > 0.066 : shp.bent(x, z) > 0.8));   // flora.js: Ravenhithe, the cairns and a disc on the ground stay clear, the chutes' runs of anything tall and the middle of them of all; and nothing is planted (r > 0) on a cliff's lip, nor the tops' flat lichen where the ground falls away under it (it would hang or be swallowed)
  yield* bakeProps(K.builder, K.pace);
  return yield* S.finishIsland(K, null);
}

/**
 * The merged props' arrays made ready in slices (finishIsland turns them into the mesh in one step, which was the build's longest: 30 ms and more): positions,
 * colours and the flat face normals of what is in builder b so far, number for number what the kit's own geometry() gives (computeVertexNormals on single
 * triangles). Anything a finishing hook adds after this is put on the end. (regions/coral/islands/ringatoll.js does the same for Ringwater.)
 */
export function* bakeProps(b, pace) {
  if (b.lf.length) return;   // (leaf cards carry normals of their own: the kit's way)
  const n0 = b.pos.length, A = [0, 1, 2].map(() => new Float32Array(n0));
  const run = ([P, C, M], i0, i1) => {
    const p = b.pos, c = b.col;
    for (let i = i0; i < i1; i += 9) {
      for (let k = i; k < i + 9; k++) { P[k] = p[k]; C[k] = c[k]; }
      const ax = P[i + 6] - P[i + 3], ay = P[i + 7] - P[i + 4], az = P[i + 8] - P[i + 5], bx = P[i] - P[i + 3], by = P[i + 1] - P[i + 4], bz = P[i + 2] - P[i + 5];
      const x = Math.fround(ay * bz - az * by), y = Math.fround(az * bx - ax * bz), z = Math.fround(ax * by - ay * bx), l = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
      for (let k = i; k < i + 9; k += 3) { M[k] = x * l; M[k + 1] = y * l; M[k + 2] = z * l; }
    }
  };
  for (let i = 0; i < n0; i += 18000) { run(A, i, Math.min(n0, i + 18000)); if (pace.due()) { yield 'props'; pace.resume(); } }
  b.geometry = function (sway) {
    if (sway || this.lf.length || this.pos.length < n0) return Object.getPrototypeOf(this).geometry.call(this, sway);
    let B = A; const n = this.pos.length; if (n > n0) { B = A.map((a) => { const t = new Float32Array(n); t.set(a); return t; }); run(B, n0, n); }
    const g = new THREE.BufferGeometry(); ['position', 'color', 'normal'].forEach((k, j) => g.setAttribute(k, new THREE.BufferAttribute(B[j], 3))); return g;
  };
}

// ---- the far model ----------------------------------------------------------------------------------------------------------------
/** Far version: the surf on the outer coast, the Ice Wall and the seracs (coarse), groves of birch and pine on the lower slopes. Built
 *  from the plan alone (no contour), its coast lines in long strides (coastLines): about 2 ms of them once warm. The streamed tiles draw the land and its snow. */
export function buildFar(I, ctx) { return S.runToEnd(farOnly(I)); }
function* farOnly(I) {
  const shp = shape(I), H = shp.height, G = shp.plan;
  const lines = yield* coastLines(G, 40), outer = lines.filter((L) => !L.fjord);
  const ice = iceWallMesh(G, H, { ds: 9, fine: false, rows: [0, 0.12, 0.4, 0.7, 0.9, 1], under: 1, cap: 2, seracs: 24, blocks: 6, brash: 0, seed: I.seed || 7 }); ice.name = 'far-ice-wall'; ice.castShadow = false;
  const fur = S.farFur(I, shp, { kind: 'wind', count: 320, minH: 2.5, maxH: 220, slope: 0.75, colors: ['#2c4632', '#55704a'], rim: 0.8, lines: lines.filter((L) => L.fjord) });
  const town = townFar(I, H);   // Ravenhithe's far model (task 2.4)
  // the landfall stack as a cheap column (a coarse far tile would round it into a hill)
  let stack = null;
  if (G.stack) {
    const st = G.stack, b = new S.Builder(5), R = st.r * 0.82, nd = st.needle;
    b.add(new THREE.CylinderGeometry(R * 0.7, R, st.top + 2, 9, 3), S.mat(st.x, st.top / 2 - 1, st.z), (v) => (v.y > st.top - 4 ? S.C(GNEISS.lip) : v.y > 3 ? S.C(GNEISS.bands[1]) : S.C(GNEISS.foot)));
    b.add(new THREE.CylinderGeometry(nd.r * 0.55, nd.r, nd.top, 6, 1), S.mat(nd.x, nd.top / 2 - 0.5, nd.z), (v) => (v.y > 3 ? S.C(GNEISS.bands[0]) : S.C(GNEISS.foot)));
    stack = new THREE.Mesh(b.geometry(), S.mats().solid); stack.name = 'far-headland-stack'; stack.updateMatrix(); stack.matrixAutoUpdate = false;
  }
  return yield* S.farIsland(I, shp, { lines: outer, surfDs: 40, fur: false, extra: [ice, fur, town, stack].filter(Boolean) });
}
