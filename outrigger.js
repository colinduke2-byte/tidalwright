// Tidewright: the reef outrigger (docs/PHASE12.md section 2, Phase 12 task 1.6). Everything that is hers alone.
// ship.js owns every boat (RIG, refitBoatModel, drawExtraRig) and calls in here through small hooks, handing over its own
// helpers as K (ship.js KIT and the small boats' builders), the way junk.js and fleet.js do. Nothing here sails her: her
// handling is the numbers in OUTRIGGER.yard.tune (shipyard.js TIERS), existing tune keys only, read by ocean.js as for any
// boat. Boat space: +z bow, +x port, y up, waterline y = 0.
//
//   The hull: a slim dugout-style canoe of 7.5 m, round and deep in section, with a little flat end aft where the steering
//   paddle is lashed. She is one of ship.js's small open boats (RIG small: 'outrigger'): she keeps the stern at STERN_Z and
//   the helm at z -2.15 like every tier, and the sailing reads her lines as it reads the dinghy's and the skiff's.
//   The outrigger: one float (ama) always to port, on two long booms lashed across her gunwales, each joined to the float by
//   a pair of crossed pegs; a small slatted platform over the booms between the hull and the float.
//   The rig: one unstayed mast with a boomed sprit sail cut low and wide: the luff is laced to the mast, the sprit runs from
//   a snotter low on the mast up to the peak, the foot is laced to a boom. It is drawn as a four-sided sail (ship.js
//   shapeQuadSail, the dinghy's lug machinery); the sprit is laid from the snotter to the peak every frame (drawSprit).
//   The helm: a steering paddle over the starboard quarter, held by a short bar where the tiller is on the other small boats.
//   Paddles: rowing.js works her two paddles from the gunwale abreast of the helm (OUTRIGGER.row, ROW_TIERS by onOutriggerTier).
import * as THREE from 'three';

const { lerp } = THREE.MathUtils;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const FOOT_DOWN = 0.07, SEAT_UP = 0.37;   // ship.js: the seated sailor's soles under his group, and the seat over the sole

// ───────────────────────────── Numbers (one table, for tuning) ─────────────────────────────
const FLOOR = 0.04;
export const OUTRIGGER = {
  id: 'outrigger',
  // Her lines (ship.js SMALL: stations from the stern to the stem; half beam, sheer, keel, section power). A deep round dugout:
  // the power under 1 fills the section out to the turn of the bilge.
  lines: { Z: [-3.3, -2.9, -2.2, -1.1, 0.2, 1.5, 2.7, 3.7, 4.2],
    B: [0.2, 0.42, 0.48, 0.44, 0.39, 0.35, 0.28, 0.14, 0.02],
    S: [0.62, 0.6, 0.58, 0.56, 0.55, 0.56, 0.59, 0.66, 0.8],
    K: [0.25, -0.1, -0.2, -0.25, -0.27, -0.26, -0.22, -0.08, 0.5],
    P: [0.6, 0.4, 0.32, 0.3, 0.45, 0.55, 0.62, 0.8, 0.95], bul: 0 },
  floor: FLOOR, sole: FLOOR, seat: FLOOR + SEAT_UP,   // the floor boards, and the top of the helm's thwart
  mastZ: 1.3, mastTop: 4.15, boomY: 1.2, tillerY: 0.6,   // tillerY: the steering paddle's frame (ship.js model.tiller) over STERN_Z
  // The sprit sail, in the boom pivot's frame (on the mast's axis at the boom's height): [y, z]. x: the cloth hangs this far to
  // port of the mast's axis. The boom runs aft from the tack to the clew; snotter: where the sprit's heel is held on the mast.
  sail: { x: 0.06, tack: [0.03, 0.05], throat: [2.3, 0.03], peak: [3.28, -2.42], clew: [0.04, -2.95], snotter: [0.5, 0.03] },
  // The float: its axis at x, from z0 (aft) to z1, radius r, its middle's centre y (half under water); its fore end lifts by lift.
  float: { x: 2.45, z0: -1.5, z1: 2.9, r: 0.16, y: 0.05, lift: 0.14 },
  booms: [-0.3, 2.4],         // the two booms' z (between them: the platform; aft of the aft one: the paddles' station)
  boomX: [-0.44, 2.54],       // where each boom ends: over the starboard gunwale, and just past the float
  boomR: 0.05,
  plat: { x0: 0.5, x1: 1.42 },   // the platform's inboard and outboard edges (on two stringers lying on the booms)
  lantern: [2.2, 1.02, 2.4],  // her stern light on a short post on the fore boom, near the float (clear of the sail's sweep)
  staff: { x: 2.45, z: -1.32, top: 1.32 },   // the ensign staff, stepped in the float's after end, far outside the boom's swing
  // rowing.js: her paddles, worked over the gunwale abreast of the helm (pivot x, y, z), how long they are, and where they lie
  // when shipped: on the floor either side of the keel line, forward of the helmsman's feet, blades forward
  locks: { x: 0.36, y: 0.6, z: -1.35, len: 1.7, stow: { x: 0.11, y: FLOOR + 0.02, z: -1.4, dip: 0 } },
  inner: '#9a6c44',           // the inside of the dugout
  lash: '#c9a46a',            // coconut fibre lashings
  timber: '#8a6a48',          // booms, float pegs and platform: local timber, grey-brown
  slats: '#b08a5e',
  paddle: '#a87c50',
};
const O = OUTRIGGER;

