// Tidewright: deck houses that look built (Phase 8 boat rebuild, "decks"). ship.js buildHouse used to draw four flat walls,
// a lid in three strips and a door as two dark rectangles. Here each house (an entry of G.houses: z0, z1, w, h and its
// flags) gets: a varnished coaming at the foot of the walls with a moulding over it, corner posts, a roof cambered in a
// true arc with its varnished edge, a companionway with washboards in a frame and a sliding hatch on runners under a sea
// hood, front windows in frames on the bigger trunk cabins, and a skylight where the roof has room for one. Hatches (low
// houses) get their coaming and the boards of their cover.
//
// The house's box is unchanged: G.houses is also the cabin's walls (cabins.js), the camera's cut-out (ship.js SHIP_CUT) and
// the deck walker's obstacle, and ship.js roofTop / houseTop (what other gear is placed on) read the same crown. Everything
// goes into the hull's batch B under the house's own tag; panes go to the glass list (the lit glass mesh). No draw calls.
// Hooks: ship.js buildHouse calls buildDeckhouse for every house but the catamaran's and the junk's (their own agents'), and
// buildFittings builds the sloop's trunk cabin through it. Boat space: +z bow, +x port, y up.
import { SURF } from './surface.js';
import * as THREE from 'three';

// ───────────────────────────── Numbers (one table) ─────────────────────────────
export const HOUSE = {
  plinth: 0.12,          // m: the varnished coaming at the foot of the walls
  post: 0.026,           // m: corner post radius
  arc: 6,                // strips in the roof's camber
  door: { w: 0.5, frame: 0.05, boards: 3, gap: 0.008 },                 // the companionway: opening width, frame, washboards
  hatch: { w: 0.56, len: 0.56, runner: 0.3, hood: 0.24 },               // the sliding hatch, its runners' x, the sea hood's length
  front: { minW: 0.5, w: 0.26, h: 0.15, gap: 0.08 },                     // front windows (trunk cabins at least minW wide at the top)
  sky: { minLen: 1.85, len: 0.56, clear: 0.45 },          // a skylight on a long roof, kept clear of busy places
};

// The sliding hatch over a companionway, on its runners under a sea hood. hy: the roof's crown.
function slideHatch(B, C, Hh, hy, z0, roof) {
  const zh = z0 + 0.04;
  for (const sx of [1, -1]) B.box(0.04, 0.05, Hh.len + Hh.hood + 0.08, C.trim, sx * Hh.runner, hy + 0.02, zh + (Hh.len + Hh.hood) / 2);   // the runners
  B.box(Hh.w, 0.04, Hh.len, C.trim, 0, hy + 0.06, zh + Hh.len / 2 - 0.02);                                // the hatch, slid shut
  B.box(Hh.w - 0.06, 0.012, Hh.len - 0.06, roof, 0, hy + 0.083, zh + Hh.len / 2 - 0.02);                    // its painted top
  B.box(0.14, 0.025, 0.025, C.brass, 0, hy + 0.06, zh - 0.035);                                             // the handle
  B.box(Hh.w + 0.14, 0.11, Hh.hood, C.trim, 0, hy + 0.05, zh + Hh.len + Hh.hood / 2);                      // the sea hood over its forward end
  B.box(Hh.w + 0.1, 0.012, Hh.hood - 0.03, roof, 0, hy + 0.11, zh + Hh.len + Hh.hood / 2);
}

/**
 * Build one house into B. h: the G.houses entry; glass: ship.js's glass list; i: its index (tag 'house' + i); K: ship.js KIT;
 * busy: z positions on this roof that something else uses (masts, sheet horses, a stove flue); panes: front windows (2, or 1 in
 * the middle where a chart board hangs to one side of the front: parts2.js). Returns B.
 */
