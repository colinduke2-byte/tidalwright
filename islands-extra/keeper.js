// The keeper's place on Lantern Cays: Old Ada's cottage under the lighthouse, her store shed and a path of white stones
// from the jetty, built with the town kit (town-kit.js) like Gullhaven's houses.
//
// The cottage keeps the footprint and the doorway lighthouse.js and the walker rely on: 6 x 5 m inside the wall centres,
// centred on `site.cottage`, walls 0.5 m thick, the doorway in the west wall (facing the tower, |dz| < 1 m). Her log lies
// inside at (+1.6, +0.9). It is abandoned: lime-washed rubble walls gone grey, empty windows, the north slope of the slate
// roof still on, the south slope fallen in to its rafters (so the camera sees in from above), slates and rubble on the floor.
// What she left is still there: the hearth in the east gable, her sea chest (lighthouse.js lays the log on its lid), a dresser with two
// plates, the table. The shed holds her gear. An upturned dinghy and a dead lantern stand by the jetty's foot.
import * as THREE from 'three';
import { Poly, PAL, lin, wallPaint, roofPaint, boardPaint, wallFace, roof, chimney, prop, hash, vnoise } from '../town-kit.js';

const mulc = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const LIME = lin('#d9d3c3'), SLATE = lin('#4d5560'), TAR = lin('#2f2b28'), WHITE = lin('#eeeae0'), WHITE2 = lin('#d8d3c6');

const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const RUST = lin('#8a4a2a'), GREEN = lin('#54786a'), OLD = lin('#8d8272'), DARK = lin('#1d1b1a'), GREY = lin('#b5ab98');

/** One wall: an outer face (outward normal (nx, nz), its plane `out` m from the centre), the inner face, and a cap on top. */
function wall(P, cx, y0, cz, nx, nz, out, Wo, Wi, top, openings, colO, colI, t, cap = true) {
  const ry = Math.atan2(nx, nz), j0 = P.jit; P.jit = 0.012;   // (one coat of limewash: hardly any step in tone from face to face)
  P.at(cx + nx * out, y0, cz + nz * out, ry); wallFace(P, Wo, 0, top, openings.map((q) => ({ ...q, dp: t })), colO, { floorY: 0.3 });
  P.at(cx + nx * (out - t), y0, cz + nz * (out - t), ry + Math.PI);
  wallFace(P, Wi, 0, top, openings.map((q) => ({ ...q, u0: -q.u1, u1: -q.u0, dp: 0.02 })), colI, { floorY: 0.3 });
  P.jit = j0;
  P.at(cx + nx * (out - t / 2), y0, cz + nz * (out - t / 2), ry);   // the cap, broken into a few uneven stones
  const n = Math.ceil(Wo / 0.6);
  for (let i = 0; i < n; i++) { const u = -Wo / 2 + (i + 0.5) * Wo / n, k = hash(i, cx, nz), h = cap === 2 ? 0.05 : cap ? 0.1 + 0.08 * k : 0.12 + 0.2 * k * hash(i, 7); P.box(u, top + h / 2 - 0.01, 0, Wo / n + 0.02 - 0.05 * k, h, t + 0.04 - 0.08 * k * !cap, mulc(PAL.stoneL, 0.85 + 0.15 * k), { skip: '-y' }); }
  // the face: a footing course, and patches where the limewash has come away from the rubble
  P.at(cx + nx * out, y0, cz + nz * out, ry);
  const door = openings.find((q) => q.door), runs = door ? [[-Wo / 2 - 0.08, door.u0], [door.u1, Wo / 2 + 0.08]] : [[-Wo / 2 - 0.08, Wo / 2 + 0.08]];
  for (const [u0, u1] of runs) { P.quad([u0, 0, 0.09], [u1, 0, 0.09], [u1, 0.6, 0.07], [u0, 0.6, 0.07], (x, y, z) => mulc(PAL.stone, 0.7 + 0.25 * vnoise(x * 2, z * 2, 3))); P.quad([u0, 0.6, 0.07], [u1, 0.6, 0.07], [u1, 0.66, 0], [u0, 0.66, 0], mulc(PAL.stoneL, 0.95)); for (const [u, sg] of [[u0, -1], [u1, 1]]) if (Math.abs(u) < Wo / 2) { const q = [[u, 0, 0], [u, 0, 0.09], [u, 0.6, 0.07], [u, 0.6, 0]]; P.quad(...(sg < 0 ? q : q.reverse()), PAL.stoneD); } }
  for (let c = 0; c < 4; c++) {
    const cu = (hash(c, nx * 3 + nz, 21) - 0.5) * (Wo - 1.2), cv = 0.95 + hash(c, nz * 5 + nx, 22) * (top - 1.4), up = hash(c, 2, nx + 23) < 0.5 ? 1 : -1;
    for (let i = 0; i < 5; i++) { const w = 0.11 + 0.09 * hash(i, c, 24), h = 0.08 + 0.035 * hash(i, c, 26), u = cu + ((i % 3) - 1) * 0.38 + (i > 2 ? 0.2 : 0), v = cv + up * Math.floor(i / 3) * 0.25 + 0.04 * hash(i, c, 27); if (hash(i, c, nx + 28) < 0.2) continue; if (Math.abs(u) > Wo / 2 - 0.45 || openings.some((q) => u + w > q.u0 - 0.2 && u - w < q.u1 + 0.2 && v + h > q.v0 - 0.15 && v - h < q.v1 + 0.2)) continue;
      P.quad([u - w, v - h, 0.024], [u + w * 0.9, v - h * 0.9, 0.024], [u + w, v + h, 0.024], [u - w * 0.85, v + h * 0.85, 0.024], mulc(i % 2 ? PAL.stone : OLD, 0.75 + 0.3 * hash(i, c, 25))); }
  }
}

