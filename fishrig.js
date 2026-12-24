// Tidewright fish rig: turns species data (species/*.js, documented in species/README.md) into toon sea creatures.
//   1. Mesh generator: a lofted body, fins, tail, bill and eyes in one geometry with vertex colours and rig attributes
//      (aRig: spine position, part, flap pivot; aSurf: surface coordinates for the pattern shader).
//   2. Shaders: the swim bend (vertex) and procedural patterns (fragment), injected into the toon material.
//   3. Rig resolver: body plans, fin sets, palettes and patterns -> the full rig the generator and sealife.js use.
// Local model space: nose toward +z, y up, x to the animal's left. Spine coordinate s: 0 nose -> 1 tail tip.
// sealife.js re-exports buildSpeciesGeometry and buildSpeciesMesh, so older imports keep working.
import * as THREE from 'three';
import { makeToonMaterial } from './shared.js';
import { LURE_IDS } from './tackle.js';   // pure data: every bait and lure on sale
import { addSealBody, addSealParts, sealUniforms, SEAL_DECL, SEAL_FRAG } from './sealrig.js';   // seals and sea lions: their own parts, and how they sit and lie on land
import { GLSL_DECL as BEND_DECL, bendUniform, bendAttr, envPow } from './swimbend.js';   // burst and glide, turn bend

// ---------------------------------------------------------------------------------------------
// 1. Mesh generator
const PAIRED = new Set(['pectoral', 'pelvic']);
const D2R = Math.PI / 180;

// Cubic Hermite through the stations (Catmull-Rom style tangents, non-uniform spacing).
function interp(at, v, t) {
  const n = at.length;
  if (t <= at[0]) return v[0];
  if (t >= at[n - 1]) return v[n - 1];
  let i = 0; while (t > at[i + 1]) i++;
  const slope = (k) => k <= 0 ? (v[1] - v[0]) / (at[1] - at[0]) : k >= n - 1 ? (v[n - 1] - v[n - 2]) / (at[n - 1] - at[n - 2])
    : (v[k + 1] - v[k - 1]) / (at[k + 1] - at[k - 1]);
  const h = at[i + 1] - at[i], u = (t - at[i]) / h, u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * v[i] + (u3 - 2 * u2 + u) * slope(i) * h + (-2 * u3 + 3 * u2) * v[i + 1] + (u3 - u2) * slope(i + 1) * h;
}

class Mesher {
  constructor() { this.p = []; this.c = []; this.rig = []; this.surf = []; this.idx = []; }
  // part: 0 body, 1 fin, 2 front flapping fin, 3 rear flapping fin, 4 eye. (px, py) pivot for flapping.
  v(x, y, z, col, s, part, px, py, a, b, c) {
    this.p.push(x, y, z); this.c.push(col.r, col.g, col.b); this.rig.push(s, part, px, py); this.surf.push(a, b, c);
    return this.p.length / 3 - 1;
  }
  tri(a, b, c) { this.idx.push(a, b, c); }
  quad(a, b, c, d) { this.idx.push(a, b, c, a, c, d); }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('aRig', new THREE.Float32BufferAttribute(this.rig, 4));
    g.setAttribute('aSurf', new THREE.Float32BufferAttribute(this.surf, 3));
    g.setIndex(this.idx);
    g.computeVertexNormals();
    return g;
  }
}

// Body frame helpers shared by the loft, fins, tail and eyes.
export function bodyFrame(sp) {
  const L = sp.length, B = sp.body, T = sp.tail ?? { kind: 'none' };
  const bodyEnd = 1 - (T.kind === 'none' ? 0 : T.len);
  const sec = (b) => {
    const d = Math.max(interp(B.at, B.depth, b), 0.004) * L, bel = B.belly ?? 0.5;
    return { w: Math.max(interp(B.at, B.width, b), 0.004) * L * 0.5, dt: d * (1 - bel), db: d * bel,
      cy: B.centre ? interp(B.at, B.centre, b) * L : 0 };
  };
  const e = 2 / (B.sq ?? 2);
  // Point on a section; th = 90deg is the dorsal midline. Returns [x, y, normalized height].
  const ring = (S, th) => {
    const c = Math.cos(th), s = Math.sin(th);
    const xc = Math.sign(c) * Math.abs(c) ** e, ys = Math.sign(s) * Math.abs(s) ** e;
    return [S.w * xc, S.cy + (ys > 0 ? S.dt : S.db) * ys, ys];
  };
  const k = B.axis ?? 1;   // axis < 1 squeezes the body along its length (a sea star's disc) without changing the length
  return { L, bodyEnd, sec, ring, zOf: (s) => L * k * (0.42 - s) };
}

function addBody(m, sp, F) {
  const det = sp._lo ? [8, 6] : [[12, 8], [20, 12], [28, 16]][sp.detail ?? 1], N = det[0], M = det[1];
  const white = new THREE.Color(1, 1, 1), rings = [];
  let first, last;
  for (let i = 0; i <= N; i++) {
    const b = (1 - Math.cos(Math.PI * i / N)) / 2, s = b * F.bodyEnd, S = F.sec(b), z = F.zOf(s);
    const pts = [];
    for (let j = 0; j < M; j++) pts.push(F.ring(S, Math.PI / 2 + 2 * Math.PI * j / M));
    const around = new Array(M).fill(0);
    for (let j = 1; j <= M / 2; j++) {
      around[j] = around[j - 1] + Math.hypot(pts[j][0] - pts[j - 1][0], pts[j][1] - pts[j - 1][1]);
      around[M - j] = around[j];
    }
    rings.push(pts.map((p, j) => m.v(p[0], p[1], z, white, s, 0, 0, 0, s * F.L, around[j], p[2])));
    if (i === 0) first = { S, z, s }; last = { S, z, s };
  }
  for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) {
    const j1 = (j + 1) % M;
    m.quad(rings[i][j], rings[i + 1][j], rings[i + 1][j1], rings[i][j1]);
  }
  // Caps: rounded nose, closed peduncle.
  const nose = m.v(0, first.S.cy, first.z + 0.4 * Math.min(first.S.w, first.S.dt + first.S.db), white, 0, 0, 0, 0, 0, 0, 0);
  const tail = m.v(0, last.S.cy, last.z - 0.002, white, last.s, 0, 0, 0, last.s * F.L, 0, 0);
  for (let j = 0; j < M; j++) {
    const j1 = (j + 1) % M;
    m.tri(nose, rings[0][j], rings[0][j1]);
    m.tri(tail, rings[N][j1], rings[N][j]);
  }
}

// Fin outline: edge(u) for u in [0, 1] runs root-front -> tip -> root-rear, in (a back, b out) metres.
function finEdge(shape, r, h, sweep) {
  const tip = [sweep * h, h], end = [r, 0];
  const mid = [(tip[0] + r) / 2, h / 2];
  let c1, c2;
  if (shape === 'falcate') { c1 = [tip[0] * 0.2, h * 0.75]; c2 = [mid[0] - 0.3 * h, mid[1] - 0.25 * h]; }
  else if (shape === 'round') { c1 = [tip[0] * 0.1 - 0.15 * h, h * 0.8]; c2 = [mid[0] + 0.3 * h, mid[1] + 0.2 * h]; }
  else { c1 = [tip[0] / 2, h / 2]; c2 = mid; }
  const bez = (p0, c, p1, t) => [0, 1].map((k) => (1 - t) * (1 - t) * p0[k] + 2 * (1 - t) * t * c[k] + t * t * p1[k]);
  return (u) => u < 0.5 ? bez([0, 0], c1, tip, u * 2) : bez(tip, c2, end, u * 2 - 1);
}

// Builds a strip between a root line and an edge line. place(a, b) -> [x, y, z].
function addStrip(m, K, root, edge, place, col, part, piv, sOf, tipOf) {
  let prev = null;
  for (let k = 0; k <= K; k++) {
    const u = k / K, pair = [root(u), edge(u)].map(([a, b]) => {
      const [x, y, z] = place(a, b);
      return m.v(x, y, z, col, sOf(a), part, piv[0], piv[1], tipOf(a, b), piv[2], 0);
    });
    if (prev) m.quad(prev[0], pair[0], pair[1], prev[1]);
    prev = pair;
  }
}

// Big animals' fins are bodies, not sheets: a lens in section, thick at the root and thin at the edges and the tip. (Under them a camera sees
// a plate edge-on as a bare line that hangs beside the animal.)
const solidFins = (sp) => !sp._lo && sp.length >= 2.5 && (sp.family === 'shark' || sp.family === 'cetacean' || sp.family === 'bony');
function addSolidFin(m, r, h, edge, place, nrm, fat, col, part, piv, sOf) {
  const at = (v, rear) => { let lo = rear ? 0.5 : 0, hi = rear ? 1 : 0.5; for (let i = 0; i < 14; i++) { const q = (lo + hi) / 2; if ((edge(q)[1] < v * h) !== rear) lo = q; else hi = q; } return edge((lo + hi) / 2)[0]; };
  const big = h > 0.6, R = big ? 6 : 4, C = big ? 5 : 4, V = [];
  for (let i = 0; i < R; i++) { const v = 0.985 * (i / (R - 1)) ** 0.85, a0 = i ? at(v, false) : 0, a1 = i ? at(v, true) : r, c = Math.max(a1 - a0, 1e-3);
    V.push([1, -1].map((s) => Array.from({ length: C + 1 }, (_, j) => { const q = j / C, a = a0 + c * q, p = place(a, v * h), t = s * fat * c * Math.sqrt(q) * (1 - q) * 2.6 * (1 + 0.8 * (1 - v) ** 4); return m.v(p[0] + nrm[0] * t, p[1] + nrm[1] * t, p[2] + nrm[2] * t, col, sOf(a), part, piv[0], piv[1], v, piv[2], 0); }))); }
  const e = edge(0.5), pt = place(e[0], e[1]), tip = m.v(pt[0], pt[1], pt[2], col, sOf(e[0]), part, piv[0], piv[1], 1, piv[2], 0);
  for (let i = 0; i < R; i++) for (let j = 0; j < C; j++) { const A = V[i], B = V[i + 1]; if (B) { m.quad(A[0][j], A[0][j + 1], B[0][j + 1], B[0][j]); m.quad(A[1][j + 1], A[1][j], B[1][j], B[1][j + 1]); } else { m.tri(A[0][j], A[0][j + 1], tip); m.tri(A[1][j + 1], A[1][j], tip); } }
}

function addFin(m, sp, f, F) {
  const L = F.L, K = sp._lo ? 2 : sp.detail === 0 ? 5 : 8, col = new THREE.Color(f.col ?? sp.color.fin);
  if (f.t === 'arms') { addArms(m, sp, f, F, col); return; }
  if (APPENDAGES[f.t]) { APPENDAGES[f.t](m, sp, f, F, col); return; }
  if (f.t === 'finlets') {
    const n = f.n;
    for (let i = 0; i < n; i++) {
      const b = f.from + (f.to - f.from) * (i / (n - 1));
      for (const t of ['dorsal', 'anal']) addFin(m, sp, { t, at: b, root: (f.to - f.from) * 0.7 / n * F.bodyEnd, h: f.h * (1 - 0.3 * i / n), sweep: 0.7, col: f.col }, F);
    }
    return;
  }
  const dorsal = f.t === 'dorsal';
  const elev = (f.elev ?? (dorsal ? 90 : f.t === 'anal' ? -90 : f.t === 'pelvic' ? -55 : -20)) * D2R;
  const ang = (f.ang ?? (dorsal ? 90 : f.t === 'anal' ? -90 : f.t === 'pelvic' ? -60 : -15)) * D2R;
  const part = f.flap === 1 ? 2 : f.flap === 2 ? 3 : 1;
  const r = f.root * L, h = f.h * L, edge = finEdge(f.shape ?? 'tri', r, h, f.sweep ?? 0.5);
  const S = F.sec(f.at), s0 = f.at * F.bodyEnd, z0 = F.zOf(s0);
  for (const side of PAIRED.has(f.t) ? [1, -1] : [1]) {
    const [rx, ry] = F.ring(S, side > 0 ? ang : Math.PI - ang);
    const ax = rx * 0.88, ay = S.cy + (ry - S.cy) * 0.88;
    const bx = side * Math.cos(elev), by = Math.sin(elev);
    if (solidFins(sp) && h > 0.09) { addSolidFin(m, r, h, edge, (a, b) => [ax + bx * b, ay + by * b, z0 - a], [-by, bx, 0], sp.family === 'cetacean' ? 0.075 : 0.05, col, part, [ax, ay, z0], (a) => Math.min(1, Math.max(0, s0 + a / L))); continue; }
    addStrip(m, K, (u) => [r * u, 0], edge, (a, b) => [ax + bx * b, ay + by * b, z0 - a], col, part, [ax, ay, z0],
      (a) => Math.min(1, Math.max(0, s0 + a / L)), (a, b) => b / h);
  }
}

