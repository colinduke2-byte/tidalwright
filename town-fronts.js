// town-fronts.js: what is seen through the windows and doors of the four Gullhaven buildings nobody walks into: the harbour office, the
// harbour museum, the shipwright's shed and the open fish market (which has no walls: its counters and what lies on them). Each is a room-deep
// scene of the rooms' own goods, material and light (town-rooms.js openPlace), there only from near by; from further off the painted panes
// (town-kit.js) stand in the openings, and are folded away while the scene is shown.
//   createFronts({ B, wins, glass, lit })   B: the plan's buildings; wins: the kit's list of windows (K.wins); glass: the town's glass geometry;
//                                          hall: the market for the walker (work-rooms.js createHall)
//                                          lit(key): is there a lamp on in it  -> { group, places, update(P, dark), dispose }
//   FRONTS                                 which building shows what, and by which openings
import * as THREE from 'three';
import { K } from './room-kit.js';
import { lin, mul, rnd, C } from './room-goods.js';
import { openPlace } from './town-rooms.js';
import { mountFish, cutFish } from './mounted-fish.js';
import { MARKET } from './work-rooms.js';

const TAU = Math.PI * 2, SILL = 0.95, PINE = lin('#a88458');

/** Boards on the floor, three walls and a ceiling behind a front wall; side panes where the house has windows. */
function* shell(G, R, wall, kind, o = {}) {
  const { P, as } = G, { X0, X1, Z0, Z1, h } = R, n = Math.round((Z1 - Z0) / 0.16);
  as(K.planks, () => { for (let i = 0; i < n; i++) { const a = Z0 + (Z1 - Z0) * i / n, b = Z0 + (Z1 - Z0) * (i + 1) / n; P.quad([X0, 0, b], [X1, 0, b], [X1, 0, a], [X0, 0, a], mul(o.floor || C.board, 0.78 + 0.3 * rnd(i, 3)), { cell: 0.7 }); } }); yield;
  const w = (a, b, cc) => P.quad([a[0], 0, a[1]], [b[0], 0, b[1]], [b[0], h, b[1]], [a[0], h, a[1]], cc, { cell: 0.42 }); as(kind, () => { w([X0, Z0], [X1, Z0], wall); w([X0, Z1], [X0, Z0], mul(wall, 0.94)); w([X1, Z0], [X1, Z1], mul(wall, 0.94)); }, 2); yield;
  as(K.planks, () => { P.quad([X0, h, Z0], [X1, h, Z0], [X1, h, Z1], [X0, h, Z1], mul(C.lime, 0.86), { cell: 0.6 }); }); yield; as(K.wood, () => { for (let x = X0 + 0.5; x < X1; x += 1.1) P.box(x, h - 0.07, (Z0 + Z1) / 2, 0.13, 0.14, Z1 - Z0, C.dark, { cell: 0.7, skip: '-z+z+y' }); }); yield;
  as(K.wood, () => { P.box((X0 + X1) / 2, 0.08, Z0 + 0.012, X1 - X0, 0.16, 0.024, o.trim || C.dark, { cell: 0.6, skip: '-z' }); if (o.dado) P.box((X0 + X1) / 2, 1.0, Z0 + 0.016, X1 - X0, 0.05, 0.032, o.trim || C.dark, { cell: 0.6, skip: '-z' }); for (const s of [-1, 1]) P.box(s > 0 ? X1 - 0.012 : X0 + 0.012, 0.08, (Z0 + Z1) / 2, 0.024, 0.16, Z1 - Z0, o.trim || C.dark, { cell: 0.6 }); }); yield;
  if (o.dado) as(K.paint, () => P.quad([X0, 0.16, Z0 + 0.006], [X1, 0.16, Z0 + 0.006], [X1, 1.0, Z0 + 0.006], [X0, 1.0, Z0 + 0.006], o.dado, { cell: 0.42 }));
  yield;
}
/** Open shelves against the back wall, x0 .. x1, boards at the heights ys. */
const rack = (G, x0, x1, z, ys, d, c = C.oak) => G.as(K.wood, () => { const { P } = G, top = ys[ys.length - 1] + 0.42; for (const y of ys) P.box((x0 + x1) / 2, y - 0.014, z, x1 - x0, 0.028, d, c, { cell: 0.5 }); for (const x of [x0, x1]) P.box(x, top / 2, z, 0.035, top, d, mul(c, 0.86), { cell: 0.5 }); P.box((x0 + x1) / 2, top, z, x1 - x0 + 0.09, 0.045, d + 0.05, c, { cell: 0.5 }); });

