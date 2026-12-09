// Tidewright: the cockpit of every decked keelboat (Phase 8 boat rebuild, "decks"). Before this every boat had the sloop's
// 1.4 m tray: two 0.2 m coamings and a thwart, at the same place on a 7 m sloop and a 15 m ketch. Now each boat has a well
// sized for her round the helm seat and foot grating of helmseats.js: a planked sole, the well's sides painted inside (the
// old coamings, which the helm seat board still stands on), cockpit seats each side as wide as her side decks allow, outer
// varnished coamings with a capping (no higher above the side deck than a real coaming), a lazarette locker under the after end with the tiller swinging over it, winches
// on the coaming tops and, near only, locker lids, drains and cleats.
//
// How it fits in (smallest hooks): ship.js buildFittings (the sloop) and buildBigFittings (every other decked keelboat but
// the junk, which keeps her own) call buildCockpit(B, G, K) on the hull's batch; buildDetails and buildBigDetails call
// buildCockpitDetail(D, G, K) on the near-only batch. No draw calls, no materials: everything is in those two batches.
// Nothing here sails the boat. The captain group is never moved: its place and the seat's come from helmseats.js.
// Boat space: +z bow, +x port, y up. Tags: everything is 'cockpit' (tests/ship/clip.mjs knows what may touch it).
import * as THREE from 'three';
import { HELM, seatBox } from './helmseats.js';

// ───────────────────────────── Numbers (one table) ─────────────────────────────
// Per boat: aft / fwd the well's ends (z; fwd defaults to the after face of the first house), bench the seat's width
// outboard of the well side, side the least side deck left outboard of the outer coaming, coam the outer coaming's height
// above the seats (the seats are WELL.seat above the captain group's foot grating; the helm seat board stands higher), winch the z of the sheet winches on the coaming tops (null: none), work a plain working cockpit (no
// winches, painted coaming), front a board across the forward end (the house is further forward).
export const COCKPIT = {
  sloop: { aft: -2.95, bench: 0.24, side: 0.1, coam: 0.13, winch: [-0.95] },
  cutter: { aft: -2.95, bench: 0.34, side: 0.18, coam: 0.15, winch: [-0.95, -1.55] },
  schooner: { aft: -2.95, bench: 0.38, side: 0.24, coam: 0.16, winch: [-0.95, -1.55] },
  classic: { aft: -2.95, bench: 0.42, side: 0.28, coam: 0.17, winch: [-1.0] },
  ketch: { aft: -2.95, bench: 0.42, side: 0.28, coam: 0.17, winch: [-1.0] },
  yacht: { aft: -2.95, bench: 0.3, side: 0.16, coam: 0.12, winch: [-0.95, -1.6], dark: true },
  smack: { aft: -2.95, bench: 0.3, side: 0.26, coam: 0.1, winch: null, work: true },
  lugger: { aft: -2.95, fwd: -0.45, bench: 0.3, side: 0.24, coam: 0.1, winch: null, work: true, front: true },
};
const WELL = { x: HELM.coamX, t: HELM.coamW, slat: 0.03, seat: 0.2, lazTop: 0.84, solePly: 0.012, nSeg: 6 };   // seat: m above the grating's top
const CREW_ROD_Z = -2.35;   // crew.js: the hand at the stern rod stands here, in the well forward of the lazarette
const SOLE_DECK = 1;   // the sole and the seat tops carry the deck plank flag (ship.js hull material): planks for nothing

/** Which cockpit a boat has (null: her own builder draws it: the catamaran, the junk, the small open boats). */
export function cockpitKey(G) {
  if (!G || G.small || G.cat || G.junk) return null;
  if (G.yacht) return 'yacht'; if (G.ketch) return 'ketch'; if (G.smack) return 'smack'; if (G.lugger) return 'lugger';
  return ['sloop', 'cutter', 'schooner', 'classic'][G.tier] || null;
}

