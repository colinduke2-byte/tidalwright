// Tidewright shore kit (Phase 3, agent B): everything islands share for land and shore.
// - Builder and geometry helpers (flat-shaded, vertex-coloured, merged), and a library of instanced props built once
//   and shared by every island: rocks, boulders, pebbles, shells, driftwood, seaweed, palms, shrubs, grasses, ferns,
//   flowers, reeds, mangroves, windswept trees, dead trees.
// - Shared materials: toon (makeToonMaterial), rock (wet and weedy near the waterline), sway (vegetation in the wind),
//   swash (foam lace and a thin sheet of water running up and down the beach).
// - Coast tools: swash ribbons along gentle beaches, cliff faces along steep shores, a wrack line of seaweed, wood and
//   shells, rocky shore clusters and tide pools, beach grass; wooden docks; ground painters; far (low-poly) islands.
// Shared geometries and materials live for the whole session (they are small); per-island meshes are disposed by the
// island's dispose().
import { cutMesh } from './hullcut.js';   // nothing of the sea inside a hull
import * as THREE from 'three';
import { SHARED, makeToonMaterial, twinMaterial, tideOn } from './shared.js';
export { twinMaterial };
import { LOOK } from './ocean.js';
import { SEA, TIDE_SEA, TW_SEA_GLSL } from './sealevel.js';   // the tide: the swash goes with it
import { HAZE, SKY_GLSL, HAZE_GLSL } from './horizon.js';
import { shadowNear, lodSplit, frameBudget } from './lod.js';
import { SKYLINE, VIEW } from './skyline.js';   // what the land hides from where you stand
import { boomSolids } from './boom-cover.js';
import { foliageMaterial, openSight, frond, leafBlob } from './foliage.js';
import { TAU, N, fbm, sm, mix, clamp, mulberry, resample, traceContours, runToEnd, ringOn } from './islands/common.js';
import { UNDER, tint, poissonCluster, seaBias, clumpField } from './veg-kit.js';
import { rockDefs } from './rock-kit.js';
import { COLD_UNI, COLD_HEAD, COLD_DEEP } from './cold-rock.js';   // what grows on rock under the north's water
import { rockV2, rockUniforms, PROP_HEAD, PROP_FRAG, wearGeo } from './rock-look.js';   // stone detail on the boulders
import { strataMaterial, softenSteps } from './cliff-kit.js';   // the cliff faces' strata material (cliff-kit imports this module too; both are used at call time only)
export { runToEnd };
/** 0 by day .. 1 at night (sky.js drives it). */
export const night = () => SHARED.night.value;
/** Waterline contours of an island's shape over a square of half-size ext (generator). */
export function* traceLines(H, I, ext, cell = 4, pace = null, level = 0) { return yield* traceContours(H, I.x - ext, I.z - ext, I.x + ext, I.z + ext, cell, level, pace); }

const V3 = THREE.Vector3;
// Performance (package F): a thing that is built once and never moves keeps the matrix composed here, and three stops composing it
// every frame. Every one is marked; tests/perf/static-matrix.mjs recomposes each marked object on a tour and checks it still matches.
function freezeMatrix(o) { o.updateMatrix(); o.matrixAutoUpdate = false; o.userData.staticMatrix = true; return o; }
export const C = (h) => new THREE.Color(h);
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new V3(), _s = new V3();
export function mat(x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) { _e.set(rx, ry, rz, 'YXZ'); _q.setFromEuler(_e); return new THREE.Matrix4().compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz)); }
export const lerpC = (a, b, t, out = new THREE.Color()) => out.copy(a).lerp(b, clamp(t, 0, 1));

// ───────────────────────── merged geometry builder ─────────────────────────
const _bv = new V3(), _be = new Float64Array(21), _bo = Uint8Array.of(0, 7, 14, 0, 14, 7);   // (one triangle at a time: its corners of x, y, z, r, g, b, sway)
/** three's computeVertexNormals for corners of their own, for the floats [i, end) of P: the same operations in the same order, so the same bits. */
function flatNormals(P, M, i, end) {
  for (; i < end; i += 9) {
    const bx = P[i + 3], by = P[i + 4], bz = P[i + 5], cx = P[i + 6] - bx, cy = P[i + 7] - by, cz = P[i + 8] - bz, ax = P[i] - bx, ay = P[i + 1] - by, az = P[i + 2] - bz;
    M[i] = cy * az - cz * ay; M[i + 1] = cz * ax - cx * az; M[i + 2] = cx * ay - cy * ax;
    const x = M[i], y = M[i + 1], z = M[i + 2], k = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
    M[i] = M[i + 3] = M[i + 6] = x * k; M[i + 1] = M[i + 4] = M[i + 7] = y * k; M[i + 2] = M[i + 5] = M[i + 8] = z * k;
  }
}
export class Builder { // accumulates flat-shaded, vertex-coloured triangles (optionally a sway weight per vertex)
  constructor(seed = 1) { this.pos = []; this.col = []; this.sway = []; this.lf = []; this.nrm = []; this.rng = mulberry(seed); }   // lf, nrm: leaf cards only (foliage.js), padded with zeros
  add(geo, m, color, o = {}) {
    const g = geo.index ? geo.toNonIndexed() : geo, p = g.attributes.position, v = _bv, e = _be, fn = typeof color === 'function', sway = o.sway, n = o.double ? 6 : 3, P = this.pos, C = this.col, W = this.sway;
    for (let t = 0; t < p.count / 3; t++) {
      const j = o.jitter ? 1 + (this.rng() - 0.5) * o.jitter : 1;
      for (let k = 0; k < 3; k++) {
        v.fromBufferAttribute(p, t * 3 + k); if (m) v.applyMatrix4(m);
        const c = fn ? color(v, k) : color, i = k * 7;
        e[i] = v.x; e[i + 1] = v.y; e[i + 2] = v.z; e[i + 3] = c.r * j; e[i + 4] = c.g * j; e[i + 5] = c.b * j; e[i + 6] = sway ? sway(v) : 0;
      }
      for (let q = 0; q < n; q++) { const i = _bo[q]; P.push(e[i], e[i + 1], e[i + 2]); C.push(e[i + 3], e[i + 4], e[i + 5]); W.push(e[i + 6]); }
    }
    if (g !== geo) g.dispose();
    return this;
  }
  get tris() { return this.pos.length / 9; }
  geometry(withSway) { return runToEnd(this.geometrySteps(withSway)); }
  /** The same, giving way between the arrays (a whole island's or the town's leaves took 8 to 12 ms in one go). */
  *geometrySteps(withSway) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(yield* floats(this.pos), 3));
    yield;
    g.setAttribute('color', new THREE.BufferAttribute(yield* floats(this.col), 3));
    if (withSway) g.setAttribute('aSway', new THREE.Float32BufferAttribute(this.sway, 1));
    yield;
    { const P = g.attributes.position.array, M = new Float32Array(P.length); for (let i = 0; i < P.length; i += 90000) { if (i) yield; flatNormals(P, M, i, Math.min(P.length, i + 90000)); } g.setAttribute('normal', new THREE.BufferAttribute(M, 3)); }
    if (this.lf.length) {
      yield;   // leaf cards (foliage.js): atlas uv and a leaf flag per vertex, and the cluster's own rounded normals on the card vertices
      const n = this.pos.length / 3; while (this.lf.length < n * 3) this.lf.push(0, 0, 0); while (this.nrm.length < n * 3) this.nrm.push(0, 0, 0);
      g.setAttribute('aLf', new THREE.Float32BufferAttribute(this.lf, 3));
      const na = g.attributes.normal;
      for (let i = 0; i < n; i++) if (this.nrm[i * 3] || this.nrm[i * 3 + 1] || this.nrm[i * 3 + 2]) na.setXYZ(i, this.nrm[i * 3], this.nrm[i * 3 + 1], this.nrm[i * 3 + 2]);
    }
    return g;
  }
}
/** A list as 32-bit floats, 90000 at a time (a big island's took 2 to 3 ms in one go). */
function* floats(L) { const n = L.length, F = new Float32Array(n); for (let i = 0; i < n; i += 90000) { if (i) yield; floatRun(L, F, i, Math.min(n, i + 90000)); } return F; }
function floatRun(L, F, i0, i1) { for (let i = i0; i < i1; i++) F[i] = L[i]; }
export function tubeGeo(pts, radii, sides = 5, cap = true) {
  const pos = [], idx = [], n = pts.length, T = new V3(), N1 = new V3(), B1 = new V3(), up = new V3(0, 1, 0), alt = new V3(1, 0, 0), N0 = new V3(), T0 = new V3();
  for (let i = 0; i < n; i++) {
    T.subVectors(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)]).normalize();
    N1.crossVectors(Math.abs(T.y) > 0.95 ? alt : up, T).normalize(); if (i) ringOn(N1, T, N0, T0); N0.copy(N1); T0.copy(T); B1.crossVectors(T, N1);
    for (let k = 0; k < sides; k++) { const a = (k / sides) * TAU, c = Math.cos(a) * radii[i], s = Math.sin(a) * radii[i]; pos.push(pts[i].x + N1.x * c + B1.x * s, pts[i].y + N1.y * c + B1.y * s, pts[i].z + N1.z * c + B1.z * s); }
  }
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < sides; k++) { const a = i * sides + k, b = i * sides + (k + 1) % sides, c = a + sides, d = b + sides; idx.push(a, b, c, b, d, c); }
  if (cap) {
    const e = pts[n - 1], ap = pos.length / 3; T.subVectors(e, pts[n - 2]).normalize();
    pos.push(e.x + T.x * radii[n - 1] * 0.7, e.y + T.y * radii[n - 1] * 0.7, e.z + T.z * radii[n - 1] * 0.7);
    for (let k = 0; k < sides; k++) idx.push((n - 1) * sides + k, (n - 1) * sides + (k + 1) % sides, ap);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); return g;
}
export function ribbonGeo(c, side, hw, fold = 0.2) { // centre-line ribbon with a raised mid rib (leaves, blades)
  const pos = [], idx = [];
  for (let i = 0; i < c.length; i++) {
    const w = hw[i], sv = side[i] || side[0];
    pos.push(c[i].x - sv.x * w, c[i].y - sv.y * w, c[i].z - sv.z * w, c[i].x, c[i].y + fold * w, c[i].z, c[i].x + sv.x * w, c[i].y + sv.y * w, c[i].z + sv.z * w);
    if (i) { const a = (i - 1) * 3, b = i * 3; idx.push(a, a + 1, b, a + 1, b + 1, b, a + 1, a + 2, b + 1, a + 2, b + 2, b + 1); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); return g;
}
export function bladeGeo(c, side, hw) { // flat blade, two triangles per segment
  const pos = [], idx = [];
  for (let i = 0; i < c.length; i++) {
    const w = hw[i], sv = side[i] || side[0];
    pos.push(c[i].x - sv.x * w, c[i].y - sv.y * w, c[i].z - sv.z * w, c[i].x + sv.x * w, c[i].y + sv.y * w, c[i].z + sv.z * w);
    if (i) { const a = (i - 1) * 2, b = i * 2; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); return g;
}
/** A blade of grass: as bladeGeo, but the last piece runs out to a point (one triangle, not two). */
export function tipGeo(c, side, hw) { const g = bladeGeo(c, side, hw), i = g.index.array; g.setIndex(Array.from(i.slice(0, i.length - 3))); return g; }
export function blobGeo(detail, rough, seed, flatBottom) { // displaced low-poly rock
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position, v = new V3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    const k = 1 + rough * N(v.x * 1.9 + seed, v.y * 1.7 + v.z * 2.3 + seed * 0.7) + rough * 0.4 * N(v.x * 4.1 + v.z * 3.7, v.y * 4.3 + seed);
    v.multiplyScalar(k); if (flatBottom !== undefined && v.y < flatBottom) v.y = flatBottom;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}
export const unitBox = new THREE.BoxGeometry(1, 1, 1);
export const unitCyl = new THREE.CylinderGeometry(1, 1, 1, 7).translate(0, 0.5, 0);
export const unitCyl5 = new THREE.CylinderGeometry(1, 1, 1, 5).translate(0, 0.5, 0);
export const unitIco = new THREE.IcosahedronGeometry(1, 0);
export const box = (b, x, y, z, sx, sy, sz, col, ry = 0, rx = 0, rz = 0, o) => b.add(unitBox, mat(x, y, z, rx, ry, rz, sx, sy, sz), col, o);
export const cyl = (b, x, y, z, r, h, col, rx = 0, rz = 0, o) => b.add(unitCyl, mat(x, y, z, rx, 0, rz, r, h, r), col, o);

// ───────────────────────── materials (shared, created once) ─────────────────────────
let MATS = null;
/** Tide pool fill: 1 = full (low tide), 0 = drawn down (high water). tide-pools.js writes it; the pool water material reads it. */
export const POOL = { fill: { value: 1 } };
const SWAY_VS = `#include <begin_vertex>
  #ifdef USE_INSTANCING
    float twPh = uTime * 1.5 + instanceMatrix[3].x * 0.35 + instanceMatrix[3].z * 0.3 + transformed.x * 0.2;
  #else
    float twPh = uTime * 1.5 + transformed.x * 0.35 + transformed.z * 0.3;
  #endif
  transformed.x += sin(twPh) * aSway * 0.8 + sin(twPh * 2.3) * aSway * 0.15;
  transformed.z += cos(twPh * 0.9) * aSway * 0.5;`;
/** solid's twin for the kit's own plain meshes (P2-09). */
const solidPlain = () => twinMaterial(mats().solid, 'plain');
export function mats() {
  if (MATS) return MATS;
  const solid = makeToonMaterial({ vertexColors: true, key: 'isle-solid' });
  // perf review 2 (P2-09): solid and solid2 are drawn by plain meshes, instanced ones and instanced ones with their own colours,
  // and three chose the program again at every switch between them in the draw list. The kit's own users get a twin per kind
  // (shared.js twinMaterial: the very same program and uniforms): its plain meshes (far-land, far-fur, far-props, isle-props)
  // and its coloured instanced sets (finishG, and lodSplit's far sets made from them). Each twin is made right after its
  // material, so the draw order against every other material is kept; other modules' users keep the material itself.
  tideOn(twinMaterial(solid, 'plain')); twinMaterial(solid, 'icol');   // (an island's own docks, piles, ladders and rocks stand in the tide: shared.js tideOn)
  const solid2 = makeToonMaterial({ vertexColors: true, side: THREE.DoubleSide, key: 'isle-solid2' });
  // its twin for the traders' hulls and the town's boats and buoys (plain meshes; shared.js twinMaterial: no program switch in the
  // draw list). Made here, right after it, so its id follows solid2's and the draw order against every other material is kept.
  twinMaterial(solid2, 'plain'); twinMaterial(solid2, 'icol'); tideOn(twinMaterial(solid2, 'tide'));   // 'tide': what stands in the sea and stays put (Gullhaven's quay)
  // Rock: wet, weed and barnacles where the tide goes (shared.js tideOn), lighter dry tops.
  const rock = makeToonMaterial({ vertexColors: true, key: 'isle-rock', onShader: (sh) => {
    Object.assign(sh.uniforms, rockUniforms(), COLD_UNI);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + PROP_HEAD() + (rockV2() ? COLD_HEAD() : '')).replace('#include <color_fragment>', `#include <color_fragment>${PROP_FRAG()}
      {
        float wy = vTwWorld.y;
        diffuseColor.rgb *= mix(1.0, 0.6, 1.0 - smoothstep(-0.65, -0.35, wy));   // under the band: the dark of rock that never dries
        // lichen: round crusts up to a hand across, gathered in some places and none in others (as one smooth swell a metre long it was a yellow smear)
        vec3 lp = vTwWorld * 4.2 + 0.18 * sin(vTwWorld.zxy * 21.0), li = floor(lp), lh = fract(sin(vec3(dot(li, vec3(127.1, 311.7, 74.7)), dot(li, vec3(269.5, 183.3, 246.1)), dot(li, vec3(113.5, 271.9, 124.6)))) * 43758.5453);
        float lr = 0.4 * lh.x * smoothstep(0.1, 0.75, sin(vTwWorld.x * 1.3 + vTwWorld.y * 2.1) * sin(vTwWorld.z * 1.1 - vTwWorld.y * 1.7)), ld = length(lp - li - 0.4 - 0.2 * lh), lw = max(0.03, fwidth(vTwWorld.x + vTwWorld.y + vTwWorld.z) * 3.0);
        float lichen = smoothstep(lr, lr - lw, ld) * smoothstep(0.05, 0.12, lr) * smoothstep(0.35, 0.1, lw) * smoothstep(1.5, 3.0, wy);
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.80, 0.77, 0.58), vec3(0.72, 0.76, 0.68), lh.y) * (0.35 + dot(diffuseColor.rgb, vec3(0.4, 0.5, 0.1))), lichen * 0.42);
      }${rockV2() ? `
      { vec3 twDx = dFdx(vTwWorld), twDy = dFdy(vTwWorld), twNu = normalize(vTwNormal);${COLD_DEEP('1.0')} }` : ''}`);
  } });
  tideOn(rock);
  const sway = makeToonMaterial({ vertexColors: true, side: THREE.DoubleSide, key: 'isle-sway', onShader: (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aSway;\nuniform float uTime;').replace('#include <begin_vertex>', SWAY_VS); openSight(sh);
  } });
  // Swash: foam lace riding up the beach and sliding back, a thin sheen of water behind it, leftover lace.
  const swash = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  swash.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = SHARED.time; sh.uniforms.uFoam = LOOK.foam;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nattribute vec3 aSw;\nvarying vec3 vSw;\n${TW_SEA_GLSL}\nattribute vec2 aSwN; attribute vec4 aSwX, aSwY; varying float vSwK;`).replace('#include <begin_vertex>', `#include <begin_vertex>
      vSw = aSw; vSwK = 1.0;
      if (uTwSea != 0.0) {   // the tide carries the ribbon along the beach: where its line stands, and how high the ground is, at four other levels
        float k = clamp(abs(uTwSea) / ${SWASH_L[0].toFixed(2)}, 0.0, 2.0); vec2 a = uTwSea < 0.0 ? aSwX.xy : aSwX.zw, b = uTwSea < 0.0 ? aSwY.xy : aSwY.zw;
        vec2 far = step(500.0, a); a -= 1000.0 * far;
        float s = k < 1.0 ? a.x * k : mix(a.x, a.y, k - 1.0), y = k < 1.0 ? mix(position.y, b.x, k) : mix(b.x, b.y, k - 1.0);
        vSwK = k < 1.0 ? 1.0 - far.x * min(k * 5.0, 1.0) : mix(1.0 - far.x, 1.0 - max(far.x, far.y), min((k - 1.0) * 5.0, 1.0));   // (too far off: it is gone before the water has left it by more than 5 cm, as on a flat the ebb bares)
        transformed.xz += aSwN * s; transformed.y = y;
      }`);
    sh.uniforms.uTwSea = SEA.u;
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      uniform float uTime; uniform vec3 uFoam; varying vec3 vSw; varying float vSwK;
      float swH(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float swN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(swH(i), swH(i + vec2(1, 0)), f.x), mix(swH(i + vec2(0, 1)), swH(i + vec2(1, 1)), f.x), f.y); }`)
      .replace('vec4 diffuseColor = vec4( diffuse, opacity );', `
        float across = vSw.x, along = vSw.y, reach = vSw.z;
        float ph = fract(uTime * 0.085 + along * 0.004 + swN(vec2(along * 0.012, 3.0)) * 0.7);
        float up = ph < 0.25 ? smoothstep(0.0, 0.25, ph) : 1.0 - smoothstep(0.25, 1.0, ph);
        float front = -0.7 + (reach * (0.5 + 0.5 * swN(vec2(along * 0.11, 9.0))) + 0.7) * up;   // (in tongues: no two metres of a beach are reached alike)
        float n1 = swN(vec2(along * 0.5, across * 1.4 - uTime * 0.15)), n2 = swN(vec2(along * 1.9 + 7.0, across * 2.7));
        float edge = front + (n1 - 0.5) * 0.55;
        float lace = (1.0 - smoothstep(0.0, 0.28 + 0.2 * up, abs(across - edge))) * (0.55 + 0.45 * smoothstep(0.2, 0.42, n2));
        lace *= mix(1.0, smoothstep(0.42, 0.75, n1 * 0.5 + n2 * 0.5) * 0.7, smoothstep(0.16, 0.5, ph)) * (1.0 - 0.6 * smoothstep(0.5, 1.0, ph));   // bright while it runs up; then the front stops, breaks into flecks and goes, as the water drains back from it
        float behind = 1.0 - smoothstep(edge - 0.15, edge + 0.05, across);
        float web = smoothstep(0.54, 0.72, swN(vec2(along * 2.6 + uTime * 0.05, across * 2.6))) * behind * (0.25 + 0.35 * (1.0 - up));
        float sheet = behind * 0.16;
        // last high-water line: a faint dashed scum line at the top of the reach
        float mark = (1.0 - smoothstep(0.0, 0.1, abs(across - reach * 0.96 + (n1 - 0.5) * 0.4))) * step(0.6, n2) * 0.12;
        float a = max(max(lace * 0.92, web), max(sheet, mark));
        a *= vSwK * smoothstep(-1.25, -0.6, across) * (1.0 - smoothstep(reach + 0.2, reach + 0.6, across));
        vec4 diffuseColor = vec4(mix(uFoam * 0.82 + vec3(0.02, 0.06, 0.07), uFoam, max(lace, web)), a);`);
  };
  swash.customProgramCacheKey = () => 'isle-swash'; cutMesh(swash);
  const water = makeToonMaterial({ color: '#4fb8b8', key: 'isle-pool' }); water.transparent = true; water.opacity = 0.72; water.depthWrite = false;
  // Tide pool water (tide-pools.js sets POOL.fill: 1 at low tide, 0 at high water): you look through it at a sandy, weedy floor
  // that moves with the view (parallax), caustics play on the floor, the edge pulls back as the pool drains, and the surface
  // carries a sky sheen.
  const poolw = makeToonMaterial({ vertexColors: true, key: 'isle-poolw', onShader: (sh) => {
    sh.uniforms.uPoolFill = POOL.fill;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vPl;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPl = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vPl; uniform float uPoolFill;
      float plH(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float plN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(plH(i), plH(i + vec2(1, 0)), f.x), mix(plH(i + vec2(0, 1)), plH(i + vec2(1, 1)), f.x), f.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float plSheen = 0.0;
        float pr = length(vPl.xz), fr = (0.52 + 0.48 * uPoolFill) * (1.0 - 0.34 * plN(vTwWorld.xz * 1.5) - 0.1 * plN(vTwWorld.xz * 6.0));   // (the water's edge follows the bumps of the rock: it was a polygon)
        vec3 plC = clamp(vColor * 2.2, 0.22, 1.0);   // the stone it lies in: a pool in black lava is dark
        if (pr > fr) { diffuseColor.rgb = vec3(0.2, 0.18, 0.14) * plC; diffuseColor.a = 0.62 * (1.0 - smoothstep(fr, fr + 0.2, pr)); }   // wet stone round it
        else {
          vec3 plV = normalize(cameraPosition - vTwWorld);
          float deep = (0.15 + 0.3 * uPoolFill) * (1.0 - 0.55 * pr * pr);
          vec2 fp = vTwWorld.xz - plV.xz / max(plV.y, 0.22) * deep;
          float stones = plN(fp * 2.4), grain = plN(fp * 9.0), weed = smoothstep(0.52, 0.78, plN(fp * 3.3 + 7.0));
          vec3 floorC = mix(vec3(0.62, 0.54, 0.40), vec3(0.34, 0.36, 0.30), smoothstep(0.45, 0.7, stones));
          floorC = mix(floorC, vec3(0.18, 0.34, 0.16), weed * 0.8) * (0.8 + 0.4 * grain) * plC;
          floorC += vec3(0.5, 0.7, 0.6) * twCaustic(fp * 2.0, uTime * 1.3) * 0.22;
          float tint = clamp(0.12 + deep * 1.2, 0.0, 0.6);
          diffuseColor.rgb = mix(floorC, vec3(0.1, 0.46, 0.5) * (0.35 + 0.65 * plC), tint) * (0.78 + 0.22 * uPoolFill);
          diffuseColor.a = mix(0.62, 1.0, smoothstep(fr, fr - 0.13, pr)) * (0.9 + 0.1 * (1.0 - uPoolFill));
          plSheen = 1.0;
        }`)
      .replace('#include <opaque_fragment>', `
        if (plSheen > 0.5) {
          vec3 plV2 = normalize(cameraPosition - vTwWorld);
          float plF = pow(1.0 - clamp(plV2.y, 0.0, 1.0), 3.0);
          vec3 plR = reflect(-normalize(uWetSun), vec3(0.0, 1.0, 0.0));
          float plSun = pow(max(dot(plR, plV2), 0.0), 40.0);
          outgoingLight += (vec3(0.5, 0.72, 0.88) * plF * 0.6 + vec3(1.0, 0.95, 0.85) * plSun * 0.9) * (1.0 - 0.8 * uWetNight);
        }
        #include <opaque_fragment>`);
    sh.uniforms.uWetSun = SHARED.sunDir; sh.uniforms.uWetNight = SHARED.night;
    sh.fragmentShader = sh.fragmentShader.replace('varying vec3 vPl;', 'varying vec3 vPl; uniform vec3 uWetSun; uniform float uWetNight;');
  } });
  poolw.transparent = true; poolw.depthWrite = false; poolw.polygonOffset = true; poolw.polygonOffsetFactor = -1; poolw.polygonOffsetUnits = -2;
  const glow = new THREE.MeshBasicMaterial({ color: '#ffd889' });
  const flap = makeToonMaterial({ vertexColors: true, side: THREE.DoubleSide, key: 'isle-flap', onShader: (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aSway;\nuniform float uTime;').replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        float twF = uTime * 7.5 + instanceMatrix[3].x * 0.9 + instanceMatrix[3].z * 0.4;
      #else
        float twF = uTime * 7.5;
      #endif
      transformed.y += sin(twF) * aSway * (0.15 + 0.85 * smoothstep(-0.1, 0.5, sin(twF * 0.11)));   // a few beats, then a glide`);
  } });
  const lf = foliageMaterial('isle-leaf'); lf.mat.userData.depth = lf.depth;   // leaf cards and their leafy shadows (foliage.js)
  MATS = { solid, solid2, rock, sway, leaf: lf.mat, swash, water, poolw, glow, flap };
  return MATS;
}

