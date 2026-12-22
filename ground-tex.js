// Tidewright: one small painted texture for all ground and rock, made here at load (no image file).
//
// 256 x 256, tiles seamlessly, four grey pictures in its channels, each with a mean of 0.5 so it mips away to "no change":
//   R  grass   short brush strokes in tufts, seen from above: dark at the root, light at the tip (made for a repeat of about 1.6 m)
//   G  sand    fine grain in soft lumps, a few pebbles (the wind ripples of a dry beach are drawn by ground-detail.js, only where they belong)
//   B  stone   flat facets, each its own tone and tilt, with dark cracks between
//   A  mottle  large soft blotches (made for a repeat of 10 to 40 m)
// Use: shader.uniforms.uMyTex = groundTex();  then texture(uMyTex, uv).r - 0.5 is the mark. The one texture is shared by everything (ground-detail.js bakes a second one from it, strokeTex) and
// lives as long as the page. It is made at the first call (about 20 ms warm, 50 ms cold), the same every time.
// World mapping: with uv = world metres * k / 4096 (k whole) the marks stay put when the origin moves (origin.js moves by 4096 m).
import * as THREE from 'three';

export const GROUND_TEX = { size: 256, seed: 5825, anisotropy: 4, spread: [0.2, 0.15, 0.19, 0.17] };   // spread: each channel's standard deviation; this seed has no quarter lighter or darker than the rest, which would show as a grid

const rng = (s) => () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

/** Adds value noise with `n` cells a side (n divides into the tile, so it repeats) to F. */
function addNoise(F, S, n, amp, R) {
  const L = new Float32Array(n * n); for (let i = 0; i < L.length; i++) L[i] = R() * 2 - 1;
  const I0 = new Int32Array(S), I1 = new Int32Array(S), T = new Float32Array(S);
  for (let i = 0; i < S; i++) { const u = i * n / S, k = Math.floor(u), f = u - k; I0[i] = k % n; I1[i] = (k + 1) % n; T[i] = f * f * (3 - 2 * f); }
  for (let y = 0, o = 0; y < S; y++) {
    const a = I0[y] * n, b = I1[y] * n, t = T[y];
    for (let x = 0; x < S; x++, o++) { const i = I0[x], j = I1[x], s = T[x], p = L[a + i] + (L[a + j] - L[a + i]) * s, q = L[b + i] + (L[b + j] - L[b + i]) * s; F[o] += amp * (p + (q - p) * t); }
  }
}
/** One brush stroke of grass from (x, y) along `dir`: darker at the root, a lit side, the tips on top (Z keeps what is highest). */
function blade(F, Z, S, x, y, dir, bend, len, w0, top, tone) {
  const M = S - 1;
  for (let s = 0; s < len; s++) {
    const t = s / len, w = w0 * (0.3 + 2.2 * t * (1 - t) + 0.3 * (1 - t)), w2 = w * w, z = t * 0.9 + top, v = 0.2 + 0.62 * t + tone, nx = -Math.sin(dir) * 0.1 / w, ny = Math.cos(dir) * 0.1 / w;
    for (let py = Math.ceil(y - w); py <= y + w; py++) for (let px = Math.ceil(x - w); px <= x + w; px++) {
      const dx = px - x, dy = py - y, o = (py & M) * S + (px & M);
      if (dx * dx + dy * dy <= w2 && z >= Z[o]) { Z[o] = z; F[o] = v + dx * nx + dy * ny; }
    }
    x += Math.cos(dir); y += Math.sin(dir); dir += bend;
  }
}
function grass(S, R) {
  const F = new Float32Array(S * S).fill(0.2), Z = new Float32Array(S * S), n = 12, c = S / n;
  addNoise(F, S, 8, 0.07, R); addNoise(F, S, 64, 0.06, R);          // the thatch between the tufts
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const cx = (i + 0.5 + (R() - 0.5) * 1.1) * c, cy = (j + 0.5 + (R() - 0.5) * 1.1) * c, lean = R() * 6.283, tone = (R() - 0.5) * 0.22, big = 0.7 + R() * 0.6, k = 8 + (R() * 5 | 0);
    for (let b = 0; b < k; b++) blade(F, Z, S, cx + (R() - 0.5) * 14, cy + (R() - 0.5) * 14, lean + (R() + R() - 1) * 1.5, (R() - 0.5) * 0.07, (15 + R() * 15) * big, 1.7 + R() * 1.3, 0.1 + R() * 0.35, tone + (R() - 0.5) * 0.18);
  }
  return F;
}
function sand(S, R) {
  const F = new Float32Array(S * S), M = S - 1;
  addNoise(F, S, 6, 0.1, R); addNoise(F, S, 16, 0.1, R); addNoise(F, S, 43, 0.11, R); addNoise(F, S, 85, 0.16, R); addNoise(F, S, 128, 0.15, R);
  for (let i = 0; i < F.length; i++) F[i] += (R() - 0.5) * 0.1;
  for (let k = 0; k < 30; k++) {                                    // pebbles: lit from one side, a small shadow on the other
    const cx = R() * S, cy = R() * S, r = 1.8 + R() * R() * 3.6, e = 0.65 + R() * 0.35, a = R() * 3.14, ca = Math.cos(a), sa = Math.sin(a), v = (R() - 0.45) * 0.7;
    for (let py = Math.floor(cy - r - 2); py <= cy + r + 2; py++) for (let px = Math.floor(cx - r - 2); px <= cx + r + 2; px++) {
      const dx = px - cx, dy = py - cy, d = Math.hypot(dx * ca + dy * sa, (dy * ca - dx * sa) / e) / r, o = (py & M) * S + (px & M);
      if (d < 1) F[o] = v - 0.22 * (dx + dy) / r; else if (Math.hypot(dx - 1.3, dy - 1.3) / r < 1.1) F[o] -= 0.22;
    }
  }
  return F;
}
/** One row of one cell's stones: C holds the nine nearest stones (x, y, tone, tilt x, tilt y). */
function stoneRow(F, WX, WY, C, o, x0, x1, y) {
  for (let x = x0; x < x1; x++) {
    const p = o + x, qx = x + WX[p], qy = y + WY[p]; let d1 = 1e9, d2 = 1e9, b = 0, b2 = 0;
    for (let k = 0; k < 45; k += 5) { const ex = C[k] - qx, ey = C[k + 1] - qy, d = ex * ex + ey * ey; if (d < d1) { d2 = d1; b2 = b; d1 = d; b = k; } else if (d < d2) { d2 = d; b2 = k; } }
    const gx = C[b] - C[b2], gy = C[b + 1] - C[b2 + 1], e = (d2 - d1) / (2 * Math.sqrt(gx * gx + gy * gy) + 1e-3);      // texels to the edge between two facets
    let v = C[b + 2] + (qx - C[b]) * C[b + 3] + (qy - C[b + 1]) * C[b + 4];
    if (e < 5) { const deep = Math.min(1, Math.abs(C[b + 2] - C[b2 + 2]) * 3.2); v += e < 1.8 ? -0.6 * deep * (1 - e / 1.8) : 0.12 * deep * (1 - (e - 1.8) / 3.2); }   // a dark crack with a worn, lighter lip; none where two facets are alike
    F[p] = v;
  }
}
function stone(S, R) {
  const F = new Float32Array(S * S), n = 6, c = S / n, P = new Float32Array(n * n * 5), WX = new Float32Array(S * S), WY = new Float32Array(S * S), C = new Float32Array(45);
  for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++, k += 5) { const a = R() * 6.283, g = (0.15 + R() * 0.5) / c; P.set([(i + R()) * c, (j + R()) * c, (R() - 0.5) * 0.62, Math.cos(a) * g, Math.sin(a) * g], k); }
  addNoise(WX, S, 12, 5, R); addNoise(WY, S, 12, 5, R);             // the cracks wander
  for (let gy = 0; gy < n; gy++) for (let gx = 0; gx < n; gx++) {
    for (let k = 0; k < 9; k++) { const i = gx + (k % 3) - 1, j = gy + ((k / 3) | 0) - 1, q = (((j + n) % n) * n + (i + n) % n) * 5; for (let m = 0; m < 5; m++) C[k * 5 + m] = P[q + m]; C[k * 5] += i < 0 ? -S : i >= n ? S : 0; C[k * 5 + 1] += j < 0 ? -S : j >= n ? S : 0; }
    const x0 = Math.ceil(gx * c), x1 = Math.min(S, Math.ceil((gx + 1) * c)), y1 = Math.min(S, Math.ceil((gy + 1) * c));
    for (let y = Math.ceil(gy * c); y < y1; y++) stoneRow(F, WX, WY, C, y * S, x0, x1, y);
  }
  addNoise(F, S, 32, 0.1, R); addNoise(F, S, 80, 0.07, R);
  return F;
}
function mottle(S, R) { const F = new Float32Array(S * S); addNoise(F, S, 5, 0.5, R); addNoise(F, S, 11, 0.42, R); addNoise(F, S, 23, 0.26, R); addNoise(F, S, 52, 0.14, R); return F; }

