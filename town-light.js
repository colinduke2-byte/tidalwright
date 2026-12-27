// Tidewright: Gullhaven at night. The lamplight that lies on the streets, walls and props, the hour each window is lit, and
// which lamps borrow the shared lamp slots. town.js calls this module from its builds and from updateLights.
//
//   createTownLights({ folk })     one for the town's life: the channels (how lit each window, house and the lamps are) and their hours.
//     .chans(n, ranges, wins, field, keyOf)   the channel of each element of a kit layer (glass, glow, spr)
//     .layer(Ly, ch)           gives a layer (base, lit, tag, attr) its channels as runs, so a window that changes rewrites its own vertices only
//     .update(o)               the windows by the hour, eased; ten times a second at most, and only what changed
//     .slots(o)                the borrowed lamp slots, faded by rank and eased on hand-over
//   bakeLamplight(K, posts, boxes, over)      generator: the additive mesh of lamplight on the town's own triangles
//
// The lamplight is baked: a street lamp never moves, so its light on a wall is a copy of the wall's own triangles, coloured by
// albedo x light, drawn additively exactly on the surface and dimmed as a whole by one material colour with the dusk. The shared
// shader has six lamp slots for the whole game; they are left to what moves (people, the player, boats) and to the water.
import { NUM } from './regs.js';
import { HAZE } from './horizon.js';
import * as THREE from 'three';
import { SHARED } from './shared.js';
import * as Kit from './town-kit.js';

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const ROOM_LAMP = Kit.lin('#ffcf94');   // (what a room's own lamps cast on the people in it: over the night's blue the street's deep orange made their faces red)
const LAMP = Kit.lin('#ffa64a');   // (a flame's colour: paler, and pale walls and paving beside a lamp burnt out to white)

export const LAMPLIGHT = {
  reach: 10, k: 1.32,           // a street lamp on the town: how far (m), how strong (the shared slots light surfaces by the same rule: 1.6 at 9 m)
  door: { reach: 4.2, k: 0.2 },   // a door lantern
  up: 3.16,                     // the lantern's middle over the foot of the post (Kit.prop.lantern)
  wrap: 0.16,                   // light that comes round the edge of a form, so a face just turned away is not black
  floor: 0.012,                 // less light than this (albedo x light, brightest channel) is left out, and taken off the rest so there is no rim
  edge: 1.35, step: 0.07,       // a triangle with a longer edge (m) is cut where the light on it bends by more than this
  cap: 40000,                   // triangles at most (the faintest go first)
  slot: 0.7, slotReach: 9,       // the borrowed slots, on people and boats (the town itself has the baked light) ...
  doorSlot: { slot: 4, k: 0.8, reach: 5.5, near: 9 },   // a door's lantern on whoever stands at the door: the diver's slot, which nobody on a street has a use for
  water: 1.25, waterReach: 11.5, waterFar: 0.95,   // ... and the one by the water: on the quay, and (strength) from a lamp back on the street, whose reach grows with its way to the water
};

// ───────────────────────── the light on the town's own surfaces ─────────────────────────
/** Is the straight line from the lamp to p cut by the box? In the box's own frame, up to its top. */
const cutBy = (B, l, px, py, pz) => { CB[0] = px; CB[1] = py; CB[2] = pz; return cutIn(B, l); }, CB = new Float64Array(3);
function cutIn(B, l) {
  const lx = l.x, ly = l.y, lz = l.z, px = CB[0], py = CB[1], pz = CB[2], ax = lx - B.x, az = lz - B.z, bx = px - B.x, bz = pz - B.z;
  const x0 = ax * B.c - az * B.s, z0 = ax * B.s + az * B.c, dx = bx * B.c - bz * B.s - x0, dz = bx * B.s + bz * B.c - z0;
  let t0 = 0, t1 = 1;
  if (Math.abs(dx) < 1e-6) { if (Math.abs(x0) > B.hw) return false; } else { const a = (-B.hw - x0) / dx, b = (B.hw - x0) / dx; t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b)); }
  if (Math.abs(dz) < 1e-6) { if (Math.abs(z0) > B.hd) return false; } else { const a = (-B.hd - z0) / dz, b = (B.hd - z0) / dz; t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b)); }
  if (t1 - t0 < 1e-4) return false;
  return Math.min(ly + (py - ly) * t0, ly + (py - ly) * t1) < B.top;
}
/** The lamps as light sources, each with the houses that can stand in its way. posts: [{ x, y, z, reach, k }] with y the light's own height. */
/** When in the dusk a lamp is lit, 0 (first) .. 1 (last): from the quay root round to the school, as the lamplighter walks up the town. u: m out along the inlet. */
export const duskPhase = (u) => clamp((82 - u) / 180, 0, 1);
/** How far a lamp of that phase is up when the dusk is at d (0..1): the first at once, the last near the end of it, each taking a fifth of it. */
export const lampUp = (d, ph) => sstep(0, 1, (d - ph * 0.78) / 0.22);
function sources(posts, boxes) {
  const solid = boxes.filter((b) => !b.open && b.hw > 0.6 && b.hd > 0.6).map((b) => ({ x: b.x, z: b.z, hw: b.hw - 0.34, hd: b.hd - 0.34, c: Math.cos(b.rot || 0), s: Math.sin(b.rot || 0), top: b.top ?? 1e9, r: Math.hypot(b.hw, b.hd) }));
  return posts.map((p) => {
    const reach = p.reach ?? LAMPLIGHT.reach;
    return { x: p.x, y: p.y, z: p.z, reach, k: p.k ?? LAMPLIGHT.k, last: null, near: solid.filter((b) => b.top > p.y - 6 && Math.hypot(b.x - p.x, b.z - p.z) < reach + b.r) };
  });
}
/** Lamplight (a number: the light has one colour) on a point with normal n, from the sources in `near`. */
const lightAt = (near, x, y, z, nx, ny, nz) => { NUM[0] = x; NUM[1] = y; NUM[2] = z; NUM[3] = nx; NUM[4] = ny; NUM[5] = nz; lightIn(near); return NUM[0]; };   // (regs.js: numbers handed on without garbage)
function lightIn(near) {
  const x = NUM[0], y = NUM[1], z = NUM[2], nx = NUM[3], ny = NUM[4], nz = NUM[5]; let sum = 0; const px = x + nx * 0.06, py = y + ny * 0.06, pz = z + nz * 0.06, w = LAMPLIGHT.wrap;
  for (const l of near) {
    const dx = l.x - x, dy = l.y - y, dz = l.z - z, d = Math.sqrt(dx * dx + dy * dy + dz * dz); if (d >= l.reach) continue;
    const nl = ((nx * dx + ny * dy + nz * dz) / Math.max(d, 0.05) + w) / (1 + w); if (nl <= 0) continue;
    const f = 1 - d / l.reach, v = l.k * f * f * (1.5 - 0.5 * f) * (nl < 0.25 ? nl * 2.2 : 0.4 + 0.6 * nl); if (v < 0.004) continue;
    let cut = l.last !== null && cutBy(l.last, l, px, py, pz);   // (the house that was in the way last is most often in the way again)
    if (!cut) for (let i = 0; i < l.near.length; i++) if (l.near[i] !== l.last && cutBy(l.near[i], l, px, py, pz)) { cut = true; l.last = l.near[i]; break; }
    if (!cut) sum += v;
  }
  const f = ny > 0.7, kn = f ? 0.5 : 0.24; NUM[0] = sum > kn ? kn + (sum - kn) * (f ? 0.25 : 0.14) : sum;   // a wall right beside a lamp, or between two, does not burn out
}
/** Lay the light of `src` on triangles [t0, t1) of the solid target b; put(three corners: x, y, z, r, g, b, light; the triangle's number) takes each lit piece. */
function* litTriangles(b, tris, src, put, over, seen, H, grid = gridOf(src), list = null) {
  for (let t = 0; t < tris; t += 128) { litRun(b, t, Math.min(tris, t + 128), grid, CELL, put, seen, H, list); if (over()) yield 'lamplight'; }
}
// the sources by 8 m cells, a triangle's length further than they reach (a first look at one corner is enough to pass most of the town by)
const CELL = 8, FAR = 11, SMALL = 0.06;   // SMALL: m2

