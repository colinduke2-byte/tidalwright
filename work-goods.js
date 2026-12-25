// work-goods.js: what stands in the three places of work at Gullhaven with a room of their own (town-rooms.js ROOMS): the shipwright's shed, the
// harbour office, the harbour museum. Written as the other rooms are (town-rooms.js FURNISH); where their people stand: work-rooms.js STANDS.
//   WORK                   kind -> its furniture, a generator (G, R)
//   LOOK                   kind -> its walls, floor and trim, how near it is drawn (seen through its street windows: town-fronts.js)
import { K } from './room-kit.js';
import { lin, mul, rnd, C } from './room-goods.js';
import { mountFish, cutFish } from './mounted-fish.js';

const TAU = Math.PI * 2;
/** P with its floor at the room's floor, as the G functions have it: heights here are over the boards one stands on. */
function lifted(P, fl) {
  let n = 0; const y = () => (n ? 0 : fl), up = (p) => (n ? p : [p[0], p[1] + fl, p[2]]), at = (f) => (x, v, ...a) => P[f](x, v + y(), ...a);
  return { box: at('box'), lathe: at('lathe'), blob: at('blob'), push: (x, v, ...a) => { P.push(x, v + y(), ...a); n++; }, pop: () => { P.pop(); n--; }, tube: (p, ...a) => P.tube(p.map(up), ...a), beam: (a, b, ...o) => P.beam(up(a), up(b), ...o), loft: (r, ...a) => P.loft(r.map((l) => l.map(up)), ...a), quad: (a, b, c, d, ...o) => P.quad(up(a), up(b), up(c), up(d), ...o) };
}

// ── a boat's lines, for the model in the museum and for the boat on the stocks: along +x to the bow, keel at y 0 ──────────────────────────
const lines = (L, W, D) => (t, s) => { const b = W / 2 * (t > 0.45 ? 1 - ((t - 0.45) / 0.55) ** 2.7 : 1 - 0.4 * ((0.45 - t) / 0.45) ** 2), rise = 0.12 * D * ((t - 0.4) / 0.6) ** 2, top = D * (1 + 0.24 * (2 * t - 0.85) ** 2), a = Math.abs(s); return [(t - 0.5) * L + (t > 0.9 ? (t - 0.9) * L * 0.55 * a : 0), rise + (top - rise) * a ** 2.1, Math.sign(s) * Math.max(0.004, b) * a ** 0.62]; };
/** Her planking from the keel up to share `up` of the side: strakes that follow the sheer, inside and out. */
function planked(G, at, up, cols, o = {}) {
  const { P, as } = G, n = o.n ?? 16, m = o.m ?? 7, k = o.k ?? 1; for (const sd of [-1, 1]) for (let j = 0; j < m; j++) { const s0 = up * j / m, s1 = up * (j + 1) / m, c = cols(j / m); if (s0 > up) break; for (const inn of [0, 1]) { const g = [0, 1].map((e) => Array.from({ length: n + 1 }, (_, i) => { const p = at(i / n, sd * (e ? s1 : s0 + 0.004)); return [p[0], p[1] + (inn ? 0.012 * k : 0), p[2] - (inn ? sd * 0.014 * k : 0)]; })); as(o.kind ?? K.wood, () => P.loft(g, inn ? mul(c, 0.72) : c, { close: false, flip: (sd > 0) === !inn, uv: (i, q) => [q / n * (o.len ?? 4), i * 0.14 + j * 0.3] }), j); } }
}