// Squid arms: n tapering ribbons trailing back from a ring at body fraction f.at (optional club at the tip).
// ---- invertebrate parts: legs, claws, antennae, spines and sea-star arms ------------------------------------------
// A double-sided ribbon through points P (each [x, y, z]) with half width w(u), lying across direction `across`.
function ribbon(m, P, w, across, col, s, part, piv) {
  let prev = null;
  for (let i = 0; i < P.length; i++) {
    const u = i / (P.length - 1), h = w(u), p = P[i];
    const a = m.v(p[0] - across[0] * h, p[1] - across[1] * h, p[2] - across[2] * h, col, s, part, piv[0], piv[1], u, piv[2], 0);
    const b = m.v(p[0] + across[0] * h, p[1] + across[1] * h, p[2] + across[2] * h, col, s, part, piv[0], piv[1], u, piv[2], 0);
    if (prev) m.quad(prev[0], a, b, prev[1]);
    prev = [a, b];
  }
}
function addEllipsoid(m, c, rx, ry, rz, col, s, part, piv, R = 3, C = 6) {
  const base = m.p.length / 3;
  for (let i = 0; i <= R; i++) for (let j = 0; j < C; j++) {
    const th = Math.PI * i / R, ph = 2 * Math.PI * j / C;
    m.v(c[0] + rx * Math.sin(th) * Math.cos(ph), c[1] + ry * Math.sin(th) * Math.sin(ph), c[2] + rz * Math.cos(th), col, s, part, piv[0], piv[1], 0, piv[2], 0);
  }
  for (let i = 0; i < R; i++) for (let j = 0; j < C; j++) {
    const a = base + i * C + j, b = base + i * C + (j + 1) % C;
    if (i > 0) m.tri(a, b, b + C); if (i < R - 1) m.tri(a, b + C, a + C);
  }
}
const CROSS = [[0, 0, 1], [0, 1, 0]];   // legs and claw arms are two crossed ribbons, so they read from any side
const APPENDAGES = {
  // Walking legs: n pairs from `from` to `to` (body fractions), each a jointed ribbon out to the side and down to the
  // seabed. len and w are ratios of length; drop is how far below the body the feet reach (ratio of length).
  legs(m, sp, f, F, col) {
    const L = F.L, n = f.n ?? 4, len = (f.len ?? 0.4) * L, w = (f.w ?? 0.018) * L, drop = (f.drop ?? 0.12) * L;
    for (let i = 0; i < n; i++) {
      const b = n > 1 ? f.from + (f.to - f.from) * i / (n - 1) : f.from, S = F.sec(b), s0 = b * F.bodyEnd, z0 = F.zOf(s0);
      const fan = ((f.fan ?? 0.25) * (i - (n - 1) / 2) / Math.max(1, (n - 1) / 2)) * len;
      for (const side of [1, -1]) {
        const [rx, ry] = F.ring(S, side > 0 ? (f.ang ?? -15) * D2R : Math.PI - (f.ang ?? -15) * D2R);
        const ax = rx * 0.85, ay = S.cy + (ry - S.cy) * 0.85, part = f.flap ? (i % 2 ? 3 : 2) : 1;
        const P = [[ax, ay, z0], [ax + side * len * 0.5, ay + len * 0.22, z0 - fan * 0.5], [ax + side * len * 0.9, ay - drop - S.db * 0.6, z0 - fan]];
        for (const ac of CROSS) ribbon(m, P, (u) => w * (1 - 0.55 * u), ac, col, s0, part, [ax, ay, z0]);
      }
    }
  },
  // Claws: a pair of arms reaching forward from body fraction `at`, each ending in a pincer (size: ratio of length).
  claws(m, sp, f, F, col) {
    const L = F.L, S = F.sec(f.at ?? 0.15), s0 = (f.at ?? 0.15) * F.bodyEnd, z0 = F.zOf(s0), len = (f.len ?? 0.35) * L, sz = (f.size ?? 0.12) * L;
    const w = (f.w ?? 0.025) * L, out = f.spread ?? 0.6;
    for (const side of [1, -1]) {
      const [rx, ry] = F.ring(S, side > 0 ? -0.2 : Math.PI + 0.2), ax = rx * 0.85, ay = S.cy + (ry - S.cy) * 0.85;
      const P = [[ax, ay, z0], [ax + side * len * out, ay + len * 0.1, z0 + len * 0.35], [ax + side * len * out * 0.8, ay + len * 0.05, z0 + len * 0.85]];
      for (const ac of CROSS) ribbon(m, P, (u) => w * (1 - 0.3 * u), ac, col, s0, 1, [0, 0, 0]);
      const e = P[2], c = [e[0], e[1], e[2] + sz * 0.7];
      addEllipsoid(m, c, sz * 0.42, sz * 0.3, sz * 0.75, col, s0, 1, [0, 0, 0], sp._lo ? 2 : 3, sp._lo ? 5 : 7);
      addEllipsoid(m, [c[0] - side * sz * 0.22, c[1] - sz * 0.05, c[2] + sz * 0.85], sz * 0.14, sz * 0.12, sz * 0.5, col, s0, 1, [0, 0, 0], 2, 5);
    }
  },
  // Antennae: two whips forward from the nose, sweeping out and back (len: ratio of length).
  antennae(m, sp, f, F, col) {
    const L = F.L, S = F.sec(0.02), z0 = F.zOf(0.02 * F.bodyEnd), len = (f.len ?? 0.8) * L, w = (f.w ?? 0.01) * L, K = sp._lo ? 3 : 7;
    for (const side of [1, -1]) {
      const P = [];
      for (let k = 0; k <= K; k++) { const u = k / K, a = u * (f.sweep ?? 2.2); P.push([side * (S.w * 0.5 + Math.sin(a) * len * 0.45), S.cy + S.dt * 0.4 + u * len * 0.12, z0 + Math.cos(a) * len * 0.45 * (1 - 0.3 * u) + u * len * 0.1]); }
      ribbon(m, P, (u) => w * (1 - 0.8 * u), [0, 1, 0], col, 0, 1, [0, 0, 0]);
    }
  },
  // Spines: n spikes standing out of the body between from and to (urchins, porcupinefish); len and w: ratios of length.
  spines(m, sp, f, F, col) {
    const L = F.L, n = sp._lo ? Math.ceil((f.n ?? 40) / 2) : f.n ?? 40, len = (f.len ?? 0.4) * L, w = (f.w ?? 0.02) * L, tipCol = new THREE.Color(f.tip ?? f.col ?? sp.color.fin);
    const zc = F.zOf(((f.from ?? 0.1) + (f.to ?? 0.9)) / 2 * F.bodyEnd), top = f.top ?? -0.35;
    for (let i = 0; i < n; i++) {
      const b = (f.from ?? 0.1) + ((f.to ?? 0.9) - (f.from ?? 0.1)) * ((i + 0.5) / n), th = i * 2.39996;
      const S = F.sec(b), [x, y] = F.ring(S, th);
      if ((y - S.cy) / Math.max(1e-6, S.dt) < top && y < S.cy) continue;   // none underneath
      const z = F.zOf(b * F.bodyEnd);
      let dx = x, dy = y - S.cy, dz = z - zc; const d = Math.hypot(dx, dy, dz) || 1; dx /= d; dy /= d; dz /= d;
      const tip = m.v(x + dx * len, y + dy * len, z + dz * len, tipCol, b, 1, 0, 0, 1, 0, 0);
      const a1 = m.v(x - w, y, z, col, b, 1, 0, 0, 0, 0, 0), a2 = m.v(x + w * 0.5, y, z - w * 0.87, col, b, 1, 0, 0, 0, 0, 0), a3 = m.v(x + w * 0.5, y + w * 0.5, z + w * 0.87, col, b, 1, 0, 0, 0, 0, 0);
      m.tri(a1, a2, tip); m.tri(a2, a3, tip); m.tri(a3, a1, tip);
    }
  },
  // Sea-star arms: n tapering ridged arms lying flat, radiating from body fraction `at` (len, w, h: ratios of length).
  star(m, sp, f, F, col) {
    const L = F.L, n = f.n ?? 5, S = F.sec(f.at ?? 0.5), zc = F.zOf((f.at ?? 0.5) * F.bodyEnd), len = (f.len ?? 0.5) * L, w = (f.w ?? 0.12) * L, h = (f.h ?? 0.06) * L, K = sp._lo ? 2 : 5;
    const y0 = S.cy - S.db * 0.6, tipCol = new THREE.Color(f.tip ?? f.col ?? sp.color.fin);
    for (let a = 0; a < n; a++) {
      const th = (f.rot ?? 0) + 2 * Math.PI * a / n, ux = Math.sin(th), uz = Math.cos(th), vx = uz, vz = -ux;
      let prev = null;
      for (let k = 0; k <= K; k++) {
        const u = k / K, r = u * len, hw = w * (1 - 0.82 * u) * 0.5, hh = h * (1 - 0.7 * u), c = u > 0.85 ? tipCol : col;
        const cx = ux * r, cz = zc + uz * r, s = 0.5 + 0.5 * u;
        const l = m.v(cx - vx * hw, y0, cz - vz * hw, c, s, 1, 0, 0, u, 0, 0), t = m.v(cx, y0 + hh, cz, c, s, 1, 0, 0, u, 0, 1), rr = m.v(cx + vx * hw, y0, cz + vz * hw, c, s, 1, 0, 0, u, 0, 0);
        if (prev) { m.quad(prev[0], l, t, prev[1]); m.quad(prev[1], t, rr, prev[2]); }
        prev = [l, t, rr];
      }
    }
  },
};

function addArms(m, sp, f, F, col) {
  const L = F.L, S = F.sec(f.at), s0 = f.at * F.bodyEnd, z0 = F.zOf(s0), len = f.len * L, K = 10;
  for (let k = 0; k < f.n; k++) {
    const th = (f.rot ?? 0) + 2 * Math.PI * (k + 0.5) / f.n, [rx, ry] = F.ring(S, th), ox = rx * 0.55, oy = S.cy + (ry - S.cy) * 0.55;
    const ux = Math.cos(th), uy = Math.sin(th);   // radial direction; the ribbon lies across it
    let prev = null;
    for (let j = 0; j <= K; j++) {
      const u = j / K, spread = 1 + u * (f.spread ?? 0.5) * 3, cx = ox * spread, cy = S.cy + (oy - S.cy) * spread, z = z0 - u * len;
      let w = f.w * L * (1 - 0.75 * u);
      if (f.club && u > 0.82) w = f.club * L * Math.sin(Math.PI * (u - 0.82) / 0.18) + w * 0.4;
      const s = s0 + u * len / L;
      const a = m.v(cx - uy * w, cy + ux * w, z, col, s, 1, 0, 0, 0, 0, 0), b = m.v(cx + uy * w, cy - ux * w, z, col, s, 1, 0, 0, 0, 0, 0);
      if (prev) m.quad(prev[0], a, b, prev[1]);
      prev = [a, b];
    }
  }
}

// Billfish: a thin cone forward of the nose.
function addBill(m, sp, F) {
  const B = sp.bill; if (!B) return;
  const S = F.sec(0), L = F.L, z0 = F.zOf(0) - 0.02 * L, tipZ = F.zOf(0) + B.len * L, r = B.r * L, col = new THREE.Color(B.col ?? sp.color.dorsal), n = 6;
  const tip = m.v(0, S.cy - r * 0.3, tipZ, col, 0, 1, 0, 0, 0, 0, 0), ring = [];
  for (let j = 0; j < n; j++) { const a = 2 * Math.PI * j / n; ring.push(m.v(Math.cos(a) * r * 1.2, S.cy + Math.sin(a) * r, z0, col, 0, 1, 0, 0, 0, 0, 0)); }
  for (let j = 0; j < n; j++) m.tri(ring[j], ring[(j + 1) % n], tip);
}

// Tail outlines in (a back, b up/out) for a half span H and length Lt; from (0, rt) to (0, -rt).
const TAILS = {
  forked: (Lt, H) => [[Lt * 0.55, H * 0.7], [Lt, H], [Lt * 0.6, H * 0.25], [Lt * 0.42, 0], [Lt * 0.6, -H * 0.25], [Lt, -H], [Lt * 0.55, -H * 0.7]],
  lunate: (Lt, H) => [[Lt * 0.35, H * 0.45], [Lt * 0.75, H * 0.88], [Lt, H], [Lt * 0.78, H * 0.55], [Lt * 0.55, H * 0.18], [Lt * 0.5, 0],
    [Lt * 0.55, -H * 0.18], [Lt * 0.78, -H * 0.55], [Lt, -H], [Lt * 0.75, -H * 0.88], [Lt * 0.35, -H * 0.45]],
  fluke: (Lt, H) => [[Lt * 0.25, H * 0.5], [Lt * 0.6, H * 0.9], [Lt * 0.95, H], [Lt * 0.78, H * 0.62], [Lt * 0.7, H * 0.25], [Lt * 0.8, 0],
    [Lt * 0.7, -H * 0.25], [Lt * 0.78, -H * 0.62], [Lt * 0.95, -H], [Lt * 0.6, -H * 0.9], [Lt * 0.25, -H * 0.5]],
  heterocercal: (Lt, H, T) => { const lo = T.lower ?? 0.55; return [[Lt * 0.45, H * 0.55], [Lt * 0.85, H * 1.05], [Lt, H * 1.1], [Lt * 0.9, H * 0.82],
    [Lt * 0.72, H * 0.4], [Lt * 0.62, H * 0.12], [Lt * 0.55 * (0.6 + 0.4 * lo), 0], [Lt * 0.6 * lo + Lt * 0.15, -H * 0.75 * lo], [Lt * 0.25, -H * 0.4 * lo]]; },
  rounded: (Lt, H) => [[Lt * 0.5, H * 0.85], [Lt * 0.85, H * 0.72], [Lt, H * 0.35], [Lt * 1.03, 0], [Lt, -H * 0.35], [Lt * 0.85, -H * 0.72], [Lt * 0.5, -H * 0.85]],
  emarginate: (Lt, H) => [[Lt * 0.6, H * 0.8], [Lt, H], [Lt * 0.9, H * 0.45], [Lt * 0.84, 0], [Lt * 0.9, -H * 0.45], [Lt, -H], [Lt * 0.6, -H * 0.8]],
};

function addTail(m, sp, F) {
  let T = sp.tail;
  if (!T || T.kind === 'none') return;
  const L = F.L, Lt = T.len * L, H = T.span * L / 2, S = F.sec(1), flat = T.kind === 'fluke' || !!T.flat;   // flat: the tail lies level (whales, flatfish)
  const rt = (flat ? S.w : (S.dt + S.db) / 2) * 0.9;
  const pts = [[0, rt], ...TAILS[T.kind](Lt, H, T), [0, -rt]];
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const edge = (u) => {
    const d = u * cum[cum.length - 1];
    let i = 1; while (i < cum.length - 1 && cum[i] < d) i++;
    const k = (d - cum[i - 1]) / Math.max(1e-6, cum[i] - cum[i - 1]);
    return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * k, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * k];
  };
  const z0 = F.zOf(F.bodyEnd), col = new THREE.Color(T.col ?? sp.color.tail ?? sp.color.fin);
  if (solidFins(sp)) {   // the stock runs on into it and thins out to the edges
    const K = 24, Q = [0, 0.16, 0.4, 0.7, 1], th = (flat ? (S.dt + S.db) / 2 : S.w) * 0.92, back = 0.05 * Lt, V = [];
    for (let k = 0; k <= K; k++) { const u = k / K, e = edge(u), b0 = rt * (1 - 2 * u); V.push([1, -1].map((s) => Q.map((q) => { const a = -back * (1 - q) + e[0] * q, b = b0 + (e[1] - b0) * q, mid = 1 - 0.75 * Math.min(1, Math.abs(b) / H), t = s * th * mid * (1 - q) ** 1.6 * Math.sqrt(Math.max(0, 1 - (b0 / rt) ** 2 * (1 - q)));
      const x = flat ? b : t, y = S.cy + (flat ? t : b); return m.v(x, y, z0 - a, col, Math.min(1, F.bodyEnd + Math.max(a, 0) / L), 1, 0, 0, Math.max(a, 0) / Lt, 0, 0); }))); }
    for (let k = 0; k < K; k++) for (let j = 0; j + 1 < Q.length; j++) for (const s of [0, 1]) { const A = V[k][s], B = V[k + 1][s]; if (s) m.quad(A[j], B[j], B[j + 1], A[j + 1]); else m.quad(B[j], A[j], A[j + 1], B[j + 1]); }
    return;
  }
  addStrip(m, sp._lo ? 6 : sp.detail === 0 ? 14 : 24, (u) => [0, rt * (1 - 2 * u)], edge,
    (a, b) => flat ? [b, S.cy, z0 - a] : [0, S.cy + b, z0 - a], col, 1, [0, 0, 0],
    (a) => Math.min(1, F.bodyEnd + a / L), (a) => a / Lt);
}

function addSphere(m, c, r, col, s, part, R = 5, C = 8) {
  const base = m.p.length / 3;
  for (let i = 0; i <= R; i++) for (let j = 0; j < C; j++) {
    const th = Math.PI * i / R, ph = 2 * Math.PI * j / C;
    m.v(c[0] + r * Math.sin(th) * Math.cos(ph), c[1] + r * Math.cos(th), c[2] + r * Math.sin(th) * Math.sin(ph), col, s, part, 0, 0, 0, 0, 0);
  }
  for (let i = 0; i < R; i++) for (let j = 0; j < C; j++) {
    const a = base + i * C + j, b = base + i * C + (j + 1) % C;
    m.quad(a, b, b + C, a + C);
  }
}

// An eyeball: a spherical cap around `axis` (unit, outward) from the pole out to polar angle thMax, with the pupil
// painted on as a crisp disc of angular radius thP (the boundary ring is duplicated so the colours do not blend).
// The back of the eyeball is buried in the body, so it is not built.
function addEyeball(m, c, r, axis, sclera, pupil, s, C, nIn, nOut, thP, thMax) {
  const ax = axis, up = Math.abs(ax[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  let u = [ax[1] * up[2] - ax[2] * up[1], ax[2] * up[0] - ax[0] * up[2], ax[0] * up[1] - ax[1] * up[0]];
  const ul = Math.hypot(...u); u = u.map((x) => x / ul);
  const w = [ax[1] * u[2] - ax[2] * u[1], ax[2] * u[0] - ax[0] * u[2], ax[0] * u[1] - ax[1] * u[0]];
  const P = (th, ph, col) => { const ct = Math.cos(th), st = Math.sin(th), cp = Math.cos(ph), sp = Math.sin(ph);
    return m.v(c[0] + r * (ax[0] * ct + st * (u[0] * cp + w[0] * sp)), c[1] + r * (ax[1] * ct + st * (u[1] * cp + w[1] * sp)),
      c[2] + r * (ax[2] * ct + st * (u[2] * cp + w[2] * sp)), col, s, 4, 0, 0, 0, 0, 0); };
  const ring = (th, col) => { const out = []; for (let j = 0; j < C; j++) out.push(P(th, 2 * Math.PI * j / C, col)); return out; };
  const pole = P(0, 0, pupil), rings = [];
  for (let i = 1; i <= nIn; i++) rings.push(ring(thP * i / nIn, pupil));
  if (nOut > 0) { rings.push(null);   // colour seam
    for (let i = 0; i <= nOut; i++) rings.push(ring(thP + (thMax - thP) * i / nOut, sclera)); }
  for (let j = 0; j < C; j++) m.tri(pole, rings[0][j], rings[0][(j + 1) % C]);
  for (let k = 0; k + 1 < rings.length; k++) {
    const A = rings[k], B = rings[k + 1]; if (!A || !B) continue;
    for (let j = 0; j < C; j++) { const j1 = (j + 1) % C; m.quad(A[j], B[j], B[j1], A[j1]); }
  }
}
const norm3 = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l); };