function gridOf(src) {
  const grid = new Map();
  for (const l of src) { const R = l.reach + FAR; for (let i = Math.floor((l.x - R) / CELL); i <= Math.floor((l.x + R) / CELL); i++) for (let j = Math.floor((l.z - R) / CELL); j <= Math.floor((l.z + R) / CELL); j++) { const k = i * 65536 + j, g = grid.get(k); if (g) g.push(l); else grid.set(k, [l]); } }
  return grid;
}
/** Which of the triangles [t0, t1) start in a cell of each grid: their numbers, in order, into the grid's list. */
function shortList(P, t0, t1, grids, lists) {
  let last = NaN, hit = 0;   // (neighbours in the array stand in the same cell: the grids are asked only when it changes; hit: one bit a grid)
  for (let t = t0; t < t1; t++) {
    const k = Math.floor(P[t * 9] / CELL) * 65536 + Math.floor(P[t * 9 + 2] / CELL);
    if (k !== last) { last = k; hit = 0; for (let i = 0; i < grids.length; i++) if (grids[i].has(k)) hit |= 1 << i; }
    if (hit) for (let i = 0; i < grids.length; i++) if (hit & (1 << i)) lists[i].push(t);
  }
}
/** The triangles [t0, t1) (a plain function: the engine makes it fast, which it does not a loop inside a generator). */
function litRun(b, t0, t1, grid, CELL, put, seen, H, list = null) {
  const P = b.pos, C = b.col, near = [], st = []; let last = NaN, cand;
  for (let q = t0; q < t1; q++) {
    const t = list ? list[q] : q, o = t * 9, x0 = P[o], z0 = P[o + 2], ck = Math.floor(x0 / CELL) * 65536 + Math.floor(z0 / CELL); if (ck !== last) { last = ck; cand = grid.get(ck); } if (cand === undefined) continue;
    const y0 = P[o + 1], x1 = P[o + 3], y1 = P[o + 4], z1 = P[o + 5], x2 = P[o + 6], y2 = P[o + 7], z2 = P[o + 8];
    const cx = (x0 + x1 + x2) / 3, cy = (y0 + y1 + y2) / 3, cz = (z0 + z1 + z2) / 3;
    const r2 = Math.max((x0 - cx) ** 2 + (y0 - cy) ** 2 + (z0 - cz) ** 2, (x1 - cx) ** 2 + (y1 - cy) ** 2 + (z1 - cz) ** 2, (x2 - cx) ** 2 + (y2 - cy) ** 2 + (z2 - cz) ** 2), r = Math.sqrt(r2);
    near.length = 0;
    for (let i = 0; i < cand.length; i++) { const l = cand[i], dx = l.x - cx, dz = l.z - cz, R = l.reach + r; if (dx * dx + dz * dz < R * R && Math.abs(l.y - cy) < R) near.push(l); }
    if (!near.length) continue;
    let nx = (y1 - y0) * (z2 - z0) - (z1 - z0) * (y2 - y0), ny = (z1 - z0) * (x2 - x0) - (x1 - x0) * (z2 - z0), nz = (x1 - x0) * (y2 - y0) - (y1 - y0) * (x2 - x0);
    const nl = Math.sqrt(nx * nx + ny * ny + nz * nz); if (nl < 1e-9) continue; nx /= nl; ny /= nl; nz /= nl;
    if (seen && ny > 0.6) seen(x0, y0, z0, x1, y1, z1, x2, y2, z2);
    const l0 = lightAt(near, x0, y0, z0, nx, ny, nz), l1 = lightAt(near, x1, y1, z1, nx, ny, nz), l2 = lightAt(near, x2, y2, z2, nx, ny, nz), small = r < 0.75;   // (small: no side over about 1.3 m)
    if (small && Math.max(l0, l1, l2) < LAMPLIGHT.floor) continue;
    const A0 = [x0, y0, z0, C[o], C[o + 1], C[o + 2], l0], A1 = [x1, y1, z1, C[o + 3], C[o + 4], C[o + 5], l1], A2 = [x2, y2, z2, C[o + 6], C[o + 7], C[o + 8], l2];
    if (small) { put(A0, A1, A2, t); continue; }
    // pieces: three corners (x, y, z, r, g, b, light), cut along the longest side while the light bends across it
    st.length = 0;
    st.push([A0, A1, A2, 0]);
    while (st.length) {
      const [A, B, D, depth] = st.pop();
      const ab = (A[0] - B[0]) ** 2 + (A[1] - B[1]) ** 2 + (A[2] - B[2]) ** 2, bd = (D[0] - B[0]) ** 2 + (D[1] - B[1]) ** 2 + (D[2] - B[2]) ** 2, da = (A[0] - D[0]) ** 2 + (A[1] - D[1]) ** 2 + (A[2] - D[2]) ** 2;
      const long = Math.max(ab, bd, da);
      if (depth < 6 && long > LAMPLIGHT.edge ** 2) {
        const [p, q, s] = long === ab ? [A, B, D] : long === bd ? [B, D, A] : [D, A, B];
        const m = [0, 0, 0, 0, 0, 0, 0]; for (let k = 0; k < 6; k++) m[k] = (p[k] + q[k]) / 2; m[6] = lightAt(near, m[0], m[1], m[2], nx, ny, nz);
        const c = lightAt(near, (A[0] + B[0] + D[0]) / 3, (A[1] + B[1] + D[1]) / 3, (A[2] + B[2] + D[2]) / 3, nx, ny, nz);
        if (long > 16 || Math.abs(m[6] - (p[6] + q[6]) / 2) > LAMPLIGHT.step || Math.abs(c - (A[6] + B[6] + D[6]) / 3) > LAMPLIGHT.step) { st.push([p, m, s, depth + 1], [m, q, s, depth + 1]); continue; }
      }
      put(A, B, D, t);
    }
  }
}
const topOf = (q) => q[6] * Math.max(q[3] * LAMP[0], q[4] * LAMP[1], q[5] * LAMP[2]);
/** Write one lit piece: its corners and its light x albedo, less the floor. */
function writeLit(pos, col, A, B, D, floor) {
  for (const q of [A, B, D]) {
    const pk = topOf(q), k = pk > floor ? q[6] * (pk - floor) / pk : 0;
    pos.push(q[0], q[1], q[2]); col.push(q[3] * LAMP[0] * k, q[4] * LAMP[1] * k, q[5] * LAMP[2] * k);
  }
}
/**
 * The light of `src` on a house door's face (the doors swing, so they are a mesh of their own and not in the solid target: their
 * walls were lit and they stayed dark). A door stands shut but for a moment, so its light lies where it shuts.
 * d: { x, y, z (the sill, the middle of the slab), nx, nz (outward), col [r, g, b] }.
 */
