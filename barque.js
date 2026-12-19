// Tidewright: the four-masted barque (boat 14, the flagship; docs/LINEUP.md section 4, option C, and the user's decisions of
// 9 December 2026). A 55 m steel four-masted barque: square sails on her fore, main and mizzen masts (a course, double
// topsails, double topgallants and a royal on each, the mizzen's course being the crossjack), a gaff spanker on her jigger,
// and three headsails on a long bowsprit and jib-boom.
//
// She is built from the brigantine's machinery (brig.js): her square sails are the brigantine's square sails, three masts of
// them (brig.js buildSquareRigs: every square sail of the ship in one mesh of cloth, every yard in one mesh of spars), her
// bowsprit, catheads, pin rails, tops and doublings are brig.js's builders at her size, and her deck stands G.lift higher than
// a small boat's as the brigantine's does (ship.js makeLines, helmseats.js, cockpits.js), only more: a ship of 55 m carries
// her deck about 3 m above the water.
//
// Everything about her that is not shared lives here: her numbers (BARQUE: the shipyard entry, slots, her lines and rig for
// ship.js RIG, her hull's character for hulls.js, her cabins for cabins.js), her own gear (buildBarqueGear), and the harbour
// tow's numbers (tow.js reads TOW). This module imports nothing of the game but brig.js; her tier number is looked up where
// it is used (shipyard.js tierOf('barque')), or told to the modules that keep tables by tier through onBarqueTier.
//
// In port she is a true 55 m ship (the user's decision): she lies alongside no quay (docking.js refuses her, NO_MOOR), she
// anchors off and you go ashore in her ship's boat (rig.shipsBoat, shipsboat.js), and a harbour tow (tow.js) brings her in
// to the anchorage off a town or out to open water for a fee. She steers with a tiller from the helm seat, as the
// brigantine does (a wheel needs a standing helm pose: character.js has only the seated one). She is too big to row.
import * as THREE from 'three';
import { buildSprit, buildDoubling, buildCatheads } from './brig.js';

const LIFT = 1.9;   // m her deck stands above a small boat's
// Her raised decks (hulls.js SHAPES raised, ship.js raisedAt): a low poop from her taffrail to just forward of the chart house, and a
// fo'c'sle head from abaft the catheads to her stem, each with a square break (a 0.2 m ramp the walkers take as the ladder's steps).
// The helm stands on the poop: G.lift (what the helm, the helmsman, the tiller and her cockpit read) is her deck's lift plus the
// poop's, and her hull's sheer is drawn from hullLift (ship.js makeLines), so her topsides do not move.
const POOP = { z1: 3.6, h: 0.6, ramp: 0.2 }, FOC = { z0: 45.6, h: 0.8, ramp: 0.2 };
const BINNACLE = [-1.25, -1.0];   // her wheel's binnacle (x, z; GEAR.binnacle): off the middle line, so it has its own walking box
// Her quarter boat's davits (the block "her quarter boat in radial davits" at the end of this file): the dinghy hangs on the
// port quarter abreast the chart house, swung out and griped to a spar at her rail. z: the boat's middle; span: between the
// davits; out: the boat's middle outboard of her side (beamAt); keel: the boat's keel under her sheer; head: the davit heads
// over her sheer (under her spanker boom, at 5.55); side: +1 port.
export const DAVITS = { z: 0.9, span: 2.5, out: 1.0, keel: -0.42, head: 1.2, side: 1, r: 0.06, paint: '#e6e2d6', spar: '#a8743e' };

// Her square masts' sails, from the foot of each mast up (heights up the mast from its origin, y up the mast, z forward;
// half: the yard's half length; r: its radius; reef: the share of the sail set at reef 0 to 3, clewed up to its yard as a
// reef is taken in: the royal and the upper topgallant first, then the lower topgallant and half the course, then the
// course, the upper topsail and the rest: hove to under her lower topsails). braceH: where each upper yard's braces come
// to the mast abaft (up it from its origin, ship.js mastPt); braceZ, sheetZ: the course's braces and sheets come to the
// rail this far abaft the mast (m).
const REEF = { course: [1, 1, 0.5, 0], lowerTop: [1, 1, 1, 1], upperTop: [1, 1, 1, 0], lowerGallant: [1, 1, 0, 0], upperGallant: [1, 0, 0, 0], royal: [1, 0, 0, 0] };
function squareMast(name, course, k, braceH, fwd = 0.55) {
  const Y = (n, h, half, r, reef) => ({ name: `${name} ${n}`, h: h * k, half: half * k, r: r * k, reef });
  return {
    yards: [{ ...Y('course', 12.4, 10.6, 0.28, REEF.course), name: course || `${name} course` },
      Y('lower topsail', 15.3, 9.7, 0.25, REEF.lowerTop), Y('upper topsail', 19.1, 8.8, 0.22, REEF.upperTop),
      Y('lower topgallant', 22.2, 7.5, 0.19, REEF.lowerGallant), Y('upper topgallant', 25.0, 6.5, 0.16, REEF.upperGallant),
      Y('royal', 27.7, 5.3, 0.135, REEF.royal)],
    foot: { h: 1.25, half: 9.9 * k },
    fwd, brace: 0.7, braceZ: 5.4, sheetZ: 3.0, braceH, fife: 0.75,   // (fwd: the yards hang well forward of each mast, so braced hard round they clear the lower shrouds by 0.2 m and more; the fore's less, clear of the fore topmast staysail)
    // where the masts are doubled: the topmast's head (a cap and crosstrees, the topgallant mast fidded abaft it)
    doubling: 20.6 * k, top: 2.3 * k,
  };
}

