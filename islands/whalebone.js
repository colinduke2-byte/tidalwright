// Whalebone: a remote, windswept island. A long pale beach with dunes faces home (north-west); behind it rolling moorland
// of tussock, heather and gorse with wind-bent and dead trees; dark basalt bluffs drop to deep water on the far side.
// On the beach lies the island's namesake, the bleached skeleton of a giant whale (about 26 m), ribs arching high
// enough to walk under. An old jetty with a broken end stands a little along the beach.
import * as THREE from 'three';
import { TAU, N, fbm, sm, mix, clamp, ridged, profile, edgeBlend, mulberry, resample, angDiff } from './common.js';
import * as S from '../shore.js';
import { makeGroundPainter } from '../ground-paint.js';
import { KEEP, LANDFORMS, keepWeight, openLand, worn, lobes, makeChannel, bench, strata, settleRocks, dropOverCuts } from './landform.js';   // Phase 8 land rework (landforms)
import { landPaint, inLand } from '../farmland.js';
import { LIVE, FOOTPATHS, distToTrail, soupSteps, drawNear, resample as wayPoints } from '../trails.js';
import { twinMaterial } from '../shared.js';
import { shadowOnly } from '../lod.js';
import { cliffFaces } from '../cliff-kit.js';
import { addFarLand, farStands } from '../farmland-far.js';
import { LAND as WORKED } from '../islands-extra/land-whalebone.js';
import { streamShape, streamsBuild, rockPools } from '../streams.js';                   // Spring cut and the rock pools

// Phase 8 land rework: every landform number in one table. Bearings in radians (0 = +z, pi/2 = +x); the beach side (round
// plan().thB) is left as it was, so the skeleton, the jetty and the dunes stand where they did.
export const LAND = {
  // the coast: two coves where the dry valleys reach the sea, a small headland between the south cove and Long Face
  // (the west point and the Lee berth behind it, outposts.js, stay as they were)
  // Phase 9 (isles): the east cove bitten deeper (-48, was -34) between two basalt points, and a point between the south cove and Long
  // Face, so each cove reads as a cove between headlands (the west side, where the Lee berth is searched for, and the beach are as they were)
  lobes: [{ th: 1.95, w: 0.075, dr: -48 }, { th: -0.2, w: 0.07, dr: -30 }, { th: 0.42, w: 0.06, dr: 16, sharp: 0.6 },
    { th: 1.64, w: 0.05, dr: 30, sharp: 0.6 }, { th: 2.3, w: 0.06, dr: 34, sharp: 0.4 }, { th: 0.08, w: 0.04, dr: 18, sharp: 0.5 }],
  // Head start on phase 5 (land and layout): the beach side was one long arc, so from above the island still read as a round blob and from
  // home as one low swell. Two basalt points now hold the north beach between them, the Try point west of the jetty (th -2.2) and the
  // Wake point at the east end (2.45), each with a knoll on it; between them (0.6 rad either side of thB) the coast is as it was.
  // rock: 0..1 how much of the point is bluff instead of beach; knoll: [m in from the old shore, m high, m across]. Offshore they fade out
  // between 60 and 200 m from the old shore, so the shelf, the wrecks and the Cleft lie at the depths they had.
  points: [
    { th: -2.205, w: 0.061, dr: 54, sharp: 0.2, rock: 1, knoll: [18, 11, 34] },
    { th: 2.46, w: 0.057, dr: 50, sharp: 0.3, rock: 1, knoll: [16, 11, 36] },
  ],
  // dry valleys (combes) from the moor down to the coves: [bearing, distance from the centre]
  valleys: [
    { pts: [[1.72, 95], [1.82, 150], [1.9, 210], [1.94, 262], [1.95, 300], [1.95, 330]], w: [1.2, 3.5], wall: [0.36, 0.5], inc: [0.8, 5], grade: 0.01, rough: 0.8 },
    { pts: [[-0.05, 90], [-0.12, 150], [-0.17, 205], [-0.2, 255], [-0.2, 290], [-0.2, 320]], w: [1.2, 3.2], wall: [0.3, 0.5], inc: [0.6, 4.5], grade: 0.01, rough: 0.8 },
    { pts: [[0.95, 60], [0.82, 110], [0.7, 160], [0.62, 200]], w: [1, 2], wall: [0.25, 0.3], inc: [0.4, 2.5], grade: 0.01, rough: 0.6, maxReach: 30 },
  ],
  // wave-cut rock platforms under the bluffs (rock pools stand on them)
  benches: [{ th: 0.3, w: 0.13 }, { th: -0.42, w: 0.1 }],
  pools: [{ th: 0.3, n: 6 }, { th: -0.42, n: 5 }],
  // basalt flows in the bluffs: dark lava, a red-brown baked soil between flows, grey weathered tops
  strata: { bands: ['#3c3936', '#4a4540', '#6e4a3a', '#3f3b38', '#55504a'], spacing: 2.6, tilt: [0.6, -0.4], face: [0.78, 0.5], minH: 1.5, k: 0.7 },
};

// The rock and the wet of the moor (the stones pass): hand-placed on the ground as it is, nothing here changes a height. World metres.
export const ROCK = {
  // where the moor steps: lines along the steep middle of each scarp, top and bottom found from the ground; columns stand in them
  scarps: [
    [[731, 5734], [738, 5748], [742, 5755], [748, 5770], [752, 5776], [757, 5783], [763, 5791]],                                                     // the west wall of the gap the rise goes through
    [[803, 5770], [808, 5777], [815, 5792], [818, 5799], [824, 5813], [825, 5822]],                                                                  // and its east wall
    [[907, 5593], [899, 5608], [900, 5620], [907, 5626], [918, 5637], [938, 5637], [954, 5635], [966, 5644], [975, 5658], [988, 5668], [1001, 5678], [1001, 5689]],   // round the east cove
    [[847, 5489], [855, 5476], [865, 5464], [873, 5450], [883, 5437], [897, 5429]], [[880, 5506], [891, 5496], [902, 5483], [913, 5473], [918, 5459]],   // the Wake point
    [[446, 5489], [460, 5494], [474, 5501], [484, 5515], [492, 5525]], [[428, 5524], [437, 5535], [447, 5547], [461, 5554], [468, 5557]],              // the Try point
    [[422, 5679], [426, 5686], [435, 5688]], [[429, 5708], [434, 5722], [435, 5735]], [[688, 5847], [688, 5842], [690, 5834]], [[825, 5690], [832, 5688], [840, 5687]],
  ],
  // bare rock on the tops of the rises: [x, z, how big, bearing of the joints]
  tors: [[712, 5774, 1.3, 0.4], [874, 5775, 1.35, -0.3], [592, 5762, 1.1, 0.9], [846, 5738, 1, 0.2], [694, 5812, 0.9, 0.5], [962, 5920, 1.1, 1.2], [884, 5838, 0.9, -0.2], [741, 5964, 0.9, 0.7],
    [806, 5606, 0.8, 0.1], [566, 5528, 0.9, 1.0], [600, 5842, 0.8, 0.3], [926, 5912, 0.7, 0.6], [566, 5916, 0.9, 1.1], [640, 5664, 0.7, 0.2]],
  // stone runs: blocks fallen from a scarp or a tor and drawn down hill by wet winters: [x, z] from the top down, half width at the foot, how many
  runs: [{ pts: [[755, 5757], [759, 5768], [766, 5781]], w: 5, n: 34 }, { pts: [[806, 5789], [798, 5794], [793, 5803]], w: 6, n: 34 }, { pts: [[722, 5790], [716, 5808], [705, 5828]], w: 6, n: 30 },
    { pts: [[884, 5786], [894, 5802], [906, 5816]], w: 7, n: 30 }, { pts: [[598, 5776], [612, 5790], [628, 5801]], w: 6, n: 30 }, { pts: [[906, 5608], [914, 5614], [920, 5620]], w: 6, n: 22 }, { pts: [[652, 5944], [649, 5953], [642, 5960]], w: 5, n: 22 }],
  // wet ground where a hollow holds the rain: [x, z, radius]; the second has open water in it
  flushes: [[632, 5806, 13], [785, 5899, 11], [776, 5735, 9], [932, 5881, 11], [668, 5893, 9], [517, 5611, 9]], pool: { x: 785, z: 5899, r: 3 },
  // the landing under the bluffs: [x, z, radius of the sand] (the south cove has none: its valley ends in a step of five metres over deep water); and thickets in the lee of a rise: [x, z, radius, how many]
  coves: [[924, 5594, 40]],
  lees: [[728, 5806, 8, 4], [874, 5812, 8, 4], [604, 5792, 7, 4], [842, 5764, 6, 3], [686, 5866, 6, 3], [934, 5866, 7, 4], [752, 5868, 6, 3]],
};
/** Where the wind goes (the trees lean this way): off the sea on the beach side and across the moor. */
const DOWNWIND = [0.35, 0.94];

const seaBeach = profile([[0, 0], [25, -1.6], [80, -5], [200, -13], [420, -32]]);
const seaRock = profile([[0, 0], [5, -3.5], [30, -13], [120, -28], [300, -42]]);

function plan(I) {
  const thB = Math.atan2(-I.x, -I.z);                    // bearing from the island to home (the beach faces it)
  return { thB, sB: Math.sin(thB), cB: Math.cos(thB) };
}