/** The dressing of a window hole on a wall's outer face: sill, timber lintel, what is left of the sash, and storm shutters (each 1 open, 2 hanging by a hinge, 0 gone). */
function dressHole(P, q, o = {}) {
  const w = q.u1 - q.u0, h = q.v1 - q.v0, cu = (q.u0 + q.u1) / 2, cv = (q.v0 + q.v1) / 2, d = -0.2, fr = mulc(GREY, 0.95);
  P.box(cu, q.v0 - 0.04, 0.03, w + 0.26, 0.09, 0.26, PAL.stoneL, { skip: '-y-z' }); P.box(cu, q.v1 + 0.08, 0.01, w + 0.36, 0.16, 0.1, mulc(PAL.woodD, 1.15), { skip: '-z' });
  for (const s of [-1, 1]) P.box(cu + s * (w / 2 - 0.035), cv, d, 0.07, h, 0.08, fr, { skip: s < 0 ? '-x-y+y' : '+x-y+y' });
  for (const y of [q.v0 + 0.04, q.v1 - 0.04]) P.box(cu, y, d, w - 0.14, 0.08, 0.08, fr, { skip: '-x+x' });
  if (o.bar !== false) P.box(cu, cv, d, 0.04, h - 0.16, 0.05, fr, { skip: '-y+y' });
  P.box(cu + (o.bar === false ? 0 : -w / 4), cv + 0.04, d, o.bar === false ? w - 0.14 : w / 2 - 0.1, 0.04, 0.05, fr, { skip: '-x+x' });   // the crossbar, broken off on one side
  P.quad([cu - 0.12, q.v0 - 0.85, 0.022], [cu + 0.1, q.v0 - 0.85, 0.022], [cu + w * 0.4, q.v0 - 0.08, 0.022], [cu - w * 0.4, q.v0 - 0.08, 0.022], (x, y, z) => mix3(LIME, RUST, 0.12 + 0.16 * vnoise(x * 4, z * 4, 2)));
  for (const [i, s] of [[0, -1], [1, 1]]) { const st = (o.shut || [1, 1])[i]; if (!st) continue; const sw = w / 2 + 0.04, rz = st === 2 ? s * 0.2 : 0, x = cu + s * (w / 2 + sw / 2 + 0.03), y = cv - (st === 2 ? 0.1 : 0), sc = mulc(GREEN, 0.85 + 0.25 * hash(cu, i));
    P.push(x, y, 0.05, 0, 0, rz); for (let k = 0; k < 3; k++) P.box((k - 1) * sw / 3, 0, 0, sw / 3 - 0.012, h - 0.04 * ((k + i) % 2), 0.045, mulc(sc, 0.88 + 0.12 * k), { skip: k === 1 ? '-z-y+x-x' : '-z-y' });
    for (const e of [-0.3, 0.3]) P.box(0, e * h, 0.035, sw - 0.02, 0.08, 0.03, mulc(sc, 0.7), { skip: '-z-y-x+x' }); P.pop(); }
}

/** A gable on an end wall (normal (nx, 0)): outer and inner triangles from the eaves to the ridge, its sloping tops and the kneeler stones at their feet. */
function gable(P, cx, yE, cz, nx, out, halfW, rise, t, col) {
  const ry = Math.atan2(nx, 0), j0 = P.jit; P.jit = 0.012;
  for (const [d, flip] of [[out, 0], [out - t, Math.PI]]) {
    P.at(cx + nx * d, yE, cz, ry + flip); const hw = flip ? halfW - 0.02 : halfW;
    P.tri([-hw, 0, 0], [0, 0, 0], [0, rise, 0], col); P.tri([0, 0, 0], [hw, 0, 0], [0, rise, 0], col);
  }
  P.jit = j0;
  P.at(cx + nx * (out - t / 2), yE, cz, ry);
  const s = Math.atan2(rise, halfW), L = Math.hypot(rise, halfW), n = 4;
  for (const sd of [-1, 1]) {
    const lo = sd * nx > 0 ? 0.1 : 0;   // the north side's coping lies under the slates
    for (let i = 0; i < n; i++) { const f = (i + 0.5) / n; P.box(sd * halfW * (1 - f), rise * f + 0.06 - lo, 0, L / n - 0.015, 0.11, t + 0.08, mulc(PAL.stoneL, 0.82 + 0.16 * hash(i, sd, nx)), { rz: -sd * s, skip: '-y' }); }
    P.box(sd * (halfW - 0.02), 0.06 - lo * 1.9, 0, 0.42, 0.24, t + 0.1, mulc(PAL.stoneL, 0.9));
  }
}

/** A slate slope with an underside: from the ridge (y = yR at z = 0) down to the eave at z = zE (sign gives the side). Every slate has its own tone and each course laps the next; `lost` of them have slipped off. */
function slope(P, x0, x1, yR, zE, yE, col, under, lost = 0) {
  const nz = Math.max(2, Math.round(Math.abs(zE) / 0.45)), up = zE < 0, sg = up ? 1 : -1, lap = 0.045;
  const Q = (xa, xb, za, ya, zb, yb, c) => (up ? P.quad([xa, ya, za], [xb, ya, za], [xb, yb, zb], [xa, yb, zb], c) : P.quad([xa, yb, zb], [xb, yb, zb], [xb, ya, za], [xa, ya, za], c));
  for (let j = 0; j < nz; j++) {
    const f0 = j / nz, f1 = (j + 1) / nz, za = zE * f0, zb = zE * f1, ya = yR + (yE - yR) * f0, yb = yR + (yE - yR) * f1, nx = Math.round((x1 - x0) / 0.62), off = j % 2 ? 0.5 : 0; let run = x0;
    for (let i = 0; i <= nx; i++) {
      const xa = Math.max(x0, x0 + (x1 - x0) * (i - off) / nx), xb = Math.min(x1, x0 + (x1 - x0) * (i + 1 - off) / nx); if (i === nx && !off) break;
      const last = j === nz - 1, gone = j > 0 && !(last && (i === 0 || xb > x1 - 0.01)) && hash(i, j, 31 + (up ? 0 : 5)) < lost, c = gone ? mulc(PAL.woodD, 0.55) : col((xa + xb) / 2, (ya + yb) / 2, (za + zb) / 2), k = 0.9 + 0.2 * hash(i, j, 32), y1 = gone ? 0 : lap;
      Q(xa, xb, za, ya, zb, yb + y1, mulc(c, k));
      if (gone && last) { const e = [[xa, yb - 0.06, zb], [xb, yb - 0.06, zb], [xb, yb, zb], [xa, yb, zb]]; P.quad(...(up ? e.reverse() : e), mulc(PAL.woodD, 0.9)); }
      if (gone || xb > x1 - 0.01) { const lo = last ? yb - 0.06 : yb, e = [[run, lo, zb], [gone ? xa : xb, lo, zb], [gone ? xa : xb, yb + lap, zb], [run, yb + lap, zb]]; P.quad(...(up ? e.reverse() : e), mulc(c, gone ? 1.3 : 0.7)); run = xb; }   // the lap's edge, one strip between the gaps
    }
  }
  if (up) P.quad([x0, yE - 0.06, zE], [x1, yE - 0.06, zE], [x1, yR - 0.1, 0], [x0, yR - 0.1, 0], under); else P.quad([x0, yR - 0.1, 0], [x1, yR - 0.1, 0], [x1, yE - 0.06, zE], [x0, yE - 0.06, zE], under);
  for (const [x, s] of [[x0, -1], [x1, 1]]) { const e = [[x, yR - 0.1, 0], [x, yE - 0.06, zE], [x, yE + lap, zE], [x, yR + 0.02, 0]]; P.quad(...(s * sg > 0 ? e : e.reverse()), PAL.woodD); }   // the verge boards
}

