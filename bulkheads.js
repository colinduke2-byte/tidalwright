// Tidewright: the forward bulkhead of nine cabins, the wall you look at as you come below, each with one thing to remember her by (cabins.js SPECS,
// cabinfit.js buildFit calls wallOf; built into the cabin's own batch, so none costs a draw call):
//   sloop     a harbour at sunrise painted right across the boards by whoever had her first
//   schooner  the chart room: pigeonholes full of rolled charts, drawers with ring pulls, a sextant on its peg
//   classic   the captain's: a compass rose inlaid in holly, ebony and pearwood between fluted pilasters under a gilt cornice
//   smack     a wall of blue and white tiles behind her stove's pipe, with mugs on their hooks over it
//   lugger    a hard-hat diver's dress hung up to dry: copper helmet and corselet, canvas and red cuffs; pearl shells on the shelf
//   junk      a round lattice window of paper in red lacquer that glows when the lamps are lit
//   cutter    her crew's ropework: white cable laid round the doorway with a Turk's head at each corner, a framed board of knots over the bunk
//   brig      the carving off an older ship's stern: two gilded dolphins and a sun on deep blue
//   barque    the saloon's cottage piano with its brass candle arms, and a great carpet over the bare sole
// A wall is in two parts where the roof steps down (c.chartZ < zf): the step at the height of your eyes, and below it the bulkhead with its doorway.
import * as THREE from 'three';
import { loft, mug, rbox, WOODX, WOODY } from './cabinkit.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), lerp = (a, b, t) => a + (b - a) * t, TAU = Math.PI * 2;
/** Where the dials and the chart hang on each (cabins.js SPECS take these): dials [[x, up from the chart's middle], ..] clock and glass; x + to port. */
export const WALLS = {
  sloop: { chartAt: { x: 0.24, y: 1.2, w: 0.34 }, dials: [[0.15, -0.21], [0.33, -0.21]] },
  schooner: { chartX: 0, chartW: 0.44, dials: [[0.31, 0.095], [0.31, -0.095]] },
  classic: { chartX: 0.485, chartW: 0.32, dials: [[0.755, 0.09], [0.755, -0.09]] },
  smack: { chartX: 0.16, chartW: 0.36, dials: [[0.46, 0.1], [0.46, -0.1]] },
  lugger: { chartAt: { x: -0.06, y: 0.98, w: 0.36 }, dials: [[-0.33, 0.09], [-0.33, -0.09]] },
  junk: { chartX: 0.76, chartW: 0.46, dials: [[-0.78, 0.1], [-0.78, -0.1]] },
};
/** A tube through these points ([x, y, forward of the plane]), r thick: rope, scrollwork. */
const tube = (B, m, pts, r, col, code, n = 30, closed = false, seg = 6) => B.geo(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(([x, y, z]) => V(x, y, -z)), closed), n, r, seg, closed), col, m, code);
/** Carved work: a swelling body along [x, y, half its breadth] in the plane of the wall, k of its breadth proud of it. */
function carved(pts, k = 0.6, n = 5, seg = 10) {
  const c = new THREE.CatmullRomCurve3(pts.map(([x, y, r]) => V(x, y, r))), N = (pts.length - 1) * n, pos = [], ix = [];
  for (let i = 0; i <= N; i++) { const a = c.getPoint(i / N), t = c.getPoint(Math.min(1, i / N + 0.01)).sub(c.getPoint(Math.max(0, i / N - 0.01))), l = Math.hypot(t.x, t.y) || 1, nx = -t.y / l, ny = t.x / l, r = Math.max(0.0005, a.z);
    for (let j = 0; j <= seg; j++) { const q = j / seg * Math.PI; pos.push(a.x + nx * Math.cos(q) * r, a.y + ny * Math.cos(q) * r, -Math.sin(q) * r * k); }
    if (i < N) for (let j = 0; j < seg; j++) { const p = i * (seg + 1) + j, q = p + seg + 1; ix.push(p, p + 1, q, q, p + 1, q + 1); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); g.setIndex(ix); g.computeVertexNormals(); return g;
}

function wall(c) {
  const { B, codes: K } = c, n = V(0, 0, -1);
  return {
    /** A flat piece with these corners ([x, y], in order), d in front of the plane z. */
    poly(z, d, pts, col, cd = K.CLOTH) { for (let i = 1; i < pts.length - 1; i++) B.tri(V(pts[0][0], pts[0][1], z - d), V(pts[i][0], pts[i][1], z - d), V(pts[i + 1][0], pts[i + 1][1], z - d), col, n, n, n, cd); },
    disc(z, d, x, y, r, col, { from = 0, to = TAU, seg = 20, cd = K.CLOTH, r0 = 0 } = {}) {
      for (let i = 0; i < seg; i++) { const a = lerp(from, to, i / seg), b = lerp(from, to, (i + 1) / seg), p = (q, u) => V(x + Math.sin(u) * q, y + Math.cos(u) * q, z - d); if (r0) B.quad(p(r0, a), p(r, a), p(r, b), p(r0, b), col, n, n, n, n, cd); else B.tri(V(x, y, z - d), p(r, a), p(r, b), col, n, n, n, cd); }
    },
    /** A band across the wall from y0 to y1 (numbers, or functions of x), out to half(y) less inset. */
    band(z, d, y0, y1, half, col, cd, n2 = 24) { const f = (q, x) => (typeof q === 'function' ? q(x) : q), lo = typeof y0 === 'function' ? y0(0) : y0, hi = typeof y1 === 'function' ? y1(0) : y1, w = Math.min(half(lo), half(hi)), W0 = half(lo), W1 = half(hi);
      for (let i = 0; i < n2; i++) { const a = i / n2 * 2 - 1, b = (i + 1) / n2 * 2 - 1; B.quad(V(a * W0, f(y0, a * w), z - d), V(b * W0, f(y0, b * w), z - d), V(b * W1, f(y1, b * w), z - d), V(a * W1, f(y1, a * w), z - d), col, n, n, n, n, cd); } },
    /** A raised and fielded panel. */
    panel(z, x0, x1, y0, y1, frame, field, r = 0.05) { const xm = (x0 + x1) / 2, ym = (y0 + y1) / 2, w = x1 - x0, h = y1 - y0; if (w < 0.12 || h < 0.12) return;
      B.box(w, r, 0.014, frame, xm, y0 + r / 2, z - 0.007, 0, 0, 0, WOODX); B.box(w, r, 0.014, frame, xm, y1 - r / 2, z - 0.007, 0, 0, 0, WOODX); B.box(r, h, 0.014, frame, x0 + r / 2, ym, z - 0.0075, 0, 0, 0, WOODY); B.box(r, h, 0.014, frame, x1 - r / 2, ym, z - 0.0075, 0, 0, 0, WOODY);
      B.geo(rbox(w - 2 * r - 0.02, h - 2 * r - 0.02, 0.02, 0.012), field, B.at(xm, ym, z - 0.002), WOODY); },
  };
}

// The lower bulkhead in fielded panels either side of its doorway.
function panelled(c, W, frame, field, y1, skip = null) {
  const { zf, sole, door, xh, B } = c;
  for (const sx of [1, -1]) { const a = sx > 0 ? (door ? door.x1 + 0.06 : 0.02) : (door ? Math.max(0.02, -door.x0 + 0.06) : 0.02), n = 3;
    for (let k = 0; k < n; k++) { const b = Math.min(xh(zf, sole + 0.35), xh(zf, y1)) - 0.02, w = (b - a) / n, x0 = sx * (a + k * w + 0.012), x1 = sx * (a + (k + 1) * w - 0.012); if (skip && skip(Math.abs(x0))) continue; W.panel(zf, Math.min(x0, x1), Math.max(x0, x1), sole + 0.12, y1, frame, field); } }
  void B;
}

const DRAW = {
  sloop(c, W) {
    const { B, zf, sole, xh, xWall, yd, yc, codes: K, COL } = c, z = zf - 0.002, P = K.PBOARD, half = (y) => (y > yd(zf) - 0.001 ? xWall(y, zf) : xh(zf, y)) - 0.012, sea = sole + 0.93, sx = -0.2;
    // the sky in three washes, the sun half up with its rays, a far island, the sea with its crests; painted on the boards, so their seams show through it
    const top = yc - 0.004; W.band(z, 0.002, yd(zf) + 0.004, sea + 0.13, half, '#f3c98d', P, 2); W.band(z, 0.002, sea + 0.13, sea + 0.28, half, '#f2dcae', P, 2); W.band(z, 0.002, sea + 0.28, top, half, '#dfe3cf', P, 2);
    for (let i = 0; i < 9; i++) { const a = (i / 8 - 0.5) * 2.75, w = 0.055; const p = (r, q) => { const X = sx + Math.sin(q) * r, Y = sea + Math.cos(q) * r; return [X, Y]; }; let R = 0.62; for (; R > 0.24; R -= 0.02) { const [X, Y] = p(R, a - w), [X2, Y2] = p(R, a + w); if (Math.max(Y, Y2) < top - 0.01 && Math.max(Math.abs(X), Math.abs(X2)) < half(Math.min(Y, Y2, top)) - 0.005) break; } W.poly(z, 0.003, [p(0.2, a - w * 0.7), p(0.2, a + w * 0.7), p(R, a + w), p(R, a - w)], '#eba24f', P); }
    W.disc(z, 0.0035, sx, sea, 0.165, '#e2683a', { from: -Math.PI / 2, to: Math.PI / 2, seg: 18, cd: P }); W.disc(z, 0.004, sx, sea, 0.135, '#ee8a4a', { from: -Math.PI / 2, to: Math.PI / 2, seg: 18, cd: P });
    W.poly(z, 0.0045, [[-0.6, sea], [-0.42, sea], [-0.45, sea + 0.05], [-0.5, sea + 0.09], [-0.56, sea + 0.075], [-0.6, sea + 0.05]].map(([x, y]) => [Math.max(-half(y), x), y]), '#6f9a7a', P);
    const wv = (y, amp, l, o) => (x) => y + amp * Math.abs(Math.sin((x + o) / l * Math.PI));
    W.band(z, 0.005, sea - 0.13, wv(sea - 0.015, 0.02, 0.11, 0), half, '#4f8f9b', P, 60); W.band(z, 0.006, sea - 0.22, wv(sea - 0.1, 0.022, 0.13, 0.05), half, '#3a7687', P, 60); W.band(z, 0.007, yd(zf) - 0.13, wv(sea - 0.19, 0.024, 0.15, 0.02), half, '#2d6173', P, 60);
    for (const [y, l, o, d] of [[sea - 0.1, 0.13, 0.05, 0.0068], [sea - 0.19, 0.15, 0.02, 0.0078]]) { const f = wv(y, 0.023, l, o); W.band(z, d, (x) => f(x) - 0.007, (x) => f(x) + 0.002, (q) => half(y), '#eef0e2', P, 60); }
    { const x = -0.38, y = sea - 0.055, s = 0.115; W.poly(z, 0.0085, [[x - s * 0.62, y + 0.02], [x + s * 0.7, y + 0.026], [x + s * 0.5, y - 0.02], [x - s * 0.5, y - 0.02]], '#a8402f', P); W.poly(z, 0.0085, [[x + s * 0.08, y + 0.035], [x + s * 0.08, y + 0.2], [x - s * 0.62, y + 0.035]], '#f6efdc', P); W.poly(z, 0.0085, [[x + s * 0.16, y + 0.035], [x + s * 0.66, y + 0.035], [x + s * 0.16, y + 0.165]], '#f6efdc', P); W.poly(z, 0.009, [[x + s * 0.09, y + 0.02], [x + s * 0.14, y + 0.02], [x + s * 0.14, y + 0.215], [x + s * 0.09, y + 0.215]], '#5a3a26', P); }   // herself, going out
    for (const [x, y, k] of [[-0.05, sea + 0.29, 1], [-0.12, sea + 0.34, 0.7], [-0.43, sea + 0.27, 0.8]]) for (const s of [-1, 1]) W.poly(z, 0.0085, [[x, y], [x + s * 0.03 * k, y + 0.018 * k], [x + s * 0.055 * k, y + 0.006 * k], [x + s * 0.03 * k, y + 0.01 * k]], '#4b4a46', P);
    for (const s of [-1, 1]) B.box(0.03, yc - yd(zf), 0.018, COL.wood, s * (half((yc + yd(zf)) / 2) - 0.01), (yc + yd(zf)) / 2, zf - 0.012, 0, 0, s * 0.13, K.PANEL);
  },

  schooner(c, W) {
    const { B, COL, codes: K, chartZ: z, yc, xWall, sole } = c, white = '#efe7d6', oak = '#8e532f';
    // pigeonholes to port of the dials: a case of nine, each with its rolled charts; two drawers under them
    const x0 = 0.42, x1 = xWall(yc - 0.02, z) - 0.03, y1 = yc - 0.025, y0 = y1 - 0.42, d = 0.09, nx = 3, ny = 3, w = (x1 - x0) / nx, h = (y1 - y0) / ny, zc = z - d / 2;
    B.box(x1 - x0, y1 - y0, 0.004, '#4a2c1a', (x0 + x1) / 2, (y0 + y1) / 2, z - 0.004, 0, 0, 0, K.PANEL);
    for (let i = 0; i <= nx; i++) B.box(0.012, y1 - y0 + 0.012, d, oak, x0 + i * w, (y0 + y1) / 2, zc, 0, 0, 0, WOODY); for (let j = 0; j <= ny; j++) B.box(x1 - x0 + 0.012, 0.012, d, oak, (x0 + x1) / 2, y0 + j * h, zc, 0, 0, 0, WOODX);
    const roll = (x, y, r, col, o) => { B.geo(new THREE.CylinderGeometry(r, r, d - 0.01 + o, 10, 1, true).rotateX(Math.PI / 2), '#efe3c6', B.at(x, y, zc - o / 2), K.CLOTH); W.disc(z - d + 0.005 - o, 0, x, y, r, '#d9c79c', { seg: 10 }); W.disc(z - d + 0.0045 - o, 0.0006, x, y, r * 0.55, '#6b5a3a', { seg: 8 }); if (col) B.geo(new THREE.CylinderGeometry(r + 0.0015, r + 0.0015, 0.008, 10, 1, true).rotateX(Math.PI / 2), col, B.at(x, y, z - d - o + 0.013), K.CLOTH); };
    const R = [[0.024, 0.02, 0.017], [0.026, 0.018], [0.019, 0.022, 0.016], [0.03], [0.02, 0.018, 0.021], [0.025, 0.02], [0.022, 0.019, 0.018], [0.02, 0.026], [0.028, 0.017]], RIB = ['#b5382c', null, '#2c5a78', '#c79a3b', null, '#3f6b45'];
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const l = R[(j * nx + i) % R.length]; let x = x0 + i * w + 0.01; l.forEach((r, k) => { if (x + 2 * r > x0 + (i + 1) * w - 0.006) { roll(x0 + (i + 0.5) * w, y0 + j * h + 0.052 + r, r, RIB[(k + i) % 6], 0.012); return; } roll(x + r, y0 + j * h + 0.007 + r, r, RIB[(i * 2 + j + k) % 6], 0.006 + 0.014 * ((i + j + k) % 3)); x += 2 * r + 0.002; }); }
    const dy = y0 - 0.012 - 0.05; for (let k = 0; k < 2; k++) { const dw = (x1 - x0) / 2, x = x0 + (k + 0.5) * dw; B.box(dw - 0.006, 0.09, d - 0.02, oak, x, dy, z - (d - 0.02) / 2, 0, 0, 0, K.PANEL); B.geo(rbox(dw - 0.03, 0.066, 0.01, 0.004), '#a5633a', B.at(x, dy, z - d + 0.018), WOODX); B.geo(new THREE.TorusGeometry(0.014, 0.003, 5, 12), COL.brass, B.at(x, dy - 0.008, z - d + 0.006), K.METAL); B.geo(new THREE.SphereGeometry(0.006, 7, 5), COL.brass, B.at(x, dy + 0.007, z - d + 0.01), K.METAL); }
    // the sextant on its peg beyond the pipe: a brass frame of sixty degrees, its arc, arm, telescope and mirrors
    { const sx = -0.66, sy = yc - 0.13, q = z - 0.03, p = (r, a) => V(sx + Math.sin(a) * r, sy - Math.cos(a) * r, q), r = 0.19; for (const a of [-0.52, 0.52]) B.rod(p(0, a), p(r, a), 0.0055, 0.0055, COL.brass, 6, true); let a0 = -0.6; for (let i = 1; i <= 9; i++) { const a1 = -0.6 + 1.2 * i / 9; B.rod(p(r, a0), p(r, a1), 0.008, 0.008, COL.brass, 6, true); B.rod(p(r - 0.05, a0 * 0.92), p(r - 0.05, a1 * 0.92), 0.004, 0.004, COL.brass, 5); a0 = a1; }
      B.rod(V(sx, sy + 0.01, q - 0.012), p(r + 0.02, 0.18).add(V(0, 0, -0.012)), 0.007, 0.006, '#d5d9dc', 6, true); B.rod(V(sx - 0.09, sy - 0.075, q - 0.028), V(sx + 0.05, sy - 0.05, q - 0.028), 0.014, 0.012, COL.iron, 9, true); B.geo(new THREE.CylinderGeometry(0.018, 0.016, 0.03, 10).rotateZ(Math.PI / 2 + 0.18), COL.brass, B.at(sx - 0.1, sy - 0.077, q - 0.028), K.METAL);
      for (const [dx, dy2, t] of [[0, 0.004, 0.4], [0.062, -0.09, -0.4]]) B.geo(rbox(0.034, 0.034, 0.006, 0.002), '#c4ccd0', B.at(sx + dx, sy + dy2, q - 0.022, 0, t, 0), K.METAL); B.rod(V(sx, sy + 0.012, z), V(sx, sy + 0.012, q - 0.012), 0.006, 0.006, COL.woodDark, 6, true); }
    // the wall between them framed in oak: a head rail with a gilt bead, stiles, and a painted line round the panel the chart hangs on
    { const yb = c.yd(c.zr) + 0.03, w = 2 * xWall(yc - 0.02, z) - 0.02; B.geo(rbox(w, 0.036, 0.026, 0.006), oak, B.at(0, yc - 0.02, z - 0.011), WOODX); B.box(w - 0.02, 0.005, 0.004, '#d6a94c', 0, yc - 0.041, z - 0.02, 0, 0, 0, K.METAL);
      for (const px of [0.395, -0.31]) B.geo(rbox(0.034, yc - yb, 0.022, 0.006), oak, B.at(px, (yc + yb) / 2, z - 0.009), WOODY);
      const l = -0.275, r = 0.36, lo = yb + 0.02, hi = yc - 0.062, line = '#4f7186'; for (const y of [lo, hi]) B.box(r - l, 0.007, 0.003, line, (l + r) / 2, y, z - 0.001, 0, 0, 0, K.PAINT); for (const x of [l, r]) B.box(0.007, hi - lo, 0.003, line, x, (lo + hi) / 2, z - 0.001, 0, 0, 0, K.PAINT); }
    panelled(c, W, white, '#e3dac6', Math.min(sole + 1.02, c.yd(c.zf) - 0.09));
  },

  classic(c, W) {
    const { B, COL, codes: K, chartZ: z, yc, yd, zr, xWall, sole, zf } = c, gilt = '#d6a94c', holly = '#ecd9ac', ebony = '#2a1a14', pear = '#c07a45', y = (yc + yd(zr)) / 2 + 0.005, x = 0, R = 0.235;
    // the inlay: a round of dark walnut, a ring of holly with its thirty-two points, the rose of sixteen, each point half light and half dark
    W.disc(z, 0.003, x, y, R + 0.03, '#4a2417', { seg: 36, cd: K.PAINT }); W.disc(z, 0.0045, x, y, R + 0.026, gilt, { seg: 36, r0: R + 0.018, cd: K.METAL }); W.disc(z, 0.0045, x, y, R, holly, { seg: 36, r0: R - 0.022, cd: K.PAINT });
    for (let i = 0; i < 32; i++) { const a = i / 32 * TAU; W.disc(z, 0.0055, x + Math.sin(a) * (R - 0.011), y + Math.cos(a) * (R - 0.011), i % 4 ? 0.0035 : 0.007, i % 4 ? ebony : '#a03a2a', { seg: i % 4 ? 4 : 8, cd: K.PAINT }); }
    W.disc(z, 0.0045, x, y, R * 0.42, pear, { seg: 28, r0: R * 0.38, cd: K.PAINT });
    const pt = (a, r, w, d, c1, c2) => { const q = (u, s) => [x + Math.sin(u) * s, y + Math.cos(u) * s]; W.poly(z, d, [q(0, 0), q(a - w, r * 0.24), q(a, r)], c1, K.PAINT); W.poly(z, d, [q(0, 0), q(a, r), q(a + w, r * 0.24)], c2, K.PAINT); };
    for (let i = 0; i < 8; i++) pt((i + 0.5) / 8 * TAU, R * 0.62, 0.2, 0.0055, pear, ebony); for (let i = 0; i < 4; i++) pt((i + 0.5) / 4 * TAU, R * 0.8, 0.42, 0.0065, holly, '#8a4a2c'); for (let i = 0; i < 4; i++) pt(i / 4 * TAU, i ? R * 0.96 : R * 1.02, 0.5, 0.0075, i ? '#f2e4c0' : '#d9a94e', i ? ebony : '#a03a2a');
    B.geo(new THREE.SphereGeometry(0.014, 12, 8), gilt, B.at(x, y, z - 0.008, 0, 0, 0, 1, 1, 0.5), K.METAL);
    // fluted pilasters with gilt capitals either side of it and at her starboard end, a gilt cornice of three mouldings over all, dentils under it
    const yt = yc - 0.05, yb = yd(zr) + 0.02; for (const px of [-0.3, 0.285, 0.05 - xWall(yt, z)]) { B.geo(rbox(0.05, yt - yb, 0.022, 0.006), '#8a4a2c', B.at(px, (yt + yb) / 2, z - 0.008), WOODY); for (const k of [-1, 0, 1]) B.box(0.005, yt - yb - 0.1, 0.004, '#4a2417', px + k * 0.013, (yt + yb) / 2, z - 0.0195, 0, 0, 0, K.PAINT); for (const [yy, hh] of [[yt - 0.018, 0.03], [yb + 0.016, 0.026]]) B.geo(rbox(0.064, hh, 0.032, 0.008), gilt, B.at(px, yy, z - 0.011), K.METAL); }
    const w = 2 * xWall(yc - 0.02, z) - 0.02; for (const [dy, h, d] of [[-0.012, 0.022, 0.05], [-0.032, 0.016, 0.034]]) B.geo(rbox(w, h, d, 0.007), dy > -0.02 ? '#7a3f26' : gilt, B.at(0, yc + dy, z - d / 2), dy > -0.02 ? WOODX : K.METAL); for (let i = 0; i < 38; i++) B.box(0.016, 0.014, 0.018, '#8a4a2c', (i / 37 - 0.5) * (w - 0.06), yc - 0.048, z - 0.01, 0, 0, 0, K.PAINT);
    // the chart in a gilt frame
    { const S = c.S, cw = S.chartW, h = cw * 0.72, cy = c.chartY(h), cx = S.chartX; for (const s of [-1, 1]) { B.geo(rbox(cw + 0.05, 0.026, 0.024, 0.008), gilt, B.at(cx, cy + s * (h / 2 + 0.008), z - 0.008), K.METAL); B.geo(rbox(0.026, h + 0.04, 0.024, 0.008), gilt, B.at(cx + s * (cw / 2 + 0.008), cy, z - 0.008), K.METAL); } }
    panelled(c, W, '#6e3520', '#8f4c2e', Math.min(sole + 1.12, yd(zf) - 0.09));
  },

  smack(c, W) {
    const { B, COL, codes: K, chartZ: z, yc, yd, zr, xWall } = c, s = 0.1025, blue = '#31578c', pale = '#6f8fb5', glaze = '#eef0ea';
    // tin-glazed tiles from the chart out to her side, each with its corners and something small in blue: a boat, a fish, a gull, a flower, a mill, a buoy
    const x1 = -0.09, yb = yd(zr) + 0.035, ny = Math.floor((yc - 0.03 - yb) / s), rows = ny, D = 0.004;
    B.box(xWall(yb + ny * s, z) - 0.02 + x1, ny * s + 0.012, 0.006, '#b9b6a6', -(xWall(yb + ny * s, z) - 0.02 - x1) / 2, yb + ny * s / 2, z - 0.003, 0, 0, 0, K.PAINT);
    const G = (cx, cy) => { const p = (l) => l.map(([a, b]) => [cx + a * s, cy + b * s]); return { poly: (l, col = blue) => W.poly(z, D + 0.0052, p(l), col, K.PAINT), dot: (a, b, r, col = blue, o = {}) => W.disc(z, D + 0.0052, cx + a * s, cy + b * s, r * s, col, { seg: 9, cd: K.PAINT, ...o }) }; };
    const M = [
      (g) => { g.poly([[-0.24, -0.1], [0.24, -0.1], [0.15, -0.2], [-0.16, -0.2]]); g.poly([[-0.02, -0.07], [-0.02, 0.26], [-0.22, -0.07]], pale); g.poly([[0.03, -0.07], [0.2, -0.07], [0.03, 0.2]]); },
      (g) => { g.poly([[-0.2, 0], [-0.05, 0.1], [0.12, 0.06], [0.2, 0], [0.12, -0.06], [-0.05, -0.1]]); g.poly([[0.17, 0], [0.29, 0.1], [0.25, 0], [0.29, -0.1]]); g.dot(-0.12, 0.02, 0.02, glaze); },
      (g) => { for (const k of [-1, 1]) g.poly([[0, 0], [k * 0.14, 0.11], [k * 0.28, 0.05], [k * 0.14, 0.06]]); g.poly([[-0.03, 0.01], [0.03, 0.01], [0, -0.07]]); g.poly([[-0.24, -0.18], [0.24, -0.18], [0.24, -0.205], [-0.24, -0.205]], pale); },
      (g) => { for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; g.dot(Math.sin(a) * 0.13, Math.cos(a) * 0.13, 0.07, i % 2 ? pale : blue); } g.dot(0, 0, 0.055, blue); },
      (g) => { g.poly([[-0.09, -0.22], [0.09, -0.22], [0.05, 0.06], [-0.05, 0.06]]); for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + 0.5, q = (r, u) => [Math.sin(u) * r, 0.06 + Math.cos(u) * r]; g.poly([q(0.02, a), q(0.25, a - 0.12), q(0.25, a + 0.12)], pale); } },
      (g) => { g.poly([[-0.13, -0.12], [0.13, -0.12], [0.05, 0.1], [-0.05, 0.1]]); g.dot(0, 0.16, 0.06, pale); g.poly([[-0.25, -0.13], [0.25, -0.13], [0.25, -0.16], [-0.25, -0.16]], pale); } ];
    for (let j = 0; j < rows; j++) for (let i = 0; i < 9; i++) { const x = x1 - (i + 0.5) * s, y = yb + (j + 0.5) * s; if (-x + s / 2 > xWall(y + s / 2, z) - 0.03) break; const k = (i * 7 + j * 5 + (i * j) % 3) % 6;
      B.geo(rbox(s - 0.005, s - 0.005, 0.01, 0.002), (i + j) % 5 === 3 ? '#e3e8e6' : glaze, B.at(x, y, z - D), K.PAINT); const g = G(x, y); M[k](g); for (const a of [-1, 1]) for (const b of [-1, 1]) g.poly([[a * 0.46, b * 0.46], [a * 0.3, b * 0.46], [a * 0.46, b * 0.3]], pale); }
    B.geo(rbox(xWall(yb, z) + x1 - 0.01, 0.03, 0.03, 0.006), '#4e5a3c', B.at(-(xWall(yb, z) - 0.01 - x1) / 2, yb - 0.02, z - 0.012), WOODX); B.geo(rbox(0.03, ny * s + 0.04, 0.024, 0.006), '#4e5a3c', B.at(x1 + 0.014, yb + ny * s / 2, z - 0.01), WOODY);
    // enamel mugs on hooks to port of the dials
    const px = 0.6; for (let k = 0; k < 2; k++) for (let j = 0; j < 2; j++) { const x = px + k * 0.12, y = yc - 0.17 - j * 0.17; if (x + 0.05 > xWall(y, z)) continue; B.rod(V(x, y + 0.07, z), V(x, y + 0.066, z - 0.034), 0.004, 0.004, COL.brass, 5, true); B.rod(V(x, y + 0.066, z - 0.034), V(x, y + 0.08, z - 0.04), 0.004, 0.003, COL.brass, 5, true); mug(B, x, y + 0.018, z - 0.077, ['#f0ece0', '#31578c', '#b5382c', '#f0ece0'][k + 2 * j], 0, 0.95); }
  },

  lugger(c, W) {
    const { B, zf, sole, codes: K, COL, PAL } = c, cu = '#c07a42', br = COL.brass, canvas = '#c9b88e', dark = '#8f7f5a', z = zf - 0.125, x = 0.43, y = sole + 1.36;
    // the dress: canvas body and legs folded over the bunk's head, arms out on a pole, rubber cuffs, the copper corselet with its studs, the helmet on it
    const at = (dx, dy, dz, ...r) => B.at(x + dx, y + dy, z + dz, ...r);
    B.rod(V(x - 0.27, y - 0.045, zf - 0.03), V(x + 0.27, y - 0.045, zf - 0.03), 0.013, 0.013, PAL.trim, 8, true);
    B.geo(loft([[-0.06, 0.13, 0.075, 0, 0.01], [-0.12, 0.165, 0.085, 0, 0.02], [-0.3, 0.155, 0.08, 0, 0.03], [-0.44, 0.145, 0.075, 0, 0.035], [-0.52, 0.16, 0.08, 0, 0.035]], 16), canvas, at(0, 0, 0), K.CLOTH);
    for (const k of [-1, 1]) { B.geo(loft([[-0.5, 0.072, 0.07, k * 0.08, 0.035], [-0.64, 0.066, 0.064, k * 0.085, 0.035], [-0.76, 0.07, 0.066, k * 0.088, 0.035]], 10), canvas, at(0, 0, 0), K.CLOTH);
      const p0 = V(x + k * 0.12, y - 0.1, z + 0.02), p1 = V(x + k * 0.225, y - 0.25, z + 0.03), p2 = V(x + k * 0.235, y - 0.43, z + 0.03); B.rod(p0, p1, 0.056, 0.05, canvas, 9, false, K.CLOTH); B.geo(new THREE.SphereGeometry(0.05, 9, 7), canvas, B.at(p1.x, p1.y, p1.z), K.CLOTH); B.rod(p1, p2, 0.05, 0.043, canvas, 9, false, K.CLOTH); B.rod(p2, V(p2.x, p2.y - 0.045, p2.z), 0.04, 0.034, '#7a2f26', 9, true); }
    for (const [dy, w] of [[-0.31, 0.162], [-0.36, 0.158]]) B.geo(new THREE.TorusGeometry(1, 0.05, 5, 20).rotateX(Math.PI / 2), dark, at(0, dy, 0.031, 0, 0, 0, w, 0.13, 0.085), K.CLOTH);   // the belt
    for (const k of [-1, 1]) B.geo(rbox(0.075, 0.085, 0.03, 0.01), '#6a7074', at(k * 0.055, -0.2, -0.062, 0.05, 0, 0), K.METAL);   // the lead weights on her breast
    B.geo(loft([[-0.105, 0.17, 0.108, 0, 0.01], [-0.095, 0.175, 0.112, 0, 0.01], [-0.06, 0.155, 0.1, 0, 0.005], [-0.02, 0.105, 0.09], [0, 0.082, 0.082], [0.012, 0.09, 0.09], [0.022, 0.09, 0.09]], 20), cu, at(0, 0, 0), K.METAL);
    for (let i = 0; i < 10; i++) { const a = i / 10 * TAU; B.geo(new THREE.SphereGeometry(0.008, 6, 5), br, at(Math.sin(a) * 0.162, -0.083, 0.01 + Math.cos(a) * 0.105), K.METAL); }
    B.geo(loft([[0.02, 0.078, 0.078], [0.035, 0.092, 0.092], [0.07, 0.112, 0.112], [0.12, 0.12, 0.12], [0.17, 0.11, 0.11], [0.21, 0.078, 0.078], [0.23, 0.036, 0.036], [0.234, 0.001, 0.001]], 22), cu, at(0, 0, 0), K.METAL);
    for (const [a, r, dy] of [[Math.PI, 0.05, 0.115], [Math.PI - 1.35, 0.034, 0.12], [Math.PI + 1.35, 0.034, 0.12], [Math.PI, 0.03, 0.2]]) { const up = dy > 0.15 ? 0.85 : 0, n = V(Math.sin(a) * Math.cos(up), Math.sin(up), Math.cos(a) * Math.cos(up)), p = n.clone().multiplyScalar(up ? 0.112 : 0.119), py = up ? 0.12 + p.y : dy, m = (o) => at(p.x * o, up ? 0.12 + p.y * o : py, p.z * o, up, a, 0).clone();
      const M = new THREE.Matrix4().makeRotationY(a).multiply(new THREE.Matrix4().makeRotationX(-up)).setPosition(x + p.x, y + py, z + p.z); void m;
      B.geo(new THREE.TorusGeometry(r, 0.009, 7, 18), br, M, K.METAL); B.geo(new THREE.CircleGeometry(r, 18).translate(0, 0, 0.001), '#22424c', M, K.PAINT); if (r > 0.03) for (const q of [-1, 0, 1]) { B.geo(new THREE.CylinderGeometry(0.0028, 0.0028, 2 * r, 5).translate(q * r * 0.42, 0, 0.008), br, M, K.METAL); if (r > 0.04) B.geo(new THREE.CylinderGeometry(0.0028, 0.0028, 2 * r, 5).rotateZ(Math.PI / 2).translate(0, q * r * 0.42, 0.01), br, M, K.METAL); } }
    // the shelf to starboard: the best shells of ten seasons stood on edge, a tin of buttons either end
    const ys = sole + 1.36, w0 = -0.5, w1 = 0.1, zs = zf - 0.08; B.geo(rbox(w1 - w0, 0.022, 0.15, 0.006), PAL.trim, B.at((w0 + w1) / 2, ys, zs), WOODX); B.geo(rbox(w1 - w0, 0.035, 0.012, 0.004), PAL.trim, B.at((w0 + w1) / 2, ys + 0.026, zs - 0.072), WOODX); for (const q of [w0 + 0.06, w1 - 0.06]) B.box(0.018, 0.09, 0.11, PAL.trim, q, ys - 0.055, zf - 0.06, 0, 0, 0, K.PANEL);
    const shell = (sx, r, a, col) => { for (const [k, cc, d] of [[1, '#8f8672', 0], [0.93, '#efe9df', 0.006], [0.62, col, 0.008], [0.3, '#fbf6ee', 0.01]]) W.disc(zs + 0.03, d, sx, ys + 0.013 + r * 0.98 - (1 - k) * r * 0.55, r * k, cc, { seg: 18, cd: k < 1 ? K.METAL : K.PAINT }); void a; B.box(r * 0.9, 0.014, 0.012, '#cfc6b2', sx, ys + 0.018 + 0.001, zs + 0.026, 0, 0, 0, K.PAINT); };
    shell(-0.36, 0.078, 0, '#d9cfe0'); shell(-0.2, 0.09, 0, '#cfe0dc'); shell(-0.05, 0.07, 0, '#ecd4d0'); for (const [tx, col] of [[-0.46, '#b5483a'], [0.055, '#3f6f93']]) { B.geo(new THREE.CylinderGeometry(0.032, 0.032, 0.09, 12), col, B.at(tx, ys + 0.056, zs - 0.01), K.PAINT); B.geo(new THREE.CylinderGeometry(0.034, 0.034, 0.014, 12), br, B.at(tx, ys + 0.105, zs - 0.01), K.METAL); }
    // her air hose coiled on its peg under the shelf's end
    for (let k = 0; k < 4; k++) B.geo(new THREE.TorusGeometry(0.075 - 0.004 * k, 0.0095, 6, 20), k % 2 ? '#3b3733' : '#4a443d', B.at(-0.49, sole + 1.16 - 0.006 * k, zf - 0.02 - 0.014 * k), K.CLOTH); B.rod(V(-0.49, sole + 1.215, zf), V(-0.49, sole + 1.225, zf - 0.085), 0.009, 0.007, PAL.trim, 7, true);
  },

  junk(c, W) {
    const { B, codes: K, COL, chartZ: z, yc, yd, zr, zf, xWall, door, sole } = c, red = '#a3281f', dark = '#5a1e17', gold = '#d8a93e', y = (yc + yd(zr)) / 2 + 0.005, x = 0, R = Math.min(0.37, (yc - yd(zr)) / 2 - 0.075), d = 0.02;
    // the round window: paper with the ink of a branch on it, a lattice of thin lacquered bars, the lacquer ring with its gilt line
    W.disc(z, 0.003, x, y, R, '#efdcb4', { seg: 40, cd: K.PAPER });
    const chord = (o) => Math.sqrt(Math.max(0, R * R - o * o)), bar = (ax, ay, bx, by, w = 0.009) => B.box(Math.hypot(bx - ax, by - ay), w, 0.012, dark, x + (ax + bx) / 2, y + (ay + by) / 2, z - 0.011, 0, 0, Math.atan2(by - ay, bx - ax), K.PAINT);
    const g = R / 3.2; for (const k of [-2.5, -1.5, 1.5, 2.5]) { const h = chord(k * g); bar(k * g, -h, k * g, h); bar(-h, k * g, h, k * g); }
    for (const [a, b] of [[-0.5, 0.5]]) { for (const q of [a, b]) { for (const s of [-1, 1]) { const h = chord(q * g); bar(q * g, s * 1.5 * g, q * g, s * h); bar(s * 1.5 * g, q * g, s * h, q * g); } } }
    for (const s of [-1, 1]) for (const t of [-1, 1]) { bar(s * 1.5 * g, t * 0.5 * g, s * 0.5 * g, t * 1.5 * g); }   // the clear middle, its corners cut
    { const ink = '#3a302a', br = (l, w) => { for (let i = 1; i < l.length; i++) { const [ax, ay] = l[i - 1], [bx, by] = l[i]; B.box(Math.hypot(bx - ax, by - ay) * g * 1.06, w * (1.1 - i / l.length * 0.6), 0.001, ink, x + (ax + bx) / 2 * g, y + (ay + by) / 2 * g, z - 0.0045, 0, 0, Math.atan2(by - ay, bx - ax), K.PAPER); } };
      br([[-1.3, -1], [-0.7, -0.45], [-0.2, -0.3], [0.35, 0.25], [0.7, 0.85]], 0.014); br([[-0.2, -0.3], [0.5, -0.45], [1.05, -0.2]], 0.009); br([[0.35, 0.25], [0.2, 0.8]], 0.007); for (const [a, b] of [[0.7, 0.9], [0.45, 0.6], [1.05, -0.15], [0.6, -0.5], [0.2, 0.85], [-0.4, -0.15], [0.05, 0.1]]) { for (let k = 0; k < 5; k++) { const u = k / 5 * TAU; W.disc(z, 0.005, x + a * g + Math.sin(u) * 0.011, y + b * g + Math.cos(u) * 0.011, 0.0085, '#c2483c', { seg: 6, cd: K.PAPER }); } } }
    B.geo(new THREE.TorusGeometry(R + 0.022, 0.03, 8, 48), red, B.at(x, y, z - d + 0.006), K.PAINT); B.geo(new THREE.TorusGeometry(R + 0.022, 0.006, 5, 48), gold, B.at(x, y, z - d - 0.024), K.METAL); B.geo(new THREE.TorusGeometry(R - 0.008, 0.007, 5, 48), dark, B.at(x, y, z - d + 0.004), K.PAINT);
    for (let i = 0; i < 4; i++) { const a = (i + 0.5) / 4 * TAU, q = R + 0.022; B.geo(new THREE.CylinderGeometry(0.02, 0.02, 0.012, 10).rotateX(Math.PI / 2), gold, B.at(x + Math.sin(a) * q, y + Math.cos(a) * q, z - d - 0.026), K.METAL); }
    // lacquer posts either side of it and a carved head rail with key-pattern panels; a red frame round the doorway below
    const yt = yc - 0.035, yb = yd(zr) + 0.02, w = 2 * xWall(yc - 0.02, z) - 0.02; B.geo(rbox(w, 0.05, 0.035, 0.008), red, B.at(0, yc - 0.028, z - 0.014), K.PAINT); B.box(w - 0.02, 0.006, 0.004, gold, 0, yc - 0.046, z - 0.033, 0, 0, 0, K.METAL); B.geo(rbox(w + 0.1, 0.045, 0.035, 0.008), red, B.at(0, yb + 0.002, z - 0.014), K.PAINT); B.box(w, 0.006, 0.004, gold, 0, yb + 0.014, z - 0.033, 0, 0, 0, K.METAL);
    for (const px of [-(R + 0.085), R + 0.085, 1.045, -1.045]) if (Math.abs(px) + 0.03 < xWall(yt, z)) { B.geo(rbox(0.042, yt - yb, 0.032, 0.008), red, B.at(px, (yt + yb) / 2, z - 0.013), K.PAINT); for (const e of [yt - 0.035, yb + 0.05]) B.geo(rbox(0.05, 0.016, 0.04, 0.005), gold, B.at(px, e, z - 0.014), K.METAL); }
    if (door) { for (const px of [door.x0 - 0.026, door.x1 + 0.026]) B.geo(rbox(0.058, door.y1 - door.y0 + 0.05, 0.05, 0.008), red, B.at(px, (door.y0 + door.y1) / 2, zf - 0.02), K.PAINT);
      const fret = (x0, x1, y0, y1) => { const w2 = x1 - x0, h2 = y1 - y0, b = (px, py, l, hh) => B.box(l, hh, 0.012, red, x0 + px * w2, y0 + py * h2, zf - 0.008, 0, 0, 0, K.PAINT), t = 0.013; B.box(w2, h2, 0.003, '#d9b983', (x0 + x1) / 2, (y0 + y1) / 2, zf - 0.003, 0, 0, 0, K.CLOTH); b(0.5, 0, w2, t); b(0.5, 1, w2, t); b(0, 0.5, t, h2); b(1, 0.5, t, h2); b(0.5, 0.2, w2 * 0.7, t); b(0.5, 0.8, w2 * 0.7, t); b(0.15, 0.5, t, h2 * 0.62); b(0.85, 0.5, t, h2 * 0.62); b(0.5, 0.38, w2 * 0.42, t); b(0.5, 0.62, w2 * 0.42, t); b(0.29, 0.5, t, h2 * 0.26); b(0.71, 0.5, t, h2 * 0.26); };
      const y1 = Math.min(yd(zf) - 0.11, sole + 1.05), y0 = y1 - 0.34; for (const [a, b] of [[door.x1 + 0.1, door.x1 + 0.5], [door.x1 + 0.54, door.x1 + 0.94], [door.x0 - 0.5, door.x0 - 0.1]]) if (Math.max(Math.abs(a), Math.abs(b)) < c.xh(zf, y0) - 0.02) fret(a, b, y0, y1); }
    void COL;
  },

  cutter(c, W) {
    const { B, COL, codes: K, zf, xh, door, sole } = c, z = zf - 0.004, rope = '#efe6cf', R = 0.0165;
    // cable round the doorway: the lay of its strands in beads set aslant, a Turk's head at each corner
    const cable = (ax, ay, bx, by, r = R) => { const l = Math.hypot(bx - ax, by - ay), n = Math.round(l / (r * 1.3)), a = Math.atan2(by - ay, bx - ax), g = new THREE.SphereGeometry(1, 6, 4); for (let i = 0; i < n; i++) { const u = (i + 0.5) / n; B.geo(g.clone(), rope, B.at(lerp(ax, bx, u), lerp(ay, by, u), z - r * 0.7, 0, 0, a + 0.62, r * 1.32, r * 0.72, r), K.CLOTH); } };
    const turk = (x, y, r, tr, z0 = z) => { const p = []; for (let i = 0; i < 30; i++) { const a = i / 30 * 3 * TAU, q = r * (1 + 0.3 * Math.cos(a * 4 / 3)); p.push([Math.sin(a) * q, Math.cos(a) * q, tr * (1 + 0.8 * Math.sin(a * 8 / 3))]); } tube(B, B.at(x, y, z0), p, tr, rope, K.CLOTH, 84, true, 5); };
    if (door) { const x0 = door.x0 - 0.028, x1 = door.x1 + 0.028, y0 = Math.max(door.y0, sole + 0.05), y1 = door.y1 + 0.03; cable(x0, y0, x0, y1 - 0.045); cable(x1, y0, x1, y1 - 0.045); cable(x0 + 0.045, y1, x1 - 0.045, y1); for (const x of [x0, x1]) { turk(x, y1, 0.034, 0.0075); W.disc(z, 0.004, x, y1, 0.022, '#22405c', { seg: 12 }); } }
    // the board of knots over the head of the bunk: blue baize in a varnished frame, six knots in white line
    const x0 = (door ? door.x1 : 0.4) + 0.1, y0 = 0.2, y1 = 0.575, x1 = Math.min(xh(zf, y0), xh(zf, y1)) - 0.05, xm = (x0 + x1) / 2, ym = (y0 + y1) / 2, w = x1 - x0, h = y1 - y0, oak = '#c08a4e';
    B.box(w, h, 0.01, '#22405c', xm, ym, z - 0.004, 0, 0, 0, K.CLOTH); for (const s of [-1, 1]) { B.geo(rbox(w + 0.03, 0.03, 0.026, 0.008), oak, B.at(xm, ym + s * h / 2, z - 0.012), WOODX); B.geo(rbox(0.03, h + 0.03, 0.026, 0.008), oak, B.at(xm + s * w / 2, ym, z - 0.012), WOODY); }
    const s = Math.min(w / 6.6, h / 4.6), zb = z - 0.0095, r = s * 0.115, at = (i, j) => B.at(xm + (1 - i) * w * 0.315, ym + (0.5 - j) * h * 0.47, zb), kn = (i, j, p, o = {}) => tube(B, at(i, j), p.map(([x, y, q = 0]) => [x * s * 0.86, y * s * 0.86, r * (1 + q)]), o.r || r, o.col || rope, K.CLOTH, o.n || 44, o.closed || false, 6);
    kn(0, 0, [[-1.05, 0], [-0.45, -0.08, 0], [0.05, -0.02, -0.2], [0.55, 0.42], [0.88, 0], [0.55, -0.42], [0, 0, 1.6], [-0.5, 0.42], [-0.8, 0.06, 0.2], [-0.52, -0.38, 1], [0.02, -0.24, 0.2], [0.5, -0.02, -0.1], [1.05, 0.04, 1.6]]);   // figure of eight
    kn(1, 0, [[-1.05, 0.2], [-0.3, 0.22, 1.7], [0.25, 0.24, -0.1], [0.5, 0], [0.25, -0.24, 1.7], [-0.3, -0.22, -0.1], [-1.05, -0.2]]); kn(1, 0, [[1.05, 0.2], [0.3, 0.32, 1.6], [-0.25, 0.34, 0], [-0.5, 0, 0.6], [-0.25, -0.34, 1.6], [0.3, -0.32, 0], [1.05, -0.2]], { col: '#d8c49a' });   // reef knot
    kn(2, 0, [[0, 1], [0, 0.3, 1.6], [-0.32, -0.25], [-0.36, -0.8], [0, -1], [0.36, -0.8], [0.32, -0.25], [0.06, 0.12, -0.1], [-0.24, 0.36, 0.4], [0, 0.6, -0.1], [0.24, 0.36, 0.6], [0.06, 0.04, 1.7], [-0.04, -0.45, 0.2]]);   // bowline
    { const m = at(0, 1).clone(); B.geo(new THREE.CylinderGeometry(s * 0.17, s * 0.17, s * 1.9, 12).rotateZ(Math.PI / 2).translate(0, 0, -s * 0.2), COL.brass, m, K.METAL); const q = (x, y, d) => [x, y, d]; kn(0, 1, [q(0.2, -0.95, 0.4), q(0.2, -0.2, 2.6), q(0.16, 0.12, 3.6), q(0.12, 0.36, 1), q(-0.2, 0, -0.6), q(-0.46, -0.34, 1), q(0, 0, 5.4), q(0.46, 0.34, 1), q(0.1, 0, -0.6), q(-0.16, -0.36, 1), q(-0.18, -0.1, 3.4), q(-0.2, 0.2, 2.8), q(-0.2, 0.95, 0.4)], { n: 60 }); }   // clove hitch on a brass bar
    { const m = at(1, 1).clone(), v = new THREE.Vector3().setFromMatrixPosition(m); turk(v.x, v.y, s * 0.56, r, zb); }   // Turk's head
    { const m = at(2, 1).clone(); for (const [a, b] of [[0, 0], [Math.PI / 2, 0], [0, Math.PI / 2]]) for (const o of [-1, 0, 1]) B.geo(new THREE.TorusGeometry(s * (0.4 - 0.04 * Math.abs(o)), r * 0.95, 5, 18).translate(0, 0, o * r * 1.8).rotateX(a).rotateY(b).translate(0, -s * 0.12, -s * 0.36), rope, m, K.CLOTH); B.geo(new THREE.SphereGeometry(s * 0.36, 10, 8).translate(0, -s * 0.12, -s * 0.36), '#b9a981', m, K.CLOTH); kn(2, 1, [[0, 0.3, 2], [0.04, 0.6, 1], [-0.03, 1, 0]]); }   // monkey's fist
  },

  brig(c, W) {
    const { B, codes: K, zf, xh, door, sole } = c, gilt = '#dcae4c', deep = '#1d3a5c', z = zf - 0.004;
    const k = BRIG_BOARD, x = k.x, y = sole + k.y, s = k.s, m = B.at(x, y, z - 0.024, 0, 0, 0, s, s, s), P = (l) => l.map(([a, b]) => [x + a * s, y + b * s]), zp = z - 0.024;
    // the board: deep blue, its top edge rising to the middle, a gilt bead all round and a scroll at each end
    const edge = []; for (let i = 0; i <= 20; i++) { const u = i / 10 - 1; edge.push([u, 0.3 + 0.13 * Math.cos(u * Math.PI / 2) ** 2]); } for (let i = 0; i <= 20; i++) { const u = 1 - i / 10; edge.push([u, -0.27 - 0.05 * Math.cos(u * Math.PI / 2) ** 2]); }
    { const sh = new THREE.Shape(edge.map(([a, b]) => new THREE.Vector2(a, b))), g = new THREE.ExtrudeGeometry(sh, { depth: 0.022 / s, bevelEnabled: false }); B.geo(g, deep, m, K.PAINT); tube(B, m, edge.map(([a, b]) => [a, b, 0.004]), 0.017, gilt, K.METAL, 90, true, 6); }
    for (const t of [-1, 1]) { const p = []; for (let i = 0; i <= 16; i++) { const a = i / 16 * TAU * 1.35, r = 0.125 * (1 - i / 16 * 0.8); p.push([t * (1.02 + Math.sin(a) * r * 0.8), 0.02 - Math.cos(a) * r * 1.5 + 0, 0.012]); } tube(B, m, p, 0.024, gilt, K.METAL, 44, false, 6); }
    // the sun: a round face with a rim, sixteen rays, straight and flaming by turns
    for (let i = 0; i < 16; i++) { const a = i / 16 * TAU, big = i % 2 === 0, r = big ? 0.27 : 0.215, q = (u, l) => [Math.sin(u) * l, 0.045 + Math.cos(u) * l], w = 0.15; if (big) B.geo(carved([[...q(a, 0.12), 0.02], [...q(a, 0.19), 0.018], [...q(a, r), 0.001]], 1, 3, 4), gilt, m, K.METAL); else B.geo(carved([[...q(a, 0.12), 0.018], [...q(a + w * 0.5, 0.165), 0.014], [...q(a - w * 0.35, 0.19), 0.01], [...q(a + 0.05, r), 0.001]], 1, 3, 4), '#c9963c', m, K.METAL); }
    B.geo(new THREE.SphereGeometry(0.118, 20, 12).scale(1, 1, 0.42).translate(0, 0.045, 0), '#e6bd62', m, K.METAL); B.geo(new THREE.TorusGeometry(0.122, 0.012, 6, 28).translate(0, 0.045, -0.008), gilt, m, K.METAL);
    { const f = (a, b, r, rx = 1) => B.geo(new THREE.SphereGeometry(r, 8, 6).scale(rx, 1, 0.6).translate(a, 0.045 + b, -0.047 + 0.12 * (a * a + b * b) * 10), '#6d4718', m, K.PAINT); f(0.04, 0.024, 0.0085); f(-0.04, 0.024, 0.0085); for (const t of [-1, 1]) tube(B, m, [[t * 0.018, 0.092, 0.05], [t * 0.042, 0.1, 0.045], [t * 0.066, 0.09, 0.036]], 0.0055, '#c9963c', K.METAL, 8); B.geo(carved([[0, 0.08, 0.004], [0, 0.05, 0.009], [0, 0.034, 0.013], [0, 0.026, 0.004]], 1.2, 3, 6).translate(0, 0, -0.046), '#e6bd62', m, K.METAL); tube(B, m, [[-0.036, 0.004, 0.046], [0, -0.012, 0.05], [0.036, 0.004, 0.046]], 0.005, '#6d4718', K.PAINT, 10); }
    // the dolphins, one either side, heads down to the sun and tails thrown up behind, in the old carvers' way: scales of light on the back, a leafy tail
    for (const t of [-1, 1]) { const T = (l) => l.map(([a, b, r]) => [t * a, b, r]), g = (l, col, kk = 0.62) => B.geo(fix(carved(T(l), kk), t), col, m, K.METAL);
      g([[0.27, -0.17, 0.012], [0.33, -0.15, 0.03], [0.4, -0.1, 0.068], [0.49, 0, 0.082], [0.58, 0.1, 0.07], [0.69, 0.14, 0.052], [0.78, 0.09, 0.036], [0.82, 0, 0.024], [0.86, -0.07, 0.018]], gilt);
      g([[0.27, -0.2, 0.008], [0.33, -0.19, 0.016], [0.39, -0.165, 0.02], [0.44, -0.12, 0.006]], '#c9963c', 0.8);   // the lower jaw
      g([[0.47, 0.06, 0.02], [0.5, 0.14, 0.018], [0.56, 0.21, 0.012], [0.64, 0.24, 0.002]], '#c9963c', 0.8); g([[0.5, -0.07, 0.022], [0.56, -0.13, 0.02], [0.64, -0.16, 0.002]], '#c9963c', 0.8);   // fins
      g([[0.85, -0.05, 0.016], [0.9, -0.13, 0.026], [0.86, -0.2, 0.016], [0.78, -0.21, 0.002]], gilt, 0.8); g([[0.86, -0.05, 0.016], [0.93, -0.08, 0.026], [0.95, 0.02, 0.016], [0.91, 0.1, 0.002]], gilt, 0.8);   // the tail in two leaves
      B.geo(new THREE.SphereGeometry(0.013, 8, 6).translate(t * 0.405, -0.075, -0.043), '#3a2410', m, K.PAINT); tube(B, m, T([[0.38, -0.055, 0.044], [0.4, -0.05, 0.05], [0.43, -0.063, 0.052]]), 0.006, '#e6bd62', K.METAL, 8);
      for (let i = 0; i < 3; i++) tube(B, m, T([[0.3 + i * 0.2, -0.235, 0], [0.35 + i * 0.2, -0.215, 0.004], [0.4 + i * 0.2, -0.24, 0]]), 0.011, '#dfe7e4', K.PAINT, 8, false, 5); }   // the sea under them
    void W; void P; void zp; void xh; void door;
  },

  barque(c, W, out) {
    const { B, COL, codes: K, zf, sole, door } = c, rose = '#4b2116', dark = '#32150e', x = Math.max(1.5, door ? door.x1 + 0.6 : 1.5), hw = 0.47, zb = zf - 0.02, zc = zb - 0.17, zk = zb - 0.34;
    // the cottage piano: case, lid, key bed on two turned trusses, keys, a front of pleated silk behind fretwork, music on the desk, candle arms, pedals
    B.geo(rbox(2 * hw, 0.09, 0.36, 0.01), dark, B.at(x, sole + 0.055, zc), WOODX); B.geo(rbox(2 * hw - 0.02, 1.02, 0.32, 0.008), rose, B.at(x, sole + 0.6, zc), WOODY); B.geo(rbox(2 * hw + 0.05, 0.03, 0.4, 0.008), dark, B.at(x, sole + 1.125, zc - 0.01), WOODX);
    for (const s of [-1, 1]) { B.box(0.035, 1.0, 0.03, dark, x + s * (hw - 0.03), sole + 0.6, zk + 0.008, 0, 0, 0, WOODY); B.geo(loft([[0.1, 0.034, 0.034], [0.14, 0.022, 0.022], [0.3, 0.036, 0.036], [0.45, 0.026, 0.026], [0.6, 0.042, 0.042], [0.65, 0.046, 0.046]], 10), dark, B.at(x + s * (hw - 0.05), sole, zk - 0.15), K.PANEL); B.geo(rbox(0.09, 0.09, 0.2, 0.01), dark, B.at(x + s * (hw - 0.045), sole + 0.055, zk - 0.09), K.PANEL); B.geo(rbox(0.05, 0.1, 0.23, 0.016), rose, B.at(x + s * (hw - 0.025), sole + 0.735, zk - 0.11), K.PANEL); }
    B.geo(rbox(2 * hw, 0.045, 0.24, 0.008), rose, B.at(x, sole + 0.668, zk - 0.11), WOODX);
    { const w = 2 * hw - 0.1, n = 38, yk = sole + 0.7, z0 = zk - 0.2; B.geo(rbox(w, 0.022, 0.16, 0.003), '#f1ead8', B.at(x, yk, z0 + 0.08), K.PAINT); const up = V(0, 1, 0); for (let i = 1; i < n; i++) { const a = x - w / 2 + w * i / n; B.quad(V(a - 0.0011, yk + 0.0118, z0), V(a - 0.0011, yk + 0.0118, z0 + 0.16), V(a + 0.0011, yk + 0.0118, z0 + 0.16), V(a + 0.0011, yk + 0.0118, z0), '#8d8674', up, up, up, up, K.PAINT); if ([0, 1, 3, 4, 5].includes((n - i) % 7)) B.box(0.012, 0.014, 0.095, '#191513', a, yk + 0.018, z0 + 0.11, 0, 0, 0, K.PAINT); } B.box(w, 0.012, 0.004, '#8f2a26', x, yk + 0.018, zk - 0.006, 0, 0, 0, K.CLOTH); }
    const pan = (y0, y1, x0, x1, silk) => { const xm = (x0 + x1) / 2, ym = (y0 + y1) / 2, w = x1 - x0, h = y1 - y0, zf2 = zb - 0.33; for (const s of [-1, 1]) { B.geo(rbox(w, 0.028, 0.014, 0.004), dark, B.at(xm, ym + s * (h / 2 - 0.014), zf2 - 0.004), WOODX); B.geo(rbox(0.028, h, 0.014, 0.004), dark, B.at(xm + s * (w / 2 - 0.014), ym, zf2 - 0.004), WOODY); } if (!silk) return; const n = 22; for (let i = 0; i < n; i++) { const a = x0 + 0.028 + (w - 0.056) * i / n, b = x0 + 0.028 + (w - 0.056) * (i + 1) / n, nn = V(i % 2 ? 0.45 : -0.45, 0, -1).normalize(); B.quad(V(a, y0 + 0.028, zf2 - (i % 2 ? 0.006 : 0.001)), V(b, y0 + 0.028, zf2 - (i % 2 ? 0.001 : 0.006)), V(b, y1 - 0.028, zf2 - (i % 2 ? 0.001 : 0.006)), V(a, y1 - 0.028, zf2 - (i % 2 ? 0.006 : 0.001)), silk, nn, nn, nn, nn, K.CLOTH); }
      for (let i = 0; i < 5; i++) { const q = x0 + w * (i + 0.5) / 5, g = new THREE.TorusGeometry(Math.min(h * 0.27, w * 0.085), 0.0055, 5, 18); B.geo(g, '#b98a3c', B.at(q, ym, zf2 - 0.01), K.METAL); } };
    pan(sole + 0.79, sole + 1.1, x - hw + 0.05, x + hw - 0.05, '#a83a30'); pan(sole + 0.13, sole + 0.62, x - hw + 0.05, x + hw - 0.05, null);
    { const y = sole + 0.93, zz = zk - 0.032, d = V(0, 0.12, -1).normalize(); B.box(0.42, 0.014, 0.045, dark, x, sole + 0.8, zz + 0.008, 0, 0, 0, WOODX); for (const s of [-1, 1]) { const at = (u, v, o) => V(x + s * (0.004 + u * 0.165), y - 0.115 + v * 0.235, zz + v * 0.025 - 0.006 * Math.sin(u * Math.PI) - o); B.quad(at(0, 0, 0), at(1, 0, 0), at(1, 1, 0), at(0, 1, 0), '#f4ecd6', d, d, d, d, K.CLOTH); for (let r = 0; r < 5; r++) for (let l = 0; l < 3; l++) { const v = 0.14 + r * 0.17 + l * 0.026; B.quad(at(0.1, v, 0.009), at(0.92, v, 0.009), at(0.92, v + 0.008, 0.009), at(0.1, v + 0.008, 0.009), '#5a5348', d, d, d, d, K.PAINT); } for (let q = 0; q < 14; q++) { const v = 0.145 + (q % 5) * 0.17 + ((q * 7) % 4) * 0.013, u = 0.18 + ((q * 5) % 14) / 14 * 0.7; B.quad(at(u, v, 0.01), at(u + 0.035, v, 0.01), at(u + 0.035, v + 0.025, 0.01), at(u, v + 0.025, 0.01), '#2a2622', d, d, d, d, K.PAINT); } } }
    for (const s of [-1, 1]) { const m = B.at(x + s * (hw - 0.11), sole + 0.93, zk + 0.004); B.geo(new THREE.CylinderGeometry(0.026, 0.03, 0.012, 12).rotateX(Math.PI / 2), COL.brass, m, K.METAL); tube(B, m, [[0, 0, 0.004], [s * 0.012, -0.034, 0.05], [s * 0.03, -0.03, 0.1], [s * 0.034, 0.012, 0.118]], 0.0055, COL.brass, K.METAL, 14); B.geo(loft([[0.012, 0.008, 0.008], [0.02, 0.034, 0.034], [0.026, 0.036, 0.036], [0.027, 0.012, 0.012], [0.05, 0.013, 0.013]], 12).translate(s * 0.034, 0, -0.118), COL.brass, m, K.METAL); B.geo(new THREE.CylinderGeometry(0.0095, 0.0105, 0.095, 10).translate(s * 0.034, 0.092, -0.118), '#f3ead2', m, K.PAINT); B.geo(new THREE.CylinderGeometry(0.0015, 0.0015, 0.012, 4).translate(s * 0.034, 0.145, -0.118), '#2a2420', m, K.PAINT); }
    for (const s of [-1, 1]) B.geo(rbox(0.035, 0.012, 0.09, 0.005), COL.brass, B.at(x + s * 0.045, sole + 0.05, zk - 0.05), K.METAL);
    { const m = B.at(x + 0.3, sole + 1.14, zc); B.geo(new THREE.CylinderGeometry(0.018, 0.052, 0.17, 4, 1).rotateY(Math.PI / 4).translate(0, 0.085, 0), '#7a4022', m, K.PANEL); B.box(0.004, 0.13, 0.002, COL.brass, x + 0.3, sole + 1.225, zc - 0.036, 0.2, 0, 0.16, K.METAL); }   // a metronome
    // her stool, its round seat in red plush
    { const zs = zk - 0.5, m = B.at(x, sole + 0.012, zs); B.geo(loft([[0.44, 0.15, 0.15], [0.455, 0.168, 0.168], [0.49, 0.168, 0.168], [0.515, 0.14, 0.14], [0.522, 0.001, 0.001]], 18), '#a83a30', m, K.CLOTH); B.geo(new THREE.CylinderGeometry(0.172, 0.165, 0.03, 18).translate(0, 0.435, 0), dark, m, K.PANEL); B.geo(loft([[0.16, 0.03, 0.03], [0.22, 0.045, 0.045], [0.32, 0.026, 0.026], [0.42, 0.04, 0.04]], 10), dark, m, K.PANEL); for (let i = 0; i < 3; i++) { const a = i / 3 * TAU + 0.5; tube(B, m, [[0, 0.2, 0], [Math.sin(a) * 0.09, 0.19, Math.cos(a) * 0.09], [Math.sin(a) * 0.15, 0.08, Math.cos(a) * 0.15], [Math.sin(a) * 0.2, 0.012, Math.cos(a) * 0.2]], 0.017, dark, K.PANEL, 10); } out && out.blocks.push({ x0: x - 0.22, x1: x + 0.22, z0: zs - 0.22, z1: zs + 0.22 }); }
    // the carpet: madder field, a wide blue border between cream guards, a stepped medallion and corners, a fringe at each end; laid flat, piece on piece
    { const X = 1.52, z0 = 0.82, z1 = 4.42, zm = (z0 + z1) / 2, H = (z1 - z0) / 2, up = V(0, 1, 0), red = '#93312a', navy = '#27405e', cream = '#e6d5ab', gold = '#c8923f', sage = '#6f8a72', lay = (n, pts, col) => { const y = sole + 0.006 + n * 0.0014, q = pts.map(([a, b]) => V(a, y, zm + b)); for (let i = 1; i < q.length - 1; i++) { const f = (q[i].z - q[0].z) * (q[i + 1].x - q[0].x) - (q[i].x - q[0].x) * (q[i + 1].z - q[0].z) > 0; B.tri(q[0], f ? q[i] : q[i + 1], f ? q[i + 1] : q[i], col, up, up, up, K.CLOTH); } }, sq = (n, a, b, col, cx = 0, cz = 0) => lay(n, [[cx - a, cz - b], [cx + a, cz - b], [cx + a, cz + b], [cx - a, cz + b]], col), dia = (n, a, b, col, cx = 0, cz = 0) => lay(n, [[cx - a, cz], [cx, cz - b], [cx + a, cz], [cx, cz + b]], col);
      sq(0, X, H, red); sq(1, X - 0.05, H - 0.05, cream); sq(2, X - 0.08, H - 0.08, navy); sq(3, X - 0.34, H - 0.34, cream); sq(4, X - 0.37, H - 0.37, red);
      const fx = X - 0.21, fz = H - 0.21, nx = 9, nz = 13; for (let i = 0; i < nx; i++) for (const s of [-1, 1]) { const q = (i / (nx - 1) * 2 - 1) * fx, a = i % 2; dia(3, 0.1, 0.085, a ? red : gold, q, s * fz); dia(4, 0.05, 0.042, cream, q, s * fz); } for (let i = 1; i < nz - 1; i++) for (const s of [-1, 1]) { const q = (i / (nz - 1) * 2 - 1) * fz, a = i % 2; dia(3, 0.085, 0.1, a ? red : gold, s * fx, q); dia(4, 0.042, 0.05, cream, s * fx, q); }
      const step = (n, a, b, col) => { for (let i = 0; i < 6; i++) { const u = (i + 1) / 6; sq(n + i * 0.02, a * (1.12 - u), b * u, col); } }; step(5, 0.72, 0.98, cream); step(6, 0.67, 0.92, navy); step(7, 0.47, 0.64, gold); step(8, 0.42, 0.58, red); dia(9, 0.25, 0.36, cream); dia(10, 0.2, 0.29, sage); dia(11, 0.09, 0.13, gold); for (const s of [-1, 1]) { dia(5, 0.1, 0.13, gold, 0, s * 1.19); dia(6, 0.055, 0.075, navy, 0, s * 1.19); dia(7, 0.08, 0.11, cream, 0, s * 0.72); }
      for (const a of [-1, 1]) for (const b of [-1, 1]) { for (let i = 0; i < 4; i++) { const u = (4 - i) / 4 * 0.42, v = (i + 1) / 4 * 0.52; sq(5 + i * 0.02, u / 2, v / 2, sage, a * (X - 0.37 - u / 2), b * (H - 0.37 - v / 2)); } dia(6, 0.07, 0.09, cream, a * (X - 0.49), b * (H - 0.52)); }
      for (const s of [-1, 1]) for (let i = 0; i < 52; i++) { const q = (i + 0.5) / 52 * 2 * X - X, j = 0.012 * Math.sin(i * 2.4); lay(0, [[q - 0.012, s * H], [q + 0.012, s * H], [q + 0.006 + j, s * (H + 0.075)], [q - 0.006 + j, s * (H + 0.075)]], '#e9ddbd'); } }
    void W;
  },
};
/** Where the brigantine's carving hangs (x to port, y over the sole) and how big it is (half its breadth). */
const BRIG_BOARD = { x: 1.53, y: 1.14, s: 0.5 };
const fix = (g, t) => { if (t > 0) return g; const i = g.index; for (let k = 0; k < i.count; k += 3) { const a = i.getX(k + 1); i.setX(k + 1, i.getX(k + 2)); i.setX(k + 2, a); } g.computeVertexNormals(); return g; };   // (a mirrored piece turned right way out)
/** Builds boat id's wall into her cabin's batch (tag 'cabin-wall'). */
export function wallOf(id, c, out) { const f = DRAW[id]; if (!f) return false; c.B.tag('cabin-wall'); f(c, wall(c), out); return true; }
