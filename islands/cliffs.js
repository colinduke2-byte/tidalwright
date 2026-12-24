// Gullhaven: the largest island. White chalk cliffs all round, sea stacks off the cliffs, grassy rolling uplands with
// gorse and heath, and one deep sheltered harbour bay facing home with a shingle beach at its head and a broad combe
// behind it where the town stands (town.js builds the quay and the houses). Gulls wheel over the cliffs.
import * as THREE from 'three';
import { NUM } from '../regs.js';
import { TAU, N, noises, fbmIn, sm, mix, angDiff, profile, edgeBlend, waterline, mulberry } from './common.js';
import * as S from '../shore.js';
import { KEEP, LANDFORMS, keepWeight, openLand, worn, strata } from './landform.js';   // Phase 8 land rework (landforms)

// Phase 8 land rework: chalk in beds with dark flint seams wherever the ground is steep (the white cliffs themselves are
// shore.js cliff meshes; this is the combes, the cliff tops and the slopes the tiles draw). Paint only: the shape is as it was.
export const LAND = { strata: { bands: ['#ebe8de', '#e3dfd3', '#eeebe2', '#dcd7c8', '#e8e4d8'], spacing: 1.7, tilt: [0.25, 0.4], face: [0.76, 0.5], minH: 2.5, k: 0.8 } };
import { cliffFaces } from '../cliff-kit.js';
import { rockTint } from '../rock-kit.js';
import { makeGroundPainter } from '../ground-paint.js';
import { gullShape, gullBuild, gullFar } from '../islands-extra/gullhaven.js';   // Phase 4 (agent T): sea arches, tide-gate cave
import { LAND as WORKED } from '../islands-extra/land-gullhaven.js';
import { streamShape, streamsBuild } from '../streams.js';
import { keepClear } from '../town-plan.js';   // the layout wave (W1): the town's ground, kept clear of scatter

const cliffSea = profile([[0, -0.6], [7, -2.6], [30, -10], [110, -24], [300, -46]]);
const baySea = profile([[0, -0.3], [18, -2.6], [60, -6.5], [160, -9.5], [320, -16]]);

function plan(I) {
  const thB = Math.atan2(-I.x, -I.z);                      // the harbour faces home
  const coast = (c, s, dB) => { NUM[0] = c; NUM[1] = s; NUM[2] = dB; coastIn(); return NUM[0]; };
  const coastIn = () => { const c = NUM[0], s = NUM[1], dB = NUM[2]; NUM[0] = c * 1.2 + 5; NUM[1] = s * 1.2 - 3; NUM[2] = c * 3.1 - 2; NUM[3] = s * 3.1 + 4; noises(2); NUM[0] = 430 + 48 * NUM[0] + 18 * NUM[1]
    - 235 * Math.exp(-(dB * dB) / (2 * 0.2 * 0.2)) + 34 * Math.exp(-(((Math.abs(dB) - 0.42) / 0.12) ** 2)); };
  const stacks = [[1.25, 46, 9, 30], [1.38, 82, 6.5, 22], [2.55, 52, 10, 34], [3.95, 38, 7, 20], [4.08, 66, 8.5, 27], [5.1, 44, 6, 18]].map(([a, off, r, h]) => {
    const th = thB + a, c = Math.cos(th), s = Math.sin(th), R = coast(c, s, angDiff(th, thB)) + off;
    return { x: I.x + s * R, z: I.z + c * R, r, h, th };
  });
  const bc = Math.cos(thB), bs = Math.sin(thB);
  // p14 (I-15): the outline is no smooth kidney. Coves bite into the open coast and two headlands stand out, away from the harbour
  // and the stacks' bearings; the windward cliffs stand higher. Both fade to nothing inside every kept place (landform.js KEEP).
  const W = 1.2;   // atlas.js CLIMATE.prevailingDir: the wind's FROM bearing
  const bends = [[0.95, -46, 0.05], [1.75, 34, 0.11], [2.25, -38, 0.045], [3.3, -52, 0.06], [3.62, 30, 0.09], [4.45, -40, 0.05], [5.45, 26, 0.1]].map(([a, k, w]) => ({ th: thB + a, k, w }));
  // (gap: about |angDiff| with no sines, to tell a bearing that is well clear of a stack's or a cove's, where the exact one changes nothing: a factor of 1, a term of 0.
  // One point asks for pinned() up to four times with the same bearing: the last answer is kept.)
  const gap = (a, b) => { const d = a - b; return Math.abs(d - TAU * Math.round(d / TAU)); };
  let pinTh = NaN, pin = 0;
  const pinned = (th) => {
    if (th === pinTh) return pin; const q = gap(th, thB); let p = q > 1.001 ? 1 : q < 0.749 ? 0 : sm(0.75, 1.0, Math.abs(angDiff(th, thB)));
    if (p > 0) for (let i = 0; i < stacks.length; i++) { const k = stacks[i].th; if (gap(th, k) < 0.141) p *= sm(0.05, 0.14, Math.abs(angDiff(th, k))); }
    pinTh = th; pin = p; return p;
  };
  const bend = (th) => { let v = 0; for (let i = 0; i < bends.length; i++) { const b = bends[i]; if (gap(th, b.th) > 3.01 * b.w) continue; const e = angDiff(th, b.th) / b.w; if (e > -3 && e < 3) v += b.k * Math.exp(-e * e); } return v * pinned(th); };
  // the open cliffs are cut by the sea into buttresses with narrow clefts between them, 25 to 60 m apart
  const teeth = (c, s) => { NUM[0] = c * 15 + 3; NUM[1] = s * 15 - 8; NUM[2] = c * 34 - 6; NUM[3] = s * 34 + 2; noises(2); const a = Math.abs(NUM[0]), b = Math.abs(NUM[1]); return 2.6 - 6.4 * Math.max(0, 1 - a * 4) - 1.6 * Math.max(0, 1 - b * 3.4); };
  const windward = (th) => Math.max(0, Math.cos(th - W)) * pinned(th);
  return { thB, coast, coastIn, stacks, bc, bs, Rh: coast(bc, bs, 0), bend, teeth, pinned, windward };   // Rh: the bay head's distance from the centre along the axis
}