// ───────────────────────── prop library (shared geometries, built on first use) ─────────────────────────
const gray = (v) => new THREE.Color().setRGB(v, v, v);
const LIB = {}, LIBMAT = {};
// Phase 6 performance pass: sets of at least LOD_MIN_N instances draw their far look-alike (makeLod) beyond LOD_NEAR_D m of the focus
const LOD_NEAR_D = 170, LOD_BUSH_D = 115, LOD_MIN_N = 24;   // (bushes and tufts, a metre or so high, go over to their look-alike sooner than the trees)
// makeLod (optional): a cheaper look-alike drawn for the instances far from the focus (lod.js lodSplit; Scatter.finishG)
function libAdd(key, makeGeo, matKey, cast = true, makeLod = null, farD = Infinity) { LIB[key] = { make: makeGeo, geo: null, mat: matKey, cast, makeLod, lodGeo: null, farD }; }
export function libGeo(key) { const e = LIB[key]; if (!e.geo) { e.geo = e.make(); e.tris = (e.geo.index ? e.geo.index.count : e.geo.attributes.position.count) / 3; } return e; }
function libLod(key) { const e = libGeo(key); if (e.makeLod && !e.lodGeo) e.lodGeo = e.makeLod(); return e.lodGeo; }

function rockGeo(seed, rough, flat, squash = 1) {
  const g = blobGeo(1, rough, seed, flat), tc = new THREE.Color();
  return wearGeo(new Builder(seed | 0).add(g, mat(0, 0, 0, 0, 0, 0, 1, squash, 1), (v) => {
    const t = (v.y + 0.6) / 1.6, cr = 0.5 + 0.5 * N(v.x * 3.1 + seed, v.z * 3.1 + v.y * 2);
    return tc.copy(gray(0.7 + 0.38 * t)).multiplyScalar(0.86 + 0.22 * cr);
  }, { jitter: 0.1 }).geometry(), 0.55);
}
libAdd('rockA', () => rockGeo(3.3, 0.3, -0.45), 'rock');
libAdd('rockB', () => rockGeo(11.7, 0.36, -0.35, 0.8), 'rock');
libAdd('rockC', () => rockGeo(23.1, 0.22, -0.5, 1.25), 'rock');
libAdd('slab', () => rockGeo(41.5, 0.18, -0.25, 0.42), 'rock');
libAdd('pebbles', () => {
  const b = new Builder(5), r = b.rng;
  for (let i = 0; i < 4; i++) { const a = r() * TAU, d = r() * 0.9; b.add(blobGeo(0, 0.2, i * 3.1), mat(Math.sin(a) * d, 0.05, Math.cos(a) * d, 0, r() * 6, 0, 0.12 + r() * 0.16, 0.08 + r() * 0.06, 0.13 + r() * 0.12), gray(0.75 + r() * 0.35), { jitter: 0.12 }); }
  return b.geometry();
}, 'rock', false);
libAdd('shell', () => {
  const g = new THREE.SphereGeometry(1, 8, 2, 0, TAU, 0, Math.PI / 2), p = g.attributes.position, v = new V3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const a = Math.atan2(v.z, v.x), k = 1 + 0.1 * Math.sin(a * 7); p.setXYZ(i, v.x * k, v.y * 0.4, v.z * k * 0.85); }
  return new Builder(2).add(g, null, (q) => gray(0.75 + 0.15 * Math.sin(Math.atan2(q.z, q.x) * 7) + q.y * 0.4)).geometry();
}, 'solid', false);
libAdd('driftwood', () => {
  const b = new Builder(8), bark = C('#b3a48e'), pale = C('#ddd2bd'), tc = new THREE.Color();
  const col = (v) => lerpC(bark, pale, 0.5 + 0.5 * Math.sin(v.x * 4.0 + v.z * 1.3), tc);
  b.add(tubeGeo([new V3(-1.6, 0.16, 0), new V3(-0.5, 0.2, 0.08), new V3(0.6, 0.17, -0.05), new V3(1.7, 0.12, 0.06)], [0.2, 0.18, 0.15, 0.08], 6, true), null, col);
  b.add(tubeGeo([new V3(0.3, 0.2, 0), new V3(0.8, 0.32, 0.45), new V3(1.1, 0.36, 0.85)], [0.08, 0.06, 0.03], 4, true), null, col);
  b.add(tubeGeo([new V3(-0.7, 0.2, 0), new V3(-1.0, 0.45, -0.35)], [0.07, 0.03], 4, true), null, col);
  b.add(blobGeo(0, 0.3, 4), mat(-1.75, 0.22, 0, 0, 0, 0, 0.3, 0.28, 0.32), C('#9d8d76'));   // root knot
  return b.geometry();
}, 'solid');
libAdd('seaweed', () => { // a tangle of stranded weed lying on the sand
  const b = new Builder(9), r = b.rng, cs = [C('#4d4a22'), C('#6b5d2a'), C('#3d4a2a'), C('#7a6a32')];
  for (let i = 0; i < 6; i++) {
    const a = r() * TAU, L = 0.6 + r() * 0.9, ox = (r() - 0.5) * 1.2, oz = (r() - 0.5) * 0.5, c = [], sd = [], hw = [];
    for (let j = 0; j <= 3; j++) { const s = j / 3; c.push(new V3(ox + Math.cos(a) * L * s + Math.sin(s * 6 + i) * 0.08, 0.03 + 0.02 * Math.sin(s * 9), oz + Math.sin(a) * L * s * 0.5)); sd.push(new V3(-Math.sin(a), 0, Math.cos(a))); hw.push(0.07 * (1 - s * 0.6)); }
    b.add(bladeGeo(c, sd, hw), null, cs[i & 3], { jitter: 0.15 });
  }
  for (let i = 0; i < 5; i++) b.add(unitIco, mat((r() - 0.5) * 1.2, 0.04, (r() - 0.5) * 0.4, 0, 0, 0, 0.05), C('#8a7a3a'));
  return b.geometry();
}, 'solid2', false);
libAdd('coconut', () => { // a husk: longer than it is wide, a little three-cornered, pale and frayed at the stalk end, dark where it lies
  const g = blobGeo(1, 0.05, 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = (1 + 0.07 * Math.cos(3 * Math.atan2(y, x))) * (1 - 0.12 * z); p.setXYZ(i, x * k, y * k, z * 1.25); }
  const top = C('#8a6440'), low = C('#4a3220'), end = C('#b8945f'), c = new THREE.Color();
  return new Builder(4).add(g, mat(0, 0.14, 0, 0, 0, 0, 0.15), (q) => c.copy(low).lerp(top, sm(0.02, 0.24, q.y)).lerp(end, 0.75 * sm(0.1, 0.18, q.z)).multiplyScalar(1 + 0.12 * Math.sin(Math.atan2(q.y - 0.14, q.x) * 9))).geometry();
}, 'solid', false);

/** The green shaft a palm's fronds come out of (their sheaths, wrapped round the bud): it closes the trunk, which was an open pipe with the crown afloat a
 *  hand's breadth over it. below: a point of the trunk under its top; r: the trunk's radius there. Fifteen faces, 45 cm. */
export function crownShaft(b, top, below, r) {
  const d = new V3().subVectors(top, below).normalize(), lo = C('#8a7a4a'), hi = C('#7fae58'), tc = new THREE.Color(), q = new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), d);
  const put = (g, h) => b.add(g, new THREE.Matrix4().compose(top.clone().addScaledVector(d, h), q, new V3(1, 1, 1)), (v) => lerpC(lo, hi, (v.y - top.y + 0.1) / 0.22, tc), { sway: () => 0.16 });
  put(new THREE.CylinderGeometry(r * 1.32, r * 1.02, 0.22, 5, 1, true), 0); put(new THREE.ConeGeometry(r * 1.32, 0.32, 5, 1, true), 0.27);
}
function palmGeo(seed, H, lean, nf, bend = 0.12) { // a coconut palm: an S-curved trunk with a flared base, ringed bark, a crown of fronds, a few dead ones hanging, nuts
  const b = new Builder(seed), rng = b.rng, WOOD = C('#a2704a'), WOOD_D = C('#7d5236'), WOOD_L = C('#c89868'), tc = new THREE.Color();
  const pts = [], rad = [], wig = rng() * 6, bd = (rng() < 0.5 ? -1 : 1) * bend;
  for (let i = 0; i <= 8; i++) {
    const t = i / 8, o = lean * Math.pow(t, 1.5) * H * 0.55 + Math.sin(t * 3.4 + wig) * bd * H * 0.5 * t, w = Math.sin(t * 2.3 + wig * 1.7) * bend * H * 0.35 * t;
    pts.push(new V3(o, -0.5 + t * (H + 0.5), w)); rad.push(0.27 - 0.1 * t + (i === 0 ? 0.16 : i === 1 ? 0.05 : 0) + 0.015 * Math.sin(i * 1.7 + wig));
  }
  const top = pts[8], ring = 0.36 / (0.6 + H / 14);
  b.add(tubeGeo(pts, rad, 6, false), null, (v) => lerpC((Math.floor(v.y / ring) & 1) ? WOOD_D : WOOD, WOOD_L, v.y / H * 0.5, tc), { sway: (v) => Math.pow(Math.max(0, v.y / H), 2) * 0.16 });
  crownShaft(b, top, pts[7], rad[8]);
  const gA = C('#4fa05a'), gB = C('#8fcb68'), gC = C('#6dc06a'), gD = C('#3f8a52'), dead = C('#9a7a45'), deadT = C('#6f5632'), FL = 2.7 + 0.2 * H;
  const fr = (a, L, droop, young, col0, col1, wide = 1) => {
    const dx = Math.sin(a), dz = Math.cos(a), cen = [], sd = [], hw = [];
    for (let j = 0; j <= 7; j++) {
      const s = j / 7;
      cen.push(new V3(top.x + dx * L * s * (young ? 0.45 : 1), top.y + (young ? 0.34 : 0.2) + L * ((young ? 0.95 : 0.5) * s - droop * 0.62 * s * s), top.z + dz * L * s * (young ? 0.45 : 1)));
      sd.push(new V3(dz, 0, -dx)); hw.push(0.15 * L * wide * (young ? 0.8 : 1) * (1 - 0.25 * s * s));
    }
    frond(b, { cen, side: sd, hw, cell: 'frond', col: (v, s) => lerpC(col0, col1, s * 0.8 + (young ? 0 : 0.1), tc), sway: (v) => 0.16 + 0.45 * v.distanceTo(top) / L });
  };
  for (let k = 0; k < nf; k++) fr((k / nf) * TAU + (rng() - 0.5) * 0.45, FL * (0.75 + rng() * 0.45), 0.55 + rng() * 0.9, false, rng() < 0.5 ? gC : gA, gD);
  // the heart: two young fronds still half folded, standing out of the crown's middle and leaning with it, a little lighter than the rest, and one full frond above the others
  // (four bright lime ones straight up looked stuck on). The random numbers are drawn as before, so nothing after them moves
  { const q = [0, 1, 2, 3].map(() => [rng() * TAU, rng()]); fr(q[0][0], FL * (0.8 + q[0][1] * 0.2), 0.34, false, gC, gB, 0.9); for (const [a, r] of [q[1], [q[1][0] + 2.4, q[2][1]]]) fr(a, FL * (0.42 + r * 0.16), 0.42, true, gA, gB, 0.62); }
  for (let k = 0; k < 2 + ((rng() * 2) | 0); k++) fr(rng() * TAU, FL * (0.6 + rng() * 0.2), 1.9 + rng() * 0.5, false, dead, deadT, 0.8);   // dead fronds hanging against the trunk
  for (let k = 0; k < 4; k++) b.add(unitIco, mat(top.x + Math.sin(k * 1.7) * 0.3, top.y - 0.2 - 0.06 * (k & 1), top.z + Math.cos(k * 1.7) * 0.3, 0, 0, 0, 0.19), C('#5b3d26'), { sway: () => 0.16 });
  return b.geometry(true);
}
libAdd('palm0', () => palmGeo(11, 8.5, 0.45, 11, 0.10), 'leaf');       // mature, a gentle lean
libAdd('palm1', () => palmGeo(12, 11.0, 0.7, 12, 0.14), 'leaf');       // tall, leaning, a curved trunk
libAdd('palm2', () => palmGeo(13, 6.0, 0.25, 10, 0.08), 'leaf');       // young, nearly upright
libAdd('palm3', () => palmGeo(14, 13.0, 0.95, 12, 0.18), 'leaf');      // old and tall, bent out over the water

