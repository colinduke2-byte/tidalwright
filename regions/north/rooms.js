// Tidewright: the rooms of Ravenhithe you can walk into: the hall with its fire, a cabin beside it and the net loft under the two-storey
// house. They are made and lit as the home town's rooms are (town-rooms.js: baked light, by day from the windows and the open door, after
// dark from the lamps and the fire; drawn only while you stand near), in the north's own things: dark boards, woven hangings, dried cod
// under the beams. town.js builds the houses' shells round them.
//   ROOMED                      house id -> { kind, furnish, who }
//   hallFloor(L, floor)         where the hall's room stands
//   roomList(plan, { floorOf, H, windowsOf, wallOf })   what town-rooms.js roomsSteps builds
//   FOLK                        room kind -> who is in (town-indoors.js PEOPLE's shape): no words and no prompt
//   createDoors(rooms, plan)    the leaves that swing open as you come near
import * as THREE from 'three';
import * as S from '../../shore.js';
import { FURNISH } from '../../town-rooms.js';
import { COL } from './town-parts.js';

const lin = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; }, mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k], rnd = (i, j = 0, k = 0) => { const s = Math.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453; return s - Math.floor(s); };
const C = { board: lin('#8a6a4a'), boardD: lin('#5f4833'), dark: lin('#4a382a'), post: lin('#7a5a3c'), carve: lin('#a07a4e'), stone: lin('#8f9294'), stoneL: lin('#adb0ae'), soot: lin('#24211f'), ash: lin('#6a6660'), iron: lin('#3b4249'), rope: lin('#b39a6c'),
  madder: lin('#a8412f'), woad: lin('#3b5f7c'), weld: lin('#d0a344'), wool: lin('#e4dac4'), moss: lin('#5d6f49'), cod: lin('#c9bfa2'), codD: lin('#9a8d70'), oak: lin('#74563a'), clay: lin('#a86a4a'), ember: [2.4, 0.8, 0.16], fleece: lin('#d8d2c2') };

/** The panes seen from within: day in them by day, night after dark. In the room's frame, inside the kit's own list, marked for the light (room-kit.js: tag 3). */
function panes(G, R) {
  G.P.tag = 3;
  for (const q of R.ops) {
    const A = R.at[q.side], o = q.o ?? -0.012, n = 2; for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) { const u0 = q.u0 + (q.u1 - q.u0) * i / n, u1 = q.u0 + (q.u1 - q.u0) * (i + 1) / n, v0 = q.v0 + (q.v1 - q.v0) * j / 2, v1 = q.v0 + (q.v1 - q.v0) * (j + 1) / 2; G.P.quad(A(u0, v0, o), A(u1, v0, o), A(u1, v1, o), A(u0, v1, o), [1, 1, 1]); }
  }
  G.P.tag = 0;
  for (const q of R.ops) { const A = R.at[q.side], um = (q.u0 + q.u1) / 2, vm = (q.v0 + q.v1) / 2, bar = (a, b) => G.P.beam(a, b, 0.018, C.wool); bar(A(um, q.v0, 0), A(um, q.v1, 0)); bar(A(q.u0, vm, 0), A(q.u1, vm, 0)); }
}

