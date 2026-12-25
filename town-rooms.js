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
import { roomSolid, ROOMER } from './home-look.js';
import { K, bakeSteps, roomGeometry, roomMaterial, setDark } from './room-kit.js';
import { kitOf, lin, mul, mixc, rnd, C } from './room-goods.js';
import { WORK, LOOK } from './work-goods.js';
import { frameBudget } from './lod.js';
import { SHARED } from './shared.js';
export { roomMaterial };

export const ROOMS = { chandlery: 'shop', tavern: 'inn', cottage1: 'home', cottage7: 'netloft', slipShed: 'shed', office: 'office', museum: 'museum' };
const MAKE = 48, DROP = 160;   // m from the door: a room is furnished within the one and given back beyond the other
export const SHOW = 15, T = 0.24, FLOOR = 0.06, GAP = 0.64;   // m: how near a room is drawn; the wall's thickness; the floor over the sill; half the way through the door for the walker's boxes
const IN = [];   // who says that the player is in a room of theirs (several sets of rooms stand at once), 0 .. 1
/** For the lamps on people (SHARED.roomLamp): set of rooms `i` has the player in it by k. */
export function indoors(i, k) { if (IN[i] === k) return; IN[i] = k; let m = 0; for (let j = 0; j < IN.length; j++) if (IN[j] > m) m = IN[j]; SHARED.roomLamp.value = m; }
export const newRooms = () => { let i = 0; while (IN[i] !== undefined) i++; IN[i] = 0; return i; };
const pick = (l, i) => l[((i % l.length) + l.length) % l.length];
/** A counter across a room, its front to +z: a skirting, a front of boards in a frame, a thick worn top with a lip, a rail for the feet. top: its height. */
function counter(G, x0, x1, z, top, d, c, o = {}) {
  const { box, as, P, tube } = G, w = x1 - x0, xm = (x0 + x1) / 2, zf = z + d / 2, n = Math.round(w / (o.panel ?? 0.62)), kc = o.wood ? K.wood : K.paint, hi = mul(c, 1.2);
  box(xm, 0.05, z - 0.01, w - 0.02, 0.1, d - 0.05, C.dark); as(kc, () => box(xm, (top + 0.05) / 2, z, w, top - 0.05, d, c, { skip: '+y' }), 4);
  as(kc, () => { for (const [v, h] of [[top - 0.1, 0.1], [0.17, 0.14]]) box(xm, v, zf + 0.011, w, h, 0.022, hi, { cell: 0.4, skip: '-z' }); for (let i = 0; i <= n; i++) box(x0 + 0.035 + (w - 0.07) * i / n, (top + 0.09) / 2, zf + 0.009, 0.07, top - 0.28, 0.018, hi, { cell: 0.4, skip: '-z' }); for (let i = 0; i < n; i++) { const a = x0 + 0.035 + (w - 0.07) * (i + 0.5) / n, e = (w - 0.07) / n - 0.19; box(a, (top + 0.09) / 2, zf + 0.006, e, top - 0.42, 0.012, mul(c, 1.08), { cell: 0.4, skip: '-z' }); } });
  G.top(xm, top, z + 0.01, w + 0.06, d + 0.1, o.top || C.wood, 0.05, 0.15); if (o.rail) { as(K.gloss, () => tube([[x0 + 0.02, 0.2, zf + 0.12], [x1 - 0.02, 0.2, zf + 0.12]], 0.017, 9, C.brass, { caps: true })); for (let i = 0; i < 4; i++) as(K.gloss, () => tube([[x0 + 0.12 + (w - 0.24) * i / 3, 0.2, zf + 0.12], [x0 + 0.12 + (w - 0.24) * i / 3, 0.16, zf + 0.02]], 0.009, 6, C.brass)); } void P;
}
/** A board of pegs on a wall, from u0 to u1 at height v; put(p, i): what hangs on each (p: the peg's root). */
function pegs(G, at, u0, u1, v, n, put) {
  const p = at(u0, 0, 0), q = at(u1, 0, 0), e = at(u0, 0, 1), had = G.out; G.out = [Math.round(e[0] - p[0]), Math.round(e[2] - p[2])]; const [ox, oz] = G.out, m = at((u0 + u1) / 2, 0, 0.012), w = Math.abs(u1 - u0); void q;
  G.as(K.wood, () => G.box(m[0], v, m[2], ox ? 0.024 : w, 0.09, ox ? w : 0.024, C.oak)); for (let i = 0; i < n; i++) { const a = at(u0 + (u1 - u0) * (i + 0.5) / n, 0, 0.024); G.peg(a[0], v, a[2], 0.075); put && put([a[0] + ox * 0.004, v - 0.004, a[2] + oz * 0.004], i); } G.out = had;
}
const beamsX = (R, n = Math.max(3, Math.round(R.W / 1.5))) => Array.from({ length: n }, (_, i) => R.X0 + (R.X1 - R.X0) * (i + 0.5) / n);
/** Hung on a hook from a beam: a line down to y (from the floor). */
const hook = (G, R, x, z, y) => G.as(K.metal, () => G.tube([[x, R.h - R.fl - 0.19, z], [x, y, z]], 0.004, 4, C.iron));

