// Tidewright: the rooms of Brightwater you can walk into: a board house where rope is laid and a family sleeps (h2), the canoe builder's house
// with a carved prow on the trestles (h5), and a stilt house whose long window stands open over the lagoon (h7). They are made and lit as
// the home town's rooms are (town-rooms.js: baked light, by day from the windows and the open door, after dark from the lamps; drawn only while
// you stand near), in the village's own things: thatch overhead, woven walls and mats, bark cloth, shells. village.js builds the shells round them.
//   ROOMED                       house id -> { kind, furnish, who's look }
//   roomList(houses, lookOf)     what town-rooms.js roomsSteps builds
//   openings(h)                  the windows a roomed house has besides its front one: village.js draws the same ones outside
//   FOLK                         room kind -> who is in (town-indoors.js PEOPLE's shape): no words and no prompt
import * as THREE from 'three';

const lin = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; }, mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k], rnd = (i, j = 0, k = 0) => { const s = Math.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453; return s - Math.floor(s); };
const C = { palm: lin('#d9bd85'), palmD: lin('#b08d55'), thatch: lin('#a98a52'), thatchD: lin('#7d6238'), pole: lin('#8a6040'), dark: lin('#4f3524'), bamboo: lin('#cdb36a'), bambooD: lin('#a98c48'), wood: lin('#a3683e'), woodL: lin('#c79a68'), mat: lin('#dcc27e'), matD: lin('#b8893e'), matR: lin('#9c4f34'),
  tapa: lin('#d8bd92'), tapaD: lin('#6e3d28'), red: lin('#b5432f'), white: lin('#f2ead8'), blue: lin('#3b8496'), yellow: lin('#e6b544'), green: lin('#5e9a4a'), greenD: lin('#3f7a3a'), rope: lin('#d2bd8c'), coir: lin('#9a7444'), clay: lin('#a0583a'), clayD: lin('#7a3f2a'), coco: lin('#6a4a30'),
  shell: lin('#f3dfcf'), shellP: lin('#e2a392'), glass: lin('#5fa08e'), iron: lin('#3a3532'), fish: lin('#c8c2b0'), orange: lin('#e86f3d'), stone: lin('#d8cbae') };

/** The windows a roomed house has besides the front one: { side, a (along the side, surfaces.js sides()), y, w, h, open }. */
export const openings = (h) => (h.kind === 'stilt' ? [{ side: 'b', a: 0, y: 1.11, w: 1.3, h: 0.62, open: true, was: true }, { side: 'r', a: -0.5, y: 1.15, w: 0.7, h: 0.55 }] : [{ side: 'b', a: h.du > 0 ? 1.2 : -1.2, y: 1.18, w: 0.8, h: 0.6 }, { side: h.du > 0 ? 'l' : 'r', a: -0.6, y: 1.18, w: 0.75, h: 0.58 }]);