export function shape(I) {
  const R = I.r * 1.6, P = plan(I), LOBE = lobes(LANDFORMS.on ? LAND.lobes : []), keep = KEEP.whalebone;
  const PTS = LANDFORMS.on ? LAND.points : [], POINT = lobes(PTS), ROCKY = lobes(PTS.filter((p) => p.rock).map((p) => ({ th: p.th, w: p.w * 1.2, dr: p.rock })));   // the two points of the north beach
  // the coast: a headland on the bluff side (high cliffs to its tip) and a rock-sided bay beside it
  const thHd = P.thB + Math.PI + 0.75, thBay = P.thB + Math.PI - 0.95;
  const bump = (c, s, th, w) => { const a = Math.atan2(s * Math.cos(th) - c * Math.sin(th), c * Math.cos(th) + s * Math.sin(th)); return Math.exp(-(a * a) / (2 * w * w)); };
  const coast0 = (c, s) => 300 + 38 * N(c * 1.3 + 4, s * 1.3 - 7) + 14 * N(c * 3.7 - 2, s * 3.7 + 5) + 30 * sm(0.4, 0.9, s * P.sB + c * P.cB)
    + 95 * bump(c, s, thHd, 0.11) - 70 * bump(c, s, thBay, 0.16) + LOBE(c, s);
  const coast = (c, s) => coast0(c, s) + POINT(c, s);
  const KNOLLS = PTS.filter((p) => p.knoll).map((p) => { const s = Math.sin(p.th), c = Math.cos(p.th), d = coast0(c, s) - p.knoll[0]; return { x: I.x + s * d, z: I.z + c * d, h: p.knoll[1], k: 1 / (p.knoll[2] * p.knoll[2]), r2: (p.knoll[2] * 2.4) ** 2 }; });
  function geo(x, z) {
    const dx = x - I.x, dz = z - I.z, d = Math.hypot(dx, dz) + 1e-6, cosA = (dx * P.sB + dz * P.cB) / d;
    const c = dz / d, s = dx / d, c0 = coast0(c, s), out = sm(200, 60, d - c0), rk = Math.min(1, 1.3 * ROCKY(c, s)) * out;   // out: 1 on land and near it, 0 on the shelf
    return { d, c, s, shore: c0 + POINT(c, s) * out, sand: sm(0.3, 0.72, cosA), beach: sm(0.3, 0.72, cosA) * (1 - rk), bluff: Math.max(sm(0.05, -0.55, cosA), rk) };
  }
  // the whale's back: a spine of low hills along the island behind the beach, in humps like vertebrae
  const ax = P.cB, az = -P.sB, off = -70;   // along the spine; it runs parallel to the beach, set back from the centre
  const moor = (x, z) => {
    const dx = x - I.x, dz = z - I.z, along = dx * ax + dz * az, across = dx * P.sB + dz * P.cB - off - 45 * N(along * 0.004, 2.5);   // the spine wanders
    // humps of uneven height and spacing: the phase drifts, the height changes from one to the next, one side is longer
    const hump = 0.5 + 0.5 * Math.cos(along * 0.036 + 2.2 * N(along * 0.005, 1) + 0.6 * N(dx * 0.01, dz * 0.01));
    const spine = 27 * (0.75 + 0.4 * N(along * 0.007 + 3, 7)) * Math.exp(-((across / (95 + 25 * N(along * 0.006, 4))) ** 2)) * sm(330, 80, Math.abs(along + 40)) * (0.38 + 0.62 * hump);
    return 12 + 7 * fbm(x * 0.006 + 3, z * 0.006 - 2, 3) + 4 * ridged(x * 0.011 - 1, z * 0.011 + 4) + 1.2 * N(x * 0.05, z * 0.05) + spine;
  };
  function height0(x, z) {
    const dx = x - I.x, dz = z - I.z, d2 = dx * dx + dz * dz; if (d2 > R * R) return null;
    const G = geo(x, z), e = G.d - G.shore;
    let h;
    if (e < 0) {
      const t = -e; let m = moor(x, z);
      for (let i = 0; i < KNOLLS.length; i++) { const q = KNOLLS[i], ex = x - q.x, ez = z - q.z, e2 = ex * ex + ez * ez; if (e2 < q.r2) m += q.h * Math.exp(-e2 * q.k); }
      const hb = Math.min(t * 0.07, 1.6) + 3.6 * sm(22, 42, t) * (0.65 + 0.35 * N(x * 0.04, z * 0.04)) + 1.6 * Math.max(0, N(x * 0.07 + 2, z * 0.07)) * sm(28, 45, t);
      const beachH = mix(hb, m, sm(55, 150, t));
      const bluffH = m * Math.pow(sm(0, 9 + 4 * N(x * 0.03, z * 0.03), t), 0.5) + 2 * ridged(x * 0.08, z * 0.08) * sm(1, 4, t) * sm(14, 4, t);
      const sideH = m * sm(0, 40, t) + 1.5 * Math.max(0, N(x * 0.09, z * 0.09)) * sm(0, 4, t);
      h = mix(mix(sideH, bluffH, G.bluff), beachH, G.beach);
    } else {
      h = mix(seaRock(e), seaBeach(e), G.sand);   // sand: the seabed off the two points stays the beach's gentle shelf (and the Lee berth's search finds no new deep landing there)
      h += (1 - G.sand) * 3.2 * sm(0.5, 0.85, N(x * 0.05 + 7, z * 0.05)) * sm(70, 12, e);   // rocks off the bluffs
    }
    return edgeBlend(h, G.d, I.r);
  }
  // Phase 8: the dry valleys and the wave-cut platforms, faded out round the places other modules fixed on the ground
  const H0 = (x, z) => height0(x, z) ?? -40, polar = ([th, d]) => [I.x + Math.sin(th) * d, I.z + Math.cos(th) * d];
  const valleys = LAND.valleys.map((v) => makeChannel({ ...v, pts: v.pts.map(polar) }, H0)), BENCH = bench(LAND.benches);
  // The moor is old lava lying in flows: on open ground it climbs in low steps, a riser and a tread to each flow, and rain has cut gullies
  // through them. Clear of the station's land and of everything ROCK places by hand.
  const LEE = Array.from({ length: 12 }, (_, i) => { const th = -2.5 + i * 0.17; return polar([th, geo(I.x + Math.sin(th) * 200, I.z + Math.cos(th) * 200).shore]); });   // the lee shore, where outposts.js looks for the Lee berth
  const RISE = [[586, 5413], [608, 5433], [630, 5453], [648, 5477], [660, 5505], [669, 5533], [666, 5562], [665, 5591], [673, 5619], [686, 5646], [703, 5671], [721, 5694], [745, 5711], [756, 5739], [774, 5763],
    [789, 5789], [802, 5816], [815, 5843], [839, 5861], [866, 5873], [892, 5888], [911, 5911], [927, 5936], [944, 5952]];   // the way trails.js finds from shore to shore; the station's paths join it
  const at = (r) => ([x, z]) => ({ x, z, r }), open = LANDFORMS.on ? openLand(I, WORKED, { pad: 2, fade: 16, more: [...ROCK.scarps.flat().map(at(6)), ...ROCK.tors.map(at(5)), ...ROCK.runs.flatMap((q) => q.pts).map(at(6)), ...ROCK.flushes.map(([x, z, r]) => ({ x, z, r })), ...ROCK.lees.map(([x, z, r]) => ({ x, z, r }))],
    lines: [...LAND.valleys.map((v) => ({ pts: v.pts.map(polar), r: 20 })), { pts: LEE, r: 40 }, { pts: RISE, r: 16 }, { pts: [[875, 5747], [945, 5745]], r: 40 }] }) : null;
  const FLOW = 5.2;
  function flows(x, z, h) {
    const k = open(x, z); if (k < 0.01) return h;
    const dx = x - I.x, dz = z - I.z, d = Math.hypot(dx, dz) + 1e-6;
    const v = h - k * sm(35, 110, d) * worn(dx, dz, d, 9, 1.3) * Math.min(5, 0.3 * (h - 4)) * sm(5, 13, h);
    const q = (v + 1.6 * N(x * 0.012 - 3, z * 0.012 + 5)) / FLOW, f = q - Math.floor(q);
    return v + k * 0.62 * sm(6, 11, h) * FLOW * (sm(0.5, 0.95, f) - f);
  }
  function height(x, z) {
    const h = height0(x, z); if (h == null || !LANDFORMS.on) return h;
    let v = h > 5 ? flows(x, z, h) : h; for (let i = 0; i < valleys.length; i++) v = valleys[i].carve(x, z, v);
    if (v > -3.2 && v < 3.6) v = BENCH(x, z, v, Math.atan2(x - I.x, z - I.z));
    if (v === h) return h;
    const k = keepWeight(keep, x, z);
    return k >= 1 ? v : mix(h, v, k);
  }
  const STRATA = strata({ ...LAND.strata, bands: LAND.strata.bands.map((c) => S.C(c)), damp: S.C('#55603a'), channels: valleys });
  const paint = makeGroundPainter({ sand: '#ddcfab', sandHi: '#e9dfc4', wet: '#998b70', shallow: '#b2a383', reef: '#8a856c', deep: '#5c625c',
    grass: '#87934f', grassDark: '#7c884b', grassLight: '#98a05c', dry: '#9c9b5b', soil: '#7f7350', rock: '#5f5a54', rockDark: '#47433f', beach: 12, beachMax: 3, rockSlope: 0.8, grassVar: 0.6 });
  const land = landPaint(WORKED), moorland = moorPaint(I, height, valleys);   // the old station's fields and paths
  const BANK = S.C('#d8c594');
  function color(x, z, h, ny, out) {
    paint(x, z, h, ny, out);
    if (h < -3.5) return out;
    const G = geo(x, z);
    if (LANDFORMS.on) STRATA(x, z, h, ny, out, G.bluff * keepWeight(keep, x, z));
    moorland(x, z, h, ny, out, G);
    // the bank under the boatyard is sand all over: pale sand and the bluff's grey half and half read as stone on a slope (rock-look.js), and that drew sharp triangles over it
    { const d = (x - 428.5) ** 2 + (z - 5765) ** 2; if (d < 169 && h > 0.4) { const w = sm(13, 9, Math.sqrt(d)) * sm(0.4, 1.1, h) * sm(0.58, 0.5, (out.r - out.b) / Math.max(out.r, 0.001)); if (w > 0) out.lerp(BANK, w * 0.88); } }
    return land(x, z, h, ny, out);
  }
  return streamShape(I, { height, color, coast, geo, plan: P, valleys });
}

/**
 * The moor's colours, by what the ground does and not by chance: rushes and peat in the hollows, bent grass on the level, bracken on the slopes out of the
 * wind, heather on the shoulders, thin straw-coloured turf and grit on the tops, sand blown in from the beaches in streaks, bare rock on the
 * steps, and round the bluffs a dark tide band with weed in it instead of a beach.
 * How a place lies is read from heights on a 10 m net, each worked out the first time a point near it is painted. (x, z, h, ny, out, geo) -> out.
 */
