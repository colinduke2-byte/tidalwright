// Tidewright reef: coral and reef structure, built by code (seeded, so every load is the same reef).
//
// Two halves, both called from world.js:
//   planReef(ctx)        -> plan. Analytic terrain shaping for the fore reef: a reef crest just under the surface,
//                           spur-and-groove ridges with sand channels, and a drop-off wall. world.js folds
//                           plan.relief() into its terrain height and plan.paint() into its terrain colours.
//   buildReef(plan, ctx) -> reef. Rock heads (bommies), patch reefs, a swim-through arch, a small cave in the wall,
//                           ledges and overhangs, and about 20 kinds of coral, sponge and reef dwellers placed by zone.
//                           Registers the solid heads with plan.solidTop() (world.groundAt includes them).
//
// reef.update(dt, playerPos) animates the parts that react to the diver (feather dusters, giant clams).
// reef.collide(p, radius) pushes a point out of the 3D rock (arch, cave, ledges, overhangs) that a height field
// cannot describe. reef.anchors lists places for reef life (see the schema at the end of buildReef).
import * as THREE from 'three';
import { makeToonMaterial } from './shared.js';

const V3 = THREE.Vector3, TAU = Math.PI * 2;
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const C = (h) => new THREE.Color(h);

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
// in the sector phi 2.6..4.3; the wreck lies outside it, to the south-east.
export function planReef({ REEF, wreck, baseHeight, reefMask }) {
  const cx = REEF.x, cz = REEF.z, RX = REEF.rx, RZ = REEF.rz;
  const BB = { x0: cx - RX * 1.9, x1: cx + RX * 1.9, z0: cz - RZ * 2.7, z1: cz + RZ * 1.2 };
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
  };
  let solids = null;
  plan.setSolids = (fn) => { solids = fn; };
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
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position, v = new V3();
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
  const pos = [];
  const P = (t, j) => { const a = (j % segs) / segs * TAU, r = rad(a) * t; return [Math.sin(a) * r, hgt(t, a), Math.cos(a) * r]; };
  for (let i = 0; i < rings; i++) for (let j = 0; j < segs; j++) {
    const t0 = i / rings, t1 = (i + 1) / rings, a = P(t0, j), b = P(t1, j), c = P(t1, j + 1), d = P(t0, j + 1);
    if (i === 0) pos.push(...a, ...b, ...c); else pos.push(...a, ...b, ...c, ...a, ...c, ...d);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); return g;
}
const unitIco0 = new THREE.IcosahedronGeometry(1, 0), unitIco1 = new THREE.IcosahedronGeometry(1, 1);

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
  const g = new THREE.CylinderGeometry(rr, rr * 0.8, 0.1, 20, 1), p = g.attributes.position, v = new V3();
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
  const b = new GB(seed), g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position, v = new V3();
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
  for (let i = 0; i < n; i++) { const a = r() * TAU, d = r() * 0.32, s = 0.11 + r() * 0.1; b.add(unitIco1, mat(Math.sin(a) * d, s * 0.7 + r() * 0.18 * (1 - d * 2), Math.cos(a) * d, 0, 0, 0, s), (q) => gray(0.9 + 0.25 * q.y), { jitter: 0.12 }); }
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
    for (let k = 0; k < 3; k++) b.add(unitIco0, mat(p1.x + (r() - 0.5) * 0.18, p1.y + r() * 0.12, p1.z + (r() - 0.5) * 0.18, 0, r() * 6, 0, 0.07 + r() * 0.04), gray(0.95), { jitter: 0.15, sway: sw });
  }
  return b;
}
function seaWhips(seed, n, candelabra) {
  const b = new GB(seed), r = b.rng, col = (v) => gray(0.75 + 0.3 * clamp01(v.y / 2));
  const rod = (p0, dir, len, rad) => {
    const pts = [], rads = [], bend = (r() - 0.5) * 0.4;
    for (let i = 0; i <= 4; i++) { const t = i / 4; pts.push(new V3(p0.x + dir.x * len * t + bend * t * t, p0.y + dir.y * len * t, p0.z + dir.z * len * t + bend * 0.5 * t * t)); rads.push(rad * (1 - 0.6 * t)); }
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
  const b = new GB(seed), R = 5, A = 12;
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
  const outer = new THREE.LatheGeometry([[0.24, -0.05], [0.4, 0.2], [0.5, 0.55], [0.48, 0.85], [0.45, 1]].map(([x, y]) => new THREE.Vector2(x * w, y * h)), 16);
  const p = outer.attributes.position; for (let i = 0; i < p.count; i++) { _v.fromBufferAttribute(p, i); const k = 1 + 0.07 * Math.cos(Math.atan2(_v.z, _v.x) * 12); p.setXYZ(i, _v.x * k, _v.y, _v.z * k); }
  b.add(outer, null, (v) => gray(0.62 + 0.4 * v.y / h + 0.12 * Math.cos(Math.atan2(v.z, v.x) * 12)), { jitter: 0.05 });
  const inner = new THREE.LatheGeometry([[0.36, 0.98], [0.33, 0.6], [0.05, 0.42]].map(([x, y]) => new THREE.Vector2(x * w, y * h)), 16);
  b.add(inner, null, gray(0.3), { double: true });
  return b;
}
function tubeSponge(seed, n) {
  const b = new GB(seed), r = b.rng;
  for (let i = 0; i < n; i++) {
    const a = r() * TAU, d = i ? 0.1 + r() * 0.2 : 0, h = 0.45 + r() * 0.8, rad = 0.08 + r() * 0.06, lean = 0.1 + r() * 0.25;
    const m = mat(Math.sin(a) * d, -0.05, Math.cos(a) * d, lean, a, 0);
    const outer = new THREE.CylinderGeometry(rad, rad * 0.8, h, 8, 2, true).translate(0, h / 2, 0);
    b.add(outer, m, (v) => gray(0.7 + 0.35 * v.y / 1.2), { jitter: 0.1 });
    b.add(new THREE.CylinderGeometry(rad * 0.8, rad * 0.7, h * 0.7, 8, 1, true).translate(0, h * 0.65, 0), m, gray(0.25), { double: true });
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
    const g = new THREE.SphereGeometry(1, 14, 6, 0, Math.PI), p = g.attributes.position;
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
  for (let i = 0; i < 10; i++) {
    const a = i / 10 * TAU + r() * 0.2, dx = Math.sin(a), dz = Math.cos(a), c = [], sd = [], hw = [];
    for (let j = 0; j <= 2; j++) { const s = j / 2; c.push(new V3(top.x + dx * 0.2 * s, top.y + 0.2 * s + 0.03 * s * s, top.z + dz * 0.2 * s)); sd.push(new V3(dz, 0, -dx)); hw.push(0.012 + 0.03 * s); }
    b.add(ribbonGeo(c, sd, hw, 0.0), null, (v) => gray(((Math.floor(v.distanceTo(top) * 28) & 1) ? 0.55 : 1.05)), { anim: 1, double: true, sway: (v) => 0.03 * v.distanceTo(top) / 0.28 });
  }
  return b;
}
function turtleGrass(seed) {
  const b = new GB(seed), r = b.rng, dark = C('#3f8a4a'), light = C('#b9e07a'), tc = new THREE.Color();
  for (let i = 0; i < 9; i++) {
    const a = r() * TAU, d = r() * 0.35, yaw = r() * TAU, h = 0.4 + r() * 0.55, lx = (r() - 0.5) * 0.5, lz = (r() - 0.5) * 0.5, c = [], sd = [], hw = [];
    for (let j = 0; j <= 3; j++) { const s = j / 3; c.push(new V3(Math.sin(a) * d + lx * s * s, s * h, Math.cos(a) * d + lz * s * s)); sd.push(new V3(Math.cos(yaw), 0, -Math.sin(yaw))); hw.push(0.05 * (1 - s * 0.6)); }
    b.add(ribbonGeo(c, sd, hw, 0), null, (v) => tc.copy(dark).lerp(light, clamp01(v.y / 0.9)), { double: true, jitter: 0.12, tint: 0.35, sway: (v) => 0.12 * v.y * v.y });
  }
  return b;
}
function rubble(seed) {
  const b = new GB(seed), r = b.rng;
  for (let i = 0; i < 9; i++) { const a = r() * TAU, d = r() * 0.7, yaw = r() * TAU, l = 0.18 + r() * 0.3, x = Math.sin(a) * d, z = Math.cos(a) * d, dx = Math.sin(yaw) * l / 2, dz = Math.cos(yaw) * l / 2;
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
    for (const [n, rad, h] of [[8, 0.07, 0.55], [14, 0.16, 0.5]]) for (let i = 0; i < n; i++) {
      const a = i / n * TAU + r(), dx = Math.sin(a), dz = Math.cos(a), hh = h * (0.8 + r() * 0.4);
      b.add(tubeGeo([new V3(dx * rad, 0.2, dz * rad), new V3(dx * (rad + 0.1), 0.2 + hh * 0.55, dz * (rad + 0.1)), new V3(dx * (rad + 0.2), 0.2 + hh, dz * (rad + 0.2))], [0.045, 0.036, 0.02], 3, true), null, (v) => gray(0.7 + (v.y - 0.2) * 1.4), { sway: (v) => 0.14 * Math.pow(Math.max(0, v.y - 0.2) / 0.6, 1.6) });
    }
  } else {
    b.add(discGeo(3, 22, (a) => 0.5 + 0.06 * Math.sin(a * 6 + seed), (t, a) => 0.1 + 0.05 * t * Math.sin(a * 13) - 0.04 * t * t), null, (q) => gray(0.7 + 0.4 * Math.abs(Math.sin(q.x * 25 + q.z * 18))), { double: true, sway: (v) => 0.03 * Math.hypot(v.x, v.z) });
    for (let i = 0; i < 14; i++) { const a = r() * TAU, d = 0.1 + r() * 0.36; b.add(unitIco0, mat(Math.sin(a) * d, 0.12, Math.cos(a) * d, 0, 0, 0, 0.045, 0.06, 0.045), gray(1.05), { sway: 0.03 }); }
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
  for (let i = 0; i < 6; i++) {
    const yaw = r() * TAU, ox = (r() - 0.5) * 0.5, oz = (r() - 0.5) * 0.5, h = 0.4 + r() * 0.5, w = 0.15 + r() * 0.15, c = [], sd = [], hw = [];
    for (let j = 0; j <= 3; j++) { const s = j / 3; c.push(new V3(ox, -0.05 + s * h, oz)); sd.push(new V3(Math.cos(yaw), 0, -Math.sin(yaw))); hw.push(w * (1 - 0.25 * s) + 0.03 * Math.sin(j * 2.3 + i)); }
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
      sh.vertexShader = v;
    },
  });
}

// =====================================================================================================
// Build
// =====================================================================================================
const PAL = {
  fire: ['#ff7a2f', '#ffb830', '#ffd84a', '#ff5a3c', '#c8e04a', '#ff9a3c', '#ff6f61'],
  stag: ['#ff9a3c', '#b45cf5', '#3fd8c4', '#ffd24a', '#ff5f8a', '#8fa8ff', '#f2a65a'],
  elk: ['#e0a860', '#d49048', '#e8b870', '#c88a50'],
  pillar: ['#e8d4a2', '#d8c48e', '#cbd89c', '#f0dcb0'],
  table: ['#ff9f45', '#22c7bb', '#b86bf0', '#ffd166', '#ff6f91', '#7fd0ff', '#9ee37d'],
  brain: ['#e8b25a', '#6fd3a8', '#f08fb0', '#c49be8', '#e6d36b', '#9bd36f', '#f4a06a'],
  boulder: ['#c9a46e', '#a7b86a', '#b78ac2', '#d7c08f', '#8fb5a8', '#d9a0a0', '#9ab0d8'],
  mush: ['#f4c89a', '#9fe0d0', '#f0a8c8', '#e8e0a0'],
  bubble: ['#eef4dc', '#dce8ff', '#f8e4c4', '#e8f8f0'],
  soft: ['#f7b2d0', '#c8f0e0', '#ffd6a5', '#d0b0ff', '#ff8fa3', '#fff0a0'],
  whip: ['#ffd166', '#ff7b54', '#c04dd8', '#f5f1e3', '#ff5d7a'],
  fan: ['#ff5d7a', '#c04dd8', '#ff9340', '#ffd166', '#e8434d', '#9a6cff'],
  barrel: ['#c0623e', '#a8547a', '#d98a4a', '#b87a5a'],
  tube: ['#9b5de5', '#ffcf3f', '#ff7f50', '#4cc9f0', '#e05a9a'],
  encrust: ['#ff6f91', '#ff9f45', '#b57dff', '#e94f64', '#ffd166', '#5fd0c0', '#d99aa6'],
  clam: ['#3a7bff', '#20c9a6', '#7c4dff', '#2bd0ff', '#9ee34a', '#c060ff'],
  duster: ['#ff3d5a', '#ffb03a', '#a05cff', '#fff4f0', '#ff6fb0', '#ffe066'],
  anem: ['#ff6fb0', '#b57dff', '#3fe0c8', '#ff9f45', '#9ee37d', '#ffd0e8'],
  rubble: ['#efe6d2', '#d8d2c4', '#c9bfa8', '#e8dcc8'],
  rock: ['#8a8f99', '#9a9488', '#767f8c', '#a89c8a', '#6e7a80', '#9a8a90'],
  grass: ['#ffffff', '#e8ffe0', '#f0f8d0'],
};
for (const k in PAL) PAL[k] = PAL[k].map(C);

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

  { const q = { x: 0, y: 0, z: 0 }; anchors.caves = anchors.caves.filter((c) => { q.x = c.x; q.y = c.y; q.z = c.z; return !collide(q, 0.3); }); }

  // ---------------- kinds ----------------
  const MAT = { static: reefMaterial('static'), sway: reefMaterial('sway'), clam: reefMaterial('clam'), duster: reefMaterial('duster') };
  const KINDS = {};
  const kind = (key, def) => { KINDS[key] = Object.assign({ key, h: 1, mat: 'static', cast: false, n: [1, 1], spread: 1, foot: 0.5, align: 0.4, sink: 0.06, s: [0.8, 1.2], sy: [0.9, 1.1], occ: true, items: null }, def); KINDS[key].items = KINDS[key].variants.map(() => []); };
  kind('staghorn', { h: 1.5, variants: [staghorn(11, { trunks: 3, depth: 3, len: 0.4, spread: 0.8 }), staghorn(12, { trunks: 3, depth: 3, len: 0.55, spread: 0.55, up: 0.9, H: 1.8 }), staghorn(13, { trunks: 6, depth: 2, len: 0.45, spread: 1.2, up: 0.1, H: 1.0 })], pal: PAL.stag, fire: true, n: [3, 9], spread: 1.7, foot: 0.55, s: [0.7, 1.5], align: 0.3 });
  kind('elkhorn', { h: 1.1, variants: [elkhorn(21, 5), elkhorn(22, 4), elkhorn(23, 6)], pal: PAL.elk, n: [2, 5], spread: 2.4, foot: 0.9, s: [0.8, 1.7], align: 0.35 });
  kind('pillar', { h: 1.7, variants: [pillarCoral(31, 7), pillarCoral(32, 11)], pal: PAL.pillar, n: [1, 3], spread: 1.4, foot: 0.45, s: [0.8, 1.6], sy: [0.9, 1.4], align: 0.1 });
  kind('table', { h: 1.1, variants: [tableCoral(41, 0), tableCoral(42, 1), tableCoral(43, 2)], pal: PAL.table, cast: true, n: [1, 3], spread: 2.4, foot: 1.0, s: [0.7, 1.5], align: 0.15 });
  kind('brain', { h: 0.62, variants: [brainCoral(51, 2, 10, 1), brainCoral(52, 3, 16, 1.35)], pal: PAL.brain, fire: true, n: [1, 3], spread: 1.6, foot: 0.9, s: [0.35, 1.6], align: 0.8, sink: 0.12, sy: [0.85, 1.3] });
  kind('boulder', { h: 0.8, variants: [boulderCoral(61, 1, 0.75), boulderCoral(62, 4, 0.7), boulderCoral(63, 6, 1.1)], pal: PAL.boulder, fire: true, n: [1, 4], spread: 1.9, foot: 0.9, s: [0.5, 2.2], align: 0.7, sink: 0.15 });
  kind('mushroom', { h: 0.1, variants: [mushroomCoral(71)], pal: PAL.mush, n: [2, 7], spread: 1.5, foot: 0.4, s: [0.3, 0.6], align: 0.9, sink: 0.01, occ: false });
  kind('bubble', { h: 0.5, variants: [bubbleCoral(81, 8)], pal: PAL.bubble, n: [1, 2], spread: 1, foot: 0.4, s: [0.6, 1.2], align: 0.6 });
  kind('soft', { h: 0.9, variants: [leatherCoral(91), treeSoftCoral(92)], mat: 'sway', pal: PAL.soft, fire: true, n: [2, 6], spread: 1.4, foot: 0.5, s: [0.7, 1.5], align: 0.4 });
  kind('whip', { h: 2.2, variants: [seaWhips(101, 6, false), seaWhips(102, 5, true)], mat: 'sway', pal: PAL.whip, n: [2, 5], spread: 1.3, foot: 0.15, s: [0.7, 1.4], sy: [0.8, 1.4], align: 0.25, occ: false });
  kind('fan', { h: 1.4, variants: [seaFan(111, 2.4, 1.0, false), seaFan(112, 1.5, 1.45, false), seaFan(113, 2.0, 1.1, true)], mat: 'sway', pal: PAL.fan, n: [1, 4], spread: 1.6, foot: 0.25, s: [0.7, 1.9], align: 0.45, sink: 0.02 });
  kind('barrel', { h: 1.2, variants: [barrelSponge(121, false), barrelSponge(122, true)], pal: PAL.barrel, cast: true, n: [1, 2], spread: 2.2, foot: 0.55, s: [0.6, 1.6], align: 0.3 });
  kind('tube', { h: 1.3, variants: [tubeSponge(131, 5), tubeSponge(132, 3)], pal: PAL.tube, n: [1, 3], spread: 1.0, foot: 0.3, s: [0.7, 1.4], align: 0.5 });
  kind('encrust', { h: 0.1, variants: [encrusting(141, true), encrusting(143, false)], pal: PAL.encrust, n: [1, 5], spread: 1.3, foot: 0.4, s: [0.6, 1.7], sy: [0.8, 1.2], align: 1.0, sink: 0.02, occ: false });
  kind('clam', { h: 0.65, variants: [giantClam(151)], mat: 'clam', pal: PAL.clam, n: [1, 2], spread: 1.6, foot: 0.5, s: [0.5, 1.1], align: 0.75, sink: 0.08, react: true });
  kind('grass', { h: 0.9, variants: [turtleGrass(161)], mat: 'sway', pal: PAL.grass, n: [5, 14], spread: 2.6, foot: 0.3, s: [0.8, 1.5], align: 0.3, occ: false });
  kind('rubble', { h: 0.1, variants: [rubble(171), rubble(172)], pal: PAL.rubble, n: [1, 4], spread: 1.8, foot: 0.6, s: [0.6, 1.4], align: 1.0, sink: 0.02, occ: false });
  kind('duster', { h: 0.65, variants: [featherDuster(181)], mat: 'duster', pal: PAL.duster, n: [3, 8], spread: 0.8, foot: 0.12, s: [0.6, 1.2], align: 0.6, occ: false, react: true });
  kind('rock', { h: 0.8, variants: [rockShape(191, false), rockShape(192, true)], pal: PAL.rock, n: [1, 3], spread: 2.2, foot: 0.9, s: [0.4, 2.0], sy: [0.6, 1.0], align: 0.6, sink: 0.3 });
  kind('anemone', { h: 0.75, variants: [anemone(201, false), anemone(202, true)], mat: 'sway', pal: PAL.anem, n: [1, 3], spread: 1.2, foot: 0.4, s: [0.6, 1.4], align: 0.7 });
  kind('finger', { h: 1.2, variants: [fingerCoral(211)], pal: PAL.stag, fire: true, n: [2, 6], spread: 1.2, foot: 0.5, s: [0.7, 1.3], align: 0.4 });
  kind('fire', { h: 0.95, variants: [fireCoral(221), fireCoral(222)], pal: PAL.fire, n: [3, 8], spread: 1.4, foot: 0.5, s: [0.6, 1.3], align: 0.3 });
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
  // block the arch, cave, wreck hull and blobs from ground growth
  for (const b of blobs) occAdd(b.x, b.z, Math.max(b.sx, b.sz) * 0.5);

  const UP = new V3(0, 1, 0), _n = new V3(), _u = new V3(), _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
  const normalAt = (x, z, y, out) => { const e = 0.45; return out.set(y - groundAt(x + e, z), e, y - groundAt(x, z + e)).normalize(); };
  let nItems = 0;
  function colorFor(k, depth) {
    const pal = depth < 3.2 && k.fire && R() < 0.6 ? PAL.fire : k.pal;
    const c = pick(pal).clone(), b = 1 + (R() - 0.5) * 0.22;   // brightness and a little hue drift per instance
    c.r *= b * (1 + (R() - 0.5) * 0.12); c.g *= b * (1 + (R() - 0.5) * 0.12); c.b *= b * (1 + (R() - 0.5) * 0.12);
    return c.multiplyScalar(k.key === 'rock' ? 1.0 : 1.2 + (depth > 9 ? 0.15 : 0));
  }
  function place(k, v, x, y, z, s, n, o = {}) {
    _u.copy(UP).lerp(n, o.align ?? k.align).normalize();
    const item = { x, y, z, ux: _u.x, uy: _u.y, uz: _u.z, ry: o.ry ?? R() * TAU, s, sy: s * mix(k.sy[0], k.sy[1], R()), sx: s * (0.9 + R() * 0.2), c: o.c || colorFor(k, -y), sink: k.sink };
    k.items[v].push(item); nItems++;
    if (k.key === 'anemone') anchors.anemones.push({ x, y, z, r: 0.45 * s });
    return item;
  }
  // spawn a cluster of one kind around (x0, z0); test(x, z, y) rejects spots
  function cluster(key, x0, z0, o = {}) {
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
    crest: { elkhorn: 5, fire: 4, staghorn: 3, boulder: 1.4, brain: 1, encrust: 1.4, pillar: 0.4, anemone: 0.5, clam: 0.5, rubble: 0.5, finger: 1 },
    spur: { staghorn: 3, table: 2.6, brain: 2, pillar: 1.1, finger: 1.4, boulder: 2, soft: 1.5, bubble: 0.6, anemone: 0.8, encrust: 1, fan: 0.7, clam: 0.5, duster: 0.8, elkhorn: 0.6 },
    groove: { rubble: 3, mushroom: 1.6, brain: 0.25, duster: 0.4, encrust: 0.3, rock: 0.3 },
    face: { fan: 3, tube: 2.5, whip: 2.2, encrust: 2.5, barrel: 0.6, soft: 1.4, duster: 0.8 },
    base: { barrel: 3, whip: 2, rubble: 1.6, fan: 1, tube: 1, rock: 1.4, soft: 0.5 },
    shallow: { staghorn: 2, fire: 1, finger: 2, brain: 1.5, boulder: 1.5, anemone: 1, soft: 1, encrust: 0.8, table: 0.6, elkhorn: 0.5, clam: 0.4 },
    lagoon: { table: 2, brain: 2.5, boulder: 2.5, staghorn: 1.5, finger: 1, soft: 1.5, fan: 1, bubble: 0.8, mushroom: 0.7, anemone: 1, clam: 0.6, duster: 0.7, pillar: 0.6, whip: 0.6, rock: 0.8, rubble: 0.6, tube: 0.4, encrust: 0.6 },
    edge: { rubble: 1.2, rock: 1, boulder: 0.8, soft: 0.5, mushroom: 0.6, brain: 0.4, anemone: 0.3 },
    deep: { fan: 2, whip: 2, barrel: 1.4, tube: 1, rock: 1, soft: 0.5 },
    headTop: { table: 2, brain: 2.4, boulder: 2, staghorn: 2, pillar: 0.9, soft: 1.5, bubble: 1, anemone: 1.3, encrust: 1.2, clam: 0.6, duster: 0.6, finger: 1, fire: 0.6 },
    headSide: { fan: 2, encrust: 3, tube: 1.3, soft: 1, whip: 0.8, duster: 1.2, anemone: 0.4 },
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
    if (rm > 0.3) return d < 3 ? 'shallow' : 'lagoon';
    if (rm > 0.05) return 'edge';
    return d > 11 ? 'deep' : null;
  }

  // 1) ground growth across the reef, by zone
  const ACCEPT = { crest: 1, spur: 1, groove: 0.45, face: 1, base: 0.55, shallow: 0.9, lagoon: 0.75, edge: 0.3, deep: 0.1 };
  let seeds = 0;
  for (let i = 0; i < 9000 && seeds < 1250; i++) {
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
  // lagoon sand patches (for garden eels), spaced out
  for (let i = 0; i < 400 && anchors.sand.length < 60; i++) {
    const x = cx + (R() * 2 - 1) * RX * 0.8, z = cz + (R() * 2 - 1) * RZ * 0.8, y = groundAt(x, z);
    if (reefMask(x, z) < 0.4 || -y < 4 || terrainAt(x, z) !== y || !occFree(x, z, 2.2)) continue;
    frame(x, z); if (weightAt(x, z) > 0.1) continue;
    anchors.sand.push({ x, z, r: 2.2 });
  }
  { const keep = []; for (const s of anchors.sand) if (keep.every((k) => Math.hypot(k.x - s.x, k.z - s.z) > 5)) keep.push(s); anchors.sand = keep; }

  mark('placement');
  // ---------------- instanced meshes ----------------
  const meshes = [], react = [];
  let tris = 0, instances = 0, castTris = 0;
  const _mm = new THREE.Matrix4(), _sc = new V3(), _pp = new V3();
  for (const key of KEYS) {
    const k = KINDS[key];
    k.variants.forEach((gb, vi) => {
      const items = k.items[vi]; if (!items.length) return;
      const geo = gb.geometry(), im = new THREE.InstancedMesh(geo, MAT[k.mat], items.length), ma = im.instanceMatrix.array, ca = new Float32Array(items.length * 3);
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        _u.set(it.ux, it.uy, it.uz); _q1.setFromUnitVectors(UP, _u); _q2.setFromAxisAngle(UP, it.ry); _q1.multiply(_q2);
        _mm.compose(_pp.set(it.x - it.ux * it.sink * it.s, it.y - it.uy * it.sink * it.s, it.z - it.uz * it.sink * it.s), _q1, _sc.set(it.sx, it.sy, it.sx));
        _mm.toArray(ma, i * 16); ca[i * 3] = it.c.r; ca[i * 3 + 1] = it.c.g; ca[i * 3 + 2] = it.c.b;
      }
      im.instanceColor = new THREE.InstancedBufferAttribute(ca, 3);
      im.instanceMatrix.needsUpdate = true;
      im.castShadow = k.cast; im.receiveShadow = true; im.name = 'reef-' + key + '-' + vi;
      im.computeBoundingSphere();
      if (k.react) {
        const arr = new Float32Array(items.length), attr = new THREE.InstancedBufferAttribute(arr, 1); attr.setUsage(THREE.DynamicDrawUsage);
        geo.setAttribute('aReact', attr);
        const pos = new Float32Array(items.length * 3); items.forEach((it, i) => { pos[i * 3] = it.x; pos[i * 3 + 1] = it.y + 0.3 * it.s; pos[i * 3 + 2] = it.z; });
        const hold = new Float32Array(items.length), sens = new Float32Array(items.length); for (let i = 0; i < items.length; i++) sens[i] = key === 'clam' ? 2.8 + R() * 1.2 : 1.8 + R() * 1.6;
        react.push({ key, arr, attr, pos, hold, sens, n: items.length });
      }
      group.add(im); meshes.push(im);
      const t = geo.attributes.position.count / 3; tris += t * items.length; instances += items.length; if (k.cast) castTris += t * items.length;
    });
  }
  const structTris = structGeo.attributes.position.count / 3;
  mark('meshes');

  // ---------------- per-frame: dusters and clams react to the diver ----------------
  function update(dt, pp) {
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
      if (changed) g.attr.needsUpdate = true;
    }
  }

  const buildMs = performance.now() - t0;
  const stats = {
    buildMs: Math.round(buildMs), phases, drawCalls: meshes.length + 1, shadowDrawCalls: meshes.filter((m) => m.castShadow).length + 1,
    kinds: KEYS.length, variants: meshes.length, instances, instancedTriangles: tris, structureTriangles: structTris,
    shadowTriangles: castTris + structTris, heads: domes.filter((d) => d.head).length, domes: domes.length, colliders: colliders.length,
    perKind: Object.fromEntries(KEYS.map((k) => [k, KINDS[k].items.reduce((a, l) => a + l.length, 0)])),
    trisPerVariant: Object.fromEntries(KEYS.map((k) => [k, KINDS[k].variants.map((g) => g.tris)])),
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
  return { group, update, collide, anchors, colliders, stats, solidTop, arch, cave };
}