function addEyes(m, sp, F) {
  const E = sp.eye; if (!E) return;
  const S = F.sec(E.at), s = E.at * F.bodyEnd, z = F.zOf(s), r = E.r * F.L;
  const sclera = new THREE.Color(E.col), pupil = new THREE.Color(E.pupil ?? '#0b0d12'), glint = new THREE.Color('#ffffff');
  // Performance: one eyeball cap with the pupil painted on (the hidden back of the eye is not built) and a small glint.
  // Detail sets the facets: tiny fish (detail 0) and far versions (_lo) get coarser eyes, big animals (detail 2) finer.
  const det = sp.detail ?? 1, lo = det === 0, hi = det >= 2;
  for (const side of [1, -1]) {
    const [x, y] = F.ring(S, side > 0 ? E.ang * D2R : Math.PI - E.ang * D2R);
    const nx = Math.sign(x) || side, c = [x - nx * r * 0.25, y, z];
    const look = norm3([nx, 0.08, 0.14]);   // the pupil looks a little up and forward
    if (sp._lo) { addEyeball(m, c, r, look, sclera, pupil, s, 6, 1, 1, 0.62, 0.62 * Math.PI); continue; }
    addEyeball(m, c, r, look, sclera, pupil, s, hi ? 12 : lo ? 7 : 9, hi ? 2 : 1, 2, 0.62, 0.62 * Math.PI);
    const g = norm3([nx, 0.42, 0.36]);
    addEyeball(m, [c[0] + g[0] * r * 0.98, c[1] + g[1] * r * 0.98, c[2] + g[2] * r * 0.98], r * 0.16, g, glint, glint, s, hi ? 6 : 4, 1, 0, 0.6 * Math.PI, 0.6 * Math.PI);
  }
}

// Optional spine curve (body.curve: [[s, degrees], ...]): bends the finished animal in its vertical plane, e.g. a
// seahorse's upright trunk and curled tail. The angle is how far the spine at s points down from straight back.
// Positions are remapped around the origin (s = 0.42 stays put); flapping fins become fixed fins on a curved body.
function bendSpine(m, sp, F) {
  const K = sp.body.curve; if (!K || !K.length) return;
  const L = F.L, at = K.map((k) => k[0]), ang = K.map((k) => k[1] * D2R);
  const angAt = (u) => { if (u <= at[0]) return ang[0]; for (let i = 1; i < at.length; i++) if (u <= at[i]) return ang[i - 1] + (ang[i] - ang[i - 1]) * (u - at[i - 1]) / (at[i] - at[i - 1]); return ang[ang.length - 1]; };
  const U0 = -1, U1 = 2.5, N = 700, du = (U1 - U0) / N, Y = new Float64Array(N + 1), Z = new Float64Array(N + 1);
  for (let i = 1; i <= N; i++) { const a = angAt(U0 + (i - 0.5) * du); Y[i] = Y[i - 1] - Math.sin(a) * du * L; Z[i] = Z[i - 1] - Math.cos(a) * du * L; }
  const i0 = Math.round((0.42 - U0) / du), oy = Y[i0], oz = Z[i0];
  const p = m.p, rig = m.rig;
  for (let v = 0; v < p.length; v += 3) {
    const u = 0.42 - p[v + 2] / L, f = Math.min(N, Math.max(0, (u - U0) / du)), i = Math.min(N - 1, Math.floor(f)), k = f - i;
    const py = Y[i] + (Y[i + 1] - Y[i]) * k - oy, pz = Z[i] + (Z[i + 1] - Z[i]) * k - oz, a = angAt(u), y = p[v + 1];
    p[v + 1] = py + Math.cos(a) * y; p[v + 2] = pz - Math.sin(a) * y;
    const r = (v / 3) * 4 + 1; if (rig[r] > 1.5 && rig[r] < 3.5) rig[r] = 1;
  }
}

// lo: the far version of a small fish (sealife draws detail-0 species beyond LOD_D with it): fewer rings, fin and tail
// segments and a simpler eye, about half the triangles. Same shape, rig attributes and pattern.
export function buildSpeciesGeometry(sp, lo = false) {
  if (lo) sp = Object.assign(Object.create(sp), { _lo: true });
  const m = new Mesher(), F = bodyFrame(sp);
  if (sp.family === 'seal') { addSealBody(m, sp, F); addSealParts(m, sp, F, { ellipsoid: addEllipsoid }); return m.geometry(); }
  addBody(m, sp, F);
  for (const f of sp.fins) addFin(m, sp, f, F);
  addTail(m, sp, F);
  addBill(m, sp, F);
  addEyes(m, sp, F);
  bendSpine(m, sp, F);
  return m.geometry();
}

// ---------------------------------------------------------------------------------------------
// 3. Shaders: swim bend (vertex) and procedural pattern (fragment), injected into the toon material.
// ---------------------------------------------------------------------------------------------
const MODES = { lateral: 0, vertical: 1, ray: 2, flipper: 3, pulse: 4, still: 5 };

const VERT_DECL = /* glsl */`
attribute vec4 aRig; attribute vec3 aSurf; attribute vec2 aSwim;
uniform vec4 uSwim; uniform vec4 uFlap; uniform float uHeadAmp; uniform float uLenG; uniform float uSpan; uniform vec2 uTailS; uniform vec4 uMouth; uniform vec2 uGill;
varying vec3 vPos0; varying vec3 vSurf; varying vec2 vRig;
float slOff(float s, float ph) {   // uSwim.w: the envelope power (swimbend.js envPow, > 2: no hinge where the wave starts)
  float e = mix(uHeadAmp, 1.0, pow(max(clamp((s - uSwim.z) / (1.0 - uSwim.z), 0.0, 1.0), 1e-5), uSwim.w));
  return uSwim.x * uLenG * e * sin(ph - 6.2832 * uSwim.y * s);
}
vec2 slRot(vec2 d, float a) { float c = cos(a), s = sin(a); return vec2(d.x * c - d.y * s, d.x * s + d.y * c); }
${BEND_DECL}`;

const VERT_BODY = /* glsl */`
vSurf = aSurf; vRig = aRig.xy; vPos0 = position;
float slPh = aSwim.x, slA = aSwim.y;
#ifdef SL_SEAL
slA *= 1.0 - aLand.x;   // on land it does not swim
{ vec3 slN0 = vec3(0.0, 1.0, 0.0); slSealSwim(transformed, slN0, aBend, slPh, slA * slGate(slPh)); }
#endif
if (aRig.y < 0.5 && uMouth.y + uMouth.w > 0.0) {
  // breathing (big sharks, rays and groupers): the throat and lower jaw drop as the mouth opens, and the flanks over the
  // gills swell and settle, on a slow rhythm tied to the stroke. uMouth = (mouth end s, gape in body lengths, breaths
  // per tail beat, gill swell); uGill = the gill band in s. aSurf.z is the height round the body (-1 belly .. 1 back).
  float s = aRig.x, br = 0.5 + 0.5 * sin(slPh * uMouth.z);
  float gb = smoothstep(uGill.x, uGill.x + 0.03, s) * (1.0 - smoothstep(uGill.y - 0.03, uGill.y, s));
  transformed.x *= 1.0 + uMouth.w * gb * br * (1.0 - abs(aSurf.z));
  float jaw = smoothstep(0.0, 0.3 * uMouth.x, s) * (1.0 - smoothstep(0.6 * uMouth.x, 1.4 * uMouth.x, s));   // the lower jaw and throat
  transformed.y -= uMouth.y * uLenG * (0.4 + 0.6 * br) * jaw * smoothstep(0.1, 0.7, -aSurf.z);
}
#ifndef SL_SEAL
if (aRig.y > 1.5 && aRig.y < 3.5) {            // flapping appendage: rotate about its root (along the body axis)
  float side = aRig.z >= 0.0 ? 1.0 : -1.0;
  bool front = aRig.y < 2.5;
  float a = front ? uFlap.x * sin(slPh * uFlap.w) : uFlap.y * sin(slPh * uFlap.w + uFlap.z);
  #if SL_MODE == 3
  // turtle steering: the flipper on the inside of a turn strokes short and is held out as a brake, the outer one sweeps long
  a *= 1.0 - 0.6 * max(0.0, side * aBend) + 0.3 * max(0.0, -side * aBend);
  float steer = 0.0;
  #else
  // pectoral fins and flippers steer: in a turn the inner fin drops and the outer lifts (the body banks over them), and
  // they flare down a little in a pull-up (aArch)
  float steer = front ? -0.3 * aBend - 0.25 * clamp(aArch, -0.6, 1.0) * side : 0.0;
  #endif
  transformed.xy = aRig.zw + slRot(transformed.xy - aRig.zw, a * side * slA + steer);
  { // the flipper is not a plank: its outer part lags the stroke, so it curves through each beat (more for a turtle's long flipper)
    vec2 d = transformed.xy - aRig.zw; float r = clamp(length(d) / (0.32 * uLenG), 0.0, 1.0);
    float lagA = (front ? 1.0 : 0.6) * (SL_MODE == 3 ? 0.45 : 0.2) * cos(slPh * uFlap.w) * side * slA * r * r * sign(uFlap.x + uFlap.y);
    transformed.xy = aRig.zw + slRot(d, -lagA * (front ? uFlap.x : uFlap.y) / max(abs(uFlap.x) + abs(uFlap.y), 1e-3));
  }
  #if SL_MODE == 3
  // turtle stroke: flippers also row back on the downstroke (figure-of-eight tip path)
  float row = (front ? 0.35 : 0.2) * cos(slPh * uFlap.w) * slA;
  vec2 d = slRot(vec2(transformed.z - aSurf.y, transformed.x - aRig.z), row * side);
  transformed.z = aSurf.y + d.x; transformed.x = aRig.z + d.y;
  #endif
}
#endif
#if SL_MODE == 3
{ // turtle: the whole animal heaves with the stroke (it rises as the flippers sweep down), the head bobs against it
  // and the tail trails; applied after the flippers so they stay attached
  float st = sin(slPh * uFlap.w), s = aRig.x;
  transformed.y -= uLenG * slA * (0.011 * st + 0.012 * smoothstep(0.24, 0.0, s) * cos(slPh * uFlap.w - 0.6));
  transformed.x += uLenG * slA * 0.02 * smoothstep(0.7, 1.0, s) * sin(slPh * uFlap.w * 0.5 - 4.0 * s);
}
#endif
#if SL_MODE == 0 || SL_MODE == 1
{ // travelling body wave (burst and glide gate on its strength) plus the body curving into a turn; cross-sections turn
  // with the local spine slope so fins and tail stay attached
  float s = aRig.x, gate = slGate(slPh) * slA;
  float o = slOff(s, slPh) * gate;
  float slope = (slOff(s + 0.01, slPh) * gate - o) / (0.01 * uLenG);
  float t0 = slTurn(s), tSlope = (slTurn(s + 0.01) - t0) / (0.01 * uLenG);
  float a0 = slArch(s), aSlope = (slArch(s + 0.01) - a0) / (0.01 * uLenG);   // nose and tail rise in a pull-up (swimpose.js)
  #if SL_MODE == 0
  transformed.z += transformed.x * (slope + tSlope) + transformed.y * aSlope; transformed.x += o + t0; transformed.y += a0;   // side to side: fish and sharks
  #else
  { // thunniform: past the peduncle the fluke pitches further than the spine (it leads the heave), a flick at each stroke
    // f(ft) = ft^3 / (ft^2 + c^2): starts with zero slope and curvature at the peduncle, then turns the fluke by uTailS.y * fs
    float ft = max(s - uTailS.x, 0.0), fs = (slOff(uTailS.x + 0.01, slPh) - slOff(uTailS.x, slPh)) * gate / (0.01 * uLenG);
    float c2 = 0.0144, q = ft * ft + c2;
    o += uTailS.y * fs * uLenG * ft * ft * ft / q; slope += uTailS.y * fs * (ft * ft * ft * ft + 3.0 * c2 * ft * ft) / (q * q);
  }
  transformed.z += transformed.y * (slope + aSlope) + transformed.x * tSlope; transformed.y += o + a0; transformed.x += t0;   // up and down: cetaceans (they still turn sideways)
  #endif
}
#elif SL_MODE == 4
{ // jelly: the bell (s < uSwim.z) pulses wider and narrower; tentacles sway
  float s = aRig.x, bell = 1.0 - smoothstep(uSwim.z, uSwim.z + 0.12, s);
  transformed.xz *= 1.0 + uSwim.x * slA * sin(slPh) * bell * (0.4 + s);
  transformed.x += uSwim.y * uLenG * slA * (1.0 - bell) * (s - uSwim.z) * sin(slPh * 0.7 - 5.0 * s);
}
#elif SL_MODE == 2
{ // ray: wings flap with a wave running nose to tail; the whip tail trails
  // mobuliform: the wave runs nose to tail and out along the span (the tips trail the root); the outer wing beats harder in
  // a turn; the disc heaves against the stroke, and it curls a little in a pull-up
  float ax = clamp(abs(transformed.x) / uSpan, 0.0, 1.0), sideR = transformed.x >= 0.0 ? 1.0 : -1.0;
  float wk = 1.0 - 0.45 * aBend * sideR;
  transformed.y += uSwim.x * uLenG * slA * wk * pow(ax, 1.5) * sin(slPh - 6.2832 * uSwim.y * aRig.x - 0.8 * ax);
  transformed.y -= 0.08 * uSwim.x * uLenG * slA * sin(slPh - 0.4);
  { float r0 = slArch(aRig.x), rS = (slArch(aRig.x + 0.01) - r0) / (0.01 * uLenG); transformed.z += transformed.y * rS; transformed.y += r0; }
  transformed.x += 0.04 * uLenG * slA * smoothstep(0.7, 1.0, aRig.x) * sin(slPh * 0.7 - 5.0 * aRig.x);
  { float t0 = slTurn(aRig.x), tS = (slTurn(aRig.x + 0.01) - t0) / (0.01 * uLenG);   // the disc and tail curve into a turn, on top of the bank
    transformed.z += transformed.x * tS; transformed.x += t0; }
}
#endif
#ifdef SL_SEAL
{ vec3 slN = vec3(0.0, 1.0, 0.0); slSealPose(transformed, slN); }
#endif
`;