// ---- what the three rooms share ---------------------------------------------------------------------------------------------------------
/** The panes seen from within (day in them by day, night after dark), and a lattice over them; an open window has none. */
function panes(G, R) {
  const S0 = G.K.solid; R.panes = [S0.pos.length / 3, 0];
  for (const q of R.ops) if (!q.open) { const A = R.at[q.side]; G.P.quad(A(q.u0, q.v0, -0.012), A(q.u1, q.v0, -0.012), A(q.u1, q.v1, -0.012), A(q.u0, q.v1, -0.012), [1, 1, 1]); }
  R.panes[1] = S0.pos.length / 3;
  for (const q of R.ops) if (!q.open) { const A = R.at[q.side], n = 5; for (let i = 1; i < n; i++) { const u = q.u0 + (q.u1 - q.u0) * i / n; G.P.beam(A(u, q.v0, 0.01), A(u, q.v1, 0.01), 0.012, C.bamboo); } G.P.beam(A(q.u0, (q.v0 + q.v1) / 2, 0.02), A(q.u1, (q.v0 + q.v1) / 2, 0.02), 0.012, C.bamboo); }
}
/** After the bake: the panes take the sky's own light. */
export function paint(r) { const l = r.panes; if (l) for (let v = l[0]; v < l[1]; v++) { r.day.set([0.72, 0.9, 1.02], v * 3); r.night.set([0.025, 0.035, 0.07], v * 3); } }
/** The inside of the thatch over the walls: leaf between the battens, rafters, a ridge pole, tie beams; and the woven fill from the wall up to it. */
function under(G, R, roof) {
  const { P } = G, { X1, Z1, h } = R, Rw = roof.w / 2, Rd = roof.d / 2, rr = roof.w * roof.r, z0 = roof.z, top = roof.y;
  const yAt = (x, z) => { const a = 1 - Math.abs(z - z0) / Rd, b = roof.r > 0.49 ? 1 : (Rw - Math.abs(x)) / (Rw - rr); return top + roof.rh * Math.max(0, Math.min(a, b)) - 0.2; };
  R.roofAt = yAt; const zs = [-Z1], nz = 11; for (let j = 1; j < nz; j++) zs.push(-Z1 + 2 * Z1 * j / nz); zs.push(Z1); if (Math.abs(z0) < Z1) zs.push(z0); zs.sort((a, b) => a - b); const xs = []; const nx = 13; for (let i = 0; i <= nx; i++) xs.push(-X1 + 2 * X1 * i / nx); if (rr < X1) xs.push(-rr, rr); xs.sort((a, b) => a - b);
  for (let i = 0; i + 1 < xs.length; i++) for (let j = 0; j + 1 < zs.length; j++) { const a = xs[i], b = xs[i + 1], c = zs[j], d = zs[j + 1], q = mul(j % 2 ? C.thatch : C.thatchD, 0.62 + 0.4 * rnd(i, j, X1)); P.quad([a, yAt(a, c), c], [b, yAt(b, c), c], [b, yAt(b, d), d], [a, yAt(a, d), d], q); }
  for (let i = 0; i <= 5; i++) { const x = -X1 + 0.05 + (2 * X1 - 0.1) * i / 5, y = (z) => yAt(x, z) - 0.05; if (roof.r > 0.49 || Math.abs(x) <= rr + 0.1) P.beam([x, y(z0) - 0.02, z0], [x, y(-Z1), -Z1], 0.04, C.pole); else P.beam([Math.sign(x) * rr, yAt(rr, z0) - 0.05, z0], [x, y(-Z1), -Z1], 0.04, C.pole); if (z0 < Z1) P.beam([Math.abs(x) <= rr + 0.1 || roof.r > 0.49 ? x : Math.sign(x) * rr, yAt(Math.min(rr, X1) * 0.9, z0) - 0.07, z0], [x, y(Z1), Z1], 0.04, C.pole); }
  { const e = Math.min(X1, rr); P.beam([-e, yAt(0, z0) - 0.06, z0], [e, yAt(0, z0) - 0.06, z0], 0.055, C.dark); }
  for (const x of [-X1 * 0.45, X1 * 0.45]) { P.box(x, h - 0.02, 0, 0.13, 0.13, 2 * Z1, C.pole); for (const z of [-Z1 + 0.06, Z1 - 0.06]) for (let k = 0; k < 3; k++) P.box(x, h - 0.02, z + (z < 0 ? 0.07 : -0.07) * k, 0.15, 0.15, 0.03, C.rope); }
  // the fill over the walls
  const fill = (at, L, xz) => { const n = 10; for (let i = 0; i < n; i++) { const a = -L + 2 * L * i / n, b = -L + 2 * L * (i + 1) / n, pa = at(a, 0), pb = at(b, 0), ya = Math.max(h, yAt(pa[0], pa[2]) + 0.03), yb = Math.max(h, yAt(pb[0], pb[2]) + 0.03); for (let k = 0; k < 3; k++) { const t0 = k / 3, t1 = (k + 1) / 3; P.quad(at(a, h + (ya - h) * t0), at(b, h + (yb - h) * t0), at(b, h + (yb - h) * t1), at(a, h + (ya - h) * t1), mul((i + k) % 2 ? C.palm : C.palmD, 0.7 + 0.25 * rnd(i, k, L + xz))); } } P.beam(at(-L, h, 0.03), at(L, h, 0.03), 0.045, C.pole); };
  fill(R.at.f, X1, 1); fill(R.at.b, X1, 2); fill(R.at.r, Z1, 3); fill(R.at.l, Z1, 4);
}
/** The walls' own weave, over the plain lining: a twill of split palm, clear of the openings. */
function woven(G, R, a = C.palm, b = C.palmD, v0 = 0.06) {
  for (const [side, L] of [['f', R.X1], ['b', R.X1], ['r', R.Z1], ['l', R.Z1]]) { const A = R.at[side], ops = [...R.ops, R.doorOp].filter((q) => q.side === side), nu = Math.round(L * 2 / 0.25), nv = Math.round((R.h - v0) / 0.21), du = L * 2 / nu, dv = (R.h - v0) / nv;
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const u = -L + i * du, v = v0 + j * dv; if (ops.some((q) => u + du > q.u0 - 0.03 && u < q.u1 + 0.03 && v + dv > q.v0 - 0.03 && v < q.v1 + 0.03)) continue; G.P.quad(A(u, v, 0.012), A(u + du, v, 0.012), A(u + du, v + dv, 0.018), A(u, v + dv, 0.018), mul((i + j) % 3 ? a : b, 0.84 + 0.26 * rnd(i, j, L))); } }
}
/** A mat on the floor: plaited bands, a coloured border. */
function mat(G, x, z, w, d, k = 0, y = 0) {
  const { P, R } = G, n = Math.max(4, Math.round(w / 0.2)), m = Math.max(3, Math.round(d / 0.2)), yy = R.fl + 0.012 + y + 0.004 * k;
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const e = i === 0 || j === 0 || i === n - 1 || j === m - 1, x0 = x - w / 2 + w * i / n, z0 = z - d / 2 + d * j / m, c = e ? [C.matR, C.blue, C.tapaD][k % 3] : (i + j) % 2 ? C.mat : k % 2 ? C.matD : C.palm; P.quad([x0, yy, z0 + d / m], [x0 + w / n, yy, z0 + d / m], [x0 + w / n, yy, z0], [x0, yy, z0], mul(c, 0.86 + 0.24 * rnd(i, j, k))); }
}
/** Bark cloth on a wall: a pale sheet with a stamped border and rows of leaves and stars. */
function tapa(G, at, u, v, w, h, k = 0) {
  const { P } = G, q = (a, b, c, d, o, col) => P.quad(at(a, c, o), at(b, c, o), at(b, d, o), at(a, d, o), col), x0 = u - w / 2, x1 = u + w / 2, y0 = v - h / 2, y1 = v + h / 2, b = 0.12, ink = k % 2 ? C.red : C.tapaD;
  q(x0, x1, y0, y1, 0.03, C.tapa); for (const [a, c, d, e] of [[x0, x1, y0, y0 + b], [x0, x1, y1 - b, y1], [x0, x0 + b, y0, y1], [x1 - b, x1, y0, y1]]) q(a, c, d, e, 0.034, ink);
  const nx = Math.round((w - 2 * b) / 0.28), ny = Math.round((h - 2 * b) / 0.28); for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { const cx = x0 + b + (w - 2 * b) * (i + 0.5) / nx, cy = y0 + b + (h - 2 * b) * (j + 0.5) / ny, e = 0.1, c = (i + j) % 2 ? ink : C.tapaD; if ((i + j + k) % 2) P.quad(at(cx, cy - e, 0.038), at(cx + e * 0.45, cy, 0.038), at(cx, cy + e, 0.038), at(cx - e * 0.45, cy, 0.038), c); else for (const s of [0, 1]) P.quad(at(cx - e * (s ? 0.75 : 0.18), cy - e * (s ? 0.18 : 0.75), 0.038), at(cx + e * (s ? 0.75 : 0.18), cy - e * (s ? 0.18 : 0.75), 0.038), at(cx + e * (s ? 0.75 : 0.18), cy + e * (s ? 0.18 : 0.75), 0.038), at(cx - e * (s ? 0.75 : 0.18), cy + e * (s ? 0.18 : 0.75), 0.038), c); }
  P.beam(at(x0 - 0.07, y1 + 0.015, 0.045), at(x1 + 0.07, y1 + 0.015, 0.045), 0.02, C.bamboo);
}
const basket = (G, x, y, z, r, h, c = C.palmD) => { G.lathe(x, y, z, [[r * 0.72, 0], [r, h * 0.45], [r * 0.95, h], [r * 0.82, h], [0, h * 0.35]], 10, c); G.lathe(x, y + h * 0.42, z, [[r * 1.02, 0], [r * 1.035, h * 0.12], [r * 0.99, h * 0.22]], 10, C.matR); };
const gourd = (G, x, y, z, r) => G.lathe(x, y, z, [[0, 0], [r * 0.8, r * 0.25], [r, r * 0.9], [r * 0.45, r * 1.7], [r * 0.24, r * 2.1], [r * 0.3, r * 2.25], [0, r * 2.2]], 9, C.coco);
const coconut = (G, x, y, z, i = 0) => G.lathe(x, y, z, [[0, 0], [0.09, 0.03], [0.12, 0.11], [0.08, 0.2], [0, 0.22]], 7, mul(C.coco, 0.85 + 0.4 * rnd(i, x, z)));
const shell = (G, x, y, z, s, i) => { G.lathe(x, y, z, [[0, 0], [0.09 * s, 0.02 * s], [0.07 * s, 0.07 * s], [0.03 * s, 0.12 * s], [0, 0.17 * s]], 7, i % 2 ? C.shell : C.shellP); };
const lamp = (G, x, z, drop) => { const { R, P } = G, y = R.h - R.fl - drop; P.beam([x, R.h, z], [x, R.fl + y + 0.16, z], 0.01, C.rope); G.lathe(x, y - 0.13, z, [[0, 0], [0.1, 0.02], [0.13, 0.1], [0.09, 0.15]], 9, C.palmD); G.lathe(x, y + 0.1, z, [[0.17, 0], [0.04, 0.08], [0, 0.085]], 9, C.palm); G.glow(() => G.lathe(x, y - 0.0, z, [[0.05, 0], [0.075, 0.05], [0.03, 0.11]], 7, [2.4, 1.55, 0.7])); R.lamps.push([x, R.fl + y - 0.02, z, 1.2]); };
/** A sleeping place: a low bamboo platform, a mat, a rolled mat for the head, a folded cloth. along: its long way is x. */
function bed(G, x, z, w, d, k) { const { box, shade, block } = G; shade(x, z, w / 2 + 0.05, d / 2 + 0.05); for (const a of [-1, 1]) for (const b of [-1, 1]) box(x + a * (w / 2 - 0.08), 0.14, z + b * (d / 2 - 0.08), 0.09, 0.28, 0.09, C.pole); const n = Math.round(d / 0.11); for (let i = 0; i < n; i++) box(x, 0.3, z - d / 2 + (i + 0.5) * d / n, w, 0.05, d / n - 0.015, mul(i % 2 ? C.bamboo : C.bambooD, 0.86 + 0.2 * rnd(i, k)));
  mat(G, x, z, w - 0.1, d - 0.12, k, 0.32); G.P.beam([x - w / 2 + 0.2, G.R.fl + 0.42, z - d / 2 + 0.12], [x - w / 2 + 0.2, G.R.fl + 0.42, z + d / 2 - 0.12], 0.075, k % 2 ? C.white : C.blue); box(x + w / 2 - 0.3, 0.38, z, 0.36, 0.08, d * 0.55, k % 2 ? C.orange : C.white); box(x + w / 2 - 0.3, 0.44, z, 0.32, 0.05, d * 0.5, k % 2 ? C.white : C.blue); block(x, z, w / 2, d / 2, 0.4); }

