// Tidewright reef: coral and reef structure, built by code (seeded, so every load is the same reef).
//
// Two halves, both called from world.js:
//   planReef(ctx)        -> plan. Analytic terrain shaping for the fore reef: a reef crest just under the surface,
//                           spur-and-groove ridges with sand channels, and a drop-off wall. world.js folds
//                           plan.relief() into its terrain height and plan.paint() into its terrain colours.
//   buildReef(plan, ctx) -> reef. Rock heads (bommies), patch reefs, a swim-through arch, a small cave in the wall,
//                           ledges and overhangs, and about 20 kinds of coral, sponge and reef dwellers placed by zone.
//                           Registers the solid heads with plan.solidTop() (world.groundAt includes them).
//                           Instances draw through LodInstances (near full detail, far low detail, culled);
//                           call reef.setView(camera) so update() can refresh it.
//   buildReefFor(zone, ctx) -> outer reef for an atlas zone ('reef-atoll', 'reef-cays'): seeded dive sites with their
//                           own personality, built stepwise in a ms budget, streamed by distance, disposable.
//
// reef.update(dt, playerPos) animates the parts that react to the diver (feather dusters, giant clams).
// reef.collide(p, radius) pushes a point out of the 3D rock (arch, cave, ledges, overhangs) that a height field
// cannot describe; reef.solidAt(x, y, z) says whether a point is inside it (the camera boom).
// reef.anchors lists places for reef life (see the schema at the end of buildReef).
import * as THREE from 'three';
import { makeToonMaterial, SHARED } from './shared.js';
import { ISLANDS as ISLANDS_REF } from './atlas.js';

const V3 = THREE.Vector3, TAU = Math.PI * 2;
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const C = (h) => new THREE.Color(h);
// Reef zoning numbers (Phase 9, workstream D: zones from beach to wall, sand halos, the crest line for the surf)
export const REEFZONE = {
  haloW: [2.2, 0.55],   // sand halo round a lagoon head or patch reef: width in m = base + this times the head's radius
  haloPaint: 0.85,      // how far the halo paints the floor toward clean sand (0..1)
  haloGrass: 0.3,       // no turtle grass where the halo is at least this strong (reef.js and world.js scenery)
  crestS: -19,          // the crest top sits this many m landward of the fore-reef edge (see foreReef: hC peaks at s = -19)
  crestPhi: [2.7, 4.3],     // the crest runs along this arc of the reef frame (radians; PI faces the open sea)
  crestW: 0.6,          // crestLine() keeps only points where the fore-reef shaping is at least this strong
  crestStep: 2,         // spacing of crestLine() points, m
};