export function buildDeckhouse(B, h, glass, i, K, busy = [], panes = 2) {
  const { C, V } = K, dy = K.deckHeight;
  B.tag('house' + i);
  const { z0, z1, w: wb } = h, wt = h.low ? wb * 0.97 : wb * 0.89, top = h.top ?? dy((z0 + z1) / 2) + h.h, rake = h.low ? 0 : 0.12, tw = top + 0.012;
  const wall = h.low || h.varnish ? C.trim : C.cabin, roof = h.low ? h.tarp || C.cabin : h.roofDark ? C.margin : C.roof || C.stripe;
  const bd = wall === C.cabin && !h.ship ? SURF.boards : 0;   // painted walls are boarded
  const y0 = (z) => dy(z) - 0.02, plinth = h.low ? 0 : Math.min(HOUSE.plinth, h.h * 0.3);
  const xAt = (y, yb) => lerp(wb, wt, (y - yb) / (tw - yb));                       // a side wall's half width at height y
  // Walls: the sides lean in, the front is raked; a varnished coaming band at the foot of each, then the wall's own colour.
  if (h.ship) for (const sx of [1, -1]) for (let k = 0, n = V(sx, 0.12, 0), N = z1 - z0 > 4 ? 7 : 1; k < N; k++) {   // (a long wall in lengths that follow the sheer of the deck, as the joinery on it does: barquehouse.js)
    const za = lerp(z0, z1, k / N), zb = lerp(z0, z1, (k + 1) / N), last = k === N - 1, pa = y0(za) + plinth, pb = y0(zb) + plinth, rk = last ? rake * plinth / (tw - y0(zb)) : 0;
    B.quad(V(sx * wb, y0(za), za), V(sx * wb, y0(zb), zb), V(sx * xAt(pb, y0(zb)), pb, zb - rk), V(sx * xAt(pa, y0(za)), pa, za), C.trim, n, n, n, n);
    B.quad(V(sx * xAt(pa, y0(za)), pa, za), V(sx * xAt(pb, y0(zb)), pb, zb - rk), V(sx * wt, tw, zb - (last ? rake : 0)), V(sx * wt, tw, za), wall, n, n, n, n);
  } else for (const sx of [1, -1]) {
    const n = V(sx, 0.12, 0), pa = y0(z0) + plinth, pb = y0(z1) + plinth;
    const xa = xAt(pa, y0(z0)), xb = xAt(pb, y0(z1)), rk = rake * plinth / (tw - y0(z1));
    if (plinth) B.quad(V(sx * wb, y0(z0), z0), V(sx * wb, y0(z1), z1), V(sx * xb, pb, z1 - rk), V(sx * xa, pa, z0), C.trim, n, n, n, n);
    B.quad(V(sx * xa, pa, z0), V(sx * xb, pb, z1 - rk), V(sx * wt, tw, z1 - rake), V(sx * wt, tw, z0), wall, n, n, n, n, bd);
  }
  const fN = V(0, 0.25, 1).normalize(), aN = V(0, 0, -1);
  { const yb = y0(z1), p = yb + plinth, xp = xAt(p, yb), rk = rake * plinth / (tw - yb);
    if (plinth) B.quad(V(wb, yb, z1), V(-wb, yb, z1), V(-xp, p, z1 - rk), V(xp, p, z1 - rk), C.trim, fN, fN, fN, fN);
    B.quad(V(xp, p, z1 - rk), V(-xp, p, z1 - rk), V(-wt, tw, z1 - rake), V(wt, tw, z1 - rake), wall, fN, fN, fN, fN, bd); }
  { const yb = y0(z0), p = yb + plinth, xp = xAt(p, yb);
    if (plinth) B.quad(V(wb, yb, z0), V(-wb, yb, z0), V(-xp, p, z0), V(xp, p, z0), C.trim, aN, aN, aN, aN);
    B.quad(V(xp, p, z0), V(-xp, p, z0), V(-wt, tw, z0), V(wt, tw, z0), wall, aN, aN, aN, aN, bd); }
  if (plinth) {   // the moulding over the coaming, round the house
    for (const sx of [1, -1]) {
      const a = V(sx * (xAt(y0(z0) + plinth, y0(z0)) + 0.008), y0(z0) + plinth, z0 - 0.008), b = V(sx * (xAt(y0(z1) + plinth, y0(z1)) + 0.008), y0(z1) + plinth, z1 - rake * plinth / (tw - y0(z1)) + 0.008);
      B.rod(a, b, 0.014, 0.014, C.trim, 4);
    }
    const yf = y0(z1) + plinth, xf = xAt(yf, y0(z1)) + 0.008, zf = z1 - rake * plinth / (tw - y0(z1)) + 0.01;
    B.rod(V(xf, yf, zf), V(-xf, yf, zf), 0.014, 0.014, C.trim, 4);
    const ya = y0(z0) + plinth, xa = xAt(ya, y0(z0)) + 0.008;
    B.rod(V(xa, ya, z0 - 0.01), V(-xa, ya, z0 - 0.01), 0.014, 0.014, C.trim, 4);
    // Corner posts: the varnished edges the panels are framed into.
    for (const sx of [1, -1]) {
      B.rod(V(sx * wb, y0(z0), z0), V(sx * wt, tw, z0), HOUSE.post, HOUSE.post, C.trim, 4);
      B.rod(V(sx * wb, y0(z1), z1), V(sx * wt, tw, z1 - rake), HOUSE.post, HOUSE.post, C.trim, 4);
    }
  }
  // The roof: a true arc across (the same crown at the middle as before, so ship.js roofTop still finds it), overhanging,
  // with a varnished edge all round. A varnished roof is laid in planks.
  const rz0 = z0 - 0.07, rz1 = z1 - rake + 0.08, rw = wt + 0.07, crown = h.low ? 0.03 : 0.065, nA = HOUSE.arc;
  const ry = (x) => top + 0.02 + crown * (1 - (x / rw) ** 2), planks = h.roofDark ? 1 : SURF.canvas;   // (a painted roof is laid with canvas)
  for (let k = 0; k < nA; k++) {
    const xa = rw - (2 * rw * k) / nA, xb = rw - (2 * rw * (k + 1)) / nA, ya = ry(xa), yb = ry(xb);
    const na = V(2 * crown * xa / (rw * rw), 1, 0).normalize(), nb = V(2 * crown * xb / (rw * rw), 1, 0).normalize();
    B.quad(V(xa, ya, rz0), V(xa, ya, rz1), V(xb, yb, rz1), V(xb, yb, rz0), roof, na, na, nb, nb, planks);
    // Its ends, closed from the edging up to the camber (from the helm you looked in under the roof at the back of the wall).
    for (const [z, nz] of [[rz0, -1], [rz1, 1]]) { const n = V(0, 0, nz), a = V(xa, top, z), b = V(xb, top, z), c = V(xb, yb, z), d = V(xa, ya, z);
      if (nz < 0) B.quad(a, b, c, d, C.trim, n, n, n, n); else B.quad(b, a, d, c, C.trim, n, n, n, n); }
  }
  for (const sx of [1, -1]) B.box(0.035, 0.05, rz1 - rz0, C.trim, sx * rw, top, (rz0 + rz1) / 2);
  B.box(rw * 2, 0.05, 0.035, C.trim, 0, top, rz0); B.box(rw * 2, 0.05, 0.035, C.trim, 0, top, rz1);
  if (h.low && h.tarp) return B;   // (the barque's, under tarpaulins: barquehouse.js)
  if (h.low) {   // a hatch: the boards of its cover, edge to edge across, and a lifting ring at each end
    const yc = ry(0) + 0.002, nb = Math.max(2, Math.round((rz1 - rz0) / 0.3));
    for (let k = 1; k < nb; k++) B.box(rw * 1.6, 0.006, 0.012, C.dark, 0, yc, lerp(rz0, rz1, k / nb));
    return B;
  }
  const H = HOUSE;
  if (h.ship) { if (h.dog && h.slide !== false) slideHatch(B, C, H.hatch, ry(0), z0, roof); return B; }   // (the barque's houses: their doors, windows and skylight are barquehouse.js's)
  if (h.door) {   // the companionway: a frame in the after face, three washboards in it, a sliding hatch on runners, a sea hood
    const dh = h.doorH ?? (h.dog ? 0.68 : 0.44), yc = top - 0.05 - dh / 2, D = H.door, z = z0 - 0.012;
    B.box(D.w, dh, 0.022, C.dark, 0, yc, z + 0.004);                                                        // the opening, dark behind the boards
    for (const sx of [1, -1]) B.box(D.frame, dh + 0.03, 0.04, C.trim, sx * (D.w / 2 + D.frame / 2 - 0.01), yc + 0.015, z - 0.008);   // its frame
    B.box(D.w + 2 * D.frame, 0.035, 0.05, C.trim, 0, yc - dh / 2 - 0.004, z - 0.01);                       // the sill
    const bh = (dh - (D.boards + 1) * D.gap) / D.boards;
    for (let k = 0; k < D.boards; k++) B.box(D.w - 0.03, bh, 0.02, k % 2 ? C.margin : C.trim, 0, yc - dh / 2 + D.gap + bh / 2 + k * (bh + D.gap), z - 0.014);   // the washboards
    const hy = ry(0), Hh = H.hatch;
    if (h.slide !== false) {   // (slide false: a door you walk through upright, no hatch over it)
      slideHatch(B, C, Hh, hy, z0, roof);
    }
  }
  // Front windows: two panes in varnished frames in the raked front of a trunk cabin wide enough (a doghouse has its own).
  if (!h.dog && panes && wt >= H.front.minW && h.h >= 0.45) {
    const F = H.front, yw = top - 0.04 - F.h / 2 - 0.05, yb = y0(z1), f = (yw - yb) / (tw - yb), lean = Math.atan(rake / (tw - yb)), zf = z1 - rake * f;
    for (const sx of panes > 1 ? [1, -1] : [0]) {
      const x = sx * (F.gap / 2 + F.w / 2);
      B.box(F.w + 0.05, F.h + 0.05, 0.018, C.trim, x, yw, zf + 0.004, -lean, 0, 0);
      glass.push([x, yw, zf + 0.015, 7, -lean, F.w, F.h]);
    }
  }
  if (h.dog) {   // a doghouse: big panes in the sides and the fore face, in varnished frames (as before)
    const yb = dy((z0 + z1) / 2) - 0.02, yw = top - 0.25, f = (yw - yb) / (tw - yb), lean = Math.atan((wb - wt) / (tw - yb)), leanF = Math.atan(rake / (tw - yb));
    for (const sx of [1, -1]) for (const zc of [z0 + 0.4, z1 - 0.5]) {
      const x = sx * lerp(wb, wt, f);
      B.box(0.018, 0.33, 0.5, C.trim, x + sx * 0.003, yw, zc, 0, 0, sx * lean); glass.push([x + sx * 0.014, yw, zc, 6, sx * lean, 0.42, 0.25]);
    }
    for (const sx of [1, -1]) {
      const x = sx * wt * 0.5, zf = z1 - rake * f;
      B.box(wt * 0.72, 0.33, 0.018, C.trim, x, yw, zf + 0.003, -leanF, 0, 0); glass.push([x, yw, zf + 0.014, 7, -leanF, wt * 0.72 - 0.08, 0.25]);
      // no companionway: a pane in the aft face (starboard: the lifebuoy hangs to port), so it reads as a window and not a door
      if (!h.door && sx < 0) { B.box(wt * 0.72, 0.33, 0.018, C.trim, x, yw, z0 - 0.003); glass.push([x, yw, z0 - 0.014, 7, 0, wt * 0.72 - 0.08, 0.25]); }
    }
  }
  // A skylight: the one the house was given (h.sky), or one where a long roof has a clear stretch, kept clear of masts, sheet
  // horses and the stove's flue. A varnished box, two lit panes, brass guard bars.
  let sky = h.sky ?? null;
  if (sky == null && !h.dog && z1 - z0 >= H.sky.minLen) {
    const S = H.sky, a = z0 + (h.door ? H.hatch.len + H.hatch.hood + 0.12 : 0.2) + S.len / 2, b = z1 - rake - 0.3 - S.len / 2;
    for (let k = 0; k <= 8 && b >= a; k++) {
      const z = lerp(a, b, k / 8), d = Math.min(9, ...busy.map((q) => Math.abs(q - z)));
      if (d >= S.clear && (sky == null || Math.abs(z - (a + b) / 2) < Math.abs(sky - (a + b) / 2))) sky = z;
    }
  }
  if (sky != null) {
    const y = ry(0);
    B.box(0.66, 0.11, 0.52, C.trim, 0, y + 0.03, sky);
    B.box(0.7, 0.02, 0.56, C.trim, 0, y + 0.085, sky);                                                       // its capping
    for (const sx of [1, -1]) { glass.push([sx * 0.16, y + 0.092, sky, 5]); for (const dz of [-0.1, 0.1]) B.rod(V(sx * 0.02, y + 0.115, sky + dz), V(sx * 0.31, y + 0.115, sky + dz), 0.006, 0.006, C.brass, 3); }
    B.box(0.03, 0.02, 0.5, C.trim, 0, y + 0.1, sky);                                                         // the ridge between the panes
  }
  // Portholes: bronze rims on the sides, a dark recess round the lit glass.
  for (const z of h.ports || []) for (const sx of [1, -1]) {
    const y = h.portY ?? top - 0.21, x = sx * (lerp(wb, wt, h.portFit ? Math.min(1, Math.max(0, (y - (top - h.h)) / h.h)) : 0.62) + 0.006);   // (portFit: on the wall where the port is, for a tall house)
    B.geo(new THREE.CylinderGeometry(0.135, 0.135, 0.03, 10), C.brass, B.at(x, y, z, 0, 0, Math.PI / 2 + sx * 0.12));
    B.geo(new THREE.CylinderGeometry(0.155, 0.155, 0.012, 10), C.trim, B.at(x - sx * 0.008, y, z, 0, 0, Math.PI / 2 + sx * 0.12));   // a varnished backing ring
    if (!h.noPortGlass) glass.push([x + sx * 0.002, y, z, sx]);
  }
  return B;
}