function moorPaint(I, H, valleys) {
  const CELL = 10, E = 430, W = Math.ceil(2 * E / CELL) + 1, X0 = I.x - E, Z0 = I.z - E, C = S.C;
  const hn = new Float32Array(W * W).fill(NaN), low = new Float32Array(W * W).fill(NaN), lee = new Float32Array(W * W).fill(NaN);
  const at = (i, j) => { i = i < 0 ? 0 : i >= W ? W - 1 : i; j = j < 0 ? 0 : j >= W ? W - 1 : j; const k = j * W + i; let v = hn[k]; if (v !== v) v = hn[k] = Math.max(-2, H(X0 + i * CELL, Z0 + j * CELL) ?? -2); return v; };
  const RING = []; for (let k = 0; k < 8; k++) { const a = k / 8 * TAU; RING.push([Math.round(Math.sin(a) * 3), Math.round(Math.cos(a) * 3)], [Math.round(Math.sin(a + 0.4) * 6), Math.round(Math.cos(a + 0.4) * 6)]); }
  const UP = []; for (let k = 2; k <= 8; k++) UP.push([-Math.round(DOWNWIND[0] * k), -Math.round(DOWNWIND[1] * k), k * CELL]);
  const node = (i, j) => {   // low: metres under the ground round it (30 and 60 m off); lee: how steeply the ground up wind stands over it
    const k = j * W + i; if (low[k] === low[k]) return k;
    const h = at(i, j); let m = 0, s = -1; for (const [a, b] of RING) m += at(i + a, j + b); for (const [a, b, d] of UP) s = Math.max(s, (at(i + a, j + b) - h - 1) / d);
    low[k] = m / RING.length - h; lee[k] = s; return k;
  };
  const Q = { low: 0, lee: 0 }, near = (x, z) => {
    const u = clamp((x - X0) / CELL, 0, W - 1.001), v = clamp((z - Z0) / CELL, 0, W - 1.001), i = u | 0, j = v | 0, fx = u - i, fz = v - j, a = node(i, j), b = node(i + 1, j), c = node(i, j + 1), d = node(i + 1, j + 1), wa = (1 - fx) * (1 - fz), wb = fx * (1 - fz), wc = (1 - fx) * fz, wd = fx * fz;
    Q.low = low[a] * wa + low[b] * wb + low[c] * wc + low[d] * wd; Q.lee = lee[a] * wa + lee[b] * wb + lee[c] * wc + lee[d] * wd; return Q;
  };
  const sand = C('#ddcfa6'), sandy = C('#b9b07c'), straw = C('#b3a567'), grit = C('#8b8372'), heather = C('#94608a'), heatherD = C('#70506a'), deep = C('#5d7238'), bracken = C('#94743f'), rush = C('#5f7540'), peat = C('#50482f'), turf = C('#7d9150'),
    rock = C('#59544e'), rockD = C('#3f3b38'), tide = C('#2b2927'), weed = C('#454a2a'), splash = C('#6d675c'), nq = { d: 0, s: 0, i: 0 };
  return (x, z, h, ny, out, G) => {
    const t = G.shore - G.d, n2 = N(x * 0.17 + 3, z * 0.17 - 8), n3 = N(x * 0.55, z * 0.55 + 4);
    let cove = 0; for (const [cx, cz, r] of ROCK.coves) { const d = (x - cx) ** 2 + (z - cz) ** 2; if (d < (r * 2.2) ** 2) cove = Math.max(cove, sm(r * 1.25, r * 0.8, Math.sqrt(d) + 4 * n2)); }
    // the foot of the bluffs: black and weedy to the high water mark, pale with salt and lichen over it
    if (h < 4.2 && G.bluff > 0.2) {
      const k = sm(0.2, 0.5, G.bluff) * (1 - cove * sm(0.8, 0.93, ny)) * sm(4.2, 2.6, h + 0.6 * n2) * sm(-3.5, -1.5, h);
      if (k > 0) { const y = h + 0.25 * n2 + 0.12 * n3, w = sm(1.5, 1.0, y); _pc.copy(splash).lerp(rock, 0.5 + 0.5 * n3).lerp(tide, w).lerp(weed, w * sm(0.1, 0.5, n2) * sm(0.95, 0.5, y) * 0.7); out.lerp(_pc, k); }
    }
    if (h >= 2) wild(x, z, h, ny, out, G, t, n2, n3, cove);
    // blown sand: streaks down wind from the beach, longest where the dunes are low, and up the floors of the coves
    if (h > 0.9 && h < 15 && (G.beach > 0.05 && t < 130 || cove > 0)) {
      const u = x * DOWNWIND[1] - z * DOWNWIND[0], reach = 40 + 34 * N(u * 0.03, 3) + 16 * N(u * 0.11, z * 0.012), bone = Math.hypot(x - 716, (z - 5405) * 1.35);
      const b = Math.max(sm(reach + 16, reach - 12, t + 5 * n2 + 3 * n3) * G.beach * sm(12, 6.5, h), sm(27, 17, bone + 3.5 * n2 + 2 * n3), cove * sm(7, 4, h + n2) * sm(0.84, 0.93, ny));
      if (b > 0) out.lerp(_pc.copy(sandy).lerp(sand, sm(0.25, 0.8, b + 0.25 * n3)), b * 0.85);
    }
    return out;
  };
  function wild(x, z, h, ny, out, G, t, n2, n3, cove) {
    const q = near(x, z), n1 = N(x * 0.04 + 5, z * 0.04 - 3), nb = N(x * 0.028 - 6, z * 0.028 + 1), L = sm(2.2, 4.6, h), k = L * sm(0.8, 0.9, ny);
    let bed = 0, by = 0; for (const V of valleys) { const b = V.box; if (x < b[0] || x > b[2] || z < b[1] || z > b[3]) continue; const c = V.near(x, z, nq); if (c.d < 12) { bed = Math.max(bed, sm(V.W[c.i] + 4.5, V.W[c.i] + 0.5, c.d + 1.5 * n2)); by = Math.max(by, sm(V.W[c.i] + 7, V.W[c.i] + 4, c.d)); } }
    const lo = q.low + 0.9 * n1 + 0.5 * n2, flat = sm(0.9, 0.97, ny), wet = Math.max(sm(0.9, 3.4, lo) * sm(0.86, 0.95, ny), bed * 0.85), dry = sm(0.6, 3.4, -lo - 7 * Math.max(0, q.lee));
    if (by > 0) out.lerp(turf, by * L * sm(0.55, 0.75, ny) * (1 - cove));   // the little banks of a dry valley's floor are turf, not rock (they drew two dark lines down it)
    if (k > 0) {
      const drift = 0.75 * nb + 0.55 * n2 - 0.35 * n1;   // the grass itself: bleached drifts and deep green ones, twenty to forty metres across
      out.lerp(turf, 0.35 * k); out.lerp(deep, sm(-0.08, -0.4, drift) * 0.55 * k);
      out.lerp(straw, Math.max(dry * (0.45 + 0.25 * n3), sm(0.12, 0.5, drift + 0.2 * n3) * 0.62) * k);
      const hs = -q.low + 1.2 * nb, He = sm(-0.08, 0.26, nb + 0.4 * n2 + 0.2 * n3) * sm(-0.6, 0.6, hs) * sm(4.6, 2.6, hs) * (1 - wet);   // heather: on the shoulders, neither in the wet nor on the bare tops
      if (He > 0) out.lerp(_pc.copy(heather).lerp(heatherD, 0.5 + 0.5 * n3), He * (0.8 + 0.12 * n3) * k);
      const Br = sm(0.05, 0.16, q.lee + 0.05 * n2) * sm(0.985, 0.95, ny) * sm(-0.35, 0.15, n1 + 0.4 * n2) * (1 - wet) * (1 - He * 0.7); if (Br > 0) out.lerp(bracken, Br * (0.5 + 0.15 * n3) * k);   // bracken: on the slopes out of the wind
      out.lerp(grit, sm(0.75, 1, dry) * sm(0.15, 0.55, n2 * 0.6 + n3 * 0.5) * 0.55 * k);
      out.lerp(rush, wet * (0.62 + 0.2 * n3) * Math.max(k, bed * L));
      out.lerp(peat, sm(0.72, 1, wet) * sm(0, 0.5, n2 + 0.4 * n3) * 0.36 * Math.max(flat, bed) * L);
    }
    for (const f of ROCK.flushes) { const d2 = (x - f[0]) ** 2 + (z - f[1]) ** 2; if (d2 < f[2] * f[2] * 1.7) { const w = sm(f[2] * 1.25, f[2] * 0.6, Math.sqrt(d2) + 3 * n2) * sm(0.86, 0.95, ny); out.lerp(rush, w * 0.6); out.lerp(peat, w * sm(-0.1, 0.4, n3 + 0.5 * n2) * 0.45); } }
    // bare rock on the steps, in joints down the slope
    if (ny < 0.92 && t > 4) { const s = sm(0.905, 0.84, ny + 0.03 * n2 + 0.02 * n3) * L * (1 - by); if (s > 0) out.lerp(_pc.copy(rock).lerp(rockD, 0.5 + 0.5 * n3), s * 0.85); }
  }
}
const _pc = new THREE.Color();

// ───────────────────────── basalt ─────────────────────────
const _B = { side: S.C('#4c4743'), sideD: S.C('#37332f'), rust: S.C('#66483a'), top: S.C('#8a8373'), moss: S.C('#6f7544'), wet: S.C('#262422'), weed: S.C('#3c4226') }, _c1 = new THREE.Color(), _c2 = new THREE.Color();
/** One basalt column, upright or leaning: loose triangles onto pos and col. sides 5 or 6; skip: leave out the sides that face [dx, dz] (they stand in the hill); o.wet: its foot is in the sea. */
function column(pos, col, x, y0, z, y1, r, ry, rng, o = {}) {
  const n = o.sides || 5, tx = o.tx || 0, tz = o.tz || 0, sl = o.slant ?? 0.3, sa = rng() * TAU, P = [], T = [], h = y1 - y0, tone = 0.86 + rng() * 0.28, rust = rng() < 0.16 ? 0.5 : 0.1 * rng(), moss = (o.moss ?? 0.35) * rng();
  for (let k = 0; k < n; k++) { const a = ry + k / n * TAU, c = Math.sin(a) * r, s = Math.cos(a) * r; P.push([x + c * 1.05, y0, z + s * 1.05]); T.push([x + c * 0.96 + tx * h, y1 + sl * r * Math.sin(a - sa), z + s * 0.96 + tz * h]); }
  const put = (p, c) => { pos.push(p[0], p[1], p[2]); col.push(c.r, c.g, c.b); };
  for (let k = 0; k < n; k++) {
    const q = (k + 1) % n, a = ry + (k + 0.5) / n * TAU, dx = Math.sin(a), dz = Math.cos(a); if (o.skip && dx * o.skip[0] + dz * o.skip[1] > 0.22) continue;
    const m = tone * (0.9 + 0.16 * rng()); _c1.copy(_B.sideD).lerp(_B.side, 0.45).lerp(_B.rust, rust * 0.5).multiplyScalar(m); _c2.copy(_B.side).lerp(_B.rust, rust).lerp(_B.top, 0.14).multiplyScalar(m);
    if (o.wet && y1 > 1.6) {   // the tide band: black and weedy to the high water mark, dry over it
      const f = (1.25 - y0) / h, A = [mix(P[k][0], T[k][0], f), 1.25, mix(P[k][2], T[k][2], f)], B = [mix(P[q][0], T[q][0], f), 1.25, mix(P[q][2], T[q][2], f)], d = _B.wet, w = rng() < 0.4 ? _B.weed : d;
      put(P[k], d); put(P[q], d); put(B, w); put(P[k], d); put(B, w); put(A, w); put(A, _c1); put(B, _c1); put(T[q], _c2); put(A, _c1); put(T[q], _c2); put(T[k], _c2);
    } else { const f = o.wet ? _B.wet : _c1, g = o.wet && y1 < 1.3 ? _B.wet : _c2; put(P[k], f); put(P[q], f); put(T[q], g); put(P[k], f); put(T[q], g); put(T[k], g); }
  }
  _c1.copy(o.wet && y1 < 1.3 ? _B.wet : _B.top).lerp(_B.moss, o.wet && y1 < 1.6 ? 0 : moss).multiplyScalar(tone);
  for (let k = 1; k < n - 1; k++) { put(T[0], _c1); put(T[k], _c1); put(T[k + 1], _c1); }
}
/** A broken length of column lying on the ground: a five-sided drum on its side, sunk by a third. */
function drum(pos, col, x, y, z, r, len, ry, pitch, rng, wet) {
  const u = [Math.sin(ry) * Math.cos(pitch), Math.sin(pitch), Math.cos(ry) * Math.cos(pitch)], s = [Math.cos(ry), 0, -Math.sin(ry)], v = [u[1] * s[2] - u[2] * s[1], u[2] * s[0] - u[0] * s[2], u[0] * s[1] - u[1] * s[0]], ro = rng() * TAU, tone = 0.85 + rng() * 0.3, A = [], B = [];
  for (let k = 0; k < 5; k++) { const a = ro + k / 5 * TAU, c = Math.cos(a) * r, d = Math.sin(a) * r, q = 1 - 0.18 * rng(); for (const [E, l] of [[A, -len / 2], [B, len / 2 * q]]) E.push([x + u[0] * l + s[0] * c + v[0] * d, y + u[1] * l + s[1] * c + v[1] * d, z + u[2] * l + s[2] * c + v[2] * d]); }
  const put = (p) => { _c2.copy(_B.sideD).lerp(_B.top, clamp((p[1] - y) / r * 0.45 + 0.4, 0, 0.75)).multiplyScalar(tone); if (wet) _c2.lerp(_B.wet, sm(1.6, 1.0, p[1])); pos.push(p[0], p[1], p[2]); col.push(_c2.r, _c2.g, _c2.b); };
  for (let k = 0; k < 5; k++) { const q = (k + 1) % 5; for (const p of [A[k], B[q], B[k], A[k], A[q], B[q]]) put(p); }
  for (let k = 1; k < 4; k++) { for (const p of [B[0], B[k], B[k + 1]]) put(p); for (const p of [A[0], A[k + 1], A[k]]) put(p); }
}
/**
 * The stones and the wild plants of the moor (ROCK), placed after everything else (the trails, the fields and the plants stand where they
 * stood: this has its own random numbers and keeps off all of them). The basalt is one mesh, and a stand-in casts its shadow near the focus.
 */