// ---------- seeded random + gradient noise (own tables, independent of world.js) ----------
function mulberry(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const PERM = (() => { const r = mulberry(4242), p = [...Array(256).keys()]; for (let i = 255; i > 0; i--) { const j = (r() * (i + 1)) | 0; [p[i], p[j]] = [p[j], p[i]]; } return Uint8Array.from([...p, ...p]); })();
const GX = [1, -1, 1, -1, 0.7071, -0.7071, 0.7071, -0.7071], GY = [1, 1, -1, -1, 0.7071, 0.7071, -0.7071, -0.7071];
const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
function N(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, X = xi & 255, Y = yi & 255;
  const u = fade(xf), v = fade(yf);
  const a = PERM[PERM[X] + Y] & 7, b = PERM[PERM[X] + Y + 1] & 7, c = PERM[PERM[X + 1] + Y] & 7, d = PERM[PERM[X + 1] + Y + 1] & 7;
  const n00 = GX[a] * xf + GY[a] * yf, n10 = GX[c] * (xf - 1) + GY[c] * yf, n01 = GX[b] * xf + GY[b] * (yf - 1), n11 = GX[d] * (xf - 1) + GY[d] * (yf - 1);
  return (n00 + u * (n10 - n00) + v * (n01 + u * (n11 - n01) - (n00 + u * (n10 - n00)))) * 1.35;
}

// =====================================================================================================
// Plan: terrain shaping of the fore reef
// =====================================================================================================
// Frame: elliptical polar coordinates around the reef centre. phi = 0 points +z (north), PI points south (open sea).
// s = metres seaward of the reef edge, u = metres along it. The fore reef (crest, spurs, wall) faces south,
// in the sector phi 2.6..4.3 (the crest line for the surf: REEFZONE.crestPhi); the wreck lies outside it, to the south-east.
export function planReef({ REEF, wreck, baseHeight, reefMask }) {
  const cx = REEF.x, cz = REEF.z, RX = REEF.rx, RZ = REEF.rz;
  const BB = { x0: cx - RX * 2.4, x1: cx + RX * 1.9, z0: cz - RZ * 3.0, z1: cz + RZ * 1.2 };   // covers all of weightAt > 0, so no terrain step at the box edge
  const F = { s: 0, u: 0, phi: 0, w: 0, sw: 0, sp: 0 };
  const edgeAt = (phi) => 1.0 + 0.06 * N(phi * 2.1 + 5.3, 1.7) + 0.025 * N(phi * 7.3 + 1.1, 4.2);
  const RmAt = (phi) => Math.hypot(RX * Math.sin(phi), RZ * Math.cos(phi));
  const sectorW = (phi) => sm(2.6, 2.95, phi) * (1 - sm(3.95, 4.3, phi));
  function frame(x, z) {
    const ex = (x - cx) / RX, ez = (z - cz) / RZ, rho = Math.hypot(ex, ez);
    let phi = Math.atan2(ex, ez); if (phi < 0) phi += TAU;
    F.phi = phi; F.s = (rho - edgeAt(phi)) * RmAt(phi); F.u = phi * 50; F.w = sectorW(phi);
    F.sw = F.s - 1.6 * N(F.u * 0.11 + 13, 2.7);
    return F;
  }
  function pointAt(phi, s, out) { const rho = edgeAt(phi) + s / RmAt(phi); out.x = cx + RX * rho * Math.sin(phi); out.z = cz + RZ * rho * Math.cos(phi); return out; }
  const spurP = (u, s) => 0.5 + 0.5 * Math.cos(TAU * (u + 3.5 * N(u * 0.035 + 2.2, s * 0.04 + 6.1)) / 9.5);
  const wallBase = (u) => -15 + 1.2 * N(u * 0.05 + 9, 5.5);
  const wreckFade = (x, z) => sm(wreck.padR + 16, wreck.padR + 32, Math.hypot(x - wreck.x, z - wreck.z));

  // the arch stands in a sand bowl in the back reef; pick the flattest spot of the right depth
  const arch = { x: cx, z: cz, r: 9, floor: -7.8, ang: 0 };
  {
    let best = Infinity;
    for (let x = cx - RX * 0.7; x <= cx + RX * 0.7; x += 3) for (let z = cz - RZ * 0.35; z <= cz + RZ * 0.6; z += 3) {
      if (reefMask(x, z) < 0.6) continue;
      frame(x, z); if (F.w > 0.05 && F.s > -40) continue;
      const h = baseHeight(x, z); if (h < -7 || h > -3.2) continue;
      let sl = 0; for (let k = 0; k < 6; k++) { const a = k / 6 * TAU; sl += Math.abs(baseHeight(x + Math.sin(a) * 6, z + Math.cos(a) * 6) - h); }
      const score = sl + Math.abs(h + 4.6) * 0.8 + Math.hypot(x - (cx - 8), z - (cz - 10)) * 0.05;
      if (score < best) { best = score; arch.x = x; arch.z = z; }
    }
    arch.ang = 0.6;   // axis of the span (radians about +y)
  }
  // the cave sits at the foot of the wall, near the middle of the fore reef
  const cave = { phi: 3.32, x: 0, z: 0, y: 0, nx: 0, nz: -1, base: -15 };
  {
    const p = pointAt(cave.phi, 0, {});
    const sw0 = 1.6 * N(cave.phi * 50 * 0.11 + 13, 2.7);   // wall wiggle at this u (s offset)
    pointAt(cave.phi, sw0 + 6.6, p); cave.x = p.x; cave.z = p.z;
    const ex = Math.sin(cave.phi) / RX, ez = Math.cos(cave.phi) / RZ, l = Math.hypot(ex, ez); cave.nx = ex / l; cave.nz = ez / l;
    cave.base = wallBase(cave.phi * 50);
  }

  function foreReef(x, z, natural) {   // target height in the fore-reef frame (F must be set)
    const s = F.s, u = F.u, sc = Math.min(s, 0);
    const gap = sm(0.28, 0.5, N(u * 0.045 + 11, 3.3));
    const crestTop = mix(-1.3 + 0.3 * N(u * 0.08 + 7, 3.1), -3.0, gap);
    const hC = crestTop - 0.1 * (s + 19) * (s + 19);
    const L = (sc < -16 ? -2.7 - 0.25 * (-16 - sc) : mix(-2.7, -6.6, (sc + 16) / 16)) + 0.35 * N(x * 0.2, z * 0.2);
    const sp = sm(0.38, 0.68, spurP(u, sc)); F.sp = sp;
    const gd = (2.1 + 0.4 * N(u * 0.3, sc * 0.2 + 3)) * sm(-17.5, -14, sc);
    let h = Math.max(hC, mix(L - gd, L, sp));
    const sw = F.sw;
    if (sw > 0) {
      const B = wallBase(u);
      h = mix(h, B, sm(0, 5.5, sw));
      if (sw > 5.5) h = Math.min(B - 0.12 * (sw - 5.5), natural);
    }
    return h;
  }
  function weightAt(x, z) { return F.w * sm(-30, -22, F.s) * (1 - sm(60, 80, F.s)) * wreckFade(x, z); }

  const plan = {
    REEF, arch, cave, frame, pointAt, spurP, wallBase, sectorW, weightAt, edgeAt, RmAt,
    // terrain height with the fore reef and the arch bowl folded in (h = the natural height)
    relief(x, z, h) {
      if (x < BB.x0 || x > BB.x1 || z < BB.z0 || z > BB.z1) return h;
      let r = h;
      const ex = (x - cx) / RX, ez = (z - cz) / RZ;
      if (ez < -0.25 && ez * ez + ex * ex > 0.09) {   // only the southern fore reef is shaped
        frame(x, z);
        const w = weightAt(x, z);
        if (w > 0) r = Math.min(mix(h, foreReef(x, z, h), w), -1.15);
      }
      const da = Math.hypot(x - arch.x, z - arch.z);
      if (da < arch.r + 1) r = Math.min(r, mix(arch.floor + 0.25 * N(x * 0.3, z * 0.3), r, sm(5, arch.r, da)));
      return r;
    },
    // terrain colour tweaks (called before world.js fades colour with depth)
    paint(x, z, h, ny, out) {
      if (halos) { const hv = halos(x, z); if (hv > 0) out.lerp(SAND, hv * REEFZONE.haloPaint); }   // bare sand ring round each head (grazing halo)
      if (x < BB.x0 || x > BB.x1 || z < BB.z0 || z > BB.z1) return;
      const da = Math.hypot(x - arch.x, z - arch.z);
      if (da < arch.r) out.lerp(SAND, (1 - sm(4, arch.r, da)) * 0.7);
      if ((z - cz) / RZ > -0.25) return;
      frame(x, z); const w = weightAt(x, z); if (w <= 0.01) return;
      const s = F.s, sp = sm(0.38, 0.68, spurP(F.u, Math.min(s, 0)));
      const groove = (1 - sp) * sm(-16, -13, s) * (1 - sm(-1.5, 0.5, F.sw));
      out.lerp(SAND, groove * 0.85 * w);
      out.lerp(CORALLINE, sp * sm(-16, -12, s) * (1 - sm(-1, 1, F.sw)) * 0.25 * w * (0.5 + 0.5 * N(x * 0.3, z * 0.3)));
      out.lerp(CREST, sm(-25, -20, s) * (1 - sm(-17, -14, s)) * 0.35 * w);
      out.lerp(SAND_DEEP, sm(5.5, 8, F.sw) * 0.55 * w);
    },
    // solid rock heads on top of the terrain (set by buildReef); world.groundAt = max(terrain, heads)
    solidTop(x, z, h) { return solids ? solids(x, z, h) : h; },
    // the crest line, for the surf (workstream C): points along the top of the crest, landward edge of the spurs,
    // { x, z, y: crest top height, gap: 0..1 (1 = a surge channel, no breaking), nx, nz: unit normal toward open sea }
    crestLine(step = REEFZONE.crestStep) {
      const pts = [], p = {}; step = Math.max(0.25, Number(step) || REEFZONE.crestStep);
      for (let phi = REEFZONE.crestPhi[0]; phi <= REEFZONE.crestPhi[1] + 1e-9; phi += step / RmAt(phi)) {
        pointAt(phi, REEFZONE.crestS, p); frame(p.x, p.z); if (weightAt(p.x, p.z) < REEFZONE.crestW) continue;
        const u = phi * 50, gap = sm(0.28, 0.5, N(u * 0.045 + 11, 3.3));
        const ex = Math.sin(phi) / RX, ez = Math.cos(phi) / RZ, l = Math.hypot(ex, ez);
        pts.push({ x: p.x, z: p.z, y: plan.relief(p.x, p.z, baseHeight(p.x, p.z)), gap, nx: ex / l, nz: ez / l });
      }
      return pts;
    },
    // sand halo strength 0..1 at (x, z): 1 on the bare ring round a head, fading at its rim (set by buildReef)
    halo(x, z) { return halos ? halos(x, z) : 0; },
  };
  let solids = null, halos = null;
  plan.setSolids = (fn) => { solids = fn; };
  plan.setHalos = (fn) => { halos = fn; };
  return plan;
}
const SAND = C('#f3e2b8'), SAND_DEEP = C('#d8cfb4'), CORALLINE = C('#d99aa6'), CREST = C('#c9b48a');

// =====================================================================================================
// Geometry building
// =====================================================================================================
const _v = new V3(), _gc = new THREE.Color();
const gray = (v) => _gc.setRGB(v, v, v);
class GB { // flat-shaded triangles with colour, tint weight (how much the instance colour applies), sway weight, anim tag
  constructor(seed = 1) { this.p = []; this.c = []; this.t = []; this.w = []; this.a = []; this.rng = mulberry(seed); }
  add(geo, m, color, o = {}) {
    const g = geo.index ? geo.toNonIndexed() : geo, P = g.attributes.position, n = P.count / 3;
    const tri = this._tri || (this._tri = new Float32Array(27));
    for (let t = 0; t < n; t++) {
      const j = o.jitter ? 1 + (this.rng() - 0.5) * o.jitter : 1;
      for (let k = 0; k < 3; k++) {
        _v.fromBufferAttribute(P, t * 3 + k); if (m) _v.applyMatrix4(m);
        const c = typeof color === 'function' ? color(_v, k) : color;
        const q = k * 9;
        tri[q] = _v.x; tri[q + 1] = _v.y; tri[q + 2] = _v.z; tri[q + 3] = c.r * j; tri[q + 4] = c.g * j; tri[q + 5] = c.b * j;
        tri[q + 6] = typeof o.tint === 'function' ? o.tint(_v) : (o.tint ?? 1);
        tri[q + 7] = typeof o.sway === 'function' ? o.sway(_v) : (o.sway ?? 0);
        tri[q + 8] = o.anim ?? 0;
      }
      this._push(tri, 0); this._push(tri, 1); this._push(tri, 2);
      if (o.double) { this._push(tri, 0); this._push(tri, 2); this._push(tri, 1); }
    }
    return this;
  }
  _push(tri, k) { const q = k * 9; this.p.push(tri[q], tri[q + 1], tri[q + 2]); this.c.push(tri[q + 3], tri[q + 4], tri[q + 5]); this.t.push(tri[q + 6]); this.w.push(tri[q + 7]); this.a.push(tri[q + 8]); }
  tri(g, a, b, c, k = 1) { for (const o of [a, b, c]) { this.p.push(g[o], g[o + 1], g[o + 2]); this.c.push(g[o + 3] * k, g[o + 4] * k, g[o + 5] * k); this.t.push(1); this.w.push(0); this.a.push(0); } }
  get tris() { return this.p.length / 9; }
  geometry(extras = true) {
    const g = new THREE.BufferGeometry(), P = new Float32Array(this.p), Nn = new Float32Array(P.length);
    for (let i = 0; i < P.length; i += 9) {   // flat shading: one face normal per triangle
      const ux = P[i + 3] - P[i], uy = P[i + 4] - P[i + 1], uz = P[i + 5] - P[i + 2], vx = P[i + 6] - P[i], vy = P[i + 7] - P[i + 1], vz = P[i + 8] - P[i + 2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      Nn[i] = Nn[i + 3] = Nn[i + 6] = nx; Nn[i + 1] = Nn[i + 4] = Nn[i + 7] = ny; Nn[i + 2] = Nn[i + 5] = Nn[i + 8] = nz;
    }
    g.setAttribute('position', new THREE.BufferAttribute(P, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(Nn, 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.c), 3));
    if (extras) {
      g.setAttribute('aTint', new THREE.BufferAttribute(new Float32Array(this.t), 1));
      g.setAttribute('aSway', new THREE.BufferAttribute(new Float32Array(this.w), 1));
      g.setAttribute('aAnim', new THREE.BufferAttribute(new Float32Array(this.a), 1));
    }
    g.computeBoundingSphere(); return g;
  }
}
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new V3(), _s = new V3();
function mat(x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) { _e.set(rx, ry, rz, 'YXZ'); _q.setFromEuler(_e); return _m.compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz)); }
function tubeGeo(pts, radii, sides = 5, cap = true, flat = 1) {
  if (LQ) sides = Math.min(sides, flat < 0.6 ? 4 : 3);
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
// polar disc / cap: rings x segs, height(t, a), radius(a)
function discGeo(rings, segs, rad, hgt) {
  if (LQ) { rings = Math.max(1, rings - 1); segs = Math.max(6, segs >> 1); }
  const pos = [];
  const P = (t, j) => { const a = (j % segs) / segs * TAU, r = rad(a) * t; return [Math.sin(a) * r, hgt(t, a), Math.cos(a) * r]; };
  for (let i = 0; i < rings; i++) for (let j = 0; j < segs; j++) {
    const t0 = i / rings, t1 = (i + 1) / rings, a = P(t0, j), b = P(t1, j), c = P(t1, j + 1), d = P(t0, j + 1);
    if (i === 0) pos.push(...a, ...b, ...c); else pos.push(...a, ...b, ...c, ...a, ...c, ...d);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); return g;
}
const unitIco0 = new THREE.IcosahedronGeometry(1, 0), unitIco1 = new THREE.IcosahedronGeometry(1, 1);
// LQ: while true, the shape builders below make their cheap far (LOD) version with the same seed and silhouette.
let LQ = false;
const lq = (hi, lo) => (LQ ? lo : hi);

// ---------- coral, sponge and dweller shapes (about 1 m tall at scale 1, base at y = 0) ----------
function staghorn(seed, { trunks = 4, depth = 3, len = 0.42, rad = 0.075, spread = 0.9, up = 0.4, H = 1.4 } = {}) {
  const b = new GB(seed), r = b.rng;
  const grow = (p, dir, l, rd, d) => {
    const e = p.clone().addScaledVector(dir, l);
    b.add(tubeGeo([p, e], [rd, rd * 0.82], d >= 2 ? 4 : 3, d === 0), null, (v) => gray(0.6 + 0.6 * clamp01(v.y / H)), { jitter: 0.08 });
    if (d === 0) return;
    const n = 2 + (r() < 0.3 ? 1 : 0);
    for (let i = 0; i < n; i++) {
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
  const b = new GB(seed), r = b.rng, col = (v) => gray(0.62 + 0.5 * clamp01(v.y / 1.1));
  b.add(tubeGeo([new V3(0, -0.1, 0), new V3(0.02, 0.2, 0), new V3(0, 0.38, 0)], [0.24, 0.2, 0.17], 6, false), null, col, { jitter: 0.06 });
  for (let i = 0; i < arms; i++) {
    const a = i / arms * TAU + (r() - 0.5) * 0.7, el = 0.25 + r() * 0.45, L = 0.8 + r() * 0.5, dx = Math.sin(a), dz = Math.cos(a);
    const p0 = new V3(dx * 0.06, 0.34, dz * 0.06), p1 = p0.clone().add(new V3(dx * L * 0.5, L * 0.5 * Math.tan(el) * 0.6, dz * L * 0.5));
    const p2 = p1.clone().add(new V3(dx * L * 0.5, L * 0.5 * Math.tan(el), dz * L * 0.5));
    b.add(tubeGeo([p0, p1, p2], [0.15, 0.16, 0.15], 6, false, 0.32), null, col, { jitter: 0.06 });
    for (let k = 0, nk = 2 + ((r() * 2) | 0); k < nk; k++) {
      const a2 = a + (k - (nk - 1) / 2) * (0.5 + r() * 0.3), l2 = 0.3 + r() * 0.3;
      const p3 = p2.clone().add(new V3(Math.sin(a2) * l2, l2 * (0.3 + r() * 0.5), Math.cos(a2) * l2));
      b.add(tubeGeo([p2, p3], [0.13, 0.07], 5, true, 0.35), null, col, { jitter: 0.06 });
    }
  }
  return b;
}
function pillarCoral(seed, n = 7) {
  const b = new GB(seed), r = b.rng;
  for (let i = 0; i < n; i++) {
    const a = r() * TAU, d = r() * 0.38, h = 0.6 + r() * 1.1, rad = 0.11 + r() * 0.07, lx = (r() - 0.5) * 0.15, lz = (r() - 0.5) * 0.15;
    const x = Math.sin(a) * d, z = Math.cos(a) * d;
    b.add(tubeGeo([new V3(x, -0.05, z), new V3(x + lx * 0.5, h * 0.5, z + lz * 0.5), new V3(x + lx, h, z + lz)], [rad * 1.1, rad, rad * 0.95], 6, true), null, (v) => gray(0.72 + 0.35 * clamp01(v.y / 1.7)), { jitter: 0.22 });
  }
  return b;
}
function plate(b, y, rr, ox, oz, seed, tilt = 0, ry = 0) {
  const g = new THREE.CylinderGeometry(rr, rr * 0.8, 0.1, lq(20, 8), 1), p = g.attributes.position, v = new V3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); const a = Math.atan2(v.z, v.x), k = 1 + 0.07 * Math.sin(a * 3 + seed) + 0.06 * Math.sin(a * 7 + seed * 2) + 0.04 * Math.sin(a * 13 + seed);
    v.x *= k; v.z *= k; const d = Math.hypot(v.x, v.z) / rr; v.y += 0.08 * rr * d * d + 0.04 * Math.sin(a * 4 + seed) * d; p.setXYZ(i, v.x, v.y, v.z);
  }
  b.add(g, mat(ox, y, oz, tilt, ry, 0), (q) => { const d = Math.hypot(q.x - ox, q.z - oz) / rr; return gray((0.62 + 0.42 * d * d + 0.1 * Math.sin(Math.atan2(q.z - oz, q.x - ox) * 20)) * (q.y > y + 0.02 ? 1 : 0.5)); }, { jitter: 0.18 });
}
function tableCoral(seed, style) {
  const b = new GB(seed), r = b.rng, stalk = (h, rad) => b.add(tubeGeo([new V3(0, -0.1, 0), new V3(0.04, h * 0.5, 0.02), new V3(0, h, 0)], [rad, rad * 0.75, rad * 0.7], 6, false), null, gray(0.55));
  if (style === 0) { stalk(0.55, 0.22); plate(b, 0.55, 1.05, 0, 0, seed); }
  else if (style === 1) { stalk(1.0, 0.2); plate(b, 0.42, 0.95, 0, 0, seed); plate(b, 0.74, 0.68, 0.22, -0.1, seed + 3); plate(b, 1.02, 0.42, -0.12, 0.12, seed + 7); }
  else { // foliose whorl: overlapping tilted plates in a rosette
    for (let i = 0; i < 7; i++) { const a = i / 7 * TAU + r() * 0.4, d = 0.25 + r() * 0.15; plate(b, 0.15 + r() * 0.35, 0.42 + r() * 0.18, Math.sin(a) * d, Math.cos(a) * d, seed + i, -(0.55 + r() * 0.4), a); }
    plate(b, 0.5, 0.32, 0, 0, seed + 11, 0.1, 0);
  }
  return b;
}
const groove = (x, z, f, s) => Math.sin(f * N(x * 1.3 + s, z * 1.3 - s));
function brainCoral(seed, detail, freq, sx = 1) {
  const b = new GB(seed), g = new THREE.IcosahedronGeometry(1, lq(detail, 1)), p = g.attributes.position, v = new V3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).normalize(); v.multiplyScalar(1 + 0.065 * groove(v.x * sx, v.z, freq, seed)); v.y = Math.max(v.y * 0.62, -0.1); v.x *= sx; p.setXYZ(i, v.x, v.y, v.z); }
  b.add(g, null, (q) => gray(0.74 + 0.38 * groove(q.x, q.z, freq, seed) * 1 + 0.14 * q.y), { jitter: 0.04 });
  return b;
}
function boulderCoral(seed, lobes, tall = 0.7) {
  const b = new GB(seed), r = b.rng;
  for (let i = 0; i < lobes; i++) {
    const a = r() * TAU, d = i ? 0.3 + r() * 0.35 : 0, s = i ? 0.38 + r() * 0.3 : 0.6;
    b.add(blobGeo(1, 0.16, seed + i * 3.1, -0.35), mat(Math.sin(a) * d, s * 0.2, Math.cos(a) * d, 0, r() * 6, 0, s, s * tall * (0.9 + r() * 0.4), s), (q) => gray(0.7 + 0.35 * clamp01(q.y)), { jitter: 0.16 });
  }
  return b;
}
function mushroomCoral(seed) {
  const b = new GB(seed);
  b.add(discGeo(2, 18, (a) => 0.5 + 0.04 * Math.sin(a * 3 + seed), (t, a) => 0.09 * (1 - t * t) + 0.02 * Math.abs(Math.sin(a * 9)) * t), null, (q) => gray(0.75 + 0.3 * Math.abs(Math.sin(Math.atan2(q.x, q.z) * 9)) - 0.1 * Math.hypot(q.x, q.z)));
  return b;
}
function bubbleCoral(seed, n = 11) {
  const b = new GB(seed), r = b.rng;
  for (let i = 0; i < n; i++) { const a = r() * TAU, d = r() * 0.32, s = 0.11 + r() * 0.1; b.add(lq(unitIco1, unitIco0), mat(Math.sin(a) * d, s * 0.7 + r() * 0.18 * (1 - d * 2), Math.cos(a) * d, 0, 0, 0, s), (q) => gray(0.9 + 0.25 * q.y), { jitter: 0.12 }); }
  return b;
}
function leatherCoral(seed) {
  const b = new GB(seed);
  b.add(tubeGeo([new V3(0, -0.05, 0), new V3(0.03, 0.18, 0), new V3(0, 0.34, 0)], [0.13, 0.11, 0.12], 6, false), null, gray(0.85), { tint: 0.5, sway: (v) => 0.015 * v.y });
  b.add(discGeo(3, 16, (a) => 0.48 + 0.08 * Math.sin(a * 3 + seed), (t, a) => 0.36 + 0.12 * t - 0.1 * t * t * t + 0.07 * Math.sin(a * 7 + seed) * t * t), null, (q) => gray(0.8 + 0.35 * Math.hypot(q.x, q.z)), { double: true, sway: (v) => 0.02 + 0.07 * Math.hypot(v.x, v.z) });
  return b;
}
function treeSoftCoral(seed) {
  const b = new GB(seed), r = b.rng, H = 0.9;
  const sw = (v) => 0.1 * Math.pow(clamp01(v.y / H), 1.5);
  b.add(tubeGeo([new V3(0, -0.05, 0), new V3(0.03, 0.3, 0), new V3(0, 0.5, 0)], [0.12, 0.1, 0.08], 6, false), null, gray(1.05), { tint: 0.35, sway: sw });
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * TAU + r(), p0 = new V3(0, 0.3 + r() * 0.2, 0), l = 0.3 + r() * 0.2, p1 = p0.clone().add(new V3(Math.sin(a) * l, 0.25 + r() * 0.2, Math.cos(a) * l));
    b.add(tubeGeo([p0, p1], [0.06, 0.04], 4, false), null, gray(1.0), { tint: 0.35, sway: sw });
    for (let k = 0, nk = lq(3, 1); k < nk; k++) b.add(unitIco0, mat(p1.x + (r() - 0.5) * 0.18, p1.y + r() * 0.12, p1.z + (r() - 0.5) * 0.18, 0, r() * 6, 0, 0.07 + r() * 0.04), gray(0.95), { jitter: 0.15, sway: sw });
  }
  return b;
}
function seaWhips(seed, n, candelabra) {
  const b = new GB(seed), r = b.rng, col = (v) => gray(0.75 + 0.3 * clamp01(v.y / 2));
  const rod = (p0, dir, len, rad) => {
    const pts = [], rads = [], bend = (r() - 0.5) * 0.4;
    for (let i = 0, ns = lq(4, 2); i <= ns; i++) { const t = i / ns; pts.push(new V3(p0.x + dir.x * len * t + bend * t * t, p0.y + dir.y * len * t, p0.z + dir.z * len * t + bend * 0.5 * t * t)); rads.push(rad * (1 - 0.6 * t)); }
    b.add(tubeGeo(pts, rads, 3, true), null, col, { sway: (v) => 0.16 * Math.pow(clamp01(v.y / 2.2), 2) });
  };
  if (!candelabra) for (let i = 0; i < n; i++) { const a = r() * TAU, d = r() * 0.15; rod(new V3(Math.sin(a) * d, -0.05, Math.cos(a) * d), new V3(Math.sin(a) * 0.15, 1, Math.cos(a) * 0.15).normalize(), 1.1 + r() * 1.1, 0.035); }
  else {
    rod(new V3(0, -0.05, 0), new V3(0, 1, 0), 0.45, 0.06);
    for (let i = 0; i < n; i++) { const a = i / n * TAU + r() * 0.5; rod(new V3(Math.sin(a) * 0.04, 0.35, Math.cos(a) * 0.04), new V3(Math.sin(a) * 0.35, 1, Math.cos(a) * 0.35).normalize(), 0.7 + r() * 0.8, 0.04); }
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
    b.add(new THREE.BufferGeometry().setFromPoints(pts), m, lat, { double: true, sway: (v) => 0.05 * Math.max(0, v.y - 0.3) });
  };
  one(0, 1); if (two) one(0.7, 0.75);
  b.add(tubeGeo([new V3(0, -0.1, 0), new V3(0, 0.32, 0)], [0.07, 0.05], 4, false), null, gray(0.6));
  return b;
}
function barrelSponge(seed, wide) {
  const b = new GB(seed), w = wide ? 1.35 : 1, h = wide ? 0.8 : 1.15;
  const outer = new THREE.LatheGeometry([[0.24, -0.05], [0.4, 0.2], [0.5, 0.55], [0.48, 0.85], [0.45, 1]].map(([x, y]) => new THREE.Vector2(x * w, y * h)), lq(16, 7));
  const p = outer.attributes.position; for (let i = 0; i < p.count; i++) { _v.fromBufferAttribute(p, i); const k = 1 + 0.07 * Math.cos(Math.atan2(_v.z, _v.x) * 12); p.setXYZ(i, _v.x * k, _v.y, _v.z * k); }
  b.add(outer, null, (v) => gray(0.62 + 0.4 * v.y / h + 0.12 * Math.cos(Math.atan2(v.z, v.x) * 12)), { jitter: 0.05 });
  const inner = new THREE.LatheGeometry([[0.36, 0.98], [0.33, 0.6], [0.05, 0.42]].map(([x, y]) => new THREE.Vector2(x * w, y * h)), lq(16, 7));
  b.add(inner, null, gray(0.3), { double: true });
  return b;
}
function tubeSponge(seed, n) {
  const b = new GB(seed), r = b.rng;
  for (let i = 0; i < n; i++) {
    const a = r() * TAU, d = i ? 0.1 + r() * 0.2 : 0, h = 0.45 + r() * 0.8, rad = 0.08 + r() * 0.06, lean = 0.1 + r() * 0.25;
    const m = mat(Math.sin(a) * d, -0.05, Math.cos(a) * d, lean, a, 0);
    const outer = new THREE.CylinderGeometry(rad, rad * 0.8, h, lq(8, 5), lq(2, 1), true).translate(0, h / 2, 0);
    b.add(outer, m, (v) => gray(0.7 + 0.35 * v.y / 1.2), { jitter: 0.1 });
    b.add(new THREE.CylinderGeometry(rad * 0.8, rad * 0.7, h * 0.7, lq(8, 5), 1, true).translate(0, h * 0.65, 0), m, gray(0.25), { double: true });
  }
  return b;
}
function encrusting(seed, lobed) {
  const b = new GB(seed), k1 = 2 + (seed % 3), k2 = 5 + (seed % 4);
  const rad = (a) => 0.5 * (1 + (lobed ? 0.28 : 0.12) * Math.sin(a * k1 + seed) + 0.12 * Math.sin(a * k2 + seed * 2));
  b.add(discGeo(3, 18, rad, (t, a) => (lobed ? 0.09 : 0.05) * (1 - t * t) + (lobed ? 0.02 * Math.sin(a * 9) * t : 0.015 * Math.sin(a * 17 + t * 9))), null, (q) => gray(0.82 + 0.3 * Math.hypot(q.x, q.z) + (lobed ? 0 : 0.18 * Math.sin(q.x * 40) * Math.sin(q.z * 40))), { jitter: 0.12 });
  return b;
}
function giantClam(seed) {   // two upright valves hinged at the base (aAnim +1 / -1), mantle between them (aAnim 2)
  const b = new GB(seed);
  for (const side of [1, -1]) {
    const g = new THREE.SphereGeometry(1, lq(14, 7), lq(6, 3), 0, Math.PI), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      _v.fromBufferAttribute(p, i);   // half sphere with z >= 0
      const a = Math.atan2(_v.y, _v.x), rim = 1 - clamp01(_v.z * 4);
      let x = _v.x * 0.55, y = (_v.y * 0.5 + 0.5) * 0.62, z = _v.z * 0.24 * side;
      y += rim * 0.05 * Math.abs(Math.sin(a * 5)) * (_v.y > -0.2 ? 1 : 0);
      z += side * 0.03 * Math.sin(a * 10) * (1 - rim);
      p.setXYZ(i, x, Math.max(y, 0), z);
    }
    b.add(g, null, (v) => gray(0.82 + 0.15 * Math.abs(Math.sin(Math.atan2(v.y - 0.3, v.x) * 5))), { tint: 0, anim: side, double: true });
  }
  b.add(discGeo(2, 18, (a) => 0.52 + 0.04 * Math.sin(a * 9), (t, a) => 0.03 * Math.sin(a * 14) * t), mat(0, 0.58, 0, 0, 0, 0, 1, 1, 0.42), (q) => gray(0.75 + 0.35 * Math.abs(Math.sin(q.x * 30)) * Math.abs(Math.sin(q.y * 30))), { tint: 1, anim: 2, double: true });
  return b;
}
function featherDuster(seed) {   // tube (anim 0) + crown (anim 1) that pulls into the tube
  const b = new GB(seed), r = b.rng;
  b.add(new THREE.CylinderGeometry(0.035, 0.045, 0.47, 5, 1).translate(0, 0.21, 0), null, C('#b89a72'), { tint: 0 });
  const top = new V3(0, 0.45, 0);
  for (let i = 0, nf = lq(10, 6); i < nf; i++) {
    const a = i / nf * TAU + r() * 0.2, dx = Math.sin(a), dz = Math.cos(a), c = [], sd = [], hw = [];
    for (let j = 0; j <= 2; j++) { const s = j / 2; c.push(new V3(top.x + dx * 0.2 * s, top.y + 0.2 * s + 0.03 * s * s, top.z + dz * 0.2 * s)); sd.push(new V3(dz, 0, -dx)); hw.push(0.012 + 0.03 * s); }
    b.add(ribbonGeo(c, sd, hw, 0.0), null, (v) => gray(((Math.floor(v.distanceTo(top) * 28) & 1) ? 0.55 : 1.05)), { anim: 1, double: true, sway: (v) => 0.03 * v.distanceTo(top) / 0.28 });
  }
  return b;
}
function turtleGrass(seed) {
  const b = new GB(seed), r = b.rng, dark = C('#3f8a4a'), light = C('#b9e07a'), tc = new THREE.Color();
  for (let i = 0, nb = lq(9, 5); i < nb; i++) {
    const a = r() * TAU, d = r() * 0.35, yaw = r() * TAU, h = 0.4 + r() * 0.55, lx = (r() - 0.5) * 0.5, lz = (r() - 0.5) * 0.5, c = [], sd = [], hw = [];
    for (let j = 0, ns = lq(3, 1); j <= ns; j++) { const s = j / ns; c.push(new V3(Math.sin(a) * d + lx * s * s, s * h, Math.cos(a) * d + lz * s * s)); sd.push(new V3(Math.cos(yaw), 0, -Math.sin(yaw))); hw.push(0.05 * (1 - s * 0.6)); }
    b.add(ribbonGeo(c, sd, hw, 0), null, (v) => tc.copy(dark).lerp(light, clamp01(v.y / 0.9)), { double: true, jitter: 0.12, tint: 0.35, sway: (v) => 0.12 * v.y * v.y });
  }
  return b;
}
function rubble(seed) {
  const b = new GB(seed), r = b.rng;
  for (let i = 0, nb = lq(9, 5); i < nb; i++) { const a = r() * TAU, d = r() * 0.7, yaw = r() * TAU, l = 0.18 + r() * 0.3, x = Math.sin(a) * d, z = Math.cos(a) * d, dx = Math.sin(yaw) * l / 2, dz = Math.cos(yaw) * l / 2;
    b.add(tubeGeo([new V3(x - dx, 0.03, z - dz), new V3(x + dx, 0.05 + r() * 0.05, z + dz)], [0.035 + r() * 0.025, 0.03], 3, true), null, gray(0.85 + r() * 0.2), { jitter: 0.1 }); }
  for (let i = 0; i < 2; i++) { const a = r() * TAU, d = r() * 0.6; b.add(unitIco0, mat(Math.sin(a) * d, 0.02, Math.cos(a) * d, r(), r() * 6, 0, 0.06 + r() * 0.06, 0.04, 0.07), gray(0.78), { jitter: 0.15 }); }
  return b;
}
function rockShape(seed, slab) {
  const b = new GB(seed), r = b.rng;
  if (!slab) b.add(blobGeo(1, 0.3, seed * 1.7, -0.4), null, (v) => gray(0.72 + 0.35 * clamp01(v.y * 0.7 + 0.3)));
  else for (let i = 0; i < 2; i++) b.add(blobGeo(1, 0.22, seed + i * 5, -0.3), mat((r() - 0.5) * 0.4, i * 0.35, (r() - 0.5) * 0.4, 0, r() * 6, 0, 1 - i * 0.35, 0.4, 0.8 - i * 0.2), (v) => gray(0.7 + 0.35 * clamp01(v.y)), { jitter: 0.08 });
  return b;
}
function anemone(seed, carpet) {
  const b = new GB(seed), r = b.rng;
  if (!carpet) {
    b.add(new THREE.CylinderGeometry(0.2, 0.27, 0.3, 8).translate(0, 0.1, 0), null, gray(0.5), { tint: 0.6 });
    for (const [n, rad, h] of LQ ? [[5, 0.07, 0.55], [8, 0.16, 0.5]] : [[8, 0.07, 0.55], [14, 0.16, 0.5]]) for (let i = 0; i < n; i++) {
      const a = i / n * TAU + r(), dx = Math.sin(a), dz = Math.cos(a), hh = h * (0.8 + r() * 0.4);
      b.add(tubeGeo([new V3(dx * rad, 0.2, dz * rad), new V3(dx * (rad + 0.1), 0.2 + hh * 0.55, dz * (rad + 0.1)), new V3(dx * (rad + 0.2), 0.2 + hh, dz * (rad + 0.2))], [0.045, 0.036, 0.02], 3, true), null, (v) => gray(0.7 + (v.y - 0.2) * 1.4), { sway: (v) => 0.14 * Math.pow(Math.max(0, v.y - 0.2) / 0.6, 1.6) });
    }
  } else {
    b.add(discGeo(3, 22, (a) => 0.5 + 0.06 * Math.sin(a * 6 + seed), (t, a) => 0.1 + 0.05 * t * Math.sin(a * 13) - 0.04 * t * t), null, (q) => gray(0.7 + 0.4 * Math.abs(Math.sin(q.x * 25 + q.z * 18))), { double: true, sway: (v) => 0.03 * Math.hypot(v.x, v.z) });
    for (let i = 0, nb = lq(14, 5); i < nb; i++) { const a = r() * TAU, d = 0.1 + r() * 0.36; b.add(unitIco0, mat(Math.sin(a) * d, 0.12, Math.cos(a) * d, 0, 0, 0, 0.045, 0.06, 0.045), gray(1.05), { sway: 0.03 }); }
  }
  return b;
}
function fingerCoral(seed) {
  const b = new GB(seed), r = b.rng;
  for (let i = 0; i < 9; i++) {
    const a = r() * TAU, d = 0.05 + r() * 0.5, h = 0.4 + r() * 0.8, bx = Math.sin(a) * d, bz = Math.cos(a) * d, lean = (r() - 0.5) * 0.4;
    b.add(tubeGeo([new V3(bx, -0.05, bz), new V3(bx + lean * 0.5, h * 0.5, bz), new V3(bx + lean, h, bz + lean * 0.3)], [0.13, 0.12, 0.1], 5, true), null, (v) => gray(0.8 + Math.min(0.5, v.y * 0.5)), { jitter: 0.12 });
  }
  return b;
}
function fireCoral(seed) {
  const b = new GB(seed), r = b.rng;
  for (let i = 0, nb = lq(6, 4); i < nb; i++) {
    const yaw = r() * TAU, ox = (r() - 0.5) * 0.5, oz = (r() - 0.5) * 0.5, h = 0.4 + r() * 0.5, w = 0.15 + r() * 0.15, c = [], sd = [], hw = [];
    for (let j = 0, ns = lq(3, 1); j <= ns; j++) { const s = j / ns; c.push(new V3(ox, -0.05 + s * h, oz)); sd.push(new V3(Math.cos(yaw), 0, -Math.sin(yaw))); hw.push(w * (1 - 0.25 * s) + 0.03 * Math.sin(j * 2.3 + i)); }
    b.add(ribbonGeo(c, sd, hw, 0), null, (v) => gray(0.75 + 0.5 * clamp01(v.y / 0.9)), { double: true, jitter: 0.1 });
  }
  return b;
}