// ── a boat's lines, for the model in the museum and for the boat on the stocks: along +x to the bow, keel at y 0 ──────────────────────────
const lines = (L, W, D) => (t, s) => { const b = W / 2 * (t > 0.45 ? 1 - ((t - 0.45) / 0.55) ** 2.7 : 1 - 0.4 * ((0.45 - t) / 0.45) ** 2), rise = 0.12 * D * ((t - 0.4) / 0.6) ** 2, top = D * (1 + 0.24 * (2 * t - 0.85) ** 2), a = Math.abs(s); return [(t - 0.5) * L + (t > 0.9 ? (t - 0.9) * L * 0.55 * a : 0), rise + (top - rise) * a ** 2.1, Math.sign(s) * Math.max(0.004, b) * a ** 0.62]; };
/** Her planking from the keel up to share `up` of the side: strakes that follow the sheer, inside and out. */
function planked(G, at, up, cols, o = {}) {
  const { P, as } = G, n = o.n ?? 16, m = o.m ?? 7, k = o.k ?? 1; for (const sd of [-1, 1]) for (let j = 0; j < m; j++) { const s0 = up * j / m, s1 = up * (j + 1) / m, c = cols(j / m); if (s0 > up) break; for (const inn of [0, 1]) { const g = [0, 1].map((e) => Array.from({ length: n + 1 }, (_, i) => { const p = at(i / n, sd * (e ? s1 : s0 + 0.004)); return [p[0], p[1] + (inn ? 0.012 * k : 0), p[2] - (inn ? sd * 0.014 * k : 0)]; })); as(o.kind ?? K.wood, () => P.loft(g, inn ? mul(c, 0.72) : c, { close: false, flip: (sd > 0) === !inn, uv: (i, q) => [q / n * (o.len ?? 4), i * 0.14 + j * 0.3] }), j); } }
}

// ── the harbour office: Morwenna's desk at one window, her flags at the other, the pigeonholes and the big chart behind ───────────────────
function* office(G, R) {
  yield* shell(G, R, lin('#d9d2b8'), K.plaster, { dado: lin('#4f6f72'), floor: PINE }); const { P, as } = G, { X0, X1, Z0, Z1 } = R; G.out = [0, 1];
  G.chart(-0.05, 1.62, Z0 + 0.03, 1.15, 0.82, 4); G.clock(0.95, 1.98, Z0 + 0.04); G.drawers(-1.55, Z0 + 0.2, 1.15, 0.92, 0.4, 4, 3, C.oak); yield; for (let i = 0; i < 9; i++) G.book(-2.02 + i * 0.056, 0.92, Z0 + 0.18, 0.24 + 0.05 * rnd(i, 2), [C.red, C.blue, C.green, C.brown, C.slate][(i * 3) % 5]); yield; G.lantern(-1.24, 0.92, Z0 + 0.2, 0.9, C.brass); yield;
  // pigeonholes with rolled charts and papers
  { const x0 = 0.75, x1 = X1 - 0.1, z = Z0 + 0.18, y0 = 0.62, nx = 5, ny = 4, q = (x1 - x0) / nx, v = 0.22; as(K.wood, () => { for (let i = 0; i <= nx; i++) P.box(x0 + i * q, y0 + ny * v / 2, z, 0.018, ny * v, 0.3, C.oak); for (let j = 0; j <= ny; j++) P.box((x0 + x1) / 2, y0 + j * v, z, x1 - x0 + 0.02, 0.018, 0.3, C.oak); P.box((x0 + x1) / 2, y0 + ny * v / 2, z - 0.145, x1 - x0, ny * v, 0.01, C.dark); P.box((x0 + x1) / 2, y0 / 2, z, x1 - x0, y0, 0.3, mul(C.oak, 0.9)); }); yield;
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { const x = x0 + (i + 0.5) * q, y = y0 + j * v + 0.01, r = rnd(i, j, 5); if (r < 0.2) continue; if (r < 0.62) for (let k = 0; k < 3; k++) G.roll([x - 0.055 + k * 0.05, y + 0.024 + (k === 1 ? 0.03 : 0), z - 0.1], [x - 0.055 + k * 0.05, y + 0.024 + (k === 1 ? 0.03 : 0), z + 0.11 + 0.03 * rnd(i, k)], 0.021, [C.cream, C.white, lin('#d6e0dc')][k]); else as(K.plain, () => { for (let k = 0; k < 4; k++) P.box(x + 0.01 * (rnd(k, i) - 0.5), y + 0.008 + k * 0.016, z + 0.02, q * 0.72, 0.012, 0.22, k % 2 ? C.white : C.cream); }); } }
  yield;
  // the desk by the left window, its lamp, the ledger open under it
  { const x = X0 + 0.95, z = Z1 - 0.62; G.table(x, z, 1.35, 0.66, 0.76, C.wood); G.ledger(x - 0.12, 0.8, z + 0.02, Math.PI + 0.06); G.lantern(x + 0.5, 0.8, z - 0.12, 1.1, C.brass, 1); yield; as(K.gloss, () => { P.lathe(x + 0.26, 0.79, z + 0.13, [[0.036, 0], [0.042, 0.02], [0.03, 0.045], [0.018, 0.05], [0.018, 0.062], [0, 0.062]], 14, lin('#2d4a63')); }); yield; as(K.plain, () => P.tube([[x + 0.26, 0.84, z + 0.13], [x + 0.29, 0.92, z + 0.11], [x + 0.35, 1.02, z + 0.09]], (t) => 0.003 + 0.011 * Math.sin(Math.max(0, t - 0.3) * 4.4), 6, C.white)); yield; G.bell(x - 0.54, 0.79, z - 0.1); G.mug(x - 0.44, 0.79, z + 0.2, C.blue); G.chair(x - 0.05, z - 0.62, 0); }
  yield;
  // the flag locker by the right window: signal flags folded in their holes, two hung to air
  { const x = X1 - 0.88, z = Z1 - 0.5, cs = [C.red, C.yellow, C.blue, C.white, lin('#2f4a5e')], fl = (x0, y1, z2, w, h, a, b, how) => { const q = (u, v) => [x0 + u * w, y1 - v * h, z2 + 0.022 * Math.sin(u * 7 + x0 * 3) * (0.3 + v)]; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const c = how ? (i + j) % 2 : i > 1 !== j > 1; as(K.cloth, () => P.quad(q(i / 4, (j + 1) / 4), q((i + 1) / 4, (j + 1) / 4), q((i + 1) / 4, j / 4), q(i / 4, j / 4), c ? a : b)); } }; yield;
    as(K.wood, () => { P.box(x, 0.42, z, 1.0, 0.84, 0.42, C.oak, { cell: 0.4 }); P.box(x, 0.855, z, 1.08, 0.035, 0.48, C.wood, { cell: 0.4 }); }); yield; for (let i = 0; i < 5; i++) for (let k = 0; k < 3 - (i % 2); k++) as(K.cloth, () => P.blob(x - 0.4 + i * 0.2, 0.873 + k * 0.055, z + 0.02 * (rnd(i, k) - 0.5), 0.17, 0.062, 0.25, cs[(i * 2 + k) % 5], 5, 10, 4)); yield;
    as(K.rope, () => P.tube([[x - 0.62, 1.93, z - 0.32], [x, 1.88, z - 0.32], [x + 0.62, 1.93, z - 0.32]], 0.007, 6, C.rope)); yield; fl(x - 0.52, 1.89, z - 0.31, 0.46, 0.4, C.red, C.white, 1); fl(x + 0.04, 1.89, z - 0.31, 0.46, 0.4, C.blue, C.yellow, 0); }
  G.rug(0, (Z0 + Z1) / 2, 0.95, 0.6, [C.blue, C.linen, C.red]); yield; G.stool(0.35, Z1 - 0.8);
}