/** A woven hanging on a wall: bands of madder, woad and weld with a row of lozenges, a rod and a fringe. at(u, v, o) as town-rooms.js gives. */
function hanging(G, at, u, v, w, h, k) {
  const { P } = G, cs = [[C.madder, C.wool, C.woad], [C.woad, C.weld, C.madder], [C.moss, C.wool, C.madder]][k % 3], q = (a, b, c, d, o, col) => P.quad(at(a, c, o), at(b, c, o), at(b, d, o), at(a, d, o), col), rows = 9;
  G.as(KD.cloth, () => { for (let r = 0; r < rows; r++) { const a = v - h / 2 + h * r / rows, b = a + h / rows; q(u - w / 2, u + w / 2, a, b, 0.035, r % 4 === 0 ? cs[1] : r % 2 ? cs[0] : mul(cs[2], 0.9)); }
  for (let i = 0, n = Math.round(w / 0.22); i < n; i++) for (const m of [-0.17, 0.22]) { const x = u - w / 2 + (i + 0.5) * w / n, y = v + m * h, e = 0.07; P.quad(at(x, y - e, 0.045), at(x + e * 0.8, y, 0.045), at(x, y + e, 0.045), at(x - e * 0.8, y, 0.045), i % 2 ? cs[1] : C.weld); } });
  P.beam(at(u - w / 2 - 0.08, v + h / 2 + 0.02, 0.05), at(u + w / 2 + 0.08, v + h / 2 + 0.02, 0.05), 0.022, C.post);
  for (let i = 0, n = Math.round(w / 0.09); i < n; i++) { const x = u - w / 2 + (i + 0.5) * w / n; P.quad(at(x - 0.02, v - h / 2 - 0.09, 0.04), at(x + 0.02, v - h / 2 - 0.09, 0.04), at(x + 0.02, v - h / 2, 0.04), at(x - 0.02, v - h / 2, 0.04), C.wool); }
}
/** A pole of split cod hung in pairs under the beams: each opened flat and curled by the smoke, the tail over the pole. */
function* codPole(G, a, b, n) {
  const { P, R } = G; G.as(KD.wood, () => G.tube([a, b].map((q) => [q[0], q[1] - R.fl, q[2]]), 0.022, 8, C.post, { caps: true })); const W = [0.05, 0.015, 0.038, 0.07, 0.078, 0.06, 0.022];
  const at2 = (v) => { const q = v * 6, i = Math.min(5, Math.floor(q)), t = q - i, p = (k) => W[Math.max(0, Math.min(6, k))]; return Math.max(0.012, 0.5 * (2 * p(i) + (p(i + 1) - p(i - 1)) * t + (2 * p(i - 1) - 5 * p(i) + 4 * p(i + 1) - p(i + 2)) * t * t + (3 * p(i) - p(i - 1) - 3 * p(i + 1) + p(i + 2)) * t * t * t)); }, M = 11;
  for (let i = 0; i < n; i++) { if (i % 3 === 2) yield; const t = (i + 0.5) / n, x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t, z = a[2] + (b[2] - a[2]) * t, L = 0.42 + 0.16 * rnd(i, x, z), along = Math.abs(b[0] - a[0]) > Math.abs(b[2] - a[2]), c = mul(i % 3 ? C.cod : C.codD, 0.85 + 0.3 * rnd(i, 3));
    G.item('cod', () => G.as(KD.cloth, () => { for (const s of [-1, 1]) { const r = Array.from({ length: M + 1 }, (_, k) => { const v = k / M, w = at2(v), q = []; for (let j = -3; j <= 3; j++) { const t2 = j * j / 9, u = j / 3 * w * (1 + 0.05 * rnd(i, k >> 1, j)), e = s * (0.02 + 0.026 * Math.min(1, v * 3) + 0.012 * Math.sin(v * 3 + i) + 0.026 * (1 - t2) * Math.min(1, v * 5) * Math.min(1, (1 - v) * 4 + 0.25) + 0.012 * t2 * (i % 2 ? 1 : -1)); q.push(along ? [x + u, y - L * v + 0.012, z + e] : [x + e, y - L * v + 0.012, z + u]); } return q; }); P.loft(r, s > 0 ? c : mul(c, 0.94), { close: false, flip: s < 0 !== along }); } }), true); yield; }
}
/** A fleece thrown over a seat: soft tufts, a ragged edge, hanging a little over it. */
const fleece = (G, x, y, z, w, d) => G.item('fleece', () => { const n = 14, m = 7, r = []; for (let i = 0; i <= n; i++) { const q = []; for (let j = 0; j <= m; j++) { const u = i / n * 2 - 1, v = j / m * 2 - 1, k = Math.max(Math.abs(u), Math.abs(v)), l = Math.hypot(u, v) || 1, sq = 1 - 0.2 * (l - 1) * (l > 1 ? 1 : 0), rag = k > 0.99 ? 1 - 0.09 * rnd(i, j, x) : 1; q.push([x + u * sq * rag * w / 2, G.R.fl + y + (k > 0.99 ? 0.002 : 0.034 + 0.03 * rnd(i, j, z)), z + v * sq * rag * d / 2]); } r.push(q); } G.as(KD.cloth, () => G.P.loft(r, (i, j) => mul(C.fleece, 0.9 + 0.2 * rnd(i, j, 4)), { close: false })); });
const KD = { wood: 1, cloth: 5, stone: 9 };