function litDoor(d, src, put) {
  const near = src.filter((l) => (l.x - d.x) ** 2 + (l.z - d.z) ** 2 < (l.reach + 1) ** 2); if (!near.length) return;
  const nU = 2, nV = 3, W = 0.95, Hh = 2.0, F = 0.045, at = (i, j) => {
    const u = (i / nU - 0.5) * W, x = d.x + d.nz * u + d.nx * F, y = d.y + Hh * j / nV, z = d.z - d.nx * u + d.nz * F;
    return [x, y, z, d.col[0], d.col[1], d.col[2], lightAt(near, x, y, z, d.nx, 0, d.nz)];
  };
  for (let i = 0; i < nU; i++) for (let j = 0; j < nV; j++) { const a = at(i, j), b = at(i + 1, j), c = at(i + 1, j + 1), e = at(i, j + 1); put(a, b, c); put(a, c, e); }
}
/**
 * The lamplight mesh's arrays { pos, col (Float32Array), src (the town's triangle under each piece, or -1), tris }: the light of the street lamps (posts: the foot of each) on every triangle in the
 * solid target of the kit K, and on the open ground between the streets (which is terrain, not part of the town's mesh) as a
 * draped disc that leaves out what the town's own paving covers. Lanterns owned by a house (K.doorLamps) go to the glow target
 * instead, with that house's name in K.wins, so they come on with it. Yields when over() says the step's time is up.
 */
