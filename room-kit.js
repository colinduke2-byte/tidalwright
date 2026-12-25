// room-kit.js: what every room you can walk into is written, painted and lit with (plan/interiors). town-rooms.js builds rooms with it,
// room-goods.js holds the goods and the furniture.
//
//   K                              what a face is made of: the grain, the weave, the lay of a rope and the worn edges are drawn per pixel by the
//                                  one room material, so they cost no triangles
//   RoomPoly                       the emitter: town-kit.js Poly's calls (box, beam, lathe, quad ...) with smooth normals and a pattern per face,
//                                  and more of its own (tube, blob, loft, sheet, item)
//   bakeSteps(P, o, over)          the light, worked out once for each corner: day from the windows, night from the lamps, both softly shaded by the
//                                  furniture; -> { pos, day, night, nk, pat }
//   roomGeometry(baked)            its geometry;  roomMaterial() the material all rooms share;  setDark(k) 0 by day .. 1 at night
import { NUM } from './regs.js';
import * as THREE from 'three';
import * as Kit from './town-kit.js';

export const K = { plain: 0, wood: 1, planks: 2, rope: 3, plaster: 4, cloth: 5, gloss: 6, metal: 7, label: 8, stone: 9, wicker: 10, paint: 11, brick: 12, quilt: 13, net: 14, glow: 15 };
const PU = 2000;   // pattern units in a metre (16 bit: up to 16 m either way)
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const TAU = Math.PI * 2, isWood = (c) => c[0] < 0.62 && c[0] > c[1] * 1.25 && c[1] > c[2] * 1.25 && c[0] < c[2] * 7 && c[0] > c[2] * 1.9;   // (furniture written before there were kinds: brown is wood)