// ---- the rope maker's house (h2) ----------------------------------------------------------------------------------------------------------
function rope(G, R) {
  const { X0, X1, Z0, Z1, at, fl } = R, { P, box, beam, lathe, shade, block } = G;
  bed(G, X1 - 0.95, Z0 + 0.62, 1.8, 0.95, 0); mat(G, -0.15, 0.35, 2.3, 1.5, 0); mat(G, X0 + 0.9, Z1 - 0.7, 1.5, 1.0, 1);
  // the rope walk along the back: a post with three strands drawn out to it, coils as they come off
  const zR = Z0 + 0.42, xa = X0 + 0.3, xb = X1 - 2.2; for (const x of [xa, xb]) { box(x, 0.55, zR, 0.12, 1.1, 0.12, C.pole); box(x, 0.06, zR, 0.45, 0.12, 0.45, C.dark); } for (const s of [-1, 0, 1]) beam([xa, 1.0, zR + s * 0.09], [xb - 0.5, 1.0, zR], 0.012, C.coir); beam([xb - 0.5, 1.0, zR], [xb, 1.0, zR], 0.026, C.rope); lathe(xb - 0.5, 0.94, zR, [[0, 0], [0.07, 0.03], [0.07, 0.09], [0, 0.12]], 7, C.wood); shade((xa + xb) / 2, zR, (xb - xa) / 2 + 0.2, 0.25, 0.7); block((xa + xb) / 2, zR, (xb - xa) / 2 + 0.15, 0.22, 1.1);
  for (const [x, z, n, r] of [[X0 + 0.38, Z0 + 1.15, 5, 0.27], [X0 + 0.36, Z0 + 1.78, 3, 0.24], [X0 + 1.0, Z0 + 0.98, 2, 0.22]]) { G.coil(x, 0.02, z, r, n, n === 3 ? C.coir : C.rope); if (n > 2) G.round(x, z, r); }
  for (let i = 0; i < 4; i++) { const p = at.l(-0.9 + i * 0.32 - 0.4, fl + 1.72, 0.07); lathe(p[0], 1.42, p[2], [[0.02, 0], [0.13, 0.08], [0.14, 0.2], [0.05, 0.3]], 8, i % 2 ? C.coir : C.rope); }   // hanks on their pegs
  // a heap of husk, a bowl of water to work it in, a low stool
  for (let i = 0; i < 14; i++) { const a = i * 2.4, r = 0.32 * Math.sqrt(i / 14); P.push(-0.75 + Math.sin(a) * r, fl + 0.05 + 0.1 * (1 - r / 0.34), 0.1 + Math.cos(a) * r, a, 0.4); P.box(0, 0, 0, 0.26, 0.05, 0.1, mul(C.coir, 0.8 + 0.5 * rnd(i, 2))); P.pop(); }
  lathe(0.0, 0, -0.15, [[0.14, 0], [0.24, 0.1], [0.25, 0.14], [0.2, 0.12], [0, 0.05]], 11, C.wood); box(0.45, 0.13, 0.45, 0.42, 0.06, 0.24, C.wood); for (const s of [-1, 1]) box(0.45 + s * 0.15, 0.06, 0.45, 0.05, 0.12, 0.22, C.dark);
  // the food end: a low table with bowls, taro and coconuts, a shelf of jars and shells over it, baskets hung from the beam
  G.shelves(at.r, -1.6, 0.12, [0.62, 1.02], 0.26, (x, y, z, i, j) => { if (j === 0) { if (i % 3 === 0) { lathe(x, y, z, [[0.07, 0], [0.12, 0.1], [0.08, 0.22], [0.09, 0.26], [0, 0.24]], 9, i % 2 ? C.clay : C.clayD); return 0.3; } if (i % 3 === 1) { basket(G, x, y, z, 0.12, 0.16); return 0.3; } coconut(G, x, y, z, i); return 0.27; } if (i % 4 === 3) { gourd(G, x, y, z, 0.08); return 0.24; } shell(G, x, y, z, 0.9 + 0.7 * rnd(i, 3), i); return 0.19 + 0.06 * rnd(i, 4); });
  box(X1 - 0.5, 0.3, Z1 - 0.62, 0.8, 0.06, 0.62, C.wood); for (const a of [-1, 1]) for (const b of [-1, 1]) box(X1 - 0.5 + a * 0.32, 0.14, Z1 - 0.62 + b * 0.24, 0.07, 0.28, 0.07, C.dark); block(X1 - 0.5, Z1 - 0.62, 0.42, 0.33, 0.5); shade(X1 - 0.5, Z1 - 0.62, 0.45, 0.36); lathe(X1 - 0.62, 0.33, Z1 - 0.7, [[0.07, 0], [0.15, 0.06], [0.16, 0.09], [0.12, 0.07], [0, 0.04]], 10, C.wood); for (let i = 0; i < 4; i++) lathe(X1 - 0.3 - (i % 2) * 0.13, 0.33 + (i > 2 ? 0.08 : 0), Z1 - 0.62 + (i - 1) * 0.1, [[0, 0], [0.055, 0.03], [0.05, 0.09], [0, 0.12]], 6, [0.33, 0.2, 0.17]); box(X1 - 0.72, 0.345, Z1 - 0.44, 0.34, 0.012, 0.16, C.green);
  for (const [x, z, d] of [[-X1 * 0.45, 0.55, 0.5], [X1 * 0.45, 0.6, 0.4]]) { const y = R.h - fl - d; for (const s of [-1, 0, 1]) P.beam([x, R.h - 0.03, z], [x + s * 0.14, fl + y + 0.02, z + (s ? 0 : 0.14)], 0.007, C.rope); basket(G, x, y - 0.18, z, 0.17, 0.2, C.palm); for (let i = 0; i < 3; i++) coconut(G, x + 0.07 * (i - 1), y - 0.09, z + 0.05 * (i % 2), i); }
  tapa(G, at.b, -0.35, fl + 1.42, 1.0, 0.95, 0); tapa(G, at.f, -X1 + 0.62, fl + 1.35, 0.7, 0.9, 1);
  beam(at.l(0.75, fl + 0.05, 0.16).map((v, i) => (i === 1 ? 0.05 : v)), at.l(1.15, fl + 1.7, 0.05).map((v, i) => (i === 1 ? 1.7 : v)), 0.022, C.woodL); { const p = at.l(0.8, 0, 0.13); box(p[0], 0.32, p[2], 0.03, 0.5, 0.15, C.woodL); }   // a paddle by the door
  lamp(G, 0.15, 0.15, 0.32); lamp(G, X1 - 0.9, Z0 + 1.35, 0.3);
}
// ---- the canoe builder's house (h5) ---------------------------------------------------------------------------------------------------------
function carver(G, R) {
  const { X0, X1, Z0, Z1, at, fl } = R, { P, box, beam, lathe, shade, block } = G;
  // the prow on its trestles, half carved: hollow behind, a rising beak with an eye and lines of white, chips all round
  const zc = Z0 + 0.95, n = 12, sec = (t) => ({ x: -1.45 + 2.6 * t, y: 0.62 + 0.62 * Math.pow(Math.max(0, t - 0.45) / 0.55, 1.7), w: 0.25 * (1 - Math.pow(Math.max(0, t - 0.3) / 0.7, 1.8) * 0.88), h: 0.36 * (1 - 0.45 * t) });
  for (let i = 0; i < n; i++) { const a = sec(i / n), b = sec((i + 1) / n), c = mul(i % 2 ? C.wood : C.woodL, 0.86 + 0.16 * rnd(i, 7)), open = i < 6;
    for (const s of [-1, 1]) { P.quad([a.x, fl + a.y, zc], [b.x, fl + b.y, zc], [b.x, fl + b.y + b.h * 0.55, zc + s * b.w], [a.x, fl + a.y + a.h * 0.55, zc + s * a.w], mul(c, 0.82)); P.quad([a.x, fl + a.y + a.h * 0.55, zc + s * a.w], [b.x, fl + b.y + b.h * 0.55, zc + s * b.w], [b.x, fl + b.y + b.h, zc + s * b.w * 0.86], [a.x, fl + a.y + a.h, zc + s * a.w * 0.86], c); if (i > 3) P.quad([a.x, fl + a.y + a.h * 0.7, zc + s * a.w * 0.96], [b.x, fl + b.y + b.h * 0.7, zc + s * b.w * 0.96], [b.x, fl + b.y + b.h * 0.8, zc + s * (b.w * 0.94 + 0.006)], [a.x, fl + a.y + a.h * 0.8, zc + s * (a.w * 0.94 + 0.006)], i % 2 ? C.white : C.red); }
    const lo = open ? 0.35 : 1; for (const s of [-1, 1]) P.quad([a.x, fl + a.y + a.h * lo, zc], [b.x, fl + b.y + b.h * lo, zc], [b.x, fl + b.y + b.h, zc + s * b.w * 0.86], [a.x, fl + a.y + a.h, zc + s * a.w * 0.86], open ? mul(C.woodL, 0.9) : c); }
  { const e = sec(0.8); for (const s of [-1, 1]) { const z = zc + s * (e.w + 0.012), y = fl + e.y + e.h * 0.5; for (const [r, c, o] of [[0.075, C.white, 0], [0.045, C.dark, 0.006]]) for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283, b = (i + 1) / 6 * 6.283; P.tri([e.x, y, z + s * o], [e.x + Math.cos(a) * r, y + Math.sin(a) * r, z + s * o], [e.x + Math.cos(b) * r, y + Math.sin(b) * r, z + s * o], c); } } }
  for (const x of [-1.1, 0.3]) { box(x, 0.6, zc, 0.12, 0.1, 0.8, C.pole); for (const s of [-1, 1]) for (const q of [-1, 1]) beam([x + q * 0.03, 0.58, zc + s * 0.24], [x + q * 0.22, 0, zc + s * 0.38], 0.035, C.pole); } shade(-0.2, zc, 1.4, 0.5); block(-0.15, zc, 1.35, 0.4, 1.0);
  for (let i = 0; i < 46; i++) { const x = -1.7 + 3.0 * rnd(i, 1), z = zc + 0.25 + 1.2 * rnd(i, 2) * rnd(i, 3); P.push(x, fl + 0.02 + 0.02 * rnd(i, 4), z, i * 1.7, 0.25 * (rnd(i, 5) - 0.5)); P.box(0, 0, 0, 0.05 + 0.09 * rnd(i, 6), 0.012, 0.035, mul(C.woodL, 0.9 + 0.4 * rnd(i, 8))); P.pop(); }
  // the bench under the window: adzes and shell blades on the wall over it, a mallet, pots of pigment
  box(X1 - 0.32, 0.7, 0.25, 0.56, 0.07, 1.9, C.wood); for (const a of [-1, 1]) for (const b of [-1, 1]) box(X1 - 0.32 + a * 0.2, 0.34, 0.25 + b * 0.82, 0.09, 0.68, 0.09, C.pole); block(X1 - 0.32, 0.25, 0.3, 0.97, 0.9); shade(X1 - 0.32, 0.25, 0.32, 1.0);
  for (const [i, c] of [C.red, C.white, C.dark, C.yellow].entries()) { const z = -0.45 + i * 0.22; lathe(X1 - 0.24, 0.735, z, [[0.05, 0], [0.085, 0.05], [0.08, 0.1], [0.065, 0.085]], 8, C.clay); lathe(X1 - 0.24, 0.735, z, [[0.066, 0.08], [0, 0.082]], 8, c); }
  box(X1 - 0.38, 0.79, 0.62, 0.12, 0.12, 0.22, C.dark); beam([X1 - 0.38, 0.79, 0.72], [X1 - 0.42, 0.77, 1.02], 0.02, C.woodL); box(X1 - 0.4, 0.755, 0.2, 0.26, 0.04, 0.1, C.woodL);
  for (let i = 0; i < 5; i++) { const u = -0.95 + i * 0.27 - 0.15, a = at.r(u, fl + 1.3, 0.05), b = at.r(u + 0.02, fl + 1.72, 0.05); P.beam(a, b, 0.016, C.woodL); const q = at.r(u + 0.07, fl + 1.7, 0.06); P.box(q[0], fl + 1.7, q[2], 0.035, 0.06, 0.18, i % 2 ? C.stone : C.iron); }
  // paddles stood in a row, a float on the beam, a net, a roll of sail matting, coils of sennit
  for (let i = 0; i < 4; i++) { const u = -X1 + 0.35 + i * 0.24, a = at.f(u, fl + 0.05, 0.2), b = at.f(u + 0.05, fl + 1.75, 0.05); if (u < R.doorOp.u0 - 0.35) { P.beam(a, b, 0.02, C.woodL); const m = at.f(u + 0.012, fl + 0.42, 0.17); P.box(m[0], fl + 0.42, m[2], 0.17, 0.62, 0.028, [C.woodL, C.wood][i % 2]); P.box(m[0], fl + 0.5, m[2] - 0.017, 0.12, 0.06, 0.004, i % 2 ? C.white : C.red); } }
  { const y = R.h + 0.1, z = -0.15; for (let i = 0; i < 8; i++) { const a = -1.7 + 3.4 * i / 8, b = a + 0.425, r = (q) => 0.12 * Math.sqrt(Math.max(0.05, 1 - (q / 1.8) ** 2)); P.beam([a, y + 0.05 + 0.03 * a * a, z], [b, y + 0.05 + 0.03 * b * b, z], (r(a) + r(b)) / 2, i % 2 ? C.woodL : C.wood); } }
  P.beam([X0 + 0.2, fl + 0.13, 0.1], [X0 + 0.2, fl + 0.13, 1.4], 0.12, C.palm); P.beam([X0 + 0.42, fl + 0.12, 0.2], [X0 + 0.42, fl + 0.12, 1.3], 0.1, C.matD); for (const z of [0.4, 1.1]) P.box(X0 + 0.31, fl + 0.14, z, 0.46, 0.26, 0.03, C.rope); block(X0 + 0.3, 0.75, 0.28, 0.7, 0.4);
  G.coil(X0 + 0.42, 0.02, Z1 - 0.42, 0.22, 4); G.coil(X0 + 0.9, 0.02, Z1 - 0.35, 0.17, 2, C.coir); basket(G, X1 - 0.35, 0, Z0 + 0.4, 0.24, 0.36); for (let i = 0; i < 3; i++) beam([X1 - 0.4 + i * 0.05, 0.2, Z0 + 0.4], [X1 - 0.52 + i * 0.16, 0.86, Z0 + 0.32], 0.016, C.woodL); G.round(X1 - 0.35, Z0 + 0.4, 0.26);
  mat(G, 0.15, 0.65, 1.5, 0.95, 2); for (let i = 0; i < 3; i++) lathe(-0.15 + i * 0.3, 0.02, 0.95, [[0.05, 0], [0.08, 0.04], [0.06, 0.06], [0, 0.03]], 7, i % 2 ? C.shell : C.coco); tapa(G, at.l, -0.75, fl + 1.38, 1.0, 0.85, 1);
  lamp(G, -0.5, 0.1, 0.3); lamp(G, X1 * 0.62, 0.3, 0.32);
}
// ---- the stilt house (h7) ---------------------------------------------------------------------------------------------------------------------
function lagoon(G, R) {
  const { X0, X1, Z0, Z1, at, fl } = R, { P, box, beam, lathe, shade, block } = G;
  // a seat under the long window, cushions on it; the shells she has brought up along the sill
  box(0, 0.4, Z0 + 0.27, 2.3, 0.07, 0.5, C.woodL); for (const x of [-1.05, 0, 1.05]) box(x, 0.19, Z0 + 0.27, 0.08, 0.38, 0.44, C.pole); shade(0, Z0 + 0.3, 1.2, 0.3); block(0, Z0 + 0.27, 1.18, 0.26, 0.5); mat(G, 0, Z0 + 0.28, 2.2, 0.46, 1, 0.43); for (const [x, c] of [[-0.85, C.orange], [0.85, C.blue], [0.5, C.white]]) { P.push(x, fl + 0.6, Z0 + 0.14, 0.12 * x, -0.25); P.box(0, 0, 0, 0.36, 0.3, 0.12, c); P.pop(); }
  for (let i = 0; i < 7; i++) if (i !== 3) { const p = at.b(-0.55 + i * 0.18, 0, -0.03); shell(G, p[0], 0.76, p[2], 0.55 + 0.4 * rnd(i, 2), i); }
  // a hammock slung across the corner, its cloth in stripes
  { const a = [X1 - 0.12, fl + 1.5, Z0 + 0.75], b = [X1 - 1.75, fl + 1.52, Z1 - 0.12], nn = 12, p = (t, s) => { const y = a[1] - 1.0 * Math.sin(Math.PI * t) ** 0.8, w = 0.34 * Math.sin(Math.PI * t) ** 0.6, dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz); return [a[0] + dx * t - dz / l * s * w, y + Math.abs(s) * 0.16 * Math.sin(Math.PI * t), a[2] + dz * t + dx / l * s * w]; };
    for (let i = 1; i < nn - 1; i++) for (const [s0, s1] of [[-1, -0.35], [-0.35, 0.35], [0.35, 1]]) P.quad(p(i / nn, s0), p((i + 1) / nn, s0), p((i + 1) / nn, s1), p(i / nn, s1), mul([C.white, C.orange, C.blue, C.yellow][i % 4], s0 === -0.35 ? 0.85 : 1)); for (const s of [-1, -0.35, 0.35, 1]) { P.beam(a, p(1 / nn, s), 0.008, C.rope); P.beam(b, p((nn - 1) / nn, s), 0.008, C.rope); } shade((a[0] + b[0]) / 2, (a[2] + b[2]) / 2, 0.5, 0.35, 0.8); G.round((a[0] + b[0]) / 2, (a[2] + b[2]) / 2, 0.34); }
  mat(G, -0.55, 0.35, 1.9, 1.35, 0); bed(G, X0 + 0.55, Z0 + 1.05, 0.95, 1.5, 1);
  // glass floats and fish traps in the corner, lines on their frames on the wall, a spear and a paddle over the door
  for (const [x, y, z, r] of [[X0 + 0.24, 0.17, Z1 - 0.95, 0.16], [X0 + 0.55, 0.12, Z1 - 0.72, 0.11], [X0 + 0.24, 0.13, Z1 - 0.55, 0.12]]) { G.float(x, y, z, r, C.glass); lathe(x, y, z, [[r * 1.02, -0.012], [r * 1.02, 0.012]], 8, C.rope); }
  lathe(X0 + 0.38, 0, Z1 - 0.3, [[0.17, 0], [0.24, 0.22], [0.22, 0.42], [0.1, 0.5], [0.12, 0.58], [0.08, 0.5]], 9, C.palmD); G.round(X0 + 0.38, Z1 - 0.4, 0.3);
  for (let i = 0; i < 3; i++) { const m = at.l(0.55 + i * 0.36, 0, 0.05), y = 1.4; for (const s of [-1, 1]) box(m[0], y, m[2] + s * 0.1, 0.03, 0.34, 0.025, C.woodL); for (const s of [-1, 1]) box(m[0], y + s * 0.11, m[2], 0.03, 0.025, 0.22, C.woodL); for (let k = 0; k < 4; k++) box(m[0] + 0.012, y - 0.06 + k * 0.04, m[2], 0.03, 0.022, 0.17, [C.rope, C.blue, C.orange][i]); }
  for (const [v, c] of [[1.98 - 0.13, C.woodL]]) { const a = at.f(0.2, v, 0.06), b = at.f(X1 - 0.2, v, 0.06); P.beam(a, b, 0.016, c); P.beam([b[0], b[1], b[2]], [b[0] - 0.22, b[1] + 0.03, b[2]], 0.026, C.iron); }
  tapa(G, at.r, -1.05, fl + 1.36, 0.95, 0.85, 0);
  box(1.35, 0.16, Z1 - 0.38, 0.62, 0.32, 0.4, C.wood); box(1.35, 0.34, Z1 - 0.38, 0.66, 0.05, 0.44, C.dark); for (const s of [-1, 1]) box(1.35 + s * 0.2, 0.17, Z1 - 0.38, 0.05, 0.33, 0.42, C.rope); block(1.35, Z1 - 0.38, 0.33, 0.22, 0.4); lathe(1.25, 0.365, Z1 - 0.38, [[0.06, 0], [0.1, 0.05], [0.1, 0.07], [0, 0.03]], 9, C.coco); shell(G, 1.52, 0.365, Z1 - 0.36, 1.2, 0);
  for (let i = 0; i < 9; i++) { const x = -0.6 + i * 0.16; P.beam([x, R.h + 0.35, -0.2], [x, R.h - 0.1 - 0.22 * rnd(i, 3), -0.2], 0.005, C.rope); shell(G, x, R.h - fl - 0.22 - 0.22 * rnd(i, 3), -0.2, 0.55, i); }   // a string of shells that rattles in the wind
  lamp(G, -0.75, 0.75, 0.3); lamp(G, 0.95, -0.3, 0.3);
}