export function* bakeLamplight(K, posts, boxes, over = () => false) {
  const b = K.solid, tris = b.pos.length / 9, H = K.H, F = LAMPLIGHT.floor;
  const src = sources(posts.map((p) => ({ x: p.x, y: p.y + LAMPLIGHT.up, z: p.z })), boxes), posted = src.length;
  src.push(...sources(K.hung ?? [], boxes));   // the small lanterns out in the town light what is by them, but lay no ground of their own
  // what the town has paved, in half metre cells: height of the ground-like surface there
  const cell = 0.5, paved = new Map(), at = (x, z) => Math.floor(x / cell) * 65536 + Math.floor(z / cell);
  const seen = (x0, y0, z0, x1, y1, z1, x2, y2, z2) => {
    const X0 = Math.floor(Math.min(x0, x1, x2) / cell), X1 = Math.floor(Math.max(x0, x1, x2) / cell), Z0 = Math.floor(Math.min(z0, z1, z2) / cell), Z1 = Math.floor(Math.max(z0, z1, z2) / cell);
    if ((X1 - X0) * (Z1 - Z0) > 400) return;
    const d = (z1 - z2) * (x0 - x2) + (x2 - x1) * (z0 - z2); if (Math.abs(d) < 1e-6) return;
    for (let i = X0; i <= X1; i++) for (let j = Z0; j <= Z1; j++) {
      const px = (i + 0.5) * cell, pz = (j + 0.5) * cell, u = ((z1 - z2) * (px - x2) + (x2 - x1) * (pz - z2)) / d, v = ((z2 - z0) * (px - x2) + (x0 - x2) * (pz - z2)) / d;
      if (u < -0.02 || v < -0.02 || u + v > 1.02) continue;
      const y = u * y0 + v * y1 + (1 - u - v) * y2, k = i * 65536 + j, was = paved.get(k); if (was == null || y < was) paved.set(k, y);
    }
  };
  // first the pieces with their peak light, then a floor that keeps the count under the cap
  const pc = [], pk = [], ps = [];
  // (a piece the size of a hand counts for less than its light: under the cap, dim bolts, leaves and box corners go before the dim edge of a pool on the paving)
  const put = (A, B, D, t = -1) => {
    const m = Math.max(topOf(A), topOf(B), topOf(D)); if (m <= F) return;
    const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = D[0] - A[0], vy = D[1] - A[1], vz = D[2] - A[2], a4 = ((uy * vz - uz * vy) ** 2 + (uz * vx - ux * vz) ** 2 + (ux * vy - uy * vx) ** 2) / 4;   // (its area, squared)
    pc.push(A, B, D); ps.push(t); pk.push(a4 >= SMALL * SMALL ? m : m * Math.sqrt(Math.sqrt(a4) / SMALL));
  };
  yield* litTriangles(b, tris, src, put, over, seen, H);
  yield 'lamplight:town';
  // the open ground round each lamp
  const EARTH = [0.24, 0.235, 0.13], R = [0, 0.9, 1.8, 2.8, 4, 5.4, 7, 8.6], N = 16;
  for (const l of src.slice(0, posted)) {
    const gy = (x, z) => H(x, z); if (Math.abs(gy(l.x, l.z) + LAMPLIGHT.up - l.y) > 0.8) continue;   // on the quay: paved all round
    const pts = R.map((r, ri) => Array.from({ length: N }, (_, k) => {
      const a = (k + (ri % 2) * 0.5) / N * Math.PI * 2, x = l.x + Math.cos(a) * r, z = l.z + Math.sin(a) * r; const h = gy(x, z), P = [x, h + 0.06, z, ...EARTH, 0]; P.h = h; P.under = false; return P; }));
    if (over()) yield 'lamplight:ground';
    // a point of ground takes light only from the lamp whose disc this is, where another lamp's disc lies there too: each ground lamp lays its own
    const own = [l];
    for (let ri = 0; ri < R.length; ri++) for (let k = 0; k < N; k++) {
      // the ground's slope from the disc's own points: outward from the ring inside to the ring outside, and round the ring
      const p = pts[ri][k], c = pts[Math.min(ri + 1, R.length - 1)][k], i0 = pts[Math.max(ri - 1, 0)][k], s0 = pts[Math.max(ri, 1)][(k + 1) % N], s1 = pts[Math.max(ri, 1)][(k + N - 1) % N];
      const ax = c[0] - i0[0], ay = c[1] - i0[1], az = c[2] - i0[2], bx = s0[0] - s1[0], by = s0[1] - s1[1], bz = s0[2] - s1[2];
      let mx = ay * bz - az * by, my = az * bx - ax * bz, mz = ax * by - ay * bx; const q = (Math.sqrt(mx * mx + my * my + mz * mz) || 1) * (my < 0 ? -1 : 1); mx /= q; my /= q; mz /= q;
      p[6] = lightAt(own, p[0], p[1], p[2], mx, my, mz) * (1 - sstep(6.2, 8.6, R[ri]));
    }
    if (over()) yield 'lamplight:ground';
    // cut as fine as the ground's own metre cells and laid on it again at every new corner: a facet three metres long cut through the uneven
    // ground, and left dark triangles with dotted edges all round the lamp. By the paving and the verges, which have their own light, finer
    // still, and its corners go down under them, so that the one light ends where the other begins
    const own_ = (x, h, z) => { const f = paved.get(at(x, z)); return f != null && f > h - 0.1 && f < h + 0.5; };
    const mid = (A, B) => { const x = (A[0] + B[0]) / 2, z = (A[2] + B[2]) / 2; return corner(x, z, (A.l + B.l) / 2); }, d2 = (A, B) => (A[0] - B[0]) ** 2 + (A[2] - B[2]) ** 2;
    // (within half a metre of them it lies lower and gives half its light: a verge runs out into the ground, and where both lay on top the light was twice as bright, in splinters)
    const beside = (x, h, z) => { for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) if ((i || j) && own_(x + i * 0.5, h, z + j * 0.5)) return true; return false; };
    const made = new Map();   // (a corner is asked for by every piece round it, and to see whether an edge bends)
    const corner = (x, z, lum) => { const key = Math.round((x - l.x) * 1000) * 65536 + Math.round((z - l.z) * 1000); let P = made.get(key); if (P) return P; const h = gy(x, z), u = own_(x, h, z), n = u || beside(x, h, z); P = [x, u ? Math.min(h + 0.025, paved.get(at(x, z)) - 0.03) : h + (n ? 0.025 : 0.06), z, ...EARTH, n ? lum * 0.5 : lum]; P.h = h; P.under = u; P.l = lum; made.set(key, P); return P; };
    const tri = (A, B, D) => {
      if (A.l <= 0 && B.l <= 0 && D.l <= 0) return;
      const e0 = d2(A, B), e1 = d2(B, D), e2 = d2(D, A), m = Math.max(e0, e1, e2), n = A.under + B.under + D.under;
      const own3 = n === 3 && (m < 1 || paved.has(at((A[0] + B[0] + D[0]) / 3, (A[2] + B[2] + D[2]) / 3))), dim = Math.max(A.l, B.l, D.l) < 0.12; if (own3 && m < 7) return;
      const kerb = n > 0 && m > (dim ? 2 : n < 3 ? 0.5 : 1);
      const bent = (P, Q, e) => { if (e < (dim ? 4 : 1.6)) return false; const M = mid(P, Q); return Math.abs(M.h - (P.h + Q.h) / 2) > 0.03; };   // (the ground leaves the edge by 3 cm)
      if (m > 7 || kerb || bent(A, B, e0) || bent(B, D, e1) || bent(D, A, e2)) {   // its longest edge goes in two
        if (m === e0) { const M = mid(A, B); tri(A, M, D); tri(M, B, D); } else if (m === e1) { const M = mid(B, D); tri(A, B, M); tri(A, M, D); } else { const M = mid(D, A); tri(A, B, M); tri(M, B, D); }
        return;
      }
      if (Math.min(A.h, B.h, D.h) >= 0.06) put(A, B, D);
    };
    for (const ring of pts) for (let k = 0; k < N; k++) ring[k] = corner(ring[k][0], ring[k][2], ring[k][6]);
    for (let ri = 0; ri + 1 < R.length; ri++) for (let k = 0; k < N; k++) {
      const k1 = (k + 1) % N, o = ri % 2, a = pts[ri][k], a1 = pts[ri][k1], c = pts[ri + 1][o ? k1 : k], c1 = pts[ri + 1][o ? (k1 + 1) % N : k1];
      if (ri === 0) { tri(a, c1, c); continue; }
      if ((k & 3) === 0 && over()) yield 'lamplight:ground';
      if (o) { tri(a, a1, c); tri(a, c, pts[ri + 1][k]); } else { tri(a, a1, c); tri(a1, c1, c); }
    }
    if (over()) yield 'lamplight:ground';
  }
  if (over()) yield 'lamplight:floor'; for (const d of K.doorFaces ?? []) { litDoor(d, src, put); if (over()) yield 'lamplight:floor'; }
  // under the cap: the faintest go
  let floor = F;
  if (pk.length > LAMPLIGHT.cap) { const bins = new Uint32Array(1024); for (const m of pk) bins[Math.min(1023, Math.floor(m * 2048))]++; let left = pk.length, i = 0; while (i < 1023 && left > LAMPLIGHT.cap) left -= bins[i++]; floor = i / 2048; }
  if (over()) yield 'lamplight:floor';
  let n = 0; for (const m of pk) if (m > floor) n++;
  const pos = new Float32Array(n * 9), col = new Float32Array(n * 9), from = new Int32Array(n), wp = [], wc = [];
  for (let i = 0, o = 0; i < pk.length; i++) {
    if (pk[i] > floor) { from[o / 9] = ps[i]; wp.length = wc.length = 0; writeLit(wp, wc, pc[i * 3], pc[i * 3 + 1], pc[i * 3 + 2], floor); for (let k = 0; k < 9; k++, o++) { pos[o] = wp[k]; col[o] = wc[k]; } }
    if ((i & 1023) === 0 && over()) yield 'lamplight:write';
  }
  pc.length = pk.length = ps.length = 0; paved.clear();
  // the door lanterns, each house's into the glow target under its own name
  if (K.doorLamps && K.doorLamps.length && K.wins) {
    const G = K.glow;
    // (one look over the town for all of them: which triangles start in a cell a lantern can reach; a look each was a tenth of a second)
    const srcD = K.doorLamps.map((d) => sources([{ x: d.x, y: d.y, z: d.z, ...LAMPLIGHT.door }], boxes)[0]), grids = srcD.map((s) => gridOf([s])), lists = srcD.map(() => []), P0 = b.pos;
    for (let t = 0; t < tris; t += 8192) { shortList(P0, t, Math.min(tris, t + 8192), grids, lists); if (over()) yield 'lamplight:door'; }
    for (const [di, d] of K.doorLamps.entries()) {
      const m0 = Kit.markOf(K), s = srcD[di];
      yield* litTriangles(b, lists[di].length, [s], (A, B, D) => {
        if (Math.max(topOf(A), topOf(B), topOf(D)) <= F * 1.6) return;
        const n0 = G.lit.length; writeLit(G.pos, G.lit, A, B, D, F * 1.6); for (let i = n0; i < G.lit.length; i++) G.col.push(0); G.sway.push(1, 1, 1);
      }, over, null, H, grids[di], lists[di]);
      const face = K.doorFaces?.find((q) => q.key === d.key);
      if (face) litDoor(face, [s], (A, B, D) => { const n0 = G.lit.length; writeLit(G.pos, G.lit, A, B, D, F); for (let i = n0; i < G.lit.length; i++) G.col.push(0); G.sway.push(1, 1, 1); });
      Kit.winRange(K, m0, 'lantern', -1, d.key);
      if (over()) yield 'lamplight:door';
    }
  }
  return { pos, col, src: from, tris: pos.length / 9, floor };
}