// lod: the far look-alike (Phase 6 performance pass): the same masses in the same places, each a fuller, lighter core under 10 larger
// cards instead of 24, and no flowers (a 9 cm flower is far under a pixel from 170 m); about a third of the triangles.
function shrubGeo(seed, gs, hi, big = 1, flowers, lod = false) {
  const b = new Builder(seed), rng = b.rng, n = 4 + ((rng() * 2) | 0), lb = lod ? new Builder(seed + 500) : null;
  for (let i = 0; i < n; i++) {
    const r = (0.6 + rng() * 0.5) * big, g = gs[(rng() * gs.length) | 0];
    const c = new V3((rng() - 0.5) * 1.1 * big, r * 0.55, (rng() - 0.5) * 1.1 * big);   // (a dome, near its widest where it meets the ground: with its middle higher up the bush hung in the air)
    leafBlob(b, c, r * 1.25, r * 0.98, r * 1.25, 24, g, hi, { size: [r * 0.85, r * 1.4], sway: (v) => Math.max(0, v.y) * 0.02 });
    if (lb) leafBlob(lb, c.clone(), r * 1.25, r * 0.98, r * 1.25, 10, g.clone().lerp(hi, 0.2), hi, { size: [r * 1.35, r * 1.95], sway: (v) => Math.max(0, v.y) * 0.02, coreK: 0.6 });
  }
  if (lb) return lb.geometry(true);
  if (flowers) for (let i = 0; i < 6; i++) { const a = rng() * TAU, d = 0.3 + rng() * 0.6 * big; b.add(unitIco, mat(Math.sin(a) * d, 0.55 * big + rng() * 0.45 * big, Math.cos(a) * d, 0, 0, 0, 0.09), flowers, { sway: () => 0.02 }); }
  return b.geometry(true);
}
libAdd('shrubA', () => shrubGeo(21, [C('#4f9e55'), C('#68b562'), C('#3f8a4a')], C('#b4e68a')), 'leaf', true, () => shrubGeo(21, [C('#4f9e55'), C('#68b562'), C('#3f8a4a')], C('#b4e68a'), 1, null, true));
libAdd('shrubB', () => shrubGeo(22, [C('#5a9a48'), C('#7cb85a')], C('#c8e88c'), 0.8, C('#ff8fa3')), 'leaf', true, () => shrubGeo(22, [C('#5a9a48'), C('#7cb85a')], C('#86b85e'), 0.8, C('#ff8fa3'), true));   // (from far off the pale tips are all one sees of it: at the near colour a stand of them shone on Emberpeak's dark slope)
libAdd('gorse', () => shrubGeo(23, [C('#4f6e3a'), C('#5e7d40')], C('#9fb466'), 0.85, C('#ffd23d')), 'leaf', true, () => shrubGeo(23, [C('#4f6e3a'), C('#5e7d40')], C('#9fb466'), 0.85, C('#ffd23d'), true));
libAdd('heath', () => shrubGeo(24, [C('#6d6a44'), C('#7f7a4c'), C('#5c5e3c')], C('#a8a070'), 0.7, C('#b58ad0')), 'leaf', true, () => shrubGeo(24, [C('#6d6a44'), C('#7f7a4c'), C('#5c5e3c')], C('#a8a070'), 0.7, C('#b58ad0'), true));
libAdd('saltbush', () => shrubGeo(25, [C('#7f9a86'), C('#94ad98')], C('#c9dccb'), 0.7), 'leaf', true, () => shrubGeo(25, [C('#7f9a86'), C('#94ad98')], C('#c9dccb'), 0.7, null, true));

// Fine blades, each a bent strip run out to a point (three triangles). lod: the far look-alike: every third blade, as wide as the three were together
function tuftGeo(seed, n, h, w, c0, c1, spread = 0.25, lod = false) {
  const b = new Builder(seed), rng = b.rng, tc = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const a = rng() * TAU, lean = 0.25 + rng() * 0.5, H = h * (0.5 + rng() * 0.7), ox = (rng() - 0.5) * spread, oz = (rng() - 0.5) * spread, W = w * (0.75 + rng() * 0.5) * (lod ? 2.7 : 1), sh = 0.88 + rng() * 0.24;
    if (lod && i % 3 !== 2) continue;   // (these keep the tuft's outline)
    const c = [0, 0.55, 1].map((s) => new V3(ox + Math.sin(a) * lean * H * s * s, H * s * (1 - 0.12 * s * lean), oz + Math.cos(a) * lean * H * s * s));
    b.add(tipGeo(c, [new V3(Math.cos(a), 0, -Math.sin(a))], [W, W * 0.85, 0]), null, (v) => lerpC(c0, c1, v.y / h, tc).multiplyScalar(sh), { sway: (v) => Math.max(0, v.y) * 0.12 });
  }
  return b.geometry(true);
}
libAdd('grass', () => tuftGeo(31, 15, 0.52, 0.024, C('#3f8a4a'), C('#a8da7c')), 'sway', false, () => tuftGeo(31, 15, 0.52, 0.024, C('#3f8a4a'), C('#a8da7c'), 0.25, true));
libAdd('dunegrass', () => tuftGeo(32, 18, 0.95, 0.021, C('#7f8a4a'), C('#d8d49a'), 0.4), 'sway', false, () => tuftGeo(32, 18, 0.95, 0.021, C('#7f8a4a'), C('#d8d49a'), 0.4, true));
libAdd('tussock', () => tuftGeo(33, 18, 0.7, 0.025, C('#6e7442'), C('#c6b978'), 0.3), 'sway', false, () => tuftGeo(33, 18, 0.7, 0.025, C('#6e7442'), C('#c6b978'), 0.3, true));
libAdd('reeds', () => tuftGeo(34, 14, 1.6, 0.026, C('#4e7a3a'), C('#b8c46a'), 0.5), 'sway', false);
libAdd('fern', () => {
  const b = new Builder(35), rng = b.rng, tc = new THREE.Color(), c0 = C('#3f8a48'), c1 = C('#8ed078');
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * TAU + rng() * 0.4, dx = Math.sin(a), dz = Math.cos(a), L = 0.9 + rng() * 0.4, cen = [], sd = [], hw = [];
    for (let j = 0; j <= 5; j++) { const s = j / 5; cen.push(new V3(dx * L * s, 0.05 + L * (0.7 * s - 0.6 * s * s), dz * L * s)); sd.push(new V3(dz, 0, -dx)); hw.push(0.2); }
    frond(b, { cen, side: sd, hw, cell: 'frond2', col: (v, s) => lerpC(c0, c1, s, tc), sway: (v) => Math.hypot(v.x, v.z) * 0.06 });
  }
  return b.geometry(true);
}, 'leaf', false);
libAdd('flowers', () => {
  // five stems, each with an open flower of five petals round a yellow eye, looking up and a little outward, over a few narrow leaves
  const b = new Builder(36), rng = b.rng, cs = [C('#fff4e0'), C('#ffd166'), C('#ff8fa3'), C('#c9a0ff')], stem = C('#4d9a58'), eye = C('#f2b632'), UPV = new V3(0, 1, 0), q = new THREE.Quaternion();
  const tri = (p, r, s, c, d, w) => { for (const [v, k] of [[p, c], [r, d], [s, d]]) { b.pos.push(v.x, v.y, v.z); b.col.push(k.r, k.g, k.b); b.sway.push(w); } };
  for (let i = 0; i < 5; i++) { const x = (rng() - 0.5) * 0.5, z = (rng() - 0.5) * 0.5, h = 0.3 + rng() * 0.2; b.add(bladeGeo([new V3(x, 0, z), new V3(x, h, z)], [new V3(1, 0, 0)], [0.02, 0.015]), null, C('#4d9a58'), { sway: (v) => v.y * 0.1 }); 
    const n = new V3(x * 0.9 + (rng() - 0.5) * 0.4, 1, z * 0.9 + (rng() - 0.5) * 0.4).normalize(), R = 0.06 + rng() * 0.025, a0 = rng() * 6, c = cs[i & 3], c0 = c.clone().lerp(C('#c05a50'), i & 1 ? 0.25 : 0.1); q.setFromUnitVectors(UPV, n);
    const P = (a, r, y) => new V3(Math.sin(a) * r, y, Math.cos(a) * r).applyQuaternion(q).add(new V3(x, h, z)), m = P(0, 0, -0.012);
    for (let k = 0; k < 5; k++) { const a = a0 + k * TAU / 5, l = P(a - 0.5, R * 0.8, 0.012), t = P(a + 0.5, R * 0.8, 0.012), e = P(a, R * 1.12, 0.004); tri(m, l, t, c0, c, h * 0.1); tri(e, l, t, c, c, h * 0.1); }
    for (let k = 0; k < 2; k++) tri(P(a0 + k * Math.PI, R * 0.3, 0.012), P(a0 + k * Math.PI + 1.57, R * 0.3, 0.012), P(a0 + k * Math.PI - 1.57, R * 0.3, 0.012), eye, eye, h * 0.1);
  }
  for (let i = 0; i < 6; i++) { const a = i * 1.05 + rng(), L = 0.14 + rng() * 0.1, x = Math.sin(a), z = Math.cos(a); b.add(tipGeo([new V3(x * 0.08, -0.02, z * 0.08), new V3(x * (0.08 + L * 0.5), L * 0.8, z * (0.08 + L * 0.5)), new V3(x * (0.08 + L * 1.1), L * 0.9, z * (0.08 + L * 1.1))], [new V3(z, 0, -x)], [0.02, 0.028, 0]), null, (v) => lerpC(stem, C('#9fd070'), v.y / 0.2, new THREE.Color()), { sway: (v) => Math.max(0, v.y) * 0.1 }); }
  return b.geometry(true);
}, 'sway', false);
function undergrowthGeo(seed, lush) { // one tuft of understorey in a single call: fronds or heath, grass blades and a small shrub
  const b = new Builder(seed), rng = b.rng, tc = new THREE.Color();
  const c0 = lush ? C('#3f8a48') : C('#6d6a44'), c1 = lush ? C('#8ed078') : C('#a8a070'), g0 = lush ? C('#3f8a4a') : C('#6e7442'), g1 = lush ? C('#a8da7c') : C('#c6b978');
  for (let k = 0; k < (lush ? 5 : 3); k++) {
    const a = (k / 5) * TAU + rng() * 0.6, dx = Math.sin(a), dz = Math.cos(a), L = 0.7 + rng() * 0.5, cen = [], sd = [], hw = [], d0 = 0.1 + rng() * 0.3;
    for (let j = 0; j <= 4; j++) { const s = j / 4; cen.push(new V3(dx * (d0 + L * s), 0.05 + L * (0.75 * s - 0.65 * s * s), dz * (d0 + L * s))); sd.push(new V3(dz, 0, -dx)); hw.push(0.17); }
    frond(b, { cen, side: sd, hw, cell: 'frond2', col: (v, s) => lerpC(c0, c1, s, tc), sway: (v) => Math.hypot(v.x, v.z) * 0.06 });
  }
  for (let i = 0; i < 12; i++) {
    const a = rng() * TAU, lean = 0.2 + rng() * 0.5, Hh = (lush ? 0.55 : 0.45) * (0.6 + rng() * 0.7), ox = (rng() - 0.5) * 0.9, oz = (rng() - 0.5) * 0.9, c = [], sd = [], hw = [];
    for (let j = 0; j <= 2; j++) { const s = j / 2; c.push(new V3(ox + Math.sin(a) * lean * Hh * s * s, Hh * s, oz + Math.cos(a) * lean * Hh * s * s)); sd.push(new V3(Math.cos(a), 0, -Math.sin(a))); hw.push(0.032 * (1 - s)); }
    b.add(tipGeo(c, sd, hw), null, (v) => lerpC(g0, g1, v.y / 0.6, tc), { jitter: 0.15, sway: (v) => Math.max(0, v.y) * 0.12 });
  }
  leafBlob(b, new V3((rng() - 0.5) * 0.5, 0.3, (rng() - 0.5) * 0.5), 0.42, 0.3, 0.42, 7, lush ? C('#4f9e55') : C('#5c5e3c'), lush ? C('#a4dc7c') : C('#9a9468'), { size: [0.3, 0.5], sway: (v) => Math.max(0, v.y) * 0.03 });
  return b.geometry(true);
}
libAdd('undergrowthA', () => undergrowthGeo(37, true), 'leaf', false);    // lush: fronds, grass and a seedling bush (under palms)
libAdd('undergrowthB', () => undergrowthGeo(38, false), 'leaf', false);   // dry: heath, tussock and a low scrub (under pines and wind trees)

libAdd('mangrove', () => { // trunk on arching prop roots (the base sits at the waterline), dense rounded canopy
  const b = new Builder(41), rng = b.rng, bark = C('#6e5a44'), barkL = C('#9a8466'), tc = new THREE.Color();
  const bc = (v) => lerpC(bark, barkL, v.y / 4, tc);
  b.add(tubeGeo([new V3(0, 1.0, 0), new V3(0.1, 2.4, 0.05), new V3(-0.1, 3.6, 0.1), new V3(0.05, 4.4, 0)], [0.2, 0.17, 0.14, 0.1], 4, false), null, bc);
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * TAU + rng() * 0.5, R = 1.2 + rng() * 1.0, dx = Math.sin(a), dz = Math.cos(a), pts = [], rad = [];
    for (let j = 0; j <= 3; j++) { const s = j / 3; pts.push(new V3(dx * R * s, 1.1 + 0.6 * Math.sin(s * Math.PI * 0.9) - 1.9 * s * s, dz * R * s)); rad.push(0.09 - 0.03 * s); }
    b.add(tubeGeo(pts, rad, 3, false), null, bc);
  }
  for (let k = 0; k < 3; k++) { const a = rng() * TAU; b.add(tubeGeo([new V3(0, 3.0, 0), new V3(Math.sin(a) * 1.3, 4.0, Math.cos(a) * 1.3)], [0.08, 0.05], 3, false), null, bc); }
  const g0 = C('#2f6b3a'), g1 = C('#5e9c4a'), g2 = C('#7fb85e');
  for (let i = 0; i < 5; i++) {
    const a = rng() * TAU, d = rng() * 1.4, r = 1.25 + rng() * 0.7;
    leafBlob(b, new V3(Math.sin(a) * d, 4.3 + rng() * 1.0, Math.cos(a) * d), r * 1.3, r * 0.8, r * 1.3, 20, g0, i & 1 ? g2 : g1, { size: [1.0, 1.7], sway: (v) => (v.y - 3.5) * 0.03, cells: ['twig', 'rosette'] });
  }
  return b.geometry(true);
}, 'leaf');
libAdd('windtree', () => { // a tree bent by the wind (leans toward +x)
  const b = new Builder(42), rng = b.rng, bark = C('#5d4a3a'), tc = new THREE.Color();
  const pts = [new V3(0, -0.3, 0), new V3(0.4, 1.2, 0), new V3(1.3, 2.4, 0.1), new V3(2.6, 3.1, 0)];
  b.add(tubeGeo(pts, [0.24, 0.2, 0.14, 0.08], 5, true), null, bark);
  b.add(tubeGeo([new V3(0.6, 1.6, 0), new V3(1.6, 2.0, 0.7), new V3(2.4, 2.3, 1.0)], [0.08, 0.06, 0.04], 4, true), null, bark);
  const g0 = C('#3c5e34'), g1 = C('#6b8a48');
  for (let i = 0; i < 6; i++) { const x = 0.9 + i * 0.45 + rng() * 0.3, r = 0.8 + rng() * 0.5; leafBlob(b, new V3(x, 2.6 + rng() * 0.6, (rng() - 0.5) * 1.2), r * 1.3, r * 0.6, r, 10, g0, g1, { size: [0.7, 1.2], sway: (v) => Math.max(0, v.y - 2) * 0.03, cells: ['twig', 'bushy'] }); }
  return b.geometry(true);
}, 'leaf');
libAdd('deadtree', () => {
  const b = new Builder(43), col = C('#8a7f72'), colL = C('#b3aa9c'), tc = new THREE.Color(), cf = (v) => lerpC(col, colL, v.y / 4, tc);
  b.add(tubeGeo([new V3(0, -0.3, 0), new V3(0.1, 1.5, 0.05), new V3(-0.1, 2.8, 0), new V3(0.2, 3.8, 0.1)], [0.22, 0.16, 0.11, 0.05], 5, true), null, cf);
  for (const [a, y, L] of [[0.4, 1.6, 1.4], [2.6, 2.3, 1.2], [4.4, 2.9, 1.0], [1.6, 3.2, 0.8]]) b.add(tubeGeo([new V3(0, y, 0), new V3(Math.sin(a) * L * 0.6, y + L * 0.4, Math.cos(a) * L * 0.6), new V3(Math.sin(a) * L, y + L * 0.9, Math.cos(a) * L)], [0.07, 0.05, 0.02], 4, true), null, cf);
  return b.geometry();
}, 'solid');
libAdd('pine', () => { // a small coastal pine
  const b = new Builder(44), rng = b.rng, tc = new THREE.Color(), g0 = C('#2c5a3c'), g1 = C('#4f8452');
  b.add(tubeGeo([new V3(0, -0.3, 0), new V3(0.05, 2.5, 0), new V3(0, 5.5, 0.05)], [0.22, 0.15, 0.05], 5, true), null, C('#6a4a36'));
  for (let i = 0; i < 4; i++) { const y = 1.8 + i * 1.0, r = 1.9 - i * 0.4; leafBlob(b, new V3(0, y + 0.6, 0), r, 0.75, r, 12, g0, g1, { size: [0.9, 1.5], sway: (v) => Math.max(0, v.y - 1.5) * 0.02, cells: ['bushy'], belly: 0.9, coreK: 0.6 }); }
  return b.geometry(true);
}, 'leaf');

