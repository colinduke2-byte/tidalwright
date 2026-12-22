// Tidewright corals (Phase 4, agent P): a coral kit of 27 Caribbean reef organisms and a reef generator with eight reef types.
//
//   createCoralReefs({ scene, world, camera, spots?, budgetMs?, home? }) -> corals
//     corals.update(dt, t, focus, diver?)   stream reef spots near the focus (a few ms per frame), LOD, animation hooks
//     corals.collide(p, r)                  push a diver (Vector3-like) out of reef rock and large corals; true on contact
//     corals.solidAt(x, y, z)               true inside reef rock or a large coral (for the camera)
//     corals.solidTop(x, z, h)              height of loaded reef rock at (x, z) or h (to fold into a ground query)
//     corals.anemones(x?, z?, r?)           anemone spots { x, y, z, r, site } (host anemones for clownfish; N and C)
//     corals.sites()                        every reef spot with its type, recipe and state
//     corals.onLoad(fn) / onUnload(fn)      fn(site): site = { id, type, x, z, y, r, anchors, features, group }
//     corals.dressSite(site, parent, seed?) extra coral on another module's reef site (reef.js sites): -> { dispose() }
//     corals.measure(), corals.stats, corals.dispose()
//   encrustWall({ points, seed?, density?, parent }) -> { object, count, dispose() }   coral on a vertical rock face (L)
//   createCoralPatch({ items, parent, lod? }) -> { object, count, dispose() }          place kit corals by hand (J)
//   CORAL_KINDS, REEF_TYPES, REEF_SPOTS, reefRecipe(type, seed)                       data
//
// Every coral kind is drawn instanced (one pair of InstancedMeshes per kind variant, shared by every loaded reef, near
// = full detail, mid = cheap version, far = not drawn); every reef also has one merged mesh of flat colour patches that
// reads from the boat through clear water. Corals are animated in the vertex shader (fans and soft corals sway with
// the swell, anemone tentacles writhe) and their polyps open at night and fluoresce in the dive light's beam.
// Conventions: y up, sea level y = 0, metres. No allocation per frame.
import * as THREE from 'three';
import { frameBudget } from './lod.js';
import { makeToonMaterial, SHARED } from './shared.js';
import { partOf } from './oneworld.js';
import { REGION as CUR_REGION, onRegionChange } from './region.js';   // Phase 12 task 2.1: a region's reef zones (section 11)
// Performance (package F): a thing that is built once and never moves keeps the matrix composed here, and three stops composing it
// every frame. Every one is marked; tests/perf/static-matrix.mjs recomposes each marked object on a tour and checks it still matches.
function freezeMatrix(o) { o.updateMatrix(); o.matrixAutoUpdate = false; o.userData.staticMatrix = true; return o; }

// Real sizes for the coral kit (Phase 9, wave 2): the tallest and widest a colony grows on these reefs, in metres.
// Every kind's scale is capped so its real shape (stretch included) stays inside these; KIT_BIG is for the one-off
// signature colonies (a grand brain, a giant star buttress). Checked by tests/coral/kit-node.mjs.
export const KIT_SIZE = {   // kind: [tallest, widest]
  brain: [1.2, 2.4], staghorn: [1.5, 2.5], elkhorn: [1.6, 3.5], plate: [1.0, 2.0], pillar: [2.8, 1.5], finger: [0.7, 1.0],
  lettuce: [0.8, 1.2], star: [1.6, 3.0], fire: [0.8, 1.0], fan: [1.5, 1.8], whip: [2.0, 1.2], anemone: [0.5, 0.6],
  carpet: [0.1, 0.3], zoanthid: [0.15, 2.0], barrel: [1.8, 1.8], tube: [1.5, 1.0], vase: [0.5, 0.5], rope: [1.0, 2.0],
  encrust: [0.15, 2.0], coralline: [0.15, 2.0], grass: [0.8, 0.8], pen: [0.5, 0.3], black: [2.0, 1.5], cup: [0.25, 1.0],
  bleached: [1.5, 3.0], dead: [1.0, 2.0], rubble: [0.2, 2.4],
};
export const KIT_BIG = { brain: [1.8, 3.6], star: [3.0, 6.0] };
// Which kinds lead each reef type (a site's three dominants come from its own list) and which signature feature
// each type can carry. Missing kinds are only ever ones outside the type's list.
export const HABITAT_DOMINANT = {
  fringing: ['elkhorn', 'star', 'brain', 'fire', 'staghorn'],
  barrier: ['elkhorn', 'fire', 'star', 'brain', 'fan'],
  patch: ['star', 'brain', 'finger', 'staghorn', 'fan', 'whip'],
  pinnacle: ['fan', 'whip', 'barrel', 'plate', 'black', 'tube', 'rope'],
  lagoon: ['staghorn', 'finger', 'star', 'brain', 'lettuce'],
  mesophotic: ['plate', 'black', 'barrel', 'fan', 'vase'],
  spurgroove: ['star', 'brain', 'elkhorn', 'fan', 'whip', 'staghorn'],
  cave: ['cup', 'rope', 'encrust', 'tube', 'vase', 'star'],
};
export const HABITAT_SIGNATURE = {
  fringing: ['elkhornStand', 'staghornMaze', 'grandBrain', 'pillarField'],
  barrier: ['elkhornStand', 'fanGate', 'grandBrain'],
  patch: ['grandBrain', 'giantStar', 'pillarField', 'staghornMaze'],
  pinnacle: ['fanGate', 'barrelGrove', 'gardenOfWhips'],
  lagoon: ['staghornMaze', 'pillarField', 'grandBrain'],
  mesophotic: ['barrelGrove', 'fanGate', 'gardenOfWhips'],
  spurgroove: ['gardenOfWhips', 'fanGate', 'giantStar', 'elkhornStand'],
  cave: ['barrelGrove', 'fanGate', 'giantStar'],
};

const V3 = THREE.Vector3, TAU = Math.PI * 2;
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// Fringing reef outline (Phase 9, workstream D): the home fringe ends raggedly along the shore and its fore reef
// shortens toward the ends, instead of stopping in a rectangle. u is along the shore (|u| up to L = 52), s seaward.
export const FRINGE = {
  endK: [0.62, 0.38],   // the reef ends at |u| = L * (endK[0] + endK[1] * noise 0..1), different at each distance out
  outS: 62,             // the fore reef reaches this far seaward in the middle...
  outTaper: 22,         // ...this much less toward the ends...
  outWob: 6,            // ...give or take this much, along the shore
  grassK: 0.85,         // lagoon turtle grass stops a little short of the reef's ends (its u is scaled by this)
};
const mix = (a, b, t) => a + (b - a) * t;
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const C = (h) => new THREE.Color(h);
function mulberry(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const PERM = (() => { const r = mulberry(9157), p = [...Array(256).keys()]; for (let i = 255; i > 0; i--) { const j = (r() * (i + 1)) | 0; [p[i], p[j]] = [p[j], p[i]]; } return Uint8Array.from([...p, ...p]); })();
const GX = [1, -1, 1, -1, 0.7071, -0.7071, 0.7071, -0.7071], GY = [1, 1, -1, -1, 0.7071, 0.7071, -0.7071, -0.7071];
const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
/** 2D gradient noise, about -1..1. */
function N(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, X = xi & 255, Y = yi & 255, u = fade(xf), v = fade(yf);
  const a = PERM[PERM[X] + Y] & 7, b = PERM[PERM[X] + Y + 1] & 7, c = PERM[PERM[X + 1] + Y] & 7, d = PERM[PERM[X + 1] + Y + 1] & 7;
  const n00 = GX[a] * xf + GY[a] * yf, n10 = GX[c] * (xf - 1) + GY[c] * yf, n01 = GX[b] * xf + GY[b] * (yf - 1), n11 = GX[d] * (xf - 1) + GY[d] * (yf - 1);
  const x0 = n00 + u * (n10 - n00); return (x0 + v * (n01 + u * (n11 - n01) - x0)) * 1.35;
}

// =====================================================================================================
// 1. Geometry: flat-shaded triangles with a shade colour and a per-vertex tag aC = (tint, sway, glow, writhe)
//    tint  : how much the instance colour applies (1 = all, 0 = the vertex colour as is)
//    sway  : how far the swell moves this vertex (m at full swell)
//    glow  : polyp mask: swells a little and fluoresces at night and in the dive light
//    writhe: anemone tentacle weight
// =====================================================================================================
const _v = new V3(), _gc = new THREE.Color();
const gray = (v) => _gc.setRGB(v, v, v);
class GB {
  constructor(seed = 1) { this.p = []; this.c = []; this.a = []; this.rng = mulberry(seed); }
  add(geo, m, color, o = {}) {
    const g = geo.index ? geo.toNonIndexed() : geo, P = g.attributes.position, n = P.count / 3;
    const t = this._t || (this._t = new Float32Array(30));
    for (let f = 0; f < n; f++) {
      const j = o.jitter ? 1 + (this.rng() - 0.5) * o.jitter : 1;
      for (let k = 0; k < 3; k++) {
        _v.fromBufferAttribute(P, f * 3 + k); if (m) _v.applyMatrix4(m);
        const c = typeof color === 'function' ? color(_v) : color, q = k * 10;
        t[q] = _v.x; t[q + 1] = _v.y; t[q + 2] = _v.z; t[q + 3] = c.r * j; t[q + 4] = c.g * j; t[q + 5] = c.b * j;
        t[q + 6] = typeof o.tint === 'function' ? o.tint(_v) : (o.tint ?? 1);
        t[q + 7] = typeof o.sway === 'function' ? o.sway(_v) : (o.sway ?? 0);
        t[q + 8] = typeof o.glow === 'function' ? o.glow(_v) : (o.glow ?? 0);
        t[q + 9] = typeof o.writhe === 'function' ? o.writhe(_v) : (o.writhe ?? 0);
      }
      this._push(t, 0); this._push(t, 1); this._push(t, 2);
      if (o.double) { this._push(t, 0); this._push(t, 2); this._push(t, 1); }
    }
    if (g !== geo) g.dispose();
    geo.dispose();
    return this;
  }
  _push(t, k) { const q = k * 10; this.p.push(t[q], t[q + 1], t[q + 2]); this.c.push(t[q + 3], t[q + 4], t[q + 5]); this.a.push(t[q + 6], t[q + 7], t[q + 8], t[q + 9]); }
  /** a triangle from a vertex grid gv (x, y, z, r, g, b per vertex) */
  tri(gv, a, b, c, k = 1) { for (const o of [a, b, c]) { this.p.push(gv[o], gv[o + 1], gv[o + 2]); this.c.push(gv[o + 3] * k, gv[o + 4] * k, gv[o + 5] * k); this.a.push(1, 0, 0, 0); } }
  get tris() { return this.p.length / 9; }
  geometry(extras = true) {
    const g = new THREE.BufferGeometry(), P = new Float32Array(this.p), Nn = new Float32Array(P.length);
    for (let i = 0; i < P.length; i += 9) {
      const ux = P[i + 3] - P[i], uy = P[i + 4] - P[i + 1], uz = P[i + 5] - P[i + 2], vx = P[i + 6] - P[i], vy = P[i + 7] - P[i + 1], vz = P[i + 8] - P[i + 2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      Nn[i] = Nn[i + 3] = Nn[i + 6] = nx; Nn[i + 1] = Nn[i + 4] = Nn[i + 7] = ny; Nn[i + 2] = Nn[i + 5] = Nn[i + 8] = nz;
    }
    g.setAttribute('position', new THREE.BufferAttribute(P, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(Nn, 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.c), 3));
    if (extras) g.setAttribute('aC', new THREE.BufferAttribute(new Float32Array(this.a), 4));
    g.computeBoundingSphere(); return g;
  }
}
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new V3(), _s = new V3();
function mat(x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) { _e.set(rx, ry, rz, 'YXZ'); _q.setFromEuler(_e); return _m.compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz)); }
// LQ: while true the shape builders make their cheap far version (same seed, same silhouette)
let LQ = false;
const lq = (hi, lo) => (LQ ? lo : hi);
function tubeGeo(pts, radii, sides = 5, cap = true, flat = 1) {
  if (LQ) sides = Math.max(3, Math.min(sides, flat < 0.6 ? 4 : 3));
  const pos = [], idx = [], n = pts.length, T = new V3(), N1 = new V3(), B1 = new V3(), up = new V3(0, 1, 0), alt = new V3(1, 0, 0);
  for (let i = 0; i < n; i++) {
    T.subVectors(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)]).normalize();
    N1.crossVectors(Math.abs(T.y) > 0.95 ? alt : up, T).normalize(); B1.crossVectors(T, N1);
    for (let k = 0; k < sides; k++) { const a = (k / sides) * TAU, c = Math.cos(a) * radii[i], s = Math.sin(a) * radii[i] * flat; pos.push(pts[i].x + N1.x * c + B1.x * s, pts[i].y + N1.y * c + B1.y * s, pts[i].z + N1.z * c + B1.z * s); }
  }
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < sides; k++) { const a = i * sides + k, b = i * sides + (k + 1) % sides, c = a + sides, d = b + sides; idx.push(a, b, c, b, d, c); }
  if (cap) {
    const e = pts[n - 1], ap = pos.length / 3; T.subVectors(e, pts[n - 2]).normalize();
    pos.push(e.x + T.x * radii[n - 1] * 0.7, e.y + T.y * radii[n - 1] * 0.7, e.z + T.z * radii[n - 1] * 0.7);
    for (let k = 0; k < sides; k++) idx.push((n - 1) * sides + k, (n - 1) * sides + (k + 1) % sides, ap);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); return g;
}
function ribbonGeo(c, side, hw, fold = 0.2) {
  const pos = [], idx = [];
  for (let i = 0; i < c.length; i++) {
    const w = hw[i], sv = side[i] || side[0];
    pos.push(c[i].x - sv.x * w, c[i].y - sv.y * w, c[i].z - sv.z * w, c[i].x, c[i].y + fold * w, c[i].z, c[i].x + sv.x * w, c[i].y + sv.y * w, c[i].z + sv.z * w);
    if (i) { const a = (i - 1) * 3, b = i * 3; idx.push(a, a + 1, b, a + 1, b + 1, b, a + 1, a + 2, b + 1, a + 2, b + 2, b + 1); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); return g;
}
function blobGeo(detail, rough, seed, flatBottom) {
  const g = new THREE.IcosahedronGeometry(1, LQ ? 0 : detail), p = g.attributes.position, v = new V3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    const k = 1 + rough * N(v.x * 1.9 + seed, v.y * 1.7 + v.z * 2.3 + seed * 0.7) + rough * 0.4 * N(v.x * 4.1 + v.z * 3.7, v.y * 4.3 + seed);
    v.multiplyScalar(k); if (flatBottom !== undefined && v.y < flatBottom) v.y = flatBottom;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}
/** polar disc / cap: rings x segs, radius rad(a), height hgt(t, a) with t = 0 at the centre */
function discGeo(rings, segs, rad, hgt) {
  if (LQ) { rings = Math.max(1, rings - 1); segs = Math.max(6, segs >> 1); }
  const pos = [], P = (t, j) => { const a = (j % segs) / segs * TAU, r = rad(a) * t; return [Math.sin(a) * r, hgt(t, a), Math.cos(a) * r]; };
  for (let i = 0; i < rings; i++) for (let j = 0; j < segs; j++) {
    const t0 = i / rings, t1 = (i + 1) / rings, a = P(t0, j), b = P(t1, j), c = P(t1, j + 1), d = P(t0, j + 1);
    if (i === 0) pos.push(...a, ...b, ...c); else pos.push(...a, ...b, ...c, ...a, ...c, ...d);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); return g;
}
/** a curved sheet: grid u (0..1 along) x v (0..1 up), point(u, v) -> [x, y, z] */
function sheetGeo(nu, nv, point) {
  if (LQ) { nu = Math.max(2, nu >> 1); nv = Math.max(1, nv >> 1); }
  const pos = [];
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const a = point(i / nu, j / nv), b = point((i + 1) / nu, j / nv), c = point((i + 1) / nu, (j + 1) / nv), d = point(i / nu, (j + 1) / nv);
    pos.push(...a, ...b, ...c, ...a, ...c, ...d);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); return g;
}
const ico0 = () => new THREE.IcosahedronGeometry(1, 0), ico1 = () => new THREE.IcosahedronGeometry(1, LQ ? 0 : 1), octa = () => new THREE.OctahedronGeometry(1, 0);

