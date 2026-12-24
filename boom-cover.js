// Tidewright: where the camera may not go round a small building. Walls have boxes (world.boxesNear), but a porch roof, an awning, a lean-to or a lamp
// has none: with the player in front of the house the boom ended under the porch, a beam or a lantern across the picture. A cover is read off the
// building's own triangles once, when it is drawn: a grid over its plan that knows how low the roof hangs and how high it goes in each cell.
//
//   const c = coverOf(pos, floorY, lamps)   pos: the solid triangles; lamps: [{ x, y, z }]; floorY: the ground it stands on. null when it roofs nothing over
//   COVERS.add(c); COVERS.delete(c)          while it is drawn
//   coverAt(P, x, y, z)                      camera.js: may the boom not be here, with the player at P? Out in the open: nowhere under or in a roof.
//                                            Under it: not up through it. Standing on top of it (a tower's floor): it says nothing.
import { atHome } from './regiongate.js';
export const COVERS = new Set();
const CELL = 0.3, HEAD = 1.9, LAMP = 0.4, PAD = 0.2;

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
  for (let k = 0; k < L0.length; k++) { const i = k % nx, j = (k / nx) | 0; L0[k] = i && j && i < nx - 1 && j < nz - 1 && hi[k] > -1e9 && hi[k - 1] > -1e9 && hi[k + 1] > -1e9 && hi[k - nx] > -1e9 && hi[k + nx] > -1e9 ? 1 : 0; }   // (without its rim: eaves and single beams roof nothing over)
  const cx = lamps.map((l) => l.x), cz = lamps.map((l) => l.z);
  return { x0, z0, nx, nz, lo, hi, on: L0, lamps, bx0: Math.min(x0, ...cx) - 1, bx1: Math.max(x1, ...cx) + 1, bz0: Math.min(z0, ...cz) - 1, bz1: Math.max(z1, ...cz) + 1 };
}
const cellOf = (c, x, z) => { const i = Math.floor((x - c.x0) / CELL), j = Math.floor((z - c.z0) / CELL); return i < 0 || j < 0 || i >= c.nx || j >= c.nz ? -1 : (c.on[j * c.nx + i] ? j * c.nx + i : -1); };
export function coverAt(P, x, y, z) {
  if (!atHome()) return false;   // (all of them stand in the home waters)
  for (const c of COVERS) {
    if (x < c.bx0 || x > c.bx1 || z < c.bz0 || z > c.bz1) continue;
    for (const l of c.lamps) if (Math.abs(x - l.x) < LAMP && Math.abs(z - l.z) < LAMP && Math.abs(y - l.y) < LAMP + 0.1) return true;
    const k = cellOf(c, x, z); if (k < 0 || y > c.hi[k] + PAD) continue;
    const q = cellOf(c, P.x, P.z); if (q < 0) return true; if (P.y + 0.5 < c.lo[q] && y > c.lo[k] - PAD) return true;
  }
  return false;
}
