// Emberpeak: a tall volcanic cone (about 150 m) with a steaming crater, lava-flow ridges down its flanks, jungle on the
// lower slopes, black-sand beaches in two coves, a lava-rock coast elsewhere with sea arches, a steaming vent by the
// shore, and a steep drop to deep water all round.
import * as THREE from 'three';
import { TAU, N, fbm, sm, mix, angDiff, ridged, ringNoise, profile, edgeBlend, waterline, segDist, mulberry } from './common.js';
import * as S from '../shore.js';
import { makeGroundPainter } from '../ground-paint.js';
import { emberShape, emberBuild, nearestTrail, TRAIL_W, LAKE } from '../islands-extra/emberpeak.js';   // Phase 4 (agent T): trail, crater lake, hot springs
import { streamShape, streamsBuild, rockPools } from '../streams.js';     // Phase 8 (landforms): Fern fall and Shingle run
import { landPaint } from '../farmland.js';
import { addFarLand, farStands } from '../farmland-far.js';
import { LAND as WORKED } from '../islands-extra/land-emberpeak.js';   // the terraced gardens, the cane ground and the paths
import { KEEP, LANDFORMS, keepWeight, openLand, worn, lobes, makeChannel, bench, strata, settleRocks, dropOverCuts } from './landform.js';

// Phase 8 land rework: every landform number in one table. The cone, the trail, the crater lake and the hot springs are
// worked out from the island's ground before these are added (emberpeak.js), so they stand where they did.
export const LAND = {
  // wave-cut lava platforms on the rock coast, away from the two black-sand coves, the arches and Black Step
  benches: [{ th: 2.38, w: 0.12 }, { th: -2.15, w: 0.12 }, { th: 0.3, w: 0.1 }],
  pools: [{ th: 2.38, n: 6 }, { th: -2.15, n: 5 }, { th: 0.3, n: 4 }],
  // flows in the sea cliffs and gully walls: dark basalt, red-brown oxidised tops of flows, grey ash beds
  strata: { bands: ['#2f2b2b', '#3a3433', '#5a3a30', '#2c2828', '#4a4442', '#3d3737', '#6a5a50'], spacing: 1.9, tilt: [-1.2, 0.8], face: [0.74, 0.48], minH: 1.2, k: 0.65 },
  // Phase 9 (isles): the coast is no longer a near-circle. Lava deltas (+: low, rough platforms where flows ran into the sea) and
  // bays bitten into the cone (-), on bearings clear of the coves, arches, caves, the vent and every kept place
  // (and off the two bearings discoveries.js marches out along to site the lava tube, 1.95, and the temple terrace, 2.75)
  lobes: [{ th: -2.92, w: 0.12, dr: 48 }, { th: 1.06, w: 0.1, dr: 46 }, { th: 1.3, w: 0.035, dr: -26 }, { th: -2.2, w: 0.04, dr: -26 },
    { th: 2.38, w: 0.035, dr: -20 }, { th: -2.62, w: 0.03, dr: -16 },
    { th: 0.18, w: 0.045, dr: 17 }, { th: -0.38, w: 0.05, dr: 13 }],   // two low lava benches break the even arc of the old slide's delta (they only add rock, seaward of the shore path)
  // gullies of different lengths cut down the flanks (dry ravines; [bearing, distance from the centre] from the top down), so the
  // flanks are not ribbed evenly like spokes
  gullies: [
    { pts: [[-3.06, 95], [-2.98, 140], [-3.04, 190], [-2.95, 240], [-2.95, 300]], w: [1.2, 4.5], wall: [0.5, 0.75], inc: [1.5, 9], grade: 0.02, rough: 1.4, maxReach: 40 },
    { pts: [[1.02, 120], [1.08, 165], [1.0, 215], [0.96, 265], [0.95, 310]], w: [1.2, 4], wall: [0.5, 0.7], inc: [1.2, 7], grade: 0.02, rough: 1.4, maxReach: 36 },
  ],
};