// The combe's surface: behind = metres inland of the bay head (negative: out along the inlet), l = metres across the axis,
// up = the downs' height there as if there were no bay. A floor that rises gently and then climbs to the downs about 300 m
// in, and sides that rise over about 120 m (a slope of 0.3 to 0.4: room for the town to climb the hill).
function combeIn() {   // (x, z, behind, l, up in NUM[0..4], the answer in NUM[0]: regs.js)
  const x = NUM[0], z = NUM[1], behind = NUM[2], l = NUM[3], up = NUM[4];
  NUM[0] = x * 0.006 + 4; NUM[1] = z * 0.006 - 2; NUM[2] = x * 0.017; NUM[3] = z * 0.017; noises(2);
  const n1 = NUM[1], b = Math.max(0, behind), al = Math.abs(l + 20 * NUM[0]);
  const floor = 0.9 + 0.04 * b + up * 0.94 * sm(40, 300, b) + 1.4 * n1 * sm(15, 70, b);
  const w0 = mix(40, 26, sm(0, 260, b)), w1 = mix(165, 120, sm(0, 260, b));
  NUM[0] = mix(floor, Math.max(floor, up), Math.pow(sm(w0, w1, al), 1.2));
}

export function shape(I) {
  const P = plan(I), R = I.r * 1.6;
  const way = [{ r: 8, pts: [[-1448, -3111], [-1427, -3129], [-1403, -3141], [-1391, -3144], [-1386, -3172], [-1386, -3200], [-1384, -3213], [-1364, -3234], [-1345, -3253], [-1333, -3261], [-1320, -3266], [-1306, -3266], [-1295, -3259], [-1269, -3251], [-1243, -3260], [-1228, -3274]] }];   // the trail up to the lookout (gullhaven.js plans it on this ground)
  const _g = {}, look = [{ x: I.x + 382, z: I.z + 55, r: 62 }], open = LANDFORMS.on ? openLand(I, WORKED, { more: look, lines: way }) : null, firm = LANDFORMS.on ? openLand(I, WORKED, { pad: 1, fade: 7, cell: 4, more: look, lines: way }) : null;   // look: the town's lookout on the east headland (town.js finds it by the ground); clear of the worked land for hill relief, and for the cliffs' edge
  function geo(x, z) {
    const u = x - I.x, v = z - I.z, d = Math.hypot(u, v) + 1e-6, s = u / d, c = v / d;
    const dB = Math.atan2(s * P.bc - c * P.bs, c * P.bc + s * P.bs);   // angle from the bay axis
    const th = Math.atan2(s, c), kw = LANDFORMS.on ? keepWeight(KEEP.cliffs, x, z) : 0;
    _g.kw = kw; _g.th = th; _g.lift = kw * P.windward(th);
    _g.d = d; _g.dB = dB; NUM[0] = c; NUM[1] = s; NUM[2] = dB; P.coastIn(); const cr = NUM[0]; _g.cr = cr + kw * P.bend(th) + (kw > 0 && d > 250 ? kw * P.pinned(th) * firm(x, z) * P.teeth(c, s) : 0); _g.bay = Math.exp(-(dB * dB) / (2 * 0.26 * 0.26)); _g.wide = Math.exp(-(dB * dB) / (2 * 0.5 * 0.5)); return _g;
  }
  // The downs: rolling chalk upland. A few broad hills, and dry valleys running out to the coast, so the cliff top rises and
  // falls along the shore (a row of 'sisters') instead of standing level like a table.
  const hills = [[2.55, 170, 330, 26], [-2.15, 240, 260, 20], [Math.PI, 40, 300, 10], [1.2, 290, 200, 12]].map(([a, d, r, hh]) => {
    const th = P.thB + a; return { x: I.x + Math.sin(th) * d, z: I.z + Math.cos(th) * d, r, h: hh };
  });
  const downs = (x, z, t) => { NUM[0] = x; NUM[1] = z; NUM[2] = t; downsIn(); return NUM[0]; };   // (regs.js: numbers handed on without garbage)
  function downsIn() {
    const x = NUM[0], z = NUM[1], t = NUM[2]; NUM[0] = x * 0.004 + 1; NUM[1] = z * 0.004; fbmIn(3); const f = NUM[0], th = Math.atan2(x - I.x, z - I.z);
    NUM[0] = x * 0.02; NUM[1] = z * 0.02; NUM[2] = Math.cos(th) * 2 + 9; NUM[3] = Math.sin(th) * 2 - 3; NUM[4] = x * 0.005 + 3; NUM[5] = z * 0.005 - 8; NUM[6] = x * 0.013 - 5; NUM[7] = z * 0.013 + 2; noises(4);
    const n0 = NUM[0], wob = 0.5 * NUM[1], mea = 2.2 * NUM[2] + 1.2 * NUM[3];   // the valleys wander
    let h = 22 + 10 * f + 12 * sm(20, 300, t) + 3 * n0;
    for (let i = 0; i < hills.length; i++) { const k = hills[i]; const e = Math.hypot(x - k.x, z - k.z); if (e < k.r) { const q = 1 - e / k.r; h += k.h * q * q * (3 - 2 * q); } }
    const dry = Math.pow(Math.max(0, Math.sin(th * 9 + wob * 3 + mea)), 3);             // dry valleys, about 9 round the island
    NUM[0] = h - (14 + 8 * wob) * dry * sm(280 + 80 * wob, 30, t);
  }
  // The land inland of the coast line: t metres in from the waterline; bay and wide are the bay weights (see geo).
  function landIn() {   // (x, z, t, bay, wide, lift in NUM[0..5], the answer in NUM[0])
    const x = NUM[0], z = NUM[1], t = NUM[2], bay = NUM[3], wide = NUM[4], lift = NUM[5]; void x; void z; downsIn();
    const plateau = NUM[0] + 12 * lift * sm(0, 25, t) * sm(220, 60, t);   // the windward cliffs stand higher, the downs behind them as they were
    const cliff = plateau * Math.pow(sm(0, mix(9, 4.5, lift), t), mix(0.55, 0.4, lift));
    const vale = 0.03 * t + plateau * sm(40, 320, t + 120 * (1 - wide)) * 0.95;   // shingle beach, then a broad valley up to the downs
    NUM[0] = mix(cliff, Math.min(vale, cliff), Math.max(bay, sm(0.25, 0.8, wide) * sm(0, 25, t)));
  }
  // Rain has worn the downs: narrow gullies running to the cliff edge (each leaves a notch in the white face) and, round the harbour, down the
  // combe's sides to its floor, with broad spurs between. 0 on a spur to 1 in a gully's line; never under a plot, a wall, a yard, a way or a kept place.
  const wear = (x, z, g) => { NUM[0] = x; NUM[1] = z; wearIn(g); return NUM[0]; };
  function wearIn(g) {
    const x = NUM[0], z = NUM[1], q = g.kw > 0 ? g.kw * open(x, z) : 0; if (q < 0.01) { NUM[0] = 0; return; }
    const dx = x - I.x, dz = z - I.z, l = dx * P.bc - dz * P.bs, behind = P.Rh - dx * P.bs - dz * P.bc, al = Math.abs(l), cb = behind > -160 ? sm(0.12, 0.5, g.wide) * sm(330, 230, al) : 0;
    let w = cb < 1 ? worn(dx, dz, g.d, 11, 3.7) * (1 - cb) * sm(30, 120, g.d) : 0;
    if (cb > 0) { const n = 0.7 * N(x * 0.011 + 6, z * 0.011 - 1), v = Math.max(0, 1 - 2.6 * Math.abs(N(behind * 0.021 + n, l > 0 ? 5.3 : -4.1))); w += cb * v * Math.sqrt(v) * sm(35, 90, al); }
    NUM[0] = q * w;
  }
  const combeCut = () => {   // (h, x, z, behind, l, al, up in NUM[0..6], the answer in NUM[0])
    const h = NUM[0], x = NUM[1], z = NUM[2], behind = NUM[3], l = NUM[4], al = NUM[5], up = NUM[6];
    NUM[0] = x; NUM[1] = z; NUM[2] = behind; NUM[3] = l; NUM[4] = up; combeIn(); const c = NUM[0], k = 6, e = Math.max(k - Math.abs(h - c), 0) / k;
    NUM[0] = mix(h, Math.min(h, c) - e * e * k * 0.25, sm(-110, -20, behind) * sm(330, 260, al));
  };
  function height(x, z) {
    const dx = x - I.x, dz = z - I.z; if (dx * dx + dz * dz > R * R) return null;
    const g = geo(x, z), s = g.d - g.cr, bay = sm(0.2, 0.75, g.bay);
    let h;
    if (s < 0) {
      NUM[0] = x; NUM[1] = z; NUM[2] = -s; NUM[3] = bay; NUM[4] = g.wide; NUM[5] = g.lift; landIn(); h = NUM[0];
      // The combe: the bay head opens into a broad valley that climbs to the downs, laid out in metres along and across the bay
      // axis and cut into the land with a smooth minimum (the old blend was by angle from the island centre, so the valley
      // pinched into a slot canyon behind the town, and the inlet's banks stood like walls round the beach).
      const a = dx * P.bs + dz * P.bc, l = dx * P.bc - dz * P.bs, behind = P.Rh - a, al = Math.abs(l);
      if (behind > -110 && al < 330) {
        NUM[0] = x; NUM[1] = z; NUM[2] = 430 - g.d; downsIn(); const up = NUM[0];
        if (behind > 0) h = mix(h, up, sm(0, 50, behind) * sm(300, 200, al));   // inland of the head the combe alone shapes the ground
        NUM[0] = h; NUM[1] = x; NUM[2] = z; NUM[3] = behind; NUM[4] = l; NUM[5] = al; NUM[6] = up; combeCut(); h = NUM[0];
      }
      if (h > 5) { NUM[0] = x; NUM[1] = z; wearIn(g); h -= NUM[0] * Math.min(11, 0.4 * (h - 4)) * sm(5, 16, h); }
    } else {
      NUM[0] = x * 0.04; NUM[1] = z * 0.04; noises(1); const n04 = NUM[0];
      h = mix(cliffSea(s) + 0.8 * n04 * sm(3, 20, s), baySea(s), bay);
      h = waterline(h, s, mix(4, 12, bay), mix(0.12, 0.06, bay));   // no lip at the waterline: the beach runs on under the water
      // the combe's cut runs on under the water and dies out down the slope: where it ended at the coast line it left a wall of sand
      // under water, up to a metre high, round the harbour, that nobody could wade over
      if (s < 18) { const behind = P.Rh - dx * P.bs - dz * P.bc, l = dx * P.bc - dz * P.bs, al = Math.abs(l);
        if (behind > -110 && al < 330) { NUM[0] = x; NUM[1] = z; NUM[2] = 430 - g.d; downsIn(); const up = NUM[0]; NUM[0] = h; NUM[1] = x; NUM[2] = z; NUM[3] = behind; NUM[4] = l; NUM[5] = al; NUM[6] = up; combeCut(); h = mix(NUM[0], h, sm(2, 18, s)); } }
      if (g.lift > 0.05 && s < 34) {   // p14 (I-15): a wave-cut platform at the foot of the windward cliffs, awash at low water
        NUM[0] = x * 0.11 + 1; NUM[1] = z * 0.11 - 4; NUM[2] = x * 0.5; NUM[3] = z * 0.5; noises(2); const lv = -0.35 + 0.25 * NUM[0] + 0.12 * NUM[1] - 1.6 * sm(16, 34, s + 6 * n04);
        h = Math.max(h, mix(h, lv, sm(0.05, 0.4, g.lift) * sm(34, 22, s)));
      }
    }
    for (let i = 0; i < P.stacks.length; i++) { // sea stacks: steep columns (the meshes carry the look)
      const k = P.stacks[i], ex = x - k.x, ez = z - k.z, e2 = ex * ex + ez * ez; if (e2 > (k.r + 16) ** 2) continue;
      const e = Math.sqrt(e2); h = Math.max(h, mix(-2.5, k.h, sm(k.r + 1.5, k.r - 1.5, e)), -1.2 - 0.1 * (e - k.r));
      if (e < k.r + 9) h = Math.max(h, -0.7 + 0.35 * N(x * 0.3 + i, z * 0.3) - 0.12 * Math.max(0, e - k.r));   // the base apron: fallen blocks, awash
    }
    return edgeBlend(h, g.d, I.r);
  }
  const paint = makeGroundPainter({ sand: '#ddd0b4', sandHi: '#e8decb', wet: '#a99b80', shallow: '#d6caa8', reef: '#bfb294', deep: '#868c86',
    grass: '#86b85e', grassDark: '#5e9a4a', grassLight: '#b4d47a', rock: '#e6e1d3', rockDark: '#c9c2b0', soil: '#9a8564', dry: '#b3ae70', wrack: '#6e6754',
    beach: 10, beachMax: 2.8, rockSlope: 0.66 });
  const heathC = S.C('#8a8452'), path = S.C('#b8a684'), tc = new THREE.Color();
  const STRATA = strata({ ...LAND.strata, bands: LAND.strata.bands.map((c) => S.C(c)) });
  function color(x, z, h, ny, out) {
    paint(x, z, h, ny, out);
    // the harbour banks (not the head beach): the turf runs down to about 0.7 m above the sea (higher than the swash climbs: its foam lay on the grass), leaving a narrow strand,
    // so the tide's wet band shows as a strip at the water and not as a wide grey foreshore under the street
    if (h > 0.25 && h < 2.5) { const g = geo(x, z), bank = sm(0.25, 0.6, g.bay) * sm(0.06, 0.16, Math.abs(g.dB));
      if (bank > 0) out.lerp(paint(x, z, h + 2.5, ny, tc), bank * sm(0.52, 0.92, h + 0.15 * N(x * 0.3, z * 0.3)) * sm(0.6, 0.8, ny)); }
    if (h > 12) out.lerp(heathC, sm(0.25, 0.7, N(x * 0.012 + 7, z * 0.012)) * 0.45 * (ny > 0.8 ? 1 : 0));   // heath on the uplands
    if (LANDFORMS.on && h > 2.5 && ny < 0.76) STRATA(x, z, h, ny, out, keepWeight(KEEP.cliffs, x, z));
    return out;
  }
  return gullShape(I, streamShape(I, { height, color, plan: P, geo, wear: (x, z) => wear(x, z, geo(x, z)) }));   // streams.js: the bourne in the valley west of the harbour mouth
}

