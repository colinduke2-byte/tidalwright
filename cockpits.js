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
// side decks just outboard of them. So the well is not widened and nothing is built on the side decks.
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
export const COCKPIT = {
  sloop: { aft: -2.9, laz: -2.62 },   // (her bait box stands on deck aft of the well)
  cutter: { aft: -2.97, laz: -2.6 },
  schooner: { aft: -3.0, laz: -2.6 },
  classic: { aft: -3.0, laz: -2.6 },
  ketch: { aft: -3.0, laz: -2.6 },
  brig: { aft: -3.0, laz: -2.6 },   // (the brigantine's well stands G.lift higher with her deck: every height below adds it)
  yacht: { aft: -2.9, laz: -2.62, dark: true },   // (her stern rail comes down just aft of the well)
  smack: { aft: -3.0, laz: -2.6, work: true },
  lugger: { aft: -3.0, laz: -2.6, fwd: -0.45, work: true, front: true },
};
const WELL = { x: HELM.coamX, t: HELM.coamW, top: HELM.coamTop, cap: 0.025, capW: 0.09, lazTop: 0.8, solePly: 0.012, nSeg: 6, winch: -0.95 };
const CREW_ROD_Z = -2.35;   // crew.js: the hand at the stern rod stands here, in the well forward of the lazarette
const SOLE_DECK = 1;   // the sole and the lids carry the deck plank flag (ship.js hull material): planks for nothing

/** Which cockpit a boat has (null: her own builder draws it: the catamaran, the junk, the small open boats). */
export function cockpitKey(G) {
  if (!G || G.small || G.cat || G.junk) return null;
  if (G.yacht) return 'yacht'; if (G.brig) return 'brig'; if (G.ketch) return 'ketch'; if (G.smack) return 'smack'; if (G.lugger) return 'lugger';
  return ['sloop', 'cutter', 'schooner', 'classic'][G.tier] || null;
}

/** The well's plan for a boat: { key, P, aft, fwd, xi (the coamings' outer face), top, laz } or null. */
export function cockpitPlan(G, K) {
  const key = cockpitKey(G); if (!key) return null;
  const P = COCKPIT[key], L = G.lift || 0, sb = seatBox(0.78 + L), houseAft = G.houses.length ? Math.min(...G.houses.map((h) => h.z0)) : -0.45;
  const fwd = P.fwd ?? Math.min(-0.45, houseAft) - 0.02;
  return { key, P, L, aft: P.aft, fwd, xi: WELL.x + WELL.t / 2, top: WELL.top + L, laz: Math.min(P.laz, sb.z0 - 0.02, CREW_ROD_Z - 0.25), seat: sb };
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
  if (!P.work) for (const sx of [1, -1]) {   // sheet winches on the coaming tops (the upgrade's bigger drum stands in the same place)
    B.geo(new THREE.CylinderGeometry(0.055, 0.07, 0.12, 8), C.metal, B.at(sx * WELL.x, top + 0.06, WELL.winch));
    B.box(0.16, 0.035, 0.05, C.dark, sx * WELL.x, top + 0.135, WELL.winch);
  }
  return pl;
}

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
