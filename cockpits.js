// Tidewright: the cockpit of every decked keelboat (Phase 8 boat rebuild, "decks"). Before this every boat had the sloop's
// tray: two 0.2 m coamings and a thwart on the open deck, its "sole" the deck. Now each boat has a well round the helm seat
// and foot grating of helmseats.js, as long as her deck allows: a planked sole, the well's sides painted inside (or
// varnished on the yacht) under a varnished capping, a lazarette locker at the after end that the tiller swings over, a
// board across the forward end where the house stands further forward, winches on the coaming tops and, near only, drains
// in the sole, cleats on the coamings and the lazarette's hasp.
//
// What it must keep (read before changing anything): the coamings stand at x +-HELM.coamX with their tops at HELM.coamTop
// (0.84): helmseats.js's seat stands on them, and the upgrade winches, the sounder (ship.js sonarAt) and the fighting chair
// (parts2.js) are placed by those numbers; the livewell, the ice chest, the galley's smoker and the signal gun stand on the
// side decks just outboard of them. So the well between the coamings is not widened. On the bigger boats (bench below) the
// cockpit grows outboard instead: the coamings become the front of a seat each side, at the coamings' height, with a backrest
// coaming further out that follows the hull aft; everything that stood on a coaming top stands on the seat's front edge at the
// same place, and the livewell and the ice chest (ship.js) stand on the seats against the backrest (cockpitBench).
//
// How it fits in (smallest hooks): ship.js buildFittings (the sloop) and buildBigFittings (every other decked keelboat but
// the junk, which keeps her own) call buildCockpit(B, G, K) on the hull's batch; buildDetails and buildBigDetails call
// buildCockpitDetail(D, G, K) on the near-only batch. No draw calls, no materials: everything is in those two batches.
// Nothing here sails the boat. The captain group is never moved: its place and the seat's come from helmseats.js.
// Boat space: +z bow, +x port, y up. Tags: everything is 'cockpit' (tests/ship/clip.mjs knows what may touch it).
import * as THREE from 'three';
import { HELM, seatBox } from './helmseats.js';

// ───────────────────────────── Numbers (one table) ─────────────────────────────
// Per boat: aft / fwd the well's ends (z; fwd defaults to the after face of the first house), laz the lazarette's forward
// face (z), work a working boat's well (painted capping, no winches), dark a varnished well (the yacht), front a board
// across the forward end (her house is further forward).
// bench: the bigger boats' cockpit seats, the backrest's outer face at most this far out (m; it follows the hull in aft);
// benchTo: where the seats end forward when not at the well's end (the galley's smoker stands on the side deck at z -0.74).
export const COCKPIT = {
  sloop: { aft: -2.9, laz: -2.62 },   // (her bait box stands on deck aft of the well)
  cutter: { aft: -2.97, laz: -2.6, bench: 1.07 },
  schooner: { aft: -3.0, laz: -2.6, bench: 1.12, benchTo: -1.03 },
  classic: { aft: -3.0, laz: -2.6, bench: 1.16, benchTo: -1.03 },
  ketch: { aft: -3.0, laz: -2.6, bench: 1.16, benchTo: -1.03 },
  brig: { aft: -3.0, laz: -2.6 },
  barque: { aft: -3.0, laz: -2.6 },   // (the barque's, G.lift higher still)   // (the brigantine's well stands G.lift higher with her deck: every height below adds it)
  yacht: { aft: -2.9, laz: -2.62, dark: true, race: true },   // (her stern rail comes down just aft of the well; race: self-tailing winches)
  smack: { aft: -3.0, laz: -2.6, work: true, bench: 1.1, benchTo: -1.03 },
  lugger: { aft: -3.0, laz: -2.6, fwd: -0.45, work: true, front: true },
};
const WELL = { x: HELM.coamX, t: HELM.coamW, top: HELM.coamTop, cap: 0.025, capW: 0.09, lazTop: 0.8, solePly: 0.012, nSeg: 6, winch: -0.95 };
const BENCH = { side: 0.3, back: 0.05, backH: 0.24, min: 0.18, seat: 0.004 };   // the side deck kept outboard of the backrest, its thickness, its height over the seat, the narrowest seat drawn, the seat top under the coaming cap
const CREW_ROD_Z = -2.35;   // crew.js: the hand at the stern rod stands here, in the well forward of the lazarette
const SOLE_DECK = 1;   // the sole and the lids carry the deck plank flag (ship.js hull material): planks for nothing

