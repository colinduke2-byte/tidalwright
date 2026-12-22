// Stillwater Rock: a bare, rounded granite islet (about 20 m high) with tors and boulders, lichen and bird lime, low
// rock shelves where seals haul out, gulls overhead and a stone cairn on top. The kelp forest around it is zones.js.
import * as THREE from 'three';
import { TAU, N, fbm, sm, mix, ridged, profile, edgeBlend, waterline, mulberry } from './common.js';
import * as S from '../shore.js';
import { dropOverCuts, KEEP, keepWeight, LANDFORMS } from './landform.js';   // Phase 9 (isles): no prop left in the air over a cut
import { makeGroundPainter } from '../ground-paint.js';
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

export function shape(I) {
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
  const JOINT = S.C('#3f3b38'), RISER = S.C('#6f6a66');
  const lime = S.C('#ecebe2'), lichen = S.C('#d2a24a'), grey = S.C('#9c9a98'), pink = S.C('#b3a39c'), land = landPaint({ ...WORKED, paths: [] });   // its ways are only the trodden band (trails.js), not a painted strip twice as wide
  function color(x, z, h, ny, out) {
    paint(x, z, h, ny, out);
    if (h > 0.9) {
      out.lerp(grey, 0.72).lerp(pink, sm(0, 0.6, N(x * 0.05, z * 0.05)) * 0.3);
      out.lerp(lichen, sm(0.5, 0.8, N(x * 0.3 + 2, z * 0.3)) * 0.35 * sm(1.5, 4, h));
      out.lerp(lime, sm(0.35, 0.75, N(x * 0.09 - 3, z * 0.09 + 1)) * sm(8, 16, h) * 0.6);
      if (h > 10 && ny > 0.85) out.lerp(S.C('#8fa46a'), sm(0.3, 0.7, N(x * 0.07 + 8, z * 0.07)) * 0.5);   // thin turf on the top
      // I-16: joints. Two sets of straight cracks (the granite splits into blocks), wandering a little, dark and damp; and the
      // risers of the ledges in shadowed grey
      const fr = (v) => v - Math.floor(v), j1 = Math.abs(fr((x * 0.81 + z * 0.59) / 9.5 + 0.35 * N(x * 0.02, z * 0.02)) - 0.5), j2 = Math.abs(fr((x * -0.52 + z * 0.85) / 13 + 0.35 * N(x * 0.02 + 4, z * 0.02)) - 0.5);
      const crack = Math.max(sm(0.035, 0.008, 0.5 - j1), sm(0.03, 0.006, 0.5 - j2)) * sm(-0.1, 0.3, N(x * 0.04 + 2, z * 0.04 - 5)) * sm(1.2, 2.5, h);
      out.lerp(JOINT, crack * 0.75).lerp(RISER, sm(0.82, 0.55, ny) * 0.45 * sm(1.5, 3, h));
    }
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
  const { sc, rng, obstacles } = K;
  yield* S.dressShore(sc, K.lines, { rng, H, obstacles, anchors: K.anchors, rocks: 1.4, rockBias: 0.8, rockSize: 1.4, rockK: 0.6, wrack: 0.4, pools: 1,
    rockCols: ['#a99d95', '#968b84', '#b8ada5', '#8a807a'], shellCols: ['#efe9e0', '#d9cbbd'], seed: 7 });
  yield 'shore';
  yield* rockPools(K, LAND.pools);
  yield* landmarksI16(K, shp, I, obstacles);
  // granite tors and boulders over the dome
  const box = { x0: I.x - 110, x1: I.x + 110, z0: I.z - 110, z1: I.z + 110 };
  yield* S.scatterLand(sc, rng, box, 120, 4000, H, (x, z, h) => {
    if (h < 1.5) return null; const s = 0.6 + Math.pow(rng(), 2.2) * 3.4; if (s > 0.7) obstacles.push({ x, z, r: s * 0.9 });
    return { key: rng() < 0.6 ? 'rockC' : 'rockA', ry: rng() * TAU, s, sx: 1.1, sy: 0.7 + rng() * 0.3, dy: -s * 0.25, c: S.C(rng() < 0.5 ? '#b8aca4' : '#a39890') };
  }, undefined, { clump: 0.85, clumpR: 7, bias: (x, z) => 0.2 + 0.8 * Math.max(...TORS.map((T) => sm(26, 8, Math.hypot(x - I.x - T[0], z - I.z - T[1])))) });   // Phase 9: boulder fields round the tors
  yield* S.scatterLand(sc, rng, box, 260, 5000, H, (x, z, h) => (h < 3 || S.slopeAt(H, x, z) > 0.6 ? null : { key: rng() < 0.75 ? 'tussock' : 'heath', ry: rng() * TAU, s: 0.6 + rng() * 0.5 }),
    undefined, { bias: (x, z) => 0.2 + 0.8 * sm(0.4, 0.15, S.slopeAt(H, x, z)) });   // Phase 9: turf in the hollows and on the flat tops
  yield 'tors';
  // cairn on the summit
  let top = { x: I.x, z: I.z, y: H(I.x, I.z) };
  for (let i = 0; i < 400; i++) { const x = I.x + (rng() - 0.5) * 80, z = I.z + (rng() - 0.5) * 80, y = H(x, z); if (y > top.y) top = { x, z, y }; }
  for (let i = 0; i < 7; i++) { const r = 1.1 - i * 0.13; K.builder.add(S.blobGeo(0, 0.15, i), S.mat(top.x + (rng() - 0.5) * 0.2, top.y + 0.2 + i * 0.36, top.z + (rng() - 0.5) * 0.2, 0, rng() * 6, 0, r, 0.3, r), S.C(i & 1 ? '#a39890' : '#8f857e'), { jitter: 0.1 }); }
  obstacles.push({ x: top.x, z: top.z, r: 1.2 });
  // seals on the low ledges near the water
  const G = sealGeo(), spots = [], n = 9;
  const pts = S.coastPoints(K.lines, H, 3, 10);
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
  dropOverCuts(K);          // islands/landform.js: nothing left standing in the air over a cliff-dive pool or a carve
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
    const s = 2.6 + rng() * 1.2;
    sc.addOn(H, 'slab', x, z, { ry: sl.th + (rng() - 0.5) * 0.8, s, sx: 1.6, sy: 0.5, sz: 1.1, c: cols[1] });
    sc.addOn(H, 'rockB', x + Math.sin(sl.th) * s * 1.1, z + Math.cos(sl.th) * s * 1.1, { ry: rng() * TAU, s: s * 0.4, c: cols[2] });
    obstacles.push({ x, z, r: s * 1.2 });
  }
  // the spout: a white column that rises out of the blowhole and falls back, when a swell runs up the zawn (every Z.every s or so)
  const Z = LAND.zawn, [hx, hz] = shp.zawnAt(shp.zawnLen), hy = Math.max(0, H(hx, hz));
  const g = new THREE.ConeGeometry(1, 1, 9, 1, true).translate(0, 0.5, 0).rotateX(Math.PI);   // wide at the top
  g.translate(0, 1, 0);
  const m = new THREE.MeshBasicMaterial({ color: '#f4f6f4', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, fog: true });
  const spout = new THREE.Mesh(g, m); spout.name = 'kelprock-blowhole'; spout.position.set(hx, hy, hz); spout.visible = false; spout.frustumCulled = true;
  K.group.add(spout);
  const mist = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 6), m); mist.position.copy(spout.position); mist.visible = false; K.group.add(mist);
  K.updaters.push((dt, t) => {
    const p = ((t + 3.1) % Z.every) / Z.every, k = p < 0.16 ? Math.sin((p / 0.16) * Math.PI) : 0;   // a burst of about 1.5 s
    spout.visible = mist.visible = k > 0.02;
    if (!spout.visible) return;
    spout.scale.set(Z.hole * (0.5 + 0.9 * k), 3 + 9 * k, Z.hole * (0.5 + 0.9 * k));
    mist.scale.setScalar(Z.hole * (1 + 2.2 * k)); mist.position.y = hy + 2 + 8 * k;
    m.opacity = 0.75 * k;
  });
  obstacles.push({ x: hx, z: hz, r: Z.hole * 0.8 });
  K.landmarks.push({ name: 'Stillwater blowhole', x: hx, y: hy + 3, z: hz });
  K.anchors.blowhole = { x: hx, y: hy, z: hz };
  yield 'zawn';
}

/** Far version: surf ring (the tiles draw the rock). */
export function buildFar(I, ctx) {
  const shp = shape(I), { lines } = S.runToEnd(S.traceLines(shp.height, I, 150, 6));
  return addFarLand(S.runToEnd(S.farIsland(I, shp, { lines, surfDs: 10, fur: false, extra: [farStands(I, shp.height)] })), I, shp.height, WORKED);   // I-11: no far trees on a rock that grows none
}
