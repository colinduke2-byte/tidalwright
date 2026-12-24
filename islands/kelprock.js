// Stillwater Rock: a bare, rounded granite islet (about 20 m high) with tors and boulders, lichen and bird lime, low
// rock shelves where seals haul out, gulls overhead and a stone cairn on top. The kelp forest around it is zones.js.
import * as THREE from 'three';
import { TAU, N, fbm, sm, mix, ridged, profile, edgeBlend, waterline, mulberry, segDist } from './common.js';
import * as S from '../shore.js';
import { dropOverCuts, KEEP, keepWeight, LANDFORMS, openLand } from './landform.js';   // Phase 9 (isles): no prop left in the air over a cut
import { makeGroundPainter } from '../ground-paint.js';
import { twinMaterial, SHARED } from '../shared.js';
import { landPaint } from '../farmland.js';
import { addFarLand, farStands } from '../farmland-far.js';
import { LAND as WORKED } from '../islands-extra/land-stillwater.js';
import { rockPools } from '../streams.js';   // Phase 8 land rework (landforms): rock pools on the lee shelves

// Phase 8 land rework: rock pools on the low lee shelves where the seals haul out (bearings in radians, 0 = +z); the weather
// side, the booby ledge and Lee Shelf (west and south-west) are left as they were.
export const LAND = { pools: [{ th: 1.3, n: 4 }, { th: 2.2, n: 3 }, { th: 0.5, n: 3 }],
  // Phase 14 (islandsC, I-16): something to land for. A zawn (a narrow sea gully) cut into the south-south-east shore, ending in a
  // blowhole that spouts when a swell runs in; joints that split the granite into blocks (paint and the cut of the ledges); rain
  // pools on the flat tops; and a few big slabs fallen off the summit. th: bearing from the middle (0 = +z), len: m inland from the
  // coast, w: m wide at the mouth and at the head, out: m it starts out at sea, hole: the blowhole's radius.
  zawn: { th: 2.78, len: 36, out: 10, w: [4.4, 1.7], floor: [-2.4, 0.5], hole: 1.9, every: 9.5 },
  rainPools: 5,
  slabs: [{ th: -0.35, d: 38 }, { th: 0.95, d: 30 }, { th: -2.0, d: 22 }] };

const TORS = [[-30, 8, 6, 4.5], [-6, -18, 5, 3.5], [14, 20, 4.5, 3], [-26, -24, 4, 3]];   // x, z offsets, half size, height
const sea = profile([[0, -0.6], [6, -2.8], [30, -9], [90, -16], [200, -24], [320, -30]]);

/** 0..1: how much of a joint of the granite runs through (x, z): two sets of straight cracks, wandering a little, open in places. */
function jointAt(x, z) {
  const fr = (v) => v - Math.floor(v), j1 = Math.abs(fr((x * 0.81 + z * 0.59) / 9.5 + 0.35 * N(x * 0.02, z * 0.02)) - 0.5), j2 = Math.abs(fr((x * -0.52 + z * 0.85) / 13 + 0.35 * N(x * 0.02 + 4, z * 0.02)) - 0.5);
  return Math.max(sm(0.035, 0.008, 0.5 - j1), sm(0.03, 0.006, 0.5 - j2)) * sm(-0.1, 0.3, N(x * 0.04 + 2, z * 0.04 - 5));
}

/** How far the blocks between the main joints stand up or have dropped (-1..1), with an open crack along each joint: what makes a granite hill a castle and not a dome. */
const lot = (i, j) => { const v = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return (v - Math.floor(v)) * 2 - 1; };
const _b = [0, 0];
function blocks(x, z) {
  const w = 0.3 * N(x * 0.02, z * 0.02), u = (x * 0.81 + z * 0.59) / 15 + w, v = (x * -0.52 + z * 0.85) / 19 + w, i = Math.floor(u), j = Math.floor(v), a = sm(0.43, 0.57, u - i), b = sm(0.44, 0.56, v - j);
  _b[0] = mix(mix(lot(i, j), lot(i + 1, j), a), mix(lot(i, j + 1), lot(i + 1, j + 1), a), b);
  _b[1] = Math.max(sm(0.12, 0.03, Math.abs(u - i - 0.5)), sm(0.09, 0.025, Math.abs(v - j - 0.5)));
  return _b;
}

/** Metres from (x, z) to the nearest of the rock's own ways. */
const wayD = (x, z) => { let d = 1e9; for (const p of WORKED.paths) for (let i = 1; i < p.pts.length; i++) d = Math.min(d, segDist(x, z, ...p.pts[i - 1], ...p.pts[i], _b)); return d; };