/** Which cockpit a boat has (null: her own builder draws it: the catamaran, the junk, the small open boats). */
export function cockpitKey(G) {
  if (!G || G.small || G.cat || G.junk) return null;
  if (G.yacht) return 'yacht'; if (G.brig) return 'brig'; if (G.barque) return 'barque'; if (G.ketch) return 'ketch'; if (G.smack) return 'smack'; if (G.lugger) return 'lugger';
  return ['sloop', 'cutter', 'schooner', 'classic'][G.tier] || null;
}

/** The well's plan for a boat: { key, P, aft, fwd, xi (the coamings' outer face), top, laz } or null. */
export function cockpitPlan(G, K) {
  const key = cockpitKey(G); if (!key) return null;
  const P = COCKPIT[key], L = G.lift || 0, sb = seatBox(0.78 + L), houseAft = G.houses.length ? Math.min(...G.houses.map((h) => h.z0)) : -0.45;
  const fwd = P.fwd ?? Math.min(-0.45, houseAft) - 0.02;
  return { key, P, L, aft: P.aft, fwd, xi: WELL.x + WELL.t / 2, top: WELL.top + L, laz: Math.min(P.laz, sb.z0 - 0.02, CREW_ROD_Z - 0.25), seat: sb };
}

/** The cockpit seat at z on a bigger boat: { x0 (its front edge, the coaming's outer face), x1 (the backrest's inner face),
 *  top } or null (no seat there, or a boat without them). ship.js stands the livewell and the ice chest on it. */
export function cockpitBench(G, K, z) {
  const key = cockpitKey(G), P = key && COCKPIT[key]; if (!P || !P.bench) return null;
  const pl = cockpitPlan(G, K); if (z < pl.aft || z > (P.benchTo ?? pl.fwd)) return null;
  const xi = pl.xi, x1 = Math.min(P.bench, deckW(G, z) - BENCH.side) - BENCH.back;
  return x1 - xi >= BENCH.min ? { x0: xi, x1, top: WELL.top } : null;
}

// A box with the deck plank flag (B.box has none).
const slab = (B, w, h, d, col, x, y, z, ry = 0, deck = 0) => B.geo(new THREE.BoxGeometry(w, h, d), col, B.at(x, y, z, 0, ry, 0), deck);