const HALLH = { in: 2.5, aisle: 1.5, nave: 2.85, ridge: 6.0, high: [-6.4, -3.2, 0, 3.2, 6.4], high0: 2.2 };   // (town.js HALL: heights over the wall's top)
/** The hall: posts and tie beams, the long hearth, tables down both ends, benches, hangings and the winter's cod in the smoke. */
function* hall(G, R) {
  R.sky = 0.2;   // what comes down through the smoke hole
  R.at.c = (u, v, o = 0) => [u, v, HALLH.in - 0.24 - o]; for (const u of HALLH.high) R.wins.push([u, R.top + HALLH.high0, HALLH.in - 0.24, 0, -1, 1.6]); yield;   // (the row of small panes under the upper roof)
  const { X0, X1, Z0, Z1, at, fl } = R, { box, beam, lathe, block, round, shade, glow, P } = G, K = HALLH, top = R.top;
  // the roof within: boards under both slopes, the raised middle's walls between them
  const inn = (a, b, c, d, col) => { const m = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2, (a[2] + c[2]) / 2], u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; (-m[0] * n[0] * 0.3 + (2 - m[1]) * n[1] - m[2] * n[2] > 0 ? P.quad(a, b, c, d, col) : P.quad(d, c, b, a, col)); };
  const NX = X1 - 0.52, tint = (i, k) => mul(rnd(i, k, 7) < 0.3 ? C.boardD : C.board, (0.5 + 0.3 * rnd(i, k)) * k);
  yield; for (const s of [-1, 1]) {
    const run = (x0, x1, z0, y0, z1, y1, m, n, k) => { for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = x0 + (x1 - x0) * i / n, b = x0 + (x1 - x0) * (i + 1) / n, t0 = j / m, t1 = (j + 1) / m, zz = (t) => s * (z0 + (z1 - z0) * t), yy = (t) => y0 + (y1 - y0) * t; inn([a, yy(t0), zz(t0)], [b, yy(t0), zz(t0)], [b, yy(t1), zz(t1)], [a, yy(t1), zz(t1)], tint(i + s * 40, k)); } };
    const tilt = (z) => top + K.aisle * (Z1 + 0.35 - z) / (Z1 + 0.35 - K.in) - 0.07;
    run(X0, X1, Z1, tilt(Z1), K.in - 0.1, tilt(K.in - 0.1), 2, 36, 1); yield; run(X0 + 0.52, NX, K.in - 0.23, top + K.aisle - 0.08, K.in - 0.23, top + K.nave, 1, 30, 1.1); yield; run(X0 + 0.52, NX, K.in - 0.23, top + K.nave - 0.02, 0, top + K.ridge - 0.2, 3, 34, 0.95); yield;
    // the ends, up to the ridge
    const ex = s * NX, hz = (y) => (y < top + K.nave ? K.in - 0.23 : (K.in - 0.23) * (top + K.ridge - 0.2 - y) / (K.ridge - 0.2 - K.nave)); for (let i = 0; i < 8; i++) { const y0 = top + K.aisle - 0.1 + i * 0.57, y1 = Math.min(top + K.ridge - 0.2, y0 + 0.56); if (y1 > y0) for (const q of [-1, 1]) inn([ex, y0, 0], [ex, y0, q * hz(y0)], [ex, y1, q * hz(y1)], [ex, y1, 0], tint(i, 1.1)); yield; }
    for (let i = 0; i < 4; i++) { const w = X1 * s, zz = (y) => Z1 + 0.35 - (y - top + 0.07) * (Z1 + 0.35 - K.in) / K.aisle, y0 = top - 0.02 + i * 0.36, y1 = y0 + 0.35; for (const q of [-1, 1]) inn([w, y0, 0], [w, y0, q * Math.min(Z1, zz(y0))], [w, y1, q * Math.min(Z1, zz(y1))], [w, y1, 0], tint(i + 20, 1.1)); yield; } yield;
    inn([NX * s, top + K.aisle - 0.09, -K.in], [X1 * s, top + K.aisle - 0.09, -K.in], [X1 * s, top + K.aisle - 0.09, K.in], [NX * s, top + K.aisle - 0.09, K.in], tint(3, 1)); yield;
    beam([X0 + 0.52, top + K.aisle - 0.05, s * (K.in - 0.2)], [NX, top + K.aisle - 0.05, s * (K.in - 0.2)], 0.1, C.dark); yield;   // the wall plate of the raised middle
    box(0, top - fl + 0.04, s * (Z1 - 0.1), X1 - X0, 0.28, 0.2, C.dark); yield;
  }
  beam([X0 + 0.52, top + K.ridge - 0.24, 0], [NX, top + K.ridge - 0.24, 0], 0.2, C.dark);
  yield;
  // tie beams, king posts, rafters, and four carved posts from the floor
  yield; for (const u of [-5.4, -1.8, 1.8, 5.4]) {
    box(u, top - fl - 0.1, 0, 0.24, 0.26, Z1 - Z0, C.dark); for (const s of [-1, 1]) { beam([u, top + 0.02, s * (K.in - 0.2)], [u, top + K.aisle - 0.05, s * (K.in - 0.2)], 0.09, C.post); beam([u, top + K.nave, s * (K.in - 0.2)], [u, top + K.ridge - 0.35, 0], 0.075, C.dark); yield; beam([u, top + 0.05, s * 1.3], [u, top + 1.2, s * (K.in - 0.25)], 0.06, C.dark); yield; } yield;
    beam([u, top + K.nave - 0.1, -K.in + 0.15], [u, top + K.nave - 0.1, K.in - 0.15], 0.08, C.dark);
  yield; }
  yield; for (const u of [-5.4, 5.4]) for (const s of [-1, 1]) {
    const z = s * 2.5; shade(u, z, 0.24, 0.24, 0.5); box(u, 0.12, z, 0.4, 0.24, 0.4, C.stone); box(u, (top - fl) / 2 + 0.05, z, 0.24, top - fl - 0.2, 0.24, C.post); round(u, z, 0.24);
    for (let i = 0; i < 5; i++) { box(u, 0.75 + i * 0.36, z, 0.29, 0.05, 0.29, C.carve); for (const [dx, dz] of [[0.125, 0], [-0.125, 0], [0, 0.125], [0, -0.125]]) { const e = 0.07, y = fl + 0.93 + i * 0.36, x = u + dx * 1.02, zz = z + dz * 1.02; if (i < 4) dx ? P.quad([x, y - e, zz], [x, y, zz - e], [x, y + e, zz], [x, y, zz + e], C.carve) : P.quad([x, y - e, zz], [x + e, y, zz], [x, y + e, zz], [x - e, y, zz], C.carve); } }
    for (const q of [-1, 1]) beam([u, top - 0.75, z], [u, top - 0.18, z + q * 0.55], 0.055, C.post);
  }
  yield;
  // the hearth: a kerb of stones, ash and embers, the pot on its chain from a beam
  yield; for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283, r = 0.98 + 0.05 * rnd(i, 1); P.push(Math.sin(a) * r, fl + 0.13, Math.cos(a) * r, a); const h = 0.27 + 0.06 * rnd(i, 2); G.as(KD.stone, () => P.blob(0, -0.13, 0, 0.385, h, 0.31, mul(i % 3 ? C.stone : C.stoneL, 0.8 + 0.3 * rnd(i, 3)), 4.5, 16, 6), i); yield; P.pop(); yield; }
  yield; lathe(0, 0, 0, [[0.86, 0.1], [0.5, 0.15], [0, 0.18]], 12, C.ash); glow(() => { for (let i = 0; i < 12; i++) { const a = i * 2.4, r = 0.1 + 0.4 * rnd(i, 4); P.blob(Math.sin(a) * r, fl + 0.15 + 0.03 * rnd(i, 6), Math.cos(a) * r, 0.17, 0.075, 0.14, mul(C.ember, 0.6 + 0.6 * rnd(i, 5)), 2.6, 9, 3); } }, 2); yield; glow(() => { for (let i = 0; i < 9; i++) { const a = i * 2.4 + 0.5, r = 0.05 + 0.26 * Math.sqrt(i / 9), h = (0.5 - 0.7 * r) * (0.75 + 0.5 * rnd(i, 7)), x = Math.sin(a) * r, z = Math.cos(a) * r; for (const [k, c0, c1] of [[1]]) P.tube([[x, fl + 0.18, z], [x + 0.02, fl + 0.18 + h * 0.4 * k, z], [x - 0.02 * (i % 2), fl + 0.18 + h * 0.75 * k, z + 0.01], [x + 0.01, fl + 0.18 + h * k, z]], (t) => 0.062 * k * Math.sin(Math.min(1, t * 1.6 + 0.3) * Math.PI / 2) * (1 - t) ** 0.8 + 0.002, 8, (q) => [[3.1, 1.9, 0.5], [2.9, 1.2, 0.18], [2.3, 0.55, 0.06], [2, 0.4, 0.05]][q] || C.ember); } }, 2);
  yield; for (const [x, z, r] of [[-0.25, 0.1, 0.5], [0.2, -0.15, 1.4], [0.02, 0.05, 2.5]]) G.as(KD.wood, () => G.tube([[x - Math.sin(r) * 0.55, 0.2, z - Math.cos(r) * 0.55], [x + Math.sin(r) * 0.55, 0.29, z + Math.cos(r) * 0.55]], 0.055, 10, mul(C.soot, 1.6), { caps: C.boardD })); yield;
  R.lamps.push([0, fl + 0.75, 0, 2.6, 1], [0, fl + 1.6, 0, 1.4, 1]); yield; round(0, 0, 1.12);
  beam([-1.8, top - 0.05, 0], [1.8, top - 0.05, 0], 0.07, C.dark); for (const [a, b] of [[top - 0.1, 1.62]]) beam([0.0, a, 0], [0.0, b, 0], 0.014, C.iron); yield; for (const s of [-1, 1]) beam([0, 1.62, 0], [s * 0.2, 1.34, 0], 0.01, C.iron); lathe(0, 0.9, 0, [[0, 0], [0.11, 0.008], [0.19, 0.045], [0.245, 0.1], [0.27, 0.17], [0.265, 0.24], [0.245, 0.31], [0.225, 0.35], [0.235, 0.38], [0.262, 0.4], [0.25, 0.41], [0.21, 0.37], [0, 0.33]], 24, C.iron, { kind: 7 });
  // a long table down each end, benches to it, the bread and bowls on it
  yield; for (const s of [-1, 1]) {
    const x = s * 6.55, L = 4.3; shade(x, 0, 0.46, L / 2 + 0.1); for (const q of [-1, 0, 1]) box(x + q * 0.27, 0.76, 0, 0.26, 0.06, L, mul(C.oak, 1.1 + 0.12 * q)); yield; for (const z of [-1.6, 0, 1.6]) { box(x, 0.37, z, 0.1, 0.74, 0.12, C.dark); box(x, 0.68, z, 0.72, 0.09, 0.1, C.dark); box(x, 0.05, z, 0.66, 0.09, 0.12, C.dark); yield; } block(x, 0, 0.42, L / 2, 0.8); yield;
    for (const q of [-1, 1]) { G.bench(x + q * 0.72, 0, L - 0.4, false); fleece(G, x + q * 0.72, 0.47, (q * s) * 0.9, 0.32, 0.8); } yield;
    for (let i = 0; i < 6; i++) { const z = -1.75 + i * 0.7, q = i % 2 ? 1 : -1; lathe(x + q * 0.22, 0.79, z, [[0.05, 0], [0.12, 0.05], [0.13, 0.075], [0.08, 0.04], [0, 0.025]], 9, mul(C.carve, 0.8 + 0.3 * rnd(i, s))); yield; if (i % 2) G.mug(x + q * 0.24, 0.79, z + 0.2, C.clay); yield; } yield;
    lathe(x, 0.79, -0.3, [[0.15, 0], [0.17, 0.05], [0.12, 0.1], [0, 0.12]], 10, lin('#b0824a')); lathe(x, 0.79, 0.75, [[0.09, 0], [0.12, 0.12], [0.07, 0.24], [0.09, 0.29], [0, 0.27]], 9, C.clay); yield; G.candle(x, 0.79, 0.25); G.candle(x, 0.79, -1.3);
  yield; }
  yield;
  // benches along the walls: the back one, where the old hands sit (town.js seats them), and the ends
  yield; box(0, 0.45, Z0 + 0.52, X1 - X0 - 2.4, 0.1, 0.5, C.oak); for (let u = -6; u <= 6; u += 2) box(u, 0.2, Z0 + 0.52, 0.12, 0.4, 0.42, C.dark); yield; shade(0, Z0 + 0.55, X1 - 1.2, 0.3, 0.6); for (const u of [-5.6, -1.6, 1.5, 5.6]) fleece(G, u, 0.5, Z0 + 0.52, 0.9, 0.42); yield; block(0, Z0 + 0.5, X1 - 1.2, 0.27, 0.6);
  // the walls: hangings, the oars, a votive boat under the beams, cod in the smoke, nets, barrels
  yield; for (const [i, u] of [-6.2, -3.7, 3.7, 6.2].entries()) hanging(G, at.b, u, fl + 1.75, 1.5, 1.35, i); hanging(G, at.b, 0, fl + 1.85, 2.2, 1.5, 1);
  yield; for (const s of [-1, 1]) { hanging(G, s < 0 ? at.l : at.r, 0, fl + 1.95, 2.6, 1.2, s < 0 ? 2 : 0); }
  yield; for (const s of [-1, 1]) for (const d of [0, 0.22]) { beam(at.b(s * 1.75 + d * s, fl + 0.55, 0.12), at.b(s * (2.35 + d), fl + 2.75, 0.06), 0.028, C.carve); const p = at.b(s * (1.78 + d), fl + 0.75, 0.115); box(p[0], 0.75, p[2], 0.13, 0.6, 0.025, C.carve); }
  yield; { const y = top - 0.95, z = 1.35, c = C.madder; for (const [q, e] of [[-1.8, 1], [1.8, 1]]) if (q > 0) { { const w = (t) => 0.2 * (1 - Math.min(1, Math.abs(t) / 0.93) ** 2.4), h = (t) => 0.3 * (t / 0.9) ** 2, rows = []; for (let i = 0; i <= 16; i++) { const t = -0.92 + 1.84 * i / 16, q = []; for (let j = 0; j <= 8; j++) { const e = (j / 8 * 2 - 1) * Math.PI / 2; q.push([t, y + h(t) + 0.2 * (1 - Math.cos(e) ** 0.8), z + Math.sin(e) * (w(t) + 0.004)]); } rows.push(q); } G.as(KD.wood, () => P.loft(rows, (i, j) => (j === 1 || j === 6 ? C.weld : c), { close: false })); for (const s of [-1, 1]) G.as(KD.wood, () => G.tube(rows.map((q) => { const p = q[s < 0 ? 0 : 8]; return [p[0], p[1] - fl, p[2]]; }), 0.011, 6, C.weld, { caps: true })); } beam([0, y + 0.05, z], [0, y + 0.85, z], 0.014, C.post); { const q = []; for (let i = 0; i <= 6; i++) { const e = []; for (let j = 0; j <= 4; j++) { const u = i / 3 - 1, v = j / 4; e.push([u * 0.31, y + 0.33 + 0.46 * v, z + 0.02 + 0.09 * (1 - u * u) * Math.sin(v * Math.PI)]); } q.push(e); } G.as(KD.cloth, () => P.loft(q, (i) => (i % 2 ? C.wool : C.madder), { close: false })); G.as(KD.wood, () => G.tube([[-0.34, y - fl + 0.8, z + 0.02], [0.34, y - fl + 0.8, z + 0.02]], 0.01, 6, C.post, { caps: true })); } for (const d of [-0.7, 0.7]) beam([d, y + 0.4, z], [d * 0.5, top + 0.02, z], 0.006, C.rope); } }
  yield; for (const s of [-1, 1]) for (const [z, y] of [[-1.1, 0.5], [0.9, 0.9]]) yield* codPole(G, [s * 1.9, top + y, z], [s * 5.3, top + y, z], 15);
  yield; G.barrel(-2.35, Z1 - 0.45, 1.05); G.barrel(-3.1, Z1 - 0.42, 0.9); lathe(-2.35, 0.86, Z1 - 0.45, [[0.05, 0], [0.12, 0.06], [0.1, 0.1], [0, 0.04]], 8, C.carve);
  yield; box(2.75, 0.3, Z1 - 0.4, 1.2, 0.6, 0.56, C.oak); box(2.75, 0.62, Z1 - 0.4, 1.26, 0.07, 0.62, C.post); for (const d of [-0.42, 0.42]) box(2.75 + d, 0.33, Z1 - 0.4, 0.07, 0.64, 0.6, C.iron); yield; block(2.75, Z1 - 0.4, 0.64, 0.33, 0.66); fleece(G, 2.75, 0.67, Z1 - 0.4, 1.0, 0.4);
  yield; for (let i = 0; i < 9; i++) for (let r = 0; r < 4; r++) if (i + r < 11) { const x = X1 - 0.35 - r * 0.02, z = Z1 - 0.35 - i * 0.18; beam([x - 0.25, fl + 0.12 + r * 0.17, z], [x + 0.22, fl + 0.12 + r * 0.17, z], 0.08, mul(C.post, 0.8 + 0.4 * rnd(i, r))); } yield;   // birch for the fire
  block(X1 - 0.35, Z1 - 1.05, 0.33, 0.8, 0.8);
  yield; for (const s of [-1, 1]) G.lamp(s * 5.4, 0, 1.12); G.lamp(-3.6, 2.6, 0.2); G.lamp(3.6, 2.6, 0.2);
  yield; G.rug(0, 2.35, 0.9, 0.42, [C.madder, C.wool, C.woad]);
  panes(G, R);
}
const withPanes = (fn) => function* (G, R) { yield* fn(G, R); panes(G, R); };
/** The net loft: a workroom, its bench under the lamp, nets and floats, a line of cod, and the stove side of a fisher's house. */
const loft = withPanes(function* (G, R) { R.tableAt = [R.X1 - 0.72, 0.4];   /* (by the wall: this door is where the home net loft has its table) */ yield* FURNISH.netloft(G, R); yield* codPole(G, [R.X0 + 1.6, R.h - 0.22, 0.62], [R.X1 - 0.5, R.h - 0.22, 0.62], 11); });
const cabin = withPanes(function* (G, R) { yield* FURNISH.home(G, R); hanging(G, R.at.r, 0.9, R.fl + 1.55, 1.0, 1.0, 1); });

