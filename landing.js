// Bringing a big fish aboard: where it lies beside the hull to be gaffed, and its way up outside the rail, over it and down on the deck.
// Everything is in the boat's own frame (x to port, z to the bow, y up), so it holds for all sixteen hulls and any heading or heel.
//   layFish(D, rail, side, at, len, y, out) -> out { sx, sz, ex, ez, ey, rx, ry, r }   start in the water, end on deck, rail, half thickness
//   liftAt(L, sea, u, out) -> out { x, y, z }                                          the middle of the fish at u 0..1
import { railAt } from './pothaul.js';
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), ss = (u) => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };
export const LAND = {
  thick: [0.08, 0.16, 0.42],   // half the thickness of the fish: from, share of its length, at most (m)
  gap: 0.22,                   // m of water between the hull and the fish
  clear: 0.12,                 // m over the rail
  body: 0.42, pass: 0.3,       // m kept free round the angler
  secs: [0.95, 2.3, 0.28],     // s of the lift: a small gaff fish, the heaviest, and more for each metre of freeboard
};
export function liftSecs(k, freeboard = 0) { return LAND.secs[0] + (LAND.secs[1] - LAND.secs[0]) * clamp((k - 0.6) / 0.4, 0, 1) + LAND.secs[2] * Math.max(0, freeboard - 1); }
const inBox = (B, x, z, r, h) => Math.abs(x - (B.cx || 0)) < (B.hx ?? B.x) + r && z + h > B.z0 && z - h < B.z1;
/** D: the deck { zmin, zmax, boxes }. at: the angler { x, z }. y(z, x): the height of the deck. hull(z): half the beam under the rail, if wider. */
export function layFish(D, rows, side, at, len, y, hull, out) {
  const r = out.r = clamp(len * LAND.thick[1], LAND.thick[0], LAND.thick[2]), half = len / 2, rail = {}; let best = 1e9;
  const boxes = D.boxes || [], z0 = D.zmin - 0.4, z1 = D.zmax;
  for (let z = z0; z <= z1 + 1e-6; z += 0.1) {
    railAt(rows, z, rail); const w = Math.max(0.05, rail.x - 0.06);
    for (const x of [side * Math.max(0, w - r - (w > 1.6 ? 0.1 : 0)), side * w * 0.5, 0, -side * w * 0.5]) {
      let c = Math.abs(z - at.z) + 0.5 * Math.abs(x - side * w);
      for (const B of boxes) if (inBox(B, x, z, r, half)) c += 14;                                 // on the cabin or the hatch
      if (z + half > z1 + 0.5) c += 3 * (z + half - z1 - 0.5); if (z - half < z0 - 0.3) c += 3 * (z0 - 0.3 - z + half);   // its head or tail out past the ends
      const dz = Math.max(0, Math.abs(z - at.z) - half), dx = Math.max(0, Math.abs(x - at.x) - r);
      const near = LAND.body - Math.hypot(dx, dz); if (near > 0) c += 45 * near;                      // on the angler's feet
      if (c < best) { best = c; out.ex = x; out.ez = z; }
    }
  }
  // it would swing in through the angler: it is brought over the rail past one side of them, and along the deck once it is inboard
  out.sz = out.ez;
  if (side * at.x > side * out.ex - r - LAND.pass && Math.abs(out.ez - at.z) < half + LAND.pass) {
    const off = half + LAND.pass, aft = at.z - off, fore = at.z + off, past = (z) => Math.max(0, z0 - z) * 1.5 + Math.max(0, z - z1) * 1.5 + 0.3 * Math.abs(z - out.ez) + (boxes.some((B) => inBox(B, out.ex, z, r, half)) ? 2 : 0);
    out.sz = past(aft) <= past(fore) ? aft : fore;
  }
  railAt(rows, out.sz, rail); out.rx = side * rail.x; out.ry = rail.y; out.ey = y(out.ez, out.ex) + r * 0.6; out.side = side; out.cost = best;
  let b = rail.x; for (let k = -1; k <= 1; k += 0.5) { const q = {}; railAt(rows, out.sz + k * half * 0.8, q); b = Math.max(b, q.x); if (hull) b = Math.max(b, hull(out.sz + k * half * 0.8)); }
  out.sx = side * (b + LAND.gap + r); return out;
}
export function liftAt(L, sea, u, out) {
  // two heaves up her side with a breath between them, then over the rail, along to its place and down
  const up = 0.55 * ss(u / 0.24) + 0.45 * ss((u - 0.32) / 0.22), over = ss((u - 0.54) / 0.24), along = ss((u - 0.7) / 0.22), down = ss((u - 0.7) / 0.3), top = Math.max(L.ry + LAND.clear + L.r, sea + 0.4);
  out.x = L.sx + (L.ex - L.sx) * over; out.z = L.sz + (L.ez - L.sz) * along; out.y = sea - 0.12 + (top - sea + 0.12) * up; out.y += (L.ey - out.y) * down; return out;
}
