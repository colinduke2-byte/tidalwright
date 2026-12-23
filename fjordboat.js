// Tidewright: the fjord boat (docs/PHASE13.md section 4, Phase 13 task 1.5). Everything that is hers alone.
// ship.js owns every boat (RIG, refitBoatModel, drawExtraRig) and calls in here through small hooks, handing over its own
// helpers as K (ship.js KIT and the small boats' builders), the way outrigger.js and junk.js do. Nothing here sails her: her
// handling is the numbers in FJORDBOAT.yard.tune (shipyard.js TIERS), existing tune keys only, read by ocean.js as for any
// boat. Boat space: +z bow, +x port, y up, waterline y = 0. An original design for the north, not a copy of any one boat.
//
//   The hull: a double-ended open boat of 8.5 m, lapstrake (clinker) planked in nine wide strakes a side, the top one in red
//   ochre, with a high sheer that sweeps up at both ends into a stem and a sternpost that rise above the gunwale. She is one of
//   ship.js's small open boats (RIG small: 'fjordboat'): the stern at STERN_Z and the helm at z -2.15 like every tier, and the
//   sailing reads her lines as it reads the dinghy's. Inside: ribs, floorboards, four thwarts, a fish well amidships with a
//   lid, a cuddy forward under an arched roof, tholes for three pairs of oars.
//   The rig: one mast stepped amidships, held by a forestay and by the halyard led aft as a backstay, and one square sail on a
//   yard. The sail is drawn with the dinghy's lug machinery (ship.js shapeQuadSail, mesh.userData.quad): a square sail braced
//   round lies in the same plane as a boomed sail sheeted to the same angle (the yard is the boom's line carried forward
//   through the mast), so ocean.js's boom angle swings it. quad.square (squareAt below) turns that frame into the square
//   sail's: the cloth hangs forward of the mast on the lee side, the yard braces round no further than BRACE from square
//   while she sails, and with the sail down the yard is lowered along the boat. Nothing of this reaches the sailing.
//   The helm: a side rudder on the starboard quarter on its own stock, turned by a short tiller that comes forward to the
//   helmsman's hand. model.tiller stands on the stock (ship.js), so ocean.js's turn of it turns the rudder about its stock.
//   Oars: rowing.js works three pairs from tholes on the gunwale (FJORDBOAT.row, ROW_TIERS by onFjordTier).
import * as THREE from 'three';

const { lerp, clamp } = THREE.MathUtils;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const FOOT_DOWN = 0.07, SEAT_UP = 0.37;   // ship.js: the seated sailor's soles under his group, and the seat over the sole

// ───────────────────────────── Numbers (one table, for tuning) ─────────────────────────────
const FLOOR = 0.04;
const BRACE = 0.65;   // rad: the yard braces round at most this far from square (it lies at least PI/2 - BRACE off the centre line)
const SWAP = 0.2;     // rad: the boom angle past the middle that takes the yard over to the other side
const RUN0 = 1.2;    // rad: from this boom angle on, as she bears away to a run, the yard comes on round to square
export const FJORDBOAT = {
  id: 'fjordboat',
  // Her lines (ship.js SMALL: stations from the stern to the stem; half beam, sheer, keel, section power). The sheer is low
  // amidships and sweeps up hard at both ends; the sections are a slack V that flares out to a wide gunwale.
  lines: { Z: [-3.3, -3.0, -2.5, -1.7, -0.6, 0.7, 1.9, 3.0, 4.0, 4.7, 5.2],
    B: [0.02, 0.4, 0.75, 0.95, 1.04, 1.05, 1.0, 0.86, 0.6, 0.32, 0.02],
    S: [1.92, 1.42, 1.06, 0.82, 0.67, 0.62, 0.65, 0.77, 1.02, 1.42, 2.0],
    K: [0.45, -0.05, -0.28, -0.4, -0.45, -0.46, -0.45, -0.4, -0.27, -0.02, 0.55],
    P: [0.9, 0.68, 0.5, 0.47, 0.48, 0.5, 0.52, 0.58, 0.68, 0.82, 0.95], bul: 0 },
  floor: FLOOR, sole: FLOOR, seat: FLOOR + SEAT_UP,   // the floorboards, and the top of the thwarts
  mastZ: 1.05, mastTop: 7.2,
  // The square sail in the yard's frame (ship.js boomPivot: on the mast's axis at foot height, footY over the water, turned by
  // the boom angle): z along the yard, + forward. head/foot: half widths; drop: from the yard down to the foot; off: the cloth
  // hangs this far forward of the mast's axis (on the lee side); stow: the yard's height over the water with the sail down.
  sq: { footY: 2.35, drop: 4.2, head: 2.3, foot: 2.55, off: 0.2, stow: 1.42, yardR: 0.055 },
  well: { z0: -1.25, z1: -0.25, w: 0.42, top: 0.4 },   // the fish well amidships: its ends, half width and the top of its lid
  thwarts: [-2.15, 0.1, 1.05, 2.1],                     // the helm's, a rower's, the mast thwart, a rower's
  cuddy: { z0: 2.75, z1: 4.42, rise: 0.36 },            // the cuddy forward: from its aft face to the breasthook, the roof's rise over the sheer
  stem: { up: 0.42, curl: 0.12 }, stern: { up: 0.36, curl: 0.1 },   // the stem and sternpost rise this far over the sheer, curling over at the head
  rudder: { z: -2.55, out: 0.07, head: 0.12, deep: 0.78, chord: [0.24, 0.36], grip: 0.72, hand: [0.3, -0.34] },   // the side rudder on the starboard quarter: see buildSteering (hand: the grip stands this far inboard of the stock and over its head: down to the seated helmsman's chest, still over the gunwale when it is hard over)
  lantern: [0, 2.06, -3.17],                            // her stern light, hung from an iron on the sternpost
  staff: { top: 2.62 },                                 // the ensign staff, stepped in the sternpost's head
  // rowing.js: three pairs of oars from tholes on the gunwale (filled in from her lines by deck(): x and y of each pair), how
  // long they are, and where they lie shipped: fore and aft on the thwarts, side by side, blades forward (rise: rowing.js swings
  // them alongside with the blades a little up, so they come in over her thwarts' ends)
  locks: { x: 0.9, y: 0.75, z: -1.35, len: 3.0, at: [{ z: -1.35 }, { z: 0.55 }, { z: 2.4 }],
    stow: { x: 0.36, y: 0, z: -1.55, dip: 0, rise: 0.05, at: [{ x: 0.36 }, { x: 0.44 }, { x: 0.52 }] } },
  inner: '#a77a4b',     // the inside of the planking: oiled pine
  tar: '#3a2e26',       // tar on the ribs' feet, the rudder's head and the thole blocks
  timber: '#8d6a45',    // thwarts, well, cuddy: weathered pine
  roof: '#6f5a45',      // the cuddy's roof boards
  wool: '#d8cdb5',
  rope: '#b49a6c',
};
const O = FJORDBOAT;