export const BARQUE = {
  id: 'barque',
  // ── her shipyard entry (shipyard.js appends it to TIERS; stats measured by tests/yard/polars.mjs --tier=<tierOf('barque')>) ──
  yard: {
    id: 'barque', name: 'Four-masted barque', price: 150000, crew: 4, holdK: 20, lengthM: 55, mastH: 36.8, draught: 5.6,
    text: 'A 55 metre steel four-masted barque, the flagship of the yard: square sails on her fore, main and mizzen masts, six to a mast, a gaff spanker on her jigger and three headsails on a long bowsprit. She carries about 20,000 kilograms of cargo, sleeps her crew in any weather and has the most slots of any boat. She is slow to windward and the fastest ship at sea with the wind on the quarter, and she takes half a minute to turn. She is too big to lie alongside any quay: she anchors off and you row ashore in her boat, and a harbour tow brings her in and out of port for a fee.',
    tune: { hull: 2.5, acc: 0.13, turn: 0.18, turnLag: 0.2, flow: 4.0, heel: 1.05, lee: 1.0, knock: 0.22, gale: 4, point: -0.16, wakeW: 4.0, wakeL: 7.0, longW: 2.2 }, K: 1.2, polar: { close: 0.7, free: 1.2, run: 2.5 },
    square: { close: 0.5, free: 1.3, run: 2.0, min: Math.PI / 2 - 0.7, max: Math.PI / 2 },
    stats: { speed: 13.3, turn: 27.9, accel: 51.7, heel: 7 },   // measured: polars.mjs (best speed and half a turn at 7 m/s, 90 % of full speed from rest, heel close-hauled at 11 m/s)
    anchorsOff: true,   // she lies alongside no quay (docking.js), anchors off and goes ashore in her boat; the tow (tow.js)
  },
  slots: [8, 6, 8, 10, 8],
  // rowing.js ROW_TIERS: no sweeps (pairs 0); `noRow` is what she says when you try
  row: { name: 'sweeps', pairs: 0, Lo: 9, inb: 1.6, blade: 2, z: [], period: 4.6, reach: 0.9, eff: 3, thrust: 0.3, c1: 0.1, c2: 0.08, inertia: 0.5, yaw: 0.05, yawDamp: 0.35,
    noRow: 'She is too big to row: a ship this size needs wind, or a tow, to move.' },
  canal: { name: 'four-masted barque', beam: 10.42, room: 24.0 },   // (mangroves.js: her beam; she is stopped at every canal mouth)
  caskLitres: 800,   // modes.js SURVIVAL: the biggest water stores
  live: 8,           // galley.js LIVE_SLOTS: live fish her tanks hold
  // ── below (cabins.js SPECS, as the brigantine's): the saloon aft under the chart house and on forward under her deck to the
  // bulkhead at 5.2, the galley along its starboard side; the hold forward of it under the after hatch, the jigger mast
  // coming down through it; a bulkhead at 12.6 with an open doorway, and the half deck beyond it (the apprentices' berths).
  // head: her deck stands so high that the chart house roof is 3 m over the saloon's sole; a deckhead 2.55 m up closes it
  // (with room for the chart on the step under the deck forward of it), the companion and skylight in wells to the roof
  // xs 2.0: a saloon about 4 m across between the settees; walkFwd: you walk on through the door into the hold and the half
  // deck (cabins.js walkForward), the doorways wide enough for it (doorW, part.w)
  cabin: { sole: 0.55, za: -0.41, zf: 5.2, xs: 2.0, seat: 0.96, shelf: 1.41, berth: 1.0, ladder: 0.12, hatch: 0.58, walkZ1: 4.6, head: 2.55, walkFwd: {},
    fwd: { z1: 16.6, step: 0.1, name: 'hold', door: 'door', doorX: 0.45, doorW: 0.45, hatch: [9.6, 11.4], part: { z: 12.6, name: 'half deck', dx: 0.6, w: 0.45 } } },
  // ── her lines and rig (ship.js RIG). Boat frame: +z forward, the stern at z -3.3, her stem at -3.3 + L. ──
  rig: {
    // plank: her deck planks' scale (ship.js hull material: 0.118 m a plank at 1, so about 13.5 cm, not the 33 cm dk would give her)
    // hullSub: hull stations between each pair of her lines' (ship.js buildBigHull; 24 by the sloop's rule, which her far triangle cap cannot afford)
    L: 55.0, hullSub: 6, plank: 1.15, hullLift: LIFT, beamK: 4.4, bul: 1.05, rise: 1.0, keelK: 5.0, lift: LIFT + POOP.h, sprit: 13.5, spritUp: 0.3, rollerX: 0.6, ensignOff: 0.9, gaff: true, barque: true, canvas: true, like: 3, partK: 1.8,
    // squareLod (brig.js): her yards' spars of 6 sides, and far off her square sails drawn through every 3rd row and 2nd column
    // of their cloth (72 triangles a sail, not 432), for her far triangle cap
    squareLod: { yard: 6, far: [3, 2] },
    headFoot: [0, 0.42, 1], headR: [4.8, 7.0, 8.4], headAt: [18.6, 21.6, 26.0],   // (headAt: the stays' heads up her foremast, each clear of a yard: under the upper topsail yard, the topmast head above it, the topgallant above its upper yard)
    bowLamp: 0.2, noBurgee: true, taff: 0.3, backRope: 'stem', footIn: 3.1, rods: [0.3, 0.25], rodLift: 0.17, pennant: 0.95,   // (brig.js buildSprit: the martingale's back rope to her stem below the rail, the footropes clear of her knee and the bow lantern; rods, rodLift: ship.js, her rod holders by the quarters, the rods' butts over her taffrail; pennant: its size, flying clear of the main topgallant stay)
    // B: a long parallel middle body, a fine entrance and a clean run; K: the forefoot kept down, the run lifted under the counter
    shape: { B: [0.8, 1.1, 1.04, 1.04, 1.13, 1.36, 1.5, 1], K: [0.3, 0.2, 0, 0, 0, 0, 0.05, 0.0] },
    // masts[0] the jigger (gaff spanker, ocean.js swings its boom); masts[1..3] the mizzen, main and fore, square-rigged
    masts: [
      { z: 6.6, y: 5.55, boom: 10.2, luff: 11.0, gaff: 7.6, gam: 0.9, hounds: 12.4, h: 24.5, rake: 0.05, r: 0.3, name: 'Spanker' },   // (the gooseneck 3 m over her deck: the boom clears the chart house roof by a metre; the hounds and the truck where they were)
      { z: 17.8, y: 4.4, hounds: 13.0, h: 30.4, rake: 0.045, r: 0.34, name: 'Mizzen', square: squareMast('Mizzen', 'Crossjack', 0.94, [null, 12.0, 13.6, 15.5, 18.0, 21.0]) },
      { z: 29.2, y: 4.6, hounds: 13.8, h: 32.4, rake: 0.04, r: 0.36, name: 'Main', square: squareMast('Main', null, 1, [null, 12.4, 15.0, 19.2, 22.0, 25.0]) },
      { z: 40.6, y: 5.2, hounds: 13.5, h: 31.4, rake: 0.035, r: 0.35, name: 'Fore', square: squareMast('Fore', null, 0.98, [null, 13.0, 15.6, 19.8, 22.6, 25.6], 0.42) },
    ],
    heads: ['Fore topmast staysail', 'Inner jib', 'Outer jib'],
    // the chart house on the poop over the companion by the helm (a man stands in it: 1.9 m, its door 1.75), the after hatch, the
    // main hatch amidships (between the mizzen and the mainmast), the midship deckhouse (galley and crew: 2.1 m high, its doors 1.8; the boats on skids over it,
    // buildBarqueGear), and the fore hatch abaft the windlass
    houses: [{ z0: -0.45, z1: 2.6, w: 1.5, h: 1.9, dog: true, door: true, doorH: 1.75 },
      { z0: 9.6, z1: 11.4, w: 1.0, h: 0.26, low: true },
      { z0: 23.0, z1: 24.4, w: 0.85, h: 0.22, low: true },
      { z0: 31.8, z1: 38.8, w: 2.6, h: 2.1, ports: [33.0, 34.6, 36.2, 37.6], portFit: true, roofDark: true, door: true, doorH: 1.8, slide: false, flueZ: 38.2 },
      { z0: 42.3, z1: 43.5, w: 0.9, h: 0.2, low: true }],
    // boxes (crew.js: where the walkers do not go, about the middle line): the breaks of the poop and the fo'c'sle head between their
    // ladders, the capstans, the windlass, the wheel's binnacle stands clear of the helm; ownFife: her fife rails are her own (barque.js)
    boxes: [{ x: 2.82, z0: POOP.z1 - 0.4, z1: POOP.z1 + 0.12 }, { x: 1.12, z0: FOC.z0 - 0.12, z1: FOC.z0 + 0.4 },
      { x: 0.62, z0: 47.2, z1: 48.4 }, { x: 0.62, z0: 26.0, z1: 27.2 }, { x: 1.62, z0: 43.8, z1: 44.75 },
      { x: 1.2, z0: 29.0, z1: 30.25 }, { x: 1.2, z0: 40.4, z1: 41.6 }, { x: 1.2, z0: 17.6, z1: 18.8 }, { x: 0.9, z0: 6.4, z1: 7.4 },
      { cx: BINNACLE[0], hx: 0.45, z0: BINNACLE[1] - 0.32, z1: BINNACLE[1] + 0.32 }],   // the binnacle, off the middle line: its pedestal, hood and corrector spheres (Phase 14)
    ownFife: true, mastPaint: '#e2d2a6', mastSides: 14,
    smoker: { x: 2.9, z: 0.2 },   // her smoker (its middle) on the port side deck by the chart house, clear of her bulwark (galley.js)
    fenders: [5.0, 20.0, 38.0],   // (the after pair forward of the poop: her quarter boat hangs abreast the chart house)
    hullPorts: [0.6, 2.4, 4.2],
    lantern: [-0.9, 1.82 + LIFT, -2.85],
    post: 1.2, plateY: null,
    // her ship's boat (ship.js buildShipsBoat, shipsboat.js): the dinghy in radial davits on her port quarter (DAVITS), lowered
    // to port at anchor on its falls; stand: where on deck you stand by it to lower it (x, boat frame)
    shipsBoat: { small: 'dinghy', z: DAVITS.z, side: DAVITS.side, stand: 3.4, davits: { plan: davitPlan } },
    // her helm camera (camera.js shipCam): closer than the chase camera every boat has (back < 1, so she fills more of the
    // picture), higher (pitch + up, rad) and looking higher (look, m); at the nearest zoom the boom stops at min (m) so her
    // trucks and her taffrail stay in frame
    // deck: her quarterdeck view (camera.js), the eye 3 m over her poop just forward of the helm, looking forward
    shipCam: { back: 0.6, up: 0.1, look: 11, min: 86, deck: [3.21 + 3.0, -1.0] },
  },
  // her hull's character (hulls.js HULLS and SHAPES, registered by ship.js under her tier): a steel hull, black topsides with
  // a white band at her deck's level (band: m below the sheer, the hull's own stripe rows, ship.js buildBigHull, so it follows
  // her skin) and painted black ports along it (ports: hulls.js), a clipper bow with a short knee under the bowsprit, an
  // elliptical counter
  hull: { name: 'four-masted barque', bow: 'clipper', knee: 0.5, stern: 'counter', keel: { fwd: 0.6, toe: 0.24, root: 0.12, foot: 0.09 },
    transom: 'hull', wale: [], band: [0.8, 1.5], ports: { z0: 7.4, z1: 42.0, step: 2.6, w: 0.5, h: 0.4, color: '#16181b' }, gilt: '#d7b157',
    paint: { hull: '#1d2024', stripe: '#ebe6da', bottom: '#8a3a2a', boot: '#e9e3d4' } },
  shape: { dS: [0.4, 0.3, 0.26, 0.24, 0.26, 0.34, 0.5, 0.66], deck: { from: -0.45, ramp: 6, share: 0.55 }, raised: [POOP, FOC],
    counter: { len: 2.2, knuckle: 1.5, sweep: 1.6, taper: 0.5, rake: 0.6 } },
  // the harbour tow (tow.js): its fee, how fast the tug tows her, where it leaves her
  tow: { fee: 400, speed: 2.2, out: 260, inOff: 90, near: 600 },
};
if (BARQUE.rig.plateY == null) delete BARQUE.rig.plateY;
// docking.js: what she says when you try to bring her alongside
export const RAISED = { POOP, FOC };
export const NO_MOOR = 'She is too big to lie alongside any quay. Anchor off (X) and go ashore in the ship\'s boat, or call the harbour tow.';