// ---------- materials ----------
const COLOR_V = `
#if defined( USE_COLOR ) || defined( USE_INSTANCING_COLOR )
  vColor = vec3( 1.0 );
#endif
#ifdef USE_COLOR
  vColor *= color;
#endif
#ifdef USE_INSTANCING_COLOR
  vColor.xyz *= mix( vec3( 1.0 ), instanceColor.xyz, aTint );
#endif`;
// Swell: one travelling wave across the reef (from the south-east), stronger in the shallows.
const SWAY_V = `
#ifdef USE_INSTANCING
  vec3 twIp = instanceMatrix[3].xyz;
  float twPh = uTime * 1.3 - dot( twIp.xz, vec2( 0.11, 0.08 ) ) + sin( twIp.x * 0.7 + twIp.z * 0.5 ) * 0.6;
  vec3 twDir = normalize( vec3( 0.8, 0.0, 0.6 ) * mat3( instanceMatrix ) );
  vec3 twSide = normalize( vec3( -0.6, 0.0, 0.8 ) * mat3( instanceMatrix ) );
  float twK = clamp( 1.25 - max( -twIp.y, 0.0 ) / 18.0, 0.35, 1.25 );
  float twS = sin( twPh ) + 0.3 * sin( twPh * 2.7 + 1.3 );
  transformed += ( twDir * twS + twSide * 0.45 * sin( twPh * 0.77 + 2.1 ) ) * aSway * twK * twSwayK;
#endif`;
function reefMaterial(kind, opts = {}) {
  return makeToonMaterial({
    vertexColors: true, side: opts.side ?? THREE.FrontSide, key: 'reef-' + kind,
    onShader: (sh) => {
      let head = '#include <common>\nattribute float aTint;\nattribute float aSway;\nattribute float aAnim;\nuniform float uTime;';
      if (kind === 'clam' || kind === 'duster') head += '\nattribute float aReact;';
      let v = sh.vertexShader.replace('#include <common>', head).replace('#include <color_vertex>', COLOR_V);
      if (kind === 'sway') v = v.replace('#include <begin_vertex>', '#include <begin_vertex>\nfloat twSwayK = 1.0;' + SWAY_V);
      if (kind === 'clam') {
        v = v.replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
          float twOpen = ( 1.0 - aReact ) * ( 0.86 + 0.14 * sin( uTime * 0.45 + instanceMatrix[3].x * 1.7 + instanceMatrix[3].z ) );
          float twAng = ( abs( aAnim ) > 0.5 && abs( aAnim ) < 1.5 ) ? sign( aAnim ) * 0.38 * twOpen : 0.0;
          float twC = cos( twAng ), twSn = sin( twAng );
          objectNormal = vec3( objectNormal.x, objectNormal.y * twC - objectNormal.z * twSn, objectNormal.y * twSn + objectNormal.z * twC );`)
          .replace('#include <begin_vertex>', `#include <begin_vertex>
          transformed = vec3( transformed.x, transformed.y * twC - transformed.z * twSn, transformed.y * twSn + transformed.z * twC );
          if ( aAnim > 1.5 ) { transformed.z *= mix( 0.1, 1.0, twOpen ); transformed.y -= 0.12 * ( 1.0 - twOpen ); }`);
      }
      if (kind === 'duster') {
        v = v.replace('#include <begin_vertex>', `#include <begin_vertex>
          if ( aAnim > 0.5 ) { vec3 twTop = vec3( 0.0, 0.45, 0.0 ); transformed = twTop + ( transformed - twTop ) * mix( 1.0, 0.04, aReact ) - vec3( 0.0, 0.17 * aReact, 0.0 ); }
          float twSwayK = 1.0 - aReact;` + SWAY_V);
      }
      // night: coral polyps open (a soft swelling and a pale, speckled fuzz); by day they are pulled in
      v = v.replace('#include <common>', '#include <common>\nuniform float uTwPolyp;\nvarying float vTwPol;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTwPol = aTint * uTwPolyp;\ntransformed += objectNormal * 0.014 * vTwPol;');
      sh.vertexShader = v;
      sh.uniforms.uTwPolyp = SHARED.night;
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vTwPol;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          if ( vTwPol > 0.01 ) {
            // speckle: smooth value noise (a hash of 7 cm cubes with a hard step showed as a blocky checker over the
            // big domes); it settles to its mean where the cells get smaller than a pixel
            vec3 twP = vTwWorld * 15.0, twI = floor( twP ), twF = fract( twP ); twF = twF * twF * ( 3.0 - 2.0 * twF );
            #define TW_PH(o) fract( sin( dot( twI + o, vec3( 12.9898, 78.233, 37.719 ) ) ) * 43758.5453 )
            float twH = mix( mix( mix( TW_PH(vec3(0,0,0)), TW_PH(vec3(1,0,0)), twF.x ), mix( TW_PH(vec3(0,1,0)), TW_PH(vec3(1,1,0)), twF.x ), twF.y ),
                             mix( mix( TW_PH(vec3(0,0,1)), TW_PH(vec3(1,0,1)), twF.x ), mix( TW_PH(vec3(0,1,1)), TW_PH(vec3(1,1,1)), twF.x ), twF.y ), twF.z );
            #undef TW_PH
            float twS = mix( 0.45, smoothstep( 0.45, 0.7, twH ), 1.0 - smoothstep( 0.25, 0.9, length( fwidth( twP ) ) ) );
            diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * 0.7 + vec3( 0.36, 0.33, 0.3 ), vTwPol * ( 0.18 + 0.5 * twS ) );
          }`);
    },
  });
}

// =====================================================================================================
// Build
// =====================================================================================================
// Caribbean colours (the same earth palette as corals.js): ochre, tan, golden and olive brown, muted purple, with bright
// colour kept for accents (purple fans, yellow tube sponges, orange crusts). Never brightened on placement.
const PAL = {
  fire: ['#c4a24c', '#b89c52', '#ccac5a', '#b0904a'],
  stag: ['#b08850', '#a47c48', '#bc965c', '#9a7a4c'],
  elk: ['#b48648', '#a67a42', '#c09252', '#9c7444'],
  pillar: ['#c2ae84', '#b6a47c', '#bcae88'],
  table: ['#8e7c52', '#7e7a52', '#a08458'],
  brain: ['#a98a52', '#9c8a58', '#b09662', '#8e8a5c', '#a07e50', '#867f5a'],
  boulder: ['#8e7c52', '#7e7a52', '#a08458', '#727452', '#98806a', '#8a7a5e'],
  mush: ['#c8bca2', '#bfb39a'],
  bubble: ['#b09662', '#a98a52'],
  soft: ['#7a6450', '#8a6a5a', '#6e5a62', '#967858'],
  whip: ['#7a6450', '#8a6a5a', '#6e5a62', '#967858', '#64566a'],
  fan: ['#7c5480', '#8a5c88', '#6e4c74', '#b0944c', '#946a8c'],
  barrel: ['#8a5a48', '#7c5046', '#946452', '#86604c'],
  tube: ['#c8a83c', '#7c5c8c', '#a06a58', '#b08a48'],
  encrust: ['#a46a5a', '#ae7a52', '#8a6a6a', '#c08c50', '#9a7a8a', '#b48a92'],
  clam: ['#6a7a8a'],
  duster: ['#a85a4a', '#c09a5a', '#8a6a8a', '#d8ccb0'],
  anem: ['#d2c2a4', '#c4b09e', '#b8a0aa'],
  rubble: ['#d6cab0', '#c8bca2', '#bfb39a', '#cec2a8'],
  rock: ['#8a8578', '#958a76', '#7c7a70', '#9a8c78', '#76766c', '#8c8070'],
  grass: ['#ffffff', '#e8ffe0', '#f0f8d0'],
};
// Indo-Pacific kinds the Caribbean reefs no longer grow (null: nothing grows there), and the tallest colony of each kind
// in metres (sea fans no taller than the diver; only sea rods, pillar coral and barrel sponges stand above 1.5 m)
const CARIB = { table: 'boulder', soft: 'whip', clam: null, bubble: 'brain', mushroom: 'rubble' };
const HMAX = { fan: 1.4, whip: 2.0, pillar: 2.4, barrel: 1.8, brain: 1.1, boulder: 1.6, staghorn: 1.2, elkhorn: 1.4, finger: 0.7, fire: 0.8, anemone: 0.6, duster: 0.5 };
for (const k in PAL) PAL[k] = PAL[k].map(C);

// =====================================================================================================
// Kind library (shared by the home reef and every outer reef site): geometry is built once per variant, in a full
// version and a cheap far version (LQ), and shared by all InstancedMeshes; materials are shared too.
// =====================================================================================================
// near / far: LOD distances in metres from the camera at instance size 1 (scaled by the instance size; see LodInstances)
const KIND_DEFS = {
  staghorn: { h: 1.5, variants: [() => staghorn(11, { trunks: 3, depth: 3, len: 0.4, spread: 0.8 }), () => staghorn(12, { trunks: 3, depth: 3, len: 0.55, spread: 0.55, up: 0.9, H: 1.8 }), () => staghorn(13, { trunks: 6, depth: 2, len: 0.45, spread: 1.2, up: 0.1, H: 1.0 })], pal: 'stag', fire: true, n: [3, 9], spread: 1.7, foot: 0.55, s: [0.7, 1.5], align: 0.3 },
  elkhorn: { h: 1.1, variants: [() => elkhorn(21, 5), () => elkhorn(22, 4), () => elkhorn(23, 6)], pal: 'elk', n: [2, 5], spread: 2.4, foot: 0.9, s: [0.8, 1.7], align: 0.35 },
  pillar: { h: 1.7, variants: [() => pillarCoral(31, 7), () => pillarCoral(32, 11)], pal: 'pillar', n: [1, 3], spread: 1.4, foot: 0.45, s: [0.8, 1.6], sy: [0.9, 1.4], align: 0.1 },
  table: { h: 1.1, variants: [() => tableCoral(41, 0), () => tableCoral(42, 1), () => tableCoral(43, 2)], pal: 'table', cast: true, n: [1, 3], spread: 2.4, foot: 1.0, s: [0.7, 1.5], align: 0.15 },
  brain: { h: 0.62, variants: [() => brainCoral(51, 2, 10, 1), () => brainCoral(52, 3, 16, 1.35)], pal: 'brain', fire: true, n: [1, 3], spread: 1.6, foot: 0.9, s: [0.35, 1.6], align: 0.8, sink: 0.12, sy: [0.85, 1.3] },
  boulder: { h: 0.8, variants: [() => boulderCoral(61, 1, 0.75), () => boulderCoral(62, 4, 0.7), () => boulderCoral(63, 6, 1.1)], pal: 'boulder', fire: true, n: [1, 4], spread: 1.9, foot: 0.9, s: [0.5, 2.2], align: 0.7, sink: 0.15 },
  mushroom: { h: 0.1, variants: [() => mushroomCoral(71)], pal: 'mush', n: [2, 7], spread: 1.5, foot: 0.4, s: [0.3, 0.6], align: 0.9, sink: 0.01, occ: false, small: true },
  bubble: { h: 0.5, variants: [() => bubbleCoral(81, 8)], pal: 'bubble', n: [1, 2], spread: 1, foot: 0.4, s: [0.6, 1.2], align: 0.6 },
  soft: { h: 0.9, variants: [() => leatherCoral(91), () => treeSoftCoral(92)], mat: 'sway', pal: 'soft', fire: true, n: [2, 6], spread: 1.4, foot: 0.5, s: [0.7, 1.5], align: 0.4 },
  whip: { h: 2.2, variants: [() => seaWhips(101, 6, false), () => seaWhips(102, 5, true)], mat: 'sway', pal: 'whip', n: [2, 5], spread: 1.3, foot: 0.15, s: [0.7, 1.4], sy: [0.8, 1.4], align: 0.25, occ: false },
  fan: { h: 1.4, variants: [() => seaFan(111, 2.4, 1.0, false), () => seaFan(112, 1.5, 1.45, false), () => seaFan(113, 2.0, 1.1, true)], mat: 'sway', pal: 'fan', n: [1, 4], spread: 1.6, foot: 0.25, s: [0.7, 1.9], align: 0.45, sink: 0.02 },
  barrel: { h: 1.2, variants: [() => barrelSponge(121, false), () => barrelSponge(122, true)], pal: 'barrel', cast: true, n: [1, 2], spread: 2.2, foot: 0.55, s: [0.6, 1.6], align: 0.3 },
  tube: { h: 1.3, variants: [() => tubeSponge(131, 5), () => tubeSponge(132, 3)], pal: 'tube', n: [1, 3], spread: 1.0, foot: 0.3, s: [0.7, 1.4], align: 0.5 },
  encrust: { h: 0.1, variants: [() => encrusting(141, true), () => encrusting(143, false)], pal: 'encrust', n: [1, 5], spread: 1.3, foot: 0.4, s: [0.6, 1.7], sy: [0.8, 1.2], align: 1.0, sink: 0.02, occ: false, small: true },
  clam: { h: 0.65, variants: [() => giantClam(151)], mat: 'clam', pal: 'clam', n: [1, 2], spread: 1.6, foot: 0.5, s: [0.5, 1.1], align: 0.75, sink: 0.08, react: true, small: true },
  grass: { h: 0.9, variants: [() => turtleGrass(161)], mat: 'sway', pal: 'grass', n: [5, 14], spread: 2.6, foot: 0.3, s: [0.8, 1.5], align: 0.3, occ: false, small: true },
  rubble: { h: 0.1, variants: [() => rubble(171), () => rubble(172)], pal: 'rubble', n: [1, 4], spread: 1.8, foot: 0.6, s: [0.6, 1.4], align: 1.0, sink: 0.02, occ: false, small: true },
  duster: { h: 0.65, variants: [() => featherDuster(181)], mat: 'duster', pal: 'duster', n: [3, 8], spread: 0.8, foot: 0.12, s: [0.6, 1.2], align: 0.6, occ: false, react: true, small: true },
  rock: { h: 0.8, variants: [() => rockShape(191, false), () => rockShape(192, true)], pal: 'rock', n: [1, 3], spread: 2.2, foot: 0.9, s: [0.4, 2.0], sy: [0.6, 1.0], align: 0.6, sink: 0.3 },
  anemone: { h: 0.75, variants: [() => anemone(201, false), () => anemone(202, true)], mat: 'sway', pal: 'anem', n: [1, 3], spread: 1.2, foot: 0.4, s: [0.6, 1.4], align: 0.7 },
  finger: { h: 1.2, variants: [() => fingerCoral(211)], pal: 'stag', fire: true, n: [2, 6], spread: 1.2, foot: 0.5, s: [0.7, 1.3], align: 0.4 },
  fire: { h: 0.95, variants: [() => fireCoral(221), () => fireCoral(222)], pal: 'fire', n: [3, 8], spread: 1.4, foot: 0.5, s: [0.6, 1.3], align: 0.3 },
};
let LIB = null;
/** Shared per-kind geometry ({ hi: [BufferGeometry], lo: [BufferGeometry], tris: [hi], loTris: [lo] }) and materials. */
function reefLib() {
  if (LIB) return LIB;
  const MAT = { static: reefMaterial('static'), sway: reefMaterial('sway'), clam: reefMaterial('clam'), duster: reefMaterial('duster') };
  const kinds = {};
  for (const key in KIND_DEFS) {
    const d = KIND_DEFS[key];
    const hi = d.variants.map((f) => f().geometry());
    LQ = true; const lo = d.variants.map((f) => f().geometry()); LQ = false;
    kinds[key] = { key, def: d, hi, lo, tris: hi.map((g) => g.attributes.position.count / 3), loTris: lo.map((g) => g.attributes.position.count / 3) };
  }
  LIB = { kinds, MAT };
  return LIB;
}

