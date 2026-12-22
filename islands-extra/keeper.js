// The keeper's place on Lantern Cays: Old Ada's cottage under the lighthouse, her store shed and a path of white stones
// from the jetty, built with the town kit (town-kit.js) like Gullhaven's houses.
//
// The cottage keeps the footprint and the doorway lighthouse.js and the walker rely on: 6 x 5 m inside the wall centres,
// centred on `site.cottage`, walls 0.5 m thick, the doorway in the west wall (facing the tower, |dz| < 1 m). Her log lies
// inside at (+1.6, +0.9). It is abandoned: lime-washed rubble walls gone grey, empty windows, the north slope of the slate
// roof still on, the south slope fallen in to its rafters (so the camera sees in from above), slates and rubble on the floor.
import * as THREE from 'three';
import { Poly, PAL, lin, wallPaint, roofPaint, boardPaint, wallFace, roof, chimney, prop, hash } from '../town-kit.js';

const mulc = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const LIME = lin('#d9d3c3'), SLATE = lin('#4d5560'), TAR = lin('#2f2b28'), WHITE = lin('#eeeae0'), WHITE2 = lin('#d8d3c6');

/** One wall: an outer face (outward normal (nx, nz), its plane `out` m from the centre), the inner face, and a cap on top. */
function wall(P, cx, y0, cz, nx, nz, out, Wo, Wi, top, openings, colO, colI, t) {
  const ry = Math.atan2(nx, nz);
  P.at(cx + nx * out, y0, cz + nz * out, ry); wallFace(P, Wo, 0, top, openings.map((q) => ({ ...q, dp: t })), colO, { floorY: 0.3 });
  P.at(cx + nx * (out - t), y0, cz + nz * (out - t), ry + Math.PI);
  wallFace(P, Wi, 0, top, openings.map((q) => ({ ...q, u0: -q.u1, u1: -q.u0, dp: 0.02 })), colI, { floorY: 0.3 });
  P.at(cx + nx * (out - t / 2), y0, cz + nz * (out - t / 2), ry);   // the cap, broken into a few uneven stones
  const n = Math.ceil(Wo / 0.6);
  for (let i = 0; i < n; i++) { const u = -Wo / 2 + (i + 0.5) * Wo / n, k = hash(i, cx, nz); P.box(u, top + 0.04 + 0.04 * k, 0, Wo / n + 0.02, 0.1 + 0.08 * k, t + 0.04, mulc(PAL.stoneL, 0.85 + 0.15 * k)); }
}

/** A gable on an end wall (normal (nx, 0)): outer and inner triangles from the eaves to the ridge, and its sloping tops. */
function gable(P, cx, yE, cz, nx, out, halfW, rise, t, col) {
  const ry = Math.atan2(nx, 0);
  for (const [d, flip] of [[out, 0], [out - t, Math.PI]]) {
    P.at(cx + nx * d, yE, cz, ry + flip); const hw = flip ? halfW - 0.02 : halfW;
    P.tri([-hw, 0, 0], [hw, 0, 0], [0, rise, 0], col);
  }
  P.at(cx + nx * (out - t / 2), yE, cz, ry);
  const s = Math.atan2(rise, halfW), L = Math.hypot(rise, halfW);
  for (const sd of [-1, 1]) P.box(sd * halfW / 2, rise / 2 + 0.05, 0, L, 0.1, t + 0.04, mulc(PAL.stoneL, 0.9), { rz: -sd * s });
}

/** A slate slope with an underside: from the ridge (y = yR at z = 0) down to the eave at z = zE (sign gives the side). */
function slope(P, x0, x1, yR, zE, yE, col, under) {
  const nx = Math.max(3, Math.ceil((x1 - x0) / 0.9)), nz = Math.max(3, Math.ceil(Math.abs(zE) / 0.45)), up = zE < 0;
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const xa = x0 + (x1 - x0) * i / nx, xb = x0 + (x1 - x0) * (i + 1) / nx, f0 = j / nz, f1 = (j + 1) / nz;
    const za = zE * f0, zb = zE * f1, ya = yR + (yE - yR) * f0, yb = yR + (yE - yR) * f1;
    if (up) { P.quad([xa, ya, za], [xb, ya, za], [xb, yb, zb], [xa, yb, zb], col); P.quad([xa, yb - 0.1, zb], [xb, yb - 0.1, zb], [xb, ya - 0.1, za], [xa, ya - 0.1, za], under); }
    else { P.quad([xa, yb, zb], [xb, yb, zb], [xb, ya, za], [xa, ya, za], col); P.quad([xa, ya - 0.1, za], [xb, ya - 0.1, za], [xb, yb - 0.1, zb], [xa, yb - 0.1, zb], under); }
  }
}