function* moorStones(K) {
  if (K.I.id !== 'whalebone' || !K.bluffLines) return;
  const bankPlants = [], { H, sc, I } = K, rng = mulberry(90211), nq = { d: 0, s: 0, i: 0 }, pos = [], col = [], keep = KEEP.whalebone, ways = [...(LIVE.get(I.id) || []), ...(FOOTPATHS.get(I.id) || [])];
  const hit = new Map(), HK = (x, z) => Math.floor(x / 12) + ',' + Math.floor(z / 12); for (const o of K.obstacles) { const k = HK(o.x, o.z); if (!hit.has(k)) hit.set(k, []); hit.get(k).push(o); }
  const free = (x, z, r) => { for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const o of hit.get(HK(x + i * 12, z + j * 12)) || []) if ((o.x - x) ** 2 + (o.z - z) ** 2 < (o.r + r) ** 2) return false; return true; };
  const G0 = K.ctx?.groundAt, cut = (x, z) => typeof G0 === 'function' && H(x, z) - G0(x, z) > 0.5;   // another module has cut the ground away here (a dive pool, a hole)
  const open = (x, z, r) => { if (cut(x, z)) return false; for (const T of ways) if (distToTrail(T, x, z) < r + 1.3) return false; return !inLand(WORKED, x, z, r + 0.6) && !K.boxes.some((b) => Math.hypot(b.x - x, b.z - z) < Math.hypot(b.hw, b.hd) + r + 0.5) && free(x, z, r); };
  const solid = (x, z, r) => { const o = { x, z, r }, k = HK(x, z); K.obstacles.push(o); if (!hit.has(k)) hit.set(k, []); hit.get(k).push(o); };
  const grad = (x, z, e = 2) => { const gx = (H(x + e, z) - H(x - e, z)) / (2 * e), gz = (H(x, z + e) - H(x, z - e)) / (2 * e), s = Math.hypot(gx, gz) || 1e-6; return [gx / s, gz / s, s]; };
  const breathe = function* () { if (K.pace.due()) { yield 'stones'; K.pace.resume(); } };
  // scarps: a broken wall of columns along the middle of each step, one or two ranks deep, its top level with the turf behind
  for (const L of ROCK.scarps) {
    let run = 0;
    for (let i = 0; i + 1 < L.length; i++) {
      const [ax, az] = L[i], [bx, bz] = L[i + 1], len = Math.hypot(bx - ax, bz - az);
      for (let d = 0; d < len; d += 1.15) {
        yield* breathe();
        const f = d / len, mx = mix(ax, bx, f), mz = mix(az, bz, f), g = grad(mx, mz, 3); run += 1.15; if (g[2] < 0.42 || N(run * 0.11 + L[0][0], 2) < -0.42) continue;
        const ranks = g[2] > 0.92 ? 3 : 2;
        for (let r = 0; r < ranks; r++) {
          if (rng() < 0.16) continue;
          const off = (r - (ranks - 1) / 2) * 2.1 + (rng() - 0.5) * 0.7, x = mx + g[0] * off + (rng() - 0.5) * 0.35, z = mz + g[1] * off + (rng() - 0.5) * 0.35, R = 0.5 + rng() * 0.22;
          if (!open(x, z, R + 0.3) || keepWeight(keep, x, z) < 0.5) continue;
          const back = H(x + g[0] * R, z + g[1] * R), front = H(x - g[0] * R, z - g[1] * R), top = back + 0.1 + (rng() - 0.35) * 0.55 + 0.35 * N(run * 0.25, r * 3);
          if (top - front < 0.4) continue;
          column(pos, col, x, front - 0.4, z, top, R, rng() * TAU, rng, { sides: 5, skip: top - back < 0.12 ? [g[0], g[1]] : null, tx: -g[0] * 0.03 * rng(), tz: -g[1] * 0.03 * rng() });
          if (r === 0 && top - front > 0.7 && rng() < 0.4) solid(x, z, R * 0.9);
        }
      }
    }
  }
  yield 'scarps';
  // tors: a clump of columns on the bare top of a rise, tallest in the middle, with lengths of them fallen down wind
  for (const [tx, tz, size, ry] of ROCK.tors) {
    yield* breathe(); if (!open(tx, tz, 2.4 * size)) continue;
    const c = Math.cos(ry), s = Math.sin(ry); let n = 0;
    for (let i = -3; i <= 3; i++) for (let j = -1; j <= 1; j++) {
      const u = (i + (j & 1) * 0.5) * 0.98 * size, v = j * 0.86 * size, e = Math.hypot(u / (3.4 * size), v / (1.5 * size)); if (e > 1 || rng() < 0.12) continue;
      const x = tx + u * c + v * s, z = tz - u * s + v * c, g = H(x, z), hgt = (0.35 + 1.75 * (1 - e * e) * (0.55 + 0.6 * rng())) * size;
      column(pos, col, x, g - 0.35, z, g + hgt, 0.56 * size, ry + 0.3, rng, { sides: 6, tx: 0.05 * c, tz: -0.05 * s, moss: 0.5 }); n++;
    }
    if (n) for (const u of [-1.9, 0, 1.9]) solid(tx + u * c * size, tz - u * s * size, 1.15 * size);
    for (let k = 0; k < 6; k++) { const a = Math.atan2(DOWNWIND[0], DOWNWIND[1]) + (rng() - 0.5) * 2.6, d = (2.6 + rng() * 3.4) * size, x = tx + Math.sin(a) * d, z = tz + Math.cos(a) * d, r = (0.3 + rng() * 0.25) * size; if (open(x, z, r + 0.2)) { drum(pos, col, x, H(x, z) + r * 0.35, z, r, r * (2 + rng() * 2.4), rng() * TAU, (rng() - 0.5) * 0.3, rng); if (r > 0.42) solid(x, z, r); } }
  }
  yield 'tors';
  // stone runs, thickest down the middle; the biggest blocks are the island's own rocks, half sunk
  for (const R of ROCK.runs) for (let k = 0; k < R.n; k++) {
    yield* breathe();
    const t = Math.pow(rng(), 0.8), f = t * (R.pts.length - 1), i = Math.min(R.pts.length - 2, f | 0), q = f - i, w = R.w * (0.35 + 0.65 * t) * (rng() + rng() - 1), x = mix(R.pts[i][0], R.pts[i + 1][0], q) + w, z = mix(R.pts[i][1], R.pts[i + 1][1], q) + (rng() - 0.5) * R.w, big = rng() < 0.2, r = big ? 0.6 + rng() * 0.7 : 0.2 + rng() * 0.28;
    if (!open(x, z, r + 0.2)) continue;
    if (big) { if (sc.addOn(H, rng() < 0.5 ? 'rockB' : 'slab', x, z, { ry: rng() * TAU, s: r, sink: 0.35, c: S.C(rng() < 0.5 ? '#5a5650' : '#6b655d') }) !== null && r > 0.8) solid(x, z, r * 0.8); }
    else { const g = grad(x, z); drum(pos, col, x, H(x, z) + r * 0.4, z, r, r * (1.8 + rng() * 1.6), rng() * TAU, -g[2] * 0.5 * (rng() - 0.2), rng); }
  }
  yield 'stone runs';
  // the bluffs: columns stand out of the face in ledges, at the foot blocks lie where they fell
  const pools = K.anchors.tidePools || [], dry = (x, z, r) => !cut(x, z) && pools.every((p) => (p.x - x) ** 2 + (p.z - z) ** 2 > ((p.r || 1) + r) ** 2);   // the rock pools stay in the open
  for (const L of K.bluffLines) {
    for (const [x0, z0] of resample(L.pts, 1.9, L.closed)) {
      yield* breathe();
      const G = K.shape.geo(x0, z0); if (G.bluff < 0.35 || keepWeight(keep, x0, z0) < 0.3 || K.shape.valleys.some((V) => V.near(x0, z0, nq).d < V.W[nq.i] + 3)) continue;   // (the mouths of the dry valleys stay open)
      const shelf = LAND.benches.some((B) => Math.abs(angDiff(Math.atan2(x0 - I.x, z0 - I.z), B.th)) < B.w * 1.6), m = N(x0 * 0.045 + 3, z0 * 0.045 - 6) + (shelf ? 0.45 : 0), l = Math.hypot(x0 - I.x, z0 - I.z), g = shelf ? [(I.x - x0) / l, (I.z - z0) / l, 1] : grad(x0, z0, 1.5); if (g[2] < 0.3) continue;
      let s0 = 0; if (shelf) while (s0 < 10 && H(x0 + g[0] * s0, z0 + g[1] * s0) < 1.7) s0 += 1;   // a wave-cut platform: the wall stands at the back of it
      let tp = 0, far = 0; for (let s = s0 + 2; s <= s0 + 16; s += 2) { const h = H(x0 + g[0] * s, z0 + g[1] * s); if (h - tp < 0.9 && s > s0 + 4) break; tp = h; far = s; }
      if (tp < 5) continue;
      for (const [lift, seed] of [[0.28, 0], [0.55, 4], [0.8, 9]]) {
        if (N(x0 * 0.05 + seed, z0 * 0.05 + seed * 2) + m < 0.31 || rng() < 0.06) continue;
        const y1 = Math.min(tp - 1.2, tp * (lift + 0.12 * N(x0 * 0.1 + seed, z0 * 0.1)) + rng() * 1.1); let s = s0; while (s < far && H(x0 + g[0] * s, z0 + g[1] * s) < y1 - 0.4) s += 0.8;
        const out = 1.75 + rng() * 0.5 + 1.2 * (1 - sm(-1, 7, y1)), x = x0 + g[0] * (s - out), z = z0 + g[1] * (s - out), y0 = Math.max(-1.4, y1 - 7.5);
        if (y1 - y0 < 1 || !dry(x, z, 1.3)) continue; column(pos, col, x, y0, z, y1, 1.08 + rng() * 0.32, rng() * TAU, rng, { sides: 5, skip: [g[0] * 0.4, g[1] * 0.4], wet: y0 < 0.6, slant: 0.22, moss: 0.6 });
      }
      if (rng() < 0.12) { const o = 1.5 + rng() * 3, x = x0 - g[0] * o, z = z0 - g[1] * o, h = H(x, z), r = 0.5 + rng() * 0.7; if (h > -1.6 && dry(x, z, r + 0.8)) drum(pos, col, x, Math.max(h, -0.6) + r * 0.45, z, r, r * (1.8 + rng() * 2), rng() * TAU, (rng() - 0.5) * 0.7, rng, true); }
    }
  }
  yield 'bluff columns';
  // by the ways: every so often a few columns stand out of the bank, the tallest in the middle, with scrub in their lee and a drum or two rolled off
  const beds = [], own = mulberry(77041);
  for (const T of ways) {
    const L = wayPoints(T.pts, 10);
    for (let i = 1; i < L.length - 1; i++) for (const sd of [-1, 1]) {
      yield* breathe(); if (own() < 0.12) continue;
      const [ax, az] = L[i - 1], [bx, bz] = L[i + 1], l = Math.hypot(bx - ax, bz - az) || 1, off = 2.7 + own() * own() * 5, x = L[i][0] + (az - bz) / l * sd * off, z = L[i][1] + (bx - ax) / l * sd * off, h = H(x, z), shoreBed = h != null && h > 1.9 && h < 5 && K.shape.geo(x, z).beach > 0.4, stone = !shoreBed && own() < 0.17, big = 0.7 + own() * 0.6;
      if (h == null || h < 3.4 && !shoreBed || beds.some((q) => (q[0] - x) ** 2 + (q[1] - z) ** 2 < 34) || !open(x, z, 1.6)) continue;
      beds.push([x, z]);
      if (stone) {
        const n = 4 + (own() * 5 | 0), ry = own() * TAU;
        for (let k = 0; k < n; k++) { const a = ry + k * 2.4, d = 0.62 * Math.sqrt(k) * big, px = x + Math.sin(a) * d, pz = z + Math.cos(a) * d, g = H(px, pz); column(pos, col, px, g - 0.5, pz, g + (0.3 + 1.35 * own() * (1 - k / n) + 0.5 * (1 - k / n)) * big, 0.4 * big + own() * 0.1, ry, own, { sides: 6, tx: 0.06, moss: 0.6 }); }
        solid(x, z, 0.75 * Math.sqrt(n / 4) * big);
        { const a = own() * TAU, r = 0.26 + own() * 0.14, px = x + Math.sin(a) * 1.9 * big, pz = z + Math.cos(a) * 1.9 * big; if (open(px, pz, r)) drum(pos, col, px, H(px, pz) + r * 0.35, pz, r, r * 3, own() * TAU, 0, own); }
      }
      bankPlants.push([x, z, stone ? 1.5 * big : 0.3, shoreBed]);
    }
  }
  yield 'way stones';
  const cast = pos.length;
  // the small steps of the old flows, all over the moor: where the ground breaks, the lava's columns show through the turf in stretches of broad steps (they cast no shadow of their own: they are the hill's face, and it has one)
  const E = 330;
  for (let gx = -E; gx < E; gx += 1.75) for (let gz = -E; gz < E; gz += 1.75) {
    const x = I.x + gx + (own() - 0.5) * 1.1, z = I.z + gz + (own() - 0.5) * 1.1, u = own(), v = own(), w = own(); if (N(x * 0.03 - 7, z * 0.03 + 2) < 0.24) continue;
    yield* breathe();
    const h = H(x, z); if (h == null || h < 5.5 || h > 40) continue;
    const g = grad(x, z, 1.6); if (g[2] < 0.66 || K.shape.geo(x, z).shore - Math.hypot(gx, gz) < 24 || keepWeight(keep, x, z) < 0.5) continue;
    if (grad(x - g[1] * 2.6, z + g[0] * 2.6, 1.6)[2] < 0.55 || grad(x + g[1] * 2.6, z - g[0] * 2.6, 1.6)[2] < 0.55) continue;   // (part of a step some metres long: one block in a hollow looked like a dropped crate)
    const R = 0.78 + u * 0.34; if (!open(x, z, R + 0.2)) continue;
    const up = H(x + g[0] * R, z + g[1] * R), front = H(x - g[0] * R, z - g[1] * R), top = up + 0.06 + (v - 0.4) * 0.6; if (top - front < 0.8) continue;
    column(pos, col, x, front - 0.4, z, top, R, w * TAU, own, { sides: 5, skip: top - up < 0.12 ? [g[0], g[1]] : null, moss: 0.5 }); if (top - front > 2) solid(x, z, R * 0.9);
  }
  yield 'flow steps';
  if (pos.length) {
    const g = yield* soupSteps(pos, col); yield 'basalt'; const m = new THREE.Mesh(g, twinMaterial(S.mats().rock, 'plain')), sg = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'color']) if (g.attributes[k]) sg.setAttribute(k, new THREE.BufferAttribute(g.attributes[k].array.slice(0, cast), 3)); const h = shadowOnly(sg, S.mats().solid);   // (the shore rocks' stone: facets, cracks and chips close to)
    m.name = 'isle-basalt'; h.name = 'shadow-isle-basalt'; m.receiveShadow = true; m.matrixAutoUpdate = false; h.count = 0; K.group.add(m, h); yield 'basalt'; drawNear(K, h, 150);
  }
  yield 'basalt';
  // wet flushes: rushes in the middle, tussock round them, a small pool in one
  const P = ROCK.pool, plant = (key, x, z, s, o = {}) => { const h = H(x, z); if (h < 1.6 || !open(x, z, 0.35)) return; sc.addOn(H, key, x, z, { ry: rng() * TAU, s, ...o }); };
  if (open(P.x, P.z, P.r)) {
    let hi = -9, lo = 99; for (const q of [0, 0.5, 1]) for (let k = 0; k < 8; k++) { const h = H(P.x + Math.sin(k * 0.785) * P.r * q, P.z + Math.cos(k * 0.785) * P.r * q); hi = Math.max(hi, h); lo = Math.min(lo, h); }
    sc.add('pool', P.x, (hi + lo) / 2 + 0.05, P.z, { s: P.r, ry: 1 }); solid(P.x, P.z, P.r * 0.85);
    for (let k = 0; k < 7; k++) { const a = k / 7 * TAU + rng() * 0.5, d = P.r + 0.5 + rng() * 0.5; sc.addOn(H, 'slab', P.x + Math.sin(a) * d, P.z + Math.cos(a) * d, { ry: rng() * TAU, s: 0.3 + rng() * 0.3, sy: 0.6, c: S.C('#7d7a6a') }); }
  }
  for (const [fx, fz, fr] of ROCK.flushes) {
    yield* breathe();
    for (let k = 0; k < 6; k++) { const a = rng() * TAU, d = Math.sqrt(rng()) * fr * 0.55 + (fx === P.x ? P.r : 0); plant('reeds', fx + Math.sin(a) * d, fz + Math.cos(a) * d, 0.6 + rng() * 0.5); }
    for (let k = 0; k < 6; k++) { const a = rng() * TAU, d = fr * (0.5 + rng() * 0.6); plant('tussock', fx + Math.sin(a) * d, fz + Math.cos(a) * d, 1 + rng() * 0.7); }
  }
  // thickets in the lee of the tors and scarps, their backs to the wind: scrub in a wedge, a bent tree or two where it is deepest
  const back = Math.atan2(DOWNWIND[0], DOWNWIND[1]); let bush = 'dryscrub'; try { S.libGeo(bush); } catch { bush = 'gorse'; }   // (flora.js brings the scrub; without it, as in some tests, the island's own bush)
  for (const [lx, lz, lr, n] of ROCK.lees) for (let k = 0; k < n; k++) {
    yield* breathe(); const a = back + (rng() - 0.5) * 1.5, d = rng() * lr, x = lx + Math.sin(a) * d, z = lz + Math.cos(a) * d; if (!open(x, z, 1.1)) continue;
    if (k === 0) { if (sc.addOn(H, 'windtree', x, z, { ry: -0.95 + (rng() - 0.5) * 0.3, s: 0.65 + rng() * 0.25 }) !== null) solid(x, z, 0.4); } else sc.addOn(H, bush, x, z, { ry: rng() * TAU, s: 0.8 + rng() * 0.6, sy: 0.75 + rng() * 0.2 });
  }
  // the plants of the banks by the ways: scrub, fern and long grass in a knot, flowers on the side toward the path
  { const r2 = mulberry(40127), has = (k) => { try { S.libGeo(k); return true; } catch { return false; } }, fern = has('fern') ? 'fern' : 'tussock';
    const grow = (key, x, z, s) => { const h = H(x, z); if (h < 2.4 || !open(x, z, 0.3)) return; sc.addOn(H, key, x, z, { ry: r2() * TAU, s }); };
    for (const [bx, bz, r0, shoreBed] of bankPlants) { yield* breathe();
      const a0 = back + (r2() - 0.5) * 0.8, at = (a, d) => [bx + Math.sin(a) * d, bz + Math.cos(a) * d], low = r2() < 0.6;
      if (shoreBed) { for (let k = 0; k < 4; k++) grow(k ? 'dunegrass' : 'tussock', ...at(r2() * TAU, 0.3 + r2() * 1.5), 0.8 + r2() * 0.6); if (r2() < 0.5) grow('flowers', ...at(r2() * TAU, 1.2), 0.9); continue; }
      for (let k = 0; k < 2; k++) grow(low ? fern : k ? 'undergrowthB' : bush, ...at(a0 + (k - 0.5) * 1.1, r0 + 0.5 + r2() * 0.7), low ? 1 + r2() * 0.5 : 0.75 + r2() * 0.5);
      for (let k = 0; k < 3; k++) grow('tussock', ...at(r2() * TAU, r0 + 0.5 + r2() * 1.5), 0.9 + r2() * 0.6);
      for (let k = 0; k < 2; k++) grow('flowers', ...at(r2() * TAU, r0 + 0.8 + r2() * 1.6), 0.8 + r2() * 0.4);
    } }
  // marram on the blown sand, behind the beach and round the bones
  for (let k = 0, n = 0; k < 700 && n < 48; k++) {
    yield* breathe(); const bones = k % 5 === 0, a = K.shape.plan.thB + (rng() - 0.5) * 1.5, s = Math.sin(a), c = Math.cos(a), d = K.shape.coast(c, s) - 24 - rng() * 62, x = bones ? 714 + (rng() - 0.5) * 52 : I.x + s * d, z = bones ? 5407 + (rng() - 0.5) * 36 : I.z + c * d, h = H(x, z);
    if (h < 1.9 || h > 11 || (!bones && N(x * 0.07, z * 0.07 + 4) < 0) || !open(x, z, bones ? 0.9 : 0.4)) continue; plant('dunegrass', x, z, 0.8 + rng() * 0.7); n++;
  }
  // the coves: a strand line of drift, and what the sea has brought in from the bones
  for (const [cx, cz, cr] of ROCK.coves) {
    let logs = 0, wrack = 0;
    for (let k = 0; k < 900 && (logs < 4 || wrack < 4); k++) {
      yield* breathe(); const a = rng() * TAU, d = Math.sqrt(rng()) * cr * 1.3, x = cx + Math.sin(a) * d, z = cz + Math.cos(a) * d, h = H(x, z), g = grad(x, z, 1); if (h < 0.9 || h > 2.3 || g[2] > 0.75 || !open(x, z, 0.6)) continue;
      if (logs < 4 && h > 1.2) { const lie = { dy: -0.04, ry: Math.atan2(g[0], g[1]) + (rng() - 0.5) * 0.2, s: 0.8 + rng() * 0.7, tilt: (rng() - 0.5) * 0.2, c: S.C('#d8cfbf') }; if (sc.addOn(H, 'driftwood', x, z, lie) !== null) logs++; }   // along the shore, where the tide left it
      else if (wrack < 4) { sc.add('seaweed', x, h + 0.01, z, { ry: rng() * TAU, s: 0.8 + rng() * 0.6 }); wrack++; }
    }
    let n = 0; const bone = S.C('#ddd3b8'), old = S.C('#a29a78'), tc = new THREE.Color();
    for (let k = 0; k < 700 && n < 4; k++) {
      const a = rng() * TAU, d = Math.sqrt(rng()) * cr, x = cx + Math.sin(a) * d, z = cz + Math.cos(a) * d, h = H(x, z), g = grad(x, z, 1); if (h < 1.3 || h > 2.9 || g[2] > 0.7 || !open(x, z, 0.8)) continue;
      const c = (v) => S.lerpC(old, bone, (v.y - h) / 0.5, tc), ry = rng() * TAU, s = Math.sin(ry), q = Math.cos(ry);
      if (n++ % 2) K.builder.add(VERT(), S.mat(x, h + 0.1, z, 0.5, ry, 0.3, 0.3, 0.28, 0.4), c); else K.builder.add(boneTube([-1.3, -0.5, 0.4, 1.2].map((t, i) => new THREE.Vector3(x + s * t, H(x + s * t, z + q * t) + [-0.1, 0.24, 0.3, 0.02][i], z + q * t)), [0.12, 0.17, 0.15, 0.09], 6, new THREE.Vector3(q, 0, -s), 0.7), null, c);
    }
  }
  yield 'wild plants';
}