// Her tier number is her place in ship.js RIG (see brig.js setBrigTier).
let _tier = -1; const _wait = [];
export function setBarqueTier(t) { _tier = t; for (const f of _wait.splice(0)) f(t); }
export function onBarqueTier(f) { if (_tier >= 0) f(_tier); else _wait.push(f); }
Object.assign(BARQUE.row, { hull: BARQUE.yard.tune.hull, acc: BARQUE.yard.tune.acc, turn: BARQUE.yard.tune.turn });

// ───────────────────────────── Her gear ─────────────────────────────
/** Her bowsprit and jib-boom: the brigantine's (brig.js buildSprit), at her size. */
export function buildBarqueSprit(B, D, G, K) { buildSprit(B, D, G, K); }
// Her deck gear, where it stands (boat frame, m). Everything here is drawn only: the walkers keep clear of it through rig.boxes.
export const GEAR = {
  BUFF: '#e2d2a6',                 // her masts' paint (steel masts, buff)
  catZ: 5.0,                       // her catheads, this far abaft her stem head
  capstans: [47.8, 26.6],          // on the fo'c'sle head, and on her main deck abaft the mainmast (r: the drum's)
  capR: 0.34,
  windlass: { z: 44.25, half: 1.0 },   // the windlass at the break of the fo'c'sle (her cables go to it from the hawse pipes)
  poopLadder: [2.95, 3.75],        // x from and to of the ladders down from the poop (each side), and the fo'c'sle's
  focLadder: [1.25, 1.85],
  wheel: { z: -3.85, r: 0.62 },    // the wheel over her rudder head, aft of the tiller; the binnacle to starboard, beside the helm's well
  binnacle: BINNACLE,
  skids: [32.6, 37.9],             // the boats on skids over the midship house (z of the skids), each boat 5.6 m long
  boats: { x: 1.2, z0: 32.45, z1: 38.05, beam: 1.7, depth: 0.72 },
  doors: [32.6, 38.0],             // the midship house's side doors (z of their middles), 0.7 m wide and 1.8 m high
};
/**
 * Her own gear: a top on each square mast's lower masthead and the doubling at each topmast's head with the topgallant mast
 * above it (brig.js), catheads with their anchors, and (buildDeckGear) her poop and fo'c'sle head, capstans, windlass, wheel
 * and binnacle, fife rails and pin rails at her size, the midship house's doors and her boats on skids over it.
 * B, D: the hull batch and the details batch (boat frame); RB: the rig batch; G: her RIG entry; K: ship.js's kit.
 */