export const ROOMED = { h2: { kind: 'cabin', furnish: cabin, wall: lin('#c9b48c'), dado: lin('#8c4a3c') }, h4: { kind: 'loft', furnish: loft, wall: lin('#a98a62'), dado: lin('#6f6a5c') } };
/** The hall's floor for its room (town.js hall(): the boards' top is 0.11 over `floor`). */
const faces = (win, door, W, D) => { const F = { f: [[], [], [], [], []], b: [[], [], [], [], []], r: [[], [], [], [], []], l: [[], [], [], [], []] }, ops = []; for (const [u, v, off, y] of win) { const s = off === 0 ? 'f' : off === Math.PI ? 'b' : off > 0 ? 'r' : 'l', c = s === 'f' ? u : s === 'b' ? -u : s === 'r' ? -v : v, q = { u0: c - 0.38, u1: c + 0.38, v0: y - 0.43, v1: y + 0.43, side: s }; F[s][4].push(q); ops.push(q); } F.f[4].push(door); return { F, ops }; };
export function roomList(plan, { floorOf, H, windowsOf, wallOf }) {
  const out = [];
  for (const h of plan.houses) {
    const Q = ROOMED[h.id]; if (!Q) continue;
    const floor = floorOf(h, H), y1 = h.kind === 'two' ? 2.3 : wallOf(h), { F, ops } = faces(windowsOf(h).filter((w) => w[3] < 2.0), { u0: h.doorU - 0.48, u1: h.doorU + 0.48, v0: 0.06, v1: 1.9, door: true }, h.w, h.dp);
    out.push({ key: h.id, kind: Q.kind, f: { x: h.x, y: floor, z: h.z, ry: h.ry, w: h.w, d: h.dp }, box: { wallH: y1, top: floor + y1, faces: F, ops, furnish: Q.furnish, plot: { cx: 0, cz: 0, hw: h.w / 2 + 0.2, hd: h.dp / 2 + 0.2 }, wall: Q.wall, dado: Q.dado } });
  }
  { const L = plan.hall, floor = floorOf(L, H) - 0.25, y = 1.35 - 0.06, { F, ops } = faces([-6, -3.4, 3.4, 6].map((u) => [u, 0, 0, y]), { u0: -L.gap / 2, u1: L.gap / 2, v0: 0.06, v1: 2.15, door: true });
    const high = HALLH.high.flatMap((u) => [{ side: 'c', o: 0.02, u0: u - 0.3, u1: u + 0.3, v0: 2.94 + HALLH.high0 - 0.26, v1: 2.94 + HALLH.high0 + 0.26 }]);
    out.push({ key: 'hall', kind: 'hall', f: { x: L.x, y: floor + 0.06, z: L.z, ry: L.ry, w: L.w - 0.36, d: L.dp - 0.36 }, box: { wallH: 3, h: 2.94, open: 8.4, show: 34, wall: lin('#94714e'), dado: lin('#6d5038'), top: floor + 3, faces: F, ops: [...ops, ...high], furnish: hall, plot: { cx: 0, cz: 0, hw: L.w / 2, hd: L.dp / 2 } } }); }
  return out;
}