const FRAG_DECL = /* glsl */`
varying vec3 vSurf; varying vec2 vRig; uniform float uWetK;
uniform vec3 uDorsal; uniform vec3 uFlank; uniform vec3 uBelly; uniform vec3 uLine;
uniform vec4 uSkin; uniform vec2 uSkinR;
uniform vec4 uBands; uniform vec4 uBandW; uniform vec3 uBandC; uniform vec3 uBandE;
uniform vec4 uSpotA; uniform vec4 uSpotB; uniform vec3 uSpotC;
uniform vec4 uStripe; uniform vec2 uStripeW; uniform vec3 uStripeC;
uniform vec4 uBarA; uniform vec2 uBarH; uniform vec3 uBarC;
uniform vec4 uPatch; uniform vec3 uPatchC; uniform vec4 uTip;
uniform vec4 uOcel; uniform vec3 uOcelC; uniform vec3 uOcelR; uniform vec4 uGrad; uniform vec3 uGradC;
float slAA(float e, float x) { float w = fwidth(x) * 0.7 + 1e-4; return smoothstep(e - w, e + w, x); }
float slHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
varying vec3 vPos0;
float slH3b(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float slN3b(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(slH3b(i), slH3b(i + vec3(1, 0, 0)), f.x), mix(slH3b(i + vec3(0, 1, 0)), slH3b(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(slH3b(i + vec3(0, 0, 1)), slH3b(i + vec3(1, 0, 1)), f.x), mix(slH3b(i + vec3(0, 1, 1)), slH3b(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
/** An old whale's hide: clouds of paler and darker skin, scratches and small pale scars, over body, flippers and flukes alike. */
vec3 slMottle(vec3 c) {
  vec3 p = vPos0 / uSpotA.x; float px = fwidth(p.x) + fwidth(p.y) + fwidth(p.z), n = slN3b(p) * 0.6 + slN3b(p * 2.7 + 5.0) * 0.4, f = slN3b(p * 7.0), e = 1.0 - uSpotA.y;
  c *= 0.84 + 0.32 * slN3b(p * 0.45 + 9.0); c = mix(c, uSpotC, smoothstep(e - 0.12, e + 0.1, n) * (0.45 + 0.35 * f));
  vec3 i = floor(p * 1.6), q = fract(p * 1.6) - 0.5; float k = slH3b(i), d = length(q - (vec3(slH3b(i + 3.0), slH3b(i + 11.0), slH3b(i + 17.0)) - 0.5) * 0.5) + 0.08 * (f - 0.5);
  return mix(c, mix(uSpotC, vec3(0.86, 0.85, 0.78), 0.6), uSpotB.w * step(0.72, k) * (1.0 - smoothstep(0.1 + 0.12 * k - 0.03, 0.1 + 0.12 * k + 0.03 + px * 0.8, d)) * (1.0 - smoothstep(0.5, 1.6, px)));   // barnacle scars
}
/** The body's spots carried out over a fin. */
vec3 slFinSpots(vec3 c) {
  vec3 p = vPos0 / uSpotA.x, i = floor(p), q = fract(p) - 0.5; q += (vec3(slH3b(i), slH3b(i + 7.3), slH3b(i + 1.7)) - 0.5) * uSpotB.w; float px = fwidth(p.x) + fwidth(p.y) + fwidth(p.z);
  return mix(c, uSpotC, 1.0 - smoothstep(uSpotA.y * 0.62 - 0.02, uSpotA.y * 0.62 + 0.02 + px * 0.5, length(q)));
}
vec3 slBody(vec3 f, float s) {
  float h = f.z;
  vec3 c = mix(uBelly, uFlank, smoothstep(uLine.x - uLine.z, uLine.x + uLine.z, h));
  c = mix(c, uDorsal, smoothstep(uLine.y - uLine.z, uLine.y + uLine.z, h));
  if (uSkin.w > 0.5 && (s < uSkinR.x || s > uSkinR.y)) c = mix(uBelly, uSkin.rgb, smoothstep(-0.6, 0.0, h));
  for (int i = 0; i < 4; i++) if (uStripe[i] > -1.5 && s < uStripeW.y)
    c = mix(c, uStripeC, 1.0 - slAA(uStripeW.x, abs(h - uStripe[i])));
  if (uBarA.z > 0.0) {
    float k = (s - uBarA.x) / (uBarA.y - uBarA.x);
    float q = abs(fract(k * uBarA.z) - 0.5);
    float m = (1.0 - slAA(uBarA.w * 0.5 * (uBarA.z < 1.5 && uBarH.y > 1.1 ? sqrt(clamp((h - uBarH.x) * 1.8, 0.0, 1.0)) : 1.0), q)) * step(0.0, k) * step(k, 1.0) * slAA(uBarH.x, h) * (1.0 - slAA(uBarH.y, h));
    c = mix(c, uBarC, m);
  }
  if (uSpotA.x > 0.0 && uSpotB.z > 1.5) c = slMottle(c);
  else if (uSpotA.x > 0.0) {
    vec2 p = f.xy / uSpotA.x;
    p.x += 0.5 * mod(floor(p.y), 2.0);
    vec2 id = floor(p), q = fract(p) - 0.5;
    float m, shade = 1.0;
    float region = slAA(uSpotB.x, s) * (1.0 - slAA(uSpotB.y, s)) * slAA(uSpotA.z, h) * (1.0 - slAA(uSpotA.w, h));
    if (uSpotB.z < 0.5) {
      q += (vec2(slHash(id), slHash(id + 7.3)) - 0.5) * uSpotB.w;
      m = 1.0 - slAA(uSpotA.y * (0.7 + 0.6 * slHash(id + 3.1)) * 0.5, length(q));
    } else {
      vec2 ip = floor(f.xy / uSpotA.x), fp = fract(f.xy / uSpotA.x);   // Voronoi plates (scutes)
      float d1 = 9.0, d2 = 9.0;
      for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
        vec2 o = vec2(x, y), r = o + 0.5 + (vec2(slHash(ip + o), slHash(ip + o + 7.3)) - 0.5) * 0.75 - fp;
        float d = dot(r, r);
        if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
      }
      shade = mix(1.12, 0.78, smoothstep(0.0, 0.7, sqrt(d1)));
      m = 1.0 - slAA(uSpotA.y, sqrt(d2) - sqrt(d1));
    }
    c = mix(c, c * shade, region);
    c = mix(c, uSpotC, m * region);
  }
  if (uGrad.z > 0.0) c = mix(c, uGradC, uGrad.z * smoothstep(uGrad.x, uGrad.y, s));   // colour fading in along the body
  if (uPatch.z > 0.0) {
    float d = length(vec2((s - uPatch.x) / uPatch.z, (f.y - uPatch.y) / uPatch.w));
    c = mix(c, uPatchC, 1.0 - slAA(1.0, d));
  }
  if (uOcel.z > 0.0) {   // false eye: a dark spot in a pale ring, on both flanks
    float d = length(vec2(f.x - uOcel.x, f.y - uOcel.y));
    c = mix(c, uOcelR, 1.0 - slAA(uOcel.z + uOcel.w, d));
    c = mix(c, uOcelC, 1.0 - slAA(uOcel.z, d));
  }
  for (int i = 0; i < 4; i++) if (uBands[i] >= 0.0) {
    float d = abs(s - uBands[i] - uBandW.z * h * h);
    c = mix(c, uBandE, 1.0 - slAA(uBandW.x + uBandW.y, d));
    c = mix(c, uBandC, 1.0 - slAA(uBandW.x, d));
  }
  return c;
}
`;

// A seal's body is one round, smooth form: the light runs softly round it (the steps drew a hard seam along its belly).
const SOFT_LIGHT = /* glsl */`
vec3 getGradientIrradiance(vec3 normal, vec3 lightDirection) { float k = dot(normal, lightDirection) * 0.5 + 0.5; return vec3(mix(0.34, 1.0, smoothstep(0.12, 0.86, k))); }
`;
const FRAG_BODY = /* glsl */`
#include <color_fragment>
#ifdef SL_SEAL
if (vRig.y < 0.5) diffuseColor.rgb = slSealSkin(vSurf.z); else if (vRig.y > 3.5 && vRig.y < 4.5) diffuseColor.rgb = slSealEye(vSurf, uDorsal); else if (vRig.y > 1.5) diffuseColor.rgb = slSealFin(diffuseColor.rgb, vRig.y, vSurf);
#else
if (vRig.y < 0.5) diffuseColor.rgb = slBody(vSurf, vRig.x);
else if (vRig.y < 3.5) {
  if (uSpotB.z > 1.5) diffuseColor.rgb = slMottle(diffuseColor.rgb); else if (uGrad.w > 0.5) diffuseColor.rgb = slFinSpots(diffuseColor.rgb);
  diffuseColor.rgb = mix(diffuseColor.rgb, uTip.rgb, slAA(uTip.w, vSurf.x));
}
#endif
if (uWetK > 0.0 && vTwWorld.y - uTwSea > -0.25) {   // out of the water: wet skin, darker, with the sky on it at a glancing angle
  float wk = uWetK * smoothstep(-0.25, 0.1, vTwWorld.y - uTwSea), fr = 1.0 - abs(dot(normalize(vTwNormal), normalize(cameraPosition - vTwWorld)));
  float up = 0.5 + 0.5 * normalize(vTwNormal).y;
  diffuseColor.rgb = mix(diffuseColor.rgb * (1.0 - 0.28 * wk), vec3(0.86, 0.93, 1.0), wk * (0.13 * fr * fr * fr + 0.05 * smoothstep(0.93, 1.0, up)) );
}
`;

// Breathing: which animals pump their mouths and gills (render only). Big sharks ram-ventilate with the mouth a little
// open and the gill slits working; the whale shark and the manta feed with a wide gape; big groupers gulp.
function mouthOf(sp) {
  const W = sp.swim, v = (a, b, c, d) => new THREE.Vector4(a, b, c, d);
  if (sp.family === 'shark' && sp.length > 1.2) return sp.length > 6 ? v(0.09, 0.03, 0.35, 0.06) : v(0.1, 0.012, 0.5, 0.045);
  if (sp.family === 'ray' && sp.plan === 'manta') return v(0.07, 0.02, 0.5, 0);
  if (sp.family === 'bony' && sp.length > 1.2 && W.mode === 'lateral') return v(0.12, 0.01, 0.4, 0.04);
  return v(0.1, 0, 1, 0);
}
function buildMaterial(sp) {
  const C = sp.color, W = sp.swim, F = bodyFrame(sp), be = F.bodyEnd;
  const col = (h) => new THREE.Color(h ?? '#000000');
  const v4 = (a = -9, b = -9, c = -9, d = -9) => new THREE.Vector4(a, b, c, d);
  const u = {
    uSwim: { value: v4(W.amp, W.waves, W.start, envPow(W)) }, uHeadAmp: { value: W.head }, uBend: { value: bendUniform(sp) },
    uWetK: { value: sp.family === 'cetacean' || sp.family === 'ray' || (sp.family === 'shark' && sp.length > 1.2) ? 1 : sp.family === 'seal' || sp.family === 'turtle' ? 0.5 : 0 },
    uFlap: { value: v4(...W.flap) }, uLenG: { value: sp.length },
    uMouth: { value: mouthOf(sp) }, uGill: { value: new THREE.Vector2(...(sp.family === 'shark' ? (sp.length > 6 ? [0.15, 0.3] : [0.14, 0.26]) : [0.14, 0.24])) },
    uTailS: { value: new THREE.Vector2(be, W.mode === 'vertical' && sp.family === 'cetacean' ? (W.flick ?? 0.7) : 0) },   // fluke flick past the peduncle
    uSpan: { value: Math.max(...sp.body.width) * sp.length * 0.5 },
    uDorsal: { value: col(C.dorsal) }, uFlank: { value: col(C.flank) }, uBelly: { value: col(C.belly) },
    uLine: { value: new THREE.Vector3(...C.line) },
    uSkin: { value: v4(0, 0, 0, 0) }, uSkinR: { value: new THREE.Vector2(0, 1) },
    uBands: { value: v4() }, uBandW: { value: v4(0, 0, 0, 0) }, uBandC: { value: col() }, uBandE: { value: col() },
    uSpotA: { value: v4(0, 0, 0, 0) }, uSpotB: { value: v4(0, 0, 0, 0) }, uSpotC: { value: col() },
    uStripe: { value: v4() }, uStripeW: { value: new THREE.Vector2(0, 0) }, uStripeC: { value: col() },
    uBarA: { value: v4(0, 1, 0, 0) }, uBarH: { value: new THREE.Vector2(0, 0) }, uBarC: { value: col() },
    uPatch: { value: v4(0, 0, 0, 0) }, uPatchC: { value: col() },
    uTip: { value: v4(0, 0, 0, 2) },
    uOcel: { value: v4(0, 0, 0, 0) }, uOcelC: { value: col() }, uOcelR: { value: col() },
    uGrad: { value: v4(0, 1, 0, 0) }, uGradC: { value: col() },
  };
  if (C.skin) { const c = col(C.skin.col); u.uSkin.value.set(c.r, c.g, c.b, 1); u.uSkinR.value.set(C.skin.head * be, C.skin.tail * be); }
  if (C.bands) {
    const B = C.bands; u.uBands.value.set(...[0, 1, 2, 3].map((i) => B.at[i] != null ? B.at[i] * be : -9));
    u.uBandW.value.set(B.w, B.edge, B.curve ?? 0, 1); u.uBandC.value = col(B.col); u.uBandE.value = col(B.edgeCol);
  }
  if (C.spots) {
    const S = C.spots; u.uSpotA.value.set(S.cell * sp.length, S.r, S.h[0], S.h[1]);
    u.uSpotB.value.set(S.s[0] * be, S.s[1] * be, S.mottle ? 2 : S.scutes ? 1 : 0, S.jitter ?? 0); u.uSpotC.value = col(S.col); if (S.fins) u.uGrad.value.w = 1;
  }
  if (C.stripes) {
    const S = C.stripes; u.uStripe.value.set(...[0, 1, 2, 3].map((i) => S.h[i] ?? -9));
    u.uStripeW.value.set(S.w, (S.until ?? 1) * be); u.uStripeC.value = col(S.col);
  }
  if (C.bars) { const B = C.bars; u.uBarA.value.set(B.s[0] * be, B.s[1] * be, B.n, B.w); u.uBarH.value.set(...B.h); u.uBarC.value = col(B.col); }
  if (C.patch) { const P = C.patch; u.uPatch.value.set(P.at * be, P.around * sp.length, P.rs, P.ra * sp.length); u.uPatchC.value = col(P.col); }
  if (C.eyespot) { const E = C.eyespot; u.uOcel.value.set(E.at * be * sp.length, E.around * sp.length, E.r * sp.length, (E.ring ?? 0) * sp.length);
    u.uOcelC.value = col(E.col); u.uOcelR.value = col(E.ringCol ?? E.col); }
  if (C.grad) { const G = C.grad; u.uGrad.value.set(G.s[0] * be, G.s[1] * be, G.k ?? 1, u.uGrad.value.w); u.uGradC.value = col(G.col); }
  if (C.tip) { const c = col(C.tip[0]); u.uTip.value.set(c.r, c.g, c.b, C.tip[1]); }
  const mode = MODES[W.mode], seal = sp.family === 'seal'; if (seal) Object.assign(u, sealUniforms(sp, F));
  const inject = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#define SL_MODE ${mode}\n${seal ? '#define SL_SEAL\n' : ''}#include <common>\n${VERT_DECL}${seal ? SEAL_DECL : ''}`)
      .replace('#include <beginnormal_vertex>', seal ? '#include <beginnormal_vertex>\n{ vec3 slP = position; slSealSwim(slP, objectNormal, aBend, aSwim.x, aSwim.y * (1.0 - aLand.x)); slSealPose(slP, objectNormal); }' : '#include <beginnormal_vertex>')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERT_BODY}`);
  };
  // Shadow caster that swims with the body.
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  depth.onBeforeCompile = inject;
  depth.customProgramCacheKey = () => 'sealife-depth-' + W.mode + (seal ? '-seal' : '');   // the bend uniforms are values, not code: one program per mode
  const mat = makeToonMaterial({
    vertexColors: true, side: THREE.DoubleSide, key: 'sealife-' + W.mode + (seal ? '-seal' : ''),
    onShader: (sh) => {
      inject(sh);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `${seal ? '#define SL_SEAL\n' : ''}#include <common>\n${FRAG_DECL}${seal ? SEAL_FRAG : ''}`)
        .replace('#include <color_fragment>', FRAG_BODY);
      if (seal) sh.fragmentShader = sh.fragmentShader.replace('#include <gradientmap_pars_fragment>', SOFT_LIGHT);
    },
  });
  return { mat, depth };
}

// One InstancedMesh per species (one draw call). aSwim = (phase, amplitude scale) per instance.
export function buildSpeciesMesh(sp, count) {
  const geo = buildSpeciesGeometry(sp);
  const swim = new THREE.InstancedBufferAttribute(new Float32Array(count * 2), 2);
  swim.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aSwim', swim);
  geo.setAttribute('aBend', bendAttr(count));   // turn bend per animal (swimbend.js); stays 0 for code that does not write it
  geo.setAttribute('aArch', bendAttr(count));   // pitch-rate arch per animal (swimpose.js); 0 unless written
  if (sp.family === 'seal') for (const n of ['aLand', 'aGait']) { const a = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4); a.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(n, a); }   // (sealrig.js)
  const { mat, depth } = buildMaterial(sp);
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  mesh.customDepthMaterial = depth;
  mesh.castShadow = sp.length >= 1;   // big animals only: keeps the shadow pass to a few draw calls
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;   // instances roam far from the geometry's own bounds
  mesh.name = 'sealife-' + sp.id;
  return mesh;
}

// Shader stand-ins for the loading card (prewarm.js). Every species mesh shares one program per swim mode (the pattern
// and the bend are uniforms), but the sea life is only built once play starts (sealife.js does not update behind the
// menus), so the first fish of each mode compiled its toon program and its swimming shadow program during play: the
// Set sail hitch (7 programs in the frame after Set sail on the 9 December trace), and again on the way to Palm Ring,
// diving and at Gullhaven. This group holds one tiny mesh per mode in each variant play draws: casting a shadow (the
// depth program), and with per-instance colours (reef-life.js tints its fish; encounters.js tints its herds and those
// of 1.5 m and over cast a shadow, a depth variant of its own). Sharks and the pelagic pools build at load already. It stays in the scene hidden, so it
// costs nothing per frame; prewarm.js draws hidden things once behind the card, which links all of them. It is never
// disposed, so the programs stay alive when sealife.js unbuilds a species and builds it again later.
//   scene.add(speciesShaderStandIns(ALL_SPECIES))   before prewarmGame()
export function speciesShaderStandIns(species) {
  const grp = new THREE.Group(); grp.name = 'warm-species-shaders'; grp.visible = false;
  const white = new THREE.Color(1, 1, 1);
  for (const mode of [...Object.keys(MODES), 'seal']) {
    const sp = species.find((s) => s.swim && (mode === 'seal' ? s.family === 'seal' : s.swim.mode === mode && s.family !== 'seal')); if (!sp) continue;
    for (const tinted of [false, true]) {
      const m = buildSpeciesMesh(sp, 1);
      m.name = `warm-${mode}${tinted ? '-tinted' : ''}`;
      m.castShadow = true;   // both depth programs (plain, tinted); a tinted mesh without a shadow links the same toon program
      if (tinted) m.setColorAt(0, white);
      m.setMatrixAt(0, new THREE.Matrix4().makeScale(0.001, 0.001, 0.001));
      grp.add(m);
    }
  }
  return grp;
}

