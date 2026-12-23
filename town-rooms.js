// town-rooms.js: rooms you can walk into in a town built with town-kit.js (land2). The inn, the shop and two homes at Gullhaven.
//
// The house keeps its walls, windows and roof from town-kit.js (buildHouse with s.room: the dark pane behind the door is left out and
// the stone band stops at the door). This module lines it from within: boards, plaster with the house's own window openings, beams,
// and the furniture of its trade. It works as the homestead's rooms do (home-look.js roomSolid): walk rectangles, wall boxes with a
// gap at the door, and the camera kept under the ceiling.
//   ROOMS                            which house has which room
//   roomSteps(kind, f, box, over)    buildRoom in steps
//   buildRoom(kind, f, box)          all at once: the room of one house, { mesh, walk, boxes, obstacles, room, at, tris }
//   createRooms(list)                -> { group, walkAt, solidAt, inRoom, update(p, dark), boxes(all), dispose }
// A room is drawn only while you stand near its door (SHOW), so from the street or the sea it costs nothing.
import * as THREE from 'three';
import * as Kit from './town-kit.js';
import { roomSolid } from './home-look.js';

export const ROOMS = { chandlery: 'shop', tavern: 'inn', cottage1: 'home', cottage7: 'netloft' };
export const SHOW = 15, T = 0.24, FLOOR = 0.06, GAP = 0.64;   // m: how near a room is drawn; the wall's thickness; the floor over the sill; half the way through the door for the walker's boxes
const lin = Kit.lin, mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k], rnd = (i, j, k) => { const s = Math.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453; return s - Math.floor(s); };
const C = { board: lin('#a07a52'), wood: lin('#8a6a48'), dark: lin('#5e4632'), oak: lin('#74563a'), lime: lin('#e2d6bd'), dado: lin('#7d8f8a'), stone: lin('#9a958a'), stoneL: lin('#b6b0a2'), soot: lin('#1d1a18'), iron: lin('#3b4249'), brass: lin('#c99a3f'), rope: lin('#cdb98f'),
  white: lin('#efe9da'), red: lin('#b8402f'), blue: lin('#3f6f8c'), green: lin('#4e7a58'), yellow: lin('#e0b23c'), clay: lin('#a86a4a'), linen: lin('#e8dcc4'), glass: lin('#4f7d68') };
const DAY = [0.96, 1.0, 1.06], LAMP = [1.28, 0.82, 0.44];   // the light through the windows, and the lamps'

/** What the furniture is made with: boxes, lathes and beams in the room's own frame (origin the middle of the house at the sill, +z the front). */
function kitOf(R) {
  const K = Kit.makeKit(() => 0), P = K.P; P.at(0, 0, 0); P.tag = 0;
  const fl = R.fl, blocks = [], rounds = [];
  const box = (x, y, z, w, h, d, c, o) => P.box(x, fl + y, z, w, h, d, c, o), lathe = (x, y, z, p, n, c) => P.lathe(x, fl + y, z, p, n, c), beam = (a, b, r, c) => P.beam([a[0], fl + a[1], a[2]], [b[0], fl + b[1], b[2]], r, c);
  const shade = (x, z, hw, hd, k = 0.5) => { P.quad([x - hw, fl + 0.006, z + hd], [x + hw, fl + 0.006, z + hd], [x + hw, fl + 0.006, z - hd], [x - hw, fl + 0.006, z - hd], mul(C.board, k)); };
  const block = (x, z, hw, hd, top = 1.0) => blocks.push({ x, z, hw, hd, top: fl + top }), round = (x, z, r) => rounds.push([x, z, r]);
  const glow = (fn, tag = 1) => { P.tag = tag; fn(); P.tag = 0; };   // 1: a flame or a lamp, lit when it is dark; 2: always
  const G = {
    P, box, lathe, beam, shade, block, round, glow, blocks, rounds, K,
    table(x, z, w, d, h = 0.74, c = C.wood) { shade(x, z, w / 2 + 0.06, d / 2 + 0.06); box(x, h, z, w, 0.06, d, c); for (const a of [-1, 1]) for (const b of [-1, 1]) box(x + a * (w / 2 - 0.09), h / 2, z + b * (d / 2 - 0.09), 0.08, h, 0.08, C.dark); box(x, 0.2, z, w - 0.18, 0.06, 0.06, C.dark); block(x, z, w / 2, d / 2, h); },
    bench(x, z, w, along = true) { const a = along ? w : 0.3, b = along ? 0.3 : w; shade(x, z, a / 2 + 0.03, b / 2 + 0.03, 0.6); box(x, 0.44, z, a, 0.06, b, C.wood); for (const s of [-1, 1]) box(x + (along ? s * (w / 2 - 0.16) : 0), 0.21, z + (along ? 0 : s * (w / 2 - 0.16)), along ? 0.07 : 0.24, 0.42, along ? 0.24 : 0.07, C.dark); block(x, z, a / 2 - 0.05, b / 2 - 0.05, 0.5); },
    stool(x, z) { shade(x, z, 0.17, 0.17, 0.62); for (let i = 0; i < 3; i++) { const a = i * 2.094 + x; beam([x + Math.cos(a) * 0.17, 0, z + Math.sin(a) * 0.17], [x + Math.cos(a) * 0.09, 0.44, z + Math.sin(a) * 0.09], 0.028, C.dark); } lathe(x, 0.43, z, [[0.17, 0], [0.18, 0.05], [0, 0.055]], 8, C.wood); round(x, z, 0.12); },
    chair(x, z, ry) { shade(x, z, 0.22, 0.22, 0.62); P.push(x, fl, z, ry); P.box(0, 0.44, 0, 0.42, 0.05, 0.42, C.wood); for (const a of [-1, 1]) { P.box(a * 0.17, 0.22, 0.17, 0.05, 0.44, 0.05, C.dark); P.box(a * 0.17, 0.48, -0.18, 0.05, 0.96, 0.05, C.dark); } for (const y of [0.66, 0.86]) P.box(0, y, -0.18, 0.32, 0.09, 0.03, C.wood); P.pop(); round(x, z, 0.18); },
    barrel(x, z, s = 1, c = C.oak, lie = false) {
      if (!lie) { shade(x, z, 0.32 * s, 0.32 * s); lathe(x, 0, z, [[0.24 * s, 0], [0.3 * s, 0.22 * s], [0.31 * s, 0.4 * s], [0.3 * s, 0.58 * s], [0.24 * s, 0.8 * s], [0.21 * s, 0.8 * s], [0, 0.77 * s]], 10, c); for (const v of [0.12, 0.3, 0.52, 0.7]) lathe(x, v * s, z, [[0.275 * s + 0.035 * s * Math.sin(v * 3.9), 0], [0.275 * s + 0.035 * s * Math.sin(v * 3.9 + 0.12), 0.04 * s]], 10, C.iron); round(x, z, 0.28 * s); return; }
      P.push(x, fl + 0.72 * s, z, 0, Math.PI / 2, 0); P.lathe(0, -0.4 * s, 0, [[0, 0.0], [0.24 * s, 0], [0.3 * s, 0.22 * s], [0.31 * s, 0.4 * s], [0.3 * s, 0.58 * s], [0.24 * s, 0.8 * s], [0, 0.8 * s]], 10, c); for (const v of [-0.26, -0.1, 0.12, 0.3]) P.lathe(0, v * s, 0, [[0.306 * s, 0], [0.306 * s, 0.04 * s]], 10, C.iron); P.pop();
    },
    mug(x, y, z, c = C.clay) { lathe(x, y, z, [[0.045, 0], [0.05, 0.11], [0.04, 0.11], [0, 0.03]], 7, c); box(x + 0.065, y + 0.06, z, 0.03, 0.06, 0.014, c); },
    plate(x, y, z, c = C.white) { lathe(x, y, z, [[0.07, 0], [0.12, 0.02], [0.08, 0.018], [0, 0.012]], 9, c); },
    jar(x, y, z, r, h, c) { lathe(x, y, z, [[r, 0], [r * 1.05, h * 0.65], [r * 0.6, h * 0.85], [r * 0.65, h], [0, h]], 6, c); },
    book(x, y, z, h, c, along = 0) { box(x, y + h / 2, z, along ? 0.16 : 0.045, h, along ? 0.045 : 0.16, c); },
    candle(x, y, z) { lathe(x, y, z, [[0.06, 0], [0.07, 0.02], [0.02, 0.025], [0.02, 0.13], [0, 0.13]], 6, C.linen); glow(() => lathe(x, y + 0.13, z, [[0, 0], [0.016, 0.02], [0, 0.07]], 5, [2.2, 1.3, 0.45])); R.lamps.push([x, fl + y + 0.22, z, 0.35]); },
    lamp(x, z, drop = 0.42) {   // an oil lamp on a chain from a beam
      const y = R.h - fl - drop; beam([x, R.h - fl, z], [x, y + 0.2, z], 0.014, C.iron); lathe(x, y + 0.12, z, [[0.17, 0], [0.05, 0.09], [0, 0.1]], 8, C.iron); lathe(x, y - 0.12, z, [[0, 0], [0.07, 0.01], [0.08, 0.06], [0.05, 0.09]], 8, C.brass);
      glow(() => lathe(x, y - 0.03, z, [[0.045, 0], [0.065, 0.06], [0.035, 0.14]], 7, [2.4, 1.6, 0.72])); R.lamps.push([x, fl + y - 0.05, z, 1.15]);
    },
    coil(x, y, z, r, n, c = C.rope) { for (let i = 0; i < n; i++) lathe(x, y + i * 0.055, z, [[r - 0.03, 0.03], [r, 0.0], [r + 0.035, 0.028], [r, 0.056], [r - 0.03, 0.03]], 10, mul(c, 0.86 + 0.24 * rnd(i, x, z))); },
    float(x, y, z, r, c) { lathe(x, y, z, [[0, -r], [r * 0.72, -r * 0.7], [r, 0], [r * 0.72, r * 0.7], [0, r]], 8, c); },
    rug(x, z, a, b, cs) { cs.forEach((c, i) => { const n = 14, p = a * (1 - i * 0.24), q = b * (1 - i * 0.24), y = fl + 0.01 + i * 0.004; for (let k = 0; k < n; k++) { const s = k / n * 6.2832, t = (k + 1) / n * 6.2832; P.tri([x, y, z], [x + Math.cos(t) * p, y, z + Math.sin(t) * q], [x + Math.cos(s) * p, y, z + Math.sin(s) * q], c); } }); },
    /** Shelves on a wall: at(u, v, out) from the room (R.at.b ...), along u0..u1, boards at vs, things on them by put(u, y, i, j). */
    shelves(at, u0, u1, vs, dep, put) {
      const slab = (a, b, y, h, o0, o1, c) => { const q = [at(a, y, o0), at(b, y, o0), at(b, y, o1), at(a, y, o1)], x0 = Math.min(...q.map((p) => p[0])), x1 = Math.max(...q.map((p) => p[0])), z0 = Math.min(...q.map((p) => p[2])), z1 = Math.max(...q.map((p) => p[2])); P.box((x0 + x1) / 2, y, (z0 + z1) / 2, x1 - x0, h, z1 - z0, c); };
      for (const v of vs) slab(u0, u1, fl + v, 0.035, 0, dep, C.wood);
      for (let i = 0, n = Math.max(1, Math.round((u1 - u0) / 1.1)); i <= n; i++) { const u = u0 + (u1 - u0) * i / n; slab(u - 0.02, u + 0.02, fl + (vs[0] + vs[vs.length - 1]) / 2, vs[vs.length - 1] - vs[0] + 0.12, 0, dep * 0.9, C.dark); }
      vs.forEach((v, j) => { for (let u = u0 + 0.12, i = 0; u < u1 - 0.1; i++) { const p = at(u, 0, dep * 0.5); u += put(p[0], v + 0.018, p[2], i, j) || 0.2; } });
    },
  };
  return G;
}