export function shape(I) {
  const open = LANDFORMS.on ? openLand(I, WORKED, { pad: 2, fade: 8, cell: 4, more: [{ x: I.x - 21, z: I.z + 5, r: 9 }] }) : null;
  const R = I.r * 1.6;
  const coast = (c, s) => 72 + 14 * N(c * 1.4 + 9, s * 1.4 - 2) + 6 * N(c * 4.1 - 3, s * 4.1 + 6);
  function height(x, z) {
    const dx = x - I.x, dz = z - I.z, d2 = dx * dx + dz * dz; if (d2 > R * R) return null;
    const d = Math.sqrt(d2) + 1e-6, c = dz / d, s = dx / d, cr = coast(c, s), e = d - cr;
    let h;
    if (e < 0) {
      // Not a dome: the summit stands toward the weather side (west, the open ocean), which falls steeply in granite ledges;
      // the lee slopes long and low to the seal shelves. A cleft splits the summit and tors stand on the tops.
      const t = -e, wx = -1, wz = 0.25, wl = Math.hypot(wx, wz), weather = sm(-0.2, 0.7, (s * wx + c * wz) / wl);   // 1 on the weather side
      const sx = I.x + (wx / wl) * 22, sz = I.z + (wz / wl) * 22, ds = Math.hypot(x - sx, z - sz);
      const ws = mix(0.5, sm(-0.3, 0.6, ((x - sx) * wx + (z - sz) * wz) / (wl * (ds + 1e-6))), sm(2, 30, ds));   // the same, seen from the summit
      const us = (x - sx) / (ds + 1e-6), vs = (z - sz) / (ds + 1e-6), crS = coast(vs, us) - 22 * (us * wx + vs * wz) / wl;   // summit to the coast, this way
      let dome = 24 * Math.pow(Math.max(0, 1 - ds / Math.max(crS * mix(1.15, 0.92, ws), 20)), mix(1.35, 0.75, ws));
      dome = Math.min(dome, 30 * Math.pow(sm(0, mix(45, 20, weather), t), mix(0.9, 0.6, weather)));
      // ledges on the weather side: the slope stepped every 2.6 m
      const k = dome / 2.6, st = 2.6 * (Math.floor(k) + sm(0.55, 1, k - Math.floor(k)));
      dome = mix(dome, st, ws * sm(1, 4, dome) * 0.85);
      // the split summit: a cleft across the top, 3 m wide and up to 7 m deep
      const cl = Math.abs((x - sx) * 0.6 - (z - sz) * 0.8 + 2.5 * N(x * 0.05, z * 0.05));
      dome -= 7 * Math.exp(-((cl / 3.2) ** 2)) * sm(10, 18, dome);
      const lumps = 4.5 * ridged(x * 0.045 + 3, z * 0.045 - 1) * sm(4, 20, t) + 1.4 * N(x * 0.12, z * 0.12);
      const shelf = 1.2 * sm(0, 3, t) + 0.6 * sm(0.4, 0.9, N(x * 0.06 + 5, z * 0.06)) * sm(0, 2, t) + 0.8 * (1 - weather) * sm(2, 14, t);   // low ledges by the water
      h = Math.max(shelf, dome + lumps * sm(0, 10, t) * (1 - 0.5 * ws)) + 0.04 * Math.min(t, 30);   // (0.04 * t made a star of creases at the centre)
      // tors: stacked blocks with flat tops and steep sides
      for (const T of TORS) { const ex = x - (I.x + T[0]), ez = z - (I.z + T[1]); const q = Math.pow(Math.abs(ex) / T[2], 4) + Math.pow(Math.abs(ez) / (T[2] * 0.75), 4); if (q < 1.6) h = Math.max(h, h + T[3] * sm(1.6, 0.85, q) * sm(0.3, 0.6, N(ex * 0.4 + T[0], 0.5)) + T[3] * 0.5 * sm(1.3, 0.6, q)); }
      if (open) { const q = sm(7, 16, t) * open(x, z) * keepWeight(KEEP.kelprock, x, z, 6); if (q > 0) { const B = blocks(x, z); h = Math.max(Math.min(h, 1.6), h + q * (3 * B[0] - 2 * B[1])); } }
    } else h = waterline(sea(e) + 1.2 * N(x * 0.06 + 1, z * 0.06) * sm(2, 15, e) + 1.6 * sm(0.55, 0.85, N(x * 0.03 - 4, z * 0.03 + 2)) * sm(60, 10, e), e, 5);   // no lip at the waterline
    if (LANDFORMS.on) h = zawnCut(x, z, h);
    return edgeBlend(h, d, I.r, -30);
  }
  // I-16: the zawn and its blowhole, in a frame along the gully (a: m inland from its mouth, b: m across, wandering a little)
  const Z = LAND.zawn, zu = Math.sin(Z.th), zv = Math.cos(Z.th), zc = coast(zv, zu), zL = Z.len + Z.out;
  const zawnAt = (a) => [I.x + zu * (zc + Z.out - a), I.z + zv * (zc + Z.out - a)];
  function zawnCut(x, z, h) {
    const dx = x - I.x, dz = z - I.z, a = zc + Z.out - (dx * zu + dz * zv); if (a < -4 || a > zL + 8) return h;
    const t = a / zL, b = Math.abs(-dx * zv + dz * zu + 1.6 * Math.sin(a * 0.16) * sm(0, 0.3, t)), k = keepWeight(KEEP.kelprock, x, z);
    if (k <= 0) return h;
    const w = mix(Z.w[0], Z.w[1], Math.min(1, Math.max(0, t))) * (1 + 0.18 * N(a * 0.2, 3.1)), fl = mix(Z.floor[0], Z.floor[1], sm(0, 1, t)) + 0.25 * N(x * 0.3, z * 0.3);
    let cut = sm(w * 1.15, w * 0.55, b) * sm(-4, 0, a) * sm(zL + 2, zL - 2, a);
    // the blowhole: a round shaft at the head of the gully, down into the sea water that the swell drives through it
    const [hx, hz] = zawnAt(zL), hr = Math.hypot(x - hx, z - hz), hole = sm(Z.hole * 1.35, Z.hole * 0.75, hr);
    cut = Math.max(cut, hole);
    const floor = Math.min(fl, mix(fl, -1.6, hole));
    return h > floor ? mix(h, floor, cut * k) : h;
  }
  const paint = makeGroundPainter({ sand: '#9d928a', sandHi: '#b0a59c', wet: '#5f5853', shallow: '#7c7670', reef: '#6e6a5a', deep: '#4f5652',
    grass: '#8aa46a', grassDark: '#6b8a52', grassLight: '#b0c07a', rock: '#a99d95', rockDark: '#8b817a', soil: '#8a7e70', dry: '#a4a26e', wrack: '#4e4a40',
    beach: 6, beachMax: 3, highWater: 0.9, rockSlope: 0.95 });
  const JOINT = S.C('#3f3b38'), RISER = S.C('#6f6a66'), TAR = S.C('#383532'), BARN = S.C('#b3ad9d'), DRIP = S.C('#5a5550');
  const TURF = S.C('#879a5c'), lime = S.C('#ecebe2'), lichen = S.C('#d2a24a'), grey = S.C('#9c9a98'), pink = S.C('#b3a39c'), land = landPaint({ ...WORKED, paths: [] });   // its ways are only the trodden band (trails.js), not a painted strip twice as wide
  function color(x, z, h, ny, out) {
    paint(x, z, h, ny, out);
    if (h > 0.9) {
      out.lerp(grey, 0.72).lerp(pink, sm(0, 0.6, N(x * 0.05, z * 0.05)) * 0.3);
      out.lerp(lichen, sm(0.5, 0.8, N(x * 0.3 + 2, z * 0.3)) * 0.35 * sm(1.5, 4, h));
      out.lerp(lime, sm(0.35, 0.75, N(x * 0.09 - 3, z * 0.09 + 1)) * sm(8, 16, h) * 0.6);
      if (h > 3.2 && ny > 0.78) out.lerp(TURF, sm(0.8, 0.9, ny) * sm(3.2, 5.5, h) * sm(-0.05, 0.3, N(x * 0.055 + 8, z * 0.055) + 0.35 * N(x * 0.21, z * 0.21 + 3)) * 0.8);   // turf wherever it can lie: on the treads, in the hollows and over the tops
      // I-16: joints. Two sets of straight cracks (the granite splits into blocks), wandering a little, dark and damp; and the
      // risers of the ledges in shadowed grey
      out.lerp(JOINT, jointAt(x, z) * sm(1.2, 2.5, h) * 0.75).lerp(RISER, sm(0.82, 0.55, ny) * 0.45 * sm(1.5, 3, h));
      // water runs down the risers in dark drips, and the birds' lime in white ones on the weather side above the spray
      const steep = sm(0.8, 0.55, ny); if (steep > 0) out.lerp(DRIP, steep * sm(0.1, 0.6, N(x * 0.9 + 7, z * 0.9)) * 0.45).lerp(lime, steep * sm(0.25, 0.6, N(x * 0.7 - 11, z * 0.7 + 3)) * sm(5, 9, h) * sm(10, -20, x - I.x) * 0.7);
    }
    // the shore's bands: barnacles between the tides, and over them the black lichen that the spray keeps wet
    if (h > -0.4 && h < 2.6) { const e = h + 0.35 * N(x * 0.5, z * 0.5); out.lerp(BARN, sm(-0.3, 0.1, e) * sm(0.95, 0.7, e) * (0.35 + 0.35 * N(x * 1.7, z * 1.7))).lerp(TAR, sm(0.7, 0.9, e) * sm(1.75, 1.25, e) * (0.4 + 0.35 * sm(0.97, 0.8, ny))); }
    return land(x, z, h, ny, out);   // the turf in the windbreak
  }
  return { height, color, coast, zawnAt, zawnLen: zL };
}

// a seal: body, tail flippers and a separate head that can lift and turn
let SEAL = null;
function sealGeo() {
  if (SEAL) return SEAL;
  const b = new S.Builder(71), body = S.C('#6b625a'), belly = S.C('#a39a8c'), tc = new THREE.Color();
  const pts = [new THREE.Vector3(0, 0.25, -0.9), new THREE.Vector3(0, 0.32, -0.4), new THREE.Vector3(0, 0.33, 0.15), new THREE.Vector3(0, 0.28, 0.55)];
  b.add(S.tubeGeo(pts, [0.12, 0.3, 0.34, 0.24], 7, true), null, (v) => tc.copy(body).lerp(belly, v.y < 0.18 ? 0.6 : 0).multiplyScalar(0.9 + 0.2 * N(v.x * 9, v.z * 9)));
  for (const sd of [-1, 1]) {
    b.add(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(sd * 0.05, 0.22, -0.9), new THREE.Vector3(sd * 0.32, 0.12, -1.15), new THREE.Vector3(sd * 0.1, 0.25, -1.1)]), null, body, { double: true });
    b.add(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(sd * 0.26, 0.15, 0.35), new THREE.Vector3(sd * 0.5, 0.04, 0.2), new THREE.Vector3(sd * 0.25, 0.08, 0.15)]), null, body, { double: true });
  }
  const bodyG = b.geometry();
  const hb = new S.Builder(72);
  hb.add(S.blobGeo(1, 0.05, 2), S.mat(0, 0.05, 0.12, 0, 0, 0, 0.17, 0.16, 0.22), body);
  hb.add(S.blobGeo(0, 0.05, 3), S.mat(0, 0.02, 0.32, 0, 0, 0, 0.08, 0.07, 0.08), belly);
  for (const sd of [-1, 1]) hb.add(S.unitIco, S.mat(sd * 0.08, 0.1, 0.27, 0, 0, 0, 0.025), S.C('#1a1a1a'));
  SEAL = { body: bodyG, head: hb.geometry() };
  return SEAL;
}