export const FURNISH = {
  ...WORK,   // the shipwright's shed, the harbour office, the museum: work-goods.js
  // Elowen's chandlery: a counter across the back; drawers, tins, twine and lamps behind it; rope, floats and oars about the floor, oilskins on their pegs
  *shop(G, R) {
    const { X0, X1, Z0, Z1, at } = R, { box, lathe, as, block, round } = G, cz = Z0 + 1.32, c0 = X0 + 0.02, c1 = X1 - 1.75, cm = (c0 + c1) / 2, cw = c1 - c0, y = 1.01, bx = beamsX(R), PAINTS = [C.red, C.blue, C.yellow, C.green, C.white, C.clay];
    counter(G, c0, c1, cz, y, 0.52, C.green); block(cm, cz, cw / 2 + 0.03, 0.31);
    // on it, from the wall: three jars, the day book, a coil cut to length, the candle, the scales, the drawer for the money, the bell
    for (let i = 0; i < 3; i++) G.jar(c0 + 0.16 + i * 0.165, y, cz - 0.1 + 0.05 * (i % 2), 0.064, 0.21, [C.blue, C.clay, C.yellow][i]); yield; G.ledger(c0 + 0.95, y, cz + 0.02, 0.06); G.coil(c1 - 1.86, y, cz + 0.03, 0.105, 3, C.linen); G.candle(c1 - 1.57, y, cz - 0.08); yield; G.scales(c1 - 1.12, y, cz - 0.04, 0.0); G.till(c1 - 0.46, y, cz - 0.03, Math.PI); G.bell(c1 - 0.14, y, cz + 0.14);
    yield;
    // behind it: a chest of small drawers, and over it the shelves
    { const s0 = X0 + 0.04, s1 = 0.36, sm = (s0 + s1) / 2, sw = s1 - s0, had = G.out; G.out = [0, 1]; G.drawers(sm, Z0 + 0.15, sw, 0.82, 0.3, 4, 8, C.oak, 0.04); box(sm, 0.02, Z0 + 0.14, sw - 0.04, 0.04, 0.27, C.dark); yield; G.top(sm, 0.9, Z0 + 0.165, sw + 0.02, 0.33, C.wood, 0.04, 0.24); G.out = had; block(sm, Z0 + 0.15, sw / 2, 0.17, 0.9);
      const row = [
        (x, v, z, i) => { const h = rnd(i, 1, 5); h < 0.55 ? G.tin(x, v, z, 0.062 + 0.012 * (i % 3), 0.15 + 0.05 * (i % 2), pick(PAINTS, i * 2 + 1)) : h < 0.8 ? G.jar(x, v, z, 0.06, 0.2, pick([C.clay, C.blue, C.cream], i)) : G.pack(x, v, z, 0.16, 0.07, 0.12, pick([C.red, C.green, C.blue], i), 3); },
        (x, v, z, i) => { const h = rnd(i, 2, 5); h < 0.34 ? G.coil(x, v, z, 0.098, 3 + (i % 2), i % 3 ? C.rope : C.linen) : h < 0.6 ? G.twine(x, v, z, 0.052 + 0.012 * (i % 2), pick([C.rope, C.tar, C.linen, C.red], i)) : h < 0.84 ? G.bottle(x, v, z, pick([lin('#c98f35'), C.glass, lin('#c98f35'), C.blue], i), 0.95) : G.pulley(x, v, z, 1.25); },
        (x, v, z, i) => { const h = rnd(i, 3, 5); h < 0.4 ? G.lantern(x, v, z, 0.88, pick([C.brass, C.red, C.copper, C.green], i)) : h < 0.7 ? G.float(x, v + 0.098, z, 0.098, pick([C.red, C.glass, C.yellow, C.glass, C.blue], i)) : h < 0.86 ? G.pack(x, v, z, 0.2, 0.11, 0.15, pick([C.dark, C.oak, C.green], i), 2) : G.jar(x, v, z, 0.082, 0.26, pick([C.cream, C.clay], i)); }];
      yield* G.shelving(at.b, -s1 + 0.02, -s0 - 0.02, [1.2, 1.55, 1.92], 0.26, (x, v, z, i, j) => row[j](x, v, z, i), { bay: 0.78, foot: 0.905, back: mul(C.oak, 0.85) }); }
    yield;
    // under the back window a reel of rope on its axle, coils on the sill board, more line on pegs beside it
    { const x = 1.42, z = Z0 + 0.42; for (const s of [-1, 1]) for (const q of [-1, 1]) as(K.wood, () => G.tube([[x + s * 0.32, 0, z + q * 0.2], [x + s * 0.32, 0.45, z]], 0.02, 6, C.oak)); yield; G.reel(x, 0.44, z, 0.27, 0.5, C.rope); block(x, z, 0.36, 0.26, 0.75); }
    G.crate(X1 - 0.36, 0, Z0 + 0.36, 0.56, 0.4, 0.5, C.board, true); yield; block(X1 - 0.36, Z0 + 0.36, 0.3, 0.27, 0.6); for (let i = 0; i < 4; i++) G.float(X1 - 0.5 + 0.27 * (i % 2), 0.286, Z0 + 0.24 + 0.24 * (i >> 1), 0.105, [C.glass, C.red, C.yellow, C.glass][i]);
    yield;
    pegs(G, at.b, -X1 + 0.1, -1.86, 1.72, 3, (p, i) => G.hank(p[0], p[1], p[2], 0.44, [C.rope, C.tar, C.linen][i]));
    yield;
    // the left-hand front: a cask of floats, coils of heavy rope, line and blocks on pegs over them
    G.barrel(X0 + 0.4, Z1 - 0.42, 1, C.oak); for (let i = 0; i < 5; i++) { const a = i * 1.2566 + 0.3; G.float(X0 + 0.4 + 0.118 * Math.cos(a), 0.845, Z1 - 0.42 + 0.118 * Math.sin(a), 0.066, [C.red, C.yellow, C.white, C.blue, C.green][i]); yield; }
    yield;
    G.coil(X0 + 0.38, 0, Z1 - 1.16, 0.3, 6); round(X0 + 0.38, Z1 - 1.16, 0.3); G.coil(X0 + 0.37, 0.302, Z1 - 1.17, 0.21, 4, C.linen); yield; G.coil(X0 + 0.24, 0, Z1 - 1.68, 0.17, 5, C.tar); round(X0 + 0.24, Z1 - 1.68, 0.17);
    pegs(G, at.l, 0.62, Z1 - 0.12, 1.78, 5, (p, i) => { if (i % 2 === 0) G.hank(p[0], p[1], p[2], 0.5, [C.rope, C.white, C.tar][i >> 1]); else { G.as(K.rope, () => G.tube([[p[0] + 0.05, p[1] + 0.01, p[2]], [p[0] + 0.05, p[1] - 0.05, p[2]]], 0.005, 5, C.tar)); G.pulley(p[0] + 0.05, p[1] - 0.222, p[2], 1.1, true); } }); yield;
    G.out = [1, 0]; G.chart(X0 + 0.004, 1.62, -0.94, 0.72, 0.52, 2); G.out = [0, -1]; G.chart(-1.08, 1.64, Z1 - 0.004, 0.84, 0.6, 7); G.out = [0, 1];
    yield;
    // the right-hand front: crates with a coil on them, oars and boathooks, a ring buoy, oilskins and sea boots
    yield;
    { const x = X1 - 0.38, z = Z1 - 0.38; G.crate(x, 0, z, 0.66, 0.42, 0.56, C.board); G.crate(x + 0.02, 0.42, z + 0.01, 0.56, 0.34, 0.48, C.blue); G.coil(x + 0.02, 0.76, z, 0.17, 4); yield; block(x, z, 0.36, 0.32, 0.9); }
    for (let i = 0; i < 4; i++) { const z = Z1 - 0.79 - i * 0.125; G.oar([X1 - 0.3 - 0.02 * (i % 2), 0, z], [X1 - 0.055, 2.26, z - 0.02], [C.white, C.blue, C.white, C.red][i]); yield; } yield; block(X1 - 0.2, Z1 - 1.0, 0.14, 0.28, 1.5);
    yield;
    G.out = [-1, 0]; for (const [i, z] of [-1.72, -1.24, -0.76].entries()) { G.oilskin(X1 - 0.038, 1.78, z, [C.yellow, C.yellow, lin('#5a6a5a')][i], i < 2); }
    yield;
    { const x = X1 - 0.2, z = -1.1; as(K.wood, () => { box(x, 0.3, z, 0.34, 0.04, 1.06, C.wood); for (const q of [-1, 1]) box(x, 0.14, z + q * 0.44, 0.3, 0.28, 0.045, C.dark); }); yield; for (const [i, c] of [C.dark, C.green, C.dark].entries()) G.boots(x, 0.32, z - 0.35 + i * 0.35, -Math.PI / 2, c); yield; block(x, z, 0.18, 0.54, 0.7); }
    { const x = X1 - 0.22, z = 0.12; as(K.wood, () => { G.top(x, 0.6, z, 0.4, 0.72, C.wood, 0.04); for (const a of [-1, 1]) for (const q of [-1, 1]) box(x + a * 0.15, 0.28, z + q * 0.3, 0.045, 0.56, 0.045, C.oak); box(x, 0.16, z, 0.34, 0.03, 0.62, C.oak); }); yield; G.bucket(x, 0.175, z - 0.14, 0.95); G.bucket(x, 0.175, z + 0.16, 0.95, C.blue); yield; G.lantern(x + 0.02, 0.6, z - 0.2, 1, C.copper); G.basket(x, 0.6, z + 0.12, 0.13, 0.14); block(x, z, 0.21, 0.37, 0.7); }
    yield;
    G.buoy(X1 - 0.004, 1.52, 0.75, 0.2); G.out = [0, 1];
    { const x = 1.02, z = Z1 - 0.3; G.barrel(x, z, 0.66, C.oak); for (let i = 0; i < 6; i++) { const a = i * 1.047 + 0.4; G.rod([x + Math.cos(a) * 0.085, 0.51, z + Math.sin(a) * 0.085], [x + Math.cos(a) * 0.2, 2.02 + 0.06 * (i % 3), z + Math.sin(a) * 0.15], [C.wood, C.yellow, C.dark][i % 3]); yield; } }   // rods in a cask by the door
    yield;
    // over it all: blocks, a lantern and a net on the beams
    for (const [i, x] of bx.entries()) { if (i === 1) continue; const z = [0.75, 0, 0.45, 0.7][i], b = 1.98; hook(G, R, x, z, i % 2 ? b + 0.15 : b + 0.33); if (i % 2) G.pulley(x, b - 0.02, z, 1.2, true); else G.lantern(x, b, z, 0.95, [C.brass, 0, C.red][i], 0, true); yield; }
    G.netting([X0 + 0.1, 2.36, -0.2], [bx[1] - 0.12, 2.3, -0.42], 0.24, 0.12, C.tar, 10, 3);
    yield;
    G.rug(0, Z1 - 0.6, 0.62, 0.38, [C.rope, mul(C.rope, 0.8)]); G.lamp(bx[1], 0.35, 0.44);
    for (const s of [-1, 1]) { const a = 2.1 * s; if (s < 0) { G.lantern(a - 0.2, 0.891, Z1 - 0.07, 0.8, C.brass, 0); G.float(a + 0.16, 0.962, Z1 - 0.075, 0.07, C.glass); } yield; }
    R.counter = [cm + 0.3, cz + 0.62];
  },
  // The Gull and Anchor: the bar in the back corner with its casks, a fire on the gable, tables, a settle, and what the sea has given
  *inn(G, R) {
    const { X0, X1, Z0, Z1, at } = R, { box, lathe, as, block, P, tube } = G, bz = Z0 + 1.45, b0 = X0 + 0.02, b1 = -0.35, bm = (b0 + b1) / 2, bw = b1 - b0, y = 1.1, bx = beamsX(R);
    counter(G, b0, b1, bz, y, 0.5, C.oak, { wood: true, rail: true, top: mul(C.dark, 1.2) }); block(bm, bz, bw / 2 + 0.03, 0.33, 1.1); yield;
    // on the bar: mugs, a stand with a cask of its own, the pump handles, the bell
    for (const [i, u] of [0.62, 0.95, 2.1].entries()) G.mug(b0 + u, y, bz + 0.14 - 0.12 * (i % 2), [C.clay, C.white, C.stoneL][i]); yield; { const x = b1 - 0.75; as(K.wood, () => box(x + 0.17, y + 0.03, bz - 0.09, 0.62, 0.06, 0.16, C.dark)); for (let i = 0; i < 3; i++) as(K.gloss, () => { lathe(x + i * 0.17, y + 0.06, bz - 0.09, [[0.032, 0], [0.03, 0.02], [0.014, 0.035], [0.013, 0.1]], 12, C.brass); lathe(x + i * 0.17, y + 0.16, bz - 0.09, [[0.014, 0], [0.024, 0.06], [0.021, 0.2], [0.012, 0.225], [0.016, 0.24], [0, 0.256]], 12, i === 1 ? C.red : C.white); }); }
    G.item('stand', () => as(K.wood, () => { for (const s of [-1, 1]) box(b0 + 1.5 + s * 0.13, y + 0.04, bz - 0.06, 0.05, 0.08, 0.26, C.dark); })); yield; { const x = b0 + 1.5, z = bz - 0.06; P.push(x, R.fl + y + 0.19, z, Math.PI / 2, Math.PI / 2, 0); const s = 0.42, W = [[0.235, 0], [0.283, 0.16], [0.31, 0.4], [0.283, 0.64], [0.235, 0.8]].map(([r, v]) => [r * s, v * s]); G.item('keg', () => { as(K.planks, () => { P.lathe(0, -0.4 * s, 0, [[0, 0.02], [0.21 * s, 0.02], [0.212 * s, 0], ...W, [0.21 * s, 0.8 * s], [0.21 * s, 0.77 * s], [0, 0.77 * s]], 18, C.wood, { stave: true }); }, 6); as(K.gloss, () => { for (const v of [0.1, 0.62]) P.lathe(0, (v - 0.4) * s, 0, [[0.29 * s, 0], [0.292 * s, 0.06 * s]], 18, C.brass); }); }, true); yield; P.pop(); }
    yield;
    G.plate(b0 + 2.55, y, bz + 0.06); G.bell(b1 - 0.14, y, bz + 0.12); G.candle(b0 + 0.24, y, bz - 0.04);
    yield;
    // behind it: casks on their stillage, a dresser of cups and jars, bottles over both
    for (const x of [b0 + 0.55, b0 + 1.35]) { for (const s of [-0.22, 0.22]) { box(x, 0.2, Z0 + 0.4 + s, 0.66, 0.4, 0.09, C.dark); for (const q of [-1, 1]) as(K.wood, () => box(x + q * 0.25, 0.46, Z0 + 0.4 + s, 0.13, 0.14, 0.09, C.oak, { rz: q * 0.5 })); yield; } G.item('cask', () => G.barrel(x, Z0 + 0.42, 0.95, C.oak, true), true); yield; } yield; block(b0 + 0.95, Z0 + 0.36, 0.78, 0.36, 1.0);
    yield;
    { const x0 = -2.42, x1 = -0.5, xm = (x0 + x1) / 2, w = x1 - x0; G.out = [0, 1]; G.drawers(xm, Z0 + 0.14, w, 0.86, 0.28, 3, 4, C.oak, 0.04); box(xm, 0.02, Z0 + 0.13, w - 0.04, 0.04, 0.25, C.dark); yield; G.top(xm, 0.94, Z0 + 0.155, w + 0.03, 0.31, C.wood, 0.04, 0.24); block(xm, Z0 + 0.14, w / 2, 0.15, 0.95); }
    const inks = [C.glass, lin('#7a4a22'), C.blue, lin('#8a9a4a'), lin('#a8482f')], drink = (x, v, z, i, j) => { const h = rnd(i, j, 9); h < 0.14 ? G.mug(x, v, z, pick([C.white, C.clay], i)) : h < 0.2 ? G.jar(x, v, z, 0.06, 0.2, C.blue) : G.bottle(x, v, z, pick(inks, i * 3 + j), 0.88 + 0.16 * rnd(i, j, 2)); };
    yield* G.shelving(at.b, 0.52, 2.4, [1.27, 1.63, 1.99], 0.22, (x, v, z, i, j) => (j === 0 && i % 2 ? G.mug(x, v, z, pick([C.white, C.blue, C.clay, C.stoneL], i >> 1)) : drink(x, v, z, i, j)), { bay: 0.94, foot: 0.945, head: 0.36, back: mul(C.dark, 1.1) }); yield; yield* G.shelving(at.b, 2.48, -b0 - 0.05, [1.28, 1.65, 2.0], 0.22, drink, { bay: 0.84 });
    yield;
    // the fire on the right-hand gable, a settle by it, the rug before it
    yield* G.hearthSteps(X1, 0, -1, 0.74); yield; { const m = 1.565, x = X1 - 0.49; G.out = [-1, 0]; G.jar(x, m, -0.76, 0.062, 0.22, C.blue); G.kettle(X1 - 0.525, m, -0.52, 0.8); G.clock(X1 - 0.394, 1.94, 0); G.candle(x, m, -0.26); yield; G.tin(x, m, 0.24, 0.05, 0.13, C.red); G.jar(x, m, 0.42, 0.055, 0.2, C.clay); G.plate(x, m, 0.7); G.out = [0, 1]; } G.basket(X1 - 0.3, 0, 1.12, 0.21, 0.26); yield; for (let i = 0; i < 3; i++) G.item('log', () => as(K.wood, () => tube([[X1 - 0.44, 0.19 + 0.05 * (i % 2), 1.05 + i * 0.07], [X1 - 0.16, 0.2 + 0.05 * (i % 2), 1.06 + i * 0.07]], 0.042, 8, C.dark, { caps: C.board })), true); yield; G.round(X1 - 0.3, 1.12, 0.2);
    yield;
    G.rug(X1 - 1.75, 0, 0.75, 0.95, [C.red, C.linen, C.blue]);
    { const x = X1 - 1.4, z = -1.28; as(K.wood, () => { box(x, 0.4, z, 1.36, 0.05, 0.46, C.wood); box(x, 0.2, z + 0.19, 1.34, 0.34, 0.03, C.oak); for (const s of [-1, 1]) { box(x + s * 0.7, 0.34, z, 0.05, 0.68, 0.5, C.oak); box(x + s * 0.7, 0.9, z - 0.2, 0.05, 0.5, 0.12, C.oak); G.beam([x + s * 0.7, 0.68, z - 0.25], [x + s * 0.7, 0.66, z + 0.27], 0.06, C.wood, 0.05); } box(x, 1.32, z - 0.235, 1.48, 0.06, 0.1, C.dark); }); yield; as(K.planks, () => { P.quad([x - 0.68, R.fl + 0.42, z - 0.2], [x + 0.68, R.fl + 0.42, z - 0.2], [x + 0.68, R.fl + 1.3, z - 0.23], [x - 0.68, R.fl + 1.3, z - 0.23], C.oak, { uv: [[0, 0], [0, 1.36], [0.88, 1.36], [0.88, 0]], cell: 0.34 }); P.quad([x + 0.68, R.fl, z - 0.26], [x - 0.68, R.fl, z - 0.26], [x - 0.68, R.fl + 1.3, z - 0.26], [x + 0.68, R.fl + 1.3, z - 0.26], C.oak, { uv: [[0, 0], [0, 1.36], [1.3, 1.36], [1.3, 0]], cell: 0.4 }); }, 6); yield; as(K.cloth, () => { P.blob(x, R.fl + 0.425, z + 0.02, 1.3, 0.09, 0.42, C.red, 7, 20, 4); P.push(x - 0.5, R.fl + 0.5, z - 0.12, 0.25, -0.25, 0); P.blob(0, 0, 0, 0.36, 0.34, 0.13, C.blue, 3.4, 16, 6); P.pop(); }); yield; block(x, z - 0.05, 0.7, 0.26, 1.2); }
    yield;
    // tables, laid
    for (const [x, z, k] of [[X0 + 1.25, Z1 - 1.35, 0], [X1 - 1.35, Z1 - 0.95, 1]]) { const t = 0.77; G.table(x, z, 1.5, 0.74, 0.74); G.bench(x, z + 0.64, 1.3); if (k) { G.stool(x - 0.4, z - 0.66); G.stool(x + 0.35, z - 0.64); } else G.bench(x, z - 0.64, 1.3); yield; G.mug(x - 0.5, t, z + 0.18); G.mug(x + 0.46, t, z - 0.16, C.white); G.plate(x + 0.2, t, z + 0.19); G.loaf(x + 0.2, t + 0.008, z + 0.19, 0.62); yield; G.plate(x - 0.3, t, z - 0.17); yield; G.cheese(x - 0.3, t + 0.008, z - 0.17, 0.07); G.candle(x - 0.05, t, z - 0.02); if (k) G.jar(x + 0.12, t, z - 0.2, 0.05, 0.16, C.clay); yield; }
    yield;
    { const x = X1 - 1.0, z = Z0 + 0.8, t = 0.75; as(K.wood, () => { lathe(x, 0, z, [[0.24, 0], [0.22, 0.035], [0.06, 0.08], [0.045, 0.2], [0.06, 0.36], [0.045, 0.5], [0.08, 0.68]], 18, C.dark); lathe(x, 0.69, z, [[0.4, 0], [0.43, 0.02], [0.43, 0.05], [0.41, 0.06], [0, 0.06]], 28, C.wood, { kind: K.planks }); }); yield; G.round(x, z, 0.42); G.stool(x - 0.7, z + 0.05); yield; G.item('board', () => { box(x - 0.04, t + 0.012, z, 0.36, 0.024, 0.36, C.dark); for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) if ((i + j) % 2) P.quad([x - 0.2 + i * 0.04, R.fl + t + 0.0248, z - 0.12 + j * 0.04], [x - 0.16 + i * 0.04, R.fl + t + 0.0248, z - 0.12 + j * 0.04], [x - 0.16 + i * 0.04, R.fl + t + 0.0248, z - 0.16 + j * 0.04], [x - 0.2 + i * 0.04, R.fl + t + 0.0248, z - 0.16 + j * 0.04], C.cream); for (let i = 0; i < 9; i++) as(K.gloss, () => lathe(x - 0.18 + 0.04 * ((i * 3) % 8), t + 0.0248, z - 0.14 + 0.04 * ((i * 5) % 7), [[0.0155, 0], [0.0155, 0.011], [0, 0.0115]], 10, i % 2 ? C.soot : C.red, { exact: true })); }); yield; G.mug(x + 0.3, t, z + 0.08); }   // a game left on the round table
    yield;
    { const x = -1.15, z = 0.75, t = 0.885; G.barrel(x, z, 1.06); lathe(x, 0.84, z, [[0.4, 0], [0.42, 0.01], [0.42, 0.036], [0.405, 0.045], [0, 0.045]], 28, C.wood, { kind: K.planks }); yield; G.stool(x - 0.66, z + 0.2); G.stool(x + 0.5, z + 0.52); G.mug(x - 0.18, t, z + 0.1); G.mug(x + 0.12, t, z - 0.16, C.white); yield; G.plate(x + 0.16, t, z + 0.14); G.fruit(x + 0.13, t + 0.008, z + 0.14, 0.035, C.red); yield; G.fruit(x + 0.2, t + 0.008, z + 0.13, 0.035, C.green); }   // a cask to stand at
    yield;
    // on the walls: a ship's wheel, a fish on its board, a chart, two pictures, coats by the door; a net with its floats under the beams
    { const m = at.l(-0.3, R.fl + 1.62, 0.07); G.item('wheel', () => { P.push(m[0], m[1], m[2], Math.PI / 2, 0, 0); as(K.wood, () => { for (let i = 0; i < 8; i++) { const a = i * 0.7854, c = Math.cos(a), s = Math.sin(a); P.tube([[c * 0.07, s * 0.07, 0], [c * 0.2, s * 0.2, 0], [c * 0.34, s * 0.34, 0]], (t) => 0.013 + 0.007 * Math.sin(t * 3.1), 6, C.wood); P.tube([[c * 0.42, s * 0.42, 0], [c * 0.47, s * 0.47, 0], [c * 0.54, s * 0.54, 0]], (t) => 0.012 + 0.011 * Math.sin(t * 2.6), 6, C.wood, { caps: true }); } P.push(0, 0, 0, 0, Math.PI / 2, 0); P.lathe(0, -0.026, 0, [[0.34, 0], [0.42, 0], [0.42, 0.052], [0.34, 0.052], [0.34, 0]], 28, C.oak); P.pop(); }); P.push(0, 0, 0, 0, Math.PI / 2, 0); as(K.gloss, () => { P.lathe(0, -0.03, 0, [[0.39, 0.0585], [0.374, 0.0585]], 28, C.brass); P.lathe(0, -0.04, 0, [[0.085, 0], [0.085, 0.07], [0.06, 0.085], [0.03, 0.09], [0, 0.1]], 20, C.brass); }); P.pop(); P.pop(); }, true); }
    yield;
    { const q = at.f(-1.9, R.fl + 1.75, 0.02), c = lin('#6f93a6'); G.item('trophy', () => { as(K.wood, () => box(q[0], 1.75, q[2], 1.1, 0.36, 0.036, C.oak)); P.push(q[0], q[1], q[2] - 0.055, Math.PI); const sec = [[-0.46, 0.012, 0], [-0.4, 0.045, -0.005], [-0.28, 0.085, 0], [-0.1, 0.112, 0], [0.1, 0.1, 0], [0.26, 0.06, 0], [0.36, 0.028, 0], [0.4, 0.026, 0]], r = sec.map(([x, h]) => { const e = []; for (let j = 0; j < 14; j++) { const a = j / 14 * 6.2832; e.push([x, Math.sin(a) * h, Math.cos(a) * h * 0.42]); } return e; }); as(K.gloss, () => { P.loft(r, (i, j) => (j < 7 ? (j > 1 && j < 5 ? mul(c, 0.62) : c) : mixc(c, C.white, 0.75)), { flip: true }); P.ball(-0.395, 0.018, 0.022, 0.011, C.soot); }); const fin = (a, b, d) => { P.tri(a, b, d, mul(c, 0.7)); }; fin([0.39, 0, 0], [0.52, 0.12, 0], [0.45, 0.0, 0]); fin([0.39, 0, 0], [0.52, -0.12, 0], [0.45, 0.0, 0]); fin([-0.16, 0.105, 0], [0.12, 0.09, 0], [-0.1, 0.17, 0]); fin([0.0, -0.1, 0], [0.16, -0.08, 0], [0.12, -0.15, 0]); fin([-0.22, -0.02, 0.04], [-0.08, -0.06, 0.05], [-0.2, -0.08, 0.055]); P.pop(); }, true); }
    yield;
    G.out = [0, -1]; G.chart(1.86, 1.66, Z1 - 0.004, 0.86, 0.6, 4); G.out = [1, 0]; const ship = (q, poly) => { q(0, 1, 0, 1, lin('#a9cfd6')); q(0, 1, 0, 0.32, C.blue); poly([[0.24, 0.3], [0.78, 0.3], [0.7, 0.2], [0.32, 0.2]], C.dark); poly([[0.3, 0.36], [0.5, 0.36], [0.5, 0.86]], C.white); poly([[0.53, 0.36], [0.74, 0.36], [0.53, 0.78]], C.cream); for (let i = 0; i < 4; i++) q(0.08 + i * 0.22, 0.2 + i * 0.22, 0.12 - 0.03 * (i % 2), 0.135 - 0.03 * (i % 2), C.white); }; G.frame(X0 + 0.004, 1.68, 0.72, 0.46, 0.34, C.white, ship); G.frame(X0 + 0.004, 1.62, 2.42, 0.36, 0.44, C.cream, (q, poly) => { q(0.1, 0.9, 0.1, 0.9, lin('#d9cfa8')); poly([[0.3, 0.2], [0.7, 0.2], [0.64, 0.5], [0.36, 0.5]], C.blue); poly([[0.5, 0.8], [0.62, 0.7], [0.58, 0.5], [0.42, 0.5], [0.38, 0.7]], C.clay); }); yield; G.out = [0, 1];
    yield;
    pegs(G, at.f, 0.62, 1.26, 1.72, 2, (p, i) => { if (i) G.oilskin(p[0], 1.72, Z1 - 0.032, C.yellow, true, 0.92); else G.lantern(p[0], 1.38, Z1 - 0.1, 0.9, C.copper, 0, true); });
    yield;
    { const n = 8, X = (i) => bx[2] - 0.7 + i * 0.44, V = (i) => R.h - R.fl - 0.3 - 0.13 * Math.sin(Math.PI * i / n); G.netting([X(0), V(0) + 0.06, 0.18], [X(n), V(n) + 0.06, 0.3], 0.3, 0.16, C.tar, 16, 3); for (let i = 1; i < n; i += 2) { const h = V(i) - 0.12; as(K.rope, () => tube([[X(i), V(i) + 0.05, 0.34], [X(i), h + 0.1, 0.34]], 0.004, 4, C.rope)); G.item('float', () => G.float(X(i), h, 0.34, 0.09, [C.glass, C.red, C.glass, C.yellow][i >> 1]), true); yield; } }
    G.curtain(at.f, 3.175, 4.025, 0.95, 2.05, C.red);
    yield;
    G.lamp(bx[1], 1.0); G.lamp(bx[4], 1.15); G.lamp(bx[1], bz + 0.1, 0.36); R.counter = [bm + 0.8, bz + 0.72];
  },
  // A home: the hearth and kettle, a bed under the back window, a table laid for two, a dresser of plates
  home(G, R) { return house(G, R, 0); },
  // The other home: a net mender's, with nets on the wall, a cradle and a workbench
  netloft(G, R) { return house(G, R, 1); },
};
function* house(G, R, k) {
  const { X0, X1, Z0, Z1, at } = R, { box, lathe, as, block, P, tube } = G, quilt = k ? C.blue : C.red, bx = beamsX(R);
  const hz = Z0 + 0.86; yield* G.hearthSteps(X0, hz, 1, 0.5); yield; { const m = 1.565, x = X0 + 0.49; G.out = [1, 0]; G.jar(x, m, hz - 0.5, 0.055, 0.17, C.blue); G.clock(X0 + 0.394, 1.93, hz); G.candle(x, m, hz - 0.28); G.tin(x, m, hz + 0.3, 0.045, 0.11, k ? C.green : C.red); yield; G.jar(x, m, hz + 0.5, 0.05, 0.15, C.clay); G.out = [0, 1]; } G.kettle(X0 + 0.62, 0.06, hz + 0.3, 0.9);
  yield;
  { const x = X1 - 1.04, z = Z0 + 0.54; G.bed(x, z, 2.04, 0.98, 1, k); }
  yield;
  { const x = X1 - 2.36, z = Z0 + 0.38; G.out = [0, 1]; as(K.planks, () => box(x, 0.2, z, 0.5, 0.4, 0.62, C.dark, { skip: '+y' }), 6); as(K.wood, () => box(x, 0.43, z, 0.54, 0.06, 0.66, C.wood)); yield; as(K.metal, () => { for (const s of [-1, 1]) box(x + s * 0.18, 0.21, z + 0.315, 0.035, 0.42, 0.012, C.iron); }); yield; G.knob(x, 0.32, z + 0.31, 0, 1, 0.022); G.candle(x - 0.1, 0.46, z + 0.04); yield; G.book(x + 0.12, 0.46, z - 0.05, 0.05, C.green, 1); block(x, z, 0.27, 0.34, 0.6); }
  yield;
  { const [x, z] = R.tableAt || [X1 - 0.95, Z1 - 0.72], t = 0.77; G.table(x, z, 1.15, 0.74, 0.74); if (R.tableAt) G.chair(x + 0.05, z + 0.66, Math.PI); else G.chair(x - 0.85, z, Math.PI / 2); yield; G.chair(x + 0.1, z - 0.66, 0); G.bowl(x + 0.14, t, z + 0.16, 0.15, C.white); for (let i = 0; i < 4; i++) G.fruit(x + 0.14 + 0.061 * Math.cos(i * 1.57 + 0.4), t + 0.034, z + 0.16 + 0.061 * Math.sin(i * 1.57 + 0.4), 0.042, [C.red, C.yellow, C.green, C.red][i]); yield; G.plate(x - 0.36, t, z - 0.02); G.loaf(x - 0.36, t + 0.008, z - 0.02, 0.6); G.plate(x + 0.12, t, z - 0.22); G.mug(x - 0.38, t, z + 0.23, C.blue); yield; G.mug(x + 0.42, t, z - 0.12, C.clay); G.candle(x - 0.14, t, z + 0.02); }
  yield;
  // the left front corner
  if (!k) { const x = X0 + 0.24, z = Z1 - 0.62; G.out = [1, 0]; as(K.paint, () => { box(x, 0.45, z, 0.42, 0.78, 0.98, C.green, { skip: '+y' }); for (const s of [-1, 1]) { box(x + 0.216, 0.36, z + s * 0.24, 0.018, 0.5, 0.42, mul(C.green, 1.22)); box(x + 0.216, 0.73, z + s * 0.24, 0.018, 0.16, 0.42, mul(C.green, 1.22)); G.knob(x + 0.225, 0.45, z + s * 0.07, 1, 0); G.knob(x + 0.225, 0.73, z + s * 0.24, 1, 0); } }); box(x - 0.02, 0.03, z, 0.36, 0.06, 0.92, C.dark); G.top(x, 0.885, z, 0.46, 1.04, C.wood, 0.045); block(x, z, 0.24, 0.52, 0.9);
    G.item('jug', () => as(K.gloss, () => { lathe(x, 0.885, z - 0.3, [[0.07, 0], [0.1, 0.05], [0.105, 0.12], [0.06, 0.2], [0.055, 0.23], [0.075, 0.27], [0.066, 0.27], [0, 0.2]], 18, C.blue, { cols: [C.blue, C.blue, C.white, C.blue, C.blue, C.white, C.blue] }); tube([[x + 0.06, 1.13, z - 0.26], [x + 0.13, 1.12, z - 0.22], [x + 0.13, 1.03, z - 0.22], [x + 0.08, 0.97, z - 0.25]], 0.012, 7, C.blue); })); G.plate(x + 0.04, 0.885, z - 0.04); G.cheese(x + 0.04, 0.893, z - 0.04, 0.075); for (let i = 0; i < 4; i++) G.book(x - 0.06, 0.885, z + 0.18 + i * 0.045, 0.19 + 0.03 * (i % 2), [C.red, C.blue, C.green, C.dark][i], 1); G.jar(x - 0.04, 0.885, z + 0.41, 0.05, 0.17, C.clay);
    yield* G.shelving(at.l, Z1 - 1.24, Z1 - 0.22, [1.35, 1.7], 0.17, (px, v, pz, i, j) => { if (j) { i % 3 === 2 ? G.jar(px, v, pz, 0.045, 0.15, C.cream) : G.mug(px, v, pz, [C.white, C.blue][i % 2]); return; } G.item('plate', () => { P.push(px - 0.03, R.fl + v + 0.118, pz, Math.PI / 2, Math.PI / 2 - 0.2, 0); as(K.gloss, () => P.lathe(0, 0, 0, [[0.05, -0.012], [0.112, 0.006], [0.115, 0.01], [0.07, -0.002], [0, -0.002]], 20, C.white, { cols: [C.white, C.white, i % 2 ? C.blue : mixc(C.white, C.blue, 0.4), C.white] })); P.pop(); }); }, { bay: 1.1, foot: 1.26, head: 0.3 }); }
  else { const x = X0 + 0.34, z = Z1 - 0.75, t = 0.83; G.table(x, z, 0.6, 1.25, 0.8, C.oak); for (let i = 0; i < 3; i++) G.float(x - 0.14, t + 0.088, z - 0.46 + i * 0.21, 0.088, [C.red, C.yellow, C.glass][i]); G.coil(x - 0.02, t, z + 0.4, 0.14, 4); G.twine(x + 0.12, t, z - 0.36, 0.045, C.tar); G.twine(x + 0.13, t, z - 0.22, 0.04); G.item('net needle', () => as(K.wood, () => { box(x + 0.13, t + 0.006, z + 0.06, 0.035, 0.012, 0.2, C.cream); box(x + 0.02, t + 0.01, z + 0.14, 0.1, 0.02, 0.02, C.board); })); G.stool(x + 0.62, z + 0.1);
  yield;
    G.netting([X0 + 0.05, 2.12, Z1 - 1.46], [X0 + 0.05, 2.14, Z1 - 0.08], 0.78, 0.1, C.tar, 14, 7); for (let i = 0; i < 4; i++) G.item('float', () => G.float(X0 + 0.1, 2.0 - 0.05 * Math.sin((i + 0.5) / 4 * Math.PI), Z1 - 1.28 + i * 0.34, 0.066, [C.red, C.glass, C.yellow, C.glass][i]), true); }
  yield;
  // coats on their pegs by the door, a picture, washing over the hearth, curtains, the rug and the lamp
  pegs(G, at.f, 0.68, 1.36, 1.74, 2, (p, i) => G.oilskin(p[0], 1.74, Z1 - 0.032, i ? (k ? C.green : C.blue) : C.yellow, !i, 0.92)); yield; G.boots(1.02, 0, Z1 - 0.2, Math.PI, C.dark);
  yield;
  G.out = [0, 1]; G.frame(-0.42, 1.68, Z0 + 0.004, 0.56, 0.4, C.white, (q, poly) => { q(0, 1, 0, 1, lin('#9cc6d0')); q(0, 1, 0, 0.34, C.blue); poly([[0.55, 0.34], [1, 0.34], [1, 0.5], [0.8, 0.56]], C.leaf); poly([[0.24, 0.32], [0.62, 0.32], [0.55, 0.22], [0.31, 0.22]], C.red); poly([[0.3, 0.38], [0.44, 0.38], [0.44, 0.84]], C.white); poly([[0.47, 0.38], [0.6, 0.38], [0.47, 0.74]], C.cream); for (let i = 0; i < 4; i++) q(0.06 + i * 0.24, 0.18 + i * 0.24, 0.13 - 0.04 * (i % 2), 0.15 - 0.04 * (i % 2), C.white); });
  yield;
  { const y = R.h - R.fl - 0.26, a = hz + 0.34, b = hz + 1.38, x = X0 + 1.0; G.item('washing', () => { as(K.rope, () => tube([[x, y + 0.02, a], [x, y - 0.015, (a + b) / 2], [x, y + 0.02, b]], 0.004, 5, C.rope)); for (const [i, w] of [0.26, 0.2, 0.3].entries()) { const z0 = a + 0.06 + i * 0.34, h = [0.3, 0.24, 0.27][i]; G.sheet((u, v) => [x + 0.008 + 0.022 * v * Math.sin(u * 9 + i * 2), y - 0.004 - h * v - 0.01 * Math.sin(u * 7) * v, z0 + w * u], 7, 4, [C.white, quilt, C.linen][i], w, h); } }, true); }
  yield;
  G.curtain(at.f, -(X1 - 0.235), -(X1 - 1.085), 0.95, 2.05, k ? C.green : C.linen); G.plant(-(X1 - 0.66), 0.891, Z1 - 0.075, 0.72); yield; G.plant(X1 - 0.5, 0.891, Z1 - 0.075, 0.66, lin('#4f7f58'));
  yield;
  G.rug((X0 + X1) / 2 - 0.35, 0.3, 0.95, 0.62, [quilt, C.linen, k ? C.green : C.blue]); G.lamp(bx[Math.floor((bx.length - 1) / 2)], 0.3, 0.4); yield;
  if (k) { const x = -0.66, y = Z0 + 0.36; as(K.wood, () => { box(x, 0.24, y, 0.74, 0.03, 0.34, C.wood); for (const s of [-1, 1]) { box(x, 0.36, y + s * 0.18, 0.78, 0.24, 0.024, C.oak); box(x + s * 0.39, s > 0 ? 0.44 : 0.38, y, 0.024, s > 0 ? 0.42 : 0.3, 0.38, C.oak); const r = []; for (let i = 0; i <= 8; i++) { const a = -0.75 + 1.5 * i / 8; r.push([x + s * 0.28, 0.022 + 0.42 * (1 - Math.cos(a)) * 0.35, y + Math.sin(a) * 0.4]); } tube(r, 0.02, 7, C.dark); box(x + s * 0.28, 0.14, y, 0.04, 0.2, 0.05, C.dark); } }); as(K.quilt, () => P.blob(x - 0.08, R.fl + 0.25, y, 0.56, 0.17, 0.33, [0.96, 0.94, 0.9], 6, 18, 5), 4); G.pillow(x + 0.27, 0.256, y, 0.17, 0.26, C.white, 0.09); block(x, y, 0.42, 0.24, 0.6); }
}