/** The hearth: a stone breast on the wall at x0 or x1 (dir: into the room), a mouth with a fire that burns low by day, a mantel. */
function hearth(G, R, x, z, dir, wide = 0.66) {
  const { box, beam, lathe, glow, P } = G, fl = R.fl, S = C.stone;
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) box(x + dir * 0.24, 0.15 + i * 0.3, z + s * wide, 0.48 + 0.03 * (i % 2), 0.29, 0.36, mul(S, 0.84 + 0.26 * rnd(i, s, z)));
  box(x + dir * 0.24, 1.36, z, 0.5, 0.3, wide * 2 + 0.36, C.stoneL); box(x + dir * 0.2, (1.5 + R.h - fl) / 2, z, 0.4, R.h - fl - 1.5, wide * 1.8, mul(S, 0.95)); box(x + dir * 0.3, 1.55, z, 0.64, 0.08, wide * 2 + 0.6, C.dark);
  const q = [[x + dir * 0.03, fl, z + wide - 0.15], [x + dir * 0.03, fl, z - wide + 0.15], [x + dir * 0.03, fl + 1.22, z - wide + 0.15], [x + dir * 0.03, fl + 1.22, z + wide - 0.15]]; P.quad(...(dir > 0 ? q : [q[1], q[0], q[3], q[2]]), C.soot);
  box(x + dir * 0.45, 0.03, z, 0.9, 0.06, wide * 2 + 0.3, S);
  for (let i = 0; i < 4; i++) beam([x + dir * (0.12 + 0.05 * (i % 2)), 0.1 + 0.06 * (i % 2), z - 0.32 + 0.16 * i], [x + dir * 0.42, 0.1 + 0.05 * (i % 3), z - 0.2 + 0.13 * i], 0.05, C.dark);
  glow(() => { for (let i = 0; i < 5; i++) { const a = -0.24 + i * 0.12, h = 0.16 + 0.2 * rnd(i, z, 3); lathe(x + dir * (0.24 + 0.05 * (i % 2)), 0.14, z + a, [[0.05, 0], [0.07, h * 0.35], [0, h]], 5, [2.6 - 0.2 * (i % 2), 0.95 + 0.3 * (i % 2), 0.18]); } }, 2);
  R.lamps.push([x + dir * 0.7, fl + 0.55, z, 0.95, 1]); G.block(x + dir * 0.24, z, 0.28, wide + 0.2, 1.6);
  // the pot on its crane, the poker, and what stands on the mantel
  beam([x + dir * 0.2, 1.12, z - 0.1], [x + dir * 0.2, 0.72, z - 0.1], 0.012, C.iron); lathe(x + dir * 0.2, 0.5, z - 0.1, [[0, 0], [0.12, 0.03], [0.15, 0.12], [0.13, 0.2], [0.14, 0.22]], 8, C.iron);
  beam([x + dir * 0.55, 0.04, z + wide + 0.25], [x + dir * 0.14, 1.0, z + wide + 0.27], 0.014, C.iron);
}