// ── the harbour museum: a ship in a glass case at one window, the things out of the sea at the other ───────────────────────────────────────
function* museum(G, R) {
  yield* shell(G, R, lin('#8fa3a0'), K.plaster, { dado: lin('#3f565c'), trim: lin('#5b4330'), floor: lin('#8c6845') }); const { P, as } = G, { X0, X1, Z0, Z1 } = R; G.out = [0, 1];
  { // the model: a brig on her stand, on a table with a brass rail round it
    const x = -3.55, z = Z1 - 0.78, y = 0.86; G.table(x, z, 1.5, 0.6, y - 0.06, lin('#6d4a30')); as(K.cloth, () => P.box(x, y - 0.018, z, 1.32, 0.012, 0.46, lin('#39566a'))); yield;
    const at = lines(0.86, 0.23, 0.15), Y = y + 0.075; P.push(x - 0.03, Y, z); planked(G, at, 1, (s) => (s < 0.4 ? lin('#9c5a3c') : s < 0.56 ? lin('#e6dcc0') : s > 0.8 ? lin('#c9973f') : lin('#2f3a3f')), { n: 18, m: 9, k: 0.25, kind: K.gloss, len: 1 }); yield;
    as(K.wood, () => { const d = []; for (let i = 0; i <= 14; i++) { const p = at(i / 14 * 0.985, 0.93); d.push([[p[0], p[1], p[2]], [p[0], p[1] + 0.003, 0], [p[0], p[1], -p[2]]]); } P.loft(d, C.board, { close: false, flip: true, uv: (i, j) => [i * 0.06, j * 0.1] }); P.tube([[0.4, 0.17, 0], [0.63, 0.265, 0]], 0.006, 7, C.dark); P.box(-0.05, 0.155, 0, 0.12, 0.03, 0.09, C.oak); }); yield;
    for (const [mx, H] of [[-0.15, 0.62], [0.17, 0.66]]) { as(K.wood, () => { P.tube([[mx, 0.1, 0], [mx, 0.1 + H, 0]], (t) => 0.0085 - 0.005 * t, 8, C.dark); for (const [v, w] of [[0.31, 0.2], [0.56, 0.155], [0.8, 0.11]]) P.tube([[mx + 0.012, 0.1 + H * v, -w], [mx + 0.012, 0.1 + H * v, w]], 0.0042, 6, C.dark); }); yield;
      for (const [v0, v1, w0, w1] of [[0.34, 0.545, 0.19, 0.145], [0.59, 0.785, 0.145, 0.105], [0.82, 0.96, 0.1, 0.07]]) { const r = []; for (let i = 0; i <= 5; i++) { const q = []; for (let j = 0; j <= 8; j++) { const v = i / 5, u = j / 8 * 2 - 1, w = w0 + (w1 - w0) * v; q.push([mx + 0.02 + 0.045 * Math.sin(Math.PI * Math.min(1, v * 0.8 + 0.12)) * (1 - u * u * 0.6), 0.1 + H * (v0 + (v1 - v0) * v), u * w]); yield; } r.push(q); yield; } as(K.cloth, () => P.loft(r, C.linen, { close: false, uv: (i, j) => [j * 0.02, i * 0.02] })); yield; }
      as(K.plain, () => { for (const s of [-1, 1]) for (let i = 0; i < 3; i++) P.tube([[mx - 0.05 + i * 0.045, 0.15, s * 0.105], [mx, 0.1 + H * 0.56, 0]], 0.0013, 3, C.tar); }); yield; }
    as(K.plain, () => { for (const a of [[0.62, 0.262, 0], [0.45, 0.19, 0]]) P.tube([a, [0.17, 0.1 + 0.66 * 0.9, 0]], 0.0013, 3, C.tar); P.tube([[0.17, 0.72, 0], [-0.15, 0.68, 0], [-0.42, 0.2, 0]], 0.0013, 3, C.tar); }); yield; P.pop();
    as(K.wood, () => { for (const s of [-0.22, 0.2]) { P.box(x + s, y + 0.035, z, 0.026, 0.07, 0.14, C.oak); } }); yield; as(K.gloss, () => { for (const a of [-1, 1]) for (const b of [-1, 1]) P.lathe(x + a * 0.71, y - 0.02, z + b * 0.26, [[0.012, 0], [0.009, 0.02], [0.009, 0.1], [0.016, 0.115], [0, 0.13]], 10, C.brass); P.tube([[x - 0.71, y + 0.082, z - 0.26], [x + 0.71, y + 0.082, z - 0.26], [x + 0.71, y + 0.082, z + 0.26], [x - 0.71, y + 0.082, z + 0.26]], 0.0055, 7, C.brass, { closed: true }); }); }
  yield;
  // behind her: a mounted fish and two pictures; the chest the money came up in
  yield* cutFish('opah');
  const opah = mountFish(G, 'opah', { x: -3.5, y: 1.72, z: Z0 + 0.09, len: 1.0, high: 0.8 }); yield; if (opah) as(K.wood, () => { P.push(-3.5, 1.72, Z0 + 0.02, 0, Math.PI / 2); P.lathe(0, 0, 0, [[1, 0], [1, 0.045], [0.95, 0.064], [0, 0.064]], 28, lin('#74492d'), { sx: 0.45, sz: 0.36, exact: true }); P.pop(); }); yield; G.chart(-2.25, 1.6, Z0 + 0.03, 0.8, 0.6, 9); yield; G.drawers(-2.3, Z0 + 0.24, 0.95, 0.72, 0.42, 3, 2, lin('#6d4a30')); yield;
  G.anchor(-1.3, 0.0, Z0 + 0.42, 1.15); as(K.wood, () => P.box(-1.3, 0.06, Z0 + 0.4, 0.9, 0.12, 0.5, C.dark)); yield;
  // the shelves in the right-hand half: jars from wrecks, shells, a diver's helmet; a plinth at the window
  { const z = Z0 + 0.22; rack(G, 1.0, X1 - 0.12, z, [0.55, 1.06, 1.57], 0.4, lin('#6d4a30')); const jar = (x, y, s, c) => G.item('jar', () => as(K.gloss, () => { P.lathe(x, y, z, [[0.03 * s, 0], [0.05 * s, 0.03 * s], [0.095 * s, 0.17 * s], [0.085 * s, 0.25 * s], [0.035 * s, 0.31 * s], [0.032 * s, 0.35 * s], [0.045 * s, 0.37 * s], [0.026 * s, 0.37 * s], [0, 0.3 * s]], 18, c); for (const e of [-1, 1]) P.tube([[x + e * 0.036 * s, y + 0.34 * s, z], [x + e * 0.075 * s, y + 0.33 * s, z], [x + e * 0.08 * s, y + 0.27 * s, z], [x + e * 0.066 * s, y + 0.24 * s, z]], 0.009 * s, 7, c); })); yield;
    const shell2 = (x, y, r, c) => G.item('shell', () => as(K.gloss, () => { P.push(x, y + r * 0.5, z, 0.6, 0, Math.PI / 2 - 0.2); P.lathe(0, 0, 0, [[0, -r * 0.7], [r * 0.45, -r * 0.45], [r * 0.62, 0], [r * 0.45, r * 0.35], [r * 0.4, r * 0.42], [r * 0.25, r * 0.75], [r * 0.2, r * 0.82], [0, r * 1.15]], 16, c, { cols: [mul(c, 1.1), mul(c, 0.86), c, mul(c, 0.74), c, mul(c, 0.74), c] }); P.pop(); }));
    jar(1.32, 0.56, 1.1, C.clay); jar(1.62, 0.56, 0.86, lin('#b98a62')); yield; jar(2.55, 0.56, 1.05, lin('#9a6a50')); jar(3.6, 0.56, 1.1, C.clay); yield; G.coil(2.05, 0.56, z, 0.12, 3, C.tar); G.pulley(3.05, 0.56, z, 1.5); for (let i = 0; i < 9; i++) shell2(1.26 + i * 0.33, 1.07, 0.06 + 0.05 * rnd(i, 7), [lin('#e9cdb2'), lin('#d99a7c'), lin('#e6dcc6'), lin('#b9c3c0')][i % 4]); yield; G.float(3.98, 1.17, z, 0.1, C.glass); yield;
    for (let i = 0; i < 6; i++) G.book(1.2 + i * 0.056, 1.585, z, 0.25 + 0.04 * rnd(i, 4), [C.brown, C.green, C.red][i % 3]); yield; G.lantern(1.85, 1.585, z, 1.1, C.copper); jar(2.3, 1.585, 0.8, lin('#b98a62')); yield; G.bell(2.7, 1.585, z); G.bottle(3.1, 1.585, z, C.glass, 1.1); G.bottle(3.24, 1.585, z + 0.03, lin('#6b4630'), 1.0); yield; jar(3.62, 1.585, 0.85, C.clay); }
  yield;
  { const x = 3.6, z = Z1 - 0.72, y = 0.92, CU = lin('#b9774a'); as(K.paint, () => { P.box(x, y / 2, z, 1.2, y, 0.56, lin('#dcd6c4'), { cell: 0.4 }); P.box(x, y + 0.015, z, 1.28, 0.03, 0.62, lin('#6d4a30'), { cell: 0.4 }); });
    // a diver's copper helmet: breastplate, bonnet, three lights with their guards, the bolts
    yield; P.push(x - 0.26, y + 0.03, z, 0.35); as(K.gloss, () => { P.lathe(0, 0, 0, [[0.215, 0], [0.22, 0.02], [0.2, 0.07], [0.135, 0.12], [0.13, 0.15], [0.145, 0.155], [0.145, 0.175], [0.13, 0.18], [0.158, 0.25], [0.158, 0.31], [0.12, 0.385], [0.05, 0.42], [0, 0.424]], 28, CU, { sz: 0.92 }); for (const a of [0, 1.35, -1.35]) { P.push(Math.sin(a) * 0.14, 0.275, Math.cos(a) * 0.132, a); P.push(0, 0, 0, 0, Math.PI / 2); P.lathe(0, 0, 0, [[0.066, 0], [0.068, 0.03], [0.056, 0.036], [0.05, 0.026]], 20, C.brass); P.lathe(0, 0.02, 0, [[0.052, 0], [0, 0.004]], 18, lin('#24343a')); for (let i = -1; i < 2; i++) P.tube([[i * 0.024, 0.038, -0.052], [i * 0.024, 0.046, 0], [i * 0.024, 0.038, 0.052]], 0.0045, 6, C.brass); P.pop(); P.pop(); } for (let i = 0; i < 10; i++) { const a = i / 10 * TAU; P.lathe(Math.sin(a) * 0.19, 0.055, Math.cos(a) * 0.176, [[0.012, 0], [0.012, 0.03], [0, 0.034]], 8, C.brass); } }); yield; P.pop();
    yield; G.item('conch', () => as(K.gloss, () => { const r = 0.16, c = lin('#e4c3a2'), d = lin('#c98a68'); P.push(x + 0.3, y + 0.125, z + 0.02, 0.5); P.push(0, 0, 0, 0, 0, Math.PI / 2 - 0.12); P.lathe(0, 0, 0, [[0, -r * 1.1], [r * 0.3, -r * 0.8], [r * 0.58, -r * 0.3], [r * 0.7, 0], [r * 0.6, r * 0.22], [r * 0.5, r * 0.3], [r * 0.46, r * 0.5], [r * 0.34, r * 0.6], [r * 0.3, r * 0.76], [r * 0.2, r * 0.86], [r * 0.16, r], [0, r * 1.3]], 22, c, { cols: [c, c, mul(c, 1.08), d, c, d, c, d, c, d, c] }); P.pop(); P.pop(); })); }
  G.stool(1.5, Z1 - 0.9); yield; G.lamp(-2.2, (Z0 + Z1) / 2 + 0.2, 0.3); G.lamp(2.3, (Z0 + Z1) / 2 + 0.2, 0.3);
}