export function* build(I, ctx) {
  const shp = shape(I), H = shp.height;
  const K = yield* S.beginIsland(I, shp, ctx, { extent: 150, cell: 1.5 });
  { const zs = []; for (let q = 0; q <= shp.zawnLen; q += 2) zs.push(shp.zawnAt(q)); K.floraClear = (x, z, r) => zs.some(([zx, zz]) => (x - zx) ** 2 + (z - zz) ** 2 < (7.5 + r) ** 2); }   // flora.js: nothing grows in the zawn
  const { sc, rng, obstacles } = K;
  yield* S.dressShore(sc, K.lines, { rng, H, obstacles, anchors: K.anchors, rocks: 1.4, rockBias: 0.8, rockSize: 1.4, rockK: 0.6, wrack: 0.4, pools: 1,
    rockCols: ['#a99d95', '#968b84', '#b8ada5', '#8a807a'], shellCols: ['#efe9e0', '#d9cbbd'], seed: 7 });
  yield 'shore';
  yield* rockPools(K, LAND.pools);
  yield* landmarksI16(K, shp, I, obstacles);
  // granite tors and boulders over the dome
  const box = { x0: I.x - 110, x1: I.x + 110, z0: I.z - 110, z1: I.z + 110 };
  yield* S.scatterLand(sc, rng, box, 120, 4000, H, (x, z, h) => {
    if (h < 1.5) return null; const s = 0.6 + Math.pow(rng(), 2.2) * 3.4; if (wayD(x, z) < s * 0.9 + 0.8) return null; if (s > 0.7) obstacles.push({ x, z, r: s * 0.9 });
    const r = rng(), o = { key: r < 0.6 ? 'rockC' : 'rockA', ry: rng() * TAU, s, sx: 1.1, sy: 0.7 + rng() * 0.3, dy: -s * 0.25, c: S.C(rng() < 0.5 ? '#b8aca4' : '#a39890') };
    if (s > 1.1) { o.key = 'graniteA'; o.c = S.C(r < 0.5 ? '#f0ebe6' : '#dcd4ce'); }   // the big ones are granite worn round (rock-kit.js): the common rock at this size is a flat-sided block
    return o;
  }, undefined, { clump: 0.85, clumpR: 7, bias: (x, z) => 0.2 + 0.8 * Math.max(...TORS.map((T) => sm(26, 8, Math.hypot(x - I.x - T[0], z - I.z - T[1])))) });   // Phase 9: boulder fields round the tors
  yield* S.scatterLand(sc, rng, box, 260, 5000, H, (x, z, h) => (h < 3 || S.slopeAt(H, x, z) > 0.6 ? null : { key: rng() < 0.75 ? 'tussock' : 'heath', ry: rng() * TAU, s: 0.6 + rng() * 0.5 }),
    undefined, { bias: (x, z) => 0.2 + 0.8 * sm(0.4, 0.15, S.slopeAt(H, x, z)) });   // Phase 9: turf in the hollows and on the flat tops
  yield 'tors';
  // cairn on the summit
  let top = { x: I.x, z: I.z, y: H(I.x, I.z) };
  for (let i = 0; i < 400; i++) { const x = I.x + (rng() - 0.5) * 80, z = I.z + (rng() - 0.5) * 80, y = H(x, z); if (y > top.y) top = { x, z, y }; }
  { let y = -1; for (let a = -8; a <= 8; a += 0.5) for (let b = -8; b <= 8; b += 0.5) { const x = I.x - 33 + a, z = I.z + 11 + b, h = H(x, z); if (h > y) { y = h; top = { x, z, y }; } } }   // always the peak the cairn path climbs to, whichever the draw came nearest
  for (let i = 0; i < 7; i++) { const r = 1.1 - i * 0.13; K.builder.add(S.blobGeo(0, 0.15, i), S.mat(top.x + (rng() - 0.5) * 0.2, top.y + 0.2 + i * 0.36, top.z + (rng() - 0.5) * 0.2, 0, rng() * 6, 0, r, 0.3, r), S.C(i & 1 ? '#a39890' : '#8f857e'), { jitter: 0.1 }); }
  obstacles.push({ x: top.x, z: top.z, r: 1.2 });
  // seals on the low ledges near the water
  const G = sealGeo(), spots = [], n = 9;
  const pts = yield* S.coastPointsG(K.lines, H, 3, 10, K.pace);
  for (let tries = 0; tries < 400 && spots.length < n; tries++) {
    const i = ((rng() * pts.length / 4) | 0) * 4, d = 1.5 + rng() * 3, x = pts[i] + pts[i + 2] * d, z = pts[i + 1] + pts[i + 3] * d, y = H(x, z);
    if (y < 0.3 || y > 2.6 || S.slopeAt(H, x, z, 0.8) > 0.45 || spots.some((p) => Math.hypot(p.x - x, p.z - z) < 4)) continue;
    spots.push({ x, z, y, ry: Math.atan2(-pts[i + 2], -pts[i + 3]) + (rng() - 0.5) * 1.6, s: 0.9 + rng() * 0.4, ph: rng() * TAU });
  }
  const bodies = new THREE.InstancedMesh(G.body, S.mats().solid, Math.max(1, spots.length)), heads = new THREE.InstancedMesh(G.head, S.mats().solid, Math.max(1, spots.length));
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), sv = new THREE.Vector3(), hm = new THREE.Matrix4(), off = new THREE.Matrix4();
  spots.forEach((sp, i) => { e.set(0, sp.ry, 0); q.setFromEuler(e); m4.compose(p.set(sp.x, sp.y - 0.08, sp.z), q, sv.setScalar(sp.s)); bodies.setMatrixAt(i, m4); obstacles.push({ x: sp.x, z: sp.z, r: 0.8 * sp.s }); });
  bodies.count = heads.count = spots.length; bodies.instanceMatrix.needsUpdate = true; bodies.castShadow = heads.castShadow = true; bodies.receiveShadow = true;
  bodies.name = 'isle-seals'; heads.name = 'isle-seal-heads'; bodies.computeBoundingSphere(); heads.frustumCulled = false;
  K.group.add(bodies, heads);
  const updHeads = (dt, t) => {
    for (let i = 0; i < spots.length; i++) {
      const sp = spots[i], lift = Math.max(0, Math.sin(t * 0.35 + sp.ph)) ** 3, turn = Math.sin(t * 0.21 + sp.ph * 2) * 0.7 * lift;
      e.set(-0.6 * lift + 0.15, sp.ry + turn, 0); q.setFromEuler(e);
      hm.compose(p.set(sp.x + Math.sin(sp.ry) * 0.55 * sp.s, sp.y - 0.08 + (0.3 + 0.12 * lift) * sp.s, sp.z + Math.cos(sp.ry) * 0.55 * sp.s), q, sv.setScalar(sp.s));
      heads.setMatrixAt(i, hm);
    }
    heads.instanceMatrix.needsUpdate = true;
  };
  updHeads(0, 0); void off;
  const g1 = S.birds(K.group, 12, { x: I.x, z: I.z, y: 32, r: 40, spread: 12 }, rng);
  K.updaters.push(updHeads, g1);
  K.anchors.seals = spots.map((sp) => ({ x: sp.x, y: sp.y, z: sp.z }));
  K.landmarks.push({ name: 'Stillwater cairn', x: top.x, y: top.y + 2.5, z: top.z }, { name: 'Seal ledges', x: spots[0]?.x ?? I.x, y: 1, z: spots[0]?.z ?? I.z });
  yield* granite(K, shp, I, top, spots);
  yield* crown(K, shp, I);
  yield* dropOverCuts(K);          // islands/landform.js: nothing left standing in the air over a cliff-dive pool or a carve
  return yield* S.finishIsland(K, null);
}