// =====================================================================================================
// LodInstances: one InstancedMesh pair (near, far) per kind variant. The instance lists are rebuilt from the stored
// matrices when the camera has moved or turned enough: near instances use the full geometry, mid-distance ones the
// cheap one, the rest (and those well behind the camera) are not drawn. No allocation after construction.
// =====================================================================================================
const _lm = new THREE.Matrix4(), _lq1 = new THREE.Quaternion(), _lq2 = new THREE.Quaternion(), _lu = new V3(), _lp = new V3(), _ls = new V3(), LUP = new V3(0, 1, 0);
class LodInstances {
  constructor(group, name) { this.group = group; this.name = name; this.sets = []; this.cam = new V3(1e9, 0, 0); this.dir = new V3(0, 0, -1); this.stats = { near: 0, far: 0, tris: 0, refreshes: 0 }; }
  // items: [{x,y,z,ux,uy,uz,ry,s,sx,sy,sink,c}] ; o: { mat, cast, react, near, far, label }
  add(hiGeo, loGeo, items, o) {
    const n = items.length; if (!n) return null;
    const M = new Float32Array(n * 16), Cc = new Float32Array(n * 3), P = new Float32Array(n * 4);
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (let i = 0; i < n; i++) {
      const it = items[i];
      _lu.set(it.ux ?? 0, it.uy ?? 1, it.uz ?? 0); _lq1.setFromUnitVectors(LUP, _lu); _lq2.setFromAxisAngle(LUP, it.ry ?? 0); _lq1.multiply(_lq2);
      const sk = (it.sink ?? 0) * it.s;
      _lm.compose(_lp.set(it.x - _lu.x * sk, it.y - _lu.y * sk, it.z - _lu.z * sk), _lq1, _ls.set(it.sx ?? it.s, it.sy ?? it.s, it.sx ?? it.s));
      _lm.toArray(M, i * 16); Cc[i * 3] = it.c.r; Cc[i * 3 + 1] = it.c.g; Cc[i * 3 + 2] = it.c.b;
      const size = Math.max(it.sx ?? it.s, it.sy ?? it.s) * (o.h ?? 1);
      P[i * 4] = it.x; P[i * 4 + 1] = it.y + size * 0.4; P[i * 4 + 2] = it.z; P[i * 4 + 3] = size;
      x0 = Math.min(x0, it.x); y0 = Math.min(y0, it.y); z0 = Math.min(z0, it.z); x1 = Math.max(x1, it.x); y1 = Math.max(y1, it.y + size); z1 = Math.max(z1, it.z);
    }
    const bs = new THREE.Sphere(new V3((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2 + 4);
    const mk = (geo, tag) => {
      const im = new THREE.InstancedMesh(geo, o.mat, n);
      im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.instanceColor.setUsage(THREE.DynamicDrawUsage);
      im.count = 0; im.boundingSphere = bs; im.castShadow = !!o.cast; im.receiveShadow = true; im.name = this.name + '-' + o.label + '-' + tag;
      this.group.add(im); return im;
    };
    // react kinds (clams, dusters) keep a per-instance value; the drawn order is remapped through sel on refresh
    const set = { n, M, Cc, P, near: o.near ?? 18, far: o.far ?? 60, hi: mk(hiGeo, 'hi'), lo: mk(loGeo, 'lo'), selHi: new Int32Array(n), selLo: new Int32Array(n), nHi: 0, nLo: 0,
      triHi: hiGeo.attributes.position.count / 3, triLo: loGeo.attributes.position.count / 3, react: null };
    if (o.react) {
      set.react = { val: new Float32Array(n), aHi: new THREE.InstancedBufferAttribute(new Float32Array(n), 1), aLo: new THREE.InstancedBufferAttribute(new Float32Array(n), 1) };
      set.react.aHi.setUsage(THREE.DynamicDrawUsage); set.react.aLo.setUsage(THREE.DynamicDrawUsage);
      // the geometry is shared between reefs: each mesh needs its own attribute, so these meshes get a geometry clone (cheap: shares buffers)
      set.hi.geometry = hiGeo.clone(); set.lo.geometry = loGeo.clone(); set.hi.geometry.setAttribute('aReact', set.react.aHi); set.lo.geometry.setAttribute('aReact', set.react.aLo);
      set.ownGeo = true;
    }
    this.sets.push(set); return set;
  }
  /** cam: camera world position; dir: unit view direction; fov: vertical fov in degrees; aspect. force: rebuild now. */
  refresh(cam, dir, fov = 45, aspect = 1.8, force = false) {
    const moved = this.cam.distanceToSquared(cam), turned = this.dir.dot(dir);
    if (!force && moved < 1.0 && turned > 0.994) return false;
    this.cam.copy(cam); this.dir.copy(dir);
    const half = Math.atan(Math.tan(fov * Math.PI / 360) * Math.hypot(1, aspect)) + 0.3, cosH = Math.cos(Math.min(half, Math.PI * 0.95));
    const cx = cam.x, cy = cam.y, cz = cam.z, fx = dir.x, fy = dir.y, fz = dir.z;
    let near = 0, far = 0, tris = 0;
    for (const s of this.sets) {
      const { M, Cc, P, n } = s, mh = s.hi.instanceMatrix.array, ml = s.lo.instanceMatrix.array, ch = s.hi.instanceColor.array, cl = s.lo.instanceColor.array;
      let a = 0, b = 0;
      for (let i = 0; i < n; i++) {
        const dx = P[i * 4] - cx, dy = P[i * 4 + 1] - cy, dz = P[i * 4 + 2] - cz, sz = P[i * 4 + 3], d = Math.sqrt(dx * dx + dy * dy + dz * dz);
        const k = 0.55 + 0.45 * Math.min(sz, 3);
        if (d > s.far * k) continue;
        if (d > sz + 2 && (dx * fx + dy * fy + dz * fz) < cosH * d) continue;   // outside a widened view cone
        if (d < s.near * k) { mh.set(M.subarray(i * 16, i * 16 + 16), a * 16); ch[a * 3] = Cc[i * 3]; ch[a * 3 + 1] = Cc[i * 3 + 1]; ch[a * 3 + 2] = Cc[i * 3 + 2]; s.selHi[a++] = i; }
        else { ml.set(M.subarray(i * 16, i * 16 + 16), b * 16); cl[b * 3] = Cc[i * 3]; cl[b * 3 + 1] = Cc[i * 3 + 1]; cl[b * 3 + 2] = Cc[i * 3 + 2]; s.selLo[b++] = i; }
      }
      s.nHi = a; s.nLo = b;
      s.hi.count = a; s.lo.count = b; s.hi.visible = a > 0; s.lo.visible = b > 0;
      if (a) { s.hi.instanceMatrix.needsUpdate = true; s.hi.instanceColor.needsUpdate = true; }
      if (b) { s.lo.instanceMatrix.needsUpdate = true; s.lo.instanceColor.needsUpdate = true; }
      if (s.react) this.pushReact(s);
      near += a; far += b; tris += a * s.triHi + b * s.triLo;
    }
    this.stats.near = near; this.stats.far = far; this.stats.tris = tris; this.stats.refreshes++;
    return true;
  }
  pushReact(s) {
    const v = s.react.val, h = s.react.aHi.array, l = s.react.aLo.array;
    for (let j = 0; j < s.nHi; j++) h[j] = v[s.selHi[j]];
    for (let j = 0; j < s.nLo; j++) l[j] = v[s.selLo[j]];
    s.react.aHi.needsUpdate = true; s.react.aLo.needsUpdate = true;
  }
  /** Triangles of all instances at full detail (what the reef cost before LOD). */
  fullTris() { let t = 0; for (const s of this.sets) t += s.n * s.triHi; return t; }
  dispose() {
    for (const s of this.sets) for (const im of [s.hi, s.lo]) { this.group.remove(im); if (s.ownGeo) im.geometry.dispose(); im.dispose(); }
    this.sets.length = 0;
  }
}

export function buildReef(plan, { terrainAt, groundAt, nearDock, wreck, reefMask, channelCx, seed = 7331 }) {
  const t0 = performance.now(), phases = {}; let tm = t0; const mark = (k) => { const t = performance.now(); phases[k] = Math.round(t - tm); tm = t; };
  const rng = mulberry(seed), R = () => rng(), pick = (a) => a[(rng() * a.length) | 0];
  const ri = (a, b) => a + ((rng() * (b - a + 1)) | 0);
  const group = new THREE.Group(); group.name = 'reef';
  const { REEF, arch, cave, frame, pointAt, wallBase, weightAt } = plan;
  const cx = REEF.x, cz = REEF.z, RX = REEF.rx, RZ = REEF.rz;
  const anchors = { heads: [], holes: [], anemones: [], sand: [], ledges: [], caves: [], arches: [], wall: [] };
  const colliders = [];   // 3D spheres {x,y,z,r}: arch, cave, ledges, overhangs
  const nearWreck = (x, z, m = 0) => { const c = Math.cos(wreck.heading), s = Math.sin(wreck.heading), dx = x - wreck.x, dz = z - wreck.z; const lx = dx * c - dz * s, lz = dx * s + dz * c; return Math.abs(lx) < 3.2 + m && Math.abs(lz) < 9.5 + m; };
  const inArch = (x, z, m = 0) => Math.hypot(x - arch.x, z - arch.z) < arch.r + m;
  const inCave = (x, z, m = 0) => Math.hypot(x - cave.x, z - cave.z) < 5 + m;
  const inChannel = (x, z) => z < -26 && Math.abs(x - channelCx(z)) < 12;

  // ---------------- rock heads (height-field solids) ----------------
  const domes = [];
  const SEG = 24;
  function addDome(x, z, r, H, o = {}) {
    let g = Infinity; for (let k = 0; k < 9; k++) { const a = k / 8 * TAU, d = k ? r * 0.9 : 0; g = Math.min(g, terrainAt(x + Math.sin(a) * d, z + Math.cos(a) * d)); }
    const y0 = g - 0.35, ceil = o.ceil ?? -1.25;
    H = Math.min(H, ceil - y0); if (H < 0.5) return null;
    const sd = R() * 100, Rt = new Float32Array(SEG + 1);
    for (let j = 0; j <= SEG; j++) { const a = (j % SEG) / SEG * TAU; Rt[j] = r * (1 + 0.2 * N(Math.sin(a) * 1.3 + sd, Math.cos(a) * 1.3 - sd) + 0.08 * N(Math.sin(a) * 3.1 + sd, Math.cos(a) * 3.1)); }
    const d = { x, z, y0, H, r, ax: o.ax ?? 1, az: o.az ?? 1, rot: o.rot ?? R() * TAU, Rt, ceil, sd, pw: o.pw ?? 3.2, rMax: 0, rock: o.rock ?? pick(['#8f8a80', '#7f8790', '#9a8f7c', '#878079']) };
    d.c = Math.cos(d.rot); d.s = Math.sin(d.rot);
    for (let j = 0; j < SEG; j++) d.rMax = Math.max(d.rMax, Rt[j] * Math.max(d.ax, d.az));
    domes.push(d); return d;
  }
  function domeY(d, x, z) {   // height of dome d at (x, z), or -Infinity outside it
    const dx = x - d.x, dz = z - d.z; if (dx * dx + dz * dz >= d.rMax * d.rMax) return -Infinity;
    const lx = (dx * d.c - dz * d.s) / d.ax, lz = (dx * d.s + dz * d.c) / d.az;
    let a = Math.atan2(lx, lz); if (a < 0) a += TAU;
    const f = a / TAU * SEG, j = Math.floor(f), Rr = d.Rt[j] + (d.Rt[j + 1] - d.Rt[j]) * (f - j);
    const t = Math.hypot(lx, lz) / Rr; if (t >= 1) return -Infinity;
    return domeProfile(d, t, x, z);
  }
  function domeProfile(d, t, x, z) {
    const y = d.y0 + d.H * Math.sqrt(Math.max(0, 1 - Math.pow(t, d.pw))) + d.H * 0.1 * N(x * 0.7 + d.sd, z * 0.7) * (1 - t * t);
    return Math.min(y, d.ceil);
  }

  // lagoon heads (bommies): a rock core with smaller lobes
  for (let i = 0, n = 0; i < 4000 && n < 17; i++) {
    const x = cx + (R() * 2 - 1) * RX * 0.95, z = cz + (R() * 2 - 1) * RZ * 0.95;
    if (reefMask(x, z) < 0.35 || nearDock(x, z) || inArch(x, z, 6) || inChannel(x, z)) continue;
    frame(x, z); if (weightAt(x, z) > 0.1) continue;
    const g = terrainAt(x, z); if (g > -3.0 || g < -8.5) continue;
    const r = 1.8 + 3.4 * Math.pow(R(), 1.6);
    if (domes.some((d) => Math.hypot(d.x - x, d.z - z) < d.r + r + 4)) continue;
    const H = Math.min(1.3 + r * 0.8 + R(), -g - 1.3), d = addDome(x, z, r, H, { ax: 1 + R() * 0.4, az: 1 });
    if (!d) continue; n++; d.head = true;
    for (let k = 0, nl = r > 3 ? ri(2, 3) : ri(1, 2); k < nl; k++) { const a = R() * TAU, o = r * (0.55 + R() * 0.35); addDome(x + Math.sin(a) * o, z + Math.cos(a) * o, r * (0.4 + R() * 0.25), d.H * (0.45 + R() * 0.4)); }
    anchors.heads.push({ x, y: Math.min(d.y0 + d.H, d.ceil), z, r: r * 1.1 });
  }
  // patch reefs on the sand around the reef
  for (let i = 0, n = 0; i < 4000 && n < 14; i++) {
    const a = R() * TAU, rho = 1.12 + R() * 1.1, x = cx + Math.sin(a) * RX * rho, z = cz + Math.cos(a) * RZ * rho;
    if (reefMask(x, z) > 0.12 || nearDock(x, z) || inChannel(x, z) || Math.hypot(x - wreck.x, z - wreck.z) < 24 || Math.hypot(x, z) < 70) continue;
    frame(x, z); if (weightAt(x, z) > 0.05 && plan.frame(x, z).sw > -2 && plan.frame(x, z).sw < 9) continue;
    const g = terrainAt(x, z); if (g > -3.2 || g < -13) continue;
    const r = 1.3 + 1.8 * R();
    if (domes.some((d) => Math.hypot(d.x - x, d.z - z) < d.r + r + 8)) continue;
    const d = addDome(x, z, r, Math.min(0.9 + r * 0.6 + R() * 0.6, -g - 1.4)); if (!d) continue; n++; d.head = true; d.patch = true;
    if (R() < 0.6) { const a2 = R() * TAU; addDome(x + Math.sin(a2) * r * 0.8, z + Math.cos(a2) * r * 0.8, r * 0.55, d.H * 0.6); }
    anchors.heads.push({ x, y: Math.min(d.y0 + d.H, d.ceil), z, r: r * 1.1 });
    anchors.sand.push({ x: x + Math.sin(a) * (r + 3), z: z + Math.cos(a) * (r + 3), r: 2.5 });
  }
  // spur heads and wall buttresses (fore reef)
  for (let i = 0, n = 0; i < 600 && n < 9; i++) {
    const phi = 2.9 + R() * 1.0, s = -14 + R() * 12, p = pointAt(phi, s, {}); frame(p.x, p.z);
    if (F_spur(p.x, p.z) < 0.7 || inCave(p.x, p.z, 4)) continue;
    if (domes.some((d) => Math.hypot(d.x - p.x, d.z - p.z) < d.r + 5)) continue;
    if (addDome(p.x, p.z, 1.2 + R() * 1.0, 0.7 + R() * 0.8, { ax: 0.7, az: 1.3, rot: phi })) n++;
  }
  function F_spur(x, z) { const f = frame(x, z); return sm(0.38, 0.68, plan.spurP(f.u, Math.min(f.s, 0))); }
  for (let phi = 2.95; phi < 3.95; phi += 0.035 + R() * 0.05) {
    if (Math.abs(phi - cave.phi) < 0.09) continue;
    const u = phi * 50, sw0 = 1.6 * N(u * 0.11 + 13, 2.7), p = pointAt(phi, sw0 + 3.6 + R() * 1.5, {});
    const B = wallBase(u), top = B + 3 + R() * 4;
    addDome(p.x, p.z, 1.4 + R() * 1.4, top - B + 0.4, { ax: 1.4, az: 0.8, rot: phi + Math.PI / 2, ceil: -6.4, pw: 2.2 });
  }

  // grid index for dome lookups (world.groundAt calls this for every query near the reef)
  const CS = 4; let gx0 = Infinity, gz0 = Infinity, gx1 = -Infinity, gz1 = -Infinity;
  for (const d of domes) { gx0 = Math.min(gx0, d.x - d.rMax); gz0 = Math.min(gz0, d.z - d.rMax); gx1 = Math.max(gx1, d.x + d.rMax); gz1 = Math.max(gz1, d.z + d.rMax); }
  gx0 = Math.floor(gx0) - 1; gz0 = Math.floor(gz0) - 1;
  const GW = Math.ceil((gx1 - gx0) / CS) + 1, GH = Math.ceil((gz1 - gz0) / CS) + 1;
  const cellStart = new Int32Array(GW * GH + 1), cellList = [];
  { const lists = Array.from({ length: GW * GH }, () => []);
    domes.forEach((d, i) => { for (let gz = Math.floor((d.z - d.rMax - gz0) / CS); gz <= Math.floor((d.z + d.rMax - gz0) / CS); gz++) for (let gx = Math.floor((d.x - d.rMax - gx0) / CS); gx <= Math.floor((d.x + d.rMax - gx0) / CS); gx++) if (gx >= 0 && gz >= 0 && gx < GW && gz < GH) lists[gz * GW + gx].push(i); });
    let k = 0; for (let c = 0; c < GW * GH; c++) { cellStart[c] = k; for (const i of lists[c]) { cellList.push(i); k++; } } cellStart[GW * GH] = k; }
  const cellIdx = Int32Array.from(cellList);
  const solidTop = (x, z, h) => {
    const gx = Math.floor((x - gx0) / CS), gz = Math.floor((z - gz0) / CS);
    if (gx < 0 || gz < 0 || gx >= GW || gz >= GH) return h;
    const c = gz * GW + gx;
    for (let k = cellStart[c], e = cellStart[c + 1]; k < e; k++) { const y = domeY(domes[cellIdx[k]], x, z); if (y > h) h = y; }
    return h;
  };
  plan.setSolids(solidTop);

  // sand halos: a ring of bare sand round each lagoon head and patch reef, where grazers keep the grass down.
  // Worked out from the domes alone (no rng calls), so the layout that follows stays as it was.
  const halos = [];
  for (const d of domes) {
    if (!d.head) continue;
    let rh = d.rMax;
    for (const e of domes) { const dd = Math.hypot(e.x - d.x, e.z - d.z); if (e !== d && dd < d.r * 1.7) rh = Math.max(rh, dd + e.rMax); }
    halos.push({ x: d.x, z: d.z, rh, w: REEFZONE.haloW[0] + REEFZONE.haloW[1] * d.r, sd: d.sd });
  }
  const HC = 8, hIdx = new Map();
  halos.forEach((hl, i) => { const R2 = hl.rh + hl.w * 1.3; for (let gz = Math.floor((hl.z - R2) / HC); gz <= Math.floor((hl.z + R2) / HC); gz++) for (let gx = Math.floor((hl.x - R2) / HC); gx <= Math.floor((hl.x + R2) / HC); gx++) { const k = gx * 92821 + gz; if (!hIdx.has(k)) hIdx.set(k, []); hIdx.get(k).push(i); } });
  const haloAt = (x, z) => {
    const l = hIdx.get(Math.floor(x / HC) * 92821 + Math.floor(z / HC)); if (!l) return 0;
    let v = 0;
    for (const i of l) {
      const hl = halos[i], dx = x - hl.x, dz = z - hl.z, d = Math.hypot(dx, dz); if (d > hl.rh + hl.w * 1.3) continue;
      const a = Math.atan2(dx, dz), w = hl.w * (1 + 0.28 * N(Math.sin(a) * 1.4 + hl.sd, Math.cos(a) * 1.4 - hl.sd));
      v = Math.max(v, 1 - sm(hl.rh + w * 0.6, hl.rh + w, d));
    }
    return v;
  };
  plan.setHalos(haloAt);
  mark('heads');

  // ---------------- structure mesh: heads, arch, cave, ledges, overhangs, crevices ----------------
  const sb = new GB(91), tcol = new THREE.Color();
  const TURF = C('#93ad70'), PINK = C('#c98ba6'), PURP = C('#9b86b8'), DARK = C('#2a2f33');
  const rockCol = (base) => (v) => {
    tcol.copy(base);
    const n1 = N(v.x * 0.45 + 3, v.z * 0.45 + v.y * 0.5), n2 = N(v.x * 1.3 - v.y, v.z * 1.3 + 5);
    tcol.lerp(n1 > 0 ? PINK : PURP, sm(0.15, 0.55, Math.abs(n1)) * 0.55);
    tcol.multiplyScalar(0.92 + 0.16 * n2);
    return tcol;
  };
  const RINGS = [0, 0.22, 0.42, 0.6, 0.74, 0.85, 0.93, 0.98, 1.0], NR = RINGS.length, gv = new Float32Array(NR * SEG * 6);
  for (const d of domes) {   // vertex grid once per dome, then flat triangles straight into the builder
    const base = C(d.rock), top0 = d.y0 + d.H * 0.75, top1 = d.y0 + d.H;
    for (let i = 0; i < NR; i++) for (let j = 0; j < SEG; j++) {
      const t = RINGS[i], a = j / SEG * TAU, Rr = d.Rt[j] * t, lx = Math.sin(a) * Rr * d.ax, lz = Math.cos(a) * Rr * d.az;
      const x = d.x + lx * d.c + lz * d.s, z = d.z - lx * d.s + lz * d.c, y = t >= 1 ? d.y0 - 0.9 : domeProfile(d, t, x, z);
      _v.set(x, y, z); const c = rockCol(base)(_v).lerp(TURF, sm(top0, top1, y) * 0.4), o = (i * SEG + j) * 6;
      gv[o] = x; gv[o + 1] = y; gv[o + 2] = z; gv[o + 3] = c.r; gv[o + 4] = c.g; gv[o + 5] = c.b;
    }
    const V = (i, j) => (i * SEG + (j % SEG)) * 6, js = d.r < 2.2 ? 2 : 1;   // small heads: every other segment
    for (let i = 0; i < NR - 1; i++) for (let j = 0; j < SEG; j += js) {
      const A = V(i, j), B = V(i + 1, j), Cc = V(i + 1, j + js), E = V(i, j + js), k = 0.92 + sb.rng() * 0.16;
      if (i === 0) sb.tri(gv, A, Cc, B, k); else { sb.tri(gv, A, Cc, B, k); sb.tri(gv, A, E, Cc, 0.92 + sb.rng() * 0.16); }
    }
  }
  mark('domeMesh');
  const blobs = [];
  function rockBlob(x, y, z, sx, sy, sz, ry = R() * TAU, col = '#857f78', collide = true, detail = 1) {
    const base = C(col);
    sb.add(blobGeo(detail, 0.26, R() * 60), mat(x, y, z, (R() - 0.5) * 0.3, ry, (R() - 0.5) * 0.3, sx, sy, sz), (v) => { const c = rockCol(base)(v); return c.lerp(TURF, sm(y + sy * 0.5, y + sy, v.y) * 0.3); }, { jitter: 0.1 });
    if (collide) colliders.push({ x, y, z, r: Math.min(sx, sy, sz) * 0.92 });
    blobs.push({ x, y, z, sx, sy, sz });
  }
  // the arch: two pillars in the sand bowl and a lintel between them
  {
    const ax = Math.sin(arch.ang), az = Math.cos(arch.ang), span = 3.4, fl = arch.floor;
    arch.y = fl; const top = Math.min(fl + 4.0, -2.4);
    for (const sg of [-1, 1]) {
      const px = arch.x + ax * span * sg, pz = arch.z + az * span * sg;
      for (let k = 0; k < 4; k++) { const y = fl + 0.2 + k * (top - fl - 0.3) / 3.4; rockBlob(px + (R() - 0.5) * 0.4, y, pz + (R() - 0.5) * 0.4, 1.35 - k * 0.08, 1.0, 1.3 - k * 0.08); }
    }
    for (let k = 0; k <= 6; k++) {
      const t = k / 6 * 2 - 1, y = top + 0.35 * (1 - t * t);
      rockBlob(arch.x + ax * span * t * 1.05, y, arch.z + az * span * t * 1.05, 1.1, 0.8, 1.15, arch.ang + (R() - 0.5) * 0.3);
    }
    const under = top - 0.8;
    anchors.arches.push({ x: arch.x, y: (fl + under) / 2, z: arch.z, r: 1.6, ax, az, clearance: under - fl });
    anchors.ledges.push({ x: arch.x, y: top + 0.8, z: arch.z, r: 1.2 });
    anchors.sand.push({ x: arch.x - az * 4, z: arch.z + ax * 4, r: 2.2 }, { x: arch.x + az * 4, z: arch.z - ax * 4, r: 2.2 });
    arch.top = top; arch.under = under;
  }
  // the cave: a rock hood at the foot of the wall, open to the sea, with a small skylight
  {
    const B = cave.base, ny = cave.nx, nz = cave.nz, Rg = 3.1, cy = terrainAt(cave.x, cave.z);
    cave.y = cy + 1.5; const tx = nz, tz = -ny;
    for (let el = 0; el < 4; el++) for (let az = -180; az < 180; az += el === 3 ? 60 : 30) {
      const e = [8, 34, 56, 70][el] * Math.PI / 180, a = az * Math.PI / 180;
      if (Math.abs(az) < 56 && el < 3) continue;   // mouth facing the sea
      const hx = Math.cos(a), hz = Math.sin(a), dist = Rg + 1.0;
      const x = cave.x + (ny * hx + tx * hz) * Math.cos(e) * dist, z = cave.z + (nz * hx + tz * hz) * Math.cos(e) * dist, y = cy + Math.sin(e) * dist * 0.95;
      const sz = el === 3 ? 0.95 : 1.45;
      rockBlob(x, y, z, sz * (1 + R() * 0.2), sz * 0.95, sz * (1 + R() * 0.2));
    }
    // lintel over the mouth
    for (const sg of [-1, 0, 1]) rockBlob(cave.x + ny * (Rg + 0.2) + tx * sg * 1.6, cy + Rg * 0.95, cave.z + nz * (Rg + 0.2) + tz * sg * 1.6, 1.2, 0.9, 1.2);
    anchors.caves.push({ x: cave.x, y: cave.y, z: cave.z, r: 2.2, nx: ny, nz });
    anchors.holes.push({ x: cave.x - ny * 2.6, y: cy + 0.9, z: cave.z - nz * 2.6, nx: ny, ny: 0, nz });
  }
  mark('archCave');
  // ledges (mid-wall shelves) and overhangs (lips at the brink)
  const faceAt = (phi, y) => { // point on the wall face at height y, scanning seaward
    let lo = -2, hi = 12; for (let it = 0; it < 18; it++) { const m = (lo + hi) / 2, p = pointAt(phi, m, _fp); if (groundAt(p.x, p.z) > y) lo = m; else hi = m; }
    return pointAt(phi, (lo + hi) / 2, { x: 0, z: 0 });
  };
  const _fp = { x: 0, z: 0 };
  const wallN = (phi) => { const ex = Math.sin(phi) / RX, ez = Math.cos(phi) / RZ, l = Math.hypot(ex, ez); return [ex / l, ez / l]; };
  const holeOK = (x, y, z, nx, nz) => groundAt(x + nx * 1.5, z + nz * 1.5) < y - 0.3 && groundAt(x + nx * 0.8, z + nz * 0.8) < y;
  for (let phi = 2.98; phi < 3.86; phi += 0.035 + R() * 0.035) {
    if (Math.abs(phi - cave.phi) < 0.1) continue;
    const u = phi * 50, B = wallBase(u), [nx, nz] = wallN(phi), tx = nz, tz = -nx;
    if (R() < 0.55) { // overhang near the brink
      const y = -7.0 - R() * 0.8, p = faceAt(phi, y - 0.5), out = 1.6 + R() * 1.2, w = 1.4 + R() * 1.0;
      const sy = 0.7 + R() * 0.3;
      for (let k = -1; k <= 1; k++) rockBlob(p.x + nx * out + tx * k * w * 0.9, y, p.z + nz * out + tz * k * w * 0.9, w, sy, 1.5 + R() * 0.5, phi + Math.PI / 2);
      for (const [o2, k] of [[out + 0.3, 0], [out + w * 0.5, 0], [out, -0.9], [out, 0.9]]) {
        const ax = p.x + nx * o2 + tx * k * w, az = p.z + nz * o2 + tz * k * w, gb = groundAt(ax, az), under = y - sy * 0.9;
        if (under - gb > 1.6) { anchors.caves.push({ x: ax, y: (under + gb) / 2, z: az, r: Math.min(1.2, (under - gb) / 2 - 0.2), overhang: true }); break; }
      }
    }
    if (R() < 0.75) { // ledge lower down
      const y = B + 2 + R() * (Math.max(1, -8 - B - 2)), p = faceAt(phi, y), out = 0.8 + R() * 0.8, w = 1.0 + R() * 0.8;
      const sy = 0.5 + R() * 0.25;
      for (let k = -1; k <= 1; k += 2) rockBlob(p.x + nx * out + tx * k * w * 0.6, y, p.z + nz * out + tz * k * w * 0.6, w, sy, 1.3, phi + Math.PI / 2);
      anchors.ledges.push({ x: p.x + nx * (out + 0.2), y: y + sy * 0.95, z: p.z + nz * (out + 0.2), r: w });
    }
    if (R() < 0.5) { // crevice for an eel
      const y = B + 1 + R() * 5, p = faceAt(phi, y);
      if (holeOK(p.x, y, p.z, nx, nz)) anchors.holes.push({ x: p.x, y, z: p.z, nx, ny: 0, nz });
    }
    const p = faceAt(phi, -9.5); anchors.wall.push({ x: p.x, y: -9.5, z: p.z, nx, nz });
  }
  mark('wall');
  // crevices on the heads
  for (const d of domes) if (d.head) for (let k = 0, n = d.r > 2.5 ? 4 : 2; k < n; k++) {
    const a = R() * TAU, t = 0.82 + R() * 0.08, x = d.x + Math.sin(a) * d.r * t, z = d.z + Math.cos(a) * d.r * t, y = Math.max(domeY(d, x, z), terrainAt(x, z));
    if (!Number.isFinite(y)) continue;
    const nx = Math.sin(a), nz = Math.cos(a);
    if (holeOK(x, y, z, nx, nz)) anchors.holes.push({ x, y, z, nx: nx * 0.954, ny: 0.3, nz: nz * 0.954 });
  }
  // a dark opening at each hole, so it reads as a crevice
  for (const h of anchors.holes) {
    const q = new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), new V3(-h.nx, -h.ny, -h.nz).normalize());
    const m = new THREE.Matrix4().compose(new V3(h.x + h.nx * 0.15, h.y + h.ny * 0.15, h.z + h.nz * 0.15), q, new V3(1, 1, 1));
    sb.add(new THREE.ConeGeometry(0.32, 0.6, 7, 1, true).rotateX(Math.PI).translate(0, 0.3, 0), m, DARK, { double: true });
  }
  const structGeo = sb.geometry(false);
  mark('structures');
  const structMesh = new THREE.Mesh(structGeo, makeToonMaterial({ vertexColors: true, key: 'reef-rock' }));
  structMesh.castShadow = structMesh.receiveShadow = true; structMesh.name = 'reef-rock'; group.add(structMesh);
  // one of a kind: the old brain coral, a dome the size of a small car on the lagoon sand (its own rng, so the rest
  // of the reef keeps its layout). Chosen here so its collider joins the grid; the instance is placed with the kinds.
  let oldBrain = null;
  { const r2 = mulberry(seed ^ 0x0b5a1d);
    for (let i = 0; i < 4000 && !oldBrain; i++) {
      const x = cx + (r2() * 2 - 1) * RX * 0.75, z = cz + (r2() * 2 - 1) * RZ * 0.75, y = terrainAt(x, z);
      if (-y < 5.5 || -y > 8.5 || groundAt(x, z) !== y || reefMask(x, z) < 0.55 || inChannel(x, z) || nearDock(x, z) || nearWreck(x, z, 8)) continue;
      if (inArch(x, z, 8) || inCave(x, z, 8) || Math.abs(terrainAt(x + 3, z) - y) + Math.abs(terrainAt(x, z + 3) - y) > 0.8) continue;
      frame(x, z); if (weightAt(x, z) > 0.05) continue;
      if (domes.some((d) => Math.hypot(d.x - x, d.z - z) < d.r * Math.max(d.ax, d.az) + 4.5)) continue;
      if (blobs.some((b) => Math.hypot(b.x - x, b.z - z) < 5)) continue;
      const s = 3.3; oldBrain = { x, y, z, s, ry: r2() * TAU };
      colliders.push({ x, y: y - 0.3 * s, z, r: 0.95 * s });
    }
  }
  // collider grid (xz cells, 3D spheres)
  const CC = 6; let cx0 = Infinity, cz0 = Infinity, cx1 = -Infinity, cz1 = -Infinity, cMax = 0;
  for (const c of colliders) { cx0 = Math.min(cx0, c.x); cz0 = Math.min(cz0, c.z); cx1 = Math.max(cx1, c.x); cz1 = Math.max(cz1, c.z); cMax = Math.max(cMax, c.r); }
  const pad = cMax + 1; cx0 -= pad; cz0 -= pad; cx1 += pad; cz1 += pad;
  const CW = Math.ceil((cx1 - cx0) / CC), CH = Math.ceil((cz1 - cz0) / CC);
  const colCells = Array.from({ length: CW * CH }, () => []);
  colliders.forEach((c, i) => { for (let gz = Math.floor((c.z - c.r - 1 - cz0) / CC); gz <= Math.floor((c.z + c.r + 1 - cz0) / CC); gz++) for (let gx = Math.floor((c.x - c.r - 1 - cx0) / CC); gx <= Math.floor((c.x + c.r + 1 - cx0) / CC); gx++) if (gx >= 0 && gz >= 0 && gx < CW && gz < CH) colCells[gz * CW + gx].push(i); });
  const colArr = new Float32Array(colliders.length * 4); colliders.forEach((c, i) => { colArr[i * 4] = c.x; colArr[i * 4 + 1] = c.y; colArr[i * 4 + 2] = c.z; colArr[i * 4 + 3] = c.r; });
  function collide(p, rad = 0.45) { // push p (a Vector3-like) out of the 3D rock; returns true on contact. No allocations.
    if (p.x < cx0 || p.z < cz0 || p.x >= cx1 || p.z >= cz1) return false;
    const list = colCells[Math.floor((p.z - cz0) / CC) * CW + Math.floor((p.x - cx0) / CC)];
    let hit = false;
    for (let it = 0; it < 2; it++) for (let k = 0; k < list.length; k++) {
      const o = list[k] * 4, dx = p.x - colArr[o], dy = p.y - colArr[o + 1], dz = p.z - colArr[o + 2], rr = colArr[o + 3] + rad, d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < rr * rr && d2 > 1e-8) { const s = rr / Math.sqrt(d2); p.x = colArr[o] + dx * s; p.y = colArr[o + 1] + dy * s; p.z = colArr[o + 2] + dz * s; hit = true; }
    }
    return hit;
  }
  // solidAt(x, y, z, pad): true inside the 3D rock (the same spheres collide() uses), for the camera boom (cam.solidAt):
  // without it the boom only saw the height field and went into the cave's hood and under the arch.
  function solidAt(x, y, z, pad = 0) {
    if (x < cx0 || z < cz0 || x >= cx1 || z >= cz1) return false;
    const list = colCells[Math.floor((z - cz0) / CC) * CW + Math.floor((x - cx0) / CC)];
    for (let k = 0; k < list.length; k++) {
      const o = list[k] * 4, dx = x - colArr[o], dy = y - colArr[o + 1], dz = z - colArr[o + 2], rr = colArr[o + 3] + pad;
      if (dx * dx + dy * dy + dz * dz < rr * rr) return true;
    }
    return false;
  }

  { const q = { x: 0, y: 0, z: 0 }; anchors.caves = anchors.caves.filter((c) => { q.x = c.x; q.y = c.y; q.z = c.z; return !collide(q, 0.3); }); }

  // ---------------- kinds ----------------
  const LIBK = reefLib().kinds, KINDS = {};
  for (const key in LIBK) { const L = LIBK[key]; KINDS[key] = Object.assign({ key, h: 1, mat: 'static', cast: false, n: [1, 1], spread: 1, foot: 0.5, align: 0.4, sink: 0.06, s: [0.8, 1.2], sy: [0.9, 1.1], occ: true }, L.def, { pal: PAL[L.def.pal], variants: L.hi, items: L.hi.map(() => []) }); }
  mark('shapes');
  const KEYS = Object.keys(KINDS), KIDX = Object.fromEntries(KEYS.map((k, i) => [k, i]));

  // occupancy hash (keeps big corals from growing through each other)
  const occ = new Map(), OC = 2;
  const occFree = (x, z, r) => {
    const gx = Math.floor(x / OC), gz = Math.floor(z / OC), rg = r > 1.6 ? 2 : 1;
    for (let j = -rg; j <= rg; j++) for (let i = -rg; i <= rg; i++) { const l = occ.get((gx + i) * 73856 + (gz + j)); if (l) for (let k = 0; k < l.length; k += 3) { const dx = l[k] - x, dz = l[k + 1] - z, rr = (l[k + 2] + r) * 0.72; if (dx * dx + dz * dz < rr * rr) return false; } }
    return true;
  };
  const occAdd = (x, z, r) => { const key = Math.floor(x / OC) * 73856 + Math.floor(z / OC); let l = occ.get(key); if (!l) occ.set(key, l = []); l.push(x, z, r); };
  if (oldBrain) occAdd(oldBrain.x, oldBrain.z, oldBrain.s * 1.6);
  // block the arch, cave, wreck hull and blobs from ground growth
  for (const b of blobs) occAdd(b.x, b.z, Math.max(b.sx, b.sz) * 0.5);

  const UP = new V3(0, 1, 0), _n = new V3(), _u = new V3(), _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
  const normalAt = (x, z, y, out) => { const e = 0.45; return out.set(y - groundAt(x + e, z), e, y - groundAt(x, z + e)).normalize(); };
  let nItems = 0;
  function colorFor(k, depth) {
    const pal = depth < 3.2 && k.fire && R() < 0.6 ? PAL.fire : k.pal;
    const c = pick(pal).clone(), b = 1 + (R() - 0.5) * 0.22;   // brightness and a little hue drift per instance
    c.r *= b * (1 + (R() - 0.5) * 0.12); c.g *= b * (1 + (R() - 0.5) * 0.12); c.b *= b * (1 + (R() - 0.5) * 0.12);
    return c;
  }
  function place(k, v, x, y, z, s, n, o = {}) {
    if (k.key in CARIB) { if (!CARIB[k.key]) return null; k = KINDS[CARIB[k.key]]; v = Math.min(v, k.variants.length - 1); }
    s = Math.min(s, (HMAX[k.key] ?? 1.5) / k.h);
    _u.copy(UP).lerp(n, o.align ?? k.align).normalize();
    const item = { x, y, z, ux: _u.x, uy: _u.y, uz: _u.z, ry: o.ry ?? R() * TAU, s, sy: s * mix(k.sy[0], k.sy[1], R()), sx: s * (0.9 + R() * 0.2), c: o.c || colorFor(k, -y), sink: k.sink };
    k.items[v].push(item); nItems++;
    if (k.key === 'anemone') anchors.anemones.push({ x, y, z, r: 0.45 * s });
    return item;
  }
  // spawn a cluster of one kind around (x0, z0); test(x, z, y) rejects spots
  function cluster(key, x0, z0, o = {}) {
    if (key in CARIB) { key = CARIB[key]; if (!key) return 0; }
    const k = KINDS[key], n = o.n ?? ri(k.n[0], k.n[1]), v0 = (R() * k.variants.length) | 0;
    const sBase = mix(k.s[0], k.s[1], Math.pow(R(), 1.5)) * (o.scale ?? 1);
    let placed = 0;
    for (let i = 0; i < n; i++) {
      const a = R() * TAU, d = i === 0 ? 0 : k.spread * Math.sqrt(R()) * (0.5 + 0.5 * sBase) * (o.spreadK ?? 1);
      const x = x0 + Math.sin(a) * d, z = z0 + Math.cos(a) * d;
      let s = i === 0 ? sBase : sBase * (0.5 + 0.5 * R());
      if (nearDock(x, z) || nearWreck(x, z, 0.3) || inCave(x, z, -1.8)) continue;
      if (k.occ && !occFree(x, z, k.foot * s)) continue;
      const y = o.y ?? groundAt(x, z); s = Math.min(s, (-0.4 - y) / k.h); if (s < k.s[0] * 0.5) continue;
      if (o.test && !o.test(x, z, y)) continue;
      if (k.occ) occAdd(x, z, k.foot * s);
      normalAt(x, z, y, _n);
      place(k, R() < 0.8 ? v0 : (R() * k.variants.length) | 0, x, y, z, s, _n, o); placed++;
    }
    return placed;
  }
  // zone rule tables: kind weights (each kind also gets its own patch noise, so species grow in patches)
  const ZONES = {
    crest: { elkhorn: 5, fire: 4, staghorn: 1.5, boulder: 1.4, brain: 1, encrust: 1.4, rubble: 1.2, finger: 0.8 },
    spur: { staghorn: 2.4, boulder: 3, brain: 2.2, pillar: 0.6, finger: 1.2, whip: 1.8, fan: 1.4, encrust: 1, tube: 0.5, duster: 0.6, elkhorn: 0.6, anemone: 0.15 },
    groove: { rubble: 3, brain: 0.25, duster: 0.3, encrust: 0.3, rock: 0.3 },
    face: { fan: 2.4, tube: 2.2, whip: 2.2, encrust: 2.5, barrel: 0.8, duster: 0.6 },
    base: { barrel: 3, whip: 2, rubble: 1.6, fan: 1, tube: 1, rock: 1.4 },
    shallow: { boulder: 2.4, brain: 2, finger: 1.4, fire: 1, whip: 1.4, staghorn: 0.8, rubble: 1.2, encrust: 0.6, anemone: 0.1 },
    lagoon: { brain: 2.5, boulder: 3, staghorn: 1.4, finger: 1, whip: 1.8, fan: 1, anemone: 0.2, duster: 0.5, pillar: 0.5, rock: 0.8, rubble: 1, tube: 0.4, encrust: 0.6 },
    edge: { rubble: 1.6, rock: 1, boulder: 0.8, whip: 0.5, brain: 0.4 },
    deep: { fan: 1.6, whip: 2, barrel: 1.6, tube: 1, rock: 1 },
    headTop: { brain: 2.4, boulder: 2.6, staghorn: 1.6, pillar: 0.8, whip: 1.4, anemone: 0.3, encrust: 1.2, duster: 0.5, finger: 1, fire: 0.6, fan: 0.8 },
    headSide: { fan: 1.6, encrust: 3, tube: 1.3, whip: 1, duster: 1, anemone: 0.2 },
  };
  const ZW = Object.fromEntries(Object.entries(ZONES).map(([z, t]) => [z, Object.entries(t)]));
  function pickKind(zone, x, z) {
    const list = ZW[zone]; let sum = 0; const w = _wts;
    for (let i = 0; i < list.length; i++) { const ki = KIDX[list[i][0]]; w[i] = list[i][1] * (0.12 + 1.6 * sm(-0.25, 0.5, N(x * 0.06 + ki * 17.3, z * 0.06 - ki * 9.1))); sum += w[i]; }
    let r = R() * sum; for (let i = 0; i < list.length; i++) { r -= w[i]; if (r <= 0) return list[i][0]; }
    return list[list.length - 1][0];
  }
  const _wts = new Float32Array(32);
  function zoneAt(x, z, y) {
    const d = -y; if (d < 0.9) return null;
    const f = frame(x, z), w = weightAt(x, z);
    if (w > 0.5 && f.s > -24) {
      if (f.sw > 14) return d > 12 ? 'deep' : null;
      if (f.sw > 5.5) return 'base';
      if (f.sw > 0.3) return 'face';
      if (f.s < -14.5) return 'crest';
      return sm(0.38, 0.68, plan.spurP(f.u, Math.min(f.s, 0))) > 0.45 ? 'spur' : 'groove';
    }
    const rm = reefMask(x, z);
    if (rm > 0.3) {   // back reef: patch reefs on open sand (about a third of the floor), a clean apron near the beach
      if (d < 1.8 || N(x * 0.07 + 31, z * 0.07 - 17) + 0.3 * N(x * 0.21 - 3, z * 0.21 + 5) < 0.12) return null;
      return d < 3 ? 'shallow' : 'lagoon';
    }
    if (rm > 0.05) return 'edge';
    return d > 11 ? 'deep' : null;
  }

  // 1) ground growth across the reef, by zone
  const ACCEPT = { crest: 1, spur: 1, groove: 0.45, face: 1, base: 0.55, shallow: 0.9, lagoon: 0.75, edge: 0.3, deep: 0.1 };
  let seeds = 0;
  for (let i = 0; i < 9000 && seeds < 1000; i++) {
    const x = cx + (R() * 2 - 1) * RX * 1.35, z = cz - RZ * 0.25 + (R() * 2 - 1) * RZ * 1.65;
    if (inChannel(x, z) || inArch(x, z, -2)) continue;
    const y = terrainAt(x, z), zone = zoneAt(x, z, y); if (!zone || R() > ACCEPT[zone]) continue;
    const key = pickKind(zone, x, z);
    if (cluster(key, x, z)) seeds++;
    if (zone === 'groove' && R() < 0.12) anchors.sand.push({ x, z, r: 1.6 });
    if (zone === 'base' && R() < 0.05) anchors.sand.push({ x, z, r: 2.4 });
  }
  // 2) the crest: a dense band of elkhorn and fire coral
  for (let i = 0; i < 420; i++) {
    const phi = 2.75 + R() * 1.4, p = pointAt(phi, -23 + R() * 8, _fp), y = terrainAt(p.x, p.z);
    frame(p.x, p.z); if (weightAt(p.x, p.z) < 0.4 || -y > 3.5) continue;
    cluster(pickKind('crest', p.x, p.z), p.x, p.z);
  }
  // 3) the wall face: fans, sponges, whips, crusts, sticking out from the rock
  for (let i = 0; i < 560; i++) {
    const phi = 2.85 + R() * 1.2, f0 = frame(pointAt(phi, 0, _fp).x, _fp.z), swOff = f0.s - f0.sw;
    const p = pointAt(phi, swOff + 0.4 + R() * 5.0, _fp), y = groundAt(p.x, p.z);
    frame(p.x, p.z); if (weightAt(p.x, p.z) < 0.5) continue;
    const key = pickKind('face', p.x, p.z);
    cluster(key, p.x, p.z, { n: Math.min(3, ri(KINDS[key].n[0], KINDS[key].n[1])), spreadK: 0.6 });
  }
  // 4) the heads: crowns of mixed coral, fans and crusts on the flanks
  for (const d of domes) {
    const area = Math.PI * d.r * d.r * d.ax * d.az, nTop = Math.round(area * 0.45), nSide = Math.round(d.r * 4);
    for (let i = 0; i < nTop; i++) {
      const a = R() * TAU, t = Math.sqrt(R()) * 0.8, x = d.x + Math.sin(a) * d.r * t * d.ax, z = d.z + Math.cos(a) * d.r * t;
      cluster(pickKind('headTop', x, z), x, z, { n: ri(1, 3), spreadK: 0.6 });
    }
    for (let i = 0; i < nSide; i++) {
      const a = R() * TAU, t = 0.82 + R() * 0.15, x = d.x + Math.sin(a) * d.r * t, z = d.z + Math.cos(a) * d.r * t;
      cluster(pickKind('headSide', x, z), x, z, { n: ri(1, 2), spreadK: 0.4 });
    }
    // sand halo: rubble and mushrooms at the foot
    for (let i = 0; i < 2; i++) { const a = R() * TAU, o = d.r * d.ax + 1.2 + R() * 1.5; cluster(R() < 0.6 ? 'rubble' : 'mushroom', d.x + Math.sin(a) * o, d.z + Math.cos(a) * o); }
  }
  // 5) arch and cave dressing
  for (let k = 0; k < 14; k++) {
    const t = R() * 2 - 1, x = arch.x + Math.sin(arch.ang) * 3.4 * t * 1.05 + (R() - 0.5) * 0.8, z = arch.z + Math.cos(arch.ang) * 3.4 * t * 1.05 + (R() - 0.5) * 0.8;
    const key = pick(['fan', 'soft', 'encrust', 'tube', 'anemone', 'encrust', 'duster']);
    const kk = KINDS[key], y = arch.top + 0.55 + 0.35 * (1 - t * t);
    place(kk, (R() * kk.variants.length) | 0, x, y, z, mix(kk.s[0], kk.s[1], R()) * 0.8, UP);
  }
  for (let k = 0; k < 18; k++) { const a = R() * TAU, o = 2 + R() * 5; cluster(pick(['rubble', 'mushroom', 'rubble', 'clam', 'anemone', 'duster']), arch.x + Math.sin(a) * o, arch.z + Math.cos(a) * o, { n: ri(1, 3) }); }
  for (let k = 0; k < 10; k++) { const a = R() * TAU, o = 0.5 + R() * 2.2; const x = cave.x + Math.sin(a) * o, z = cave.z + Math.cos(a) * o; const kk = KINDS[pick(['duster', 'tube', 'encrust', 'rubble'])]; place(kk, 0, x, terrainAt(x, z), z, mix(kk.s[0], kk.s[1], R()) * 0.8, UP); }
  for (const b of blobs) if (R() < 0.45) { // crusts and fans on blob tops
    const key = pick(['encrust', 'encrust', 'fan', 'soft', 'tube', 'duster']), kk = KINDS[key];
    place(kk, (R() * kk.variants.length) | 0, b.x + (R() - 0.5) * b.sx * 0.6, b.y + b.sy * 0.8, b.z + (R() - 0.5) * b.sz * 0.6, mix(kk.s[0], kk.s[1], R()) * 0.7, UP);
  }
  // 6) sea grass beds along the landward edge of the reef
  for (let i = 0, n = 0; i < 3000 && n < 70; i++) {
    const a = R() * TAU, rho = 0.75 + R() * 0.55, x = cx + Math.sin(a) * RX * rho, z = cz + Math.cos(a) * RZ * rho, y = terrainAt(x, z);
    const rm = reefMask(x, z); if (rm < 0.03 || rm > 0.4 || -y < 1.4 || -y > 6 || inChannel(x, z)) continue;
    frame(x, z); if (weightAt(x, z) > 0.2) continue;
    n++; cluster('grass', x, z, { test: (xx, zz) => reefMask(xx, zz) < 0.55 });
    if (R() < 0.25) anchors.sand.push({ x: x + 3, z, r: 2 });
  }
  // 7) the wreck: fans, anemones, crusts and sponges around the hull
  for (let i = 0; i < 70; i++) {
    const a = R() * TAU, o = 4 + R() * 10, x = wreck.x + Math.sin(a) * o, z = wreck.z + Math.cos(a) * o;
    cluster(pick(['fan', 'fan', 'anemone', 'encrust', 'tube', 'whip', 'rubble', 'barrel', 'soft']), x, z, { n: ri(1, 3) });
  }
  // the old brain coral itself: pale and mottled with age, a ring of small corals and anemones at its foot
  if (oldBrain) {
    const kb = KINDS.brain, ob = oldBrain;
    place(kb, 1, ob.x, ob.y, ob.z, ob.s, UP, { align: 0, ry: ob.ry, c: new THREE.Color('#b8aa84') });
    for (let i = 0; i < 16; i++) { const a = R() * TAU, o = ob.s * 1.05 + 0.4 + R() * 1.6; cluster(pick(['anemone', 'rubble', 'mushroom', 'encrust', 'duster', 'clam', 'boulder']), ob.x + Math.sin(a) * o, ob.z + Math.cos(a) * o, { n: ri(1, 2) }); }
    anchors.heads.push({ x: ob.x, y: ob.y + 0.62 * ob.s, z: ob.z, r: ob.s });
  }
  // lagoon sand patches (for garden eels), spaced out
  for (let i = 0; i < 400 && anchors.sand.length < 60; i++) {
    const x = cx + (R() * 2 - 1) * RX * 0.8, z = cz + (R() * 2 - 1) * RZ * 0.8, y = groundAt(x, z);
    if (reefMask(x, z) < 0.4 || -y < 4 || terrainAt(x, z) !== y || !occFree(x, z, 2.2)) continue;
    frame(x, z); if (weightAt(x, z) > 0.1) continue;
    anchors.sand.push({ x, z, r: 2.2 });
  }
  { const keep = []; for (const s of anchors.sand) if (keep.every((k) => Math.hypot(k.x - s.x, k.z - s.z) > 5)) keep.push(s); anchors.sand = keep; }

  // no turtle grass on the halos (filtered after placement so the rng stream, and so the layout, is unchanged)
  KINDS.grass.items = KINDS.grass.items.map((l) => l.filter((it) => haloAt(it.x, it.z) < REEFZONE.haloGrass));
  mark('placement');
  // ---------------- instanced meshes (LOD: near full, far cheap, beyond culled; see LodInstances) ----------------
  const lod = new LodInstances(group, 'reef'), react = [];
  let instances = 0, castTris = 0;
  for (const key of KEYS) {
    const k = KINDS[key], L = LIBK[key];
    k.variants.forEach((geo, vi) => {
      const items = k.items[vi]; if (!items.length) return;
      // near / far: small dwellers fade first; big structural corals stay to the edge of the reef
      const set = lod.add(geo, L.lo[vi], items, { mat: reefLib().MAT[k.mat], cast: k.cast, react: k.react, h: k.h, label: key + '-' + vi, near: k.small ? 13 : 20, far: k.small ? 34 : 75 });
      if (k.react) {
        const pos = new Float32Array(items.length * 3); items.forEach((it, i) => { pos[i * 3] = it.x; pos[i * 3 + 1] = it.y + 0.3 * it.s; pos[i * 3 + 2] = it.z; });
        const hold = new Float32Array(items.length), sens = new Float32Array(items.length); for (let i = 0; i < items.length; i++) sens[i] = key === 'clam' ? 2.8 + R() * 1.2 : 1.8 + R() * 1.6;
        react.push({ key, set, arr: set.react.val, pos, hold, sens, n: items.length });
      }
      instances += items.length; if (k.cast) castTris += L.tris[vi] * items.length;
    });
  }
  const tris = lod.fullTris(), meshes = lod.sets;
  const structTris = structGeo.attributes.position.count / 3;
  mark('meshes');

  // ---------------- per-frame: LOD lists from the camera; dusters and clams react to the diver ----------------
  let view = null; const _cp = new V3(), _cd = new V3(); let lodT = 0;
  function update(dt, pp) {
    if (view) {
      view.getWorldPosition(_cp); view.getWorldDirection(_cd);
      lodT -= dt;
      if (lod.refresh(_cp, _cd, view.fov, view.aspect, lodT < -2)) lodT = 0;
    } else if (pp && lod.stats.refreshes === 0) { _cp.set(pp.x, (pp.y ?? 0) + 8, pp.z); lod.refresh(_cp, _cd.set(0, -1, 0), 60, 1.8, true); }
    if (!pp) return;
    const px = pp.x, py = pp.y, pz = pp.z;
    for (let r = 0; r < react.length; r++) {
      const g = react[r], clam = g.key === 'clam', arr = g.arr, pos = g.pos;
      let changed = false;
      for (let i = 0; i < g.n; i++) {
        const dx = pos[i * 3] - px, dy = pos[i * 3 + 1] - py, dz = pos[i * 3 + 2] - pz, near = dx * dx + dy * dy + dz * dz < g.sens[i] * g.sens[i];
        const v0 = arr[i];
        if (near) { g.hold[i] = clam ? 3 + (i % 5) * 0.4 : 1.5 + (i % 7) * 0.3; arr[i] = Math.min(1, v0 + dt * (clam ? 1.6 : 9)); }
        else if (v0 > 0) { g.hold[i] -= dt; if (g.hold[i] <= 0) arr[i] = Math.max(0, v0 - dt * (clam ? 0.2 : 0.45)); }
        if (arr[i] !== v0) changed = true;
      }
      if (changed) lod.pushReact(g.set);
    }
  }
  /** The camera the LOD lists follow (reef-life.js sets it; without one the reef uses the focus). */
  function setView(cam) { view = cam; }

  const buildMs = performance.now() - t0;
  const stats = {
    buildMs: Math.round(buildMs), phases, drawCalls: meshes.length * 2 + 1, shadowDrawCalls: meshes.filter((m) => m.hi.castShadow).length * 2 + 1, lod: lod.stats,
    kinds: KEYS.length, variants: meshes.length, instances, instancedTriangles: tris, structureTriangles: structTris,
    shadowTriangles: castTris + structTris, heads: domes.filter((d) => d.head).length, oldBrain: oldBrain && { x: +oldBrain.x.toFixed(1), y: +oldBrain.y.toFixed(1), z: +oldBrain.z.toFixed(1) }, domes: domes.length, colliders: colliders.length,
    perKind: Object.fromEntries(KEYS.map((k) => [k, KINDS[k].items.reduce((a, l) => a + l.length, 0)])),
    trisPerVariant: Object.fromEntries(KEYS.map((k) => [k, LIBK[k].tris])), loTrisPerVariant: Object.fromEntries(KEYS.map((k) => [k, LIBK[k].loTris])),
  };
  // anchors (world coordinates):
  //   heads    [{x,y,z,r}]          top centre of each rock head (bommie / patch reef), r = footprint radius
  //   holes    [{x,y,z,nx,ny,nz}]   crevice mouths (n = unit outward direction) for eels and lobsters
  //   anemones [{x,y,z,r}]          base centre of each anemone, r = tentacle radius
  //   sand     [{x,z,r}]            sand patches and channels (grooves, lagoon pockets, wall foot) for garden eels and rays
  //   ledges   [{x,y,z,r}]          flat rock shelves (wall ledges, arch top), y = surface
  //   caves    [{x,y,z,r,nx?,nz?,overhang?}]  open water inside the cave (nx,nz = mouth direction) and under overhangs
  //   arches   [{x,y,z,r,ax,az,clearance}]    the swim-through: centre of the passage, axis (ax,az) along the span
  //   wall     [{x,y,z,nx,nz}]      points on the drop-off face at 9.5 m, with the outward direction
  return { group, update, setView, lod, collide, solidAt, anchors, colliders, stats, solidTop, arch, cave,
    crestLine: (step) => plan.crestLine(step).map((p) => { p.y = terrainAt(p.x, p.z); return p; }),   // for the surf (workstream C)
    halo: plan.halo };
}