// The story written on the flanks (colour, and a gentle relief where nothing else stands). [bearing, distance] from the top down;
// w: half-width at the top and the toe (m); age 0 (black, bare) .. 1 (weathered and lichened); up: m the tongue stands over the ash.
// No two sides match: young lava down the north and the south-east, ash blown over the west, the wet green creeping up the east.
export const FLANKS = {
  flows: [
    { pts: [[3.02, 47], [2.96, 86], [3.04, 128], [2.95, 166], [2.99, 212]], w: [6, 17], age: 0, up: 2.4 },                      // north: the last one, stopped in the trees
    { pts: [[-2.62, 48], [-2.86, 84], [-2.8, 130], [-2.88, 190], [-2.84, 250], [-2.92, 330]], w: [9, 25], age: 0.62, up: 1.6 },    // north: the one that built the delta
    { pts: [[1.14, 47], [1.06, 84], [1.13, 126], [1.03, 170], [1.12, 215], [1.06, 325]], w: [7, 23], age: 0.12, up: 2.2 },        // east-south-east: to the other delta
    { pts: [[0.92, 48], [0.8, 92], [0.84, 140], [0.74, 176]], w: [8, 15], age: 0.75, up: 1.5 },                                  // beside it, older and shorter
    { pts: [[2.2, 48], [2.05, 82], [2.2, 118], [2.12, 150]], w: [6, 13], age: 0.45, up: 1.6 },                                   // north-east, above the beach
    { pts: [[-1.5, 46], [-1.62, 86], [-1.5, 128], [-1.63, 172], [-1.58, 206]], w: [7, 20], age: 0.05, up: 2.4 },                  // west: dark on the pale ash
    { pts: [[-1.5, 128], [-1.34, 158], [-1.36, 184]], w: [9, 12], age: 0.05, up: 2 },                                            // and its short branch
    { pts: [[-1.95, 48], [-2.02, 92], [-1.93, 136]], w: [10, 17], age: 0.9, up: 1.2 },
    { pts: [[2.5, 60], [2.56, 112], [2.48, 168]], w: [10, 22], age: 1, up: 1 },
  ],
  // landslips: the head, the way it went, half-widths: a raw bite in the slope and a fan of earth below it
  slips: [
    { th: [2.7, 2.62], d0: 122, d1: 176, w: [6, 14] }, { th: [-1.76, -1.84], d0: 148, d1: 200, w: [6, 15] }, { th: [0.9, 0.97], d0: 150, d1: 200, w: [5, 13] },
  ],
  // how far the old ribs stand out on each side (the rest is filled with ash)
  ribs: { low: 0.12, high: 1.25, fill: 0.8 },
  // the Ravine steps (trails.js) look for the deepest gully on the east side and climb to it: ground left as it was along their way, and
  // on that whole side the relief only fills, never deepens
  still: [[-2482, 1529], [-2485, 1547], [-2502, 1546], [-2521, 1551], [-2528, 1562], [-2541, 1561], [-2552, 1558], [-2560, 1562], [-2535, 1585], [-2555, 1592], [-2570, 1598]],
};
const polarPts = (I, l) => l.map(([th, d]) => [I.x + Math.sin(th) * d, I.z + Math.cos(th) * d]);
const _fl = { flow: 0, age: 0, edge: 0, slip: 0, head: 0, up: 0, fill: 0 }, _q = [0, 0];
/** What lies on the flank at (x, z): the topmost lava tongue (cover 0..1, its age, its levee), a landslip, the relief of both. */
function makeFlanks(I) {
  const box = (P, m) => [Math.min(...P.map((p) => p[0])) - m, Math.min(...P.map((p) => p[1])) - m, Math.max(...P.map((p) => p[0])) + m, Math.max(...P.map((p) => p[1])) + m];
  const F = FLANKS.flows.map((f) => { const P = polarPts(I, f.pts); return { ...f, P, box: box(P, Math.max(...f.w) * 1.7 + 4), n: P.length - 1 }; }).sort((a, b) => b.age - a.age);   // the young ones lie on the old
  const L = FLANKS.slips.map((s) => { const P = polarPts(I, [[s.th[0], s.d0], [s.th[1], s.d1]]); return { ...s, P, box: box(P, s.w[1] * 1.6 + 6) }; });
  return (x, z) => {
    const o = _fl; o.flow = o.edge = o.slip = o.head = o.up = o.fill = 0; o.age = 1; let wob = 9;
    for (const f of F) {
      const b = f.box; if (x < b[0] || x > b[2] || z < b[1] || z > b[3]) continue;
      if (wob === 9) wob = 0.3 * N(x * 0.055 + 9, z * 0.055 - 4) + 0.16 * N(x * 0.15, z * 0.15 + 7);
      let d = 1e9, t = 0; for (let i = 0; i < f.n; i++) { const e = segDist(x, z, f.P[i][0], f.P[i][1], f.P[i + 1][0], f.P[i + 1][1], _q); if (e < d) { d = e; t = (i + _q[1]) / f.n; } }
      const w = mix(f.w[0], f.w[1], Math.pow(t, 0.8)) * (1 + 1.5 * wob), q = d / w, k = sm(1.04, 0.86, q); if (k <= 0) continue;
      o.flow = Math.max(o.flow, k); o.age = mix(o.age, f.age, k); o.edge = mix(o.edge, sm(0.55, 0.82, q) * sm(1.05, 0.95, q), k);
      const rise = sm(1.12, 0.72, q); o.up = Math.max(o.up, f.up * rise * (0.8 + 0.35 * sm(0.4, 0.8, q))); o.fill = Math.max(o.fill, rise);
    }
    for (const s of L) {
      const b = s.box; if (x < b[0] || x > b[2] || z < b[1] || z > b[3]) continue;
      const d = segDist(x, z, s.P[0][0], s.P[0][1], s.P[1][0], s.P[1][1], _q), t = _q[1], w = mix(s.w[0], s.w[1], t) * (1 + 0.8 * N(x * 0.07, z * 0.07 + 3) + 0.3 * N(x * 0.21 + 5, z * 0.21)), k = sm(1.15, 0.6, d / Math.max(1, w)) * (1 - 0.75 * sm(0.5, 1, t));   // the toe thins out among the trees
      if (k > 0) { o.slip = Math.max(o.slip, k); o.head = Math.max(o.head, k * sm(0.34, 0.1, t)); o.up += k * (t < 0.45 ? -2.6 * sm(0.45, 0.12, t) : 2.2 * sm(0.45, 0.75, t)); }
    }
    return o;
  };
}

const sea = profile([[0, -0.8], [5, -4], [22, -16], [70, -42], [180, -85], [330, -130]]);
const PEAK = 152, CRATER = 46;

function plan(I) {
  const thH = Math.atan2(-I.x, -I.z);
  const coves = [{ th: thH - 0.15, w: 0.26, d: 55 }, { th: thH + 2.55, w: 0.2, d: 42 }];
  const coast = (c, s, th) => {
    let R = 258 + 34 * N(c * 1.1 + 3, s * 1.1 - 6) + 12 * N(c * 3.3 + 1, s * 3.3 + 2);
    for (const v of coves) { const a = angDiff(th, v.th); R -= v.d * Math.exp(-(a * a) / (2 * v.w * v.w)); }
    return R;
  };
  const arches = [thH + 0.9, thH - 1.4].map((th) => ({ th }));
  // the cone is not whole: a flank collapsed on the far side (a horseshoe scar open to the sea, its debris a low lava delta),
  // and a parasitic cone grew on the eastern shoulder
  const collapse = { th: thH - 2.3, w: 0.72, delta: 60 };
  const vent = { th: thH + 1.75, d: 180, h: 40, r: 78 };
  vent.x = I.x + Math.sin(vent.th) * vent.d; vent.z = I.z + Math.cos(vent.th) * vent.d;
  const coast2 = (c, s, th) => { const a = angDiff(th, collapse.th); return coast(c, s, th) + collapse.delta * Math.exp(-(a * a) / (2 * 0.36 * 0.36)); };
  return { thH, coves, coast: coast2, arches, collapse, vent };
}

