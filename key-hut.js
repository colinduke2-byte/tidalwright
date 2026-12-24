// The hut on Driftwood Key, above the campfire where every game begins: one boarded room on driftwood poles under a deep thatch, its gable to the
// jetty, the door hooked open on a bunk and a shelf, a porch with a rail and a ladder. world.js addHut puts it down (its place, floor, solid parts and
// the sea chest beside it are as they were); it is written into the island's one mesh of props, so it costs no draw call. The porch lamp and the
// lit panes of the two side windows are sky.js's own (right porch post, 1.05 m over the floor; panes 0.78 x 0.66 at 1.84 m out).
import * as THREE from 'three';
import * as Kit from './town-kit.js';
import { houseCourses, houseBoards, houseReveal, houseLog, houseLash, HC } from './home-look.js';

const { lin, hash, PAL } = Kit, mulc = (a, k) => a.map((v) => v * k), mixc = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const HW = 1.8, HD = 1.6, WALL = 2.35, EAVE = 0.55, SL = 0.74, FRONT = 0.75, BACK = 0.42;   // half breadth and depth of the room, wall height at the sides, the thatch over them, its fall, how far it reaches over the porch and the back
/** b: world.js's Builder; fl: the floor (m); H(x, z): the ground; ry: the way the door looks. */
export function keyHut(b, hx, hz, fl, ry, H) {
  const P = new Kit.Poly(b), seed = 23, a = HW + EAVE, yE = WALL - EAVE * SL, top = (u) => yE + (a - Math.abs(u)) * SL - 0.03, ridge = yE + a * SL, xl = [-HD - BACK, HD + FRONT];
  const gy = (x, z) => H(hx + x * Math.cos(ry) + z * Math.sin(ry), hz - x * Math.sin(ry) + z * Math.cos(ry)) - fl, drift = (u, i) => mulc(mixc(mixc(HC.grey, lin('#a57f5a'), 0.3 + hash(i, seed) * 0.6), HC.greyL, 0.45 * hash(i, seed, 5)), 1.22);
  P.at(hx, fl, hz, ry);
  // the poles it stands on, braced, and the floor on its bearers
  const pole = (x, z, y1, r = 0.12, k = 0) => houseLog(P, [x + (hash(k, seed) - 0.5) * 0.12, gy(x, z) - 0.4, z + (hash(k, seed, 2) - 0.5) * 0.12], [x, y1, z], r * 1.12, r * 0.92, mulc(HC.greyD, 0.95 + 0.25 * hash(k, seed, 3)), 7);
  [[-1.5, -1.2], [1.5, -1.2], [-1.5, 1.2], [1.5, 1.2], [0, -1.2], [0, 1.2], [-1.38, 2.9], [1.38, 2.9]].forEach(([x, z], i) => { pole(x, z, -0.16, 0.12, i); houseLash(P, x, -0.32, z, 0.115, 0.14); });
  for (const s of [-1, 1]) { const g = gy(s * 1.5, 1.2) + 0.25; houseLog(P, [s * 1.52, g, 1.2], [s * 1.5, -0.3, -1.15], 0.05, 0.045, HC.greyL, 5, false); houseLog(P, [s * 1.5, -0.16, -1.75], [s * 1.5, -0.16, 3.1], 0.08, 0.075, HC.grey, 6); }
  for (const z of [-1.6, 1.62]) P.box(0, 0.0, z, 4.0, 0.2, 0.1, HC.greyD); for (const s of [-1, 1]) P.box(s * 1.95, 0, 0, 0.1, 0.2, 3.3, HC.greyD);
  P.quad([-1.9, 0.02, 1.6], [1.9, 0.02, 1.6], [1.9, 0.02, -1.6], [-1.9, 0.02, -1.6], mulc(HC.greyD, 0.8)); P.quad([-1.9, -0.09, -1.6], [1.9, -0.09, -1.6], [1.9, -0.09, 1.6], [-1.9, -0.09, 1.6], mulc(HC.greyD, 0.5));
  for (let i = 0; i < 14; i++) P.box(-1.5 + (i + 0.5) * 3 / 14, 0.05 + 0.008 * hash(i, seed, 8), 2.39 + 0.03 * (hash(i, seed, 9) - 0.5), 3 / 14 - 0.016, 0.07, 1.5, mulc(HC.greyL, 0.82 + 0.3 * hash(i, seed, 7)));   // the porch
  // walls: driftwood boards up to the thatch, a window each side, the doorway in the gable
  const door = { u0: -0.46, u1: 0.46, v0: 0.06, v1: 1.96, dp: 0.14, door: true }, win = { u0: -0.41, u1: 0.41, v0: 1.05, v1: 1.75, dp: 0.02 };
  const face = (x, z, r, W, t, ops, sd, cuts) => { P.push(x, 0, z, r); houseBoards(P, W, -0.06, t, ops, drift, { seed: sd, cuts, bw: 0.26 }); for (const q of ops) houseReveal(P, q, HC.grey); P.pop(); };
  face(0, HD, 0, 2 * HW, top, [door], seed, [0]); face(0, -HD, Math.PI, 2 * HW, top, [], seed + 1, [0]);
  for (const s of [-1, 1]) {
    face(s * HW, 0, s * Math.PI / 2, 2 * HD, () => top(HW), [win], seed + 2 + s);
    P.push(s * HW, 0, 0, s * Math.PI / 2);   // casing, sill, bars and a shutter each side
    for (const e of [-1, 1]) { P.box(e * 0.46, 1.4, 0.06, 0.1, 0.74, 0.08, HC.greyL, { skip: '-z' }); P.push(e * 0.52, 1.4, 0.07, e * -0.14); for (let i = 0; i < 3; i++) P.box(e * (0.09 + i * 0.145), 0, 0, 0.135, 0.76, 0.035, mulc(HC.blue, 0.85 + 0.28 * hash(i, s + e, 4))); for (const y of [-0.24, 0.24]) P.box(e * 0.23, y, 0.026, 0.42, 0.07, 0.02, mulc(HC.blue, 0.7)); P.pop(); }
    P.box(0, 1.8, 0.07, 1.14, 0.12, 0.1, HC.greyL, { skip: '-z' }); P.box(0, 1.0, 0.09, 1.1, 0.08, 0.18, HC.greyL, { skip: '-z' }); P.box(0, 1.4, 0.055, 0.035, 0.7, 0.03, HC.greyL); P.box(0, 1.4, 0.055, 0.8, 0.035, 0.03, HC.greyL); P.pop();
    for (const z of [-HD, HD]) houseLog(P, [s * HW, -0.05, z], [s * HW, top(HW) + 0.04, z], 0.1, 0.09, mulc(HC.greyD, 1.05), 7);   // corner posts
  }
  // the doorway: casing, and the plank door hooked back against the wall
  for (const s of [-1, 1]) P.box(s * 0.53, 1.0, HD + 0.05, 0.13, 1.9, 0.1, HC.greyL, { skip: '-z' }); P.box(0, 2.03, HD + 0.06, 1.34, 0.15, 0.12, HC.greyL, { skip: '-z' }); P.box(0, 0.07, HD - 0.02, 0.96, 0.05, 0.3, HC.greyL);
  P.push(-0.6, 0.1, HD + 0.09, Math.PI + 0.1); for (let i = 0; i < 4; i++) P.box((i + 0.5) * 0.22, 0.93, 0, 0.21, 1.84 - 0.03 * hash(i, seed, 6), 0.045, mulc(lin('#7a5a3a'), 0.85 + 0.35 * hash(i, seed, 3))); for (const y of [0.3, 1.5]) P.box(0.44, y, -0.035, 0.84, 0.13, 0.03, mulc(lin('#7a5a3a'), 0.75)); P.beam([0.08, 0.4, -0.035], [0.8, 1.42, -0.035], 0.11, mulc(lin('#7a5a3a'), 0.8), 0.03); P.pop();
  // what the open door shows: a bunk along the back wall with a striped blanket, a shelf of jars, a chart on the boards, a mat
  const Z = -HD + 0.08, D = mulc(HC.greyD, 0.75); P.quad([-1.72, 0.03, Z], [1.72, 0.03, Z], [1.72, 2.3, Z], [-1.72, 2.3, Z], mulc(lin('#7d6248'), 0.7));
  P.box(0, 0.36, Z + 0.42, 2.3, 0.12, 0.78, D); for (const x of [-1.1, 1.1]) P.box(x, 0.2, Z + 0.78, 0.09, 0.4, 0.09, D); P.box(0, 0.49, Z + 0.42, 2.2, 0.16, 0.7, HC.canvas); P.box(-0.86, 0.62, Z + 0.42, 0.4, 0.13, 0.5, mulc(HC.canvas, 1.08)); for (let i = 0; i < 6; i++) P.box(-0.42 + i * 0.26, 0.585, Z + 0.45, 0.258, 0.06, 0.8, i % 3 === 1 ? HC.canvas : i % 3 ? HC.blue : HC.red);
  P.box(0.1, 1.5, Z + 0.12, 1.5, 0.05, 0.24, HC.greyL); [[-0.5, 0.07, 0.17, '#9cc4b4'], [-0.32, 0.06, 0.13, '#c9a86a'], [-0.05, 0.08, 0.2, '#8d5a3a'], [0.2, 0.06, 0.15, '#e9e6dc'], [0.5, 0.09, 0.12, '#b06a3c']].forEach(([x, r, h, c]) => P.cyl(x, 1.525, Z + 0.13, r, h, lin(c), 7));
  P.box(0.05, 1.15, Z + 0.02, 0.7, 0.44, 0.015, lin('#d9cfae')); for (let i = 0; i < 9; i++) P.box(-0.4 + i * 0.1, 0.045, 0.75, 0.095, 0.03, 0.8, i === 1 || i === 7 ? HC.blue : lin('#b9a478'), { skip: '-y' });
  // rafters and ridge pole, whose ends cross over the gables
  for (const s of [-1, 1]) for (const z of [xl[0] + 0.12, -0.55, 0.55, xl[1] - 0.12]) { const out = Math.abs(z) > 1; houseLog(P, [s * (a - 0.03), yE - 0.13, z], [s * (out ? -0.24 : 0), ridge - 0.12 + (out ? 0.24 * SL : 0), z + (out ? s * 0.05 : 0)], 0.06, 0.05, HC.greyL, 5); }
  houseLog(P, [0, ridge - 0.14, xl[0] - 0.05], [0, ridge - 0.14, xl[1] + 0.05], 0.075, 0.07, HC.grey, 6); for (const s of [-1, 1]) houseLog(P, [s * (HW + 0.02), top(HW) + 0.0, xl[0]], [s * (HW + 0.02), top(HW) + 0.0, xl[1]], 0.08, 0.075, HC.grey, 6);
  // the thatch: deep ragged courses, dark underneath, a rolled ridge tied down with rope and crossed sticks
  const straw = (u, t, k, j) => mixc(mixc(mulc(HC.thatch, 0.86 + 0.36 * hash(k, j, seed)), HC.thatchD, 0.36 * hash(k, j, 9)), HC.greyL, 0.14 + 0.24 * hash(k, j, 2)), under = mulc(HC.thatchD, 0.6);
  for (const s of [-1, 1]) {
    P.push(0, 0, 0, s * Math.PI / 2); const x0 = s > 0 ? -xl[1] : xl[0], x1 = s > 0 ? -xl[0] : xl[1];
    houseCourses(P, [x0, yE, a], [x1, yE, a], [x1, ridge, 0], [x0, ridge, 0], { n: 7, cols: 19, col: straw, lip: 0.12, rag: 0.4, zig: true, seed: seed + s });
    P.quad([x1, yE - 0.07, a], [x0, yE - 0.07, a], [x0, ridge - 0.07, 0], [x1, ridge - 0.07, 0], under); P.pop();
    for (const z of xl) P.beam([s * (a + 0.02), yE + 0.01, z], [0, ridge + 0.02, z], 0.12, HC.thatchD, 0.2);   // the thick cut edge at the gables
  }
  P.push(0, ridge + 0.03, xl[0] - 0.08, 0, Math.PI / 2); { const L = xl[1] - xl[0] + 0.16; P.lathe(0, 0, 0, [[0.18, 0], [0.24, 0.12], [0.21, L * 0.3], [0.24, L * 0.52], [0.21, L * 0.75], [0.24, L - 0.12], [0.18, L]], 8, (x, y, z) => mulc(HC.thatch, 0.72 + 0.4 * Kit.vnoise(x * 3, z * 3 + y, 2))); P.lathe(0, L, 0, [[0.18, 0], [0, 0.03]], 8, HC.thatchD); P.lathe(0, -0.03, 0, [[0, 0], [0.18, 0.03]], 8, HC.thatchD); } P.pop();
  for (let i = 0; i < 6; i++) { const z = xl[0] + 0.35 + i * (xl[1] - xl[0] - 0.7) / 5; for (const s of [-1, 1]) houseLog(P, [s * 0.62, ridge - 0.33, z + s * 0.12], [-s * 0.06, ridge + 0.3, z - s * 0.08], 0.024, 0.02, HC.greyL, 4, false); }
  // the porch: two posts, a rail with the ladder's gap, floats on a line, a coil and a pair of rods
  for (const s of [-1, 1]) {
    houseLog(P, [s * 1.4, 0, 3.0], [s * 1.4, 1.05, 3.0], 0.065, 0.06, HC.greyD, 7); houseLog(P, [s * 0.5, 0, 3.0], [s * 0.5, 0.96, 3.0], 0.05, 0.045, HC.greyD, 6);
    for (const y of [0.9, 0.48]) { houseLog(P, [s * 1.4, y, 3.0], [s * 0.5, y - 0.02, 3.0], 0.035, 0.032, HC.greyL, 5, false); houseLog(P, [s * 1.4, y, 3.0], [s * 1.42, y + 0.02, HD + 0.04], 0.035, 0.032, HC.greyL, 5, false); } houseLash(P, s * 1.4, 0.9, 3.0, 0.062, 0.12);
    houseLog(P, [s * 0.38, 0.1, 3.06], [s * 0.42, gy(s * 0.42, 4.25) - 0.2, 4.25], 0.045, 0.05, HC.greyD, 6);   // the ladder's stiles
  }
  { const g = gy(0, 4.2), n = 6; for (let i = 0; i < n; i++) { const t = (i + 0.7) / n; P.box(0, 0.02 + (g - 0.02) * t, 3.09 + 1.12 * t, 0.86, 0.06, 0.17, mulc(HC.greyL, 0.85 + 0.25 * hash(i, seed, 12))); } }
  for (let i = 0; i < 4; i++) P.lathe(0.78 + i * 0.27, 1.45 - 0.07 * Math.sin((i + 0.5) / 4 * Math.PI), HD + 0.16, [[0.012, 0], [0.055, 0.015], [0.085, 0.05], [0.09, 0.085], [0.085, 0.12], [0.055, 0.155], [0.02, 0.17], [0.015, 0.24]], 9, [HC.red, HC.canvas, HC.blue][i % 3]); houseLog(P, [0.66, 1.67, HD + 0.15], [1.72, 1.67, HD + 0.15], 0.012, 0.012, PAL.rope, 4, false);
  for (const y of [0.09, 0.14, 0.19]) P.lathe(1.05, y, 2.05, [[0.2 - y * 0.2, 0], [0.25 - y * 0.2, 0.025], [0.2 - y * 0.2, 0.05], [0.14, 0.025], [0.2 - y * 0.2, 0]], 10, mulc(PAL.rope, 0.85 + y)); for (const i of [0, 1]) houseLog(P, [-1.66 + i * 0.12, 0.08, HD + 0.4], [-1.6 + i * 0.1, 2.5, HD + 0.1], 0.016, 0.01, HC.greyL, 4, false);
  // three net floats hung on the west wall by the window
  for (let i = 0; i < 3; i++) P.lathe(-HW - 0.16, 0.42 + i * 0.03, -1.2 + i * 0.27, [[0.012, 0], [0.09, 0.02], [0.14, 0.08], [0.14, 0.14], [0.09, 0.2], [0.012, 0.22]], 9, i === 1 ? HC.canvas : HC.red); houseLog(P, [-HW - 0.15, 0.95, -1.35], [-HW - 0.15, 0.95, -0.55], 0.03, 0.03, HC.greyL, 5);
}
/** A coopered cask standing at (x, y, z): staves, each its own tone and bowed, hoops, and a boarded head sunk in the chime. col, hoop: linear colours. */
export function cask(P, x, y, z, r, h, col, hoop, seed = 1, n = 12) {
  const at = (k, q, t) => { const a = k / n * Math.PI * 2; return [x + Math.cos(a) * q, y + t * h, z + Math.sin(a) * q]; }, R = [[0, 0.86], [0.2, 0.96], [0.5, 1], [0.8, 0.96], [1, 0.86]], T = 1 - 0.05 / h;
  for (let k = 0; k < n; k++) { const c = mulc(col, 0.84 + 0.3 * hash(k, seed));
    for (let i = 0; i < 4; i++) P.quad(at(k + 1, R[i][1] * r, R[i][0]), at(k, R[i][1] * r, R[i][0]), at(k, R[i + 1][1] * r, R[i + 1][0]), at(k + 1, R[i + 1][1] * r, R[i + 1][0]), c);
    P.quad(at(k + 1, 0.86 * r, 1), at(k, 0.86 * r, 1), at(k, 0.77 * r, 1), at(k + 1, 0.77 * r, 1), mulc(c, 1.12)); P.quad(at(k + 1, 0.77 * r, 1), at(k, 0.77 * r, 1), at(k, 0.77 * r, T), at(k + 1, 0.77 * r, T), mulc(c, 0.6));
    P.tri([x, y + T * h, z], at(k + 1, 0.77 * r, T), at(k, 0.77 * r, T), mulc(col, 0.72 + 0.2 * hash(Math.min(k, n - 1 - k), seed, 4)));
  }
  for (const [t, q] of [[0.06, 0.9], [0.27, 0.985], [0.66, 0.99], [0.87, 0.925]]) P.lathe(x, y + t * h, z, [[q * r, 0], [q * r + 0.012, 0.008], [q * r + 0.012, 0.042], [q * r, 0.05]], n, hoop);
}
/** A slatted crate standing at (x, y, z), w by h by d, turned ry: boards with gaps on a dark inside, battens at the corners. Its top is at y + h all over. */
export function crate(P, x, y, z, w, h, d, ry, col, seed = 1) {
  const c = (i, j) => mulc(col, 0.82 + 0.34 * hash(i, j, seed)), t = 0.022; P.push(x, y, z, ry); P.box(0, h / 2 - 0.01, 0, w - 3 * t, h - 0.05, d - 3 * t, mulc(col, 0.4), { skip: '-y' });
  for (let i = 0; i < 3; i++) { const v = h * (i + 0.5) / 3; for (const s of [-1, 1]) { P.box(0, v, s * (d / 2 - t), w - 2 * t, h / 3 - 0.022, t, c(i, s), { skip: s > 0 ? '-z' : '+z' }); P.box(s * (w / 2 - t), v, 0, t, h / 3 - 0.022, d - 2 * t, c(i, s + 5), { skip: s > 0 ? '-x' : '+x' }); } }
  for (const a of [-1, 1]) for (const b of [-1, 1]) { P.box(a * (w / 2 - 0.035), h / 2, b * (d / 2 - t / 2), 0.07, h - 0.02, t, mulc(col, 0.72)); P.box(a * (w / 2 - t / 2), h / 2, b * (d / 2 - 0.035), t, h - 0.02, 0.07, mulc(col, 0.72)); }
  for (let i = 0, n = Math.round(d / 0.14); i < n; i++) P.box(0, h - 0.011, -d / 2 + (i + 0.5) * d / n, w, 0.022, d / n - 0.012, mulc(c(i, 9), 1.06), { skip: '-y' });
  P.pop();
}
/** What stands on the Key's jetty (world.js addDock): the red cask and the two crates along its west edge; y: the planks' top. */
export function jettyGoods(b, x0, y, zroot) {
  const P = new Kit.Poly(b); cask(P, x0 - 0.75, y, zroot - 2.0, 0.33, 0.86, lin('#c2553d'), lin('#5a3028'), 3, 14); crate(P, x0 - 0.72, y - 0.01, zroot - 3, 0.7, 0.5, 0.6, 0.08, lin('#b88a56'), 5); crate(P, x0 - 0.78, y - 0.01, zroot - 3.7, 0.55, 0.4, 0.5, -0.05, lin('#95693f'), 8);
}
/** One mesh's geometry of what draw(P) draws, in vertex colours, for a stall that merges its own (market.js). */
export function goodsGeometry(draw) {
  const L = { pos: [], col: [], sway: [] }; draw(new Kit.Poly(L)); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(L.pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(L.col, 3)); g.computeVertexNormals(); return g;
}