// ───────────────────────────── Deck furniture ─────────────────────────────
export const FURN = {
  windlass: { minL: 9.5, r: 0.085, len: 0.5, cheek: [0.1, 0.4, 0.24], gap: 0.31 },   // the barrel windlass on the bigger boats (L m and up)
  bitts: { minL: 9, post: 0.09, h: 0.28, apart: 0.22, x: 0.34, minX: 0.3, back: 1.25 },       // a pair of mooring bitts each side of the samson post (back m from the bow; the side decks forward are the parts')
  king: 0.17,                                                                         // m: the king plank's width (times her plank scale)
  scupper: { every: 1.3, w: 0.13, h: 0.035 },                                         // slots in the foot of the bulwark
};
const furnKey = (G) => !G || G.small || G.cat || G.junk || G.yacht ? null : true;

/**
 * The foredeck's windlass for a boat of FURN.windlass.minL and up: a barrel with whelps between two heavy cheeks (the
 * bitts), a gypsy at each end, a pawl post and the brake levers. Built into B at (0, y, z), tag 'windlass'. Returns false
 * if this boat keeps the plain one (ship.js draws that).
 */
export function buildWindlass(B, G, K, z, y) {
  if (!furnKey(G) || G.L < FURN.windlass.minL) return false;
  const { C, V } = K, W = FURN.windlass, s = Math.min(1.25, G.L / 12), r = W.r * s, half = Math.min(W.gap * s, K.deckEdge(z) - 0.12 - 0.16 * s);   // (narrower where the bow is: clear of the bulwark)
  B.tag('windlass');
  B.geo(new THREE.CylinderGeometry(r, r, 2 * half - 0.02, 8), C.dark, B.at(0, y + 0.17 * s, z, 0, 0, Math.PI / 2));             // the barrel
  for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; B.box(2 * half - 0.12, 0.025, 0.035, C.trim, 0, y + 0.17 * s + Math.cos(a) * (r + 0.006), z + Math.sin(a) * (r + 0.006), a, 0, 0); }   // its whelps
  for (const sx of [1, -1]) {
    B.geo(new THREE.CylinderGeometry(r * 1.1, r * 1.45, 0.1, 8), C.metal, B.at(sx * (half + 0.09 * s), y + 0.17 * s, z, 0, 0, sx * Math.PI / 2));   // the gypsy outboard of each cheek
    const [cw, ch, cd] = W.cheek;
    B.box(cw * s, ch * s, cd * s, C.trim, sx * half, y + ch * s / 2, z);                                     // the cheek
    B.box(cw * s + 0.03, 0.035, cd * s + 0.03, C.trim, sx * half, y + ch * s + 0.017, z);                    // its cap
    B.rod(V(sx * (half + 0.07 * s), y + 0.17 * s, z), V(sx * (half + 0.07 * s), y + 0.3 * s, z - 0.42 * s), 0.016, 0.012, C.dark, 5, true);   // the brake lever, stowed aft
  }
  B.box(0.08 * s, 0.34 * s, 0.08 * s, C.trim, 0, y + 0.17 * s, z + 0.2 * s);                                // the pawl post forward of the barrel
  B.box(0.06, 0.03, 0.12 * s, C.metal, 0, y + 0.3 * s, z + 0.13 * s);                                        // the pawl on the barrel
  B.box(2 * half, 0.05, 0.05, C.trim, 0, y + 0.03, z - 0.12 * s); B.box(2 * half, 0.05, 0.05, C.trim, 0, y + 0.03, z + 0.12 * s);   // the bed under it
  return true;
}