const pal = (skin, shade, hair, shirt, shorts, accent) => ({ skin, skinShade: shade, hair, shirt, stripe: '#e9e2d0', trim: '#e9e2d0', shorts, shortsTrim: shorts, belt: '#4a3628', accent, hat: '#6a5a4a', hatLight: '#7f6d5a', hatEdge: '#40352a' });
export const FOLK = {
  cabin: [{ id: 'north-spinner', hours: [[7, 22]], at: (R) => [R.x0 + 1.55, R.z0 + 1.0, -0.9], acts: ['tend', 'watch', 'lean'],
    look: { palette: pal('#e8b891', '#c4916a', '#c9c3b6', '#7a3a34', '#3b4450', '#d0a344'), hair: 'bun', hat: false, top: 'jersey', sleeve: 'long', legs: 'trousers', feet: 'boot', build: 'sturdy', height: 0.95, apron: '#d9cfb6' } }],
  loft: [{ id: 'north-mender', hours: [[6.5, 21]], at: (R) => [R.x0 + 1.05, R.z1 - 0.8, -1.57], acts: ['tend', 'write', 'lean'],
    look: { palette: pal('#dca077', '#b97f58', '#7a4a2a', '#3f5a6c', '#4a4038', '#a8412f'), hair: 'crop', hat: 'watch', top: 'jersey', sleeve: 'long', legs: 'trousers', feet: 'boot', build: 'broad', height: 1.0, face: { beard: 'full' } } }],
};

