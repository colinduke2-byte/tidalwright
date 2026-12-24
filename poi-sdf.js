// Signed-distance rock for the underwater places (discoveries.js): caves, tunnels, sinkholes and sea stacks are written
// as a distance function (negative inside rock), meshed with surface nets on a grid, and the very same function is the
// collider the player and the camera test against, so what you see is what you bump into.
// Also: cheap 3D noise, a few SDF primitives, light that leaks in from open water (caves get dark the deeper in you go),
// and the shared rock material whose darkness lifts inside a lamp's pool (the dive light).
import * as THREE from 'three';
import { rockLook } from './coral-look.js';
import { makeToonMaterial } from './shared.js';
import { NUM } from './regs.js';

// ---------- noise ----------
const H8 = new Float64Array(8);   // (the corners of a cell: a number handed back would be a garbage object, eight a point, thousands of points a slice)
function hash3(n, x, y, z) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
  H8[n] = (h >>> 0) / 4294967296;
}
const fade = (t) => t * t * (3 - 2 * t);
/** Value noise in 3D, about -1..1. */
export const noise3 = (x, y, z) => { NUM[0] = x; NUM[1] = y; NUM[2] = z; noise3In(); return NUM[0]; };
/** The same with its place in NUM[0..2] and its answer in NUM[0] (regs.js). */
export function noise3In() {
  const x = NUM[0], y = NUM[1], z = NUM[2], xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), xf = fade(x - xi), yf = fade(y - yi), zf = fade(z - zi);
  hash3(0, xi, yi, zi); hash3(1, xi + 1, yi, zi); hash3(2, xi, yi + 1, zi); hash3(3, xi + 1, yi + 1, zi);
  hash3(4, xi, yi, zi + 1); hash3(5, xi + 1, yi, zi + 1); hash3(6, xi, yi + 1, zi + 1); hash3(7, xi + 1, yi + 1, zi + 1);
  const a = H8[0], b = H8[1], c = H8[2], d = H8[3], e = H8[4], f = H8[5], g = H8[6], h = H8[7];
  const x1 = a + (b - a) * xf, x2 = c + (d - c) * xf, x3 = e + (f - e) * xf, x4 = g + (h - g) * xf;
  const y1 = x1 + (x2 - x1) * yf, y2 = x3 + (x4 - x3) * yf;
  NUM[0] = (y1 + (y2 - y1) * zf) * 2 - 1;
}
export const fbm3 = (x, y, z) => { NUM[0] = x; NUM[1] = y; NUM[2] = z; fbm3In(); return NUM[0]; };
function fbm3In() {
  const x = NUM[0], y = NUM[1], z = NUM[2]; noise3In(); const a = NUM[0] * 0.6;
  NUM[0] = x * 2.1 + 7.3; NUM[1] = y * 2.1 - 3.1; NUM[2] = z * 2.1 + 1.7; noise3In(); const b = a + NUM[0] * 0.3;
  NUM[0] = x * 4.3 - 2.2; NUM[1] = y * 4.3 + 5.5; NUM[2] = z * 4.3 - 8.1; noise3In(); NUM[0] = b + NUM[0] * 0.12;
}