export function buildBarqueGear(B, D, RB, G, K) {
  const KB = Object.create(K, { SPRUCE: { value: GEAR.BUFF } });   // (her tops' and doublings' spars in her masts' buff)
  G.masts.forEach((m, i) => {
    if (!m.square) return;
    barqueTop(RB, G, KB, i, m.square.top);
    buildDoubling(RB, G, KB, i, m.square.doubling, m.h - 0.1, 1.6);
  });
  B.tag('barquecatheads'); D.tag('barquecatheads'); buildCatheads(B, G, K, G.bow - GEAR.catZ, 1.6);
  buildDeckGear(B, D, G, K);
  buildDavits(B, D, G, K);
}

// Her top on mast i (as brig.js buildTop, at her size, but light): a frame round its rim and open gratings of slats either side of
// the lubber's hole, the after rail on three stanchions. w: its half width.
function barqueTop(RB, G, K, i, w) {
  const { C } = K, f = G.masts[i], P = K.gaffPlan(G)[i];
  RB.xform(P.F); RB.tag('mast' + i);
  const y = f.hounds + 0.08, z0 = -P.rH - 0.75 * (w / 1.15), z1 = P.zT + 0.55 * (w / 1.15), L = z1 - z0, zc = (z0 + z1) / 2;
  for (const sx of [1, -1]) {
    RB.box(0.09, 0.09, L, K.SPRUCE, sx * w, y, zc);                                                   // the rim, outboard
    RB.box(0.07, 0.07, L, K.SPRUCE, sx * 0.32, y, zc);                                                // the lubber's hole's side
    for (let k = 0; k < 5; k++) RB.box(w - 0.38, 0.035, 0.09, K.SPRUCE, sx * (0.32 + (w - 0.32) / 2), y + 0.02, lerp(z0 + 0.12, z1 - 0.12, k / 4));   // the gratings' slats
  }
  RB.box(2 * w + 0.09, 0.09, 0.09, K.SPRUCE, 0, y, z0); RB.box(2 * w + 0.09, 0.09, 0.09, K.SPRUCE, 0, y, z1);   // the rim fore and aft
  for (const sx of [1, -1, 0]) RB.box(0.05, 0.55, 0.05, C.trim, sx * w * 0.95, y + 0.3, z0 + 0.02);    // the after rail's stanchions
  RB.box(2 * w + 0.06, 0.05, 0.05, C.trim, 0, y + 0.56, z0 + 0.02);
  RB.xform(null);
}
// A ladder of n treads from `top` down to `foot` (each { x, y, z }), w wide, into D.
function ladder(D, K, top, foot, w, n, color) {
  const { V } = K;
  for (const sx of [1, -1]) D.rod(V(top.x + sx * w / 2, top.y + 0.05, top.z), V(foot.x + sx * w / 2, foot.y, foot.z), 0.035, 0.035, color, 4, true);
  for (let k = 1; k <= n; k++) { const u = k / (n + 1); D.box(w, 0.04, 0.16, color, lerp(top.x, foot.x, u), lerp(top.y, foot.y, u), lerp(top.z, foot.z, u)); }
}
const lerp = (a, b, t) => a + (b - a) * t;