/** The leaves of the roomed houses' doors: shut from the street, swinging in as you come up to them. */
export function createDoors(rooms, plan) {
  const list = [];
  for (const r of rooms.rooms) { const h = plan.houses.find((q) => q.id === r.key); if (!h) continue;
    const b = new S.Builder(5), n = 5, w = 0.98; for (let i = 0; i < n; i++) S.box(b, w * (i + 0.5) / n, 0.93, 0, w / n - 0.012, 1.84, 0.05, COL.wood.clone().multiplyScalar(0.72 + 0.3 * rnd(i, h.ds)), 0); for (const y of [0.35, 1.5]) S.box(b, w * 0.42, y, 0, w * 0.8, 0.06, 0.075, COL.iron, 0); S.box(b, w * 0.88, 0.95, 0, 0.05, 0.14, 0.1, COL.iron, 0);
    const m = new THREE.Mesh(b.geometry(), S.mats().solid), c = Math.cos(h.ry), s = Math.sin(h.ry), u = h.doorU - 0.49, v = h.dp / 2 - 0.02; m.name = 'ravenhithe-door-' + h.id; m.position.set(h.x + u * c + v * s, r.f.y + 0.06, h.z - u * s + v * c); m.rotation.y = h.ry; m.visible = false; rooms.group.add(m);
    list.push({ r, m, ry: h.ry, open: 0 }); }
  return { list, update(dt) { for (const D of list) { const want = D.r.near < 2.7 || rooms.inside === D.r ? 1 : 0; D.m.visible = D.r.near < 330; if (D.open !== want) { D.open = want > D.open ? Math.min(1, D.open + dt * 2.6) : Math.max(0, D.open - dt * 1.8); const k = D.open * D.open * (3 - 2 * D.open); D.m.rotation.y = D.ry + k * 1.75; } } } };
}