/** The hearth in the east gable: two jambs, a timber bressumer, the breast narrowing to the stack, a soot-black back, the hearthstone and a crane with her kettle. Frame: +z into the room, z = 0 the wall. */
function hearth(P, top, rise) {
  const st = (a, b) => mulc(PAL.stone, 0.92 + 0.2 * hash(a, b, 41)), D = 0.36;
  for (const s of [-1, 1]) for (let k = 0; k < 3; k++) P.box(s * 0.62, 0.18 + k * 0.36, D / 2, 0.3 + 0.04 * (k % 2), 0.35, D, st(k, s), { skip: '-y-z' });
  P.quad([-0.5, 0, 0.012], [0.5, 0, 0.012], [0.5, 1.1, 0.012], [-0.5, 1.1, 0.012], DARK);
  P.box(0, 1.17, D / 2 + 0.03, 1.66, 0.2, D + 0.06, mulc(PAL.woodD, 1.1), { skip: '-z' }); P.box(0, 1.29, D / 2 + 0.05, 1.74, 0.05, D + 0.16, PAL.wood, { skip: '-z' });   // the bressumer and the mantelshelf
  P.box(0, 1.31 + (top - 1.31) / 2, D / 2 - 0.02, 1.3, top - 1.31, D - 0.04, mulc(LIME, 0.72), { skip: '-y-z' }); P.box(0, top + rise * 0.35, D / 2 - 0.05, 0.92, rise * 0.7, D - 0.1, mulc(LIME, 0.68), { skip: '-y-z' });
  P.box(0, 0.05, D + 0.2, 1.5, 0.08, 0.5, mulc(PAL.stoneL, 0.8), { skip: '-y' }); P.lathe(0, 0, 0.24, [[0.34, 0], [0.2, 0.1], [0, 0.13]], 7, lin('#7d7872'), { sz: 0.6 });
  P.beam([-0.42, 0.95, 0.12], [0.1, 0.95, 0.24], 0.035, PAL.iron); P.beam([0.05, 0.95, 0.23], [0.05, 0.62, 0.23], 0.02, PAL.iron); P.lathe(0.05, 0.36, 0.23, [[0.09, 0], [0.15, 0.07], [0.13, 0.2], [0.05, 0.25], [0, 0.27]], 7, mulc(PAL.iron, 0.8));
  P.lathe(-0.5, 1.315, 0.24, [[0.05, 0], [0.02, 0.04], [0.02, 0.16]], 5, PAL.brass); P.lathe(0.42, 1.315, 0.22, [[0.07, 0], [0.09, 0.12], [0.05, 0.2], [0.06, 0.24]], 6, lin('#6f8f9a'));
}

/**
 * Build the cottage, the shed, the yard wall and the white-stone path into `builder` (a shore.js Builder: flat-shaded,
 * vertex-coloured, the island's own mesh). H: ground height. path: [[x, z], ...] from the jetty to the yard between the
 * tower and the cottage door. Returns the walker's collision boxes and obstacles for the new pieces.
 */