/** The owner's own house (home-look.js houseInside): the hearth on the gable, the bed in the back corner, a table under the front window, a dresser, a desk with
 *  the chart, and the keepsakes people gave (box.keep). bed: where one stands to go to sleep. */
FURNISH.homestead = function* (G, R) {
  const { X0, X1, Z0, Z1, at } = R, { box, lathe, as, block, P, tube } = G, B = R.box, hz = B.hearth, keep = B.keep, dr = R.door, cl = mixc(mul(B.col, 0.8), C.oak, 0.12), bx = beamsX(R), wins = (s) => R.ops.filter((q) => q.side === s), sill = (q) => q.v0 - R.fl + 0.001, quilt = cl[2] > cl[0] ? 0 : 1;
  // the hearth; over it the clock, or the two plates of birds
  yield* G.hearthSteps(X0, hz, 1, 0.5); yield; { const m = 1.565, x = X0 + 0.49, pl = keep.includes('p') || keep.includes('c'); G.out = [1, 0]; G.jar(x, m, hz - 0.62, 0.055, 0.17, C.blue); if (!pl) G.clock(X0 + 0.394, 1.93, hz); G.candle(x, m, hz - 0.34); G.tin(x, m, hz + 0.34, 0.045, 0.11, C.red); yield; G.jar(x, m, hz + 0.6, 0.05, 0.15, C.clay); G.kettle(X0 + 0.62, 0.06, hz + 0.3, 0.9);
    const hang = (z, y, w, k) => G.item('plate of a bird', () => { P.push(X0 + 0.4, R.fl + y, z, Math.PI / 2); B.plate(P, 0, 0, 0, w, k); P.pop(); }, true); if (keep.includes('p')) hang(hz - 0.29, 1.98, 0.42, 'p'); yield; if (keep.includes('c')) hang(hz + 0.29, 1.98, 0.42, 'c'); yield; G.out = [0, 1]; }
  yield;
  // the bed, its chest, a mat before it
  { const x = X1 - 1.04, z = Z0 + 0.54; G.bed(x, z, 2.04, 0.98, 1, quilt); R.bed = [x - 0.28, z + 0.95]; }
  yield;
  { const x = X1 - 2.36, z = Z0 + 0.38; as(K.planks, () => box(x, 0.2, z, 0.5, 0.4, 0.62, C.dark, { skip: '+y' }), 6); as(K.wood, () => box(x, 0.43, z, 0.54, 0.06, 0.66, C.wood)); yield; as(K.metal, () => { for (const s of [-1, 1]) box(x + s * 0.18, 0.21, z + 0.315, 0.035, 0.42, 0.012, C.iron); }); yield; G.knob(x, 0.32, z + 0.31, 0, 1, 0.022); G.folded(x, 0.46, z, 0.4, 0.3, 3, [C.white, cl, C.linen]); yield; block(x, z, 0.27, 0.34, 0.6); }
  yield;
  // the table under the front window, laid
  { const x = X1 - 0.74, z = Z1 - 0.56, t = 0.77; G.table(x, z, 1.1, 0.7, 0.74); G.chair(x - 0.8, z + 0.04, Math.PI / 2); G.bowl(x + 0.12, t, z + 0.14, 0.14, C.white); yield; for (let i = 0; i < 4; i++) G.fruit(x + 0.12 + 0.058 * Math.cos(i * 1.57 + 0.4), t + 0.033, z + 0.14 + 0.058 * Math.sin(i * 1.57 + 0.4), 0.04, [C.red, C.yellow, C.green, C.red][i]); yield; G.plate(x - 0.34, t, z - 0.06); yield; G.loaf(x - 0.34, t + 0.008, z - 0.06, 0.6); G.mug(x - 0.36, t, z + 0.19, C.blue); G.mug(x + 0.36, t, z - 0.16, C.clay); yield; G.candle(x - 0.1, t, z - 0.02); G.cheese(x + 0.12, t, z - 0.2, 0.07); }
  yield;
  // a dresser on the back wall between the windows, plates over it
  { const x1 = X1 - 2.72, x0 = Math.max(x1 - 1.02, X0 + 1.86), x = (x0 + x1) / 2, z = Z0 + 0.23, w = x1 - x0; G.out = [0, 1]; as(K.paint, () => { box(x, 0.45, z, w, 0.78, 0.42, cl, { skip: '+y' }); for (const s of [-1, 1]) { box(x + s * w / 4, 0.36, z + 0.216, w / 2 - 0.07, 0.5, 0.018, mul(cl, 1.22)); box(x + s * w / 4, 0.73, z + 0.216, w / 2 - 0.07, 0.16, 0.018, mul(cl, 1.22)); G.knob(x + s * 0.07, 0.45, z + 0.225, 0, 1); G.knob(x + s * w / 4, 0.73, z + 0.225, 0, 1); } }); yield; box(x, 0.03, z - 0.02, w - 0.06, 0.06, 0.36, C.dark); G.top(x, 0.885, z, w + 0.05, 0.46, C.wood, 0.045); block(x, z, w / 2, 0.25, 0.9); yield;
    G.item('jug', () => as(K.gloss, () => { const a = x - w / 2 + 0.14; lathe(a, 0.885, z, [[0.07, 0], [0.1, 0.05], [0.105, 0.12], [0.06, 0.2], [0.055, 0.23], [0.075, 0.27], [0.066, 0.27], [0, 0.2]], 18, C.blue, { cols: [C.blue, C.blue, C.white, C.blue, C.blue, C.white, C.blue] }); tube([[a, 1.13, z + 0.06], [a + 0.02, 1.12, z + 0.13], [a + 0.02, 1.03, z + 0.13], [a, 0.97, z + 0.085]], 0.012, 7, C.blue); })); yield; G.plate(x, 0.885, z + 0.05); G.cheese(x, 0.893, z + 0.05, 0.075); for (let i = 0; i < 3; i++) G.book(x + w / 2 - 0.2 + i * 0.045, 0.885, z - 0.04, 0.19 + 0.03 * (i % 2), [C.red, C.green, C.dark][i], 0);
    yield* G.shelving(at.b, -x1 + 0.03, -x0 - 0.03, [1.35, 1.7], 0.17, (px, v, pz, i, j) => { if (j) { i % 3 === 2 ? G.jar(px, v, pz, 0.045, 0.15, C.cream) : G.mug(px, v, pz, [C.white, C.blue][i % 2]); return; } G.item('plate', () => { P.push(px, R.fl + v + 0.118, pz - 0.03, 0, Math.PI / 2 - 0.2, 0); as(K.gloss, () => P.lathe(0, 0, 0, [[0.05, -0.012], [0.112, 0.006], [0.115, 0.01], [0.07, -0.002], [0, -0.002]], 20, C.white, { cols: [C.white, C.white, i % 2 ? C.blue : mixc(C.white, C.blue, 0.4), C.white] })); P.pop(); }); }, { bay: 1.1, foot: 1.26, head: 0.3 }); }
  yield;
  // the desk in the back corner: the chart unrolled, a lantern, ink and books; its stool
  { const x = X0 + 0.62, z = Z0 + 0.29, t = 0.77; G.out = [0, 1]; G.table(x, z, 1.1, 0.5, 0.74, C.oak); G.item('chart', () => { P.quad([x - 0.26, R.fl + t + 0.004, z + 0.2], [x + 0.3, R.fl + t + 0.004, z + 0.17], [x + 0.28, R.fl + t + 0.004, z - 0.2], [x - 0.28, R.fl + t + 0.004, z - 0.17], lin('#e6d9b2')); const q = (a, b, c, d, k) => P.quad([x + a, R.fl + t + 0.006, z + d], [x + b, R.fl + t + 0.006, z + d], [x + b, R.fl + t + 0.006, z + c], [x + a, R.fl + t + 0.006, z + c], k); q(-0.22, 0.24, -0.14, 0.14, lin('#bcd6d4')); q(-0.12, 0.02, -0.06, 0.05, C.leaf); q(0.09, 0.17, 0.0, 0.08, C.leaf); }); yield; G.roll([x - 0.18, t + 0.028, z - 0.215], [x + 0.26, t + 0.028, z - 0.215]); G.lantern(x + 0.42, t, z - 0.08, 0.9, C.brass, 0); yield; for (let i = 0; i < 3; i++) G.book(x - 0.4, t + i * 0.034, z - 0.02 + 0.01 * i, 0.034, [C.red, C.blue, C.green][i], 1); yield; G.stool(x + 0.12, z + 0.44); }
  yield;
  // the wall this side of the hearth: a bench with boots under it and coils on it; a net with floats over it, or the burgee and the needle
  { const z0 = hz + 0.98, z1 = Z1 - 0.12, z = (z0 + z1) / 2, x = X0 + 0.2, w = z1 - z0; as(K.wood, () => { box(x, 0.42, z, 0.36, 0.045, w, C.wood); for (const q of [-1, 1]) box(x, 0.2, z + q * (w / 2 - 0.05), 0.32, 0.4, 0.045, C.oak); }); yield; block(x, z, 0.19, w / 2, 0.6); G.boots(x + 0.02, 0, z - 0.12, Math.PI / 2, C.dark); G.basket(x, 0, z + 0.18, 0.13, 0.2); yield; G.coil(x, 0.443, z - w / 2 + 0.2, 0.13, 4); yield; if (w > 0.6) G.pillow(x - 0.01, 0.443, z + w / 2 - 0.2, 0.26, 0.3, cl, 0.12);
    yield;
    const k = Math.min(hz + 1.25, Z1 - 0.42); if (keep.includes('b')) G.item('burgee', () => { P.push(X0 + 0.004, 0, k, Math.PI / 2); as(K.wood, () => P.beam([-0.33, R.fl + 2.1, 0.03], [-0.33, R.fl + 1.42, 0.03], 0.03, C.dark)); as(K.cloth, () => { for (const [a, b, c] of [[0, 1, C.white], [0.34, 0.66, lin('#b5493c')]]) P.quad([-0.31, R.fl + 2.05 - 0.5 * b, 0.026 + a * 0.01], [0.36, R.fl + 1.87 - 0.14 * b, 0.026 + a * 0.01], [0.36, R.fl + 1.87 - 0.14 * a, 0.026 + a * 0.01], [-0.31, R.fl + 2.05 - 0.5 * a, 0.026 + a * 0.01], c); }); P.pop(); }, true);
    else { G.netting([X0 + 0.05, 2.12, k - 0.4], [X0 + 0.05, 2.14, k + 0.34], 0.7, 0.08, C.tar, 9, 7); for (let i = 0; i < 3; i++) G.item('float', () => G.float(X0 + 0.1, 2.0 - 0.04 * Math.sin((i + 0.5) / 3 * Math.PI), k - 0.27 + i * 0.25, 0.066, [C.red, C.glass, C.yellow][i]), true); } yield;
    if (keep.includes('n')) G.item('net needle', () => { P.push(X0 + 0.004, R.fl, k, Math.PI / 2); as(K.wood, () => { P.box(0, 1.24, 0.02, 0.44, 0.07, 0.02, lin('#d9b27a')); P.tri([0.22, 1.205, 0.031], [0.32, 1.24, 0.031], [0.22, 1.275, 0.031], lin('#d9b27a')); }); as(K.rope, () => P.box(0.02, 1.24, 0.034, 0.26, 0.075, 0.012, C.rope)); P.pop(); }, true); }
  yield;
  // the door's leaf stands open against the wall; coats on the other side of it
  { const w = dr.u1 - dr.u0, H = dr.v1 - R.fl; P.push(dr.u0 - 0.03, R.fl, Z1 - 0.05, Math.PI - 0.1); G.item('door', () => { as(K.paint, () => { for (let i = 0; i < 5; i++) P.box(w * (i + 0.5) / 5, H / 2 + 0.01, 0, w / 5 - 0.008, H - 0.06, 0.045, mul(cl, 0.9 + 0.2 * rnd(i, 5, 7))); for (const v of [0.22, 0.78]) P.box(w / 2, H * v, 0.036, w - 0.08, 0.13, 0.03, mul(cl, 0.85)); }); as(K.metal, () => { P.box(w - 0.1, H * 0.5, 0.034, 0.05, 0.16, 0.012, C.iron); P.lathe(w - 0.1, H * 0.5, 0.06, [[0, -0.02], [0.02, 0], [0, 0.02]], 10, C.brass); }); }, true); yield; P.pop(); }
  yield;
  { const e = wins('f').filter((q) => q.u0 > dr.u1).map((q) => q.u0)[0] ?? X1, a = dr.u1 + 0.14, b = Math.min(e - 0.22, a + 0.62); if (b - a > 0.3) pegs(G, at.f, a, b, 1.74, b - a > 0.55 ? 2 : 1, (p, i) => G.oilskin(p[0], 1.74, Z1 - 0.032, i ? C.blue : C.yellow, !i, 0.9)); }
  yield;
  // curtains, plants on the sills, the rug and the lamp, a picture; the light of every window
  for (const [i, q] of wins('f').entries()) G.curtain(at.f, q.u0, q.u1, q.v0, q.v1, i ? C.linen : C.red); for (const q of wins('b')) { const u = -(q.u0 + q.u1) / 2; if (sill(q) > 0.8) { G.plant(u - 0.16, sill(q), Z0 + 0.075, 0.6, C.leaf); G.jar(u + 0.2, sill(q), Z0 + 0.075, 0.045, 0.13, C.blue); } yield; } for (const q of wins('r')) { const z = -(q.u0 + q.u1) / 2; G.curtain(at.r, q.u0, q.u1, q.v0, q.v1, C.red); G.plant(X1 - 0.075, sill(q), z, 0.66, lin('#4f7f58')); yield; } yield;
  G.out = [0, 1]; { const b = wins('b').map((q) => -q.u0).filter((x) => x > 0), x = (Math.max(0, ...b) + 0.12 + X1) / 2; if (X1 - x > 0.3) G.frame(X1 - 0.3, 1.62, Z0 + 0.004, 0.34, 0.42, C.cream, (q, poly) => { q(0.08, 0.92, 0.07, 0.93, lin('#d9cfa8')); poly([[0.3, 0.16], [0.7, 0.16], [0.64, 0.5], [0.36, 0.5]], C.blue); poly([[0.5, 0.84], [0.64, 0.72], [0.58, 0.5], [0.42, 0.5], [0.36, 0.72]], C.clay); }); }
  yield;
  G.rug((X0 + X1) / 2 - 0.2, 0.12, 0.92, 0.56, [cl, C.linen, C.red]); G.lamp(bx[Math.floor((bx.length - 1) / 2)], 0.1, 0.36);
  yield;
  P.tag = 3; for (const q of R.ops) { const A = at[q.side], n = 2, o = -0.1; for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) { const a = q.u0 + (q.u1 - q.u0) * i / n, b = q.u0 + (q.u1 - q.u0) * (i + 1) / n, c = q.v0 + (q.v1 - q.v0) * j / 2, d = q.v0 + (q.v1 - q.v0) * (j + 1) / 2; P.quad(A(b, c, o), A(a, c, o), A(a, d, o), A(b, d, o), [1, 1, 1]); } yield; } P.tag = 0;
  as(K.wood, () => { for (const q of R.ops) { const A = at[q.side], um = (q.u0 + q.u1) / 2, vm = (q.v0 + q.v1) / 2, o = -0.085; P.beam(A(um, q.v0, o), A(um, q.v1, o), 0.028, C.white); P.beam(A(q.u0, vm, o), A(q.u1, vm, o), 0.028, C.white); } });
};