// ───────────────────────── footprints: where a prop meets the ground ─────────────────────────
// Every prop has a kind. kind sets how it stands on a slope (Scatter.addOn): trees and cover stay upright and sink to the lowest ground under
// their trunk or tuft; bushes lean a little with the slope; rocks and logs lie in the plane of the ground and are buried by a share of
// their height. r is the footprint radius at scale 1 (read from the geometry's base, times the kind's share), y0 the lowest and top the
// highest local y, so tests/veg can check that every placed prop touches the ground at all of its footprint points.
const KINDS = {
  tree: { share: 1.0, tiltK: 0, dy: -0.05, sink: 0 }, bush: { share: 0.55, tiltK: 0.3, dy: -0.05, sink: 0 },
  cover: { share: 0.3, tiltK: 0, dy: -0.03, sink: 0 }, rock: { share: 0.85, tiltK: 1.0, dy: 0, sink: 0.3 },
  log: { share: 0.6, tiltK: 0.9, dy: 0, sink: 0.25 }, flat: { share: 0.3, tiltK: 0.2, dy: -0.02, sink: 0 }, none: { share: 0, tiltK: 0, dy: 0, sink: 0 },
};
const KIND_OF = {};
for (const k of ['palm0', 'palm1', 'palm2', 'palm3', 'windtree', 'deadtree', 'pine', 'mangrove']) KIND_OF[k] = 'tree';
for (const k of ['shrubA', 'shrubB', 'gorse', 'heath', 'saltbush']) KIND_OF[k] = 'bush';
for (const k of ['grass', 'dunegrass', 'tussock', 'reeds', 'fern', 'flowers', 'undergrowthA', 'undergrowthB']) KIND_OF[k] = 'cover';
for (const k of ['rockA', 'rockB', 'rockC', 'slab']) KIND_OF[k] = 'rock';
for (const k of ['driftwood']) KIND_OF[k] = 'log';
const ROCK_DEFS = rockDefs();
for (const [k, make] of Object.entries(ROCK_DEFS)) { if (k.endsWith('Lo')) continue; libAdd(k, k.startsWith('granite') ? () => wearGeo(make(), 0.55) : make, 'rock', true, ROCK_DEFS[k + 'Lo'] || null); KIND_OF[k] = 'rock'; }   // rock-kit.js: basalt, granite, coral rag, limestone
for (const k of ['pebbles', 'shell', 'seaweed', 'coconut']) KIND_OF[k] = 'flat';
// The beach's small litter is not drawn at all past a distance where a piece is a few pixels: a set wholly beyond it costs no draw call either.
for (const [k, d] of [['pebbles', 170], ['shell', 150], ['coconut', 190], ['seaweed', 280], ['flowers', 270], ['fern', 450], ['undergrowthB', 700]]) Object.assign(LIB[k], { makeLod: () => libGeo(k).geo, farD: d, gone: true });
/** Declare the kind of a new prop key (rock-kit.js and any later prop library call this). opt overrides the kind's defaults (sink, tiltK, dy, share). */
export function setKind(key, kind, opt = null) { KIND_OF[key] = kind; if (opt) KIND_OVER[key] = opt; if (FOOT[key]) delete FOOT[key]; }
const FOOT = {}, KIND_OVER = { fern: { tiltK: 0.7 } };   // a fern on a bank leans out with the slope: set level, its rosette stood on the fall line like a table

/** { r, y0, top, kind, tiltK, dy, sink } of a prop key: its footprint radius at scale 1 and how it sits on the ground. */
export function footOf(key) {
  let f = FOOT[key]; if (f) return f;
  const kind = KIND_OF[key] || 'none', K = { ...KINDS[kind], ...KIND_OVER[key] };
  const e = LIB[key]; let r = 0, y0 = 0, top = 1;
  if (e && K.share > 0) {
    const p = libGeo(key).geo.attributes.position; let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < p.count; i++) { const y = p.getY(i); if (y < lo) lo = y; if (y > hi) hi = y; }
    y0 = lo; top = hi; const band = lo + Math.max(0.12, 0.16 * (hi - lo));
    for (let i = 0; i < p.count; i++) if (p.getY(i) <= band) r = Math.max(r, Math.hypot(p.getX(i), p.getZ(i)));
    r = Math.max(0.12, r) * K.share;
  }
  return FOOT[key] = { r, y0, top, kind, tiltK: K.tiltK, dy: K.dy, sink: K.sink };
}
const RING_N = 8;
const ground = (H, x, z, fb) => { const h = H(x, z); return h == null || !isFinite(h) ? fb : h; };

/**
 * Instance collector. s.add(key, x, y, z, { ry, s, sx, sy, sz, tilt, tz, c }) then s.finish(group) makes one
 * InstancedMesh per prop kind. Returns triangle counts in s.tris.
 */
export class Scatter {
  constructor() { this.items = new Map(); this.tris = 0; this.meshes = []; this.shadowSets = []; this.cover = []; this.lodSets = []; }
  add(key, x, y, z, o = {}) {
    let l = this.items.get(key); if (!l) { l = []; this.items.set(key, l); }
    l.push(x, y, z, o.ry || 0, o.s || 1, o.sx || 1, o.sy || 1, o.sz || o.sx || 1, o.tilt || 0, o.tz || 0, o.c ? o.c.r : 1, o.c ? o.c.g : 1, o.c ? o.c.b : 1);
  }
  count(key) { const l = this.items.get(key); return l ? l.length / 13 : 0; }
  /**
   * Place a prop on the ground, sunk by its footprint: H(x, z) is the ground height function. The prop's base sits at the LOWEST ground
   * height under its footprint (footOf(key).r times the scale, sampled at eight points round the rim and the centre), so the uphill side is
   * buried and nothing hangs in the air on a slope. Rocks (and logs, a little for bushes) also tilt to the slope; trees stay upright.
   * o as in add(), plus dy (trees, bushes: metres above the lowest ground, default a small sink; rocks: the origin that far under the ground plane, default none and sink applies), sink (rocks: fraction of the rock's height buried, default the kind's),
   * slopeK (0..1: how much of the slope's tilt to take, default the kind's). Returns the y it used, or null when the ground under the footprint
   * drops more than the prop is tall (a cliff edge): nothing is added then.
   */
  addOn(H, key, x, z, o = {}) {
    const f = footOf(key), s = o.s || 1, sx = o.sx || 1, sy = o.sy || 1, sz = o.sz || sx, R = f.r * s * (sx + sz) * 0.5;
    const hc = ground(H, x, z, null); if (hc === null) return null;   // (past the edge of the island's own height field: the sea floor there is not known here, and a stone put at sea level hung over 3 m of water)
    let lo = hc, hi = hc, gx = 0, gz = 0, res = 0;
    if (R > 0.02) {
      gx = (ground(H, x + R, z, hc) - ground(H, x - R, z, hc)) / (2 * R); gz = (ground(H, x, z + R, hc) - ground(H, x, z - R, hc)) / (2 * R);
      for (let i = 0; i < RING_N; i++) {
        const a = i * (TAU / RING_N), dx = Math.sin(a) * R, dz = Math.cos(a) * R, h = ground(H, x + dx, z + dz, hc);
        if (h < lo) lo = h; if (h > hi) hi = h;
        const r = h - (hc + gx * dx + gz * dz); if (r < res) res = r;   // how far under the fitted plane the ground dips
      }
      for (let i = 0; i < 4; i++) {   // and half way in
        const a = i * (TAU / 4) + 0.4, dx = Math.sin(a) * R * 0.5, dz = Math.cos(a) * R * 0.5, h = ground(H, x + dx, z + dz, hc);
        if (h < lo) lo = h; const r = h - (hc + gx * dx + gz * dz); if (r < res) res = r;
      }
    }
    const hW = (f.top - f.y0) * s * sy;
    if (hi - lo > (f.kind === 'cover' ? 2 : f.kind === 'rock' || f.kind === 'log' ? 0.8 : 1.6) * Math.max(hW, 1)) return null;   // a cliff edge or a gully: it would hang in the air or be buried, so it is not placed
    const k = o.slopeK ?? f.tiltK;
    let tilt = o.tilt || 0, tz = o.tz || 0, y;
    if (f.kind === 'rock' || f.kind === 'log') {
      // the base is a flat disc: lay it in the plane of the ground, at the lowest dip, then bury it by a share of the height
      const ys = s * sy, sink = o.sink ?? f.sink;
      y = o.dy !== undefined ? hc + res + Math.max(o.dy, -0.5 * f.top * ys) : hc + res + ys * (-sink * (f.top - f.y0) - f.y0);   // an explicit dy keeps the old meaning (origin that far under the plane), but never more than half of what stands above the origin: a flat slab went out of sight whole
    } else y = (f.kind === 'cover' && k > 0 ? lo + (hc + res - lo) * k : lo) + (o.dy ?? f.dy);   // (a plant that leans with the ground stands on it; one that stands level goes down to the lowest of it)
    if (k > 0 && (gx || gz)) {
      const ny = 1 / Math.hypot(gx, 1, gz), nx0 = -gx * ny, nz0 = -gz * ny;
      let nx = nx0 * k, nz = nz0 * k; const nyy = 1 - k + ny * k, l = Math.hypot(nx, nyy, nz); nx /= l; nz /= l;
      const c = Math.cos(o.ry || 0), sn = Math.sin(o.ry || 0), lx = c * nx - sn * nz, lz = sn * nx + c * nz, ly = nyy / l;
      tz += -Math.asin(Math.max(-0.95, Math.min(0.95, lx))); tilt += Math.atan2(lz, ly);
    }
    this.add(key, x, y, z, { ...o, tilt, tz });
    return y;
  }
  finish(group, matOverride) { const it = this.finishG(group, matOverride); while (!it.next().done); return this; }
  *finishG(group, matOverride, pace = NOPACE) {
    const M = mats(), col = new THREE.Color();
    for (const [key, l] of this.items) {
      if (pace.due()) { yield; pace.resume(); }
      const e = libGeo(key), n = l.length / 13, base = matOverride?.[key] ?? M[e.mat];
      const im = new THREE.InstancedMesh(e.geo, base === M.solid || base === M.solid2 ? twinMaterial(base, 'icol') : base, n);   // (every set here has its own colours: P2-09)
      let minY = Infinity, maxS = 0;
      for (let i = 0; i < n; i++) {
        const o = i * 13, s = l[o + 4];
        if (l[o + 1] < minY) minY = l[o + 1]; if (s * l[o + 6] > maxS) maxS = s * l[o + 6];
        _e.set(l[o + 8], l[o + 3], l[o + 9], 'YXZ'); _q.setFromEuler(_e);
        _m4.compose(_p.set(l[o], l[o + 1], l[o + 2]), _q, _s.set(s * l[o + 5], s * l[o + 6], s * l[o + 7]));
        im.setMatrixAt(i, _m4); im.setColorAt(i, col.setRGB(l[o + 10], l[o + 11], l[o + 12]));
      }
      im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
      if (base.userData.depth) im.customDepthMaterial = base.userData.depth;
      im.castShadow = e.cast; im.receiveShadow = true; im.computeBoundingSphere(); im.name = 'isle-' + key;
      group.add(freezeMatrix(im)); this.meshes.push(im); this.tris += e.tris * n;
      // performance: low ground cover that is all on dry land (grass, stranded weed, shells, flowers) is not drawn while the
      // camera is under water: from there the land only shows faintly at the rim of the window in the surface
      if (!e.geo.boundingBox) e.geo.computeBoundingBox();
      if (minY > 0.3 && e.geo.boundingBox.max.y * maxS < 1.8) this.cover.push(im);
      // performance: a big casting set casts only from the instances inside the sun's shadow box (lod.js shadowNear)
      if (e.cast && n >= 12) { const sn = shadowNear(im); group.add(sn.mesh); this.shadowSets.push(sn); }
      // performance (Phase 6): far from the focus a cheaper look-alike is drawn (lod.js lodSplit; finishIsland re-packs it)
      if (e.makeLod && n >= LOD_MIN_N && !matOverride?.[key]) { const sp = lodSplit(im, libLod(key), { nearD: e.gone ? e.farD : KIND_OF[key] === 'bush' || KIND_OF[key] === 'cover' ? LOD_BUSH_D : LOD_NEAR_D, farD: e.farD }); group.add(sp.mesh); this.lodSets.push(sp); im.userData.lodSplit = sp; }
    }
    this.items.clear();
  }
}

// ───────────────────────── ground painters ─────────────────────────
/**
 * A ground colour function (x, z, h, ny, out) for terrain built from an island shape. P overrides the default palette:
 * wet, sand, sandHi, grass, grassDark, grassLight, rock, rockDark, shallow, reef, deep, sandTop (m above sea where
 * vegetation starts), grassVar (0..1 patchiness), rockSlope (normal y below which slopes turn to rock).
 */
export function makePainter(P = {}) {
  const K = {
    wet: C(P.wet ?? '#b89a68'), sand: C(P.sand ?? '#efd6a0'), sandHi: C(P.sandHi ?? '#f6e4ba'),
    grass: C(P.grass ?? '#7cc06a'), grassDark: C(P.grassDark ?? '#4d9a58'), grassLight: C(P.grassLight ?? '#a8da7c'),
    rock: C(P.rock ?? '#8f8a84'), rockDark: C(P.rockDark ?? '#6f6a66'), shallow: C(P.shallow ?? '#e2c993'),
    reef: C(P.reef ?? '#c9ad7c'), deep: C(P.deep ?? '#8c8774'), mud: C(P.mud ?? '#7a6a4c'),
  };
  const sandTop = P.sandTop ?? 1.6, grassVar = P.grassVar ?? 1, rockSlope = P.rockSlope ?? 0.74, wetTop = P.wetTop ?? 0.55;
  const tc = new THREE.Color(), to = new THREE.Color();
  const fn = (x, z, h, ny, out) => {
    const n1 = fbm(x * 0.03, z * 0.03, 3), n2 = N(x * 0.21 + 9, z * 0.21 + 2), n3 = N(x * 0.6 + 3, z * 0.6 - 7);
    if (h >= -0.05) {
      out.copy(K.wet).lerp(K.sand, sm(0.0, wetTop, h + 0.08 * n3)).lerp(K.sandHi, sm(0.6, 1.6, h) * 0.5 * (0.5 + 0.5 * n2));
      out.multiplyScalar(1 + 0.05 * n2);
      const gT = sandTop + 0.9 * n1 + 0.4 * n2, g = sm(gT, gT + 1.2, h);
      if (g > 0) {
        tc.copy(K.grassDark).lerp(K.grass, sm(-0.4, 0.4, n2 + 0.5 * n1)).lerp(K.grassLight, sm(0.3, 0.9, n1 * grassVar + h * 0.01));
        out.lerp(tc, g);
      }
      out.lerp(to.copy(K.rock).lerp(K.rockDark, sm(-0.3, 0.5, n2)), sm(rockSlope, rockSlope - 0.24, ny) * sm(0.3, 1.5, h));
      return out;
    }
    const d = -h;
    out.copy(K.shallow).lerp(K.reef, sm(1.0, 6, d) * 0.6);
    out.multiplyScalar(1 + 0.06 * n2 + 0.03 * n3);
    out.lerp(K.deep, sm(6, 26, d) * 0.8);
    out.lerp(K.wet, 1 - sm(0.0, 0.7, d));
    out.lerp(to.copy(K.rockDark), sm(0.86, 0.66, ny) * 0.7);
    return out;
  };
  fn.K = K;
  return fn;
}

// ───────────────────────── coast tools ─────────────────────────
const NOPACE = { due: () => false, resume() {} };
/** A time budget for build generators: if (pace.due()) { yield; pace.resume(); } keeps each chunk under ms, and ends it
 *  sooner when the taker running it (world.js islands) has used its slice of the frame's build ledger (lod.js). */
export function makePace(ms = 4) { let t = performance.now(); return { due: () => performance.now() - t > ms * frameBudget.share || frameBudget.over(), resume() { t = performance.now(); } }; }
/** Coast points at spacing ds with inland normals: flat array [x, z, nx, nz, ...]. */
export function* coastPointsG(lines, H, ds, minLen = 6, pace = NOPACE) {   // (the same, giving way when the build's slice is used up)
  const out = [], n = [0, 0];
  for (const L of lines) { const pts = resample(L.pts, ds, L.closed); if (pts.length * ds < minLen) continue; for (const [x, z] of pts) { inland(H, x, z, n); out.push(x, z, n[0], n[1]); if ((out.length & 63) === 0 && pace.due()) { yield; pace.resume(); } } }
  return out;
}
export function coastPoints(lines, H, ds, minLen = 6) { return coastPointsG(lines, H, ds, minLen).next().value; }
/** Inland unit normal (direction of increasing height) at (x, z), written to out [nx, nz]; returns the slope. */
export function inland(H, x, z, out, e = 0.8) {
  const gx = H(x + e, z) - H(x - e, z), gz = H(x, z + e) - H(x, z - e), l = Math.hypot(gx, gz) || 1;
  out[0] = gx / l; out[1] = gz / l; return l / (2 * e);
}

/**
 * Walk every coast line at spacing ds and call fn(x, z, nx, nz, slope, along, lineIndex) with the inland normal.
 * lines: the `lines` from traceContours; H: height function. Short loops (tiny rocks) are skipped.
 */
export function walkCoast(lines, H, ds, fn, minLen = 6) {
  const n = [0, 0]; let along = 0, li = 0;
  for (const L of lines) {
    const pts = resample(L.pts, ds, L.closed); li++;
    if (pts.length * ds < minLen) continue;
    for (const [x, z] of pts) { const sl = inland(H, x, z, n); fn(x, z, n[0], n[1], sl, along, li); along += ds; }
  }
}

const SWASH_L = [0.27, 0.54], SWASH_FAR = 9;   // m: the levels of the sea a ribbon knows its place at (each way), and the farthest it goes along the ground
/**
 * Swash ribbons: foam lace running up and down gentle beaches. Only where the beach rises slowly; rocky and cliff
 * shores get none. opts.skip(x, z) -> true to leave a spot out (docks, mangrove roots). Returns a Mesh or null.
 */
