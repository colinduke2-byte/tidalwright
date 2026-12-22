// Whalebone: a remote, windswept island. A long pale beach with dunes faces home (north-west); behind it rolling moorland
// of tussock, heather and gorse with wind-bent and dead trees; dark basalt bluffs drop to deep water on the far side.
// On the beach lies the island's namesake, the bleached skeleton of a giant whale (about 26 m), ribs arching high
// enough to walk under. An old jetty with a broken end stands a little along the beach.
import * as THREE from 'three';
import { TAU, N, fbm, sm, mix, clamp, ridged, profile, edgeBlend } from './common.js';
import * as S from '../shore.js';
import { makeGroundPainter } from '../ground-paint.js';
import { KEEP, LANDFORMS, keepWeight, lobes, makeChannel, bench, strata, settleRocks, dropOverCuts } from './landform.js';   // Phase 8 land rework (landforms)
import { landPaint } from '../farmland.js';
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
  function height(x, z) {
    const h = height0(x, z); if (h == null || !LANDFORMS.on) return h;
    let v = h; for (let i = 0; i < valleys.length; i++) v = valleys[i].carve(x, z, v);
    if (v > -3.2 && v < 3.6) v = BENCH(x, z, v, Math.atan2(x - I.x, z - I.z));
    if (v === h) return h;
    const k = keepWeight(keep, x, z);
    return k >= 1 ? v : mix(h, v, k);
  }
  const STRATA = strata({ ...LAND.strata, bands: LAND.strata.bands.map((c) => S.C(c)), damp: S.C('#55603a'), channels: valleys });
  const paint = makeGroundPainter({ sand: '#ddcfab', sandHi: '#e9dfc4', wet: '#998b70', shallow: '#b2a383', reef: '#8a856c', deep: '#5c625c',
    grass: '#8f9a5a', grassDark: '#6d7a46', grassLight: '#b8ad70', rock: '#5f5a54', rockDark: '#47433f', beach: 12, beachMax: 3, rockSlope: 0.78, grassVar: 1.3 });
  const heather = S.C('#8c6878'), bracken = S.C('#a87e4a'), land = landPaint(WORKED);   // the old station's fields and paths
  function color(x, z, h, ny, out) {
    paint(x, z, h, ny, out);
    if (h > 6 && ny > 0.8) {
      out.lerp(heather, sm(0.25, 0.65, N(x * 0.02 + 5, z * 0.02 - 3)) * 0.45);
      out.lerp(bracken, sm(0.35, 0.7, N(x * 0.035 - 6, z * 0.035 + 1)) * 0.35);
    }
    if (LANDFORMS.on) STRATA(x, z, h, ny, out, geo(x, z).bluff * keepWeight(keep, x, z));
    return land(x, z, h, ny, out);
  }
  return streamShape(I, { height, color, coast, geo, plan: P, valleys });
}