/** The room of one house: kind (a FURNISH key), f (the house on its plot), box (what buildHouse returned: the faces with their openings, the plot). */
export function buildRoom(kind, f, box) { const go = (g) => { for (;;) { const s = g.next(); if (s.done) return s.value; } }, r = go(roomSteps(kind, f, box)), q = go(meshSteps(kind, f, box)); r.geo = roomGeometry(q); r.tris = q.n / 3; r.baked = q; return r; }
/** The shell and the furniture, written into a RoomPoly. dry: only what the walker, the lamps and the camera need; nothing is drawn yet. */
function* lay(kind, f, box, dry) {
  if (LOOK[kind]) box = { ...box, ...LOOK[kind] };
  const w = f.w, d = f.d, X1 = w / 2 - T, Z1 = d / 2 - T, X0 = -X1, Z0 = -Z1, fl = FLOOR, h = box.h ?? Math.min(2.56, box.wallH - 0.12), faces = box.faces;
  const door = faces.f[4].find((q) => q.door && !q.planks), u0 = door.u0, u1 = door.u1;
  const at = { f: (u, v, o = 0) => [u, v, Z1 - o], b: (u, v, o = 0) => [-u, v, Z0 + o], r: (u, v, o = 0) => [X1 - o, v, -u], l: (u, v, o = 0) => [X0 + o, v, u] };
  const R = { X0, X1, Z0, Z1, W: w, D: d, fl, h, at, lamps: [], wins: [], counter: null, ops: box.ops || (box.hatch ? faces.f[4].filter((q) => q.half).map((q) => ({ u0: q.u0 + 0.02, u1: q.u1 - 0.02, ...box.hatch, half: true })) : undefined), top: h, door, box }, G = kitOf(R, dry), { P, as } = G, wood = box.trim || C.oak;
  // the floor: boards along the room, a stone at the door; the ceiling of boards between its beams
  as(K.planks, () => P.quad([X0, fl, Z1], [X1, fl, Z1], [X1, fl, Z0], [X0, fl, Z0], box.floor || mul(C.board, 0.92), { uv: [[X0, Z1], [X1, Z1], [X1, Z0], [X0, Z0]], cell: 0.42 }), 1);
  as(K.stone, () => P.quad([u0, fl, d / 2 - 0.02], [u1, fl, d / 2 - 0.02], [u1, fl, Z1], [u0, fl, Z1], C.stoneL)); P.boxes.push([X0, X1, -1, fl, Z0, Z1, 0]); yield;
  if (!box.open) { as(K.planks, () => P.quad([X0, h, Z0], [X1, h, Z0], [X1, h, Z1], [X0, h, Z1], mul(C.lime, 0.8), { uv: [[X0, Z0], [X1, Z0], [X1, Z1], [X0, Z1]], cell: 0.5 }), 6); for (const x of beamsX(R)) as(K.wood, () => P.box(x, h - 0.09, 0, 0.15, 0.18, Z1 - Z0, C.dark, { skip: '+y-z+z', cell: 0.5 })); } yield;
  // the walls, seen from the room: boards to the rail, plaster over it, the house's own windows left open to its panes
  const wall = (side, L, ops) => {
    const A = at[side], us = new Set([-L, L]), vs = new Set([fl, fl + 0.9, 1.5, 2.05, h]), lx = side === 'f' || side === 'b'; for (const q of ops) { us.add(q.u0); us.add(q.u1); vs.add(q.v0); vs.add(q.v1); }
    const U = [...us].filter((u) => u >= -L && u <= L).sort((a, b) => a - b), V = [...vs].filter((v) => v >= fl && v <= h).sort((a, b) => a - b), uu = []; for (let i = 0; i + 1 < U.length; i++) { const n = Math.max(1, Math.round((U[i + 1] - U[i]) / 0.55)); for (let k = 0; k < n; k++) uu.push(U[i] + (U[i + 1] - U[i]) * k / n); } uu.push(L);
    for (let i = 0; i + 1 < uu.length; i++) for (let j = 0; j + 1 < V.length; j++) { const a = uu[i], b = uu[i + 1], c = V[j], e = V[j + 1], um = (a + b) / 2, vm = (c + e) / 2, low = vm < fl + 0.9; if (e - c < 0.004 || ops.some((q) => um > q.u0 && um < q.u1 && vm > q.v0 && vm < q.v1)) continue; as(box.wallK || low ? box.wallK ?? K.planks : box.wall ? K.planks : K.plaster, () => P.quad(A(b, c), A(a, c), A(a, e), A(b, e), low ? box.dado || C.dado : box.wall || C.lime, { uv: low ? [[c, b], [c, a], [e, a], [e, b]] : [[b, c], [a, c], [a, e], [b, e]], cell: 0.6 }), box.wallS ?? (low ? 7 : box.wall ? 6 : 2)); }
    // the rail, the skirting and the plate under the ceiling, in lengths that miss the openings
    const put = (ua, ub, va, vb, o, c, sk) => { const m = A((ua + ub) / 2, 0, o / 2); as(K.wood, () => (lx ? P.box(m[0], (va + vb) / 2, m[2], ub - ua, vb - va, o, c, { cell: 0.6, skip: sk }) : P.box(m[0], (va + vb) / 2, m[2], o, vb - va, ub - ua, c, { cell: 0.6, skip: sk }))); };
    const bar = (v, hh, o, c) => { let a = -L; const cut = ops.filter((q) => v > q.v0 - 0.05 && v < q.v1 + 0.05).sort((p, q) => p.u0 - q.u0); for (const q of [...cut, { u0: L + 0.1, u1: L }]) { const e = Math.min(L, q.u0 - (q.u0 < L ? 0.08 : 0)); if (e - a > 0.05) put(a, e, v - hh / 2, v + hh / 2, o, c); a = q.u1 + 0.08; } };
    bar(fl + 0.9, 0.055, 0.045, wood); bar(fl + 0.07, 0.14, 0.026, wood); if (!box.open) bar(h - 0.05, 0.1, 0.05, wood);
    for (const q of ops) {
      const D = q === door, e = 0.085; put(q.u0 - e, q.u0, q.v0 - (D ? 0 : 0.0), q.v1 + 0.005, 0.034, wood); put(q.u1, q.u1 + e, q.v0 - (D ? 0 : 0.0), q.v1 + 0.005, 0.034, wood); put(q.u0 - e - 0.02, q.u1 + e + 0.02, q.v1, q.v1 + 0.1, 0.045, wood); if (!D) { put(q.u0 - 0.12, q.u1 + 0.12, q.v0 - 0.035, q.v0, 0.13, C.wood); put(q.u0 - 0.07, q.u1 + 0.07, q.v0 - 0.105, q.v0 - 0.035, 0.026, wood); }
      for (const [ua, ub, va, vb] of [[q.u0, q.u0, q.v0, q.v1], [q.u1, q.u1, q.v1, q.v0], [q.u0, q.u1, q.v1, q.v1], ...(D ? [] : [[q.u1, q.u0, q.v0, q.v0]])]) as(!D && va === vb && va === q.v0 ? K.wood : K.plaster, () => P.quad(A(ua, va), A(ub, vb), A(ub, vb, -T + 0.03), A(ua, va, -T + 0.03), !D && va === vb && va === q.v0 ? C.wood : mul(C.lime, 0.92)));   // the reveal, from the lining out to the panes
      if (!D) { const c = A((q.u0 + q.u1) / 2, (q.v0 + q.v1) / 2), n = [side === 'r' ? -1 : side === 'l' ? 1 : 0, side === 'f' ? -1 : side === 'b' ? 1 : 0]; R.wins.push([c[0], c[1], c[2], n[0], n[1], (q.u1 - q.u0) * (q.v1 - q.v0)]); }
      else R.wins.push([0.5 * (u0 + u1), 1.1, Z1, 0, -1, 1.3]);
    }
  }; yield;
  const low = (k) => [...faces[k][4].filter((q) => q.v0 < 2.2 && !q.planks), ...(k === 'f' && box.hatch ? R.ops : [])];   // (box.hatch: what stands open over a half door)
  yield 'room:walls'; for (const k of 'fbrl') { wall(k, k === 'f' || k === 'b' ? X1 : Z1, low(k)); yield 'room:walls'; }
  const work = (box.furnish || FURNISH[kind])(G, R); if (work && work.next) for (;;) { if (work.next().done) break; yield 'room:furniture'; }   // (box.furnish, box.open: a town with rooms of its own, regions/north/rooms.js)
  return { R, G, P, h };
}
/** What is drawn: laid out in full and lit. -> bakeSteps' arrays; items and boxes for tests/town/goods-node.mjs. */
export function* meshSteps(kind, f, box, over = () => false) {
  const { R, P, h } = yield* lay(kind, f, box, false); yield 'room:furniture'; const q = yield* bakeSteps(P, { ...R, h, open: box.open }, over); q.items = P.items; q.boxes = P.boxes; return q;
}
/** For the walker and the camera: where the floor, the walls, the furniture and the counter are, and its lamps. over() says when this frame has had enough. */
export function* roomSteps(kind, f, box, over = () => false) {
  const g = lay(kind, f, box, true); let s; while (!(s = g.next()).done) if (over()) yield s.value; const { R, G, h } = s.value, w = f.w, d = f.d, { X0, X1, Z0, Z1, fl, door } = R, u0 = door.u0, u1 = door.u1, dt = door.v1;
  // ── for the walker and the camera, all in the house's frame
  const pl = box.plot, zf = pl.cz + pl.hd, top = box.top - f.y, gd = (u0 + u1) / 2, walls = [], ww = (x0, x1, z0, z1, t = top) => { if (x1 - x0 > 0.02 && z1 - z0 > 0.02) walls.push({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, hw: (x1 - x0) / 2, hd: (z1 - z0) / 2, top: t }); };
  const OX = w / 2 + 0.25, OZ = d / 2 + 0.25; ww(-OX, OX, -OZ, Z0 - 0.02); ww(-OX, X0 - 0.02, -OZ, OZ); ww(X1 + 0.02, OX, -OZ, OZ); ww(-OX, gd - GAP, Z1 + 0.02, OZ); ww(gd + GAP, OX, Z1 + 0.02, OZ);
  const px0 = pl.cx - pl.hw, px1 = pl.cx + pl.hw, pz0 = pl.cz - pl.hd; ww(px0, px1, pz0, -OZ + 0.1, 0); ww(px0, -OX + 0.1, pz0, zf, 0); ww(OX - 0.1, px1, pz0, zf, 0); ww(px0, gd - GAP - 0.12, OZ - 0.1, zf, 0); ww(gd + GAP + 0.12, px1, OZ - 0.1, zf, 0);
  const walk = [{ x0: X0 - 0.05, x1: X1 + 0.05, z0: Z0 - 0.05, z1: Z1, y: fl }, { x0: gd - 0.75, x1: gd + 0.75, z0: Z1, z1: d / 2, y: fl }, { x0: gd - 0.85, x1: gd + 0.85, z0: d / 2, z1: zf + 0.02, y: -0.03 }, ...(f.treads || []).map(([lz, y]) => ({ x0: gd - 0.8, x1: gd + 0.8, z0: lz - (f.run ?? 0.36) / 2, z1: lz + (f.run ?? 0.36) / 2, y }))];
  return { kind, spec: { kind, f, box }, walls: walls.length, show: box.show ?? LOOK[kind]?.show ?? SHOW, walk, lamps: R.lamps, boxes: [...walls, ...G.blocks], rounds: G.rounds, counter: R.counter, door: gd,
    room: { x0: X0, x1: X1, z0: Z0, z1: Z1, y0: fl, y1: (box.open ?? h) - 0.2, ox0: -w / 2, ox1: w / 2, oz0: -d / 2, oz1: d / 2, d0: u0, d1: u1, dt } };
}