// ── the fish market: this morning's catch on ice, along both counters (their slabs are the hall's own, town-kit.js marketHall) ────────────
const CATCH = [['snapper', 0.52, 3], ['atlmackerel', 0.34, 5], ['atlanticcod', 0.66, 3], ['yellowtail', 0.42, 3], ['coraltrout', 0.5, 3], ['commonsole', 0.36, 3], ['seatrout', 0.46, 3], ['herring', 0.27, 5], ['americanlobster', 0.42, 2], ['redfish', 0.6, 3]];
function* market(G, R) {
  const { P, as } = G, w = R.w, top = MARKET.top; G.out = [0, 1]; let next = 0;
  for (const [c, Q] of MARKET.counters.entries()) {   // three counters round the floor where the customers stand, each in its own frame (+z: to the customer)
    const n = Q.n, x0 = -Q.len / 2 + 0.06, x1 = -x0, z = 0, q = (x1 - x0) / n; P.push(Q.x, 0, Q.z, Q.ry); as(K.stone, () => P.box(0, top + 0.012, z, Q.len + 0.06, 0.03, MARKET.d + 0.05, lin('#5d6a70'), { cell: 0.35 }));
    for (let i = 0; i < n; i++) { const [id, len, many] = CATCH[next++], x = x0 + (i + 0.5) * q, y = top + 0.028; yield* cutFish(id, true);
      as(K.wood, () => { const W = q - 0.05, D = 0.76, h = 0.085; for (const s of [-1, 1]) { P.box(x + s * (W / 2 - 0.009), y + h / 2, z, 0.018, h, D, C.board, { cell: 0.4 }); P.box(x, y + h / 2, z + s * (D / 2 - 0.009), W, h, 0.018, mul(C.board, 1.08), { cell: 0.4 }); } }, i); yield;
      as(K.gloss, () => { const W = q - 0.09, D = 0.72, r = [], nu = 12, nv = 14; for (let a = 0; a <= nv; a++) { const l = []; for (let b = 0; b <= nu; b++) { const u = b / nu * 2 - 1, v = a / nv * 2 - 1, e = Math.min(1, 4 * (1 - Math.max(Math.abs(u), Math.abs(v)))); l.push([x + u * W / 2, y + 0.035 + 0.05 * e + 0.016 * rnd(a, b, i) * e, z + v * D / 2]); } r.push(l); } P.loft(r, lin('#dfeaee'), { close: false, flip: true, uv: (a, b) => [a * 0.06, b * 0.06] }); }); yield;
      const turn = id === 'americanlobster', W = (q - 0.14); for (let k = 0; k < many; k++) { const u = (many > 1 ? k / (many - 1) - 0.5 : 0) * (W - W / many), sl = 0.16 * (rnd(k, i, c) - 0.5); P.push(x + u, y + 0.088 + 0.006 * (k % 2), z + 0.03 * (rnd(k, i) - 0.5), Math.PI / 2 + sl); P.push(0, 0, 0, 0, -Math.PI / 2); yield; mountFish(G, id, { x: 0, y: 0, z: -0.014, len: len * (0.94 + 0.12 * rnd(k, 2, i)), high: turn ? 0.4 : W / many * 1.7, plain: true, laid: true }); yield; P.pop(); P.pop(); yield; }
      // a slate for the price, a sprig of weed
      as(K.label, () => { P.quad([x - 0.075, y + 0.1, z + 0.405], [x + 0.075, y + 0.1, z + 0.405], [x + 0.075, y + 0.2, z + 0.385], [x - 0.075, y + 0.2, z + 0.385], lin('#3d474c'), { cell: 9, edge: true }); }); yield; as(K.wood, () => P.box(x, y + 0.15, z + 0.387, 0.17, 0.12, 0.012, C.dark, { rx: -0.2 })); yield; } P.pop(); yield; }
  // over the back counter: a rail with the scale, hooks and two big ones by the tail; lanterns; behind: baskets, casks and the boxes the boats brought
  const ZR = MARKET.counters[0].z + 0.06, XS = MARKET.at[0] - 0.15; as(K.metal, () => { P.tube([[-2.45, 2.55, ZR], [1.15, 2.55, ZR]], 0.02, 8, C.iron, { caps: true }); for (const x of [-2.2, -0.65, 0.95]) P.tube([[x, 2.55, ZR], [x, 3.12, ZR]], 0.008, 6, C.iron); }); yield; for (const [i, x] of [-2.05, -1.5, 1.0].entries()) { as(K.metal, () => { P.tube([[x, 2.56, ZR], [x, 2.44, ZR], [x + 0.03, 2.4, ZR], [x + 0.05, 2.43, ZR]], 0.007, 6, C.iron); }); yield* cutFish(['bluefish', 'kingmackerel', 'almaco'][i], true); P.push(x, 2.42, ZR, 0.3 * (i - 1), 0, -Math.PI / 2); mountFish(G, ['bluefish', 'kingmackerel', 'almaco'][i], { x: 0.36 + 0.1 * (i === 1), y: 0, z: -0.06, len: i === 1 ? 0.95 : 0.74, high: 0.6, plain: true, round: true }); yield; P.pop(); yield; }
  yield; as(K.metal, () => { P.tube([[XS, 2.55, ZR], [XS, 2.3, ZR]], 0.006, 6, C.iron); for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + 0.4; P.tube([[XS, 2.05, ZR], [XS + Math.cos(a) * 0.19, 1.62, ZR + Math.sin(a) * 0.19]], 0.0035, 5, C.iron); } }); yield; as(K.gloss, () => { P.push(XS, 2.17, ZR, 0, Math.PI / 2); P.lathe(0, -0.03, 0, [[0, 0], [0.12, 0], [0.13, 0.012], [0.13, 0.05], [0.118, 0.06], [0.112, 0.05], [0, 0.05]], 24, C.brass, { cols: [C.brass, C.brass, C.brass, C.brass, C.brass, C.cream] }); P.pop(); P.lathe(XS, 1.58, ZR, [[0.1, 0], [0.18, 0.03], [0.2, 0.055], [0.19, 0.055], [0.09, 0.012], [0, 0.01]], 24, C.tin); }); yield;
  for (const x of [-1.45, 1.45]) { as(K.metal, () => P.tube([[x, 3.0, 0.62], [x, 2.62, 0.62]], 0.006, 6, C.iron)); G.lantern(x, 2.36, 0.62, 1.3, C.iron, 1, true); yield; } yield;
  const box2 = function* (x, y, z, c, a, n) { P.push(x, y, z, a); as(K.paint, () => { for (const s of [-1, 1]) { P.box(s * 0.31, 0.11, 0, 0.022, 0.22, 0.42, c); P.box(0, 0.05, s * 0.2, 0.62, 0.095, 0.02, c); P.box(0, 0.165, s * 0.2, 0.62, 0.095, 0.02, mul(c, 1.08)); } P.box(0, 0.012, 0, 0.62, 0.02, 0.4, mul(c, 0.8)); }); if (n) { yield; as(K.gloss, () => P.blob(0, 0.08, 0, 0.57, 0.1, 0.37, lin('#dfeaee'), 6, 14, 5)); for (let k = 0; k < n; k++) { yield; P.push(0.0, 0.18, -0.12 + 0.24 * k / Math.max(1, n - 1), 0.12 * (rnd(k, x) - 0.5) + (k % 2 ? Math.PI : 0)); P.push(0, 0, 0, 0, -Math.PI / 2); mountFish(G, k % 3 ? 'herring' : 'atlmackerel', { x: 0, y: 0, z: -0.012, len: 0.42, high: 0.13, plain: true }); P.pop(); P.pop(); } } P.pop(); }, BC = ['#3f7fa6', '#d8d2c0', '#c9762b', '#4f8a66'].map(lin); yield;
  yield* cutFish('herring', true); yield* cutFish('atlmackerel', true); const zb = -R.d / 2 + 0.78; for (const [x, y, n, k] of [[-2.0, 0.02, 0, 0], [-2.0, 0.25, 3, 1], [-1.36, 0.02, 3, 2], [1.35, 0.02, 0, 3], [1.35, 0.25, 3, 0]]) { yield* box2(x, y, zb, BC[k], 0.07 * (rnd(k, n) - 0.5), n); yield; } yield;
  G.barrel(2.25, zb, 0.85); yield; G.basket(-0.3, 0.02, zb, 0.2, 0.26); yield; G.basket(0.18, 0.02, zb + 0.05, 0.17, 0.22, C.board); yield; G.bucket(0.62, 0.02, zb + 0.04, 1, C.blue); yield; G.broom([w / 2 - 0.62, 0.03, -1.75], [w / 2 - 0.42, 1.5, -2.0]); G.float(-0.3, 1.32, -R.d / 2 + 0.3, 0.11, C.red); yield; G.float(-0.02, 1.3, -R.d / 2 + 0.3, 0.09, C.glass); yield; G.coil(0.5, 1.21, -R.d / 2 + 0.3, 0.13, 4); G.tin(-1.2, 1.21, -R.d / 2 + 0.3, 0.09, 0.2, C.blue);
}