// ---------------------------------------------------------------------------------------------
// 3. Rig resolver: species data (species/*.js) -> the runtime species object.
// Everything a batch agent writes is data: a body plan, fin set names, a palette or colours and a pattern list. Any
// low-level part (shape stations, fins, tail, eye, color, swim, beh) may also be given in full; it then wins over the plan.
// The runtime object keeps every field the game already reads (family, length, show, sizeVar, detail, zones, wk,
// protect, rod, lures, jumps, rodWeight, bill, body, tail, fins, eye, color, swim, speed, depth as a negative y band, beh)
// and adds the encyclopedia fields (latin, time, rarity, size, weightK, price, catch, school, behaviour, protected, facts).
// ---------------------------------------------------------------------------------------------
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const isObj = (v) => v != null && typeof v === 'object' && !Array.isArray(v);
const clone = (v) => Array.isArray(v) ? v.map(clone) : isObj(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clone(x)])) : v;
/** Deep merge for `like`: objects merge, everything else (arrays included) is replaced. */
export function mergeData(a, b) {
  const out = clone(a);
  for (const [k, v] of Object.entries(b)) out[k] = isObj(v) && isObj(out[k]) ? mergeData(out[k], v) : clone(v);
  return out;
}

// Weight factor per family (kg = weightK * length^3), the default when a species gives none.
export const WEIGHT_K = { bony: 13, shark: 6.5, cetacean: 14, turtle: 120, ray: 12, seal: 18, squid: 11,
  cephalopod: 9, crustacean: 9, mollusc: 14, echinoderm: 4, jelly: 1.5 };
export const FAMILIES = Object.keys(WEIGHT_K);
// Default spear message per family for protected species.
export const PROTECT_MSG = {
  cetacean: 'Leave the dolphins alone. They are not for spearing.', turtle: 'Sea turtles are protected. Let it swim on.',
  ray: 'Rays are protected. Let it glide.', seal: 'Seals are protected. Watch them play; do not spear them.',
  shark: 'This shark is protected. Admire it, do not spear it.', squid: 'Leave it be. Watch it from a safe distance.',
  bony: 'This fish is protected. Let it swim on.', cephalopod: 'Leave it be. Watch it change colour instead.',
  crustacean: 'This one is protected. Put it back where you found it.', mollusc: 'This shell is protected. Leave it on the seabed.',
  echinoderm: 'Leave it on the seabed. It is protected.', jelly: 'Do not touch it. Jellies sting.',
};
export const ZONE_KINDS = ['reef', 'kelp', 'open', 'deep', 'wreck', 'flats'];
export const TIMES = ['day', 'night', 'dusk', 'any'];
export const RARITIES = ['common', 'uncommon', 'rare', 'legendary'];
export const LURES = ['bait', 'spoon', 'popper', 'jig', 'plug'];
/** Every name species data may use in catch.lures: the five families above and any tackle.js bait or lure id. */
export const LURE_NAMES = [...new Set([...LURES, ...LURE_IDS])];
// Behaviour keys. sealife.js simulates the first five; the others are drawn by other modules (reef-life.js) and are
// never spawned or caught by sealife.
export const BEHAVIOURS = {
  school: 'A group swimming together (boids): sardines, snappers, jacks, tuna. Uses school.size.',
  reef: 'Stays near a home on the bottom (a coral head, a rock, a wreck): clownfish, groupers, morays.',
  patrol: 'A lone hunter cruising a wide loop and checking on the player: reef sharks.',
  cruise: 'A slow wanderer that glides along: turtles, rays, big fish, the whale shark.',
  pod: 'A social group that rides the bow wave and surfaces: dolphins, seals, whales.',
  'reef-life': 'Drawn by reef-life.js on the home reefs (looks only; not caught, not spawned by sealife).',
  // Reserved for modules being built in Phase 4 (until one lands, these species are in ALL_SPECIES, not in SPECIES):
  crawl: 'Walks over the seabed: crabs, lobsters, sea stars, hermit crabs, sea cucumbers.',
  sessile: 'Stays put on the seabed or a rock; picked up by hand: shells, urchins, clams.',
  drift: 'Drifts with the water and pulses: jellies, comb jellies.',
  hover: 'Hangs in one spot near cover, turning slowly: seahorses, cuttlefish, frogfish.',
  den: 'Lives in a hole or crevice and pokes out: octopus, morays, eels.',
  burrow: 'Lies buried in sand with only the eyes showing: buried rays, flounders, garden eels.',
};
// Catch methods: spear (thrown under water), rod (bait and lures), hand (E on the seabed: shells, urchins, sea
// cucumbers, crabs), trap (crab and lobster pots; reserved for a later module).
export const CATCH_METHODS = ['spear', 'rod', 'hand', 'trap'];
export const SEALIFE_BEHAVIOURS = ['school', 'reef', 'patrol', 'cruise', 'pod'];