// I-16: rain pools on the flat tops, slabs fallen off the summit, and the blowhole's spout. Its own random stream (mulberry), so
// the scatter after it is drawn from the same numbers as before.
function* landmarksI16(K, shp, I, obstacles) {
  const H = shp.height, rng = mulberry(I.seed * 7121 + 5), sc = K.sc, kw = (x, z) => keepWeight(KEEP.kelprock, x, z, 8) > 0.99;
  const cols = ['#6f6a66', '#8b817a', '#a39890'].map((c) => S.C(c)), pools = [];
  for (let tries = 0; tries < 500 && pools.length < LAND.rainPools; tries++) {
    const x = I.x + (rng() - 0.5) * 120, z = I.z + (rng() - 0.5) * 120, y = H(x, z), r = 1.2 + rng() * 1.3;
    if (!(y > 6) || !kw(x, z) || pools.some((p) => Math.hypot(p.x - x, p.z - z) < 14)) continue;
    let lo = y, hi = y; for (let i = 0; i < 8; i++) { const q = H(x + Math.sin(i * 0.785) * r, z + Math.cos(i * 0.785) * r); lo = Math.min(lo, q); hi = Math.max(hi, q); }
    if (hi - lo > 0.3) continue;
    pools.push({ x, z, y: lo });
    sc.add('pool', x, lo + 0.04, z, { s: r, ry: rng() * TAU, c: S.C('#8c9a9c') });   // rain water: grey, not the teal of a tide pool
    for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU + rng() * 0.5, d = r * (1 + rng() * 0.2); sc.addOn(H, 'slab', x + Math.sin(a) * d, z + Math.cos(a) * d, { ry: rng() * TAU, s: 0.3 + rng() * 0.25, sy: 0.5, c: cols[i % 3], dy: -0.08 }); }
  }
  K.anchors.rainPools = pools;
  for (const sl of LAND.slabs) {   // big slabs, several metres long, lying tilted against the slope below the summit
    const x = I.x + Math.sin(sl.th) * sl.d, z = I.z + Math.cos(sl.th) * sl.d; if (!kw(x, z)) continue;
    const s = Math.min(2.6 + rng() * 1.2, (wayD(x, z) - 0.8) / 1.2); if (s < 1) continue;   // (never over a way)
    sc.addOn(H, 'slab', x, z, { ry: sl.th + (rng() - 0.5) * 0.8, s, sx: 1.6, sy: 0.5, sz: 1.1, c: cols[1] });
    sc.addOn(H, 'rockB', x + Math.sin(sl.th) * s * 1.1, z + Math.cos(sl.th) * s * 1.1, { ry: rng() * TAU, s: s * 0.4, c: cols[2] });
    obstacles.push({ x, z, r: s * 1.2 });
  }
  // the spout: a white column that rises out of the blowhole and falls back, when a swell runs up the zawn (every Z.every s or so)
  const Z = LAND.zawn, [hx, hz] = shp.zawnAt(shp.zawnLen), floor = H(hx, hz), hy = Math.max(0, floor), root = hy - floor;   // it stands on the shaft's floor and shows from the water up (it used to hang from the sea's surface)
  const g = new THREE.ConeGeometry(1, 1, 9, 1, true).translate(0, 0.5, 0).rotateX(Math.PI);   // wide at the top
  g.translate(0, 1, 0);
  const m = new THREE.MeshBasicMaterial({ color: '#f4f6f4', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, fog: true });
  const spout = new THREE.Mesh(g, m); spout.name = 'kelprock-blowhole'; spout.position.set(hx, floor, hz); spout.visible = false; spout.frustumCulled = true;
  K.group.add(spout);
  const mist = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 6), m); mist.position.set(hx, hy, hz); mist.visible = false; K.group.add(mist);
  K.updaters.push((dt, t) => {
    const p = ((t + 3.1) % Z.every) / Z.every, k = p < 0.16 ? Math.sin((p / 0.16) * Math.PI) : 0;   // a burst of about 1.5 s
    spout.visible = mist.visible = k > 0.02;
    if (!spout.visible) return;
    spout.scale.set(Z.hole * (0.5 + 0.9 * k), root + 3 + 9 * k, Z.hole * (0.5 + 0.9 * k));
    mist.scale.setScalar(Z.hole * (1 + 2.2 * k)); mist.position.y = hy + 2 + 8 * k;
    m.opacity = 0.75 * k; m.color.set('#f4f6f4').multiplyScalar(1 - 0.72 * SHARED.night.value);
  });
  obstacles.push({ x: hx, z: hz, r: Z.hole * 0.8 });
  K.landmarks.push({ name: 'Stillwater blowhole', x: hx, y: hy + 3, z: hz });
  K.anchors.blowhole = { x: hx, y: hy, z: hz };
  yield 'zawn';
}

// ───────────────────────── the granite (December 2026) ─────────────────────────
// Rounded blocks, as granite weathers: a slab's edges and corners wear back first, so each is a box pulled in at its corners (a superellipsoid).
// All of them are one mesh with smooth normals and their own colours in world terms: grey and pink stone, drips down the sides, orange and
// grey lichen high up, birds' lime, and the bands of the shore. Nothing here changes the ground that is walked on.
const GR = ['#a09b96', '#a99b93', '#96938f', '#a5a09a', '#a69a91'].map((c) => S.C(c)), PALE = S.C('#b3afa7'), GREYL = S.C('#c4c8b4'), ORANGE = S.C('#cf9440'), DRIPS = S.C('#57524d'), LIMED = S.C('#eceae0'), TARRY = S.C('#363330'), BARNS = S.C('#b9b3a2'), WEEDY = S.C('#56562f');
const NET = {};
function net(n, foot) {   // the unit cube's faces in n x n cells, closer together at the edges, where the rounding is; the underside only where it is seen (foot): { p: points -1..1, ix }
  const key = n + (foot ? 'f' : ''); if (NET[key]) return NET[key];
  const t = n === 3 ? [-1, -0.6, 0.6, 1] : n === 4 ? [-1, -0.68, 0, 0.68, 1] : Array.from({ length: n + 1 }, (_, i) => Math.sin((i / n - 0.5) * Math.PI)), p = [], ix = [], at = new Map();
  const v = (x, y, z) => { const k = x + ',' + y + ',' + z; let i = at.get(k); if (i === undefined) { i = p.length / 3; at.set(k, i); p.push(x, y, z); } return i; };
  for (let f = 0; f < 6; f++) if (f !== 3 || foot) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const q = (a, b) => (f === 0 ? v(1, a, -b) : f === 1 ? v(-1, a, b) : f === 2 ? v(b, 1, -a) : f === 3 ? v(b, -1, a) : f === 4 ? v(b, a, 1) : v(-b, a, -1));
    const A = q(t[i], t[j]), B = q(t[i], t[j + 1]), C = q(t[i + 1], t[j]), D = q(t[i + 1], t[j + 1]); if ((i + j) & 1) ix.push(A, B, D, A, D, C); else ix.push(A, B, C, B, D, C);
  }
  return NET[key] = { p, ix };
}
// Where a joint once split a boulder it keeps a flat side, its edges long since worn round: without them the round ones by the path were balls.
const CUTN = new THREE.Vector3(), LP = new THREE.Vector3();
const cutsOf = (s, n) => Array.from({ length: n }, (_, k) => { const f = (j) => { const u = Math.sin(s * 12.99 + k * 78.2 + j * 37.7) * 43758.5; return u - Math.floor(u); }, a = (k + f(0) * 0.7) * TAU / (n - 1), up = k === n - 1 ? 1 : f(1) * 0.7 - 0.05, c = Math.sqrt(Math.max(0, 1 - Math.min(1, up) ** 2)); return k === n - 1 ? [(f(1) - 0.5) * 0.7, 0.92, (f(3) - 0.5) * 0.7, 0.62 + 0.16 * f(2)] : [Math.cos(a) * c, up, Math.sin(a) * c, 0.6 + 0.24 * f(2)]; });
/** Press the point v (world) and its normal q (block) back to the flat sides: x, y, z is the point in the block's own axes before its small skew. */
function facet(v, q, x, y, z, cuts, m, h) {
  LP.set(0, 0, 0); let ux = x / h[0], uy = y / h[1], uz = z / h[2];
  for (const [a, b, c, d] of cuts) { const over = ux * a + uy * b + uz * c - d; if (over <= 0) continue; const w = over * 0.86; ux -= a * w; uy -= b * w; uz -= c * w; CUTN.set(a / h[0], b / h[1], c / h[2]).normalize(); q.normalize().lerp(CUTN, Math.min(0.85, over * 5)); }
  LP.set(ux * h[0] - x, uy * h[1] - y, uz * h[2] - z); const E = m.elements; v.x += E[0] * LP.x + E[4] * LP.y + E[8] * LP.z; v.y += E[1] * LP.x + E[5] * LP.y + E[9] * LP.z; v.z += E[2] * LP.x + E[6] * LP.y + E[10] * LP.z;
}
class Blocks {
  constructor(seed) { this.pos = []; this.nor = []; this.col = []; this.ix = []; this.rng = mulberry(seed); this.n = 0; this.stones = []; this.c = new THREE.Color(); this.v = new THREE.Vector3(); this.q = new THREE.Vector3(); }
  /** One block: middle (x, y, z), half sizes [hx, hy, hz], yaw, pitch (its +z end down), roll. o: n (cells a side), e (roundness: 2.7, as given, a boulder; 6 a slab), lime 0..1. */
  add(x, y, z, [hx, hy, hz], yaw = 0, pitch = 0, roll = 0, o = {}) {
    const M = net(o.n ?? 3, o.foot), e = o.e ?? 2.7, m = S.mat(x, y, z, pitch, yaw, roll), base = this.pos.length / 3, r = this.rng, v = this.v, q = this.q, c = this.c, s0 = r() * 90;
    const tone = GR[(r() * GR.length) | 0], shade = 0.92 + r() * 0.16, tx = (r() - 0.5) * 0.18, tz = (r() - 0.5) * 0.18, wear = o.wear ?? 0.15, skew = (r() - 0.5) * 0.5, cuts = o.cuts ? cutsOf(s0, o.cuts) : null;
    for (let i = 0; i < M.p.length; i += 3) {
      const a = M.p[i], b = M.p[i + 1], d = M.p[i + 2], l = Math.pow(Math.abs(a) ** e + Math.abs(b) ** e + Math.abs(d) ** e, -1 / e), k = l * (1 + wear * 2 * N(a * 1.3 + s0, b * 1.3 + d * 1.7)), px = a * k, py = b * k, pz = d * k;
      v.set(px * hx * (1 + tx * py) + skew * pz * Math.min(hx, hz), py * hy, pz * hz * (1 + tz * py)).applyMatrix4(m);
      const g = (w) => Math.sign(w) * Math.pow(Math.abs(w), e - 1); q.set(g(px) / hx, g(py) / hy, g(pz) / hz);
      if (cuts) facet(v, q, px * hx, py * hy, pz * hz, cuts, m, [hx, hy, hz]);
      q.transformDirection(m);
      this.pos.push(v.x, v.y, v.z); this.nor.push(q.x, q.y, q.z);
      stone(v, q, c.copy(tone).multiplyScalar(shade), py, o.lime ?? 0); this.col.push(c.r, c.g, c.b);
    }
    for (const i of M.ix) this.ix.push(base + i);
    if (hy > 0.3) this.stones.push([x, y, z, yaw, hx, hy, hz, e]);
    this.n++;
  }
  mesh(name) {
    const g = new THREE.BufferGeometry(); for (const [k, a] of [['position', this.pos], ['normal', this.nor], ['color', this.col]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, 3)); g.setIndex(this.ix);
    const m = new THREE.Mesh(g, twinMaterial(S.mats().rock, 'plain')); m.name = name; m.castShadow = m.receiveShadow = true; still(m); return m;
  }
}
const still = (m) => { m.updateMatrix(); m.matrixAutoUpdate = false; m.userData.staticMatrix = true; };
/** The colour of the stone at v (world), facing n; up: -1 at a block's foot, 1 at its top. */
function stone(v, n, c, up, lime) {
  const { x, y, z } = v, side = 1 - Math.min(1, Math.abs(n.y) * 1.3), along = (x * n.z - z * n.x);
  c.multiplyScalar(0.95 + 0.12 * N(x * 0.9, z * 0.9 + y * 1.3));
  if (n.y > 0.35) c.lerp(PALE, 0.35 * sm(0.35, 0.9, n.y));
  if (up < -0.4) c.multiplyScalar(0.74);   // the joint under it, in shadow
  if (n.y < -0.3) c.multiplyScalar(0.7);
  c.lerp(DRIPS, side * sm(0.05, 0.5, N(along * 1.1 + 3, y * 0.1)) * (0.4 + 0.25 * up));
  c.lerp(GREYL, sm(0.1, 0.55, N(x * 0.55 + 21, z * 0.55 - y * 0.4)) * sm(3, 8, y) * 0.4);
  c.lerp(ORANGE, sm(0.28, 0.6, N(x * 0.8 - 5, z * 0.8 + y * 0.6)) * sm(3.5, 9, y) * (0.1 + 0.12 * Math.max(0, up)));   // (a breath of lichen: a block has a few vertices a side, so more of it lay on the boulders as soft yellow smears)
  if (lime) c.lerp(LIMED, lime * Math.max(sm(0.5, 0.95, up) * sm(-0.2, 0.4, N(x * 0.5, z * 0.5 + 40)), side * sm(0.1, 0.45, N(along * 1.5 - 9, 6.5))) * 0.85);
  if (y < 2.6) { const e = y + 0.3 * N(x * 0.6, z * 0.6); c.lerp(BARNS, sm(-0.3, 0.1, e) * sm(1.0, 0.7, e) * (0.5 + 0.4 * N(x * 2.1, z * 2.1))).lerp(TARRY, sm(0.75, 1.05, e) * sm(2.2, 1.6, e) * 0.78).lerp(WEEDY, sm(0.05, -0.35, e) * 0.75); }
  return c;
}