/** Writes a room. dry: true only collects boxes, items and blocks (no corners are written): what the walker needs before anyone is near. */
export class RoomPoly extends Kit.Poly {
  constructor(dry = false) {
    super({ pos: [], col: [], sway: [] }); this.dry = dry; this.nrm = []; this.pat = []; this.kin = []; this.jit = 0; this.kind = null; this.seed = 0; this.boxes = []; this.items = []; this._it = null; this.cell = 0.7; this.q = 0.86;   // (q: how round: 1 at arm's length, less on a shelf behind a counter)
   
  }
  /** One corner: at p (local), facing n (local, unit), pattern (u, v, hu, hv). */
  _c(p, n, c, u, v, hu, hv, k) {
    const e = this.m.elements, L = this.L, w = L.pos, x = p[0], y = p[1], z = p[2];
    w.push(e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]);
    this.nrm.push(e[0] * n[0] + e[4] * n[1] + e[8] * n[2], e[1] * n[0] + e[5] * n[1] + e[9] * n[2], e[2] * n[0] + e[6] * n[1] + e[10] * n[2]);
    L.col.push(c[0], c[1], c[2]); L.sway.push(this.tag); this.pat.push(u, v, hu, hv); this.kin.push(k);
  }
  _k(c) { return (this.tag ? K.glow : this.kind ?? (isWood(c) ? K.wood : K.plain)) + 16 * (this.seed & 7); }
  tri(a, b, c, col) {
    if (this.dry) return; const n = unit(cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]])), f = typeof col === 'function' ? (p) => col(...this.W(p)) : () => col, k = this._k(f(a));
    this._c(a, n, f(a), a[0], a[2], 0, 0, k); this._c(b, n, f(b), b[0], b[2], 0, 0, k); this._c(c, n, f(c), c[0], c[2], 0, 0, k);
  }
  /** a b c d counter-clockwise from the front. o.uv: [u, v] of each corner; o.n: a normal for each; o.edge: worn edges; o.cell: cut into cells of this size, so that light can fall off across it. */
  quad(a, b, c, d, col, o) {
    if (this.dry) return; const E = o && typeof o === 'object' && !Array.isArray(o) ? o : 0, U = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), V = Math.hypot(d[0] - a[0], d[1] - a[1], d[2] - a[2]), fn = typeof col === 'function' ? (p) => col(...this.W(p)) : null, ca = fn ? fn(a) : col, k = this._k(ca);
    const n = E.n ? null : unit(cross([c[0] - a[0], c[1] - a[1], c[2] - a[2]], [d[0] - b[0], d[1] - b[1], d[2] - b[2]])), N = E.n || [n, n, n, n], hu = E.h ? E.h[0] : E.edge ? U / 2 : 0, hv = E.h ? E.h[1] : E.edge ? V / 2 : 0;
    const lay = (k & 15) === K.brick && Math.abs(b[1] - a[1]) + Math.abs(d[1] - a[1]) > 0.01, swap = !E.uv && !E.keep && (lay ? Math.abs(b[1] - a[1]) > Math.abs(d[1] - a[1]) : V > U * 1.02), T = E.uv || (swap ? [[-V / 2, -U / 2], [-V / 2, U / 2], [V / 2, U / 2], [V / 2, -U / 2]] : [[-U / 2, -V / 2], [U / 2, -V / 2], [U / 2, V / 2], [-U / 2, V / 2]]), h0 = swap ? hv : hu, h1 = swap ? hu : hv;
    const cell = E.cell ?? this.cell, nu = Math.max(1, Math.round(U / cell)), nv = Math.max(1, Math.round(V / cell));
    if (nu * nv === 1) { const put = (p, i, cc) => this._c(p, N[i], cc, T[i][0], T[i][1], h0, h1, k), cb = fn ? fn(b) : col, cc = fn ? fn(c) : col, cd = fn ? fn(d) : col; put(a, 0, ca); put(b, 1, cb); put(c, 2, cc); put(a, 0, ca); put(c, 2, cc); put(d, 3, cd); return; }
    const mix = (Q, s, t, m) => { const r = []; for (let i = 0; i < m; i++) r.push((Q[0][i] * (1 - s) + Q[1][i] * s) * (1 - t) + (Q[3][i] * (1 - s) + Q[2][i] * s) * t); return r; }, P4 = [a, b, c, d], row = [];
    for (let j = 0; j <= nv; j++) { row.push([]); for (let i = 0; i <= nu; i++) { const s = i / nu, t = j / nv, p = mix(P4, s, t, 3); row[j].push({ p, n: n || unit(mix(N, s, t, 3)), t: mix(T, s, t, 2), c: fn ? fn(p) : col }); } }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) for (const q of (i + j) % 2 ? [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]] : [[0, 0], [1, 0], [0, 1], [1, 0], [1, 1], [0, 1]]) { const w = row[j + q[1]][i + q[0]]; this._c(w.p, w.n, w.c, w.t[0], w.t[1], h0, h1, k); }
  }
  gquad(a, b, c, d, ca) { this.quad(a, b, c, d, ca); }
  /** A box with worn edges, its grain along its length. o: as town-kit.js, and cell. Boxes set square are remembered: they stand in the light, and things stand on them. */
  box(cx, cy, cz, sx, sy, sz, col, o = {}) {
    const hx = sx / 2, hy = sy / 2, hz = sz / 2, rot = o.rx || o.ry || o.rz ? new THREE.Matrix4().makeRotationFromEuler(this._e.set(o.rx || 0, o.ry || 0, o.rz || 0, 'YXZ')) : null, e = this.m.elements;
    if (!rot) { const ax = Math.abs(e[0]), az = Math.abs(e[2]); if (Math.abs(e[5]) > 0.999 && (ax > 0.999 || az > 0.999)) { const w = this.W([cx, cy, cz]), X = ax > 0.5 ? hx : hz, Z = ax > 0.5 ? hz : hx; this.boxes.push([w[0] - X, w[0] + X, w[1] - hy, w[1] + hy, w[2] - Z, w[2] + Z, this._it ? this.items.length : 0]); } }
    if (this.dry) return; const v = new THREE.Vector3(), q = (x, y, z) => { if (!rot) return [cx + x, cy + y, cz + z]; v.set(x, y, z).applyMatrix4(rot); return [cx + v.x, cy + v.y, cz + v.z]; }, sk = o.skip || '', L = Math.max(sx, sy, sz);
    const a = q(-hx, -hy, -hz), b = q(hx, -hy, -hz), c = q(hx, hy, -hz), d = q(-hx, hy, -hz), ee = q(-hx, -hy, hz), f = q(hx, -hy, hz), g = q(hx, hy, hz), h = q(-hx, hy, hz), big = { edge: true, cell: o.cell }, E = big;
    void L; if (this.kind == null || this.kind === K.wood || this.kind === K.paint || this.kind === K.stone) this.seed = (this.seed + 3) & 7;
    if (!sk.includes('+x')) this.quad(b, c, g, f, col, E); if (!sk.includes('-x')) this.quad(ee, h, d, a, col, E); if (!sk.includes('+y')) this.quad(d, h, g, c, col, E); if (!sk.includes('-y') && cy - hy > 0.12) this.quad(ee, a, b, f, col, E); if (!sk.includes('+z')) this.quad(f, g, h, ee, col, E); if (!sk.includes('-z')) this.quad(a, d, c, b, col, E);
  }
  /** Between two points: square timber, or round when it is thin (a line, a rod, a rail). */
  beam(a, b, t, col, th = t) {
    if (this.dry) return; if (t < 0.042 && th === t) { this.tube([a, b], t * 0.56, t < 0.012 ? 4 : t < 0.024 ? 5 : 7, col); return; }
    super.beam(a, b, t, col, th);
  }
  /** Turned about the local y axis, smooth: profile [[radius, y], ...] bottom to top; a corner sharper than 50 degrees stays sharp. sides is a wish: round things stay round at arm's length. o: sx, sz, cols [a colour for each piece of the profile], kind, exact, a0, a1 (part of the round). */
  lathe(cx, cy, cz, prof, sides, col, o = {}) {
    if (this.dry) return; let R = 0, H = 0; for (const p of prof) { R = Math.max(R, p[0]); H = Math.max(H, p[1]); }
    const S = o.exact ? sides : Math.max(5, Math.round(Math.max(this.tag ? sides : R > 0.22 ? 24 : R > 0.085 ? 18 : R > 0.045 ? 14 : R > 0.02 ? 9 : 6, Math.min(sides, 28)) * this.q)), sx = o.sx ?? 1, sz = o.sz ?? 1, m = prof.length - 1, sn = [], a0 = o.a0 ?? 0, da = ((o.a1 ?? TAU) - a0) / S, had = this.kind; if (o.kind != null) this.kind = o.kind;
    for (let i = 0; i < m; i++) { const dr = prof[i + 1][0] - prof[i][0], dy = prof[i + 1][1] - prof[i][1], l = Math.hypot(dr, dy) || 1; sn.push([dy / l, -dr / l]); }
    const nAt = (i, end) => { const j = end ? i + 1 : i - 1; if (j < 0 || j >= m) return sn[i]; const q = sn[j], s = sn[i], dot = q[0] * s[0] + q[1] * s[1]; if (dot < 0.6) return s; const x = q[0] + s[0], y = q[1] + s[1], l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
    const CS = []; for (let k = 0; k <= S; k++) CS.push([Math.cos(a0 + k * da), Math.sin(a0 + k * da)]);
    for (let i = 0; i < m; i++) {
      const [r0, y0] = prof[i], [r1, y1] = prof[i + 1], c = o.cols ? o.cols[i] : col; if (!c) continue; const n0 = nAt(i, 0), n1 = nAt(i, 1), k = this._k(c), v0 = o.v ? o.v[i] : y0, v1 = o.v ? o.v[i + 1] : y1, ru = o.ru ?? R, up = Math.abs(r1 - r0) > Math.abs(y1 - y0) * 3;
      const P = (r, y, s) => [cx + CS[s][0] * r * sx, cy + y, cz + CS[s][1] * r * sz], N = (n, s) => (sx === 1 && sz === 1 ? [CS[s][0] * n[0], n[1], CS[s][1] * n[0]] : unit([CS[s][0] * n[0] / sx, n[1], CS[s][1] * n[0] / sz]));
      for (let s = 0; s < S; s++) { const t = s + 1, put = (r, y, q, n, v) => { const p = P(r, y, q); if (up && !o.v) this._c(p, N(n, q), c, p[0] - cx, p[2] - cz, 0, 0, k); else if (o.stave) this._c(p, N(n, q), c, y, q * da * ru, 0, 0, k); else this._c(p, N(n, q), c, q * da * ru, v, 0, 0, k); };
        if (r0 > 1e-4) { put(r0, y0, t, n0, v0); put(r0, y0, s, n0, v0); put(r1, y1, s, n1, v1); } if (r1 > 1e-4) { put(r0, y0, t, n0, v0); put(r1, y1, s, n1, v1); put(r1, y1, t, n1, v1); } }
    }
    this.kind = had;
  }
  /** A round section led along points: rope, wire, a handle. */
  tube(pts, r, sides, col, o = {}) {
    if (this.dry) return; const n = pts.length, cf = typeof col === 'function' ? col : null, k = this._k(cf ? cf(0) : col), closed = !!o.closed, dir = pts.map((p, i) => { const a = pts[closed ? (i + n - 1) % n : Math.max(0, i - 1)], b = pts[closed ? (i + 1) % n : Math.min(n - 1, i + 1)]; return unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]); });
    let u = Math.abs(dir[0][1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], len = 0; const rings = []; for (let i = 0; i < n + (closed ? 1 : 0); i++) { const q = i % n, d = dir[q], w = unit(cross(d, u)); u = cross(w, d); if (i) { const p = pts[i - 1]; len += Math.hypot(pts[q][0] - p[0], pts[q][1] - p[1], pts[q][2] - p[2]); } const R = typeof r === 'function' ? r(i / (n - 1)) : r, ring = [];
      for (let s = 0; s <= sides; s++) { const a = s / sides * TAU, c = Math.cos(a), e = Math.sin(a), nn = [w[0] * c + u[0] * e, w[1] * c + u[1] * e, w[2] * c + u[2] * e]; ring.push([[pts[q][0] + nn[0] * R, pts[q][1] + nn[1] * R, pts[q][2] + nn[2] * R], nn, len, s / sides, R]); } rings.push(ring); }
    for (let i = 0; i + 1 < rings.length; i++) for (let s = 0; s < sides; s++) { const A = rings[i], B = rings[i + 1]; for (const v of [A[s], A[s + 1], B[s], A[s + 1], B[s + 1], B[s]]) this._c(v[0], v[1], cf ? cf(i) : col, v[2], v[3], v[4], 0, k); }
    if (o.caps && !closed) for (const [e, sg] of [[0, -1], [n - 1, 1]]) { const d = dir[e].map((q) => q * sg), c = o.caps === true ? col : o.caps; for (let s = 0; s < sides; s++) for (const v of [pts[e], rings[e][s + (sg > 0 ? 0 : 1)][0], rings[e][s + (sg > 0 ? 1 : 0)][0]]) this._c(v, d, c, v[0], v[2], 0, 0, 16 * (this.seed & 7)); }
  }
  /** Rings of points joined smoothly (the same number in each); o.close: each ring closes on itself; o.caps. For hulls, coats, curtains, cushions. */
  loft(rings, col, o = {}) {
    if (this.dry) return; const m = rings.length, n = rings[0].length, cl = o.close !== false, k = this._k(typeof col === 'function' ? col(0, 0) : col), at = (i, j) => rings[Math.min(m - 1, Math.max(0, i))][cl ? (j + n) % n : Math.min(n - 1, Math.max(0, j))];
    const V = rings.map((R, i) => R.map((p, j) => { const a = at(i, j - 1), b = at(i, j + 1), c = at(i - 1, j), d = at(i + 1, j); let q = cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [d[0] - c[0], d[1] - c[1], d[2] - c[2]]); q = unit(o.flip ? [-q[0], -q[1], -q[2]] : q); return [p, q]; })), W = o.uv || ((i, j) => [j / n * (o.uw ?? 1), i / m * (o.vw ?? 1)]);
    for (let i = 0; i + 1 < m; i++) for (let j = 0; j < (cl ? n : n - 1); j++) { const J = (j + 1) % n, q = [[i, j, j], [i, J, j + 1], [i + 1, J, j + 1], [i + 1, j, j]], T = o.flip ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]; for (const t of T) { const [a, b, bb] = q[t], v = V[a][b], uv = W(a, bb); this._c(v[0], v[1], typeof col === 'function' ? col(i, j) : col, uv[0], uv[1], 0, 0, k); } }
  }
  /** A soft thing (a pillow, a loaf, a sack): a rounded box w h d standing on y; e: how square (2 round .. 6 boxy). */
  blob(x, y, z, w, h, d, col, e = 3, nu = 14, nv = 6) {
    if (this.dry) return; const p = (c) => Math.sign(c) * Math.pow(Math.abs(c), 2 / e), R = []; for (let i = 0; i <= nv; i++) { const b = -Math.PI / 2 + Math.PI * i / nv, cb = Math.max(0.02, p(Math.cos(b))), sb = p(Math.sin(b)), r = []; for (let j = 0; j < nu; j++) { const a = j / nu * TAU; r.push([x + cb * p(Math.cos(a)) * w / 2, y + h / 2 + sb * h / 2, z - cb * p(Math.sin(a)) * d / 2]); } R.push(r); }
    this.loft(R, col, { uw: 2 * (w + d), vw: h * 2 + Math.min(w, d) });
  }
  /** A ball. */
  ball(x, y, z, r, col, o = {}) { const n = o.rows ?? (r > 0.07 ? 7 : r > 0.03 ? 5 : 3), pr = [], v = []; for (let i = 0; i <= n; i++) { const a = -Math.PI / 2 + Math.PI * i / n; pr.push([i && i < n ? r * Math.cos(a) : 0, r * Math.sin(a) * (o.sy ?? 1)]); v.push(i / n * Math.PI * r); } this.lathe(x, y, z, pr, 12, col, { ...o, v: o.kind === K.net || this.kind === K.net ? v : undefined }); }
  /** Put what was written since `m` (mark()) elsewhere: along x, y, z of the room; or take it back. */
  mark() { return { v: this.L.pos.length, b: this.boxes.length, i: this.items.length }; }
  shift(m, dx, dy, dz) { const w = this.L.pos; for (let i = m.v; i < w.length; i += 3) { w[i] += dx; w[i + 1] += dy; w[i + 2] += dz; } for (let i = m.b; i < this.boxes.length; i++) { const b = this.boxes[i]; b[0] += dx; b[1] += dx; b[2] += dy; b[3] += dy; b[4] += dz; b[5] += dz; } for (let i = m.i; i < this.items.length; i++) { const t = this.items[i]; t.x0 += dx; t.x1 += dx; t.y0 += dy; t.y1 += dy; t.z0 += dz; t.z1 += dz; } }
  undo(m) { const n = m.v / 3; this.L.pos.length = this.L.col.length = this.nrm.length = m.v; this.L.sway.length = this.kin.length = n; this.pat.length = n * 4; this.boxes.length = m.b; this.items.length = m.i; }
  /** How far what was written since m reaches: [x0, x1, y0, y1, z0, z1]. */
  span(m) { const w = this.L.pos, r = [1e9, -1e9, 1e9, -1e9, 1e9, -1e9]; for (let i = m.v; i < w.length; i++) { const q = i % 3; if (w[i] < r[q * 2]) r[q * 2] = w[i]; if (w[i] > r[q * 2 + 1]) r[q * 2 + 1] = w[i]; } return r; }
  /** Goods: what fn writes is one thing with its own space (tests/town/goods-node.mjs: none cuts into another or a shelf, none floats). hang: it hangs or leans, it need not stand on anything. */
  item(name, fn, hang = false) {
    if (this._it) { fn(); return; } const p0 = this.L.pos.length, it = { name, hang, a: p0 / 3, b: 0, x0: 1e9, x1: -1e9, y0: 1e9, y1: -1e9, z0: 1e9, z1: -1e9 }; this.items.push(it); this._it = it; fn(); this._it = null; const w = this.L.pos; it.b = w.length / 3;
    for (let i = p0; i < w.length; i += 3) { it.x0 = Math.min(it.x0, w[i]); it.x1 = Math.max(it.x1, w[i]); it.y0 = Math.min(it.y0, w[i + 1]); it.y1 = Math.max(it.y1, w[i + 1]); it.z0 = Math.min(it.z0, w[i + 2]); it.z1 = Math.max(it.z1, w[i + 2]); }
  }
}