export const FURNISH = {
  // Elowen's chandlery: a counter across the back, shelves of tins, twine and lamps behind it, rope and floats and oars about the floor
  shop(G, R) {
    const { X0, X1, Z0, Z1, at } = R, { box, lathe, beam, shade, block, round } = G, cz = Z0 + 1.32, c0 = X0 + 0.02, c1 = X1 - 1.75, cm = (c0 + c1) / 2, cw = c1 - c0;
    shade(cm, cz, cw / 2 + 0.05, 0.36); box(cm, 0.48, cz, cw, 0.96, 0.52, C.green); for (let i = 0, n = Math.round(cw / 0.6); i < n; i++) box(c0 + cw * (i + 0.5) / n, 0.5, cz + 0.265, cw / n - 0.12, 0.66, 0.02, mul(C.green, 1.25)); box(cm, 0.985, cz, cw + 0.06, 0.05, 0.62, C.wood); block(cm, cz, cw / 2 + 0.03, 0.31);
    const y = 1.01; lathe(c1 - 0.45, y, cz, [[0.14, 0], [0.12, 0.05], [0.03, 0.07], [0.02, 0.3], [0, 0.3]], 8, C.brass); beam([c1 - 0.72, y + 0.3, cz], [c1 - 0.18, y + 0.3, cz], 0.012, C.brass); for (const s of [-0.26, 0.26]) { beam([c1 - 0.45 + s, y + 0.3, cz], [c1 - 0.45 + s, y + 0.12, cz], 0.006, C.brass); lathe(c1 - 0.45 + s, y + 0.1, cz, [[0, 0], [0.1, 0.03]], 8, C.brass); }
    box(c0 + 0.9, y + 0.02, cz + 0.02, 0.34, 0.03, 0.26, C.white); box(c0 + 0.9, y + 0.02, cz + 0.02, 0.36, 0.02, 0.28, C.red); for (let i = 0; i < 3; i++) G.jar(c0 + 0.28 + i * 0.17, y, cz - 0.05, 0.06, 0.2, [C.glass, C.yellow, C.blue][i]); G.coil(c1 - 1.15, y, cz, 0.1, 2, C.linen);
    G.shelves(at.b, -X1 * 0.12, X1 - 0.05, [0.5, 0.95, 1.4, 1.85], 0.32, (x, v, z, i, j) => { const h = rnd(i, j, 5), c = [C.red, C.blue, C.yellow, C.white, C.green, C.clay][(i * 2 + j) % 6];
      if (j === 0) { box(x, v + 0.13, z, 0.26, 0.26, 0.24, mul(C.oak, 0.8 + 0.4 * h)); return 0.34; } if (h < 0.3) { G.coil(x, v, z, 0.09, 2 + (i % 2)); return 0.28; } if (h < 0.62) { lathe(x, v, z, [[0.075, 0], [0.075, 0.17], [0.06, 0.175], [0, 0.17]], 8, c); return 0.18; } if (h < 0.8) { G.float(x, v + 0.1, z, 0.1, c); return 0.24; } G.jar(x, v, z, 0.055, 0.2, c); return 0.15; });
    // the front of the shop
    G.barrel(X0 + 0.38, Z1 - 0.4); for (let i = 0; i < 5; i++) G.float(X0 + 0.38 + 0.13 * Math.cos(i * 1.26), 0.84 + 0.05 * (i % 2), Z1 - 0.4 + 0.13 * Math.sin(i * 1.26), 0.085, [C.red, C.yellow, C.white, C.blue, C.green][i]);
    G.coil(X0 + 0.42, 0, Z1 - 1.15, 0.27, 6); round(X0 + 0.42, Z1 - 1.15, 0.28); G.coil(X0 + 0.4, 0.33, Z1 - 1.17, 0.2, 4, mul(C.rope, 0.8));
    shade(X1 - 0.42, Z1 - 0.45, 0.42, 0.45); for (const [a, b, h, c] of [[0, 0, 0.42, C.blue], [0.02, 0.02, 0.84, C.oak]]) { box(X1 - 0.42 + a, h - 0.21, Z1 - 0.45 + b, 0.7, 0.4, 0.55, c); for (const v of [-0.12, 0.05]) box(X1 - 0.42 + a, h - 0.21 + v, Z1 - 0.45 + b, 0.72, 0.03, 0.57, C.dark); } G.coil(X1 - 0.42, 0.84, Z1 - 0.45, 0.17, 3); block(X1 - 0.42, Z1 - 0.45, 0.38, 0.32, 0.9);
    for (let i = 0; i < 4; i++) { const x = X1 - 0.08; beam([x - 0.28 + i * 0.02, 0.02, Z1 - 1.0 - i * 0.12], [x - 0.02, 2.2, Z1 - 1.02 - i * 0.1], 0.022, mul(C.wood, 0.9 + 0.1 * i)); box(x - 0.05, 2.12 - i * 0.02, Z1 - 1.02 - i * 0.1, 0.03, 0.5, 0.13, [C.white, C.blue, C.white, C.red][i]); }   // oars by the wall
    for (const [i, c] of [C.yellow, C.yellow, lin('#5a6a5a')].entries()) { const z = Z0 + 0.36 + i * 0.46, x = X1 - 0.1; box(x, 1.36, z, 0.14, 0.82, 0.28, c); for (const q of [-1, 1]) box(x, 1.5, z + q * 0.18, 0.11, 0.5, 0.08, mul(c, 0.85)); lathe(x, 1.8, z, [[0.12, 0], [0.09, 0.1], [0, 0.12]], 7, c); box(X1 - 0.02, 1.86, z, 0.04, 0.05, 0.06, C.dark); }   // oilskins on pegs
    { const x = 1.02, z = Z1 - 0.36; G.barrel(x, z, 0.72, C.oak); for (let i = 0; i < 6; i++) { const a = i * 1.05; beam([x + Math.cos(a) * 0.08, 0.4, z + Math.sin(a) * 0.08], [x + Math.cos(a) * 0.24, 2.05 + 0.06 * (i % 3), z + Math.sin(a) * 0.16], 0.011, [C.wood, C.yellow, C.dark][i % 3]); } }   // rods in a cask by the door
    { const x = X1 - 0.34, z = 0.32; shade(x, z, 0.3, 0.42); box(x, 0.4, z, 0.52, 0.05, 0.8, C.wood); for (const q of [-1, 1]) box(x, 0.19, z + q * 0.34, 0.46, 0.38, 0.05, C.dark); for (let i = 0; i < 3; i++) for (const q of [-0.07, 0.07]) { box(x + q, 0.52, z - 0.26 + i * 0.26, 0.09, 0.2, 0.1, [C.dark, C.green, C.dark][i]); box(x + q, 0.45, z - 0.2 + i * 0.26, 0.09, 0.07, 0.12, [C.dark, C.green, C.dark][i]); } block(x, z, 0.26, 0.4, 0.7); }   // sea boots on a bench
    for (const [i, x] of [X0 + 0.6, X0 + 1.5, X1 - 1.4, X1 - 0.7].entries()) { const y0 = R.h - R.fl - 0.2; beam([x, y0, 0.55], [x, y0 - 0.25, 0.55], 0.01, C.iron); if (i % 2) { lathe(x, y0 - 0.55, 0.55, [[0.08, 0], [0.09, 0.05], [0.07, 0.07], [0.07, 0.24], [0.1, 0.26], [0.03, 0.32]], 8, C.brass); } else { box(x, y0 - 0.36, 0.55, 0.12, 0.22, 0.1, C.oak); lathe(x, y0 - 0.36, 0.55, [[0.045, -0.06], [0.045, 0.06]], 8, C.iron); } }
    G.rug(0, Z1 - 0.55, 0.6, 0.36, [C.rope, mul(C.rope, 0.8)]); G.lamp(-0.55, 0.35, 0.36); G.candle(c0 + 1.45, y, cz + 0.08);
    R.counter = [cm + 0.3, cz + 0.62];
  },
  // The Gull and Anchor: the bar in the back corner with its casks, a fire on the gable, tables, a settle, and what the sea has given
  *inn(G, R) {   // (the two big rooms, this and the northern hall, give way between their parts)
    const { X0, X1, Z0, Z1, at, W } = R, { box, lathe, beam, shade, block, P } = G, bz = Z0 + 1.45, b0 = X0 + 0.02, b1 = -0.35, bm = (b0 + b1) / 2, bw = b1 - b0;
    shade(bm, bz, bw / 2 + 0.05, 0.38); box(bm, 0.52, bz, bw, 1.04, 0.5, C.oak); for (let i = 0, n = 6; i < n; i++) box(b0 + bw * (i + 0.5) / n, 0.55, bz + 0.255, bw / n - 0.12, 0.74, 0.02, mul(C.oak, 1.25)); box(bm, 1.07, bz, bw + 0.1, 0.06, 0.66, C.dark); beam([b0, 0.2, bz + 0.38], [b1, 0.2, bz + 0.38], 0.022, C.brass); block(bm, bz, bw / 2 + 0.03, 0.33, 1.1);
    for (const [i, u] of [0.5, 1.25, 1.9].entries()) { G.mug(b0 + u, 1.1, bz + 0.12 - 0.16 * (i % 2), [C.clay, C.white, C.stoneL][i]); } for (let i = 0; i < 3; i++) { lathe(b1 - 0.75 + i * 0.17, 1.1, bz - 0.1, [[0.02, 0], [0.02, 0.2], [0.035, 0.22], [0.03, 0.42], [0, 0.44]], 6, i === 1 ? C.red : C.white); }
    for (const x of [b0 + 0.55, b0 + 1.35]) { for (const s of [-0.22, 0.22]) box(x, 0.36, Z0 + 0.34 + s, 0.62, 0.72, 0.08, C.dark); G.barrel(x, Z0 + 0.42, 0.95, C.oak, true); lathe(x, 0.5, Z0 + 0.83, [[0.02, 0], [0.03, 0.03], [0, 0.05]], 5, C.brass); } block(b0 + 0.95, Z0 + 0.36, 0.78, 0.36, 1.0);
    const bottle = (x, v, z, i, j) => { const c = [C.glass, lin('#6a4a2a'), C.blue, lin('#8a9a4a'), C.red][(i * 3 + j) % 5]; if (rnd(i, j, 9) < 0.22) { G.mug(x, v, z, C.white); return 0.17; } lathe(x, v, z, [[0.045, 0], [0.05, 0.14], [0.018, 0.2], [0.02, 0.28], [0, 0.28]], 6, c); return 0.125; };
    G.shelves(at.b, 0.55, -b0 - 1.75 + 0.1, [1.2, 1.62, 2.02], 0.22, bottle); G.shelves(at.b, -b0 - 1.72, -b0 - 0.1, [1.62, 2.02], 0.22, bottle);
    yield;
    // the fire on the right-hand gable, a settle by it, the rug before it
    hearth(G, R, X1, 0, -1, 0.74); for (const [i, a] of [-0.6, -0.35, 0.3, 0.62].entries()) i === 1 ? lathe(X1 - 0.34, 1.59, a, [[0.05, 0], [0.09, 0.05], [0.1, 0.12], [0.05, 0.22], [0.06, 0.26]], 8, C.brass) : G.jar(X1 - 0.34, 1.59, a, 0.06, 0.22, [C.blue, 0, C.white, C.clay][i]);
    G.rug(X1 - 1.75, 0, 0.75, 0.95, [C.red, C.linen, C.blue]);
    { const x = X1 - 1.4, z = -1.28; shade(x, z, 0.72, 0.28); box(x, 0.42, z, 1.4, 0.08, 0.46, C.wood); box(x, 0.7, z - 0.24, 1.4, 1.3, 0.06, C.oak); for (const s of [-1, 1]) box(x + s * 0.68, 0.5, z, 0.05, 1.0, 0.5, C.oak); box(x, 0.5, z, 1.24, 0.09, 0.4, C.red); block(x, z - 0.05, 0.7, 0.26, 1.2); }
    yield;
    // tables
    for (const [x, z, k] of [[X0 + 1.25, Z1 - 1.35, 0], [X1 - 1.35, Z1 - 0.95, 1]]) { G.table(x, z, 1.5, 0.74, 0.74); G.bench(x, z + 0.64, 1.3); if (k) { G.stool(x - 0.4, z - 0.66); G.stool(x + 0.35, z - 0.64); } else G.bench(x, z - 0.64, 1.3); G.mug(x - 0.45, 0.77, z + 0.15); G.mug(x + 0.4, 0.77, z - 0.12, C.white); G.plate(x + 0.12, 0.77, z + 0.16); G.candle(x - 0.05, 0.77, z - 0.04); }
    { const x = X1 - 1.0, z = Z0 + 0.8; shade(x, z, 0.5, 0.5); lathe(x, 0, z, [[0.24, 0], [0.06, 0.06], [0.05, 0.68], [0.42, 0.7], [0.44, 0.75], [0, 0.755]], 12, C.wood); G.round(x, z, 0.42); G.stool(x - 0.7, z + 0.05); for (let i = 0; i < 9; i++) if (i % 4 !== 3) lathe(x - 0.15 + 0.13 * (i % 3), 0.757, z - 0.13 + 0.13 * Math.floor(i / 3), [[0.03, 0], [0.03, 0.014], [0, 0.014]], 6, i % 2 ? C.dark : C.linen); G.mug(x + 0.28, 0.757, z + 0.08); }
    { const x = -1.15, z = 0.75; G.barrel(x, z, 1.06); lathe(x, 0.84, z, [[0.4, 0], [0.42, 0.04], [0, 0.045]], 12, C.wood); G.stool(x - 0.62, z + 0.2); G.stool(x + 0.45, z + 0.52); G.mug(x - 0.18, 0.885, z + 0.1); G.mug(x + 0.12, 0.885, z - 0.12, C.white); lathe(x + 0.16, 0.885, z + 0.16, [[0.02, 0], [0.11, 0.03], [0, 0.02]], 8, C.brass); }   // a cask to stand at
    yield;
    // a ship's wheel over the bar's end wall, a stuffed fish on its board, a chart, a mariner's bell by the door, nets with floats under the beams
    { const m = at.l(-0.3, R.fl + 1.62, 0.05); P.push(m[0], m[1], m[2], Math.PI / 2, 0, 0); for (let i = 0; i < 8; i++) { const a = i * 0.7854; P.beam([Math.cos(a) * 0.07, Math.sin(a) * 0.07, 0], [Math.cos(a) * 0.52, Math.sin(a) * 0.52, 0], 0.018, C.wood); } P.push(0, 0, 0, 0, Math.PI / 2); P.lathe(0, -0.03, 0, [[0.36, 0], [0.42, 0], [0.42, 0.06], [0.36, 0.06], [0.36, 0]], 16, C.oak); P.lathe(0, -0.04, 0, [[0.08, 0], [0.08, 0.08], [0, 0.09]], 8, C.brass); P.pop(); P.pop(); }
    { const q = at.f(-1.9, R.fl + 1.75, 0.04); box(q[0], 1.75, q[2], 1.05, 0.36, 0.04, C.oak); P.push(q[0], q[1], q[2] - 0.05, 0); const c = lin('#6f93a6'); for (const [a, b, h0, h1] of [[-0.42, -0.2, 0.03, 0.1], [-0.2, 0.12, 0.1, 0.11], [0.12, 0.34, 0.11, 0.03]]) P.quad([b, -h1, 0], [a, -h0, 0], [a, h0, 0], [b, h1, 0], (x, y) => mul(c, y > q[1] ? 0.8 : 1.35)); P.tri([0.48, -0.12, 0], [0.33, 0, 0], [0.48, 0.12, 0], mul(c, 0.8)); P.tri([0.1, 0.1, 0], [-0.12, 0.1, 0], [-0.02, 0.17, 0], mul(c, 0.7)); P.pop(); }
    { const q = at.f(1.55, R.fl + 1.65, 0.02); box(q[0], 1.65, q[2], 0.8, 0.6, 0.02, C.dark); box(q[0], 1.65, q[2] - 0.012, 0.72, 0.52, 0.012, C.linen); box(q[0] - 0.1, 1.7, q[2] - 0.02, 0.22, 0.16, 0.006, C.green); box(q[0] + 0.18, 1.56, q[2] - 0.02, 0.12, 0.09, 0.006, C.green); }
    for (let i = 0; i < 9; i++) { const x = -1.6 + i * 0.42, y = R.h - R.fl - 0.3 - 0.16 * Math.sin(Math.PI * i / 8); if (i < 8) for (const s of [0, 0.5]) beam([x, y, 0.2 + s], [x + 0.42, R.h - R.fl - 0.3 - 0.16 * Math.sin(Math.PI * (i + 1) / 8), 0.2 + s], 0.008, C.rope); if (i % 2) G.float(x, y - 0.09, 0.2 + 0.5 * (i % 4 === 1), 0.09, [C.glass, C.red, C.yellow, C.glass][(i >> 1) % 4]); }
    G.lamp(-2.5, 1.0); G.lamp(1.7, 1.15); G.lamp(-1.9, bz + 0.1, 0.36); R.counter = [bm + 0.8, bz + 0.72];
  },
  // A home: the hearth and kettle, a bed under the back window, a table laid for two, a dresser of plates
  home(G, R) { house(G, R, 0); },
  // The other home: a net mender's, with nets on the wall, a cradle and a workbench
  netloft(G, R) { house(G, R, 1); },
};
function house(G, R, k) {
  const { X0, X1, Z0, Z1, at } = R, { box, lathe, beam, shade, block, P } = G, quilt = k ? C.blue : C.red;
  const hz = Z0 + 0.95; hearth(G, R, X0, hz, 1, 0.56); for (const [i, a] of [-0.5, -0.3, 0.1, 0.45].entries()) G.jar(X0 + 0.34, 1.59, hz + a, 0.05, 0.13 + 0.05 * (i % 2), [C.blue, C.clay, C.white, C.brass][i]);
  { const x = X1 - 1.04, z = Z0 + 0.52; shade(x, z, 1.05, 0.55); for (const s of [-1, 1]) box(x + s * 0.99, s > 0 ? 0.55 : 0.36, z, 0.07, s > 0 ? 1.1 : 0.72, 0.98, C.oak); box(x, 0.3, z, 1.94, 0.18, 0.94, C.oak); box(x, 0.45, z, 1.9, 0.16, 0.9, C.linen);
    const n = 6; for (let i = 0; i < n; i++) for (let j = 0; j < 4; j++) box(x - 0.88 + (i + 0.5) * 0.24, 0.535 + 0.006 * ((i + j) % 2), z - 0.36 + j * 0.24, 0.236, 0.05, 0.236, [quilt, C.linen, C.yellow, C.linen][(i + j * 2) % 4]); box(x - 0.16, 0.42, z + 0.47, 1.44, 0.2, 0.03, quilt); box(x + 0.72, 0.58, z, 0.38, 0.12, 0.62, C.white); block(x, z, 1.02, 0.5, 0.7); }
  box(X1 - 2.36, 0.22, Z0 + 0.42, 0.5, 0.44, 0.74, C.dark); box(X1 - 2.36, 0.46, Z0 + 0.42, 0.54, 0.06, 0.78, C.wood); G.candle(X1 - 2.36, 0.49, Z0 + 0.42); block(X1 - 2.36, Z0 + 0.42, 0.27, 0.4, 0.6);
  { const [x, z] = R.tableAt || [X1 - 0.95, Z1 - 0.72]; G.table(x, z, 1.15, 0.74, 0.74); if (R.tableAt) G.chair(x + 0.05, z + 0.66, Math.PI); else G.chair(x - 0.85, z, Math.PI / 2); G.chair(x + 0.1, z - 0.66, 0); lathe(x, 0.77, z, [[0.11, 0], [0.17, 0.06], [0.15, 0.06], [0, 0.03]], 9, C.white); for (let i = 0; i < 4; i++) G.float(x + 0.07 * Math.cos(i * 1.7), 0.85, z + 0.07 * Math.sin(i * 1.7), 0.045, [C.red, C.yellow, C.green, C.red][i]); G.plate(x - 0.38, 0.77, z); G.plate(x + 0.12, 0.77, z - 0.24); G.mug(x - 0.36, 0.77, z + 0.2, C.blue); G.mug(x + 0.36, 0.77, z - 0.1, C.clay); }
  // the left front corner
  if (!k) { const x = X0 + 0.24, z = Z1 - 0.62; shade(x, z, 0.26, 0.52); box(x, 0.42, z, 0.42, 0.84, 0.98, C.green); box(x + 0.21, 0.42, z - 0.24, 0.02, 0.64, 0.4, mul(C.green, 1.25)); box(x + 0.21, 0.42, z + 0.24, 0.02, 0.64, 0.4, mul(C.green, 1.25)); box(x, 0.86, z, 0.46, 0.05, 1.04, C.wood); block(x, z, 0.24, 0.52, 0.9);
    lathe(x, 0.885, z - 0.25, [[0.1, 0], [0.13, 0.12], [0.06, 0.2], [0.08, 0.26], [0, 0.26]], 8, C.blue); G.plate(x, 0.885, z + 0.05); for (let i = 0; i < 4; i++) G.book(x - 0.05, 0.885, z + 0.26 + i * 0.05, 0.2 + 0.03 * (i % 2), [C.red, C.blue, C.green, C.dark][i], 1);
    G.shelves(at.l, 0.06 + Z1 - 1.1, Z1 - 0.08, [1.35, 1.72], 0.16, (px, v, pz, i, j) => { if (j) { G.mug(px, v, pz, [C.white, C.blue][i % 2]); return 0.17; } P.push(px - 0.04, R.fl + v + 0.11, pz, Math.PI / 2, -1.35); P.lathe(0, 0, 0, [[0.05, 0], [0.105, 0.02], [0, 0.012]], 9, i % 2 ? C.white : C.blue); P.pop(); return 0.23; }); }
  else { const x = X0 + 0.34, z = Z1 - 0.75; G.table(x, z, 0.6, 1.25, 0.8, C.oak); for (let i = 0; i < 3; i++) G.float(x - 0.05, 0.92, z - 0.4 + i * 0.22, 0.09, [C.red, C.yellow, C.glass][i]); G.coil(x, 0.83, z + 0.4, 0.13, 3); box(x + 0.1, 0.85, z + 0.1, 0.2, 0.03, 0.05, C.linen); G.stool(x + 0.62, z + 0.1);
    for (let i = 0; i < 8; i++) for (const s of [0, 1]) { const u0 = Z1 - 1.35 + i * 0.17, a = at.l(s ? u0 + 0.17 : u0, R.fl + 1.95 - 0.02 * i, 0.03), b = at.l(s ? u0 - 0.06 : u0 + 0.23, R.fl + 1.2 + 0.05 * Math.sin(i), 0.05); P.beam(a, b, 0.008, C.rope); } for (let i = 0; i < 4; i++) { const p = at.l(Z1 - 1.3 + i * 0.4, 1.98, 0.09); G.float(p[0], 1.98, p[2], 0.075, [C.red, C.white, C.yellow, C.blue][i]); }
  }
  // pegs with coats by the door, a picture, a clock on the back wall, washing over the hearth, the rug and the lamp
  for (const [i, c] of [C.yellow, k ? C.green : C.blue].entries()) { const x = 0.86 + i * 0.4, z = Z1 - 0.09; box(x, 1.3, z, 0.25, 0.8, 0.13, c); for (const q of [-1, 1]) box(x + q * 0.16, 1.42, z, 0.07, 0.48, 0.1, mul(c, 0.85)); box(x, 1.76, Z1 - 0.03, 0.05, 0.05, 0.06, C.dark); }
  { const x = -0.42; box(x, 1.72, Z0 + 0.02, 0.62, 0.46, 0.03, C.dark); box(x, 1.72, Z0 + 0.04, 0.54, 0.38, 0.01, lin('#9cc6d0')); box(x, 1.6, Z0 + 0.048, 0.54, 0.14, 0.006, C.blue); P.tri([x - 0.1, R.fl + 1.66, Z0 + 0.054], [x + 0.12, R.fl + 1.66, Z0 + 0.054], [x + 0.02, R.fl + 1.86, Z0 + 0.054], C.white); box(x + 0.01, 1.645, Z0 + 0.054, 0.2, 0.03, 0.004, C.red); }
  for (const [i, d] of [0.14, 0.42, 0.7].entries()) { const x = X0 + 0.9 + d, y = R.h - R.fl - 0.24; beam([x, y, hz - 0.3], [x, y, hz + 0.42], 0.008, C.rope); box(x, y - 0.14, hz + 0.05 * i, 0.012, 0.28, 0.24, [C.white, quilt, C.linen][i]); }
  G.rug((X0 + X1) / 2 - 0.35, 0.3, 0.95, 0.62, [quilt, C.linen, k ? C.green : C.blue]); G.lamp((X0 + X1) / 2 - 0.25, 0.3, 0.4);
  if (k) { const x = -0.75, y = Z0 + 0.42; shade(x, y, 0.42, 0.24); box(x, 0.3, y, 0.78, 0.06, 0.4, C.wood); for (const s of [-1, 1]) { box(x, 0.4, y + s * 0.2, 0.8, 0.22, 0.03, C.oak); box(x + s * 0.4, s > 0 ? 0.48 : 0.42, y, 0.03, s > 0 ? 0.4 : 0.26, 0.42, C.oak); box(x + s * 0.28, 0.06, y, 0.05, 0.06, 0.56, C.dark); } box(x - 0.08, 0.37, y, 0.56, 0.1, 0.34, C.yellow); box(x + 0.27, 0.38, y, 0.16, 0.08, 0.26, C.white); block(x, y, 0.42, 0.24, 0.6); }
}