/** The cockpit into the hull batch B. G: ship.js RIG entry, K: ship.js KIT. Returns the plan (null if this boat has none). */
export function buildCockpit(B, G, K) {
  const pl = cockpitPlan(G, K); if (!pl) return null;
  const { C, V } = K, dy = K.deckHeight, { P, aft, fwd, xi, top, laz } = pl, n = WELL.nSeg, xin = WELL.x - WELL.t / 2;
  const wall = P.dark ? C.trim : C.cabin, cap = P.work ? C.margin : C.trim;
  B.tag('cockpit');
  // The sole: a planked floor over the deck between the well's sides.
  const up = V(0, 1, 0);
  for (let k = 0; k < n; k++) {
    const za = lerp(aft, fwd, k / n), zb = lerp(aft, fwd, (k + 1) / n), ya = dy(za) + WELL.solePly, yb = dy(zb) + WELL.solePly;
    B.quad(V(xin, ya, za), V(xin, yb, zb), V(-xin, yb, zb), V(-xin, ya, za), C.margin, up, up, up, up, SOLE_DECK);
  }
  // The well's sides (the coamings helmseats.js's seat stands on) under a varnished capping that stands a little proud.
  const y0 = Math.min(dy(aft), dy(fwd)) - 0.03, yc = top - WELL.cap;
  for (const sx of [1, -1]) {
    B.box(WELL.t, yc - y0, fwd - aft, wall, sx * WELL.x, (yc + y0) / 2, (aft + fwd) / 2);
    B.box(WELL.capW, WELL.cap, fwd - aft + 0.06, cap, sx * (xi - WELL.capW / 2), top - WELL.cap / 2, (aft + fwd) / 2);   // (proud inboard only: the side decks' gear stands against the coamings' outer faces)
  }
  // The after end: the coaming across the stern (low enough for the tiller to swing over it), and the lazarette locker.
  B.box(2 * xi, yc - y0, 0.06, wall, 0, (yc + y0) / 2, aft - 0.03);
  B.box(2 * xi, WELL.cap, WELL.capW, cap, 0, top - WELL.cap / 2, aft - 0.03 + (WELL.capW - 0.06) / 2);
  { const ly0 = dy(laz) - 0.02, yl = WELL.lazTop + pl.L;
    B.box(2 * xin, yl - ly0, laz - aft, wall, 0, (yl + ly0) / 2, (aft + laz) / 2);                                  // the locker
    slab(B, 2 * xin - 0.06, 0.02, laz - aft - 0.06, C.trim, 0, yl + 0.01, (aft + laz) / 2, 0, SOLE_DECK);          // its lid
    B.box(2 * xin, 0.03, 0.03, cap, 0, yl + 0.005, laz + 0.005); }                                                  // the lid's front edge
  if (P.front) {   // the forward end: a board across (her house is further forward)
    B.box(2 * xin, yc - y0, 0.05, wall, 0, (yc + y0) / 2, fwd + 0.025);
    B.box(2 * xi, WELL.cap, WELL.capW, cap, 0, top - WELL.cap / 2, fwd + 0.025);
  }
  if (P.bench) buildBenches(B, G, K, pl, wall, cap);
  if (!P.work) for (const sx of [1, -1]) {   // sheet winches on the coaming tops (the upgrade's bigger drum stands in the same place)
    if (P.race) {   // a racing yacht's self-tailing winch: a base flange, the drum, the tailer's jaws and the top cap (under 1 m, decks-node)
      const x = sx * WELL.x, z = WELL.winch, cy = (r0, r1, h, y, col) => B.geo(new THREE.CylinderGeometry(r1, r0, h, 12), col, B.at(x, top + y, z));
      cy(0.08, 0.076, 0.02, 0.01, C.dark); cy(0.07, 0.058, 0.08, 0.06, C.metal); cy(0.076, 0.076, 0.022, 0.111, C.dark); cy(0.064, 0.048, 0.024, 0.134, C.metal);
      continue;
    }
    B.geo(new THREE.CylinderGeometry(0.055, 0.07, 0.12, 8), C.metal, B.at(sx * WELL.x, top + 0.06, WELL.winch));
    B.box(0.16, 0.035, 0.05, C.dark, sx * WELL.x, top + 0.135, WELL.winch);
  }
  return pl;
}