export function shape(I) {
  const P = plan(I), R = I.r * 1.6, _g = {}, flank = makeFlanks(I);
  function geo(x, z) {
    const u = x - I.x, v = z - I.z, d = Math.hypot(u, v) + 1e-6, th = Math.atan2(u, v);
    let beach = 0; for (const c of P.coves) { const a = angDiff(th, c.th); beach = Math.max(beach, Math.exp(-(a * a) / (2 * (c.w * 0.8) ** 2))); }
    _g.d = d; _g.th = th; _g.cr = P.coast(v / d, u / d, th); _g.beach = sm(0.3, 0.8, beach); _g.c = v / d; _g.s = u / d; return _g;
  }
  function cone(x, z, g) { // the volcano itself: a cone from the summit, broken lower down (the summit and crater stay round:
    // islands-extra/emberpeak.js sets its crater lake and trail on them)
    const d = g.d, out = sm(60, 130, d), cr0 = coastBase(g);   // the cone ignores the delta
    const lop = 1 + 0.16 * ringNoise(g.th, 1.1, 7) * out + 0.07 * ringNoise(g.th, 2.7, 3) * out;  // lopsided shoulders
    const f = Math.max(0, 1 - d / (cr0 * 1.08 * lop));
    let h = PEAK * Math.pow(f, 1.45);
    h -= 30 * sm(CRATER + 4, CRATER - 22, d);                         // crater bowl
    h += 7 * Math.exp(-(((d - CRATER) / 9) ** 2));                     // rim lip
    const rib = ridged(g.c * 3.2 + d * 0.004, g.s * 3.2 - d * 0.004);  // lava-flow ridges and gullies down the flanks
    const rib2 = ridged(g.c * 7.5 + 11 + d * 0.006, g.s * 7.5 - 4);      // finer gullies, deepening downhill
    h += ((rib * 18 - 7) * sm(CRATER, 110, d) + (rib2 * 9 - 4) * sm(80, 170, d)) * sm(cr0, cr0 * 0.55, d);
    h += 3 * fbm(x * 0.02, z * 0.02, 2) * sm(20, 120, d);
    // the collapse scar: steep side walls and headwall, a hummocky floor falling to the delta
    const C = P.collapse, a = Math.abs(angDiff(g.th, C.th));
    if (a < C.w * 1.6 && d > 55) {
      const wid = C.w * (0.75 + 0.25 * sm(90, 220, d));                  // the horseshoe widens downhill
      const k = sm(wid * 1.15, wid * 0.8, a) * sm(60, 84, d);
      const floor = 44 * Math.pow(Math.max(0, 1 - (d - 85) / (g.cr - 70)), 1.3) + 1.5 + 4 * fbm(x * 0.03 + 5, z * 0.03, 2) * sm(0, 30, a * 200);
      h = mix(h, Math.min(h, floor), k);
    }
    // the parasitic cone, with a small breached crater
    const V = P.vent, e = Math.hypot(x - V.x, z - V.z);
    if (e < V.r) { const q = 1 - e / V.r; h += V.h * q * q * (3 - 2 * q) - 11 * sm(14, 4, e) * (1 - 0.6 * sm(0.3, 0.9, N(Math.atan2(x - V.x, z - V.z), 0.5))); }
    return h;
  }
  const coastBase = (g) => P.coast(g.c, g.s, g.th) - P.collapse.delta * Math.exp(-(angDiff(g.th, P.collapse.th) ** 2) / (2 * 0.36 * 0.36));
  function height(x, z) {
    const dx = x - I.x, dz = z - I.z; if (dx * dx + dz * dz > R * R) return null;
    const g = geo(x, z), s = g.d - g.cr;
    let h;
    if (s < 0) {
      const t = -s, eh = 5 + 3.5 * N(g.c * 2.4 + 7, g.s * 2.4 - 1), edge = mix(Math.max(0.6, eh) * Math.pow(sm(0, 5, t), 0.7) + 0.04 * t + 1.2 * N(x * 0.08, z * 0.08) * sm(2, 6, t), 0.05 * t, Math.max(g.beach, sm(2.2, 0.8, eh) * 0.8));
      h = edge + cone(x, z, g) * sm(0, 40, t);
    } else {   // the floor meets the land at 0 (no lip at the waterline): gently in the black-sand coves, quickly under the lava rock
      h = mix(sea(s), mix(-0.4, -2.2, sm(0, 30, s)) + sea(Math.max(0, s - 25)), g.beach * sm(60, 0, s)) + 0.8 * N(x * 0.05, z * 0.05) * sm(4, 20, s);
      h = waterline(h, s, mix(4, 12, g.beach), mix(0.12, 0.07, g.beach));
    }
    return edgeBlend(h, g.d, I.r, -110);
  }
  const paint = makeGroundPainter({ sand: '#47423f', sandHi: '#57514c', wet: '#2b2928', shallow: '#4a4643', reef: '#5a5550', deep: '#3e4446',
    grass: '#4f8f45', grassDark: '#2f6a3a', grassLight: '#7ab05a', rock: '#4c4645', rockDark: '#3a3434', soil: '#4a4038', dry: '#3f7a3a', wrack: '#2a2624',
    beach: 14, beachMax: 2.6, rockSlope: 0.72 });
  const scree = S.C('#5e544e'), basalt = S.C('#34302f'), ash = S.C('#857a72'), scoria = S.C('#8c5a48'), crater = S.C('#4a3d38'), sulphur = S.C('#d8c25a'), tc = new THREE.Color();
  // the ages of lava, black to lichened; the ash as it fell (pale pumice, tan, cinder); oxidised cinder, raw earth, the first green
  const lavas = ['#2b2829', '#3b3433', '#55493f', '#6c6857'].map((c) => S.C(c)), levee = S.C('#6f6259'), pumice = S.C('#a99d8c'), tan = S.C('#ab957a'), cinder = S.C('#625a58'),
    rust = S.C('#9c4f35'), earth = S.C('#8d7258'), earthDark = S.C('#5a463a'), pioneer = S.C('#7f9450'), moss = S.C('#55753c'), fc = new THREE.Color();
  function color(x, z, h, ny, out) {
    paint(x, z, h, ny, out);
    const g0 = geo(x, z), ca = Math.abs(angDiff(g0.th, P.collapse.th));
    // the collapse scar: raw scree on the floor, dark basalt (in columns) on its walls and headwall
    const scar = ca < P.collapse.w * 1.2 && g0.d > 60 && h > 2 ? sm(P.collapse.w * 1.2, P.collapse.w * 0.7, ca) * sm(60, 90, g0.d) * sm(2, 10, h) : 0;
    if (scar > 0) out.lerp(scree, scar * (0.55 + 0.3 * N(x * 0.05, z * 0.05)));
    // the walls stand on the scar's rim, so the basalt reaches a little wider than the scree, on steep ground only
    const wall = ca < P.collapse.w * 1.45 && g0.d > 60 && h > 2 && ny < 0.82 ? sm(P.collapse.w * 1.45, P.collapse.w * 1.05, ca) * sm(60, 90, g0.d) * sm(2, 10, h) * sm(0.82, 0.6, ny) : 0;
    if (g0.beach > 0.25 && h > 0.15 && h < 2.6) {   // black sand: the tide leaves pale ash and pumice in broken lines along it
      const u = N(x * 0.05 + 2, z * 0.05), k = N(x * 0.16, z * 0.16 + 5), a = h - 0.55 - 0.22 * u, b = h - 1.25 - 0.4 * u;
      out.lerp(pumice, g0.beach * Math.max(sm(0.16, 0.04, Math.abs(a)) * sm(-0.3, 0.3, k) * 0.5, sm(0.26, 0.06, Math.abs(b)) * sm(0.1, -0.4, k) * 0.38));
    }
    if (h > 14) {
      // above the jungle: ash, and the lava that ran over it. The treeline wanders: higher up the gullies and on gentle ground, lower on
      // ridges and steep ground, with large patches (no contour), high on the wet east side and low in the lee
      const rib = ridged(g0.c * 3.2 + g0.d * 0.004, g0.s * 3.2 - g0.d * 0.004), rib2 = ridged(g0.c * 7.5 + 11 + g0.d * 0.006, g0.s * 7.5 - 4), east = g0.s;
      const n = N(x * 0.012 + 3, z * 0.012) + 0.5 * N(x * 0.05 - 2, z * 0.05 + 5), n2 = N(x * 0.021 - 7, z * 0.021 + 2), n3 = N(x * 0.11 + 4, z * 0.11);
      const line = 54 + 18 * n + 9 * east - 22 * (rib - 0.4) - 10 * (rib2 - 0.45) - 30 * (0.8 - ny), clear = 1 - Math.max(scar, wall);
      const up = sm(line - 8, line + 12, h) * clear, f = flank(x, z);
      if (up > 0) {
        // the ash: pale pumice drifted on the lee side and in the hollows, tan where it has weathered, dark cinder on the ribs
        tc.copy(ash).lerp(tan, sm(-0.15, 0.6, n2 + 0.3 * east) * 0.75).lerp(pumice, sm(0, 0.65, 0.08 - east * 0.62 - n2 * 0.6 + 0.35 * (0.5 - rib2)) * 0.85).lerp(cinder, sm(0.6, 0.92, rib2 + 0.12 * n3) * sm(-0.15, 0.4, n2 - 0.5 * n) * 0.6);
        // cinders burnt red round the top, in tongues that hang down one side and hardly show on another
        const top = h + 24 * n + 16 * N(g0.c * 2.6 + 5, g0.s * 2.6) + 7 * n3; tc.lerp(scoria, sm(98, 128, top)).lerp(rust, sm(112, 142, top + 14 * n2) * 0.8);
        out.lerp(tc, up);
        // the first plants: moss and fern up the damp gullies, thinning with height, none on the driest side
        const wet = sm(0.5, 0.12, Math.min(rib, rib2 + 0.12)) * sm(118 + 14 * east, 64, h + 10 * n) * sm(0.45, 0.7, ny) * (0.55 + 0.35 * east);
        if (wet > 0.02) out.lerp(tc.copy(pioneer).lerp(moss, sm(-0.3, 0.4, n3)), up * Math.min(0.8, wet * (0.8 + 0.5 * n3)));
      }
      if (f.flow > 0) {   // lava: bare above the trees; in the forest the young flows still show as gaps, the old ones are grown over
        const a = f.age * 3, i = Math.min(2, a | 0); fc.copy(lavas[i]).lerp(lavas[i + 1], a - i).multiplyScalar(1 + 0.16 * n3).lerp(levee, f.edge * (0.45 - 0.25 * f.age)).lerp(scoria, 0.45 * sm(104, 138, h + 14 * n));
        const show = mix(sm(26, 40, h + 8 * n3) * mix(0.8, 0, sm(0.1, 0.5, f.age)), mix(0.95, 0.62, f.age), up);
        out.lerp(fc, f.flow * show * clear);
      }
      if (f.slip > 0) out.lerp(fc.copy(earth).lerp(earthDark, Math.max(f.head * 0.8, sm(-0.2, 0.6, n3) * 0.5)), f.slip * (0.75 + 0.3 * n3) * clear);
      if (g0.d < CRATER) out.lerp(crater, sm(CRATER, CRATER - 10, g0.d)).lerp(sulphur, sm(0.55, 0.8, N(x * 0.12, z * 0.12)) * 0.5 * sm(CRATER - 6, CRATER - 20, g0.d));
      else if (g0.d < 88) out.lerp(sulphur, sm(0.3, 0.75, N(x * 0.06 + 20, z * 0.06) + 0.35 * n3) * 0.6 * sm(88, 58, g0.d));   // sulphur stains where the rim breathes
    }
    if (wall > 0) { tc.copy(basalt).multiplyScalar(0.85 + 0.3 * Math.abs(N(x * 0.9 + z * 0.3, h * 0.08))); out.lerp(tc, wall); }
    return out;
  }
  const shp = streamShape(I, emberShape(I, { height, color, plan: P, geo })), worked = landPaint(WORKED);
  shp.flank = flank; if (!LANDFORMS.on) return shp;
  // Phase 8: the wave-cut platforms and the rock layers, faded out round the places other modules fixed on the ground
  const keep = KEEP.volcano, BENCH = bench(LAND.benches), STRATA = strata({ ...LAND.strata, bands: LAND.strata.bands.map((c) => S.C(c)), damp: S.C('#3b4a34') });
  const h1 = shp.height, c1 = shp.color;
  // Phase 9: the deltas, bays and gullies keep off the trail, the springs, the fumaroles and the bridge as well (emberpeak.js plans
  // them on the ground before any of this, and the ground under them must stay exactly as it was)
  const E = shp.ember, keep2 = [...keep];
  if (E) { for (const p of E.trail.pts) keep2.push({ x: p[0], z: p[1], r: 10 }); for (const q of [...E.pools, ...(E.fumaroles || []), E.bridge, E.start]) if (q) keep2.push({ x: q.x, z: q.z, r: 14 }); }
  for (const b of [1.95, 2.75]) for (let d = 60; d <= 560; d += 14) keep2.push({ x: I.x + Math.sin(b) * d, z: I.z + Math.cos(b) * d, r: 30 });   // discoveries.js marches
  const LB = LAND.lobes.map((L) => [Math.cos(L.th), Math.sin(L.th), Math.cos(Math.min(Math.PI, 3.5 * L.w))]);
  const LOBE = lobes(LAND.lobes), gullies = LAND.gullies.map((v) => makeChannel({ ...v, pts: v.pts.map(([th, d]) => [I.x + Math.sin(th) * d, I.z + Math.cos(th) * d]) }, (x, z) => h1(x, z) ?? -40));
  const GB = gullies.map((C) => C.box), inBox = (b, x, z) => x >= b[0] && x <= b[2] && z >= b[1] && z <= b[3];
  function shoreForms(x, z, h) {   // the deltas and bays: a new coast line cr + LOBE along this bearing, with the island's own sea floor beyond it
    const u = x - I.x, v = z - I.z, d = Math.hypot(u, v) + 1e-6; if (d < 200) return h;
    const c = v / d, sn = u / d; let near = false; for (const L of LB) if (c * L[0] + sn * L[1] > L[2]) { near = true; break; } if (!near) return h;
    const dr = LOBE(c, sn); if (Math.abs(dr) < 0.05) return h;
    const cr = P.coast(c, sn, Math.atan2(u, v)), s0 = d - (cr + dr); if (s0 > 160) return h;
    if (dr > 0) {   // a delta: rough lava a couple of metres over the sea, sloping off under water like the rest of the coast
      const top = 1.4 + 1.1 * N(x * 0.06 + 2, z * 0.06) + 0.6 * ridged(x * 0.15, z * 0.15) + 0.025 * Math.max(0, -s0);
      const g = s0 < 0 ? Math.min(top, 0.5 + 1.2 * -s0) : sea(s0) + 0.6 * N(x * 0.05, z * 0.05);
      return g > h ? mix(h, g, sm(0.05, 4, dr) * sm(160, 90, s0)) : h;
    }
    if (s0 > 0 && s0 < -dr + 40) return mix(h, Math.min(h, mix(-0.6, sea(s0 * 0.7), sm(0, 18, s0))), sm(0.05, 3, -dr));   // a bay: the sea comes in, cliffs stand round it
    return h;
  }
  // the relief of the flanks: the lava stands over the ash, the slips bite into it, and the ribs are filled in unevenly, so they differ in
  // length, depth and spacing. High ground only (the shore, the plots and the paths keep the ground they were laid out on), worked out
  // once per 4 m cell and read between the corners
  const keep3 = [...keep2, ...(E ? E.obsidian : []).map((o) => ({ x: o.x, z: o.z, r: 10 })), ...FLANKS.still.map(([x, z]) => ({ x, z, r: 16 }))].map((q) => ({ ...q, r: q.r + 6 })), RB = FLANKS.ribs;   // (6 m more: a cell of the relief may straddle the edge)
  for (const C of shp.streams || []) for (const p of C.P || []) keep3.push({ x: p[0], z: p[1], r: 18 });
  const open = openLand(I, WORKED, { pad: 8, fade: 12 });   // the shore path goes round the foot of the small cone
  const G4 = 4, GN = 132, gx0 = I.x - GN * G4 / 2, gz0 = I.z - GN * G4 / 2, relief = new Float32Array((GN + 1) * (GN + 1)).fill(NaN);
  const reliefAt = (i, j) => {
    const x = gx0 + i * G4, z = gz0 + j * G4, h = h1(x, z), d = Math.hypot(x - I.x, z - I.z), ve = Math.hypot(x - P.vent.x, z - P.vent.z), low = ve < 66; if (h == null || h < (low ? 5 : 28) || d < 67) return 0;
    const k = low ? sm(5, 18, h) : sm(28, 50, h); let kw = k * keepWeight(keep3, x, z) * (ve < 130 ? open(x, z) : 1); if (kw <= 0) return 0;
    const g = geo(x, z), c = g.c, s = g.s, th = g.th, cr = g.cr;
    kw *= sm(P.collapse.w * 1.15, P.collapse.w * 1.5, Math.abs(angDiff(th, P.collapse.th))); if (kw <= 0) return 0;
    const rib = (ridged(c * 3.2 + d * 0.004, s * 3.2 - d * 0.004) * 18 - 7) * sm(CRATER, 110, d) + (ridged(c * 7.5 + 11 + d * 0.006, s * 7.5 - 4) * 9 - 4) * sm(80, 170, d);
    const vg = ve > 18 && ve < 130 ? worn(x - P.vent.x, z - P.vent.z, ve, 26, 2.2) * sm(18, 40, ve) * sm(130, 95, ve) * Math.min(1, h / 26) : 0;   // the small cone is furrowed on its own account
    const f = flank(x, z), amp = mix(mix(RB.low, RB.high, sm(-0.45, 0.5, N(c * 1.9 + 21, s * 1.9 + d * 0.006))), 1 - RB.fill, f.fill), wet = Math.abs(angDiff(th, Math.PI / 2)) < 0.98 && h < 104;
    return kw * (rib * ((wet ? Math.min(1, amp) : amp) - 1) * sm(cr, cr * 0.55, d) + (wet ? Math.max(0, f.up) : f.up)
      - (wet ? 0 : (1 - 0.7 * f.flow) * worn(x - I.x, z - I.z, d, 24, 8.1) * 9 * sm(75, 140, d) * (1 - sm(110, 85, ve))) - 14 * vg - 8 * sm(20, 42, ve) * sm(74, 52, ve) * Math.min(1, h / 40));   // rain gullies in the ash, down to the trees; the lava tongues turn them aside
  };
  const corner = (i, j) => { const k = i + j * (GN + 1), v = relief[k]; if (v === v) return v; relief[k] = reliefAt(i, j); return relief[k]; };   // (read back: the stored number is the rounded one, and every caller must get the same)
  const relieved = (x, z) => {
    const u = (x - gx0) / G4, v = (z - gz0) / G4; if (!(u >= 0 && v >= 0 && u < GN && v < GN)) return 0;
    const i = u | 0, j = v | 0, k = i + j * (GN + 1), a = u - i, b = v - j; let p = relief[k], q = relief[k + 1], r = relief[k + GN + 1], t = relief[k + GN + 2];
    if (p !== p) p = corner(i, j); if (q !== q) q = corner(i + 1, j); if (r !== r) r = corner(i, j + 1); if (t !== t) t = corner(i + 1, j + 1);   // (not worked out yet)
    const e = p + (q - p) * a; return e + (r + (t - r) * a - e) * b;
  };
  return Object.assign(Object.create(shp), shp, {
    height(x, z) {
      const h = h1(x, z); if (h == null || !Number.isFinite(h)) return h;
      let v = shoreForms(x, z, h);
      for (let i = 0; i < gullies.length; i++) if (inBox(GB[i], x, z)) v = gullies[i].carve(x, z, v);
      if (v !== h) { const k = keepWeight(keep2, x, z) * sm(80, 105, Math.hypot(x - P.vent.x, z - P.vent.z)); v = k >= 1 ? v : mix(h, v, k); }   // (the kept places only cost a lookup where something changed)
      if (h > 27 || (h > 4 && (x - P.vent.x) ** 2 + (z - P.vent.z) ** 2 < 5100)) v += relieved(x, z);   // (already nothing in the kept places)
      if (v > -3.2 && v < 3.6) { const k = keepWeight(keep, x, z); if (k > 0) v = mix(v, BENCH(x, z, v, Math.atan2(x - I.x, z - I.z)), k); }
      return v;
    },
    color(x, z, h, ny, out) { worked(x, z, h, ny, c1(x, z, h, ny, out)); return h > 1.2 && ny < 0.74 ? STRATA(x, z, h, ny, out, (1 - geo(x, z).beach) * keepWeight(keep, x, z)) : out; },
    gullies, flank,
  });
}