// ---------- primitives (all return signed distance, negative inside) ----------
export function sdSphere(x, y, z, cx, cy, cz, r) { return Math.hypot(x - cx, y - cy, z - cz) - r; }
/** Capsule from a to b with radius r. */
export function sdCapsule(x, y, z, ax, ay, az, bx, by, bz, r) {
  const px = x - ax, py = y - ay, pz = z - az, dx = bx - ax, dy = by - ay, dz = bz - az;
  const L = dx * dx + dy * dy + dz * dz, t = L > 0 ? Math.max(0, Math.min(1, (px * dx + py * dy + pz * dz) / L)) : 0;
  return Math.hypot(px - dx * t, py - dy * t, pz - dz * t) - r;
}
/** Box centred at c with half sizes (hx, hy, hz), turned by ry about +Y (three.js rotation.y convention). */
export function sdBox(x, y, z, cx, cy, cz, hx, hy, hz, ry = 0) {
  let px = x - cx, pz = z - cz; const py = y - cy;
  if (ry) { const c = Math.cos(ry), s = Math.sin(ry), u = px * c - pz * s, v = px * s + pz * c; px = u; pz = v; }
  const qx = Math.abs(px) - hx, qy = Math.abs(py) - hy, qz = Math.abs(pz) - hz;
  const ox = Math.max(qx, 0), oy = Math.max(qy, 0), oz = Math.max(qz, 0);
  return Math.hypot(ox, oy, oz) + Math.min(Math.max(qx, qy, qz), 0);
}
/** Vertical cylinder of radius r from y0 to y1. */
export function sdCylY(x, y, z, cx, cz, r, y0, y1) {
  const dr = Math.hypot(x - cx, z - cz) - r, dy = Math.max(y0 - y, y - y1);
  return Math.min(Math.max(dr, dy), 0) + Math.hypot(Math.max(dr, 0), Math.max(dy, 0));
}
/** Ellipsoid (approximate distance, good near the surface). */
export function sdEllipsoid(x, y, z, cx, cy, cz, rx, ry, rz) {
  const px = (x - cx) / rx, py = (y - cy) / ry, pz = (z - cz) / rz, k0 = Math.hypot(px, py, pz);
  const k1 = Math.hypot(px / rx, py / ry, pz / rz);
  return k1 > 1e-6 ? k0 * (k0 - 1) / k1 : -Math.min(rx, ry, rz);
}
/** Smooth union. */
export function smin(a, b, k) { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; }
/** Smooth subtraction: a with b carved out. */
export function ssub(a, b, k) { const h = Math.max(k - Math.abs(-a - b), 0) / k; return Math.max(a, -b) + h * h * k * 0.25; }

// ---------- rock material ----------
// Vertex colours plus a per-vertex `aLight` (0 = deep in a cave, 1 = open water) and `aGlow` (bioluminescence: adds a teal glow
// on top, so it shines in the dark). Applied after the water tint and fog,
// so a cave interior really goes dark; a lamp nearby (SHARED.lampPos) or the dive light's cone (SHARED.spotPos, dive.js) lifts it again.
let ROCK = null;
export function rockMaterial() {
  if (ROCK) return ROCK;
  ROCK = makeToonMaterial({ vertexColors: true, key: 'poi-rock', onShader(shader) {
    rockLook(shader, true);   // ledges, cracks and crusts under the water
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aLight;\nattribute float aGlow;\nvarying float vPoiLight;\nvarying float vPoiGlow;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPoiLight = aLight;\nvPoiGlow = aGlow;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vPoiLight;\nvarying float vPoiGlow;')
      .replace('#include <dithering_fragment>', '#include <dithering_fragment>\n        gl_FragColor.rgb *= mix(vPoiLight, 1.0, clamp(dot(twLamp + twSpot(vTwWorld, twNn), vec3(0.4)) * 1.6, 0.0, 1.0));\n        if (uTwUw.x > 0.5) { vec3 pr = sqrt(max(diffuseColor.rgb, vec3(0.0))); gl_FragColor.rgb += pr * (1.0 - 0.5 * pr) * (1.0 + 2.6 * (1.0 - smoothstep(0.15, 0.5, pr.g))) * uTwUwFog[1] * (0.9 + 0.4 * twNn.y) * (0.45 + 0.45 * vPoiLight) * exp(-length(vViewPosition) * 0.04); }   // by day the water itself lights rock a little, black rock most: it keeps its shape\n        gl_FragColor.rgb += vec3(0.08, 0.75, 0.6) * vPoiGlow * (0.75 + 0.25 * sin(uTime * 0.9 + vTwWorld.x * 0.7 + vTwWorld.z * 0.5));');
  } });
  return ROCK;
}