/** The notch where the bourne goes over the cliff: no cliff face is hung across it. */
const atMouth = (shp, x, z) => (shp.streams || []).some((C) => C.falls.some((F) => Math.hypot(x - F.x, z - F.z) < 6.5));

const STACK_FORMS = [{ lean: 0.12, taper: 0.3, notch: 0 }, { lean: 0, taper: 0.55, notch: 0 }, { lean: 0.05, taper: 0.2, notch: 0.42 }, { lean: -0.1, taper: 0.35, notch: 0 }, { lean: 0, taper: 0.15, notch: 0.6 }, { lean: 0.16, taper: 0.45, notch: 0 }];
const P_STACKS_I = (k) => Math.round(Math.abs(k.th * 7.3)) ;   // a stable index from the stack's bearing
function* stackMesh(b, rng, k, H, pace) { // a chalk column in strata, ledges and a grassy cap with guano streaks
  const bands = [S.C('#ece7da'), S.C('#d9d2c2'), S.C('#f4f0e6'), S.C('#c8c0ad')], cap = S.C('#7da858'), tc = new THREE.Color();
  const layers = Math.ceil((k.h + 3) / 2.6);
  // p14 (I-15): each stack its own form (by its place in the plan, so it is the same every visit): some lean seaward, some taper to
  // a point, one is notched where the sea has cut a band out of it; a wide apron of fallen blocks at the foot
  const form = STACK_FORMS[P_STACKS_I(k) % STACK_FORMS.length], lx = Math.sin(k.th), lz = Math.cos(k.th);
  const apron = S.blobGeo(1, 0.3, k.x * 0.03, -0.6);
  b.add(apron, S.mat(k.x, -0.9, k.z, 0, k.x * 0.1, 0, k.r * 1.55, 0.9, k.r * 1.4), (v) => tc.copy(bands[3]).multiplyScalar(0.8 + 0.1 * N(v.x * 0.5, v.z * 0.5)), { jitter: 0.1 });
  apron.dispose();
  for (let i = 0; i < layers; i++) {
    const y = -3 + i * 2.6, f = i / layers, top = i === layers - 1;
    const notch = form.notch && Math.abs(f - form.notch) < 0.09 ? 0.62 : 1;
    const r = k.r * (1.08 - form.taper * f + 0.1 * N(i * 0.7, k.x * 0.01)) * notch, lean = form.lean * k.h * f * f;
    const geo = S.blobGeo(1, 0.16, i * 3.7 + k.x * 0.01, -0.9);
    b.add(geo, S.mat(k.x + lx * lean + (rng() - 0.5) * 0.8, y + 1.3, k.z + lz * lean + (rng() - 0.5) * 0.8, 0, rng() * TAU, 0, r, top ? 1.6 : 1.55, r * (0.85 + rng() * 0.2)),
      (v) => (top && v.y > y + 2.0 ? cap : tc.copy(bands[i % 4]).multiplyScalar(0.92 + 0.1 * N(v.x * 0.4, v.y * 0.6))), { jitter: 0.06 });
    geo.dispose(); if (pace.due()) { yield; pace.resume(); }
  }
  void H;
}