// ship.js SMALL entry: what the small boats' shared code reads of her. tillerAt: where model.tiller stands (the rudder's stock).
const SMALL_NAV_UP = 0.04;
export const SMALL_ENTRY = { lines: O.lines, floor: O.floor, sole: O.sole, seat: O.seat, mastZ: O.mastZ, mastTop: O.mastTop, boomY: O.sq.footY,
  tillerY: 1.1, tillerAt: null, locks: O.locks, navUp: SMALL_NAV_UP };   // navUp: her sidelights stand this much higher, clear of the breasthook's deck

// ship.js RIG entry. masts[0]: the pivot of her sail stands at y on the mast (s, sy: the scale numbers the shared code reads).
// namePlate: her name on the sternpost's after face, [x, y, z, size]. clear 'free': nothing for the yard to lie against.
export const RIG_ENTRY = { small: 'fjordboat', L: 8.5, beamK: 0.8, sprit: 0, heads: [], houses: [], clear: 'free', lantern: O.lantern,
  masts: [{ z: O.mastZ, y: O.sq.footY, s: 0.4, sy: 1, top: O.mastTop, name: 'Square sail' }], locks: O.locks,
  namePlate: [0, 1.14, -3.36, 0.24], compass: [0, O.seat, 0.1, 0.03, 0.75], parts: ['rudder', 'copper', 'lights'] };

// Her paint as built (hulls.js HULLS, registered under her tier by ship.js): oiled pine, a red ochre sheer strake, a tarred bottom.
export const HULL = { name: 'fjordboat', paint: { hull: '#a8743f', stripe: '#8c3423', bottom: '#2e2621', boot: '#7d5a36' } };

// shipyard.js TIERS. stats: measured by tests/yard/polars.mjs --tier=<tierOf('fjordboat')> (14 knots of wind, flat water); heel
// close-hauled for her is at 65 degrees true (at 52 she is in irons and stands upright), measured the same way.
// tune: existing keys only. point: a square sail will not point (her best course to windward is 63 to 65 degrees true); hull, K: fast off
// the wind; punch: she is dry and kind in a steep sea, little checked by it; lee: a shallow keel slips; ground: her rudder's foot.
// regionYard: the north region's own yard sells her (task 2.5), and no other. carries: she takes four in co-op.
export const YARD = { id: 'fjordboat', name: 'Fjord boat', price: 4800, crew: 3, carries: 4, holdK: 1.1, lengthM: 8.5, regionYard: 'north', mastH: 7.35, draught: 0.8, wide: 2.14,
  text: 'An 8.5 metre open boat from the cold north, double-ended and clinker built, with a high sheer that sweeps up at both ends. She sets one square sail on a yard and steers with a side rudder. She is dry and kind in a steep sea and fast with the wind free, but she will not point: about 65 degrees off the wind is her best. She rows well with three pairs of oars, has a small cuddy forward and a fish well amidships, and carries four people and a middling hold.',
  tune: { hull: 1.12, acc: 0.95, turn: 0.9, turnLag: 0.95, flow: 2.5, heel: 0.75, lee: 1.3, knock: 0.85, gale: 0, point: -0.42, ground: 0.8, punch: 0.6 }, K: 1.05,
  stats: { speed: 9.7, turn: 8.2, accel: 4.6, heel: 9 } };
FJORDBOAT.yard = YARD;
// the mangrove canals (mangroves.js BOATS): her beam and the room she needs with her oars out
FJORDBOAT.canal = { name: 'fjord boat', beam: 2.14, room: 7.2 };
FJORDBOAT.slots = [2, 0, 1, 0, 2];   // hull / rig / deck / cabin / work (shipyard.js SLOTS): rudder and copper, lanterns, water casks and a bait tub
// rowing.js ROW_TIERS: three pairs of oars from tholes along her gunwale (z: each pair's station, with the helm at -2.15). She
// rows well: a long light hull, a quick stroke for her size; scaled from the sloop's oars by her tune as the small boats' are.
FJORDBOAT.row = { name: 'oars', pairs: 3, Lo: O.locks.len, inb: 0.62, blade: 1.05, z: O.locks.at.map((a) => a.z), period: 2.5, reach: 0.45, eff: 5.5, thrust: 2.9, c1: 0.3, c2: 0.22, inertia: 1.4,
  yaw: 1.1, yawDamp: 1.0, hull: YARD.tune.hull, acc: YARD.tune.acc, turn: YARD.tune.turn };

