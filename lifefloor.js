// Shared by the animals of the sea (sealife.js, reef-life.js, schools.js, sharks.js): the sea floor under them, kept, and the hunters
// the small fish watch.
//   floorGrid(world)   -> { q(x, z), tick(), clear() }   the floor's height from a kept 0.25 m lattice, read smoothly between its
//                      points. world.groundAt works the whole sea bed out afresh (2 to 6 us at the home reef) and hundreds of fish ask
//                      for the same patch every frame, so each lattice point is worked out once. One grid per world, shared.
//                      tick(): once a frame: forgets everything when the ground can have changed (a ground mod, another region).
//   HUNT               the hunters near the view this frame: { n, a } with a = [x, y, z, vx, vz, reach] each. sealife.js and
//                      sharks.js fill it, schools of small fish part round them and close again behind.
import { NUM } from './regs.js';
import { groundDirtySince } from './terrain.js';
import { REGION } from './region.js';
import { onShift } from './origin.js';

const CELL = 4, N = 1 << 18, MASK = N - 1;   // lattice points a metre; points kept (direct mapped, 3 MB: the home reef alone has 170,000, and in a quarter of the room its fish pushed each other's out)
const grids = new WeakMap();
export function floorGrid(world) {
  let G = grids.get(world); if (G) return G;
  const kx = new Int32Array(N).fill(0x7fffffff), kz = new Int32Array(N), h = new Float32Array(N);
  let seq = groundDirtySince(Infinity).seq, region = REGION.pkg, fn = world.groundAt;
  const slot = (ix, iz) => {   // where the point is kept, worked out when it is not (a whole number: a height handed back would be an object of its own each time)
    const s = (Math.imul(ix, 73856093) ^ Math.imul(iz, 19349663) ^ (ix >> 7)) & MASK;
    if (kx[s] === ix && kz[s] === iz) return s;
    let g = world.groundAt ? world.groundAt(ix / CELL, iz / CELL) : -30; if (!Number.isFinite(g)) g = -30;
    kx[s] = ix; kz[s] = iz; h[s] = g; G.misses++;
    return s;
  };
  const qIn = () => {
    const X = NUM[0] * CELL, Z = NUM[1] * CELL, ix = Math.floor(X), iz = Math.floor(Z), u = X - ix, v = Z - iz;
    const a = h[slot(ix, iz)], b = h[slot(ix + 1, iz)], c = h[slot(ix, iz + 1)], d = h[slot(ix + 1, iz + 1)];
    G.steep = Math.max(a, b, c, d) - Math.min(a, b, c, d) > 0.22;
    NUM[0] = (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
  };
  G = {
    misses: 0, steep: false,   // steep: the last q() was beside a rock's edge, where the lattice rounds the corner off
    q(x, z) { NUM[0] = x; NUM[1] = z; qIn(); return NUM[0]; }, qIn,   // (qIn: the place, and the answer, in NUM: regs.js)
    /** How deep the capsule q (its two ends a and b) of radius r is in the kept floor, at ns + 1 places along it (m, below 0: clear of it by that much); beside
     *  a rock's edge the rock's top counts (the exact floor was never more than 0.08 m over it in 80,000 such places on the home reef). (The looks at the floor are written out here: each call from outside made three number objects, 2,800 times a frame.) */
    penIn(q, b, ns) {   // (the answer in NUM[0])
      const r = b.r; let p = -1e9;
      for (let s = 0; s <= ns; s++) {
        const w = s / ns, X = (q.ax + (q.bx - q.ax) * w) * CELL, Z = (q.az + (q.bz - q.az) * w) * CELL, ix = Math.floor(X), iz = Math.floor(Z), u = X - ix, v = Z - iz;
        const a = h[slot(ix, iz)], b1 = h[slot(ix + 1, iz)], c = h[slot(ix, iz + 1)], d = h[slot(ix + 1, iz + 1)], top = Math.max(a, b1, c, d);
        p = Math.max(p, (top - Math.min(a, b1, c, d) > 0.22 ? top : (a + (b1 - a) * u) * (1 - v) + (c + (d - c) * u) * v) - (q.ay + (q.by - q.ay) * w - r));
      }
      NUM[0] = p;
    },
    pen(q, b, ns) { G.penIn(q, b, ns); return NUM[0]; },
    clear() { kx.fill(0x7fffffff); },
    tick() {
      const g = groundDirtySince(seq).seq;
      if (g !== seq || REGION.pkg !== region || world.groundAt !== fn) { seq = g; region = REGION.pkg; fn = world.groundAt; G.clear(); }
    },
  };
  onShift(() => G.clear(), 'lifefloor');   // (places are local metres: the origin moved under them)
  grids.set(world, G);
  return G;
}

const HMAX = 24;
export const HUNT = { n: 0, a: new Float32Array(HMAX * 6), next: 0, b: new Float32Array(HMAX * 6) };
/** One hunter for the coming frame: where it is, how it moves (m/s) and how far off small fish mind it (m). */
export function addHunter(x, y, z, vx, vz, reach) {
  if (HUNT.next >= HMAX) return;
  const o = HUNT.next++ * 6, b = HUNT.b; b[o] = x; b[o + 1] = y; b[o + 2] = z; b[o + 3] = vx; b[o + 4] = vz; b[o + 5] = reach;
}
/** Start of a frame (sealife.js): what was added since the last one is what the fish see now. */
export function turnHunters() { const t = HUNT.a; HUNT.a = HUNT.b; HUNT.b = t; HUNT.n = HUNT.next; HUNT.next = 0; }
const _h = [];
/** The hunters whose reach touches the circle (x, z, r), as offsets into HUNT.a (one array, reused). */
export function huntersNear(x, z, r) {
  _h.length = 0; const a = HUNT.a;
  for (let i = 0; i < HUNT.n; i++) { const o = i * 6, dx = a[o] - x, dz = a[o + 2] - z, R = r + a[o + 5]; if (dx * dx + dz * dz < R * R) _h.push(o); }
  return _h;
}
/** The push on a small fish at (x, y, z) from the hunters `list` (huntersNear): out of the way to the side of the hunter's path,
 *  so a school opens in front of it and closes behind it. Written to HP3 (x, y, z, how afraid 0..1). */
export const HP3 = [0, 0, 0, 0];
export function huntPush(list, x, y, z) {
  let px = 0, py = 0, pz = 0, fear = 0; const a = HUNT.a;
  for (let q = 0; q < list.length; q++) {
    const o = list[q], dx = x - a[o], dy = y - a[o + 1], dz = z - a[o + 2], R = a[o + 5], d2 = dx * dx + dy * dy + dz * dz;
    if (d2 >= R * R) continue;
    const d = Math.sqrt(d2) + 1e-3, w = Math.min(1, 1.5 * (1 - d / R)), hv = Math.sqrt(a[o + 3] * a[o + 3] + a[o + 4] * a[o + 4]);
    let ux = dx / d, uz = dz / d;
    if (hv > 0.2) {   // the part of the way out that lies along its path is dropped: aside, not along
      const hx = a[o + 3] / hv, hz = a[o + 4] / hv, al = ux * hx + uz * hz;
      if (al > 0) { ux -= hx * al * 0.8; uz -= hz * al * 0.8; const sd = dx * hz - dz * hx, s = sd >= 0 ? 0.9 : -0.9; ux += hz * s * al; uz -= hx * s * al; }
    }
    px += ux * w; py += dy / d * w * 0.4; pz += uz * w; if (w > fear) fear = w;
  }
  HP3[0] = px; HP3[1] = py; HP3[2] = pz; HP3[3] = fear;
  return fear;
}
