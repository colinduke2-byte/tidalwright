// Tidewright islands: pure maths shared by every island shape (no three.js here, so shape() stays cheap and portable).
// Noise, smoothstep, monotone profiles, contour tracing and a few polar helpers. World units are metres.

import { NUM } from '../regs.js';   // numbers handed over without garbage

export const TAU = Math.PI * 2;
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const mix = (a, b, t) => a + (b - a) * t;
export const angDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

export function mulberry(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const PERM = (() => { const r = mulberry(4242), p = [...Array(256).keys()]; for (let i = 255; i > 0; i--) { const j = (r() * (i + 1)) | 0; [p[i], p[j]] = [p[j], p[i]]; } return Uint8Array.from([...p, ...p]); })();
const GX = [1, -1, 1, -1, 0.7071, -0.7071, 0.7071, -0.7071], GY = [1, 1, -1, -1, 0.7071, 0.7071, -0.7071, -0.7071];
const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
/** 2D gradient noise, roughly -1..1. */
export const N = (x, y) => { NUM[0] = x; NUM[1] = y; noises(1); return NUM[0]; };
/** The same at n places (regs.js): x and y of place i come in NUM[2 i] and NUM[2 i + 1], its answer goes out in NUM[i]. */
export function noises(n) { for (let i = 0; i < n; i++) {
  const x = NUM[2 * i], y = NUM[2 * i + 1], xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, X = xi & 255, Y = yi & 255;
  const u = fade(xf), v = fade(yf);
  const a = PERM[PERM[X] + Y] & 7, b = PERM[PERM[X] + Y + 1] & 7, c = PERM[PERM[X + 1] + Y] & 7, d = PERM[PERM[X + 1] + Y + 1] & 7;
  const n00 = GX[a] * xf + GY[a] * yf, n10 = GX[c] * (xf - 1) + GY[c] * yf, n01 = GX[b] * xf + GY[b] * (yf - 1), n11 = GX[d] * (xf - 1) + GY[d] * (yf - 1);
  const x0 = n00 + u * (n10 - n00);
  NUM[i] = (x0 + v * (n01 + u * (n11 - n01) - x0)) * 1.35;
} }
export const fbm = (x, y, oct = 3) => { NUM[0] = x; NUM[1] = y; fbmIn(oct); return NUM[0]; };
/** fbm with its place in NUM[0] and NUM[1], the answer in NUM[0]. */
export function fbmIn(oct) { const x = NUM[0], y = NUM[1]; let s = 0, a = 0.5, f = 1; for (let i = 0; i < oct; i++) { NUM[0] = x * f + i * 17.3; NUM[1] = y * f - i * 9.1; noises(1); s += a * NUM[0]; f *= 2.03; a *= 0.5; } NUM[0] = s * 1.15; }
/** Ridged noise 0..1 (sharp crests at 1). */
export const ridged = (x, y) => { const r = 1 - Math.abs(N(x, y)); return r * r; };
/** Periodic noise on a circle: smooth in angle th (radians), seeded by s. */
export const ringNoise = (th, freq, s) => N(Math.cos(th) * freq + s, Math.sin(th) * freq - s * 0.7);

/**
 * The way round of a tube's rings (every tubeGeo). Each ring is laid out from a level direction N across the tube, but that direction swings
 * round where the tube comes near upright, and one ring then stood twisted against the next: the sides between them crossed over and the
 * tube pinched to a tenth of its width (palm trunks). So: where N has turned more than 20 degrees about the tube since the ring before (its
 * direction N0 and course T0), the ring before is carried on along the bend instead. N is changed in place; all are { x, y, z }, T and T0 unit.
 */
export function ringOn(N, T, N0, T0) {
  const c = T0.x * T.x + T0.y * T.y + T0.z * T.z; if (c < -0.99) return;   // (doubles back on itself)
  const vx = T0.y * T.z - T0.z * T.y, vy = T0.z * T.x - T0.x * T.z, vz = T0.x * T.y - T0.y * T.x, q = (vx * N0.x + vy * N0.y + vz * N0.z) / (1 + c);
  const x = N0.x * c + vy * N0.z - vz * N0.y + vx * q, y = N0.y * c + vz * N0.x - vx * N0.z + vy * q, z = N0.z * c + vx * N0.y - vy * N0.x + vz * q;
  if (N.x * x + N.y * y + N.z * z < 0.94) { N.x = x; N.y = y; N.z = z; }
}

/** Monotone cubic through [x, y] knots; clamps beyond the ends. Returns f(x). */
export function profile(knots) {
  const n = knots.length, xs = knots.map((k) => k[0]), ys = knots.map((k) => k[1]), del = [], d = [];
  for (let i = 0; i < n - 1; i++) del[i] = (ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]);
  d[0] = del[0]; d[n - 1] = del[n - 2];
  for (let i = 1; i < n - 1; i++) d[i] = del[i - 1] * del[i] <= 0 ? 0 : 2 / (1 / del[i - 1] + 1 / del[i]);
  return (s) => {
    if (s <= xs[0]) return ys[0];
    if (s >= xs[n - 1]) return ys[n - 1];
    let i = 0; while (s > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i], t = (s - xs[i]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * d[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * d[i + 1];
  };
}

/** Distance from point to segment, and the segment parameter (written to out[0], out[1]). */
export function segDist(px, pz, ax, az, bx, bz, out) {
  const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz;
  const t = L2 > 0 ? clamp(((px - ax) * dx + (pz - az) * dz) / L2, 0, 1) : 0;
  const ex = ax + dx * t - px, ez = az + dz * t - pz;
  out[0] = Math.sqrt(ex * ex + ez * ez); out[1] = t; return out[0];
}
const _sd = [0, 0];
/** Distance to a polyline given as [[x, z], ...]. */
export function polyDist(px, pz, pts) {
  let best = Infinity;
  for (let i = 0; i < pts.length - 1; i++) { const d = segDist(px, pz, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], _sd); if (d < best) best = d; }
  return best;
}

/**
 * Waterline easing for the sea side of a shore (agent G, Phase 4): s = metres seaward of the waterline, hSea = the shape's own
 * sea floor there. Returns a floor that meets the land at height 0 exactly at the waterline (no lip to climb), leaves it
 * at a gentle `slope`, and has become hSea again `w` metres out. Use it where the land side is also 0 at the waterline.
 */
export function waterline(hSea, s, w = 4, slope = 0.12) { return s >= w ? hSea : mix(-slope * Math.max(0, s), hSea, sm(0, w, s)); }

/**
 * Open-sea fall-off used by every island at the edge of its shape: the seabed eases to `floor` metres at 1.55 r,
 * so the world can blend into its own seabed without a step. s = distance from the island centre.
 */
export function edgeBlend(h, s, r, floor = -46) { return mix(h, floor, sm(1.25 * r, 1.58 * r, s)); }

/**
 * Marching-squares contour tracer over a height function, as a generator so a build can yield between rows.
 * Returns { lines: [{ pts: Float32Array [x, z, ...], closed }], grid } where grid = { H, nx, nz, x0, z0, cell, at(x, z) }.
 */
export function* traceContours(fn, x0, z0, x1, z1, cell, level = 0, pace = null) {
  const due = pace ? () => pace.due() : (() => { let k = 0; return () => (++k % 8) === 0; })(), resume = () => pace && pace.resume();
  const nx = Math.ceil((x1 - x0) / cell) + 1, nz = Math.ceil((z1 - z0) / cell) + 1, H = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) {
    const z = z0 + j * cell;
    for (let i = 0; i < nx; i++) { const h = fn(x0 + i * cell, z); H[j * nx + i] = h == null ? -99 : h; }
    if (due()) { yield; resume(); }
  }
  const grid = {
    H, nx, nz, x0, z0, cell,
    at(x, z) { // bilinear lookup of the sampled heights
      const fx = clamp((x - x0) / cell, 0, nx - 1.001), fz = clamp((z - z0) / cell, 0, nz - 1.001), i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * nx + i;
      return (H[k] * (1 - u) + H[k + 1] * u) * (1 - v) + (H[k + nx] * (1 - u) + H[k + nx + 1] * u) * v;
    },
  };
  // edge ids: horizontal edge from (i,j) = 2k, vertical edge from (i,j) = 2k+1, k = j*nx+i
  const ex = new Map(), segA = [], segB = [];
  const point = (id) => {
    let p = ex.get(id); if (p) return p;
    const k = id >> 1, i = k % nx, j = (k / nx) | 0, ha = H[k], hb = (id & 1) ? H[k + nx] : H[k + 1], t = (level - ha) / (hb - ha);
    p = (id & 1) ? [x0 + i * cell, z0 + (j + t) * cell] : [x0 + (i + t) * cell, z0 + j * cell]; ex.set(id, p); return p;
  };
  for (let j = 0; j < nz - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const k = j * nx + i, a = H[k] > level, b = H[k + 1] > level, c = H[k + nx + 1] > level, d = H[k + nx] > level;
      const cs = (a ? 1 : 0) | (b ? 2 : 0) | (c ? 4 : 0) | (d ? 8 : 0);
      if (cs === 0 || cs === 15) continue;
      const eT = 2 * k, eR = 2 * (k + 1) + 1, eB = 2 * (k + nx), eL = 2 * k + 1;
      const add = (p, q) => { segA.push(p); segB.push(q); };
      switch (cs) {
        case 1: case 14: add(eL, eT); break;
        case 2: case 13: add(eT, eR); break;
        case 3: case 12: add(eL, eR); break;
        case 4: case 11: add(eR, eB); break;
        case 6: case 9: add(eT, eB); break;
        case 7: case 8: add(eL, eB); break;
        case 5: add(eL, eT); add(eR, eB); break;
        case 10: add(eT, eR); add(eL, eB); break;
      }
    }
    if (due()) { yield; resume(); }
  }
  // link segments into polylines
  const adj = new Map();
  const link = (e, s) => { const l = adj.get(e); if (l) l.push(s); else adj.set(e, [s]); };
  for (let s = 0; s < segA.length; s++) { link(segA[s], s); link(segB[s], s); }
  const used = new Uint8Array(segA.length), lines = [];
  for (let s0 = 0; s0 < segA.length; s0++) {
    if (used[s0]) continue;
    used[s0] = 1;
    const chain = [segA[s0], segB[s0]];
    for (let dir = 0; dir < 2; dir++) {
      for (;;) {
        const end = chain[chain.length - 1], l = adj.get(end); let nxt = -1;
        for (const s of l) if (!used[s]) { nxt = s; break; }
        if (nxt < 0) break;
        used[nxt] = 1; chain.push(segA[nxt] === end ? segB[nxt] : segA[nxt]);
      }
      chain.reverse();
    }
    const closed = chain.length > 3 && chain[0] === chain[chain.length - 1];
    const pts = new Float32Array(chain.length * 2);
    chain.forEach((e, q) => { const p = point(e); pts[q * 2] = p[0]; pts[q * 2 + 1] = p[1]; });
    lines.push({ pts, closed });
  }
  return { lines, grid };
}