/**
 * Build the cottage, the shed, the yard wall and the white-stone path into `builder` (a shore.js Builder: flat-shaded,
 * vertex-coloured, the island's own mesh). H: ground height. path: [[x, z], ...] from the jetty to the yard between the
 * tower and the cottage door. Returns the walker's collision boxes and obstacles for the new pieces.
 */
export function buildKeeper(builder, H, site, path, rng) {
  const P = new Poly(builder), c = site.cottage, y = site.y, boxes = [], obstacles = [];
  const t = 0.5, top = 2.35, rise = 1.75, y0 = y - 0.35, seed = 17;
  const colO = wallPaint(LIME, y, seed, { grime: 0.9, fade: 0.3 }), colI = wallPaint(mulc(LIME, 0.8), y, seed + 1, { grime: 0.6, fade: 0.2 });
  // walls: outer faces at x = +-3.25, z = +-2.75; the doorway in the west wall faces the tower
  const T = top + 0.35;   // wall faces start 0.35 m below the floor
  wall(P, c.x, y0, c.z, 0, 1, 2.75, 6.5, 5.5, T, [{ u0: -1.6, u1: -0.8, v0: 1.25, v1: 2.2 }], colO, colI, t);          // south: a window
  wall(P, c.x, y0, c.z, 0, -1, 2.75, 6.5, 5.5, T, [{ u0: -1.4, u1: -0.6, v0: 1.25, v1: 2.2 }], colO, colI, t);         // north: a window
  wall(P, c.x, y0, c.z, 1, 0, 3.25, 5.5, 4.5, T, [{ u0: -1.5, u1: -0.9, v0: 1.4, v1: 2.1 }], colO, colI, t);           // east: a small window
  wall(P, c.x, y0, c.z, -1, 0, 3.25, 5.5, 4.5, T, [{ u0: -0.95, u1: 0.95, v0: 0, v1: 2.5, door: true }], colO, colI, t);   // west: the doorway
  // a lintel over the doorway and a stone step
  P.at(c.x - 3.0, y, c.z, 0); P.box(0, top - 0.1, 0, t + 0.06, 0.18, 2.2, PAL.stoneD); P.box(-0.55, -0.05, 0, 0.5, 0.18, 1.8, PAL.stoneL);
  // gables and the roof: the ridge runs east-west; the north slope is on, the south one is down to its rafters
  gable(P, c.x, y + top, c.z, 1, 3.25, 2.75, rise, t, colO); gable(P, c.x, y + top, c.z, -1, 3.25, 2.75, rise, t, colO);
  const yR = y + top + rise, sl = rise / 2.75, oe = 0.35, yE = y + top - oe * sl;
  P.at(c.x, 0, c.z, 0);
  slope(P, -3.55, 3.55, yR + 0.12, -(2.75 + oe), yE + 0.12, roofPaint(SLATE, seed, { moss: 0.9 }), mulc(PAL.woodD, 0.8));
  P.box(0, yR + 0.14, 0, 7.1, 0.16, 0.3, mulc(PAL.stoneD, 0.9));                                     // the ridge
  for (let i = 0; i < 6; i++) {   // the bare south rafters, two of them broken off short
    const x = -3.0 + i * 1.2, L = (i === 1 || i === 4 ? 0.45 : 1) * Math.hypot(2.75 + oe, rise + oe * sl), a = Math.atan(sl);
    P.push(x, yR - 0.05, 0, 0, a, 0); P.box(0, -0.08, L / 2, 0.1, 0.14, L, mulc(PAL.woodD, 0.85 + 0.2 * hash(i, 4))); P.pop();
  }
  P.push(0, yR - 0.05 - 1.4 * sl, 1.4, 0, 0, 0); P.box(0, 0, 0, 6.6, 0.14, 0.12, PAL.woodD); P.pop();   // a purlin
  slope(P, -3.55, 3.55, yR + 0.12, 0.9, yR + 0.12 - 0.9 * sl, roofPaint(SLATE, seed + 2, { moss: 0.9 }), mulc(PAL.woodD, 0.8));   // a strip of slates still on below the ridge
  chimney(P, 2.9, 0, y + top + 0.6, yR + 0.9, { w: 0.7, d: 0.9, col: PAL.stone, pots: 1, seed });
  // the floor: fallen slates and stones in the south half (clear of her log at +1.6, +0.9 and the doorway)
  for (let i = 0; i < 14; i++) {
    const lx = -2.2 + rng() * 4.4, lz = 0.2 + rng() * 1.8; if (Math.hypot(lx - 1.6, lz - 0.9) < 0.9 || lx < -1.8) continue;
    P.at(c.x + lx, y + 0.03, c.z + lz, rng() * Math.PI); P.box(0, 0, 0, 0.35 + rng() * 0.3, 0.04, 0.25 + rng() * 0.2, rng() < 0.6 ? mulc(SLATE, 0.9) : PAL.stone, { rx: (rng() - 0.5) * 0.4 });
  }
  P.at(c.x - 1.8, y, c.z - 1.6, 0.2); prop.table(P, 3);                         // her table, still standing
  // the store shed: tarred boards, a tarred roof, a plank door facing west
  const sx = c.x + 0.6, sz = c.z - 4.75, sw = 2.6, sd = 2.0, sh = 2.0, sy = Math.min(H(sx - 1.2, sz), H(sx + 1.2, sz), H(sx, sz - 0.9), H(sx, sz + 0.9));
  const bc = boardPaint(TAR, sy, seed + 5, 0), bc2 = boardPaint(TAR, sy, seed + 6, Math.PI / 2);
  for (const [nx, nz, out, W, col] of [[0, 1, sd / 2, sw, bc], [0, -1, sd / 2, sw, bc], [1, 0, sw / 2, sd, bc2], [-1, 0, sw / 2, sd, bc2]]) {
    P.at(sx + nx * out, sy - 0.3, sz + nz * out, Math.atan2(nx, nz)); wallFace(P, W, 0, sh + 0.3, nx < 0 ? [{ u0: -0.45, u1: 0.45, v0: 0.3, v1: 2.1, door: true, dp: 0.06 }] : [], col);
  }
  P.at(sx - sw / 2 - 0.04, sy, sz, -Math.PI / 2); P.box(0, 1.05, 0, 0.9, 1.8, 0.05, mulc(PAL.wood, 0.75)); P.box(0, 1.05, 0.04, 0.95, 0.12, 0.04, PAL.iron);   // the door, shut
  P.at(sx, sy, sz, 0); roof(P, sw, sd, sh, { col: roofPaint(TAR, seed + 7, { moss: 0.4 }), wallCol: bc2, trim: PAL.woodD, vent: false, rh: 0.8, oe: 0.25, ov: 0.2 });
  boxes.push({ x: sx, z: sz, hw: sw / 2, hd: sd / 2, rot: 0 });
  for (const [dx, dz, k] of [[-1.7, 0.6, 0], [-1.7, -0.3, 1]]) { P.at(sx + dx, H(sx + dx, sz + dz), sz + dz, rng() * 3); k ? prop.barrel(P, 5) : prop.crate(P, 0.9, 4); obstacles.push({ x: sx + dx, z: sz + dz, r: 0.45 }); }
  // the rain butt at the cottage's north-west corner, under a board gutter along the north eave and its spout: the only fresh water on the cays
  { const bx = c.x - 3.75, bz = c.z - 3.2, g = H(bx, bz), eave = y + top - 0.35 * rise / 2.75 - 0.02;
    P.at(bx, g, bz, 0); P.box(0, 0.12, 0, 0.95, 0.3, 0.95, mulc(PAL.stone, 0.9)); P.at(bx, g + 0.26, bz, 0.4); prop.barrel(P, 3); obstacles.push({ x: bx, z: bz, r: 0.5 });
    P.at(c.x - 0.1, eave, c.z - 3.16, 0); P.box(0, 0, 0, 7.3, 0.05, 0.16, PAL.woodD, { rz: 0.012 }); P.box(0, 0.07, -0.09, 7.3, 0.12, 0.03, PAL.wood, { rz: 0.012 });   // the gutter, falling to the corner
    P.at(bx, (eave + g + 1.2) / 2, c.z - 3.16, 0); P.box(0, 0, 0, 0.09, Math.max(0.2, eave - g - 1.2), 0.09, PAL.woodD); }
  // a low drystone yard wall from the shed round the east side of the cottage (the try-pot stands inside it)
  const yard = [[sx + sw / 2 + 0.3, sz], [c.x + 5.6, c.z - 4.2], [c.x + 5.8, c.z + 1.0], [c.x + 4.6, c.z + 3.6]];
  for (let i = 0; i + 1 < yard.length; i++) {
    const [ax, az] = yard[i], [bx, bz] = yard[i + 1], L = Math.hypot(bx - ax, bz - az), n = Math.ceil(L / 0.55), ry = Math.atan2(bx - ax, bz - az);
    for (let k = 0; k < n; k++) { const f = (k + 0.5) / n, x = ax + (bx - ax) * f, z = az + (bz - az) * f, g = H(x, z), r = hash(k, i, 9);
      P.at(x, g, z, ry); P.box(0, 0.22, 0, 0.5, 0.5 + 0.12 * r, L / n + 0.05, mulc(PAL.stone, 0.8 + 0.25 * r), { rz: (r - 0.5) * 0.12 }); P.box(0, 0.55 + 0.06 * r, 0, 0.36, 0.16, L / n * 0.9, mulc(PAL.stoneL, 0.85 + 0.2 * r), { ry: (r - 0.5) * 0.3 }); }
    boxes.push({ x: (ax + bx) / 2, z: (az + bz) / 2, hw: 0.28, hd: L / 2, rot: -ry + Math.PI / 2 });
  }
  // the path: worn flat stones along the middle, edged with whitewashed stones both sides
  let along = 0;
  for (let i = 0; i + 1 < path.length; i++) {
    const [ax, az] = path[i], [bx, bz] = path[i + 1], L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L, ry = Math.atan2(ux, uz);
    for (let s = 0.4; s < L; s += 0.8) {
      const x = ax + ux * s, z = az + uz * s, k = hash(Math.floor(along + s), i, 3);
      for (const sd of [-1, 1]) { const ex = x + uz * sd * 0.85, ez = z - ux * sd * 0.85; P.at(ex, H(ex, ez) - 0.06, ez, ry + k * 2); P.box(0, 0.08, 0, 0.3 + 0.1 * k, 0.2, 0.24 + 0.1 * k, k < 0.5 ? WHITE : WHITE2, { rx: (k - 0.5) * 0.3 }); }
      if (k > 0.3) { P.at(x, H(x, z) - 0.02, z, ry + k); P.box((k - 0.6) * 0.3, 0.02, 0, 0.55 + 0.2 * k, 0.06, 0.45, mulc(PAL.stoneL, 0.8 + 0.2 * k)); }
    }
    along += L;
  }
  return { boxes, obstacles };
}

/** Far version: the cottage and shed as plain shapes (about 40 triangles) beside the far tower. */
export function farKeeper(site) {
  const c = site.cottage, y = site.y, g = new THREE.BoxGeometry(6.5, 2.4, 5.5).translate(c.x, y + 1.2, c.z), r = new THREE.CylinderGeometry(0.01, 3.4, 1.7, 4, 1).rotateY(Math.PI / 4).scale(1.4, 1, 1.1).translate(c.x, y + 3.2, c.z);
  return [[g, new THREE.Color().setRGB(...LIME)], [r, new THREE.Color().setRGB(...SLATE)]];
}