// ship.js SMALL entry: what the small boats' shared code reads of her (lines, floor, the sail's numbers, her paddles).
export const SMALL_ENTRY = { lines: O.lines, floor: O.floor, sole: O.sole, seat: O.seat, mastZ: O.mastZ, mastTop: O.mastTop, boomY: O.boomY,
  tillerY: O.tillerY, locks: O.locks };

// ship.js RIG entry. masts[0] carries the sloop-scale numbers the shared code reads (s: the boom's length over the sloop's,
// sy: the sail's height over hers). namePlate: her name on the little flat end aft, [x, y, z, size].
export const RIG_ENTRY = { small: 'outrigger', L: 7.5, beamK: 0.31, sprit: 0, heads: [], houses: [], clear: 'free', lantern: O.lantern,
  masts: [{ z: O.mastZ, y: O.boomY, s: 0.84, sy: 0.46, top: O.mastTop, name: 'Sprit sail' }], locks: O.locks,
  namePlate: [0, 0.5, -3.3 - 0.006, 0.2], compass: [0.2, O.seat + 0.04, -0.75, 0.03, 0.62], parts: ['rudder', 'copper', 'lights'] };

// Her paint as built (hulls.js HULLS, registered under her tier by ship.js): a timber hull, a dark tarred bottom.
export const HULL = { name: 'outrigger', paint: { hull: '#7a5434', stripe: '#c4502f', bottom: '#2b2522', boot: '#c9a36a' } };

// shipyard.js TIERS. stats: measured by tests/yard/polars.mjs --tier=<tierOf('outrigger')> (14 knots of wind, flat water).
// tune: existing keys only. hull and acc: a long light hull, quick to get going and fast; point and lee: she points poorly and
// slips (no keel, the float's drag); heel: the float holds her up; punch: a head sea checks her hard (wet, slow); ground: 0.3 m.
// wide: her whole width with the float (shipyard.js beam: arches, canals, berths). regionYard: the yard that will sell her (task 2.4).
// carries: she takes two people in co-op (crew.js room aboard, Phase 12 task 3.3); a third is refused politely.
export const YARD = { id: 'outrigger', name: 'Reef outrigger', price: 3500, crew: 2, carries: 2, holdK: 0.45, lengthM: 7.5, regionYard: 'coral', mastH: 4.7, draught: 0.3, wide: 3.0,
  text: 'A 7.5 metre sailing canoe from the far coral chain: a slim hull with a single float to port on two long booms, a small platform over the booms, and one low, wide sprit sail. She floats in 0.3 metres of water and is very fast on a reach in flat water. She points poorly, and in a head sea she is wet and slow. She is steered with a paddle, carries two paddles, two crew and a small hold.',
  tune: { hull: 1.32, acc: 1.25, turn: 1.1, turnLag: 1.1, flow: 2.2, heel: 0.5, lee: 1.45, knock: 0.9, gale: -1, point: -0.12, ground: 0.3, punch: 2.4 }, K: 0.9,
  stats: { speed: 10.3, turn: 6.5, accel: 4.6, heel: 8 } };