/** Deck furniture of the larger hulls into the hull batch B and the near-only batch D: the king plank, mooring bitts, scuppers. */
export function buildDeckFurniture(B, D, G, K) {
  if (!furnKey(G)) return;
  const { C, V } = K, dy = K.deckHeight, dk = K.dk, bow = G.bow;
  // The king plank down the middle of the foredeck, from the forward house to the stem.
  const za = Math.max(-0.4, ...G.houses.map((h) => h.z1)) + 0.05, zb = bow - 0.55, up = V(0, 1, 0), kw = FURN.king * dk / 2;
  B.tag('deck');
  for (let k = 0, n = Math.max(2, Math.round((zb - za) / 1.2)); k < n; k++) {
    const a = lerp(za, zb, k / n), b = lerp(za, zb, (k + 1) / n);
    B.quad(V(kw, dy(a) + 0.006, a), V(kw, dy(b) + 0.006, b), V(-kw, dy(b) + 0.006, b), V(-kw, dy(a) + 0.006, a), C.margin, up, up, up, up, K.plank ?? dk);
  }
  // Mooring bitts: a pair of posts each side of the samson post, with a bar between them (the sloop has her cleats).
  if (G.L >= FURN.bitts.minL) {
    const F = FURN.bitts, z = bow - F.back;
    B.tag('cleats');
    for (const sx of [1, -1]) {
      const xa = Math.min(F.x, K.deckEdge(z + F.apart / 2 + F.post) - 0.14), x = sx * xa, y = dy(z);   // (inboard of the bulwark where the bow narrows)
      if (xa < F.minX) continue;   // no room beside the chain where her bow is fine (the classic)
      for (const dz of [-F.apart / 2, F.apart / 2]) { B.box(F.post, F.h, F.post, C.trim, x, y + F.h / 2, z + dz); B.box(F.post + 0.025, 0.03, F.post + 0.025, C.trim, x, y + F.h + 0.015, z + dz); }
      B.box(0.04, 0.04, F.apart + 0.08, C.dark, x, y + F.h * 0.6, z);
    }
  }
  // Scuppers: dark slots in the foot of the bulwark each side, where the deck drains.
  const S = FURN.scupper;
  D.tag('deck');
  for (let z = -2.2; z < bow - 1.6; z += S.every) for (const sx of [1, -1]) D.box(0.025, S.h, S.w, C.dark, sx * (K.deckEdge(z) + 0.004), dy(z) + S.h / 2 + 0.004, z);
}

function lerp(a, b, t) { return a + (b - a) * t; }