// The blocks: courses round the four tors with capstones, six more stacks on the tops, facings along the ledges of the weather side, sheets of
// rock splitting off the lee, big worn slabs along the water, and boulders jammed in the zawn. Their own random stream, so nothing
// placed before or after them moves.
export const STACKS = [[17, -34, 1], [43, 4, 0.8], [1, 41, 1], [31, -57, 0.7], [-12, 5, 0.8], [40, 34, 0.75]];   // x, z from the middle, size
function* granite(K, shp, I, top, seals) {
  const H = shp.height, G0 = K.ctx?.groundAt, G = typeof G0 === 'function' ? G0 : H, B = new Blocks(I.seed * 4409 + 3), rng = B.rng, Z = LAND.zawn, zu = Math.sin(Z.th), zv = Math.cos(Z.th), zL = shp.zawnLen;
  const hc = (x, z) => { const h = H(x, z); return h == null ? -40 : h; }, set = [], ob = (x, z, r) => K.obstacles.push({ x, z, r });
  // what stays clear: [x, z, m]
  const [hx, hz] = shp.zawnAt(zL), keep = [[-4359, -1881, 13], [-4368, -1899.5, 5], [-4357, -1901.5, 3], [-4346, -1903.5, 4.5], [-4339.3, -1945.4, 13], [-4337.3, -1943.1, 7], [-4364.7, -1868.4, 15], [-4358.9, -1867.9, 9], [-4312.8, -1872, 6], [hx, hz, 4],
    ...seals.map((s) => [s.x, s.z, 4.5]), ...(K.anchors.rainPools || []).map((p) => [p.x, p.z, 3]), ...(K.anchors.tidePools || []).map((p) => [p.x, p.z, 3.5])];
  const ways = [...WORKED.paths.map((p) => p.pts), [[-4346, -1903.5], [-4359, -1881]]];   // the two ways, and the look from the slit to the nest
  const segD = (x, z, a, b) => { const ux = b[0] - a[0], uz = b[1] - a[1], t = Math.min(1, Math.max(0, ((x - a[0]) * ux + (z - a[1]) * uz) / (ux * ux + uz * uz || 1))); return Math.hypot(x - a[0] - ux * t, z - a[1] - uz * t); };
  const free = (x, z, r, cairn = 2.2) => {
    if (Math.hypot(x - top.x, z - top.z) < cairn + r) return false;
    for (const k of keep) if (Math.hypot(x - k[0], z - k[1]) < k[2] + r) return false;
    for (const p of ways) for (let i = 1; i < p.length; i++) if (segD(x, z, p[i - 1], p[i]) < r + 1.1) return false;
    return Math.abs(H(x, z) - G(x, z)) < 0.4;
  };
  const inZawn = (x, z, m) => { const dx = x - I.x, dz = z - I.z, a = shp.coast(zv, zu) + Z.out - (dx * zu + dz * zv); return a > -3 && a < zL + m && Math.abs(-dx * zv + dz * zu) < Z.w[0] + m; };
  const hit = (x, z, yaw, w, d, y) => { const c = Math.cos(yaw), n = Math.sin(yaw); for (const q of set) { const dx = q[0] - x, dz = q[1] - z; if (Math.abs(dx * c - dz * n) < w + q[2] - 0.12 && Math.abs(dx * n + dz * c) < d + q[3] - 0.5 && Math.abs(q[4] - y) < 1.4) return true; } return false; };
  const put = (x, y, z, h, yaw, pitch, roll, o) => { B.add(x, y, z, h, yaw, pitch, roll, o); set.push([x, z, h[0], h[2], y]); };
  // the same for a block that stands on the ground: its foot goes down to the lowest ground under its edges, so nothing shows under it; false where that is too deep
  const seat = (x, y, z, h, yaw, pitch, roll, o) => {
    const c = Math.cos(yaw), n = Math.sin(yaw); let lo = 1e9; for (const [a, b] of [[-0.9, 0.95], [0, 1], [0.9, 0.95], [-1, 0], [1, 0], [0, -0.8]]) lo = Math.min(lo, hc(x + a * h[0] * c + b * h[2] * n, z - a * h[0] * n + b * h[2] * c));
    const top = y + h[1], foot = Math.min(y - h[1], lo - 0.35 - 0.12 * h[1]); if (y - h[1] - foot > 2) return false;
    put(x, (top + foot) / 2, z, [h[0], (top - foot) / 2, h[2]], yaw, pitch, roll, o); return true;
  };
  // 0. what the cairn stands on: the summit is a blade of rock a stride wide, so the stones leaned out over nothing. A flat slab on three rounded courses
  { let y = top.y + 0.1; const base = hc(top.x + 1.5, top.z + 2.4), ry = 0.5; for (let k = 0; k < 5 && y > base - 0.5; k++) { const h = k ? 0.95 + rng() * 0.3 : 0.42, w = 1.55 + k * 0.24; B.add(top.x + (rng() - 0.5) * 0.3, y - h, top.z + (rng() - 0.5) * 0.3, [w * 1.12, h * 1.06, w], ry + (rng() - 0.5) * 0.5, 0, 0, { n: 4, e: 4, lime: 0.5, foot: true, wear: 0.06 }); y -= h * 1.9; } ob(top.x, top.z, 2.2); }
  // 1. the tors: rounded blocks stacked in courses against their sides, and a flat capstone or two
  for (const T of TORS) {
    yield 'tor';
    const cx = I.x + T[0], cz = I.z + T[1], a = T[2], b = a * 0.75, rad = (th, q) => Math.pow(q / (Math.pow(Math.abs(Math.sin(th)) / a, 4) + Math.pow(Math.abs(Math.cos(th)) / b, 4)), 0.25);
    let th = rng() * 0.4;
    while (th < TAU) {
      const r = rad(th, 1.25), w = 1.2 + rng() * 1.1, ux = Math.sin(th), uz = Math.cos(th), x = cx + ux * r, z = cz + uz * r; th += (w * 2 + 0.05) / r;
      const lo = hc(cx + ux * (r + 1.3), cz + uz * (r + 1.3)), hi = Math.min(hc(cx + ux * (r - 1.4), cz + uz * (r - 1.4)), Math.hypot(x - top.x, z - top.z) < 9 ? top.y - 2.8 : 99), rise = hi - lo; if (rise < 1.1 || !free(x, z, 1.2, 1)) continue;
      const nC = Math.max(1, Math.min(3, Math.round(rise / 1.9))), hh = rise / nC / 2;
      for (let k = 0; k < nC; k++) (k ? put : seat)(x + ux * (0.25 - k * 0.12 + rng() * 0.2), lo + hh * (2 * k + 1) - 0.1, z + uz * (0.25 - k * 0.12 + rng() * 0.2), [w * (0.86 + rng() * 0.3), hh * 1.08, 1.15 + rng() * 0.5], th - w / r + (rng() - 0.5) * 0.3, (rng() - 0.5) * 0.12, (rng() - 0.5) * 0.12, { lime: hi > 14 ? 0.5 : 0, foot: k > 0 });
    }
    for (let k = 0; k < 2; k++) {
      const x = cx + (k ? -0.4 : 0.3) * a, z = cz + (rng() - 0.5) * b * 0.6; if (!free(x, z, 2.2, 2.4)) continue;
      const w = 2 + rng() * 0.9, h = 0.55 + rng() * 0.3, ry = rng() * TAU; let y = hc(x, z), lo = y; for (let i = 0; i < 8; i++) { const q = hc(x + Math.sin(i * 0.785) * w * 0.55, z + Math.cos(i * 0.785) * w * 0.55); y = Math.max(y, q); lo = Math.min(lo, q); }
      if (y - lo > 1.3) continue; put(x, y + h * 0.5, z, [w, h, w * 0.75], ry, 0.05, (rng() - 0.5) * 0.12, { n: 4, lime: 0.7, foot: true }); ob(x, z, w * 0.85);
      if (k === 0) B.add(x + 0.4, y + h * 1.45 + 0.42, z - 0.2, [w * 0.62, 0.6, w * 0.5], ry + 0.5, -0.07, 0.05, { lime: 0.8, foot: true });
    }
  }
  yield 'tors dressed';
  // the lee's outcrops: two or three great blocks side by side, split by upright joints, standing out of the slope with their backs in it
  let out = 0; const seats = [];
  for (let i = 0; i < 1500 && out < 9; i++) {
    if ((i & 63) === 63) yield 'outcrops';
    const x = I.x + rng() * 92 - 30, z = I.z + (rng() * 2 - 1) * 62, h = hc(x, z); if (h < 4 || h > 17) continue;
    const gx = (hc(x + 2, z) - hc(x - 2, z)) / 4, gz = (hc(x, z + 2) - hc(x, z - 2)) / 4, g = Math.hypot(gx, gz); if (g < 0.3 || g > 1 || !free(x, z, 4.6) || inZawn(x, z, 5) || seats.some((q) => Math.hypot(q[0] - x, q[1] - z) < 17) || STACKS.some((q) => Math.hypot(I.x + q[0] - x, I.z + q[1] - z) < 9)) continue;
    const yaw = Math.atan2(-gx, -gz) + (rng() - 0.5) * 0.3, c = Math.cos(yaw), n = Math.sin(yaw), m = rng() < 0.6 ? 3 : 2; let u = -m * 1.55; seats.push([x, z]); out++;
    for (let k = 0; k < m; k++) {
      const w = 1.2 + rng() * 0.75, d = 1.7 + rng() * 0.5, hh = 1.35 + rng() * 0.75, bx = x + (u + w) * c, bz = z - (u + w) * n, y = hc(bx, bz); u += w * 2 + 0.06;
      seat(bx, y + hh * 0.35, bz, [w, hh, d], yaw + (rng() - 0.5) * 0.12, 0.1 + rng() * 0.12, (rng() - 0.5) * 0.1, { n: 6, e: 2.7, wear: 0.1, cuts: 5 }); ob(bx, bz, w * 1.1);   // (worn round and dented: at 3.8 they were boxes beside the path)
      if (rng() < 0.4) B.add(bx + n * 0.2, y + hh * 1.32, bz + c * 0.2, [w * 0.9, 0.42, d * 0.8], yaw + (rng() - 0.5) * 0.4, 0.12, 0, { foot: true });
    }
    for (let k = 0; k < 2; k++) { const s = 0.5 + rng() * 0.6, a = (rng() - 0.5) * 6, bx = x + a * c + n * (3.4 + rng() * 2), bz = z - a * n + c * (3.4 + rng() * 2); if (free(bx, bz, s)) { put(bx, hc(bx, bz) + s * 0.2, bz, [s * 1.25, s * 0.8, s], rng() * TAU, 0.15, 0.1, { e: 2.8 }); if (s > 0.7) ob(bx, bz, s); } }   // what has broken off, below
  }
  // 2. more stacks on the tops: a broad foot, one or two courses split by an upright joint, a capstone that has slid a little
  for (const [sx, sz, k] of STACKS) {
    const x = I.x + sx, z = I.z + sz; yield 'stack'; if (!free(x, z, 3 * k) || inZawn(x, z, 3)) continue;
    const ry = 0.63 + (rng() - 0.5) * 0.3, c = Math.cos(ry), n = Math.sin(ry); let lo = 1e9, y = 0; for (let i = 0; i < 8; i++) lo = Math.min(lo, hc(x + Math.sin(i * 0.785) * 2.6 * k, z + Math.cos(i * 0.785) * 2.6 * k)); y = Math.max(lo, hc(x, z) - 1.2) - 0.3;
    const row = (w, h, d, split) => { for (const s of split ? [-1, 1] : [0]) { const u = s * w * 0.5; put(x + u * c + rng() * 0.2, y + h * 0.95, z - u * n + rng() * 0.2, [split ? w * 0.53 : w, h, d], ry + (rng() - 0.5) * 0.1, (rng() - 0.5) * 0.06, (rng() - 0.5) * 0.06, { n: split ? 3 : 4, lime: y > 9 ? 0.4 : 0, foot: true }); } y += h * 1.86; };
    row(3.1 * k, 1.15 * k, 2.3 * k, true); if (rng() < 0.5) { row(2.5 * k, 1.05 * k, 2 * k, false); row(1.9 * k, 0.5 * k, 1.5 * k, false); } else { row(2.7 * k, 0.75 * k, 2 * k, false); row(2.2 * k, 1 * k, 1.6 * k, true); }
    { const a = ry + (rng() < 0.5 ? 1.57 : -1.57), d = 3.5 * k; put(x + Math.sin(a) * d, hc(x + Math.sin(a) * d, z + Math.cos(a) * d) + 0.75 * k, z + Math.cos(a) * d, [1.5 * k, 0.5 * k, 1.7 * k], a, 0.85, 0, { e: 4 }); }   // one that has slid off and leans on it
    ob(x, z, 2.9 * k);
    for (let i = 0; i < 3; i++) { const a = rng() * TAU, d = 3.6 * k + rng() * 1.6, s = 0.5 + rng() * 0.5, bx = x + Math.sin(a) * d, bz = z + Math.cos(a) * d; if (free(bx, bz, s)) { put(bx, hc(bx, bz) + s * 0.25, bz, [s * 1.2, s * 0.8, s], rng() * TAU, 0.1, 0.1, { e: 3 }); if (s > 0.7) ob(bx, bz, s); } }
  }
  // 3. the ledges of the weather side: each riser faced with long rounded blocks, their tops level with the tread
  const R = 74; let faced = 0;
  for (let i = 0; i < 9000 && faced < 110; i++) {
    if ((i & 63) === 63) yield 'ledges';
    const x = I.x + (rng() * 1.35 - 1) * R, z = I.z + (rng() * 2 - 1) * R, h = hc(x, z); if (h < 2.4 || h > 25) continue;
    const gx = hc(x + 0.8, z) - hc(x - 0.8, z), gz = hc(x, z + 0.8) - hc(x, z - 0.8), g = Math.hypot(gx, gz); if (g / 1.6 < 0.85) continue;
    const ux = gx / g, uz = gz / g, run = (s) => { let d = 0, p = h; while (d < 3) { const q = hc(x + ux * s * (d + 0.4), z + uz * s * (d + 0.4)); if (Math.abs(q - p) < 0.2) break; p = q; d += 0.4; } return [d, p]; };
    const [du, yT] = run(1), [dd, yF] = run(-1), rise = yT - yF; if (rise < 1 || rise > 4.5 || rise < (du + dd + 0.4) * 0.8) continue;
    const yaw = Math.atan2(-ux, -uz), w = (1.5 + rng() * 2.1) * (i % 3 ? 1 : 0.62), m = (du - dd) / 2, bx = x + ux * m, bz = z + uz * m, ex = -uz, ez = ux;   // the riser's middle; along it
    if (!free(bx, bz, 1.5) || !free(bx + ex * w, bz + ez * w, 0.6) || !free(bx - ex * w, bz - ez * w, 0.6) || inZawn(bx, bz, 1.5)) continue;
    const tr = du - m + 0.3, hA = hc(bx + ex * w * 0.8 + ux * tr, bz + ez * w * 0.8 + uz * tr), hB = hc(bx - ex * w * 0.8 + ux * tr, bz - ez * w * 0.8 + uz * tr); if (Math.abs(hA - yT) > 0.8 || Math.abs(hB - yT) > 0.8) continue;
    const d = Math.max(0.8, (du + dd) / 2 + 0.25), roll = Math.atan2(hc(bx + Math.cos(yaw) * w * 0.8 + ux * tr, bz - Math.sin(yaw) * w * 0.8 + uz * tr) - hc(bx - Math.cos(yaw) * w * 0.8 + ux * tr, bz + Math.sin(yaw) * w * 0.8 + uz * tr), w * 1.6);
    if (Math.abs(roll) > 0.22 || hit(bx, bz, yaw, w, d, yT - rise / 2)) continue;
    const lime = h > 6 && N(x * 0.06 + 3, z * 0.06) > -0.1 ? 0.8 : 0, tY = Math.min(yT, (hA + hB) / 2 + 0.1) + 0.05, two = rise > 2.9, hh = (rise + 0.5) / (two ? 4 : 2);
    for (let k = 0; k < (two ? 2 : 1); k++) (k === (two ? 1 : 0) ? seat : put)(bx - ux * (0.1 + k * 0.3), tY - hh * (1 + 2 * k), bz - uz * (0.1 + k * 0.3), [w * (k ? 0.9 + rng() * 0.2 : 1), hh * 1.03, d], yaw + (rng() - 0.5) * 0.06, 0.05, roll, hh > 0.9 ? { n: 6, e: 2.7, wear: 0.1, cuts: 5, lime: k ? lime * 0.6 : lime } : { e: 3.8, lime: k ? lime * 0.6 : lime });   // (a tall one stands beside the path as a boulder: worn round, not a box)
    faced++;
  }
  // 4. sheets splitting off the lee and the tops, parallel to the ground: broad and thin, the lower edge standing a little proud
  let sheets = 0;
  for (let i = 0; i < 5000 && sheets < 40; i++) {
    if ((i & 63) === 63) yield 'sheets';
    const x = I.x + (rng() * 2 - 1) * R, z = I.z + (rng() * 2 - 1) * R, h = hc(x, z); if (h < 2.2) continue;
    const w = 1.9 + rng() * 1.9, d = 1.5 + rng() * 1.3, gx = (hc(x + d, z) - hc(x - d, z)) / (2 * d), gz = (hc(x, z + d) - hc(x, z - d)) / (2 * d), g = Math.hypot(gx, gz); if (g < 0.16 || g > 0.95 || !free(x, z, w) || inZawn(x, z, 3)) continue;
    const yaw = Math.atan2(-gx, -gz), c = Math.cos(yaw), n = Math.sin(yaw); let off = 0, sum = 0; for (const [a, b] of [[-0.8, -0.8], [0.8, -0.8], [-0.8, 0.8], [0.8, 0.8], [0, 0.8], [0, -0.8]]) { const lx = a * w, lz = b * d, r = hc(x + lx * c + lz * n, z - lx * n + lz * c) - (h - g * lz); off = Math.max(off, Math.abs(r)); sum += r; }
    if (off > 0.45 || hit(x, z, yaw, w, d, h)) continue;
    put(x, h + sum / 6 - 0.3, z, [w, 0.5, d], yaw, Math.atan(g) * 0.93, 0, { e: 4.5, wear: 0.12, lime: h > 13 ? 0.3 : 0 }); sheets++;
  }
  // 5. the water's edge: worn slabs sloping into the sea, most on the weather side
  const pts = yield* S.coastPointsG(K.lines, H, 2.6, 10, K.pace); let shore = 0;
  for (let i = 0; i < pts.length; i += 4) {
    if (i % 64 === 0) yield 'shore slabs';
    const px = pts[i], pz = pts[i + 1], nx = pts[i + 2], nz = pts[i + 3], west = sm(30, -40, px - I.x); if (rng() > 0.42 + 0.4 * west) continue;
    const d = rng() * 2.6 - 0.6, x = px + nx * d, z = pz + nz * d, w = 1.3 + rng() * 1.7, y = hc(x, z), yaw = Math.atan2(-nx, -nz); if (y < -1.6 || !free(x, z, w) || inZawn(x, z, 1.5)) continue;
    const h = 0.8 + rng() * 0.8 * (0.6 + west), D = 1.4 + rng() * 1.1; if (hit(x, z, yaw, w * 0.85, D * 0.85, y)) continue;
    seat(x, y + h * 0.15 + 0.1, z, [w, h, D], yaw + (rng() - 0.5) * 0.5, 0.12 + rng() * 0.16, (rng() - 0.5) * 0.16, { n: w > 2.2 ? 4 : 3, e: 3.6 }); ob(x, z, Math.min(w, D) * 0.9); shore++;
  }
  // 6. the zawn: boulders the sea has rolled up it and jammed between its walls, and more on its floor
  for (const [a, k, y] of [[15, 0.5, -0.7], [19.5, 0.92, 1.5], [22, 0.45, -0.2], [27, 0.95, 2.3], [31, 0.5, 0.5], [35, 0.98, 2.9]]) {
    const t = a / zL, [x0, z0] = shp.zawnAt(a), s = -1.6 * Math.sin(a * 0.16) * sm(0, 0.3, t), w = mix(Z.w[0], Z.w[1], t), r = w * k, x = x0 - zv * s, z = z0 + zu * s; if (Math.min(hc(x - zv * (w + 1), z + zu * (w + 1)), hc(x + zv * (w + 1), z - zu * (w + 1))) < y) continue;
    B.add(x + (k < 0.8 ? zv * w * 0.35 : 0), y, z - (k < 0.8 ? zu * w * 0.35 : 0), [r, r * 0.72, r * 0.85], Z.th + rng() * 0.8, rng() * 0.3, (rng() - 0.5) * 0.5, { e: 2.9, n: 4 });
  }
  yield 'zawn boulders';
  // 7. what grows does so in the joints: cushions of purslane, low heath and tufts, in lines along the cracks
  let grown = 0, cushion = 'purslane'; try { S.libGeo(cushion); } catch { cushion = 'heath'; }   // (flora.js registers it; a page without flora has only the shore's own props)
  for (let i = 0; i < 9000 && grown < 150; i++) {
    if ((i & 127) === 127) yield 'cracks';
    const x = I.x + (rng() * 2 - 1) * 66, z = I.z + (rng() * 2 - 1) * 66; if (jointAt(x, z) < 0.55) continue; const h = hc(x, z); if (h < 3 || S.slopeAt(H, x, z) > 0.75 || !free(x, z, 0.4) || inZawn(x, z, 0)) continue;
    if (set.some((q) => Math.hypot(q[0] - x, q[1] - z) < Math.max(q[2], q[3]))) continue;
    const u = rng(); K.sc.addOn(H, u < 0.66 ? cushion : u < 0.85 ? 'heath' : 'tussock', x, z, { ry: rng() * TAU, s: (u < 0.66 ? 0.8 : 0.45) + rng() * 0.45 }); grown++;
  }
  yield 'joints'; K.group.add(B.mesh('isle-granite')); (K.stones ||= []).push(...B.stones);
  K.anchors.granite = { blocks: B.n, faced, sheets, shore, grown, tris: B.ix.length / 3 };
}