export function* build(I, ctx) {
  const shp = shape(I), H = shp.height, P = shp.plan;
  const K = yield* S.beginIsland(I, shp, ctx, { extent: 560, cell: 3 });
  const { sc, rng, obstacles } = K;
  // harbour: the town's stone quay (town.js) is the one landing; the old wooden dock and the two sheds at the bay head are gone.
  // The head beach and the quay are found the way town.js finds them, so the shore dressing keeps clear and the map's dock icon sits on the berth.
  let hx = I.x + P.bs * 150, hz = I.z + P.bc * 150;                     // walk out along the axis to the beach
  for (let i = 0; i < 300 && H(hx, hz) > 0.55; i++) { hx += P.bs; hz += P.bc; }
  const dir = Math.abs(P.bs) > Math.abs(P.bc) ? (P.bs > 0 ? 'e' : 'w') : (P.bc > 0 ? 's' : 'n'), dv = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] }[dir];
  const W = (u, v) => ({ x: hx + P.bs * u + P.bc * v, z: hz + P.bc * u - P.bs * v });
  let qv = -4; for (let i = 0; i < 60 && (() => { const w = W(68, qv); return H(w.x, w.z) <= 0.45; })(); i++) qv -= 2;
  const qs = W(68, qv - 3), toC = W(68, 0);
  const qd = Math.abs(toC.x - qs.x) > Math.abs(toC.z - qs.z) ? [Math.sign(toC.x - qs.x), 0] : [0, Math.sign(toC.z - qs.z)];
  let qlen = 10; while (qlen < 30 && H(qs.x + qd[0] * qlen, qs.z + qd[1] * qlen) > -3.4) qlen += 1;
  qlen += 4;
  const quayMid = { x: qs.x + qd[0] * qlen / 2, z: qs.z + qd[1] * qlen / 2 };
  K.docks.push({ x: quayMid.x, z: quayMid.z, y: 1.35, heading: Math.atan2(qd[0], qd[1]) });
  const nearQuay = (x, z) => Math.abs((x - qs.x) * qd[1] - (z - qs.z) * qd[0]) < 7 && ((x - qs.x) * qd[0] + (z - qs.z) * qd[1]) > -6 && ((x - qs.x) * qd[0] + (z - qs.z) * qd[1]) < qlen + 6;
  // the town's waterfront: the head beach and both banks out past the quay (the street runs along them; a boulder there blocks the townsfolk)
  const nearDock = (x, z) => { const u = (x - hx) * P.bs + (z - hz) * P.bc, v = (x - hx) * P.bc - (z - hz) * P.bs; return u > -20 && u < 110 && Math.abs(v) < 75; };
  yield 'harbour';

  // sea stacks
  for (const k of P.stacks) { yield* stackMesh(K.builder, rng, k, H, K.pace); if (K.pace.due()) { yield; K.pace.resume(); } }
  yield 'stacks';
  // cliff faces along the steep coast (not in the bay), from a contour just above the waterline
  const { lines: cl } = yield* S.traceLines(H, I, 560, 3, K.pace, 0.6);
  const cliffs = yield* cliffFaces(cl, H, { pace: K.pace, minTop: 4, steep: 0.6, ds: 3.2, rows: 9, jag: 1.5, ledge: 0.75, minRun: 5, gap: 3, taper: 4, seed: 5,
    skip: (x, z) => shp.geo(x, z).bay > 0.8 || atMouth(shp, x, z) || P.stacks.some((k) => Math.hypot(x - k.x, z - k.z) < k.r + 6) });
  if (cliffs) K.group.add(cliffs);
  { // p14 (I-15): fallen chalk at the foot of the windward cliffs, big bedded blocks on the wave-cut platform (their own random sequence)
    const fr = mulberry(5309), cp = yield* S.coastPointsG(cl, H, 4, 6, K.pace);
    for (let i = 0; i < cp.length; i += 4) {
      const x0 = cp[i], z0 = cp[i + 1], nx = cp[i + 2], nz = cp[i + 3], g = shp.geo(x0, z0); if (g.lift < 0.3 || fr() > 0.55) continue;
      if (H(x0 + nx * 6, z0 + nz * 6) - H(x0, z0) < 4) continue;   // only under a real face (coastPoints' normal points inland)
      const d = 1.5 + fr() * 9, x = x0 - nx * d + (fr() - 0.5) * 3, z = z0 - nz * d + (fr() - 0.5) * 3, h = H(x, z);
      if (h < -1.6 || h > 1.2 || P.stacks.some((k) => Math.hypot(x - k.x, z - k.z) < k.r + 6)) continue;
      const sz = 0.9 + Math.pow(fr(), 1.5) * 2.6; obstacles.push({ x, z, r: sz * 0.9 });
      sc.addOn(H, fr() < 0.6 ? 'limeA' : 'limeB', x, z, { ry: fr() * TAU, s: sz, sy: 0.55 + fr() * 0.35, sink: 0.3, c: rockTint('limestone', fr, 0.7) });
    }
  }
  yield 'cliffs';
  const inBay = (x, z) => shp.geo(x, z).bay > 0.3;
  const sw = yield* S.swashMesh(K.lines, H, { skip: (x, z) => nearQuay(x, z) || !inBay(x, z), pace: K.pace }); if (sw) K.group.add(sw);
  yield 'swash';
  // the shore rocks are fallen chalk: bedded blocks and broken slabs with flint nodules (rock-kit limestone, washed pale), a third of each buried
  yield* S.dressShore(sc, K.lines, { rng, H, obstacles, anchors: K.anchors, skip: nearDock, rocks: 1, rockBias: 0.3, rockSize: 1.3, wrack: 0.8, pools: 0.7,
    rockKit: ['limeA', 'limeB', 'limeA'], rockSink: 0.35, rockCols: ['#fbf9f2', '#efece2', '#e2ded2', '#f6f3ea'], shellCols: ['#f2efe6', '#e6d9c8', '#c9c2d8'], grass: 'tussock', grassH: 1.6, grassK: 0.4, seed: 5 });
  // flints washed out of the chalk: dark nodules in patches on the shingle, a few with a white crust, and small chalk lumps among them
  const flintR = mulberry(5123), fl = yield* S.coastPointsG(K.lines, H, 3, 6, K.pace), FLINT = ['#3b3a3e', '#4a4744', '#2f3034', '#5a5650'].map((c) => S.C(c));
  for (let i = 0; i < fl.length; i += 4) {
    if (K.pace.due()) { yield; K.pace.resume(); }
    if (flintR() > 0.3) continue;
    const d = 1 + flintR() * 6, x = fl[i] + fl[i + 2] * d, z = fl[i + 1] + fl[i + 3] * d, h = H(x, z);
    if (h < 0.15 || h > 1.0 || nearDock(x, z) || nearQuay(x, z) || S.slopeAt(H, x, z) > 0.35) continue;
    const c = FLINT[(flintR() * FLINT.length) | 0].clone(); if (flintR() < 0.25) c.lerp(S.C('#e8e4da'), 0.55);
    sc.add('pebbles', x, h, z, { ry: flintR() * TAU, s: 0.7 + flintR() * 0.9, c });
    if (flintR() < 0.35) sc.addOn(H, 'limeB', x + fl[i + 3] * 1.5, z - fl[i + 2] * 1.5, { ry: flintR() * TAU, s: 0.18 + flintR() * 0.3, sy: 0.6 + flintR() * 0.4, sink: 0.35, c: rockTint('limestone', flintR, 0.6) });
  }
  // weedy rocks on the head-beach flat (G6; the shore there is short since the combe was cut, so no stream channel): knee-high chalk lumps and flint-grey stones furred green below the high-tide line
  const wr = mulberry(5207), WEED = ['#5b6a44', '#6a7048', '#4f5e3e', '#7a7c58', '#56634a'].map((c) => S.C(c));
  for (let i = 0, n = 0; i < 400 && n < 46; i++) {
    const behind = -42 + wr() * 52, l = -40 + wr() * 90, x = I.x + P.bs * (P.Rh - behind) + P.bc * l, z = I.z + P.bc * (P.Rh - behind) - P.bs * l, h = H(x, z);
    if (h < 0.05 || h > 1.0 || nearQuay(x, z) || S.slopeAt(H, x, z) > 0.3) continue;
    n++; const c = WEED[(wr() * WEED.length) | 0].clone().multiplyScalar(0.9 + wr() * 0.2), sz = 0.25 + Math.pow(wr(), 2) * 0.55;
    const wet = h < 0.55, put = (f) => { if (wet) f(); };   // (above the high water runs the quay street: a weedy stone there lay on its paving)
    const key = wr() < 0.5 ? 'rockA' : 'limeB', o = { ry: wr() * TAU, s: sz, sy: 0.6 + wr() * 0.4, sink: 0.3, c }; put(() => sc.addOn(H, key, x, z, o));
    if (wr() < 0.6) { const sx = x + (wr() - 0.5), sz2 = z + (wr() - 0.5), q = { ry: wr() * TAU, s: 0.7 + wr() * 0.5 }; put(() => sc.add('seaweed', sx, H(x, z), sz2, q)); }
  }
  yield 'shore';

  // uplands: tussock grass, gorse, heath, flowers; a few wind-bent trees and pines in the valley; boulders
  const box = { x0: I.x - 520, x1: I.x + 520, z0: I.z - 520, z1: I.z + 520 };
  const nearHead = (x, z) => Math.hypot(x - hx, z - hz) < 12;
  const meadow = (x, z) => Math.hypot(x - (hx - dv[0] * 55), z - (hz - dv[1] * 55)) < 40 || inTown(x, z);   // the town site stays open
  const inTown = (x, z) => keepClear((x - hx) * P.bs + (z - hz) * P.bc, (x - hx) * P.bc - (z - hz) * P.bs);   // town-plan.js: the streets, the square and the houses
  yield* S.scatterLand(sc, rng, box, 1900, 20000, H, (x, z, h) => {
    if (h < 2 || nearHead(x, z) || inTown(x, z)) return null; const sl = S.slopeAt(H, x, z); if (sl > 0.7) return null;
    const r = rng();
    return { key: r < 0.55 ? 'tussock' : r < 0.75 ? 'grass' : r < 0.9 ? 'flowers' : 'fern', ry: rng() * TAU, s: 0.8 + rng() * 0.7 };
  });
  yield 'grass';
  yield* S.scatterLand(sc, rng, box, 650, 12000, H, (x, z, h) => {
    if (h < 6 || nearHead(x, z) || meadow(x, z) || S.slopeAt(H, x, z) > 0.5) return null;
    const r = rng(); return { key: r < 0.5 ? 'gorse' : r < 0.85 ? 'heath' : 'shrubA', ry: rng() * TAU, s: 0.8 + rng() * 0.6 };
  });
  yield 'shrubs';
  const trees = [];
  yield* S.scatterLand(sc, rng, box, 90, 9000, H, (x, z, h) => {
    if (h < 4 || h > 45 || nearDock(x, z) || meadow(x, z) || S.slopeAt(H, x, z) > 0.45 || Math.min(H(x + 5, z), H(x - 5, z), H(x, z + 5), H(x, z - 5)) < h - 4) return null;   // (nor on the brink)
    const vale = shp.geo(x, z).bay; if (rng() > 0.13 + vale * 1.5 + shp.wear(x, z) * 1.1) return null;   // in the combe, and out of the wind in the gullies
    trees.push({ x, z, y: h, s: 1 }); obstacles.push({ x, z, r: 0.45 });
    return { key: vale > 0.2 && rng() < 0.6 ? 'pine' : 'windtree', ry: -0.37 + (rng() - 0.5) * 0.4, s: 0.9 + rng() * 0.5 };   // bent away from the prevailing wind
  });
  yield* S.scatterLand(sc, rng, box, 160, 8000, H, (x, z, h) => {
    if (h < 3 || nearDock(x, z) || meadow(x, z)) return null;
    const s = 0.5 + Math.pow(rng(), 2) * 2.2; if (s > 0.8) obstacles.push({ x, z, r: s * 0.95 });
    // chalk blocks heaved out of the downs: limestone beds and slabs, washed pale, sunk by a third to two fifths of their height
    return { key: rng() < 0.66 ? 'limeA' : 'limeB', ry: rng() * TAU, s, sy: 0.6 + rng() * 0.4, sink: 0.3 + flintR() * 0.1, c: rockTint('limestone', flintR, rng() < 0.5 ? 0.6 : 0.35) };
  });
  yield 'trees';
  // gulls over the cliffs and the stacks
  const g1 = S.birds(K.group, 10, { x: P.stacks[2].x, z: P.stacks[2].z, y: 40, r: 45, spread: 14 }, rng);
  const g2 = S.birds(K.group, 8, { x: P.stacks[0].x, z: P.stacks[0].z, y: 34, r: 35, spread: 10 }, rng);
  K.updaters.push(g1, g2);
  const top = { x: I.x - P.bs * 200, z: I.z - P.bc * 200 }; top.y = H(top.x, top.z);
  K.landmarks.push({ name: 'Gullhaven harbour', x: quayMid.x, y: 1.35, z: quayMid.z }, { name: 'The Stacks', x: P.stacks[2].x, y: P.stacks[2].h, z: P.stacks[2].z },
    { name: 'Gullhaven downs', x: top.x, y: top.y, z: top.z });
  K.anchors.harbour = { x: I.x + P.bs * 260, z: I.z + P.bc * 260, r: 90 };
  K.anchors.townSite = { x: hx - dv[0] * 55, z: hz - dv[1] * 55, r: 40 };
  K.anchors.stacks = P.stacks.map((k) => ({ x: k.x, z: k.z, r: k.r, top: k.h }));
  yield* streamsBuild(K);
  yield* gullBuild(K);   // islands-extra/gullhaven.js
  K.floraClear = (x, z, r) => inTown(x, z) || meadow(x, z) || nearHead(x, z) || nearDock(x, z);   // flora.js: the town, its green and the quay stay clear
  return yield* S.finishIsland(K, null);
}