// ───────────────────────── the skeleton ─────────────────────────
/** One vertebra's body along z: a waisted drum, 1 across and 1 long, eight-sided, with dished ends. */
const VERT = (() => { let g = null; return () => { if (g) return g; const p = [], ring = (z, r) => Array.from({ length: 8 }, (_, k) => [Math.sin((k + 0.5) / 8 * TAU) * r, Math.cos((k + 0.5) / 8 * TAU) * r * 0.95, z]), R = [ring(-0.5, 1), ring(0, 0.78), ring(0.5, 1)];
  for (let i = 0; i < 2; i++) for (let k = 0; k < 8; k++) { const q = (k + 1) % 8; for (const v of [R[i][k], R[i + 1][k], R[i + 1][q], R[i][k], R[i + 1][q], R[i][q]]) p.push(...v); }
  for (let k = 0; k < 8; k++) { const q = (k + 1) % 8; p.push(...R[2][q], ...R[2][k], 0, 0, 0.36, ...R[0][k], ...R[0][q], 0, 0, -0.36); }
  g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); return g; }; })();
/** A flat process of bone standing on y = 0: w0 by d0 at the foot, w1 by d1 at the top, h high, the top moved lean along z. */
function blade(w0, d0, w1, d1, h, lean) { const g = new THREE.BoxGeometry(1, 1, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const t = p.getY(i) > 0; p.setXYZ(i, p.getX(i) * (t ? w1 : w0), t ? h : 0, p.getZ(i) * (t ? d1 : d0) + (t ? lean : 0)); } return g; }
/** A bone along pts with an oval section: rad across the way fwd points, rad * flat across the other. Both ends closed. */
function boneTube(pts, rad, sides, fwd, flat) {
  const P = [], ix = [], n = pts.length, T = new THREE.Vector3(), A = new THREE.Vector3(), B = new THREE.Vector3();
  for (let i = 0; i < n; i++) { T.subVectors(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)]).normalize(); A.copy(fwd).addScaledVector(T, -fwd.dot(T)).normalize(); B.crossVectors(T, A); for (let k = 0; k < sides; k++) { const a = k / sides * TAU, c = Math.cos(a) * rad[i], d = Math.sin(a) * rad[i] * flat; P.push(pts[i].x + A.x * c + B.x * d, pts[i].y + A.y * c + B.y * d, pts[i].z + A.z * c + B.z * d); } }
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < sides; k++) { const a = i * sides + k, b = i * sides + (k + 1) % sides; ix.push(a, b, a + sides, b, b + sides, a + sides); }
  for (let k = 1; k < sides - 1; k++) { ix.push(0, k + 1, k); const e = (n - 1) * sides; ix.push(e, e + k, e + k + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(ix); return g;
}
/** The skull, z forward, y up from the sand: a broad hind part, wide brows over the eyes, and the long flat arched snout with a groove down its middle. */
function skullGeo(far) {
  //        z,   half width, top, underside, groove
  const S0 = [[-2.15, 0.7, 1.15, 0.35, 0], [-1.75, 1.55, 1.75, 0.1, -0.1], [-0.8, 2.15, 2.0, -0.1, -0.06], [0.1, 2.55, 1.6, 0, 0.1], [0.75, 2.2, 1.3, 0.2, 0.22], [1.5, 1.42, 1.22, 0.25, 0.24], [3.2, 1.12, 1.14, 0.3, 0.2], [5.0, 0.78, 0.92, 0.2, 0.15], [6.6, 0.44, 0.62, 0.05, 0.1], [7.7, 0.14, 0.36, -0.05, 0.02]];
  const Q = far ? S0.filter((_, i) => i % 2 === 0 || i === 9) : S0, P = [], ix = [], M = 10;
  for (const [z, w, top, bot, gr] of Q) for (const [u, v] of [[0, 1], [0.34, 1.06], [0.8, 0.82], [1, 0.5], [0.72, 0.1], [0, 0], [-0.72, 0.1], [-1, 0.5], [-0.8, 0.82], [-0.34, 1.06]]) P.push(u * w, bot + (top - bot) * v - (u === 0 && v === 1 ? gr : 0), z);
  for (let i = 0; i + 1 < Q.length; i++) for (let k = 0; k < M; k++) { const a = i * M + k, b = i * M + (k + 1) % M; ix.push(a, a + M, b, b, a + M, b + M); }
  for (let k = 1; k < M - 1; k++) { ix.push(0, k, k + 1); const e = (Q.length - 1) * M; ix.push(e, e + k + 1, e + k); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(ix); return g;
}
// Laid out along a local axis: u forward (towards the skull), w to the side. G(x, z) is the ground.
function* skeleton(b, rng, G, x0, z0, heading, scale = 1, far = false, pace = null) {
  const due = () => pace && pace.due();
  const fu = [Math.sin(heading), Math.cos(heading)], fw = [fu[1], -fu[0]];
  const W = (u, w) => [x0 + fu[0] * u + fw[0] * w, z0 + fu[1] * u + fw[1] * w];
  const bone = S.C('#ece4cf'), boneD = S.C('#c9bc98'), tc = new THREE.Color(), obstacles = [];
  // weathered: bleached on top, dull lower down, stained green-grey where it meets the damp sand, streaked along the grain
  const stain = S.C('#8d8c69'), chalk = S.C('#f6f1e2'), F = new THREE.Vector3(fu[0], 0, fu[1]);
  const bc = (gy) => (v) => S.lerpC(boneD, bone, (v.y - gy) / 1.2, tc).lerp(chalk, 0.5 * sm(2.5, 5.2, v.y - gy)).lerp(stain, 0.62 * sm(0.55, 0.05, v.y - gy)).multiplyScalar(0.97 + 0.07 * N(v.x * 1.9 + v.y, v.z * 1.9 - v.y * 0.7));
  const sides = far ? 3 : 6, L = 26 * scale;
  // spine: high over the ribcage, sagging into the sand towards the tail (u from -L/2 tail to +L/2 neck)
  const nV = far ? 10 : 30, spine = [];
  for (let i = 0; i <= nV; i++) {
    const a = i / nV, u = -L / 2 + a * L * 0.82, [x, z] = W(u, 0.5 * Math.sin(a * 3)), g = G(x, z);
    const y = g + mix(0.15, 4.9 * scale, sm(0.05, 0.45, a)) - 0.4 * sm(0.85, 1, a) - 1.5 * scale * sm(0.78, 1.04, a);   // (the neck sinks toward the skull)
    spine.push({ u, x, z, y, g, a });
  }
  if (!far) for (const v of spine) {
    if (due()) { yield; pace.resume(); }
    const r = (0.28 + 0.32 * sm(0, 0.6, v.a)) * scale;
    const j = spine.indexOf(v), o = spine[Math.min(nV, j + 1)], w = spine[Math.max(0, j - 1)], pitch = -Math.atan2(o.y - w.y, o.u - w.u), M = S.mat(v.x, v.y, v.z, pitch + 0.05 * N(v.u * 3, 1), heading + 0.06 * N(v.u * 2.3, 5), 0.07 * N(v.u * 2.7, 9), 1), c = bc(v.g);
    b.add(VERT(), M.clone().multiply(S.mat(0, 0, 0, 0, 0, 0, r * 0.98, r * 0.98, 0.56 * scale)), c, { jitter: 0.05 });
    if (v.a > 0.14) {
      const hh = r * (1.2 + 1.5 * sm(0.2, 0.55, v.a) - 0.9 * sm(0.8, 0.95, v.a));
      b.add(blade(0.13 * scale, r * 0.75, 0.07 * scale, r * 0.62, hh, -hh * 0.42), M.clone().multiply(S.mat(0, r * 0.75, 0)), c);                     // the spine's fin, leaning back
      const tw = r * (1.6 - 0.5 * sm(0.75, 0.95, v.a)); for (const sd of [-1, 1]) b.add(blade(r * 0.6, 0.12 * scale, r * 0.85, 0.06 * scale, tw, 0), M.clone().multiply(S.mat(sd * r * 0.72, 0.02, 0, Math.PI / 2, sd * Math.PI / 2, 0)), c);   // and its two side wings
    }
    if (v.y - v.g < 0.8) obstacles.push({ x: v.x, z: v.z, r: r + 0.15 });
  }
  else b.add(S.tubeGeo(spine.map((v) => new THREE.Vector3(v.x, v.y, v.z)), spine.map((v) => (0.25 + 0.3 * v.a) * scale), 3, false), null, bone);
  // ribs: thirteen pairs from the middle of the spine, arching out and down into the sand; a few broken or fallen
  const nR = 13;
  for (let k = 0; k < nR; k++) {
    if (due()) { yield; pace.resume(); }
    const a = 0.42 + (k / (nR - 1)) * 0.36, v = spine[Math.round(a * nV)], span = (2.6 + 1.6 * Math.sin((k / (nR - 1)) * Math.PI)) * scale;
    for (const sd of [-1, 1]) {
      const broken = !far && rng() < 0.14, fallen = !far && !broken && rng() < 0.08, pts = [], rad = [];
      if (fallen) { // a loose rib lying in the sand beside the ribcage
        const [fx, fz] = W(v.u + (rng() - 0.5) * 2, sd * (span + 1.5 + rng() * 2)), ry = heading + (rng() - 0.5) * 1.2, g = G(fx, fz);
        for (let j = 0; j <= 4; j++) { const s = j / 4, l = (s - 0.5) * span * 1.6; pts.push(new THREE.Vector3(fx + Math.cos(ry) * l, g + 0.1 + 0.5 * Math.sin(s * Math.PI), fz - Math.sin(ry) * l)); rad.push(0.16 * scale); }
        b.add(boneTube(pts, rad, 6, F, 0.7), null, bc(g)); obstacles.push({ x: fx, z: fz, r: 0.5 });
        continue;
      }
      const end = broken ? 0.45 + rng() * 0.3 : 1, steps = far ? 4 : 7;
      let lx = 0, lz = 0, gy = 0;
      for (let j = 0; j <= steps; j++) {
        const s = (j / steps) * end, ww = sd * (0.4 + span * Math.sin(s * Math.PI * 0.62) / Math.sin(Math.PI * 0.62)), du = -0.6 * s * s * scale;
        const [x, z] = W(v.u + du, ww), g = G(x, z), y = mix(v.y, g - 0.25, Math.pow(s, 1.7)) + 0.9 * scale * Math.sin(s * Math.PI) * (1 - s);
        pts.push(new THREE.Vector3(x, y, z)); rad.push((0.215 + 0.05 * Math.sin(Math.min(1, s * 1.25) * Math.PI) - 0.06 * s + (j ? 0 : 0.06)) * scale); lx = x; lz = z; gy = g;
      }
      b.add(far ? S.tubeGeo(pts, rad, sides, true) : boneTube(pts, rad, sides, F, 0.7), null, bc(gy));
      if (!broken) obstacles.push({ x: lx, z: lz, r: 0.4 * scale });
      else { // the broken-off piece lies below
        const [px, pz] = W(v.u + (rng() - 0.5), sd * (span + 0.4)), g = G(px, pz), ry = rng() * TAU;
        b.add(boneTube([new THREE.Vector3(px - Math.cos(ry) * 1.3, g + 0.08, pz + Math.sin(ry) * 1.3), new THREE.Vector3(px, g + 0.35, pz), new THREE.Vector3(px + Math.cos(ry) * 1.2, g + 0.1, pz - Math.sin(ry) * 1.2)], [0.15, 0.18, 0.11], 5, F, 0.8), null, bc(g));
        obstacles.push({ x: px, z: pz, r: 0.45 });
      }
    }
  }
  // skull: a broad flat cranium with the long rostrum pointing forward, resting on the sand, and the two bowed jaws
  const head = spine[nV], su = head.u + 2.2 * scale, [sx, sz] = W(su, 0), sg = G(sx, sz);
  const SM = S.mat(sx, sg - 0.12 * scale, sz, 0.03, heading, 0.05, scale); b.add(skullGeo(far), SM, bc(sg), { jitter: 0.04 });
  if (!far) for (const sd of [-1, 1]) {
    b.add(S.blobGeo(0, 0.1, 3), SM.clone().multiply(S.mat(sd * 2.02, 0.62, 0.42, 0, sd * 0.4, 0, 0.34, 0.3, 0.42)), S.C('#5f5844'));                     // the eye's socket, under the brow
    b.add(S.blobGeo(0, 0.1, 5), SM.clone().multiply(S.mat(sd * 0.3, 1.28, 1.2, 0, 0, 0, 0.13, 0.12, 0.46)), S.C('#6d6550'));                            // the blowholes
  }
  for (let i = 0; i < 4; i++) { const [ox, oz] = W(su + i * 1.7 * scale, 0); obstacles.push({ x: ox, z: oz, r: (2.2 - i * 0.4) * scale }); }
  for (const sd of [-1, 1]) { // mandibles bow outward, lying on the sand
    const pts = [], rad = [];
    for (let j = 0; j <= (far ? 3 : 8); j++) {
      const s = j / (far ? 3 : 8), [x, z] = W(su - 1.5 * scale + s * 8.5 * scale, sd * (2.4 + 1.7 * Math.sin(s * Math.PI) - 1.6 * s) * scale), g = G(x, z);
      pts.push(new THREE.Vector3(x, g + 0.32 * scale + 0.35 * Math.sin(s * Math.PI) * scale, z)); rad.push((0.36 - 0.17 * s + 0.12 * Math.exp(-(((s - 0.14) / 0.09) ** 2))) * scale);
      if (!far && j % 2 === 0) obstacles.push({ x, z, r: 0.45 * scale });
    }
    b.add(far ? S.tubeGeo(pts, rad, sides, true) : boneTube(pts, rad, sides, new THREE.Vector3(0, 1, 0), 0.62), null, bc(G(...W(su, sd * 3))));
  }
  if (!far) { // flipper bones and a few loose vertebrae half buried
    for (const sd of [-1, 1]) {
      const [fx, fz] = W(spine[Math.round(0.78 * nV)].u, sd * 5.2 * scale), g = G(fx, fz);
      const lie = (u0, w0, u1, w1, r) => { const [ax, az] = W(u0, w0), [bx, bz] = W(u1, w1), P = [0, 0.18, 0.82, 1].map((t) => { const x = mix(ax, bx, t), z = mix(az, bz, t); return new THREE.Vector3(x, G(x, z) + r * 0.45, z); }); b.add(boneTube(P, [r, r * 0.62, r * 0.58, r * 0.9], 5, F, 0.9), null, bc(g)); };
      const u0 = spine[Math.round(0.78 * nV)].u, q = []; for (let i = 0; i < 4; i++) q.push([(rng() - 0.5) * 0.5, (rng() - 0.5) * 0.4, rng() - 0.5]);   // the flipper as it fell: the arm, two forearm bones, and four fingers
      lie(u0 + 0.9, sd * 4.5, u0 + 0.35, sd * 5.3, 0.24 * scale);
      for (const k of [0, 1]) lie(u0 + 0.3 - k * 0.32, sd * (5.45 - k * 0.12), u0 - 0.35 - k * 0.35 + q[k][0] * 0.3, sd * (6.4 - k * 0.1), 0.13 * scale);
      for (let i = 0; i < 4; i++) { const a = -1.15 - i * 0.24 + q[i][2] * 0.12, us = u0 - 0.55 - i * 0.18, ws = 6.62 - i * 0.12; for (let k = 0; k < (i === 0 || i === 3 ? 2 : 3); k++) { const d0 = k * 0.55, d1 = d0 + 0.46, c = Math.cos(a), e = Math.sin(a); lie(us + e * d0, sd * (ws + c * d0), us + e * d1, sd * (ws + c * d1), (0.085 - k * 0.015) * scale); } }
      obstacles.push({ x: fx, z: fz, r: 0.9 });
    }
    for (let i = 0; i < 5; i++) { const [px, pz] = W(-L / 2 - 1 - rng() * 4, (rng() - 0.5) * 5), g = G(px, pz); b.add(VERT(), S.mat(px, g + 0.06, pz, 0.5, rng() * 6, 0.3, 0.27 - i * 0.02, 0.25 - i * 0.02, 0.36), bc(g)); }
  }
  const [cx, cz] = W(0, 0);
  return { obstacles, centre: { x: cx, z: cz, y: G(cx, cz) }, skull: { x: sx, z: sz, y: sg } };
}

function skeletonSite(I, shp) {
  const P = shp.plan, th = P.thB - 0.17, s = Math.sin(th), c = Math.cos(th), H = shp.height;
  let d = shp.coast(c, s) - 70; while (d < shp.coast(c, s) && H(I.x + s * d, I.z + c * d) > 1.6) d += 1;   // back from the waterline, on dry sand
  return { x: I.x + s * (d - 6), z: I.z + c * (d - 6), heading: th + Math.PI / 2 + 0.25 };
}

export function* build(I, ctx) {
  const shp = shape(I), H = shp.height, P = shp.plan;
  const K = yield* S.beginIsland(I, shp, ctx, { extent: 400, cell: 2.5 });
  const { sc, rng, obstacles } = K;
  // the skeleton
  const site = skeletonSite(I, shp), skel = yield* skeleton(K.builder, rng, H, site.x, site.z, site.heading, 1, false, K.pace);
  obstacles.push(...skel.obstacles);
  const nearSkel = (x, z) => Math.hypot(x - skel.centre.x, z - skel.centre.z) < 22;
  yield 'skeleton';
  // the old jetty, a little along the beach towards home, with its broken end standing in the water
  const th = P.thB + 0.3, js = Math.sin(th), jc = Math.cos(th);
  let jd = shp.coast(jc, js) - 40; while (H(I.x + js * jd, I.z + jc * jd) > 0.55 && jd < 520) jd += 1;
  const jx = I.x + js * jd, jz = I.z + jc * jd;
  const dir = Math.abs(js) > Math.abs(jc) ? (js > 0 ? 'e' : 'w') : (jc > 0 ? 's' : 'n'), dv = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] }[dir];
  let len = 10; while (len < 40 && H(jx + dv[0] * len, jz + dv[1] * len) > -2.4) len += 1;
  const dk = yield* S.addDockSteps(K.builder, rng, H, jx - dv[0] * 4, jz - dv[1] * 4, dir, len + 4, { crates: false });
  K.walk.push(...dk.walk); K.docks.push(dk.dock); obstacles.push(...dk.obstacles);
  { const B = dk.dock.berth, own = K.floraClear; K.floraClear = (x, z, r) => { const a = -(x - B.x0) * B.dx - (z - B.z0) * B.dz, u = (x - B.x0) * B.dz - (z - B.z0) * B.dx; return (a > -2 && a < 18 && Math.abs(u) < 2.4 + r) || !!(own && own(x, z, r)); }; }   // (a way through the sea grape from the planks, 5 m wide)
  for (let i = 0; i < 5; i++) { // the old jetty went further once: leaning stumps of its posts
    const a = len + 4 + 2.5 + i * 3.2, x = jx - dv[0] * 4 + dv[0] * a + dv[1] * (i & 1 ? 1.1 : -1.1), z = jz - dv[1] * 4 + dv[1] * a - dv[0] * (i & 1 ? 1.1 : -1.1), g = H(x, z);
    S.cyl(K.builder, x, g - 0.3, z, 0.15, 1.4 + rng() * 0.9 - g * 0.2 - i * 0.15, S.C('#5a4a3c'), (rng() - 0.5) * 0.3, (rng() - 0.5) * 0.3, { jitter: 0.1 });
  }
  const nearDock = (x, z) => Math.hypot(x - jx, z - jz) < 9 || (Math.abs((x - jx) * dv[1] - (z - jz) * dv[0]) < 5 && ((x - jx) * dv[0] + (z - jz) * dv[1]) > -6 && ((x - jx) * dv[0] + (z - jz) * dv[1]) < len + 22);
  yield 'jetty';
  // dark basalt bluffs on the far side
  const { lines: cl } = yield* S.traceLines(H, I, 400, 3, K.pace, 0.6);
  const _nq = { d: 0, s: 0, i: 0 }, atMouth = (x, z, r) => shp.valleys.some((V) => V.near(x, z, _nq).d < V.W[_nq.i] + r);   // where a dry valley reaches the sea no face is hung across it
  const _in = [0, 0], onBench = (x, z) => { if (!LAND.benches.some((B) => Math.abs(angDiff(Math.atan2(x - I.x, z - I.z), B.th)) < B.w * 2)) return false; S.inland(H, x, z, _in, 1.2); return H(x + _in[0] * 4, z + _in[1] * 4) < 2.2; };   // nor out along the edge of a wave-cut platform (columns stand at the back of it: moorStones)
  const cliffs = yield* cliffFaces(cl, H, { pace: K.pace, minTop: 6, maxTop: 26, ds: 3, rows: 6, jag: 1.1, apron: 1.2, minRun: 6, gap: 0, seed: 8,   // (the kit's faces: no single slabs standing in a slope)
    bands: ['#4a4640', '#57524b', '#3e3a36', '#625c54'],
    lip: '#7d8a50', foot: '#2f2c2a', skip: (x, z) => shp.geo(x, z).beach > 0.15 || atMouth(x, z, 7) || onBench(x, z) });
  if (cliffs) K.group.add(cliffs);
  K.bluffLines = cl;   // for moorStones
  yield 'bluffs';
  const sw = yield* S.swashMesh(K.lines, H, { skip: (x, z) => nearDock(x, z) || shp.geo(x, z).bluff > 0.5, pace: K.pace }); if (sw) K.group.add(sw);
  yield 'swash';
  const ob0 = obstacles.length;
  yield* S.dressShore(sc, K.lines, { rng, H, obstacles, anchors: K.anchors, skip: (x, z) => nearDock(x, z) || nearSkel(x, z), rocks: 0.9, rockBias: 0.2, rockSize: 1.3, wrack: 1, pools: 0.6,
    rockCols: ['#4e4a46', '#5d5852', '#3f3c3a', '#6a645c'], shellCols: ['#efe9dc', '#d8ccb8', '#c4b8cc'], grass: 'dunegrass', grassH: 1.2, grassK: 0.6, seed: 8 });
  // dressShore leaves a collider where a rock was refused (a cliff edge): none of those by the foot of the climb to the tropicbirds (nestclimb.js)
  for (let i = obstacles.length - 1; i >= ob0; i--) if (Math.hypot(obstacles[i].x - 1017.5, obstacles[i].z - 5777) < obstacles[i].r + 3) obstacles.splice(i, 1);
  yield 'shore';
  // dunes and moorland
  const box = { x0: I.x - 380, x1: I.x + 380, z0: I.z - 380, z1: I.z + 380 };
  yield* S.scatterLand(sc, rng, box, 1500, 18000, H, (x, z, h) => {
    if (h < 1.2 || nearDock(x, z) || nearSkel(x, z)) return null; const g = shp.geo(x, z), sl = S.slopeAt(H, x, z); if (sl > 0.7) return null;
    if (h < 7 && g.beach > 0.3) return rng() < 0.85 ? { key: 'dunegrass', ry: rng() * TAU, s: 0.8 + rng() * 0.6 } : null;
    const r = rng(); return { key: r < 0.6 ? 'tussock' : r < 0.85 ? 'grass' : 'flowers', ry: rng() * TAU, s: 0.8 + rng() * 0.6 };
  }, undefined, { bias: (x, z) => 0.35 + 0.65 * sm(0.25, -0.2, N(x * 0.012 + 4, z * 0.012 - 1)) });   // Phase 9: grass in the open, heath and gorse in their own patches
  const heathy = (x, z) => sm(-0.15, 0.3, N(x * 0.012 + 4, z * 0.012 - 1));
  yield 'grass';
  yield* S.scatterLand(sc, rng, box, 520, 10000, H, (x, z, h) => {
    if (h < 6 || S.slopeAt(H, x, z) > 0.5) return null; const r = rng();
    return { key: r < 0.5 ? 'heath' : r < 0.85 ? 'gorse' : 'shrubB', ry: rng() * TAU, s: 0.7 + rng() * 0.6 };
  }, undefined, { bias: (x, z) => 0.08 + 0.92 * heathy(x, z), clump: 0.6 });
  yield 'shrubs';
  const trees = [];
  yield* S.scatterLand(sc, rng, box, 70, 8000, H, (x, z, h) => {
    if (h < 6 || S.slopeAt(H, x, z) > 0.45 || N(x * 0.01, z * 0.01) < -0.1) return null;   // in a few sheltered clumps
    trees.push({ x, z, y: h, s: 1 }); obstacles.push({ x, z, r: 0.45 });
    return { key: rng() < 0.6 ? 'windtree' : 'deadtree', ry: P.thB + Math.PI / 2 + (rng() - 0.5) * 0.4, s: 0.8 + rng() * 0.5 };   // all bent the same way by the wind
  });
  yield* S.scatterLand(sc, rng, box, 150, 8000, H, (x, z, h) => {
    if (h < 3 || nearSkel(x, z)) return null; const s = 0.5 + Math.pow(rng(), 2) * 2.4; if (s > 0.8) obstacles.push({ x, z, r: s * 0.8 });
    return { key: rng() < 0.5 ? 'rockA' : rng() < 0.5 ? 'rockB' : 'slab', ry: rng() * TAU, s, dy: -s * 0.3, c: S.C(rng() < 0.5 ? '#5a5650' : '#6b655d') };
  }, undefined, { clump: 0.85, clumpR: 9, bias: (x, z) => 0.15 + 0.85 * sm(0.45, 0.75, ridged(x * 0.008 + 2, z * 0.008 - 5)) });   // Phase 9: outcrops in clusters on the rises
  yield 'trees';
  yield* rockPools(K, LAND.pools, (x, z) => nearDock(x, z) || nearSkel(x, z));   // streams.js: pools on the wave-cut platforms
  yield* streamsBuild(K);                                                       // streams.js: Spring cut
  K.updaters.push(S.birds(K.group, 9, { x: skel.centre.x, z: skel.centre.z, y: 22, r: 45, spread: 8 }, rng));
  K.anchors.skeleton = { x: skel.centre.x, y: skel.centre.y, z: skel.centre.z, heading: site.heading, skull: skel.skull };
  K.anchors.jetty = dk.end;
  yield* settleRocks(K);                                                               // islands/landform.js: no rock left buried in the reworked ground
  K.landmarks.push({ name: 'Whale skeleton', x: skel.centre.x, y: skel.centre.y + 5, z: skel.centre.z }, { name: 'Old jetty', x: dk.end.x, y: 1.2, z: dk.end.z });
  yield* dropOverCuts(K);          // islands/landform.js: nothing left standing in the air over a cliff-dive pool or a carve
  S.onFinishIsland(moorStones);   // after flora.js's own (it is put on the list when the first island is built, by then flora.js is on it)
  return yield* S.finishIsland(K, null);
}

/** Far version: surf, a few wind-bent trees and the skeleton's silhouette (ribs as thin arches). */
export function buildFar(I, ctx) {
  const shp = shape(I), H = shp.height, { lines } = S.runToEnd(S.traceLines(H, I, 400, 12));
  const site = skeletonSite(I, shp), b = new S.Builder(8);
  S.runToEnd(skeleton(b, () => 0.5, H, site.x, site.z, site.heading, 1, true));
  const m = new THREE.Mesh(b.geometry(), S.mats().solid); m.name = 'far-skeleton';
  // the far trees, and the biggest rocks, where the near ones stand (islands-extra/far-stands.js): as many as before (Phase 14, I-11), but in the
  // same few groves, not strewn along the whole rim
  return addFarLand(S.runToEnd(S.farIsland(I, shp, { lines, surfDs: 18, extra: [m, farStands(I, H)], fur: false })), I, H, WORKED);
}