/** Which windows open on the scene (the kit's window ids), how deep it is, where its lamps hang. */
export const FRONTS = {
  office: { of: /^f0\./, lay: office, box: (f) => ({ X0: -f.w / 2 + 0.235, X1: f.w / 2 - 0.235, Z0: -0.35, Z1: f.d / 2 - 0.2, fl: 0, h: 2.52, sky: 0.12, moon: 0.05 }), lamps: () => [[-1.35, 1.0, 1.8, 1.6], [0.3, 2.15, 0.9, 2.2]], wins: (f, b) => [[-1.9, 1.5, b.Z1, 0, -1, 1.5], [1.9, 1.5, b.Z1, 0, -1, 1.5], [0, 1.6, b.Z1, 0, -1, 0.7], [b.X1, 1.5, 1.2, -1, 0, 0.8]], show: 26 },
  museum: { of: /^f0\./, lay: museum, box: (f) => ({ X0: -f.w / 2 + 0.235, X1: f.w / 2 - 0.235, Z0: -0.3, Z1: f.d / 2 - 0.2, fl: 0, h: 2.52, sky: 0.12, moon: 0.05 }), lamps: () => [[-2.2, 1.95, 1.45, 1.6], [2.3, 1.95, 1.45, 1.6]], wins: (f, b) => [[-3.6, 1.5, b.Z1, 0, -1, 1.5], [3.6, 1.5, b.Z1, 0, -1, 1.5], [b.X0, 1.5, 1.3, 1, 0, 0.9], [b.X1, 1.5, 1.3, -1, 0, 0.9]], show: 26 },
  market: { of: null, lay: market, box: (f) => ({ X0: -f.w / 2, X1: f.w / 2, Z0: -f.d / 2, Z1: f.d / 2, fl: 0, h: 3.0, w: f.w, d: f.d, open: true, sky: 0.22, moon: 0.06 }), lamps: () => [[-1.45, 2.42, 0.62, 1.2], [1.45, 2.42, 0.62, 1.2]], wins: (f, b) => [[-1.6, 1.8, b.Z1, 0, -1, 3], [1.6, 1.8, b.Z1, 0, -1, 3], [b.X0, 1.8, 0, 1, 0, 2.4], [b.X1, 1.8, 0, -1, 0, 2.4], [0, 2.0, b.Z0, 0, 1, 1.6]], show: 34 },
};
/** The street windows of the houses one does walk into (town-rooms.js, work-goods.js): open on their rooms while those are drawn. */
export const SEEN = { slipShed: /^big$/ };
export function createFronts({ B, wins = [], glass = null, lit = () => true, hall = null, rooms = null }) {
  const group = new THREE.Group(), places = [], shown = [], glassOf = (key, of) => wins.filter((w) => w.key === key && of.test(w.id) && w.glass[1] > w.glass[0]).map((w) => w.glass); group.name = 'town-fronts';
  for (const r of rooms ? rooms.rooms : []) if (SEEN[r.key]) shown.push({ key: r.key, room: r, panes: glassOf(r.key, SEEN[r.key]), open: false, was: null });
  for (const key in FRONTS) {
    const f = B[key], F = FRONTS[key]; if (!f) continue; const box = F.box(f), on = F.lamps(f), none = [], is = () => key === 'market' || lit(key);
    const api = openPlace({ f, box, inside: key === 'market' && hall ? (x, y, z) => hall.inside(f.x + x * Math.cos(f.ry) + z * Math.sin(f.ry), f.y + y, f.z - x * Math.sin(f.ry) + z * Math.cos(f.ry)) : undefined, wins: F.wins(f, box), lamps: () => (is() ? on : none), key: () => (is() ? key : ''), lay: F.lay, show: F.show, at: [0, f.d / 2] }, 'front-' + key), panes = F.of ? glassOf(key, F.of) : [];
    group.add(api.group); places.push({ key, api, panes, open: false, was: null });
  }
  /** The painted panes of a front away (open) or back. */
  function pane(p, open) {
    p.open = open; if (!glass || !p.panes.length) return; const A = glass.attributes.position; p.was ??= p.panes.map(([a, b]) => A.array.slice(a * 3, b * 3));
    p.panes.forEach(([a, b], i) => { if (open) for (let v = a; v < b; v++) { A.array[v * 3] = p.was[i][0]; A.array[v * 3 + 1] = p.was[i][1]; A.array[v * 3 + 2] = p.was[i][2]; } else A.array.set(p.was[i], a * 3); A.addUpdateRange(a * 3, (b - a) * 3); }); A.needsUpdate = true;
  }
  return { group, places, shown, hall, inside: null,
    /** Returns the open hall while the player is in it. */
    update(P, dark) { this.inside = null; for (const p of places) { const r = p.api.update(P, dark); if (r) this.inside = r; const on = p.api.rooms[0].mesh.visible; if (on !== p.open) pane(p, on); }
      for (const p of shown) { const on = p.room.mesh.visible && (dark < 0.3 || rooms.inside === p.room || lit(p.key)); if (on !== p.open) pane(p, on); } return this.inside; },   // (after hours the panes stay dark, unless somebody is in)
    dispose() { for (const p of places) p.api.dispose(); } };
}