export const ROOMED = { h2: { kind: 'rope', furnish: rope, wall: lin('#c9a583'), dado: lin('#8fb0b0') }, h5: { kind: 'carver', furnish: carver, weave: true, wall: lin('#b99a63'), dado: lin('#a5864f') }, h7: { kind: 'lagoon', furnish: lagoon, weave: true, wall: lin('#cbae76'), dado: lin('#b3925c') } };

/** The rooms for town-rooms.js roomsSteps. lookOf(h) -> { wallH, over, roof, rh } (village.js HOUSE_LOOK). */
export function roomList(houses, lookOf) {
  const out = [];
  for (const h of houses) {
    const Q = ROOMED[h.id]; if (!Q) continue;
    const lk = lookOf(h), F = { f: [[], [], [], [], []], b: [[], [], [], [], []], r: [[], [], [], [], []], l: [[], [], [], [], []] }, ops = [], stilt = h.kind === 'stilt', wu = stilt ? 1.2 : h.du > 0 ? -h.w / 2 + 1.25 : h.w / 2 - 1.25, ww = stilt ? 0.375 : 0.4, wy = stilt ? 1.1 : 1.12, wh = stilt ? 0.25 : 0.275;
    const door = { side: 'f', u0: h.du - 0.48, u1: h.du + 0.48, v0: 0.06, v1: 1.82, door: true }, add = (o) => { F[o.side][4].push(o); ops.push(o); };
    F.f[4].push(door); add({ side: 'f', u0: wu - ww, u1: wu + ww, v0: wy - wh, v1: wy + wh });
    for (const o of openings(h)) { const c = o.side === 'b' || o.side === 'r' ? -o.a : o.a; add({ side: o.side, u0: c - o.w / 2, u1: c + o.w / 2, v0: o.y - o.h / 2, v1: o.y + o.h / 2, open: o.open }); }
    const roof = { w: h.w + 2 * lk.over, d: h.dp + h.ver + 2 * lk.over * (stilt ? 1 : 0.7), r: lk.roof === 'gable' ? 0.5 : 0.32, rh: lk.rh, y: lk.wallH, z: h.ver / 2 };
    out.push({ key: h.id, kind: Q.kind, f: { x: h.x, y: h.floor, z: h.z, ry: h.ry, w: h.w, d: h.dp }, box: { wallH: lk.wallH, h: lk.wallH - 0.04, open: lk.wallH + lk.rh * 0.6, show: 30, top: h.floor + lk.wallH + lk.rh, faces: F, ops, wall: Q.wall, dado: Q.dado, plot: { cx: 0, cz: 0, hw: h.w / 2 + 0.1, hd: h.dp / 2 + 0.1 },
      furnish(G, R) { G.R = R; R.doorOp = door; under(G, R, roof); if (Q.weave) woven(G, R); Q.furnish(G, R); panes(G, R); } } });
  }
  return out;
}