/** The well's plan for a boat: { aft, fwd, under (the seat tops' underside), top, xb(z) outer coaming, ctop, laz } or null. */
export function cockpitPlan(G, K) {
  const key = cockpitKey(G); if (!key) return null;
  const P = COCKPIT[key], sb = seatBox(0.78), houseAft = G.houses.length ? Math.min(...G.houses.map((h) => h.z0)) : -0.45;
  const fwd = P.fwd ?? Math.min(-0.45, houseAft) - 0.02, top = 0.78 - HELM.footDown + WELL.seat, under = top - WELL.slat;
  const xi = WELL.x + WELL.t / 2;
  const xb = (z) => Math.max(xi + 0.12, Math.min(xi + P.bench, K.deckEdge(z) - P.side));
  return { key, P, aft: P.aft, fwd, top, under, xi, xb, ctop: top + P.coam, laz: Math.min(sb.z0 - 0.02, CREW_ROD_Z - 0.25), seat: sb };
}

// A box with the deck plank flag (B.box has none).
const slab = (B, w, h, d, col, x, y, z, ry = 0, deck = 0) => B.geo(new THREE.BoxGeometry(w, h, d), col, B.at(x, y, z, 0, ry, 0), deck);

/** The cockpit into the hull batch B. G: ship.js RIG entry, K: ship.js KIT. Returns the plan (null if this boat has none). */
export function buildCockpit(B, G, K) {
  const pl = cockpitPlan(G, K); if (!pl) return null;
  const { C, V } = K, dy = K.deckHeight, { P, aft, fwd, top, under, xi, xb, ctop } = pl, n = WELL.nSeg;
  const wood = P.dark ? C.trim : C.cabin, varn = P.work ? C.cabin : C.trim, seatC = P.work ? C.margin : C.deck;
  B.tag('cockpit');
  // The sole: a planked floor over the deck between the well's sides, its after part under the lazarette.
  const up = V(0, 1, 0);
  for (let k = 0; k < n; k++) {
    const za = lerp(aft, fwd, k / n), zb = lerp(aft, fwd, (k + 1) / n), ya = dy(za) + WELL.solePly, yb = dy(zb) + WELL.solePly, x = xi - WELL.t;
    B.quad(V(x, ya, za), V(x, yb, zb), V(-x, yb, zb), V(-x, ya, za), C.margin, up, up, up, up, SOLE_DECK);
  }
  // The well's sides (the coamings helmseats.js's seat board rests on), up to the underside of the seat tops.
  for (const sx of [1, -1]) {
    const y0 = Math.min(dy(aft), dy(fwd)) - 0.03;
    B.box(WELL.t, under - y0, fwd - aft, wood, sx * WELL.x, (under + y0) / 2, (aft + fwd) / 2);
  }
  // The seats outboard of the well and the outer coamings, in segments that follow the side deck in.
  for (const sx of [1, -1]) for (let k = 0; k < n; k++) {
    const za = lerp(aft, fwd, k / n), zb = lerp(aft, fwd, (k + 1) / n), xa = xb(za), xc = xb(zb), zm = (za + zb) / 2, xm = (xa + xc) / 2;
    const len = Math.hypot(zb - za, xc - xa) + 0.01, ry = sx * Math.atan2(xc - xa, zb - za), w = xm - xi;
    slab(B, w + 0.01, WELL.slat, len, seatC, sx * (xi + w / 2), top - WELL.slat / 2, zm, ry, SOLE_DECK);              // the seat top
    const y0 = dy(zm) - 0.02;
    B.box(0.045, ctop - y0, len, varn, sx * (xm + 0.022), (ctop + y0) / 2, zm, 0, ry, 0);                                   // the outer coaming
    B.box(0.075, 0.025, len, C.trim, sx * (xm + 0.022), ctop + 0.012, zm, 0, ry, 0);                                         // its capping
    B.box(0.02, under - y0, len, C.dark, sx * (xm - 0.012), (under + y0) / 2, zm, 0, ry, 0);                                // the locker's inside face, dark under the seat
  }
  // The after end: the coaming across the stern, and the lazarette locker under the helm seat (the tiller swings over its lid).
  { const xa = xb(aft), y0 = dy(aft) - 0.02, yl = WELL.lazTop, wo = xa + 0.045 - (xi - WELL.t);
    B.box(2 * (xi - WELL.t), yl + 0.025 - y0, 0.06, wood, 0, (yl + 0.025 + y0) / 2, aft - 0.03);   // low in the middle: the tiller swings over it
    for (const sx of [1, -1]) {
      B.box(wo, top + 0.01 - y0, 0.06, varn, sx * (xi - WELL.t + wo / 2), (top + 0.01 + y0) / 2, aft - 0.03);
      B.box(wo + 0.02, 0.025, 0.09, C.trim, sx * (xi - WELL.t + wo / 2), top + 0.022, aft - 0.03);
    }
    const lz = pl.laz, ly0 = dy(lz) - 0.02;
    B.box(2 * (xi - WELL.t) + 0.01, yl - ly0, lz - aft, wood, 0, (yl + ly0) / 2, (aft + lz) / 2);       // the locker under the lid
    slab(B, 2 * (xi - WELL.t) - 0.02, 0.025, lz - aft - 0.04, seatC, 0, yl + 0.012, (aft + lz) / 2, 0, SOLE_DECK);   // its lid
  }
  if (P.front) {   // the forward end: a board across, the bridge deck's face (the house is further forward)
    const y0 = dy(fwd) - 0.02;
    B.box(2 * xi, top - y0, 0.06, wood, 0, (top + y0) / 2, fwd + 0.03);
    B.box(2 * xi + 0.05, 0.025, 0.1, C.trim, 0, top + 0.012, fwd + 0.03);
  }
  // Sheet winches on the outer coamings' capping.
  if (P.winch) for (const z of P.winch) for (const sx of [1, -1]) {
    const x = sx * (xb(z) + 0.022), y = ctop + 0.025;
    B.geo(new THREE.CylinderGeometry(0.05, 0.065, 0.12, 8), C.metal, B.at(x, y + 0.06, z));
    B.geo(new THREE.CylinderGeometry(0.035, 0.035, 0.03, 8), C.dark, B.at(x, y + 0.135, z));
  }
  return pl;
}