// ---------- shapes: about 1 m tall at scale 1, base at y = 0 ----------
function brain(seed, freq, sx = 1, flat = 0.62) {
  const b = new GB(seed), g = new THREE.IcosahedronGeometry(1, lq(3, 1)), p = g.attributes.position, v = new V3();
  const gr = (x, z) => Math.sin(freq * N(x * 1.3 + seed, z * 1.3 - seed));
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).normalize(); v.multiplyScalar(1 + 0.07 * gr(v.x * sx, v.z)); v.y = Math.max(v.y * flat, -0.1); v.x *= sx; p.setXYZ(i, v.x, v.y, v.z); }
  b.add(g, null, (q) => gray(0.72 + 0.4 * gr(q.x / sx, q.z) + 0.14 * q.y), { jitter: 0.04, glow: (q) => (gr(q.x / sx, q.z) < -0.3 ? 0.9 : 0.15) });
  return b;
}
function staghorn(seed, { trunks = 4, depth = 3, len = 0.42, rad = 0.075, spread = 0.9, up = 0.4, H = 1.4 } = {}) {
  const b = new GB(seed), r = b.rng;
  const grow = (p, dir, l, rd, d) => {
    const e = p.clone().addScaledVector(dir, l);
    b.add(tubeGeo([p, e], [rd, rd * 0.82], d >= 2 ? 4 : 3, d === 0), null, (v) => gray(0.6 + 0.6 * clamp01(v.y / H)), { jitter: 0.08, glow: (v) => 0.25 + 0.6 * clamp01(v.y / H) });
    if (d === 0) return;
    for (let i = 0, n = 2 + (r() < 0.3 ? 1 : 0); i < n; i++) {
      const nd = new V3(dir.x + (r() - 0.5) * spread * 2, dir.y + (r() - 0.25) * 0.5 + up * 0.4, dir.z + (r() - 0.5) * spread * 2).normalize();
      if (nd.y < 0.15) { nd.y = 0.15; nd.normalize(); }
      grow(e, nd, l * (0.76 + r() * 0.22), rd * 0.78, d - 1);
    }
  };
  if (LQ) { depth = Math.max(1, depth - 1); len *= 1.25; rad *= 1.25; }
  for (let i = 0; i < trunks; i++) {
    const a = i / trunks * TAU + r() * 0.8, o = 0.05 + r() * 0.22, lean = 0.25 + r() * spread * 0.6;
    grow(new V3(Math.sin(a) * o, -0.05, Math.cos(a) * o), new V3(Math.sin(a) * lean, 1, Math.cos(a) * lean).normalize(), len * (0.8 + r() * 0.4), rad, depth);
  }
  return b;
}
function elkhorn(seed, arms = 5) {
  const b = new GB(seed), r = b.rng, col = (v) => gray(0.62 + 0.5 * clamp01(v.y / 1.1)), o = { jitter: 0.06, glow: 0.3 };
  b.add(tubeGeo([new V3(0, -0.1, 0), new V3(0.02, 0.2, 0), new V3(0, 0.38, 0)], [0.24, 0.2, 0.17], 6, false), null, col, o);
  for (let i = 0; i < arms; i++) {
    const a = i / arms * TAU + (r() - 0.5) * 0.7, el = 0.25 + r() * 0.45, L = 0.8 + r() * 0.5, dx = Math.sin(a), dz = Math.cos(a);
    const p0 = new V3(dx * 0.06, 0.34, dz * 0.06), p1 = p0.clone().add(new V3(dx * L * 0.5, L * 0.5 * Math.tan(el) * 0.6, dz * L * 0.5)), p2 = p1.clone().add(new V3(dx * L * 0.5, L * 0.5 * Math.tan(el), dz * L * 0.5));
    b.add(tubeGeo([p0, p1, p2], [0.15, 0.16, 0.15], 6, false, 0.32), null, col, o);
    for (let k = 0, nk = 2 + ((r() * 2) | 0); k < nk; k++) {
      const a2 = a + (k - (nk - 1) / 2) * (0.5 + r() * 0.3), l2 = 0.3 + r() * 0.3, p3 = p2.clone().add(new V3(Math.sin(a2) * l2, l2 * (0.3 + r() * 0.5), Math.cos(a2) * l2));
      b.add(tubeGeo([p2, p3], [0.13, 0.07], 5, true, 0.35), null, col, o);
    }
  }
  return b;
}
function plateDisc(b, y, rr, ox, oz, seed, tilt = 0, ry = 0, thick = 0.1, cup = 0.08) {
  const g = new THREE.CylinderGeometry(rr, rr * 0.8, thick, lq(20, 8), 1), p = g.attributes.position, v = new V3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); const a = Math.atan2(v.z, v.x), k = 1 + 0.07 * Math.sin(a * 3 + seed) + 0.06 * Math.sin(a * 7 + seed * 2) + 0.04 * Math.sin(a * 13 + seed);
    v.x *= k; v.z *= k; const d = Math.hypot(v.x, v.z) / rr; v.y += cup * rr * d * d + 0.04 * Math.sin(a * 4 + seed) * d; p.setXYZ(i, v.x, v.y, v.z);
  }
  b.add(g, mat(ox, y, oz, tilt, ry, 0), (q) => { const d = Math.hypot(q.x - ox, q.z - oz) / rr; return gray((0.62 + 0.42 * d * d + 0.1 * Math.sin(Math.atan2(q.z - oz, q.x - ox) * 20)) * (q.y > y + 0.02 ? 1 : 0.55)); }, { jitter: 0.16, glow: (q) => (q.y > y ? 0.5 : 0.1) });
}
function plateCoral(seed, whorl) {   // foliose / mesophotic plates: thin tiers in a spiral (whorl) or a wide shingled shelf
  const b = new GB(seed), r = b.rng;
  if (whorl) {
    for (let i = 0; i < 9; i++) { const a = i * 2.4 + r() * 0.3, d = 0.18 + i * 0.05; plateDisc(b, 0.12 + i * 0.07, 0.34 + r() * 0.16 + i * 0.03, Math.sin(a) * d, Math.cos(a) * d, seed + i, -(0.35 + r() * 0.3), a, 0.05, 0.25); }
  } else {
    for (let i = 0; i < 5; i++) { const a = (i - 2) * 0.55 + (r() - 0.5) * 0.2, d = 0.3 + r() * 0.25; plateDisc(b, 0.18 + r() * 0.25, 0.6 + r() * 0.3, Math.sin(a) * d, Math.cos(a) * d, seed + i * 3, -(0.12 + r() * 0.15), a, 0.05, 0.05); }
  }
  return b;
}
function pillar(seed, n = 7) {
  const b = new GB(seed), r = b.rng;
  for (let i = 0; i < n; i++) {
    const a = r() * TAU, d = r() * 0.38, h = 0.6 + r() * 1.1, rad = 0.11 + r() * 0.07, lx = (r() - 0.5) * 0.15, lz = (r() - 0.5) * 0.15, x = Math.sin(a) * d, z = Math.cos(a) * d;
    b.add(tubeGeo([new V3(x, -0.05, z), new V3(x + lx * 0.5, h * 0.5, z + lz * 0.5), new V3(x + lx, h, z + lz)], [rad * 1.1, rad, rad * 0.95], 6, true), null, (v) => gray(0.72 + 0.35 * clamp01(v.y / 1.7)), { jitter: 0.22, glow: 1 });
  }
  return b;
}
function finger(seed) {
  const b = new GB(seed), r = b.rng;
  for (let i = 0; i < 9; i++) {
    const a = r() * TAU, d = 0.05 + r() * 0.5, h = 0.4 + r() * 0.8, bx = Math.sin(a) * d, bz = Math.cos(a) * d, lean = (r() - 0.5) * 0.4;
    b.add(tubeGeo([new V3(bx, -0.05, bz), new V3(bx + lean * 0.5, h * 0.5, bz), new V3(bx + lean, h, bz + lean * 0.3)], [0.13, 0.12, 0.1], 5, true), null, (v) => gray(0.8 + Math.min(0.5, v.y * 0.5)), { jitter: 0.12, glow: 0.6 });
  }
  return b;
}
function lettuce(seed, n = 7) {   // ruffled upright sheets
  const b = new GB(seed), r = b.rng;
  for (let i = 0; i < n; i++) {
    const a = r() * TAU, d = r() * 0.3, yaw = r() * TAU, w = 0.35 + r() * 0.25, h = 0.35 + r() * 0.35, ph = r() * 9, x0 = Math.sin(a) * d, z0 = Math.cos(a) * d, cy = Math.cos(yaw), sy = Math.sin(yaw);
    const pt = (u, v) => { const s = (u - 0.5) * w, bend = 0.18 * Math.sin(u * 3 + ph) * v + 0.06 * Math.sin(u * 22 + ph) * v * v, yy = v * h * (1 - 0.3 * (2 * u - 1) ** 2); return [x0 + s * cy + bend * sy, yy - 0.03, z0 - s * sy + bend * cy]; };
    b.add(sheetGeo(7, 3, pt), null, (q) => gray(0.6 + 0.6 * clamp01(q.y / 0.6)), { double: true, jitter: 0.1, glow: (q) => 0.2 + 0.8 * clamp01(q.y / 0.6) });
  }
  return b;
}
function starBoulder(seed, lobes, tall = 0.7) {   // star / boulder coral: massive lobes speckled with star-shaped polyps
  const b = new GB(seed), r = b.rng;
  const spot = (q) => { const f = Math.sin(q.x * 31 + seed) * Math.sin(q.y * 29) * Math.sin(q.z * 33 - seed); return f > 0.35; };
  for (let i = 0; i < lobes; i++) {
    const a = r() * TAU, d = i ? 0.3 + r() * 0.35 : 0, s = i ? 0.38 + r() * 0.3 : 0.6;
    b.add(blobGeo(i ? lq(1, 0) : lq(2, 1), 0.14, seed + i * 3.1, -0.35), mat(Math.sin(a) * d, s * 0.2, Math.cos(a) * d, 0, r() * 6, 0, s, s * tall * (0.9 + r() * 0.4), s), (q) => gray((spot(q) ? 1.15 : 0.72) + 0.25 * clamp01(q.y)), { jitter: 0.1, glow: (q) => (spot(q) ? 1 : 0.15) });
  }
  return b;
}
function fireCoral(seed) {   // upright blades, pale tips
  const b = new GB(seed), r = b.rng;
  for (let i = 0, nb = lq(6, 4); i < nb; i++) {
    const yaw = r() * TAU, ox = (r() - 0.5) * 0.5, oz = (r() - 0.5) * 0.5, h = 0.4 + r() * 0.5, w = 0.15 + r() * 0.15, c = [], sd = [], hw = [];
    for (let j = 0, ns = lq(3, 1); j <= ns; j++) { const s = j / ns; c.push(new V3(ox, -0.05 + s * h, oz)); sd.push(new V3(Math.cos(yaw), 0, -Math.sin(yaw))); hw.push(w * (1 - 0.25 * s) + 0.03 * Math.sin(j * 2.3 + i)); }
    b.add(ribbonGeo(c, sd, hw, 0), null, (v) => gray(0.75 + 0.6 * clamp01((v.y - 0.25) / 0.6)), { double: true, jitter: 0.1, tint: (v) => 1 - 0.7 * clamp01((v.y - 0.55) / 0.35), glow: 0.4 });
  }
  return b;
}
function seaFan(seed, span, tallK, two) {
  const b = new GB(seed), R = lq(5, 3), A = lq(12, 6);
  const one = (ry, sc) => {
    const P = (i, j) => { const a = (j / A - 0.5) * span, rr = i / R; return new V3(Math.sin(a) * rr * 1.1, 0.28 + Math.cos(a) * rr * tallK, 0.08 * Math.sin(rr * 7 + a * 3 + seed)); };
    const pts = [];
    for (let i = 1; i <= R; i++) for (let j = 0; j < A; j++) {
      if (i === 1) { pts.push(new V3(0, 0.28, 0), P(i, j), P(i, j + 1)); continue; }
      const a = P(i - 1, j), c = P(i, j), d = P(i, j + 1), e = P(i - 1, j + 1); pts.push(a, c, d, a, d, e);
    }
    const lat = (v) => { const a = Math.atan2(v.x, v.y - 0.28), rr = Math.hypot(v.x, v.y - 0.28); return gray(0.42 + 0.8 * Math.max(Math.pow(Math.abs(Math.sin(a * 13)), 0.5), Math.pow(Math.abs(Math.sin(rr * 19)), 3))); };
    const m = new THREE.Matrix4().makeRotationY(ry).multiply(new THREE.Matrix4().makeScale(sc, sc, sc));
    b.add(new THREE.BufferGeometry().setFromPoints(pts), m, lat, { double: true, sway: (v) => 0.06 * Math.max(0, v.y - 0.3), glow: 0.35 });
  };
  one(0, 1); if (two) one(0.7, 0.75);
  b.add(tubeGeo([new V3(0, -0.1, 0), new V3(0, 0.32, 0)], [0.07, 0.05], 4, false), null, gray(0.6));
  return b;
}
function seaWhips(seed, n, candelabra) {
  const b = new GB(seed), r = b.rng, col = (v) => gray(0.75 + 0.3 * clamp01(v.y / 2));
  const rod = (p0, dir, len, rad) => {
    const pts = [], rads = [], bend = (r() - 0.5) * 0.4;
    for (let i = 0, ns = lq(4, 2); i <= ns; i++) { const t = i / ns; pts.push(new V3(p0.x + dir.x * len * t + bend * t * t, p0.y + dir.y * len * t, p0.z + dir.z * len * t + bend * 0.5 * t * t)); rads.push(rad * (1 - 0.6 * t)); }
    b.add(tubeGeo(pts, rads, 3, true), null, col, { sway: (v) => 0.18 * Math.pow(clamp01(v.y / 2.2), 2), glow: 0.5 });
  };
  if (!candelabra) for (let i = 0; i < n; i++) { const a = r() * TAU, d = r() * 0.15; rod(new V3(Math.sin(a) * d, -0.05, Math.cos(a) * d), new V3(Math.sin(a) * 0.15, 1, Math.cos(a) * 0.15).normalize(), 1.1 + r() * 1.1, 0.035); }
  else {
    rod(new V3(0, -0.05, 0), new V3(0, 1, 0), 0.45, 0.06);
    for (let i = 0; i < n; i++) { const a = i / n * TAU + r() * 0.5; rod(new V3(Math.sin(a) * 0.04, 0.35, Math.cos(a) * 0.04), new V3(Math.sin(a) * 0.35, 1, Math.cos(a) * 0.35).normalize(), 0.7 + r() * 0.8, 0.04); }
  }
  return b;
}
function anemone(seed) {   // a host anemone: column and three rings of writhing tentacles with bulb tips
  const b = new GB(seed), r = b.rng;
  b.add(new THREE.CylinderGeometry(0.2, 0.27, 0.3, lq(8, 5)).translate(0, 0.1, 0), null, gray(0.5), { tint: 0.6 });
  for (const [n, rad, h] of LQ ? [[5, 0.07, 0.55], [8, 0.17, 0.48]] : [[8, 0.07, 0.55], [12, 0.15, 0.5], [16, 0.23, 0.4]]) for (let i = 0; i < n; i++) {
    const a = i / n * TAU + r(), dx = Math.sin(a), dz = Math.cos(a), hh = h * (0.8 + r() * 0.4);
    const w = (v) => Math.pow(Math.max(0, v.y - 0.2) / 0.6, 1.3);
    b.add(tubeGeo([new V3(dx * rad, 0.2, dz * rad), new V3(dx * (rad + 0.1), 0.2 + hh * 0.55, dz * (rad + 0.1)), new V3(dx * (rad + 0.2), 0.2 + hh, dz * (rad + 0.2))], [0.045, 0.036, 0.024], 3, true), null, (v) => gray(0.7 + (v.y - 0.2) * 1.3), { sway: (v) => 0.1 * w(v), writhe: w, glow: 0.5 });
  }
  return b;
}
function carpetAnemone(seed) {
  const b = new GB(seed), r = b.rng;
  b.add(discGeo(3, 22, (a) => 0.5 + 0.06 * Math.sin(a * 6 + seed), (t, a) => 0.1 + 0.05 * t * Math.sin(a * 13) - 0.04 * t * t), null, (q) => gray(0.7 + 0.4 * Math.abs(Math.sin(q.x * 25 + q.z * 18))), { double: true, sway: (v) => 0.03 * Math.hypot(v.x, v.z), writhe: (v) => 0.4 * Math.hypot(v.x, v.z), glow: 0.6 });
  for (let i = 0, nb = lq(16, 5); i < nb; i++) { const a = r() * TAU, d = 0.1 + r() * 0.36; b.add(octa(), mat(Math.sin(a) * d, 0.12, Math.cos(a) * d, 0, 0, 0, 0.045, 0.06, 0.045), gray(1.08), { sway: 0.03, writhe: 0.4, glow: 1 }); }
  return b;
}
function zoanthids(seed) {   // a carpet of little button polyps
  const b = new GB(seed), r = b.rng;
  b.add(discGeo(2, 14, (a) => 0.55 + 0.1 * Math.sin(a * 3 + seed) + 0.05 * Math.sin(a * 7), (t) => 0.025 * (1 - t * t)), null, gray(0.45), { tint: 0.5 });
  for (let i = 0, n = lq(26, 0); i < n; i++) {
    const a = r() * TAU, d = Math.sqrt(r()) * 0.48, x = Math.sin(a) * d, z = Math.cos(a) * d, h = 0.04 + r() * 0.05, s = 0.035 + r() * 0.02, tilt = (r() - 0.5) * 0.4;
    b.add(new THREE.CylinderGeometry(s, s * 0.8, h, 5, 1, true).translate(0, h / 2, 0), mat(x, 0, z, tilt, 0, tilt), gray(0.6), { tint: 0.6 });
    b.add(discGeo(1, 6, () => s * 1.35, () => 0), mat(x + Math.sin(tilt) * h, h, z, tilt, r() * 6, tilt), (q) => gray(Math.hypot(q.x - x, q.z - z) < s * 0.5 ? 1.25 : 0.95), { glow: 1 });
  }
  if (LQ) for (let i = 0; i < 10; i++) { const a = r() * TAU, d = Math.sqrt(r()) * 0.45; b.add(discGeo(1, 6, () => 0.07, () => 0), mat(Math.sin(a) * d, 0.035, Math.cos(a) * d), gray(1.1), { glow: 1 }); }
  return b;
}
function barrelSponge(seed, wide) {
  const b = new GB(seed), w = wide ? 1.35 : 1, h = wide ? 0.8 : 1.15;
  const outer = new THREE.LatheGeometry([[0.24, -0.05], [0.4, 0.2], [0.5, 0.55], [0.48, 0.85], [0.45, 1]].map(([x, y]) => new THREE.Vector2(x * w, y * h)), lq(16, 7));
  const p = outer.attributes.position; for (let i = 0; i < p.count; i++) { _v.fromBufferAttribute(p, i); const k = 1 + 0.07 * Math.cos(Math.atan2(_v.z, _v.x) * 12); p.setXYZ(i, _v.x * k, _v.y, _v.z * k); }
  b.add(outer, null, (v) => gray(0.62 + 0.4 * v.y / h + 0.12 * Math.cos(Math.atan2(v.z, v.x) * 12)), { jitter: 0.05 });
  b.add(new THREE.LatheGeometry([[0.36, 0.98], [0.33, 0.6], [0.05, 0.42]].map(([x, y]) => new THREE.Vector2(x * w, y * h)), lq(16, 7)), null, gray(0.3), { double: true });
  return b;
}
function tubeSponge(seed, n) {
  const b = new GB(seed), r = b.rng;
  for (let i = 0; i < n; i++) {
    const a = r() * TAU, d = i ? 0.1 + r() * 0.2 : 0, h = 0.45 + r() * 0.8, rad = 0.08 + r() * 0.06, lean = 0.1 + r() * 0.25, m = mat(Math.sin(a) * d, -0.05, Math.cos(a) * d, lean, a, 0).clone();
    b.add(new THREE.CylinderGeometry(rad, rad * 0.8, h, lq(8, 5), lq(2, 1), true).translate(0, h / 2, 0), m, (v) => gray(0.7 + 0.35 * v.y / 1.2), { jitter: 0.1 });
    b.add(new THREE.CylinderGeometry(rad * 0.8, rad * 0.7, h * 0.7, lq(8, 5), 1, true).translate(0, h * 0.65, 0), m, gray(0.25), { double: true });
  }
  return b;
}
function ropeSponge(seed, n) {   // rope sponge: a few thin cords arching and trailing over the rock, knobbly and soft
  const b = new GB(seed), r = b.rng;
  for (let i = 0; i < n; i++) {
    const a = i / n * TAU + r() * 0.8, len = 0.6 + r() * 0.5, up = 0.35 + r() * 0.5, pts = [], rads = [], ns = lq(5, 2), curl = (r() - 0.5) * 1.4;
    for (let k = 0; k <= ns; k++) { const t = k / ns, aa = a + curl * t; pts.push(new V3(Math.sin(aa) * len * t, up * Math.sin(Math.PI * Math.min(1, t * 1.25)) - 0.02, Math.cos(aa) * len * t)); rads.push(0.035 * (1 - 0.35 * t) * (1 + 0.25 * Math.sin(t * 17 + i))); }
    b.add(tubeGeo(pts, rads, 4, true), null, (v) => gray(0.8 + 0.3 * clamp01(v.y / 0.8)), { jitter: 0.12, sway: (v) => 0.03 * clamp01(v.y / 0.8), glow: 0.3 });
  }
  return b;
}
function vaseSponge(seed) {   // a flared vase / azure tube with a rippled lip
  const b = new GB(seed), pts = [[0.08, -0.05], [0.14, 0.2], [0.22, 0.5], [0.34, 0.8], [0.42, 0.95]].map(([x, y]) => new THREE.Vector2(x, y));
  const g = new THREE.LatheGeometry(pts, lq(14, 6)), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { _v.fromBufferAttribute(p, i); const a = Math.atan2(_v.z, _v.x), k = 1 + 0.1 * Math.sin(a * 5 + seed) * clamp01(_v.y); p.setXYZ(i, _v.x * k, _v.y + 0.05 * Math.sin(a * 5 + seed) * clamp01(_v.y - 0.6), _v.z * k); }
  b.add(g, null, (v) => gray(0.7 + 0.45 * v.y), { double: true, jitter: 0.06, glow: 0.2 });
  return b;
}
function encrusting(seed, lobed) {
  const b = new GB(seed), k1 = 2 + (seed % 3), k2 = 5 + (seed % 4);
  const rad = (a) => 0.5 * (1 + (lobed ? 0.28 : 0.12) * Math.sin(a * k1 + seed) + 0.12 * Math.sin(a * k2 + seed * 2));
  b.add(discGeo(3, 18, rad, (t, a) => (lobed ? 0.09 : 0.05) * (1 - t * t) + (lobed ? 0.02 * Math.sin(a * 9) * t : 0.015 * Math.sin(a * 17 + t * 9))), null, (q) => gray(0.82 + 0.3 * Math.hypot(q.x, q.z) + (lobed ? 0 : 0.18 * Math.sin(q.x * 40) * Math.sin(q.z * 40))), { jitter: 0.12, glow: 0.3 });
  return b;
}
function coralline(seed) {   // pink coralline algae: a thin crust with knobby rhodolith lumps
  const b = new GB(seed), r = b.rng;
  b.add(discGeo(2, 16, (a) => 0.55 + 0.15 * Math.sin(a * 4 + seed) + 0.06 * Math.sin(a * 11), (t, a) => 0.03 * (1 - t) + 0.01 * Math.sin(a * 9)), null, (q) => gray(0.85 + 0.25 * Math.sin(q.x * 18 + q.z * 13)), { jitter: 0.1 });
  for (let i = 0, n = lq(7, 3); i < n; i++) { const a = r() * TAU, d = Math.sqrt(r()) * 0.4, s = 0.05 + r() * 0.06; b.add(blobGeo(0, 0.3, seed + i, -0.2), mat(Math.sin(a) * d, s * 0.4, Math.cos(a) * d, 0, r() * 6, 0, s, s * 0.8, s), gray(1.05), { jitter: 0.15 }); }
  return b;
}
function seaGrass(seed) {
  const b = new GB(seed), r = b.rng, dark = C('#3e6b3a'), light = C('#8fa860'), tc = new THREE.Color();
  for (let i = 0, nb = lq(9, 5); i < nb; i++) {
    const a = r() * TAU, d = r() * 0.35, yaw = r() * TAU, h = 0.4 + r() * 0.55, lx = (r() - 0.5) * 0.5, lz = (r() - 0.5) * 0.5, c = [], sd = [], hw = [];
    for (let j = 0, ns = lq(3, 1); j <= ns; j++) { const s = j / ns; c.push(new V3(Math.sin(a) * d + lx * s * s, s * h, Math.cos(a) * d + lz * s * s)); sd.push(new V3(Math.cos(yaw), 0, -Math.sin(yaw))); hw.push(0.05 * (1 - s * 0.6)); }
    b.add(ribbonGeo(c, sd, hw, 0), null, (v) => tc.copy(dark).lerp(light, clamp01(v.y / 0.9)), { double: true, jitter: 0.12, tint: 0.35, sway: (v) => 0.12 * v.y * v.y });
  }
  return b;
}
function blackCoral(seed) {   // a bushy spiral of dark stems; the living polyps on the twigs are pale
  const b = new GB(seed), r = b.rng, H = 1.6, sw = (v) => 0.05 * Math.pow(clamp01(v.y / H), 2);
  b.add(tubeGeo([new V3(0, -0.05, 0), new V3(0.05, 0.6, 0), new V3(-0.04, 1.2, 0.03), new V3(0, H, 0)], [0.05, 0.04, 0.03, 0.015], 4, true), null, C('#3a2a22'), { tint: 0, sway: sw });
  for (let i = 0, n = lq(14, 7); i < n; i++) {
    const t = 0.15 + i / n * 0.8, a = i * 2.39, y = t * H, l = 0.15 + 0.35 * Math.sin(t * Math.PI), p0 = new V3(0, y, 0), p1 = new V3(Math.sin(a) * l, y + l * 0.5, Math.cos(a) * l);
    b.add(tubeGeo([p0, p1], [0.02, 0.012], 3, true), null, C('#4a3428'), { tint: 0, sway: sw });
    for (let k = 0, nk = lq(3, 1); k < nk; k++) { const u = 0.4 + k * 0.25; b.add(octa(), mat(p1.x * u, p0.y + (p1.y - p0.y) * u + 0.03, p1.z * u, 0, r() * 6, 0, 0.05, 0.07, 0.05), gray(1.0), { sway: sw, glow: 1, jitter: 0.2 }); }
  }
  return b;
}
function cupCoral(seed) {   // orange sun corals: cups with a star of tentacles that open at night
  const b = new GB(seed), r = b.rng;
  for (let i = 0, n = lq(12, 6); i < n; i++) {
    const a = r() * TAU, d = Math.sqrt(r()) * 0.3, x = Math.sin(a) * d, z = Math.cos(a) * d, h = 0.06 + r() * 0.12, s = 0.05 + r() * 0.03, tx = (r() - 0.5) * 0.5, tz = (r() - 0.5) * 0.5;
    const m = mat(x, 0, z, tx, 0, tz).clone();
    b.add(new THREE.CylinderGeometry(s, s * 0.85, h, lq(6, 4), 1, true).translate(0, h / 2, 0), m, gray(0.75), { glow: 0.2 });
    b.add(discGeo(1, lq(10, 5), (aa) => s * (1.5 + 0.5 * Math.cos(aa * 10)), () => 0).translate(0, h, 0), m, (q) => gray(1.1), { glow: 1, writhe: 0.15 });
  }
  return b;
}
function seaPen(seed) {   // a feather on a stalk, standing on sand
  const b = new GB(seed), r = b.rng, H = 0.7, sw = (v) => 0.06 * clamp01(v.y / H);
  b.add(tubeGeo([new V3(0, -0.05, 0), new V3(0, H, 0)], [0.025, 0.015], 4, true), null, gray(0.9), { tint: 0.5, sway: sw });
  for (let i = 0, n = lq(10, 5); i < n; i++) for (const sg of [-1, 1]) {
    const y = 0.2 + i / n * (H - 0.2), w = 0.12 * Math.sin((i + 0.5) / n * Math.PI) + 0.03;
    b.add(ribbonGeo([new V3(0, y, 0), new V3(sg * w, y + 0.05, 0)], [new V3(0, 0, 1)], [0.02, 0.035], 0), null, gray(1.0), { double: true, sway: sw, glow: 0.9 });
  }
  void r; return b;
}
function rubble(seed) {
  const b = new GB(seed), r = b.rng;
  for (let i = 0, nb = lq(9, 5); i < nb; i++) { const a = r() * TAU, d = r() * 0.7, yaw = r() * TAU, l = 0.18 + r() * 0.3, x = Math.sin(a) * d, z = Math.cos(a) * d, dx = Math.sin(yaw) * l / 2, dz = Math.cos(yaw) * l / 2;
    b.add(tubeGeo([new V3(x - dx, 0.03, z - dz), new V3(x + dx, 0.05 + r() * 0.05, z + dz)], [0.035 + r() * 0.025, 0.03], 3, true), null, gray(0.85 + r() * 0.2), { jitter: 0.1 }); }
  for (let i = 0; i < 2; i++) { const a = r() * TAU, d = r() * 0.6; b.add(ico0(), mat(Math.sin(a) * d, 0.02, Math.cos(a) * d, r(), r() * 6, 0, 0.06 + r() * 0.06, 0.04, 0.07), gray(0.78), { jitter: 0.15 }); }
  return b;
}
function deadStag(seed) {   // a dead staghorn thicket: broken stubs furred with algae
  const b = staghorn(seed, { trunks: 5, depth: 1, len: 0.38, spread: 1.0, up: 0.2, H: 0.8 }), r = b.rng;
  for (let i = 0; i < 4; i++) { const a = r() * TAU, d = r() * 0.6; b.add(tubeGeo([new V3(Math.sin(a) * d, 0.02, Math.cos(a) * d), new V3(Math.sin(a) * d + 0.25, 0.06, Math.cos(a) * d + 0.1)], [0.05, 0.04], 3, true), null, gray(0.8)); }
  // dead coral has no polyps: clear the glow
  for (let i = 2; i < b.a.length; i += 4) b.a[i] = 0;
  return b;
}