// Her tier number is her place in ship.js RIG, which is not known here (boats built side by side merge in any order). ship.js
// tells it with setFjordTier; a module that keeps a table by tier (rowing.js) adds her row with onFjordTier.
let _tier = -1; const _wait = [];
export function setFjordTier(t) { _tier = t; for (const f of _wait.splice(0)) f(t); }
export function onFjordTier(f) { if (_tier >= 0) f(_tier); else _wait.push(f); }
// The stem and the sternpost drawn in one sweep from the keel up to the head (the skin's vertices only; the lines, and the sailing,
// are as they were): each end is drawn in, most just over the forefoot and nothing at the sheer.
const END_Y = 0.42, ENDS = (p) => {
  const f = clamp((p.z - 4.1) / 1.1, 0, 1), a = clamp((-2.75 - p.z) / 0.55, 0, 1); if (!f && !a) return p;
  const k = Math.exp(-Math.pow((p.y - END_Y) / 0.62, 2)); p.z -= 0.3 * f * f * k - 0.2 * a * a * k; return p; };
export const fjordTier = () => _tier;

/**
 * The deck crew.js walks on: the floorboards along the middle, between the helm's feet and the cuddy. ship.js calls it while
 * her lines are the ones in use (L: its sheerAt, beamAt), so the tholes and the rudder's stock are placed from them here.
 */
export function deck(G, L) {
  const lk = O.locks;
  for (const a of lk.at) { a.x = +(L.beamAt(a.z) + 0.005).toFixed(3); a.y = +(L.sheerAt(a.z) + 0.07).toFixed(3); }
  Object.assign(lk, { x: lk.at[0].x, y: lk.at[0].y, z: lk.at[0].z });
  lk.stow.y = O.seat + 0.115;   // (on the mast thwart, the highest, and over the casks, the stores barrel and the bait tub)
  for (const s of lk.stow.at) Object.assign(s, { y: lk.stow.y, z: lk.stow.z });
  const R = O.rudder, x = -(L.beamAt(R.z) + R.out);
  SMALL_ENTRY.tillerAt = [+x.toFixed(3), +(L.sheerAt(R.z) + R.head).toFixed(3), R.z];
  for (const z of ROPE_Z) GW[z] = [L.beamAt(z) - 0.02, L.sheerAt(z) + 0.02];   // (the ropes' ends on her gunwale: drawRopes runs when other lines are in use)
  return { Z: [-3.3, 5.2], Y: [O.floor, O.floor], W: [0.2, 0.2], zmin: -1.8, zmax: 2.4,
    boxes: [{ x: 0.12, z0: O.mastZ - 0.14, z1: O.mastZ + 0.14 }, { x: O.well.w + 0.05, z0: O.well.z0, z1: O.well.z1 }], bench: false };
}

/**
 * ship.js refitBoatModel: her hull, inside, cuddy, mast and gear. B: the hull batch, D: the near detail, R: the rig; up: her
 * parts; glass: lamp glasses for ship.js; K: ship.js KIT and the small boats' builders (buildSmallSkin, slab, girthRow, DRY...).
 */