const skin = { a: ['#a8693f', '#8c5432'], b: ['#8f5634', '#744226'], c: ['#b97a50', '#9c6040'] };
const pal = (s, hair, shirt, shorts, accent) => ({ skin: skin[s][0], skinShade: skin[s][1], hair, shirt, stripe: '#f6efe0', trim: '#f6efe0', shorts, shortsTrim: shorts, belt: '#4a3628', accent, hat: '#6a5a4a', hatLight: '#7f6d5a', hatEdge: '#40352a' });
export const FOLK = {
  rope: [{ id: 'coral-plaiter', hours: [[7, 21.5]], at: (R) => [-0.1, 0.55, 0.2], acts: ['tend', 'watch', 'tend'],
    look: { palette: pal('c', '#d8d2c8', '#c96f4a', '#2c4f73', '#ffe9d6'), hair: 'bun', hat: false, top: 'smock', sleeve: 'short', legs: 'slops', feet: 'bare', build: 'sturdy', height: 0.95 } }],
  carver: [{ id: 'coral-carver', hours: [[6.5, 20.5]], at: (R) => [-0.25, R.z0 + 1.62, Math.PI], acts: ['tend', 'lean', 'tend'],
    look: { palette: pal('b', '#1a1412', '#3f9a8c', '#5a4a3a', '#f2c14e'), hair: 'crop', hat: false, top: 'vest', sleeve: 'none', legs: 'shorts', feet: 'bare', build: 'broad', height: 1.0, face: { beard: 'full' }, apron: '#d9cfb6' } }],
};