export function* swashMesh(lines, H, opts = {}) {
  const pace = opts.pace ?? NOPACE;
  const ds = opts.ds ?? 1.6, maxReach = opts.maxReach ?? 4.2, A = [-1.3, -0.6, 0.0, 0.7, 1.5, 2.4, 3.4, 4.6];
  const pos = [], sw = [], idx = [], n = [0, 0], nn = [], sx = [], sy = [], S4 = [0, 0, 0, 0], P4 = [0, 0, 0, 0], G4 = [1, 1, 1, 1], tide = TIDE_SEA.on; let px0 = 0, pz0 = 0;
  const at0 = (s) => (s > 500 ? s - 1000 : s);
  // where along the normal (m, + inland) the ground stands at `lev`; + 1000 where the ribbon cannot follow (too far, or it would fold on itself): there it stays and fades
  const lineAt = (x, z, lev, from) => {
    const d = Math.sign(lev) * 0.9; let s = from, h0 = H(x + n[0] * s, z + n[1] * s) ?? 0;
    for (let k = 0; k < SWASH_FAR / 0.9; k++) { const h1 = H(x + n[0] * (s + d), z + n[1] * (s + d)) ?? 0; if ((h1 - lev) * d >= 0) return s + d * Math.min(1, Math.max(0, (lev - h0) / ((h1 - h0) || 1))); s += d; h0 = h1; }
    return 1000 + from;
  };
  let along = 0, run = -1;
  // A stretch ends where the beach grows steep: the wash dies out over its last few metres there and never climbs much further at one station than
  // at the next (cut off square it lay on the sand as a white tile). Reach -1.3: nothing is drawn (see the shader). A few stations by themselves between steep places get none.
  const N = A.length, soften = (end) => {
    if (run < 0) return; const n = (end - run) / N, R = []; for (let i = 0; i < n; i++) R.push(Math.min(sw[(run + i * N) * 3 + 2], -1.3 + 1.1 * ds * 0.62 * Math.min(i, n - 1 - i)));
    if (n < 4 || n * ds < 10) R.fill(-1.3);
    for (let i = 1; i < n; i++) R[i] = Math.min(R[i], R[i - 1] + 0.7 * ds); for (let i = n - 2; i >= 0; i--) R[i] = Math.min(R[i], R[i + 1] + 0.7 * ds);
    for (let i = 0; i < n; i++) for (let k = 0; k < N; k++) sw[(run + i * N + k) * 3 + 2] = R[i]; run = -1;
  };
  for (const L of lines) {
    const pts = resample(L.pts, ds, L.closed);
    if (pts.length < 4) continue;
    let prev = -1, n0 = 0, n1 = 0;
    for (let i = 0; i < pts.length; i++) {
      const [x, z] = pts[i]; inland(H, x, z, n, 1.0);
      if (prev >= 0 && n[0] * n0 + n[1] * n1 < 0.7) { soften(pos.length / 3); prev = -1; } n0 = n[0]; n1 = n[1];   // the shore turns a sharp corner: the ribbon would fold over itself there
      let reach = 0; for (let s = 0.4; s <= maxReach; s += 0.4) { if (H(x + n[0] * s, z + n[1] * s) > 0.42) break; reach = s; }
      const ok = reach >= 1.2 && !(opts.skip && opts.skip(x, z));
      if (!ok) { soften(pos.length / 3); prev = -1; along += ds; if (pace.due()) { yield; pace.resume(); } continue; }
      const base = pos.length / 3; if (run < 0) run = base;
      if (tide) { S4[0] = lineAt(x, z, -SWASH_L[0], 0); S4[1] = S4[0] > 500 ? S4[0] : lineAt(x, z, -SWASH_L[1], S4[0]); S4[2] = lineAt(x, z, SWASH_L[0], 0); S4[3] = S4[2] > 500 ? S4[2] : lineAt(x, z, SWASH_L[1], S4[2]);
        const b0 = prev * 4;   // the column before: does the ribbon between them keep its shape there?
        if (prev >= 0) for (let q = 0; q < 4; q++) {
          const s = at0(S4[q]), u = P4[q], dx = x + n[0] * s - (px0 + nn[prev * 2] * u), dz = z + n[1] * s - (pz0 + nn[prev * 2 + 1] * u), along = (dx * (x - px0) + dz * (z - pz0)) / (ds * ds);
          if (along < 0.35 || along > 2.2 || Math.abs(s - u) > ds * 1.3) { if (S4[q] < 500) S4[q] += 1000; for (let k = 0; k < A.length; k++) if (sx[b0 + k * 4 + q] < 500) sx[b0 + k * 4 + q] += 1000; }
        }
        px0 = x; pz0 = z;
        for (let q = 0; q < 4; q++) {   // how far a wave runs up from there: on a steeper stretch the ribbon is that much narrower
          const s = P4[q] = at0(S4[q]), top = (q < 2 ? -1 : 1) * SWASH_L[q & 1] + 0.42; let run = 0; for (let a = 0.4; a <= reach; a += 0.4) { if (H(x + n[0] * (s + a), z + n[1] * (s + a)) > top) break; run = a; }
          G4[q] = Math.max(0.12, Math.min(1, run / reach)); if (run < 0.8 && S4[q] < 500) S4[q] += 1000; } }   // (no beach at that level: it fades there)
      for (const a of A) {
        if (tide) {
          nn.push(n[0], n[1]);
          for (let q = 0; q < 4; q++) { const lev = (q < 2 ? -1 : 1) * SWASH_L[q & 1], s = P4[q], w = a * G4[q]; sx.push(S4[q] + w - a); sy.push(Math.max(H(x + n[0] * (s + w), z + n[1] * (s + w)) ?? lev, lev) + 0.05); }
        }
        const px = x + n[0] * a, pz = z + n[1] * a, h = H(px, pz);
        pos.push(px, Math.max(h == null ? 0 : h, 0) + 0.05, pz); sw.push(a, along, reach);
      }
      if (prev >= 0) for (let k = 0; k < A.length - 1; k++) { const a0 = prev + k, b0 = base + k; idx.push(a0, b0, a0 + 1, a0 + 1, b0, b0 + 1); }
      prev = base; along += ds;
      if (pace.due()) { yield; pace.resume(); }
    }
    soften(pos.length / 3);
  }
  if (!idx.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aSw', new THREE.Float32BufferAttribute(sw, 3));
  if (tide) { g.setAttribute('aSwN', new THREE.Float32BufferAttribute(nn, 2)); g.setAttribute('aSwX', new THREE.Float32BufferAttribute(sx, 4)); g.setAttribute('aSwY', new THREE.Float32BufferAttribute(sy, 4)); }
  g.setIndex(idx); g.computeBoundingSphere(); g.boundingSphere.radius += SWASH_FAR;
  const m = new THREE.Mesh(g, mats().swash); m.renderOrder = 2; m.name = 'isle-swash';
  return freezeMatrix(m);
}

/**
 * Cliff faces: a hand-cut rock wall laid just in front of a steep height-field shore so cliffs read as rock with
 * strata and overhangs instead of a smeared slope. Points come from walkCoast on a contour near the cliff foot.
 * opts: { ds, bands: [colours bottom..top], lip (top colour), minTop (only where the top is at least this high),
 *         skip(x, z), jag (outward roughness, m), tuck (m the top edge goes in under the ground, which then grows to the brink; without
 *         it the top row is a flat green cap over the edge), ground (x, z, h, ny, out): the ground's own colour, for that edge; seed }. Returns { mesh, tris }.
 */
export function* cliffMesh(lines, H, opts = {}) {
  const pace = opts.pace ?? NOPACE;
  const ds = opts.ds ?? 3, minTop = opts.minTop ?? 4, jag = opts.jag ?? 1.2, rows = opts.rows ?? 7, seed = opts.seed ?? 1;
  const bands = (opts.bands ?? ['#d9d4c6', '#efeadc', '#c8c2b2', '#f4f0e4']).map(C), lip = C(opts.lip ?? '#7aa85a'), foot = C(opts.foot ?? '#9a948a');
  const b = new Builder(seed), n = [0, 0], tc = new THREE.Color();
  for (const L of lines) {
    const pts = resample(L.pts, ds, L.closed);
    if (pts.length < 3) continue;
    let prevCol = null;
    for (let i = 0; i < pts.length; i++) {
      const [x, z] = pts[i]; inland(H, x, z, n, 1.2);
      // march inland to find the top of the steep part
      // the steep part: climb while the ground rises faster than `steep` per metre (a cliff, not a hillside)
      let top = 0, dTop = 0, last = H(x, z), steepRun = 0;
      for (let s = 1; s <= (opts.maxRun ?? 30); s += 1) { const h = H(x + n[0] * s, z + n[1] * s); if (h - last < (opts.steep ?? 0.75) && s > 2) break; if (h - last >= 1) steepRun++; top = h; dTop = s; last = h; }
      if (opts.maxTop) top = Math.min(top, opts.maxTop);
      const ok = top >= minTop && steepRun >= 2 && !(opts.skip && opts.skip(x, z));
      if (!ok) { prevCol = null; continue; }
      // column of points: at each height y, sit just seaward of where the terrain reaches y
      const col = [];
      for (let r = 0; r <= rows; r++) {
        const f = r / rows, y = mix(-2.5, top + 0.25, f);
        let s = 0; for (let q = 0; q <= dTop; q += 0.5) { if (H(x + n[0] * q, z + n[1] * q) >= y) { s = q; break; } s = q; }
        const out = 0.9 + jag * (0.5 + 0.5 * N(x * 0.11 + r * 0.9 + seed, z * 0.11 - r * 0.7)) + (r === rows ? -0.6 : 0) + (r % 2) * 0.35 * N(x * 0.3, z * 0.3 + r);
        if (opts.tuck && r === rows) { const tx = x + n[0] * (s + 0.5), tz = z + n[1] * (s + 0.5), v = new V3(tx, H(tx, tz) - opts.tuck, tz); if (opts.ground) { const gx = tx + n[0], gz = tz + n[1]; v.tone = opts.ground(gx, gz, H(gx, gz), 1 / Math.hypot(1, slopeAt(H, gx, gz)), new THREE.Color()) || lip; } col.push(v); continue; }   // the top edge goes in under the turf
        col.push(new V3(x + n[0] * (s - out), y + 0.25 * N(x * 0.2 + r, z * 0.2), z + n[1] * (s - out)));
      }
      if (prevCol) {
        for (let r = 0; r < rows; r++) {
          const a = prevCol[r], bq = col[r], c = prevCol[r + 1], d = col[r + 1];
          // colour per vertex, not a tone per quad (that read as a chequerboard): a large-scale wash and the lip on the top row; the strata
          // and the wet foot are drawn per pixel at true heights by cliff-kit.js strataMaterial, as on Gullhaven
          const colAt = r === rows - 1 && !opts.tuck ? lip : (v) => opts.tuck && r === rows - 1 && (v.distanceToSquared(c) < 1e-6 || v.distanceToSquared(d) < 1e-6) ? tc.copy((v.distanceToSquared(c) < 1e-6 ? c : d).tone || lip) : tc.copy(bands[0]).lerp(bands[1], 0.5 + 0.5 * N(v.x * 0.03, v.z * 0.03)).multiplyScalar(0.96 + 0.06 * N(v.x * 0.07 + 3, v.z * 0.07 + v.y * 0.05));
          const g = new THREE.BufferGeometry().setFromPoints([a, c, bq, bq, c, d]);
          b.add(g, null, colAt); g.dispose();
        }
      }
      prevCol = col;
      if (pace.due()) { yield; pace.resume(); }
    }
  }
  if (!b.tris) return null;
  yield; const g0 = yield* b.geometrySteps(); yield; const g = yield* softenSteps(g0, opts.soft ?? 0.55, pace); fixWinding(g);
  const m = new THREE.Mesh(g, strataMaterial(bands, foot)); m.castShadow = true; m.receiveShadow = true; m.name = 'isle-cliffs';
  return freezeMatrix(m);
}
function fixWinding() { /* faces are double-sided (solid2); nothing to do */ }

/**
 * Typical beach and rocky-shore dressing along coast lines. Adds to a Scatter; returns colliders.
 * o: { rng, H, palette: { rock: [colours], shell: [colours] }, wrack: 0..1, rocks: 0..1, pools: 0..1, grass: 'dunegrass',
 *      rockKit (prop keys for the rocks, default rockA, rockB, rockC; rock-kit.js ROCK_KITS.basalt etc.), rockCols (instance colours), rockSize,
 *      rockSink (share of each rock's height buried, by its footprint; default: the old fixed 0.25 of its scale under the ground plane),
 *      skip(x, z), obstacles (array to push {x, z, r}), anchors (object: tidePools, perches) }
 * Rocks, driftwood and grass are placed with Scatter.addOn: sunk by their footprint, rocks tilted to the slope.
 */
export function* dressShore(sc, lines, o) {
  const pace = o.pace ?? sc.pace ?? NOPACE, pts = yield* coastPointsG(lines, o.H, 2.2, 6, pace);
  const { rng, H } = o, n = [0, 0], obs = o.obstacles, rockCols = (o.rockCols ?? ['#9a958e', '#8a8680', '#a8a196', '#7d7a76']).map(C);
  const shellCols = (o.shellCols ?? ['#fff0e0', '#ffc9b0', '#f7a8c0', '#ffd9a0', '#e6d8ff']).map(C);
  const wood = C('#ffffff'), tmp = new THREE.Color(), kinds = o.rockKit ?? ['rockA', 'rockB', 'rockC'];
  const pools = o.anchors ? (o.anchors.tidePools ??= []) : [];
  const at = o.at ?? [0, 0], rockiness = (x, z) => sm(-0.15, 0.35, N((x - at[0]) * 0.018 + (o.seed ?? 0), (z - at[1]) * 0.018) + (o.rockBias ?? 0));   // (at: how far the island has been moved from where its stones were dealt)
  for (let pi = 0; pi < pts.length; pi += 4) {
    if (pace.due()) { yield; pace.resume(); }
    const x = pts[pi], z = pts[pi + 1], nx = pts[pi + 2], nz = pts[pi + 3], slope = Math.hypot(H(x + nx * 1.2, z + nz * 1.2) - H(x - nx * 1.2, z - nz * 1.2)) / 2.4;
    if (o.skip && o.skip(x, z)) continue;
    const rk = Math.max(rockiness(x, z), sm(0.35, 0.8, slope)) * (o.rocks ?? 1);
    // rocks: clusters along rocky stretches, some standing in the shallows
    if (rng() < rk * (o.rockK ?? 0.42)) {
      const k = 1 + ((rng() * 2.2) | 0);
      for (let i = 0; i < k; i++) {
        const off = (rng() - 0.6) * 5, side = (rng() - 0.5) * 3, px = x + nx * off - nz * side, pz = z + nz * off + nx * side, py = H(px, pz);
        const s = 0.35 + Math.pow(rng(), 2.2) * 2.4 * (o.rockSize ?? 1), c = tmp.copy(rockCols[(rng() * rockCols.length) | 0]).multiplyScalar(0.9 + rng() * 0.2).clone();
        const set = sc.addOn(H, rng() < 0.2 ? 'slab' : kinds[(rng() * kinds.length) | 0], px, pz, { ry: rng() * TAU, s, sx: 1 + rng() * 0.4, sy: 0.7 + rng() * 0.5, c, ...(o.rockSink !== undefined ? { sink: o.rockSink } : { dy: -s * 0.25 }) });
        if (obs && set !== null && py + s * 0.5 > -0.4 && s > 0.6) obs.push({ x: px, z: pz, r: s * 1.05 });   // knee-high rocks (top < about 0.45 m) are stepped over, not walls
        if (s < 1.2 && rng() < 0.3) { const ph = H(px + nx * 1.2, pz + nz * 1.2), peb = { ry: rng() * TAU, s: 0.8 + rng() * 0.8, c: tmp.copy(rockCols[0]).clone() }; if (ph != null) sc.add('pebbles', px + nx * 1.2, ph, pz + nz * 1.2, peb); }
      }
      // tide pool on a gentle rocky bench just above the waterline
      if (rng() < (o.pools ?? 0.5) * 0.25 && slope < 0.3) {
        const d = 1.6 + rng() * 1.5, px = x + nx * d, pz = z + nz * d, py = H(px, pz);
        if (py > 0.05 && py < 0.9 && !pools.some((p) => Math.hypot(p.x - px, p.z - pz) < 8)) {
          const pr = 0.9 + rng() * 0.8, site = flattestSite(H, px, pz, pr);   // the pool water lies flat, so it goes on the level part of the bench
          tidePool(sc, rng, site.x, site.y, site.z, pr, rockCols, H); pools.push({ x: site.x, y: site.y, z: site.z, r: 1.2 });
        }
      }
      continue;
    }
    if (slope > 0.45) continue;
    // wrack line: seaweed, driftwood, shells, coconuts near the high-water line
    const wr = (o.wrack ?? 1) * (1 - rk);
    let hw = 1.4; for (let s = 0.5; s < 9; s += 0.5) { if (H(x + nx * s, z + nz * s) > (o.wrackH ?? 0.75)) { hw = s; break; } }
    const wx = x + nx * hw, wz = z + nz * hw;
    if (rng() < wr * 0.45) sc.add('seaweed', wx, H(wx, wz) + 0.01, wz, { ry: Math.atan2(nx, nz) + Math.PI / 2 + (rng() - 0.5) * 0.6, s: 0.8 + rng() * 0.6 });
    if (rng() < wr * 0.05) {
      const px = wx + nx * (1 + rng() * 2), pz = wz + nz * (1 + rng() * 2), s = 0.8 + rng() * 0.9;
      sc.addOn(H, 'driftwood', px, pz, { ry: rng() * TAU, s, c: wood, tz: (rng() - 0.5) * 0.1, dy: -0.06 });
    }
    if (rng() < wr * 0.5) for (let i = 0; i < 2; i++) {
      const a = (rng() - 0.3) * 4, px = x + nx * a + (rng() - 0.5) * 2 * nz, pz = z + nz * a - (rng() - 0.5) * 2 * nx, py = H(px, pz);
      if (py > -1.5) sc.add('shell', px, py - 0.01, pz, { ry: rng() * TAU, s: 0.07 + rng() * 0.08, c: shellCols[(rng() * shellCols.length) | 0], tilt: (rng() - 0.5) * 0.4 });
    }
    if (o.coconuts && rng() < 0.08) { const px = wx + nx * (2 + rng() * 3), pz = wz + nz * (2 + rng() * 3); sc.add('coconut', px, H(px, pz) - 0.02, pz, { ry: rng() * 6, s: 0.9 + rng() * 0.3 }); }
    // dune grass where the beach meets the land
    if (o.grass && rng() < (o.grassK ?? 0.5)) {
      let gd = 0; for (let s = 2; s < 16; s += 0.75) { if (H(x + nx * s, z + nz * s) > (o.grassH ?? 1.3)) { gd = s; break; } }
      if (gd) for (let i = 0; i < 2; i++) { const a = gd + rng() * 3, px = x + nx * a + (rng() - 0.5) * 3 * nz, pz = z + nz * a - (rng() - 0.5) * 3 * nx; sc.addOn(H, o.grass, px, pz, { ry: rng() * TAU, s: 0.8 + rng() * 0.7 }); }
    }
  }
}

libAdd('gull', () => (GULL.make ? GULL.make() : new Builder(61).add(blobGeo(0, 0.05, 1), mat(0, 0, 0, 0, 0, 0, 0.13, 0.12, 0.42), C('#f4f4f0'), { sway: () => 0 }).geometry(true)), 'flap', false);   // birds.js's herring gull on the wing (aSway: how far its wings move)
export const GULL = { make: null };   // set by birds.js (which cannot be imported here: it stands on this module)


/**
 * Seabirds wheeling over a spot: n gulls on tilted circles. Adds an InstancedMesh to group and returns update(dt, t).
 * o: { x, z, y (mean height), r (mean circle radius), spread }
 */
/** A gull for far off: corners closer together than `cell` m made one, about a quarter of the triangles. At GULL_FAR m she is some five pixels across on a 4K screen (at 220 m her wings were seen to be narrower). */
const GULL_FAR = 600;
function plainer(g, cell) {
  const P = g.attributes.position.array, C = g.attributes.color.array, W = g.attributes.aSway.array, ix = g.index.array, at = new Map(), id = [], pos = [], col = [], sw = [], n = [], idx = [], had = new Set();
  for (let i = 0; i < P.length / 3; i++) {
    const k = `${Math.round(P[i * 3] / cell)},${Math.round(P[i * 3 + 1] / cell)},${Math.round(P[i * 3 + 2] / cell)}`; let j = at.get(k);
    if (j === undefined) { at.set(k, j = n.length); n.push(0); sw.push(0); pos.push(0, 0, 0); col.push(0, 0, 0); }
    n[j]++; sw[j] += W[i]; for (let c = 0; c < 3; c++) { pos[j * 3 + c] += P[i * 3 + c]; col[j * 3 + c] += C[i * 3 + c]; } id.push(j);
  }
  for (let j = 0; j < n.length; j++) { sw[j] /= n[j]; for (let c = 0; c < 3; c++) { pos[j * 3 + c] /= n[j]; col[j * 3 + c] /= n[j]; } }
  for (let i = 0; i < ix.length; i += 3) { const a = id[ix[i]], b = id[ix[i + 1]], c = id[ix[i + 2]], k = [a, b, c].sort((x, y) => x - y).join(); if (a === b || b === c || a === c || had.has(k)) continue; had.add(k); idx.push(a, b, c); }
  const f = new THREE.BufferGeometry(), F = THREE.Float32BufferAttribute; f.setAttribute('position', new F(pos, 3)); f.setAttribute('color', new F(col, 3)); f.setAttribute('aSway', new F(sw, 1)); f.setIndex(idx); f.computeVertexNormals(); f.computeBoundingSphere(); return f;
}
export function birds(group, n, o, rng = Math.random) {
  const e = libGeo('gull'); if (!e.far) e.far = e.geo.attributes.aSway && e.geo.index ? plainer(e.geo, 0.1) : e.geo;
  const im = new THREE.InstancedMesh(e.far, mats().flap, n); im.name = 'isle-gulls'; freezeMatrix(im);   // (as from far off, until the first frame says how near you are)
  const B = []; for (let i = 0; i < n; i++) B.push({ r: o.r * (0.5 + rng()), y: o.y + (rng() - 0.5) * (o.spread ?? 10), ph: rng() * TAU, w: (0.12 + rng() * 0.12) * (rng() < 0.5 ? -1 : 1), cx: o.x + (rng() - 0.5) * o.r * 0.6, cz: o.z + (rng() - 0.5) * o.r * 0.6, s: 0.9 + rng() * 0.4 });
  if (!e.geo.boundingSphere) e.geo.computeBoundingSphere();
  { const c = new V3(o.x, o.y, o.z); let r = 0; for (const b of B) r = Math.max(r, Math.hypot(Math.hypot(b.cx - c.x, b.cz - c.z) + b.r, Math.abs(b.y - c.y) + 1.5)); im.boundingSphere = new THREE.Sphere(c, r + 3); }   // (a flock behind you is not drawn)
  group.add(im);
  const ease = () => { const c = im.boundingSphere, M = im.matrixWorld.elements, d = VIEW.on ? (Math.hypot(c.center.x + M[12] - VIEW.x, c.center.y + M[13] - VIEW.y, c.center.z + M[14] - VIEW.z) - c.radius) / VIEW.lens : 0; im.geometry = d > GULL_FAR * (im.geometry === e.far ? 0.97 : 1.03) ? e.far : e.geo; };
  const update = (dt, t) => {
    if (dt) ease();
    for (let i = 0; i < n; i++) {
      const b = B[i], a = b.ph + t * b.w, x = b.cx + Math.sin(a) * b.r, z = b.cz + Math.cos(a) * b.r, hd = a + (b.w > 0 ? Math.PI / 2 : -Math.PI / 2);
      _e.set(0, hd, (b.w > 0 ? -0.35 : 0.35), 'YXZ'); _q.setFromEuler(_e);
      _m4.compose(_p.set(x, b.y + Math.sin(t * 0.7 + b.ph) * 1.5, z), _q, _s.set(b.s, b.s, b.s)); im.setMatrixAt(i, _m4);
    }
    im.instanceMatrix.needsUpdate = true;
  };
  update(0, 0);
  return update;
}

/** The most level spot within about 2.5 m of (x, z) for a pool of radius r: { x, y, z, range } (range = height spread over the pool's rim). */
export function flattestSite(H, x, z, r) {
  let best = null;
  for (let k = 0; k < 17; k++) {
    const a = k * 2.399, d = k === 0 ? 0 : 0.6 + 0.2 * k, cx = x + Math.sin(a) * d, cz = z + Math.cos(a) * d, y = H(cx, cz);
    if (!(y > 0.05 && y < 0.9)) continue;
    let lo = y, hi = y; for (let i = 0; i < 8; i++) { const h = H(cx + Math.sin(i * 0.785) * r, cz + Math.cos(i * 0.785) * r); if (h < lo) lo = h; if (h > hi) hi = h; }
    if (!best || hi - lo < best.range - 0.02) best = { x: cx, y, z: cz, range: hi - lo };
    if (k === 0 && hi - lo < 0.06) break;
  }
  return best || { x, y: H(x, z), z, range: 9 };
}
/** A tide pool: a ring of low weedy rocks around a still, clear pool (anemones and a starfish inside). */
export function tidePool(sc, rng, x, y, z, r, rockCols, H = null) {
  // the water lies in the plane of the bench (flattestSite picked a level one: a few degrees, not seen), just over its highest bump: dead level at the
  // mean height, the ground cut it off along the straight edges of its triangles
  let yw = y, gx = 0, gz = 0, tilt = 0, tz = 0;
  if (H) {
    const at = (a, d) => H(x + Math.sin(a) * r * d, z + Math.cos(a) * r * d); let m = y;
    for (let i = 0; i < 8; i++) { const a = i * 0.785, h = at(a, 0.9); m += h; gx += (h - y) * Math.sin(a); gz += (h - y) * Math.cos(a); } m /= 9; gx = clamp(gx / (3.6 * r), -0.16, 0.16); gz = clamp(gz / (3.6 * r), -0.16, 0.16);
    let up = -9; for (const d of [0, 0.35, 0.65, 0.9]) for (let i = 0; i < 12; i++) { const a = i * TAU / 12; up = Math.max(up, at(a, d) - gx * Math.sin(a) * r * d - gz * Math.cos(a) * r * d); } yw = Math.min(up, m + 0.16);
  }
  const k = 7 + ((rng() * 4) | 0);
  for (let i = 0; i < k; i++) {
    const a = (i / k) * TAU + rng() * 0.4, d = r * (0.95 + rng() * 0.25), px = x + Math.sin(a) * d, pz = z + Math.cos(a) * d;
    const key = rng() < 0.5 ? 'slab' : 'rockB', ro = { ry: rng() * TAU, s: 0.35 + rng() * 0.3, sy: 0.6, c: rockCols[(rng() * rockCols.length) | 0] };
    if (H) sc.addOn(H, key, px, pz, { ...ro, dy: -0.12 }); else sc.add(key, px, y - 0.12, pz, ro);
  }
  { const a = rng() * TAU, l = Math.hypot(gx, 1, gz), nx = -gx / l, nz = -gz / l, c = Math.cos(a), sn = Math.sin(a); tz = -Math.asin(c * nx - sn * nz); tilt = Math.atan2(sn * nx + c * nz, 1 / l);
    sc.add('pool', x, yw + 0.03, z, { s: r, ry: a, tilt, tz, c: rockCols[0] }); }
  for (let i = 0; i < 3; i++) { const a = rng() * TAU, d = rng() * r * 0.6; sc.add('anemone', x + Math.sin(a) * d, yw - 0.08 + (gx * Math.sin(a) + gz * Math.cos(a)) * d, z + Math.cos(a) * d, { s: 0.5 + rng() * 0.5, ry: rng() * 6, c: [C('#ff7a9c'), C('#ffb347'), C('#7ad1c9')][i] }); }
}
libAdd('pool', () => {   // a flat disc: the shader draws the water, its ragged edge and the wet stone round it (the rocks come from the scatter)
  const b = new Builder(51); b.add(new THREE.CircleGeometry(1.2, 20).rotateX(-Math.PI / 2), null, C('#ffffff')); return b.geometry();
}, 'poolw', false);
libAdd('anemone', () => {
  const b = new Builder(52), rng = b.rng;
  b.add(new THREE.CylinderGeometry(0.1, 0.12, 0.08, 6), mat(0, 0.04, 0), gray(0.8));
  for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; b.add(unitCyl5, mat(Math.sin(a) * 0.07, 0.07, Math.cos(a) * 0.07, Math.cos(a) * 0.5, 0, -Math.sin(a) * 0.5, 0.018, 0.14 + rng() * 0.04, 0.018), gray(1)); }
  return b.geometry();
}, 'solid', false);