/** Resample a polyline (Float32Array of x, z) to even spacing ds, with one pass of smoothing. Returns [[x, z], ...]. */
export function resample(pts, ds, closed) {
  const n = pts.length / 2; if (n < 2) return [];
  const sx = [], sz = [];
  for (let i = 0; i < n; i++) { // light smoothing
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
    sx.push((pts[a * 2] + 2 * pts[i * 2] + pts[b * 2]) / 4); sz.push((pts[a * 2 + 1] + 2 * pts[i * 2 + 1] + pts[b * 2 + 1]) / 4);
  }
  const out = [[sx[0], sz[0]]]; let carry = 0;
  for (let i = 1; i < n; i++) {
    let ax = sx[i - 1], az = sz[i - 1]; const bx = sx[i], bz = sz[i];
    let seg = Math.hypot(bx - ax, bz - az);
    while (carry + seg >= ds) {
      const t = (ds - carry) / seg; ax += (bx - ax) * t; az += (bz - az) * t; seg = Math.hypot(bx - ax, bz - az); carry = 0; out.push([ax, az]);
    }
    carry += seg;
  }
  if (!closed && carry > ds * 0.3) out.push([sx[n - 1], sz[n - 1]]);
  return out;
}

/** Run a build generator to the end and return its value (for callers that do not spread the work over frames). */
export function runToEnd(it) {
  if (!it || typeof it.next !== 'function') return it;
  let r; while (!(r = it.next()).done); return r.value;
}