OUTRIGGER.yard = YARD;
// the mangrove canals (mangroves.js BOATS): her float rides 2.61 m out to port, so she needs 5.2 m of clear water about the line she is rowed on,
// and a little more for her length in the bends. That keeps her out of the sea caves' dinghy-only arches (seacaves.js needOf).
OUTRIGGER.canal = { name: 'reef outrigger', beam: 3.0, room: 5.8 };
OUTRIGGER.slots = [2, 0, 1, 0, 1];   // hull / rig / deck / cabin / work (shipyard.js SLOTS): rudder and copper, lanterns, water casks, a bait tub
// rowing.js ROW_TIERS: one pair of paddles worked over the gunwales abreast of the helm, a quick short stroke; scaled from the
// sloop's oars by her tune as the dinghy's and the skiff's are (thrust x acc, yaw x acc x turn).
OUTRIGGER.row = { name: 'paddles', pairs: 1, Lo: O.locks.len, inb: 0.32, blade: 0.9, z: [-1.43], period: 1.9, reach: 0.36, eff: 6, thrust: 3.6, c1: 0.35, c2: 0.25, inertia: 1.6,
  yaw: 1.97, yawDamp: 1.25, hull: YARD.tune.hull, acc: YARD.tune.acc, turn: YARD.tune.turn };

// Her tier number is her place in ship.js RIG, which is not known here (boats built side by side merge in any order). ship.js
// tells it with setOutriggerTier; a module that keeps a table by tier (rowing.js) adds her row with onOutriggerTier.
let _tier = -1; const _wait = [];
export function setOutriggerTier(t) { _tier = t; for (const f of _wait.splice(0)) f(t); }
export function onOutriggerTier(f) { if (_tier >= 0) f(_tier); else _wait.push(f); }
export const outriggerTier = () => _tier;

// The deck crew.js walks on: the floor along the keel line, between the helm's feet and the platform's fore boom.
export function deck() {
  return { Z: [-3.3, 2.6], Y: [O.floor, O.floor], W: [0.12, 0.12], zmin: -1.8, zmax: 0.9, boxes: [{ x: 0.12, z0: O.mastZ - 0.14, z1: O.mastZ + 0.14 }], bench: false };
}

const DECK_Y = (K, z) => K.sheerAt(z) + 0.01;   // the top of her gunwale capping (ship.js buildSmallSkin cap[2])
const boomY = (K, z) => DECK_Y(K, z) + O.boomR;   // a boom's axis: it rests on both gunwales
// The platform's stringers lie on the booms (their axis 0.025 over a boom's top: they bed 5 mm into it), the slats on them.
const strY = (K, z) => lerp(boomY(K, O.booms[0]), boomY(K, O.booms[1]), (z - O.booms[0]) / (O.booms[1] - O.booms[0])) + O.boomR + 0.025;
/** The top of the platform's slats at z (parts2.js stands her water casks on it). */
export const platTop = (K, z) => strY(K, z) + 0.03 + 0.02;

/**
 * ship.js refitBoatModel: her hull, floor and thwarts, the float, booms and platform, the mast and her small gear.
 * B: the hull batch, D: the near detail, R: the rig; up: her parts; glass: lamp glasses for ship.js; K: ship.js KIT and the
 * small boats' builders (buildSmallSkin, slab, DRY, buildParts2).
 */