/**
 * Scatter vegetation over land: tries points in a box, keeps those where test(x, z, h) returns a prop spec ({ key, ry, s, dy, ... }).
 * What it does on top of the test, so that every island gets it:
 *  - clumping: most tries are drawn round points already kept (a Gaussian of about clumpR metres), the rest uniformly, so plants
 *    come in groves and thickets with clearings between, not an even sprinkle. opts.clump (0..1, default 0.55 when count >= 12).
 *  - bias: opts.bias(x, z, h) -> 0..1 chance to keep a point (thicken the shore, thin the middle: see veg-kit.js seaBias).
 *  - footprint: the prop is sunk by its footprint and rocks and logs tilt to the slope (Scatter.addOn).
 *  - variation: a spec without its own colour, lean or squash gets a tint, a little lean (trees) and a little squash.
 *  - undergrowth: a tree gets ground cover round its foot (veg-kit.js UNDER). opts.under false to leave it out.
 */
export function* scatterLand(sc, rng, box, count, tries, H, test, pace = sc.pace ?? NOPACE, opts = {}) {
  const area = (box.x1 - box.x0) * (box.z1 - box.z0), clump = opts.clump ?? (count >= 12 ? 0.55 : 0);
  const cr = opts.clumpR ?? clamp(Math.sqrt(area / Math.max(1, count)) * 1.3, 4, 36), parents = [], vary = opts.vary ?? true, under = opts.under ?? true;
  let n = 0;
  for (let i = 0; i < tries && n < count; i++) {
    if ((i & 3) === 0 && pace.due()) { yield; pace.resume(); }
    let x, z;
    if (clump > 0 && parents.length >= 3 && rng() < clump) {
      const p = parents[(rng() * parents.length) | 0], a = rng() * TAU, g = Math.sqrt(-2 * Math.log(1 - rng() * 0.999)) * cr * 0.5;
      x = p[0] + Math.sin(a) * g; z = p[1] + Math.cos(a) * g;
      if (x < box.x0 || x > box.x1 || z < box.z0 || z > box.z1) continue;
    } else { x = box.x0 + rng() * (box.x1 - box.x0); z = box.z0 + rng() * (box.z1 - box.z0); }
    const h = H(x, z);
    if (h == null) continue;
    if (opts.bias && rng() > opts.bias(x, z, h)) continue;
    const it = test(x, z, h); if (!it) continue;
    const f = it.key in KIND_OF ? KIND_OF[it.key] : 'none';
    if (vary && (f === 'tree' || f === 'bush' || f === 'cover')) {
      if (!it.c) it.c = tint(rng, f === 'cover' ? 0.1 : 0.14, f === 'tree' ? 0.06 : 0.1);
      if (f === 'tree' && it.tilt === undefined && it.tz === undefined) { const l = rng() - 0.5, m = rng() - 0.5; it.tilt = l * 0.12; it.tz = m * 0.12; }
      if (it.sx === undefined && it.sz === undefined && f !== 'cover') { const q = 1 + (rng() - 0.5) * 0.22; it.sx = q; it.sz = 1 / q; }
    }
    if (sc.addOn(H, it.key, x, z, it) === null) continue;
    n++;
    if (rng() < 0.3 || parents.length < 3) parents.push([x, z]);
    const u = under && f === 'tree' && UNDER[it.key];
    if (u && h >= u.minH) {
      const k = u.n[0] + ((rng() * (u.n[1] - u.n[0] + 1)) | 0), s = it.s || 1;
      for (let q = 0; q < k; q++) {
        const a = rng() * TAU, d = (u.r[0] + rng() * (u.r[1] - u.r[0])) * Math.sqrt(s), px = x + Math.sin(a) * d, pz = z + Math.cos(a) * d, ph = H(px, pz);
        if (ph == null || ph < u.minH || (opts.underOk && !opts.underOk(px, pz, ph))) continue;
        sc.addOn(H, u.key, px, pz, { ry: rng() * TAU, s: 0.7 + rng() * 0.7, c: tint(rng, 0.12, 0.12) });
      }
    }
  }
  return n;
}
/** Slope magnitude of H at (x, z). */
export function slopeAt(H, x, z, e = 1.2) { return Math.hypot(H(x + e, z) - H(x - e, z), H(x, z + e) - H(x, z - e)) / (2 * e); }

// ───────────────────────── docks ─────────────────────────
const WOOD = C('#a2704a'), WOOD_D = C('#7d5236'), WOOD_L = C('#c89868'), ROPE = C('#cdb88a');
const WOOD_G = C('#b9a68c'), WEED = C('#4a5a34'), BARN_C = C('#9a967f');
const unitCyl8 = new THREE.CylinderGeometry(1, 1, 1, 8).translate(0, 0.5, 0);
const _sq = new THREE.Quaternion(), _sd = new V3(), _sz = new V3(0, 0, 1), _sp = new V3(), _ss = new V3();
/** A square timber from (ax, ay, az) to (bx, by, bz), t metres thick. */
function strut(b, ax, ay, az, bx, by, bz, t, col, o) {
  _sd.set(bx - ax, by - ay, bz - az); const L = _sd.length(); _sq.setFromUnitVectors(_sz, _sd.multiplyScalar(1 / L));
  return b.add(unitBox, new THREE.Matrix4().compose(_sp.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2), _sq, _ss.set(t, t, L)), col, o);
}
/**
 * A small wooden dock, axis-aligned so its walk rectangle stays exact. dir: 'n' | 's' | 'e' | 'w' is the direction it
 * points out to sea from the root (x0, z0). Writes planks and posts into Builder b and returns
 * { walk: [{x0,x1,z0,z1,y}], dock: {x, z, y, heading}, obstacles, end: {x, z} }.
 * Built from: deck boards laid across the walkway with a gap between them (each its own length, thickness, grey, a few warped), three
 * stringers under them, piles in pairs every 3.2 m that are weedy at the waterline with a pale barnacle band above it, diagonal bracing
 * between the piles, a kerb timber along each edge, tall mooring posts and lathe bollards at the head and along the sides, a ladder
 * on the side of the head, a rope coil and a crate. opt: { y (deck height, 1.1), w (2.2), head (3.4), headW (4.2), crates (true) }.
 * The signature and the walk, obstacle and end results are exactly as before (the town and the island files read them).
 */