/** The room of one house: kind (a FURNISH key), f (the house on its plot), box (what buildHouse returned: the faces with their openings, the plot). */
export function buildRoom(kind, f, box) { const g = roomSteps(kind, f, box); for (;;) { const s = g.next(); if (s.done) return s.value; } }
/** The same in steps the frame ledger can share: over() says when this frame has had enough. */
export function* roomSteps(kind, f, box, over = () => false) {
  const w = f.w, d = f.d, X1 = w / 2 - T, Z1 = d / 2 - T, X0 = -X1, Z0 = -Z1, fl = FLOOR, h = box.h ?? Math.min(2.56, box.wallH - 0.12), faces = box.faces;
  const door = faces.f[4].find((q) => q.door && !q.planks), u0 = door.u0, u1 = door.u1, dt = door.v1;
  const at = { f: (u, v, o = 0) => [u, v, Z1 - o], b: (u, v, o = 0) => [-u, v, Z0 + o], r: (u, v, o = 0) => [X1 - o, v, -u], l: (u, v, o = 0) => [X0 + o, v, u] };
  const R = { X0, X1, Z0, Z1, W: w, D: d, fl, h, at, lamps: [], wins: [], counter: null, ops: box.ops, top: h }, G = kitOf(R), { P } = G;
  // the floor: boards along the room; the ceiling and its beams
  for (let i = 0, n = Math.round((Z1 - Z0) / 0.24); i < n; i++) { const a = Z0 + (Z1 - Z0) * i / n, b = Z0 + (Z1 - Z0) * (i + 1) / n - 0.01, m = 4, s = rnd(i, 3, w); for (let j = 0; j < m; j++) { const p = X0 + (X1 - X0) * (j + (j ? s * 0.6 - 0.3 : 0)) / m, q = X0 + (X1 - X0) * (j + 1 + (j < m - 1 ? s * 0.6 - 0.3 : 0)) / m - 0.006; P.quad([p, fl, b], [q, fl, b], [q, fl, a], [p, fl, a], mul(C.board, 0.76 + 0.36 * rnd(i, j, 31))); } }
  P.quad([X0, fl - 0.012, Z1], [X1, fl - 0.012, Z1], [X1, fl - 0.012, Z0], [X0, fl - 0.012, Z0], mul(C.dark, 0.5));
  P.quad([u0, fl, d / 2 - 0.02], [u1, fl, d / 2 - 0.02], [u1, fl, Z1], [u0, fl, Z1], C.stoneL);
  if (!box.open) { const n = 8, m = 4; for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = X0 + (X1 - X0) * i / n, b = X0 + (X1 - X0) * (i + 1) / n, c = Z0 + (Z1 - Z0) * j / m, e = Z0 + (Z1 - Z0) * (j + 1) / m; P.quad([a, h, c], [b, h, c], [b, h, e], [a, h, e], mul(C.lime, 0.92)); } }
  if (!box.open) for (let i = 0, n = Math.max(3, Math.round(w / 1.5)); i < n; i++) P.box(X0 + (X1 - X0) * (i + 0.5) / n, h - 0.09, 0, 0.16, 0.18, Z1 - Z0, C.dark, { skip: '+y-z+z' });
  // the walls, seen from the room: panelling to the rail, plaster over it, the house's own windows left open to its panes
  const wall = (side, L, ops) => {
    const A = at[side], us = new Set([-L, L]), vs = new Set([fl, fl + 0.9, 1.5, 2.05, h]); for (const q of ops) { us.add(q.u0); us.add(q.u1); vs.add(q.v0); vs.add(q.v1); }
    const U = [...us].filter((u) => u >= -L && u <= L).sort((a, b) => a - b), V = [...vs].filter((v) => v >= fl && v <= h).sort((a, b) => a - b), uu = []; for (let i = 0; i + 1 < U.length; i++) { const n = Math.max(1, Math.round((U[i + 1] - U[i]) / 0.6)); for (let k = 0; k < n; k++) uu.push(U[i] + (U[i + 1] - U[i]) * k / n); } uu.push(L);
    for (let i = 0; i + 1 < uu.length; i++) for (let j = 0; j + 1 < V.length; j++) { const a = uu[i], b = uu[i + 1], c = V[j], e = V[j + 1], um = (a + b) / 2, vm = (c + e) / 2; if (e - c < 0.004 || ops.some((q) => um > q.u0 && um < q.u1 && vm > q.v0 && vm < q.v1)) continue; P.quad(A(b, c), A(a, c), A(a, e), A(b, e), vm < fl + 0.9 ? mul(box.dado || C.dado, 0.94 + 0.1 * rnd(i, 1, L)) : box.wall ? mul(box.wall, 0.8 + 0.4 * rnd(i, 2, L)) : C.lime); }
    // the rail and the skirting, in lengths that miss the openings
    const bar = (v, hh, o, c) => { let a = -L; const cut = ops.filter((q) => v > q.v0 - 0.05 && v < q.v1 + 0.05).sort((p, q) => p.u0 - q.u0); for (const q of [...cut, { u0: L, u1: L }]) { if (q.u0 - a > 0.05) { const m = A((a + q.u0) / 2, v, o / 2), len = q.u0 - a; side === 'f' || side === 'b' ? P.box(m[0], v, m[2], len, hh, o, c) : P.box(m[0], v, m[2], o, hh, len, c); } a = q.u1; } };
    bar(fl + 0.9, 0.06, 0.05, C.wood); bar(fl + 0.07, 0.14, 0.03, C.wood);
    for (const q of ops) {
      const D = q === door, lx = side === 'f' || side === 'b', b = (ua, ub, va, vb, o, c) => { const m = A((ua + ub) / 2, 0, o / 2); lx ? P.box(m[0], (va + vb) / 2, m[2], ub - ua, vb - va, o, c) : P.box(m[0], (va + vb) / 2, m[2], o, vb - va, ub - ua, c); };
      b(q.u0 - 0.09, q.u0, q.v0 - (D ? 0 : 0.06), q.v1 + 0.09, 0.035, C.wood); b(q.u1, q.u1 + 0.09, q.v0 - (D ? 0 : 0.06), q.v1 + 0.09, 0.035, C.wood); b(q.u0, q.u1, q.v1, q.v1 + 0.09, 0.035, C.wood); if (!D) { b(q.u0 - 0.12, q.u1 + 0.12, q.v0 - 0.07, q.v0, 0.14, C.wood); }
      for (const [ua, ub, va, vb] of [[q.u0, q.u0, q.v0, q.v1], [q.u1, q.u1, q.v1, q.v0], [q.u0, q.u1, q.v1, q.v1], ...(D ? [] : [[q.u1, q.u0, q.v0, q.v0]])]) P.quad(A(ua, va), A(ub, vb), A(ub, vb, -T + 0.03), A(ua, va, -T + 0.03), mul(C.lime, 0.8));   // the reveal, from the lining out to the panes
      if (!D) { const c = A((q.u0 + q.u1) / 2, (q.v0 + q.v1) / 2), n = [side === 'r' ? -1 : side === 'l' ? 1 : 0, side === 'f' ? -1 : side === 'b' ? 1 : 0]; R.wins.push([c[0], c[1], c[2], n[0], n[1], (q.u1 - q.u0) * (q.v1 - q.v0)]); }
      else R.wins.push([0.5 * (u0 + u1), 1.1, Z1, 0, -1, 1.3]);
    }
  };
  const low = (k) => faces[k][4].filter((q) => q.v0 < 2.2 && !q.planks);
  wall('f', X1, low('f')); wall('b', X1, low('b')); wall('r', Z1, low('r')); wall('l', Z1, low('l'));
  yield 'room:walls';   // (always: the furniture is one lump of work)
  const work = (box.furnish || FURNISH[kind])(G, R); if (work && work.next) for (;;) { if (work.next().done) break; if (over()) yield 'room:furniture'; }   // (box.furnish, box.open: a town with rooms of its own, regions/north/rooms.js)
  yield 'room:furniture';
  // ── the light, baked: by day from the windows and the open door, after dark from the lamps and the fire; one colour array each, mixed by the hour
  const S = G.K.solid, n = S.pos.length / 3, pos = new Float32Array(S.pos), day = new Float32Array(n * 3), night = new Float32Array(n * 3);
  for (let t = 0; t < n; t += 3) {
    if (t % 192 === 0 && over()) yield 'room:light';
    const i = t * 3, ax = pos[i], ay = pos[i + 1], az = pos[i + 2], bx = pos[i + 3] - ax, by = pos[i + 4] - ay, bz = pos[i + 5] - az, cx = pos[i + 6] - ax, cy = pos[i + 7] - ay, cz = pos[i + 8] - az;
    let nx = by * cz - bz * cy, ny = bz * cx - bx * cz, nz = bx * cy - by * cx; const L = Math.hypot(nx, ny, nz) || 1; nx /= L; ny /= L; nz /= L;
    for (let v = t; v < t + 3; v++) {
      const o = v * 3, x = pos[o], y = pos[o + 1], z = pos[o + 2], tag = S.sway[v], r = S.col[o], g = S.col[o + 1], b = S.col[o + 2];
      if (tag) { const k = tag === 2 ? 0.75 : 0.18; for (const [q, c] of [[0, r], [1, g], [2, b]]) { day[o + q] = c * k; night[o + q] = c; } continue; }
      const edge = Math.min(X1 - Math.abs(x), Z1 - Math.abs(z), (box.open || h) - y + 0.1), ao = 0.72 + 0.28 * Math.min(1, Math.max(0, edge) / 0.45) * Math.min(1, 0.4 + (y - fl) / 0.4 + (ny > 0.9 ? 0.6 : 0));
      let D = 0.27 + 0.06 * ny + (R.sky || 0), N = 0.13, warm = 0.03;
      for (const q of R.wins) { const dx = q[0] - x, dy = q[1] - y, dz = q[2] - z, l2 = dx * dx + dy * dy + dz * dz, l = Math.sqrt(l2) + 1e-4, e = Math.max(0.12, (nx * dx + ny * dy + nz * dz) / l * 0.75 + 0.25), out = Math.max(0.15, -(dx * q[3] + dz * q[4]) / l); D += q[5] * e * out * 0.95 / (0.9 + l2 * 0.42); }
      for (const q of R.lamps) { const dx = q[0] - x, dy = q[1] - y, dz = q[2] - z, l2 = dx * dx + dy * dy + dz * dz, e = Math.max(0.1, (nx * dx + ny * dy + nz * dz) / (Math.sqrt(l2) + 1e-4) * 0.7 + 0.3), k = q[3] * e / (0.75 + l2 * 0.36); N += k; if (q[4]) warm += k * 0.35; }
      D = ao * Math.min(1.25, D); N = ao * Math.min(1.2, N);
      day[o] = r * (D * DAY[0] + warm * LAMP[0]); day[o + 1] = g * (D * DAY[1] + warm * LAMP[1]); day[o + 2] = b * (D * DAY[2] + warm * LAMP[2]);
      night[o] = r * N * LAMP[0]; night[o + 1] = g * N * LAMP[1]; night[o + 2] = b * (N * LAMP[2] + 0.02);
    }
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(day), 3));
  // ── for the walker and the camera, all in the house's frame
  const pl = box.plot, zf = pl.cz + pl.hd, top = box.top - f.y, gd = (u0 + u1) / 2, walls = [], ww = (x0, x1, z0, z1, t = top) => { if (x1 - x0 > 0.02 && z1 - z0 > 0.02) walls.push({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, hw: (x1 - x0) / 2, hd: (z1 - z0) / 2, top: t }); };
  const OX = w / 2 + 0.25, OZ = d / 2 + 0.25; ww(-OX, OX, -OZ, Z0 - 0.02); ww(-OX, X0 - 0.02, -OZ, OZ); ww(X1 + 0.02, OX, -OZ, OZ); ww(-OX, gd - GAP, Z1 + 0.02, OZ); ww(gd + GAP, OX, Z1 + 0.02, OZ);
  const px0 = pl.cx - pl.hw, px1 = pl.cx + pl.hw, pz0 = pl.cz - pl.hd; ww(px0, px1, pz0, -OZ + 0.1, 0); ww(px0, -OX + 0.1, pz0, zf, 0); ww(OX - 0.1, px1, pz0, zf, 0); ww(px0, gd - GAP - 0.12, OZ - 0.1, zf, 0); ww(gd + GAP + 0.12, px1, OZ - 0.1, zf, 0);
  const walk = [{ x0: X0 - 0.05, x1: X1 + 0.05, z0: Z0 - 0.05, z1: Z1, y: fl }, { x0: gd - 0.75, x1: gd + 0.75, z0: Z1, z1: d / 2, y: fl }, { x0: gd - 0.85, x1: gd + 0.85, z0: d / 2, z1: zf + 0.02, y: -0.03 }, ...(f.treads || []).map(([lz, y]) => ({ x0: gd - 0.8, x1: gd + 0.8, z0: lz - 0.18, z1: lz + 0.18, y }))];
  return { kind, panes: R.panes, walls: walls.length, show: box.show ?? SHOW, geo, day, night, mixed: 0, tris: n / 3, walk, lamps: R.lamps, boxes: [...walls, ...G.blocks], rounds: G.rounds, counter: R.counter, door: gd,
    room: { x0: X0, x1: X1, z0: Z0, z1: Z1, y0: fl, y1: (box.open ?? h) - 0.2, ox0: -w / 2, ox1: w / 2, oz0: -d / 2, oz1: d / 2, d0: u0, d1: u1, dt } };
}