// ---------- surface nets ----------
// (plain functions: the engine makes them fast, which it does not a loop inside a generator)
function row(sdf, v, o, nx, x0, h, y, z) { for (let i = 0; i < nx; i++) v[o + i] = sdf(x0 + i * h, y, z); }
function corners(v, o, sxy, sxyz, cv) { let neg = 0; for (let c = 0; c < 8; c++) { const q = v[o + (c & 1) + ((c >> 1) & 1) * sxy + ((c >> 2) & 1) * sxyz]; cv[c] = q; if (q < 0) neg++; } return neg; }
const ED = Uint8Array.of(0, 1, 2, 3, 4, 5, 6, 7, 0, 2, 1, 3, 4, 6, 5, 7, 0, 4, 1, 5, 2, 6, 3, 7);
function vertex(cv, pos, i, j, k, x0, y0, z0, h) {   // the mean of where the surface cuts the cell's edges
  let sx = 0, sy = 0, sz = 0, cnt = 0;
  for (let q = 0; q < 24; q += 2) {
    const a = ED[q], b = ED[q + 1], va = cv[a], vb = cv[b]; if ((va < 0) === (vb < 0)) continue;
    const t = va / (va - vb);
    sx += (a & 1) + ((b & 1) - (a & 1)) * t; sy += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t; sz += ((a >> 2) & 1) + (((b >> 2) & 1) - ((a >> 2) & 1)) * t; cnt++;
  }
  pos.push(x0 + (i + sx / cnt) * h, y0 + (j + sy / cnt) * h, z0 + (k + sz / cnt) * h);
}
/**
 * Mesh the zero surface of `sdf` inside the box [x0..x1] x [y0..y1] x [z0..z1] with cell size h.
 * A generator: it yields whenever `clock.over()` says the frame's time is up, and returns
 * { geometry, lightAt(x, y, z), tris, verts }. color(x, y, z, nx, ny, nz, light, out) fills out = [r, g, b] (0..1).
 * Light: open water above (nothing solid between a cell and the top of the box) is 1; it leaks sideways and down into
 * hollows, falling by `decay` per cell, so a cave is lit at its mouth and pitch dark at its far end.
 */