ROOMER.plan = (kind, f, box) => { const g = lay(kind, f, box, true); let s; while (!(s = g.next()).done); const { R, G } = s.value; return { boxes: G.blocks, obstacles: G.rounds, bed: R.bed }; };   // (home-look.js: the walls and the floor are the house's own)
/** One house's room by itself (the homesteads): what createRooms gives, for { kind, f, box }. */
export function oneRoom(o, show = SHOW, mark = 'home-room') { const g = roomsSteps([{ key: mark, ...o, box: { ...o.box, show } }], () => false, mark); let s; while (!(s = g.next()).done); s.value.group.name = mark; return lampLit(s.value); }
const lampBy = (L, P) => { let b = L[0], d = 1e9; if (P && L.length > 1) for (const l of L) { const q = Math.hypot(l.x - P.x, l.y + 1.4 - P.y, l.z - P.z); if (q < d) { d = q; b = l; } } return b; };
/** A house on its own (a town's own lamps do this for its rooms): whoever is in it after dark is lit by its lamp, through one of the shared slots
 *  (SHARED.lampPos), held only while somebody is in: the diver's (sky.js SLOT), which nobody indoors has a use for. The lamp out on the dock keeps its own. */
export function lampLit(api) {
  const SLOT = 4, up = api.update, end = api.dispose; let k = 0, mine = false; const off = () => { if (!mine) return; mine = SHARED.lampHold[SLOT] = false; k = 0; SHARED.lampPos.vec[SLOT].w = 0; SHARED.lampCol.vec[SLOT].set(0, 0, 0); };
  api.update = (P, dark) => {
    const r = up(P, dark), l = lampBy((r || api.rooms[0]).lamps, P), want = r && l ? dark : 0; if (want <= 0 && !mine) return r;
    const hold = SHARED.lampHold || (SHARED.lampHold = []); if (hold[SLOT] && !mine) return r;
    k += Math.max(-0.05, Math.min(0.05, want - k)); if (k <= 0.001) { off(); return r; }
    mine = hold[SLOT] = true; { const V = SHARED.lampPos.vec[SLOT]; if (!(V.w > 0)) V.set(l.x, l.y + 2.8, l.z, 8); else { V.x += (l.x - V.x) * 0.12; V.y += (l.y + 2.8 - V.y) * 0.12; V.z += (l.z - V.z) * 0.12; } } SHARED.lampCol.vec[SLOT].set(1.55 * k, 1.2 * k, 0.8 * k); return r;
  };
  api.dispose = () => { off(); end(); }; return api;
}