// The seats each side of the well on the bigger boats: a planked seat from the coaming outboard to a backrest coaming that
// follows the hull in aft (painted inside, varnished cap), closed at the forward end; the stern coaming runs across under the
// tiller's swing to meet them. Drawn as quads along the well so the backrest bends with the hull.
function buildBenches(B, G, K, pl, wall, cap) {
  const { V } = K, dy = K.deckHeight, { aft, xi, top } = pl, fwd = pl.P.benchTo ?? pl.fwd, n = 8, ys = top - BENCH.seat, yt = top + BENCH.backH;
  const X = (z) => Math.min(pl.P.bench, deckW(G, z) - BENCH.side);   // the backrest's outer face
  const ok = (z) => X(z) - BENCH.back - xi >= BENCH.min;
  let z0 = aft; while (z0 < fwd && !ok(z0)) z0 += 0.05;
  if (z0 >= fwd - 0.3) return;
  const up = V(0, 1, 0), N = (x, z) => V(x, 0, z).normalize(), yc = top - WELL.cap;
  for (const sx of [1, -1]) {
    const m = (x, y, z) => V(sx * x, y, z), out = N(sx, 0), inn = N(-sx, 0);
    // From the stern coaming to the seat's after end the backrest is a low coaming along the hull (no seat there).
    const spans = z0 > aft + 0.02 ? [[aft, z0, 3, false], [z0, fwd, 8, true]] : [[aft, fwd, 8, true]];
    for (const [s0, s1, n, seat] of spans) for (let k = 0; k < n; k++) {
      const za = lerp(s0, s1, k / n), zb = lerp(s0, s1, (k + 1) / n), xa = X(za), xb = X(zb), ia = xa - BENCH.back, ib = xb - BENCH.back;
      const sl = (xb - xa) / (zb - za), no = N(sx, -sl), ni = N(-sx, sl), ya = Math.min(dy(za), dy(zb)) - 0.03, h = seat ? yt : yc;
      if (seat) B.quad(m(xi - 0.01, ys, za), m(xi - 0.01, ys, zb), m(ib, ys, zb), m(ia, ys, za), C_(K, 'margin'), up, up, up, up, SOLE_DECK);   // the seat
      B.quad(m(ia, ya, za), m(ib, ya, zb), m(ib, h, zb), m(ia, h, za), wall, ni, ni, ni, ni);                                                 // the backrest, inside
      B.quad(m(xa, ya, za), m(xa, h, za), m(xb, h, zb), m(xb, ya, zb), wall, no, no, no, no);                                                 // and outside, down to the deck
      B.quad(m(ia - 0.012, h, za), m(ia - 0.012, h, zb), m(xb + 0.012, h, zb), m(xa + 0.012, h, za), cap, up, up, up, up);                    // its varnished cap
      B.quad(m(ia - 0.012, h - 0.025, za), m(ia - 0.012, h, za), m(ia - 0.012, h, zb), m(ia - 0.012, h - 0.025, zb), cap, inn, inn, inn, inn);
      B.quad(m(xa + 0.012, h, za), m(xa + 0.012, h - 0.025, za), m(xb + 0.012, h - 0.025, zb), m(xb + 0.012, h, zb), cap, out, out, out, out);
    }
    // The ends: the seat's end boards and the backrest's ends (forward, and where the seat begins aft); the stern coaming runs
    // across to the backrest under the tiller's swing.
    for (const [z, f] of [[fwd, 1], [z0, -1]]) {
      const xo = X(z), xb = xo - BENCH.back, nz = V(0, 0, f), y0 = dy(z) - 0.03, zz = z + f * 0.001;
      B.quad(m(xi, y0, zz), m(xb, y0, zz), m(xb, ys, zz), m(xi, ys, zz), wall, nz, nz, nz, nz);
      B.quad(m(xb, f > 0 ? y0 : yc, zz), m(xo, f > 0 ? y0 : yc, zz), m(xo, yt, zz), m(xb, yt, zz), wall, nz, nz, nz, nz);
    }
    { const y0 = dy(aft) - 0.03, xo = X(aft);
      B.box(xo - xi, yc - y0, 0.06, wall, sx * (xi + xo) / 2, (yc + y0) / 2, aft - 0.03);
      B.box(xo - xi, WELL.cap, WELL.capW, cap, sx * (xi + xo) / 2, top - WELL.cap / 2, aft - 0.03 + (WELL.capW - 0.06) / 2); }
  }
}
const C_ = (K, k) => K.C[k] || K.C.trim;
// The deck's half breadth inside the rail at z (the RIG entry's deck table, what the crew walk on).
function deckW(G, z) { const d = G.deck, n = d.Z.length; if (z <= d.Z[0]) return d.W[0]; for (let i = 1; i < n; i++) if (z <= d.Z[i]) return lerp(d.W[i - 1], d.W[i], (z - d.Z[i - 1]) / (d.Z[i] - d.Z[i - 1])); return d.W[n - 1]; }

/** The cockpit's near-only gear into D: drains in the sole, a cleat on each coaming aft, the lazarette's hasp. */
export function buildCockpitDetail(D, G, K) {
  const pl = cockpitPlan(G, K); if (!pl) return null;
  const { C } = K, dy = K.deckHeight, { aft, top, laz } = pl, xin = WELL.x - WELL.t / 2;
  D.tag('cockpit');
  for (const sx of [1, -1]) {
    const zc = aft + 0.42, x = sx * WELL.x;   // a cleat on each coaming aft, for the sheets
    D.box(0.035, 0.025, 0.17, C.dark, x, top + 0.035, zc); D.box(0.03, 0.025, 0.035, C.dark, x, top + 0.0125, zc - 0.05); D.box(0.03, 0.025, 0.035, C.dark, x, top + 0.0125, zc + 0.05);
    D.geo(new THREE.CylinderGeometry(0.03, 0.03, 0.006, 8), C.dark, D.at(sx * (xin - 0.08), dy(laz + 0.08) + WELL.solePly + 0.004, laz + 0.08));   // the drains in the sole's after corners
  }
  D.box(0.14, 0.006, 0.03, C.brass, 0, WELL.lazTop + pl.L + 0.023, laz - 0.04);   // the lazarette lid's hasp
  return pl;
}

function lerp(a, b, t) { return a + (b - a) * t; }