function* arch(b, rng, x, z, th, H) { // a lava-rock sea arch standing in the shallows, parallel to the coast
  const tx = Math.cos(th), tz = -Math.sin(th), span = 11, rise = 8, col = S.C('#3f3a3a'), colL = S.C('#5d5552'), tc = new THREE.Color();
  for (let i = 0; i <= 12; i++) {
    if (i % 3 === 2) yield; const f = i / 12, a = f * Math.PI, px = x + tx * (f - 0.5) * span * 1.3, pz = z + tz * (f - 0.5) * span * 1.3, y = Math.sin(a) * rise - 2;
    const r = 2.0 + 0.9 * (1 - Math.sin(a)) + rng() * 0.4;
    const geo = S.blobGeo(1, 0.3, i * 2.1 + x * 0.01);
    b.add(geo, S.mat(px, y, pz, rng(), rng() * TAU, rng(), r, r * 0.9, r), (v) => tc.copy(col).lerp(colL, (v.y + 2) / (rise + 4)), { jitter: 0.12 });
    geo.dispose();
  }
  return [{ x: x - tx * span * 0.65, z: z - tz * span * 0.65, r: 3 }, { x: x + tx * span * 0.65, z: z + tz * span * 0.65, r: 3 }];
}
/** Ferns off the bare rock: on a steep face their flat fronds lie cut into the stone, and what shows of them is a few bright scribbles. A fern stays
 *  where the ground under all of it is gentle and painted green. */