// =====================================================================================================
// 2. The kit: 27 Caribbean kinds. h, w = tallest and widest at scale 1 with the most stretch (measured from the
//    shapes), foot = footprint radius at scale 1 (keeps big corals apart), s = scale range (inside KIT_SIZE),
//    col = collider for big ones ({ r, y } as fractions of the scale), small = fades in closer.
// =====================================================================================================
export const CORAL_KINDS = {
  brain:     { name: 'Brain coral', h: 0.79, w: 3.02, variants: [() => brain(51, 10, 1), () => brain(52, 16, 1.35, 0.5)], pal: 'brain', s: [0.2, 0.79], sy: [0.85, 1.25], foot: 1.61, align: 0.8, sink: 0.12, col: { r: 0.9, y: 0.04 } },
  staghorn:  { name: 'Staghorn coral', h: 1.37, w: 2.47, variants: [() => staghorn(11, { trunks: 3, depth: 3, len: 0.4, spread: 0.8 }), () => staghorn(13, { trunks: 6, depth: 2, len: 0.45, spread: 1.2, up: 0.1, H: 1.0 })], pal: 'stag', s: [0.47, 1.01], foot: 0.74, align: 0.3 },
  elkhorn:   { name: 'Elkhorn coral', h: 1.47, w: 3.71, variants: [() => elkhorn(21, 5), () => elkhorn(23, 6)], pal: 'elk', s: [0.44, 0.94], foot: 1.48, align: 0.35, col: { r: 0.7, y: 0.34 } },
  plate:     { name: 'Plate coral (Agaricia)', h: 1.36, w: 2.58, variants: [() => plateCoral(44, true), () => plateCoral(45, false)], pal: 'plate', s: [0.32, 0.73], foot: 1.77, align: 0.55, sink: 0.04 },
  pillar:    { name: 'Pillar coral', h: 2.48, w: 1.08, variants: [() => pillar(31, 7), () => pillar(32, 11)], pal: 'pillar', s: [0.6, 1.12], sy: [0.9, 1.4], foot: 0.56, align: 0.1, col: { r: 0.35, y: 0.34 } },
  finger:    { name: 'Finger coral', h: 1.39, w: 1.43, variants: [() => finger(211)], pal: 'finger', s: [0.25, 0.5], foot: 0.96, align: 0.4 },
  lettuce:   { name: 'Lettuce coral', h: 0.72, w: 1.11, variants: [() => lettuce(231, 7), () => lettuce(232, 11)], pal: 'lettuce', s: [0.5, 1.08], foot: 0.64, align: 0.6 },
  star:      { name: 'Star and boulder coral', h: 0.95, w: 2.07, variants: [() => starBoulder(61, 1, 0.8), () => starBoulder(63, 5, 1.0)], pal: 'star', s: [0.33, 1.44], foot: 1.24, align: 0.7, sink: 0.15, col: { r: 0.62, y: 0.13 } },
  fire:      { name: 'Fire coral', h: 0.89, w: 0.9, variants: [() => fireCoral(221), () => fireCoral(222)], pal: 'fire', s: [0.41, 0.89], foot: 0.66, align: 0.3 },
  fan:       { name: 'Sea fan', h: 1.52, w: 2.26, variants: [() => seaFan(111, 2.4, 1.0, false), () => seaFan(113, 2.0, 1.1, true)], mat: 'sway', pal: 'fan', s: [0.36, 0.79], foot: 0.3, align: 0.4, sink: 0.02 },
  whip:      { name: 'Sea rods and plumes', h: 2.07, w: 1.15, variants: [() => seaWhips(101, 6, false), () => seaWhips(102, 5, true)], mat: 'sway', pal: 'whip', s: [0.53, 0.96], sy: [0.8, 1.2], foot: 0.15, align: 0.25, occ: false },
  anemone:   { name: 'Giant Caribbean anemone', h: 0.94, w: 0.99, variants: [() => anemone(201)], mat: 'anem', pal: 'anem', s: [0.29, 0.53], foot: 0.67, align: 0.7, host: true },
  carpet:    { name: 'Sun anemone', h: 0.2, w: 1.21, variants: [() => carpetAnemone(202)], mat: 'anem', pal: 'carpet', s: [0.17, 0.24], foot: 1.78, align: 0.9, host: true, small: true },
  zoanthid:  { name: 'Mat zoanthids', h: 0.11, w: 1.29, variants: [() => zoanthids(241), () => zoanthids(242)], pal: 'zoan', s: [0.58, 1.36], foot: 0.5, align: 1.0, sink: 0.01, small: true, occ: false },
  barrel:    { name: 'Giant barrel sponge', h: 1.27, w: 1.59, variants: [() => barrelSponge(121, false), () => barrelSponge(122, true)], pal: 'barrel', s: [0.49, 1.13], foot: 0.78, align: 0.3, col: { r: 0.5, y: 0.43 }, cast: true },
  tube:      { name: 'Tube sponge', h: 1.31, w: 0.88, variants: [() => tubeSponge(131, 5), () => tubeSponge(132, 3)], pal: 'tube', s: [0.56, 1.13], foot: 0.35, align: 0.5 },
  vase:      { name: 'Azure vase sponge', h: 1.07, w: 0.98, variants: [() => vaseSponge(251)], pal: 'vase', s: [0.21, 0.46], foot: 0.87, align: 0.4 },
  rope:      { name: 'Rope sponge', h: 0.82, w: 1.75, variants: [() => ropeSponge(311, 5)], pal: 'rope', s: [0.57, 1.14], foot: 0.35, align: 0.5, occ: false },
  encrust:   { name: 'Encrusting sponge', h: 0.11, w: 1.26, variants: [() => encrusting(141, true), () => encrusting(143, false)], pal: 'encrust', s: [0.48, 1.36], sy: [0.8, 1.2], foot: 0.4, align: 1.0, sink: 0.02, small: true, occ: false },
  coralline: { name: 'Coralline algae', h: 0.12, w: 1.42, variants: [() => coralline(261)], pal: 'coralline', s: [0.49, 1.25], foot: 0.5, align: 1.0, sink: 0.01, small: true, occ: false },
  grass:     { name: 'Sea grass', h: 0.88, w: 0.76, variants: [() => seaGrass(161)], mat: 'sway', pal: 'grass', s: [0.48, 0.9], foot: 0.3, align: 0.3, small: true, occ: false },
  pen:       { name: 'Sea pen', h: 0.79, w: 0.33, variants: [() => seaPen(271)], mat: 'sway', pal: 'pen', s: [0.34, 0.63], foot: 0.15, align: 0.1, small: true, occ: false },
  black:     { name: 'Black coral', h: 1.82, w: 1.05, variants: [() => blackCoral(281), () => blackCoral(282)], mat: 'sway', pal: 'black', s: [0.62, 1.09], foot: 0.48, align: 0.3 },
  cup:       { name: 'Orange cup coral', h: 0.22, w: 0.79, variants: [() => cupCoral(291)], pal: 'cup', s: [0.48, 1.13], foot: 0.3, align: 0.9, small: true, occ: false },
  bleached:  { name: 'Bleached coral', h: 1.61, w: 3.37, variants: [() => staghorn(14, { trunks: 4, depth: 3, len: 0.42, spread: 0.9 }), () => elkhorn(24, 5), () => brain(53, 12, 1)], pal: 'bleach', s: [0.45, 0.89], foot: 0.98, align: 0.3, glow: 0 },
  dead:      { name: 'Dead coral', h: 0.72, w: 1.29, variants: [() => deadStag(15)], pal: 'dead', s: [0.69, 1.38], foot: 0.6, align: 0.4, glow: 0 },
  rubble:    { name: 'Coral rubble', h: 0.14, w: 1.68, variants: [() => rubble(171), () => rubble(172)], pal: 'rubble', s: [0.61, 1.42], foot: 0.6, align: 1.0, sink: 0.02, small: true, occ: false },
};
const KIND_KEYS = Object.keys(CORAL_KINDS);
// the largest scale that keeps each kind inside its real size (sCap) or its signature size (bigCap)
for (const key of KIND_KEYS) {
  const d = CORAL_KINDS[key], [H, W] = KIT_SIZE[key], [bH, bW] = KIT_BIG[key] ?? [H, W];
  d.sCap = Math.min(H / d.h, W / d.w); d.bigCap = Math.min(bH / d.h, bW / d.w);
}
// Caribbean colours: about 80 percent earth tones (ochre, tan, golden and olive brown, mustard, muted purple) and the
// rest accents (purple fans, yellow tube sponges, red rope sponges, an azure vase, orange cup corals). Water and the
// dive light do the rest; recipeColour only nudges these a little and never brightens them.
const PAL = {
  brain: ['#a98a52', '#9c8a58', '#b09662', '#8e8a5c', '#a07e50', '#867f5a'],
  stag: ['#b08850', '#a47c48', '#bc965c', '#9a7a4c'],
  elk: ['#b48648', '#a67a42', '#c09252', '#9c7444'],
  plate: ['#8a7458', '#9a8462', '#7e6e5a', '#a08a6a'],
  pillar: ['#c2ae84', '#b6a47c', '#bcae88'],
  finger: ['#b4a26c', '#a69e72', '#9a8e86', '#ae9a64'],
  lettuce: ['#a68c5c', '#9a8a62', '#8c8a5e'],
  star: ['#8e7c52', '#7e7a52', '#a08458', '#727452', '#98806a', '#8a7a5e'],
  fire: ['#c4a24c', '#b89c52', '#ccac5a'],
  fan: ['#7c5480', '#8a5c88', '#6e4c74', '#b0944c', '#946a8c'],
  whip: ['#7a6450', '#8a6a5a', '#6e5a62', '#967858', '#64566a'],
  anem: ['#d2c2a4', '#c4b09e', '#b8a0aa'],
  carpet: ['#a49a6a', '#8f9670'],
  zoan: ['#a8985a', '#9a9062', '#b0a070'],
  barrel: ['#8a5a48', '#7c5046', '#946452', '#86604c'],
  tube: ['#c8a83c', '#7c5c8c', '#a06a58', '#b08a48'],
  vase: ['#5f86b0', '#8a7aa2'],
  rope: ['#a84a3c', '#b0643e', '#7a5a8a'],
  encrust: ['#a46a5a', '#ae7a52', '#8a6a6a', '#c08c50', '#9a7a8a'],
  coralline: ['#b48a92', '#a6808e', '#bc9098'],
  grass: ['#ffffff', '#e8ffe0', '#f0f8d0'],
  pen: ['#c4a678', '#b89a70', '#a88a74'],
  black: ['#e6dec6', '#d8cfa8', '#e0d4b4'],
  cup: ['#d0782c', '#c86a32', '#d88a3a'],
  bleach: ['#ece6d6', '#e2dccc', '#eee8de'],
  dead: ['#7e8070', '#8a8a7a', '#727866', '#908a7c'],
  rubble: ['#d6cab0', '#c8bca2', '#bfb39a', '#cec2a8'],
};
for (const k in PAL) PAL[k] = PAL[k].map(C);