/**
 * A place that is no closed room of ours: an open hall, a porch, the foot of a tower, what is seen through a shop's door. Its own mesh keeps the
 * walls; this lines and furnishes it, lit and drawn as the rooms are, and is there only from near by.
 * o: { f: { x, y, z, ry } its frame; box: { X0, X1, Z0, Z1, fl, h, open?, sky? }; wins, lamps (room-kit.js bakeSteps); lay(G, R) writes it (a generator);
 *      lamps may be a function, asked when the place is lit, and key() what that depends on: when it changes, the place is lit again;
 *      show (m, 22), at: [x, z] of the frame to measure from, inside(x, y, z) (is somebody in it: he is lit by its lamps; local) }.  -> createRooms' group, rooms, update, dispose
 */
export function openPlace(o, mark = 'open-place') {
  const f = o.f, c = Math.cos(f.ry), s = Math.sin(f.ry), group = new THREE.Group(), mesh = new THREE.Mesh(stand(), roomMaterial()); group.name = mark; mesh.name = 'town-room-' + mark; group.add(mesh);
  mesh.position.set(f.x, f.y, f.z); mesh.rotation.y = f.ry; mesh.updateMatrix(); mesh.matrixAutoUpdate = false; mesh.visible = false; mesh.castShadow = mesh.receiveShadow = false; mesh.userData.life = false;
  const [ax, az] = o.at || [0, 0], X = f.x + ax * c + az * s, Z = f.z - ax * s + az * c, show = o.show ?? 22, near = Math.max(MAKE, show + 14), me = newRooms(), lampsNow = () => (typeof o.lamps === 'function' ? o.lamps() : o.lamps || []), toWorld = (l) => ({ x: f.x + l[0] * c + l[2] * s, z: f.z - l[0] * s + l[2] * c, y: f.y + l[1] - 2.8, wet: 0, ph: 0 }); let inK = 0, key = o.key && o.key();
  const steps = function* (over) { const R = { ...o.box, W: o.box.X1 - o.box.X0, D: o.box.Z1 - o.box.Z0, lamps: lampsNow().slice(), wins: (o.wins || []).slice(), ops: [] }, G = kitOf(R, false), g = o.lay(G, R); if (g && g.next) while (!g.next().done) yield 'room:furniture'; const q = yield* bakeSteps(G.P, R, over); q.items = G.P.items; q.boxes = G.P.boxes; return q; };
  const r = furnished({ key: mark, mesh, lamps: lampsNow().map(toWorld) }, steps), make = (ms) => r.make(ms), was = { x: 0, y: 0, z: 0 };
  return { group, rooms: [r], steps, get inside() { return inK > 0 ? r : null; },
    update(P, dark) {
      const d = P ? Math.hypot(P.x - X, P.z - Z) : 1e9; if (P) { const dx = P.x - f.x, dz = P.z - f.z; was.x = dx * c - dz * s; was.z = dx * s + dz * c; was.y = P.y - f.y; } const here = d < near && !!o.inside && o.inside(was.x, was.y, was.z);
      if (here ? inK < 1 : inK > 0) indoors(me, inK = Math.max(0, Math.min(1, inK + (here ? 0.08 : -0.08)))); if (d < show + 4) setDark(dark);
      if (o.key && o.key() !== key) { key = o.key(); r.drop(); r.lamps = lampsNow().map(toWorld); }
      if (!r.ready) { if (d < 3) r.make(1e9); else if (d < near) frameBudget.run(mark, 1.5, make, { d }); } else if (d > Math.max(DROP, show * 2.5)) r.drop(); mesh.visible = r.ready && d < show; return here ? r : null;
    },
    dispose() { indoors(me, undefined); r.drop(); mesh.geometry.dispose(); } };
}
/** r with a mesh, able to furnish it (make: for up to ms; true when it stands) and to give it back (drop). steps(over): a generator that ends in bakeSteps' arrays. */
function furnished(r, steps) {
  const mesh = r.mesh; let geo = mesh.geometry, job = null, end = 0; r.ready = false;
  r.make = (ms) => { if (r.ready) return true; job ??= steps(() => performance.now() > end); end = performance.now() + ms; do { const q = job.next(); if (q.done) { roomGeometry(q.value, geo); geo.computeBoundingSphere(); r.count = q.value.n / 3; r.ready = true; job = null; } } while (!r.ready && performance.now() < end); return r.ready; };
  r.drop = () => { if (r.ready) { geo.dispose(); mesh.geometry = geo = stand(); r.ready = false; } job = null; };
  Object.defineProperties(r, { geo: { get() { r.make(1e9); return geo; } }, tris: { get() { r.make(1e9); return r.count; } } }); return r;
}
/** What a room's mesh holds until it is furnished: one triangle of no size. */
const stand = () => roomGeometry({ pos: new Float32Array(9), day: new Float32Array(9), night: new Float32Array(9), nk: new Int8Array(12), pat: new Int16Array(12) });
/** All a town's rooms. list: [{ key, f, box, kind }]; mat: a basic vertex-coloured material. */
export function* roomsSteps(list, over = () => false, mark = 'town-rooms') {
  const group = new THREE.Group(), rooms = []; group.name = 'town-rooms';
  const mat = roomMaterial();
  for (const { key, f, box, kind } of list) {
    const r = yield* roomSteps(kind, f, box, over), c = Math.cos(f.ry), s = Math.sin(f.ry), W = (x, z) => ({ x: f.x + x * c + z * s, z: f.z - x * s + z * c });
    const mesh = new THREE.Mesh(stand(), mat); mesh.name = 'town-room-' + r.kind; mesh.position.set(f.x, f.y, f.z); mesh.rotation.y = f.ry; mesh.updateMatrix(); mesh.matrixAutoUpdate = false; mesh.visible = false; mesh.castShadow = false; mesh.receiveShadow = false; group.add(mesh);
    mesh.userData.room = r; r.key = key; r.f = f; r.c = c; r.s = s; r.mesh = mesh; r.room.p = { x: f.x, y: f.y, z: f.z, ry: f.ry }; r.reach = Math.hypot(f.w, f.d) / 2 + 6;
    r.solid = r.boxes.map((b) => ({ ...W(b.x, b.z), hw: b.hw, hd: b.hd, rot: f.ry, top: f.y + b.top, room: key })); r.round = r.rounds.map(([x, z, q]) => ({ ...W(x, z), r: q, room: key })); r.at = r.counter ? W(...r.counter) : null; r.doorAt = W(r.door, f.d / 2);
    r.lamps = r.lamps.map((l) => ({ ...W(l[0], l[2]), y: f.y + l[1] - 2.8, wet: 0, ph: 0 }));   // (town-light.js slots puts a lamp 2.8 m over its foot)
    r.boxes = r.rounds = null; furnished(r, (over) => meshSteps(kind, f, box, over)); rooms.push(r); if (over()) yield 'room:' + key;
  }
  const local = (r, x, z) => { const dx = x - r.f.x, dz = z - r.f.z; return [dx * r.c - dz * r.s, dx * r.s + dz * r.c]; };
  let last = null, target = null, inK = 0; const me = newRooms(), make = (ms) => target.make(ms);
  const api = {
    group, rooms, mat, get tris() { return rooms.reduce((a, r) => a + (r.ready ? r.count : 0), 0); }, get inside() { return last; },
    /** The floor, the doorstep or a step at (x, z), or null. */
    walkAt(x, z) { for (const r of rooms) { const dx = x - r.f.x, dz = z - r.f.z; if (dx * dx + dz * dz > r.reach * r.reach) continue; const [lx, lz] = local(r, x, z); for (const q of r.walk) if (lx >= q.x0 && lx <= q.x1 && lz >= q.z0 && lz <= q.z1) return r.f.y + q.y; } return null; },
    /** The room someone at (x, y, z) stands in, or null. */
    roomAt(x, y, z) { for (const r of rooms) { const [lx, lz] = local(r, x, z), q = r.room; if (lx > q.x0 && lx < q.x1 && lz > q.z0 && lz < q.z1 && y > r.f.y - 0.6 && y < r.f.y + q.y1) return r; } return null; },
    /** For the camera boom (home-look.js roomSolid): the walls, ceiling and roof of the room the player stands in. */
    solidAt(P, x, y, z) { return !!last && roomSolid(last.room, P.x, P.y, P.z, x, y, z); },
    /** Per frame: which rooms are drawn, in which light (dark: 0 by day .. 1 at night). Returns the room the player is in.
     *  A room is furnished when somebody comes within MAKE of its door, a little each frame (the build ledger), and given back beyond DROP. */
    update(P, dark) {
      last = P ? api.roomAt(P.x, P.y, P.z) : null; setDark(dark); let next = null; if (last ? inK < 1 : inK > 0) indoors(me, inK = Math.max(0, Math.min(1, inK + (last ? 0.08 : -0.08))));
      for (const r of rooms) {
        const d = P ? Math.hypot(P.x - r.doorAt.x, P.z - r.doorAt.z) : 1e9; r.near = d;
        if (!r.ready) { if (d < 2.5 || r === last) r.make(1e9); else if (d < Math.max(MAKE, r.show + 14)) { if (!next || d < next.near) next = r; } } else if (d > DROP && r !== last) r.drop();
        r.mesh.visible = r.ready && (d < r.show || r === last);
      }
      if (next) { target = next; frameBudget.run(mark, 1.5, make, { d: next.near }); }
      return last;
    },
    dispose() { indoors(me, undefined); for (const r of rooms) { r.drop(); r.mesh.geometry.dispose(); } },
  };
  return api;
}