function buildDeckGear(B, D, G, K) {
  const { V, C } = K, dy = K.deckHeight, hb = (z, y) => K.halfBreadth(z, y), up = V(0, 1, 0), dk = K.dk, PL = K.plank;
  const { POOP: P, FOC: F } = RAISED, OAK = '#8a5a2e', IRON = '#2d2b29';
  // ── the breaks of the poop and the fo'c'sle head: a bulkhead across, the deck carried flush to it, a breastrail, ladders ──
  const brk = (z, zHi, dir) => {   // z: the bulkhead's face (the low end of the ramp); zHi: the high end; dir: +1 the raised deck lies forward
    const yl = dy(z), yh = dy(zHi), xl = hb(z, yl) - 0.02, xh = hb(z, yh) - 0.02, f = V(0, 0, -dir);
    B.tag('barquebreak');
    B.quad(V(-xl, yl - 0.01, z), V(xl, yl - 0.01, z), V(xh, yh, z), V(-xh, yh, z), C.cabin, f, f, f, f);
    B.quad(V(-xh, yh + 0.003, z), V(xh, yh + 0.003, z), V(hb(zHi, yh) - 0.02, yh + 0.003, zHi), V(-(hb(zHi, yh) - 0.02), yh + 0.003, zHi), C.deck, up, up, up, up, PL);
    B.box(2 * xh, 0.06, 0.12, C.trim, 0, yh - 0.01, z + dir * 0.04);   // the covering board along its edge
    B.box(2 * xl, 0.12, 0.04, C.trim, 0, yl + 0.06, z - dir * 0.02);   // a varnished foot
    return { yl, yh, xh };
  };
  const rail = (pts, yTop, n = 0) => {   // an open rail on turned stanchions through points [x, y, z] (their feet), yTop m above each
    D.tag('barquerails');
    for (let i = 0; i < pts.length; i++) { const [x, y, z] = pts[i]; D.rod(V(x, y, z), V(x, y + yTop, z), 0.028, 0.028, C.trim, 5, true);
      if (i) { const [a, b, c] = pts[i - 1]; D.rod(V(a, b + yTop, c), V(x, y + yTop, z), 0.035, 0.035, C.trim, 5, true); if (n) D.rod(V(a, b + yTop * 0.5, c), V(x, y + yTop * 0.5, z), 0.016, 0.016, C.trim, 4); } }
  };
  { // the poop's break: its breastrail across between the ladders, and a ladder down each side
    const z = P.z1, { yl, yh, xh } = brk(z, z - P.ramp, -1), L = GEAR.poopLadder, xr = L[0] - 0.12;
    const pts = []; for (let k = 0; k <= 6; k++) pts.push([lerp(-xr, xr, k / 6), yh + 0.02, z - 0.08]);   // (the stanchions on the covering board's top)
    rail(pts, 0.95, 1);
    for (const sx of [1, -1]) { rail([[sx * (L[1] + 0.12), yh + 0.02, z - 0.08], [sx * (xh - 0.12), yh + 0.02, z - 0.08]], 0.95, 1);
      ladder(D, K, V(sx * (L[0] + L[1]) / 2, yh, z + 0.045), V(sx * (L[0] + L[1]) / 2, yl, z + 0.5), L[1] - L[0] - 0.1, 2, OAK); }   // (its top against the bulkhead's face)
  }
  { // the fo'c'sle head: its break and breastrail, ladders, an open rail round it over the bulwark, a capstan on it
    const z = F.z0, { yl, yh, xh } = brk(z, z + F.ramp, 1), L = GEAR.focLadder, xr = L[0] - 0.12;
    const pts = []; for (let k = 0; k <= 4; k++) pts.push([lerp(-xr, xr, k / 4), yh + 0.02, z + 0.08]);
    rail(pts, 0.95, 1);
    for (const sx of [1, -1]) { rail([[sx * (L[1] + 0.12), yh + 0.02, z + 0.08], [sx * (xh - 0.12), yh + 0.02, z + 0.08]], 0.95, 1);
      ladder(D, K, V(sx * (L[0] + L[1]) / 2, yh, z - 0.045), V(sx * (L[0] + L[1]) / 2, yl, z - 0.5), L[1] - L[0] - 0.1, 2, OAK); }
    for (const sx of [1, -1]) {   // the rail round her head, on the cap rail, a metre over her fo'c'sle deck
      const side = [], cz = G.bow - GEAR.catZ; for (let k = 0; k <= 5; k++) { let zz = lerp(z + 0.08, G.bow - 1.6, k / 5); if (Math.abs(zz - cz) < 0.6) zz = cz + Math.sign(zz - cz || 1) * 0.6; side.push([sx * (K.beamAt(zz) - 0.04 * dk), K.sheerAt(zz) + 0.02 * dk, zz]); }   // (each stanchion clear of the cathead)
      D.tag('barquerails');
      for (let k = 0; k < side.length; k++) { const [x, y, zz] = side[k], top = dy(zz) + 1.0; D.rod(V(x, y, zz), V(x, top, zz), 0.026, 0.026, C.trim, 5, true);
        if (k) { const [a, , c] = side[k - 1]; D.rod(V(a, dy(c) + 1.0, c), V(x, top, zz), 0.034, 0.034, C.trim, 5, true); } }
    }
  }
  { // a gilt scroll across her counter under her name (ship.js puts the name high on the transom: its top 0.13 dk under the sheer)
    const st = K.stern, k = 1 + 0.22 * (G.like ?? 3), top = K.sheerAt(st) - 0.13 * dk, ys = top - 0.24 * k - 0.1, x0 = K.halfBreadth(st, ys) * 0.78, gilt = '#d7b157';
    const P = (x, y) => V(x, y, K.transomZ(y) - 0.018);
    D.tag('barquescroll');
    let a = P(-x0, ys); for (let i = 1; i <= 16; i++) { const t = i / 16, b = P(lerp(-x0, x0, t), ys + 0.05 * Math.sin(4 * Math.PI * t)); D.rod(a, b, 0.016, 0.016, gilt, 4); a = b; }
    for (const sx of [1, -1]) { let c = P(sx * x0, ys); for (let i = 1; i <= 8; i++) { const ph = i / 8 * Math.PI * 1.6, r = 0.07 * (1 - i / 12), q = P(sx * (x0 + r * Math.sin(ph)), ys + r * (1 - Math.cos(ph))); D.rod(c, q, 0.014, 0.014, gilt, 4); c = q; } }
  }
  // ── capstans: a drum with whelps, a head with its bar holes, on a step ──
  D.tag('barquecapstan');
  for (const z of GEAR.capstans) {
    const y = dy(z), r = GEAR.capR;
    D.geo(new THREE.CylinderGeometry(r + 0.16, r + 0.2, 0.1, 12), OAK, D.at(0, y + 0.05, z));                    // the step
    D.geo(new THREE.CylinderGeometry(r * 0.82, r, 0.62, 12, 1, true), IRON, D.at(0, y + 0.41, z));               // the barrel
    for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; D.box(0.07, 0.6, 0.09, OAK, Math.sin(a) * (r * 0.92), y + 0.41, z + Math.cos(a) * (r * 0.92), 0, a, 0); }   // its whelps
    D.geo(new THREE.CylinderGeometry(r + 0.1, r + 0.06, 0.2, 12), OAK, D.at(0, y + 0.82, z));                    // the drumhead
    for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; D.box(0.07, 0.07, 0.02, C.dark, Math.sin(a) * (r + 0.101), y + 0.84, z + Math.cos(a) * (r + 0.101), 0, a, 0); }   // the bar holes
    D.geo(new THREE.CylinderGeometry(0.12, 0.14, 0.08, 10), C.brass, D.at(0, y + 0.96, z));                     // the cap
  }
  { // the windlass at the break of the fo'c'sle: a barrel between two bitts, a gypsy outboard of each, the pawl bitt, the brake
    const W = GEAR.windlass, z = W.z, y = dy(z), hw = W.half;
    D.tag('barquewindlass');
    D.geo(new THREE.CylinderGeometry(0.26, 0.26, 2 * hw, 10), IRON, D.at(0, y + 0.42, z, 0, 0, Math.PI / 2));
    for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; D.box(2 * hw - 0.1, 0.05, 0.06, OAK, 0, y + 0.42 + Math.cos(a) * 0.27, z + Math.sin(a) * 0.27, a, 0, 0); }
    for (const sx of [1, -1]) {
      D.box(0.24, 0.95, 0.5, OAK, sx * (hw + 0.12), y + 0.475, z); D.box(0.3, 0.06, 0.56, OAK, sx * (hw + 0.12), y + 0.97, z);   // a bitt and its cap
      D.rod(V(sx * (hw - 0.05), y + 0.42, z), V(sx * (hw + 0.47), y + 0.42, z), 0.08, 0.08, IRON, 8, true);                     // the shaft through the bitt
      D.geo(new THREE.CylinderGeometry(0.3, 0.36, 0.18, 10), IRON, D.at(sx * (hw + 0.33), y + 0.42, z, 0, 0, Math.PI / 2));   // the gypsy
      D.rod(V(sx * (hw + 0.44), y + 0.42, z), V(sx * (hw + 0.55), y + 0.9, z - 0.55), 0.03, 0.025, IRON, 5, true);              // a brake lever
    }
    D.box(0.2, 1.0, 0.2, OAK, 0, y + 0.5, z + 0.42); D.box(0.1, 0.06, 0.3, IRON, 0, y + 0.72, z + 0.27);              // the pawl bitt and its pawl
  }
  { // the wheel over the rudder head (her helmsman steers by the tiller from his seat: no standing helm pose yet), and the binnacle
    const Wh = GEAR.wheel, z = Wh.z, y = dy(z), hy = y + 1.15, r = Wh.r;
    D.tag('barquewheel');
    D.box(0.5, 0.95, 0.7, C.trim, 0, y + 0.47, z - 0.42);                                                          // the wheel box over the rudder head
    D.box(0.12, 1.15, 0.12, C.trim, 0, y + 0.58, z + 0.06);                                                         // its standard
    D.geo(new THREE.TorusGeometry(r, 0.035, 5, 20), C.trim, D.at(0, hy, z + 0.14));                                 // the rim
    D.geo(new THREE.CylinderGeometry(0.09, 0.09, 0.16, 8), C.brass, D.at(0, hy, z + 0.14, Math.PI / 2, 0, 0));      // the hub
    for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4, c = Math.cos(a), s2 = Math.sin(a);
      D.rod(V(c * 0.08, hy + s2 * 0.08, z + 0.14), V(c * (r + 0.16), hy + s2 * (r + 0.16), z + 0.14), 0.022, 0.016, C.trim, 4, true); }   // spokes and their handles
    const [bx, bz] = GEAR.binnacle, by = dy(bz);
    D.geo(new THREE.CylinderGeometry(0.16, 0.22, 1.0, 8), C.trim, D.at(bx, by + 0.5, bz));                       // the binnacle's pedestal
    D.geo(new THREE.SphereGeometry(0.2, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), C.brass, D.at(bx, by + 0.97, bz));  // its brass hood
    D.box(0.62, 0.04, 0.06, C.brass, bx, by + 0.92, bz);
    D.geo(new THREE.CylinderGeometry(0.205, 0.17, 0.08, 10), C.brass, D.at(bx, by + 0.98, bz));                   // the hood's collar on the pedestal                                                          // the arms of the corrector spheres
    for (const sx of [1, -1]) D.geo(new THREE.SphereGeometry(0.075, 8, 6), '#3a5a3a', D.at(bx + sx * 0.3, by + 0.92, bz));   // the corrector spheres
  }
  // ── fife rails round her masts' feet, on her open deck: an open U before each mast, turned posts and a row of pins ──
  for (const m of G.masts) {
    const mz = K.mastZAt(m, dy(m.z)), fz = mz + (m.square ? 0.95 : 0.75), y = dy(fz), w = m.square ? 1.1 : 0.8, h = 0.85;
    B.tag('fiferail');
    B.box(2 * w + 0.16, 0.08, 0.16, OAK, 0, y + h, fz);                                                             // the rail across
    for (const sx of [1, -1]) { B.box(0.16, 0.08, fz - mz + 0.1, OAK, sx * w, y + h, (fz + mz) / 2 - 0.05);       // its arms back beside the mast
      for (const zz of [fz, mz]) B.box(0.12, h, 0.12, OAK, sx * w, y + h / 2, zz); }                                // the posts
    B.box(0.12, h, 0.12, OAK, 0, y + h / 2, fz);
    D.tag('fiferail');
    for (let k = 0; k < 10; k++) { const x = lerp(-w + 0.12, w - 0.12, k / 9); D.rod(V(x, y + h - 0.07, fz), V(x, y + h + 0.16, fz), 0.018, 0.024, C.margin, 4, true); }
    for (const sx of [1, -1]) for (const u of [0.35, 0.75]) D.geo(new THREE.TorusGeometry(0.13, 0.032, 4, 9), C.rope, D.at(sx * (w - 0.12) * u, y + h - 0.12, fz + 0.06, 0, 0, 0, 1, 1.6, 1));   // coils hung on the pins
  }
  // ── pin rails inside her bulwarks abreast of every mast: a heavy rail on knees, a row of pins, coils hung on them ──
  for (const m of G.masts) for (const sx of [1, -1]) {
    const zc = K.mastZAt(m, dy(m.z)) - 0.9, z0 = zc - 1.2, z1 = zc + 1.2, x = (z) => sx * (K.deckEdge(z) - 0.14), y = (z) => dy(z) + 0.78;
    B.tag('barquepinrails');
    B.rod(V(x(z0), y(z0), z0), V(x(z1), y(z1), z1), 0.08, 0.08, OAK, 4, true);   // (along her side, as her deck rises and narrows)
    for (const z of [z0 + 0.3, z1 - 0.3]) B.box(0.1, 0.78, 0.1, OAK, x(z), dy(z) + 0.39, z);
    D.tag('barquepinrails');
    for (let k = 0; k < 8; k++) { const z = lerp(z0 + 0.15, z1 - 0.15, k / 7); D.rod(V(x(z), y(z) - 0.06, z), V(x(z), y(z) + 0.17, z), 0.018, 0.024, C.margin, 4, true); }
    for (const k of [1, 4, 6]) { const z = lerp(z0 + 0.15, z1 - 0.15, k / 7); D.geo(new THREE.TorusGeometry(0.13, 0.03, 4, 9), C.rope, D.at(x(z), y(z) - 0.17, z, 0, Math.PI / 2, 0, 1, 1.6, 1)); }
  }
  // ── the midship house: a door in each side wall forward and aft (deckhouse.js draws its after door), boats on skids over it ──
  { const h = G.houses.find((q) => q.slide === false), zm = (h.z0 + h.z1) / 2, top = dy(zm) + h.h, tw = top + 0.025, wb = h.w, wt = wb * 0.89;
    B.tag('house3');
    for (const zc of GEAR.doors) for (const sx of [1, -1]) {
      const yb = dy(zc) - 0.02, xa = (y) => lerp(wb, wt, (y - yb) / (tw - yb)) + 0.014, y0 = yb + 0.16, y1 = y0 + 1.8, n = V(sx, 0.14, 0).normalize();
      B.quad(V(sx * xa(y0), y0, zc - 0.35), V(sx * xa(y0), y0, zc + 0.35), V(sx * xa(y1), y1, zc + 0.35), V(sx * xa(y1), y1, zc - 0.35), OAK, n, n, n, n);   // the door
      for (const dz of [-0.4, 0.4]) B.quad(V(sx * (xa(y0) + 0.004), y0, zc + dz - 0.05), V(sx * (xa(y0) + 0.004), y0, zc + dz + 0.05), V(sx * (xa(y1 + 0.08) + 0.004), y1 + 0.08, zc + dz + 0.05), V(sx * (xa(y1 + 0.08) + 0.004), y1 + 0.08, zc + dz - 0.05), C.trim, n, n, n, n);   // its frame
      B.quad(V(sx * (xa(y1) + 0.004), y1, zc - 0.45), V(sx * (xa(y1) + 0.004), y1, zc + 0.45), V(sx * (xa(y1 + 0.08) + 0.004), y1 + 0.08, zc + 0.45), V(sx * (xa(y1 + 0.08) + 0.004), y1 + 0.08, zc - 0.45), C.trim, n, n, n, n);
      D.tag('house3'); D.geo(new THREE.SphereGeometry(0.035, 6, 4), C.brass, D.at(sx * (xa(y0 + 0.95) + 0.03), y0 + 0.95, zc + 0.25));   // the handle
    }
    // the boats on skids: two skids across the roof on chocks, a boat on each side of the middle, right way up under a cover
    const Bt = GEAR.boats, ry = top + 0.02 + 0.065, sy = ry + 0.28;
    D.tag('barqueboats');   // (the boats and their skids, one piece)
    for (const z of GEAR.skids) { D.box(2 * (Bt.x + Bt.beam / 2) + 0.3, 0.14, 0.18, OAK, 0, sy - 0.07, z);
      for (const sx of [-1, 0, 1]) D.box(0.16, sy - 0.14 - ry, 0.16, OAK, sx * (Bt.x + Bt.beam / 2 - 0.1), (ry + sy - 0.14) / 2, z); }
    for (const sx of [1, -1]) skidBoat(D, K, sx * Bt.x, sy - 0.03, Bt);   // (her keel bedded on the skids)
  }
}