/** The cockpit's near-only gear into D: locker lids and finger holes on the seats, drains in the sole, cleats on the coamings. */
export function buildCockpitDetail(D, G, K) {
  const pl = cockpitPlan(G, K); if (!pl) return null;
  const { C } = K, dy = K.deckHeight, { aft, fwd, top, xi, xb, ctop, laz } = pl;
  D.tag('cockpit');
  for (const sx of [1, -1]) {
    const z0 = laz + 0.15, z1 = fwd - 0.2, nL = Math.max(1, Math.round((z1 - z0) / 1.0));
    for (let k = 0; k <= nL; k++) {   // the seat lockers' lid joints and a finger hole in each lid
      const z = lerp(z0, z1, k / nL), w = xb(z) - xi;
      D.box(w - 0.02, 0.004, 0.012, C.dark, sx * (xi + w / 2), top + 0.002, z);
      if (k < nL) { const zc = lerp(z0, z1, (k + 0.5) / nL); D.box(0.07, 0.004, 0.025, C.dark, sx * (xi + (xb(zc) - xi) * 0.55), top + 0.002, zc); }
    }
    const zc = aft + 0.35, x = sx * (xb(zc) + 0.022);   // a cleat on each coaming aft, for the sheets
    D.box(0.04, 0.03, 0.18, C.dark, x, ctop + 0.04, zc); D.box(0.03, 0.025, 0.04, C.dark, x, ctop + 0.03, zc - 0.05); D.box(0.03, 0.025, 0.04, C.dark, x, ctop + 0.03, zc + 0.05);
    D.geo(new THREE.CylinderGeometry(0.03, 0.03, 0.006, 8), C.dark, D.at(sx * (xi - 0.14), dy(laz + 0.08) + 0.016, laz + 0.08));   // the drains in the sole's after corners
  }
  D.box(0.16, 0.006, 0.03, C.brass, 0, 0.84 + 0.028, aft + 0.12);   // the lazarette lid's hasp
  return pl;
}

function lerp(a, b, t) { return a + (b - a) * t; }