export function addDock(...o) { const g = addDockSteps(...o); let r = g.next(); while (!r.done) r = g.next(); return r.value; }
/** The same a piece at a time. */
export function* addDockSteps(b, rng, G, x0, z0, dir, len, opt = {}) {
  const y = opt.y ?? 1.1, w = opt.w ?? 2.2, head = opt.head ?? 3.4, headW = opt.headW ?? 4.2;
  const d = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] }[dir], px = -d[1], pz = d[0];   // along (d) and across (p)
  const P = (a, c) => [x0 + d[0] * a + px * c, z0 + d[1] * a + pz * c], ry = Math.atan2(d[0], d[1]), tc = new THREE.Color();
  // deck boards: across the walkway, 0.2 m wide with a 0.035 m gap, each its own length, thickness and shade
  const pitch = 0.235; let n = 0;
  for (let a = 0.1; a < len; a += pitch) {
    if ((++n & 15) === 0) yield;
    const wide = a > len - head, ww = (wide ? headW : w) + (rng() - 0.5) * 0.14, [x, z] = P(a + (rng() - 0.5) * 0.02, (rng() - 0.5) * 0.06), th = 0.1 + rng() * 0.03;
    const col = lerpC(lerpC(WOOD, WOOD_L, rng(), tc), WOOD_G, rng() * 0.55, new THREE.Color());
    box(b, x, y - 0.02 + (rng() - 0.5) * 0.012, z, ww, th, 0.2, col, ry, (rng() - 0.5) * 0.012, (rng() < 0.12 ? (rng() - 0.5) * 0.05 : 0), { jitter: 0.1 });
  }
  yield;
  // stringers under the boards, and a kerb timber along each edge of the walkway
  for (const c of [-1, 0, 1]) { const [x, z] = P(len / 2, c * (w / 2 - 0.25)); box(b, x, y - 0.17, z, 0.14, 0.2, len, WOOD_D, ry); }
  const [hx0, hz0] = P(len - head / 2, 0); box(b, hx0, y - 0.17, hz0, headW - 0.5, 0.18, 0.16, WOOD_D, ry); { const [ex2, ez2] = P(len - 0.15, 0); box(b, ex2, y - 0.17, ez2, headW - 0.4, 0.18, 0.16, WOOD_D, ry); }
  for (const s of [-1, 1]) { const [x, z] = P((len - head) / 2, s * (w / 2 + 0.02)); box(b, x, y + 0.1, z, 0.1, 0.13, len - head, WOOD_D, ry); }
  const obstacles = [];
  // piles in pairs: weed at the waterline (below 0.3 m), a pale barnacle band up to about 0.9 m, bare wood above; bracing between them
  const pileCol = (v) => (v.y < 0.25 ? lerpC(WEED, BARN_C, Math.max(0, v.y + 0.3) * 0.4, tc) : v.y < 0.95 ? lerpC(BARN_C, WOOD_D, (v.y - 0.25) / 0.7, tc) : WOOD_D);
  let prev = null;
  for (let a = 0.8; a < len; a += 3.2) {
    if (++n & 1) yield; const wide = a > len - head, row = [];
    for (const s of [-1, 1]) {
      const [x, z] = P(a, s * ((wide ? headW : w) / 2 - 0.05)), g = Math.min(G(x, z), 0.4) - 0.3;
      b.add(unitCyl8, mat(x, g, z, 0, 0, 0, 0.14 + 0.01 * rng(), y + 0.45 - g, 0.14), pileCol, { jitter: 0.1 }); obstacles.push({ x, z, r: 0.22 }); row.push([x, g, z]);
    }
    const lowY = Math.max(row[0][1] + 0.5, -0.5), hiY = y - 0.45;
    strut(b, row[0][0], lowY, row[0][2], row[1][0], hiY, row[1][2], 0.09, pileCol); strut(b, row[1][0], lowY, row[1][2], row[0][0], hiY, row[0][2], 0.09, pileCol);   // an X across
    strut(b, row[0][0], hiY, row[0][2], row[1][0], hiY, row[1][2], 0.1, WOOD_D);
    if (prev) for (let k = 0; k < 2; k++) strut(b, prev[k][0], Math.max(prev[k][1] + 0.5, -0.5), prev[k][2], row[k][0], y - 0.5, row[k][2], 0.08, WOOD_D);   // a diagonal between this pile and the last
    prev = row;
  }
  for (const s of [-1, 1]) { const [x, z] = P(len - 0.2, s * (headW / 2 - 0.05)), g = Math.min(G(x, z), 0.4) - 0.3; b.add(unitCyl8, mat(x, g, z, 0, 0, 0, 0.17, y + 0.95 - g, 0.17), pileCol); b.add(unitCyl8, mat(x, y + 0.9, z, 0, 0, 0, 0.2, 0.07, 0.2), WOOD_L); obstacles.push({ x, z, r: 0.25 }); }
  yield;
  // lathe bollards: a waist and a cap, on the sides at the head and half way along, a little inboard of the edge
  const bollard = (x, z) => { b.add(unitCyl8, mat(x, y + 0.04, z, 0, 0, 0, 0.14, 0.4, 0.14), (v) => lerpC(WOOD_D, WOOD, (v.y - y) * 1.2, tc)); b.add(unitCyl8, mat(x, y + 0.4, z, 0, 0, 0, 0.2, 0.09, 0.2), WOOD_L); b.add(unitCyl8, mat(x, y + 0.2, z, 0, 0, 0, 0.1, 0.12, 0.1), ROPE); obstacles.push({ x, z, r: 0.24 }); };
  for (const s of [-1, 1]) { bollard(...P(len - head - 0.4, s * (w / 2 - 0.22))); if (len > 14) bollard(...P((len - head) * 0.5, s * (w / 2 - 0.22))); }
  { const [x, z] = P(len - 1.2, 0.6); b.add(new THREE.TorusGeometry(0.34, 0.09, 4, 8).rotateX(Math.PI / 2), mat(x, y + 0.13, z), ROPE); }
  if (opt.crates !== false) { const [x, z] = P(1.6, -0.5); box(b, x, y + 0.3, z, 0.7, 0.5, 0.6, WOOD_L, ry + 0.3); obstacles.push({ x, z, r: 0.45 }); }
  // a ladder down the end of the head, on the seaward face (the second side), to the water
  { const [lx, lz] = P(len + 0.05, headW * 0.18), lo = Math.max(Math.min(G(lx, lz), 0.4) - 0.3, -1.4);
    for (const s of [-1, 1]) { const [x, z] = P(len + 0.05, headW * 0.18 + s * 0.22); box(b, x, (y - 0.05 + lo) / 2, z, 0.06, y - 0.05 - lo, 0.06, WOOD_D, ry); }
    for (let yy = y - 0.4; yy > lo + 0.1; yy -= 0.3) { const [x, z] = P(len + 0.05, headW * 0.18); box(b, x, yy, z, 0.5, 0.05, 0.06, WOOD, ry); } }
  const [ax, az] = P(0, -headW / 2), [bx, bz] = P(len, headW / 2);
  const [cx, cz] = P(0, -w / 2), [ex, ez] = P(len - head, w / 2);
  const top = y + 0.06;
  const rect = (x1, z1, x2, z2) => ({ x0: Math.min(x1, x2), x1: Math.max(x1, x2), z0: Math.min(z1, z2), z1: Math.max(z1, z2), y: top });
  const walk = [rect(cx, cz, ex, ez), rect(...P(len - head, -headW / 2), bx, bz)];
  const [hx, hz] = P(len - head / 2, 0);
  void ax; void az;
  // berth: what docking.js needs to moor a boat alongside (the root, the direction out to sea, the sizes given above)
  return { walk, dock: { x: hx, z: hz, y: top, heading: ry, berth: { x0, z0, dx: d[0], dz: d[1], len, w, head, headW, y } }, obstacles, end: { x: hx, z: hz } };
}

// ───────────────────────── far islands and test land ─────────────────────────
/**
 * Height-field mesh of an island over a square of half-size `half` around (cx, cz), coloured by paint(x, z, h, ny, out).
 * Cells whose highest corner is below `cut` are dropped, vertices are clamped to `floor`. Used for the far version
 * (coarse) and for test pages before the streamed terrain exists (fine).
 */
export function heightMesh(H, paint, cx, cz, half, cell, cut = -3, floor = -3.5) {
  const n = Math.ceil((half * 2) / cell) + 1, pos = new Float32Array(n * n * 3), hs = new Float32Array(n * n);
  for (let j = 0, p = 0; j < n; j++) for (let i = 0; i < n; i++, p++) {
    const x = cx - half + i * cell, z = cz - half + j * cell, h = H(x, z) ?? -60;
    hs[p] = h; pos[p * 3] = x; pos[p * 3 + 1] = Math.max(h, floor); pos[p * 3 + 2] = z;
  }
  const idx = [];
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
    const a = j * n + i, b = a + 1, c = a + n, d = c + 1;
    if (Math.max(hs[a], hs[b], hs[c], hs[d]) < cut) continue;
    if ((i + j) & 1) idx.push(a, c, b, b, c, d); else idx.push(a, c, d, a, d, b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  const nor = g.attributes.normal.array, col = new Float32Array(n * n * 3), out = new THREE.Color();
  for (let v = 0; v < n * n; v++) { paint(pos[v * 3], pos[v * 3 + 2], hs[v], nor[v * 3 + 1], out); col[v * 3] = out.r; col[v * 3 + 1] = out.g; col[v * 3 + 2] = out.b; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  // drop the unused vertices' cost: compact is not worth it at these sizes
  return g;
}
/** The far (distant) version: coarse land, a surf ring and any extra low-poly silhouettes. Returns a Group. */
export function* farIsland(I, shape, opts = {}) {
  const grp = freezeMatrix(new THREE.Group()); grp.name = 'isle-far-' + I.id;
  const cell = opts.cell ?? Math.max(10, I.r / 26), half = opts.half ?? I.r * 1.05;
  if (opts.land) { // the streamed terrain normally draws the land at every distance; only for pages without it
    const g = heightMesh(shape.height, shape.color, I.x, I.z, half, cell, -1.5, -2);
    const m = new THREE.Mesh(g, solidPlain()); m.name = 'far-land'; grp.add(freezeMatrix(m));
    yield;
  }
  if (opts.lines) { // surf: a thin white ring just outside the waterline
    const pos = [], n = [0, 0], idx = [];
    for (const L of opts.lines) {
      const pts = resample(L.pts, opts.surfDs ?? 14, L.closed); if (pts.length < 3) continue;
      const base0 = pos.length / 3;
      for (const [x, z] of pts) { inland(shape.height, x, z, n, 2); pos.push(x - n[0] * 3.5, 0.25, z - n[1] * 3.5, x + n[0] * 0.5, 0.3, z + n[1] * 0.5); }
      const cnt = pts.length;
      for (let i = 0; i < cnt - 1 + (L.closed ? 1 : 0); i++) { const a = base0 + i * 2, bq = base0 + ((i + 1) % cnt) * 2; idx.push(a, bq, a + 1, a + 1, bq, bq + 1); }
    }
    if (idx.length) {
      const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); sg.setIndex(idx);
      const surf = new THREE.Mesh(sg, farSurfMat()); surf.name = 'far-surf'; grp.add(freezeMatrix(surf));
    }
  }
  if (opts.extra) for (const e of opts.extra) grp.add(e);
  { const fur = opts.fur === false ? null : farFur(I, shape, { lines: opts.furLines ?? opts.lines, ...(shape.fur || {}), ...(opts.fur || {}) }); if (fur) { grp.add(fur); yield; } }   // tree-lined from the sea
  let tris = 0; grp.traverse((o) => { if (o.isMesh) tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1); });
  grp.userData.tris = tris;
  return grp;
}
let SURF = null;
function farSurfMat() {
  if (!SURF) {
    SURF = new THREE.MeshBasicMaterial({ color: '#f4fbff', side: THREE.DoubleSide });
    SURF.onBeforeCompile = (sh) => {
      sh.uniforms.uFoam = LOOK.foam; sh.uniforms.uTwSea = SEA.u;
      sh.uniforms.uHzCol = HAZE.hz; sh.uniforms.uZenCol = HAZE.zen; sh.uniforms.uGlowCol = HAZE.glow; sh.uniforms.uGlowK = HAZE.glowK;
      sh.uniforms.uBandK = HAZE.bandK; sh.uniforms.uSkySun = SHARED.sunDir; sh.uniforms.uHazeP = HAZE.p;
      sh.uniforms.uTwHzNear = HAZE.near; sh.uniforms.uTwHzFar = HAZE.far;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vSw;${TW_SEA_GLSL}`).replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.y += uTwSea;').replace('#include <project_vertex>', '#include <project_vertex>\nvSw = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      // the ring is far land's foot: it takes the same haze as the land and the sea beside it (a bright ring left standing in the sky would mark where the island floats)
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        uniform vec3 uFoam; uniform float uTwHzNear, uTwHzFar; varying vec3 vSw;
        ${SKY_GLSL}
        ${HAZE_GLSL}`).replace('vec4 diffuseColor = vec4( diffuse, opacity );', 'vec4 diffuseColor = vec4( uFoam * 0.95, opacity );')
        .replace('#include <fog_fragment>', `#include <fog_fragment>
        { vec3 twHr = vSw - cameraPosition; float twHd = length(twHr);
          float twHk = max(twAirK(uTwHzNear, uTwHzFar, twHd * twHazeScale(cameraPosition.y, vSw.y)) * uHazeP.z, twFarHaze(twHd, -twHr.y / max(twHd, 0.001), twAirK(uTwHzNear, uTwHzFar, twHd * twHazeScale(cameraPosition.y, 0.0))));
          if (twHk > 0.002) gl_FragColor.rgb = mix(gl_FragColor.rgb, linearToOutputTexel(vec4(twHazeCol(twHr / max(twHd, 0.001)), 1.0)).rgb, twHk); }`);
    };
    SURF.customProgramCacheKey = () => 'isle-farsurf4';
  }
  return SURF;
}

/**
 * Far vegetation: one merged mesh of cheap trees (about 20 triangles each) standing in groves over the island's green ground, thicker along the rim,
 * so a coast seen from kilometres off is tree-lined, not bald. farIsland adds it to every far version (opts.fur false to leave it out; it starts
 * groves on opts.lines, or opts.furLines when the surf ring is not wanted).
 * It reads the island's own shape: shape.height, and shape.color (a tree stands only where the ground colour is green, so it follows the paint).
 * Options (opts.fur, or shape.fur on the island's shape, so an island can say what it grows):
 *   kind    'palm' | 'wind' (windswept trees 3.5 to 6.5 m) | 'jungle' (palms below 25 m, broad trees above) | 'mangrove' | null for none. Default by island id.
 *   count   about how many trees (default about 1.4 per metre of the island's radius, 160 to 1100)
 *   minH, maxH   ground heights between which trees grow (default 1.3 and 140 m);  slope  the steepest ground (default 0.9)
 *   colors  [dark, light] CSS colours of the crowns;  scale  size multiplier;  rim  0..1 how much thicker along the shore (default 0.7)
 * The trees sit 0.4 m into the ground: at range the terrain mesh is coarser than the height field, and a tree must never hang over it.
 */
export function farFur(I, shape, o = {}) {
  const kind = o.kind !== undefined ? o.kind : ({ volcano: 'jungle', atoll: 'palm', cays: 'palm', home: 'palm', cliffs: 'wind', whalebone: 'wind', mangrove: 'mangrove' })[I.id] ?? 'wind';
  if (!kind) return null;
  const H = shape.height, seed = I.seed || 1, rng = mulberry(seed * 131 + 7), half = I.r * 1.05, box = { x0: I.x - half, x1: I.x + half, z0: I.z - half, z1: I.z + half };
  const want = o.count ?? clamp(Math.round(I.r * 1.4), 120, 1100), minH = o.minH ?? (kind === 'mangrove' ? -0.5 : 0.9), maxH = o.maxH ?? (kind === 'mangrove' ? 2.2 : 140), maxSlope = o.slope ?? 0.9, rim = o.rim ?? 0.7, sc = o.scale ?? 1;
  const out = new THREE.Color(), e = 4;
  const accept = (x, z) => {
    const h = H(x, z); if (h == null || h < minH || h > maxH) return false;
    const gx = ((H(x + e, z) ?? h) - h) / e, gz = ((H(x, z + e) ?? h) - h) / e, sl = Math.hypot(gx, gz);
    if (sl > maxSlope) return false;
    if (shape.color && (kind === 'wind' || kind === 'jungle')) { shape.color(x, z, h, 1 / Math.sqrt(1 + sl * sl), out); if (!(out.g > out.r * 0.97 && out.g > out.b * 1.05)) return false; }
    return clumpField(x, z, seed, 110) > 0.25;
  };
  const seeds = [];   // thin islands (cays, motus) are mostly sea: start the groves on the shore
  if (o.lines && o.lines.length) { const cp = coastPoints(o.lines, H, Math.max(24, I.r * 0.1), 8); for (let i = 0; i < cp.length; i += 4) { const d = 4 + rng() * 14, x = cp[i] + cp[i + 2] * d, z = cp[i + 1] + cp[i + 3] * d; if (accept(x, z)) seeds.push({ x, z }); } }
  const kids = want / 45, pts = poissonCluster(rng, box, { minDist: Math.max(30, I.r * 0.08), spread: Math.max(30, I.r * 0.07), kids, max: 60, tries: 10, accept, seeds });
  const palette = { palm: ['#3a7d48', '#6db35e'], wind: ['#3a5f36', '#6b8a4a'], jungle: ['#2f6a3c', '#5ea65a'], mangrove: ['#24542f', '#4f8a43'] }[kind] ?? ['#3a6a40', '#62a055'];
  const dark = C(o.colors?.[0] ?? palette[0]), light = C(o.colors?.[1] ?? palette[1]), trunk = C('#7a5a3c'), b = new Builder(seed * 5 + 3), r2 = b.rng, tc = new THREE.Color();
  let n = 0;
  for (const p of pts) {
    if (n >= want * 1.2) break;
    const h = H(p.x, p.z); if (h == null) continue;
    if (r2() > 0.4 + 0.6 * (rim * seaBias(I, H, p.x, p.z) + (1 - rim) * 0.6)) continue;   // thicker where it shows from the sea
    const k = kind === 'jungle' ? (h < 25 ? 'palm' : 'broad') : kind === 'wind' ? 'wind' : kind === 'mangrove' ? 'mangrove' : 'palm', col = lerpC(dark, light, r2() * 0.8 + 0.1 * (p.w || 0), tc).clone().multiplyScalar(0.9 + r2() * 0.2);
    const y = h - 0.4;
    if (k === 'palm') {
      const Hh = (8.5 + r2() * 5.5) * sc, th = (r2() - 0.5) * 0.36, a = r2() * TAU, tx = -Hh * Math.sin(th) * Math.cos(a), tz = Hh * Math.sin(th) * Math.sin(a), ty = Hh * Math.cos(th);
      b.add(farTrunk, mat(p.x, y, p.z, 0, a, th, 0.34 * sc, Hh, 0.34 * sc), trunk);
      b.add(farCrownPalm, mat(p.x + tx, y + ty, p.z + tz, 0, r2() * 6, 0, (3.0 + r2() * 1.2) * sc, (1.6 + r2() * 0.6) * sc, (3.0 + r2() * 1.2) * sc), col);
    } else {
      const R = (k === 'wind' ? 2.0 + r2() * 1.6 : k === 'mangrove' ? 2.6 + r2() * 2.0 : 3.2 + r2() * 2.4) * sc, Hh = (k === 'wind' ? 1.1 : k === 'mangrove' ? 0.9 : 1.4) * R * (0.9 + r2() * 0.4);
      b.add(unitIco, mat(p.x, y + Hh * 0.9 + R * 0.2, p.z, 0, r2() * 6, 0, R, Hh * 0.6 + R * 0.35, R * (0.85 + r2() * 0.3)), col);
    }
    n++;
  }
  if (!b.tris) return null;
  const m = new THREE.Mesh(b.geometry(), solidPlain()); m.name = 'far-fur'; m.userData.trees = n; return freezeMatrix(m);
}
const farTrunk = new THREE.ConeGeometry(1, 1, 4).translate(0, 0.5, 0), farCrownPalm = new THREE.ConeGeometry(1, 1, 6).rotateX(Math.PI).translate(0, 0.35, 0);

/** A merged low-poly copy of a few instanced props for the far version (palms as simple tufts, etc.). */
export function farProps(points, kind = 'palm') {
  const b = new Builder(99), trunk = C('#8a6040'), leaf = C('#3f8a4e'), leaf2 = C('#5ea860');
  for (const p of points) {
    const s = p.s ?? 1;
    if (kind === 'palm') {
      const H = 6.5 * s; b.add(unitCyl5, mat(p.x, p.y, p.z, 0, 0, 0.15, 0.25, H, 0.25), trunk);
      b.add(new THREE.ConeGeometry(2.6 * s, 1.6 * s, 5).translate(0, -0.2, 0), mat(p.x + 0.9 * s, p.y + H, p.z), leaf);
    } else if (kind === 'tree') {
      b.add(unitIco, mat(p.x, p.y + 3 * s, p.z, 0, p.x, 0, 2.2 * s, 1.6 * s, 2.2 * s), leaf2);
    }
  }
  const m = new THREE.Mesh(b.geometry(), solidPlain()); m.name = 'far-props'; return freezeMatrix(m);
}

/** Dispose every geometry under root that is not a shared library geometry. */
export function disposeTree(root) {
  const shared = new Set(Object.values(LIB).flatMap((e) => [e.geo, e.far]).filter(Boolean));
  root.traverse((o) => { if (o.geometry && !shared.has(o.geometry)) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); });
}

/** Count triangles (instanced counted per instance) and draw calls under root. */
export function stats(root) {
  let tris = 0, calls = 0;
  root.traverse((o) => {
    if (!(o.isMesh || o.isPoints)) return; calls++;
    const g = o.geometry, n = g.index ? g.index.count : g.attributes.position.count;
    tris += o.isPoints ? 0 : (n / 3) * (o.isInstancedMesh ? o.count : 1);
  });
  return { tris: Math.round(tris), calls };
}