// ── the light ────────────────────────────────────────────────────────────────────────────────────────────────────────
const DAY = [1.0, 0.985, 0.95], WARM = [1.56, 0.92, 0.4], NIGHT = [0.72, 0.68, 0.84];   // through the windows; the lamps' and the fire's; what is left at night
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Is anything in B (boxes that stand in the light, six numbers each) between p and q, light number L? LAST[L]: the box that hid it last, looked at first, as it mostly hides the next corner too. */
const hidden = (B, LAST, L, px, py, pz, qx, qy, qz) => { NUM[0] = px; NUM[1] = py; NUM[2] = pz; NUM[3] = qx; NUM[4] = qy; NUM[5] = qz; return hiddenIn(B, LAST, L); };   // (regs.js)
function hiddenIn(B, LAST, L) {
  const px = NUM[0], py = NUM[1], pz = NUM[2], qx = NUM[3], qy = NUM[4], qz = NUM[5], dx = qx - px, dy = qy - py, dz = qz - pz, ix = 1 / (dx || 1e-9), iy = 1 / (dy || 1e-9), iz = 1 / (dz || 1e-9);
  for (let j = -6; j < B.length; j += 6) { const i = j < 0 ? LAST[L] : j; if (i >= B.length) continue; let a = (B[i] - px) * ix, c = (B[i + 1] - px) * ix, lo = Math.min(a, c), hi = Math.max(a, c); a = (B[i + 2] - py) * iy; c = (B[i + 3] - py) * iy; lo = Math.max(lo, Math.min(a, c)); hi = Math.min(hi, Math.max(a, c)); if (lo > hi) continue; a = (B[i + 4] - pz) * iz; c = (B[i + 5] - pz) * iz; lo = Math.max(lo, Math.min(a, c)); hi = Math.min(hi, Math.max(a, c)); if (hi > lo && hi > 0.001 && lo < 0.97) { LAST[L] = i; return true; } }
  return false;
}
/**
 * o: { X0, X1, Z0, Z1, fl, h (the ceiling), open (no ceiling at h), lamps [[x, y, z, strength, fire]], wins [[x, y, z, nx, nz, area]], sky (extra light from above), moon (extra light at night) }.
 * Corners that are the same are worked out once. over(): this frame has had enough.
 */