// ── the shipwright's shed: a boat in frame on the stocks with room to walk round her, his bench under his tools, the wide hatch to the street ──
function* shed(G, R) {
  const P = lifted(G.P, R.fl), { as, block } = G, { X0, X1, Z0, Z1 } = R, Lb = 4.0, at = lines(Lb, 1.45, 0.8), bx = 0, by = 0.5, bz = -0.1, FRAME = lin('#b98f5e'), OAKN = lin('#c49a66'), hatch = R.ops.find((q) => q.half); G.out = [0, 1]; R.counter = [-1.45, 1.55];
  block(bx, bz, 1.72, 0.86, 1.4); block(bx + 1.85, bz, 0.42, 0.34, 1.5); block(bx - 1.85, bz, 0.22, 0.5, 1.4);
  P.push(bx, by, bz); planked(G, at, 0.62, (s) => mul(OAKN, 0.86 + 0.24 * rnd(Math.round(s * 9), 4)), { n: 18, m: 6 }); yield;
  as(K.wood, () => { for (let i = 0; i < 13; i++) { const t = 0.05 + 0.88 * i / 12, p = []; for (let j = -8; j <= 8; j++) { const q = at(t, j / 8 * 1.02); p.push([q[0], q[1] + 0.02, q[2] * 0.965]); } P.tube(p, 0.024, 6, mul(FRAME, 0.9 + 0.2 * rnd(i, 8))); } }); yield;
  as(K.wood, () => { P.box(-0.05, -0.02, 0, Lb * 0.94, 0.12, 0.085, C.oak, { cell: 0.5 }); const st = []; for (let j = 0; j <= 6; j++) { const q = at(1, j / 6); st.push([q[0] + 0.03, q[1] + (j === 6 ? 0.1 : -0.02), 0]); } P.tube(st, 0.042, 8, C.oak, { caps: true }); P.box(-Lb / 2 + 0.02, 0.5, 0, 0.05, 0.86, 0.72, C.oak, { cell: 0.4 }); for (const s of [-1, 1]) { const r = []; for (let i = 0; i <= 16; i++) { const q = at(i / 16, s * 0.985); r.push(q); } P.tube(r, 0.02, 6, FRAME); } for (const t of [0.3, 0.55]) { const q = at(t, 0.7); P.box(q[0], q[1], 0, 0.2, 0.035, Math.abs(q[2]) * 1.94, OAKN, { cell: 0.5 }); } }); yield;
  // a strake being bent on, held by clamps
  { const r = [[], []]; for (let i = 0; i <= 12; i++) for (const e of [0, 1]) { const q = at(0.3 + 0.62 * i / 12, 0.66 + e * 0.1); r[e].push([q[0], q[1], q[2] + 0.03]); } yield; as(K.wood, () => P.loft(r, mul(OAKN, 1.12), { close: false, uv: (i, q) => [q * 0.22, i * 0.14] })); for (const t of [0.4, 0.62, 0.8]) { const q = at(t, 0.76); as(K.metal, () => { P.tube([[q[0], q[1] - 0.09, q[2] + 0.055], [q[0], q[1] - 0.09, q[2] - 0.09], [q[0], q[1] + 0.06, q[2] - 0.09], [q[0], q[1] + 0.06, q[2] + 0.055]], 0.009, 7, C.iron, { caps: true }); }); yield; as(K.wood, () => P.box(q[0], q[1] - 0.012, q[2] + 0.06, 0.09, 0.1, 0.025, C.board)); yield; } } P.pop(); yield;
  // the stocks and the shores under her, shavings on the floor
  as(K.wood, () => { for (const d of [-1.45, -0.5, 0.5, 1.4]) { P.box(bx + d, 0.21, bz, 0.24, 0.42, 0.42, mul(C.dark, 0.9 + 0.3 * rnd(d)), { cell: 0.4 }); for (const s of [-1, 1]) P.beam([bx + d, 0.95, bz + s * 0.6], [bx + d + 0.05, 0.02, bz + s * 0.96], 0.07, C.board); } }); yield;
  for (let k = 0; k < 3; k++) { as(K.plain, () => { for (let i = k * 12; i < k * 12 + 12; i++) { const x = X0 + 0.5 + rnd(i, 1) * (X1 - X0 - 1), z = bz + 1.0 + rnd(i, 2) * 1.35, a = rnd(i, 4) * TAU, ca = Math.cos(a), sa = Math.sin(a), w = 0.016 + 0.01 * rnd(i, 5), r = [[], []]; for (let j = 0; j <= 9; j++) { const b = j * 0.62, q = 0.016 + 0.0022 * j, u = 0.012 * j + Math.sin(b) * q, v = 0.018 - Math.cos(b) * q * 0.7 + 0.004; for (const e of [0, 1]) { const s = (e * 2 - 1) * w; r[e].push([x + ca * u - sa * s, Math.max(0.004, v), z + sa * u + ca * s]); } } const c = mul(lin('#dcb988'), 0.86 + 0.2 * rnd(i, 6)); P.loft(r, c, { close: false }); P.loft(r, mul(c, 0.86), { close: false, flip: true }); } }); yield; }
  // the back wall: saws, adzes and planes on their board over a long bench, timber racked above
  { const z = Z0 + 0.3; G.table(-0.35, z, 3.5, 0.52, 0.86, C.board); as(K.wood, () => P.box(-0.45, 1.52, Z0 + 0.02, 2.6, 0.72, 0.03, mul(C.dark, 1.05), { cell: 0.4, skip: '-z' })); yield; for (let i = 0; i < 9; i++) { const x = -1.57 + i * 0.28, y = 1.74, zz = Z0 + 0.055; G.item('tool', () => { as(K.wood, () => P.tube([[x, y + 0.05, zz], [x, y - 0.3, zz]], 0.013, 7, C.wood, { caps: true })); as(K.metal, () => { if (i % 3 === 0) { P.quad([x - 0.05, y - 0.52, zz + 0.004], [x + 0.03, y - 0.52, zz + 0.004], [x + 0.06, y - 0.26, zz + 0.004], [x - 0.05, y - 0.26, zz + 0.004], lin('#9aa3a6')); } else if (i % 3 === 1) P.box(x, y + 0.05, zz + 0.012, 0.15, 0.045, 0.04, C.iron); else P.tube([[x, y - 0.3, zz], [x, y - 0.47, zz]], (t) => 0.011 - 0.007 * t, 7, lin('#9aa3a6'), { caps: true }); }); }, true); yield; }
    for (const [x, w] of [[-1.2, 0.24], [-0.7, 0.36]]) G.item('plane', () => { as(K.wood, () => { P.box(x, 0.94, z + 0.08, w, 0.075, 0.08, C.wood); P.box(x - w * 0.28, 1.0, z + 0.08, 0.035, 0.09, 0.03, C.dark, { rz: 0.35 }); P.lathe(x + w * 0.33, 0.975, z + 0.08, [[0.014, 0], [0.019, 0.02], [0.012, 0.04], [0, 0.045]], 10, C.dark); }); as(K.metal, () => P.box(x - 0.02, 1.0, z + 0.08, 0.012, 0.09, 0.05, lin('#9aa3a6'), { rz: -0.5 })); }); yield; G.tin(-0.2, 0.9, z, 0.07, 0.15, C.slate); G.tin(0.0, 0.9, z + 0.05, 0.06, 0.12, C.red); G.twine(0.28, 0.9, z, 0.06, C.tar); yield; G.bucket(0.62, 0.9, z, 0.7); G.coil(1.05, 0.9, z, 0.13, 4);
    as(K.wood, () => { for (const s of [-1, 1]) P.box(-0.4 + s * 1.45, 2.12, Z0 + 0.24, 0.08, 0.06, 0.46, C.dark); for (let i = 0; i < 8; i++) P.box(-0.4 + 0.2 * (rnd(i, 6) - 0.5), 2.17 + 0.045 * (i >> 2), Z0 + 0.1 + (i % 4) * 0.11, 3.5 + 0.4 * rnd(i, 9), 0.034, 0.1, mul(i % 3 ? OAKN : C.board, 0.86 + 0.2 * rnd(i, 2)), { cell: 0.6 }); }); }
  yield; // by the hatch: a cask, oars against the wall; the other side of the door: a bench, coils and blocks on their pegs, paint on a crate
  G.barrel(X1 - 0.42, Z1 - 0.62, 0.85); G.oar([X1 - 0.16, 0.0, 0.42], [X1 - 0.07, 2.25, 0.1]); G.oar([X1 - 0.16, 0.0, 0.62], [X1 - 0.07, 2.2, 0.3], C.red); block(X1 - 0.1, 0.4, 0.1, 0.3, 1); yield; G.crate(X1 - 0.45, 0, Z0 + 0.5, 0.62, 0.4, 0.56, C.board); block(X1 - 0.45, Z0 + 0.5, 0.33, 0.3, 0.6); G.coil(X1 - 0.45, 0.4, Z0 + 0.5, 0.2, 5, C.tar); yield;
  { const z = Z1 - 0.2; G.bench(-1.45, z, 1.3); G.boots(-1.8, 0, z - 0.17, Math.PI, C.dark); G.basket(-1.1, 0, z, 0.13, 0.2); yield; G.pack(-1.75, 0.47, z, 0.24, 0.1, 0.17, C.green, 2); G.twine(-1.25, 0.47, z, 0.06, C.linen); yield; G.out = [0, -1]; as(K.wood, () => G.box(-1.5, 1.72, Z1 - 0.012, 1.5, 0.09, 0.024, C.oak)); for (let i = 0; i < 4; i++) { const x = -2.05 + i * 0.37; G.peg(x, 1.72, Z1 - 0.024, 0.08); if (i === 2) G.oilskin(x, 1.72, Z1 - 0.03, C.yellow, false, 0.92); else G.hank(x, 1.716, Z1 - 0.028, 0.5 - 0.06 * i, [C.rope, C.tar, C.linen, C.rope][i]); yield; }
    G.crate(X0 + 0.42, 0, Z1 - 0.4, 0.62, 0.5, 0.56, C.board); block(X0 + 0.42, Z1 - 0.4, 0.33, 0.3, 0.7); for (const [i, c] of [C.red, C.white, C.blue, C.green].entries()) G.tin(X0 + 0.27 + 0.27 * (i & 1), 0.5, Z1 - 0.54 + 0.25 * (i >> 1), 0.075, 0.15, c); yield; }
  // her lines, drawn, on the wall where he works; a saw horse
  G.out = [1, 0]; G.frame(X0 + 0.004, 1.5, 0.0, 0.86, 0.56, C.cream, (q, poly) => { for (const v of [0.22, 0.5, 0.78]) q(0.06, 0.94, v, v + 0.006, C.slate); poly([[0.1, 0.62], [0.16, 0.54], [0.8, 0.54], [0.93, 0.74], [0.6, 0.67], [0.3, 0.66]], lin('#8fa9b0')); poly([[0.1, 0.22], [0.16, 0.13], [0.62, 0.11], [0.93, 0.22], [0.62, 0.33], [0.16, 0.31]], lin('#b9a67e')); for (let i = 1; i < 7; i++) q(0.12 + i * 0.11, 0.125 + i * 0.11, 0.14, 0.3, C.slate); }); G.out = [0, 1]; yield;
  // two lanterns over her, one by him; the wide hatch closed up to its lintel outside
  for (const [x, z] of [[-1.3, 0.5], [1.3, 0.3]]) { as(K.metal, () => P.tube([[x, 2.34, z], [x, 2.24, z]], 0.005, 4, C.iron)); G.lantern(x, 1.88, z, 1.05, C.iron, 1, true); yield; }
  if (hatch) as(K.wood, () => P.box((hatch.u0 + hatch.u1) / 2, 2.5, R.D / 2 - 0.12, hatch.u1 - hatch.u0 + 0.04, 0.12, 0.14, C.dark, { cell: 0.6 }));
}

export const WORK = { shed };
export const LOOK = {
  shed: { wallK: K.planks, wallS: 2, wall: lin('#86705a'), dado: lin('#7b6550'), floor: lin('#8f7352'), trim: C.dark, show: 30, hatch: { v0: 1.09, v1: 2.5 } },
};