export function buildOutrigger(...a) { const g = buildOutriggerSteps(...a, false); let r; do r = g.next(); while (!r.done); return r.value; }
/** The same in parts (as fjordboat.js): yields, when fine, within her skin and between the parts after it. */
export function* buildOutriggerSteps(B, D, R, up, glass, G, K, fine = true) {
  const { C } = K, f = O.floor, seat = O.seat, mz = O.mastZ, inX = (z, y) => Math.max(0.02, K.halfBreadth(z, y) - 0.02), DRY = K.DRY;
  // The dugout: a smooth skin (no laps), a washstrake in the stripe colour, the inside in bare timber.
  yield* K.buildSmallSkinSteps(B, { sub: 3, strakes: 8, lap: 0, sheerN: 2, inner: O.inner, thick: 0.03, transom: C.trim, cap: [0.02, 0.035, 0.01], stemL: 0.7 }, fine);
  if (fine) yield;
  // Carved ends: the stem and the stern piece rise a hand above the gunwale (hulls.js counts the stem).
  B.tag('hullsstem');
  { const bow = G.lines.bow;
    B.rod(V(0, K.sheerAt(bow - 0.12) - 0.02, bow - 0.12), V(0, K.sheerAt(bow) + 0.14, bow + 0.06), 0.03, 0.022, C.trim, 6, true);
    B.rod(V(0, K.sheerAt(-3.24) - 0.04, -3.24), V(0, K.sheerAt(-3.3) + 0.1, -3.34), 0.028, 0.02, C.trim, 6, true); }
  // Covered ends: a short deck in the bows with a V breakwater on it, and one aft over the stern.
  B.tag('cap');
  K.slab(B, 3.05, 3.98, DECK_Y(K, 3.5) + 0.002, 0.02, (z) => Math.max(0.01, K.beamAt(z) - 0.02), C.trim, 1, 4);
  K.slab(B, -3.28, -2.92, DECK_Y(K, -3.1) + 0.002, 0.02, (z) => Math.max(0.01, K.beamAt(z) - 0.02), C.trim, 1, 2);
  { const z = 3.1, y = DECK_Y(K, z) + 0.02, w = K.beamAt(z) - 0.03;
    for (const sx of [1, -1]) B.box(0.025, 0.09, w * 1.2, C.trim, sx * w * 0.5, y + 0.045, z + 0.18, 0, sx * 0.9, 0); }
  // The floor boards along the bottom; the helm's thwart, a thwart for the crew, the mast thwart.
  B.tag('floor'); K.slab(B, -2.6, 2.55, f, 0.02, (z) => Math.max(0.05, K.halfBreadth(z, f) - 0.03), C.deck, 1, 10);
  B.tag('thwarts');
  K.slab(B, -2.33, -1.97, seat, 0.03, (z) => inX(z, seat - 0.015), C.trim, 1, 2);
  K.slab(B, -0.85, -0.65, seat + 0.04, 0.03, (z) => inX(z, seat + 0.025), C.trim, 1, 1);
  K.slab(B, mz - 0.12, mz + 0.12, seat + 0.18, 0.03, (z) => inX(z, seat + 0.165), C.trim, 1, 1);
  for (const [z, y] of [[-2.15, seat], [-0.75, seat + 0.04]]) B.box(0.04, y - f - 0.03, 0.04, C.trim, 0, (y + f) / 2 - 0.015, z);   // a post under each thwart
  // The mast: unstayed, stepped on the floor through its thwart; a pennant staff at the truck.
  if (fine) yield;
  R.tag('mast0');
  { const y0 = f, n = 6, r = (y) => lerp(0.06, 0.036, (y - y0) / (O.mastTop - y0));
    for (let k = 0; k < n; k++) { const a = lerp(y0, O.mastTop, k / n), b = lerp(y0, O.mastTop, (k + 1) / n); R.rod(V(0, a, mz), V(0, b, mz), r(a), r(b), C.spar, 8, k === 0 || k === n - 1); }
    R.geo(new THREE.CylinderGeometry(0.04, 0.034, 0.05, 8), C.metal, R.at(0, O.mastTop + 0.025, mz)); R.rod(V(0, O.mastTop + 0.04, mz), V(0, O.mastTop + 0.5, mz), 0.01, 0.007, C.metal, 4);
    // the snotter: a rope collar round the mast that holds the sprit's heel
    R.geo(new THREE.TorusGeometry(0.068, 0.014, 4, 10), O.lash, R.at(0, O.boomY + O.sail.snotter[0] - 0.04, mz, Math.PI / 2, 0, 0)); }
  B.tag('floor'); B.box(0.16, 0.05, 0.16, C.trim, 0, f + 0.025, mz);   // the mast step
  // The outrigger: two booms across the gunwales, the float, the pegs that join them, the lashings.
  const F = O.float, fyAt = (z) => { const u = (z - F.z0) / (F.z1 - F.z0); return F.y + F.lift * Math.pow(Math.max(0, (u - 0.7) / 0.3), 2); };
  const frAt = (z) => { const u = (z - F.z0) / (F.z1 - F.z0); return F.r * Math.pow(Math.max(0, Math.sin(Math.PI * Math.min(1, Math.max(0, u)))), 0.42); };
  B.tag('outrigboom');
  for (const z of O.booms) B.rod(V(O.boomX[0], boomY(K, z), z), V(O.boomX[1], boomY(K, z), z), O.boomR, O.boomR * 0.85, O.timber, 7, true);
  B.tag('outrigfloat');
  { const N = 18, M = 10, ring = (i) => { const z = lerp(F.z0, F.z1, i / N), r = Math.max(0.004, frAt(z)), y = fyAt(z); return { z, r, y }; };
    for (let i = 0; i < N; i++) { const a = ring(i), b = ring(i + 1);
      for (let j = 0; j < M; j++) { const t0 = (j / M) * Math.PI * 2, t1 = ((j + 1) / M) * Math.PI * 2, c0 = Math.cos(t0), s0 = Math.sin(t0), c1 = Math.cos(t1), s1 = Math.sin(t1);
        B.quad(V(F.x + a.r * c0, a.y + a.r * s0, a.z), V(F.x + b.r * c0, b.y + b.r * s0, b.z), V(F.x + b.r * c1, b.y + b.r * s1, b.z), V(F.x + a.r * c1, a.y + a.r * s1, a.z), O.timber,
          V(c0, s0, 0), V(c0, s0, 0), V(c1, s1, 0), V(c1, s1, 0)); } } }
  B.tag('outrigpeg');
  for (const z of O.booms) { const yb = boomY(K, z), ft = fyAt(z) + frAt(z) - 0.03;   // two pegs crossed under each boom's end, driven into the float
    for (const s of [1, -1]) B.rod(V(F.x - 0.08, yb, z + s * 0.09), V(F.x + 0.03, ft, z - s * 0.07), 0.024, 0.022, O.timber, 5, true); }
  D.tag('outriglash');
  for (const z of O.booms) { const yb = boomY(K, z);
    for (const x of [K.beamAt(z), -K.beamAt(z), F.x - 0.05]) D.geo(new THREE.TorusGeometry(O.boomR + 0.012, 0.012, 4, 10), O.lash, D.at(x, yb, z, 0, Math.PI / 2, 0)); }
  // The platform: two stringers lying on the booms, slats across them.
  B.tag('outrigplat');
  { const P = O.plat, za = O.booms[0] - 0.12, zb = O.booms[1] + 0.12;
    for (const x of [P.x0 + 0.06, P.x1 - 0.06]) B.rod(V(x, strY(K, za), za), V(x, strY(K, zb), zb), 0.03, 0.03, O.timber, 6, true);
    for (let z = O.booms[0] + 0.1; z <= O.booms[1] - 0.08; z += 0.18) B.box(P.x1 - P.x0, 0.025, 0.13, O.slats, (P.x0 + P.x1) / 2, platTop(K, z) - 0.0125, z); }
  // Her stern light on a post on the fore boom; the ensign staff in the float's after end.
  { const [lx, ly, lz] = O.lantern;
    B.tag('lanternpole'); B.rod(V(lx, boomY(K, lz) + O.boomR - 0.01, lz), V(lx, ly - 0.085, lz), 0.02, 0.017, O.timber, 5);
    B.geo(new THREE.CylinderGeometry(0.02, 0.085, 0.06, 8), C.brass, B.at(lx, ly + 0.11, lz)); B.geo(new THREE.CylinderGeometry(0.07, 0.062, 0.03, 8), C.brass, B.at(lx, ly - 0.095, lz)); }
  { const S = O.staff; B.tag('staff'); B.rod(V(S.x, fyAt(S.z) + frAt(S.z) - 0.04, S.z), V(S.x, S.top, S.z - 0.04), 0.016, 0.011, C.spar, 5, true); B.geo(new THREE.SphereGeometry(0.02, 6, 4), C.brass, B.at(S.x, S.top + 0.01, S.z - 0.04)); }
  // Small gear: a baler on the floor, the sheet's block on the helm's thwart, a coil of fibre line in the bows.
  D.tag('bucket'); D.geo(new THREE.CylinderGeometry(0.08, 0.06, 0.13, 8, 1, true), O.slats, D.at(0.0, f + 0.066, -1.1));
  D.tag('blocks'); D.box(0.05, 0.06, 0.05, C.dark, 0, seat + 0.07, -0.72);   // (on the crew's thwart: the helm's is under the helmsman)
  D.tag('coils'); D.geo(new THREE.TorusGeometry(0.09, 0.024, 5, 10), O.lash, D.at(0, f + 0.03, 0.4, Math.PI / 2, 0, 0));
  // The lanterns part: a masthead light on the pennant staff; brass, then bronze, about it at the better levels.
  if (up.lights) { B.tag('lights'); D.tag('lights');
    glass.push([0, O.mastTop + 0.12, mz, 11]);
    if ((up.lights | 0) > 1) { const col = (up.lights | 0) > 2 ? K.BRONZE : C.brass; B.geo(new THREE.CylinderGeometry(0.03, 0.03, 0.02, 8), col, B.at(0, O.mastTop + 0.175, mz)); B.geo(new THREE.CylinderGeometry(0.028, 0.03, 0.02, 8), col, B.at(0, O.mastTop + 0.065, mz)); } }
  // The water casks (parts2.js) stand on the platform, forward of the mast where the boom never swings.
  if (K.buildParts2) K.buildParts2(B, D, G, up, glass, Object.assign(Object.create(K), { deckHeight: (z) => platTop(K, z) }));
}