/**
 * The haze for an additive layer that lies on the town's surfaces: what the air takes from the wall it takes from the light on it
 * (the toon materials' own terms, shared.js; no haze colour is added, the wall under it brings that). Worked out at each corner, so a
 * lamp beside you in the fog stays bright and one across the harbour goes with its wall. Chains after an onBeforeCompile already set.
 */
export function hazed(m, key) {
  const before = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    before?.call(m, sh, r);
    sh.uniforms.uTownHazeN = HAZE.near; sh.uniforms.uTownHazeF = HAZE.far; sh.uniforms.uTownHazeP = HAZE.p;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
uniform float uTownHazeN, uTownHazeF; uniform vec4 uTownHazeP;
float townAir(vec3 p) {
  float a = max(cameraPosition.y, 0.0) / uTownHazeP.y, b = max(p.y, 0.0) / uTownHazeP.y, d = b - a;
  float s = (abs(d) < 0.002 ? exp(-0.5 * (a + b)) : (exp(-a) - exp(-b)) / d) * uTownHazeP.x;
  return 1.0 - clamp(smoothstep(uTownHazeN, uTownHazeF, distance(p, cameraPosition) * s) * uTownHazeP.z, 0.0, 1.0);
}`).replace('#include <project_vertex>', '#include <project_vertex>\n  vColor.rgb *= townAir((modelMatrix * vec4(position, 1.0)).xyz);');
  };
  m.customProgramCacheKey = () => key; return m;
}
/** The lamplight's material: additive on the surface itself; `color` is the dusk (one uniform, no vertex is rewritten). */
export function lamplightMaterial() {
  const m = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, forceSinglePass: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -0.5, polygonOffsetUnits: -2 });
  // the lamps are lit one after another: the dusk goes over the mesh as a front (duskPhase of the place itself, a lamp's reach being
  // little against the length of the town), over what the storm's dark has lit already; `color` carries the brighter of the two
  const W = m.userData.wave = { ax: { value: new THREE.Vector3(0, 0, 0) }, x: { value: 1 }, y: { value: 0 } };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uWaveAx = W.ax; sh.uniforms.uWaveDusk = W.x; sh.uniforms.uWaveBase = W.y;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform vec3 uWaveAx; uniform float uWaveDusk, uWaveBase;')
      .replace('#include <color_vertex>', `#include <color_vertex>
      { float ph = clamp((82.0 - (position.x * uWaveAx.x + position.z * uWaveAx.y + uWaveAx.z)) / 180.0, 0.0, 1.0), up = smoothstep(0.0, 1.0, (uWaveDusk - ph * 0.78) / 0.22);
        vColor.rgb *= max(up, uWaveBase) / max(max(uWaveDusk, uWaveBase), 0.001); }`);
  };
  m.name = 'tw-lamplight'; return hazed(m, 'tw-lamplight-wave-air');
}

/** Give the lamplight's material the town's own axis (u = x ax + z az + c, L from town.js). */
export function lampWave(m, L) { const o = L.W(0, 0), a = L.W(1, 0), dx = a.x - o.x, dz = a.z - o.z; m.userData.wave.ax.value.set(dx, dz, -(o.x * dx + o.z * dz)); }

// ───────────────────────── who is up at what hour ─────────────────────────
// Hours run past midnight (25.5 is half past one). The evening of a house, and its morning; each window keeps its own hours inside
// them: the rooms downstairs first, a window upstairs at bedtime, one or two late, a few not at all.
const OPEN = { museum: [17, 20.7], aquarium: [17, 21.1], school: [16.5, 20.1], cannery: [17, 20.3], loft2: [19, 21.9], office: [17, 21.3], chandlery: [17, 21.7] };   // the working houses: lit at dusk until they shut
const OVER = { museum: 23.1, aquarium: 23.4, school: 22.7, loft2: 23.6, office: 23.9, chandlery: 23.8, cannery: 22.6 };   // and who lives over them or works on inside with the door shut: some of their windows, till about this hour (24 Dec: the square stood dark from nine)
const LATE = { cottage3: 26.6, cottage6: 28.4 };   // somebody who does not sleep: one window
const hashS = (s) => { let h = 7; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 9973; return h; };
const inSpan = (h, a, b) => (h >= a && h < b) || (h + 24 >= a && h + 24 < b);

export function createTownLights({ folk = [] } = {}) {
  const MAX = 2048, val = new Float32Array(MAX), k = new Float32Array(MAX), dirty = new Uint8Array(MAX), chan = new Map();
  const wins = [], houses = new Map(), layers = new Set(), posts = new Map();   // posts: the street lamps' channels by phase ('~n' -> { ch, ph })
  let n = 1, acc = 0, lastQ = -1, lastD = 0, lastH = -1, first = true;   // channel 0: the street lamps, lit by the dusk alone
  const beds = {}; for (const d of folk) (beds[d.home] ||= []).push(d);

  function house(key) {
    let H = houses.get(key); if (H) return H;
    const i = key.startsWith('cottage') ? +key.slice(7) || 0 : -1, ev = OPEN[key] ? [...OPEN[key]] : i >= 0 ? [19.2 + (i % 4) * 0.2, 22.3 + (i % 5) * 0.32] : key === 'tavern' ? [17, 25.5] : null;
    H = { key, ch: n++, cottage: i >= 0, i, tavern: key === 'tavern', ev, am: i >= 0 ? [4.7 + (i % 3) * 0.3, 6.8] : key === 'tavern' ? [5.2, 8] : null, wins: [], two: false, seed: hashS(key), lit: 0 };
    // the people who live in the working houses: up for a while after they come in, and before they go out
    if (!ev && beds[key]) { const b = Math.max(...beds[key].map((d) => d.bed)); H.ev = [19.6, b + 1.8]; }
    if (!H.am && beds[key]) { const r = Math.min(...beds[key].map((d) => d.rise)); H.am = [r - 0.9, r + 0.3]; }
    houses.set(key, H); return H;
  }
  /** The channel of one window: id is the same in the near and the far town ('f1.0': front, upper row, first), ri its storey (-1: a door or its lantern). */
  function window_(key, id, ri) {
    const nm = key + '|' + id; let c = chan.get(nm); if (c != null) return c;
    const H = house(key), s = hashS(id) + H.seed * 0.37; c = n++; chan.set(nm, c);
    const w = { ch: c, H, id, ri, front: id[0] === 'f', r1: Kit.hash(s, 1, 3), r2: Kit.hash(s, 5, 7), r3: Kit.hash(s, 9, 2), r4: Kit.hash(s, 2, 11) };
    if (ri === 1) H.two = true; wins.push(w); H.wins.push(w); first = true; return c;
  }
  /** Is this window lit at hour h (0..24)? up: somebody of the house is awake in it (updateFolk's D.lit). storm: it is dark outside for the weather. */
  function winLit(w, h, up = false, storm = 0) {
    const H = w.H, r3 = w.r3, door = w.ri < 0, main = door || w.id === 'bay';
    if (w.id === 'lantern') return (!!H.ev && inSpan(h, H.ev[0], H.ev[1] - 0.1)) || storm > 0.25 || (!!H.am && inSpan(h, H.am[0], H.am[1]));
    if (LATE[H.key] && w.late && inSpan(h, 21.2, LATE[H.key])) return true;
    if (H.key === 'aquarium' && w.id === 'f0.0') return inSpan(h, 17, 30.6);   // the light over the tanks is left on
    if (up && (door || r3 > 0.6 || w.id === 'f0.0')) return true;
    if (storm > 0.25 && h > 6 && h < 22 && (H.ev || H.am) && w.ri <= 0 && !door && w.r1 < 0.33) return true;
    if (H.tavern) {
      if (w.ri === 1) return r3 > 0.18 && inSpan(h, 19.4 + w.r1 * 2.6, 22.6 + w.r2 * 2.7);
      return inSpan(h, 17, 25.5 - (main ? 0 : w.r2 * 0.4)) || (r3 > 0.4 && inSpan(h, 5.2 + w.r1 * 0.5, 8));
    }
    if (H.ev) {
      const on = H.ev[0], off = H.ev[1];
      if (door) { if (inSpan(h, on + 0.1, off - 0.5)) return true; }
      else if (H.cottage) {
        const bed = w.ri === 1 || (!H.two && w.r4 > 0.66);   // a bedroom: a one-storey cottage has one or two of them too
        if (r3 > 0.1 || w.id === 'f0.0') { if (bed ? inSpan(h, off - 2.4 + w.r1 * 1.7, off + 0.2 + w.r2 * 0.8) : inSpan(h, on + w.r1 * 0.9, off - 0.8 + w.r2 * 1.1)) return true; }
      } else if (r3 > 0.24 && inSpan(h, on + w.r1 * 0.4, off - w.r2 * 0.5)) return true;
      if (OVER[H.key] && !door && (w.ri === 1 || !H.two ? r3 > 0.42 : r3 > 0.86) && inSpan(h, on + 1 + w.r1 * 1.6, OVER[H.key] - w.r2 * 1.5)) return true;
    }
    return !!H.am && !door && r3 > (H.cottage ? 0.72 : 0.6) && inSpan(h, H.am[0] + w.r1 * 0.6, H.am[1] - w.r2 * 0.3);
  }
  // the one late window of a house in LATE: the first of the top row on the street front (there in the near and the far town)
  function markLate(H) { if (!LATE[H.key]) return; const f = H.wins.filter((w) => w.front); let b = null; for (const w of f) { w.late = false; if (!b || w.ri > b.ri || (w.ri === b.ri && w.id < b.id)) b = w; } if (b) b.late = true; }

  const lampCh = (key) => { let p = posts.get(key); if (!p) { posts.set(key, p = { ch: n++, ph: +key.slice(1) / 32 }); first = true; } return p.ch; };
  /** Channels for the n elements of one target of a kit: owner ranges [v0, v1, house] (keyOf gives the house's key), then the windows' own ranges. */
  function chans(count, ranges, list, field, keyOf) {
    const a = new Int16Array(count);
    for (const [v0, v1, id] of ranges) { const key = id >= 0 ? keyOf(id) : null; a.fill(key ? house(key).ch : 0, v0, v1); }
    for (const w of list || []) { const c = w.key[0] === '~' ? lampCh(w.key) : window_(w.key, w.id, w.ri), r = w[field]; if (r[1] > r[0]) a.fill(c, r[0], r[1]); }
    for (const H of houses.values()) markLate(H);
    return a;
  }
  function layer(Ly, ch) {
    const runs = new Map(); for (let v = 0, s = 0; v <= ch.length; v++) if (v === ch.length || ch[v] !== ch[s]) { if (v > s) { let r = runs.get(ch[s]); if (!r) runs.set(ch[s], r = []); r.push(s, v); } s = v; }
    Ly.ch = ch; Ly.runs = [...runs.keys()].map((c) => ({ c, r: Int32Array.from(runs.get(c)) })); Ly.fresh = true; layers.add(Ly); return Ly;
  }
  const drop = (Ly) => { layers.delete(Ly); };

  /** base -> lit per vertex by its channel's value times its tag, for the channels that changed; one upload range over what was written. */
  function apply(Ly) {
    const a = Ly.attr.array, base = Ly.base, lit = Ly.lit, tag = Ly.tag, dk = 1 - (Ly.dim || 0) * lastD; let lo = 1e9, hi = -1;
    for (const { c, r } of Ly.runs) {
      if (!Ly.fresh && !dirty[c]) continue;
      const q = val[c];
      for (let j = 0; j < r.length; j += 2) {
        if (r[j] < lo) lo = r[j]; if (r[j + 1] > hi) hi = r[j + 1];
        for (let v = r[j], i = v * 3; v < r[j + 1]; v++, i += 3) { const s = q * tag[v], b = dk * (1 - s); a[i] = base[i] * b + lit[i] * s; a[i + 1] = base[i + 1] * b + lit[i + 1] * s; a[i + 2] = base[i + 2] * b + lit[i + 2] * s; }
      }
    }
    Ly.fresh = false; if (hi < 0) return;
    // (the renderer clears the ranges when it uploads; one still waiting is widened)
    const U = Ly.attr.updateRanges; if (U.length === 1) { const e = Math.max(U[0].start + U[0].count, hi * 3); U[0].start = Math.min(U[0].start, lo * 3); U[0].count = e - U[0].start; } else { Ly.attr.clearUpdateRanges(); Ly.attr.addUpdateRange(lo * 3, (hi - lo) * 3); }
    Ly.attr.needsUpdate = true; stats.wrote++;
  }
  const stats = { wrote: 0, lit: 0, windows: () => wins.length };

  /** o: { dt, h, glow (0..1, the dusk or the storm's dark), storm, doors (the layout's doors, or null when nobody is simulated) }. */
  function update(o) {
    acc += o.dt;
    let fresh = first; for (const L of layers) if (L.fresh) fresh = true;
    // the clock was moved (a night slept through, a panel open while the game is paused): the windows are simply right at once
    const jumped = Math.abs(o.h - lastH) > 0.15 && Math.abs(o.h - lastH) < 23.85 || (o.dt === 0 && o.h !== lastH);
    if (acc < 0.1 && !fresh && !jumped) return;
    lastH = o.h;
    const step = first || jumped ? 1 : acc * 1.3, q = Math.round(o.glow * 40) / 40, qd = Math.round((o.dusk ?? o.glow) * 40) / 40, all = q !== lastQ || qd !== lastD; acc = 0; lastQ = q; lastD = qd;   // (lastD: the dusk itself, without the storm: unlit glass (Ly.dim) goes dark with it)
    first = false;
    dirty.fill(all ? 1 : 0); let any = all || fresh;
    const set = (c, v) => { if (Math.abs(v - val[c]) > 1e-5) { val[c] = v; dirty[c] = 1; any = true; } };
    set(0, q); stats.lit = 0; for (const p of posts.values()) set(p.ch, Math.max(lampUp(qd, p.ph), o.base || 0));
    for (const H of houses.values()) H.lit = 0;
    for (const w of wins) {
      const D = o.doors ? o.doors[w.H.key] : null, t = winLit(w, o.h, !!(D && D.lit), o.storm) ? 1 : 0;
      if (t && w.front) w.H.lit++; if (t && w.ri >= 0) stats.lit++;
      const kc = k[w.ch]; if (kc !== t) k[w.ch] = t > kc ? Math.min(t, kc + step) : Math.max(t, kc - step);
      set(w.ch, k[w.ch] * q);
    }
    for (const H of houses.values()) {   // the house as a whole: the lift of light over it, and what has no window of its own
      const D = o.doors ? o.doors[H.key] : null, t = H.lit ? Math.min(1, 0.35 + H.lit * 0.22) : D && D.lit ? 0.35 : 0, kc = k[H.ch];
      if (kc !== t) k[H.ch] = t > kc ? Math.min(t, kc + step) : Math.max(t, kc - step);
      set(H.ch, k[H.ch] * q); if (D) D.k = val[H.ch];
    }
    if (any) for (const L of layers) if (L.fresh || L.on !== false) apply(L);
  }

  // ───────────────────────── the borrowed lamp slots ─────────────────────────
  // Slots 1 to 3 (sky.js keeps them for the home island and leaves them dark away from it) light what the baked light cannot:
  // people, the player, boats, the ground's own detail, and the water, where ocean.js lays a pool and a glitter path from them.
  // Two go to the lamps nearest the camera and one to the lamp by the water it looks at (or a third near one). A lamp's strength
  // falls to nothing as the next lamp in line comes as near as it is, so a hand-over happens in the dark; and no slot changes
  // faster than about a third of a second from nothing to full.
  const slot = [0, 1, 2].map(() => ({ l: null, k: 0, w: 0 })), best = [null, null, null, null], bd = [0, 0, 0, 0], _f = new THREE.Vector3();
  let waterL = null, wetK = 0, soft = 3.5, lim = 0, near_ = 0, cx = 0, cz = 0, nx = 0, nz = 0, hold = null;
  const wanted = (l) => { if (l === waterL) return true; for (let i = 0; i < near_; i++) if (best[i] === l) return true; return false; };
  const want = (l) => (l === waterL ? wetK : clamp((lim - Math.hypot(l.x - nx, l.z - nz)) / soft, 0, 1) * (1 - sstep(200, 260, Math.hypot(l.x - cx, l.z - cz))));
  const seat = (l) => {
    if (!l || want(l) <= 0) return; for (const s of slot) if (s.l === l) return;
    for (let i = 0; i < 3; i++) if (!slot[i].l && !(hold && hold[1 + i])) { slot[i].l = l; slot[i].k = 0; slot[i].w = l === waterL ? 1 : 0; return; }
  };
  const door = { l: null, k: 0, mine: false, c: 0 };
  /** The door lantern nearest the player (K.doorLamps; lit as the lantern itself is) in the slot nobody else holds. doors null: let it go. */
  function doorSlot(dt, doors, p) {
    const D = LAMPLIGHT.doorSlot, S = D.slot, P = SHARED.lampPos.vec[S], C = SHARED.lampCol.vec[S], hd = SHARED.lampHold || (SHARED.lampHold = []);
    if (door.mine && (Math.abs(C.y - door.c) > 1e-6 || !hd[S])) { door.mine = false; door.k = 0; door.l = null; }   // (a head lamp was lit: it is his)
    if (hd[S] && !door.mine) return;
    let best = null, bd = D.near; if (doors) for (const l of doors) { const d = Math.hypot(l.x - p.x, l.z - p.z) + (l === door.l ? -1 : 0); if (d < bd) { bd = d; best = l; } }
    const q = best && best === door.l ? clamp((D.near - bd) / 2, 0, 1) * val[window_(best.key, 'lantern', -1)] : 0;
    door.k = doors ? door.k + clamp(q - door.k, -dt * 3.2, dt * 3.2) : 0;
    if (door.k <= 0.001) { door.k = 0; door.l = best; if (door.mine) { door.mine = hd[S] = false; P.w = 0; C.set(0, 0, 0); } return; }
    door.mine = hd[S] = true; P.set(door.l.x, door.l.y, door.l.z, D.reach); const a = D.k * door.k; C.set(LAMP[0] * a, LAMP[1] * a, LAMP[2] * a); door.c = C.y;
  }
  /** o: { dt, glow, camera, lamps [{ x, y, z, wet (m to the water, 0 = not near it) }], room (true: a room's own lamps) }: writes SHARED.lampPos / lampCol. A held slot (SHARED.lampHold) is left alone. */
  function slots(o) {
    soft = o.room ? 0.7 : 3.5;   // in a room the lamps hang close together: with the street's wide hand-over none of them ever came to its strength, and people stood blue in a lit inn
    hold = SHARED.lampHold; cx = o.camera.position.x; cz = o.camera.position.z;
    const free = 3 - ((hold && hold[1]) ? 1 : 0) - ((hold && hold[2]) ? 1 : 0) - ((hold && hold[3]) ? 1 : 0);
    _f.set(0, 0, -1).applyQuaternion(o.camera.quaternion); _f.y = 0; const fl = _f.length(); if (fl > 1e-3) _f.multiplyScalar(1 / fl);
    // the lamp by the water in view: nearest to a point some way ahead; a clear lead is needed to change it
    const wx = cx + _f.x * 13, wz = cz + _f.z * 13; let wl = null, wd = 38;
    for (const l of o.lamps) { if (!l.wet) continue; const d = Math.hypot(l.x - wx, l.z - wz) - (l === waterL ? 3 : 0); if (d < wd) { wd = d; wl = l; } }
    waterL = free >= 2 ? wl : null; wetK = waterL ? 1 - sstep(24, 38, wd) : 0; near_ = free - (waterL ? 1 : 0);
    nx = cx + _f.x * 3; nz = cz + _f.z * 3;
    for (let i = 0; i < 4; i++) { best[i] = null; bd[i] = 1e9; }
    for (const l of o.lamps) {
      if (l === waterL) continue; const d = Math.hypot(l.x - nx, l.z - nz);
      for (let i = 0; i <= near_; i++) if (d < bd[i]) { for (let j = near_; j > i; j--) { bd[j] = bd[j - 1]; best[j] = best[j - 1]; } bd[i] = d; best[i] = l; break; }
    }
    lim = bd[near_]; const rate = o.dt * 3.2;
    for (let i = 0; i < 3; i++) if (slot[i].l && slot[i].k <= 0.001 && !wanted(slot[i].l)) slot[i].l = null;
    seat(waterL); for (let i = 0; i < near_; i++) seat(best[i]);
    for (let i = 0; i < 3; i++) {
      const s = slot[i]; if (hold && hold[1 + i]) { s.k = 0; s.l = null; continue; }
      const P = SHARED.lampPos.vec[1 + i], Cc = SHARED.lampCol.vec[1 + i];
      if (!s.l) { P.w = 0; Cc.set(0, 0, 0); continue; }
      const t = wanted(s.l) ? want(s.l) : 0, wt = s.l === waterL ? 1 : 0;
      s.k += clamp(t - s.k, -rate, rate); s.w += clamp(wt - s.w, -rate, rate);
      const L = LAMPLIGHT, back = clamp((s.l.wet - 1.5) / 6, 0, 1), a = s.k * (L.slot + (L.water + (L.waterFar - L.water) * back - L.slot) * s.w) * (s.l.weak ?? 1) * (o.dusk == null ? o.glow : Math.max(lampUp(o.dusk, s.l.ph ?? 0), o.base || 0));
      if (a <= 0.0005) { P.w = 0; Cc.set(0, 0, 0); continue; }
      P.set(s.l.x, s.l.y + 2.8, s.l.z, L.slotReach + (Math.max(L.waterReach, 8 + s.l.wet * 0.6) - L.slotReach) * s.w); const Lc = o.room ? ROOM_LAMP : LAMP; Cc.set(Lc[0] * a, Lc[1] * a, Lc[2] * a);
    }
  }
  return { house, chans, layer, drop, update, slots, doorSlot, winLit, stats, slot, get wins() { return wins; }, houses, valueOf: (c) => val[c], chan };
}

/** How dark a storm makes the day (0..0.6), from weather.js's state: lamps and a few windows come on, never as bright as at night. */
export function stormDark(W) {
  if (!W) return 0; const s = (+W.storm || 0) * 0.75 + (+W.rain || 0) * 0.35 + Math.max(0, (+W.cloud || 0) - 0.6) * 0.4;
  return 0.6 * sstep(0.45, 1.0, s);
}