export function buildFjordBoat(B, D, R, up, glass, G, K) { const g = buildFjordBoatSteps(B, D, R, up, glass, G, K, false); let r; do r = g.next(); while (!r.done); return r.value; }
// The same in parts (Phase 14, ship.js refitBoatModelSteps): a generator that, when fine, yields within her skin (ship.js
// buildSmallSkinSteps) and between the parts after it, and returns what buildFjordBoat returns. The same code runs either way.
export function* buildFjordBoatSteps(B, D, R, up, glass, G, K, fine = true) {
  const { C } = K, f = O.floor, seat = O.seat, mz = O.mastZ, DRY = K.DRY, inX = (z, y) => Math.max(0.02, K.halfBreadth(z, y) - 0.02);
  const bow = G.lines.bow, sh = K.sheerAt, up0 = V(0, 1, 0);
  // The skin: nine lapped strakes a side, the top one red; the inside oiled pine. (Her ends are pointed: the transom the skin
  // draws aft is a sliver the sternpost covers.)
  const skin = yield* K.buildSmallSkinSteps(B, { sub: 4, strakes: 9, lap: 0.022, sheerN: 1, inner: O.inner, thick: 0.02, transom: C.trim, cap: [0.022, 0.045, 0.014], stemL: 0.9, warp: ENDS,
    lapShade: { tone: 0.08, band: 0.3, shadow: 0.62, edge: 0.4 } }, fine);   // (each strake reads from the helm and the chase camera: ship.js buildSmallSkin)
  // The stem and the sternpost: each carried up from the keel past the sheer and curled over at its head (hulls.js counts the stem).
  B.tag('hullsstem');
  const post = (z0, dir, rise, curl, r) => {   // z0: the end of the lines; dir: +1 the bow, -1 the stern
    const s0 = sh(z0), pts = [];
    for (let k = 0; k <= 6; k++) { const u = k / 6, y = s0 - 0.25 + (rise + 0.25) * u, out = dir * (0.012 + 0.05 * Math.sin(Math.PI * 0.5 * u) - curl * Math.max(0, (u - 0.7) / 0.3) ** 2);
      pts.push(V(0, y, z0 + out)); }
    pts.push(V(0, s0 + rise + 0.02, z0 + dir * (0.062 - curl * 1.3)));   // the curl's tip, turned back inboard
    for (let k = 0; k + 1 < pts.length; k++) B.rod(pts[k], pts[k + 1], r * (1 - 0.25 * k / pts.length), r * (1 - 0.25 * (k + 1) / pts.length), C.trim, 6, true);
    return pts;
  };
  const stemPts = post(bow, 1, O.stem.up, O.stem.curl, 0.034), sternPts = post(-3.3, -1, O.stern.up, O.stern.curl, 0.034);
  O.staffAt = sternPts[sternPts.length - 2].clone();   // (buildYard: the ensign flies from the staff's head)
  buildBoss(B, K);
  // the sternpost below the sheer: from the keel up the after end (the skin's own keel strip stops at the stem)
  { const ya = K.keelAt(-3.25) - 0.01, yb = sh(-3.3) - 0.24, N = 5, P = (k) => ENDS(V(0, lerp(ya, yb, k / N), lerp(-3.32, -3.31, k / N))); for (let k = 0; k < N; k++) B.rod(P(k), P(k + 1), 0.03, 0.032, C.trim, 6, k === 0 || k === N - 1); }
  // Breasthook and stern sheets: short decks at each end, following the sheer up.
  B.tag('cap');
  const endDeck = (za, zb, st) => { for (let k = 0; k < st; k++) { const a = lerp(za, zb, k / st), b = lerp(za, zb, (k + 1) / st), y = (z) => sh(z) + 0.004,
    xa = Math.max(0.004, K.beamAt(a) - 0.03), xb = Math.max(0.004, K.beamAt(b) - 0.03);
    B.quad(V(xa, y(a), a), V(xb, y(b), b), V(-xb, y(b), b), V(-xa, y(a), a), C.trim, up0, up0, up0, up0, 1);
    B.quad(V(xa, y(a) - 0.03, a), V(-xa, y(a) - 0.03, a), V(-xb, y(b) - 0.03, b), V(xb, y(b) - 0.03, b), C.trim, V(0, -1, 0), V(0, -1, 0), V(0, -1, 0), V(0, -1, 0), DRY); } };
  endDeck(O.cuddy.z1, bow - 0.04, 5); endDeck(-3.27, -2.92, 3);
  // Two chocks on the breasthook under her sidelights (ship.js draws them navUp over the sheer at bow - 0.42).
  B.tag('fjordnav'); { const z = bow - 0.42, y0 = sh(z) - 0.01, y1 = sh(z) + 0.035 + SMALL_NAV_UP - 0.025;
    for (const sx of [1, -1]) B.box(0.07, y1 - y0, 0.09, C.trim, sx * 0.055, (y0 + y1) / 2, z); }
  // Ribs inside, a forearm apart, with tarred feet; floor timbers under the boards.
  if (fine) yield;
  D.tag('ribs');
  for (let z = -2.85; z < 4.5; z += 0.36) {
    if (z > O.cuddy.z0 + 0.1) continue;   // (dark under the cuddy: none drawn)
    const n = 9, rows = [K.girthRow(z, n), K.girthRow(z + 0.045, n)];
    const In = (k, r, sx) => { const row = rows[k], p = row[r], q0 = row[Math.max(0, r - 1)], q1 = row[Math.min(n, r + 1)], tx = q1.x - q0.x, ty = q1.y - q0.y, l = Math.hypot(tx, ty) || 1;
      const dn = r === n ? 0.045 : 0;   // (each rib stops under the inwale, clear of the oars' looms coming in over the gunwale)
      return V(sx * Math.max(0, p.x - ty / l * 0.05 - dn * 0.3), p.y + tx / l * 0.05 - dn, p.z); };
    for (const sx of [1, -1]) for (let r = 1; r < n; r++) { const m = V(-sx, 0.4, 0).normalize(); D.quad(In(0, r, sx), In(0, r + 1, sx), In(1, r + 1, sx), In(1, r, sx), r < 3 ? O.tar : O.inner, m, m, m, m, DRY); }
  }
  // The floorboards, a little narrower than the bilge.
  B.tag('floor'); K.slab(B, -2.95, 2.8, f, 0.02, (z) => Math.max(0.05, K.halfBreadth(z, f) - 0.05), C.deck, 1, 12);
  // Thwarts: the helm's, two for the rowers, the mast thwart; a post under each, and a knee up to the gunwale at each end.
  B.tag('thwarts');
  for (const z of O.thwarts) { const y = z === mz ? seat + 0.06 : seat, w = z === mz ? 0.14 : 0.11;
    K.slab(B, z - w, z + w, y, 0.035, (q) => inX(q, y - 0.017), O.timber, 1, 1);
    B.box(0.05, y - f - 0.035, 0.05, O.timber, 0, (y + f) / 2 - 0.017, z + (z === mz ? 0.2 : 0)); }
  D.tag('knees');
  for (const z of O.thwarts) { const y = z === mz ? seat + 0.06 : seat; for (const sx of [1, -1]) {
    const x0 = inX(z, y), x1 = Math.max(0.03, K.beamAt(z) - 0.05), ys = sh(z) - 0.03;
    D.rod(V(sx * (x0 - 0.12), y + 0.01, z), V(sx * x1, ys, z), 0.022, 0.018, O.timber, 5, true); } }
  // The fish well amidships: a lidded box on the floor, its lid a seat, two finger holes; water shows through a grating.
  B.tag('fjordwell');
  { const W = O.well, h = W.top - f, zc = (W.z0 + W.z1) / 2, L = W.z1 - W.z0;
    for (const sx of [1, -1]) B.box(0.03, h - 0.03, L, O.timber, sx * (W.w - 0.015), f + (h - 0.03) / 2, zc);
    for (const z of [W.z0 + 0.015, W.z1 - 0.015]) B.box(2 * W.w, h - 0.03, 0.03, O.timber, 0, f + (h - 0.03) / 2, z);
    for (let k = 0; k < 4; k++) B.box(2 * W.w + 0.04, 0.03, L / 4 - 0.012, C.trim, 0, W.top - 0.015, W.z0 + (k + 0.5) * L / 4);   // the lid's boards
    D.tag('fjordwell'); for (const z of [W.z0 + L * 0.3, W.z0 + L * 0.7]) D.box(0.1, 0.006, 0.035, O.tar, 0, W.top + 0.002, z); }   // the finger holes
  // The cuddy forward: an arched roof of boards from gunwale to gunwale, its aft face boarded with a low dark doorway.
  if (fine) yield;
  B.tag('fjordcuddy');
  { const Cd = O.cuddy, N = 8, M = 6, z1 = Cd.z1, roofY = (z, u) => sh(z) + 0.03 + Cd.rise * (1 - u * u) * (0.75 + 0.25 * (1 - (z - Cd.z0) / (z1 - Cd.z0)));
    const P = (i, j, sx, dy = 0) => { const z = lerp(Cd.z0, z1, i / N), u = j / M, b = Math.max(0.01, K.beamAt(z) - 0.035); return V(sx * b * u, roofY(z, u) + dy, z); };
    for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) for (const sx of [1, -1]) {
      const a = P(i, j, sx), b = P(i + 1, j, sx), c = P(i + 1, j + 1, sx), d = P(i, j + 1, sx), n = V(sx * 0.6 * (j / M), 1, 0).normalize(), dn = n.clone().negate();
      B.quad(a, b, c, d, j === 0 ? O.timber : O.roof, n, n, n, n, DRY);
      B.quad(P(i, j, sx, -0.025), P(i, j + 1, sx, -0.025), P(i + 1, j + 1, sx, -0.025), P(i + 1, j, sx, -0.025), O.inner, dn, dn, dn, dn, DRY); }
    // the aft face: boards from the floor to the roof, inside the planking, cut away for the doorway
    const z = Cd.z0 - 0.01, back = V(0, 0, -1), dw = 0.27, dh = roofY(Cd.z0, 0) - 0.12, s0 = sh(Cd.z0), bw = K.beamAt(Cd.z0) - 0.035;
    const NY = 6, ya = (k) => lerp(f, s0, k / NY), xin = (y) => Math.max(dw + 0.01, inX(Cd.z0, y) - 0.01);
    for (let k = 0; k < NY; k++) for (const sx of [1, -1])   // below the sheer: a board each side of the doorway
      B.quad(V(sx * dw, ya(k), z), V(sx * xin(ya(k)), ya(k), z), V(sx * xin(ya(k + 1)), ya(k + 1), z), V(sx * dw, ya(k + 1), z), O.timber, back, back, back, back, DRY);
    for (let j = 0; j < M; j++) for (const sx of [1, -1]) {   // above it, up under the roof's arch (over the doorway too)
      const x0 = bw * j / M, x1 = bw * (j + 1) / M, lo0 = x0 < dw ? dh : s0, lo1 = x1 <= dw ? dh : s0;
      B.quad(V(sx * x0, lo0, z), V(sx * x1, lo1, z), V(sx * x1, roofY(Cd.z0, x1 / bw), z), V(sx * x0, roofY(Cd.z0, x0 / bw), z), O.timber, back, back, back, back, DRY);
    }
    B.quad(V(dw, f, z + 0.02), V(-dw, f, z + 0.02), V(-dw, dh, z + 0.02), V(dw, dh, z + 0.02), '#1d1814', back, back, back, back, DRY);   // the dark inside, seen through the doorway
    for (const sx of [1, -1]) B.box(0.05, dh - f, 0.05, C.trim, sx * (dw + 0.025), (dh + f) / 2, z - 0.02);
    B.box(2 * dw + 0.1, 0.05, 0.05, C.trim, 0, dh + 0.025, z - 0.02);
    for (let i = 0; i < N; i++) { const za = lerp(Cd.z0, z1, i / N), zb = lerp(Cd.z0, z1, (i + 1) / N); B.rod(V(0, roofY(za, 0) + 0.012, za), V(0, roofY(zb, 0) + 0.012, zb), 0.028, 0.028, C.trim, 6, i === 0 || i === N - 1); } }   // the ridge plank
  if (fine) yield;
  // The mast: stepped on the keelson through its thwart, a sheave at the head for the halyard, a pennant staff at the truck.
  if (fine) yield;
  R.tag('mast0');
  { const y0 = f, n = 7, top = O.mastTop, r = (y) => lerp(0.085, 0.05, (y - y0) / (top - y0));
    for (let k = 0; k < n; k++) { const a = lerp(y0, top, k / n), b = lerp(y0, top, (k + 1) / n); R.rod(V(0, a, mz), V(0, b, mz), r(a), r(b), C.spar, 8, k === 0 || k === n - 1); }
    R.box(0.09, 0.22, 0.12, C.trim, 0, top - 0.2, mz);   // the sheave block at the masthead
    R.geo(new THREE.CylinderGeometry(0.055, 0.05, 0.05, 8), C.metal, R.at(0, top + 0.025, mz)); R.rod(V(0, top + 0.04, mz), V(0, top + 0.5, mz), 0.012, 0.008, C.metal, 4); }
  B.tag('floor'); B.box(0.2, 0.06, 0.24, C.trim, 0, f + 0.03, mz);   // the mast step
  // The forestay: from the masthead, over the sheave block, to the stem head (as high and far forward as it goes: the cloth
  // bellies forward of the mast braced sharp up, and stays aft of it).
  R.tag('stays'); { const s = stemPts[5]; R.rod(V(0, O.mastTop - 0.07, mz + 0.05), V(0, s.y, s.z - 0.04), 0.011, 0.011, C.wire, 4); }
  // Tholes: a tarred block on the gunwale at each oar station, two pins in it.
  B.tag('locks');
  for (const a of O.locks.at) for (const sx of [1, -1]) { const x = sx * (K.beamAt(a.z) - 0.01), y = sh(a.z) + 0.014;
    B.box(0.07, 0.05, 0.22, O.tar, x, y + 0.025, a.z);
    for (const dz of [-0.05, 0.05]) B.rod(V(x, y + 0.05, a.z + dz), V(x, y + 0.14, a.z + dz), 0.012, 0.01, C.trim, 5, true); }
  // Her stern light on an iron from the sternpost, and the ensign staff stepped in the sternpost's head.
  { const [lx, ly, lz] = O.lantern; B.tag('lanternpole');
    B.rod(V(0, ly + 0.14, -3.33), V(lx, ly + 0.14, lz), 0.012, 0.012, C.dark, 4); B.rod(V(lx, ly + 0.14, lz), V(lx, ly + 0.09, lz), 0.01, 0.01, C.dark, 4);
    B.geo(new THREE.CylinderGeometry(0.02, 0.08, 0.055, 8), C.brass, B.at(lx, ly + 0.075, lz)); B.geo(new THREE.CylinderGeometry(0.07, 0.062, 0.03, 8), C.brass, B.at(lx, ly - 0.105, lz)); }
  { const tp = sternPts[sternPts.length - 2]; B.tag('staff'); B.rod(V(0, tp.y - 0.04, tp.z), V(0, O.staff.top, tp.z - 0.02), 0.016, 0.011, C.spar, 5, true);
    B.geo(new THREE.SphereGeometry(0.02, 6, 4), C.brass, B.at(0, O.staff.top + 0.01, tp.z - 0.02)); }
  // Small gear: a wooden baler on the floor, a coil of line by the mast, a grapnel anchor's coil in the bows.
  D.tag('bucket'); D.geo(new THREE.CylinderGeometry(0.09, 0.07, 0.14, 8, 1, true), O.timber, D.at(-0.45, f + 0.07, -0.1));
  D.tag('coils'); D.geo(new THREE.TorusGeometry(0.11, 0.026, 5, 12), O.rope, D.at(-0.45, f + 0.03, 1.5, Math.PI / 2, 0, 0));
  // The lanterns part: a masthead light under the pennant staff; brass, then bronze, about it at the better levels.
  if (up.lights) { B.tag('lights'); D.tag('lights');
    glass.push([0, O.mastTop + 0.12, mz, 11]);
    if ((up.lights | 0) > 1) { const col = (up.lights | 0) > 2 ? K.BRONZE : C.brass; B.geo(new THREE.CylinderGeometry(0.03, 0.03, 0.02, 8), col, B.at(0, O.mastTop + 0.175, mz)); B.geo(new THREE.CylinderGeometry(0.028, 0.03, 0.02, 8), col, B.at(0, O.mastTop + 0.065, mz)); } }
  // The water casks and the bait tub (parts2.js) on the floor either side of the well.
  if (K.buildParts2) K.buildParts2(B, D, G, up, glass, Object.assign(Object.create(K), { deckHeight: () => f + 0.01 }));
  return skin;
}