// ---- body plans: shape stations, default fins, tail, eye, colour boundary, swim style, speed and weight -------------
// Shape stations: at = body fractions (0 nose .. 1 tail root), depth and width = ratios of total length; centre lifts
// (+) or drops (-) the body axis; belly = share of the depth below the axis; sq > 2 makes the cross-section boxier.
const P = (o) => o;
export const PLANS = {
  fusiform: P({ family: 'bony', note: 'Torpedo-shaped bony fish: snappers, bass, bonefish, jacks.',
    shape: { at: [0, 0.1, 0.3, 0.58, 0.82, 1], depth: [0.04, 0.17, 0.23, 0.2, 0.09, 0.05], width: [0.03, 0.09, 0.12, 0.1, 0.05, 0.03] },
    tail: 'forked', dorsal: 'spiny', pectoral: 'small', pelvic: 'small', anal: 'small', eye: { at: 0.1, r: 0.032, ang: 20 },
    line: [-0.3, 0.3, 0.12], swim: { mode: 'lateral', freq: 2.4, amp: 0.078, waves: 0.8, head: 0.04, start: 0.3, pow: 1.6, flap: [0.35, 0, 0, 0.7] }, pace: 1 }),
  tuna: P({ family: 'bony', note: 'Thick, fast ocean swimmers with a stiff body and a lunate tail: tuna, bonito, wahoo.',
    shape: { at: [0, 0.08, 0.3, 0.55, 0.8, 1], depth: [0.03, 0.17, 0.26, 0.24, 0.11, 0.04], width: [0.025, 0.13, 0.21, 0.2, 0.09, 0.05] },
    tail: 'lunate', dorsal: 'split', pectoral: 'long', pelvic: 'small', anal: 'falcate', finlets: true, eye: { at: 0.09, r: 0.024, ang: 14 },
    line: [-0.3, 0.22, 0.06], swim: { mode: 'lateral', freq: 3.0, amp: 0.085, waves: 0.55, head: 0, start: 0.55, pow: 2.4, flap: [0, 0, 0, 1] }, pace: 2 }),
  elongate: P({ family: 'bony', note: 'Long slim predators: barracuda, needlefish, wahoo.',
    shape: { at: [0, 0.08, 0.3, 0.6, 0.85, 1], depth: [0.025, 0.08, 0.11, 0.1, 0.06, 0.035], width: [0.02, 0.06, 0.08, 0.07, 0.04, 0.025] },
    tail: 'forked', dorsal: 'twin', pectoral: 'small', pelvic: 'small', anal: 'rear', eye: { at: 0.07, r: 0.022, ang: 18 },
    line: [-0.3, 0.35, 0.1], swim: { mode: 'lateral', freq: 1.8, amp: 0.08, waves: 0.75, head: 0.02, start: 0.35, pow: 1.8, flap: [0.2, 0, 0, 0.8] }, pace: 1.6 }),
  deep: P({ family: 'bony', note: 'Compressed, deep-bodied fish: permit, garibaldi, sheephead, snappers with a high back.',
    shape: { at: [0, 0.12, 0.35, 0.6, 0.85, 1], depth: [0.07, 0.3, 0.38, 0.33, 0.17, 0.1], width: [0.04, 0.1, 0.13, 0.11, 0.06, 0.035] },
    tail: 'emarginate', dorsal: 'spiny', pectoral: 'round', pelvic: 'small', anal: 'round', eye: { at: 0.12, r: 0.04, ang: 24 },
    line: [-0.4, 0.35, 0.15], swim: { mode: 'lateral', freq: 2.0, amp: 0.072, waves: 0.8, head: 0.05, start: 0.3, pow: 1.5, flap: [0.55, 0, 0, 1.2] }, pace: 0.8 }),
  disc: P({ family: 'bony', note: 'Round, very thin reef fish: butterflyfish, angelfish, tangs, the opah.',
    shape: { at: [0, 0.1, 0.3, 0.55, 0.82, 1], depth: [0.1, 0.42, 0.56, 0.5, 0.22, 0.1], width: [0.035, 0.08, 0.1, 0.085, 0.045, 0.03], centre: [-0.06, 0, 0.01, 0, 0, 0] },
    tail: 'emarginate', dorsal: 'arch', pectoral: 'round', pelvic: 'small', anal: 'arch', eye: { at: 0.15, r: 0.045, ang: 22 },
    line: [-0.5, 0.45, 0.2], swim: { mode: 'lateral', freq: 2.4, amp: 0.06, waves: 0.7, head: 0.05, start: 0.4, pow: 1.5, flap: [0.7, 0, 0, 1.6] }, pace: 0.7 }),
  eel: P({ family: 'bony', note: 'Long snake-like fish swimming in waves along the whole body: morays, oarfish.',
    shape: { at: [0, 0.05, 0.14, 0.5, 0.85, 1], depth: [0.035, 0.075, 0.085, 0.08, 0.06, 0.03], width: [0.03, 0.055, 0.06, 0.05, 0.035, 0.012] },
    tail: 'none', dorsal: 'ribbon', pectoral: 'none', pelvic: 'none', anal: 'ribbon', eye: { at: 0.05, r: 0.012, ang: 30 },
    line: [-0.4, 0.4, 0.2], swim: { mode: 'lateral', freq: 1.1, amp: 0.13, waves: 1.3, head: 0.25, start: 0, pow: 1, flap: [0, 0, 0, 1] }, pace: 0.5 }),
  puffer: P({ family: 'bony', note: 'Round slow fish that row with their pectoral fins: pufferfish, porcupinefish.',
    shape: { at: [0, 0.1, 0.3, 0.55, 0.8, 1], depth: [0.14, 0.42, 0.5, 0.44, 0.22, 0.12], width: [0.12, 0.38, 0.48, 0.4, 0.17, 0.08], belly: 0.55 },
    tail: 'rounded', dorsal: 'rear', pectoral: 'paddle', pelvic: 'none', anal: 'rear', eye: { at: 0.15, r: 0.065, ang: 32 },
    line: [-0.15, 0.3, 0.15], swim: { mode: 'lateral', freq: 2.2, amp: 0.03, waves: 0.6, head: 0, start: 0.6, pow: 1.5, flap: [0.9, 0, 0, 2.4] }, pace: 0.35 }),
  box: P({ family: 'bony', note: 'Boxy armoured fish: boxfish, cowfish, trunkfish.',
    shape: { at: [0, 0.12, 0.35, 0.6, 0.85, 1], depth: [0.22, 0.42, 0.46, 0.42, 0.22, 0.12], width: [0.18, 0.36, 0.4, 0.36, 0.17, 0.07], belly: 0.5, sq: 3.6 },
    tail: 'rounded', dorsal: 'rear', pectoral: 'paddle', pelvic: 'none', anal: 'rear', eye: { at: 0.16, r: 0.06, ang: 35 },
    line: [-0.3, 0.3, 0.15], swim: { mode: 'lateral', freq: 2.6, amp: 0.025, waves: 0.5, head: 0, start: 0.75, pow: 1.5, flap: [1.0, 0, 0, 2.6] }, pace: 0.3 }),
  billfish: P({ family: 'bony', note: 'Marlin, sailfish and swordfish: a spear-like bill, a tall dorsal and a sickle tail.',
    shape: { at: [0, 0.08, 0.28, 0.55, 0.8, 1], depth: [0.035, 0.12, 0.16, 0.14, 0.07, 0.035], width: [0.03, 0.09, 0.12, 0.1, 0.05, 0.03] },
    tail: 'lunate', dorsal: 'crest', pectoral: 'long', pelvic: 'small', anal: 'falcate', bill: true, eye: { at: 0.08, r: 0.024, ang: 12 },
    line: [-0.3, 0.25, 0.08], swim: { mode: 'lateral', freq: 1.5, amp: 0.08, waves: 0.55, head: 0, start: 0.55, pow: 2.2, flap: [0, 0, 0, 1] }, pace: 2 }),
  flatfish: P({ family: 'bony', note: 'Flounders and soles: a flat oval lying on one side, both eyes on top, a fin fringe all round.',
    shape: { at: [0, 0.08, 0.25, 0.5, 0.75, 0.9, 1], depth: [0.03, 0.05, 0.065, 0.065, 0.05, 0.03, 0.02], width: [0.12, 0.34, 0.5, 0.52, 0.4, 0.16, 0.07], belly: 0.4 },
    tail: 'flat', dorsal: 'fringe', pectoral: 'none', pelvic: 'none', anal: 'none', eye: { at: 0.14, r: 0.035, ang: 62 },
    line: [-0.6, -0.2, 0.08], swim: { mode: 'vertical', freq: 1.6, amp: 0.07, waves: 1.0, head: 0.08, start: 0.2, pow: 1.3, flap: [0, 0, 0, 1] }, pace: 0.5 }),
  seahorse: P({ family: 'bony', note: 'Upright little fish with a horse head and a curled tail; it swims by fanning its back fin.',
    shape: { at: [0, 0.07, 0.13, 0.2, 0.3, 0.45, 0.6, 0.8, 1], depth: [0.035, 0.045, 0.1, 0.13, 0.17, 0.17, 0.11, 0.06, 0.025],
      width: [0.03, 0.04, 0.08, 0.09, 0.12, 0.12, 0.08, 0.045, 0.02], centre: [0.0, 0.0, 0.01, 0.0, 0, 0, 0, 0, 0] },
    curve: [[0, 0], [0.14, 0], [0.24, 95], [0.5, 90], [0.66, 120], [0.8, 210], [0.92, 300], [1, 360]],
    tail: 'none', dorsal: 'fan', pectoral: 'none', pelvic: 'none', anal: 'none', eye: { at: 0.15, r: 0.035, ang: 30 },
    line: [-0.4, 0.4, 0.2], swim: { mode: 'lateral', freq: 1.2, amp: 0.02, waves: 0.4, head: 0, start: 0.7, pow: 1.5, flap: [0, 0, 0, 1] }, pace: 0.15 }),
  shark: P({ family: 'shark', note: 'Sharks: a pointed snout, a tall first dorsal and a long upper tail lobe.',
    shape: { at: [0, 0.07, 0.25, 0.45, 0.75, 1], depth: [0.03, 0.09, 0.16, 0.17, 0.09, 0.045], width: [0.05, 0.13, 0.17, 0.15, 0.07, 0.035], centre: [0.015, 0.01, 0, 0, 0, 0.005], belly: 0.45 },
    tail: 'heterocercal', dorsal: 'shark', pectoral: 'shark', pelvic: 'shark', anal: 'shark', eye: { at: 0.11, r: 0.016, ang: 18 },
    line: [-0.35, 0.1, 0.08], swim: { mode: 'lateral', freq: 0.8, amp: 0.09, waves: 0.85, head: 0.03, start: 0.18, pow: 1.4, flap: [0.06, 0, 0, 0.5] }, pace: 1.2 }),
  ray: P({ family: 'ray', note: 'Flat rays with wing-like fins and a whip tail: stingrays, eagle rays.',
    shape: { at: [0, 0.07, 0.18, 0.3, 0.4, 0.48, 0.56, 0.66, 1], depth: [0.03, 0.06, 0.08, 0.08, 0.065, 0.04, 0.02, 0.014, 0.006],
      width: [0.24, 0.62, 0.86, 0.86, 0.62, 0.28, 0.05, 0.02, 0.006], belly: 0.35 },
    tail: 'none', dorsal: 'none', pectoral: 'none', pelvic: 'none', anal: 'none', eye: { at: 0.13, r: 0.014, ang: 70 },
    line: [-0.3, -0.1, 0.05], swim: { mode: 'ray', freq: 0.55, amp: 0.1, waves: 1.0, head: 0, start: 0, pow: 1, flap: [0, 0, 0, 1] }, pace: 0.7 }),
  manta: P({ family: 'ray', note: 'Big open-water rays with long pointed wings and head fins: manta and devil rays.',
    shape: { at: [0, 0.08, 0.22, 0.36, 0.45, 0.56, 0.66, 0.74, 0.8, 1], depth: [0.05, 0.09, 0.12, 0.12, 0.1, 0.08, 0.05, 0.025, 0.016, 0.01],
      width: [0.42, 0.62, 1.2, 1.95, 2.0, 1.25, 0.42, 0.12, 0.03, 0.015], belly: 0.4 },
    tail: 'none', dorsal: 'none', pectoral: 'none', pelvic: 'none', anal: 'none', eye: { at: 0.06, r: 0.02, ang: 0 },
    fins: [{ t: 'pectoral', at: 0.0, root: 0.12, h: 0.12, sweep: -0.6, elev: -40, ang: 0, shape: 'round' }, { t: 'dorsal', at: 0.7, root: 0.05, h: 0.04, sweep: 0.8 }],
    line: [-0.3, -0.05, 0.05], swim: { mode: 'ray', freq: 0.42, amp: 0.3, waves: 0.35, head: 0, start: 0, pow: 1, flap: [0, 0, 0, 1] }, pace: 0.6 }),
  // Special animals: their current rigs, so new turtles, dolphins, whales, seals and squid can start from them.
  turtle: P({ family: 'turtle', note: 'Sea turtles: a shell, a small head and four flippers.',
    shape: { at: [0, 0.07, 0.15, 0.22, 0.32, 0.55, 0.8, 0.9, 1], depth: [0.08, 0.11, 0.08, 0.1, 0.22, 0.25, 0.16, 0.05, 0.02],
      width: [0.07, 0.12, 0.085, 0.3, 0.6, 0.64, 0.42, 0.07, 0.02], centre: [0.01, 0.01, 0.0, 0.01, 0.03, 0.03, 0.02, 0, 0], belly: 0.3, sq: 2.5 },
    tail: 'none', dorsal: 'none', pectoral: 'none', pelvic: 'none', anal: 'none', eye: { at: 0.07, r: 0.022, ang: 25 },
    fins: [{ t: 'pectoral', at: 0.27, root: 0.12, h: 0.48, sweep: 0.55, elev: -6, ang: 2, shape: 'falcate', flap: 1 },
      { t: 'pelvic', at: 0.8, root: 0.07, h: 0.13, sweep: 0.9, elev: -8, ang: -5, shape: 'round', flap: 2 }],
    line: [-0.15, 0.15, 0.08], swim: { mode: 'flipper', freq: 0.55, amp: 0, waves: 0, head: 0, start: 0, pow: 1, flap: [0.75, 0.25, 1.4, 1] }, pace: 0.6 }),
  dolphin: P({ family: 'cetacean', note: 'Dolphins and small whales: a beak, a curved dorsal and a level fluke.',
    shape: { at: [0, 0.05, 0.1, 0.17, 0.4, 0.62, 0.85, 1], depth: [0.02, 0.035, 0.09, 0.16, 0.19, 0.15, 0.075, 0.05],
      width: [0.02, 0.035, 0.08, 0.14, 0.17, 0.12, 0.045, 0.035], centre: [-0.03, -0.028, -0.012, 0.005, 0, 0, 0, 0] },
    tail: { kind: 'fluke', len: 0.12, span: 0.28 }, dorsal: 'none', pectoral: 'none', pelvic: 'none', anal: 'none', eye: { at: 0.14, r: 0.011, ang: 5 },
    fins: [{ t: 'dorsal', at: 0.45, root: 0.13, h: 0.1, sweep: 0.9, shape: 'falcate' },
      { t: 'pectoral', at: 0.22, root: 0.05, h: 0.12, sweep: 0.9, elev: -32, ang: -35, shape: 'falcate', flap: 1 }],
    line: [-0.4, 0.2, 0.14], swim: { mode: 'vertical', freq: 1.6, amp: 0.085, waves: 0.45, head: 0, start: 0.36, pow: 2.0, flap: [0, 0, 0, 1] }, pace: 2 }),
  whale: P({ family: 'cetacean', note: 'Great whales: a long heavy body, long flippers and a wide fluke.',
    shape: { at: [0, 0.05, 0.12, 0.25, 0.45, 0.65, 0.85, 1], depth: [0.04, 0.1, 0.15, 0.19, 0.19, 0.14, 0.06, 0.035],
      width: [0.05, 0.12, 0.16, 0.18, 0.17, 0.11, 0.045, 0.03], centre: [-0.012, 0, 0, 0, 0, 0, 0, 0], belly: 0.55 },
    tail: { kind: 'fluke', len: 0.1, span: 0.3 }, dorsal: 'none', pectoral: 'none', pelvic: 'none', anal: 'none', eye: { at: 0.1, r: 0.006, ang: -10 },
    fins: [{ t: 'pectoral', at: 0.27, root: 0.06, h: 0.31, sweep: 0.5, elev: -25, ang: -30, shape: 'falcate', flap: 1 }, { t: 'dorsal', at: 0.63, root: 0.07, h: 0.03, sweep: 0.9 }],
    line: [-0.5, 0.0, 0.12], swim: { mode: 'vertical', freq: 0.22, amp: 0.07, waves: 0.5, head: 0, start: 0.4, pow: 2.0, flap: [0.12, 0, 0, 0.5] }, pace: 0.8 }),
  seal: P({ family: 'seal', note: 'Seals and sea lions: a round head, a plump body and hind flippers.',
    shape: { at: [0, 0.02, 0.045, 0.07, 0.1, 0.14, 0.19, 0.26, 0.34, 0.45, 0.56, 0.68, 0.8, 0.9, 0.96, 1], depth: [0.042, 0.066, 0.083, 0.106, 0.124, 0.131, 0.128, 0.146, 0.182, 0.214, 0.22, 0.194, 0.138, 0.084, 0.06, 0.048], width: [0.046, 0.076, 0.09, 0.106, 0.121, 0.129, 0.127, 0.15, 0.188, 0.225, 0.233, 0.203, 0.14, 0.081, 0.054, 0.042], centre: [-0.017, -0.013, -0.007, 0.001, 0.005, 0.005, 0.001, -0.003, -0.006, -0.008, -0.008, -0.005, -0.001, 0.002, 0.003, 0.003], belly: 0.5 },
    tail: { kind: 'forked', len: 0.13, span: 0.1 }, dorsal: 'none', pectoral: 'none', pelvic: 'none', anal: 'none', eye: { at: 0.09, r: 0.0152, ang: 27 },
    fins: [{ t: 'pectoral', at: 0.36, root: 0.06, h: 0.13, sweep: 0.5, elev: -45, ang: -40, shape: 'round', flap: 1 }],   // (the drawn flippers are sealrig.js's)
    line: [-0.45, 0.15, 0.14], swim: { mode: 'lateral', freq: 1.1, amp: 0.1, waves: 0.6, head: 0.02, start: 0.45, pow: 2.0, flap: [0.25, 0, 0, 0.5] }, pace: 1.6 }),
  squid: P({ family: 'squid', note: 'Squid: a long mantle with a fin at the tip, big eyes and trailing arms.',
    shape: { at: [0, 0.08, 0.3, 0.6, 0.7, 0.76, 0.86, 1], depth: [0.02, 0.09, 0.15, 0.14, 0.09, 0.11, 0.1, 0.07],
      width: [0.02, 0.09, 0.15, 0.14, 0.09, 0.12, 0.11, 0.08] },
    tail: 'none', dorsal: 'none', pectoral: 'none', pelvic: 'none', anal: 'none', eye: { at: 0.8, r: 0.045, ang: 10 },
    fins: [{ t: 'pectoral', at: 0.04, root: 0.2, h: 0.12, sweep: 0.3, elev: 0, ang: 0, shape: 'round', flap: 1 },
      { t: 'arms', at: 0.97, n: 8, len: 0.85, w: 0.028, spread: 0.6 }, { t: 'arms', at: 0.97, n: 2, len: 2.0, w: 0.013, spread: 0.25, club: 0.05, rot: 0.4 }],
    line: [-0.4, 0.3, 0.15], swim: { mode: 'lateral', freq: 0.45, amp: 0.07, waves: 0.7, head: 0, start: 0.92, pow: 1.2, flap: [0.45, 0, 0, 1] }, pace: 0.6 }),
  // ---- invertebrates. Their parts (legs, claws, antennae, spines, star arms, arms) are listed in `fins`; change one
  // with body.parts, e.g. parts: { legs: { len: 0.6 }, claws: false }.
  crab: P({ family: 'crustacean', note: 'Crabs: a wide flat shell, two claws and four pairs of walking legs.',
    shape: { at: [0, 0.15, 0.4, 0.7, 1], depth: [0.08, 0.2, 0.24, 0.2, 0.06], width: [0.5, 0.9, 1.0, 0.8, 0.3], belly: 0.35, sq: 2.2 },
    tail: 'none', eye: { at: 0.04, r: 0.035, ang: 62 },
    fins: [{ t: 'claws', at: 0.12, len: 0.4, size: 0.24, w: 0.06, spread: 0.65 }, { t: 'legs', from: 0.3, to: 0.82, n: 4, len: 0.62, w: 0.055, drop: 0.1, fan: 0.5, flap: 1 }],
    line: [-0.5, -0.2, 0.08], swim: { mode: 'still', freq: 3, amp: 0, waves: 0, head: 0, start: 0, pow: 1, flap: [0.18, 0.18, 3.14, 1] }, pace: 0.4 }),
  lobster: P({ family: 'crustacean', note: 'Lobsters and crayfish: a long armoured body, a tail fan, long antennae and legs.',
    shape: { at: [0, 0.1, 0.3, 0.5, 0.7, 0.88, 1], depth: [0.08, 0.18, 0.2, 0.16, 0.13, 0.1, 0.06], width: [0.07, 0.17, 0.2, 0.16, 0.14, 0.12, 0.08], belly: 0.4, sq: 2.3 },
    tail: { kind: 'rounded', len: 0.12, span: 0.24, flat: true }, eye: { at: 0.05, r: 0.022, ang: 45 },
    fins: [{ t: 'antennae', len: 1.1, w: 0.012, sweep: 2.4 }, { t: 'legs', from: 0.22, to: 0.45, n: 4, len: 0.34, w: 0.022, drop: 0.08, fan: 0.4, flap: 1 }],
    line: [-0.5, 0.0, 0.1], swim: { mode: 'still', freq: 3, amp: 0, waves: 0, head: 0, start: 0, pow: 1, flap: [0.15, 0.15, 3.14, 1] }, pace: 0.4 }),
  shrimp: P({ family: 'crustacean', note: 'Shrimp and prawns: a small curved see-through body, long antennae and thin legs.',
    shape: { at: [0, 0.1, 0.3, 0.55, 0.8, 1], depth: [0.05, 0.15, 0.17, 0.14, 0.09, 0.05], width: [0.04, 0.1, 0.12, 0.1, 0.07, 0.04], belly: 0.45 },
    curve: [[0, -5], [0.4, 5], [0.75, 35], [1, 60]],
    tail: { kind: 'forked', len: 0.12, span: 0.2, flat: true }, eye: { at: 0.06, r: 0.04, ang: 40 },
    fins: [{ t: 'antennae', len: 1.3, w: 0.008, sweep: 2.0 }, { t: 'legs', from: 0.22, to: 0.5, n: 5, len: 0.22, w: 0.01, drop: 0.06, fan: 0.3, flap: 1 }],
    line: [-0.5, 0.2, 0.2], swim: { mode: 'still', freq: 6, amp: 0, waves: 0, head: 0, start: 0, pow: 1, flap: [0.25, 0.25, 3.14, 1] }, pace: 0.5 }),
  hermit: P({ family: 'crustacean', note: 'Hermit crabs: a borrowed spiral shell with claws and legs poking out of the front.',
    shape: { at: [0, 0.15, 0.4, 0.7, 0.9, 1], depth: [0.3, 0.48, 0.5, 0.34, 0.14, 0.03], width: [0.34, 0.48, 0.48, 0.3, 0.12, 0.02], belly: 0.35, sq: 1.8 },
    curve: [[0, 0], [0.5, -5], [1, -30]], tail: 'none', eye: { at: 0.0, r: 0.04, ang: 30 },
    fins: [{ t: 'claws', at: 0.03, len: 0.25, size: 0.13, w: 0.04, spread: 0.35 }, { t: 'legs', from: 0.05, to: 0.2, n: 2, len: 0.45, w: 0.035, drop: 0.12, fan: 0.6, flap: 1 }],
    line: [-0.4, 0.2, 0.12], swim: { mode: 'still', freq: 3, amp: 0, waves: 0, head: 0, start: 0, pow: 1, flap: [0.15, 0.15, 3.14, 1] }, pace: 0.3 }),
  conch: P({ family: 'mollusc', note: 'Sea snails with a big spiral shell: conchs, tritons, whelks.',
    shape: { at: [0, 0.15, 0.4, 0.7, 0.9, 1], depth: [0.2, 0.42, 0.46, 0.32, 0.14, 0.03], width: [0.3, 0.5, 0.52, 0.3, 0.12, 0.02], belly: 0.3, sq: 1.7 },
    curve: [[0, 0], [0.5, -4], [1, -28]], tail: 'none', eye: null, fins: [],
    line: [-0.3, 0.1, 0.15], swim: { mode: 'still', freq: 1, amp: 0, waves: 0, head: 0, start: 0, pow: 1, flap: [0, 0, 0, 1] }, pace: 0.05 }),
  shell: P({ family: 'mollusc', note: 'Small rounded shells: cowries, clams, cockles, scallops (use deep and wide to shape them).',
    shape: { at: [0, 0.2, 0.5, 0.8, 1], depth: [0.15, 0.38, 0.45, 0.36, 0.12], width: [0.3, 0.52, 0.6, 0.5, 0.2], belly: 0.15 },
    tail: 'none', eye: null, fins: [],
    line: [-0.6, -0.1, 0.1], swim: { mode: 'still', freq: 1, amp: 0, waves: 0, head: 0, start: 0, pow: 1, flap: [0, 0, 0, 1] }, pace: 0.02 }),
  urchin: P({ family: 'echinoderm', note: 'Sea urchins: a round test covered in spines.',
    shape: { at: [0, 0.1, 0.3, 0.5, 0.7, 0.9, 1], depth: [0.05, 0.5, 0.78, 0.84, 0.78, 0.5, 0.05], width: [0.05, 0.56, 0.86, 0.92, 0.86, 0.56, 0.05], belly: 0.4 },
    tail: 'none', eye: null, fins: [{ t: 'spines', n: 70, len: 0.65, w: 0.025, from: 0.05, to: 0.95 }],
    line: [-0.6, -0.2, 0.2], swim: { mode: 'still', freq: 1, amp: 0, waves: 0, head: 0, start: 0, pow: 1, flap: [0, 0, 0, 1] }, pace: 0.03 }),
  star: P({ family: 'echinoderm', note: 'Sea stars: a small central disc and (usually) five arms lying flat on the seabed. Length is the full span.',
    shape: { at: [0, 0.2, 0.5, 0.8, 1], depth: [0.03, 0.08, 0.1, 0.08, 0.03], width: [0.12, 0.26, 0.3, 0.26, 0.12], belly: 0.2, axis: 0.3 },
    tail: 'none', eye: null, fins: [{ t: 'star', at: 0.5, n: 5, len: 0.5, w: 0.15, h: 0.07 }],
    line: [-0.5, -0.3, 0.1], swim: { mode: 'still', freq: 1, amp: 0, waves: 0, head: 0, start: 0, pow: 1, flap: [0, 0, 0, 1] }, pace: 0.03 }),
  cucumber: P({ family: 'echinoderm', note: 'Sea cucumbers: a soft fat sausage lying on the sand.',
    shape: { at: [0, 0.08, 0.3, 0.6, 0.9, 1], depth: [0.07, 0.15, 0.19, 0.19, 0.14, 0.06], width: [0.08, 0.17, 0.22, 0.22, 0.16, 0.07], belly: 0.3, sq: 2.3 },
    tail: 'none', eye: null, fins: [],
    line: [-0.5, -0.1, 0.12], swim: { mode: 'lateral', freq: 0.3, amp: 0.03, waves: 0.5, head: 0.5, start: 0, pow: 1, flap: [0, 0, 0, 1] }, pace: 0.03 }),
  jelly: P({ family: 'jelly', note: 'Jellyfish: a pulsing bell with tentacles trailing below. Length is the bell width.',
    shape: { at: [0, 0.15, 0.4, 0.7, 0.85, 1], depth: [0.3, 0.75, 0.95, 1.0, 0.92, 0.8], width: [0.3, 0.75, 0.95, 1.0, 0.92, 0.8] },
    curve: [[0, 90], [1, 90]], tail: 'none', eye: null,
    fins: [{ t: 'arms', at: 0.97, n: 4, len: 1.1, w: 0.06, spread: 0.05 }, { t: 'arms', at: 0.99, n: 12, len: 1.8, w: 0.008, spread: 0.12 }],
    line: [-0.2, 0.3, 0.2], swim: { mode: 'pulse', freq: 1.0, amp: 0.12, waves: 0.15, head: 0, start: 0.55, pow: 1, flap: [0, 0, 0, 1] }, pace: 0.15 }),
  octopus: P({ family: 'cephalopod', note: 'Octopus: a soft round mantle, big eyes and eight arms.',
    shape: { at: [0, 0.1, 0.3, 0.5, 0.62, 0.7, 0.78], depth: [0.05, 0.3, 0.38, 0.32, 0.2, 0.22, 0.2], width: [0.05, 0.3, 0.36, 0.3, 0.18, 0.24, 0.24], belly: 0.5 },
    tail: 'none', eye: { at: 0.66, r: 0.05, ang: 35 },
    fins: [{ t: 'arms', at: 0.78, n: 8, len: 0.75, w: 0.05, spread: 0.55 }],
    line: [-0.4, 0.3, 0.2], swim: { mode: 'lateral', freq: 0.6, amp: 0.05, waves: 0.8, head: 0, start: 0.75, pow: 1.2, flap: [0, 0, 0, 1] }, pace: 0.4 }),
  cuttlefish: P({ family: 'cephalopod', note: 'Cuttlefish: a broad mantle edged with a rippling fin, big eyes and short arms.',
    shape: { at: [0, 0.1, 0.35, 0.65, 0.78, 0.86, 1], depth: [0.03, 0.14, 0.2, 0.18, 0.12, 0.13, 0.1], width: [0.04, 0.18, 0.26, 0.24, 0.14, 0.15, 0.12], belly: 0.45 },
    tail: 'none', eye: { at: 0.82, r: 0.045, ang: 25 },
    fins: [{ t: 'dorsal', at: 0.05, root: 0.72, h: 0.06, sweep: 0.1, shape: 'round', elev: 0, ang: 0, flap: 1 },
      { t: 'dorsal', at: 0.05, root: 0.72, h: 0.06, sweep: 0.1, shape: 'round', elev: 180, ang: 180, flap: 2 },
      { t: 'arms', at: 0.97, n: 8, len: 0.35, w: 0.03, spread: 0.3 }],
    line: [-0.4, 0.3, 0.15], swim: { mode: 'lateral', freq: 1.4, amp: 0.02, waves: 0.5, head: 0, start: 0.9, pow: 1, flap: [0.35, 0.35, 1.6, 2.5] }, pace: 0.5 }),
};

