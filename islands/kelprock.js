// Stillwater Rock: a bare, rounded granite islet (about 20 m high) with tors and boulders, lichen and bird lime, low
// rock shelves where seals haul out, gulls overhead and a stone cairn on top. The kelp forest around it is zones.js.
import * as THREE from 'three';
import { TAU, N, fbm, sm, mix, ridged, profile, edgeBlend, waterline } from './common.js';
import * as S from '../shore.js';
import { dropOverCuts } from './landform.js';   // Phase 9 (isles): no prop left in the air over a cut
import { makeGroundPainter } from '../ground-paint.js';
import { rockPools } from '../streams.js';   // Phase 8 land rework (landforms): rock pools on the lee shelves

// Phase 8 land rework: rock pools on the low lee shelves where the seals haul out (bearings in radians, 0 = +z); the weather
// side, the booby ledge and Lee Shelf (west and south-west) are left as they were.
export const LAND = { pools: [{ th: 1.3, n: 4 }, { th: 2.2, n: 3 }, { th: 0.5, n: 3 }] };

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
    return edgeBlend(h, d, I.r, -30);
  }
  const paint = makeGroundPainter({ sand: '#9d928a', sandHi: '#b0a59c', wet: '#5f5853', shallow: '#7c7670', reef: '#6e6a5a', deep: '#4f5652',
    grass: '#8aa46a', grassDark: '#6b8a52', grassLight: '#b0c07a', rock: '#a99d95', rockDark: '#8b817a', soil: '#8a7e70', dry: '#a4a26e', wrack: '#4e4a40',
    beach: 6, beachMax: 3, highWater: 0.9, rockSlope: 0.95 });
  const lime = S.C('#ecebe2'), lichen = S.C('#d2a24a'), grey = S.C('#9c9a98'), pink = S.C('#b3a39c');
  function color(x, z, h, ny, out) {
    paint(x, z, h, ny, out);
    if (h > 0.9) {
      out.lerp(grey, 0.72).lerp(pink, sm(0, 0.6, N(x * 0.05, z * 0.05)) * 0.3);
      out.lerp(lichen, sm(0.5, 0.8, N(x * 0.3 + 2, z * 0.3)) * 0.35 * sm(1.5, 4, h));
      out.lerp(lime, sm(0.35, 0.75, N(x * 0.09 - 3, z * 0.09 + 1)) * sm(8, 16, h) * 0.6);
      if (h > 10 && ny > 0.85) out.lerp(S.C('#8fa46a'), sm(0.3, 0.7, N(x * 0.07 + 8, z * 0.07)) * 0.5);   // thin turf on the top
    }
    return out;
  }
  return { height, color, coast };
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

/** Far version: surf ring (the tiles draw the rock). */
export function buildFar(I, ctx) {
  const shp = shape(I), { lines } = S.runToEnd(S.traceLines(shp.height, I, 150, 6));
  return S.runToEnd(S.farIsland(I, shp, { lines, surfDs: 10 }));
}