/**
 * Her yard and square sail for ship.js (the lug machinery: mesh.userData.quad). Returns what goes in the boom pivot: `boom`
 * (an empty holder: she has none), the yard's mesh (ship.js shapeQuadSail lays it along the head every frame), the quad, and
 * her ropes (drawExtraRig: ropes()).
 */
export function buildYard(material, K) {
  const { C } = K, S = O.sq, yl = 2 * S.head, YB = K.makeBatch();
  // The yard: thickest in its middle, tapering to each arm; the sling's strop, the parrel round the mast, the head laced to it.
  YB.tag('yard');
  YB.rod(V(0, 0, 0.14), V(0, 0, -yl / 2), 0.032, S.yardR, C.spar, 7, true); YB.rod(V(0, 0, -yl / 2), V(0, 0, -yl - 0.14), S.yardR, 0.032, C.spar, 7, true);
  YB.geo(new THREE.TorusGeometry(S.yardR + 0.012, 0.014, 4, 10), O.rope, YB.at(0, 0, -yl / 2 - 0.08, 0, 0, 0));
  YB.geo(new THREE.TorusGeometry(S.yardR + 0.012, 0.014, 4, 10), O.rope, YB.at(0, 0, -yl / 2 + 0.08, 0, 0, 0));
  for (let k = 0; k < 10; k++) YB.geo(new THREE.TorusGeometry(0.06, 0.006, 4, 8), O.rope, YB.at(0, -0.01, -yl * (k + 0.5) / 10));
  const yard = YB.mesh(material);
  const P = (y, z) => V(0, y, z);
  const quad = { tack: P(0, S.foot), throat: P(S.drop, S.head), peak: P(S.drop, -S.head), clew: P(0, -S.foot),
    stowThroat: P(S.stow - S.footY + 0.05, S.head), stowPeak: P(S.stow - S.footY + 0.05, -S.head), yard, yardUp: S.yardR - 0.01,
    full: K.MAST_TOP - K.BOOM_Y - 0.3 - 0.12, keep: { side: 1, r: 0.11, z0: 0.3, fall: 0.5, top: O.mastTop - S.footY }, square: null, roach: 0 };
  const sq = { tack: V(), throat: V(), peak: V(), clew: V(), keep: { ...quad.keep }, rot: null, side: 0, flip: false };
  /** ship.js shapeQuadSail: the corners of the square sail now, in the yard's frame (pv: the boom pivot, which this holds
   *  braced no further round than BRACE while the sail is up, eased toward where ocean.js put it); h: how far it is hoisted. */
  quad.square = (pv, h) => {
    let a = pv.rotation.y; const lim = (Math.PI / 2 - BRACE) * h;
    // the side the yard is braced to: it stays there while the boom ocean.js swings flogs about the middle (in irons), and goes
    // over only once the wind has clearly crossed (a tack or a gybe)
    if (!sq.side || a * sq.side < -SWAP) sq.side = a < 0 ? -1 : 1;
    a = sq.side * Math.max(lim, a * sq.side);
    // before the wind ocean.js eases the boom to SHEET_MAX (1.5 rad) at most; the yard comes on round to square (PI / 2)
    { const u = Math.min(1, Math.max(0, (Math.abs(a) - RUN0) / (1.5 - RUN0))); a += sq.side * (Math.PI / 2 - 1.5) * u * u * (3 - 2 * u); }
    // A yard lies the same along a and a + PI (its arms swapped, the old leech now the luff). Of the two, it goes round to the
    // nearer: in a tack or a gybe it swings through square, never through fore and aft, where the forestay is.
    if (sq.rot === null || !Number.isFinite(sq.rot)) sq.rot = a;
    else { const k = Math.round((sq.rot - a) / Math.PI); sq.rot += (a + k * Math.PI - sq.rot) * 0.2;   // (it swings round, not across in one frame)
      if (Math.abs(sq.rot) > 4 * Math.PI) sq.rot -= 2 * Math.PI * Math.round(sq.rot / (2 * Math.PI)); }
    pv.rotation.y = sq.rot; pv.rotation.x = 0;   // (ocean.js lifts a boom as its leech flogs, and tops it up lowered: a yard on its halyard does neither)
    const s = Math.sin(sq.rot) < 0 ? -1 : 1, x = -s * S.off, ys = S.stow - S.footY;   // the cloth hangs forward of the mast: lee of the yard
    const yh = lerp(ys + 0.05, S.drop, h), yf = lerp(ys, 0, h);
    sq.tack.set(x, yf, S.foot); sq.clew.set(x, yf, -S.foot); sq.throat.set(x, yh, S.head); sq.peak.set(x, yh, -S.head);
    sq.keep.side = -s;
    sq.flip = Math.cos(sq.rot) < 0;   // turned end for end from the boom's frame: ocean.js's belly points the other way in it
    return sq;
  };
  const lug = { boom: new THREE.Object3D(), yard, quad, triangles: YB.triangles, sheetBoom: V(), square: true, ropes: drawRopes,
    ensignAt: V(0, O.staff.top - 0.2 * 0.32, (O.staffAt ? O.staffAt.z : -3.3) - 0.02) };
  return lug;
}