// A ship's boat on her skids, right way up (keel at y), under a canvas cover: a lofted hull of 9 stations, the cover across her gunwales.
function skidBoat(D, K, xc, y, Bt) {
  const { V, C } = K, N = 9, L = Bt.z1 - Bt.z0, half = Bt.beam / 2, dep = Bt.depth;
  const sec = (u) => { const w = Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0, u))), 0.55), z = Bt.z0 + u * L, sh = 0.12 * Math.pow(2 * u - 1, 2);
    return [V(0, y + 0.02 + 0.08 * Math.pow(2 * u - 1, 2) * 0, z), V(half * 0.55 * w, y + 0.12, z), V(half * 0.92 * w, y + dep * 0.55, z), V(half * w, y + dep + sh, z)]; };
  D.tag('barqueboats');
  let a = sec(0);
  for (let i = 1; i <= N; i++) { const b = sec(i / N);
    for (const sx of [1, -1]) { const m = (p) => V(xc + sx * p.x, p.y, p.z);
      for (let r = 0; r < 3; r++) D.quad(m(a[r]), m(a[r + 1]), m(b[r + 1]), m(b[r]), r === 2 ? '#2c3a44' : '#f3efe6', null, null, null, null);   // her white sides, a dark sheer strake
      D.quad(m(a[3]), V(xc, a[3].y + 0.1, a[3].z), V(xc, b[3].y + 0.1, b[3].z), m(b[3]), '#d9cfb5');               // the cover, ridged over her middle
    }
    a = b; }
  D.box(0.06, dep * 0.9, 0.06, C.trim, xc, y + dep * 0.5, Bt.z0 + 0.06); D.box(0.06, dep * 0.9, 0.06, C.trim, xc, y + dep * 0.5, Bt.z1 - 0.06);   // stem and stern posts
}

