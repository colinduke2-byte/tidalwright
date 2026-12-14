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
import { buildSprit, buildTop, buildDoubling, buildCatheads, buildPinRails } from './brig.js';

const LIFT = 1.9;   // m her deck stands above a small boat's

// Her square masts' sails, from the foot of each mast up (heights up the mast from its origin, y up the mast, z forward;
// half: the yard's half length; r: its radius; reef: the share of the sail set at reef 0 to 3, clewed up to its yard as a
// reef is taken in: the royal and the upper topgallant first, then the lower topgallant and half the course, then the
// course, the upper topsail and the rest: hove to under her lower topsails). braceH: where each upper yard's braces come
// to the mast abaft (up it from its origin, ship.js mastPt); braceZ, sheetZ: the course's braces and sheets come to the
// rail this far abaft the mast (m).
const REEF = { course: [1, 1, 0.5, 0], lowerTop: [1, 1, 1, 1], upperTop: [1, 1, 1, 0], lowerGallant: [1, 1, 0, 0], upperGallant: [1, 0, 0, 0], royal: [1, 0, 0, 0] };
function squareMast(name, course, k, braceH) {
  const Y = (n, h, half, r, reef) => ({ name: `${name} ${n}`, h: h * k, half: half * k, r: r * k, reef });
  return {
    yards: [{ ...Y('course', 12.4, 10.6, 0.28, REEF.course), name: course || `${name} course` },
      Y('lower topsail', 15.3, 9.7, 0.25, REEF.lowerTop), Y('upper topsail', 19.1, 8.8, 0.22, REEF.upperTop),
      Y('lower topgallant', 22.2, 7.5, 0.19, REEF.lowerGallant), Y('upper topgallant', 25.0, 6.5, 0.16, REEF.upperGallant),
      Y('royal', 27.7, 5.3, 0.135, REEF.royal)],
    foot: { h: 1.25, half: 9.9 * k },
    fwd: 0.34, brace: 0.7, braceZ: 5.4, sheetZ: 3.0, braceH, fife: 0.75,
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
    tune: { hull: 2.5, acc: 0.13, turn: 0.18, turnLag: 0.2, flow: 4.0, heel: 0.8, lee: 1.0, knock: 0.22, gale: 4, point: -0.16 }, K: 1.2, polar: { close: 0.7, free: 1.2, run: 2.5 },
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
  cabin: { sole: 0.55, za: -0.41, zf: 5.2, xs: 0.6, seat: 0.96, shelf: 1.41, berth: 1.0, ladder: 0.12, hatch: 0.58, walkZ1: 1.0, head: 2.55,
    fwd: { z1: 16.6, step: 0.1, name: 'hold', door: 'door', hatch: [9.6, 11.4], part: { z: 12.6, name: 'half deck', dx: 0.6 } } },
  // ── her lines and rig (ship.js RIG). Boat frame: +z forward, the stern at z -3.3, her stem at -3.3 + L. ──
  rig: {
    // hullSub: hull stations between each pair of her lines' (ship.js buildBigHull; 24 by the sloop's rule, which her far triangle cap cannot afford)
    L: 55.0, hullSub: 6, beamK: 4.4, bul: 1.05, rise: 1.0, keelK: 5.0, lift: LIFT, sprit: 13.5, spritUp: 0.3, rollerX: 0.6, ensignOff: 0.9, gaff: true, barque: true, canvas: true, like: 3,
    // squareLod (brig.js): her yards' spars of 6 sides, and far off her square sails drawn through every 3rd row and 2nd column
    // of their cloth (72 triangles a sail, not 432), for her far triangle cap
    squareLod: { yard: 6, far: [3, 2] },
    headFoot: [0, 0.42, 1], headR: [4.8, 7.0, 8.4], headAt: [18.6, 21.6, 26.0],   // (headAt: the stays' heads up her foremast, each clear of a yard: under the upper topsail yard, the topmast head above it, the topgallant above its upper yard)
    bowLamp: 0.2, noBurgee: true, taff: 0.3, backRope: 'stem', footIn: 3.1, rods: [0.3, 0.25], rodLift: 0.17, pennant: 0.95,   // (brig.js buildSprit: the martingale's back rope to her stem below the rail, the footropes clear of her knee and the bow lantern; rods, rodLift: ship.js, her rod holders by the quarters, the rods' butts over her taffrail; pennant: its size, flying clear of the main topgallant stay)
    // B: a long parallel middle body, a fine entrance and a clean run; K: the forefoot kept down, the run lifted under the counter
    shape: { B: [0.8, 1.1, 1.04, 1.04, 1.13, 1.36, 1.5, 1], K: [0.3, 0.2, 0, 0, 0, 0, 0.05, 0.0] },
    // masts[0] the jigger (gaff spanker, ocean.js swings its boom); masts[1..3] the mizzen, main and fore, square-rigged
    masts: [
      { z: 6.6, y: 4.55, boom: 10.2, luff: 11.0, gaff: 7.6, gam: 0.9, hounds: 13.4, h: 25.5, rake: 0.05, r: 0.3, name: 'Spanker' },
      { z: 17.8, y: 4.4, hounds: 13.0, h: 30.4, rake: 0.045, r: 0.34, name: 'Mizzen', square: squareMast('Mizzen', 'Crossjack', 0.94, [null, 12.0, 13.6, 15.5, 18.0, 21.0]) },
      { z: 29.2, y: 4.6, hounds: 13.8, h: 32.4, rake: 0.04, r: 0.36, name: 'Main', square: squareMast('Main', null, 1, [null, 12.4, 15.0, 19.2, 22.0, 25.0]) },
      { z: 40.6, y: 5.2, hounds: 13.5, h: 31.4, rake: 0.035, r: 0.35, name: 'Fore', square: squareMast('Fore', null, 0.98, [null, 13.0, 15.6, 19.8, 22.6, 25.6]) },
    ],
    heads: ['Fore topmast staysail', 'Inner jib', 'Outer jib'],
    // the chart house over the companion by the helm, the after hatch, the boat's hatch amidships, the midship deckhouse
    // (galley and crew), the fore hatch, and the fo'c'sle house under the foremast
    houses: [{ z0: -0.45, z1: 2.6, w: 1.5, h: 1.05, dog: true, door: true },
      { z0: 9.6, z1: 11.4, w: 1.0, h: 0.26, low: true },
      { z0: 23.0, z1: 24.4, w: 0.85, h: 0.22, low: true },
      { z0: 32.6, z1: 37.4, w: 1.8, h: 0.85, ports: [33.4, 34.6, 35.8, 36.8], roofDark: true, door: true, flueZ: 36.9 },
      { z0: 44.6, z1: 46.0, w: 0.9, h: 0.2, low: true }],
    boxes: [],
    smoker: { x: 2.9, z: 0.2 },   // her smoker (its middle) on the port side deck by the chart house, clear of her bulwark (galley.js)
    fenders: [2.0, 20.0, 38.0],
    hullPorts: [0.6, 2.4, 4.2],
    lantern: [-0.9, 1.82 + LIFT, -2.85],
    post: 1.2, plateY: null,
    // her ship's boat (ship.js buildShipsBoat, shipsboat.js): the dinghy on chocks over the boat's hatch, lowered to port at anchor
    shipsBoat: { small: 'dinghy', z: 23.9, clear: 0.42, side: 1, chocks: [-1.32, 0.9] },
    // her helm camera (camera.js shipCam): closer than the chase camera every boat has (back < 1, so she fills more of the
    // picture), higher (pitch + up, rad) and looking higher (look, m); at the nearest zoom the boom stops at min (m) so her
    // trucks and her taffrail stay in frame
    shipCam: { back: 0.6, up: 0.1, look: 11, min: 86 },
  },
  // her hull's character (hulls.js HULLS and SHAPES, registered by ship.js under her tier): a steel hull, black with a white
  // band, a clipper bow with a short knee under the bowsprit, an elliptical counter
  hull: { name: 'four-masted barque', bow: 'clipper', knee: 0.5, stern: 'counter', keel: { fwd: 0.6, toe: 0.24, root: 0.12, foot: 0.09 },
    wale: [[2.2, 0.03, 'hull', 0.12], [6.0, 0.006, 'stripe', 0.6]], gilt: '#d7b157',
    paint: { hull: '#1d2024', stripe: '#ebe6da', bottom: '#8a3a2a', boot: '#e9e3d4' } },
  shape: { dS: [0.4, 0.3, 0.26, 0.24, 0.26, 0.34, 0.5, 0.66], deck: { from: -0.45, ramp: 6, share: 0.55 },
    counter: { len: 2.2, knuckle: 1.5, sweep: 1.6, taper: 0.34, rake: 0.6 } },
  // the harbour tow (tow.js): its fee, how fast the tug tows her, where it leaves her
  tow: { fee: 400, speed: 2.2, out: 260, inOff: 90, near: 600 },
};
if (BARQUE.rig.plateY == null) delete BARQUE.rig.plateY;
// docking.js: what she says when you try to bring her alongside
export const NO_MOOR = 'She is too big to lie alongside any quay. Anchor off (X) and go ashore in the ship\'s boat, or call the harbour tow.';

// Her tier number is her place in ship.js RIG (see brig.js setBrigTier).
let _tier = -1; const _wait = [];
export function setBarqueTier(t) { _tier = t; for (const f of _wait.splice(0)) f(t); }
export function onBarqueTier(f) { if (_tier >= 0) f(_tier); else _wait.push(f); }
Object.assign(BARQUE.row, { hull: BARQUE.yard.tune.hull, acc: BARQUE.yard.tune.acc, turn: BARQUE.yard.tune.turn });

// ───────────────────────────── Her gear ─────────────────────────────
/** Her bowsprit and jib-boom: the brigantine's (brig.js buildSprit), at her size. */
export function buildBarqueSprit(B, D, G, K) { buildSprit(B, D, G, K); }
/**
 * Her own gear: a top on each square mast's lower masthead and the doubling at each topmast's head with the topgallant mast
 * above it (brig.js), catheads with their anchors, pin rails inside her bulwarks abreast of every mast.
 * B, D: the hull batch and the details batch (boat frame); RB: the rig batch; G: her RIG entry; K: ship.js's kit.
 */
export function buildBarqueGear(B, D, RB, G, K) {
  G.masts.forEach((m, i) => {
    if (!m.square) return;
    buildTop(RB, G, K, i, m.square.top);
    buildDoubling(RB, G, K, i, m.square.doubling, m.h - 0.1, 1.6);
  });
  B.tag('barquecatheads'); D.tag('barquecatheads'); buildCatheads(B, G, K, G.bow - 5.0, 1.6);
  B.tag('barquepinrails'); D.tag('barquepinrails'); buildPinRails(B, D, G, K);
}