// =====================================================================================================
// Outer reefs: each atlas reef zone has its own personality, built as a handful of dive sites that stream in near
// the focus (a few ms per frame) and are disposed when you sail away. Home keeps its reef above (buildReef).
//
//   buildReefFor(zone, ctx) -> { zone, sites, update(dt, focus, camera, diver), collide(p, r), solidTop(x, z, h),
//                                onLoad(fn), onUnload(fn), stats, dispose() }
//     zone: an atlas ZONES record (kind 'reef'); ctx: { groundAt, parent (THREE.Object3D), budgetMs?, loadR?, dropR? }
//     Each site: { id, name, theme, x, z, r, y, nx, nz, loaded, group, anchors, features } once loaded.
// Sites are placed by marching out from the island over the real sea floor (world.groundAt) to a target depth, so they
// sit right whatever island shape is loaded. Rock heads built here are solid through collide(); they are not part of
// world.groundAt (solidTop(x, z, h) is exported so the world can fold them in later).
// =====================================================================================================
const PERSONALITY = {
  'reef-atoll': {   // oceanic outer reef: clear blue water, olive and grey-brown corals, purple fans
    island: 'atoll', seed: 2201,
    pal: { stag: ['#a08a5a', '#968458', '#aa9262'], brain: ['#8e8a62', '#9a9068', '#a0946a', '#82846a'], boulder: ['#7a7c5c', '#86806a', '#8a7c62', '#747a66'],
      fan: ['#6e4c7a', '#7c5488', '#5e4a78', '#8a5c86'], whip: ['#6e5a62', '#7a6450', '#64566a'], tube: ['#7c5c8c', '#c8a83c', '#8a6a9a'], encrust: ['#8a6a7a', '#9a7a8a', '#a46a5a', '#b48a92'] },
    rock: ['#7f8a94', '#78838c', '#8a8f99'], turf: '#7fa29a',
    sites: [
      { id: 'gate', name: 'The gate', theme: 'spurs', bearing: -0.4, depth: -6.5, r: 46 },
      { id: 'station', name: 'Manta station', theme: 'station', bearing: 0.95, depth: -13, r: 34 },
      { id: 'wall', name: 'The blue wall', theme: 'wall', bearing: -1.35, depth: -19, r: 52 },
      { id: 'fans', name: 'Fan forest', theme: 'fans', bearing: 2.3, depth: -14, r: 38 },
    ],
  },
  'reef-cays': {   // sandbar reef: bright sand, golden and ochre corals, sea rods, sea grass at the edges
    island: 'cays', seed: 6601,
    pal: { stag: ['#bc965c', '#b08850', '#c4a064'], brain: ['#b09662', '#a98a52', '#b8a06a', '#a08a5a'], boulder: ['#a08458', '#98806a', '#a8905e', '#8e7c52'],
      fan: ['#8a5c88', '#b0944c', '#7c5480', '#bca050'], whip: ['#967858', '#8a6a5a', '#a08060'], encrust: ['#ae7a52', '#c08c50', '#a46a5a', '#b48a92'], finger: ['#b4a26c', '#ae9a64', '#bca874'] },
    rock: ['#a89c8a', '#9a9488', '#b0a490'], turf: '#a8b070',
    sites: [
      { id: 'eels', name: 'Eel garden', theme: 'eels', u: -70, side: 1, depth: -7, r: 30 },
      { id: 'ledges', name: 'Shark ledges', theme: 'ledges', u: 130, side: -1, depth: -9, r: 34 },
      { id: 'heart', name: 'The heart', theme: 'heart', u: -190, side: 1, depth: -4.6, r: 26 },
      { id: 'anchor', name: 'The old anchor', theme: 'anchor', u: 20, side: -1, depth: -6.5, r: 28 },
    ],
  },
};
for (const k in PERSONALITY) { const P = PERSONALITY[k]; for (const p in P.pal) P.pal[p] = P.pal[p].map(C); P.rock = P.rock.map(C); P.turf = C(P.turf); }