export function* bakeSteps(P, o, over = () => false) {
  const { pos, col, sway } = P.L, { nrm, kin, pat } = P, n = pos.length / 3, F = Float32Array, out = { pos: new F(pos), day: new F(n * 3), night: new F(n * 3), nk: new Int8Array(n * 4), pat: new Int16Array(n * 4), n }; yield 'room:light';
  // what stands in the light: boxes of some size; what darkens the corner beside it: those and the goods
  const big = [], near = []; for (const b of P.boxes) { const s = [b[1] - b[0], b[3] - b[2], b[5] - b[4]].sort((p, q) => q - p); if (b[6] && s[0] < 0.4) continue; if (s[1] > 0.15 && s[0] > 0.3) for (let q = 0; q < 6; q++) big.push(b[q]); if (s[1] > 0.1) near.push([b[0], b[1], b[2], b[3], b[4], b[5], 0.4]); }
  for (const t of P.items) if (t.b > t.a && t.name !== 'candle' && t.name !== 'lamp') near.push([t.x0, t.x1, t.y0, t.y1, t.z0, t.z1, 0.16]);
  const G = new Map(), gs = 0.6, key = (x, y, z) => Math.floor(x / gs) * 4096 + Math.floor(y / gs) * 64 + Math.floor(z / gs) + 2097152; for (const b of near) { if (over()) yield 'room:light'; for (let x = Math.floor((b[0] - b[6]) / gs); x <= Math.floor((b[1] + b[6]) / gs); x++) for (let y = Math.floor((b[2] - b[6]) / gs); y <= Math.floor((b[3] + b[6]) / gs); y++) for (let z = Math.floor((b[4] - b[6]) / gs); z <= Math.floor((b[5] + b[6]) / gs); z++) { const k = x * 4096 + y * 64 + z + 2097152, l = G.get(k); l ? l.push(b) : G.set(k, [b]); } }
  yield 'room:light';
  // lights: a window is two points, one low and one high, just inside its opening
  const Ls = []; for (const q of o.wins) for (const s of [-1, 1]) Ls.push({ x: q[0] + q[3] * 0.06 + (q[3] ? 0 : s * 0.22), y: q[1] + s * 0.24, z: q[2] + q[4] * 0.06 + (q[4] ? 0 : s * 0.22), nx: q[3], nz: q[4], k: q[5] * 0.5, w: 1 }); for (const q of o.lamps) Ls.push({ x: q[0], y: q[1], z: q[2], k: q[3], fire: q[4], small: q[3] < 0.6, w: 0 });
  const BIG = new Float64Array(big), LAST = new Int32Array(Ls.length);
  // each small thing is in the light or out of it as a whole
  const seen = new Int32Array(n).fill(-1), sh = []; for (const [i, t] of P.items.entries()) {
    if (i % 12 === 0 && over()) yield 'room:light'; if (Math.max(t.x1 - t.x0, t.z1 - t.z0) >= 0.5 || t.y1 - t.y0 >= 0.6) continue; seen.fill(i, t.a, t.b); const x = (t.x0 + t.x1) / 2, z = (t.z0 + t.z1) / 2;
    sh[i] = Ls.map((l, li) => { let k = 0; for (const [y, d] of [[t.y1 - 0.01, 0.04], [t.y0 + 0.03, 0.02]]) { const dx = l.x - x, dz = l.z - z, e = Math.hypot(dx, dz) || 1; if (!hidden(BIG, LAST, li, x + dx / e * d, y, z + dz / e * d, l.x, l.y, l.z)) k += 0.5; } return k; });
  }
  yield 'room:light'; const same = new Map(), { X0, X1, Z0, Z1, fl, h } = o; let SM = new Float64Array(3072), sn = 0;   // (SM: what was worked out so far, three numbers a corner; same: where)
  // (a plain function, 128 corners at a time: the engine makes it fast, which it does not a loop inside a generator, and it makes no garbage)
  const run = (v0, v1) => { for (let v = v0; v < v1; v++) {
    const i = v * 3, j = v * 4, x = pos[i], y = pos[i + 1], z = pos[i + 2], nx = nrm[i], ny = nrm[i + 1], nz = nrm[i + 2], r = col[i], g = col[i + 1], b = col[i + 2], tag = sway[v];
    out.nk[j] = nx * 127; out.nk[j + 1] = ny * 127; out.nk[j + 2] = nz * 127; out.nk[j + 3] = kin[v]; for (let q = 0; q < 4; q++) out.pat[j + q] = Math.max(-32767, Math.min(32767, Math.round(pat[j + q] * PU)));
    if (tag === 3) { out.day[i] = 0.74 * r; out.day[i + 1] = 0.89 * g; out.day[i + 2] = 1.02 * b; out.night[i] = 0.025; out.night[i + 1] = 0.035; out.night[i + 2] = 0.07; continue; }   // a pane: the sky in it by day, the night after dark
    if (tag) { const k = tag === 2 ? 0.75 : 0.18; out.day[i] = r * k; out.day[i + 1] = g * k; out.day[i + 2] = b * k; out.night[i] = r; out.night[i + 1] = g; out.night[i + 2] = b; continue; }
    const id = Math.round(x * 400) * 7919 + Math.round(y * 400) * 104729 + Math.round(z * 400) * 1299709 + Math.round(nx * 9) * 15485863 + Math.round(ny * 9) * 32452843 + Math.round(nz * 9) * 49979687, was = same.get(id); let D, N, Wm;
    if (was !== undefined) { D = SM[was]; N = SM[was + 1]; Wm = SM[was + 2]; } else {
      const vis = seen[v] >= 0 ? sh[seen[v]] : null; let ao = 1;
      // the corners of the room, then the furniture and the goods close by
      const cx = Math.min(x - X0, X1 - x), cz = Math.min(z - Z0, Z1 - z); if (Math.abs(nx) < 0.7) ao *= 0.74 + 0.26 * sm(-0.05, 0.42, cx); if (Math.abs(nz) < 0.7) ao *= 0.74 + 0.26 * sm(-0.05, 0.42, cz); if (ny < 0.7) ao *= 0.7 + 0.3 * sm(-0.05, 0.4, y - fl); if (ny > -0.7 && !o.open) ao *= 0.78 + 0.22 * sm(-0.05, 0.4, h - y);
      const l = G.get(key(x, y, z)); if (l) for (let qi = 0; qi < l.length; qi++) { const q = l[qi], R = q[6], mx = (q[0] + q[1]) / 2 - x, my = (q[2] + q[3]) / 2 - y, mz = (q[4] + q[5]) / 2 - z, fr = nx * mx + ny * my + nz * mz + Math.abs(nx) * (q[1] - q[0]) / 2 + Math.abs(ny) * (q[3] - q[2]) / 2 + Math.abs(nz) * (q[5] - q[4]) / 2; if (fr < 0.012) continue; const dx = Math.max(q[0] - x, 0, x - q[1]), dy = Math.max(q[2] - y, 0, y - q[3]), dz = Math.max(q[4] - z, 0, z - q[5]), d = Math.sqrt(dx * dx + dy * dy + dz * dz); if (d >= R) continue; const s = 1 - d / R; ao *= 1 - (R > 0.3 ? 0.5 : 0.42) * s * s * Math.min(1, fr / 0.12); }
      ao = Math.max(0.2, ao); D = 0.2 + 0.05 * ny + (o.sky || 0); N = 0.075 + 0.02 * ny + (o.moon || 0); Wm = 0;
      const ox = x + nx * 0.025, oy = y + ny * 0.025, oz = z + nz * 0.025;
      for (let q = 0; q < Ls.length; q++) { const L = Ls[q], dx = L.x - x, dy = L.y - y, dz = L.z - z, l2 = dx * dx + dy * dy + dz * dz, len = Math.sqrt(l2) + 1e-4, dot = (nx * dx + ny * dy + nz * dz) / len;
        if (L.w) { const out2 = -(dx * L.nx + dz * L.nz) / len; let k = L.k * (0.1 + 0.9 * sm(-0.2, 0.75, dot)) * (0.2 + 0.8 * Math.max(0, out2)) * 1.85 / (0.5 + l2 * 0.42); if (k > 0.012) k *= vis ? 0.3 + 0.7 * vis[q] : hidden(BIG, LAST, q, ox, oy, oz, L.x, L.y, L.z) ? 0.3 : 1; D += k; N += k * 0.05; }
        else { let k = L.k * (0.08 + 0.92 * sm(-0.25, 0.7, dot)) * (L.small ? 2.3 / (0.09 + l2 * 1.7) * (1 - sm(0.3, 2.4, len)) : 1.12 / (0.42 + l2 * 0.62)); if (k > 0.012) k *= vis ? 0.22 + 0.78 * vis[q] : hidden(BIG, LAST, q, ox, oy, oz, L.x, L.y, L.z) ? 0.22 : 1; Wm += k; if (L.fire) D += k * 0.12; } }
      D = ao * Math.min(1.18, D); N *= ao; Wm = Math.min(2, Wm); Wm = ao * (Wm < 0.7 ? Wm : 0.7 + (Wm - 0.7) * 0.55); if (sn + 3 > SM.length) { const b = new Float64Array(SM.length * 2); b.set(SM); SM = b; } SM[sn] = D; SM[sn + 1] = N; SM[sn + 2] = Wm; same.set(id, sn); sn += 3;
    }
    out.day[i] = r * D * DAY[0]; out.day[i + 1] = g * D * DAY[1]; out.day[i + 2] = b * D * DAY[2]; out.night[i] = r * (N * NIGHT[0] + Wm * WARM[0]); out.night[i + 1] = g * (N * NIGHT[1] + Wm * WARM[1]); out.night[i + 2] = b * (N * NIGHT[2] + Wm * WARM[2]);
  } };
  for (let v = 0; v < n; v += 128) { if (over()) yield 'room:light'; run(v, Math.min(n, v + 128)); }
  return out;
}
/** Into a geometry: colour by day and by night, normal and kind, pattern. */
export function roomGeometry(q, geo = new THREE.BufferGeometry()) {
  geo.setAttribute('position', new THREE.BufferAttribute(q.pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(q.day, 3)); geo.setAttribute('aNight', new THREE.BufferAttribute(q.night, 3));
  geo.setAttribute('aNk', new THREE.BufferAttribute(q.nk, 4, true)); geo.setAttribute('aPat', new THREE.BufferAttribute(q.pat, 4)); return geo;
}

/** Wood grain along p.x: grain(p, seed, how much of p a pixel covers). (grain.js uses it too) */
export const GRAIN = /* glsl */`
float rh(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float rn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(rh(i), rh(i + vec2(1., 0.)), f.x), mix(rh(i + vec2(0., 1.)), rh(i + vec2(1., 1.)), f.x), f.y); }
float grain(vec2 p, float s, float px) { float a = rn(vec2(p.x * 1.7 + s * 7.3, p.y * 34. + s * 3.1)), b = rn(vec2(p.x * 7. + s, p.y * 150.)), w = sin(p.y * 210. + rn(vec2(p.x * 2.1 + s * 5., p.y * 9.)) * 9.); return 1. + (a - .5) * .34 * (1. - smoothstep(.01, .03, px)) + ((b - .5) * .22 + w * .045) * (1. - smoothstep(.0018, .006, px)); }
`;
const VERT = /* glsl */`
attribute vec3 aNight; attribute vec4 aNk; attribute vec4 aPat; uniform float uDark; varying vec4 vNk; varying vec4 vPat; varying vec3 vEye;
`, FRAG = /* glsl */`
uniform float uDark; varying vec4 vNk; varying vec4 vPat; varying vec3 vEye;
${GRAIN}vec3 roomPat(vec3 c) {
  float kk = floor(vNk.w * 127. + .5), s = floor(kk / 16.), k = kk - s * 16.; vec2 p = vPat.xy / ${PU}., h = vPat.zw / ${PU}.; if (k > 14.5) return c;
  vec2 w = fwidth(p); float px = max(w.x, w.y) + 1e-5; vec3 N = normalize(vNk.xyz), V = normalize(vEye); if (dot(N, V) < 0.) N = -N; float lum = dot(c, vec3(.3, .55, .15));
  if (k < 1.5) { if (k > .5) c *= grain(p, s, px); }
  else if (k < 2.5) {   // boards along u: a tone each, the gap, the butt joints and the nails by them
    float W = s > 3.5 ? .105 : .165,  r = p.y / W, id = floor(r), f = (r - id) * W, t = rh(vec2(id, s + 3.)), L = s > 5.5 ? 900. : 2.7, q = p.x / L + .25 + t * 7.7 * step(s, 5.5), jd = floor(q), g = (q - jd) * L, u = rh(vec2(id + jd * 17., s)); float e = min(f, W - f), j = min(g, L - g);
    c *= (.8 + .36 * u) * grain(p + vec2(u * 9., 0.), s + id, px); float fa = clamp(.0055 / px, .3, 1.), gap = (1. - smoothstep(.0022, .0045 + px, e)) * fa * (s > 5.5 ? .8 : 1.), bev = 1. - smoothstep(.005, .012 + px, e); float jn = 1. - smoothstep(.0018, .004 + px, j); c *= 1. + .1 * bev; c *= 1. - .78 * max(gap, jn * fa * fa);
    vec2 nl = vec2(j - .03, abs(f - W * .5) - W * .27); c *= 1. - .6 * fa * fa * (1. - smoothstep(.0032, .0045 + px, length(nl))); h = vec2(0.); }
  else if (k < 3.5) { float r = max(h.x, .004), a = p.x / (r * 2.3) + p.y * 3., f = fract(a), q = 1. - pow(abs(f * 2. - 1.), 2.4), y = sin((p.x / r * 2.2 - p.y * 9.) * 6.2832), v = 1. - smoothstep(r * .5, r * 1.6, w.x); c *= mix(.86, .42 + .72 * q + .07 * y * (1. - smoothstep(r * .1, r * .34, w.x)), v); h = vec2(0.); }
  else if (k < 4.5) { float a = rn(p * 1.3 + s), b = rn(p * vec2(7., 9.) + s), d = rn(p * vec2(46., 60.)); c *= 1. + (a - .5) * .1 + (b - .5) * .06 + (d - .5) * .05 * (1. - smoothstep(.004, .014, px)); }
  else if (k < 5.5) { float v = 1. - smoothstep(.0012, .004, px); c *= 1. + v * (.1 * sin(p.x * 1150.) * sin(p.y * 1150.)) + (rn(p * 9. + s) - .5) * .09; }
  else if (k < 7.5) {   // glaze, glass and brass; tin and iron: a hard light and a bright rim
    float m = k > 6.5 ? .5 : 1.; vec3 L1 = normalize(vec3(.42, .78, .46)), L2 = normalize(vec3(-.6, .35, -.5)); float a = dot(N, normalize(L1 + V)), b = dot(N, normalize(L2 + V)), rim = pow(1. - abs(dot(N, V)), 3.); vec3 hot = mix(vec3(.95, 1., 1.04), vec3(1.2, .86, .5), uDark) * (.1 + 1.25 * lum + .12 * (1. - uDark));
    c += hot * m * (smoothstep(.962, .978, a) * .62 + smoothstep(.975, .986, b) * .26 + rim * .22); c *= .9 + .16 * N.y; }
  else if (k < 8.5) {   // a paper label: a border, a little picture, lines nobody can read
    vec2 q = p / max(h, vec2(.004)); float b = max(abs(q.x), abs(q.y)); c *= 1. - .5 * (smoothstep(.76, .8, b) - smoothstep(.86, .9, b)); vec2 e = (q - vec2(0., .25)) * vec2(h.x / h.y, 1.); c = mix(c, c * vec3(.42, .3, .26), 1. - smoothstep(.26, .32, length(e))); float ln = step(abs(q.x), .52) * step(.5, fract(q.y * 5.)) * step(q.y, -.25) * step(-.72, q.y); c *= 1. - .42 * ln; h = vec2(0.); }
  else if (k < 9.5) { float a = rn(p * 9. + s * 3.), b = rn(p * 70.); c *= 1. + (a - .5) * .26 + (b - .5) * .12 * (1. - smoothstep(.003, .01, px)); }
  else if (k < 10.5) { vec2 q = p / (s > 3.5 ? vec2(.078, .039) : vec2(.034, .017)); float o2 = mod(floor(q.y), 2.), f = fract(q.x + o2 * .5), g = fract(q.y), v = 1. - smoothstep(.004, .012, px); c *= mix(s > 3.5 ? .92 : .8, s > 3.5 ? (.74 + .3 * sin(f * 3.1416)) * (.74 + .36 * sin(g * 3.1416)) : (.55 + .55 * sin(f * 3.1416)) * (.62 + .5 * sin(g * 3.1416)), v) * (.92 + .2 * rh(floor(q))); if (s > 3.5) c *= mix(1., (.8 + .3 * rh(floor(vec2(q.x + o2 * .5, q.y)) + 7.)) * (1. + (rn(p * vec2(60., 320.)) - .5) * .2 * (1. - smoothstep(.002, .006, px))), v); }
  else if (k < 11.5) { c *= 1. + (grain(p, s, px) - 1.) * .35; }
  else if (k < 12.5) { vec2 z = vec2(.3, .135); float r = floor(p.y / z.y), q = p.x / z.x + mod(r, 2.) * .5 + rh(vec2(r, s)) * .2, id = floor(q); vec2 f = vec2(fract(q), fract(p.y / z.y)) * z, e = min(f, z - f); float d = min(e.x, e.y), t = rh(vec2(id, r + s * 9.)); vec3 b = c * (.78 + .42 * t) * (1. + (rn(p * 26.) - .5) * .22) * (1. + .14 * (1. - smoothstep(.012, .02, d)) * step(.008, d)); c = mix(c * .62, b, smoothstep(.005, .009 + px, d)); h = vec2(0.); }
  else if (k < 13.5) { vec2 q = p / .15, i = floor(q), f = fract(q); float t = rh(i + s * 5.), e = min(min(f.x, 1. - f.x), min(f.y, 1. - f.y)); vec3 T = t < .3 ? vec3(.62, .16, .12) : t < .52 ? vec3(.16, .32, .46) : t < .7 ? vec3(.86, .62, .22) : t < .84 ? vec3(.24, .42, .27) : vec3(.95, .9, .8); if (s > 3.5) T = mix(T.zyx, vec3(.3, .42, .46), .45); vec2 a = abs(f - .5); if (t > .4) T = mix(T, vec3(.93, .88, .76), 1. - smoothstep(.2, .22, a.x + a.y)); c *= T * (.72 + .3 * smoothstep(0., .22, e)) * (1. - .4 * (1. - smoothstep(.02, .05, e)) * step(.5, fract((f.x + f.y) * 9.))); c *= 1. + .07 * sin(p.x * 900.) * sin(p.y * 900.) * (1. - smoothstep(.0014, .004, px)); }
  else { float m = .042; vec2 q = vec2(p.x + p.y, p.x - p.y) / (m * 2.) , f = abs(fract(q) - .5) * m * 2.; float d = min(f.x, f.y), n = 1. - smoothstep(.0045, .006 + px * .7, d); vec3 L1 = normalize(vec3(.42, .78, .46)); float a = dot(N, normalize(L1 + V)), rim = pow(1. - abs(dot(N, V)), 2.5); vec3 g = c + (.12 + lum) * (smoothstep(.95, .97, a) * .6 + rim * .3); c = mix(g, vec3(.62, .5, .32) * (lum * 2.4 + .03), n); }
  if (h.x > .001) {   // worn edges: lighter where hands and years have rubbed them
    vec2 d = h - abs(p); float e = min(d.x, d.y), b = min(.007, min(h.x, h.y) * .22), wr = .5 + .8 * rn(p * 23. + s * 4.), a = 1. - smoothstep(b * .55, b + px * 1.4, e), far = clamp(b * 1.6 / px, 0., 1.); if (k > 10.5 && k < 11.5) c = mix(c, vec3(.5, .36, .22) * (lum * 1.9 + .02), smoothstep(.62, .9, a * wr) * .75 * far); c *= 1. + .36 * a * wr * far; }
  return c;
}
`;
const U = { uDark: { value: 0 } }; let MAT = null;
export const setDark = (k) => { U.uDark.value = k; };
/** The rooms' material: one for every town (a package's warm list takes it). */
export function roomMaterial() {
  if (MAT) return MAT; MAT = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }); MAT.name = 'room';
  MAT.onBeforeCompile = (sh) => { sh.uniforms.uDark = U.uDark;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + VERT).replace('#include <color_vertex>', '#include <color_vertex>\nvColor.xyz = mix(color.xyz, aNight, uDark); vNk = vec4(mat3(modelMatrix) * aNk.xyz, aNk.w); vPat = aPat; vEye = cameraPosition - (modelMatrix * vec4(position, 1.)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + FRAG).replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = roomPat(diffuseColor.rgb);'); };
  MAT.customProgramCacheKey = () => 'tw-room'; return MAT;
}