/** Writes F into channel c of `data` with a mean of 0.5 and the given spread (a couple of rounds: what is cut off at 0 and 1 moves the mean). */
function put(F, data, c, sd) {
  const n = F.length; let m = 0, q = 0; for (let i = 0; i < n; i++) m += F[i]; m /= n; for (let i = 0; i < n; i++) q += (F[i] - m) * (F[i] - m);
  const g = sd / Math.sqrt(q / n); let off = 0.5;
  for (let r = 0; r < 2; r++) { let s = 0; for (let i = 0; i < n; i++) { const v = (F[i] - m) * g + off; s += v < 0 ? 0 : v > 1 ? 1 : v; } off += 0.5 - s / n; }
  for (let i = 0, o = c; i < n; i++, o += 4) { const v = (F[i] - m) * g + off; data[o] = v <= 0 ? 0 : v >= 1 ? 255 : v * 255 + 0.5; }
}
/** The pixels (RGBA8), for the texture and for tests. */
export function bakeGroundTex(S = GROUND_TEX.size) {
  const data = new Uint8Array(S * S * 4);
  [grass, sand, stone, mottle].forEach((f, c) => put(f(S, rng(GROUND_TEX.seed + c * 977)), data, c, GROUND_TEX.spread[c]));
  return data;
}
const shared = { value: null };
export const groundTexStats = { ms: 0, made: 0 };
/** The shared uniform { value: THREE.DataTexture }, the same object for every material. Never dispose it. */
export function groundTex() {
  if (!shared.value) {
    const t0 = performance.now(), S = GROUND_TEX.size, t = new THREE.DataTexture(bakeGroundTex(S), S, S, THREE.RGBAFormat, THREE.UnsignedByteType);
    t.name = 'tw-ground-tex'; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true; t.anisotropy = GROUND_TEX.anisotropy; t.colorSpace = THREE.NoColorSpace; t.needsUpdate = true;
    shared.value = t; groundTexStats.ms = performance.now() - t0; groundTexStats.made++;
  }
  return shared;
}