// ---- fin sets: named fins, placed on any body plan (positions are body fractions, sizes ratios of length) -----------
// A slot set to 'none' has no fin. `flap: 1` fins row with the stroke (front pair), `flap: 2` rear pair.
export const FIN_SETS = {
  dorsal: {
    none: [],
    single: [{ t: 'dorsal', at: 0.38, root: 0.16, h: 0.1, sweep: 0.5, shape: 'tri' }],
    spiny: [{ t: 'dorsal', at: 0.24, root: 0.3, h: 0.12, sweep: 0.45, shape: 'tri' }, { t: 'dorsal', at: 0.55, root: 0.2, h: 0.1, sweep: 0.5, shape: 'round' }],
    long: [{ t: 'dorsal', at: 0.25, root: 0.5, h: 0.1, sweep: 0.4, shape: 'round' }],
    low: [{ t: 'dorsal', at: 0.3, root: 0.46, h: 0.07, sweep: 0.4, shape: 'round' }],
    arch: [{ t: 'dorsal', at: 0.3, root: 0.5, h: 0.12, sweep: 0.5, shape: 'round' }],
    split: [{ t: 'dorsal', at: 0.3, root: 0.14, h: 0.08, sweep: 0.6 }, { t: 'dorsal', at: 0.53, root: 0.06, h: 0.11, sweep: 0.8, shape: 'falcate' }],
    twin: [{ t: 'dorsal', at: 0.32, root: 0.1, h: 0.08, sweep: 0.6 }, { t: 'dorsal', at: 0.68, root: 0.08, h: 0.07, sweep: 0.6, shape: 'falcate' }],
    crest: [{ t: 'dorsal', at: 0.12, root: 0.48, h: 0.15, sweep: 0.25, shape: 'falcate' }],
    sail: [{ t: 'dorsal', at: 0.1, root: 0.56, h: 0.24, sweep: 0.15, shape: 'round' }],
    banner: [{ t: 'dorsal', at: 0.32, root: 0.2, h: 0.55, sweep: 1.5, shape: 'falcate' }],
    spines: [0, 1, 2, 3, 4, 5].map((i) => ({ t: 'dorsal', at: 0.2 + i * 0.07, root: 0.04, h: 0.3 - i * 0.025, sweep: 0.55, shape: 'tri' }))
      .concat([{ t: 'dorsal', at: 0.62, root: 0.16, h: 0.12, sweep: 0.5, shape: 'round' }]),
    ribbon: [{ t: 'dorsal', at: 0.12, root: 0.86, h: 0.03, sweep: 0.15, shape: 'round' }],
    fan: [{ t: 'dorsal', at: 0.5, root: 0.12, h: 0.07, sweep: 0.3, shape: 'round', flap: 1, elev: 180, ang: 180 }],
    fringe: [{ t: 'dorsal', at: 0.08, root: 0.84, h: 0.045, sweep: 0.2, shape: 'round', elev: 0, ang: 0 },
      { t: 'dorsal', at: 0.18, root: 0.74, h: 0.045, sweep: 0.2, shape: 'round', elev: 180, ang: 180 }],
    shark: [{ t: 'dorsal', at: 0.38, root: 0.13, h: 0.12, sweep: 0.7, shape: 'falcate' }, { t: 'dorsal', at: 0.78, root: 0.04, h: 0.03, sweep: 0.8 }],
    rear: [{ t: 'dorsal', at: 0.7, root: 0.1, h: 0.1, sweep: 0.4, shape: 'round' }],
  },
  pectoral: {
    none: [],
    small: [{ t: 'pectoral', at: 0.26, root: 0.035, h: 0.11, sweep: 0.9, elev: -20, flap: 1 }],
    round: [{ t: 'pectoral', at: 0.3, root: 0.05, h: 0.15, sweep: 0.6, elev: -15, shape: 'round', flap: 1 }],
    long: [{ t: 'pectoral', at: 0.24, root: 0.04, h: 0.16, sweep: 1.3, elev: -18, shape: 'falcate', flap: 1 }],
    paddle: [{ t: 'pectoral', at: 0.3, root: 0.055, h: 0.13, sweep: 0.4, elev: 0, shape: 'round', flap: 1 }],
    wing: [{ t: 'pectoral', at: 0.25, root: 0.08, h: 0.5, sweep: 0.55, elev: -4, ang: 5, shape: 'round' }],
    fan: [{ t: 'pectoral', at: 0.3, root: 0.1, h: 0.38, sweep: 0.75, elev: -30, ang: -10, shape: 'round', flap: 1 }],
    shark: [{ t: 'pectoral', at: 0.28, root: 0.07, h: 0.2, sweep: 1.1, elev: -14, shape: 'falcate', flap: 1 }],
  },
  pelvic: {
    none: [],
    small: [{ t: 'pelvic', at: 0.34, root: 0.035, h: 0.08, sweep: 0.6 }],
    long: [{ t: 'pelvic', at: 0.3, root: 0.03, h: 0.2, sweep: 0.5, shape: 'falcate' }],
    shark: [{ t: 'pelvic', at: 0.6, root: 0.05, h: 0.06, sweep: 0.8, elev: -30 }],
  },
  anal: {
    none: [],
    small: [{ t: 'anal', at: 0.72, root: 0.09, h: 0.07, sweep: 0.5 }],
    round: [{ t: 'anal', at: 0.68, root: 0.16, h: 0.1, sweep: 0.4, shape: 'round' }],
    long: [{ t: 'anal', at: 0.5, root: 0.4, h: 0.07, sweep: 0.3, shape: 'round' }],
    arch: [{ t: 'anal', at: 0.55, root: 0.3, h: 0.11, sweep: 0.5, shape: 'round' }],
    falcate: [{ t: 'anal', at: 0.6, root: 0.07, h: 0.08, sweep: 0.8, shape: 'falcate' }],
    mirror: [{ t: 'anal', at: 0.5, root: 0.28, h: 0.14, sweep: 0.5, shape: 'falcate' }],
    rear: [{ t: 'anal', at: 0.72, root: 0.08, h: 0.08, sweep: 0.4, shape: 'round' }],
    ribbon: [{ t: 'anal', at: 0.5, root: 0.48, h: 0.025, sweep: 0.15, shape: 'round' }],
    shark: [{ t: 'anal', at: 0.8, root: 0.04, h: 0.03, sweep: 0.8 }],
  },
};
// Tails: a kind from the generator plus a length and span (ratios of total length). 'flat' lies level (flatfish).
export const TAIL_SETS = {
  none: { kind: 'none' },
  forked: { kind: 'forked', len: 0.19, span: 0.3 },
  deepfork: { kind: 'forked', len: 0.22, span: 0.42 },
  lunate: { kind: 'lunate', len: 0.15, span: 0.38 },
  emarginate: { kind: 'emarginate', len: 0.18, span: 0.3 },
  rounded: { kind: 'rounded', len: 0.18, span: 0.3 },
  heterocercal: { kind: 'heterocercal', len: 0.24, span: 0.32, lower: 0.55 },
  fluke: { kind: 'fluke', len: 0.12, span: 0.28 },
  flat: { kind: 'rounded', len: 0.14, span: 0.28, flat: true },
};
export const EYE_SIZES = { tiny: 0.4, small: 0.7, normal: 1, big: 1.35, huge: 1.7 };

// ---- palettes: dorsal (back), flank (sides), belly, fin colours; pick one and override any colour --------------------
export const PALETTES = {
  silver: { dorsal: '#4f6f86', flank: '#c4d2dc', belly: '#f2f6f8', fin: '#9fb3c2' },
  blue: { dorsal: '#1c4a8c', flank: '#5f8fc8', belly: '#e6eef6', fin: '#2d5a9a' },
  navy: { dorsal: '#132a63', flank: '#7a98c4', belly: '#eef2f6', fin: '#2b3d68' },
  green: { dorsal: '#3f6a3a', flank: '#7ea05a', belly: '#e2e8c4', fin: '#5d7c44' },
  olive: { dorsal: '#4a4a2c', flank: '#76703f', belly: '#e6dfbf', fin: '#5e5a36' },
  sand: { dorsal: '#8a7a58', flank: '#b8a77a', belly: '#f4eedc', fin: '#a8976a' },
  brown: { dorsal: '#544c32', flank: '#7e7550', belly: '#c6bd98', fin: '#4a4430' },
  red: { dorsal: '#cf2f45', flank: '#ef6c76', belly: '#ffd2c9', fin: '#e8475a' },
  orange: { dorsal: '#ff6a12', flank: '#ff7d1f', belly: '#ffa24c', fin: '#ff7a1c' },
  yellow: { dorsal: '#f0c020', flank: '#f6d43a', belly: '#fbe58c', fin: '#f2d25a' },
  royal: { dorsal: '#1a3fbf', flank: '#2f62e0', belly: '#6f9cf2', fin: '#1a2c80' },
  purple: { dorsal: '#4a2a7a', flank: '#7a4ab0', belly: '#d8c4ee', fin: '#5a3a8a' },
  pink: { dorsal: '#c0607a', flank: '#e898a8', belly: '#fbe2e6', fin: '#d07088' },
  black: { dorsal: '#16161c', flank: '#2a2a32', belly: '#6a6a72', fin: '#16161c' },
  white: { dorsal: '#d8dde2', flank: '#eef1f3', belly: '#ffffff', fin: '#c8d0d6' },
  grey: { dorsal: '#6c7176', flank: '#9aa0a2', belly: '#e8e6e0', fin: '#5f6368' },
  shark: { dorsal: '#6e7a80', flank: '#98a2a4', belly: '#f2f0ea', fin: '#737e84' },
  deepsea: { dorsal: '#2a1e3a', flank: '#4a3a5e', belly: '#8a7a9a', fin: '#5a2a3a' },
};

// ---- patterns: each type fills one shader slot; two patterns may not share a slot ----------------------------------
// Heights h run from -1 (belly midline) through 0 (side) to 1 (back midline); positions along the body are fractions.
export const PATTERNS = {
  stripes: { slot: 'stripes', note: 'Lines along the body: { at: [h, ...] (up to 4), width, colour, to }' },
  bars: { slot: 'bars', note: 'Vertical bars: { n, from, to, width (0..1 of the spacing), top, bottom, colour }' },
  saddle: { slot: 'bars', note: 'Dark saddles over the back: bars that stop on the upper flank. { n, from, to, width, bottom, colour }' },
  spots: { slot: 'spots', note: 'Dots: { size (cell, ratio of length), fill (0..1), from, to, top, bottom, jitter, colour }' },
  mottle: { slot: 'spots', note: 'An old whale\'s hide, over the fins too: { size (clouds, ratio of length), fill (0..1), jitter (how many scars, 0..1), colour }' },
  scutes: { slot: 'spots', note: 'Shell plates (turtles): { size, line, from, to, top, bottom, colour }' },
  bands: { slot: 'bands', note: 'Rings right round the body (clownfish): { at: [s, ...] (up to 4), width, colour, edge, edgeColour, curve }' },
  mask: { slot: 'patch', note: 'A dark bar through the eye: { colour, width, height }' },
  patch: { slot: 'patch', note: 'One oval patch on both flanks: { at, around (ratio of length from the back midline), size: [along, around], colour }' },
  eyespot: { slot: 'eyespot', note: 'A false eye: a dark spot in a pale ring on both flanks: { at, height, size, ring, colour, ringColour }' },
  gradient: { slot: 'grad', note: 'The body colour fades into another colour along the body: { from, to, colour, strength }' },
  tips: { slot: 'tip', note: 'Fin tips in another colour: { colour, from (0..1 of the fin height) }' },
  skin: { slot: 'skin', note: 'Head and tail in another colour (turtles): { colour, head, tail }' },
};

// Arc length from the back midline to polar angle th on the cross-section at body fraction b (metres).
function arcTo(F, b, th) {
  const S = F.sec(b); let len = 0, prev = F.ring(S, Math.PI / 2);
  for (let i = 1; i <= 24; i++) { const p = F.ring(S, Math.PI / 2 + (th - Math.PI / 2) * i / 24); len += Math.hypot(p[0] - prev[0], p[1] - prev[1]); prev = p; }
  return len;
}
const firstDef = (...v) => v.find((x) => x !== undefined);