/**
 * The sprit sail's spars and corners for ship.js (the dinghy's lug machinery: mesh.userData.quad). Returns what goes in the
 * boom pivot: the boom's mesh, the sprit's mesh (as `yard`: ship.js adds it to the pivot; drawSprit lays it every frame), the
 * quad, and where the sheet leaves the boom and goes to.
 */
export function buildSprit(material, K) {
  const { C } = K, L = O.sail, P = (q) => V(L.x, q[0], q[1]);
  const tack = P(L.tack), throat = P(L.throat), peak = P(L.peak), clew = P(L.clew);
  const BB = K.makeBatch(), SB = K.makeBatch();
  const by = (z) => lerp(L.tack[0], L.clew[0], (z - L.tack[1]) / (L.clew[1] - L.tack[1])) - 0.034;   // the boom's axis under the foot
  BB.tag('boom'); BB.rod(V(L.x, by(L.tack[1] - 0.06), L.tack[1] - 0.06), V(L.x, by(L.clew[1] - 0.08), L.clew[1] - 0.08), 0.032, 0.026, C.spar, 7, true);
  BB.geo(new THREE.TorusGeometry(0.066, 0.012, 5, 12), O.lash, BB.at(0, by(0), 0, Math.PI / 2, 0, 0));   // the boom's jaws lashed to the mast
  for (let k = 0; k < 6; k++) { const z = lerp(L.tack[1] - 0.05, L.clew[1] + 0.05, (k + 0.5) / 6); BB.geo(new THREE.TorusGeometry(0.036, 0.006, 4, 8), O.lash, BB.at(L.x, by(z) + 0.01, z)); }   // the foot laced to it
  BB.box(0.04, 0.06, 0.05, C.dark, L.x, by(-2.3) - 0.055, -2.3);   // the sheet's block under the boom
  SB.tag('boom'); SB.rod(V(0, 0, 0), V(0, 0, 1), 0.03, 0.022, C.spar, 6, true);   // the sprit, unit length along +z (drawSprit sets its length)
  const boom = BB.mesh(material), sprit = SB.mesh(material);
  const snotter = V(0.03, L.snotter[0], L.snotter[1]);
  const quad = { tack, throat, peak, clew, stowThroat: V(L.x, L.tack[0] + 0.1, L.tack[1] + 0.03), stowPeak: V(L.x, L.clew[0] + 0.1, L.clew[1] + 0.3), yard: null, yardUp: 0,
    full: K.MAST_TOP - K.BOOM_Y - 0.3 - 0.12, keep: { side: 1, r: L.x - 0.002, z0: 0.12, fall: 0.5, top: O.mastTop - O.boomY },
    belly: 1.6, free: 0.8, roach: 0.05 };   // (loose cloth: a full belly, and a head that no spar holds straight)
  const lug = { boom, yard: sprit, quad, triangles: BB.triangles + SB.triangles, sheetBoom: V(L.x, by(-2.3) - 0.085, -2.3), sprit, snotter,
    sheetTo: V(0, O.seat + 0.1, -0.72), ensignAt: V(O.staff.x, O.staff.top - 0.2 * 0.32, O.staff.z - 0.04) };
  layDown(lug, peak);
  return lug;
}
const _d = new THREE.Vector3(), _z = new THREE.Vector3(0, 0, 1);
function layDown(lug, to) {
  const s = lug.sprit; _d.subVectors(to, lug.snotter); const len = _d.length(); if (len < 1e-4) return;
  s.position.copy(lug.snotter); s.quaternion.setFromUnitVectors(_z, _d.divideScalar(len)); s.scale.set(1, 1, len);
}
/** ship.js drawExtraRig, after the sail is shaped: the sprit from its snotter to the peak where the cloth is now (Q.headB). */
export function drawSprit(lug, Q) { if (lug && lug.sprit && Q && Q.headB) layDown(lug, Q.headB); }