// ───────────────────────── small animated things ─────────────────────────
// The smoke and steam of the world outside the towns: soft puffs that rise, spread, lean with the wind and thin out, worked out in the
// vertex shader from the clock. Drawn after the sea and the wakes (renderOrder 3): smoke writes no depth, so drawn before it the sea painted
// over all of a plume below the horizon and cut it off along a straight line. It takes the haze as the land beside it does and is lit by the sky.
const PLUME_VERT = /* glsl */`
  uniform float uT, uLife, uRise, uSpread, uPx, uA, uNight, uTwSea, uTwHzNear, uTwHzFar;
  uniform vec2 uFar; varying vec3 vS;   // uFar: gone between these distances (0: never); vS: a puff's own numbers and its age, for the fine kind
  uniform vec2 uWind, uSize; uniform vec3 uCol, uFire, uAsh;   // uAsh: how far it slows as it climbs (0..1), how much of the sky's colour it takes, how dark it goes at night; uFire: a glow from below
  varying vec4 vC;
  ${SKY_GLSL}
  ${HAZE_GLSL}
  void main() {   // position: x where in its life the puff starts, y and z numbers of its own
    float f = fract(uT / uLife + position.x), wob = sin(uT * 0.5 + position.y * 40.0 + f * 6.0) * 0.12 * f;
    vec3 p = vec3((position.y - 0.5 + wob) * uSpread * (0.3 + f) + uWind.x * uRise * f * f, uRise * mix(f, 1.11 * (1.0 - exp(-2.3 * f)), uAsh.x), (position.z - 0.5 - wob) * uSpread * (0.3 + f) + uWind.y * uRise * f * f);
    vec4 wp = modelMatrix * vec4(p, 1.0), mv = viewMatrix * wp; vec3 cr = wp.xyz - cameraPosition;
    float hd = length(cr), d = max(-mv.z, 0.5), rw = mix(uSize.x, uSize.y, f) * (0.85 + 0.3 * position.y) * uPx * projectionMatrix[1][1] / d, r = clamp(rw, 1.5, 900.0);
    float hk = twAirK(uTwHzNear, uTwHzFar, hd * twHazeScale(cameraPosition.y, max(wp.y, 0.0))) * uHazeP.z;
    float foot = twFarHaze(hd, -cr.y / max(hd, 0.001), twAirK(uTwHzNear, uTwHzFar, hd * twHazeScale(cameraPosition.y, 0.0)));
    float a = uA * smoothstep(0.0, 0.12, f) * (1.0 - smoothstep(0.35, 1.0, f)) * min(rw / r, 1.0) * smoothstep(1.0, 5.0, d) * (1.0 - foot) * smoothstep(uTwSea - 0.8, uTwSea + 0.1, cameraPosition.y);
    if (uFar.y > 0.0) a *= 1.0 - smoothstep(uFar.x, uFar.y, hd);
    vS = vec3(position.yz * 17.0, f);
    vec3 c = mix(uCol, uHzCol, uAsh.y) * mix(1.0, uAsh.z, uNight) * (0.92 + 0.14 * position.z) + uFire * exp(-7.0 * f);
    vC = vec4(mix(c, twHazeCol(cr / max(hd, 0.001)), clamp(hk, 0.0, 1.0)), a);
    gl_Position = a < 0.003 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * mv; gl_PointSize = r;
  }`;
const PLUME_FRAG = /* glsl */`
  varying vec4 vC; varying vec3 vS; uniform float uFine;
  float plH(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float plN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(plH(i), plH(i + vec2(1, 0)), f.x), mix(plH(i + vec2(0, 1)), plH(i + vec2(1, 1)), f.x), f.y); }
  void main() {
    vec2 q = gl_PointCoord * 2.0 - 1.0; float k = 1.0 - dot(q, q); if (k <= 0.0) discard;
    float w = 1.0;   // (fine: spray, not smoke: each puff is a few torn veils that open and drift apart as it ages, with clear air between)
    if (uFine > 0.0) { vec2 s = q * vec2(0.75, 1.05) + vS.xy; float n = 0.62 * plN(s + vec2(0.0, vS.z * 2.4)) + 0.38 * plN(s * 2.7 + vec2(vS.z * 1.5, vS.z * 4.0)); w = 1.35 * smoothstep(0.18 + 0.14 * vS.z, 0.88, n) / max(k, 0.12); }
    gl_FragColor = vec4(vC.rgb * (1.0 - 0.07 * q.y), vC.a * k * k * k * w);
    #include <colorspace_fragment>
  }`;
const _pv = new THREE.Vector2();
function plumePx(r) { r.getDrawingBufferSize(_pv); this.material.uniforms.uPx.value = _pv.y * 0.5 / 2.9042; }   // (a size is what a point of three's own had through the game's 38 degree lens)
/** Steam or smoke plume: soft points rising and spreading. size: a number, or [at the foot, at the top]. fine: 1 for spray (torn thin veils) instead of smoke; far: [from, to], m: gone between them. Returns { obj, update(dt, t), wind(x, z), dispose() }. */
export function plume(x, y, z, o = {}) {
  const n = o.count ?? 40, rise = o.rise ?? 14, spread = o.spread ?? 5, pos = new Float32Array(n * 3), wx = o.windX ?? 0.6, wz = o.windZ ?? 0.3, sz = o.size ?? 7, s0 = sz[0] ?? sz * 0.7, s1 = sz[1] ?? sz * 1.15;
  for (let i = 0; i < n; i++) { const u = i / n, k = Math.sin(u * 91.7) * 43758.5, r1 = k - Math.floor(k); pos[i * 3] = u; pos[i * 3 + 1] = r1; pos[i * 3 + 2] = k * 7.13 - Math.floor(k * 7.13); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, rise / 2, 0), rise * (0.5 + (o.lean ?? Math.hypot(wx, wz))) + spread + s1);
  const m = new THREE.ShaderMaterial({ vertexShader: PLUME_VERT, fragmentShader: PLUME_FRAG, transparent: true, depthWrite: false, fog: false, toneMapped: false, uniforms: {
    uT: { value: 0 }, uLife: { value: o.life ?? 7 }, uRise: { value: rise }, uSpread: { value: spread }, uPx: { value: 300 }, uA: { value: o.opacity ?? 0.55 }, uNight: SHARED.night, uTwSea: SEA.u,
    uWind: { value: new THREE.Vector2(wx, wz) }, uSize: { value: new THREE.Vector2(s0, s1) }, uCol: { value: new THREE.Color(o.color ?? '#f2f2ee') }, uFire: { value: new THREE.Color(0, 0, 0) }, uAsh: { value: new THREE.Vector3(o.bow ?? 0, o.sky ?? 0.25, o.dark ?? 0.1) }, uFine: { value: o.fine ?? 0 }, uFar: { value: new THREE.Vector2(...(o.far ?? [0, 0])) },
    uHzCol: HAZE.hz, uZenCol: HAZE.zen, uGlowCol: HAZE.glow, uGlowK: HAZE.glowK, uBandK: HAZE.bandK, uSkySun: SHARED.sunDir, uIsleAir: HAZE.isle, uIsleTint: HAZE.isleTint, uHazeP: HAZE.p, uTwHzNear: HAZE.near, uTwHzFar: HAZE.far } });
  const pts = new THREE.Points(g, m); pts.position.set(x, y, z); pts.renderOrder = 3; pts.name = o.name ?? 'plume'; pts.onBeforeRender = plumePx;
  return { obj: pts, uniforms: m.uniforms, update(dt, t) { m.uniforms.uT.value = t % 36000; }, wind(a, b) { m.uniforms.uWind.value.set(a, b); }, dispose() { g.dispose(); m.dispose(); } };
}

// ───────────────────────── island scaffolding ─────────────────────────
const OPEN = new Map();   // island id -> the disposers of a build not finished yet: sailed away from half way, what it had put elsewhere (a stream's foam, a mangrove forest) goes before the next build of the same island
/**
 * Common start of an island build: group, scatter, collider arrays and the coastline (traced as a generator, so use
 * `const K = yield* beginIsland(I, shape, ctx)`). K.lines are the waterline contours, K.H the pure height function.
 */
export function* beginIsland(I, shape, ctx, o = {}) {
  yield;
  for (const d of OPEN.get(I.id) || []) try { d(); } catch (e) { console.warn(`Island ${I.id}: a half-built part was not let go (${e.message})`); }
  OPEN.delete(I.id);
  const group = freezeMatrix(new THREE.Group()); group.name = 'isle-' + I.id;
  const H = shape.height, ext = o.extent ?? I.r * 1.15, pace = makePace(ctx?.budget?.ms ? ctx.budget.ms * 0.5 : 3);
  const { lines, grid } = yield* traceContours(H, I.x - ext, I.z - ext, I.x + ext, I.z + ext, o.cell ?? 2.5, o.level ?? 0, pace);
  for (const key in LIB) if (!LIB[key].geo) { libGeo(key); if (pace.due()) { yield; pace.resume(); } }   // shared props, built once
  const K = {
    I, shape, H, ctx, group, lines, grid, sc: Object.assign(new Scatter(), { pace }), rng: ctx?.rng ?? mulberry(I.seed * 977),
    obstacles: [], boxes: [], walk: [], landmarks: [], docks: [], anchors: { tidePools: [] }, updaters: [], disposers: [],
    builder: new Builder(I.seed * 31 + 7), t0: performance.now(), pace,
  };
  OPEN.set(I.id, K.disposers);
  return K;
}

// Phase 8 (plants): other modules add props to the shared library and dress every island just before it is finished (flora.js, trails.js)
/** Add a prop to the shared library (built on first use like the others); kind: 'tree' | 'bush' | 'cover' | 'flat' | 'rock' | 'log';
 *  farD (m): with a far look-alike, instances past this distance from the focus are not drawn (lod.js lodSplit farD). */
export function addProp(key, make, matKey, cast = true, makeLod = null, kind = null, farD = Infinity) { if (!LIB[key]) libAdd(key, make, matKey, cast, makeLod, farD); if (kind) setKind(key, kind); }
const FINISH_HOOKS = [];
/** fn(K): a generator run on every island at the start of finishIsland, before the props are instanced (K as from beginIsland). */
export function onFinishIsland(fn) { if (!FINISH_HOOKS.includes(fn)) FINISH_HOOKS.push(fn); }

/** Things a farm has only a handful of (gates, troughs, woodpiles) go into the island's one props mesh: the same triangles in the
 *  same places, without a draw call and a shadow call of their own for three or four of them. */
const FEW = ['field-gate', 'field-stile', 'woodpile', 'trough', 'skep', 'barrow', 'creels', 'scarecrow'];
function* bakeFew(K) {
  if (!K.builder) return;
  const B = K.builder, m = new THREE.Matrix4(), v = new V3();
  for (const key of FEW) {
    const l = K.sc.items.get(key); if (!l) continue;
    const e = libGeo(key), p = e.geo.attributes.position, c = e.geo.attributes.color, ix = e.geo.index, n = ix ? ix.count : p.count;
    for (let o = 0; o < l.length; o += 13) {
      if (K.pace.due()) { yield; K.pace.resume(); }
      const s = l[o + 4]; _e.set(l[o + 8], l[o + 3], l[o + 9], 'YXZ'); _q.setFromEuler(_e);
      m.compose(_p.set(l[o], l[o + 1], l[o + 2]), _q, _s.set(s * l[o + 5], s * l[o + 6], s * l[o + 7]));
      for (let i = 0; i < n; i++) { const k = ix ? ix.getX(i) : i; v.fromBufferAttribute(p, k).applyMatrix4(m); B.pos.push(v.x, v.y, v.z); B.col.push(c.getX(k) * l[o + 10], c.getY(k) * l[o + 11], c.getZ(k) * l[o + 12]); B.sway.push(0); }
    }
    K.sc.items.delete(key);
  }
}
/** What a walker meets of the driftwood: a log lying over 0.2 m proud is a row of small posts along its trunk (player.js slides a walker round a
 *  post, and a log is stepped round from either end). Not where it reaches over a path or lies at a landing. Runs last, on the logs that stayed. */
export const LOG = { over: 0.2, r: 0.17, step: 0.42, way: 1.25, landing: 3 };
export function logPosts(K) {
  const l = K.sc.items.get('driftwood'), out = []; if (!l) return out;
  const v = new V3(), near = (T, x, z) => { if (x < T.x0 - 2 || x > T.x1 + 2 || z < T.z0 - 2 || z > T.z1 + 2) return false; for (let i = 1; i < T.pts.length; i++) { const [ax, az] = T.pts[i - 1], bx = T.pts[i][0] - ax, bz = T.pts[i][1] - az, t = clamp(((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz || 1), 0, 1); if (Math.hypot(x - ax - bx * t, z - az - bz * t) < LOG.way) return true; } return false; };
  for (let o = 0; o < l.length; o += 13) {
    const s = l[o + 4] * l[o + 5]; _e.set(l[o + 8], l[o + 3], l[o + 9], 'YXZ'); _q.setFromEuler(_e);
    const n = Math.max(2, Math.round(3 * s / LOG.step));
    for (let i = 0; i <= n; i++) {
      const u = -1.7 + 3 * i / n; v.set(u, 0.17 + 0.18 - 0.05 * Math.max(0, u), 0.04).multiplyScalar(s).applyQuaternion(_q); const x = l[o] + v.x, z = l[o + 2] + v.z;
      if (l[o + 1] + v.y - (K.H(x, z) ?? 0) < LOG.over || K.ways?.some((T) => near(T, x, z)) || K.docks.some((d) => Math.hypot(d.x - x, d.z - z) < LOG.landing)) continue;
      out.push({ x, z, r: LOG.r * s, log: true });
    }
  }
  return out;
}
/** The boulders the camera may not go into (boom-cover.js): the instanced ones too big to look over, and those an island built itself (K.stones). */
function* stonesOf(K) {
  const out = K.stones ? [...K.stones] : [];
  for (const [key, l] of K.sc.items) {
    if (KIND_OF[key] !== 'rock') continue; const g = libGeo(key).geo; if (!g.boundingBox) g.computeBoundingBox(); const b = g.boundingBox, cy = (b.min.y + b.max.y) / 2, rx = (b.max.x - b.min.x) / 2, ry = (b.max.y - b.min.y) / 2, rz = (b.max.z - b.min.z) / 2;
    for (let i = 0; i < l.length; i += 13) { if (i % 208 === 0 && K.pace.due()) { yield; K.pace.resume(); } const s = l[i + 4], hx = rx * s * l[i + 5] * 0.94, hy = ry * s * l[i + 6], hz = rz * s * l[i + 7] * 0.94; if (Math.min(hx, hz) > 0.6 && l[i + 1] + cy * s * l[i + 6] + hy > (K.H(l[i], l[i + 2]) ?? 0) + 0.8) out.push([l[i], l[i + 1] + cy * s * l[i + 6], l[i + 2], l[i + 3], hx, hy, hz, 2.4]); }
  }
  return out;
}
/** Finish: instanced props and merged unique geometry go into the group; returns the contract result. */
export function* finishIsland(K, far) {
  for (const f of FINISH_HOOKS) { try { yield* f(K); } catch (e) { console.warn(`Island ${K.I.id}: a finishing hook failed (${e.message})`); } }
  K.obstacles.push(...logPosts(K));
  const stones = yield* stonesOf(K); let unboom = null, gone = false; K.disposers.push(() => { gone = true; if (unboom) unboom(); });   // (dropped half built too)
  yield* bakeFew(K);
  yield* K.sc.finishG(K.group, null, K.pace);
  if (K.pace.due()) { yield; K.pace.resume(); }
  if (K.builder.tris) { const m = new THREE.Mesh(yield* K.builder.geometrySteps(), solidPlain()); m.castShadow = m.receiveShadow = true; m.name = 'isle-props'; K.group.add(freezeMatrix(m)); if (K.pace.due()) { yield; K.pace.resume(); } }
  if (K.swayBuilder && K.swayBuilder.tris) { const m = new THREE.Mesh(yield* K.swayBuilder.geometrySteps(true), mats().sway); m.castShadow = m.receiveShadow = true; m.name = 'isle-sway'; K.group.add(freezeMatrix(m)); }
  for (const b of [K.builder, K.swayBuilder]) if (b) { b.pos = []; b.col = []; b.sway = []; b.lf = []; b.nrm = []; }   // in the meshes now: the island's hooks keep K for as long as it stands (about 7 MB at Gullhaven's)
  { const meshes = []; K.group.traverse((o) => { if (o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh && /^isle-(props|land)$|-boards$/.test(o.name)) meshes.push(o); });   // the camera's sheds, arches and boulders (boom-cover.js)
    const f = yield* boomSolids({ meshes, H: K.H, stones, pace: K.pace }); if (gone) f(); else unboom = f; }
  const group = K.group, ups = K.updaters, shs = K.sc.shadowSets;
  if (shs.length) ups.push((dt, t, focus) => { if (focus) for (let i = 0; i < shs.length; i++) shs[i].update(focus, SHARED.sunDir.value); });
  const cover = K.sc.cover; let coverOff = false;
  if (cover.length) ups.push(() => { const uw = SHARED.uw.value.x > 0.5; if (uw !== coverOff) { coverOff = uw; for (let i = 0; i < cover.length; i++) { const sp = cover[i].userData.lodSplit; if (sp) sp.hide(uw); else cover[i].visible = !uw; } } });
  const lods = K.sc.lodSets;
  if (lods.length) {   // a few sets a frame, so walking about never copies and sends them all at once
    const at = new V3(), PACK = 5; let next = 0;
    ups.push((dt, t, focus) => { if (!focus) return; at.copy(focus); const L = lods.length; let left = PACK; for (let j = 0, s0 = next; j < L; j++) { const i = (s0 + j) % L; if (lods[i].update(focus, left > 0) && --left === 0) next = (i + 1) % L; } });
    K.disposers.push(SKYLINE.watch(() => { if (!SKYLINE.ok) for (let i = 0; i < lods.length; i++) lods[i].reveal(at); }));
  }
  if (OPEN.get(K.I.id) === K.disposers) OPEN.delete(K.I.id);
  const res = {
    group, far, obstacles: K.obstacles, boxes: K.boxes, walk: K.walk, landmarks: K.landmarks, docks: K.docks, anchors: K.anchors,
    stats: { near: stats(group), far: far ? stats(far) : null, buildMs: Math.round(performance.now() - K.t0) },
    update(dt, t, focus) { for (let i = 0; i < ups.length; i++) ups[i](dt, t, focus); },
    dispose() {
      for (const d of K.disposers) d();
      disposeTree(group); if (far) disposeTree(far);
      group.removeFromParent(); if (far) far.removeFromParent();
    },
  };
  return res;
}