function* rockFerns(K) {
  if (K.I.id !== 'volcano') return;
  const l = K.sc.items.get('fern'); if (!l) return; const { H, shape } = K, keep = [], c = new THREE.Color(), e = 1.3;
  for (let i = 0; i < l.length; i += 13) {
    const x = l[i], z = l[i + 2], h = H(x, z), gx = (H(x + e, z) - H(x - e, z)) / (2 * e), gz = (H(x, z + e) - H(x, z - e)) / (2 * e), sl = Math.hypot(gx, gz);
    let ok = sl < 0.62; if (ok) { shape.color(x, z, h, 1 / Math.hypot(1, sl), c); ok = c.g > c.r * 0.98 && Math.abs(H(x + e, z) + H(x - e, z) - 2 * h) + Math.abs(H(x, z + e) + H(x, z - e) - 2 * h) < 1.1; }
    if (ok) for (let k = 0; k < 13; k++) keep.push(l[i + k]);
    if (!(i % 208) && K.pace.due()) { yield 'ferns'; K.pace.resume(); }
  }
  K.sc.items.set('fern', keep);
}

export function* build(I, ctx) {
  const shp = shape(I), H = shp.height, P = shp.plan;
  const K = yield* S.beginIsland(I, shp, ctx, { extent: 330, cell: 2.5 });
  const { sc, rng, obstacles } = K;
  // sea arches off the lava coast
  for (const a of P.arches) {
    const c = Math.cos(a.th), s = Math.sin(a.th), R = P.coast(c, s, a.th) + 12, x = I.x + s * R, z = I.z + c * R;
    obstacles.push(...yield* arch(K.builder, rng, x, z, a.th, H));
    K.landmarks.push({ name: 'Lava arch', x, y: 6, z });
  }
  yield 'arches';
  const cl = (yield* S.traceLines(H, I, 330, 2.5, K.pace, 0.8)).lines;
  const brink = S.C('#544a40');   // (green comes to the brink as bare earth: one green point on the edge was a flat green tile)
  const cliffs = yield* S.cliffMesh(cl, H, { pace: K.pace, minTop: 3.5, maxTop: 11, maxRun: 12, ds: 2.8, rows: 6, jag: 1.4, tuck: 0.5, ground: (x, z, h, ny, out) => { shp.color(x, z, h, ny, out); return out.g > out.r ? out.lerp(brink, 0.8) : out; }, seed: 3, bands: ['#454040', '#5e5651', '#363232', '#6b4c3f', '#4a4442', '#7a6d62', '#3d3838'], lip: '#4a7440', foot: '#262324',
    skip: (x, z) => shp.geo(x, z).beach > 0.3 });
  if (cliffs) K.group.add(cliffs);
  yield 'cliffs';
  const sw = yield* S.swashMesh(K.lines, H, { pace: K.pace }); if (sw) K.group.add(sw);
  yield* S.dressShore(sc, K.lines, { rng, H, obstacles, anchors: K.anchors, rocks: 1.2, rockBias: 0.4, rockSize: 1.2, wrack: 0.5, pools: 0.8, coconuts: true,
    rockCols: ['#3d3838', '#4a4444', '#332f2f', '#585150'], shellCols: ['#f0e6da', '#e8c9b0'], grass: 'fern', grassH: 2.2, grassK: 0.5, seed: 9 });
  for (const k of ['seaweed', 'coconut']) sc.items.delete(k);   // one or two tangles and nuts cost a set each: the drift lines and the logs mark the tide here
  yield 'shore';
  // the foot of the sea cliffs: blocks fallen from them, heaped where the old lava ends and standing in the wash; logs thrown up on the black sand
  { const r = mulberry(I.seed * 577 + 3), keep = KEEP.volcano, ways = (WORKED.paths || []).flatMap((p) => p.pts.slice(1).map((b, i) => [...p.pts[i], ...b])), offWay = (x, z, m) => ways.every((w) => segDist(x, z, w[0], w[1], w[2], w[3], [0, 0]) > m);
    const cols = ['#4d4745', '#5b534f', '#3b3635', '#6a5146', '#6e665f'].map((c) => S.C(c)), at = (th, h0) => { for (let d = 400; d > 180; d -= 0.5) { const x = I.x + Math.sin(th) * d, z = I.z + Math.cos(th) * d; if (H(x, z) > h0) return { x, z }; } return null; };
    for (let k = 0; k < 26; k++) {
      if (K.pace.due()) { yield; K.pace.resume(); }
      const th = k / 26 * TAU + (r() - 0.5) * 0.2, c = at(th, -0.5); if (!c || shp.geo(c.x, c.z).beach > 0.15 || keepWeight(keep, c.x, c.z) < 0.6) continue;
      for (let i = 0, n = 2 + ((r() * 3) | 0); i < n; i++) {
        const s = i ? 0.5 + r() * 0.9 : 1.3 + r() * 1.1, a = r() * TAU, d = i ? 1.5 + r() * 3 : 0, x = c.x + Math.sin(a) * d, z = c.z + Math.cos(a) * d, h = H(x, z); if (h < -1.6 || h > 1.8 || !offWay(x, z, s + 2)) continue;
        sc.addOn(H, ['rockA', 'rockB', 'rockC'][(r() * 3) | 0], x, z, { ry: r() * TAU, s, sx: 1 + r() * 0.4, sy: 0.75 + r() * 0.4, c: cols[(r() * 5) | 0], sink: 0.3 }); if (s > 0.6) obstacles.push({ x, z, r: s });
      }
    }
    const V = (x, y, z) => new THREE.Vector3(x, y, z), pale = S.C('#b9ab96'), bark = S.C('#8d7d69'), tc = new THREE.Color();
    P.coves.forEach((cv, q) => { for (let k = 0; k < 6; k++) {
      const th = cv.th + (k / 5 - 0.5) * cv.w * 1.5 + (r() - 0.5) * 0.05, c = at(th, 0.75 + r() * 0.7); if (!c || !offWay(c.x, c.z, 2.6) || (q === 0 && Math.hypot(c.x - shp.ember?.start.x, c.z - shp.ember?.start.z) < 7)) continue;
      const L = 1.2 + r() * 1.3, a = th + Math.PI / 2 + (r() - 0.5) * 0.9, R = 0.11 + r() * 0.09, sx = Math.sin(a), sz = Math.cos(a), on = (f, up) => { const x = c.x + sx * L * f, z = c.z + sz * L * f; return V(x, H(x, z) + up, z); };
      const wood = (v) => tc.copy(bark).lerp(pale, 0.5 + 0.5 * Math.sin(v.x * 3 + v.z * 2.3));
      K.builder.add(S.tubeGeo([on(-1, R * 0.7), on(-0.3, R * 0.8), on(0.4, R * 0.8), on(1, R * 0.5)], [R * 1.25, R, R * 0.8, R * 0.4], 6, true), null, wood);
      const f = on(0.35, R); K.builder.add(S.tubeGeo([f, V(f.x + sz * 0.5 + sx * 0.3, f.y + 0.3, f.z - sx * 0.5 + sz * 0.3)], [R * 0.45, R * 0.15], 4, true), null, wood);
    } }); }
  yield 'sea foot';
  // jungle on the lower slopes: palms near the coves, dense shrubs and ferns, then thinning scrub and dead trees
  const box = { x0: I.x - 300, x1: I.x + 300, z0: I.z - 300, z1: I.z + 300 }, palms = [], trees = [];
  // Phase 9: the forest in stands with open scrub between (a patchy field, thickest down the gullies), not an even scatter
  const jungle = (x, z) => 0.3 + 0.7 * sm(-0.25, 0.35, N(x * 0.016 + 3, z * 0.016 - 8) + 0.3 * N(x * 0.05, z * 0.05));
  yield* S.scatterLand(sc, rng, box, 520, 14000, H, (x, z, h) => {
    if (h < 1.6 || h > 55) return null; const sl = S.slopeAt(H, x, z); if (sl > 0.75) return null;
    const g = shp.geo(x, z), r = rng(), f = shp.flank(x, z); if (h > 26 && (f.slip > 0.4 || (f.flow > 0.4 && f.age < 0.3))) return null;   // nothing has rooted on the young lava or the raw slips
    if (h < 14 && (g.beach > 0.2 || r < 0.3)) { if (palms.some((p) => Math.abs(p.x - x) < 4 && Math.abs(p.z - z) < 4)) return null; palms.push({ x, z, y: h, s: 1 }); obstacles.push({ x, z, r: 0.45 }); return { key: 'palm' + ((rng() * 3) | 0), ry: rng() * TAU, s: 0.85 + rng() * 0.4, dy: -0.1 }; }
    trees.push({ x, z, y: h, s: 1.2 }); obstacles.push({ x, z, r: 0.9 });
    return { key: 'shrubA', ry: rng() * TAU, s: 1.6 + rng() * 1.4 };
  }, undefined, { bias: jungle });
  yield 'trees';
  yield* S.scatterLand(sc, rng, box, 1300, 16000, H, (x, z, h) => {
    if (h < 2 || h > 60 || S.slopeAt(H, x, z) > 0.8) return null; { const f = shp.flank(x, z); if (h > 26 && f.flow > 0.5 && f.age < 0.3) return null; }
    const r = rng(); return { key: r < 0.45 ? 'fern' : r < 0.75 ? 'shrubB' : r < 0.9 ? 'grass' : 'flowers', ry: rng() * TAU, s: 0.8 + rng() * 0.8 };
  }, undefined, { bias: jungle });
  yield* S.scatterLand(sc, rng, box, 90, 6000, H, (x, z, h) => (h < 55 || h > 110 || S.slopeAt(H, x, z) > 0.9 ? null : { key: rng() < 0.6 ? 'deadtree' : 'tussock', ry: rng() * TAU, s: 0.8 + rng() * 0.5 }));
  yield* S.scatterLand(sc, rng, box, 220, 8000, H, (x, z, h) => {
    if (h < 20) return null; const s = 0.6 + Math.pow(rng(), 2) * 2.6; if (h < 70 && s > 0.9) obstacles.push({ x, z, r: s * 0.9 });
    return { key: ['rockA', 'rockB', 'rockC'][(rng() * 3) | 0], ry: rng() * TAU, s, sy: 0.6 + rng() * 0.5, dy: -s * 0.3, c: S.C(rng() < 0.5 ? '#4a4444' : '#6a5048') };
  }, undefined, { clump: 0.85, clumpR: 8 });   // Phase 9: blocks fallen in heaps, not sprinkled
  // the ways and the gardens of the worked land (farmland.js clears the plants off them; the colliders of the shrubs and stones go here)
  { const ways = (WORKED.paths || []).flatMap((p) => p.pts.slice(1).map((b, i) => [...p.pts[i], ...b])), gates = (WORKED.fields || []).flatMap((f) => (f.gates || []).map((g) => { const a = f.pts[g.e], b = f.pts[(g.e + 1) % f.pts.length]; return [mix(a[0], b[0], g.t), mix(a[1], b[1], g.t)]; })),
      near = (o) => ways.some((w) => segDist(o.x, o.z, w[0], w[1], w[2], w[3], [0, 0]) < o.r + 1.4) || gates.some((g) => Math.hypot(o.x - g[0], o.z - g[1]) < o.r + 4), gone = new Set();
    for (let i = obstacles.length - 1; i >= 0; i--) { if (K.pace.due()) { yield; K.pace.resume(); } if (obstacles[i].r > 0.5 && near(obstacles[i])) { gone.add(obstacles[i].x + ',' + obstacles[i].z); obstacles.splice(i, 1); } }
    for (const [, l] of sc.items) { if (K.pace.due()) { yield; K.pace.resume(); } let n = 0; for (let i = 0; i < l.length; i += 13) { if (gone.has(l[i] + ',' + l[i + 2])) continue; if (n !== i) for (let k = 0; k < 13; k++) l[n + k] = l[i + k]; n += 13; } l.length = n; } }
  yield 'scrub';
  // steam: the crater and a vent beside the second cove
  const crater = S.plume(I.x + 8, PEAK - 22, I.z - 6, { count: 46, rise: 60, spread: 26, size: 28, life: 14, opacity: 0.5, windX: 0.5, windZ: 0.25 });
  const c2 = P.coves[1], vR = P.coast(Math.cos(c2.th + 0.22), Math.sin(c2.th + 0.22), c2.th + 0.22) - 6;
  const vx = I.x + Math.sin(c2.th + 0.22) * vR, vz = I.z + Math.cos(c2.th + 0.22) * vR, vy = H(vx, vz);
  const vent = S.plume(vx, vy + 0.2, vz, { count: 26, rise: 12, spread: 4, size: 5, life: 5, opacity: 0.55 });
  for (let i = 0; i < 9; i++) { const a = rng() * TAU, d = 1 + rng() * 2.5; sc.add('rockB', vx + Math.sin(a) * d, H(vx + Math.sin(a) * d, vz + Math.cos(a) * d) - 0.2, vz + Math.cos(a) * d, { s: 0.4 + rng() * 0.5, ry: rng() * 6, c: S.C(i % 3 ? '#4a4444' : '#c9b04a') }); }
  obstacles.push({ x: vx, z: vz, r: 1.6 });
  K.group.add(crater.obj, vent.obj);
  K.updaters.push((dt, t) => { crater.update(dt, t); vent.update(dt, t); });
  K.disposers.push(() => { crater.dispose(); vent.dispose(); });
  K.landmarks.push({ name: 'Emberpeak crater', x: I.x, y: PEAK, z: I.z }, { name: 'Steam vent', x: vx, y: vy, z: vz },
    ...P.coves.map((c, i) => { const R = P.coast(Math.cos(c.th), Math.sin(c.th), c.th); return { name: i ? 'Black sand cove' : 'Ember beach', x: I.x + Math.sin(c.th) * R, y: 0.5, z: I.z + Math.cos(c.th) * R }; }));
  K.anchors.vent = { x: vx, y: vy, z: vz };
  yield* emberBuild(K);   // islands-extra/emberpeak.js
  // flora.js: off the trail and the lake shore, off the young lava and the raw earth of the slips, and no forest on the scree under the headwall; below it the
  // forest closes in patches (this also bounds the big leaf trees drawn in full from the rim)
  const flank = shp.flank, bare = (x, z) => { if (H(x, z) < 26) return false; const f = flank(x, z); return (f.flow > 0.5 && f.age < 0.3) || f.slip > 0.45; };
  const rimPlants = (x, z) => H(x, z) > 100;
  if (K.shape.ember) K.floraClear = (x, z, r) => { const d = Math.hypot(x - I.x, z - I.z); return nearestTrail(K.shape.ember, x, z).d < TRAIL_W + 1.3 + r || d < LAKE.r + 4 + r || (d < 118 && !rimPlants(x, z)) || (r > 0 && d < 172 && !rimPlants(x, z) && N(x * 0.035 + 2, z * 0.035) < 0.1 + 0.5 * sm(150, 118, d)) || bare(x, z); };
  yield* streamsBuild(K);  // streams.js
  yield* rockPools(K, LAND.pools);
  yield* settleRocks(K);          // islands/landform.js: no rock left buried in the reworked ground
  yield* dropOverCuts(K);          // islands/landform.js: nothing left standing in the air over a cliff-dive pool or a carve
  S.onFinishIsland(rockFerns);   // (added here, so it runs after the plants of flora.js)
  return yield* S.finishIsland(K, null);
}

/** Far version: surf and a steam plume over the crater (the tiles draw the cone). */
export function buildFar(I, ctx) {
  const shp = shape(I), { lines } = S.runToEnd(S.traceLines(shp.height, I, 330, 10));
  const grp = addFarLand(S.runToEnd(S.farIsland(I, shp, { lines, surfDs: 16, fur: false, extra: [farStands(I, shp.height)] })), I, shp.height, WORKED);   // farmland-far.js: the far trees stand where the near ones do
  const steam = S.plume(I.x + 8, PEAK - 20, I.z - 6, { count: 18, rise: 60, spread: 26, size: 34, life: 14, opacity: 0.45 });
  grp.add(steam.obj);
  grp.userData.update = (dt, t) => steam.update(dt, t);   // optional: animate if the world calls it
  return grp;
}