// ── her quarter boat in radial davits ───────────────────────────────────────────────────────────────────────────────────────
// Two steel davits stepped inside her port bulwark abreast the chart house, each a post curving out over the side to a head
// with its block; the boat hangs under the heads, swung out, griped in against a spar on brackets from the posts, clear of
// her rail. davitPlan is shared with ship.js buildShipsBoat (where the boat hangs, its falls and gripes) and shipsboat.js
// (lowering and hoisting on the falls). Boat frame, m.
export function davitPlan(G, K) {
  const Dv = DAVITS, sx = Dv.side, z0 = Dv.z - Dv.span / 2, z1 = Dv.z + Dv.span / 2, sh = K.sheerAt(Dv.z);
  const xc = Math.max(K.beamAt(z0), K.beamAt(Dv.z), K.beamAt(z1)) + Dv.out, headY = sh + Dv.head, sparY = sh + 0.18;
  const footX = (z) => Math.min(K.deckEdge(z), K.beamAt(z) - 0.075 * K.dk) - 0.14;
  const heads = [z0, z1].map((z) => ({ z, x: sx * xc, y: headY, foot: { x: sx * footX(z), y: K.deckHeight(z), z } }));
  return { side: sx, x: sx * xc, keelY: sh + Dv.keel, headY, sparY, sparX: sx * (xc - 0.98), heads, z0, z1 };
}
function buildDavits(B, D, G, K) {
  const { V } = K, P = davitPlan(G, K), sx = P.side, r = DAVITS.r, sh = K.sheerAt(DAVITS.z), bend = sh + 0.45;
  B.tag('barquedavits');
  for (const h of P.heads) {
    const f = h.foot, a = V(f.x, bend, h.z), c = V(f.x, h.y + 0.3, h.z), e = V(h.x, h.y, h.z);
    B.rod(V(f.x, f.y, h.z), a, r * 1.15, r, DAVITS.paint, 6, true);                               // the post, from its step on deck
    let p = a; for (let k = 1; k <= 7; k++) { const t = k / 7, q = V(lerp(lerp(a.x, c.x, t), lerp(c.x, e.x, t), t), lerp(lerp(a.y, c.y, t), lerp(c.y, e.y, t), t), h.z);
      B.rod(p, q, r, r * (1 - 0.25 * t), DAVITS.paint, 6, true); p = q; }                         // the arm, curving out over the side
    B.geo(new THREE.CylinderGeometry(0.11, 0.13, 0.1, 8), DAVITS.paint, B.at(f.x, f.y + 0.05, h.z)); // its step
    B.box(0.12, 0.26, 0.1, '#3a3632', h.x, h.y - 0.13, h.z);                                      // the head block
    B.rod(V(f.x, P.sparY, h.z), V(P.sparX, P.sparY, h.z), 0.035, 0.035, DAVITS.paint, 5, true);   // the spar's bracket
  }
  B.rod(V(P.sparX, P.sparY, P.z0 - 0.15), V(P.sparX, P.sparY, P.z1 + 0.15), 0.06, 0.06, DAVITS.spar, 6, true);   // the griping spar
  void D; void sx;
}