// ───────────────────────── the rock from afar ─────────────────────────
// The terrain's tiles have cells of 4 m from about 300 m off, 8 m from 600 m and 16 m from 1100 m (terrain.js: a tile splits when it is nearer than
// its own size), so the ledges went, the summit sank by up to 8 m and the cairn stood in the air. The shell is the rock itself on a finer
// grid, drawn only from where the fine tiles end. Each of its corners stands at the highest of the true ground and the coarse
// tiles that may be drawn at that range, and a hand higher, so no tile shows through it and the two never fight, whatever tiles are up. It ends
// under the ground above the tide, where the tiles draw the shore from afar.
export const SHELL = { from: 330, wide: 640, gap: 20, lift: 0.12, foot: 1.3 };   // m from the middle: shown from (gap: less, going home); past `wide` the 8 and 16 m tiles are counted too
/** The ground a terrain tile of c m cells draws at (x, z) (terrain.js tileIndex: the diagonals alternate). */
function tileGround(G, c) {
  const at = new Map(), g = (i, j) => { const k = (i + 8192) * 16384 + j + 8192; let v = at.get(k); if (v === undefined) at.set(k, v = G(i * c, j * c) ?? -40); return v; };
  return (x, z) => { const i = Math.floor(x / c), j = Math.floor(z / c), u = x / c - i, v = z / c - j, a = g(i, j), b = g(i + 1, j), d = g(i, j + 1), e = g(i + 1, j + 1);
    return ((i + j) & 1) ? (u + v < 1 ? a + (b - a) * u + (d - a) * v : e + (d - e) * (1 - u) + (b - e) * (1 - v)) : (v > u ? a + (e - d) * u + (d - a) * v : a + (b - a) * u + (e - b) * v); };
}
/** The shell on a grid of c m: { index, color, sets: [{ position, normal }, ...] }, one set of heights for each list of tile cells. */
function* shellParts(I, shp, G, c, lists, soft = true) {
  const half = Math.ceil(88 / c), n = half * 2 + 1, cx = Math.round(I.x / c), cz = Math.round(I.z / c), id = new Int32Array(n * n).fill(-1), h = new Float32Array(n * n), P = [], col = [], idx = [], t = new THREE.Color(), out = new THREE.Color();
  for (let j = 0; j < n; j++) { for (let i = 0; i < n; i++) { const u = i - half, w = j - half; h[j * n + i] = u * u + w * w > half * half ? -40 : G((cx + u) * c, (cz + w) * c) ?? -40; } if (j % 8 === 7) yield 'shell'; }
  const F = SHELL.foot, vert = (i, j) => { const k = j * n + i; if (id[k] < 0) { id[k] = P.length; P.push([(cx - half + i) * c, (cz - half + j) * c, h[k], 1 / Math.hypot(1, (h[k + 1] - h[k - 1]) / (2 * c), (h[k + n] - h[k - n]) / (2 * c))]); } return id[k]; };
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
    const k = j * n + i; if (Math.max(h[k], h[k + 1], h[k + n], h[k + n + 1]) < F) continue;
    const a = vert(i, j), b = vert(i + 1, j), d = vert(i, j + 1), e = vert(i + 1, j + 1); if ((i + j) & 1) idx.push(a, d, b, b, d, e); else idx.push(a, d, e, a, e, b);
  }
  const s = c * 0.3;
  for (let k = 0; k < P.length; k++) {   // the colour of the ground round each corner, not of one point: a crack a hand wide is no dark square
    const [x, z, y0, ny] = P[k], y = Math.max(y0, 0.95); shp.color(x, z, y, ny, out);
    if (soft) { out.multiplyScalar(1 / 3); for (const [u, v] of [[s, s], [-s, -0.8 * s]]) { shp.color(x + u, z + v, y, ny, t); out.r += t.r / 3; out.g += t.g / 3; out.b += t.b / 3; } }
    col.push(out.r, out.g, out.b); if (k % 64 === 63) yield 'shell colours';
  }
  const sets = [];
  for (const cells of lists) {
    const T = cells.map((q) => tileGround(G, q)), pos = new Float32Array(P.length * 3);
    for (let k = 0; k < P.length; k++) { const [x, z, y] = P[k]; let m = y; if (y >= F) { for (const f of T) m = Math.max(m, f(x, z)); m += SHELL.lift; } else m = y - 0.4; pos[k * 3] = x; pos[k * 3 + 1] = m; pos[k * 3 + 2] = z; if (k % 256 === 255) yield 'shell heights'; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); sets.push({ position: g.attributes.position, normal: g.attributes.normal }); yield 'shell heights';
  }
  return { index: new THREE.BufferAttribute(new Uint16Array(idx), 1), color: new THREE.Float32BufferAttribute(col, 3), sets };
}
/** Near version: the 2 m shell, seen from SHELL.from outward. */
function* crown(K, shp, I) {
  const G0 = K.ctx?.groundAt, G = typeof G0 === 'function' ? G0 : shp.height, D = yield* shellParts(I, shp, G, 2, [[2, 4], [2, 4, 8, 16]]);
  const ms = D.sets.map((q) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', q.position); g.setAttribute('normal', q.normal); g.setAttribute('color', D.color); g.setIndex(D.index); const m = new THREE.Mesh(g, twinMaterial(S.mats().solid, 'plain')); m.name = 'isle-shell'; m.receiveShadow = false; still(m); m.visible = false; K.group.add(m); return m; });
  let on = -1;
  K.updaters.push((dt, t, f) => {
    if (!f) return; const d = Math.hypot(f.x - I.x, f.z - I.z), near = SHELL.from - (on >= 0 ? SHELL.gap : 0), far = SHELL.wide - (on === 1 ? SHELL.gap : 0), k = d < near ? -1 : d < far ? 0 : 1;
    if (k !== on) { on = k; ms[0].visible = k === 0; ms[1].visible = k === 1; }
  });
}

/** Far version: surf ring, the big rocks, and the rock's own shell on a 4 m grid with the cairn on it (the tiles there are too coarse for the summit). */
export function buildFar(I, ctx) {
  const shp = shape(I), { lines } = S.runToEnd(S.traceLines(shp.height, I, 150, 6)), H = shp.height, rocks = farStands(I, H);
  const far = addFarLand(S.runToEnd(S.farIsland(I, shp, { lines, surfDs: 10, fur: false, extra: [rocks] })), I, H, WORKED);   // I-11: no far trees on a rock that grows none
  const G = typeof ctx?.groundAt === 'function' ? ctx.groundAt : H, D = S.runToEnd(shellParts(I, shp, G, 4, [[8, 16]], false)), g = rocks.geometry, n0 = g.attributes.position.count, ix = D.index.array, B = new S.Builder(5);
  let top = [0, -1e9, 0]; { const p = D.sets[0].position; for (let i = 0; i < p.count; i++) if (p.getY(i) > top[1]) top = [p.getX(i), p.getY(i), p.getZ(i)]; }
  B.add(new THREE.ConeGeometry(1.15, 3, 5, 1, true), S.mat(top[0], top[1] + 1.2, top[2]), S.C('#99907f'));   // the cairn
  for (const [sx, sz, k] of STACKS) { const x = I.x + sx, z = I.z + sz, y = H(x, z) - 0.6; B.add(new THREE.CylinderGeometry(2.5 * k, 3.4 * k, 2.6 * k, 6, 1, true), S.mat(x, y + 1.3 * k, z, 0, sx), S.C('#8d8781')).add(new THREE.CylinderGeometry(1.5 * k, 2.3 * k, 3 * k, 6, 1), S.mat(x, y + 3.6 * k, z, 0, sz), S.C('#a29d97')); }   // and the stacks (granite below)
  const cairn = Object.assign(B.geometry(), { tris: B.tris }), add = { position: [], normal: [], color: [] };
  for (const k in add) { const src = k === 'color' ? D.color : D.sets[0][k], a = add[k] = new Float32Array((n0 + ix.length + cairn.attributes.position.count) * 3); a.set(g.attributes[k].array.subarray(0, n0 * 3)); for (let i = 0; i < ix.length; i++) for (let q = 0; q < 3; q++) a[(n0 + i) * 3 + q] = src.array[ix[i] * 3 + q]; a.set(cairn.attributes[k].array, (n0 + ix.length) * 3); }
  const m = new THREE.BufferGeometry(); for (const k in add) m.setAttribute(k, new THREE.BufferAttribute(add[k], 3)); g.dispose(); cairn.dispose(); rocks.geometry = m; rocks.userData.shell = { from: n0, count: ix.length };
  if (far.userData.tris) far.userData.tris += ix.length / 3 + cairn.tris;
  return far;
}