export function* buildKeeper(builder, H, site, path, rng) {
  const P = new Poly(builder), c = site.cottage, y = site.y, boxes = [], obstacles = [];
  const t = 0.5, top = 2.35, rise = 1.75, y0 = y - 0.35, seed = 17;
  const colO = wallPaint(LIME, y, seed, { grime: 0.9, fade: 0.3 }), colI = wallPaint(mulc(LIME, 0.8), y, seed + 1, { grime: 0.6, fade: 0.2 });
  // walls: outer faces at x = +-3.25, z = +-2.75; the doorway in the west wall faces the tower
  const T = top + 0.35;   // wall faces start 0.35 m below the floor
  const wS = { u0: -1.6, u1: -0.8, v0: 1.25, v1: 2.2 }, wN = { u0: -1.4, u1: -0.6, v0: 1.25, v1: 2.2 }, wE = { u0: -1.5, u1: -0.9, v0: 1.4, v1: 2.1 };
  wall(P, c.x, y0, c.z, 0, 1, 2.75, 6.5, 5.5, T, [wS], colO, colI, t, false);          // south: a window
  wall(P, c.x, y0, c.z, 0, -1, 2.75, 6.5, 5.5, T, [wN], colO, colI, t, 2);       // north: a window
  wall(P, c.x, y0, c.z, 1, 0, 3.25, 5.5, 4.5, T, [wE], colO, colI, t);           // east: a small window
  wall(P, c.x, y0, c.z, -1, 0, 3.25, 5.5, 4.5, T, [{ u0: -0.95, u1: 0.95, v0: 0, v1: 2.5, door: true }], colO, colI, t);   // west: the doorway
  P.at(c.x, y0, c.z + 2.75, 0); dressHole(P, wS, { shut: [1, 2] }); P.at(c.x, y0, c.z - 2.75, Math.PI); dressHole(P, wN, { shut: [1, 0] }); P.at(c.x + 3.25, y0, c.z, Math.PI / 2); dressHole(P, wE, { bar: false, shut: [1, 1] });
  yield;
  // the corners: long and short quoins, turn about, bared where the lime has weathered off
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (let k = 0; k < 5; k++) { const l = k % 2, w = l ? 0.52 : 0.3, d = l ? 0.3 : 0.52, h = (top - 0.31) / 5; P.at(c.x + sx * (3.28 - w / 2), y + 0.31 + (k + 0.5) * h, c.z + sz * (2.78 - d / 2)); P.box(0, 0, 0, w, h - 0.02, d, mulc(mix3(PAL.stoneL, LIME, 0.4), 0.82 + 0.16 * hash(k, sx, sz)), { skip: (sx > 0 ? '-x' : '+x') + (sz > 0 ? '-z' : '+z') + '-y' }); }
  // the doorway: a stone step and lintel, a grey timber frame, a slate hood on two brackets, and the door itself off its hinges against the wall
  P.at(c.x - 3.0, y, c.z, 0); P.box(0, top - 0.1, 0, t + 0.06, 0.18, 2.2, PAL.stoneD); P.box(-0.55, -0.05, 0, 0.5, 0.18, 1.8, PAL.stoneL); P.box(-0.05, -0.02, 0, 0.55, 0.12, 1.86, mulc(PAL.stoneL, 0.85), { skip: '-y' });
  P.at(c.x - 3.12, y, c.z, -Math.PI / 2);
  for (const s of [-1, 1]) P.box(s * 0.88, 1.07, 0, 0.12, 2.16, 0.14, mulc(GREY, 0.9), { skip: '-y+y' }); P.box(0, 2.09, 0, 1.64, 0.12, 0.14, mulc(GREY, 0.85), { skip: '-x+x' });
  P.at(c.x - 3.25, y + top + 0.14, c.z, -Math.PI / 2);
  for (const s of [-1, 1]) { P.box(s * 1.0, -0.12, 0.05, 0.09, 0.6, 0.1, PAL.woodD, { skip: '-z' }); P.beam([s * 1.0, -0.36, 0.08], [s * 1.0, 0.02, 0.56], 0.07, PAL.woodD); P.beam([s * 1.0, 0.14, 0.02], [s * 1.0, 0.0, 0.66], 0.08, PAL.wood); }
  for (let k = 0; k < 5; k++) for (let j = 0; j < 2; j++) P.box(-0.96 + k * 0.48 , 0.17 - j * 0.085, 0.2 + j * 0.34, 0.465, 0.035, 0.4, mulc(SLATE, 0.85 + 0.35 * hash(k, j, 51)), { rx: 0.23, skip: '-y' });
  P.at(c.x - 3.34, y, c.z - 1.66, -Math.PI / 2, -0.13); { const g = H(c.x - 3.6, c.z - 1.66) - y; for (let k = 0; k < 4; k++) P.box(-0.33 + k * 0.22, g + 0.97 - 0.03 * (k % 2), 0.05, 0.21, 1.9, 0.05, mulc(GREEN, 0.75 + 0.3 * hash(k, 52)), { skip: '-y' }); for (const v of [0.3, 1.6]) { P.box(0, g + v, 0.095, 0.84, 0.13, 0.04, mulc(PAL.woodD, 1.2), { skip: '-z' }); P.box(-0.1, g + v, 0.125, 0.6, 0.05, 0.02, RUST, { skip: '-z' }); } }
  yield;
  // gables and the roof: the ridge runs east-west; the north slope is on, the south one is down to its rafters
  gable(P, c.x, y + top, c.z, 1, 3.25, 2.75, rise, t, colO); gable(P, c.x, y + top, c.z, -1, 3.25, 2.75, rise, t, colO);
  const yR = y + top + rise, sl = rise / 2.75, oe = 0.35, yE = y + top - oe * sl;
  P.at(c.x, 0, c.z, 0);
  const slates = roofPaint(SLATE, seed, { moss: 0.55 });
  slope(P, -3.55, 3.55, yR + 0.12, -(2.75 + oe), yE + 0.12, slates, mulc(PAL.woodD, 0.8), 0.05);
  for (let i = 0; i < 6; i++) P.box(-3.0 + i * 1.2, yR + 0.17, 0, 1.18, 0.1, 0.3 + 0.03 * (i % 2), mulc(PAL.stoneD, 0.85 + 0.2 * hash(i, 53)), { rz: (hash(i, 54) - 0.5) * 0.04, skip: '-y' });   // the ridge tiles
  for (let i = 0; i < 6; i++) {   // the bare south rafters, two of them broken off short, and their fellows under the slates
    const x = -3.0 + i * 1.2, L = (i === 1 || i === 4 ? 0.45 : 1) * Math.hypot(2.75 + oe, rise + oe * sl), a = Math.atan(sl);
    P.push(x, yR - 0.05, 0, 0, a, 0); P.box(0, -0.08, L / 2, 0.1, 0.14, L, mulc(PAL.woodD, 0.85 + 0.2 * hash(i, 4))); P.pop();
    if (i > 0 && i < 5) { P.push(x, yR - 0.05, 0, 0, -a, 0); P.box(0, -0.1, -1.35, 0.1, 0.12, 2.7, mulc(PAL.woodD, 0.95), { skip: '+y-z+z' }); P.pop(); }
  }
  P.push(0, yR - 0.05 - 1.4 * sl, 1.4, 0, 0, 0); P.box(0, 0, 0, 6.6, 0.14, 0.12, PAL.woodD); P.pop();   // a purlin
  for (const x of [-1.2, 1.2]) P.box(x, y + top + 0.0, 0, 0.15, 0.18, 4.9, mulc(PAL.woodD, 1.1), { skip: '-z+z' });   // the tie beams from wall to wall
  slope(P, -3.55, 3.55, yR + 0.12, 0.9, yR + 0.12 - 0.9 * sl, roofPaint(SLATE, seed + 2, { moss: 0.55 }), mulc(PAL.woodD, 0.8), 0.16);   // a strip of slates still on below the ridge
  P.box(3.02, y + top + rise * 0.7, 0, 0.69, rise * 0.58, 0.89, mulc(PAL.stone, 0.9), { skip: '-y+y' }); chimney(P, 3.02, 0, yR + 0.02, yR + 0.95, { w: 0.7, d: 0.9, col: PAL.stone, pots: 1, seed });
  yield;
  // the chimney breast outside, two shallow stages up the east gable
  P.at(c.x + 3.25, y, c.z, Math.PI / 2);
  for (let k = 0; k < 7; k++) { const lo = k < 3, h0 = lo ? -0.3 + k * 0.58 : 1.44 + (k - 3) * 0.47, h = lo ? 0.58 : 0.47, d = lo ? 0.17 : 0.11; P.box(0, h0 + h / 2, d / 2, lo ? 1.36 : 0.98, h - 0.015, d, mulc(mix3(LIME, PAL.stone, 0.3 + 0.4 * hash(k, 57)), 0.8 + 0.14 * hash(k, 58)), { skip: k === 2 || k === 6 ? '-y-z' : '-y+y-z' }); }
  yield;
  // inside: her floor of flagstones laid on the sand (grass in the gaps where they have gone), the hearth, the chest, the dresser, pegs by the door
  for (let i = 0; i < 7; i++) for (let j = 0; j < 7; j++) {
    const k = hash(i, j, 61); if (k < 0.13 && !(j === 3 && i < 3)) continue; const x0 = -2.74 + i * 5.48 / 7 + 0.02, z0 = -2.24 + j * 4.48 / 7 + (i % 2 ? 0.03 : -0.02), x1 = x0 + 0.745, z1 = z0 + 0.61, F = (x, z) => [x, H(c.x + x, c.z + z) + 0.022 - y, z], e = 0.03 * k;
    P.at(c.x, y, c.z); P.quad(F(x0 + e, z1), F(x1, z1 - e), F(x1 - e, z0), F(x0, z0 + e), mulc(mix3(PAL.stoneL, PAL.stone, hash(i, j, 62)), 0.72 + 0.2 * k));
  }
  P.at(c.x + 2.75, H(c.x + 2.6, c.z), c.z, -Math.PI / 2); hearth(P, top, rise);
  { const x = c.x + 1.6, z = c.z + 0.9; P.at(x, H(x, z), z, 0); P.box(0, 0.25, 0, 0.9, 0.46, 0.55, lin('#6e4a2e'), { skip: '-y' }); P.box(0, 0.5, 0, 0.95, 0.055, 0.6, PAL.woodD);   // her sea chest: the lid's top is where lighthouse.js lays the log
    for (const s of [-1, 1]) { P.box(s * 0.3, 0.27, 0, 0.055, 0.5, 0.575, RUST, { skip: '-y+y' }); P.box(s * 0.46, 0.33, 0, 0.03, 0.05, 0.2, PAL.rope); } P.box(0, 0.42, -0.285, 0.12, 0.14, 0.03, PAL.brass, { skip: '+z' }); }
  { P.at(c.x + 2.0, H(c.x + 2.0, c.z - 2.1), c.z - 2.25, 0); const w = 1.05, D = 0.3, wd = mulc(PAL.wood, 0.85);   // the dresser against the north wall
    for (const s of [-1, 1]) P.box(s * w / 2, 0.92, D / 2, 0.05, 1.84, D, wd, { skip: '-y-z' }); P.quad([-w / 2, 0.02, 0.01], [w / 2, 0.02, 0.01], [w / 2, 1.8, 0.01], [-w / 2, 1.8, 0.01], mulc(PAL.woodD, 0.9)); P.box(0, 1.86, D / 2 + 0.02, w + 0.14, 0.06, D + 0.08, wd, { skip: '-z' });
    for (const v of [0.12, 0.84, 1.18, 1.52]) P.box(0, v, D / 2 - 0.005, w - 0.05, 0.035, D - 0.02, mulc(wd, 1.1), { skip: '-z-x+x' }); P.box(-0.25, 0.48, D - 0.02, 0.5, 0.68, 0.03, mulc(GREEN, 0.9), { skip: '-z' });
    for (const [x, v, r, cc] of [[-0.3, 0.86, 0.13, '#cfd6d2'], [0.02, 0.86, 0.12, '#8fa9b8'], [0.28, 1.2, 0.11, '#cfd6d2']]) { P.push(x, v + r, 0.1, 0, Math.PI / 2 - 0.22, 0); P.lathe(0, 0, 0, [[r, 0.02], [0, 0.03]], 8, lin(cc)); P.pop(); }
    for (const [x, v, cc] of [[-0.28, 1.2, '#7a4a34'], [-0.08, 1.2, '#a8a08c'], [0.2, 1.54, '#5f7a6a'], [0.3, 0.14, '#8a5a3a']]) P.lathe(x, v, 0.14, [[0.07, 0], [0.075, 0.12], [0.03, 0.2]], 5, lin(cc)); }
  P.at(c.x - 2.75, y, c.z + 1.6, Math.PI / 2); P.box(0, 1.62, 0.02, 0.9, 0.09, 0.04, PAL.woodD, { skip: '-z' }); for (const u of [-0.3, 0, 0.3]) P.box(u, 1.6, 0.08, 0.03, 0.03, 0.1, PAL.iron); P.box(-0.3, 1.2, 0.07, 0.34, 0.8, 0.08, lin('#5d6b6a'), { skip: '-z', rz: 0.03 }); P.lathe(0.3, 1.24, 0.12, [[0.07, 0], [0.08, 0.03], [0.05, 0.06], [0.05, 0.2], [0.08, 0.22], [0, 0.3]], 6, mulc(PAL.brass, 0.6));   // a coat gone grey and her hand lamp
  yield;
  // the floor: fallen slates and stones in the south half (clear of her log at +1.6, +0.9 and the doorway)
  for (let i = 0; i < 14; i++) {
    const lx = -2.2 + rng() * 4.4, lz = 0.2 + rng() * 1.8; if (Math.hypot(lx - 1.6, lz - 0.9) < 0.9 || lx < -1.8) continue;
    P.at(c.x + lx, y + 0.05, c.z + lz, rng() * Math.PI); P.box(0, 0, 0, 0.35 + rng() * 0.3, 0.04, 0.25 + rng() * 0.2, rng() < 0.6 ? mulc(SLATE, 0.9) : PAL.stone, { rx: (rng() - 0.5) * 0.4 });
  }
  P.at(c.x + 2.45, y, c.z + 2.02, 0); P.beam([0, 0.04, -0.25], [0.12, 2.0, 0.14], 0.1, mulc(PAL.woodD, 1.05), 0.13); P.beam([-0.5, 0.04, 0.0], [-0.2, 1.5, 0.16], 0.1, mulc(PAL.woodD, 0.9), 0.12);   // the ends of the two broken rafters, stood in the corner
  P.at(c.x - 1.8, y, c.z - 1.6, 0.2); prop.table(P, 3);                         // her table, still standing
  P.lathe(-0.25, 0.8, 0.05, [[0.13, 0], [0.15, 0.03], [0, 0.03]], 6, lin('#cfd6d2')); P.lathe(0.15, 0.8, -0.2, [[0.05, 0], [0.05, 0.02], [0.018, 0.03], [0.018, 0.1], [0, 0.11]], 5, lin('#e8e0c8')); P.lathe(0.42, 0.8, 0.0, [[0.045, 0], [0.05, 0.1], [0, 0.09]], 5, lin('#7a4a34'));
  yield;
  // the store shed: tarred boards on a stone sill, a tarred roof held down by battens, a plank door facing west
  const sx = c.x + 0.6, sz = c.z - 4.75, sw = 2.6, sd = 2.0, sh = 2.0, sy = Math.min(H(sx - 1.2, sz), H(sx + 1.2, sz), H(sx, sz - 0.9), H(sx, sz + 0.9));
  const bc = boardPaint(TAR, sy, seed + 5, 0), bc2 = boardPaint(TAR, sy, seed + 6, Math.PI / 2);
  for (const [nx, nz, out, W] of [[0, 1, sd / 2, sw], [0, -1, sd / 2, sw], [1, 0, sw / 2, sd], [-1, 0, sw / 2, sd]]) {
    P.at(sx + nx * out, sy - 0.3, sz + nz * out, Math.atan2(nx, nz)); const n = Math.round(W / 0.24), dr = nx < 0;   // board by board, each its own weathered black
    for (let i = 0; i < n; i++) { const u0 = -W / 2 + i * W / n, u1 = u0 + W / n, um = (u0 + u1) / 2; if (dr && Math.abs(um) < 0.45) { P.quad([u0, 2.1, 0], [u1, 2.1, 0], [u1, sh + 0.3, 0], [u0, sh + 0.3, 0], mulc(TAR, 1.1)); continue; } const k = hash(i, nx + 2 * nz, 71), cc = mulc(mix3(TAR, OLD, 0.12 + 0.3 * k), 0.85 + 0.4 * hash(i, nz, 72));
      P.quad([u0, 0, 0], [u1, 0, 0], [u1, sh + 0.3, 0], [u0, sh + 0.3, 0], (x, yy) => (yy < sy + 0.5 ? mix3(cc, PAL.weed, 0.25) : cc)); if (i % 2) P.box(u1, 1.15 + 0.15, 0.012, 0.045, 1.98, 0.024, mulc(cc, 0.75), { skip: '-z-y+y' }); }
    for (const [u0, u1] of dr ? [[-W / 2 - 0.06, -0.5], [0.5, W / 2 + 0.06]] : [[-W / 2 - 0.06, W / 2 + 0.06]]) P.box((u0 + u1) / 2, 0.24, 0.02, u1 - u0, 0.42, 0.14, mulc(PAL.stone, 0.85), { skip: '-y-z' });   // the sill course
  }
  for (const [ex, ez] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) { P.at(sx + ex * (sw / 2 + 0.01), sy, sz + ez * (sd / 2 + 0.01)); P.box(0, 1.05, 0, 0.12, 1.9, 0.12, PAL.woodD, { skip: '-y+y' }); }
  P.at(sx - sw / 2 - 0.02, sy, sz, -Math.PI / 2);   // the door, shut: planks, ledges, strap hinges and a hasp
  for (let k = 0; k < 4; k++) P.box(-0.345 + k * 0.23, 1.0, 0, 0.222, 1.82, 0.05, mulc(GREEN, 0.62 + 0.24 * hash(k, 73)), { skip: '-z-y' });
  for (const v of [0.4, 1.55]) { P.box(0.02, v, 0.035, 0.86, 0.12, 0.03, mulc(GREEN, 0.5), { skip: '-z' }); P.box(-0.12, v, 0.055, 0.62, 0.05, 0.02, RUST, { skip: '-z' }); } P.box(0.36, 1.0, 0.045, 0.14, 0.07, 0.03, PAL.iron, { skip: '-z' }); P.box(0.4, 0.93, 0.055, 0.07, 0.09, 0.04, PAL.brass, { skip: '-z' }); P.box(0, 1.97, 0.03, 1.1, 0.12, 0.08, PAL.woodD, { skip: '-z' });
  P.at(sx, sy, sz, 0); roof(P, sw, sd, sh, { col: roofPaint(TAR, seed + 7, { moss: 0.4 }), wallCol: bc2, trim: PAL.woodD, vent: false, rh: 0.8, oe: 0.25, ov: 0.2 });
  for (const s of [-1, 1]) for (const u of [-0.95, 0, 0.95]) P.beam([u, sh + 0.8 + 0.05, s * 0.1], [u, sh - 0.15, s * 1.2], 0.07, mulc(OLD, 0.8), 0.04);   // battens nailed over the felt
  boxes.push({ x: sx, z: sz, hw: sw / 2, hd: sd / 2, rot: 0 });
  for (const [dx, dz, k] of [[-1.7, 0.6, 0], [-1.7, -0.3, 1]]) { P.at(sx + dx, H(sx + dx, sz + dz), sz + dz, rng() * 3); k ? prop.barrel(P, 5) : prop.crate(P, 0.9, 4); if (!k) { P.lathe(0.04, 0.655, 0, [[0.3, 0], [0.33, 0.06], [0.26, 0.13], [0.17, 0.12], [0.15, 0]], 8, (x, yy) => mulc(PAL.rope, 0.8 + 0.3 * hash(Math.floor(yy * 30), 5))); } obstacles.push({ x: sx + dx, z: sz + dz, r: 0.45 }); }
  yield;
  // on the shed's walls: oars and a boathook on the south side, a cork line and a hanging net on the yard side
  P.at(sx, sy, sz + sd / 2 + 0.05, 0); for (const [k, v] of [[0, 1.5], [1, 1.32]]) { P.beam([-1.1, v, 0.05], [0.85, v + 0.03, 0.05], 0.045, PAL.woodL); P.box(1.05, v + 0.03, 0.05, 0.46, 0.14, 0.025, mulc(k ? LIME : PAL.woodL, 0.9)); } for (const u of [-0.7, 0.5]) P.box(u, 1.38, 0.06, 0.05, 0.4, 0.12, PAL.iron, { skip: '-z' });
  P.at(sx + sw / 2 + 0.05, sy, sz, Math.PI / 2); { const net = lin('#6d7259'), n = 6; for (let i = 0; i < n; i++) { const u0 = -0.7 + i * 1.4 / n, u1 = u0 + 1.4 / n, sg = (u) => 1.72 - 0.16 * (1 - (u / 0.7) ** 2), b0 = 0.75 + 0.2 * hash(i, 74), b1 = 0.75 + 0.2 * hash(i + 1, 74); P.quad([u0, b0, 0.09], [u1, b1, 0.05 + 0.05 * (i % 2)], [u1, sg(u1), 0.03], [u0, sg(u0), 0.03], mulc(net, 0.75 + 0.3 * hash(i, 75))); if (i) P.box(u0, sg(u0), 0.06, 0.13, 0.09, 0.09, i % 2 ? lin('#c9743d') : LIME); } }
  // the rain butt at the cottage's north-west corner, under a board gutter along the north eave and its spout: the only fresh water on the cays
  { const bx = c.x - 3.75, bz = c.z - 3.2, g = H(bx, bz), eave = y + top - 0.35 * rise / 2.75 - 0.02;
    P.at(bx, g, bz, 0); P.box(0, 0.12, 0, 0.95, 0.3, 0.95, mulc(PAL.stone, 0.9), { skip: '-y' }); P.at(bx, g + 0.26, bz, 0.4); prop.barrel(P, 3); obstacles.push({ x: bx, z: bz, r: 0.5 });
    P.at(c.x - 0.1, eave, c.z - 3.16, 0); P.box(0, 0, 0, 7.3, 0.05, 0.16, PAL.woodD, { rz: 0.012 }); P.box(0, 0.07, -0.09, 7.3, 0.12, 0.03, PAL.wood, { rz: 0.012 });   // the gutter, falling to the corner
    for (const u of [-2.6, -0.9, 0.8, 2.5]) P.box(u, -0.06, 0.12, 0.04, 0.05, 0.42, PAL.iron, { skip: '-z' });
    P.at(bx, (eave + g + 1.2) / 2, c.z - 3.16, 0); P.box(0, 0, 0, 0.09, Math.max(0.2, eave - g - 1.2), 0.09, PAL.woodD); }
  yield;
  // a low drystone yard wall from the shed round the east side of the cottage (the try-pot stands inside it): big footing stones, a course that
  // breaks joint over them, and cope stones set on edge; a squared pier ends it
  const yard = [[sx + sw / 2 + 0.3, sz], [c.x + 5.6, c.z - 4.2], [c.x + 5.8, c.z + 1.0], [c.x + 4.6, c.z + 3.6]];
  for (let i = 0; i + 1 < yard.length; i++) {
    const [ax, az] = yard[i], [bx, bz] = yard[i + 1], L = Math.hypot(bx - ax, bz - az), ry = Math.atan2(bx - ax, bz - az);
    const course = (len, off, v, h, w, col, lean, o) => { const n = Math.max(1, Math.round(L / len)); for (let k = 0; k <= n; k++) { const f0 = Math.max(0, (k - off) / n), f1 = Math.min(1, (k + 1 - off) / n); if (f1 - f0 < 0.02) continue; const f = (f0 + f1) / 2, x = ax + (bx - ax) * f, z = az + (bz - az) * f, r = hash(k, i, v * 9);
      P.at(x, H(x, z), z, ry); P.box((r - 0.5) * 0.04, v, 0, w + 0.05 * r, h + 0.03 * r, L * (f1 - f0) - 0.012, mulc(col, 0.74 + 0.34 * r), { rx: lean * (r - 0.3), rz: (r - 0.5) * 0.07, ...o }); } };
    course(0.62, 0, 0.13, 0.36, 0.52, PAL.stone, 0, { skip: '-y' }); course(0.5, 0.5, 0.42, 0.24, 0.44, mix3(PAL.stone, PAL.stoneL, 0.5), 0, { skip: '-y' }); course(0.36, 0.3, 0.63, 0.2, 0.36, PAL.stoneL, 0.45, { skip: '-y' });
    boxes.push({ x: (ax + bx) / 2, z: (az + bz) / 2, hw: 0.28, hd: L / 2, rot: -ry + Math.PI / 2 });
  }
  { const [x, z] = yard[3]; P.at(x, H(x, z), z, -0.43); for (let k = 0; k < 3; k++) P.box(0, 0.1 + k * 0.28, 0, 0.56 - 0.02 * (k % 2), 0.27, 0.56, mulc(PAL.stoneL, 0.8 + 0.1 * k), { ry: (k - 1) * 0.03, skip: '-y' }); P.box(0, 0.86, 0, 0.66, 0.1, 0.66, PAL.stoneL); }
  // the path: worn flat stones along the middle, edged with whitewashed stones both sides
  let along = 0;
  for (let i = 0; i + 1 < path.length; i++) {
    const [ax, az] = path[i], [bx, bz] = path[i + 1], L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L, ry = Math.atan2(ux, uz);
    for (let s = 0.4; s < L; s += 0.8) {
      const x = ax + ux * s, z = az + uz * s, k = hash(Math.floor(along + s), i, 3);
      for (const sd of [-1, 1]) { const ex = x + uz * sd * 0.85, ez = z - ux * sd * 0.85, g = hash(s, sd, i); P.at(ex, H(ex, ez) - 0.06, ez, ry + g * 2); P.box(0, 0.08, 0, 0.28 + 0.12 * g, 0.18 + 0.05 * k, 0.24 + 0.1 * k, g < 0.25 ? mulc(WHITE2, 0.84) : g < 0.6 ? WHITE : WHITE2, { rx: (g - 0.5) * 0.4, rz: (k - 0.5) * 0.2, skip: '-y' }); }
      if (k > 0.3) { const w = 0.27 + 0.1 * k, o = (k - 0.6) * 0.3, F = (u, v) => [u, H(x + u * Math.cos(ry + k) + v * Math.sin(ry + k), z - u * Math.sin(ry + k) + v * Math.cos(ry + k)) + 0.03, v], q = hash(s, i, 4) * 0.08; P.at(x, 0, z, ry + k); P.quad(F(o - w, 0.24), F(o + w - q, 0.22 + q), F(o + w, -0.23), F(o - w + q, -0.24 + q), mulc(PAL.stoneL, 0.78 + 0.22 * k)); }
    }
    along += L;
  }
  // at the jetty's foot, on the side away from the landing: her lantern post, long dead, and the dinghy turned over on two chocks
  { const [jx, jz] = path[0], lx = jx + 2.1, lz = jz - 1.2, g = H(lx, lz); P.at(lx, g, lz, 0.2);
    P.box(0, 0.05, 0, 0.42, 0.24, 0.42, mulc(PAL.stone, 0.9), { skip: '-y' }); P.box(0, 1.25, 0, 0.13, 2.3, 0.13, mulc(OLD, 0.85), { skip: '-y' }); P.beam([0, 2.15, 0], [0, 2.3, 0.42], 0.05, PAL.iron); P.beam([0, 1.8, 0.05], [0, 2.2, 0.3], 0.035, RUST);
    P.lathe(0, 1.78, 0.42, [[0.1, 0], [0.12, 0.05], [0.13, 0.32], [0.17, 0.33], [0.05, 0.46], [0, 0.48]], 6, (x, yy) => (yy > g + 1.82 && yy < g + 2.08 ? lin('#5f7274') : mix3(PAL.iron, RUST, 0.3))); obstacles.push({ x: lx, z: lz, r: 0.2 });
    const bx = jx + 8.4, bz = jz - 1.0, bg = (H(bx - 1.2, bz) + H(bx + 1.2, bz) + H(bx, bz - 0.5) + H(bx, bz + 0.5)) / 4; P.align(bx, bg, bz, 1.35, (H(bx - 1.2, bz) - H(bx + 1.2, bz)) / 2.4, 1, H(bx, bz - 0.5) - H(bx, bz + 0.5));   // she lies to the slope of the beach
    for (const v of [-0.85, 0.85]) P.box(0, 0.07, v, 1.0, 0.34, 0.16, PAL.woodD, { skip: '-y' });
    const N = 6, ring = (i) => { const f = i / (N - 1), z = -1.75 + 3.5 * f, w = 0.66 * Math.pow(Math.sin(Math.PI * (0.16 + 0.8 * f)), 0.55), d = 0.5 - 0.16 * Math.max(0, f - 0.6) / 0.4; return [[-w, 0.24, z], [-w * 0.86, 0.24 + d * 0.62, z], [0, 0.24 + d, z], [w * 0.86, 0.24 + d * 0.62, z], [w, 0.24, z]]; };
    for (let i = 0; i + 1 < N; i++) { const A = ring(i), B = ring(i + 1); for (let k = 0; k < 4; k++) { const cc = mulc(k === 0 || k === 3 ? lin('#6f98a3') : mix3(lin('#6f98a3'), OLD, 0.55), 0.8 + 0.25 * hash(i, k, 81)); P.quad(A[k], B[k], B[k + 1], A[k + 1], cc); } P.beam([0, A[2][1] + 0.02, A[2][2]], [0, B[2][1] + 0.02, B[2][2]], 0.05, PAL.woodD, 0.07); }
    for (const [R0, f] of [[ring(0), 1], [ring(N - 1), 0]]) for (let k = 0; k < 4; k++) { const e = [[0, 0.24, R0[0][2]], R0[k], R0[k + 1]]; P.tri(...(f ? e : [e[0], e[2], e[1]]), mulc(lin('#6f98a3'), 0.85)); }
    P.beam([-0.95, 0.03, -1.1], [-0.75, 0.05, 1.2], 0.05, PAL.woodL);   // an oar beside her
    for (const v of [-0.9, 0, 0.9]) obstacles.push({ x: bx + Math.sin(1.35) * v, z: bz + Math.cos(1.35) * v, r: 0.7 }); }
  return { boxes, obstacles };
}