export function* meshSDF({ sdf, x0, y0, z0, x1, y1, z1, h, color, clock, decay = 0.86, skyFloor = 0, minLight = 0.12, glow = null }) {
  const nx = Math.max(2, Math.ceil((x1 - x0) / h) + 1), ny = Math.max(2, Math.ceil((y1 - y0) / h) + 1), nz = Math.max(2, Math.ceil((z1 - z0) / h) + 1);
  const N = nx * ny * nz, sxy = nx, sxyz = nx * ny;
  const v = new Float32Array(N);
  const id = (i, j, k) => i + j * sxy + k * sxyz;
  // 1. sample
  for (let k = 0; k < nz; k++) {
    const z = z0 + k * h;
    for (let j = 0; j < ny; j++) { row(sdf, v, id(0, j, k), nx, x0, h, y0 + j * h, z); if ((j & 1) === 1 && clock.over()) yield; }
    if (clock.over()) yield;
  }
  // 2. light: open sky straight above, then leak through the hollows
  const L = new Float32Array(N);
  for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) {
    let open = true;
    for (let j = ny - 1; j >= 0; j--) { const n = id(i, j, k); if (v[n] < 0) open = false; L[n] = open ? 1 : skyFloor; }
    if (i === nx - 1 && clock.over()) yield;
  }
  for (let pass = 0; pass < 3; pass++) {
    for (let k = 1; k < nz - 1; k++) {
      for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
        const n = id(i, j, k); if (v[n] < 0) continue;
        const m = Math.max(L[n - 1], L[n - sxy], L[n - sxyz], L[n + 1], L[n + sxy], L[n + sxyz]) * decay;
        if (m > L[n]) L[n] = m;
      }
      if (clock.over()) yield;
    }
    for (let k = nz - 2; k >= 1; k--) {
      for (let j = ny - 2; j >= 1; j--) for (let i = nx - 2; i >= 1; i--) {
        const n = id(i, j, k); if (v[n] < 0) continue;
        const m = Math.max(L[n - 1], L[n - sxy], L[n - sxyz], L[n + 1], L[n + sxy], L[n + sxyz]) * decay;
        if (m > L[n]) L[n] = m;
      }
      if (clock.over()) yield;
    }
  }
  // light at a point: the brightest open grid corner around it
  function lightAt(x, y, z) {
    const fi = (x - x0) / h, fj = (y - y0) / h, fk = (z - z0) / h;
    if (fi < 0 || fj < 0 || fk < 0 || fi > nx - 1 || fj > ny - 1 || fk > nz - 1) return 1;
    const i0 = Math.min(nx - 2, Math.floor(fi)), j0 = Math.min(ny - 2, Math.floor(fj)), k0 = Math.min(nz - 2, Math.floor(fk));
    let best = 0, wsum = 0, acc = 0;
    for (let c = 0; c < 8; c++) {
      const n = id(i0 + (c & 1), j0 + ((c >> 1) & 1), k0 + ((c >> 2) & 1));
      if (v[n] >= 0) { const w = 1 - Math.min(1, Math.hypot(fi - i0 - (c & 1), fj - j0 - ((c >> 1) & 1), fk - k0 - ((c >> 2) & 1)) / 1.75); acc += L[n] * w; wsum += w; if (L[n] > best) best = L[n]; }
    }
    return wsum > 0 ? Math.max(acc / wsum, best * 0.8) : 0;
  }
  // 3. one vertex per cell that the surface crosses
  const cnx = nx - 1, cny = ny - 1, cnz = nz - 1;
  const cellV = new Int32Array(cnx * cny * cnz).fill(-1);
  const cid = (i, j, k) => i + j * cnx + k * cnx * cny;
  const pos = [];
  const cv = new Float32Array(8);
  for (let k = 0; k < cnz; k++) {
    for (let j = 0; j < cny; j++) for (let i = 0; i < cnx; i++) {
      if (i === 0 && (j & 3) === 0 && clock.over()) yield;
      const neg = corners(v, id(i, j, k), sxy, sxyz, cv);
      if (neg === 0 || neg === 8) continue;
      cellV[cid(i, j, k)] = pos.length / 3; vertex(cv, pos, i, j, k, x0, y0, z0, h);
    }
    if (clock.over()) yield;
  }
  // 4. normals (SDF gradient), light, colour
  const nv = pos.length / 3, nor = new Float32Array(nv * 3), col = new Float32Array(nv * 3), lit = new Float32Array(nv), glo = new Float32Array(nv);
  const e = h * 0.35, out = [0, 0, 0];
  for (let n = 0; n < nv; n++) {
    const x = pos[n * 3], y = pos[n * 3 + 1], z = pos[n * 3 + 2];
    let gx = sdf(x + e, y, z) - sdf(x - e, y, z), gy = sdf(x, y + e, z) - sdf(x, y - e, z), gz = sdf(x, y, z + e) - sdf(x, y, z - e);
    const gl = Math.hypot(gx, gy, gz) || 1; gx /= gl; gy /= gl; gz /= gl;
    nor[n * 3] = gx; nor[n * 3 + 1] = gy; nor[n * 3 + 2] = gz;
    const l = lightAt(x + gx * h * 0.6, y + gy * h * 0.6, z + gz * h * 0.6);
    lit[n] = minLight + (1 - minLight) * l;
    color(x, y, z, gx, gy, gz, l, out);
    col[n * 3] = out[0]; col[n * 3 + 1] = out[1]; col[n * 3 + 2] = out[2];
    if (glow) glo[n] = glow(x, y, z, l);
    if ((n & 15) === 15 && clock.over()) yield;
  }
  // 5. quads: every grid edge with a sign change joins the four cells around it
  const idx = [];
  const quad = (a, b, c, d) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    // face normal vs the surface normal: flip the winding if it points into the rock
    const ax = pos[a * 3], ay = pos[a * 3 + 1], az = pos[a * 3 + 2];
    const ux = pos[b * 3] - ax, uy = pos[b * 3 + 1] - ay, uz = pos[b * 3 + 2] - az, wx = pos[c * 3] - ax, wy = pos[c * 3 + 1] - ay, wz = pos[c * 3 + 2] - az;
    const fx = uy * wz - uz * wy, fy = uz * wx - ux * wz, fz = ux * wy - uy * wx;
    const s = fx * (nor[a * 3] + nor[c * 3]) + fy * (nor[a * 3 + 1] + nor[c * 3 + 1]) + fz * (nor[a * 3 + 2] + nor[c * 3 + 2]);
    if (s >= 0) idx.push(a, b, c, a, c, d); else idx.push(a, c, b, a, d, c);
  };
  for (let k = 0; k < nz; k++) {
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const s0 = v[id(i, j, k)] < 0;
      if (i < nx - 1 && j > 0 && k > 0 && j < ny - 1 && k < nz - 1 && (v[id(i + 1, j, k)] < 0) !== s0)
        quad(cellV[cid(i, j - 1, k - 1)], cellV[cid(i, j, k - 1)], cellV[cid(i, j, k)], cellV[cid(i, j - 1, k)]);
      if (j < ny - 1 && i > 0 && k > 0 && i < nx - 1 && k < nz - 1 && (v[id(i, j + 1, k)] < 0) !== s0)
        quad(cellV[cid(i - 1, j, k - 1)], cellV[cid(i, j, k - 1)], cellV[cid(i, j, k)], cellV[cid(i - 1, j, k)]);
      if (k < nz - 1 && i > 0 && j > 0 && i < nx - 1 && j < ny - 1 && (v[id(i, j, k + 1)] < 0) !== s0)
        quad(cellV[cid(i - 1, j - 1, k)], cellV[cid(i, j - 1, k)], cellV[cid(i, j, k)], cellV[cid(i - 1, j, k)]);
    }
    if (clock.over()) yield;
  }
  if (clock.over()) yield;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geometry.setAttribute('aLight', new THREE.BufferAttribute(lit, 1));
  geometry.setAttribute('aGlow', new THREE.BufferAttribute(glo, 1));
  geometry.setIndex(nv > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1));
  geometry.computeBoundingSphere();
  return { geometry, lightAt, tris: idx.length / 3, verts: nv };
}

/** Push a sphere (centre p, radius r) out of the rock described by sdf. Returns true if it moved. Two relaxation steps. */
export function pushOut(sdf, p, r) {
  let moved = false;
  for (let it = 0; it < 3; it++) {
    const d = sdf(p.x, p.y, p.z); if (d >= r) break;
    const e = 0.08;
    let gx = sdf(p.x + e, p.y, p.z) - sdf(p.x - e, p.y, p.z), gy = sdf(p.x, p.y + e, p.z) - sdf(p.x, p.y - e, p.z), gz = sdf(p.x, p.y, p.z + e) - sdf(p.x, p.y, p.z - e);
    const gl = Math.hypot(gx, gy, gz); if (gl < 1e-6) { gy = 1; gx = gz = 0; } else { gx /= gl; gy /= gl; gz /= gl; }
    const k = Math.min(r - d, 1.5);   // never more than 1.5 m in a step: no teleports through thin walls
    p.x += gx * k; p.y += gy * k; p.z += gz * k; moved = true;
  }
  return moved;
}