// site placement: march from an origin along a direction until the floor reaches the target depth
function placeSite(zone, spec, I, groundAt) {
  let ox, oz, dx, dz;
  if (spec.bearing != null) {   // atoll: bearings relative to the direction home (the passage faces home)
    const th = Math.atan2(-I.x, -I.z) + spec.bearing; ox = I.x; oz = I.z; dx = Math.sin(th); dz = Math.cos(th);
  } else {   // cays: along the bar (u), then off its side (v)
    const rot = zone.rot || 0, c = Math.cos(rot), s = Math.sin(rot), v0 = 22 * Math.sin(spec.u / 190);
    ox = I.x + spec.u * c - v0 * s; oz = I.z + spec.u * s + v0 * c; dx = -s * spec.side; dz = c * spec.side;
  }
  let best = null;
  let shallow = false;   // cross the reef flat (or the bar) first, so the lagoon behind it never counts
  for (let d = 10; d < 900; d += 2) {
    const x = ox + dx * d, z = oz + dz * d, g = groundAt(x, z);
    if (g > -2.6) shallow = true;
    if (shallow && g <= spec.depth) { best = { x, z, y: g, nx: dx, nz: dz }; break; }
  }
  if (!best) { const x = ox + dx * 300, z = oz + dz * 300; best = { x, z, y: groundAt(x, z), nx: dx, nz: dz }; }
  return Object.assign({ id: zone.id + ':' + spec.id, name: spec.name, theme: spec.theme, r: spec.r, loaded: false, state: 'out' }, best);
}