// ───────────────────────── the skeleton ─────────────────────────
// Laid out along a local axis: u forward (towards the skull), w to the side. G(x, z) is the ground.
function* skeleton(b, rng, G, x0, z0, heading, scale = 1, far = false, pace = null) {
  const due = () => pace && pace.due();
  const fu = [Math.sin(heading), Math.cos(heading)], fw = [fu[1], -fu[0]];
  const W = (u, w) => [x0 + fu[0] * u + fw[0] * w, z0 + fu[1] * u + fw[1] * w];
  const bone = S.C('#ece4cf'), boneD = S.C('#c9bc98'), tc = new THREE.Color(), obstacles = [];
  const bc = (gy) => (v) => S.lerpC(boneD, bone, (v.y - gy) / 1.2, tc);
  const sides = far ? 3 : 6, L = 26 * scale;
  // spine: high over the ribcage, sagging into the sand towards the tail (u from -L/2 tail to +L/2 neck)
  const nV = far ? 10 : 30, spine = [];
  for (let i = 0; i <= nV; i++) {
    const a = i / nV, u = -L / 2 + a * L * 0.82, [x, z] = W(u, 0.5 * Math.sin(a * 3)), g = G(x, z);
    const y = g + mix(0.15, 4.9 * scale, sm(0.05, 0.45, a)) - 0.4 * sm(0.85, 1, a);
    spine.push({ u, x, z, y, g, a });
  }
  if (!far) for (const v of spine) {
    if (due()) { yield; pace.resume(); }
    const r = (0.28 + 0.32 * sm(0, 0.6, v.a)) * scale;
    b.add(S.blobGeo(0, 0.12, v.u), S.mat(v.x, v.y, v.z, 0, heading, 0, r * 1.1, r, r * 0.8), bc(v.g), { jitter: 0.05 });
    if (v.a > 0.25) {
      b.add(S.unitBox, S.mat(v.x, v.y + r * 1.3, v.z, -0.35, heading, 0, 0.08 * scale, r * 1.7, r * 0.45), bc(v.g));                       // spinous process
      b.add(S.unitBox, S.mat(v.x, v.y, v.z, 0, heading, 0, r * 4.2, 0.1 * scale, r * 0.7), bc(v.g));                                   // transverse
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
        b.add(S.tubeGeo(pts, rad, 5, true), null, bc(g)); obstacles.push({ x: fx, z: fz, r: 0.5 });
        continue;
      }
      const end = broken ? 0.45 + rng() * 0.3 : 1, steps = far ? 4 : 7;
      let lx = 0, lz = 0, gy = 0;
      for (let j = 0; j <= steps; j++) {
        const s = (j / steps) * end, ww = sd * (0.4 + span * Math.sin(s * Math.PI * 0.62) / Math.sin(Math.PI * 0.62)), du = -0.6 * s * s * scale;
        const [x, z] = W(v.u + du, ww), g = G(x, z), y = mix(v.y, g - 0.25, Math.pow(s, 1.7)) + 0.9 * scale * Math.sin(s * Math.PI) * (1 - s);
        pts.push(new THREE.Vector3(x, y, z)); rad.push((0.24 - 0.1 * s) * scale); lx = x; lz = z; gy = g;
      }
      b.add(S.tubeGeo(pts, rad, sides, true), null, bc(gy));
      if (!broken) obstacles.push({ x: lx, z: lz, r: 0.4 * scale });
      else { // the broken-off piece lies below
        const [px, pz] = W(v.u + (rng() - 0.5), sd * (span + 0.4)), g = G(px, pz), ry = rng() * TAU;
        b.add(S.tubeGeo([new THREE.Vector3(px - Math.cos(ry) * 1.3, g + 0.08, pz + Math.sin(ry) * 1.3), new THREE.Vector3(px, g + 0.35, pz), new THREE.Vector3(px + Math.cos(ry) * 1.2, g + 0.1, pz - Math.sin(ry) * 1.2)], [0.13, 0.15, 0.1], 5, true), null, bc(g));
        obstacles.push({ x: px, z: pz, r: 0.45 });
      }
    }
  }
  // skull: a broad flat cranium with the long rostrum pointing forward, resting on the sand, and the two bowed jaws
  const head = spine[nV], su = head.u + 2.2 * scale, [sx, sz] = W(su, 0), sg = G(sx, sz);
  b.add(S.blobGeo(far ? 0 : 1, 0.1, 9), S.mat(sx, sg + 0.8 * scale, sz, 0.12, heading, 0, 2.3 * scale, 0.95 * scale, 2.4 * scale), bc(sg), { jitter: 0.04 });
  const rost = new THREE.ConeGeometry(1.5, 1, far ? 4 : 6, 1).rotateX(Math.PI / 2).translate(0, 0, 0.5);
  { const [rx, rz] = W(su + 1.4 * scale, 0); b.add(rost, S.mat(rx, sg + 0.75 * scale, rz, -0.05, heading, 0, scale * 1.35, scale * 0.5, scale * 6.4), bc(sg)); }
  for (let i = 0; i < 4; i++) { const [ox, oz] = W(su + i * 1.7 * scale, 0); obstacles.push({ x: ox, z: oz, r: (2.2 - i * 0.4) * scale }); }
  for (const sd of [-1, 1]) { // mandibles bow outward, lying on the sand
    const pts = [], rad = [];
    for (let j = 0; j <= (far ? 3 : 8); j++) {
      const s = j / (far ? 3 : 8), [x, z] = W(su - 1.5 * scale + s * 8.5 * scale, sd * (2.4 + 1.7 * Math.sin(s * Math.PI) - 1.6 * s) * scale), g = G(x, z);
      pts.push(new THREE.Vector3(x, g + 0.32 * scale + 0.35 * Math.sin(s * Math.PI) * scale, z)); rad.push((0.32 - 0.14 * s) * scale);
      if (!far && j % 2 === 0) obstacles.push({ x, z, r: 0.45 * scale });
    }
    b.add(S.tubeGeo(pts, rad, sides, true), null, bc(G(...W(su, sd * 3))));
  }
  if (!far) { // flipper bones and a few loose vertebrae half buried
    for (const sd of [-1, 1]) {
      const [fx, fz] = W(spine[Math.round(0.78 * nV)].u, sd * 5.2 * scale), g = G(fx, fz);
      for (let i = 0; i < 4; i++) { const [px, pz] = [fx + (rng() - 0.5) * 1.5, fz + (rng() - 0.5) * 1.5]; b.add(S.unitCyl5, S.mat(px, g - 0.05, pz, Math.PI / 2, heading + sd * 0.9 + (rng() - 0.5), 0, 0.12, 1.4 - i * 0.2, 0.12), bone); }
      obstacles.push({ x: fx, z: fz, r: 0.9 });
    }
    for (let i = 0; i < 5; i++) { const [px, pz] = W(-L / 2 - 1 - rng() * 4, (rng() - 0.5) * 5), g = G(px, pz); b.add(S.blobGeo(0, 0.15, i + 20), S.mat(px, g + 0.05, pz, 0.4, rng() * 6, 0.2, 0.3, 0.22, 0.25), bc(g)); }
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
  const dk = S.addDock(K.builder, rng, H, jx - dv[0] * 4, jz - dv[1] * 4, dir, len + 4, { crates: false });
  K.walk.push(...dk.walk); K.docks.push(dk.dock); obstacles.push(...dk.obstacles);
  for (let i = 0; i < 5; i++) { // the old jetty went further once: leaning stumps of its posts
    const a = len + 4 + 2.5 + i * 3.2, x = jx - dv[0] * 4 + dv[0] * a + dv[1] * (i & 1 ? 1.1 : -1.1), z = jz - dv[1] * 4 + dv[1] * a - dv[0] * (i & 1 ? 1.1 : -1.1), g = H(x, z);
    S.cyl(K.builder, x, g - 0.3, z, 0.15, 1.4 + rng() * 0.9 - g * 0.2 - i * 0.15, S.C('#5a4a3c'), (rng() - 0.5) * 0.3, (rng() - 0.5) * 0.3, { jitter: 0.1 });
  }
  const nearDock = (x, z) => Math.hypot(x - jx, z - jz) < 9 || (Math.abs((x - jx) * dv[1] - (z - jz) * dv[0]) < 5 && ((x - jx) * dv[0] + (z - jz) * dv[1]) > -6 && ((x - jx) * dv[0] + (z - jz) * dv[1]) < len + 22);
  yield 'jetty';
  // dark basalt bluffs on the far side
  const { lines: cl } = yield* S.traceLines(H, I, 400, 3, K.pace, 0.6);
  const cliffs = yield* S.cliffMesh(cl, H, { pace: K.pace, minTop: 6, maxTop: 26, ds: 3, rows: 7, jag: 1.5, seed: 8, bands: ['#4a4640', '#57524b', '#3e3a36', '#625c54'],
    lip: '#7d8a50', foot: '#2f2c2a', skip: (x, z) => shp.geo(x, z).beach > 0.15 });
  if (cliffs) K.group.add(cliffs);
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
  settleRocks(K);                                                               // islands/landform.js: no rock left buried in the reworked ground
  K.landmarks.push({ name: 'Whale skeleton', x: skel.centre.x, y: skel.centre.y + 5, z: skel.centre.z }, { name: 'Old jetty', x: dk.end.x, y: 1.2, z: dk.end.z });
  dropOverCuts(K);          // islands/landform.js: nothing left standing in the air over a cliff-dive pool or a carve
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