/** Body description -> { body (stations), tail, fins, eye, bill, color, swim, family, pace }. Throws with a plain message. */
export function resolveBody(B, length, who = 'species') {
  const plan = PLANS[B.plan];
  if (!plan) throw new Error(`${who}: unknown body plan "${B.plan}". Plans: ${Object.keys(PLANS).join(', ')}.`);
  // Shape stations
  const sh = clone(B.shape ?? plan.shape);
  const deep = B.deep ?? 1, wide = B.wide ?? 1;
  if (deep !== 1) sh.depth = sh.depth.map((d) => d * deep);
  if (wide !== 1) sh.width = sh.width.map((w) => w * wide);
  if (B.curve !== undefined) sh.curve = B.curve; else if (plan.curve && !B.shape) sh.curve = clone(plan.curve);
  // Tail
  let tail = B.tail ?? plan.tail;
  if (typeof tail === 'string') { if (!TAIL_SETS[tail]) throw new Error(`${who}: unknown tail "${tail}". Tails: ${Object.keys(TAIL_SETS).join(', ')}.`); tail = clone(TAIL_SETS[tail]); }
  else tail = clone(tail);
  if (B.tailColour && tail.kind !== 'none') tail.col = B.tailColour;
  // Fins: an explicit list wins; otherwise one set per slot (+ finlets) and any extra fins
  let fins;
  if (Array.isArray(B.fins)) fins = clone(B.fins);
  else {
    fins = plan.fins ? clone(plan.fins) : [];
    for (const slot of ['dorsal', 'pectoral', 'pelvic', 'anal']) {
      const name = B[slot] ?? plan[slot] ?? 'none';
      const set = FIN_SETS[slot][name];
      if (!set) throw new Error(`${who}: unknown ${slot} fin "${name}". Choices: ${Object.keys(FIN_SETS[slot]).join(', ')}.`);
      if (plan.fins && B[slot] === undefined) continue;   // special plans carry their own fins
      fins.push(...clone(set));
    }
    if ((B.finlets ?? plan.finlets) && !plan.fins) fins.push({ t: 'finlets', from: 0.66, to: 0.92, n: 8, h: 0.03, col: B.finletColour });
    if (Array.isArray(B.addFins)) fins.push(...clone(B.addFins));
    for (const [t, o] of Object.entries(B.parts ?? {})) {
      if (o === false) fins = fins.filter((f) => f.t !== t);
      else if (!fins.some((f) => f.t === t)) throw new Error(`${who}: parts.${t} changes a part this body does not have.`);
      else for (const f of fins) if (f.t === t) Object.assign(f, clone(o));
    }
    const fc = B.finColours ?? {};
    for (const f of fins) if (fc[f.t] && f.col === undefined) f.col = fc[f.t];
    for (const f of fins) if (f.col === undefined) delete f.col;
  }
  // Eye
  let eye = isObj(B.eye) && B.eye.r != null && B.eye.at != null ? clone(B.eye) : plan.eye ? { ...plan.eye } : null;
  if (B.eye === 'none' || (eye === null && !isObj(B.eye))) eye = null;
  else if (eye === null) throw new Error(`${who}: this body plan has no eyes; give a full eye { at, r, ang } to add one.`);
  else {
  if (typeof B.eye === 'string') { if (!EYE_SIZES[B.eye]) throw new Error(`${who}: unknown eye size "${B.eye}". Sizes: ${Object.keys(EYE_SIZES).join(', ')}.`); eye.r *= EYE_SIZES[B.eye]; }
  else if (isObj(B.eye) && !(B.eye.r != null && B.eye.at != null)) { const e = B.eye; if (e.size) eye.r *= EYE_SIZES[e.size] ?? e.size; Object.assign(eye, e); delete eye.size; }
  if (B.eyeColour) eye.col = B.eyeColour;
  if (!eye.col) eye.col = '#e8e4d0';
  }
  // Bill
  let bill = B.bill ?? plan.bill;
  if (bill === true) bill = { len: 0.22, r: 0.012 };
  bill = bill ? clone(bill) : undefined;
  // Colours and patterns
  let color;
  if (isObj(B.color)) color = clone(B.color);
  else {
    const pal = B.palette ? PALETTES[B.palette] : null;
    if (B.palette && !pal) throw new Error(`${who}: unknown palette "${B.palette}". Palettes: ${Object.keys(PALETTES).join(', ')}.`);
    const c = { ...(pal ?? PALETTES.silver), ...(B.colors ?? {}) };
    color = { dorsal: c.dorsal, flank: c.flank, belly: c.belly, line: clone(B.line ?? plan.line), fin: c.fin };
    if (c.tail) color.tail = c.tail;
    if (bill && !bill.col) bill.col = c.dorsal;
    const used = {};
    const F = bodyFrame({ length, body: sh, tail });
    for (const p of B.pattern ?? []) {
      const def = PATTERNS[p.type];
      if (!def) throw new Error(`${who}: unknown pattern "${p.type}". Patterns: ${Object.keys(PATTERNS).join(', ')}.`);
      if (used[def.slot]) throw new Error(`${who}: patterns "${used[def.slot]}" and "${p.type}" both need the ${def.slot} slot; keep one.`);
      used[def.slot] = p.type;
      const col = p.colour ?? '#16161c';
      switch (p.type) {
        case 'stripes': color.stripes = { h: clone(p.at ?? [0.1]), w: p.width ?? 0.05, until: p.to ?? 0.92, col }; break;
        case 'bars': color.bars = { s: [p.from ?? 0.2, p.to ?? 0.85], n: p.n ?? 5, w: p.width ?? 0.35, h: [p.bottom ?? -0.5, p.top ?? 1.2], col }; break;
        case 'saddle': color.bars = { s: [p.from ?? 0.2, p.to ?? 0.85], n: p.n ?? 4, w: p.width ?? 0.4, h: [p.bottom ?? 0.3, p.top ?? 1.2], col }; break;
        case 'spots': color.spots = { cell: p.size ?? 0.05, r: p.fill ?? 0.4, h: [p.bottom ?? -1.1, p.top ?? 1.1], s: [p.from ?? 0.05, p.to ?? 0.95], col, jitter: p.jitter ?? 0.35, ...(p.fins ? { fins: true } : {}) }; break;
        case 'mottle': color.spots = { cell: p.size ?? 0.05, r: p.fill ?? 0.4, h: [-1.1, 1.1], s: [0, 1], col, jitter: p.jitter ?? 0.5, mottle: true }; break;
        case 'scutes': color.spots = { cell: p.size ?? 0.17, r: p.line ?? 0.1, h: [p.bottom ?? -0.05, p.top ?? 1.1], s: [p.from ?? 0.23, p.to ?? 0.84], col, scutes: true }; break;
        case 'bands': color.bands = { at: clone(p.at ?? [0.25]), w: p.width ?? 0.05, edge: p.edge ?? 0, curve: p.curve ?? 0, col, edgeCol: p.edgeColour ?? col }; break;
        case 'mask': {
          const th = eye.ang * D2R, around = arcTo(F, eye.at, th) / length;
          color.patch = { at: eye.at, around, rs: p.width ?? eye.r * 1.6, ra: (p.height ?? eye.r * 5) , col }; break;
        }
        case 'patch': color.patch = { at: p.at ?? 0.5, around: p.around ?? 0.1, rs: p.size?.[0] ?? 0.06, ra: p.size?.[1] ?? 0.06, col }; break;
        case 'eyespot': {
          const at = p.at ?? 0.78, h = p.height ?? 0.25, around = arcTo(F, at, Math.asin(clamp(h, -1, 1))) / length;
          color.eyespot = { at, around, r: p.size ?? 0.045, ring: p.ring ?? 0.015, col, ringCol: p.ringColour ?? '#f4f0e0' }; break;
        }
        case 'gradient': color.grad = { s: [p.from ?? 0.5, p.to ?? 1], col, k: p.strength ?? 1 }; break;
        case 'tips': color.tip = [col, p.from ?? 0.75]; break;
        case 'skin': color.skin = { col, head: p.head ?? 0.2, tail: p.tail ?? 0.86 }; break;
      }
    }
  }
  // Swim
  const swim = { ...plan.swim, ...(B.swim ?? {}) };
  if (B.swim?.flap) swim.flap = clone(B.swim.flap);
  return { body: sh, tail, fins, eye, bill, color, swim, family: plan.family, pace: plan.pace };
}

const ORDER_KEYS = ['id', 'name', 'latin'];
const showFor = (L) => L < 0.12 ? 3 : L < 0.2 ? 2.2 : L < 0.35 ? 1.7 : L < 0.55 ? 1.25 : L < 0.9 ? 1.1 : 1;
// Behaviour defaults from the behaviour key, the school size and the animal's size.
function behFor(d, L, show, schoolN, depth) {
  const k = d.behaviour, rar = d.rarity ?? 'common', big = L * show;
  const groups = rar === 'common' ? 3 : rar === 'uncommon' ? 2 : 1;
  const minWater = clamp(Math.max(depth[0] + big, big * 2.5), 0.8, 30);
  const near = [Math.round(clamp(8 + 6 * big, 8, 40)), Math.round(clamp(22 + 12 * big, 20, 60))];
  if (k === 'school') {
    const sep = +(1.3 * big + 0.1).toFixed(2), count = schoolN;
    return { kind: 'school', groups: count > 30 ? 1 : groups, count, radius: +clamp(sep * Math.cbrt(count) * 1.3, 1.2, 12).toFixed(1), sep, sepK: 1.6,
      pull: 0.25, agility: +clamp(2.6 - big * 0.6, 0.8, 3).toFixed(1), near, turn: 1.0, minWater: +minWater.toFixed(1) };
  }
  if (k === 'reef') return { kind: 'reef', groups, count: schoolN, radius: +clamp(big * 3, 1, 4).toFixed(1), sep: +(0.9 * big + 0.1).toFixed(2), sepK: 1.5,
    pull: 0.5, agility: +clamp(2.4 - big * 0.6, 0.6, 2.5).toFixed(1), near: [near[0], Math.max(near[1], 22)], above: +clamp(0.4 + big * 1.2, 0.3, 2).toFixed(2), minWater: +minWater.toFixed(1) };
  if (k === 'patrol') return { kind: 'patrol', groups: Math.min(groups, 2), count: 1, pull: 0.6, agility: 1.2, near: [22, 45], minWater: +Math.max(3, minWater).toFixed(1) };
  if (k === 'pod') return { kind: 'pod', groups: 1, count: schoolN, radius: +(big * 2).toFixed(1), sep: +(big).toFixed(1), sepK: 2, pull: 0.5, agility: 2,
    near: [9, 30], turn: 1, minWater: +Math.max(3, minWater).toFixed(1) };
  return { kind: 'cruise', groups: Math.min(groups, 2), count: schoolN, pull: 0.5, agility: +clamp(1.4 - big * 0.2, 0.35, 1.2).toFixed(2), near,
    turn: +clamp(0.9 - big * 0.1, 0.25, 0.8).toFixed(2), minWater: +minWater.toFixed(1) };
}

// Runtime species share this prototype: `size` is derived (not copied by `{ ...sp }`, so a derived variant with a new
// length gets a fresh range from its own length and sizeVar).
const RUNTIME = { get size() { return [this.length * (1 - 2 * this.sizeVar), this.length * (1 + 2 * this.sizeVar)]; } };

/** One species data entry (after `like` is applied) -> the runtime species object. */
export function resolveSpecies(d) {
  const who = d.id ? `Species "${d.id}"` : 'A species';
  if (!Array.isArray(d.size) || d.size.length !== 2) throw new Error(`${who}: size must be [min, max] in metres.`);
  const length = (d.size[0] + d.size[1]) / 2, sizeVar = (d.size[1] - d.size[0]) / (4 * length);
  if (!d.body || !d.body.plan) throw new Error(`${who}: body.plan is missing.`);
  const R = resolveBody(d.body, length, who);
  const family = d.family ?? R.family;
  const sp = Object.create(RUNTIME);
  for (const k of ORDER_KEYS) if (d[k] !== undefined) sp[k] = d[k];
  sp.family = family; sp.length = length;
  const school = d.school ?? null, schoolN = school ? Math.round((school.size[0] + school.size[1]) / 2) : 1;
  sp.show = d.show ?? showFor(length);
  sp.sizeVar = sizeVar;
  sp.detail = d.detail ?? (length * sp.show < 0.4 && schoolN > 20 ? 0 : length >= 2.5 || family === 'turtle' || family === 'ray' && length > 1.2 ? 2 : 1);
  sp.zones = [...(d.zones ?? [])];
  sp.wk = d.weightK ?? WEIGHT_K[family] ?? 12;
  const C = d.catch ?? {};
  const prot = d.protected ? (typeof d.protected === 'string' ? d.protected : PROTECT_MSG[family] ?? PROTECT_MSG.bony) : null;
  if (prot) sp.protect = prot;
  if (R.bill) sp.bill = R.bill;
  sp.plan = d.body.plan; sp.body = R.body; sp.tail = R.tail; sp.fins = R.fins; sp.eye = R.eye; sp.color = R.color; sp.swim = R.swim;
  const pace = R.pace * Math.sqrt(Math.max(0.05, length));
  sp.speed = d.speed ? [...d.speed] : [+(0.6 * pace).toFixed(2), +(1.8 * pace).toFixed(2)];
  sp.depth = [-d.depth[0], -d.depth[1]];   // legacy swim band (negative y); depthM keeps the data's metres
  // beh with a `kind` is a complete behaviour block (kept as is); without one it tweaks the defaults
  sp.beh = d.beh?.kind ? clone(d.beh) : { ...behFor(d, length, sp.show, schoolN, d.depth), ...clone(d.beh ?? {}) };
  // fishing.js fields
  if (C.rod === false) sp.rod = false; else if (C.rod === true && family !== 'bony') sp.rod = true;
  if (C.jumps) sp.jumps = true;
  if (Number.isFinite(C.weight)) sp.rodWeight = C.weight;
  if (Array.isArray(C.lures) && C.lures.length) {
    const lk = [1.3, 1.0, 0.8, 0.6, 0.5]; sp.lures = Object.fromEntries(LURES.map((l) => [l, 0.03]));
    C.lures.forEach((l, i) => { sp.lures[l] = lk[i] ?? 0.5; });
  } else if (isObj(C.lures)) sp.lures = { ...C.lures };
  // encyclopedia and rarity fields
  sp.time = d.time ?? 'any'; sp.rarity = d.rarity ?? 'common'; sp.depthM = [...d.depth];
  sp.weightK = sp.wk;
  sp.price = d.price == null ? null : typeof d.price === 'number' ? { base: 0, perKg: d.price } : { ...d.price };
  sp.catch = { spear: C.spear === true && !prot, rod: C.rod === true && !prot, hand: C.hand === true && !prot, trap: C.trap === true && !prot, lures: C.lures ?? [] };
  sp.school = school ? { size: [...school.size] } : null;
  sp.behaviour = d.behaviour;
  sp.protected = prot ?? false;
  sp.facts = [...(d.facts ?? [])];
  if (d.like) sp.like = d.like;
  // anything else the data carries (e.g. rise, encounter) passes through
  for (const [k, v] of Object.entries(d)) if (!(k in sp) && !DATA_KEYS.has(k)) sp[k] = clone(v);
  return sp;
}
// Fields of a data entry consumed by resolveSpecies (everything else passes through to the runtime object).
export const DATA_KEYS = new Set(['id', 'name', 'latin', 'zones', 'depth', 'time', 'rarity', 'size', 'weightK', 'price', 'catch', 'school',
  'behaviour', 'protected', 'body', 'facts', 'like', 'family', 'show', 'detail', 'speed', 'beh']);

/** All data entries -> runtime species, resolving `like` (a variant of another entry: deep merge, arrays replaced). */
export function resolveAll(entries) {
  const byId = new Map(entries.map((e) => [e.id, e])), done = new Map();
  const flat = (e, seen = []) => {
    if (!e.like) return e;
    if (seen.includes(e.id)) throw new Error(`Species "${e.id}": "like" goes round in a circle (${[...seen, e.id].join(' -> ')}).`);
    const base = byId.get(e.like);
    if (!base) throw new Error(`Species "${e.id}": like "${e.like}" names no species.`);
    const b = flat(base, [...seen, e.id]);
    const { like, ...rest } = e;
    const m = mergeData({ ...b, facts: undefined, latin: undefined, protected: undefined }, rest);
    m.like = like;
    if (rest.body && (rest.body.palette || rest.body.colors) && !rest.body.color) delete m.body.color;   // a palette swap replaces explicit colours
    return m;
  };
  return entries.map((e) => { if (!done.has(e.id)) done.set(e.id, resolveSpecies(flat(e))); return done.get(e.id); });
}