// ---------- rock heads for sites: domes and ridges (height-field solids drawn as flat-shaded meshes) ----------
const SSEG = 20, SRINGS = [0, 0.25, 0.45, 0.62, 0.76, 0.87, 0.94, 0.985, 1.0];
function siteRocks(groundAt, rng) {
  const domes = [];
  function add(x, z, r, H, o = {}) {
    const ax = o.ax ?? 1, az = o.az ?? 1, rot = o.rot ?? rng() * TAU, c = Math.cos(rot), s = Math.sin(rot);
    let g = Infinity;
    for (let k = 0; k < 9; k++) { const a = k / 8 * TAU, dd = k ? 0.9 : 0, lx = Math.sin(a) * r * ax * dd, lz = Math.cos(a) * r * az * dd; g = Math.min(g, groundAt(x + lx * c + lz * s, z - lx * s + lz * c)); }
    const y0 = g - 0.35, ceil = o.ceil ?? -1.4;
    H = Math.min(H, ceil - y0); if (H < 0.4) return null;
    const sd = rng() * 100, Rt = new Float32Array(SSEG + 1);
    for (let j = 0; j <= SSEG; j++) { const a = (j % SSEG) / SSEG * TAU; Rt[j] = r * (1 + (o.rough ?? 0.2) * N(Math.sin(a) * 1.3 + sd, Math.cos(a) * 1.3 - sd) + 0.08 * N(Math.sin(a) * 3.1 + sd, Math.cos(a) * 3.1)); }
    const d = { x, z, y0, H, r, ax, az, rot, c, s, Rt, ceil, sd, pw: o.pw ?? 3.2, flat: o.flat ?? 0, rMax: 0, rock: o.rock };
    for (let j = 0; j < SSEG; j++) d.rMax = Math.max(d.rMax, Rt[j] * Math.max(ax, az));
    domes.push(d); return d;
  }
  function prof(d, t, x, z) {
    let y = d.y0 + d.H * Math.sqrt(Math.max(0, 1 - Math.pow(t, d.pw))) + d.H * 0.1 * N(x * 0.7 + d.sd, z * 0.7) * (1 - t * t);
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
  // grid index (4 m cells) so top() only tests the domes that can cover a point; rebuilt by bounds()
  let bx0 = Infinity, bz0 = Infinity, bx1 = -Infinity, bz1 = -Infinity, GW = 0, GH = 0, cell = [];
  const CS = 4;
  function bounds() {
    bx0 = bz0 = Infinity; bx1 = bz1 = -Infinity;
    for (const d of domes) { bx0 = Math.min(bx0, d.x - d.rMax); bx1 = Math.max(bx1, d.x + d.rMax); bz0 = Math.min(bz0, d.z - d.rMax); bz1 = Math.max(bz1, d.z + d.rMax); }
    if (!domes.length) return;
    GW = Math.ceil((bx1 - bx0) / CS) + 1; GH = Math.ceil((bz1 - bz0) / CS) + 1; cell = Array.from({ length: GW * GH }, () => []);
    domes.forEach((d) => { for (let gz = Math.floor((d.z - d.rMax - bz0) / CS); gz <= Math.floor((d.z + d.rMax - bz0) / CS); gz++) for (let gx = Math.floor((d.x - d.rMax - bx0) / CS); gx <= Math.floor((d.x + d.rMax - bx0) / CS); gx++) if (gx >= 0 && gz >= 0 && gx < GW && gz < GH) cell[gz * GW + gx].push(d); });
  }
  function top(x, z, h) {
    if (!(x >= bx0 && x <= bx1 && z >= bz0 && z <= bz1)) return h;
    const l = cell[Math.floor((z - bz0) / CS) * GW + Math.floor((x - bx0) / CS)]; if (!l) return h;
    for (let i = 0; i < l.length; i++) { const y = domeY(l[i], x, z); if (y > h) h = y; }
    return h;
  }
  function mesh(sb, P, i0 = 0, i1 = domes.length) {
    const tcol = new THREE.Color(), PINK = C('#c98ba6'), PURP = C('#9b86b8'), gv = new Float32Array(SRINGS.length * SSEG * 6), NR = SRINGS.length;
    for (let di = i0; di < Math.min(i1, domes.length); di++) {
      const d = domes[di];
      const base = d.rock || P.rock[(d.sd * 7 | 0) % P.rock.length], top1 = d.y0 + d.H, top0 = d.y0 + d.H * 0.7;
      for (let i = 0; i < NR; i++) for (let j = 0; j < SSEG; j++) {
        const t = SRINGS[i], a = j / SSEG * TAU, Rr = d.Rt[j] * t, lx = Math.sin(a) * Rr * d.ax, lz = Math.cos(a) * Rr * d.az;
        const x = d.x + lx * d.c + lz * d.s, z = d.z - lx * d.s + lz * d.c, y = t >= 1 ? d.y0 - 0.9 : prof(d, t, x, z);
        const n1 = N(x * 0.45 + 3, z * 0.45 + y * 0.5), n2 = N(x * 1.3 - y, z * 1.3 + 5);
        tcol.copy(base).lerp(n1 > 0 ? PINK : PURP, sm(0.15, 0.55, Math.abs(n1)) * 0.5).multiplyScalar(0.92 + 0.16 * n2).lerp(P.turf, sm(top0, top1, y) * 0.45);
        const o = (i * SSEG + j) * 6; gv[o] = x; gv[o + 1] = y; gv[o + 2] = z; gv[o + 3] = tcol.r; gv[o + 4] = tcol.g; gv[o + 5] = tcol.b;
      }
      const V = (i, j) => (i * SSEG + (j % SSEG)) * 6, js = d.r * Math.max(d.ax, d.az) < 3.2 ? 2 : 1;
      for (let i = 0; i < NR - 1; i++) for (let j = 0; j < SSEG; j += js) {
        const A = V(i, j), B = V(i + 1, j), Cc = V(i + 1, j + js), E = V(i, j + js);
        sb.tri(gv, A, Cc, B, 0.92 + sb.rng() * 0.16); if (i) sb.tri(gv, A, E, Cc, 0.92 + sb.rng() * 0.16);
      }
    }
  }
  return { domes, add, domeY, top, mesh, bounds };
}

// a heavy old admiralty anchor (shank along +z, crown at z = 0), about 4.6 m long, with a trailing chain
function oldAnchor(seed) {
  const b = new GB(seed), iron = (v) => gray(0.55 + 0.15 * N(v.x * 3, v.z * 3 + v.y * 2));
  b.add(tubeGeo([new V3(0, 0.25, 0), new V3(0, 0.3, 2.2), new V3(0, 0.32, 4.4)], [0.16, 0.15, 0.13], 6, true), null, iron, { tint: 0.6 });
  b.add(new THREE.TorusGeometry(0.34, 0.07, 5, 10), mat(0, 0.36, 4.75, 0, 0, 0), iron, { tint: 0.6 });   // ring
  b.add(tubeGeo([new V3(-1.7, 0.55, 3.9), new V3(0, 0.62, 3.95), new V3(1.7, 0.62, 3.9)], [0.12, 0.14, 0.12], 6, true), null, gray(0.42), { tint: 0.4 });   // wooden stock
  for (const sg of [-1, 1]) {   // curved arms with flukes
    const p0 = new V3(0, 0.25, 0.1), p1 = new V3(sg * 0.75, 0.3, -0.35), p2 = new V3(sg * 1.35, 0.55, 0.15), p3 = new V3(sg * 1.55, 0.9, 0.75);
    b.add(tubeGeo([p0, p1, p2, p3], [0.15, 0.14, 0.12, 0.08], 6, true), null, iron, { tint: 0.6 });
    b.add(unitIco0, mat(sg * 1.45, 0.72, 0.45, 0.7, sg * 0.6, 0, 0.42, 0.08, 0.55), iron, { tint: 0.6 });
  }
  for (let i = 0; i < 18; i++) {   // chain links trailing off the ring, half buried
    const z = 5.1 + i * 0.34, x = Math.sin(i * 0.35) * 0.8 + i * 0.05, y = 0.1 - i * 0.012;
    b.add(new THREE.TorusGeometry(0.16, 0.045, 4, 8), mat(x, y, z, Math.PI / 2 * (i & 1), 0.2, Math.PI / 2 * ((i + 1) & 1)), gray(0.5), { tint: 0.5 });
  }
  return b;
}

const _sp = new V3();
function* buildSiteGen(site, P, ctx) {
  const t0 = performance.now(), rng = mulberry(P.seed + site.id.length * 131 + ((site.x * 7 + site.z * 13) | 0)), R = () => rng();
  const pick = (a) => a[(rng() * a.length) | 0], ri = (a, b) => a + ((rng() * (b - a + 1)) | 0);
  const ground = ctx.groundAt, group = new THREE.Group(); group.name = 'reefs-' + site.id.replace(':', '-');
  const rocks = siteRocks(ground, rng), top = (x, z) => rocks.top(x, z, ground(x, z));
  const anchors = { heads: [], holes: [], anemones: [], sand: [], ledges: [], caves: [] }, features = {}, colliders = [];
  const nx = site.nx, nz = site.nz, tx = nz, tz = -nx, sx = site.x, sz = site.z;   // n = seaward, t = along the reef
  const at = (s, u) => ({ x: sx + nx * s + tx * u, z: sz + nz * s + tz * u });
  const LIBK = reefLib().kinds, items = {};
  const pal = (key) => P.pal[key] ?? P.pal[KIND_DEFS[key].pal] ?? PAL[KIND_DEFS[key].pal];
  // occupancy (keeps big corals apart)
  const occ = new Map(), OC = 2;
  const occFree = (x, z, r) => { const gx = Math.floor(x / OC), gz = Math.floor(z / OC); for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const l = occ.get((gx + i) * 73856 + (gz + j)); if (l) for (let k = 0; k < l.length; k += 3) { const dx = l[k] - x, dz = l[k + 1] - z, rr = (l[k + 2] + r) * 0.72; if (dx * dx + dz * dz < rr * rr) return false; } } return true; };
  const occAdd = (x, z, r) => { const key = Math.floor(x / OC) * 73856 + Math.floor(z / OC); let l = occ.get(key); if (!l) occ.set(key, l = []); l.push(x, z, r); };
  const UPV = new V3(0, 1, 0), _n = new V3(), _u = new V3();
  const normalAt = (x, z, y) => { const e = 0.4; return _n.set(y - top(x + e, z), e, y - top(x, z + e)).normalize(); };
  // place one item of a kind. o: { s, y, c, ry, align, v (variant), occ: false }
  function put(key, x, z, o = {}) {
    if (key in CARIB) { key = CARIB[key]; if (!key) return null; o = { ...o, v: undefined }; }
    const k = KIND_DEFS[key], y = o.y ?? top(x, z), s0 = o.s ?? mix(k.s[0], k.s[1], R());
    const s = Math.min(s0, (-0.5 - y) / k.h, (HMAX[key] ?? 1.5) / k.h); if (s < 0.15) return null;
    if (o.occ !== false && k.occ !== false && !occFree(x, z, (k.foot ?? 0.5) * s)) return null;
    if (o.occ !== false && k.occ !== false) occAdd(x, z, (k.foot ?? 0.5) * s);
    normalAt(x, z, y); _u.copy(UPV).lerp(_n, o.align ?? k.align ?? 0.4).normalize();
    let c = o.c;
    if (!c) { const pl = pal(key); c = pl[(R() * pl.length) | 0].clone(); const br = 1 + (R() - 0.5) * 0.22; c.multiplyScalar(br); }
    const v = o.v ?? ((R() * LIBK[key].hi.length) | 0), sy = s * mix(k.sy?.[0] ?? 0.9, k.sy?.[1] ?? 1.1, R());
    const it = { x, y, z, ux: _u.x, uy: _u.y, uz: _u.z, ry: o.ry ?? R() * TAU, s, sx: s * (0.9 + R() * 0.2), sy, sink: k.sink ?? 0.06, c };
    ((items[key] ??= LIBK[key].hi.map(() => []))[v]).push(it);
    if (key === 'anemone') anchors.anemones.push({ x, y, z, r: 0.45 * s });
    return it;
  }
  function cluster(key, x0, z0, o = {}) {
    if (key in CARIB) { key = CARIB[key]; if (!key) return; }
    const k = KIND_DEFS[key], n = o.n ?? ri(k.n[0], k.n[1]), base = mix(k.s[0], k.s[1], Math.pow(R(), 1.5)) * (o.scale ?? 1);
    for (let i = 0; i < n; i++) { const a = R() * TAU, d = i ? k.spread * Math.sqrt(R()) * (0.5 + 0.5 * base) * (o.spreadK ?? 1) : 0; put(key, x0 + Math.sin(a) * d, z0 + Math.cos(a) * d, { s: i ? base * (0.5 + 0.5 * R()) : base, c: o.c, ry: o.ry, align: o.align }); }
  }
  function weighted(table) { let sum = 0; for (const k in table) sum += table[k]; let r = R() * sum; for (const k in table) { r -= table[k]; if (r <= 0) return k; } return Object.keys(table)[0]; }
  const headTop = { table: 2, brain: 2.4, boulder: 2, staghorn: 2, soft: 1.5, anemone: 1.2, encrust: 1.2, finger: 1, clam: 0.5, duster: 0.6, fan: 0.6 };
  const headSide = { fan: 2, encrust: 3, tube: 1.3, soft: 1, whip: 0.8, duster: 1.2, anemone: 0.4 };
  function dressHead(d, topW = headTop, sideW = headSide, dens = 0.45) {
    const area = Math.PI * d.r * d.r * d.ax * d.az, nTop = Math.round(area * dens), nSide = Math.round(d.r * Math.max(d.ax, d.az) * 3);
    for (let i = 0; i < nTop; i++) { const a = R() * TAU, t = Math.sqrt(R()) * 0.8, lx = Math.sin(a) * d.r * t * d.ax, lz = Math.cos(a) * d.r * t * d.az; cluster(weighted(topW), d.x + lx * d.c + lz * d.s, d.z - lx * d.s + lz * d.c, { n: ri(1, 3), spreadK: 0.6 }); }
    for (let i = 0; i < nSide; i++) { const a = R() * TAU, t = 0.84 + R() * 0.12, lx = Math.sin(a) * d.r * t * d.ax, lz = Math.cos(a) * d.r * t * d.az; cluster(weighted(sideW), d.x + lx * d.c + lz * d.s, d.z - lx * d.s + lz * d.c, { n: ri(1, 2), spreadK: 0.4 }); }
  }
  function headAnchor(d) { anchors.heads.push({ x: d.x, y: Math.min(d.y0 + d.H, d.ceil), z: d.z, r: Math.min(6, d.r * Math.max(d.ax, d.az) * 1.05) }); }
  function holesOn(d, n) {
    for (let k = 0; k < n; k++) {
      const a = R() * TAU, t = 0.84, lx = Math.sin(a) * d.r * t * d.ax, lz = Math.cos(a) * d.r * t * d.az, x = d.x + lx * d.c + lz * d.s, z = d.z - lx * d.s + lz * d.c;
      const y = Math.max(rocks.domeY(d, x, z), ground(x, z)); if (!Number.isFinite(y)) continue;
      let hx = x - d.x, hz = z - d.z; const l = Math.hypot(hx, hz) || 1; hx /= l; hz /= l;
      if (top(x + hx * 1.5, z + hz * 1.5) < y - 0.3) anchors.holes.push({ x, y, z, nx: hx * 0.954, ny: 0.3, nz: hz * 0.954 });
    }
  }
  function grassEdge(r, dMin, dMax, n) {   // sea grass where the floor is shallow enough, around the site
    for (let i = 0, m = 0; i < n * 12 && m < n; i++) { const a = R() * TAU, d = Math.sqrt(R()) * r, x = sx + Math.sin(a) * d, z = sz + Math.cos(a) * d, g = ground(x, z); if (-g < dMin || -g > dMax) continue; m++; cluster('grass', x, z, { c: PAL.grass[0] }); }
  }
  yield 1375;

  const theme = site.theme;
  if (theme === 'spurs') {
    // spur-and-groove: coral ridges running seaward with sand channels between, giant table corals on the spurs
    for (let k = -5; k <= 5; k++) {
      const u0 = k * 8.5 + (R() - 0.5) * 2.5;
      for (let s = -22; s <= 26; s += 4.2) {
        const p = at(s, u0 + Math.sin(s * 0.12 + k) * 1.4), g = ground(p.x, p.z); if (g > -1.6) continue;
        const d = rocks.add(p.x, p.z, 2.0 + R() * 0.7, 1.4 + R() * 1.4, { ax: 0.75, az: 1.5, rot: Math.atan2(nx, nz), pw: 2.6, ceil: -1.5 });
        if (d) d.spur = true;
      }
      const g0 = at(0, u0 + 4.25); anchors.sand.push({ x: g0.x, z: g0.z, r: 2 });
    }
    rocks.bounds(); yield 1389;
    for (let i = 0; i < rocks.domes.length; i++) {
      const d = rocks.domes[i];
      dressHead(d, { elkhorn: d.y0 + d.H > -3.5 ? 4 : 0.5, fire: d.y0 + d.H > -3.5 ? 2.5 : 0.3, staghorn: 2.5, table: 1.5, brain: 1.4, boulder: 1.5, finger: 1, encrust: 1, anemone: 0.5, soft: 0.6 }, headSide, 0.4);
      if (R() < 0.3) headAnchor(d);
      if (i % 3 === 2) yield 1394;
    }
    yield 1396;
    // giant tables: tiers of plates the size of a dinghy, with the grandfather of them all near the middle
    for (let i = 0; i < 9; i++) { const d = rocks.domes[(R() * rocks.domes.length) | 0], y = rocks.domeY(d, d.x, d.z); if (!Number.isFinite(y) || y > -3.2) continue; const it = put('table', d.x, d.z, { s: 2.0 + R() * 1.2, y, v: R() < 0.5 ? 0 : 1, align: 0.1, occ: false }); if (it) anchors.ledges.push({ x: d.x, y: y + 0.1, z: d.z, r: 1.4 }); }
    { const p = at(6, 0), y = top(p.x, p.z); if (y < -4) { put('table', p.x, p.z, { s: 3.4, y, v: 0, align: 0.05, occ: false, c: C('#8e7c52') }); features.giantTable = { x: p.x, y: y + 1.9, z: p.z, r: 3.5 }; anchors.heads.push({ x: p.x, y: y + 1.9, z: p.z, r: 3.2 }); } }
    for (let i = 0; i < 40; i++) { const g = anchors.sand[(R() * anchors.sand.length) | 0]; if (g) cluster(R() < 0.7 ? 'rubble' : 'mushroom', g.x + (R() - 0.5) * 4, g.z + (R() - 0.5) * 4); }
  } else if (theme === 'station') {
    // a flat-topped bommie on the sand where mantas come to be cleaned; little else grows on its crown
    const d = rocks.add(sx, sz, 3.8, 4.2, { pw: 5, flat: 0.6, ceil: -6.5, rough: 0.12 });
    for (let i = 0; i < 7; i++) { const a = R() * TAU, o = 9 + R() * 14; rocks.add(sx + Math.sin(a) * o, sz + Math.cos(a) * o, 1.4 + R() * 1.6, 1.5 + R() * 1.8); }
    rocks.bounds(); yield 1405;
    if (d) {
      const y = rocks.domeY(d, d.x, d.z);
      features.station = { x: d.x, y, z: d.z, r: d.r };
      for (let i = 0; i < 10; i++) { const a = R() * TAU, t = Math.sqrt(R()) * 0.7; put(pick(['encrust', 'encrust', 'boulder', 'brain', 'duster']), d.x + Math.sin(a) * d.r * t, d.z + Math.cos(a) * d.r * t, { s: 0.6 + R() * 0.5 }); }
      dressHead(d, { encrust: 1 }, { fan: 2, encrust: 2, tube: 1, whip: 1 }, 0.05);
      holesOn(d, 5);
    }
    for (const h of rocks.domes.slice(1)) { dressHead(h); headAnchor(h); holesOn(h, 2); yield 1413; }
    for (let i = 0; i < 18; i++) { const a = R() * TAU, o = 6 + R() * 20; const x = sx + Math.sin(a) * o, z = sz + Math.cos(a) * o; cluster(pick(['barrel', 'fan', 'whip', 'rubble', 'rubble']), x, z); }
    for (let i = 0; i < 8; i++) { const a = i / 8 * TAU + R() * 0.4, o = 7 + R() * 6; anchors.sand.push({ x: sx + Math.sin(a) * o, z: sz + Math.cos(a) * o, r: 2.6 }); }
  } else if (theme === 'wall') {
    // a rampart along the drop-off: steep-sided rock running along the reef, its seaward face falling into the blue
    for (let u = -44; u <= 44; u += 3.6) {
      const p = at(Math.sin(u * 0.05) * 3, u), g = ground(p.x, p.z);
      const d = rocks.add(p.x, p.z, 4.2 + R() * 0.8, -5.2 + 0.8 * N(u * 0.1, 3) - g + 0.35, { ax: 1.25, az: 0.85, rot: Math.atan2(-tz, tx), pw: 7, ceil: -4.4, rough: 0.14 });
      if (d) d.wall = true;
    }
    rocks.bounds(); yield 1423;
    features.wall = { x: sx, z: sz, nx, nz };
    for (let i = 0; i < rocks.domes.length; i++) {
      const d = rocks.domes[i];
      dressHead(d, { table: 2, staghorn: 2, boulder: 1.5, brain: 1.2, soft: 1, encrust: 1, anemone: 0.6, fan: 0.6 }, { fan: 3, whip: 2, tube: 2, encrust: 2, barrel: 0.6 }, 0.35);
      if (R() < 0.35) headAnchor(d);
      holesOn(d, 2);
      yield 1430;
    }
    yield 1432;
    // the seaward face: big fans, whips and sponges sticking out of the rock all the way down
    for (let i = 0; i < 160; i++) {
      const u = (R() - 0.5) * 90, p = at(3.2 + R() * 2.4, u), y = top(p.x, p.z);
      if (y < ground(p.x, p.z) + 0.3) continue;
      const key = weighted({ fan: 3, whip: 2, tube: 1.6, encrust: 2.2, barrel: 0.5, soft: 0.6 });
      put(key, p.x, p.z, { y, align: key === 'fan' ? 0.15 : 0.7, ry: Math.atan2(tx, tz) + (R() - 0.5) * 0.5 });
      if (i % 20 === 19) yield 1439;
    }
    // and the steep flanks themselves (the band t = 0.86..1 of each rampart dome), so the face is never bare rock
    for (const d of rocks.domes) {
      if (!d.wall) continue;
      for (let i = 0, n = Math.round(d.rMax * 12); i < n; i++) {
        const a = R() * TAU, f = a / TAU * SSEG, j = Math.floor(f), Rr = d.Rt[j] + (d.Rt[j + 1] - d.Rt[j]) * (f - j), t = 0.86 + R() * 0.13;
        const lx = Math.sin(a) * Rr * t * d.ax, lz = Math.cos(a) * Rr * t * d.az, x = d.x + lx * d.c + lz * d.s, z = d.z - lx * d.s + lz * d.c;
        const y = top(x, z), g = ground(x, z);
        if (y < g + 0.6 || Math.abs(y - rocks.domeY(d, x, z)) > 0.05) continue;   // on the sand, or covered by a neighbour
        const key = weighted({ encrust: 3, fan: 1.6, tube: 1.4, whip: 1, soft: 1, duster: 0.8, anemone: 0.3, barrel: 0.3 });
        put(key, x, z, { y, occ: false, align: key === 'fan' || key === 'whip' ? 0.3 : 0.8, s: key === 'barrel' ? 0.7 + R() * 0.4 : undefined });
      }
      yield 1450;
    }
    // ledges for the life: shelves along the crest
    for (let i = 0; i < 6; i++) { const p = at(1, (R() - 0.5) * 70); anchors.ledges.push({ x: p.x, y: top(p.x, p.z), z: p.z, r: 1.5 }); }
    for (let i = 0; i < 6; i++) { const p = at(-10 - R() * 8, (R() - 0.5) * 60); anchors.sand.push({ x: p.x, z: p.z, r: 2.4 }); }
    for (let i = 0; i < 30; i++) { const p = at(9 + R() * 12, (R() - 0.5) * 80); cluster(pick(['barrel', 'whip', 'fan', 'rock']), p.x, p.z); }
  } else if (theme === 'fans') {
    // a forest of sea fans, all turned broadside to the current that feeds them
    const across = Math.atan2(tx, tz);
    for (let i = 0; i < 5; i++) { const a = R() * TAU, o = R() * 18; const d = rocks.add(sx + Math.sin(a) * o, sz + Math.cos(a) * o, 1.5 + R() * 1.5, 1 + R() * 1.4); if (d) { headAnchor(d); holesOn(d, 2); } }
    rocks.bounds(); yield 1449;
    for (let i = 0; i < 230; i++) {
      const a = R() * TAU, o = Math.sqrt(R()) * site.r, x = sx + Math.sin(a) * o, z = sz + Math.cos(a) * o;
      const key = R() < 0.62 ? 'fan' : weighted({ whip: 3, barrel: 1, tube: 1, soft: 1, rock: 0.5 });
      put(key, x, z, { s: key === 'fan' ? 1.1 + R() * 1.3 : undefined, ry: key === 'fan' ? across + (R() - 0.5) * 0.35 : undefined, align: key === 'fan' ? 0.1 : undefined });
      if (i % 20 === 19) yield 1454;
    }
    for (const d of rocks.domes) { dressHead(d, { fan: 2, soft: 1.5, encrust: 1, anemone: 0.8, brain: 0.8 }, headSide, 0.4); yield 1456; }
    for (let i = 0; i < 6; i++) { const a = R() * TAU, o = 8 + R() * 18; anchors.sand.push({ x: sx + Math.sin(a) * o, z: sz + Math.cos(a) * o, r: 2.2 }); }
    features.fans = { x: sx, z: sz, r: site.r, across };
  } else if (theme === 'eels') {
    // a wide sand field (the garden) with low patch heads around its rim and sea grass toward the bar
    const fr = 15;
    features.eelField = { x: sx, z: sz, r: fr };
    anchors.sand.push({ x: sx, z: sz, r: 3 });
    for (let i = 0; i < 9; i++) { const a = i / 9 * TAU + R() * 0.4, o = fr + 4 + R() * 7; const d = rocks.add(sx + Math.sin(a) * o, sz + Math.cos(a) * o, 1.3 + R() * 1.3, 1.0 + R() * 1.2); }
    rocks.bounds(); yield 1465;
    for (const d of rocks.domes) { dressHead(d, { brain: 2, boulder: 2, soft: 2.2, finger: 1.4, anemone: 1.2, staghorn: 1, encrust: 1, clam: 0.4 }); headAnchor(d); holesOn(d, 1); yield 1466; }
    grassEdge(site.r + 10, 1.4, 4.6, 40);
  } else if (theme === 'ledges') {
    // long low ledges with an undercut lip on the sand side: nurse sharks sleep in the shade beneath
    features.rest = [];
    for (let k = 0; k < 3; k++) {
      const u0 = (k - 1) * 13 + (R() - 0.5) * 3, s0 = (k & 1) * 5;
      const c = at(s0, u0), along = Math.atan2(-tz, tx) + (R() - 0.5) * 0.5;   // the ridge's long (local x) axis runs along the reef
      const d = rocks.add(c.x, c.z, 2.2, 1.6 + R() * 0.6, { ax: 3.2, az: 1, rot: along, pw: 3, rough: 0.12 });
      if (!d) continue;
      headAnchor(d);
      // the lip: flattened slabs reaching out over the sand on the landward side
      const Lx = Math.cos(along), Lz = -Math.sin(along), sg = Math.sin(along) * nx + Math.cos(along) * nz > 0 ? -1 : 1, ox = Math.sin(along) * sg, oz = Math.cos(along) * sg;
      const lipY = d.y0 + 0.35 + 1.25;
      for (let j = -2; j <= 2; j++) {
        const px = d.x + Lx * j * 1.6 + ox * 2.6, pz = d.z + Lz * j * 1.6 + oz * 2.6;
        colliders.push({ x: px, y: lipY, z: pz, r: 0.5, sx: 1.4, sy: 0.4, sz: 1.2, ry: along });
        if (Math.abs(j) <= 1) features.rest.push({ x: px - ox * 0.3, y: ground(px - ox * 0.3, pz - oz * 0.3), z: pz - oz * 0.3, yaw: Math.atan2(Lx, Lz) + (j & 1 ? Math.PI : 0) });
      }
      anchors.caves.push({ x: d.x + ox * 2.6, y: d.y0 + 0.9, z: d.z + oz * 2.6, r: 0.7, overhang: true });
    }
    rocks.bounds(); yield 1487;
    for (const d of rocks.domes) { dressHead(d, { soft: 2.5, brain: 1.5, boulder: 1.5, fan: 1.2, encrust: 1.5, anemone: 1, finger: 1, whip: 0.8 }, headSide, 0.5); holesOn(d, 2); yield 1488; }
    for (let i = 0; i < 6; i++) { const a = R() * TAU, o = 10 + R() * 12; anchors.sand.push({ x: sx + Math.sin(a) * o, z: sz + Math.cos(a) * o, r: 2.4 }); }
    const small = [];
    for (let i = 0; i < 14; i++) { const a = R() * TAU, o = 8 + R() * 16; const d = rocks.add(sx + Math.sin(a) * o, sz + Math.cos(a) * o, 0.9 + R(), 0.6 + R() * 0.8); if (d) small.push(d); }
    rocks.bounds();
    for (let i = 0; i < small.length; i++) { dressHead(small[i]); if (i % 4 === 3) yield 1493; }
  } else if (theme === 'heart') {
    // a ring of coral in the shape of a heart, on clean white sand. Nobody on the cays will say who planted it.
    const S = 0.62, rot = Math.atan2(-site.x, -site.z) + Math.PI;   // the point of the heart faces away from home
    const cr = Math.cos(rot), sr = Math.sin(rot), hp = (t) => { const hx = 16 * Math.pow(Math.sin(t), 3), hz = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t); return { x: sx + (hx * cr + hz * sr) * S, z: sz + (-hx * sr + hz * cr) * S }; };
    const reds = [C('#b0544e'), C('#a8484a'), C('#bc6a5e'), C('#9c4a50'), C('#c07a66')];
    let len = 0, prev = hp(0);
    for (let t = 0.01; t < TAU; t += 0.01) { const p = hp(t); len += Math.hypot(p.x - prev.x, p.z - prev.z); if (len < 0.85) continue; len = 0; prev = p;
      const key = weighted({ brain: 2, boulder: 2, finger: 1.5, staghorn: 1.2, soft: 0.8 }), c = reds[(R() * reds.length) | 0].clone();
      put(key, p.x + (R() - 0.5) * 0.5, p.z + (R() - 0.5) * 0.5, { c, s: mix(0.7, 1.15, R()), occ: false }); }
    features.heart = { x: sx, z: sz, r: 9 };
    put('clam', sx, sz, { s: 1.2, occ: false, c: C('#3a7bff').multiplyScalar(1.3) });
    anchors.heads.push({ x: sx, y: ground(sx, sz) + 0.8, z: sz, r: 3 });
    for (let i = 0; i < 4; i++) { const a = R() * TAU, o = 14 + R() * 8; const d = rocks.add(sx + Math.sin(a) * o, sz + Math.cos(a) * o, 1.2 + R(), 0.9 + R()); }
    rocks.bounds(); yield 1507;
    for (const d of rocks.domes) { dressHead(d); headAnchor(d); yield 1508; }
    for (let i = 0; i < 5; i++) { const a = R() * TAU, o = 12 + R() * 8; anchors.sand.push({ x: sx + Math.sin(a) * o, z: sz + Math.cos(a) * o, r: 2.4 }); }
    grassEdge(site.r + 10, 1.4, 4, 30);
  } else if (theme === 'anchor') {
    // a ship's anchor three times the size of a man, overgrown; its chain runs off into the sand toward the lighthouse
    const ry = Math.atan2(-tx, -tz) + 0.4, g = ground(sx, sz);
    features.anchor = { x: sx, y: g, z: sz, ry, mesh: null };
    const ab = oldAnchor(77), am = new THREE.Mesh(ab.geometry(), reefLib().MAT.static);
    // an instanced material needs instance attributes: draw it as a single instance
    const im = new THREE.InstancedMesh(am.geometry, reefLib().MAT.static, 1); im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array([0.62, 0.48, 0.38]), 3);
    im.setMatrixAt(0, mat(sx, g - 0.12, sz, 0.04, ry, 0.08, 1, 1, 1)); im.name = 'reefs-anchor'; im.castShadow = true; im.receiveShadow = true; group.add(im); features.anchor.mesh = im;
    const sh = Math.sin(ry), ch = Math.cos(ry);
    for (let i = 0; i < 22; i++) {   // growth along the shank and arms
      const z = R() * 4.6, x = (z < 0.8 ? (R() - 0.5) * 3 : (R() - 0.5) * 0.3), wx = sx + x * ch + z * sh, wz = sz - x * sh + z * ch;
      put(pick(['encrust', 'encrust', 'fan', 'soft', 'anemone', 'tube', 'duster']), wx, wz, { y: g + 0.35, s: 0.35 + R() * 0.35, occ: false, align: 0.2 });
    }
    for (let k = -1; k <= 1; k += 2) colliders.push({ x: sx + k * 1.2 * ch, y: g + 0.5, z: sz - k * 1.2 * sh, r: 0.7 });
    for (let z = 0.5; z < 4.5; z += 1.1) colliders.push({ x: sx + z * sh, y: g + 0.35, z: sz + z * ch, r: 0.4 });
    anchors.heads.push({ x: sx + 2 * sh, y: g + 0.9, z: sz + 2 * ch, r: 2.6 });
    for (let i = 0; i < 6; i++) { const a = R() * TAU, o = 9 + R() * 12; const d = rocks.add(sx + Math.sin(a) * o, sz + Math.cos(a) * o, 1.3 + R() * 1.4, 1 + R() * 1.4); }
    rocks.bounds(); yield 1528;
    for (const d of rocks.domes) { dressHead(d); headAnchor(d); holesOn(d, 2); yield 1529; }
    for (let i = 0; i < 5; i++) { const a = R() * TAU, o = 5 + R() * 10; anchors.sand.push({ x: sx + Math.sin(a) * o, z: sz + Math.cos(a) * o, r: 2.2 }); }
    grassEdge(site.r + 8, 1.4, 4, 24);
  }
  rocks.bounds();
  yield 1534;
  // sand halos and rubble around every head; a few stray corals on the open floor
  for (let j = 0; j < rocks.domes.length; j++) { const d = rocks.domes[j]; if (j % 10 === 9) yield 1536; for (let i = 0; i < 2; i++) { const a = R() * TAU, o = d.r * Math.max(d.ax, d.az) + 1 + R() * 1.5; cluster(R() < 0.6 ? 'rubble' : 'mushroom', d.x + Math.sin(a) * o, d.z + Math.cos(a) * o); } }
  if (theme !== 'heart' && theme !== 'eels') for (let i = 0; i < 26; i++) { const a = R() * TAU, o = Math.sqrt(R()) * site.r, x = sx + Math.sin(a) * o, z = sz + Math.cos(a) * o; if (features.eelField && Math.hypot(x - sx, z - sz) < 18) continue; cluster(weighted({ boulder: 1, brain: 1, rubble: 1.5, soft: 0.8, rock: 0.6, encrust: 0.6 }), x, z); }
  yield 1538;

  // rock mesh
  // rock: one mesh per 16 heads, so no single step builds a big buffer
  const rockMeshes = []; let rockTris = 0;
  const flushRock = (b) => { if (!b.tris) return; const m = new THREE.Mesh(b.geometry(false), siteRockMat()); m.name = 'reefs-rock'; m.castShadow = m.receiveShadow = true; group.add(m); rockMeshes.push(m); rockTris += b.tris; };
  for (let i = 0; i < rocks.domes.length; i += 16) { const b = new GB(P.seed + i); rocks.mesh(b, P, i, i + 16); yield 1542; flushRock(b); yield 1542; }
  const sb = new GB(P.seed + 5);
  for (const c of colliders) if (c.sx) sb.add(blobGeo(1, 0.22, c.x * 0.37), mat(c.x, c.y, c.z, (R() - 0.5) * 0.2, c.ry, 0, c.sx, c.sy, c.sz), (v) => tmpC.copy(P.rock[0]).multiplyScalar(0.9 + 0.2 * clamp01(v.y - c.y + 0.4)).lerp(P.turf, sm(c.y, c.y + 0.4, v.y) * 0.4), { jitter: 0.1 });
  flushRock(sb);
  // lip slabs are elliptic: approximate each with three spheres for collisions
  const cols = [];
  for (const c of colliders) {
    if (!c.sx) { cols.push(c.x, c.y, c.z, c.r); continue; }
    for (let k = -1; k <= 1; k++) cols.push(c.x + Math.cos(c.ry) * k * c.sx * 0.6, c.y, c.z - Math.sin(c.ry) * k * c.sx * 0.6, Math.min(c.sy * 1.6, c.sz) * 0.75);
  }
  yield 1552;
  // instanced coral with LOD
  const lod = new LodInstances(group, 'reefs');
  for (const key in items) for (let vi = 0; vi < items[key].length; vi++) {
    const list = items[key][vi]; if (!list.length) continue;
    const k = KIND_DEFS[key];
    lod.add(LIBK[key].hi[vi], LIBK[key].lo[vi], list, { mat: reefLib().MAT[k.mat ?? 'static'], cast: k.cast, react: k.react, h: k.h, label: key + '-' + vi, near: k.small ? 13 : 20, far: k.small ? 34 : 75 });
    if (list.length > 150) yield 1556;
  }
  const reactSets = lod.sets.filter((s) => s.react).map((s) => ({ s, pos: null }));
  for (const r of reactSets) { const n = r.s.n, P4 = r.s.P; r.pos = P4; r.hold = new Float32Array(n); }
  yield 1562;

  // anchors: sorted from the site centre, spaced
  for (const k in anchors) if (Array.isArray(anchors[k])) anchors[k].sort((a, b) => Math.hypot(a.x - sx, a.z - sz) - Math.hypot(b.x - sx, b.z - sz));
  if (!anchors.heads.length) anchors.heads.push({ x: sx, y: ground(sx, sz) + 1, z: sz, r: 2 });
  { const keep = []; for (const s of anchors.sand) if (keep.every((k) => Math.hypot(k.x - s.x, k.z - s.z) > 4.5)) keep.push(s); anchors.sand = keep; }

  // collide: height-field rock (lift over a low step, slide off a steep side) and the sphere colliders
  const _g = { x: 0, z: 0 };
  function collide(p, rad = 0.45) {
    const dx0 = p.x - sx, dz0 = p.z - sz, reach = site.r + 30;
    if (dx0 * dx0 + dz0 * dz0 > reach * reach) return false;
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
    for (let o = 0; o < cols.length; o += 4) {
      const dx = p.x - cols[o], dy = p.y - cols[o + 1], dz = p.z - cols[o + 2], rr = cols[o + 3] + rad, d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < rr * rr && d2 > 1e-8) { const s = rr / Math.sqrt(d2); p.x = cols[o] + dx * s; p.y = cols[o + 1] + dy * s; p.z = cols[o + 2] + dz * s; hit = true; }
    }
    return hit;
  }
  let view = null, lodT = 0; const _cp = new V3(), _cd = new V3();
  function update(dt, cam, diver) {
    if (cam) { cam.getWorldPosition(_cp); cam.getWorldDirection(_cd); lodT -= dt; if (lod.refresh(_cp, _cd, cam.fov, cam.aspect, lodT < -2)) lodT = 0; }
    if (!diver) return;
    for (const r of reactSets) {   // clams close and dusters pull in when the diver comes close
      const s = r.s, v = s.react.val, P4 = r.pos; let ch = false;
      for (let i = 0; i < s.n; i++) {
        const dx = P4[i * 4] - diver.x, dy = P4[i * 4 + 1] - diver.y, dz = P4[i * 4 + 2] - diver.z, near = dx * dx + dy * dy + dz * dz < 6.5, v0 = v[i];
        if (near) { r.hold[i] = 2.5; v[i] = Math.min(1, v0 + dt * 3); } else if (v0 > 0) { r.hold[i] -= dt; if (r.hold[i] <= 0) v[i] = Math.max(0, v0 - dt * 0.3); }
        if (v[i] !== v0) ch = true;
      }
      if (ch) lod.pushReact(s);
    }
  }
  void view;
  const nItems = lod.sets.reduce((a, s) => a + s.n, 0);
  const stats = { buildMs: Math.round(performance.now() - t0), domes: rocks.domes.length, items: nItems, fullTris: lod.fullTris(), rockTris, lod: lod.stats };
  return {
    group, anchors, features, collide, update, lod, stats, solidTop: (x, z, h) => rocks.top(x, z, h),
    dispose() { lod.dispose(); for (const m of rockMeshes) m.geometry.dispose(); if (features.anchor?.mesh) { features.anchor.mesh.geometry.dispose(); features.anchor.mesh.dispose(); } group.clear(); },
  };
}
const tmpC = new THREE.Color();
let ROCK_MAT = null;
const siteRockMat = () => ROCK_MAT ??= makeToonMaterial({ vertexColors: true, key: 'reef-rock' });