// ───────────────────────────── her ropes, every frame (ship.js drawExtraRig) ─────────────────────────────
const _a = V(0, 0, 0), _b = V(0, 0, 0), _m = new THREE.Matrix4();
const ropeTo = (R, p, x, y, z, r = 0.009) => R.seg(p.x, p.y, p.z, x, y, z, r);
/**
 * The halyard from the yard's sling to the masthead and down aft to the weather quarter (it stays the mast), the braces from
 * the yardarms aft to the quarters, the tack to the weather bow and the sheet from the lee clew to the lee quarter.
 * R: the ropes batch (boat frame); pv: the boom pivot; Q: the quad (headA/headB: the head's ends now); main: the cloth; G: her rig.
 */
const ROPE_Z = [-2.95, -2.85, -2.75, -1.9, 3.0], GW = {};   // where her ropes come to the gunwale, and those points (deck())
function drawRopes(R, pv, Q, main, G, K) {
  pv.updateMatrix(); _m.copy(pv.matrix);
  const arr = main.geometry.attributes.position.array, cols = K.SAIL_COLS;
  let tack = _a.set(arr[0], arr[1], arr[2]).applyMatrix4(_m).clone(), clew = _b.set(arr[cols * 3], arr[cols * 3 + 1], arr[cols * 3 + 2]).applyMatrix4(_m).clone();
  let hA = Q.headA.clone().applyMatrix4(_m), hB = Q.headB.clone().applyMatrix4(_m); const mid = hA.clone().lerp(hB, 0.5);
  if (hA.z < hB.z) { [hA, hB] = [hB, hA]; [tack, clew] = [clew, tack]; }   // (hA: the fore yardarm, tack: the fore lower corner, on either tack)
  const r = pv.rotation.y, s = Math.sign(Math.sin(2 * r)) || 1, wx = s, lx = -s;   // the weather side's sign of x (the fore yardarm's), and the lee side's
  const gw = (z, sx) => [sx * GW[z][0], GW[z][1], z];
  const top = O.mastTop - 0.22, mz = O.mastZ;
  ropeTo(R, mid, 0, top, mz - 0.07, 0.01);                           // the halyard up to the sheave
  { const q = gw(-2.85, wx); R.seg(0, top, mz - 0.07, q[0], q[1], q[2], 0.01); }   // and down aft, setting up the mast
  if (hA.y - tack.y > 0.6) {   // (the sail set: its sheets and braces; lowered, the yard lies on the gunwale and they hang slack aboard)
    { const q = gw(-2.95, wx); ropeTo(R, hA, q[0], q[1], q[2]); }    // the weather brace, from the fore yardarm
    { const q = gw(-2.75, lx); ropeTo(R, hB, q[0], q[1], q[2]); }    // the lee brace, from the after yardarm
    { const q = gw(3.0, wx); ropeTo(R, tack, q[0], q[1], q[2]); }    // the tack, down to the weather bow
    { const q = gw(-1.9, lx); ropeTo(R, clew, q[0], q[1], q[2]); }   // the sheet, to the lee quarter
  }
}