/** Far version: surf, the stacks and the cliff faces as a cheap white band (the tiles draw the land). */
export function buildFar(I, ctx) { return S.runToEnd(farOnly(I)); }
function* farOnly(I) {
  const shp = shape(I), H = shp.height, P = shp.plan;
  const { lines } = yield* S.traceLines(H, I, 560, 12);
  const b = new S.Builder(2);
  for (const k of P.stacks) b.add(new THREE.CylinderGeometry(k.r * 0.8, k.r, k.h + 3, 7), S.mat(k.x, (k.h - 3) / 2, k.z), S.C('#e8e3d6'));
  const m = new THREE.Mesh(b.geometry(), S.mats().solid); m.name = 'far-stacks';
  // the cliff faces as the near version draws them (same contour, bands and ledges), at a quarter of the columns and a third of the rows,
  // so the white cliffs do not change look when the island swaps to its far version, and the coarse far ground does not show its teeth
  const { lines: cl } = yield* S.traceLines(H, I, 560, 6, undefined, 0.6);
  const cf = yield* cliffFaces(cl, H, { minTop: 4, steep: 0.6, ds: 12, rows: 3, cap: 0.13, jag: 0.5, ledge: 0, minRun: 2, gap: 1, taper: 1, seed: 5,
    skip: (x, z) => shp.geo(x, z).bay > 0.8 || atMouth(shp, x, z) || P.stacks.some((k) => Math.hypot(x - k.x, z - k.z) < k.r + 6) });
  const extra = [m, ...gullFar(I, S, shp)]; if (cf) { cf.castShadow = false; cf.name = 'far-cliffs'; extra.push(cf); }
  // Phase 14 (islandsC, I-11): as many far trees as the near island grows (about 80 wind-bent trees and 20 gumbo-limbo and sea grape
  // in the combes), not the default 716 that put a dark wood along the whole cliff top and vanished when the island loaded
  return yield* S.farIsland(I, shp, { lines, surfDs: 18, extra, fur: { count: FAR_TREES } });
}
export const FAR_TREES = 100;
