// Tidewright: where the camera may not go round a small building. Walls have boxes (world.boxesNear), but a porch roof, an awning, a lean-to or a lamp
// has none: with the player in front of the house the boom ended under the porch, a beam or a lantern across the picture. A cover is read off the
// building's own triangles once, when it is drawn: a grid over its plan that knows how low the roof hangs and how high it goes in each cell.
//
//   const c = coverOf(pos, floorY, lamps)   pos: the solid triangles; lamps: [{ x, y, z }]; floorY: the ground it stands on. null when it roofs nothing over
//   COVERS.add(c); COVERS.delete(c)          while it is drawn
//   coverAt(P, x, y, z)                      camera.js: may the boom not be here, with the player at P? Out in the open: nowhere under or in a roof.
//                                            Under it: not up through it. Standing on top of it (a tower's floor): it says nothing.
//
// Every island's own sheds, porches, stalls and natural arches, and its big stones, are found the same way as it is finished (shore.js finishIsland):
//   const free = yield* boomSolids({ meshes, H, stones, pace })   a cover over all of its meshes, and the stones put in a grid; free() takes them off again
//   stoneAt(x, y, z)                         is the lens in a boulder? stones: [x, y, z, yaw, half width, half height, half depth, roundness]
import { SHARED } from './shared.js';
export const COVERS = new Set();
const CELL = 0.3, HEAD = 1.9, LAMP = 0.4, PAD = 0.2;

const cellKey = (i, j) => (i + 65536) * 131072 + j + 65536;
export function coverOf(pos, floorY, lamps = []) {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity; const T = [];
  for (let i = 0; i < pos.length; i += 9) {
    const ax = pos[i], ay = pos[i + 1], az = pos[i + 2], ux = pos[i + 3] - ax, uy = pos[i + 4] - ay, uz = pos[i + 5] - az, vx = pos[i + 6] - ax, vy = pos[i + 7] - ay, vz = pos[i + 8] - az;
    if (ay + (uy + vy) / 3 < floorY + HEAD) continue;
    const plan = Math.abs(uz * vx - ux * vz) / 2; if (plan < 0.012 || plan < 0.3 * 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx)) continue;   // too small, or standing up: posts, rails, walls
    T.push(i); x0 = Math.min(x0, ax, ax + ux, ax + vx); x1 = Math.max(x1, ax, ax + ux, ax + vx); z0 = Math.min(z0, az, az + uz, az + vz); z1 = Math.max(z1, az, az + uz, az + vz);
  }
  if (!T.length && !lamps.length) return null; if (!T.length) { x0 = z0 = 0; x1 = z1 = -1; }
  x0 -= CELL; z0 -= CELL; const nx = Math.max(0, Math.ceil((x1 - x0) / CELL) + 1), nz = Math.max(0, Math.ceil((z1 - z0) / CELL) + 1), lo = new Float32Array(nx * nz).fill(Infinity), hi = new Float32Array(nx * nz).fill(-Infinity), L0 = new Float32Array(nx * nz);
  for (const i of T) {   // each triangle at points no farther apart than a cell
    const e = Math.max(Math.hypot(pos[i + 3] - pos[i], pos[i + 5] - pos[i + 2]), Math.hypot(pos[i + 6] - pos[i], pos[i + 8] - pos[i + 2]), Math.hypot(pos[i + 6] - pos[i + 3], pos[i + 8] - pos[i + 5])), n = Math.max(1, Math.ceil(e / (CELL * 0.7)));
    for (let a = 0; a <= n; a++) for (let b = 0; a + b <= n; b++) { const p = a / n, q = b / n, o = 1 - p - q, y = o * pos[i + 1] + p * pos[i + 4] + q * pos[i + 7], k = Math.floor((o * pos[i + 2] + p * pos[i + 5] + q * pos[i + 8] - z0) / CELL) * nx + Math.floor((o * pos[i] + p * pos[i + 3] + q * pos[i + 6] - x0) / CELL); if (y < lo[k]) lo[k] = y; if (y > hi[k]) hi[k] = y; }
  }
  const W = new Uint8Array(nx * nz);
  for (let k = 0; k < L0.length; k++) { const i = k % nx, j = (k / nx) | 0; W[k] = i && j && i < nx - 1 && j < nz - 1 && hi[k] > -1e9 && hi[k - 1] > -1e9 && hi[k + 1] > -1e9 && hi[k - nx] > -1e9 && hi[k + nx] > -1e9 ? 1 : 0; }
  for (let k = 0; k < L0.length; k++) L0[k] = hi[k] > -1e9 && (W[k] || W[k - 1] || W[k + 1] || W[k - nx] || W[k + nx]) ? 1 : 0;   // (eaves belong to their roof; single beams roof nothing over)
  const cx = lamps.map((l) => l.x), cz = lamps.map((l) => l.z);
  return { x0, z0, nx, nz, lo, hi, on: L0, lamps, bx0: Math.min(x0, ...cx) - 1, bx1: Math.max(x1, ...cx) + 1, bz0: Math.min(z0, ...cz) - 1, bz1: Math.max(z1, ...cz) + 1 };
}
const cellOf = (c, x, z) => { if (c.cells) return c.cells.get(cellKey(Math.floor(x / CELL), Math.floor(z / CELL))) ?? -1; const i = Math.floor((x - c.x0) / CELL), j = Math.floor((z - c.z0) / CELL); return i < 0 || j < 0 || i >= c.nx || j >= c.nz ? -1 : (c.on[j * c.nx + i] ? j * c.nx + i : -1); };
export function coverAt(P, x, y, z) {
  if (stoneAt(x, y, z)) return true;
  const indoors = SHARED.indoors.value > 0.5;   // (a town's room has its own walls and ceiling)
  for (const c of COVERS) {
    if (c.cells && indoors) continue;
    if (x < c.bx0 || x > c.bx1 || z < c.bz0 || z > c.bz1) continue;
    for (const l of c.lamps) if (Math.abs(x - l.x) < LAMP && Math.abs(z - l.z) < LAMP && Math.abs(y - l.y) < LAMP + 0.1) return true;
    const k = cellOf(c, x, z); if (k < 0 || y > c.hi[k] + PAD) continue;
    const q = cellOf(c, P.x, P.z); if (q < 0) return true; if (P.y + 0.5 < c.lo[q] && y > c.lo[k] - PAD) return true;
  }
  return false;
}