/**
 * ship.js refitBoatModel: the side rudder, in the tiller's frame (model.tiller stands on the rudder's stock, SMALL_ENTRY.tillerAt:
 * on the starboard quarter just outboard of the planking, a hand over the gunwale; ocean.js turns it about its stock). The
 * stock comes down outside the planking past a boss on the hull, the blade hangs from it below the keel line, broad at its foot;
 * the tiller runs forward from the stock's head, along the gunwale, to the helmsman's hand (model.helmGrip: RUDDER.grip).
 * rudder: a broader blade, then iron, then bronze straps on it.
 */
export function buildSteering(TB, G, up, K) {
  const { C } = K, rl = up.rudder | 0, rw = [1, 1.12, 1.22, 1.32][rl], band = rl > 2 ? K.BRONZE : rl > 1 ? C.metal : null, Rd = O.rudder;
  const y0 = SMALL_ENTRY.tillerAt ? SMALL_ENTRY.tillerAt[1] : 1.1, yFoot = -y0 - Rd.deep + 0.02;   // (local y: the water is at -y0)
  const c0 = Rd.chord[0] * rw, c1 = Rd.chord[1] * rw;
  TB.rod(V(0, 0.07, 0.02), V(0, yFoot + 0.55, 0.02), 0.045, 0.04, C.trim, 7, true);   // the stock
  TB.box(0.1, 0.1, 0.12, O.tar, 0, 0.03, 0.0);                                         // the head, tarred, where the tiller is mortised in
  // the blade: a long tapering board aft of the stock, its leading edge on it, its foot rounded off aft
  const N = 5;
  for (let k = 0; k < N; k++) {
    const ya = lerp(yFoot + 0.55, yFoot, k / N), yb = lerp(yFoot + 0.55, yFoot, (k + 1) / N), ca = lerp(c0, c1, k / N), cb = lerp(c0, c1, (k + 1) / N), cm = (ca + cb) / 2;
    TB.box(0.045, ya - yb + 0.004, cm, C.bottom, 0, (ya + yb) / 2, 0.02 - cm / 2);
  }
  TB.box(0.05, 0.06, c1 * 0.7, C.bottom, 0, yFoot - 0.02, 0.02 - c1 * 0.4);   // its foot
  TB.rod(V(0, yFoot + 0.55, 0.02), V(0, 0.02, 0.02 - c0 * 0.45), 0.02, 0.016, C.trim, 5, true);   // the upper blade's batten, up to the head
  if (band) for (const y of [yFoot + 0.12, yFoot + 0.45]) TB.box(0.055, 0.03, c1 + 0.02, band, 0, y, 0.02 - c1 / 2);
  // the tiller: forward from the head and down along the falling gunwale to his hand, its end levelled off as a grip
  const [hx, hy] = Rd.hand, k = (Rd.grip - 0.12) / Rd.grip;
  TB.rod(V(0, 0.05, 0.04), V(hx * k, hy + 0.02, Rd.grip - 0.12), 0.028, 0.021, O.timber, 6, true);
  TB.rod(V(hx * k, hy + 0.02, Rd.grip - 0.12), V(hx * 1.15, hy, Rd.grip + 0.09), 0.021, 0.019, O.timber, 6, true);
  TB.geo(new THREE.TorusGeometry(0.05, 0.013, 4, 10), O.rope, TB.at(0, -0.12, 0.02, Math.PI / 2, 0, 0));   // the withy that holds the stock to the boss
}
/** ship.js: the helmsman's hand on her tiller (model.helmHand: a point in the tiller's frame). */
export const HELM_GRIP = O.rudder.grip, HELM_HAND = [O.rudder.hand[0], O.rudder.hand[1] + 0.03, O.rudder.grip];

/** The rudder's boss on the starboard quarter (in the hull batch; ship.js calls it after the skin). */
export function buildBoss(B, K) {
  const Rd = O.rudder, z = Rd.z, x = -(K.beamAt(z) - 0.005), y = K.sheerAt(z) - 0.25;
  B.tag('hull'); B.box(0.05, 0.16, 0.24, O.tar, x - 0.02, y, z);
}