let ROOM_MAT = null;
/** The rooms' material: one for every town (a package's warm list takes it). */
export const roomMaterial = () => (ROOM_MAT ??= new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
/** All a town's rooms. list: [{ key, f, box, kind }]; mat: a basic vertex-coloured material. */
export function* roomsSteps(list, over = () => false) {
  const group = new THREE.Group(), rooms = []; group.name = 'town-rooms';
  const mat = roomMaterial();
  for (const { key, f, box, kind } of list) {
    const r = yield* roomSteps(kind, f, box, over), c = Math.cos(f.ry), s = Math.sin(f.ry), W = (x, z) => ({ x: f.x + x * c + z * s, z: f.z - x * s + z * c });
    const mesh = new THREE.Mesh(r.geo, mat); mesh.name = 'town-room-' + r.kind; mesh.position.set(f.x, f.y, f.z); mesh.rotation.y = f.ry; mesh.updateMatrix(); mesh.matrixAutoUpdate = false; mesh.visible = false; mesh.castShadow = false; mesh.receiveShadow = false; group.add(mesh);
    r.key = key; r.f = f; r.c = c; r.s = s; r.mesh = mesh; r.room.p = { x: f.x, y: f.y, z: f.z, ry: f.ry }; r.reach = Math.hypot(f.w, f.d) / 2 + 6;
    r.solid = r.boxes.map((b) => ({ ...W(b.x, b.z), hw: b.hw, hd: b.hd, rot: f.ry, top: f.y + b.top, room: key })); r.round = r.rounds.map(([x, z, q]) => ({ ...W(x, z), r: q, room: key })); r.at = r.counter ? W(...r.counter) : null; r.doorAt = W(r.door, f.d / 2);
    r.lamps = r.lamps.map((l) => ({ ...W(l[0], l[2]), y: f.y + l[1] - 2.8, wet: 0, ph: 0 }));   // (town-light.js slots puts a lamp 2.8 m over its foot)
    r.boxes = r.rounds = null; rooms.push(r); if (over()) yield 'room:' + key;
  }
  const local = (r, x, z) => { const dx = x - r.f.x, dz = z - r.f.z; return [dx * r.c - dz * r.s, dx * r.s + dz * r.c]; };
  let last = null;
  const api = {
    group, rooms, mat, get tris() { return rooms.reduce((a, r) => a + r.tris, 0); }, get inside() { return last; },
    /** The floor, the doorstep or a step at (x, z), or null. */
    walkAt(x, z) { for (const r of rooms) { const dx = x - r.f.x, dz = z - r.f.z; if (dx * dx + dz * dz > r.reach * r.reach) continue; const [lx, lz] = local(r, x, z); for (const q of r.walk) if (lx >= q.x0 && lx <= q.x1 && lz >= q.z0 && lz <= q.z1) return r.f.y + q.y; } return null; },
    /** The room someone at (x, y, z) stands in, or null. */
    roomAt(x, y, z) { for (const r of rooms) { const [lx, lz] = local(r, x, z), q = r.room; if (lx > q.x0 && lx < q.x1 && lz > q.z0 && lz < q.z1 && y > r.f.y - 0.6 && y < r.f.y + q.y1) return r; } return null; },
    /** For the camera boom (home-look.js roomSolid): the walls, ceiling and roof of the room the player stands in. */
    solidAt(P, x, y, z) { return !!last && roomSolid(last.room, P.x, P.y, P.z, x, y, z); },
    /** Per frame: which rooms are drawn, in which light (dark: 0 by day .. 1 at night). Returns the room the player is in. */
    update(P, dark) {
      last = P ? api.roomAt(P.x, P.y, P.z) : null;
      for (const r of rooms) {
        const d = P ? Math.hypot(P.x - r.doorAt.x, P.z - r.doorAt.z) : 1e9; r.near = d; r.mesh.visible = d < r.show || r === last; if (!r.mesh.visible) continue;
        const k = Math.round(dark * 40) / 40; if (k !== r.mixed) { r.mixed = k; const a = r.geo.attributes.color.array, A = r.day, B = r.night; for (let i = 0; i < a.length; i++) a[i] = A[i] + (B[i] - A[i]) * k; r.geo.attributes.color.needsUpdate = true; }
      }
      return last;
    },
    dispose() { for (const r of rooms) r.geo.dispose(); },
  };
  return api;
}