/**
 * ship.js refitBoatModel: the steering paddle in the tiller's frame (model.tiller: on the centre line over STERN_Z, OUTRIGGER.tillerY
 * up; it turns about its y axis with the helm). A short bar from the helmsman's hand, where the small boats' tiller is, to the
 * starboard quarter, where the paddle's loom is lashed; the blade in the water behind her. rudder: a broader blade, then brass and
 * bronze bands on it.
 */
export function buildSteering(TB, G, up, K) {
  const { C } = K, rl = up.rudder | 0, rw = [1, 1.25, 1.35, 1.45][rl], band = rl > 2 ? K.BRONZE : C.brass;
  const top = V(-0.31, 0.45, 0.6), foot = V(-0.37, -0.55, -0.05), dir = foot.clone().sub(top).normalize();   // (the loom bears on the quarter's capping, a third of the way down)
  const at = (y) => top.clone().addScaledVector(dir, (top.y - y) / -dir.y), hold = at(0.12);
  TB.rod(V(0, 0.085, 1.0), hold, 0.022, 0.02, C.trim, 6, true);   // the bar
  TB.rod(top, foot, 0.026, 0.024, O.paddle, 6, true);   // the loom, its grip standing up over the quarter
  TB.geo(new THREE.TorusGeometry(0.04, 0.012, 4, 9), O.lash, TB.at(hold.x, hold.y, hold.z, Math.PI / 2 - 0.55, 0, 0));   // lashed to the bar
  const bc = foot.clone().addScaledVector(dir, 0.27), ang = Math.atan2(-dir.z, -dir.y);
  TB.box(0.035, 0.56, 0.2 * rw, O.paddle, bc.x, bc.y, bc.z, ang, 0, 0);   // the blade, its flat to the side
  if (rl > 1) for (const t of [0.05, 0.45]) { const p = foot.clone().addScaledVector(dir, t); TB.box(0.045, 0.02, 0.2 * rw + 0.01, band, p.x, p.y, p.z, ang, 0, 0); }
}