// ---------- materials ----------
const COLOR_V = `
#if defined( USE_COLOR ) || defined( USE_INSTANCING_COLOR )
  vColor = vec3( 1.0 );
#endif
#ifdef USE_COLOR
  vColor *= color;
#endif
#ifdef USE_INSTANCING_COLOR
  vColor.xyz *= mix( vec3( 1.0 ), instanceColor.xyz, aC.x );
#endif`;
// The swell: one travelling wave across the reef, stronger in the shallows; anemone tentacles writhe on their own.
const SWAY_V = `
#ifdef USE_INSTANCING
  vec3 coIp = instanceMatrix[3].xyz;
  float coPh = uTime * 1.3 - dot( coIp.xz, vec2( 0.11, 0.08 ) ) + sin( coIp.x * 0.7 + coIp.z * 0.5 ) * 0.6;
  vec3 coDir = normalize( vec3( 0.8, 0.0, 0.6 ) * mat3( instanceMatrix ) );
  vec3 coSide = normalize( vec3( -0.6, 0.0, 0.8 ) * mat3( instanceMatrix ) );
  float coK = clamp( 1.25 - max( -coIp.y, 0.0 ) / 18.0, 0.3, 1.25 );
  transformed += ( coDir * ( sin( coPh ) + 0.3 * sin( coPh * 2.7 + 1.3 ) ) + coSide * 0.45 * sin( coPh * 0.77 + 2.1 ) ) * aC.y * coK;
  if ( aC.w > 0.0 ) {
    float coA = atan( position.z, position.x ) * 3.0, coT = uTime * 1.9 + coIp.x * 1.3 + coIp.z;
    transformed += vec3( sin( coT + coA + position.y * 6.0 ), 0.35 * sin( coT * 0.7 + coA ), cos( coT * 1.1 + coA - position.y * 5.0 ) ) * 0.06 * aC.w;
    transformed.y *= 1.0 + 0.06 * aC.w * sin( uTime * 0.6 + coIp.x );
  }
#endif`;
function coralMaterial(kind) {
  return makeToonMaterial({
    vertexColors: true, key: 'coral-' + kind,
    onShader: (sh) => {
      sh.uniforms.uCoNight = SHARED.night;
      let v = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aC;\nuniform float uTime;\nuniform float uCoNight;\nvarying float vCoGlow;\nvarying vec3 vCoFl;')
        .replace('#include <color_vertex>', COLOR_V)
        // night: polyps swell out of their cups (a soft fuzz on every glowing part)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vCoGlow = aC.z;
          vCoFl = mix( vec3( 0.35, 1.0, 0.55 ), vColor * 1.3, 0.45 );
          transformed += objectNormal * 0.012 * aC.z * uCoNight;` + (kind === 'static' ? '' : SWAY_V));
      sh.vertexShader = v;
      // fluorescence: a faint glow at night, bright where the dive light's beam falls (added after the shared lighting)
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uCoNight;\nvarying float vCoGlow;\nvarying vec3 vCoFl;')
        .replace('#include <dithering_fragment>', `#include <dithering_fragment>
          if ( vCoGlow > 0.01 ) {
            vec3 coS = twSpot( vTwWorld, normalize( vTwNormal ) );
            float coB = clamp( dot( coS, vec3( 0.333 ) ) * ( 1.0 + 2.5 * uTwSpotFl ), 0.0, 1.5 + uTwSpotFl );   // the blue-glass lamp (divelights.js) brings the glow out
            // polyp speckle: smooth value noise (it was a hash of 7 cm cubes with a hard step, which showed as a blocky
            // checker over big domes in the beam); it settles to its mean where the cells get smaller than a pixel
            vec3 coP = vTwWorld * 11.0, coI = floor( coP ), coF = fract( coP ); coF = coF * coF * ( 3.0 - 2.0 * coF );
            #define CO_H(o) fract( sin( dot( coI + o, vec3( 12.9898, 78.233, 37.719 ) ) ) * 43758.5453 )
            float coH = mix( mix( mix( CO_H(vec3(0,0,0)), CO_H(vec3(1,0,0)), coF.x ), mix( CO_H(vec3(0,1,0)), CO_H(vec3(1,1,0)), coF.x ), coF.y ),
                             mix( mix( CO_H(vec3(0,0,1)), CO_H(vec3(1,0,1)), coF.x ), mix( CO_H(vec3(0,1,1)), CO_H(vec3(1,1,1)), coF.x ), coF.y ), coF.z );
            #undef CO_H
            float coFw = 1.0 - smoothstep( 0.25, 0.9, length( fwidth( coP ) ) );
            float coA = mix( 0.4, smoothstep( 0.5, 0.75, coH ), coFw ), coC = mix( 0.55, smoothstep( 0.35, 0.6, coH ), coFw );
            gl_FragColor.rgb += vCoFl * vCoGlow * ( uCoNight * ( 0.05 + 0.1 * coA ) + coB * ( 0.25 + 0.55 * uCoNight ) * ( 0.5 + 0.5 * coC ) );
          }`);
    },
  });
}
let LIB = null;
function lib() {
  if (LIB) return LIB;
  LIB = { MAT: { static: coralMaterial('static'), sway: coralMaterial('sway'), anem: coralMaterial('anem') }, geo: {}, patchMat: makeToonMaterial({ vertexColors: true, key: 'coral-patch' }), rockMat: makeToonMaterial({ vertexColors: true, key: 'coral-rock' }) };
  return LIB;
}
/** What a region's warm list needs from the kit (task 3.4b): the three coral materials as the pools draw them (instanced, with an
 *  instance colour: a different program from the plain material). The anemone one is the first a region reef can be the first to
 *  draw (the far coral chain's lagoon). Made once and kept, so the programs stay linked. */
let WARM = null;
export function coralWarm() {
  if (WARM) return WARM;
  const L = lib(), g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 0, 1]), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0]), 3));
  WARM = Object.entries(L.MAT).map(([k, m]) => { const im = new THREE.InstancedMesh(g, m, 1); im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(3), 3); im.receiveShadow = true; im.name = 'coral-warm-' + k; return im; });
  return WARM;
}
/** Geometry of one kind (all variants, full and cheap), built on first use. */
function kindGeo(key) { const g = kindGeoGen(key); let r = g.next(); while (!r.done) r = g.next(); return lib().geo[key]; }
/** The same a variant at a time (a generator, for streaming: each step builds one full or one cheap variant). */
function* kindGeoGen(key) {
  const L = lib(); if (L.geo[key]) return;
  const d = CORAL_KINDS[key], hi = [], lo = [];
  for (const f of d.variants) { hi.push(f().geometry()); yield; LQ = true; try { lo.push(f().geometry()); } finally { LQ = false; } yield; }
  if (d.glow === 0) for (const g of [...hi, ...lo]) { const a = g.attributes.aC.array; for (let i = 2; i < a.length; i += 4) a[i] = 0; }
  if (L.geo[key]) { for (const g of [...hi, ...lo]) g.dispose(); return; }   // built meanwhile by a direct call
  L.geo[key] = { hi, lo, tris: hi.map((g) => g.attributes.position.count / 3), loTris: lo.map((g) => g.attributes.position.count / 3) };
}
function* kitGen(keys = KIND_KEYS) { for (const k of keys) yield* kindGeoGen(k); }

// =====================================================================================================
// 3. Pooled LOD instancing: one pair of InstancedMeshes (near: full, mid: cheap) per kind variant, shared by every
//    loaded reef. Reefs add and remove chunks of instances; refresh() rebuilds the drawn lists from the camera when it
//    has moved or turned enough. No allocation per frame (capacity grows only when a reef loads).
// =====================================================================================================
const _lm = new THREE.Matrix4(), _lq1 = new THREE.Quaternion(), _lq2 = new THREE.Quaternion(), _lu = new V3(), _lp = new V3(), _ls = new V3(), LUP = new V3(0, 1, 0);
class Pool {
  // spec (region reefs, section 11): { def, geo } for a kind outside the kit (reef rock, colour lumps); def may set near and far
  constructor(root, key, v, spec = null) {
    const d = spec ? spec.def : CORAL_KINDS[key], G = spec ? spec.geo : kindGeo(key);
    this.root = root; this.key = key; this.v = v; this.def = d; this.hiGeo = G.hi[v]; this.loGeo = G.lo[v]; this.triHi = G.tris[v]; this.triLo = G.loTris[v];
    this.mat = lib().MAT[d.mat ?? 'static']; this.chunks = []; this.cap = 0; this.hi = null; this.lo = null; this.n = 0;
    this.near = d.near ?? (d.small ? 11 : 20); this.far = d.far ?? (d.small ? 30 : 70);
  }
  _alloc(cap) {
    const mk = (geo, tag) => {
      const im = new THREE.InstancedMesh(geo, this.mat, cap);
      im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.instanceColor.setUsage(THREE.DynamicDrawUsage);
      im.count = 0; im.visible = false; im.frustumCulled = false; im.castShadow = false; im.receiveShadow = true; im.name = 'coral-' + this.key + '-' + this.v + '-' + tag;
      freezeMatrix(im); this.root.add(im); return im;
    };
    for (const im of [this.hi, this.lo]) if (im) { this.root.remove(im); im.dispose(); }
    this.cap = cap; this.hi = mk(this.hiGeo, 'hi'); this.lo = mk(this.loGeo, 'lo');
  }
  /** items: [{ x, y, z, ux, uy, uz, ry, s, sx, sy, sink, c }] */
  add(id, items) {
    const n = items.length; if (!n) return;
    const M = new Float32Array(n * 16), Cc = new Float32Array(n * 3), P = new Float32Array(n * 4), h = this.def.h;
    for (let i = 0; i < n; i++) {
      const it = items[i];
      _lu.set(it.ux ?? 0, it.uy ?? 1, it.uz ?? 0).normalize(); _lq1.setFromUnitVectors(LUP, _lu); _lq2.setFromAxisAngle(LUP, it.ry ?? 0); _lq1.multiply(_lq2);
      const sk = (it.sink ?? this.def.sink ?? 0.06) * it.s;
      _lm.compose(_lp.set(it.x - _lu.x * sk, it.y - _lu.y * sk, it.z - _lu.z * sk), _lq1, _ls.set(it.sx ?? it.s, it.sy ?? it.s, it.sz ?? it.sx ?? it.s));
      _lm.toArray(M, i * 16); Cc[i * 3] = it.c.r; Cc[i * 3 + 1] = it.c.g; Cc[i * 3 + 2] = it.c.b;
      const size = Math.max(it.sx ?? it.s, it.sy ?? it.s, it.sz ?? 0) * h;
      P[i * 4] = it.x; P[i * 4 + 1] = it.y + size * 0.4; P[i * 4 + 2] = it.z; P[i * 4 + 3] = size;
    }
    this.chunks.push({ id, n, M, Cc, P });
    this.n += n;
    if (this.n > this.cap) this._alloc(Math.ceil(this.n * 1.25) + 16);
    this.dirty = true;
  }
  remove(id) {
    const i = this.chunks.findIndex((c) => c.id === id); if (i < 0) return;
    this.n -= this.chunks[i].n; this.chunks.splice(i, 1); this.dirty = true;
    if (!this.n && this.hi) { this.hi.count = this.lo.count = 0; this.hi.visible = this.lo.visible = false; }
  }
  refresh(cx, cy, cz, fx, fy, fz, cosH, out, lodK = 1) {
    if (!this.hi) return;
    const NEAR = this.near * lodK, FAR = this.far * Math.pow(lodK, 0.8);
    const mh = this.hi.instanceMatrix.array, ml = this.lo.instanceMatrix.array, ch = this.hi.instanceColor.array, cl = this.lo.instanceColor.array;
    let a = 0, b = 0;
    for (let c = 0; c < this.chunks.length; c++) {
      const { M, Cc, P, n } = this.chunks[c];
      for (let i = 0; i < n; i++) {
        const dx = P[i * 4] - cx, dy = P[i * 4 + 1] - cy, dz = P[i * 4 + 2] - cz, sz = P[i * 4 + 3], d = Math.sqrt(dx * dx + dy * dy + dz * dz);
        const k = 0.55 + 0.45 * Math.min(sz, 3);
        if (d > FAR * k) continue;
        if (d > sz + 2 && (dx * fx + dy * fy + dz * fz) < cosH * d) continue;   // outside a widened view cone
        if (d < NEAR * k) { mh.set(M.subarray(i * 16, i * 16 + 16), a * 16); ch[a * 3] = Cc[i * 3]; ch[a * 3 + 1] = Cc[i * 3 + 1]; ch[a * 3 + 2] = Cc[i * 3 + 2]; a++; }
        else { ml.set(M.subarray(i * 16, i * 16 + 16), b * 16); cl[b * 3] = Cc[i * 3]; cl[b * 3 + 1] = Cc[i * 3 + 1]; cl[b * 3 + 2] = Cc[i * 3 + 2]; b++; }
      }
    }
    this.hi.count = a; this.lo.count = b; this.hi.visible = a > 0; this.lo.visible = b > 0;
    if (a) { this.hi.instanceMatrix.needsUpdate = true; this.hi.instanceColor.needsUpdate = true; }
    if (b) { this.lo.instanceMatrix.needsUpdate = true; this.lo.instanceColor.needsUpdate = true; }
    this.dirty = false;
    out.near += a; out.far += b; out.tris += a * this.triHi + b * this.triLo;
  }
  dispose() { for (const im of [this.hi, this.lo]) if (im) { this.root.remove(im); im.dispose(); } this.hi = this.lo = null; this.chunks.length = 0; this.n = 0; }
}
class PoolSet {
  // budget: coral triangles per view. Over it, the LOD distances shrink (lodK, down to 0.3) until the view fits; well
  // under it they grow back. Keeps the densest reefs inside the frame budget whatever else is on screen.
  constructor(root, budget = Infinity, extra = null) { this.root = root; this.extra = extra; this.pools = new Map(); this.cam = new V3(1e9, 0, 0); this.dir = new V3(0, 0, -1); this.t = 0; this.budget = budget; this.lodK = 1; this.stats = { near: 0, far: 0, tris: 0, refreshes: 0, pools: 0, lodK: 1 }; }
  /** items: { key: [[items of variant 0], [variant 1], ...] } */
  add(id, items) {
    for (const key in items) items[key].forEach((list, v) => {
      if (!list.length) return;
      const pk = key + ':' + v; let p = this.pools.get(pk); if (!p) { p = new Pool(this.root, key, v, this.extra?.[key] ?? null); this.pools.set(pk, p); }
      p.add(id, list);
    });
    this.force = true; this.stats.pools = this.pools.size;
  }
  remove(id) { for (const p of this.pools.values()) p.remove(id); this.force = true; }
  count() { let n = 0; for (const p of this.pools.values()) n += p.n; return n; }
  fullTris() { let t = 0; for (const p of this.pools.values()) t += p.n * p.triHi; return t; }
  refresh(camera, dt) {
    camera.getWorldPosition(_cp); camera.getWorldDirection(_cd); this.t += dt;
    if (!this.force && this.cam.distanceToSquared(_cp) < 1.0 && this.dir.dot(_cd) > 0.994 && this.t < 2) return false;
    this.cam.copy(_cp); this.dir.copy(_cd); this.t = 0; this.force = false;
    const half = Math.atan(Math.tan((camera.fov ?? 45) * Math.PI / 360) * Math.hypot(1, camera.aspect ?? 1.8)) + 0.3, cosH = Math.cos(Math.min(half, Math.PI * 0.95));
    const S = this.stats; S.near = S.far = S.tris = 0; S.refreshes++;
    for (let pass = 0; pass < 4; pass++) {
      S.near = S.far = S.tris = 0;
      for (const p of this.pools.values()) p.refresh(_cp.x, _cp.y, _cp.z, _cd.x, _cd.y, _cd.z, cosH, S, this.lodK);
      if (S.tris > this.budget && this.lodK > 0.3) { this.lodK = Math.max(0.3, this.lodK * Math.min(0.9, Math.sqrt(this.budget / S.tris))); continue; }
      if (S.tris < this.budget * 0.6 && this.lodK < 1) this.lodK = Math.min(1, this.lodK * 1.08);   // grows back over the next refreshes
      break;
    }
    S.lodK = +this.lodK.toFixed(2);
    return true;
  }
  dispose() { for (const p of this.pools.values()) p.dispose(); this.pools.clear(); }
}
const _cp = new V3(), _cd = new V3();

// =====================================================================================================
// 4. Reef rock: domes, ridges and spires as height fields (drawn as flat-shaded meshes, solid through collide) plus
//    3D blobs for overhangs and caves (sphere colliders).
// =====================================================================================================
const SSEG = 20, RINGS_TALL = [0, 0.18, 0.34, 0.48, 0.6, 0.7, 0.79, 0.86, 0.915, 0.955, 0.98, 0.995, 1.0], RINGS = [0, 0.25, 0.45, 0.62, 0.76, 0.87, 0.94, 0.985, 1.0];
function makeRocks(ground, rng) {
  const domes = [];
  function add(x, z, r, H, o = {}) {
    const ax = o.ax ?? 1, az = o.az ?? 1, rot = o.rot ?? rng() * TAU, c = Math.cos(rot), s = Math.sin(rot);
    let g = Infinity;
    for (let k = 0; k < 9; k++) { const a = k / 8 * TAU, dd = k ? 0.9 : 0, lx = Math.sin(a) * r * ax * dd, lz = Math.cos(a) * r * az * dd; g = Math.min(g, ground(x + lx * c + lz * s, z - lx * s + lz * c)); }
    // seat: 'low' sits the dome on the lowest ground under it (flat floors); 'mid' halfway to the centre (slopes, so the uphill side is not buried)
    const y0 = o.y0 ?? (o.seat === 'mid' ? (g + ground(x, z)) / 2 - 0.4 : g - 0.35), ceil = o.ceil ?? -1.4;
    H = Math.min(H, ceil - y0); if (H < 0.4) return null;
    const sd = rng() * 100, Rt = new Float32Array(SSEG + 1);
    for (let j = 0; j <= SSEG; j++) { const a = (j % SSEG) / SSEG * TAU; Rt[j] = r * (1 + (o.rough ?? 0.2) * N(Math.sin(a) * 1.3 + sd, Math.cos(a) * 1.3 - sd) + 0.08 * N(Math.sin(a) * 3.1 + sd, Math.cos(a) * 3.1)); }
    const d = { x, z, y0, H, r, ax, az, rot, c, s, Rt, ceil, sd, pw: o.pw ?? 3.2, flat: o.flat ?? 0, rMax: 0, rock: o.rock ?? null, lumpy: o.lumpy ?? 0 };
    for (let j = 0; j < SSEG; j++) d.rMax = Math.max(d.rMax, Rt[j] * Math.max(ax, az));
    domes.push(d); return d;
  }
  function prof(d, t, x, z) {
    let y = d.y0 + d.H * Math.sqrt(Math.max(0, 1 - Math.pow(t, d.pw))) + Math.min(d.H, 6) * 0.1 * N(x * 0.7 + d.sd, z * 0.7) * (1 - t * t);
    if (d.flat) y = Math.min(y, d.y0 + d.H * (1 - d.flat * 0.4) + 0.15 * N(x * 0.9, z * 0.9));
    return Math.min(y, d.ceil);
  }
  function domeY(d, x, z) {
    const dx = x - d.x, dz = z - d.z; if (dx * dx + dz * dz >= d.rMax * d.rMax) return -Infinity;
    const lx = (dx * d.c - dz * d.s) / d.ax, lz = (dx * d.s + dz * d.c) / d.az;
    let a = Math.atan2(lx, lz); if (a < 0) a += TAU;
    const f = a / TAU * SSEG, j = Math.floor(f), Rr = d.Rt[j] + (d.Rt[j + 1] - d.Rt[j]) * (f - j), t = Math.hypot(lx, lz) / Rr;
    return t >= 1 ? -Infinity : prof(d, t, x, z);
  }
  let bx0 = Infinity, bz0 = Infinity, bx1 = -Infinity, bz1 = -Infinity, GW = 0, cell = [];
  const CS = 4;
  function bounds() {
    bx0 = bz0 = Infinity; bx1 = bz1 = -Infinity;
    for (const d of domes) { bx0 = Math.min(bx0, d.x - d.rMax); bx1 = Math.max(bx1, d.x + d.rMax); bz0 = Math.min(bz0, d.z - d.rMax); bz1 = Math.max(bz1, d.z + d.rMax); }
    if (!domes.length) return;
    GW = Math.ceil((bx1 - bx0) / CS) + 1; const GH = Math.ceil((bz1 - bz0) / CS) + 1; cell = Array.from({ length: GW * GH }, () => []);
    for (const d of domes) for (let gz = Math.floor((d.z - d.rMax - bz0) / CS); gz <= Math.floor((d.z + d.rMax - bz0) / CS); gz++) for (let gx = Math.floor((d.x - d.rMax - bx0) / CS); gx <= Math.floor((d.x + d.rMax - bx0) / CS); gx++) if (gx >= 0 && gz >= 0 && gx < GW && gz < GH) cell[gz * GW + gx].push(d);
  }
  function top(x, z, h) {
    if (!(x >= bx0 && x <= bx1 && z >= bz0 && z <= bz1)) return h;
    const l = cell[Math.floor((z - bz0) / CS) * GW + Math.floor((x - bx0) / CS)]; if (!l) return h;
    for (let i = 0; i < l.length; i++) { const y = domeY(l[i], x, z); if (y > h) h = y; }
    return h;
  }
  const tcol = new THREE.Color(), PINK = C('#c98ba6'), PURP = C('#9b86b8'), gv = new Float32Array(RINGS_TALL.length * SSEG * 6);
  function mesh(sb, P, i0 = 0, i1 = domes.length) {
    for (let di = i0; di < Math.min(i1, domes.length); di++) {
      const d = domes[di], base = d.rock || P.rock[(d.sd * 7 | 0) % P.rock.length], top1 = d.y0 + d.H, top0 = d.y0 + d.H * 0.7, RG = d.H > 8 ? RINGS_TALL : RINGS, NR = RG.length;
      for (let i = 0; i < NR; i++) for (let j = 0; j < SSEG; j++) {
        const t = RG[i], a = j / SSEG * TAU, Rr = d.Rt[j] * t, lx = Math.sin(a) * Rr * d.ax, lz = Math.cos(a) * Rr * d.az;
        let x = d.x + lx * d.c + lz * d.s, z = d.z - lx * d.s + lz * d.c;
        const y = t >= 1 ? d.y0 - 0.9 : prof(d, t, x, z);
        if (d.lumpy && t > 0.3) { const k = d.lumpy * d.r * N(y * 0.35 + d.sd, a * 2.5) * t; x += Math.sin(a) * k; z += Math.cos(a) * k; }   // knobbly flanks on spires (drawn only)
        const n1 = N(x * 0.45 + 3, z * 0.45 + y * 0.5), n2 = N(x * 1.3 - y, z * 1.3 + 5);
        tcol.copy(base).lerp(n1 > 0 ? PINK : PURP, sm(0.15, 0.55, Math.abs(n1)) * 0.5).multiplyScalar(0.92 + 0.16 * n2).lerp(P.turf, sm(top0, top1, y) * 0.45);
        const o = (i * SSEG + j) * 6; gv[o] = x; gv[o + 1] = y; gv[o + 2] = z; gv[o + 3] = tcol.r; gv[o + 4] = tcol.g; gv[o + 5] = tcol.b;
      }
      const V = (i, j) => (i * SSEG + (j % SSEG)) * 6, js = d.r * Math.max(d.ax, d.az) < 2.6 ? 2 : 1;
      for (let i = 0; i < NR - 1; i++) {
        for (let j = 0; j < SSEG; j += js) {
          const A = V(i, j), B = V(i + 1, j), Cc = V(i + 1, j + js), E = V(i, j + js);
          sb.tri(gv, A, Cc, B, 0.92 + sb.rng() * 0.16); if (i) sb.tri(gv, A, E, Cc, 0.92 + sb.rng() * 0.16);
        }
      }
    }
  }
  return { domes, add, domeY, top, mesh, bounds };
}
/** Sphere colliders in a uniform grid: push(p, r) moves a point out, inside(x, y, z) tests. */
function sphereGrid(list) {
  const CC = 6; let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity, rMax = 0;
  for (const c of list) { x0 = Math.min(x0, c.x); z0 = Math.min(z0, c.z); x1 = Math.max(x1, c.x); z1 = Math.max(z1, c.z); rMax = Math.max(rMax, c.r); }
  const pad = rMax + 1; x0 -= pad; z0 -= pad; x1 += pad; z1 += pad;
  const W = Math.max(1, Math.ceil((x1 - x0) / CC)), H = Math.max(1, Math.ceil((z1 - z0) / CC)), cells = Array.from({ length: W * H }, () => []);
  list.forEach((c, i) => { for (let gz = Math.floor((c.z - c.r - 1 - z0) / CC); gz <= Math.floor((c.z + c.r + 1 - z0) / CC); gz++) for (let gx = Math.floor((c.x - c.r - 1 - x0) / CC); gx <= Math.floor((c.x + c.r + 1 - x0) / CC); gx++) if (gx >= 0 && gz >= 0 && gx < W && gz < H) cells[gz * W + gx].push(i); });
  const A = new Float32Array(list.length * 4); list.forEach((c, i) => { A[i * 4] = c.x; A[i * 4 + 1] = c.y; A[i * 4 + 2] = c.z; A[i * 4 + 3] = c.r; });
  const cellOf = (x, z) => (list.length && x >= x0 && z >= z0 && x < x1 && z < z1 ? cells[Math.floor((z - z0) / CC) * W + Math.floor((x - x0) / CC)] : null);
  return {
    n: list.length,
    push(p, rad) {
      const l = cellOf(p.x, p.z); if (!l) return false; let hit = false;
      for (let it = 0; it < 2; it++) for (let k = 0; k < l.length; k++) {
        const o = l[k] * 4, dx = p.x - A[o], dy = p.y - A[o + 1], dz = p.z - A[o + 2], rr = A[o + 3] + rad, d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < rr * rr && d2 > 1e-8) { const s = rr / Math.sqrt(d2); p.x = A[o] + dx * s; p.y = A[o + 1] + dy * s; p.z = A[o + 2] + dz * s; hit = true; }
      }
      return hit;
    },
    inside(x, y, z, pad = 0) {
      const l = cellOf(x, z); if (!l) return false;
      for (let k = 0; k < l.length; k++) { const o = l[k] * 4, dx = x - A[o], dy = y - A[o + 1], dz = z - A[o + 2], rr = A[o + 3] * 0.92 + pad; if (dx * dx + dy * dy + dz * dz < rr * rr) return true; }
      return false;
    },
  };
}

// =====================================================================================================
// 5. Recipes and zonation. Every reef gets a recipe from its type and seed: a colour scheme, two or three dominant
//    species and one or two missing ones, a density, maybe a bleached patch, and a signature feature.
// =====================================================================================================
// depth bands (by the depth of the spot): weights per kind, blended between neighbouring bands
const BANDS = [
  [0, { elkhorn: 4, fire: 3.5, brain: 1.4, star: 1.2, finger: 1.4, encrust: 0.8, coralline: 1.6, zoanthid: 1.5, staghorn: 0.8, whip: 0.8, anemone: 0.05, carpet: 0.08 }],
  [4, { staghorn: 2.4, star: 2.6, brain: 2.2, pillar: 0.6, finger: 1.2, lettuce: 1.0, whip: 2.0, fan: 1.4, encrust: 0.6, zoanthid: 0.5, elkhorn: 0.6, fire: 0.6, tube: 0.4, rope: 0.3, anemone: 0.08, carpet: 0.05 }],
  [11, { star: 2.4, plate: 1.4, brain: 1.2, lettuce: 1.0, fan: 1.8, whip: 1.8, barrel: 1.2, tube: 1.2, rope: 0.8, vase: 0.6, encrust: 1.2, staghorn: 0.6, pillar: 0.3, anemone: 0.04 }],
  [22, { plate: 2.4, fan: 1.6, whip: 1.6, barrel: 1.8, tube: 1.2, rope: 1, vase: 0.8, black: 0.9, encrust: 1.2, star: 1.0 }],
  [34, { plate: 3.2, black: 2.6, fan: 1.2, whip: 1.4, barrel: 1.4, rope: 0.6, vase: 0.6, encrust: 0.6 }],
];
const ROBUST = { elkhorn: 1, fire: 1, brain: 1, star: 1, encrust: 1, coralline: 1, zoanthid: 1, finger: 1 };
const FRAGILE = { staghorn: 1, lettuce: 1, fan: 1, plate: 1, pillar: 1, whip: 1, black: 1, rope: 1 };
const _zw = {};
/** Kind weights at a depth (m, positive) and exposure (0 sheltered .. 1 surf), shaped by the recipe. Reuses one object. */
function zoneWeights(depth, exposure, R) {
  let i = 0; while (i < BANDS.length - 1 && depth > BANDS[i + 1][0]) i++;
  const a = BANDS[i], b = BANDS[Math.min(i + 1, BANDS.length - 1)], t = a === b ? 0 : clamp01((depth - a[0]) / (b[0] - a[0]));
  for (const k of KIND_KEYS) _zw[k] = 0;
  for (const k in a[1]) _zw[k] += a[1][k] * (1 - t);
  for (const k in b[1]) _zw[k] += b[1][k] * t;
  for (const k of KIND_KEYS) {
    if (!_zw[k]) continue;
    if (ROBUST[k]) _zw[k] *= 0.6 + 0.8 * exposure; else if (FRAGILE[k]) _zw[k] *= 1.35 - 0.9 * exposure;
    _zw[k] *= R.w[k] ?? 1;
  }
  return _zw;
}
export const REEF_TYPES = {
  fringing:   { name: 'Fringing reef', life: 'spurs', note: 'Hugs the shore: a shallow reef flat, a surf-beaten crest of elkhorn and fire coral, a gentle fore reef.' },
  barrier:    { name: 'Barrier reef', life: 'wall', note: 'A crest along the edge of the reef flat with the lagoon behind it and a steep outer slope of buttresses.' },
  patch:      { name: 'Patch reefs', life: 'eels', note: 'Separate bommies on white sand, each one a little garden of its own.' },
  pinnacle:   { name: 'Pinnacles', life: 'wall', note: 'Spires rising from deep blue water, coral on their shoulders, fans and black coral down their flanks.' },
  lagoon:     { name: 'Lagoon garden', life: 'heart', note: 'Calm, clear water inside the atoll: coral heads (bommies) wrapped in branching thickets, white sand channels between them, anemones on the heads. A dive and spearfishing spot.' },
  mesophotic: { name: 'Deep reef', life: 'fans', note: 'Dim blue twilight below 30 m: wide plate corals, black coral, fans and big sponges.' },
  spurgroove: { name: 'Spur and groove', life: 'spurs', note: 'Long coral ridges running out to sea with white sand channels to swim along.' },
  cave:       { name: 'Coral cave', life: 'ledges', note: 'An undercut ridge with a cave you can swim into, its ceiling hung with sun corals and sponges.' },
};
const THEMES = {   // small shifts by habitat (light and water), never a new colour scheme
  sunlit: { hue: 0, sat: 0, light: 0, pastel: 0 },
  surge: { hue: -0.01, sat: -0.03, light: 0.01, pastel: 0 },
  lagoon: { hue: 0.01, sat: -0.05, light: 0.03, pastel: 0.04 },
  deep: { hue: 0.03, sat: -0.08, light: -0.02, pastel: 0 },
};
const HABITAT = { fringing: 'sunlit', spurgroove: 'sunlit', cave: 'sunlit', barrier: 'surge', patch: 'lagoon', lagoon: 'lagoon', pinnacle: 'deep', mesophotic: 'deep' };
const SIGNATURE = ['giantStar', 'grandBrain', 'barrelGrove', 'fanGate', 'elkhornStand', 'pillarField', 'gardenOfWhips', 'staghornMaze'];
/** A reef's recipe from its type and seed: deterministic, different for every seed; its dominant kinds and signature
 *  come from what grows on that type of reef (HABITAT_DOMINANT, HABITAT_SIGNATURE). */
export function reefRecipe(type, seed) {
  const r = mulberry(seed * 7919 + 17), pick = (a) => a[(r() * a.length) | 0];
  const themeKey = HABITAT[type] ?? 'sunlit';
  const th = THEMES[themeKey], w = {};
  const pool = KIND_KEYS.filter((k) => !['rubble', 'grass', 'bleached', 'dead', 'anemone', 'carpet'].includes(k));
  const dominant = [], missing = [], lead = HABITAT_DOMINANT[type] ?? pool, other = pool.filter((k) => !lead.includes(k));
  for (let i = 0; i < 24 && dominant.length < 3; i++) { const k = pick(lead); if (!dominant.includes(k)) { dominant.push(k); w[k] = 2.4 + r() * 1.6; } }
  for (let i = 0; i < 2; i++) { const k = pick(other); if (!missing.includes(k)) { missing.push(k); w[k] = 0.05; } }
  for (const k of pool) if (w[k] == null) w[k] = 0.65 + r() * 0.7;
  if (type === 'lagoon') { w.staghorn = (w.staghorn ?? 1) * 2.2; w.lettuce = (w.lettuce ?? 1) * 1.8; w.finger = (w.finger ?? 1) * 1.6; w.anemone = 0.6; w.fan = 0.6; w.whip = 0.8; }
  if (type === 'mesophotic') { w.plate = Math.max(w.plate, 2.5); w.black = Math.max(w.black, 2); }
  return {
    type, seed, theme: themeKey, dominant, missing, w,
    hue: th.hue + (r() - 0.5) * 0.02, sat: th.sat, light: th.light + (r() - 0.5) * 0.03, pastel: th.pastel,
    density: 0.85 + r() * 0.4, bleach: type === 'lagoon' || type === 'fringing' ? 1 : r() < 0.3 ? 1 : 0,
    signature: pick(HABITAT_SIGNATURE[type] ?? SIGNATURE), anemones: 3 + ((r() * 5) | 0),
  };
}
const _hsl = {}, WHITE = C('#ffffff');
function recipeColour(key, R, rng, depth) {
  const pal = PAL[CORAL_KINDS[key].pal], c = pal[(rng() * pal.length) | 0].clone();
  if (key === 'grass' || key === 'bleached' || key === 'dead' || key === 'rubble') return c.multiplyScalar(key === 'grass' ? 1 : 1.05);
  c.getHSL(_hsl);
  c.setHSL((_hsl.h + R.hue + (rng() - 0.5) * 0.03 + 1) % 1, clamp01(_hsl.s + R.sat), clamp01(_hsl.l + R.light + (rng() - 0.5) * 0.06));
  if (R.pastel) c.lerp(WHITE, R.pastel);
  return c;   // not brightened: the earth palette is the colour the player should see (the dive light brings out the rest)
}

// =====================================================================================================
// 6. Reef spots. Placed by marching out from an island over the real sea floor to a target depth, so they sit right
//    whatever the island shape. bearing: absolute direction (forward = (sin, cos)); cays spots: u along the bar and a
//    side. These are suggestions for atlas.js (the lead owns it); until then they live here.
// =====================================================================================================
export const REEF_SPOTS = [
  { id: 'home-fringe', name: 'Driftwood fringe', type: 'fringing', island: 'home', bearing: -Math.PI / 2, depth: -2.6, r: 55, seed: 101 },
  { id: 'home-cave', name: 'The sun coral cave', type: 'cave', island: 'home', bearing: Math.PI / 4, depth: -10.5, r: 30, seed: 202 },
  { id: 'atoll-lagoon', name: 'Lagoon garden', type: 'lagoon', island: 'atoll', offsets: [[-55, 60], [-75, -20], [20, -80], [55, 45], [-20, 90]], r: 46, seed: 303 },
  { id: 'atoll-barrier', name: 'The ring crest', type: 'barrier', island: 'atoll', bearingRel: 3.0, crossFlat: true, depth: -3.2, r: 55, seed: 404 },
  { id: 'atoll-deep', name: 'Twilight plates', type: 'mesophotic', island: 'atoll', bearingRel: -2.35, crossFlat: true, depth: -33, r: 46, seed: 505 },
  { id: 'cays-spurs', name: 'The combs', type: 'spurgroove', island: 'cays', u: -150, side: -1, crossFlat: true, depth: -3.6, r: 50, seed: 606 },
  { id: 'cays-patch', name: 'Bommie field', type: 'patch', island: 'cays', u: 80, side: 1, crossFlat: true, depth: -9.5, r: 46, seed: 707 },
  { id: 'cays-pinnacles', name: 'The needles', type: 'pinnacle', island: 'cays', u: 250, side: -1, crossFlat: true, depth: -31, r: 40, seed: 808 },
];
const ISLE = { home: { x: 0, z: 0, rot: 0 }, atoll: { x: 1900, z: -1300, rot: 0 }, cays: { x: 4300, z: -300, rot: 0.3 } };
function placeSpot(spec, groundAt, islands) {
  const I = islands?.find?.((i) => i.id === spec.island) ?? ISLE[spec.island] ?? { x: 0, z: 0 };
  const rot = spec.island === 'cays' ? 0.3 : 0;
  let ox = I.x, oz = I.z, dx, dz;
  if (spec.offsets) {   // the lagoon garden: the first candidate on even lagoon floor (4 to 10 m, no hole or islet within
    // 40 m, so it never lands in Palm Ring's blue hole); seaward = away from the island centre
    const even = ([ox, oz]) => { const x = I.x + ox, z = I.z + oz, g = groundAt(x, z); if (g > -4 || g < -10) return false;
      for (let a = 0; a < 16; a++) for (const r of [20, 40]) { const h = groundAt(x + Math.sin(a * 0.3927) * r, z + Math.cos(a * 0.3927) * r); if (h < -12 || h > -1.5) return false; } return true; };
    const o = spec.offsets.find(even) ?? spec.offsets[0], x = I.x + o[0], z = I.z + o[1], l = Math.hypot(o[0], o[1]) || 1;
    return finishSpot(spec, { x, z, y: groundAt(x, z), nx: o[0] / l, nz: o[1] / l });
  }
  if (spec.u != null) {   // along the cays bar (same frame as islands/cays.js), then off its side
    const c = Math.cos(rot), s = Math.sin(rot), v0 = 22 * Math.sin(spec.u / 190);
    ox = I.x + spec.u * c - v0 * s; oz = I.z + spec.u * s + v0 * c; dx = -s * spec.side; dz = c * spec.side;
  } else {
    const th = spec.bearingRel != null ? Math.atan2(-I.x, -I.z) + spec.bearingRel : spec.bearing;
    dx = Math.sin(th); dz = Math.cos(th);
  }
  let shallow = !spec.crossFlat, best = null;
  for (let d = 10; d < 1200; d += 2) {
    const x = ox + dx * d, z = oz + dz * d, g = groundAt(x, z);
    if (g > -2.0) shallow = true;
    if (shallow && g <= spec.depth) { best = { x, z, y: g, nx: dx, nz: dz }; break; }
  }
  if (!best) { const x = ox + dx * 300, z = oz + dz * 300; best = { x, z, y: groundAt(x, z), nx: dx, nz: dz }; }
  return finishSpot(spec, best);
}
function finishSpot(spec, p) {
  return Object.assign({ id: spec.id, name: spec.name, type: spec.type, life: REEF_TYPES[spec.type]?.life, r: spec.r, seed: spec.seed, recipe: reefRecipe(spec.type, spec.seed), state: 'out', reef: null }, p);
}

// =====================================================================================================
// 7. Building one reef (a generator: every step stays small, so streaming never hitches)
// =====================================================================================================
const ROCKS = {
  fringing: { rock: ['#b0a07c', '#a8987a', '#b8a682'], turf: '#a8a070' },
  barrier: { rock: ['#8a8f99', '#7f8790', '#9a8f7c'], turf: '#8fa890' },
  patch: { rock: ['#b0a490', '#a89c8a', '#bcb09a'], turf: '#b0b078' },
  pinnacle: { rock: ['#6e7a80', '#767f8c', '#7a7480'], turf: '#7f9a92' },
  lagoon: { rock: ['#c0b49e', '#b8ad98', '#c8bca4'], turf: '#c0c090' },
  mesophotic: { rock: ['#5e6a74', '#66707a', '#5a6470'], turf: '#6a8088' },
  spurgroove: { rock: ['#9a9488', '#a89c8a', '#8f8a80'], turf: '#9ab070' },
  cave: { rock: ['#7f8790', '#878079', '#8a8f99'], turf: '#8a9a80' },
};
for (const k in ROCKS) { ROCKS[k].rock = ROCKS[k].rock.map(C); ROCKS[k].turf = C(ROCKS[k].turf); }
const BLEACH_SWAP = { staghorn: 0, elkhorn: 1, brain: 2, star: 2 };
const DEAD_SWAP = { finger: 1, pillar: 1, lettuce: 1, plate: 1 };

// Indo-Pacific kinds that the Caribbean reefs no longer grow, and what grows in their place (anything asked for by an
// older table or another module is swapped in put(), so it can never fail on a missing kind)
const CARIB_SWAP = { table: 'star', leather: 'whip', tree: 'whip', bubble: 'brain', mushroom: 'rubble' };
/** Placement context shared by the reef builders, the dressing of other reefs and the wall kit. */
function placer({ rng, R, top, items, anchors, big, patches, bleach = [], colour = null }) {   // colour(key, depth): a region's palette
  const r = () => rng(), ri = (a, b) => a + ((rng() * (b - a + 1)) | 0);
  const occ = new Map(), OC = 2;
  const occFree = (x, z, rad) => { const gx = Math.floor(x / OC), gz = Math.floor(z / OC); for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const l = occ.get((gx + i) * 73856 + (gz + j)); if (l) for (let k = 0; k < l.length; k += 3) { const dx = l[k] - x, dz = l[k + 1] - z, rr = (l[k + 2] + rad) * 0.72; if (dx * dx + dz * dz < rr * rr) return false; } } return true; };
  const occAdd = (x, z, rad) => { const key = Math.floor(x / OC) * 73856 + Math.floor(z / OC); let l = occ.get(key); if (!l) occ.set(key, l = []); l.push(x, z, rad); };
  const UPV = new V3(0, 1, 0), _n = new V3(), _u = new V3();
  const normalAt = (x, z, y) => { const e = 0.4; return _n.set(y - top(x + e, z), e, y - top(x, z + e)).normalize(); };
  const inBleach = (x, z) => { for (const b of bleach) if ((x - b.x) ** 2 + (z - b.z) ** 2 < b.r * b.r * (0.6 + 0.4 * N(x * 0.3, z * 0.3))) return true; return false; };
  let count = 0;
  function put(key, x, z, o = {}) {
    let v = o.v;
    if (!CORAL_KINDS[key]) { key = CARIB_SWAP[key]; v = null; if (!key) return null; }
    if (bleach.length && o.bleach !== false && inBleach(x, z)) {
      if (BLEACH_SWAP[key] != null && r() < 0.8) { v = BLEACH_SWAP[key]; key = 'bleached'; }
      else if (DEAD_SWAP[key] && r() < 0.7) { key = 'dead'; v = 0; }
    }
    const k = CORAL_KINDS[key], y = o.y ?? top(x, z), s0 = o.s ?? mix(k.s[0], k.s[1], r());
    const s = o.free ? s0 : Math.min(s0, (-0.5 - y) / k.h, o.big ? k.bigCap : k.sCap); if (s < Math.min(0.15, k.s[0] * 0.5) || !Number.isFinite(y)) return null;
    const foot = (k.foot ?? 0.5) * s;
    if (o.occ !== false && k.occ !== false) { if (!occFree(x, z, foot)) return null; occAdd(x, z, foot); }
    if (o.up) _u.copy(o.up); else { normalAt(x, z, y); _u.copy(UPV).lerp(_n, o.align ?? k.align ?? 0.4).normalize(); }
    const c = o.c ?? (colour ? colour(key, -y) : recipeColour(key, R, rng, -y));
    if (v == null || v >= k.variants.length) v = (r() * k.variants.length) | 0;
    const sy = s * mix(k.sy?.[0] ?? 0.9, k.sy?.[1] ?? 1.1, r());
    const it = { x, y, z, ux: _u.x, uy: _u.y, uz: _u.z, ry: o.ry ?? r() * TAU, s, sx: s * (0.9 + r() * 0.2), sy, sink: k.sink ?? 0.06, c };
    ((items[key] ??= k.variants.map(() => []))[v]).push(it); count++;
    if (k.host && anchors) anchors.anemones.push({ x, y, z, r: 0.45 * s });
    if (k.col && big && s * k.h > 0.75) big.push({ x: x + _u.x * k.col.y * k.h * s, y: y + _u.y * k.col.y * k.h * s, z: z + _u.z * k.col.y * k.h * s, r: k.col.r * s });
    return it;
  }
  function cluster(key, x0, z0, o = {}) {
    if (!CORAL_KINDS[key]) key = CARIB_SWAP[key] ?? 'rubble';
    const k = CORAL_KINDS[key], n = o.n ?? (k.small ? ri(2, 6) : ri(1, 4)), base = mix(k.s[0], k.s[1], Math.pow(r(), 1.5)) * (o.scale ?? 1), spread = (o.spread ?? (0.9 + k.foot * 1.4)) * (0.5 + 0.5 * base);
    let first = null;
    for (let i = 0; i < n; i++) {
      const a = r() * TAU, d = i ? spread * Math.sqrt(r()) : 0;
      const it = put(key, x0 + Math.sin(a) * d, z0 + Math.cos(a) * d, { s: i ? base * (0.5 + 0.5 * r()) : base, c: o.c, ry: o.ry, align: o.align, occ: o.occ });
      if (it && !first) first = it;
    }
    if (first && patches && key !== 'grass' && key !== 'rubble') patches.push(x0, z0, Math.min(3, spread + k.foot * base), first.c.r, first.c.g, first.c.b);
    return first;
  }
  const ki = Object.fromEntries(KIND_KEYS.map((k, i) => [k, i]));
  /** one cluster of whatever grows best here (zonation by depth and exposure, species in patches) */
  function grow(x, z, exposure, o = {}) {
    const y = top(x, z), depth = -y; if (depth < 0.9) return null;
    const W = o.weights ?? zoneWeights(depth, exposure, R);
    let sum = 0;
    for (const key in W) { const w = W[key]; if (!w) continue; sum += w * (0.15 + 1.6 * sm(-0.25, 0.5, N(x * 0.06 + ki[key] * 17.3, z * 0.06 - ki[key] * 9.1))); }
    let t = r() * sum, pick = null;
    for (const key in W) { const w = W[key]; if (!w) continue; t -= w * (0.15 + 1.6 * sm(-0.25, 0.5, N(x * 0.06 + ki[key] * 17.3, z * 0.06 - ki[key] * 9.1))); if (t <= 0) { pick = key; break; } }
    if (!pick) return null;
    return cluster(pick, x, z, o);
  }
  return { put, cluster, grow, occAdd, occFree, get count() { return count; } };
}

function* buildSiteGen(site, ctx) {
  const t0 = performance.now(), R = site.recipe, rng = mulberry(site.seed * 31 + 7), r = () => rng();
  const pick = (a) => a[(rng() * a.length) | 0], ri = (a, b) => a + ((rng() * (b - a + 1)) | 0);
  const ground = ctx.groundAt, rocks = makeRocks(ground, rng), top = (x, z) => rocks.top(x, z, ground(x, z));
  const group = freezeMatrix(new THREE.Group()); group.name = 'coral-' + site.id;
  const anchors = { heads: [], holes: [], anemones: [], sand: [], ledges: [], caves: [] }, features = {}, blobs = [], big = [], patches = [], items = {}, bleach = [];
  const nx = site.nx, nz = site.nz, tx = nz, tz = -nx, sx = site.x, sz = site.z, type = site.type, dens = R.density;
  const at = (s, u) => ({ x: sx + nx * s + tx * u, z: sz + nz * s + tz * u });
  const along = Math.atan2(tx, tz), seaward = Math.atan2(nx, nz);
  const P = placer({ rng, R, top, items, anchors, big, patches, bleach });
  const { put, cluster, grow } = P;
  const headAnchor = (d) => anchors.heads.push({ x: d.x, y: Math.min(d.y0 + d.H, d.ceil), z: d.z, r: Math.min(6, d.r * Math.max(d.ax, d.az) * 1.05) });
  function holesOn(d, n) {
    for (let k = 0; k < n; k++) {
      const a = r() * TAU, lx = Math.sin(a) * d.r * 0.84 * d.ax, lz = Math.cos(a) * d.r * 0.84 * d.az, x = d.x + lx * d.c + lz * d.s, z = d.z - lx * d.s + lz * d.c;
      const y = Math.max(rocks.domeY(d, x, z), ground(x, z)); if (!Number.isFinite(y)) continue;
      let hx = x - d.x, hz = z - d.z; const l = Math.hypot(hx, hz) || 1; hx /= l; hz /= l;
      if (top(x + hx * 1.5, z + hz * 1.5) < y - 0.3) anchors.holes.push({ x, y, z, nx: hx * 0.954, ny: 0.3, nz: hz * 0.954 });
    }
  }
  /** coral on a dome: a crown on top (by the depth there) and a band on the flanks */
  function dressDome(d, exposure, k = 1) {
    const area = Math.PI * d.r * d.r * d.ax * d.az, nTop = Math.round(area * 0.42 * k * dens), nSide = Math.round(d.r * Math.max(d.ax, d.az) * 3.2 * k * dens);
    for (let i = 0; i < nTop; i++) { const a = r() * TAU, t = Math.sqrt(r()) * 0.8, lx = Math.sin(a) * d.r * t * d.ax, lz = Math.cos(a) * d.r * t * d.az; grow(d.x + lx * d.c + lz * d.s, d.z - lx * d.s + lz * d.c, exposure, { n: ri(1, 3), spread: 0.9 }); }
    for (let i = 0; i < nSide; i++) {
      const a = r() * TAU, t = 0.82 + r() * 0.14, lx = Math.sin(a) * d.r * t * d.ax, lz = Math.cos(a) * d.r * t * d.az, x = d.x + lx * d.c + lz * d.s, z = d.z - lx * d.s + lz * d.c, y = top(x, z);
      const W = zoneWeights(-y, exposure * 0.6, R), side = { fan: (W.fan || 0.5) * 2, encrust: 2.5, tube: W.tube || 0.6, whip: W.whip || 0.3, coralline: 1, zoanthid: 0.8, vase: W.vase || 0.3, black: W.black || 0, plate: (W.plate || 0) * 1.2, leather: 0.5 };
      grow(x, z, exposure, { weights: side, n: ri(1, 2), spread: 0.6 });
    }
  }
  function sandBits(x, z, rad, n) {   // the floor between: rubble, sea pens, coralline lumps, garden-eel sand
    for (let i = 0; i < n; i++) { const a = r() * TAU, o = Math.sqrt(r()) * rad, xx = x + Math.sin(a) * o, zz = z + Math.cos(a) * o; cluster(pick(['rubble', 'rubble', 'rubble', 'pen', 'coralline']), xx, zz); }
  }
  function grassEdge(rad, dMin, dMax, n) {
    for (let i = 0, m = 0; i < n * 12 && m < n; i++) { const a = r() * TAU, d = Math.sqrt(r()) * rad, x = sx + Math.sin(a) * d, z = sz + Math.cos(a) * d, g = ground(x, z); if (-g < dMin || -g > dMax || top(x, z) > g + 0.1) continue; m++; cluster('grass', x, z, { n: ri(4, 10), spread: 2.2 }); }
  }
  function blob(x, y, z, sx_, sy_, sz_, ry = r() * TAU, collide = true) { blobs.push({ x, y, z, sx: sx_, sy: sy_, sz: sz_, ry, collide }); }
  yield 1;

  // ---------------- the reef types ----------------
  if (type === 'fringing') {
    // Zonation from the beach out (s = metres seaward of the spot, which sits about 37 m off the waterline):
    //   s < -18  sand apron in 0 to 1.6 m: nothing grows (shells and starfish come from world.js)
    //   -18..3   back-reef lagoon: turtle grass in soft patches with bare sand halos, a few small patch reefs
    //   3..12    reef flat: rubble and coralline, low massive corals and fire coral in clumps
    //   12..20   the crest: broken rock with elkhorn stands and fire coral, gaps where the surge runs through
    //   20..62   fore reef: spurs running seaward (rock, boulder and brain coral, fans and rods on top) and sand grooves
    // Cover is patchy (a noise mask), so open sand shows between the colonies.
    const L = 52, SPUR = 10.5, spurAt = (u) => Math.round(u / SPUR) * SPUR + 2.2 * N(Math.round(u / SPUR) * 0.7, 9.1);
    const patchy = (x, z, f, th) => N(x * f + 41.3, z * f - 17.7) + 0.35 * N(x * f * 3.1 - 5, z * f * 3.1 + 8) > th;
    // the reef's outline: ragged ends along the shore and a fore reef that shortens toward them, so it never ends in a
    // straight edge (deterministic noise only, so it costs no random draws)
    const reach = (u, s) => { const e = Math.abs(u) / L; return e < FRINGE.endK[0] + FRINGE.endK[1] * sm(-0.45, 0.45, N(s * 0.05 + 7.7, 2.9)) && s < FRINGE.outS - FRINGE.outTaper * sm(0.35, 1, e) + FRINGE.outWob * N(u * 0.07, 4.4); };
    features.flat = { x: at(7, 0).x, z: at(7, 0).z, nx, nz };
    for (let i = 0, n = 0; i < 120 && n < 34; i++) {   // the crest: low broken rock scattered through a band, with surge gaps (never a row)
      const u = (r() - 0.5) * 2 * L, sC = 12.5 + 7.5 * r() + 2 * N(u * 0.05, 3);
      if (N(u * 0.09, 5.5) > 0.3 || !reach(u, sC)) continue;
      const p = at(sC, u), g = ground(p.x, p.z);
      const d = rocks.add(p.x, p.z, 0.9 + r() * 1.0, 0.45 + r() * 0.6, { ax: 1 + r() * 0.6, az: 0.7 + r() * 0.3, rot: r() * TAU, pw: 1.8 + r(), ceil: Math.max(g + 0.5, -1.5 - r() * 0.7), rough: 0.35 });
      if (d) { d.crest = true; n++; }
    }
    const spurs = [];
    for (let k = -Math.floor(L / SPUR); k <= Math.floor(L / SPUR); k++) {   // spurs: low ridges of rock running out to sea
      const u0 = spurAt(k * SPUR), len = 18 + r() * 18; spurs.push(u0);
      for (let s = 22 + r() * 2; s < 21 + len; s += 7 + r() * 2.5) {
        if (!reach(u0, s)) break;
        const p = at(s, u0 + 1.2 * Math.sin(s * 0.12 + k)), g = ground(p.x, p.z);
        const d = rocks.add(p.x, p.z, 1.7 + r() * 0.6, 0.8 + r() * 0.9, { ax: 0.75, az: 1.9, rot: seaward + (r() - 0.5) * 0.25, pw: 2.2, seat: 'mid', ceil: Math.min(-1.6, g + 1.9), rough: 0.25 });
        if (d) d.spur = true;
      }
      if (k % 2 === 0) { const g0 = at(32 + r() * 18, u0 + SPUR / 2); anchors.sand.push({ x: g0.x, z: g0.z, r: 2.4 }); }
      if (k % 3 === 0) yield 2;
    }
    const patchHeads = [];
    for (let i = 0, n = 0; i < 60 && n < 6; i++) {   // a few small patch reefs in the lagoon, each on its own pale sand ring
      const p = at(-14 + r() * 15, (r() - 0.5) * 2 * L * 0.9);
      if (patchHeads.some((h) => Math.hypot(h.x - p.x, h.z - p.z) < 16)) continue;
      const d = rocks.add(p.x, p.z, 0.9 + r() * 0.8, 0.6 + r() * 0.6, { ceil: -1.0, pw: 2.4 });
      if (!d) continue; n++; patchHeads.push(d); headAnchor(d); holesOn(d, 1);
    }
    for (let i = 0; i < 3; i++) { const sH = 30 + r() * 26, uH = (r() - 0.5) * 2 * L, p = at(sH, uH); if (!reach(uH, sH)) continue; const d = rocks.add(p.x, p.z, 1.4 + r() * 1.2, 1 + r() * 1.2); if (d) { headAnchor(d); holesOn(d, 2); } }
    rocks.bounds(); yield 2;
    // a bleached patch on the flat: the shallowest, warmest water
    if (R.bleach) { const p = at(8, (r() - 0.5) * L); bleach.push({ x: p.x, z: p.z, r: 4 + r() * 2 }); features.bleached = [{ x: p.x, z: p.z, r: 5 }]; }
    // lagoon: turtle grass meadows in soft-edged patches; patch reefs keep a bare halo
    const halo = (x, z) => patchHeads.some((h) => Math.hypot(h.x - x, h.z - z) < h.r * h.ax + 3.5);
    for (let i = 0, m = 0; i < 260 && m < 46; i++) {
      const sG = -16 + r() * 18, uG = (r() - 0.5) * 2 * L, p = at(sG, uG), y = top(p.x, p.z);
      if (y > -1.5 || !patchy(p.x, p.z, 0.05, 0.05) || halo(p.x, p.z) || !reach(uG * FRINGE.grassK, sG)) continue;
      m++; cluster('grass', p.x, p.z, { n: ri(4, 9), spread: 2.2 });
    }
    for (const d of patchHeads) {   // one massive colony, a few sea rods and a ring of rubble
      const y = rocks.domeY(d, d.x, d.z); put(r() < 0.6 ? 'star' : 'brain', d.x, d.z, { y: Number.isFinite(y) ? y : undefined, s: 0.9 + r() * 0.5 });
      for (let i = 0; i < 3; i++) { const a = r() * TAU, o = d.r * 0.5; grow(d.x + Math.sin(a) * o, d.z + Math.cos(a) * o, 0.3, { weights: { whip: 2, fan: 0.8, finger: 1, encrust: 1, star: 0.6 }, n: ri(1, 2) }); }
      for (let i = 0; i < 3; i++) { const a = r() * TAU, o = d.r * d.ax + 1 + r() * 1.5; cluster('rubble', d.x + Math.sin(a) * o, d.z + Math.cos(a) * o, { n: 1 }); }
      yield 3;
    }
    // reef flat: rubble, coralline and low corals in clumps
    for (let i = 0; i < 150 * dens; i++) { const sF = 3 + r() * 9, uF = (r() - 0.5) * 2 * L, p = at(sF, uF); if (!patchy(p.x, p.z, 0.08, -0.1) || !reach(uF, sF)) continue; grow(p.x, p.z, 0.8, { n: ri(1, 2), weights: { rubble: 2.5, coralline: 1.6, zoanthid: 1, fire: 1.2, brain: 0.8, star: 0.6, finger: 0.8, carpet: 0.08 } }); if (i % 30 === 29) yield 3; }
    // the crest: elkhorn stands and fire coral, thickest on the rock
    for (let i = 0; i < 190 * dens; i++) { const s = 12 + r() * 8, u = (r() - 0.5) * 2 * L, p = at(s, u); if (!patchy(p.x, p.z, 0.07, -0.25) || !reach(u, s)) continue; grow(p.x, p.z, 1.0, { n: ri(1, 3) }); if (i % 30 === 29) yield 4; }
    // fore reef: on the spurs, with the grooves left as white sand and rubble
    for (let i = 0; i < 300 * dens; i++) {
      const s = 20 + r() * 42, k = Math.round(((r() - 0.5) * 2 * L) / SPUR), u0 = spurAt(k * SPUR), u = u0 + (r() - 0.5) * 6.5, p = at(s, u);
      if (!patchy(p.x, p.z, 0.06, -0.3) || !reach(u, s)) continue;
      grow(p.x, p.z, mix(0.7, 0.35, (s - 20) / 42)); if (i % 30 === 29) yield 5;
    }
    for (const u0 of spurs) for (let i = 0; i < 3; i++) { const sR = 24 + r() * 34, uR = u0 + SPUR / 2 + (r() - 0.5) * 3, p = at(sR, uR); if (!reach(uR, sR)) continue; cluster(r() < 0.8 ? 'rubble' : 'pen', p.x, p.z, { n: 1 }); }
    for (const d of rocks.domes) if (!d.crest && !patchHeads.includes(d)) { dressDome(d, d.spur ? 0.6 : 0.5, d.spur ? 0.55 : 0.8); yield 5; }
    for (let i = 0; i < Math.min(3, R.anemones); i++) { const p = at(6 + r() * 30, (r() - 0.5) * L); put(r() < 0.6 ? 'anemone' : 'carpet', p.x, p.z, { occ: false }); }
    for (let i = 0; i < 4; i++) { const p = at(18, (r() - 0.5) * 80); anchors.ledges.push({ x: p.x, y: top(p.x, p.z), z: p.z, r: 1.5 }); }
  } else if (type === 'barrier') {
    const L = 56;
    for (let u = -L; u <= L; u += 4) {   // the crest along the edge of the reef flat
      const p = at(2 + 2 * N(u * 0.06, 7), u), g = ground(p.x, p.z);
      const d = rocks.add(p.x, p.z, 2.6 + r(), -1.3 - g + 0.5, { ax: 1.6, az: 0.9, rot: along, pw: 2.8, ceil: -1.3, rough: 0.14 }); if (d) d.crest = true;
    }
    for (let k = -6; k <= 6; k++) {   // buttresses down the steep outer slope with sand grooves between
      const u0 = k * 9 + (r() - 0.5) * 2.5;
      for (let s = 9; s <= 52; s += 5.6) { const p = at(s, u0 + Math.sin(s * 0.1 + k) * 1.4), g = ground(p.x, p.z); const d = rocks.add(p.x, p.z, 2.2 + r() * 0.7, 2.4 + r() * 2.2, { ax: 0.75, az: 1.6, rot: seaward, pw: 2.2, seat: 'mid', ceil: g + 4.2 > -2 ? -2 : g + 4.2 }); if (d) d.buttress = true; }
      const g0 = at(20, u0 + 4.5); anchors.sand.push({ x: g0.x, z: g0.z, r: 2 });
      if (k % 3 === 0) yield 2;
    }
    rocks.bounds(); yield 3;
    for (let i = 0; i < rocks.domes.length; i++) { const d = rocks.domes[i]; dressDome(d, d.crest ? 1 : 0.55, d.crest ? 1.15 : 0.9); if (r() < 0.25) headAnchor(d); if (d.buttress && r() < 0.5) holesOn(d, 1); if (i % 4 === 3) yield 4; }
    for (let i = 0; i < 160 * dens; i++) { const p = at(-14 + r() * 13, (r() - 0.5) * 2 * L); grow(p.x, p.z, 0.3); if (i % 40 === 39) yield 5; }   // the back reef
    for (let i = 0; i < 40; i++) { const g = anchors.sand[(r() * anchors.sand.length) | 0]; if (g) sandBits(g.x, g.z, 3, 1); }
    features.crest = { x: sx, z: sz, nx, nz, len: 2 * L };
    for (let i = 0; i < 5; i++) { const p = at(3, (r() - 0.5) * 90); anchors.ledges.push({ x: p.x, y: top(p.x, p.z), z: p.z, r: 1.6 }); }
  } else if (type === 'patch') {
    const heads = [];
    for (let i = 0, n = 0; i < 200 && n < 10; i++) {
      const a = r() * TAU, o = Math.sqrt(r()) * site.r, x = sx + Math.sin(a) * o, z = sz + Math.cos(a) * o, rr = 2 + r() * 2.6;
      if (heads.some((h) => Math.hypot(h.x - x, h.z - z) < h.r + rr + 6)) continue;
      const g = ground(x, z), d = rocks.add(x, z, rr, Math.min(1.6 + rr * 0.7 + r(), -g - 2), { ax: 1 + r() * 0.4, pw: 2.6 + r() });
      if (!d) continue; n++; heads.push(d);
      for (let k = 0, nl = ri(1, 3); k < nl; k++) { const b = r() * TAU, q = rr * (0.6 + r() * 0.3); rocks.add(x + Math.sin(b) * q, z + Math.cos(b) * q, rr * (0.4 + r() * 0.25), d.H * (0.45 + r() * 0.4)); }
      headAnchor(d);
    }
    rocks.bounds(); yield 2;
    const GARDENS = ['staghorn', 'star', 'brain', 'whip', 'lettuce', 'pillar', 'fan', 'star', 'finger', 'tube', 'elkhorn'];
    for (const d of heads) {   // every bommie its own little garden: one or two species dominate it
      const own = pick(GARDENS), own2 = pick(GARDENS), w0 = R.w[own], w1 = R.w[own2];
      R.w[own] = (w0 ?? 1) * 5; R.w[own2] = (w1 ?? 1) * 2.5;
      dressDome(d, 0.45, 1.4); holesOn(d, 2);
      R.w[own] = w0; R.w[own2] = w1;
      for (let i = 0; i < 3; i++) { const a = r() * TAU, o = d.r * d.ax + 1.2 + r() * 1.6; cluster(r() < 0.75 ? 'rubble' : 'coralline', d.x + Math.sin(a) * o, d.z + Math.cos(a) * o); }
      anchors.sand.push({ x: d.x + (d.r + 4) * Math.sin(d.sd), z: d.z + (d.r + 4) * Math.cos(d.sd), r: 2.4 });
      yield 3;
    }
    for (const d of rocks.domes) if (!heads.includes(d)) dressDome(d, 0.45, 0.8);
    sandBits(sx, sz, site.r, 40);
    grassEdge(site.r + 12, 3, 12, 30);
    for (let i = 0; i < R.anemones + 2; i++) { const d = pick(heads); if (!d) continue; const a = r() * TAU, o = d.r * d.ax + 0.8 + r() * 1.5; put(r() < 0.6 ? 'anemone' : 'carpet', d.x + Math.sin(a) * o, d.z + Math.cos(a) * o, { occ: false }); }
    features.bommies = heads.map((d) => ({ x: d.x, z: d.z, r: d.r, y: Math.min(d.y0 + d.H, d.ceil), top: d.y0 + d.H }));
  } else if (type === 'pinnacle') {
    features.pinnacles = [];
    for (let i = 0; i < 3; i++) {
      const a = i / 3 * TAU + r() * 0.8, o = i ? 16 + r() * 8 : 0, x = sx + Math.sin(a) * o, z = sz + Math.cos(a) * o, g = ground(x, z);
      const topY = i ? -8 - r() * 6 : -5 - r() * 1.5, rad = 5.5 + r() * 2.5;
      const d = rocks.add(x, z, rad, topY - g + 0.35, { pw: 1.8 + r() * 0.4, ceil: topY, rough: 0.22, lumpy: 0.14 });
      if (!d) continue; d.spire = true; headAnchor(d); holesOn(d, 3);
      features.pinnacles.push({ x, z, top: topY, base: g, r: rad });
      for (let k = 0; k < 3; k++) { const b = r() * TAU; rocks.add(x + Math.sin(b) * rad * 0.9, z + Math.cos(b) * rad * 0.9, rad * 0.45, (topY - g) * (0.25 + r() * 0.35), { rough: 0.25 }); }
    }
    rocks.bounds(); yield 2;
    for (const d of rocks.domes) {
      if (!d.spire) { dressDome(d, 0.3, 0.8); continue; }
      dressDome(d, 0.6, 1.6);   // the crown
      // the flanks, all the way down: kinds by the depth of each spot, facing out of the rock
      for (let i = 0, n = Math.round(d.H * d.r * 1.6 * dens); i < n; i++) {
        const a = r() * TAU, t = 0.55 + r() * 0.42, lx = Math.sin(a) * d.r * t, lz = Math.cos(a) * d.r * t, x = d.x + lx * d.c + lz * d.s, z = d.z - lx * d.s + lz * d.c;
        const y = top(x, z), depth = -y; if (Math.abs(y - rocks.domeY(d, x, z)) > 0.05) continue;
        const W = zoneWeights(depth, 0.5, R);
        const wall = { encrust: 2.4, fan: (W.fan || 0.4) * 1.6, whip: W.whip || 0.4, tube: W.tube || 0.5, vase: W.vase || 0.3, black: (W.black || 0) * 1.6, plate: (W.plate || 0) * 1.3, coralline: 0.8, cup: depth > 12 ? 1.2 : 0.3, zoanthid: 0.5, barrel: (W.barrel || 0) * 0.4 };
        grow(x, z, 0.5, { weights: wall, n: ri(1, 2), spread: 0.5 });
        if (i % 80 === 79) yield 3;
      }
      for (let i = 0; i < 10; i++) { const a = r() * TAU, o = d.rMax + 1 + r() * 4; cluster(pick(['barrel', 'barrel', 'whip', 'fan', 'rubble', 'black']), d.x + Math.sin(a) * o, d.z + Math.cos(a) * o); }
      yield 4;
    }
  } else if (type === 'lagoon') {
    // A bommie garden for diving and spearfishing: coral heads on a loose grid, white sand channels between them kept
    // clear (fish are easy to see and to line up against the sand), every head wrapped in coral with its own fish.
    const bom = [], SP = 12.5, nR = Math.ceil(site.r / SP) + 1, ang = r() * TAU, ca = Math.cos(ang), sa = Math.sin(ang);
    for (let i = -nR; i <= nR; i++) for (let j = -nR; j <= nR; j++) {
      const lx = (i + (j & 1) * 0.5) * SP + (r() - 0.5) * 4.5, lz = j * SP * 0.87 + (r() - 0.5) * 4.5;
      if (Math.hypot(lx, lz) > site.r * 0.95 || r() < 0.12) continue;
      const x = sx + lx * ca + lz * sa, z = sz - lx * sa + lz * ca, g = ground(x, z), big = r() < 0.3;
      const rr = big ? 3.4 + r() * 1.4 : 2.0 + r() * 1.3, H = Math.max(1.4, Math.min(-2.4 - g, (big ? 3.6 : 2.2) + r() * 1.4));
      const d = rocks.add(x, z, rr, H, { ceil: -2.3, pw: big ? 2.6 : 3.2, ax: 0.85 + r() * 0.4, az: 0.85 + r() * 0.3, rough: 0.16 });
      if (d) { bom.push(d); headAnchor(d); holesOn(d, big ? 2 : 1); }
    }
    rocks.bounds(); yield 2;
    // nearest bommie edge (m); the sand channels are where this is large
    const edge = (x, z) => { let m = 1e9; for (const d of bom) m = Math.min(m, Math.hypot(x - d.x, z - d.z) - d.r * Math.max(d.ax, d.az)); return m; };
    if (R.bleach) { const d = bom[(r() * bom.length) | 0]; if (d) { bleach.push({ x: d.x, z: d.z, r: d.r * 1.3 }); features.bleached = [{ x: d.x, z: d.z, r: d.r * 1.3 }]; } }
    for (let i = 0; i < bom.length; i++) { dressDome(bom[i], 0.15, 1.7); if (i % 2 === 1) yield 2; }
    // a skirt of thickets around each head: one branching species per side, the calm water lets them grow tall
    const THICK = ['staghorn', 'staghorn', 'finger', 'lettuce', 'star', 'pillar', 'whip', 'fan', 'star', 'brain'];
    for (let i = 0; i < bom.length; i++) {
      const d = bom[i], R0 = d.r * Math.max(d.ax, d.az);
      for (let q = 0; q < 3; q++) {
        const a = r() * TAU, key = pick(THICK), cx = d.x + Math.sin(a) * (R0 + 1.2), cz = d.z + Math.cos(a) * (R0 + 1.2);
        for (let k = 0; k < 7; k++) { const b = a + (r() - 0.5) * 1.3, o = R0 + 0.3 + r() * 2.6; cluster(key, d.x + Math.sin(b) * o, d.z + Math.cos(b) * o, { n: ri(1, 3), scale: 1.1 }); }
        grow(cx, cz, 0.1, { n: ri(2, 3) });
      }
      // host anemones on the shoulders of the heads (clownfish), easy to find
      if (i < R.anemones + 6) { const a = r() * TAU, o = R0 * 0.55; cluster(r() < 0.7 ? 'anemone' : 'carpet', d.x + Math.sin(a) * o, d.z + Math.cos(a) * o, { n: ri(1, 2) }); }
      if (i % 2 === 1) yield 3;
    }
    // the rest of the floor: coral only close to the heads, the channels get scattered sand life and nothing tall
    for (let i = 0, m = 0; i < 900 && m < 220 * dens; i++) { const a = r() * TAU, o = Math.sqrt(r()) * site.r, x = sx + Math.sin(a) * o, z = sz + Math.cos(a) * o; if (edge(x, z) > 3.2) continue; m++; grow(x, z, 0.1); if (m % 30 === 29) yield 4; }
    const chan = [];
    for (let i = 0; i < 400 && chan.length < 40; i++) { const a = r() * TAU, o = Math.sqrt(r()) * site.r, x = sx + Math.sin(a) * o, z = sz + Math.cos(a) * o; if (edge(x, z) > 4.5) chan.push({ x, z }); }
    for (let i = 0; i < chan.length; i++) { const c = chan[i]; if (i % 3 === 0) cluster(pick(['rubble', 'rubble', 'pen', 'pen', 'coralline']), c.x, c.z, { n: ri(1, 2) }); if (i < 10) anchors.sand.push({ x: c.x, z: c.z, r: 2.4 }); }
    grassEdge(site.r + 18, 1.5, 9, 45);
    features.garden = { x: sx, z: sz, r: site.r };
    features.bommies = bom.map((d) => ({ x: d.x, z: d.z, y: Math.min(d.y0 + d.H, d.ceil), r: d.r * Math.max(d.ax, d.az) }));
    features.channels = chan.slice(0, 12);
  } else if (type === 'mesophotic') {
    for (let k = -2; k <= 2; k++) {   // terraces along the contour of the slope
      for (let u = -40; u <= 40; u += 7 + r() * 4) {
        const p = at(k * 9 + (r() - 0.5) * 3, u), g = ground(p.x, p.z);
        const d = rocks.add(p.x, p.z, 2.6 + r() * 1.6, 1.8 + r() * 1.6, { ax: 1.7, az: 0.8, rot: along, pw: 3.5, flat: 0.5, seat: 'mid', ceil: g + 3, rough: 0.18 }); if (d && r() < 0.4) headAnchor(d);
      }
      yield 2;
    }
    rocks.bounds(); yield 3;
    for (let i = 0; i < rocks.domes.length; i++) { const d = rocks.domes[i]; dressDome(d, 0.2, 1.1); if (r() < 0.3) holesOn(d, 1); if (i % 4 === 3) yield 4; }
    // the great plates: shelves of plate coral as wide as a table, tiered down the slope
    for (let i = 0; i < 26; i++) { const p = at((r() - 0.5) * 50, (r() - 0.5) * 80); put('plate', p.x, p.z, { s: 1.6 + r() * 1.4, align: 0.75 }); }
    for (let i = 0; i < 18; i++) { const p = at((r() - 0.5) * 50, (r() - 0.5) * 80); cluster('black', p.x, p.z, { n: ri(1, 3), scale: 1.2 }); }
    for (let i = 0; i < 120 * dens; i++) { const p = at((r() - 0.5) * 56, (r() - 0.5) * 90); grow(p.x, p.z, 0.15); if (i % 30 === 29) yield 5; }
    features.twilight = { x: sx, z: sz, r: site.r };
  } else if (type === 'spurgroove') {
    features.grooves = [];
    for (let k = -6; k <= 6; k++) {
      const u0 = k * 9 + (r() - 0.5) * 2;
      for (let s = -4; s <= 52; s += 4.4) {
        const p = at(s, u0 + Math.sin(s * 0.11 + k) * 1.5), g = ground(p.x, p.z); if (g > -1.8) continue;
        const d = rocks.add(p.x, p.z, 2.1 + r() * 0.6, 1.6 + r() * 1.6 + s * 0.03, { ax: 0.72, az: 1.7, rot: seaward, pw: 2.5, seat: 'mid', ceil: -1.4 }); if (d) d.spur = true;
      }
      const g0 = at(-2, u0 + 4.5), g1 = at(54, u0 + 4.5); features.grooves.push({ x0: g0.x, z0: g0.z, x1: g1.x, z1: g1.z });
      for (let s = 6; s < 50; s += 12) { const g = at(s, u0 + 4.5); anchors.sand.push({ x: g.x, z: g.z, r: 1.8 }); }
      if (k % 3 === 0) yield 2;
    }
    rocks.bounds(); yield 3;
    for (let i = 0; i < rocks.domes.length; i++) { const d = rocks.domes[i], dd = -(d.y0 + d.H); dressDome(d, dd < 4 ? 0.9 : 0.6, 1.0); if (r() < 0.2) headAnchor(d); if (i % 4 === 3) yield 4; }
    for (const g of features.grooves) { for (let t = 0; t < 1; t += 0.07) sandBits(mix(g.x0, g.x1, t), mix(g.z0, g.z1, t), 1.6, 1); yield 5; }
  } else if (type === 'cave') {
    // a ridge along the slope, undercut on its seaward side into a cave you can swim into
    for (let u = -24; u <= 24; u += 4) { const p = at(-4 + Math.sin(u * 0.1) * 1.5, u), g = ground(p.x, p.z); rocks.add(p.x, p.z, 3.2 + r(), 3.5 + r() * 1.5, { ax: 1.4, az: 1, rot: along, pw: 2.4, seat: 'mid', ceil: g + 6 > -2.5 ? -2.5 : g + 6 }); }
    rocks.bounds(); yield 2;
    const c = at(3.2, 0), cy = ground(c.x, c.z), Rg = 3.3;
    for (let el = 0; el < 4; el++) for (let az = -180; az < 180; az += el === 3 ? 60 : 30) {
      const e = [8, 34, 56, 72][el] * Math.PI / 180, a = az * Math.PI / 180;
      if (Math.abs(az) < 50 && el < 3) continue;   // the mouth faces the sea
      const hx = Math.cos(a), hz = Math.sin(a), dist = Rg + 1.0;
      const x = c.x + (nx * hx + tx * hz) * Math.cos(e) * dist, z = c.z + (nz * hx + tz * hz) * Math.cos(e) * dist, y = cy + Math.sin(e) * dist * 0.95;
      const s3 = el === 3 ? 1.0 : 1.5; blob(x, y, z, s3 * (1 + r() * 0.2), s3 * 0.95, s3 * (1 + r() * 0.2));
    }
    for (const sg of [-1, 0, 1]) blob(c.x + nx * (Rg + 0.2) + tx * sg * 1.7, cy + Rg * 0.95, c.z + nz * (Rg + 0.2) + tz * sg * 1.7, 1.25, 0.9, 1.25);
    // overhang lips along the ridge either side of the cave
    for (const sg of [-1, 1]) for (let k = 1; k <= 4; k++) { const p = at(0.8, sg * (5 + k * 3.6)); const g = ground(p.x, p.z); blob(p.x, g + 2.6 + r() * 0.6, p.z, 1.7, 0.65, 1.4, along); anchors.caves.push({ x: p.x + nx * 0.6, y: g + 1.1, z: p.z + nz * 0.6, r: 0.8, overhang: true }); }
    features.cave = { x: c.x, y: cy + 1.6, z: c.z, nx, nz, r: Rg - 0.6 };
    anchors.caves.push({ x: c.x, y: cy + 1.4, z: c.z, r: 2.0, nx, nz });
    anchors.holes.push({ x: c.x - nx * 2.6, y: cy + 0.9, z: c.z - nz * 2.6, nx, ny: 0, nz });
    yield 3;
    // inside: sun corals hanging from the ceiling, sponges and crusts on the walls, they open at night
    for (const b of blobs) {
      const under = b.y - b.sy * 0.85;
      for (let i = 0; i < 4; i++) { const x = b.x + (r() - 0.5) * b.sx, z = b.z + (r() - 0.5) * b.sz; if (under > ground(x, z) + 0.8) put('cup', x, z, { y: under + 0.05, up: DOWN, occ: false, s: 0.8 + r() * 0.6, free: true }); }
      const key = pick(['encrust', 'encrust', 'tube', 'vase', 'fan', 'zoanthid', 'coralline']);
      put(key, b.x + (r() - 0.5) * b.sx * 0.5, b.z + (r() - 0.5) * b.sz * 0.5, { y: b.y + b.sy * 0.8, align: 0, occ: false, s: 0.6 + r() * 0.4 });
    }
    for (let i = 0; i < 18; i++) { const a = r() * TAU, o = r() * 2.2, x = c.x + Math.sin(a) * o, z = c.z + Math.cos(a) * o; put(pick(['cup', 'encrust', 'rubble', 'zoanthid', 'coralline']), x, z, { occ: false }); }
    for (const d of rocks.domes) { dressDome(d, 0.45, 1); yield 4; }
    for (let i = 0; i < 200 * dens; i++) { const p = at(4 + r() * 26, (r() - 0.5) * 60); grow(p.x, p.z, 0.4); if (i % 30 === 29) yield 5; }
    for (let i = 0; i < R.anemones; i++) { const p = at(6 + r() * 12, (r() - 0.5) * 30); put(r() < 0.7 ? 'anemone' : 'carpet', p.x, p.z, { occ: false }); }
  }
  yield 6;

  // ---------------- the signature: one thing this reef is known for ----------------
  {
    const p = at(type === 'pinnacle' ? 0 : 8 + r() * 6, (r() - 0.5) * 12), sig = R.signature;
    if (sig === 'giantStar') { const y = top(p.x, p.z); if (y < -4.5) { put('star', p.x, p.z, { s: Math.min(3.2, (-1.5 - y) / 0.8), v: 1, align: 0.2, occ: false, big: true }); features.signature = { kind: sig, x: p.x, z: p.z }; } }
    else if (sig === 'grandBrain') { put('brain', p.x, p.z, { s: 2.6, align: 0, occ: false, big: true }); features.signature = { kind: sig, x: p.x, z: p.z }; }
    else if (sig === 'barrelGrove') { for (let i = 0; i < 7; i++) put('barrel', p.x + (r() - 0.5) * 10, p.z + (r() - 0.5) * 10, { s: 1.4 + r() * 0.8 }); features.signature = { kind: sig, x: p.x, z: p.z }; }
    else if (sig === 'fanGate') { for (let i = -4; i <= 4; i++) for (const sg of [-1, 1]) put('fan', p.x + tx * i * 1.4 + nx * sg * 2.2, p.z + tz * i * 1.4 + nz * sg * 2.2, { s: 1.5 + r() * 0.6, ry: along, align: 0.1, occ: false }); features.signature = { kind: sig, x: p.x, z: p.z }; }
    else if (sig === 'elkhornStand') { for (let i = 0; i < 14; i++) put('elkhorn', p.x + (r() - 0.5) * 9, p.z + (r() - 0.5) * 9, { s: 1.1 + r() * 0.3 }); features.signature = { kind: sig, x: p.x, z: p.z }; }
    else if (sig === 'pillarField') { for (let i = 0; i < 9; i++) put('pillar', p.x + (r() - 0.5) * 9, p.z + (r() - 0.5) * 9, { s: 1.2 + r() * 0.4 }); features.signature = { kind: sig, x: p.x, z: p.z }; }
    else if (sig === 'gardenOfWhips') { for (let i = 0; i < 30; i++) put('whip', p.x + (r() - 0.5) * 10, p.z + (r() - 0.5) * 10, { occ: false }); features.signature = { kind: sig, x: p.x, z: p.z }; }
    else if (sig === 'staghornMaze') { for (let i = 0; i < 40; i++) { const a = r() * TAU, o = 2.5 + r() * 3; put('staghorn', p.x + Math.sin(a) * o, p.z + Math.cos(a) * o, { s: 1.2 + r() * 0.4 }); } features.signature = { kind: sig, x: p.x, z: p.z }; }
  }
  // halos of rubble at the foot of every head
  for (let j = 0; j < rocks.domes.length; j++) { const d = rocks.domes[j]; if (j % 30 === 29) yield 6; if (d.spire || d.crest) continue; const a = r() * TAU, o = d.r * Math.max(d.ax, d.az) + 1 + r() * 1.5; cluster(r() < 0.75 ? 'rubble' : 'coralline', d.x + Math.sin(a) * o, d.z + Math.cos(a) * o); }
  rocks.bounds();
  yield 7;

  // ---------------- meshes: rock (chunks of 16 domes), blobs, far colour patches ----------------
  const P0 = ROCKS[type] ?? ROCKS.patch, L = lib(), meshes = []; let rockTris = 0;
  const flush = (b, name, m = L.rockMat, cast = false) => { if (!b.tris) return; const mm = new THREE.Mesh(b.geometry(false), m); mm.name = name; mm.castShadow = cast; mm.receiveShadow = true; group.add(freezeMatrix(mm)); meshes.push(mm); rockTris += b.tris; };
  for (let i = 0; i < rocks.domes.length; i += 8) { const b = new GB(site.seed + i); rocks.mesh(b, P0, i, i + 8); yield 8; flush(b, 'coral-rock'); }
  if (blobs.length) {
    const b = new GB(site.seed + 99), tc = new THREE.Color();
    for (const o of blobs) b.add(blobGeo(1, 0.26, o.x * 0.37 + o.z), mat(o.x, o.y, o.z, (r() - 0.5) * 0.3, o.ry, (r() - 0.5) * 0.3, o.sx, o.sy, o.sz), (v) => tc.copy(P0.rock[0]).multiplyScalar(0.85 + 0.25 * N(v.x * 0.8, v.z * 0.8 + v.y)).lerp(C('#c98ba6'), 0.25 * sm(0.2, 0.6, N(v.x * 0.5 + 3, v.y * 0.5))).lerp(P0.turf, sm(o.y, o.y + o.sy, v.y) * 0.35), { jitter: 0.1 });
    flush(b, 'coral-rock-blobs');
  }
  yield 9;
  // far patches: a flat disc of the cluster's colour under each cluster, so the reef reads as colour from the boat
  {
    const n = patches.length / 6, pos = new Float32Array(n * 7 * 9), col = new Float32Array(n * 7 * 9);
    let o = 0;
    for (let i = 0; i < n; i++) {
      if (i % 150 === 149) yield 9;
      const x = patches[i * 6], z = patches[i * 6 + 1], rr = patches[i * 6 + 2], y = top(x, z) + 0.04;
      if (!Number.isFinite(y)) continue;
      const cr = patches[i * 6 + 3] * 0.8, cg = patches[i * 6 + 4] * 0.8, cb = patches[i * 6 + 5] * 0.8, a0 = r() * TAU;
      for (let k = 0; k < 7; k++) {
        const a = a0 + k / 7 * TAU, b = a0 + (k + 1) / 7 * TAU, r1 = rr * (0.8 + 0.3 * Math.sin(a * 3 + i)), r2 = rr * (0.8 + 0.3 * Math.sin(b * 3 + i));
        const ax = x + Math.sin(a) * r1, az = z + Math.cos(a) * r1, bx = x + Math.sin(b) * r2, bz = z + Math.cos(b) * r2;
        pos.set([x, y + 0.08, z, bx, Math.max(y, top(bx, bz) + 0.03), bz, ax, Math.max(y, top(ax, az) + 0.03), az], o);
        col.set([cr, cg, cb, cr * 0.85, cg * 0.85, cb * 0.85, cr * 0.85, cg * 0.85, cb * 0.85], o); o += 9;
      }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos.subarray(0, o), 3)); g.setAttribute('color', new THREE.BufferAttribute(col.subarray(0, o), 3)); g.computeVertexNormals(); g.computeBoundingSphere();
    const pm = new THREE.Mesh(g, L.patchMat); pm.name = 'coral-patches'; pm.receiveShadow = true; group.add(freezeMatrix(pm)); meshes.push(pm);
  }
  yield 10;

  // ---------------- collision: height-field rock, blobs and big corals (spheres) ----------------
  yield 11;
  const spheres = sphereGrid(blobs.filter((b) => b.collide).map((b) => ({ x: b.x, y: b.y, z: b.z, r: Math.min(b.sx, b.sy, b.sz) * 0.92 })).concat(big));
  const reach = site.r + 40, _g = { x: 0, z: 0 };
  function collide(p, rad = 0.45) {
    const dx0 = p.x - sx, dz0 = p.z - sz; if (dx0 * dx0 + dz0 * dz0 > reach * reach) return false;
    let hit = false;
    for (let it = 0; it < 10; it++) {
      const t = rocks.top(p.x, p.z, -Infinity); if (!(t > p.y - rad)) break;
      const g = ground(p.x, p.z); if (t <= g + 0.05) break;
      const inside = t + rad - p.y;
      if (inside < 0.7) { p.y = t + rad; hit = true; break; }
      const e = 0.35; _g.x = rocks.top(p.x + e, p.z, g) - rocks.top(p.x - e, p.z, g); _g.z = rocks.top(p.x, p.z + e, g) - rocks.top(p.x, p.z - e, g);
      const l = Math.hypot(_g.x, _g.z); if (l < 1e-4) { p.y = t + rad; hit = true; break; }
      p.x -= _g.x / l * 0.14; p.z -= _g.z / l * 0.14; hit = true;
    }
    if (spheres.push(p, rad)) hit = true;
    return hit;
  }
  function solidAt(x, y, z, pad = 0) {
    const dx0 = x - sx, dz0 = z - sz; if (dx0 * dx0 + dz0 * dz0 > reach * reach) return false;
    const t = rocks.top(x, z, -Infinity); if (t > y + pad && t > ground(x, z) + 0.05) return true;
    return spheres.inside(x, y, z, pad);
  }
  for (const k in anchors) anchors[k].sort((a, b) => Math.hypot(a.x - sx, a.z - sz) - Math.hypot(b.x - sx, b.z - sz));
  if (!anchors.heads.length) anchors.heads.push({ x: sx, y: top(sx, sz) + 1, z: sz, r: 2 });
  { const keep = []; for (const s of anchors.sand) if (keep.every((k) => Math.hypot(k.x - s.x, k.z - s.z) > 4.5)) keep.push(s); anchors.sand = keep; }
  { const q = { x: 0, y: 0, z: 0 }; anchors.caves = anchors.caves.filter((c) => { q.x = c.x; q.y = c.y; q.z = c.z; return !spheres.inside(q.x, q.y, q.z, 0.3); }); }
  for (const k in items) yield* kindGeoGen(k);
  let nItems = 0; for (const k in items) for (const l of items[k]) nItems += l.length;
  const stats = { buildMs: Math.round(performance.now() - t0), domes: rocks.domes.length, blobs: blobs.length, items: nItems, rockTris, colliders: spheres.n, kinds: Object.keys(items).length };
  return {
    group, items, anchors, features, collide, solidAt, stats, meshes,
    solidTop: (x, z, h) => rocks.top(x, z, h),
    dispose() { for (const m of meshes) m.geometry.dispose(); group.clear(); },
  };
}
const DOWN = new V3(0, -1, 0);

// =====================================================================================================
// 8. Dressing reefs built by other modules (the home reef and the reef.js sites): new kinds on their heads, sun
//    corals in their caves, zoanthids on their ledges, now and then a bleached patch. Additive, seeded per site.
// =====================================================================================================
const DRESS_THEME = {   // reef.js site themes -> what this reef gets more of
  spurs: { lettuce: 1.5, star: 1.5, plate: 0.6, zoanthid: 1.2, coralline: 1.5, pillar: 0.8, finger: 1 },
  station: { plate: 1.5, vase: 1.2, star: 1, coralline: 1, black: 0.6, zoanthid: 0.6 },
  wall: { plate: 2.2, black: 1.6, vase: 1.4, cup: 1, star: 0.8, rope: 1 },
  fans: { whip: 1.6, vase: 1.4, pen: 1.4, plate: 1, black: 0.8, lettuce: 0.6 },
  eels: { pen: 2.2, carpet: 1.4, lettuce: 1, star: 1, zoanthid: 1.2, coralline: 1 },
  ledges: { cup: 1.6, rope: 1.2, lettuce: 1, star: 1.2, zoanthid: 1, vase: 0.8 },
  heart: { lettuce: 1.4, star: 1, carpet: 0.6, zoanthid: 1.4, pillar: 0.6, coralline: 1 },
  anchor: { star: 1.2, lettuce: 1, whip: 1, zoanthid: 1, cup: 0.8, coralline: 1 },
  home: { lettuce: 1.2, star: 1.4, pillar: 0.6, zoanthid: 1.2, coralline: 1.2, plate: 0.6, vase: 0.4, whip: 1.2, rope: 0.6, carpet: 0.3 },
};
function dressGen({ anchors, top, seed, theme, id, x, z, bleachChance = 0.35, k = 1 }) {
  const rng = mulberry(seed), r = () => rng(), R = reefRecipe('patch', seed), items = {}, big = [], ownAnchors = { anemones: [] };
  const bleach = [];
  const heads = anchors?.heads ?? [];
  if (heads.length > 3 && r() < bleachChance) { const h = heads[heads.length - 1 - ((r() * Math.min(4, heads.length - 1)) | 0)]; bleach.push({ x: h.x, z: h.z, r: Math.min(5, h.r + 1.5) }); }
  const P = placer({ rng, R, top, items, anchors: ownAnchors, big, patches: null, bleach });
  const T = DRESS_THEME[theme] ?? DRESS_THEME.spurs, keys = Object.keys(T);
  const pickT = () => { let s = 0; for (const q of keys) s += T[q]; let t = r() * s; for (const q of keys) { t -= T[q]; if (t <= 0) return q; } return keys[0]; };
  for (const h of heads) {
    const n = Math.round((1 + h.r * 0.9) * k);
    for (let i = 0; i < n; i++) { const a = r() * TAU, o = Math.sqrt(r()) * h.r * 0.9, key = pickT(); if (key === 'cup' || key === 'pen') continue; P.cluster(key, h.x + Math.sin(a) * o, h.z + Math.cos(a) * o, { n: 1 + ((r() * 2) | 0) }); }
    if (bleach.length && Math.hypot(h.x - bleach[0].x, h.z - bleach[0].z) < 1) for (let i = 0; i < 10; i++) { const a = r() * TAU, o = Math.sqrt(r()) * h.r; P.put(r() < 0.6 ? 'staghorn' : 'elkhorn', h.x + Math.sin(a) * o, h.z + Math.cos(a) * o); }
  }
  for (const c of anchors?.caves ?? []) for (let i = 0; i < (c.overhang ? 4 : 9); i++) { const a = r() * TAU, o = Math.sqrt(r()) * c.r * 1.2, xx = c.x + Math.sin(a) * o, zz = c.z + Math.cos(a) * o; P.put(r() < 0.75 ? 'cup' : 'encrust', xx, zz, { occ: false, s: 0.7 + r() * 0.6 }); }
  for (const l of anchors?.ledges ?? []) if (r() < 0.7) P.cluster(r() < 0.5 ? 'zoanthid' : 'coralline', l.x + (r() - 0.5) * l.r, l.z + (r() - 0.5) * l.r, { n: 2 });
  if (T.pen) for (const s of (anchors?.sand ?? []).slice(0, 10)) P.cluster('pen', s.x + (r() - 0.5) * s.r * 2, s.z + (r() - 0.5) * s.r * 2, { n: 2 + ((r() * 3) | 0), occ: false });
  return { id, items, big, anemones: ownAnchors.anemones, bleached: bleach, count: P.count, x, z };
}

// =====================================================================================================
// 9. The manager
// =====================================================================================================
/**
 * Streams the reef spots near the focus and owns the pooled coral instances of every reef it builds or dresses.
 * opts: { scene, world (groundAt, reefAnchors, reef), camera, spots = REEF_SPOTS, islands (atlas ISLANDS, optional),
 *         budgetMs = 3, loadR = 330, dropR = 480, home = true (dress the home reef),
 *         triBudget = 75000 (coral triangles per view: the LOD distances shrink to fit) }
 * All building (the coral kit itself, reefs, dressing) runs as small steps inside update() within budgetMs.
 */
// The anchors handed to reef life: its fish swarms scale with the number of heads, so a big reef passes an even
// selection of them (the triangle budget), and every other anchor list as it is.
const LIFE_HEADS = 5, LIFE_ANEM = 10;
const thin = (list, n) => list.length <= n ? list : Array.from({ length: n }, (_, i) => list[Math.floor(i * list.length / n)]);
function lifeAnchors(A) { return { ...A, heads: thin(A.heads, LIFE_HEADS), anemones: thin(A.anemones, LIFE_ANEM) }; }
export function createCoralReefs({ scene, world, camera, spots = REEF_SPOTS, islands = null, budgetMs = 3, loadR = 330, dropR = 480, home = true, triBudget = 75000 } = {}) {
  const root = freezeMatrix(new THREE.Group()); root.name = 'corals'; scene.add(root);
  const pools = new PoolSet(root, triBudget), groundAt = (x, z) => world.groundAt(x, z);
  let sites = null; const loadFns = [], unloadFns = [], dressed = new Map(), jobs = [];
  const stats = { loaded: 0, building: null, jobs: 0, stepMs: 0, buildMs: 0, items: 0, dressed: 0, cpuMs: 0, cpuAvg: 0, kitReady: false, lod: pools.stats };
  const plan = () => { sites = spots.map((s) => placeSpot(s, groundAt, islands)); };
  function install(s, reef) {
    s.reef = reef; s.gen = null; s.state = 'in'; s.group = reef.group; s.anchors = reef.anchors; s.features = reef.features;
    s.lifeAnchors = lifeAnchors(reef.anchors);
    root.add(s.group); pools.add(s.id, reef.items); stats.buildMs = reef.stats.buildMs;
    for (const f of loadFns) f(s);
  }
  function drop(s) {
    if (s.state === 'in') for (const f of unloadFns) f(s);
    if (s.job) { s.job.cancelled = true; s.job = null; }
    if (s.reef) { root.remove(s.reef.group); s.reef.dispose(); pools.remove(s.id); }
    s.reef = null; s.state = 'out'; s.group = null; s.anchors = null; s.lifeAnchors = null; s.features = null;
  }
  // the coral kit first (a variant per step), then whatever was asked for, in order
  jobs.push({ id: 'kit', gen: kitGen(), done() { stats.kitReady = true; } });
  function queueDress(id, make) {
    const handle = { id, count: 0, anemones: [], bleached: [], ready: false, dispose() { job.cancelled = true; if (dressed.get(id) === d0) { pools.remove(id); dressed.delete(id); stats.dressed = dressed.size; } } };
    let d0 = null;
    const job = { id, gen: (function* () { const d = make(); yield; for (const k in d.items) yield* kindGeoGen(k); return d; })(), done(d) {
      if (d.big.length) d.grid = sphereGrid(d.big);
      pools.add(id, d.items); dressed.set(id, d); d0 = d; stats.dressed = dressed.size;
      handle.count = d.count; handle.anemones = d.anemones; handle.bleached = d.bleached; handle.ready = true;
    } };
    jobs.push(job); return handle;
  }
  let homeDress = null;
  if (home && world.reefAnchors?.heads?.length) homeDress = queueDress('home-reef', () => dressGen({ anchors: world.reefAnchors, top: groundAt, seed: 4711, theme: 'home', id: 'home-reef', x: world.reef?.x ?? 60, z: world.reef?.z ?? -84, bleachChance: 1, k: 0.8 }));
  function runJobs(budget) {
    const tb = performance.now();
    while (jobs.length && performance.now() - tb < budget) {
      const j = jobs[0]; if (j.cancelled) { jobs.shift(); continue; }
      const ts = performance.now(), res = j.gen.next(), dtS = performance.now() - ts;
      if (dtS > stats.stepMs) { stats.stepMs = dtS; stats.stepAt = j.id + ':' + res.value; }
      if (res.done) { jobs.shift(); if (!j.cancelled) j.done(res.value); }
    }
    stats.jobs = jobs.length; stats.building = jobs[0]?.id ?? null;
  }
  const api = {
    root, stats, pools,
    get sites() { if (!sites) plan(); return sites; },
    onLoad(fn) { loadFns.push(fn); }, onUnload(fn) { unloadFns.push(fn); },
    /** dt, t, focus {x, z}: where the reefs stream around (the player or the boat) */
    update(dt, t, focus) {
      const t0 = performance.now();
      if (!sites) plan();
      for (const s of sites) {
        const d = Math.hypot(s.x - focus.x, s.z - focus.z);
        if (s.state !== 'out' && d > dropR) drop(s);
        else if (s.state === 'out' && d < loadR) {
          s.state = 'building';
          const job = { id: s.id, x: s.x, z: s.z, gen: buildSiteGen(s, { groundAt }), done(reef) { s.job = null; install(s, reef); } };
          s.job = job; jobs.push(job);
        }
      }
      if (jobs.length) frameBudget.run('corals', budgetMs * 0.67, runJobs, { d: jobs[0].x != null ? Math.hypot(jobs[0].x - focus.x, jobs[0].z - focus.z) : undefined });   // performance: one step can take 5 ms, so new ones start only in the first 2 ms; less (or none) when the frame's ledger (lod.js) is spent
      let n = 0; for (const s of sites) if (s.state === 'in') n++; stats.loaded = n;
      pools.refresh(camera, dt);
      stats.items = pools.count();
      const ms = performance.now() - t0; stats.cpuMs = ms; stats.cpuAvg += (ms - stats.cpuAvg) * 0.05;
    },
    /** finish every queued job now (tests and loading screens) */
    finish() { runJobs(1e9); },
    collide(p, r = 0.45) { if (!sites) return false; let hit = false; for (const s of sites) if (s.state === 'in' && s.reef.collide(p, r)) hit = true; for (const d of dressed.values()) if (d.grid?.push(p, r)) hit = true; return hit; },
    solidAt(x, y, z) { if (!sites) return false; for (const s of sites) if (s.state === 'in' && s.reef.solidAt(x, y, z, 0.1)) return true; for (const d of dressed.values()) if (d.grid?.inside(x, y, z, 0.1)) return true; return false; },
    solidTop(x, z, h) { if (!sites) return h; for (const s of sites) if (s.state === 'in') h = s.reef.solidTop(x, z, h); return h; },
    /** host anemones (clownfish homes) near (x, z) within r, or all of them: [{ x, y, z, r, site }] */
    anemones(x, z, r = Infinity) {
      const out = [], ok = (a) => x == null || (a.x - x) ** 2 + (a.z - z) ** 2 < r * r;
      if (sites) for (const s of sites) if (s.state === 'in') for (const a of s.anchors.anemones) if (ok(a)) out.push({ x: a.x, y: a.y, z: a.z, r: a.r, site: s.id });
      for (const d of dressed.values()) for (const a of d.anemones) if (ok(a)) out.push({ x: a.x, y: a.y, z: a.z, r: a.r, site: d.id });
      return out;
    },
    /** coral heads with sand around them, good for fish homes and spearfishing (the lagoon garden's bommies; the
     *  spot centre while a reef is not built): [{ x, y, z, r, site, built }] */
    spearSpots() {
      if (!sites) plan(); const out = [];
      for (const s of sites) {
        if (s.type !== 'lagoon' && s.type !== 'patch') continue;
        const B = s.state === 'in' ? s.features.bommies ?? s.anchors.heads : null;
        if (B) for (const b of B) out.push({ x: b.x, y: b.y, z: b.z, r: b.r, site: s.id, built: true });
        else out.push({ x: s.x, y: s.y, z: s.z, r: s.r, site: s.id, built: false });
      }
      return out;
    },
    /** bleached and dead patches (a story hook: the warm water that killed them): [{ x, z, r, site }] */
    bleached() {
      const out = [];
      if (sites) for (const s of sites) if (s.state === 'in' && s.features.bleached) for (const b of s.features.bleached) out.push({ x: b.x, z: b.z, r: b.r, site: s.id });
      for (const d of dressed.values()) for (const b of d.bleached) out.push({ x: b.x, z: b.z, r: b.r, site: d.id });
      return out;
    },
    /** coral for a reef site another module built: site { id, x, z, theme, anchors, reef?.solidTop }. -> handle { dispose() } */
    dressSite(site, seed) {
      if (site.regionReef) return { id: 'dress:' + site.id, count: 0, anemones: [], bleached: [], ready: true, dispose() {} };   // a region reef is dressed by its own builder (section 11)
      const id = 'dress:' + site.id, st = site.reef?.solidTop ? (x, z) => site.reef.solidTop(x, z, groundAt(x, z)) : groundAt;
      const sd = seed ?? (Math.abs((site.x * 13 + site.z * 7) | 0) % 9973) + 11;
      return queueDress(id, () => dressGen({ anchors: site.anchors, top: st, seed: sd, theme: site.theme, id, x: site.x, z: site.z }));
    },
    sitesInfo() { return api.sites.map((s) => ({ id: s.id, name: s.name, type: s.type, x: Math.round(s.x), z: Math.round(s.z), y: +s.y.toFixed(1), state: s.state, recipe: { theme: s.recipe.theme, dominant: s.recipe.dominant, missing: s.recipe.missing, signature: s.recipe.signature, density: +s.recipe.density.toFixed(2) }, stats: s.reef?.stats ?? null, features: s.features ? Object.keys(s.features) : [] })); },
    measure() { let rock = 0; if (sites) for (const s of sites) if (s.state === 'in') rock += s.reef.stats.rockTris; return { tris: pools.stats.tris + rock, full: pools.fullTris() + rock, items: pools.count() }; },
    /** build one spot now, synchronously (tests) */
    loadNow(id) {
      if (!sites) plan(); const s = sites.find((q) => q.id === id); if (!s || s.state === 'in') return s;
      if (s.job) { s.job.cancelled = true; s.job = null; }
      const g = buildSiteGen(s, { groundAt }); let res; do res = g.next(); while (!res.done);
      install(s, res.value); return s;
    },
    dispose() { if (sites) for (const s of sites) drop(s); homeDress?.dispose(); pools.dispose(); scene.remove(root); jobs.length = 0; },
  };
  return api;
}

// =====================================================================================================
// 10. The kit for other modules
// =====================================================================================================
/**
 * Place kit corals by hand. items: [{ kind, x, y, z, s?, ry?, up?: {x,y,z}, c?: Color | '#hex', v? }].
 * lod: false (default) draws every coral at full detail in plain InstancedMeshes (fine for a few hundred);
 * lod: true needs patch.update(camera, dt) every frame. -> { object, count, anemones, update(camera, dt), dispose() }
 */
export function createCoralPatch({ items = [], parent = null, lod = false, seed = 1 } = {}) {
  const rng = mulberry(seed), R = reefRecipe('patch', seed), lists = {}, anemones = [];
  for (const it of items) {
    const k = CORAL_KINDS[it.kind]; if (!k) continue;
    const v = Math.min(it.v ?? ((rng() * k.variants.length) | 0), k.variants.length - 1), s = it.s ?? mix(k.s[0], k.s[1], rng());
    const c = it.c ? (it.c.isColor ? it.c : C(it.c)) : recipeColour(it.kind, R, rng, -(it.y ?? 0));
    ((lists[it.kind] ??= k.variants.map(() => []))[v]).push({ x: it.x, y: it.y, z: it.z, ux: it.up?.x ?? 0, uy: it.up?.y ?? 1, uz: it.up?.z ?? 0, ry: it.ry ?? rng() * TAU, s, sx: s, sy: s, c });
    if (k.host) anemones.push({ x: it.x, y: it.y, z: it.z, r: 0.45 * s });
  }
  const object = new THREE.Group(); object.name = 'coral-patch'; if (parent) parent.add(object);
  const pools = new PoolSet(object); pools.add('patch', lists);
  if (!lod) for (const p of pools.pools.values()) {   // everything near: fill the full-detail mesh once
    const hi = p.hi, ch = p.chunks[0]; hi.instanceMatrix.array.set(ch.M); hi.instanceColor.array.set(ch.Cc); hi.count = ch.n; hi.visible = true; p.lo.visible = false;
    hi.instanceMatrix.needsUpdate = hi.instanceColor.needsUpdate = true;
  }
  return { object, count: pools.count(), anemones, update(camera, dt = 0.016) { if (lod) pools.refresh(camera, dt); }, dispose() { pools.dispose(); object.parent?.remove(object); } };
}
/**
 * Coral on a rock face (for seafloor walls, arches and cave mouths). points: [{ x, y, z, nx, ny, nz }] on the face,
 * n = outward unit normal. Kinds follow the depth (black coral and plates deep down, fans and sponges mid-water, sun
 * corals under overhangs). -> createCoralPatch result.
 */
export function encrustWall({ points = [], seed = 7, density = 1, parent = null, lod = true } = {}) {
  const rng = mulberry(seed), r = () => rng(), out = [];
  for (const p of points) {
    if (r() > density) continue;
    const depth = -p.y, under = p.ny < -0.35, up = p.ny > 0.45;
    const W = { encrust: 3, coralline: 1, zoanthid: depth < 15 ? 1 : 0.3, fan: depth > 5 ? 2 : 0.5, whip: depth > 8 ? 1 : 0.2, tube: 1.2, vase: depth > 10 ? 0.9 : 0.3, cup: under ? 4 : depth > 12 ? 0.8 : 0.2, black: depth > 22 ? 1.8 : 0, plate: up && depth > 12 ? 1.6 : 0, star: up && depth < 20 ? 1 : 0 };
    let s = 0; for (const k in W) s += W[k]; let t = r() * s, kind = 'encrust'; for (const k in W) { t -= W[k]; if (t <= 0) { kind = k; break; } }
    const stand = kind === 'fan' || kind === 'whip' || kind === 'black' || kind === 'tube' || kind === 'vase';
    const ux = stand ? p.nx * 0.45 : p.nx, uy = stand ? p.ny * 0.45 + 0.55 : p.ny, uz = stand ? p.nz * 0.45 : p.nz, l = Math.hypot(ux, uy, uz) || 1;
    out.push({ kind, x: p.x, y: p.y, z: p.z, up: { x: ux / l, y: uy / l, z: uz / l }, ry: kind === 'fan' ? Math.atan2(-p.nz, p.nx) : undefined });
  }
  return createCoralPatch({ items: out, parent, lod, seed });
}
/** Every kind once, in a row (the lineup on index-coral.html and in the tests). */
export function coralLineup({ x = 0, y = -4, z = 0, gap = 2.6, parent = null } = {}) {
  const items = [];
  KIND_KEYS.forEach((k, i) => { const d = CORAL_KINDS[k]; d.variants.forEach((_, v) => items.push({ kind: k, v, x: x + i * gap, y, z: z + v * 3, s: 1, ry: 0.5 })); });
  return createCoralPatch({ items, parent });
}

/** Size of every kind's shapes at scale 1, for tests: { key: [{ h, w, tris, loTris }] per variant } (h: top above the base, w: widest span). */
export function kitBounds(keys = KIND_KEYS) {
  const out = {};
  for (const key of keys) {
    const G = kindGeo(key);
    out[key] = G.hi.map((g, i) => { g.computeBoundingBox(); const b = g.boundingBox; return { h: b.max.y, w: Math.max(b.max.x - b.min.x, b.max.z - b.min.z), tris: G.tris[i], loTris: G.loTris[i] }; });
  }
  return out;
}

// =====================================================================================================
// 11. Region reefs (Phase 12, task 2.1). A content region's reef zones are dressed through the zones.js outer-reef hook:
//     zones.js -> reef-life.js createReefSites.buildReefFor -> reef.js buildReefFor, which hands every zone it has no
//     personality for to regionReefFor here. At home that is none (and no region plan exists for 'home'), so nothing in this
//     section runs there. A region's plan is its own data file (REGION_PLANS, e.g. regions/coral/reefs.js): reef zones cut into
//     cells about 40 m along the reef, each in a band (depth window, kinds, cover, rock), and a few dive sites for reef life.
//
//   regionReefFor(zone, ctx) -> the reef.js buildReefFor shape: { zone, sites, update(dt, focus, camera, diver), collide(p, r),
//                               solidTop(x, z, h), onLoad(fn), onUnload(fn), measure(), stats, dispose() }, or null
//   createRegionReef(zone, ctx, plan)   the same with a given plan module (tests)
//   loadRegionReefs(id)                 a promise of the region's plan module (null for a region without one)
//
// Each cell streams in two tiers, both seeded per cell (the same reef on every visit):
//   far   (within farR of the focus): reef rock (outcrops and overhangs on the walls, heads on the flats) and colour lumps, the
//         cheap patches of coral colour that make the reef read from the boat and from across the water; one step each
//   near  (within nearR of the camera, in 3D): the coral itself from the kit (corals.js CORAL_KINDS in the region's palette),
//         sea fans and black coral on the walls, sun corals under the overhangs; built a few dozen colonies a step
// Everything is drawn instanced in three shared pool sets (coral with the kit's near and far LOD under a triangle budget, rock,
// lumps), with the kit's own static material, so a region reef draws no shader the home reefs have not compiled. All building
// takes its slice from the frame's build ledger (lod.js frameBudget); the kit's own kinds are built first if a region start
// skipped home (they are built at home within the first seconds otherwise).
// =====================================================================================================
const REGION_PLANS = { coral: () => import('./regions/coral/reefs.js') };
const regionPlans = new Map();   // region id -> { mod, wait }
/** The region's reef plan module (a promise; null for a region without one). Started on a region change, so it is ready early. */
export function loadRegionReefs(id) {
  const f = REGION_PLANS[id]; if (!f) return Promise.resolve(null);
  let e = regionPlans.get(id);
  if (!e) {
    e = { mod: null, wait: null };
    e.wait = f().then((m) => (e.mod = m)).catch((err) => { console.warn(`The reef plan of the ${id} region could not be loaded (${err.message}), so its reefs have no coral.`); return null; });
    regionPlans.set(id, e);
  }
  return e.wait;
}
onRegionChange((pkg) => { if (pkg && REGION_PLANS[pkg.id]) loadRegionReefs(pkg.id); });
/** The reef.js hook for a zone of the current region; null at home and in a region without a reef plan or without this zone. */
export function regionReefFor(zone, ctx) {
  const id = partOf(zone && zone.id) || CUR_REGION.id; if (!REGION_PLANS[id] || !zone || zone.kind !== 'reef') return null;
  loadRegionReefs(id);
  const e = regionPlans.get(id);
  if (e.mod && !e.mod.ZONES?.[zone.id]) return null;   // the plan is here and has nothing for this zone: decline
  return createRegionReef(zone, ctx, () => e.mod);      // (while the plan loads, the reef waits for it)
}

// ---- shared shapes: reef rock and colour lumps (unit size, vertex shade with the kit's aC tag; the instance colour tints) ----
let REGION_GEO = null;
function regionGeo() {
  if (REGION_GEO) return REGION_GEO;
  const rock = (detail, seed) => {
    const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position, v = new V3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).normalize();
      const k = 1 + 0.22 * N(v.x * 1.7 + seed, v.y * 1.9 + v.z * 1.3) + 0.1 * N(v.x * 4.3 - v.z * 3.1, v.y * 4.1 + seed);
      p.setXYZ(i, v.x * k, v.y * k, v.z * k);
    }
    return new GB(seed).add(g, null, (q) => gray(0.62 + 0.3 * sm(-0.9, 0.8, q.y) + 0.08 * N(q.x * 3 + q.z, q.y * 3)), { jitter: 0.12 }).geometry();
  };
  const lump = (detail, seed) => {
    const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position, v = new V3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).normalize();
      const k = 1 + 0.25 * N(v.x * 2.3 + seed, v.z * 2.3 - seed);
      p.setXYZ(i, v.x * k, Math.max(-0.15, v.y) * 0.55 * k, v.z * k);
    }
    return new GB(seed).add(g, null, (q) => gray(0.8 + 0.2 * sm(-0.1, 0.5, q.y) + 0.1 * N(q.x * 5, q.z * 5)), { jitter: 0.2 }).geometry();
  };
  const set = (hi, lo, def) => ({ def, geo: { hi: [hi], lo: [lo], tris: [hi.attributes.position.count / 3], loTris: [lo.attributes.position.count / 3] } });
  REGION_GEO = {
    rock: set(rock(2, 3.7), rock(1, 3.7), { name: 'Reef rock', h: 1, sink: 0, near: 45, far: 1e4 }),
    lump: set(lump(1, 5.1), lump(0, 5.1), { name: 'Coral colour', h: 0.55, sink: 0, near: 22, far: 1e4 }),
  };
  return REGION_GEO;
}

// the plan's colours as THREE colours (once per plan module)
const PREP = new WeakMap();
function prepPlan(M) {
  let P = PREP.get(M); if (P) return P;
  const pal = {}, rock = {};
  for (const k in M.PALETTE) pal[k] = M.PALETTE[k].map(C);
  for (const k in M.ROCK) rock[k] = M.ROCK[k].map(C);
  P = { pal, rock, one: new Set(M.ONE_VARIANT ?? []), kinds: (M.KINDS ?? []).filter((k) => CORAL_KINDS[k]), zon: M.ZONATION, bands: M.BANDS };
  PREP.set(M, P); return P;
}
/** Kind weights at a depth for a band: the plan's zonation blended between stages, times the band's multipliers. */
function bandWeights(P, B, depth, out) {
  const Z = P.zon; let i = 0; while (i < Z.length - 1 && depth > Z[i + 1][0]) i++;
  const a = Z[i], b = Z[Math.min(i + 1, Z.length - 1)], t = a === b ? 0 : clamp01((depth - a[0]) / (b[0] - a[0]));
  for (const k in out) out[k] = 0;
  for (const k in a[1]) out[k] = (out[k] ?? 0) + a[1][k] * (1 - t);
  for (const k in b[1]) out[k] = (out[k] ?? 0) + b[1][k] * t;
  for (const k in B.mul) out[k] = (out[k] || 0) * B.mul[k];
  for (const k in B.add) out[k] = (out[k] || 0) + B.add[k];
  for (const k in out) if (!CORAL_KINDS[k]) out[k] = 0;
  return out;
}
function pickW(W, r) { let s = 0; for (const k in W) s += W[k]; let t = r * s; for (const k in W) { t -= W[k]; if (t <= 0 && W[k] > 0) return k; } return null; }

const _rn = new V3();
/**
 * One region reef zone. ctx: { groundAt, parent, budgetMs = 3, nearR = 95, farR = 460, loadR = 110, dropR = 220,
 * triBudget = 380000 }. plan: the plan module, or a function that returns it (null while it loads).
 */
export function createRegionReef(zone, ctx, plan) {
  const getPlan = typeof plan === 'function' ? plan : () => plan;
  const groundAt = ctx.groundAt, budget = ctx.budgetMs ?? 3;
  const nearR = ctx.nearR ?? 95, farR = ctx.farR ?? 460, loadR = ctx.loadR ?? 110, dropR = ctx.dropR ?? 220;
  const group = freezeMatrix(new THREE.Group()); group.name = 'region-reef-' + zone.id; ctx.parent?.add(group);
  const G = regionGeo();
  const coral = new PoolSet(group, ctx.triBudget ?? 380000), rocks = new PoolSet(group, Infinity, { rock: G.rock, lump: G.lump });
  const stats = { cells: 0, far: 0, near: 0, pending: 0, building: null, steps: 0, stepMs: 0, buildMs: 0, sites: 0, kitReady: false, cpuMs: 0, cpuAvg: 0, lod: coral.stats, rock: rocks.stats };
  const loadFns = [], unloadFns = [];
  let M = null, P = null, Zp = null, cells = null, st = null, sites = [], live = new Set(), buckets = null, kitGenQ = null, job = null, pend = [], disposed = false;
  const BK = 200, bkey = (i, j) => i * 100003 + j;
  function init() {
    M = getPlan(); if (!M) return false;
    Zp = M.ZONES?.[zone.id] ?? null; P = prepPlan(M);
    cells = Zp ? Zp.cells() : []; st = cells.map(() => null); stats.cells = cells.length;
    buckets = new Map();
    cells.forEach((c, i) => {
      const r = Math.hypot(c.w, c.l) / 2;
      for (let a = Math.floor((c.x - r) / BK); a <= Math.floor((c.x + r) / BK); a++) for (let b = Math.floor((c.z - r) / BK); b <= Math.floor((c.z + r) / BK); b++) {
        const k = bkey(a, b); let l = buckets.get(k); if (!l) buckets.set(k, l = []); l.push(i);
      }
    });
    sites = (Zp && M.REEF_LIFE ? Zp.sites() : []).map((s) => ({ ...s, regionReef: true, state: 'out', loaded: false, y: groundAt(s.x, s.z), nx: 0, nz: 1, group: null, anchors: null, features: null }));
    const missing = P.kinds.filter((k) => !lib().geo[k]);
    kitGenQ = missing.length ? kitGen(missing) : null; stats.kitReady = !kitGenQ;
    return true;
  }
  const S = (i) => (st[i] ??= (() => {   // a cell's state, made on first sight: its depth range from three soundings across it
    const c = cells[i]; let y0 = Infinity, y1 = -Infinity;
    for (const s of [-0.5, 0, 0.5]) { const y = groundAt(c.x + c.nx * c.l * s, c.z + c.nz * c.l * s); if (y < y0) y0 = y; if (y > y1) y1 = y; }
    return { tier: 0, y0, y1, far: null, near: null, job: null, sph: [] };
  })());
  // distance from a point to a cell's footprint (plan) and, with y, to its depth range
  function planDist(c, x, z) {
    const dx = x - c.x, dz = z - c.z, a = dx * c.tx + dz * c.tz, s = dx * c.nx + dz * c.nz;
    return Math.hypot(Math.max(0, Math.abs(a) - c.w / 2), Math.max(0, Math.abs(s) - c.l / 2));
  }
  function dist3(i, x, y, z) { const s = S(i); return Math.hypot(planDist(cells[i], x, z), Math.max(0, s.y0 - y, y - s.y1 - 2)); }

  // ---- the far build: rock and colour lumps (one synchronous step) ----
  function rockTop(F, x, z, h) {
    for (const q of F.tops) { const dx = x - q.x, dz = z - q.z, d2 = (dx * dx + dz * dz) / (q.r * q.r); if (d2 < 1) { const y = q.y + q.h * Math.sqrt(1 - d2); if (y > h) h = y; } }
    return h;
  }
  function* farGen(i) {
    const c = cells[i], B = P.bands[c.band], rng = mulberry(c.seed * 13 + 1), r = () => rng();
    const rockC = P.rock[B.rock] ?? P.rock.wall ?? [C('#888888')], W = {};
    const F = { rock: [[]], lump: [[]], tops: [], sph: [], heads: [], ledges: [], caves: [], holes: [], face: [] };
    const at = (a, s) => ({ x: c.x + c.tx * a + c.nx * s, z: c.z + c.tz * a + c.nz * s });
    const dmin = B.depth[0], dmax = B.depth[1];
    const normal = (x, z, y) => { const e = 1; return _rn.set(y - groundAt(x + e, z), e, y - groundAt(x, z + e)).normalize(); };
    // steep points of the face (the walls): marched across the cell at a few places along it
    if (B.wall || B.outcrops) {
      for (let k = 0; k < 7; k++) {
        const a = (k + 0.2 + r() * 0.6) / 7 * c.w - c.w / 2;
        for (let s = -c.l / 2; s <= c.l / 2; s += 3) {
          const p = at(a, s), y = groundAt(p.x, p.z); if (!(-y >= dmin - 4 && -y <= dmax + 10)) continue;
          const n = normal(p.x, p.z, y); if (n.y < (B.wall ? 0.78 : 0.9)) F.face.push({ x: p.x, y, z: p.z, nx: n.x, ny: n.y, nz: n.z });
        }
        if (k & 1) yield;
      }
      yield;
    }
    const take = (list) => (list.length ? list.splice((r() * list.length) | 0, 1)[0] : null);
    const faces = F.face.slice();
    // outcrops: rock knuckles standing out of the face (or boulders on a slope)
    for (let k = 0; k < (B.outcrops ?? 0); k++) {
      const f = take(faces); if (!f) break;
      const R = 1.6 + r() * 3.4, sx = R * (0.9 + r() * 0.45), sy = R * (0.6 + r() * 0.35), sz = R * (0.8 + r() * 0.3);
      const x = f.x - f.nx * R * 0.3, y = f.y - f.ny * R * 0.3, z = f.z - f.nz * R * 0.3;
      const ux = f.nx * 0.6, uy = f.ny * 0.6 + 0.4, uz = f.nz * 0.6, ul = Math.hypot(ux, uy, uz);
      F.rock[0].push({ x, y, z, ux: ux / ul, uy: uy / ul, uz: uz / ul, ry: r() * TAU, s: 1, sx, sy, sz, sink: 0, c: rockC[(r() * rockC.length) | 0] });
      F.sph.push({ x, y, z, r: Math.min(sx, sy, sz) * 0.95 }); F.nOut = (F.nOut ?? 0) + 1; (F.outc ??= []).push(F.sph[F.sph.length - 1]);
      F.tops.push({ x, z, y, h: sy * 0.9, r: (sx + sz) * 0.5 });
      F.heads.push({ x: x + f.nx * sz * 0.5, y: y + sy * 0.8, z: z + f.nz * sz * 0.5, r: Math.min(6, (sx + sz) * 0.5), out: f, R: { x, y, z, sx, sy, sz } });
    }
    // overhangs: slabs of reef rock jutting out of the wall, shade under them (sun corals, caves for reef life)
    for (let k = 0; k < (B.overhangs ?? 0); k++) {
      const f = take(faces); if (!f) break;
      const hl = Math.hypot(f.nx, f.nz) || 1, hx = f.nx / hl, hz = f.nz / hl;
      const sx = 3 + r() * 3.5, sy = 0.65 + r() * 0.5, sz = 2.2 + r() * 1.3;
      const x = f.x + hx * 1.1, y = f.y + 0.4, z = f.z + hz * 1.1, ry = Math.atan2(hx, hz), ax = hz, az = -hx;   // a: along the wall
      F.rock[0].push({ x, y, z, ux: 0, uy: 1, uz: 0, ry, s: 1, sx, sy, sz, sink: 0, c: rockC[(r() * rockC.length) | 0] });
      for (const fa of [-0.55, 0, 0.55]) for (const fo of [0.1, 0.55]) F.sph.push({ x: x + ax * sx * fa + hx * sz * fo, y, z: z + az * sx * fa + hz * sz * fo, r: sy * 1.05 });
      F.ledges.push({ x: x + hx * sz * 0.4, y: y + sy * 0.9, z: z + hz * sz * 0.4, r: Math.min(3, sx * 0.4), slab: { x, y, z, sx, sy, sz, hx, hz, ax, az } });
      F.caves.push({ x: x + hx * sz * 0.45, y: y - sy - 0.9, z: z + hz * sz * 0.45, r: 1.6, overhang: true }); F.nOvh = (F.nOvh ?? 0) + 1;
      F.holes.push({ x: f.x + hx * 0.4, y: y - sy - 0.6, z: f.z + hz * 0.4, nx: hx * 0.95, ny: -0.3, nz: hz * 0.95 });
    }
    // heads: rock domes on the flats and slopes (bommies), their tops kept under the surface
    for (let k = 0; k < (B.heads ?? 0); k++) {
      const p = at((r() - 0.5) * c.w * 0.9, (r() - 0.5) * c.l * 0.9), g = groundAt(p.x, p.z); if (-g < dmin + 0.8 || -g > dmax) continue;
      const R = 1.4 + r() * 2.6, y = g - R * 0.25; let sy = R * (0.5 + r() * 0.35); sy = Math.min(sy, -0.7 - y); if (sy < 0.5) continue;
      const n = normal(p.x, p.z, g), ux = n.x * 0.4, uy = n.y * 0.4 + 0.6, uz = n.z * 0.4, ul = Math.hypot(ux, uy, uz);
      F.rock[0].push({ x: p.x, y, z: p.z, ux: ux / ul, uy: uy / ul, uz: uz / ul, ry: r() * TAU, s: 1, sx: R, sy, sz: R * (0.8 + r() * 0.4), sink: 0, c: rockC[(r() * rockC.length) | 0] });
      F.sph.push({ x: p.x, y: y + sy * 0.25, z: p.z, r: Math.min(R, sy * 1.2) * 0.9 });
      F.tops.push({ x: p.x, z: p.z, y, h: sy, r: R });
      F.heads.push({ x: p.x, y: y + sy, z: p.z, r: Math.min(6, R) });
    }
    yield;
    // colour lumps: where coral grows (the lagoon: only on the heads), coloured as what grows at that depth
    const n = Math.round((B.lumps ?? 0) * c.w * c.l / 100), lumpC = new THREE.Color();
    let lowest = Infinity; if (B.onHeads) for (let k = 0; k < 9; k++) { const p = at(((k % 3) - 1) * c.w * 0.4, (((k / 3) | 0) - 1) * c.l * 0.4); lowest = Math.min(lowest, groundAt(p.x, p.z)); }
    F.lowest = lowest;
    const lumpAt = (x, z, g) => {
      bandWeights(P, B, -g, W); W.grass = 0; W.pen = 0;   // (sea grass and pens are no colour patch)
      const key = pickW(W, r()); if (!key) return;
      const pal = P.pal[key] ?? P.pal.encrust; lumpC.copy(pal[(r() * pal.length) | 0]).lerp(rockC[0], 0.1 + 0.12 * r());   // (mostly the coral's own colour: up close a patch must not read as bare rock)
      const nn = normal(x, z, g), s = 0.9 + r() * 1.5;
      F.lump[0].push({ x, y: g - 0.05, z, ux: nn.x, uy: nn.y, uz: nn.z, ry: r() * TAU, s, sx: s, sy: s * (0.6 + r() * 0.5), sz: s * (0.7 + r() * 0.5), sink: 0, c: lumpC.clone() });
    };
    // on a wall the plan area is a fraction of the face's: colour the face points themselves too
    if (B.faceLumps) for (let k = 0; k < F.face.length; k++) { const f = F.face[k]; if (r() < B.faceLumps && -f.y >= dmin && -f.y <= dmax + 20) lumpAt(f.x + (r() - 0.5) * 2, f.z + (r() - 0.5) * 2, f.y); if ((k & 31) === 31) yield; }
    for (let k = 0; k < n; k++) {
      if ((k & 31) === 31) yield;
      const p = at((r() - 0.5) * c.w, (r() - 0.5) * c.l), g = rockTop(F, p.x, p.z, groundAt(p.x, p.z)), d = -g;
      if (d < dmin || d > dmax + 20) continue;
      if (B.onHeads && g < lowest + B.onHeads && g < -13) continue;
      lumpAt(p.x, p.z, g);
    }
    return F;
  }

  // ---- the near build: the coral (a generator; a few dozen colonies a step) ----
  function* nearGen(i) {
    const t0 = performance.now(), c = cells[i], B = P.bands[c.band], F = S(i).far, rng = mulberry(c.seed * 13 + 2), r = () => rng();
    const top = (x, z) => rockTop(F, x, z, groundAt(x, z)), items = {}, big = [], A = { heads: F.heads.map(({ x, y, z, r: rr }) => ({ x, y, z, r: rr })), holes: F.holes.slice(), anemones: [], sand: [], ledges: F.ledges.map(({ x, y, z, r: rr }) => ({ x, y, z, r: rr })), caves: F.caves.slice() };
    const colour = (key, depth) => { const pal = P.pal[key] ?? PAL[CORAL_KINDS[key].pal], col = pal[(r() * pal.length) | 0].clone(); col.getHSL(_hsl); col.setHSL((_hsl.h + (r() - 0.5) * 0.03 + 1) % 1, _hsl.s, clamp01(_hsl.l + (r() - 0.5) * 0.06 - (depth > 40 ? 0.03 : 0))); return col; };
    const Pl = placer({ rng, R: reefRecipe('patch', c.seed), top, items, anchors: A, big, patches: null, colour });
    const W = {}, dmin = B.depth[0], dmax = B.depth[1];
    const at = (a, s) => ({ x: c.x + c.tx * a + c.nx * s, z: c.z + c.tz * a + c.nz * s });
    const n = Math.round(B.cover * c.w * c.l / 100);
    let k = 0;
    for (; k < n; k++) {
      if ((k & 15) === 15) yield;
      const p = at((r() - 0.5) * c.w, (r() - 0.5) * c.l), g = top(p.x, p.z), d = -g;
      if (d < dmin || d > dmax) continue;
      if (B.onHeads && g < F.lowest + B.onHeads && g < -13) { if (B.sand && A.sand.length < 12 && r() < 0.15) A.sand.push({ x: p.x, z: p.z, r: 3 + r() * 3 }); continue; }
      Pl.grow(p.x, p.z, B.exposure ?? 0.5, { weights: bandWeights(P, B, d, W) });
    }
    // the sand between the lagoon's heads: rubble, sea grass and pens, now and then a small colony
    if (B.sandCover) {
      const m = Math.round(B.sandCover * c.w * c.l / 100);
      for (let q = 0; q < m; q++) { if ((q & 15) === 15) yield; const p = at((r() - 0.5) * c.w, (r() - 0.5) * c.l), g = top(p.x, p.z); if (-g < dmin || -g > dmax || g >= F.lowest + B.onHeads || g >= -13) continue; Pl.cluster(pickW(B.sandKinds, r()) ?? 'rubble', p.x, p.z); }
      yield;
    }
    // sand patches between the coral (garden eels, rays)
    for (let s = 0; s < (B.sand ?? 0) && A.sand.length < 12; s++) { const p = at((r() - 0.5) * c.w, (r() - 0.5) * c.l), g = groundAt(p.x, p.z); if (-g > dmin && -g < dmax && Pl.occFree(p.x, p.z, 3)) A.sand.push({ x: p.x, z: p.z, r: 3 + r() * 3 }); }
    yield;
    const stand = (f) => { const ux = f.nx * 0.45, uy = f.ny * 0.45 + 0.55, uz = f.nz * 0.45, l = Math.hypot(ux, uy, uz); return { x: ux / l, y: uy / l, z: uz / l }; };
    // giant sea fans and black coral standing out of the wall face, across the current
    const faces = F.face;
    for (let q = 0; q < (B.fans ?? 0) && faces.length; q++) {
      const f = faces[(r() * faces.length) | 0]; if (-f.y < dmin || -f.y > dmax) continue;
      const deep = -f.y > 45, key = deep && r() < 0.35 ? 'black' : r() < 0.8 ? 'fan' : 'whip';
      Pl.put(key, f.x, f.z, { y: f.y, up: stand(f), free: true, occ: false, s: key === 'fan' ? 0.85 + r() * 0.45 : 0.8 + r() * 0.3, ry: Math.atan2(-f.nz, f.nx) });
    }
    yield;
    // the outcrops' flanks: crusts, sponges, whips; sun corals on their shaded undersides
    for (const h of F.heads) {
      if (!h.R) continue;
      const Rr = h.R, o = h.out, m = 4 + ((r() * 5) | 0);
      for (let q = 0; q < m; q++) {
        let dx = o.nx + (r() - 0.5) * 1.4, dy = (r() - 0.35) * 1.4, dz = o.nz + (r() - 0.5) * 1.4; const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
        const x = Rr.x + dx * Rr.sx * 0.95, y = Rr.y + dy * Rr.sy * 0.95, z = Rr.z + dz * Rr.sz * 0.95; if (-y < dmin) continue;
        const key = dy < -0.3 ? 'cup' : pickW({ encrust: 3, coralline: 1, tube: 1, whip: -y > 20 ? 1.2 : 0.3, fan: 0.8, zoanthid: -y < 20 ? 1 : 0 }, r());
        const upv = key === 'fan' || key === 'whip' || key === 'tube' ? stand({ nx: dx, ny: dy, nz: dz }) : { x: dx, y: dy, z: dz };
        Pl.put(key, x, z, { y, up: upv, occ: false, free: key === 'fan', s: key === 'fan' ? 0.6 + r() * 0.4 : undefined, ry: key === 'fan' ? Math.atan2(-dz, dx) : undefined });
      }
      yield;
    }
    yield;
    // the overhangs: sun corals and black coral hanging under them, fans on the lip, crust on top
    for (const L of F.ledges) {
      const s = L.slab; if (!s) continue;
      const down = { x: s.hx * 0.25, y: -1, z: s.hz * 0.25 };
      for (let q = 0; q < 9; q++) { const a = (r() - 0.5) * s.sx * 1.4, o = (0.1 + r() * 0.75) * s.sz; Pl.put('cup', s.x + s.ax * a + s.hx * o, s.z + s.az * a + s.hz * o, { y: s.y - s.sy * 0.8, up: down, occ: false, s: 0.6 + r() * 0.6 }); }
      for (let q = 0; q < 2; q++) { const a = (r() - 0.5) * s.sx, o = 0.7 * s.sz; Pl.put('black', s.x + s.ax * a + s.hx * o, s.z + s.az * a + s.hz * o, { y: s.y - s.sy * 0.7, up: { x: s.hx * 0.4, y: -1, z: s.hz * 0.4 }, occ: false, free: true, s: 0.6 + r() * 0.3 }); }
      for (let q = 0; q < 2; q++) { const a = (r() - 0.5) * s.sx * 1.2, o = 0.88 * s.sz; Pl.put('fan', s.x + s.ax * a + s.hx * o, s.z + s.az * a + s.hz * o, { y: s.y + s.sy * 0.3, up: { x: s.hx * 0.3, y: 1, z: s.hz * 0.3 }, occ: false, free: true, s: 0.7 + r() * 0.4, ry: Math.atan2(-s.hz, s.hx) }); }
      for (let q = 0; q < 4; q++) { const a = (r() - 0.5) * s.sx * 1.2, o = (r() - 0.2) * s.sz * 0.8; Pl.put(r() < 0.5 ? 'encrust' : 'plate', s.x + s.ax * a + s.hx * o, s.z + s.az * a + s.hz * o, { y: s.y + s.sy * 0.85, up: { x: 0, y: 1, z: 0 }, occ: false }); }
    }
    // the region draws its small kinds in one variant (fewer pools, fewer calls)
    for (const key in items) if (P.one.has(key) && items[key].length > 1) items[key] = [items[key].flat()];
    const sph = big.map((b) => ({ x: b.x, y: b.y, z: b.z, r: b.r }));
    return { items, sph, anchors: A, count: Pl.count, buildMs: performance.now() - t0 };
  }

  // ---- tiers ----
  function setFar(i, F) { const s = S(i); s.far = F; s.tier = 1; s.sph = F.sph.slice(); rocks.add('f' + i, { rock: F.rock, lump: F.lump }); live.add(i); stats.far++; }
  function setNear(i, Nr) { const s = S(i); s.near = Nr; s.tier = 2; coral.add('n' + i, Nr.items); s.sph = s.far.sph.concat(Nr.sph); stats.near++; stats.buildMs = Nr.buildMs; }
  function downgrade(i) { const s = st[i]; if (s.job) { s.job.cancelled = true; s.job = null; } if (s.tier < 2) return; coral.remove('n' + i); s.near = null; s.tier = 1; s.sph = s.far.sph.slice(); stats.near--; }
  function drop(i) { const s = st[i]; downgrade(i); if (s.tier >= 1) { rocks.remove('f' + i); s.far = null; s.tier = 0; s.sph = []; stats.far--; } live.delete(i); }

  // ---- streaming ----
  const _cam = new V3(); let lfx = 1e9, lfz = 1e9, lcy = 1e9, lcx = 1e9, lcz = 1e9, scanT = 0;
  function scan(fx, fz, cx, cy, cz) {
    lfx = fx; lfz = fz; lcx = cx; lcy = cy; lcz = cz; scanT = 0;
    for (const i of [...live]) { const c = cells[i]; if (planDist(c, fx, fz) > farR + 60) drop(i); else if (st[i].tier === 2 && dist3(i, cx, cy, cz) > nearR + 30) downgrade(i); }
    pend.length = 0; const seen = new Set();
    const a0 = Math.floor((fx - farR - 150) / BK), a1 = Math.floor((fx + farR + 150) / BK), b0 = Math.floor((fz - farR - 150) / BK), b1 = Math.floor((fz + farR + 150) / BK);
    for (let a = a0; a <= a1; a++) for (let b = b0; b <= b1; b++) {
      const l = buckets.get(bkey(a, b)); if (!l) continue;
      for (const i of l) {
        if (seen.has(i)) continue; seen.add(i);
        const c = cells[i], d = planDist(c, fx, fz); if (d > farR) continue;
        const s = S(i), d3 = dist3(i, cx, cy, cz), want = d3 < nearR ? 2 : 1;
        if (s.tier < want && !s.job) pend.push({ i, want, d: want === 2 ? d3 : d + nearR });
      }
    }
    pend.sort((p, q) => p.d - q.d); stats.pending = pend.length;
  }
  function nextJob() {
    while (pend.length) {
      const p = pend.shift(), s = st[p.i];
      if (s.tier >= p.want || s.job) continue;
      if (s.tier === 0) {
        const j = { i: p.i, d: p.d, kind: 'far', gen: farGen(p.i), done(F) { s.job = null; setFar(p.i, F); if (p.want === 2) pend.unshift(p); } };
        s.job = j; return j;
      }
      if (kitGenQ) { pend.unshift(p); return { i: -1, d: p.d, gen: kitGenQ, done() { kitGenQ = null; stats.kitReady = true; } }; }
      const j = { i: p.i, d: p.d, kind: 'near', gen: nearGen(p.i), done(Nr) { s.job = null; setNear(p.i, Nr); } };
      s.job = j; return j;
    }
    return null;
  }
  function seekSite(s) {   // onto the highest ground near its place (the lagoon's sites: a coral head)
    let bx = s.x, bz = s.z, by = -Infinity;
    for (let x = -s.seek; x <= s.seek; x += 25) for (let z = -s.seek; z <= s.seek; z += 25) { if (x * x + z * z > s.seek * s.seek) continue; const g = groundAt(s.x + x, s.z + z); if (g > by && g < -4) { by = g; bx = s.x + x; bz = s.z + z; } }
    s.x = bx; s.z = bz; s.y = by; s.sought = true;
  }
  function siteCells(site) { const out = []; for (const i of live) if (planDist(cells[i], site.x, site.z) < site.r) out.push(i); return out; }
  function siteNeeds(site) {   // every cell the plan has round the site is built near
    let n = 0; const a = Math.floor(site.x / BK), b = Math.floor(site.z / BK);
    for (let p = a - 1; p <= a + 1; p++) for (let q = b - 1; q <= b + 1; q++) for (const i of buckets.get(bkey(p, q)) ?? []) if (planDist(cells[i], site.x, site.z) < site.r) { n++; if (!st[i] || st[i].tier < 2) return -1; }
    return n;
  }
  function loadSite(site) {
    const A = { heads: [], holes: [], anemones: [], sand: [], ledges: [], caves: [] };
    for (const i of siteCells(site)) { const Nr = st[i].near; if (!Nr) continue; for (const k in A) for (const q of Nr.anchors[k]) if (Math.hypot(q.x - site.x, q.z - site.z) < site.r + 10) A[k].push(q); }
    if (!A.heads.length) return false;   // bare ground (sand, the deep face): no reef life here
    const thinL = (list, n) => (list.length <= n ? list : Array.from({ length: n }, (_, k) => list[Math.floor(k * list.length / n)]));
    const near = (q) => Math.hypot(q.x - site.x, q.z - site.z);
    A.heads.sort((p, q) => near(p) - near(q));
    site.anchors = { ...A, heads: thinL(A.heads, LIFE_HEADS), anemones: thinL(A.anemones, LIFE_ANEM) };
    site.features = {}; site.group = group; site.state = 'in'; site.loaded = true; stats.sites++;
    for (const f of loadFns) f(site);
    return true;
  }
  function unloadSite(site) { if (site.state === 'in') { for (const f of unloadFns) f(site); stats.sites--; } site.state = 'out'; site.loaded = false; site.anchors = null; site.features = null; site.group = null; }

  const api = {
    zone, group, stats, regionReef: true,
    get sites() { return sites; },
    get ready() { return !!M; },
    onLoad(fn) { loadFns.push(fn); }, onUnload(fn) { unloadFns.push(fn); },
    /** dt, focus {x, z} (the boat or the diver), camera (near tier and LOD; the focus at sea level without one), diver (unused) */
    update(dt, focus, camera) {
      if (disposed) return;
      const t0 = performance.now();
      if (!M && !init()) return;
      if (!cells.length) return;
      if (camera) camera.getWorldPosition(_cam); else _cam.set(focus.x, 0, focus.z);
      scanT += dt || 0;
      if (Math.hypot(focus.x - lfx, focus.z - lfz) > 5 || Math.hypot(_cam.x - lcx, _cam.y - lcy, _cam.z - lcz) > 4 || scanT > 0.6) scan(focus.x, focus.z, _cam.x, _cam.y, _cam.z);
      if (job || pend.length) {
        const d = job ? job.d : pend[0].d, ms = frameBudget.take('corals:' + zone.id, budget, { d }), tb = performance.now();   // lod.js: the frame's one build ledger
        while (performance.now() - tb < ms) {
          if (!job) { job = nextJob(); if (!job) break; }
          const ts = performance.now(), res = job.gen.next(), dtS = performance.now() - ts; stats.steps++;
          const what = job.i < 0 ? 'kit' : job.kind + ' ' + cells[job.i].band;
          if (dtS > stats.stepMs) { stats.stepMs = dtS; stats.stepAt = what; }
          if (dtS > 4) (stats.slow ??= []).push(what + ' ' + dtS.toFixed(1));
          if (res.done) { const j = job; job = null; if (!j.cancelled) j.done(res.value); }
          else if (job.cancelled) job = null;
        }
        frameBudget.spend('corals:' + zone.id);
        stats.building = job ? (job.i < 0 ? 'kit' : cells[job.i].id) : null; stats.pending = pend.length;
      }
      // the dive sites: reef life once the coral round them is built, gone when the focus leaves
      for (const s of sites) {
        let d = Math.hypot(s.x - focus.x, s.z - focus.z);
        if (s.seek && !s.sought && d < loadR + s.seek + 200) { seekSite(s); d = Math.hypot(s.x - focus.x, s.z - focus.z); }
        if (s.state === 'in' && d > dropR) unloadSite(s);
        else if (s.state === 'out' && d < loadR && siteNeeds(s) > 0) { if (!loadSite(s)) s.state = 'bare'; }
        else if (s.state === 'bare' && d > dropR) s.state = 'out';
      }
      if (camera) { coral.refresh(camera, dt || 0); rocks.refresh(camera, dt || 0); }
      const ms = performance.now() - t0; stats.cpuMs = ms; stats.cpuAvg += (ms - stats.cpuAvg) * 0.05;
    },
    /** build everything wanted round this focus now, synchronously (tests and loading screens) */
    finish(focus, camera) { if (!M && !init()) return; if (camera) camera.getWorldPosition(_cam); else _cam.set(focus.x, 0, focus.z); scan(focus.x, focus.z, _cam.x, _cam.y, _cam.z); for (;;) { if (!job) job = nextJob(); if (!job) break; const res = job.gen.next(); if (res.done) { const j = job; job = null; if (!j.cancelled) j.done(res.value); } } },
    collide(p, rad = 0.45) {
      if (!cells) return false; let hit = false;
      for (const i of live) {
        const c = cells[i]; if (planDist(c, p.x, p.z) > 12) continue;
        for (const q of st[i].sph) {
          const dx = p.x - q.x, dy = p.y - q.y, dz = p.z - q.z, rr = q.r + rad, d2 = dx * dx + dy * dy + dz * dz;
          if (d2 < rr * rr && d2 > 1e-8) { const k = rr / Math.sqrt(d2); p.x = q.x + dx * k; p.y = q.y + dy * k; p.z = q.z + dz * k; hit = true; }
        }
      }
      return hit;
    },
    solidTop(x, z, h) {
      if (!cells) return h;
      for (const i of live) { if (planDist(cells[i], x, z) > 12) continue; for (const q of st[i].sph) { const d2 = (x - q.x) ** 2 + (z - q.z) ** 2; if (d2 < q.r * q.r) h = Math.max(h, q.y + Math.sqrt(q.r * q.r - d2)); } }
      return h;
    },
    /** tests: the live cells ({ id, band, tier, outcrops, overhangs, kinds: colonies by kind }) and one outcrop's collider */
    _cells() { const o = []; for (const i of live) { const s = st[i], k = {}; if (s.near) for (const key in s.near.items) k[key] = s.near.items[key].reduce((a, l) => a + l.length, 0); o.push({ id: cells[i].id, band: cells[i].band, tier: s.tier, outcrops: s.far?.nOut ?? 0, overhangs: s.far?.nOvh ?? 0, kinds: k }); } return o; },
    _outcrop() { for (const i of live) { const q = st[i].far?.outc?.[0]; if (q) return q; } return null; },
    measure() { return { tris: coral.stats.tris + rocks.stats.tris, full: coral.fullTris() + rocks.fullTris(), items: coral.count() + rocks.count() }; },
    /** the instanced meshes this reef draws now (tests: calls and triangles of a view) */
    drawn() { const out = []; group.traverse((o) => { if (o.isInstancedMesh && o.visible && o.count > 0) out.push(o); }); return out; },
    dispose() {
      disposed = true;
      for (const s of sites) unloadSite(s);
      if (job) job.cancelled = true; job = null; pend.length = 0;
      coral.dispose(); rocks.dispose(); group.parent?.remove(group); live.clear();
      if (st) st.fill(null);
    },
  };
  return api;
}