/** Streams the dive sites of one atlas reef zone near the focus. See the block comment above. */
export function buildReefFor(zone, ctx) {
  const P = PERSONALITY[zone.id];
  if (!P) return null;
  const I = ISLANDS_REF.find((i) => i.id === P.island) ?? { x: zone.x, z: zone.z };
  const parent = ctx.parent, loadR = ctx.loadR ?? 360, dropR = ctx.dropR ?? 520, budget = ctx.budgetMs ?? 4;
  let sites = null;
  const loadFns = [], unloadFns = [], stats = { loaded: 0, building: null, stepMs: 0, buildMs: 0 };
  function plan() { sites = P.sites.map((s) => placeSite(zone, s, I, ctx.groundAt)); }
  let building = null;
  function drop(s) {
    if (s.state === 'in') for (const f of unloadFns) f(s);
    if (s.reef) { parent.remove(s.reef.group); s.reef.dispose(); }
    s.reef = null; s.gen = null; s.state = 'out'; s.loaded = false; s.group = null; s.anchors = null; s.features = null;
    if (building === s) building = null;
  }
  const api = {
    zone, personality: P,
    get sites() { if (!sites) plan(); return sites; },
    stats,
    onLoad(fn) { loadFns.push(fn); }, onUnload(fn) { unloadFns.push(fn); },
    /** dt, focus {x,z}, camera (LOD), diver (Vector3-like or null when not in the water) */
    update(dt, focus, camera, diver) {
      const dz = Math.hypot(focus.x - zone.x, focus.z - zone.z);
      if (!sites) { if (dz > (zone.r ?? Math.max(zone.rx, zone.rz)) + 800) return; plan(); }
      for (const s of sites) { const d = Math.hypot(s.x - focus.x, s.z - focus.z); if (s.state !== 'out' && d > dropR) drop(s); }
      if (!building) { let best = null, bd = loadR; for (const s of sites) { if (s.state !== 'out') continue; const d = Math.hypot(s.x - focus.x, s.z - focus.z); if (d < bd) { bd = d; best = s; } } if (best) { building = best; best.state = 'building'; best.gen = buildSiteGen(best, P, ctx); best.t0 = 0; } }
      if (building) {
        const s = building, t0 = performance.now();
        while (performance.now() - t0 < budget) {
          const ts = performance.now(), r = s.gen.next(), dtS = performance.now() - ts; if (dtS > stats.stepMs) { stats.stepMs = dtS; stats.stepAt = s.lastYield; } s.lastYield = r.value;
          if (r.done) { s.reef = r.value; s.gen = null; s.state = 'in'; s.loaded = true; s.group = s.reef.group; s.anchors = s.reef.anchors; s.features = s.reef.features; parent.add(s.group); building = null; stats.buildMs = s.reef.stats.buildMs; for (const f of loadFns) f(s); break; }
        }
        stats.building = building ? building.id : null;
      }
      let n = 0;
      for (const s of sites) if (s.state === 'in') { n++; s.reef.update(dt, camera, diver); }
      stats.loaded = n;
    },
    collide(p, r) { if (!sites) return false; let hit = false; for (const s of sites) if (s.state === 'in' && s.reef.collide(p, r)) hit = true; return hit; },
    solidTop(x, z, h) { if (!sites) return h; for (const s of sites) if (s.state === 'in') h = s.reef.solidTop(x, z, h); return h; },
    measure() { let tris = 0, full = 0; if (sites) for (const s of sites) if (s.state === 'in') { tris += s.reef.lod.stats.tris + s.reef.stats.rockTris; full += s.reef.stats.fullTris + s.reef.stats.rockTris; } return { tris, full }; },
    dispose() { if (sites) for (const s of sites) drop(s); },
  };
  return api;
}