/** Far version: the cottage and the shed as plain shapes (about 70 triangles) beside the far tower: slates on the north slope, the south one open and dark, the stack on the east gable. */
export function farKeeper(site) {
  const c = site.cottage, y = site.y, col = (a, k = 1) => new THREE.Color().setRGB(a[0] * k, a[1] * k, a[2] * k), box = (x, yy, z, w, h, d) => new THREE.BoxGeometry(w, h, d).translate(c.x + x, y + yy, c.z + z);
  const poly = (pts) => { const g = new THREE.BufferGeometry(), v = []; for (let i = 1; i + 1 < pts.length; i++) for (const p of [pts[0], pts[i], pts[i + 1]]) v.push(c.x + p[0], y + p[1], c.z + p[2]); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); return g; };
  const X = 3.25, e = 2.35, r = 4.1, E = 2.15, R = 4.25, XR = 3.55, wood = mulc(PAL.woodD, 0.8);
  return [[box(0, e / 2, 0, 2 * X, e, 5.5), col(LIME, 0.95)], [poly([[X, e, 2.75], [X, e, -2.75], [X, r, 0]]), col(LIME, 0.92)], [poly([[-X, e, -2.75], [-X, e, 2.75], [-X, r, 0]]), col(LIME, 0.92)],
    [poly([[XR, E, -3.1], [-XR, E, -3.1], [-XR, R, 0], [XR, R, 0]]), col(SLATE)], [poly([[-XR, R - 0.6, 0.9], [XR, R - 0.6, 0.9], [XR, R, 0], [-XR, R, 0]]), col(SLATE)], [poly([[-X, e, 2.6], [X, e, 2.6], [X, R - 0.62, 0.9], [-X, R - 0.62, 0.9]]), col(wood, 0.7)],
    [box(3.02, 4.4, 0, 0.8, 1.5, 0.95), col(PAL.stone, 0.95)], [box(-3.26, 1.05, 0, 0.06, 2.1, 1.8), col(DARK, 1.6)], [box(0.6, 1.0, -4.75, 2.6, 2.0, 2.0), col(TAR, 1.5)],
    [poly([[2.1, 1.85, -6.0], [-0.9, 1.85, -6.0], [-0.9, 2.85, -4.75], [2.1, 2.85, -4.75]]), col(TAR)], [poly([[-0.9, 1.85, -3.5], [2.1, 1.85, -3.5], [2.1, 2.85, -4.75], [-0.9, 2.85, -4.75]]), col(TAR)]];
}