// ───────────────────────── a whole island's ─────────────────────────
const MIN = 0.012;
/** The roofs over an island's (or a town's) ground: what lies fairly flat HEAD or more over it. meshes: solid ones, in world coordinates; H(x, z) the ground. */
export function* roofsOver(meshes, H, pace) {
  const at = new Map(), lo = [], hi = [], cut = []; let n = 0;
  // Where the ground lies gently and is slow to ask (pace.gentle: the town, with over 100 000 such triangles), it is asked for at the corners of 2.5 m squares, and at the very place only where that leaves it open.
  const land = new Map(), G = 2.5, node = (i, j) => { const k = cellKey(i, j); let h = land.get(k); if (h === undefined) land.set(k, h = H(i * G, j * G) ?? 0); return h; };
  const under = (x, z, y) => {
    if (!pace.gentle) return y < Math.max(0, H(x, z) ?? 0) + HEAD;
    const u = x / G, v = z / G, i = Math.floor(u), j = Math.floor(v), s = u - i, r = v - j, a = node(i, j), b = node(i + 1, j), c = node(i, j + 1), d = node(i + 1, j + 1);
    const h = Math.max(0, (a * (1 - s) + b * s) * (1 - r) + (c * (1 - s) + d * s) * r) + HEAD, open = 0.08 + 0.1 * (Math.max(a, b, c, d) - Math.min(a, b, c, d));
    return Math.abs(y - h) > open ? y < h : y < Math.max(0, H(x, z) ?? 0) + HEAD;
  };
  // (which cell holds which place in lo and hi, plus one, in tiles of 32 x 32: millions of look-ups a town, nearly all in the tile of the one before)
  const tiles = new Map(); let tI = NaN, tJ = NaN, tT = null;
  const tile = (i, j) => { if (i === tI && j === tJ) return tT; tI = i; tJ = j; const k = cellKey(i, j); tT = tiles.get(k); if (!tT) tiles.set(k, tT = new Int32Array(1024)); return tT; };
  for (const m of meshes) {
    const g = m.geometry, p = g.attributes.position, lf = g.attributes.aLf, ix = g.index, N = ix ? ix.count : p.count, P = p.array;
    if (p.isInterleavedBufferAttribute || p.itemSize !== 3) continue;
    for (let q = 0; q + 2 < N; q += 3) {
      if ((++n & 255) === 0 && pace.due()) { yield 'covers'; pace.resume(); }
      const a = ix ? ix.array[q] : q, b = ix ? ix.array[q + 1] : q + 1, c = ix ? ix.array[q + 2] : q + 2; if (lf && lf.getZ(a) > 0.5) continue;   // (leaves open by themselves)
      const ax = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2], ux = P[b * 3] - ax, uy = P[b * 3 + 1] - ay, uz = P[b * 3 + 2] - az, vx = P[c * 3] - ax, vy = P[c * 3 + 1] - ay, vz = P[c * 3 + 2] - az, my = ay + (uy + vy) / 3; if (my < HEAD) continue;
      const plan = Math.abs(uz * vx - ux * vz) / 2; if (plan < MIN) continue; const nx = uy * vz - uz * vy, nz = ux * vy - uy * vx; if (plan < 0.15 * Math.sqrt(nx * nx + 4 * plan * plan + nz * nz)) continue;
      if (under(ax + (ux + vx) / 3, az + (uz + vz) / 3, my)) continue;
      const e = Math.sqrt(Math.max(ux * ux + uz * uz, vx * vx + vz * vz, (ux - vx) * (ux - vx) + (uz - vz) * (uz - vz))), k = Math.max(1, Math.ceil(e / (CELL * 0.7)));
      for (let i = 0; i <= k; i++) for (let j = 0; i + j <= k; j++) {
        const s = i / k, t = j / k, x = ax + ux * s + vx * t, y = ay + uy * s + vy * t, z = az + uz * s + vz * t, ci = Math.floor(x / CELL), cj = Math.floor(z / CELL), T = tile(ci >> 5, cj >> 5), q5 = (ci & 31) << 5 | cj & 31, o = T[q5] - 1;
        if (o < 0) { at.set(cellKey(ci, cj), lo.length); T[q5] = lo.push(y); hi.push(y); } else { if (y < lo[o]) lo[o] = y; if (y > hi[o]) hi[o] = y; }
      }
    }
  }
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; n = 0;
  const whole = (K) => at.has(K) && at.has(K - 1) && at.has(K + 1) && at.has(K - 131072) && at.has(K + 131072);
  for (const K of at.keys()) {   // (eaves belong to their roof; beams, poles and ropes by themselves roof nothing over)
    if ((++n & 1023) === 0 && pace.due()) { yield 'covers'; pace.resume(); }
    if (!whole(K) && !whole(K - 1) && !whole(K + 1) && !whole(K - 131072) && !whole(K + 131072)) { cut.push(K); continue; }
    const x = (Math.floor(K / 131072) - 65536) * CELL, z = (K % 131072 - 65536) * CELL; x0 = Math.min(x0, x); x1 = Math.max(x1, x + CELL); z0 = Math.min(z0, z); z1 = Math.max(z1, z + CELL);
  }
  for (const K of cut) at.delete(K);
  return at.size ? { cells: at, lo: Float32Array.from(lo), hi: Float32Array.from(hi), lamps: [], bx0: x0, bx1: x1, bz0: z0, bz1: z1 } : null;
}
const BEDS = new Set(), BED = 4, SPARE = 0.25;
/** Puts stones where the lens may not be. Returns a function that takes them away. */
export function addStones(stones) {
  if (!stones.length) return () => {};
  const B = { cells: new Map(), x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity };
  for (const q of stones) {
    const r = Math.max(q[4], q[6]) * 1.2 + SPARE, x0 = q[0] - r, x1 = q[0] + r, z0 = q[2] - r, z1 = q[2] + r; B.x0 = Math.min(B.x0, x0); B.x1 = Math.max(B.x1, x1); B.z0 = Math.min(B.z0, z0); B.z1 = Math.max(B.z1, z1);
    for (let i = Math.floor(x0 / BED); i <= Math.floor(x1 / BED); i++) for (let j = Math.floor(z0 / BED); j <= Math.floor(z1 / BED); j++) { const k = cellKey(i, j); let l = B.cells.get(k); if (!l) B.cells.set(k, l = []); l.push(q); }
  }
  BEDS.add(B); return () => BEDS.delete(B);
}
export function stoneAt(x, y, z) {
  for (const B of BEDS) {
    if (x < B.x0 || x > B.x1 || z < B.z0 || z > B.z1) continue; const l = B.cells.get(cellKey(Math.floor(x / BED), Math.floor(z / BED))); if (!l) continue;
    for (const q of l) {
      const dy = (y - q[1]) / (q[5] + SPARE); if (dy > 1 || dy < -1) continue; const dx = x - q[0], dz = z - q[2], c = Math.cos(q[3]), s = Math.sin(q[3]), u = (dx * c - dz * s) / (q[4] + SPARE), v = (dx * s + dz * c) / (q[6] + SPARE);
      if (u > 1 || u < -1 || v > 1 || v < -1) continue; const e = q[7] || 2; if (Math.pow(Math.abs(u), e) + Math.pow(Math.abs(v), e) + Math.pow(Math.abs(dy), e) < 1) return true;
    }
  }
  return false;
}
/** Both for an island. */
export function* boomSolids({ meshes, H, stones = [], pace }) {
  const off = addStones(stones), c = yield* roofsOver(meshes, H, pace); if (c) COVERS.add(c);
  return () => { off(); if (c) COVERS.delete(c); };
}
