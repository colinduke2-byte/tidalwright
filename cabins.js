// Tidewright walk-in cabins (docs/BOATS.md section 3): go below with E at the companionway, walk about a real cabin, use
// what is fitted. The view moves to a close inside camera that rides the boat (she still rolls and pitches), with the
// sea and the sky seen through the portholes, the open hatch and the skylight.
//
// const cabins = createCabins({ scene, boat, player, crew, cam, yard, state, map, camera, net, journal });
//   create it after everything else that wraps player.onInteract / onNear (it must be the outermost hook).
// cabins.update(dt, t)   once per frame, after player.update and BEFORE cam.update (it poses the lamp and the uniforms).
// cabins.below           true while the player is in a cabin (player.indoors says the same to player.js).
// cabins.goBelow() / goUp()   the same as E at the hatch / at the foot of the ladder (tests).
// cabins.restoreBelow(lx, lz, facing)   a save made below loads there (save-place.js): no ladder, no fade.
// buildInterior(tier, up) -> { group, plan } | null   the cabin of a boat tier as built (tests/ship/clip.mjs checks it).
//
// What is in a cabin today (each thing has a real use or is furniture; nothing is a placeholder):
//   the cutter (tier 1): a saloon under the deckhouse, standing headroom, settees both sides, shelves and lockers, a
//     hanging lamp, a chart on the forward bulkhead (E: the chart opens the map), clock and barometer, and an open
//     bookshelf to starboard where the journal lives (E: read it). With the bunk
//     part fitted the port settee is a made-up bunk with a quilt and a reading lamp (E after dark: sleep until morning,
//     which saves the game, the same as Z on deck), a cabin stove to starboard and a skylight over the bunk.
//   the schooner (tier 2): the same saloon, wider, the bunk running forward under the deck.
//   the sloop (tier 0): a small cuddy. There is no standing room, so below you sit on the berth.
//   the classic three-master (tier 3): a saloon like the schooner's, under her deckhouse (RIG[3].cabin), down the
//     companionway at its aft end, with the deckhouse's brass portholes and its butterfly skylight (open with or without
//     the bunk part). Her doghouse aft is the shelter by the helm: no door (a pane in its aft face) and no way below.
//   the fishing smack (tier 6): the schooner's saloon under her aft doghouse, forward of it the fish hold.
//   the pearl lugger (tier 7): a small low cabin under her deckhouse, sitting headroom like the sloop's cuddy: a berth to
//     port (the bunk with the bunk part), a settee to starboard where you sit, and forward of it a small galley at sitting
//     height (sink and two-burner stove: E looking forward cooks), its flue up to the pipe on the roof (bunk part).
//   the catamaran (tier 8): a saloon in her bridge-deck house (there is no depth under her bridge deck, and her hulls are
//     too shallow to sit up in), its sole in the bridge deck: the lugger's plan, wider. You come in through the house's door.
//   the dinghy and the flats skiff (tiers 4 and 5) are open boats: no cabin.
// The galley and the fish-keeping fittings (galley.js; cooking itself is Phase 6, so E at the stove, the sink, the grill and
// the smoker says what they are for and that cooking comes later):
//   the cutter and bigger: a galley along the starboard side beside the ladder (lockers, a sink with a brass tap, a two-burner
//     stove with a kettle and a pot, pans on the wall, a lamp over the sink). The cutter's port settee, bunk and lockers go on
//     as before; the stove with the bunk part is the cabin heater with its pipe on deck, and the galley stove is a different one.
//   the schooner and the three-master: with the livewell part, a glass-fronted livewell tank forward of the galley with the live
//     fish from the hold swimming in it (E: how many, and that live fish sell for a fifth more); with the ice chest part, an ice
//     chest (schooner) or a tall ice room with a heavy door (three-master). Without the part the run is the saloon's settee.
//   on deck (ship.js calls galley.js buildDeckFittings): a kettle grill on the stern rail of every keelboat, and a smoker on the
//     port side deck of the schooner and the three-master. E near the grill, the smoker, the livewell and the ice chest tells what
//     it is. Up to seven lamps (LAMPS) light the cabin at night: the galley, the tank, the ice room, the heater, the bunk, the hanging lamp.
//
// How it fits in. On deck the player is in mode 'crew' (crew.js walks them on the deck in boat space). Below, the mode
// stays 'crew' (so the bag, the map and co-op seats keep working) and player.indoors is true: this module takes over
// player.crewMove and walks them on the cabin sole instead, and cam.room places the camera. ship.js SHIP_CUT opens the
// portholes, the companionway, the skylight and the deck under the house in the hull's material while the camera is inside. The interior is one
// group on the boat, hidden on deck (it costs nothing there) and built the first time you go below on that boat.
// Co-op: going below is local for now. A friend aboard sees you standing at the hatch until you come back up.
import { isPlainPrompt } from './prompts.js';   // the one list of plain prompts (Phase 14)
import { audio } from './audio.js';   // the open air is muffled while you are below
import * as THREE from 'three';
import { RIG, hullMaskProfile, HULL_MASK_N, makeBatch as shipBatch, SHIP_CUT } from './ship.js';
import { HULL } from './ocean.js';   // (the sea is not drawn inside her: seaOut)
import { SHARED } from './shared.js';
import { LIVE_KG, tierOf } from './shipyard.js';
import { KETCH, buildLabBench } from './ketch.js';
import { BRIG, onBrigTier } from './brig.js';   // the brigantine's great cabin, hold and fo'c'sle (milestone 2)   // the expedition ketch's saloon and lab bench (fleet wave 2)
import { saloonStair } from './barquehouse.js';
import { BARQUE, onBarqueTier } from './barque.js';   // the four-masted barque's saloon, hold and half deck
import { buildFit, planFit, useFit, softPad, squareCushion } from './cabinfit.js';
import { WALLS } from './bulkheads.js';
import { CABIN_SHADE, SWAY_VERT, HANGS, WOODX, WOODY, BAG, kitBatch, piping, rbox, loft, WOODZ, oilskinCoat } from './cabinkit.js';   // the shade, what hangs, the shapes
import { coopHub } from './coophome.js';   // Phase 9: the bunk's co-op prompt   // the per-boat fittings below (berths, lockers, oilskins, the second compartments' things)
import { cabinLayout, galleyUnit, tankUnit, iceUnit, makeTankFish, plaque, deckSpots, liveItems, LIVE_SLOTS, SAY, LABEL, GALLEY_USE } from './galley.js';

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const damp = (rate, dt) => 1 - Math.exp(-rate * dt);
const V = (x, y, z) => new THREE.Vector3(x, y, z);

const WALK = 1.25, ACC = 10;                // walking in the cabin: m/s, m/s^2
const BODY = 0.19;                          // how close the body's centre comes to furniture, m
const FOV = 64, NEAR = 0.04;                // the inside camera
const EYE = 1.46;                           // eye height above the cabin sole when standing
const BODY_LOW = 0.13;                      // in a low cabin you go bent, between the berths' fronts
const BODY_FWD = 0.15;                      // and past the bunks and the mast forward, turned a little sideways
const HEAD = 0.15;                          // your eyes stay this far under the deckhead or its beams: you stoop where it is lower
const DOWN_T = 1.15, UP_T = 0.95, FADE = 0.24;   // the ladder, down and up (s); the fade on deck (s)

// Material codes (the batch's aDeck attribute): patterns drawn in the cabin shader.
const PAINT = 0, SOLE = 1, PANEL = 2, CLOTH = 3, BATTEN = 4, PBOARD = 5, QUILT = 6, RUG = 7, METAL = 8, GLOW = 9, SKY = 10, PAPER = 11, PRISM = 15;   // (PAPER: lit from inside after dark)
const COL = {
  paint: '#f4ecdc', wood: '#9a5a32', woodDark: '#6e3d22', teak: '#a8703f', lining: '#efe4cf', cushion: '#2f5470',
  cushionB: '#355f7d', sheet: '#f7f2e6', quilt: '#ffffff', brass: '#d6a94c', iron: '#2e2b29', rope: '#e9dcb8',
  oilskin: '#f2c230', rug: '#ffffff', glowLamp: '#ffd486', glowStove: '#ff7a2e', books: ['#8c2f2a', '#2c4e6e', '#3f6b45', '#c79a3b', '#6b3f63', '#d9cfb6', '#24394f', '#a3532c'],
};

const CUSH = [COL.cushion, COL.cushionB];   // (as built; a palette may bring its own: PALS cush)
// Each cabin's palette (SPECS pal): three materials and the frame. wall: the house walls ([colour, code]); bulk: the bulkheads;
// lining: the hull's ceiling (painted battens); head: the deckhead and the underside of the deck; beam: the deck beams, knees
// and clamps; trim: door frames; fwd: the second compartment's paint (fo'c'sles were painted white or whitewashed); sole: the
// sole's teak (teak and holly; a workboat's is plain deal).
const PALS = {   // cush: the seat and back cushions' cloth; quilt: a tint over the patchwork; books: how much of a shelf is books (else 0.78; the racer stows rolled charts and flags)
  base: { wall: ['#a5633a', 2], bulk: ['#a5633a', 2], lining: '#dcc49a', head: '#f4ecdc', beam: '#9a5a32', trim: '#6e3d22', fwd: '#ece4d2', sole: '#a8703f' },
  trader: { wall: ['#a5633a', 2], bulk: ['#a5633a', 2], lining: '#dcc49a', head: '#f4ecdc', beam: '#9a5a32', trim: '#6e3d22', fwd: '#ece4d2', sole: '#a8703f' , cush: ['#8a2f28', '#9a3b31'], quilt: '#f3e2c4', stove: '#e6dfca', pipe: '#d8a93e', coat: ['#34546e', 'straw'], ladder: ['#a3372a', '#a8703f', 'none'] },
  cuddy: { wall: ['#efe7d6', 5], bulk: ['#b9c8a8', 5], lining: '#e7ddc6', head: '#f6f1e6', beam: '#a86a3c', trim: '#8e5530', fwd: '#ece4d2', sole: '#a8703f', pipe: '#e6dcc2', ladder: ['#e9e0cb', '#a8703f', 'none'] },
  yacht: { wall: ['#f1eadb', 5], bulk: ['#8a4f2c', 2], lining: '#ebe2cd', head: '#f7f2e8', beam: '#94562f', trim: '#6e3d22', fwd: '#ebe4d3', sole: '#a8703f', stove: '#c4ccd0' },
  varnish: { wall: ['#8e532f', 2], bulk: ['#f0e9da', 5], lining: '#e2d2b0', head: '#f5efe2', beam: '#7a4426', trim: '#5e3220', fwd: '#e9e1cd', sole: '#a8703f', cush: ['#33597a', '#3d678a'], quilt: '#e3ebef', stove: '#e6dfca', pipe: '#dfe6e4', coat: ['#2f4560', 'none'], ladder: ['#eae3d2', '#8e532f', 'rope'] },
  mahogany: { wall: ['#7f4228', 2], bulk: ['#7f4228', 2], lining: '#d8c5a0', head: '#f4eee0', beam: '#5a2c19', trim: '#c79a4a', fwd: '#e6ddc8', sole: '#a8703f', cush: ['#742a2a', '#833535'], quilt: '#f3dcd2', stove: '#e9e2cf', pipe: '#d8b06a', coat: ['#23344c', 'brass'], ladder: ['#6e3520', '#8a4a2c', 'brass'] },
  greatcabin: { wall: ['#e6d5a8', 5], bulk: ['#e6d5a8', 5], lining: '#efe6cf', head: '#f6f1e4', beam: '#6a3420', trim: '#c79a4a', fwd: '#e6ddc8', sole: '#a8703f', cush: ['#8f5a2a', '#9f6833'], quilt: '#f4e6cc', dado: '#7a4022', pipe: '#e2c98f', stove: '#e9e2cf', coat: ['#3f5240', 'none'], ladder: ['#6a3420', '#a8703f', 'brass'] },   // (the brigantine: panels in buttermilk under mahogany beams; no port lets light in, so her paint must)
  saloon: { wall: ['#eee7d8', 5], bulk: ['#eee7d8', 5], lining: '#ebe3d0', head: '#f8f4ea', beam: '#5a2c19', trim: '#c79a4a', fwd: '#e6ddc8', sole: '#a8703f', cush: ['#33513f', '#3e604b'], quilt: '#e4ecdf', dado: '#6e3520', pipe: '#c9a45a', stove: '#e9e2cf', coat: ['#2b3a52', 'brass'], ladder: ['#eee7d8', '#7a4426', 'brass'] },   // (the barque: white and gold, mahogany overhead)
  work: { wall: ['#cdbf95', 5], bulk: ['#64735a', 5], lining: '#d9cfb2', head: '#efe8d6', beam: '#6f5a3e', trim: '#4e5a3c', fwd: '#c4b896', sole: '#8f7a5c', cush: ['#6d5f45', '#7b6c50'], quilt: '#e2d2b0', stove: '#e4dcc4', ladder: ['#8f7a5c', '#8f7a5c', 'none'] },
  white: { wall: ['#f3efe6', 5], bulk: ['#97c3b4', 5], lining: '#eee8da', head: '#f8f5ee', beam: '#e6dfcf', trim: '#b07a4a', fwd: '#eee8da', sole: '#a8703f', cush: ['#2b7178', '#35828a'], quilt: '#d6ebe8', stove: '#c4ccd0', pipe: '#e9e2cc', ladder: ['#eee8da', '#b07a4a', 'none'] },
  expedition: { wall: ['#c5cfc2', 5], bulk: ['#8a5a34', 2], lining: '#e3e1d4', head: '#f3f2ea', beam: '#86552f', trim: '#6e4326', fwd: '#e0ddcf', sole: '#a8703f', cush: ['#a8562c', '#b86637'], quilt: '#f0e2cc', stove: '#c4ccd0', pipe: '#f0dcb8', coat: ['#c4622c', 'oil'] },
  racer: { wall: ['#c79e68', 2], bulk: ['#c79e68', 2], lining: '#ece3cd', head: '#f4f1ea', beam: '#c9a26c', trim: '#8a643a', fwd: '#e6e0d0', sole: '#b38a5c', cush: ['#7a2430', '#862c38'], quilt: '#f3ddd2', books: 0.3, pipe: '#e6d2a8', lam: '#7a5230', rib: '#c9a26c', bag: '#2f5f86', stove: '#c4ccd0' },
};

// ───────────────────────────── The hull from inside ─────────────────────────────
// Half breadth and deck height from ship.js's hull mask (linear between its 24 stations: the chords lie inside the
// faired hull, so the lining is never outside her skin).
function hullOf(tier) {
  const G = RIG[tier], P = new Float32Array(HULL_MASK_N * 4), r = hullMaskProfile(tier, P), n = HULL_MASK_N;
  const at = (z, k) => { const u = clamp((z - r.z0) / (r.z1 - r.z0), 0, 1) * (n - 1), i = Math.min(n - 2, Math.floor(u)), f = u - i; return P[i * 4 + k] * (1 - f) + P[(i + 1) * 4 + k] * f; };
  const half = (z, y) => { const b = at(z, 0), s = at(z, 1), k = at(z, 2), pw = at(z, 3); return b * Math.pow(clamp((y - k) / (s - k), 0, 1), pw); };
  return { G, half, deck: (z) => at(z, 1) - G.lines.bul, sheer: (z) => at(z, 1), beam: (z) => at(z, 0), bul: G.lines.bul, dz: G.lines.stern + 3.3 };   // (dz: a counter carries the stern rail and the grill aft: galley.js)
}

// A cabin that is a house on deck (the catamaran's saloon): the 'hull' round it is the house's own walls at the deck (a hand's
// breadth outside their inner face), so the lining is the walls' foot and there are no side decks inside.
function houseHull(tier) {
  const H = hullOf(tier), h = H.G.houses[H.G.cabin || 0];
  return { ...H, half: () => h.w + 0.012 };
}

/** The sea's cut (ocean.js HULL.uHull) for the player inside a deep cabin: her profile P drawn fuller low down and a little deeper. */
export function seaCut(P) { for (let i = 0; i < P.length; i += 4) { P[i + 2] -= 0.6; P[i + 3] *= 0.2; } return P; }

// Each tier's cabin: the sole, the ends, the furniture lines. Heights are in boat space (waterline y = 0).
// The sole sits where the hull mask is true to the real hull (within 2 cm); lower down, in the bilge, the mask is wider
// than the hull, so a lower sole would poke out through her bottom (tests/ship/clip.mjs checks it).
//   sole      the cabin floor          za, zf   aft and forward bulkheads (inner faces)
//   xs        the settee and bunk fronts (half the width of the sole you walk on)
//   seat      settee seat height       shelf  the shelf behind the settee      berth  bunk top (mattress under the quilt)
//   ladder    foot of the ladder (z)   hatch  how far forward the open hatch runs in the roof
//   sit       true: no standing headroom, you sit on the berth (the sloop)
//   walkZ1    the last standing place forward (under the house roof)
//   head      the deckhead under the house this far above the sole, when that is lower than the house roof (a ship whose
//             deck stands high: the barque's chart house roof is 3 m over her saloon's sole). The companionway and the
//             skylight then come down through it in wells boarded up to the roof
//   galley    (sitting cabins) a galley this long at the forward end of the starboard side, its counter `counter` above the sole
//   seatZ     (sitting cabins) where you sit, else the middle      treads  the ladder's treads (0: no ladder, a step in)      wayOut  'door': what the words below call the way out ('ladder' else)
//   deckX, hatchX   where you come out on deck (x), and how far off the centre line E at the hatch reaches (a mast in the way)
//   house     the cabin is the house itself, its sole in the deck (the catamaran's bridge deck): walls, not a hull, round it
//   room      what the cabin is called when you get there
//   pal       the cabin's palette (PALS below): the house walls and bulkheads, the hull's lining, the deckhead, the beams
//   fwd       a second compartment forward of the saloon's bulkhead, seen through its doorway (the walk stays in the saloon):
//             { z1: its forward end, step: its sole above the saloon's, name: what it is called, door: 'door' or 'hatch' (a
//             small opening high in the bulkhead, 'open': no door), hatch: [z0, z1] of the deck hatch over it (ship.js G.houses),
//             prisms: deck prisms set in the deck at these z (where there is no hatch), part: { z, name, dx } a bulkhead across
//             it at z with an open doorway (dx: the doorway's middle, + to port), the room forward of it named name (a ship's
//             hold and her crew's fo'c'sle beyond it, the brigantine) }; cabinfit.js furnishes it
const SPECS = {
  0: { sole: -0.28, za: -0.41, zf: 1.32, xs: 0.27, seat: 0.02, shelf: 0.34, berth: 0.02, ladder: 0.0, hatch: 0.57, sit: true, pal: 'cuddy', roam: 1.0, wayOut: 'door', chartAt: { x: -0.06, y: 1.06, w: 0.38, dials: 0.31 } },
  // (walkZ1 1.45: from 1.78, where your eyes were 14 cm from the chart on the forward bulkhead)
  1: { sole: -0.5, za: -0.41, zf: 1.99, xs: 0.42, seat: -0.1, shelf: 0.28, berth: -0.07, ladder: 0.12, hatch: 0.58, walkZ1: 1.45, room: 'saloon', pal: 'yacht', aft: 2,
    fwd: { z1: 3.95, step: 0.2, name: 'forepeak', doorX: 0.17, hatch: [3.55, 3.93] } },
  2: { sole: -0.55, za: -0.41, zf: 1.84, xs: 0.5, seat: -0.14, shelf: 0.3, berth: -0.1, ladder: 0.12, hatch: 0.58, walkZ1: 1.22, room: 'saloon', pal: 'varnish',
    fwd: { z1: 4.4, step: 0.15, name: "fo'c'sle", hatch: [3.1, 4.3] } },
  3: { sole: -0.6, za: 2.34, zf: 4.86, xs: 0.55, seat: -0.19, shelf: 0.26, berth: -0.15, ladder: 0.12, hatch: 0.58, walkZ1: 4.26, room: 'saloon', pal: 'mahogany',   // under the deckhouse (z 2.3 to 4.6)
    fwd: { z1: 7.6, step: 0.2, name: "crew's fo'c'sle", hatch: [7.15, 7.58] } },
  // the fishing smack (tier 6): the schooner's saloon under her aft doghouse (z -0.45 to 1.3), shut off from the fish hold by a bulkhead
  // at 1.6; the hold is seen through a hatch in that bulkhead, lit from the hold hatch on deck (z 1.8 to 3.5)
  6: { sole: -0.55, za: -0.41, zf: 1.6, xs: 0.5, seat: -0.14, shelf: 0.3, berth: -0.1, ladder: 0.12, hatch: 0.58, walkZ1: 0.95, room: 'cabin', pal: 'work', chartW: 0.36,
    fwd: { z1: 3.7, step: 0, name: 'fish hold', door: 'hatch', hatch: [1.8, 3.5] } },
  // the pearl lugger (tier 7): under her deckhouse (z 0.8 to 3.3, its roof 1.15 above the water), shut off forward where the
  // roof's ceiling ends; you come out on deck to port of the mizzen, which stands 0.35 m aft of the house
  7: { sole: -0.68, deep: [0.1, 0.55], za: 0.84, zf: 3.14, xs: 0.3, seat: -0.26, shelf: 0.18, berth: -0.26, ladder: 0.0, hatch: 0.58, sit: true, galley: 1.0, counter: 0.52,
    seatZ: 1.65, deckX: 0.5, hatchX: 0.95, room: 'cabin', pal: 'white', roam: 1.46, wayOut: 'door', chartAt: { x: 0.08, y: 0.98, w: 0.42, dials: 0.5 } },
  // the catamaran (tier 8): her low pod on the platform (z -0.45 to 2.45, 2.4 m wide, its roof 0.9 m above the platform:
  // ship.js RIG[8]), the sole sunk 0.1 m into the platform; low settees so you sit up under the roof, windows above the shelf
  8: { sole: 0.56, za: -0.41, zf: 2.29, xs: 0.5, seat: 0.7, shelf: 1.02, berth: 0.7, ladder: 0.0, hatch: 0.58, sit: true, galley: 1.0, counter: 0.5,
    seatZ: 0.42, treads: 0, house: true, room: 'saloon', pal: 'yacht', roam: 0.76, wayOut: 'door' },   // (cabinfit.js: a dinette forward to port)
};
// the racing yacht (yacht.js): a little sitting cabin under her doghouse (z -0.45 to 0.62) and on forward under the flush deck
// to aft of the mast; her hull is a narrow, deep V, so the sole is high and narrow, a settee and a berth either side and a
// small galley forward to starboard
SPECS[tierOf('yacht')] = { sole: -0.95, lamp: 0.44, deep: [0.25, 0.42], za: -0.41, zf: 2.6, xs: 0.25, seat: -0.5, shelf: 0.0, berth: -0.5, ladder: 0.0, hatch: 0.58, sit: true, galley: 0.8, board: 0.34, chart: [0, 0.46, 0.7],
  counter: 0.45, seatZ: 0.3, room: 'cabin', pal: 'racer', roam: 1.46, beams: { h: 0.045, w: 0.034, gap: 0.46 }, prisms: [1.24, 2.16], lampAt: [0.5, 1.52],   // (lampAt: over the port settee, clear of your head: it hung above the flush deck, out of sight)
    // (seatZ 0.3: under the doghouse roof; at 1.2 your eyes were above her flush deck)
  fwd: { z1: 4.5, step: 0.1, name: 'forepeak', door: 'open', prisms: [3.0, 3.95] } };

// the junk-rigged trader (junk.js): her poop cabin, under the house at her stern (z -0.45 to 1.9), shut off from the hold by a
// bulkhead just abaft the mizzen mast (z 2.25); standing headroom, the three-master's fittings
SPECS[RIG.findIndex((G) => G.junk)] = { sole: -0.6, lamp: 0.52, deep: [-0.1, 0.5], za: -0.41, zf: 2.05, xs: 0.55, seat: -0.19, shelf: 0.26, berth: -0.15, ladder: 0.12, hatch: 0.58, walkZ1: 1.5, noLedge: true, pal: 'trader', room: 'poop cabin',
  fwd: { z1: 7.9, step: 0, name: 'hold', door: 'door', hatch: [3.7, 5.7], hw: 0.8 } };   // (her hold, under the hatch: you walk forward into it)

for (const [id, w] of Object.entries(WALLS)) Object.assign(SPECS[tierOf(id)], w);   // (bulkheads.js: where the chart and the dials hang on the six walls it builds)

// Furniture from other modules (boatlooks.js): build(ctx) adds to a cabin as it is built; key(spec) -> a string that changes when
// that furniture changes (the cabin is rebuilt). Kept to this file's shapes: ctx gives the hull and spec functions below.
// ownership.js also uses plan(plan, ctx) (after the plan is made: the walk and the E spots) and use(spot, t) -> true (E at a spot of its own).
export const CABIN_HOOKS = { build: [], key: [], plan: [], use: [] };
buildFit.pre = true;   // (a pre hook builds into the cabin's own batch: c.B, c.Bg)
CABIN_HOOKS.build.push(buildFit); CABIN_HOOKS.plan.push(planFit); CABIN_HOOKS.use.push(useFit);
// The expedition ketch (ketch.js): her saloon under the deckhouse and her lab bench across its forward end. A build hook may
// return { spots: [{ id, x, z, r, label, say() }] }: E there shows say()'s text.
// The brigantine (brig.js): her great cabin aft under the doghouse (z -0.45 to 1.25, its companion by the helm), running on
// forward under her high deck to the bulkhead at 2.3 with the galley along its starboard side (galley.js lays it out as the
// three-master's); forward of it the hold, under the main hatch, the mainmast coming down through it; forward of the hold's
// bulkhead the crew's fo'c'sle under the deckhouse, seen through the open doorway (cabinfit.js furnishes both)
onBrigTier((t) => { SPECS[t] = { ...BRIG.cabin, room: 'great cabin', pal: 'greatcabin', lamp: 0.56, fill: 1.5, aft: 2.6 }; });
// The four-masted barque (barque.js): her saloon aft under the chart house, the hold forward of it under the after hatch with the
// jigger mast through it, and the half deck (the apprentices' berths) beyond its bulkhead, laid out as the brigantine's
onBarqueTier((t) => { SPECS[t] = { ...BARQUE.cabin, room: 'saloon', pal: 'saloon', lamp: 0.74, fill: 1.6, aft: 3 }; });
// The journal within reach (Phase 9, Colin's call of 14 December 2026). The barque's bookshelves are far forward of where you
// could walk below (walkZ1 1.0, as the brigantine's; she now walks forward to the hold, but the book stays where you land),
// so her ship's journal lies to port by the ladder instead, where you stand:
// on the quilt (the book bunkAt leaves there) when she has a bunk, on the settee's cushion when she has none. In any other
// cabin whose bookshelf is just forward of the walk's end (the brigantine's, the smack's without a bunk), its E spot is the
// end of the walk on its side, so the stove and the chart nearer aft do not take E there. JOURNAL_NEAR: the numbers.
export const JOURNAL_NEAR = { dz: 0.65, dx: 0.22, ahead: 0.3, r: 0.6 };   // m forward of the settee's or bunk's aft end (za + 0.5); m in from its front (xs); a shelf more than ahead * r past the walk's end is read from its end
const journalNear = new Set();
onBarqueTier((t) => { journalNear.add(t); });
const journalBook = (c) => {
  if (!journalNear.has(c.tier)) return null;
  c.B.tag('cabin-journal');
  c.B.box(0.15, 0.025, 0.21, COL.books[0], c.S.xs + JOURNAL_NEAR.dx, c.S.seat + 0.014, c.za + 0.5 + JOURNAL_NEAR.dz, 0, 0.4, 0);
  return null;
};
journalBook.pre = true;
CABIN_HOOKS.build.push(journalBook);
const journalSpot = (plan, { tier }) => {
  const j = !plan.sit && plan.spots.find((sp) => sp.id === 'journal'); if (!j) return;
  if (journalNear.has(tier)) { j.x = plan.walk.x; j.z = plan.za + 0.5 + JOURNAL_NEAR.dz; j.r = Math.max(j.r, JOURNAL_NEAR.r); }   // (r: her saloon is 3.6 m across the walk; a wider reach keeps E on the book over a fair share of it)
  else if (j.z > plan.walk.z1 + JOURNAL_NEAR.ahead * j.r) j.z = plan.walk.z1;   // (at the end of the walk on the shelf's side, so the stove and the chart do not take E)
};
CABIN_HOOKS.plan.push(journalSpot);
SPECS[tierOf('ketch')] = { ...KETCH.cabin, room: 'saloon', pal: 'expedition', fwd: { z1: 7.4, step: 0.15, name: 'store room', doorX: 0.3, prisms: [6.3, 6.9] } };
CABIN_HOOKS.build.push(Object.assign((c) => (c.tier === tierOf('ketch') ? buildLabBench(c) : null), { pre: true }));   // (in the cabin's own batch)
export const hasCabinFor = (tier) => !!SPECS[tier];
export const cabinSpec = (tier) => SPECS[tier] || null;

// ───────────────────────────── Materials ─────────────────────────────
// One shader for the whole cabin: MeshBasicMaterial with vertex colours, its own light (daylight through the openings,
// the lamps, a little occlusion low down) and the wood, cloth and paint patterns by code. Positions are taken into boat
// space, so a pattern stays put on a part that swings (the lamp).
const LAMPS = 7;                            // lamps the cabin's shader lights (the galley, the tank, the ice room, the stove, the reading lamp, the hanging lamp, the bulkhead lamps; each boat has some of them)
const U = {
  uBoatInv: { value: new THREE.Matrix4() },
  uDayCol: { value: new THREE.Color(0.8, 0.82, 0.84) },
  uLampP: { value: Array.from({ length: LAMPS }, () => new THREE.Vector4(0, -99, 0, 0)) },
  uLampC: { value: Array.from({ length: LAMPS }, () => new THREE.Color(0, 0, 0)) },
  uHatch: { value: new THREE.Vector4(0, 1, 0, 0) },
  uSky: { value: new THREE.Vector4(0, 1, 0, 0) },
  uSole: { value: new THREE.Vector2(-0.6, 1.2) },
  uLampOn: { value: 0 },
  // daylight: up to OPENS openings (the companionway, the skylight, a forehatch, deck prisms), each a source of soft light for
  // the room under it and, when the sun is out, a patch of sunlight cast through it onto what it falls on.
  //   uOpA[i] = (centre x, half width (negative: no sun patch, diffuse only), z0, z1)   uOpB[i] = (y, lit from z, to z, strength)
  uOpA: { value: Array.from({ length: 4 }, () => new THREE.Vector4(0, 0, 0, 0)) },
  uOpB: { value: Array.from({ length: 4 }, () => new THREE.Vector4(0, 0, 0, 0)) },
  uSunB: { value: new THREE.Vector4(0, 1, 0, 0) },        // the sun (the moon at night) in boat space, kept steep; w: its strength
  uSunCol: { value: new THREE.Color(1, 0.93, 0.8) },
  uTime: { value: 0 },
  // cabinkit.js CABIN_SHADE: your eyes in boat space (the shine on varnish and brass); the bulkheads (after, forward, the far end) and the
  // furniture's fronts (x); the doorway in the forward bulkhead (x0, x1, y0, y1); the deckhead (its height at the after bulkhead, its rise per metre, half the width of the house open above it, how far forward that runs)
  uEye: { value: new THREE.Vector3() }, uRoom: { value: new THREE.Vector4(0, 9, 9, 1) }, uDoor: { value: new THREE.Vector4() }, uDeck: { value: new THREE.Vector4(9, 0, 0, 0) },
  uHangP: { value: Array.from({ length: HANGS }, () => new THREE.Vector3()) }, uHangR: { value: Array.from({ length: HANGS }, () => new THREE.Vector2()) },   // (what hangs: plan.hangs)
  // What the walls and deckhead throw back: after dark the lamps' own light, by day what comes in at a row of house windows. Warm, so no corner goes black.
  uFill: { value: new THREE.Color(0, 0, 0) },
  // A row of windows down both house sides (plan.light.win): uWin = (x of the glass, y of its middle, half height, on), uWinZ[i] = (z0, z1)
  uWin: { value: new THREE.Vector4(0, 0, 0, 0) },
  uWinZ: { value: Array.from({ length: 3 }, () => new THREE.Vector2(0, 0)) },
};
const FILL = { lamps: 0.5, windows: 0.36, prisms: 0.13, wood: [1, 0.9, 0.76] };   // the share of the lamps' power, and of the daylight at the windows, that comes back off the wood
const OPENS = 4;
function cabinMaterial({ map = null, side = THREE.DoubleSide } = {}) {
  const m = new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: !map, map, side, fog: false });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
      attribute float aDeck; uniform mat4 uBoatInv; uniform vec3 uHangP[${HANGS}]; uniform vec2 uHangR[${HANGS}]; varying vec3 vCP; varying vec3 vCN; varying float vCode;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      ${SWAY_VERT}
      vec4 cw = modelMatrix * vec4(transformed, 1.0); vCP = (uBoatInv * cw).xyz; vCN = normalize(mat3(uBoatInv) * mat3(modelMatrix) * hn);`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n  varying vec3 vCP; varying vec3 vCN; varying float vCode;' + CABIN_SHADE)
      .replace('vec3 outgoingLight = reflectedLight.indirectDiffuse;', 'vec3 outgoingLight = cabinOut(reflectedLight.indirectDiffuse, vCode, vCP, normalize(vCN));');
  };
  m.customProgramCacheKey = () => 'tw-cabin' + (map ? '-map' : '');
  return m;
}
let MATS = null;
function mats() {
  if (MATS) return MATS;
  MATS = { body: cabinMaterial(), glass: new THREE.MeshBasicMaterial({ color: '#cfe6ee', transparent: true, opacity: 0.16, depthWrite: false, fog: false, side: THREE.DoubleSide }), maps: new Map() };
  return MATS;
}
// Shafts of daylight: for each opening a sheet down the sun's line from the opening to the sole, turned about its own axis
// to face the camera, faint and soft-edged, drawn additively (one draw call for them all). Its vertices carry where they are
// across the sheet (s), down it (t) and which opening they belong to; the shader places them from the uniforms every frame.
const SHAFT_V = `
  attribute vec4 aSh; uniform vec4 uOpA[4]; uniform vec4 uOpB[4]; uniform vec4 uSunB; uniform mat4 uBoatInv;
  varying float vS; varying float vT; varying float vW; varying float vY;
  void main() {
    int i = int(aSh.z + 0.5); vec4 A = uOpA[i], O = uOpB[i];
    vec3 top = vec3(A.x, O.x, 0.5 * (A.z + A.w)), ax = -uSunB.xyz / uSunB.y;   // down the shaft, per metre of drop
    vec3 c = top + ax * (aSh.y * aSh.w);
    vec3 cam = (uBoatInv * vec4(cameraPosition, 1.0)).xyz;
    vec3 side = normalize(cross(normalize(ax), normalize(cam - c) + vec3(1e-4)));
    float w = mix(abs(A.y), 0.5 * (A.w - A.z), abs(dot(side, vec3(0.0, 0.0, 1.0))));
    vec3 p = c + side * aSh.x * w * (1.0 + 0.2 * aSh.y);
    vS = aSh.x; vT = aSh.y; vW = O.w * step(0.0, A.y); vY = p.y;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }`;
const SHAFT_F = `
  uniform vec4 uSunB; uniform vec3 uSunCol; uniform float uTime; uniform vec2 uSole;
  varying float vS; varying float vT; varying float vW; varying float vY;
  void main() {
    float a = (1.0 - vS * vS) * (1.0 - vS * vS) * smoothstep(0.0, 0.12, vT) * (1.0 - 0.65 * vT) * vW * uSunB.w;
    a *= 0.85 + 0.15 * sin(vT * 23.0 + uTime * 0.7 + vS * 3.0) * sin(vT * 9.0 - uTime * 0.4);   // dust turning in it
    gl_FragColor = vec4(uSunCol * a * 0.34, 1.0);
  }`;
let SHAFT_M = null;
function shaftMaterial() {
  if (!SHAFT_M) SHAFT_M = new THREE.ShaderMaterial({ uniforms: U, vertexShader: SHAFT_V, fragmentShader: SHAFT_F, transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
  return SHAFT_M;
}
// The sheets for a plan's openings (each: n strips down its length): one geometry.
function shaftGeometry(opens) {
  const pos = [], sh = [], idx = []; const N = 6;
  opens.forEach((o, i) => {
    if (o.hx <= 0) return;
    const base = pos.length / 3;
    for (let k = 0; k <= N; k++) for (const s of [-1, 0, 1]) { pos.push(o.cx, o.y, (o.z0 + o.z1) / 2); sh.push(s, k / N, i, o.drop); }
    for (let k = 0; k < N; k++) for (let j = 0; j < 2; j++) { const a = base + k * 3 + j, b = a + 1, c = a + 3, d = a + 4; idx.push(a, c, b, b, c, d); }
  });
  if (!idx.length) return null;
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aSh', new THREE.Float32BufferAttribute(sh, 4)); g.setIndex(idx);
  return g;
}
// A canvas picture on the cabin's light (the chart, the clock, the barometer); geometry needs aDeck = 0.
function picture(key, w, h, draw) {
  const M = mats(); let m = M.maps.get(key);
  if (!m) {
    let tex = null;
    if (typeof document !== 'undefined') {
      const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
      if (g) { draw(g, w, h); tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; }
    }
    m = cabinMaterial({ map: tex }); if (!tex) m.color.set('#e9dcc0');
    M.maps.set(key, m);
  }
  return m;
}
function drawChart(g, w, h) {   // an old sea chart: soundings, a coast, a compass rose, rhumb lines
  const r = (a) => { let s = Math.sin(a * 12.9898) * 43758.5453; return s - Math.floor(s); };
  g.fillStyle = '#efe0bd'; g.fillRect(0, 0, w, h);
  const grd = g.createRadialGradient(w / 2, h / 2, h * 0.2, w / 2, h / 2, w * 0.7); grd.addColorStop(0, 'rgba(0,0,0,0)'); grd.addColorStop(1, 'rgba(120,80,30,0.35)'); g.fillStyle = grd; g.fillRect(0, 0, w, h);
  g.fillStyle = '#d8e6dc'; g.globalAlpha = 0.55; g.fillRect(14, 14, w - 28, h - 28); g.globalAlpha = 1;
  // islands
  const isle = (cx, cy, s, k) => { g.beginPath(); for (let i = 0; i <= 28; i++) { const a = i / 28 * Math.PI * 2, rr = s * (0.7 + 0.45 * r(k + i * 0.37)); const x = cx + Math.cos(a) * rr * 1.3, y = cy + Math.sin(a) * rr; i ? g.lineTo(x, y) : g.moveTo(x, y); } g.closePath();
    g.fillStyle = '#e8d29c'; g.fill(); g.strokeStyle = '#6a4a2a'; g.lineWidth = 2; g.stroke(); g.strokeStyle = 'rgba(80,110,120,0.5)'; g.lineWidth = 1; for (let k2 = 1; k2 <= 2; k2++) { g.save(); g.translate(cx, cy); g.scale(1 + k2 * 0.18, 1 + k2 * 0.18); g.translate(-cx, -cy); g.stroke(); g.restore(); } };
  isle(w * 0.3, h * 0.38, 34, 1); isle(w * 0.62, h * 0.62, 22, 5); isle(w * 0.78, h * 0.3, 14, 9); isle(w * 0.18, h * 0.75, 10, 13);
  // rhumb lines from the rose
  const ox = w * 0.56, oy = h * 0.4; g.strokeStyle = 'rgba(70,60,50,0.35)'; g.lineWidth = 1;
  for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; g.beginPath(); g.moveTo(ox, oy); g.lineTo(ox + Math.cos(a) * w, oy + Math.sin(a) * w); g.stroke(); }
  // compass rose
  g.save(); g.translate(ox, oy);
  for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2 - Math.PI / 2, L = i % 2 ? 26 : 46; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a + 0.18) * 9, Math.sin(a + 0.18) * 9); g.lineTo(Math.cos(a) * L, Math.sin(a) * L); g.closePath(); g.fillStyle = i % 2 ? '#3d5a6c' : '#a8402f'; g.fill(); }
  g.beginPath(); g.arc(0, 0, 50, 0, Math.PI * 2); g.strokeStyle = '#4a3a2a'; g.lineWidth = 1.5; g.stroke();
  g.fillStyle = '#4a3a2a'; g.font = 'bold 14px serif'; g.textAlign = 'center'; g.fillText('N', 0, -55); g.restore();
  // soundings
  g.fillStyle = '#4f5f66'; g.font = '10px serif';
  for (let i = 0; i < 46; i++) { const x = 24 + r(i * 3.1) * (w - 48), y = 24 + r(i * 7.7) * (h - 48); g.fillText(String(2 + Math.floor(r(i * 1.3) * 40)), x, y); }
  // a dotted course between the islands
  g.setLineDash([5, 5]); g.strokeStyle = '#a8402f'; g.lineWidth = 2; g.beginPath(); g.moveTo(w * 0.36, h * 0.46); g.bezierCurveTo(w * 0.45, h * 0.7, w * 0.52, h * 0.66, w * 0.58, h * 0.6); g.stroke(); g.setLineDash([]);
  g.strokeStyle = '#5a4330'; g.lineWidth = 3; g.strokeRect(8, 8, w - 16, h - 16);
  g.fillStyle = '#5a4330'; g.font = 'italic bold 17px serif'; g.textAlign = 'left'; g.fillText('The Driftwood Keys', 26, h - 24);
}
// Flat pictures on a bulkhead you face looking forward, cut from one sheet: [geometry, x, y, z, u, v, w, h] (the last four on a 512 square).
function faceSheet(list) {
  const pos = [], nor = [], uv = [], idx = []; let n = 0;
  for (const [g, x, y, z, u, v, w, h] of list) {
    const P = g.attributes.position, T = g.attributes.uv;
    for (let i = 0; i < P.count; i++) { pos.push(x - P.getX(i), y + P.getY(i), z); nor.push(0, 0, -1); uv.push((u + T.getX(i) * w) / 512, 1 - (v + (1 - T.getY(i)) * h) / 512); }
    for (const k of g.index.array) idx.push(k + n);
    n += P.count; g.dispose();
  }
  const g = new THREE.BufferGeometry(); g.setIndex(idx);
  for (const [k, a, c] of [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2], ['aDeck', new Array(n).fill(0), 1]]) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(a), c));
  return g;
}
function drawDial(kind) {
  return (g, w, h) => {
    const c = w / 2; g.fillStyle = '#f3ead6'; g.beginPath(); g.arc(c, c, c, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#3a3028'; g.fillStyle = '#3a3028';
    for (let i = 0; i < (kind === 'clock' ? 60 : 40); i++) {
      const n = kind === 'clock' ? 60 : 40, a = kind === 'clock' ? i / n * Math.PI * 2 : -Math.PI * 1.25 + i / (n - 1) * Math.PI * 1.5, big = kind === 'clock' ? i % 5 === 0 : i % 5 === 0;
      g.lineWidth = big ? 3 : 1; g.beginPath(); g.moveTo(c + Math.sin(a) * c * 0.92, c - Math.cos(a) * c * 0.92); g.lineTo(c + Math.sin(a) * c * (big ? 0.76 : 0.84), c - Math.cos(a) * c * (big ? 0.76 : 0.84)); g.stroke();
    }
    g.font = `bold ${Math.round(w * 0.1)}px serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    if (kind === 'clock') {
      for (let i = 1; i <= 12; i++) { const a = i / 12 * Math.PI * 2; g.fillText(String(i), c + Math.sin(a) * c * 0.6, c - Math.cos(a) * c * 0.6); }
    } else {   // ('glass': the barometer whose hand moves, a mesh of its own)
      g.font = `${Math.round(w * 0.075)}px serif`; [['STORMY', -1.0], ['RAIN', -0.5], ['CHANGE', 0], ['FAIR', 0.5], ['DRY', 1.0]].forEach(([t, a]) => g.fillText(t, c + Math.sin(a) * c * 0.55, c - Math.cos(a) * c * 0.55));
      if (kind !== 'glass') g.lineWidth = 3; if (kind !== 'glass') g.strokeStyle = '#7a1f17'; g.beginPath(); g.moveTo(c, c); if (kind !== 'glass') g.lineTo(c + Math.sin(0.35) * c * 0.8, c - Math.cos(0.35) * c * 0.8); g.stroke();
    }
    g.beginPath(); g.arc(c, c, w * 0.035, 0, Math.PI * 2); g.fill();
  };
}

// ───────────────────────────── Building a cabin ─────────────────────────────
// ship.js's geometry batch, with a material code on boxes too.
function makeBatch() {
  return kitBatch(shipBatch());
}
// A planar piece from a 2D shape (holes allowed), placed by map(u, v) -> [x, y, z] with one normal.
function shapePiece(B, shape, map, normal, color, code, segs = 12) {
  const g = new THREE.ShapeGeometry(shape, segs), p = g.attributes.position;
  const nn = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { const q = map(p.getX(i), p.getY(i)); p.setXYZ(i, q[0], q[1], q[2]); nn[i * 3] = normal.x; nn[i * 3 + 1] = normal.y; nn[i * 3 + 2] = normal.z; }
  g.setAttribute('normal', new THREE.BufferAttribute(nn, 3));
  B.geo(g, color, new THREE.Matrix4(), code);
}
const circle = (path, cx, cy, r, n = 20) => { path.moveTo(cx + r, cy); for (let i = 1; i <= n; i++) { const a = -i / n * Math.PI * 2; path.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); } return path; };

// The walk on forward: through the main room's door into the next compartment, and through its doorway into the one beyond.
// Every cabin with a second compartment has it, but for a mere hatch in the bulkhead (the smack's fish hold). plan.walk stays
// the main room's rectangle (the tests and the E spots use it); plan.walk.zones are the rectangles you may stand in, each
// doorway a narrow one overlapping the rooms either side, and plan.blocks the furniture standing in them (from the fit hook,
// its own extents), each grown by the body's reach. S.walkFwd { hold, half }: how far a ship's cargo and bunks stand in from
// her sides, where the hook gives no blocks for them.
// (a block with eyes: true is a thing at the height of your eyes, a lantern or a pipe: it keeps your head clear of it, not your body)
function walkForward(plan, { S, F, zf, zx, sole2, door, partDoor, xh, masts, blocks }) {
  const W = plan.walk, R = S.walkFwd ? plan.body : Math.min(plan.body, BODY_FWD), zp = partDoor ? partDoor.z : zx, y = sole2 + 0.25, ship = S.walkFwd || {};
  const minX = (z0, z1) => { let m = 9; for (let z = z0; z <= z1 + 1e-6; z += 0.2) m = Math.min(m, xh(Math.min(z, z1), y)); return m; };
  const room = (z0, z1, inset) => { const x = Math.max(0.12, minX(z0, z1) - inset - R); return { x0: -x, x1: x, z0, z1 }; };
  const gap = (d, z) => ({ x0: d.x0 + R - 0.04, x1: d.x1 - R + 0.04, z0: z - 0.3, z1: z + 0.32 });
  const main = { x0: -W.x, x1: W.x, z0: W.z0, z1: W.z1 }, ahead = { x0: -W.x, x1: W.x, z0: W.z1 - 0.05, z1: zf - plan.body - 0.02 };   // (ahead: right up to the bulkhead, bent where the deck comes down)
  if (!F || door.kind === 'hatch') { W.zones = [main, ahead]; plan.blocks.push(...blocks.map((b) => (b.eyes ? b : { x0: b.x0 - R, x1: b.x1 + R, z0: b.z0 - R, z1: b.z1 + R }))); return; }
  const zones = [main, { ...gap(door, zf), z0: W.z1 - 0.05 }, room(zf + 0.24, zp - (partDoor ? 0.24 : 0.3), ship.hold ?? (S.walkFwd ? 0.5 : 0.06))];
  for (const m of masts) { const q = zones[2]; if (!S.walkFwd && m.z > q.z0 && m.z < q.z1 && q.x1 < m.r + 0.03 + R + 0.03) q.z1 = Math.max(q.z0 + 0.06, m.z - m.r - 0.16); }   // (no way past the mast: you stop short of it, not with your eyes in it)
  if (partDoor) zones.push(gap(partDoor, zp), room(zp + 0.24, zx - 0.4, ship.half ?? (S.walkFwd ? 0.7 : 0.06)));
  if (!S.walkFwd) zones.push(ahead);
  W.zones = zones;
  if (door.kind === 'door') { const w = 2 * door.dw; blocks.push({ x0: door.x1 - 0.02, x1: door.x1 + 0.3 * w, z0: zf, z1: zf + 0.97 * w }); }   // the door, hooked back open
  for (const m of masts) if (m.z > zf) blocks.push({ x0: -m.r - 0.03, x1: m.r + 0.03, z0: m.z - m.r - 0.03, z1: m.z + m.r + 0.03 });
  plan.blocks.push(...blocks.map((b) => (b.eyes ? b : { x0: b.x0 - R, x1: b.x1 + R, z0: b.z0 - R, z1: b.z1 + R })));
  plan.sole2 = sole2;
  plan.doors = [[door, zf], ...(partDoor ? [[partDoor, zp]] : [])].map(([d, z]) => ({ x: (d.x0 + d.x1) / 2, x0: d.x0 + R - 0.03, x1: d.x1 - R + 0.03, z }));
  plan.camBox.z1 = zx - 0.12;
}
// How high your eyes are at z: standing where there is room for it, else bent under the deckhead (its beams), easing down as you come to it.
function eyeLine(plan, roam, ceil, floor, z0, z1) {
  const n = 48, A = new Float32Array(n + 1), at = (z) => { let m = 9; for (let d = -0.24; d <= 0.241; d += 0.08) m = Math.min(m, ceil(clamp(z + d, z0, z1))); return m; };
  for (let i = 0; i <= n; i++) { const z = lerp(z0, z1, i / n); let sum = 0; for (let d = -2; d <= 2; d++) sum += at(z + d * 0.05); A[i] = sum / 5 - HEAD; }
  plan.eyeY = (z) => { const u = clamp((z - z0) / (z1 - z0), 0, 1) * n, i = Math.min(n - 1, Math.floor(u)); return Math.min(floor(z) + roam, lerp(A[i], A[i + 1], u - i)); };
}
// What each spot acts on, for looking at it: at [x, z], y its height, zr half its length along the boat, r how far off you reach it.
// A spot that comes without (a build hook's) is taken to stand outboard of its place on the walk, at table height.
function aimSpots(plan, ctx) {
  const W = plan.walk, { S, xh, sole, galley, tank, ice, chartY, chartZ, book } = ctx, chartX = S.chartAt ? S.chartAt.x : S.chartX || 0, side = (y, k = 0.2) => (z) => Math.max(S.xs + 0.08, Math.min(S.xs + 0.3, xh(z, y) - k));
  const AT = {
    up: () => ({ x: 0, z: plan.za, y: sole + 0.9 }), chart: () => ({ x: chartX, z: chartZ, y: chartY(0.36) }),
    bunk: (sp) => ({ x: S.xs + 0.3, z: (plan.bunk0 + plan.zf) / 2, y: S.berth + 0.1, zr: (plan.zf - plan.bunk0) / 2 - 0.1, long: true }),
    journal: () => book, stove: () => ({ x: -(S.xs + 0.22), z: (galley.stove.z0 + galley.stove.z1) / 2, y: sole + 0.92 }), sink: () => ({ x: -(S.xs + 0.22), z: galley.sink.z, y: sole + 0.88 }),
    tank: () => ({ x: -(S.xs + 0.1), z: tank.z, y: sole + 0.9 }), ice: () => ({ x: -(S.xs + 0.1), z: ice.z, y: sole + 0.9 }),
  };
  for (const sp of plan.spots) {
    if (!sp.at) { const a = AT[sp.id] ? AT[sp.id](sp) : null, x = a ? a.x : Math.abs(sp.x) > 0.1 && Math.abs(sp.x) >= W.x - 0.06 ? sp.x + Math.sign(sp.x) * 0.35 : sp.x; sp.at = [x, a ? a.z : sp.z]; sp.y = a ? a.y : sole + 0.85; sp.aimZr = a ? a.zr || 0 : sp.zr || 0; sp.long = !!(a && a.long); }
    else if (sp.y == null) sp.y = sole + 0.7;
    if (sp.reach == null) {   // from the nearest place you can stand, and a step more
      const zs = (W.zones || [W]).concat(W), d = Math.min(...zs.map((q) => Math.hypot(clamp(sp.at[0], q.x0 ?? -W.x, q.x1 ?? W.x) - sp.at[0], Math.max(0, Math.abs(clamp(sp.at[1], q.z0, q.z1) - sp.at[1]) - (sp.aimZr || 0)))));
      sp.reach = clamp(d + 0.6, 0.9, 1.6);
      if (sp.id === 'chart' && sp.x != null) sp.reach = Math.max(sp.reach, Math.min(1.6, Math.hypot(sp.at[0] - sp.x, sp.at[1] - sp.z) + 0.1));   // (a chart on the bulkhead: read from its own place too)
    }
  }
}
/** A seat at a table (spot.seat, boat space): sat on at x, z, its top at y, facing f (from ahead, + to port); eye: how high your eyes are
 *  (sat up, or bent under what is over you). c: the build context. None where there is no room to sit up at the table (its top at `top`). */
export function tableSeat(c, x, z, y, f, top) {
  const xo = Math.abs(x + Math.sin(f) * 0.1) + 0.1, over = xo < c.xWall(c.yc, z)   // (you lean to the table as you sit)
    && z < c.zr ? c.yc : c.yd(z) - 0.07, eye = Math.min(y + 0.74, over - 0.14);
  return eye - y > 0.45 && eye - top > 0.18 ? { x, z, y, f, eye } : null;
}
export const SIT_LABEL = 'E sit at the table', REST_LABEL = 'E rest until evening';
/** What E uses: the thing you look at within reach (yaw from ahead, + to port; pitch down +). From the foot of the ladder, looking at nothing, the way up. Pure (tests). */
export function pickSpot(plan, me, yaw, pitch, { night = false, day = false, hold = true } = {}) {
  const ey = plan.eyeY(me.z); let best = null, bd = 1e9, up = null;
  for (const sp of plan.spots) {
    if ((sp.id === 'bunk' && !night && !day) || (sp.id === 'hold' && !hold)) continue;
    const dx = sp.at[0] - me.x; let z = sp.at[1];
    if (sp.aimZr) { const c = Math.cos(yaw), s = Math.sin(yaw), t = Math.abs(s) > 0.05 && dx / s > 0 ? me.z + dx / s * c : me.z + Math.sign(c) * 9; z = clamp(t, z - sp.aimZr, z + sp.aimZr); }   // (a long thing: the part of it you face)
    const dz = z - me.z, d = Math.hypot(dx, dz);
    if (sp.id === 'up' && Math.hypot(me.x - sp.x, me.z - sp.z) < Math.min(sp.r, 0.55)) up = sp;
    if (d > (sp.reach ?? sp.r)) continue;
    const a = Math.hypot(wrap(Math.atan2(dx, dz) - yaw), 0.45 * (Math.atan2(ey - sp.y, Math.max(d, 0.25)) - pitch)) + (sp.long ? 0.12 : 0);
    if (a < 0.72 && a < bd) { bd = a; best = sp; }
  }
  return best || up;
}
// Keep p (boat space) in the zones the body stood in (ox, oz): slid along their edges, never across a bulkhead into another;
// then out of any block, by the shortest way.
export function constrainZones(p, ox, oz, zones, blocks) {
  const inZ = (z, x, zz) => x >= z.x0 - 1e-6 && x <= z.x1 + 1e-6 && zz >= z.z0 - 1e-6 && zz <= z.z1 + 1e-6;
  if (!zones.some((z) => inZ(z, p.x, p.z))) {
    let from = zones.filter((z) => inZ(z, ox, oz)); if (!from.length) from = zones;
    let best = null, bd = Infinity;
    for (const z of from) { const x = clamp(p.x, z.x0, z.x1), zz = clamp(p.z, z.z0, z.z1), d = (x - p.x) ** 2 + (zz - p.z) ** 2; if (d < bd) { bd = d; best = [x, zz]; } }
    p.x = best[0]; p.z = best[1];
  }
  for (const b of blocks) if (p.x > b.x0 && p.x < b.x1 && p.z > b.z0 && p.z < b.z1) {
    const out = [[b.x0, p.z, p.x - b.x0], [b.x1, p.z, b.x1 - p.x], [p.x, b.z0, p.z - b.z0], [p.x, b.z1, b.z1 - p.z]].filter(([x, z]) => zones.some((q) => inZ(q, x, z)) && !blocks.some((q) => x > q.x0 && x < q.x1 && z > q.z0 && z < q.z1));   // (never out of one thing into the next)
    if (!out.length) { p.x = ox; p.z = oz; continue; }
    out.sort((a, c) => a[2] - c[2]); p.x = out[0][0]; p.z = out[0][1];
  }
  return p;
}

/** The cabin of a boat tier as fitted (up: the boat's parts; up.bunk adds the bunk, the stove and the skylight). */
export function buildInterior(tier, up = {}) {
  const S = SPECS[tier]; if (!S) return null;
  const H = S.house ? houseHull(tier) : hullOf(tier), G = H.G, h = G.houses[G.cabin || 0], bunk = !!up.bunk;
  const eyeBlocks = [];   // where your eyes may not go (walkForward)
  const hangs = [];   // what hangs below: { x, y, z the pivot, ax, az how freely about x and z, lx, lz the limits (rad), len its length (m), a, b, va, vb }
  /** What fn builds into B hangs from (x, y, z): it stays plumb while she heels, kept within the limits (a wall behind it, a locker beside it). */
  const hang = (x, y, z, o, fn) => { if (hangs.length < HANGS) { hangs.push({ x, y, z, ax: 1, az: 1, lx: [-0.7, 0.7], lz: [-0.7, 0.7], len: 0.5, a: 0, b: 0, va: 0, vb: 0, ...o }); B.sway(hangs.length); } fn(); B.sway(0); };
  const B = makeBatch(), Bg = makeBatch(), M = mats(), group = new THREE.Group(); group.name = 'tw-cabin'; group.visible = false;
  const { sole, za, zf, xs } = S;
  const PAL = PALS[S.pal] || PALS.base, cWall = PAL.wall[0], kWall = PAL.wall[1], cBulk = PAL.bulk[0], kBulk = PAL.bulk[1];
  [COL.cushion, COL.cushionB] = PAL.cush || CUSH; COL.quilt = PAL.quilt || '#ffffff';
  // the second compartment (S.fwd): its sole a step up (the hull rises forward), out to zx
  const F = S.fwd || null, zx = F ? F.z1 : zf, sole2 = F ? sole + F.step : sole;
  const soleAt = (z) => (F && z > zf + 1e-4 ? sole2 : sole);
  // The deckhouse as ship.js builds it (buildHouse / buildFittings): walls lean in from wb at the deck to wt at the top.
  const wb = h.w, wt = tier ? h.w * 0.89 : 0.56, top = tier ? H.deck((h.z0 + h.z1) / 2) + h.h : 1.2, tw = tier ? top + 0.025 : top;
  const rake = 0.12, zr = Math.min(zf, h.z1 - rake - 0.04);        // the roof's ceiling ends where the raked front leans in
  const deckAt = (z) => H.deck(z);
  const yd = (z) => deckAt(z) - 0.045;                               // under the side deck
  const xWall = (y, z) => lerp(wb, wt, clamp((y - (deckAt(z) - 0.02)) / (tw - (deckAt(z) - 0.02)), -0.3, 1)) - 0.028;   // inside the house wall (a plane: the wall's big triangles lie on it, so it meets the side deck without a crack)
  const yc = Math.min(top - 0.006, S.head ? sole + S.head : Infinity);   // the ceiling under the roof (or the deckhead under it, S.head)
  const well = yc < top - 0.05;                                      // the deckhead is below the roof: the companionway and the skylight come down in wells
  const xh = S.deep ? (z, y) => (y < S.deep[0] ? Math.max(S.xs + 0.1, H.half(z, S.deep[0] + (y - S.deep[0]) * S.deep[1])) : H.half(z, y)) - 0.04 : (z, y) => H.half(z, y) - 0.04;   // inside the hull planking (deep: a deep V, drawn fuller low down, where only the cabin sees it)
  const hullN = (sx, z, y) => V(-sx, clamp((xh(z, y + 0.06) - xh(z, y - 0.06)) / 0.12, -0.6, 1.6), clamp((xh(Math.min(z + 0.1, zx), y) - xh(Math.max(z - 0.1, za), y)) / 0.2, -0.6, 0.6)).normalize();   // the lining's own slope, so it shades as one round side
  // stations along the cabin, with one exactly where the roof's ceiling ends
  const ZS = []; { const n1 = Math.max(4, Math.ceil((zr - za) / 0.16)); for (let i = 0; i <= n1; i++) ZS.push(za + (zr - za) * i / n1);
    if (zf > zr + 1e-3) { const n2 = Math.max(2, Math.ceil((zf - zr) / 0.16)); for (let i = 1; i <= n2; i++) ZS.push(zr + (zf - zr) * i / n2); }
    if (zx > zf + 1e-3) { const n3 = Math.max(2, Math.ceil((zx - zf) / 0.16)); for (let i = 1; i <= n3; i++) ZS.push(zf + (zx - zf) * i / n3); } }
  const NZ = ZS.length - 1, zAt = (i) => ZS[i];
  const NY = 9;
  // ── the shell: sole, hull lining, under the side decks, house walls, ceiling, the step down forward of the roof ──
  B.tag('cabin-shell');
  for (let i = 0; i < NZ; i++) {
    const z0 = zAt(i), z1 = zAt(i + 1), sl = soleAt((z0 + z1) / 2), fwdRoom = z0 > zf - 1e-4 && F, cl = fwdRoom ? PAL.fwd : PAL.lining;
    // sole (teak and holly; a workboat's plain deal), out to the hull
    B.quad(V(-xh(z0, sl), sl, z0), V(xh(z0, sl), sl, z0), V(xh(z1, sl), sl, z1), V(-xh(z1, sl), sl, z1), PAL.sole, V(0, 1, 0), V(0, 1, 0), V(0, 1, 0), V(0, 1, 0), SOLE);
    for (const sx of [1, -1]) {
      // hull lining from the sole up to the side deck
      for (let k = 0; k < NY; k++) {
        const lap = k === NY - 1 ? 0.012 : 0;   // the top row laps up behind the side deck's underside (no seam to see through)
        const ya0 = lerp(sl, yd(z0), k / NY), ya1 = lerp(sl, yd(z0), (k + 1) / NY) + lap, yb0 = lerp(sl, yd(z1), k / NY), yb1 = lerp(sl, yd(z1), (k + 1) / NY) + lap;
        B.quad(V(sx * xh(z0, ya0), ya0, z0), V(sx * xh(z1, yb0), yb0, z1), V(sx * xh(z1, yb1), yb1, z1), V(sx * xh(z0, ya1), ya1, z0), cl, hullN(sx, z0, ya0), hullN(sx, z1, yb0), hullN(sx, z1, yb1), hullN(sx, z0, ya1), BATTEN);
      }
      const under = z0 < zr - 1e-4;   // under the house roof: side deck to the house wall, else the deck right across
      const xi0 = under ? xWall(yd(z0), z0) + 0.004 : 0, xi1 = under ? xWall(yd(z1), z1) + 0.004 : 0;   // tucked just behind the wall (its edge, seen past the wall, was a pale line)
      B.quad(V(sx * (xh(z0, yd(z0)) + 0.025), yd(z0), z0), V(sx * (xh(z1, yd(z1)) + 0.025), yd(z1), z1), V(sx * xi1, yd(z1), z1), V(sx * xi0, yd(z0), z0), PAL.head, V(0, -1, 0), V(0, -1, 0), V(0, -1, 0), V(0, -1, 0), PBOARD);
    }
  }
  // the frame: deck beams under the side decks and the foredeck (right across forward of the house), each with a hanging knee
  // down the hull's side, and the beam shelf (the clamp) along the hull under them
  B.tag('cabin-frame');
  const BM = { h: 0.07, w: 0.055, gap: 0.38, ...S.beams }, beamAtZ = [];   // (S.beams: a light boat's are slimmer and wider apart)
  const beam = (x0, x1, y, z, w = BM.w, hh = BM.h) => {   // sided straight, laid up in two woods: a paler lamination along its underside
    B.box(x1 - x0, hh - 0.012, w, PAL.beam, (x0 + x1) / 2, y - (hh - 0.012) / 2, z, 0, 0, 0, PANEL);
    B.box(x1 - x0, 0.012, w - 0.012, PAL.lam || PAL.beam, (x0 + x1) / 2, y - hh + 0.006, z, 0, 0, 0, PANEL);
  };
  for (let z = za + 0.3; z < zx - 0.1; z += BM.gap) {
    if (Math.abs(z - zf) < 0.06 || (F && F.part && Math.abs(z - F.part.z) < 0.06)) continue;   // (a bulkhead is there)
    beamAtZ.push(z); const y = yd(z);
    if (z >= zr) beam(-xh(z, y), xh(z, y), y, z);
    for (const sx of [1, -1]) {
      const x0 = z < zr ? xWall(y, z) : 0, x1 = xh(z, y);
      if (z < zr) beam(Math.min(sx * x0, sx * x1), Math.max(sx * x0, sx * x1), y, z);
      // the knee: grown to the angle of beam and side, thin, its throat rounded
      const kh = 0.17, kx = Math.min(0.17, x1 - x0 - 0.05), yk = y - BM.h + 0.004;
      if (kx > 0.07 && !S.house) {
        const s = new THREE.Shape(), q = (y2) => xh(z, y2) + 0.004; s.moveTo(q(yk), yk); s.lineTo(q(yk) - kx, yk);
        for (let k = 1; k <= 4; k++) { const u = k / 5 * Math.PI / 2, y2 = yk - kh * (1 - Math.cos(u)); s.lineTo(q(y2) - kx * (1 - Math.sin(u)) - 0.022 * Math.sin(u), y2); }
        s.lineTo(q(yk - kh) - 0.022, yk - kh); s.lineTo(q(yk - kh), yk - kh); s.lineTo(q(yk - kh / 2), yk - kh / 2); s.closePath();
        for (const d of [-1, 1]) shapePiece(B, s, (u, v) => [sx * u, v, z + d * 0.02], V(0, 0, d), PAL.beam, WOODX, 4);
        let a = null; for (let k = 0; k <= 5; k++) { const u = k / 5 * Math.PI / 2, y2 = yk - kh * (1 - Math.cos(u)), b = [q(y2) - kx * (1 - Math.sin(u)) - 0.022 * Math.sin(u), y2]; if (a) { const n = V(-sx * Math.sin(u), -Math.cos(u), 0).normalize(); B.quad(V(sx * a[0], a[1], z - 0.02), V(sx * a[0], a[1], z + 0.02), V(sx * b[0], b[1], z + 0.02), V(sx * b[0], b[1], z - 0.02), PAL.beam, n, n, n, n, WOODY); } a = b; }
      }
      // the frame on down the side, laid up, to the shelf or the sole
      if (!S.house) {
        const yb = z >= zf ? sole2 : S.galley && sx < 0 && z > zf - S.galley ? sole + S.counter - 0.02 : bunk && sx > 0 ? S.berth + 0.1 : S.shelf - 0.02, yt = yk - (kx > 0.07 ? kh - 0.01 : 0), n = Math.max(2, Math.ceil((yt - yb) / 0.16)), t = 0.02, hw = 0.02;
        for (let k = 0; k < n; k++) {
          const p = lerp(yb, yt, k / n), r = lerp(yb, yt, (k + 1) / n), xp = xh(z, p), xr = xh(z, r), m = hullN(sx, z, (p + r) / 2);
          B.quad(V(sx * (xp - t), p, z - hw), V(sx * (xp - t), p, z + hw), V(sx * (xr - t), r, z + hw), V(sx * (xr - t), r, z - hw), PAL.rib || PAL.lining, m, m, m, m, PAL.rib ? WOODY : PAINT);
          for (const d of [-1, 1]) B.quad(V(sx * (xp - t), p, z + d * hw), V(sx * (xp + 0.004), p, z + d * hw), V(sx * (xr + 0.004), r, z + d * hw), V(sx * (xr - t), r, z + d * hw), PAL.rib || PAL.lining, V(0, 0, d), V(0, 0, d), V(0, 0, d), V(0, 0, d), PAL.rib ? WOODY : PAINT);
        }
      }
    }
  }
  for (const sx of [1, -1]) for (let i = 0; i < NZ; i++) {
    const z0 = zAt(i), z1 = zAt(i + 1), ya = yd(z0) - 0.085, yb = yd(z1) - 0.085;
    B.quad(V(sx * xh(z0, ya), ya, z0), V(sx * xh(z1, yb), yb, z1), V(sx * (xh(z1, yb) - 0.05), yb, z1), V(sx * (xh(z0, ya) - 0.05), ya, z0), PAL.beam, V(0, -1, 0), V(0, -1, 0), V(0, -1, 0), V(0, -1, 0), PANEL);
    const n = V(-sx, 0, 0);
    B.quad(V(sx * (xh(z0, ya) - 0.05), ya, z0), V(sx * (xh(z1, yb) - 0.05), yb, z1), V(sx * (xh(z1, yb + 0.05) - 0.05), yb + 0.05, z1), V(sx * (xh(z0, ya + 0.05) - 0.05), ya + 0.05, z0), PAL.beam, n, n, n, n, PANEL);
  }
  // house walls with the portholes cut out (a planar shape in z, y, leaning with the wall)
  const ports = tier ? (h.ports || []) : [0.05, 0.9], py = tier ? top - 0.21 : 0.99, PR = 0.092;
  const portsIn = ports.filter((z) => z > za + 0.12 && z < zr - 0.12 && py + PR < yc - 0.03);   // (not above a deckhead)
  // The catamaran's saloon has the wide windows seen from outside (fleet.js catHouse's panes), not portholes: [z from, z to], WY its middle, WH half its height
  const WY = top - 0.22, WH = 0.125, wins = S.house && portsIn.length > 1 ? (() => { const P = h.ports, dz = P[1] - P[0], a = P[0] - dz / 2, b = P[P.length - 1] + dz / 2 - 0.1; return portsIn.map((p) => [Math.max(a + 0.04, p - dz / 2 + 0.03), Math.min(b - 0.04, p + dz / 2 - 0.03)]); })() : null;
  for (const sx of [1, -1]) {
    const s = new THREE.Shape(); const n = 10;
    s.moveTo(za, yd(za) - 0.012); for (let i = 1; i <= n; i++) { const z = lerp(za, zr, i / n); s.lineTo(z, yd(z) - 0.012); }
    s.lineTo(zr, yc); s.lineTo(za, yc); s.closePath();   // (the bottom edge laps below the side deck: no seam)
    if (wins) for (const [a, b] of wins) { const p = new THREE.Path(); p.moveTo(a, WY - WH); p.lineTo(b, WY - WH); p.lineTo(b, WY + WH); p.lineTo(a, WY + WH); p.closePath(); s.holes.push(p); }
    else for (const z of portsIn) s.holes.push(circle(new THREE.Path(), z, py, PR, 20));
    const lean = (wb - wt) / (tw - deckAt(clamp(0.5, za, zr)) + 0.02);
    shapePiece(B, s, (u, v) => [sx * xWall(v, u), v, u], V(-sx, lean, 0).normalize(), cWall, kWall);
  }
  // ceiling (painted, white) with the companionway opening aft and the skylight hole (bunk)
  // (a house with a skylight of its own on deck, h.sky, always has the opening; else the bunk part brings one)
  const skz = h.sky ?? (tier ? lerp(h.z0, h.z1, 0.62) : 0.45), sky = (bunk || h.sky != null) && skz < zr - 0.25, skr = h.sky != null ? 0.2 : tier ? 0.19 : 0.15;
  const hz1 = h.z0 + S.hatch, xo = 0.27;
  {
    const xc0 = xWall(yc, za), xc1 = xWall(yc, zr), s = new THREE.Shape();
    s.moveTo(-xc0, za); s.lineTo(-xo, za); s.lineTo(-xo, hz1); s.lineTo(xo, hz1); s.lineTo(xo, za); s.lineTo(xc0, za); s.lineTo(xc1, zr); s.lineTo(-xc1, zr); s.closePath();
    if (sky) { const p = new THREE.Path(); p.moveTo(-skr, skz - skr); p.lineTo(skr, skz - skr); p.lineTo(skr, skz + skr); p.lineTo(-skr, skz + skr); p.closePath(); s.holes.push(p); }
    shapePiece(B, s, (u, v) => [u, yc, v], V(0, -1, 0), PAL.head, PBOARD);
    // the roof's beams across, clear of the openings, and the carlins along its sides
    for (let z = za + 0.75; z < zr - 0.1; z += 0.38) { if (sky && Math.abs(z - skz) < skr + 0.04) continue; const x = xWall(yc, z); beam(-x, x, yc, z, 0.05, 0.055); }
    for (const sx of [1, -1]) { const x = xWall(yc, (za + zr) / 2) - 0.03; B.box(0.05, 0.06, zr - za, PAL.beam, sx * x, yc - 0.03, (za + zr) / 2, 0, 0, 0, PANEL); }
  }
  // forward of the roof: the deck right across, and the step from the ceiling down to it
  const CA = S.chartAt || null, chartX = CA ? CA.x : S.chartX || 0;   // (S.chartAt { x, y, w, dials }: a cabin whose chart hangs beside the door in the forward bulkhead, not on the step over your head)
  const zst = zr - 0.04, chartZ = CA ? zf : zf > zr + 1e-3 ? zst : zf;   // (zst: the step down from the roof stands a hand aft of the raked front, which leaned through it)
  const chartY = (hh) => CA ? sole + CA.y : S.board ? clamp(sole + 1.02, yd(zr) + hh / 2 + 0.05, yc - hh / 2 - 0.05)   : chartZ === zf ? sole + 1.42 : clamp(sole + 1.42, yd(zr) + hh / 2 + 0.06, yc - hh / 2 - 0.1);
  if (zf > zr + 1e-3) {   // a trapezoid: the house walls lean in, so it is wider at the deck than at the roof
    const xt = xWall(yc, zr), y0 = yd(zr) - 0.012, xb = xWall(y0, zr);
    B.quad(V(-xb, y0, zst), V(xb, y0, zst), V(xt, yc, zst), V(-xt, yc, zst), cBulk, V(0, 0, -1), V(0, 0, -1), V(0, 0, -1), V(0, 0, -1), kBulk);
    { const w = xb + 0.03; B.box(2 * w, 0.03, zr - zst + 0.05, COL.woodDark, 0, y0 + 0.012, (zst + zr) / 2 + 0.018, 0, 0, 0, PANEL); }   // (its sill, closing the way up behind it)
  }
  // (the catamaran's saloon looks forward too: fleet.js 'cathouse', the pair of panes in her front; z = where the outer face is there)
  const fore = S.house && zf <= zr + 1e-3 ? { x: wt * 0.43, w: (wt * 0.76 - 0.07) / 2, y: top - 0.27, h: 0.125, z: h.z1 - rake * (top - 0.27 - deckAt((h.z0 + h.z1) / 2) + 0.02) / (tw - deckAt((h.z0 + h.z1) / 2) + 0.02) } : null;
  // ── bulkheads: aft (with the companionway) and forward ──
  const section = (z, ceil) => {   // the inside outline at z (port side first, then starboard), for a bulkhead shape
    const pts = [];
    for (let k = 0; k <= NY; k++) { const y = lerp(soleAt(z), yd(z), k / NY); pts.push([xh(z, y), y]); }
    if (ceil) { pts.push([xWall(yd(z), z), yd(z)]); pts.push([xWall(yc, z), yc]); }
    return pts;
  };
  const bulkhead = (z, dir, hole, ceil, col = cBulk, code = kBulk, at = z) => {
    const pts = section(z, ceil), s = new THREE.Shape();
    s.moveTo(0, soleAt(z)); for (const [x, y] of pts) s.lineTo(x, y); s.lineTo(0, ceil ? yc : yd(z));
    for (let i = pts.length - 1; i >= 0; i--) s.lineTo(-pts[i][0], pts[i][1]); s.closePath();
    if (hole) s.holes.push(...[hole].flat());
    shapePiece(B, s, (u, v) => [u, v, at], V(0, 0, dir), col, code);
  };
  B.tag('cabin-bulkheads');
  const sill = deckAt(za) - 0.03;
  {   // aft: U-shaped round the companionway, which is open to the hatch above
    const pts = section(za, true), s = new THREE.Shape();
    s.moveTo(xo, sill); s.lineTo(xo, yc);
    for (let i = pts.length - 1; i >= 0; i--) s.lineTo(pts[i][0], pts[i][1]);
    for (const [x, y] of pts) s.lineTo(-x, y);
    s.lineTo(-xo, yc); s.lineTo(-xo, sill); s.closePath();
    shapePiece(B, s, (u, v) => [u, v, za], V(0, 0, 1), cBulk, kBulk);
  }
  // the saloon's forward bulkhead; with a second compartment, its doorway (S.fwd.door), the compartment's own end, the step up
  let door = null, partDoor = null;
  if (F) {
    const kind = F.door || 'door', yTop = Math.min(yd(zf), yc) - 0.07;
    const mastNear = (G.masts || []).some((m) => m.z > zf - 0.05 && m.z < zf + 0.45);   // a mast just forward: the door goes to port of it
    let dx = F.doorX ?? (mastNear ? 0.3 : 0), dw = F.doorW ?? (kind === 'hatch' ? 0.27 : kind === 'open' ? 0.2 : 0.25);   // (doorX, doorW: a ship's own doorway, wide enough to walk through)
    const y0 = kind === 'hatch' ? sole + 0.55 : sole2 + 0.03;
    const xr = Math.min(xh(zf, y0) - 0.05, xh(zf, yTop) - 0.05);
    if (dx + dw > xr) dx = Math.max(0, xr - dw);
    dw = Math.min(dw, xr - dx);
    door = { kind, x0: dx - dw, x1: dx + dw, y0, y1: yTop, dx, dw };
    const hole = new THREE.Path(); hole.moveTo(door.x0, y0); hole.lineTo(door.x1, y0); hole.lineTo(door.x1, yTop); hole.lineTo(door.x0, yTop); hole.closePath();
    bulkhead(zf, -1, hole, zf <= zr + 1e-3);
    const h2 = new THREE.Path(); h2.moveTo(door.x0, y0); h2.lineTo(door.x1, y0); h2.lineTo(door.x1, yTop); h2.lineTo(door.x0, yTop); h2.closePath();
    bulkhead(zf, 1, h2, false, PAL.fwd, PBOARD, zf + 0.012);   // its forward face, in the compartment's paint
    bulkhead(zx, -1, null, false, PAL.fwd, PBOARD);
    if (F.part) {   // a bulkhead across the compartment, a doorway in it (no door: it stands open), the room beyond seen through it
      const zp = F.part.z, pw = F.part.w ?? 0.27, py0 = sole2 + 0.03, pyT = yd(zp) - 0.07, px = clamp(F.part.dx ?? 0, -(xh(zp, pyT) - pw - 0.08), xh(zp, pyT) - pw - 0.08);
      const ph = () => { const p = new THREE.Path(); p.moveTo(px - pw, py0); p.lineTo(px + pw, py0); p.lineTo(px + pw, pyT); p.lineTo(px - pw, pyT); p.closePath(); return p; };
      bulkhead(zp, -1, ph(), false, PAL.fwd, PBOARD);
      bulkhead(zp, 1, ph(), false, PAL.fwd, PBOARD, zp + 0.012);
      B.tag('cabin-door');
      for (const x of [px - pw - 0.025, px + pw + 0.025]) B.box(0.05, pyT - py0 + 0.05, 0.05, PAL.trim, x, (py0 + pyT) / 2, zp - 0.006, 0, 0, 0, PANEL);
      B.box(2 * pw + 0.1, 0.05, 0.05, PAL.trim, px, pyT + 0.025, zp - 0.006, 0, 0, 0, PANEL);
      partDoor = { z: zp, x0: px - pw, x1: px + pw, y0: py0, y1: pyT, dx: px, dw: pw, kind: 'open' };
    }
    B.tag('cabin-door');
    const t = PAL.trim, fz = zf + 0.006;   // the frame round the opening, with a sill
    for (const x of [door.x0 - 0.025, door.x1 + 0.025]) B.box(0.05, yTop - y0 + 0.05, 0.05, t, x, (y0 + yTop) / 2, fz, 0, 0, 0, PANEL);
    B.box(door.x1 - door.x0 + 0.1, 0.05, 0.05, t, dx, yTop + 0.025, fz, 0, 0, 0, PANEL);
    B.box(door.x1 - door.x0, 0.035, 0.06, t, dx, y0 - 0.012, fz, 0, 0, 0, PANEL);
    if (kind === 'door') {   // the door, hooked back open against the compartment's side
      const a = 1.85, hx = door.x1, hgt = yTop - y0 - 0.01, w = 2 * dw - 0.01;
      B.box(w, hgt, 0.028, cBulk, hx - Math.cos(a) * w / 2, (y0 + yTop) / 2, zf + 0.02 + Math.sin(a) * w / 2, 0, Math.PI + a, 0, kBulk);
      B.geo(new THREE.SphereGeometry(0.02, 8, 6), COL.brass, B.at(hx - Math.cos(a) * (w - 0.06) - 0.03, (y0 + yTop) / 2 - 0.05, zf + 0.02 + Math.sin(a) * (w - 0.06)), METAL);
    } else if (kind === 'hatch') {   // a shutter slid aside in its grooves
      B.box(2 * dw, yTop - y0, 0.022, cBulk, door.x1 + dw + 0.02, (y0 + yTop) / 2, zf - 0.02, 0, 0, 0, kBulk);
      for (const y of [y0 - 0.02, yTop + 0.02]) B.box(4 * dw + 0.1, 0.025, 0.03, t, dx + dw, y, zf - 0.025, 0, 0, 0, PANEL);
    }
  } else {
    const holes = fore ? [1, -1].map((sx) => { const p = new THREE.Path(), a = sx * fore.x - fore.w, b = sx * fore.x + fore.w; p.moveTo(a, fore.y - fore.h); p.lineTo(b, fore.y - fore.h); p.lineTo(b, fore.y + fore.h); p.lineTo(a, fore.y + fore.h); p.closePath(); return p; }) : null;
    bulkhead(zf, -1, holes, zf <= zr + 1e-3);
    if (fore) for (const sx of [1, -1]) {   // a post in each front corner, over the joint of the leaning side and the front
      const y0 = yd(zf) - 0.02, xa = xWall(y0, zf), xb = xWall(yc, zf);
      B.box(0.05, yc - y0, 0.05, COL.wood, sx * ((xa + xb) / 2 - 0.012), (y0 + yc) / 2, zf - 0.02, 0, 0, sx * Math.atan((xa - xb) / (yc - y0)), PANEL);
    }
    if (fore) for (const sx of [1, -1]) {   // the front windows: a varnished lining out to the raked glass, a casing round it
      const x = sx * fore.x, d = fore.z - zf + 0.02, zm = zf + d / 2 - 0.004;
      for (const s of [1, -1]) {
        B.box(2 * fore.w + 0.02, 0.012, d, COL.wood, x, fore.y + s * (fore.h + 0.004), zm, 0, 0, 0, PANEL); B.box(2 * fore.w + 0.07, 0.034, 0.016, COL.wood, x, fore.y + s * (fore.h + 0.017), zf - 0.004, 0, 0, 0, PANEL);
        B.box(0.012, 2 * fore.h, d, COL.wood, x + s * (fore.w + 0.004), fore.y, zm, 0, 0, 0, PANEL); B.box(0.034, 2 * fore.h + 0.03, 0.016, COL.wood, x + s * (fore.w + 0.017), fore.y, zf - 0.004, 0, 0, 0, PANEL);
      }
      Bg.geo(new THREE.PlaneGeometry(2 * fore.w, 2 * fore.h), '#ffffff', Bg.at(x, fore.y, zf + 0.05, 0, 0, 0));
    }
  }
  // a panelled dado on the great cabins' two bulkheads (PAL.dado): fielded panels, a skirting and a rail at the height of your hip
  if (PAL.dado) {
    B.tag('cabin-dado');
    for (const [z, d] of [[za, 1], [zf, -1]]) for (const sx of [1, -1]) {
      const a = d > 0 ? 0.3 : sx > 0 ? (door ? door.x1 + 0.05 : 0) : (door ? -door.x0 + 0.05 : 0), yt = sole + 0.9, zz = z + d * 0.008, s = new THREE.Shape(), b = xh(z, yt); if (b < a + 0.3) continue;
      s.moveTo(a, sole); s.lineTo(a, yt); for (let k = 0; k <= 6; k++) { const y = lerp(yt, sole, k / 6); s.lineTo(xh(z, y), y); } s.closePath(); shapePiece(B, s, (u, v) => [sx * u, v, zz], V(0, 0, d), PAL.dado, PANEL);
      B.box(b - a, 0.035, 0.026, PAL.trim, sx * (a + b) / 2, yt, zz + d * 0.008, 0, 0, 0, PANEL); { const b0 = xh(z, sole + 0.05); B.box(b0 - a, 0.09, 0.016, COL.woodDark, sx * (a + b0) / 2, sole + 0.045, zz + d * 0.006, 0, 0, 0, PANEL); }
      const w = 0.42, n = Math.floor((xh(z, sole + 0.2) - a - 0.06) / w); for (let k = 0; k < n; k++) B.geo(rbox(w - 0.09, 0.56, 0.018, 0.009), PAL.dado, B.at(sx * (a + 0.04 + (k + 0.5) * w), sole + 0.49, zz + d * 0.006), WOODY);
    }
  }
  // the masts that come down through the cabin to their steps on the keel: varnished, wedged in the partners under the deck,
  // a brass band, the step on the sole
  B.tag('cabin-mast');
  const mastsBelow = [];
  for (const m of G.masts || []) {
    if (!(m.z > za + 0.2 && m.z < zx - 0.12) || (F && Math.abs(m.z - zf) < 0.1)) continue;
    const r = clamp(0.088 * m.s * 1.05 + 0.008, 0.08, 0.15), y0 = soleAt(m.z), y1 = m.z < zr ? yc : yd(m.z);
    B.rod(V(0, y0, m.z), V(0, y1 + 0.01, m.z), r, r, '#c48a4c', 18, true);   // (a finger's breadth fuller than the ship's own mast, which ends down here: its flats stood out through this one as pale stripes)
    B.box(2.9 * r + 0.06, 0.07, 2.9 * r + 0.06, PAL.beam, 0, y1 - 0.035, m.z, 0, 0, 0, PANEL);   // the partners
    for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; B.box(0.035, 0.07, 0.03, '#8a5a30', Math.sin(a) * (r + 0.012), y1 - 0.1, m.z + Math.cos(a) * (r + 0.012), 0, a, 0, PANEL); }   // the wedges
    for (const [dy, hb] of [[0.95, 0.04], [0.14, 0.03]]) B.geo(new THREE.CylinderGeometry(r + 0.006, r + 0.006, hb, 18, 1, true), COL.brass, B.at(0, y0 + dy, m.z), METAL);
    B.box(2.4 * r + 0.08, 0.09, 3.2 * r + 0.1, PAL.beam, 0, y0 + 0.045, m.z, 0, 0, 0, PANEL);   // the step
    mastsBelow.push({ z: m.z, r, y0, y1 });
  }
  if (S.house && S.roam) for (const sx of [1, -1]) eyeBlocks.push({ x0: sx * (xo + 0.015) - 0.095, x1: sx * (xo + 0.015) + 0.095, z0: h.z0 - 0.1, z1: hz1 + 0.1, eyes: true });   // (its jambs come down to the height of your eyes)
  // the companionway: jambs, a sill and a hatch well up to the roof
  B.tag('cabin-companion');
  for (const sx of [1, -1]) {
    const wt = well ? top + 0.01 : yc + 0.17;   // (under a deckhead: the well boarded right up to the roof)
    B.box(0.03, wt - sill, (hz1 - h.z0) + 0.06, COL.wood, sx * (xo + 0.015), (sill + wt) / 2, (h.z0 + hz1) / 2 - 0.01, 0, 0, 0, PANEL);
  }
  B.box(2 * xo + 0.06, 0.03, h.z0 + 0.04 - (za - 0.0) + 0.06, COL.teak, 0, sill - 0.015, za - 0.01);
  if (well) B.box(2 * xo + 0.06, top + 0.01 - yc, 0.03, COL.wood, 0, (yc + top + 0.01) / 2, hz1 + 0.015, 0, 0, 0, PANEL);
  else B.box(2 * xo + 0.06, 0.14, 0.03, COL.wood, 0, yc + 0.06, hz1 + 0.015, 0, 0, 0, PANEL);
  // the ladder: two cheeks and treads from the sole to the sill
  B.tag('cabin-ladder');
  const stairLamps = S.stair ? saloonStair(B, { za, sole, sill, foot: za + 0.5 + S.ladder, xo, yc }, { V, COL, PAINT, PANEL, CLOTH, METAL, GLOW, WOODX, WOODY, rbox }) : null;   // (the barque's stair: barquehouse.js)
  if (!S.stair) {
    const zb = za + 0.5 + S.ladder, a = V(0, sole, zb), b = V(0, sill - 0.01, za + 0.04), n = S.treads ?? (tier ? 5 : 3);
    const [lc, lt, rail] = PAL.ladder || [COL.wood, COL.teak, 'none'], wc = lc === COL.wood || lc === '#6e3520' || lc === '#6a3420' || lc === '#8f7a5c';   // (each boat's own: painted or varnished cheeks, brass on the treads' edges and a brass handrail, or a rope one)
    if (n) for (const sx of [1, -1]) { const l = Math.hypot(b.y - a.y, b.z - a.z), m = B.at(sx * 0.225, (a.y + b.y) / 2, (a.z + b.z) / 2, Math.atan2(b.z - a.z, b.y - a.y)); B.geo(rbox(0.03, l, 0.1, 0.008), lc, m, wc ? WOODY : PAINT); }   // two plank cheeks
    for (let i = 1; i <= n; i++) { const u = i / (n + 0.6), y = lerp(a.y, b.y, u), z = lerp(a.z, b.z, u); B.geo(rbox(0.42, 0.034, 0.15, 0.008), lt, B.at(0, y, z - 0.02), WOODX); if (rail === 'brass') B.box(0.4, 0.012, 0.006, COL.brass, 0, y + 0.012, z + 0.056, 0, 0, 0, METAL); for (const d of [0.02, 0.045]) B.box(0.36, 0.003, 0.008, COL.woodDark, 0, y + 0.018, z - 0.02 + d); }   // (rounded nosings, two grooves for the feet)
    if (n && rail !== 'none') for (const sx of [1, -1]) {   // a handrail up each cheek
      const o = V(0, 0.06, 0.11), P = (u) => V(sx * 0.225, lerp(a.y, b.y, u), lerp(a.z, b.z, u)).add(o), k = rail === 'brass' ? 1 : 0; let q = P(0.2);
      for (let i = 1; i <= 6; i++) { const u = 0.2 + 0.74 * i / 6, w = P(u); if (!k) { w.y -= 0.03 * Math.sin(Math.PI * i / 6); } B.rod(q, w, k ? 0.009 : 0.011, k ? 0.009 : 0.011, k ? COL.brass : COL.rope, 7, true); q = w; }
      for (const u of [0.2, 0.94]) { const w = P(u); B.rod(V(sx * 0.225, w.y - 0.05, w.z - 0.09), w, 0.007, 0.007, COL.brass, 6, true); B.geo(new THREE.SphereGeometry(0.014, 8, 6), COL.brass, B.at(w.x, w.y, w.z), METAL); }
    }
  }
  // ── the portholes: a bronze tube through the wall, a brass ring, glass ──
  B.tag('cabin-ports');
  if (wins) for (const sx of [1, -1]) for (const [a, b] of wins) {   // a varnished lining through the wall and a casing round it, a latch, glass
    const zc = (a + b) / 2, w = b - a, x0 = xWall(WY, zc), lean = sx * Math.atan((xWall(WY - WH, zc) - xWall(WY + WH, zc)) / (2 * WH)), k = Math.tan(Math.abs(lean));
    for (const s of [1, -1]) {
      const y = WY + s * (WH + 0.004), xh_ = x0 - s * WH * k;
      B.box(0.11, 0.012, w + 0.02, COL.wood, sx * (xh_ + 0.045), y, zc, 0, 0, lean, PANEL); B.box(0.016, 0.034, w + 0.07, COL.wood, sx * (xh_ - s * 0.017 * k - 0.004), y + s * 0.013, zc, 0, 0, lean, PANEL);
      B.box(0.11, 2 * WH, 0.012, COL.wood, sx * (x0 + 0.045), WY, zc + s * (w / 2 + 0.004), 0, 0, lean, PANEL); B.box(0.016, 2 * WH + 0.03, 0.034, COL.wood, sx * (x0 - 0.004), WY, zc + s * (w / 2 + 0.017), 0, 0, lean, PANEL);
    }
    B.box(0.022, 0.016, 0.07, COL.brass, sx * (x0 + WH * k - 0.014), WY - WH - 0.008, zc, 0, 0, lean, METAL);   // the latch on the sill
    Bg.geo(new THREE.PlaneGeometry(w, 2 * WH), '#ffffff', Bg.at(sx * (x0 + 0.05), WY, zc, 0, Math.PI / 2, 0));
  }
  else for (const sx of [1, -1]) for (const z of portsIn) {
    const x0 = xWall(py, z), len = 0.13;
    B.geo(new THREE.CylinderGeometry(PR + 0.004, PR + 0.004, len, 16, 1, true), COL.brass, B.at(sx * (x0 + len / 2 - 0.01), py, z, 0, 0, Math.PI / 2), METAL);
    B.geo(new THREE.TorusGeometry(PR + 0.018, 0.014, 5, 20), COL.brass, B.at(sx * (x0 - 0.004), py, z, 0, Math.PI / 2, 0), METAL);
    B.box(0.02, 0.03, 0.05, COL.brass, sx * (x0 - 0.01), py - PR - 0.035, z, 0, 0, 0, METAL);   // the dog that clamps it shut
    Bg.geo(new THREE.CircleGeometry(PR, 16), '#ffffff', Bg.at(sx * (x0 + 0.05), py, z, 0, Math.PI / 2, 0));
  }
  // ── the skylight (bunk): a well, its glass ──
  if (sky) {
    B.tag('cabin-skylight');
    const wh = well ? top - yc : 0.16, wy = yc + wh / 2 - (well ? 0 : 0.01);   // (under a deckhead: the well up to the roof)
    for (const sx of [1, -1]) { B.box(0.025, wh, 2 * skr, COL.wood, sx * (skr + 0.012), wy, skz, 0, 0, 0, PANEL); B.box(2 * skr + 0.05, wh, 0.025, COL.wood, 0, wy, skz + sx * (skr + 0.012), 0, 0, 0, PANEL); }
    Bg.box(2 * skr, 0.004, 2 * skr, '#ffffff', 0, well ? top - 0.07 : yc + 0.14, skz);   // (the glass up at the roof, under a deckhead)
  }

  // ── furniture ──
  const yseat = S.seat, ysh = S.shelf, yberth = S.berth;
  const run = (z0, z1, fn) => { const n = Math.max(2, Math.ceil((z1 - z0) / 0.16)); for (let i = 0; i < n; i++) fn(lerp(z0, z1, i / n), lerp(z0, z1, (i + 1) / n)); };
  const zLadder = za + 0.55 + S.ladder;                  // furniture starts forward of the ladder's foot... the lockers fill the corners beside it
  const zStove0 = zf - 0.42;
  // A shelf's fiddle: a rail along its inner edge from end to end (`in` m in from the hull at the shelf's height ys), following the hull's curve.
  const fiddle = (sx, z0, z1, ys, inn) => run(z0 + 0.002, z1 - 0.002, (a, b) => { const xa = xh(a, ys) - inn, xb = xh(b, ys) - inn, l = Math.hypot(b - a, xb - xa);
    B.box(0.02, 0.05, l + 0.004, COL.wood, sx * (xa + xb) / 2, ys + 0.022, (a + b) / 2, 0, sx * Math.atan2(xb - xa, b - a), 0, PANEL); });
  // Settee: a panelled front, a cushion, a back cushion leaning on the hull, a shelf with a fiddle behind it.
  const endBoard = (sx, z0, z1, front, yTop, col = COL.wood) => {
    for (const [z, d] of [[z0, -1], [z1, 1]]) {
      if (z > zf - 0.03 || z < za + 0.03) continue;   // (against a bulkhead)
      const s = new THREE.Shape(), n = 5; front.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
      for (let k = 0; k <= n; k++) { const y = lerp(yTop, sole, k / n); s.lineTo(xh(z, y) + 0.004, y); }
      s.closePath(); shapePiece(B, s, (u, v) => [sx * u, v, z + d * 0.003], V(0, 0, d), col, PANEL);
    }
  };
  let bookZ = null, bookZ1 = null;   // the open bookshelf to starboard (the journal lives there), or the port one when the starboard side has none
  const settee = (sx, z0, z1) => {
    B.tag('cabin-settee');
    B.box(0.02, yseat - 0.08 - sole, z1 - z0, COL.wood, sx * (xs - 0.01), (sole + yseat - 0.08) / 2, (z0 + z1) / 2, 0, 0, 0, PANEL);
    B.box(0.022, 0.05, z1 - z0, COL.woodDark, sx * (xs - 0.01), sole + 0.025, (z0 + z1) / 2, 0, 0, 0, PANEL);   // a toe kick
    run(z0, z1, (a, b) => {
      const n = V(0, 1, 0), f = V(sx, 0, 0);
      B.quad(V(sx * (xs - 0.015), yseat - 0.04, a), V(sx * (xs - 0.015), yseat - 0.04, b), V(sx * xh(b, yseat - 0.04), yseat - 0.04, b), V(sx * xh(a, yseat - 0.04), yseat - 0.04, a), COL.woodDark, n, n, n, n, CLOTH);
      const fn = V(-sx, 0, 0);
      B.quad(V(sx * (xs - 0.015), yseat - 0.085, a), V(sx * (xs - 0.015), yseat - 0.085, b), V(sx * (xs - 0.015), yseat - 0.04, b), V(sx * (xs - 0.015), yseat - 0.04, a), COL.wood, fn, fn, fn, fn, PANEL);
      // back cushion: from the back of the seat up to the shelf, leaning on the hull
      const xb0a = xh(a, yseat) - 0.1, xb0b = xh(b, yseat) - 0.1, xb1a = xh(a, ysh) - 0.17, xb1b = xh(b, ysh) - 0.17, bn = V(-sx, 0.3, 0).normalize();
      B.quad(V(sx * xb0a, yseat - 0.045, a), V(sx * xb0b, yseat - 0.045, b), V(sx * xb1b, ysh + 0.001, b), V(sx * xb1a, ysh + 0.001, a), COL.cushionB, bn, bn, bn, bn, CLOTH);
      // shelf top from the back cushion out to the hull
      B.quad(V(sx * xb1a, ysh, a), V(sx * xb1b, ysh, b), V(sx * xh(b, ysh), ysh, b), V(sx * xh(a, ysh), ysh, a), COL.wood, n, n, n, n, PANEL);
    });
    const cord = PAL.pipe || '#' + new THREE.Color(COL.cushion).multiplyScalar(0.55).getHexString();   // the piping
    // the pads over it: seats and backs in lengths of about 0.6 m, rounded and buttoned
    const np = Math.max(1, Math.round((z1 - z0) / 0.62)), lp = (z1 - z0) / np;
    for (let i = 0; i < np; i++) {
      const a = z0 + i * lp, b = a + lp, zm = (a + b) / 2, x0 = xs - 0.022, x1 = Math.min(xh(a, yseat), xh(b, yseat)) - 0.08;
      if (x1 - x0 > 0.15) { const w = x1 - x0, m = B.at(sx * (x0 + x1) / 2, yseat - 0.04, zm); B.geo(softPad(w, 0.1, lp - 0.008, 9, 18, [1, -1, 0.1]), COL.cushion, m, CLOTH); B.geo(piping(w, 0.1, lp - 0.008, 9), cord, m, CLOTH); }
      const lo = xh(zm, yseat) - 0.1, hi = xh(zm, ysh) - 0.17, hb = ysh - 0.03 - yseat, tilt = Math.atan2(hi - lo, hb), yaw = Math.atan2((xh(b, yseat) - xh(a, yseat)), lp), xm = (lo + hi) / 2 - 0.012, ym = yseat + hb / 2 + 0.005;
      const mb = B.at(sx * xm, ym, zm, 0, sx * yaw, -sx * tilt);
      B.geo(softPad(0.085, hb, lp - 0.014, 9, 18, [0, sx, 0.25]), COL.cushionB, mb, CLOTH); B.geo(piping(0.085, hb, lp - 0.014, 9, 0, -sx, 0.0055, 0.8), cord, mb, CLOTH);
      for (const o of [-0.22, 0.22]) B.geo(new THREE.SphereGeometry(0.014, 7, 4), cord, mb.clone().multiply(B.at(-sx * 0.0405, 0.02, o * lp, 0, 0, 0, 0.45, 1, 1)), CLOTH);   // (buttons covered in the piping's cloth, pulled into the pad)
    }
    // its ends closed in with a board, from the sole up behind the back pads to the shelf (the hull's white lining showed past them)
    endBoard(sx, z0, z1, [[xs - 0.02, sole], [xs - 0.02, yseat - 0.02], [xh(z0, yseat) - 0.13, yseat - 0.02], [xh(z0, ysh) - 0.19, ysh + 0.005]], ysh + 0.005);
    // the fiddle along the shelf's edge
    fiddle(sx, z0, z1, ysh, 0.17);
  };
  // Bunk: the made-up berth with a lee board, mattress, patchwork quilt turned down at the head, a pillow forward.
  let bed = null;   // the made-up bunk: where a sleeper lies (x, z the hips; y the quilt's top; px, pz the pillow)
  const bunkAt = (sx, z0, z1) => {
    B.tag('cabin-bunk');
    const yb = yberth, ym = yb + 0.11;
    B.box(0.02, yb - sole, z1 - z0, COL.wood, sx * (xs - 0.01), (sole + yb) / 2, (z0 + z1) / 2, 0, 0, 0, PANEL);
    B.box(0.022, 0.05, z1 - z0, COL.woodDark, sx * (xs - 0.01), sole + 0.025, (z0 + z1) / 2, 0, 0, 0, PANEL);
    if (PAL.bag) {   // a light berth: an ash rail, and a canvas lee cloth laced up from it to eyes in the shelf over it
      B.box(0.035, 0.07, z1 - z0 + 0.02, PAL.trim, sx * (xs - 0.005), yb + 0.035, (z0 + z1) / 2, 0, 0, 0, PANEL);
      const n = V(-sx, 0.1, 0).normalize(), za2 = z0 + 0.45, zb2 = z1 - 0.62, m = 6, dip = (u) => 0.2 - 0.035 * Math.sin(Math.PI * u);
      for (let k = 0; k < m; k++) { const u = k / m, v = (k + 1) / m, a = lerp(za2, zb2, u), b = lerp(za2, zb2, v); B.quad(V(sx * (xs - 0.004), yb + 0.05, a), V(sx * (xs - 0.004), yb + 0.05, b), V(sx * (xs + 0.012), yb + 0.05 + dip(v), b), V(sx * (xs + 0.012), yb + 0.05 + dip(u), a), '#d8ccaa', n, n, n, n, CLOTH); }
      B.rod(V(sx * (xs + 0.012), yb + 0.05 + dip(0), za2), V(sx * (xs + 0.012), yb + 0.05 + dip(0.5), (za2 + zb2) / 2), 0.007, 0.007, COL.rope, 5); B.rod(V(sx * (xs + 0.012), yb + 0.05 + dip(0.5), (za2 + zb2) / 2), V(sx * (xs + 0.012), yb + 0.05 + dip(1), zb2), 0.007, 0.007, COL.rope, 5);
      for (const z of [za2 + 0.02, zb2 - 0.02]) B.rod(V(sx * (xs + 0.012), yb + 0.25, z), V(sx * (xh(z, ysh + 0.06) - 0.15), ysh + 0.05, z), 0.004, 0.004, COL.rope, 4);
    } else B.box(0.035, 0.2, z1 - z0 + 0.02, COL.wood, sx * (xs - 0.005), yb + 0.08, (z0 + z1) / 2, 0, 0, 0, PANEL);   // lee board
    const zq = z1 - 0.5;   // the quilt stops short of the pillow, the sheet folded over its edge
    run(z0, z1, (a, b) => {
      const n = V(0, 1, 0);
      B.quad(V(sx * (xs + 0.02), ym, a), V(sx * (xs + 0.02), ym, b), V(sx * xh(b, ym), ym, b), V(sx * xh(a, ym), ym, a), COL.sheet, n, n, n, n, CLOTH);
      if (a < zq) {
        const b2 = Math.min(b, zq), yq = ym + 0.04, C = PAL.bag || COL.quilt, qc = PAL.bag ? BAG : QUILT;   // (PAL.bag: a racer sleeps in a sleeping bag)
        const X = (z, u) => lerp(xs + 0.025, xh(z, yq) - 0.01, u), Y = [0, 0.036, 0.045, 0.036, 0.004], U4 = [0, 0.16, 0.45, 0.78, 1], N4 = [-0.75, -0.4, 0, 0.3, 0.7].map((k) => V(sx * k, 1, 0).normalize());   // (plump down the middle)
        for (let k = 0; k < 4; k++) B.quad(V(sx * X(a, U4[k]), yq + Y[k], a), V(sx * X(b2, U4[k]), yq + Y[k], b2), V(sx * X(b2, U4[k + 1]), yq + Y[k + 1], b2), V(sx * X(a, U4[k + 1]), yq + Y[k + 1], a), C, N4[k], N4[k], N4[k + 1], N4[k + 1], qc);
        if (PAL.bag) return;   // (no quilt to drape: her canvas lee cloth is there)
        const fn = V(-sx, 0.3, 0).normalize();   // draped over the lee board
        B.quad(V(sx * (xs - 0.03), yb + 0.08, a), V(sx * (xs - 0.03), yb + 0.08, b2), V(sx * (xs + 0.025), yq, b2), V(sx * (xs + 0.025), yq, a), COL.quilt, fn, fn, fn, fn, QUILT);
        B.quad(V(sx * (xs - 0.03), yb - 0.02, a), V(sx * (xs - 0.03), yb - 0.02, b2), V(sx * (xs - 0.03), yb + 0.08, b2), V(sx * (xs - 0.03), yb + 0.08, a), COL.quilt, V(-sx, 0, 0), V(-sx, 0, 0), V(-sx, 0, 0), V(-sx, 0, 0), QUILT);
      }
    });
    const xq0 = xs + 0.03, xq1 = xh(zq, ym + 0.04) - 0.02;
    B.box(xq1 - xq0, 0.035, 0.12, COL.sheet, sx * (xq0 + xq1) / 2, ym + 0.07, zq - 0.03, 0, 0, 0, CLOTH);   // the turned-down sheet
    // the pillow: a soft box, plumped
    const pz = z1 - 0.2, px = (xs + xh(pz, ym)) / 2 + 0.02, pg = squareCushion(0.13, 0.5, 0.33).rotateZ(Math.PI / 2);
    B.geo(pg, COL.sheet, B.at(sx * px, ym + 0.075, pz, 0.05, sx * 0.06, 0), CLOTH);
    bed = { x: sx * px, z: Math.max(z0 + 0.8, pz - 0.82), y: ym + 0.04, px: sx * px, pz, py: Math.min(ym + 0.3, Math.max(ym + 0.2, yd(pz) - 0.12)) };
    // a book left on the quilt (in the barque it lies on the settee abaft the bunk: journalBook)
    if (!journalNear.has(tier)) {
      const at = (dy) => B.at(sx * (xs + 0.22), ym + 0.088 + dy, z0 + 0.65, 0, sx * 0.4, 0), part = (w, h, d, dx, dy, dz, col, code) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(dx, 0, dz); B.geo(g, col, at(dy), code); };
      part(0.15, 0.005, 0.21, 0, 0, 0, COL.books[0], 0); part(0.143, 0.022, 0.2, 0.003, 0.0135, 0, '#efe6cf', 0); part(0.15, 0.005, 0.21, 0, 0.027, 0, COL.books[0], 0); part(0.006, 0.03, 0.21, -0.075, 0.0135, 0, COL.books[0], 0);
      part(0.08, 0.002, 0.012, 0, 0.03, 0.05, COL.brass, METAL); part(0.08, 0.002, 0.012, 0, 0.03, -0.05, COL.brass, METAL); part(0.012, 0.001, 0.05, 0.03, 0.02, 0.12, '#c9493a', 0);
    }
    endBoard(sx, z0, z1, [[xs - 0.02, sole], [xs - 0.02, yb + 0.17]], yb + 0.17);   // its foot, closed in
    // a shelf along the hull above the bunk, and its fiddle
    run(z0, z1, (a, b) => { const n = V(0, 1, 0), ys = ysh + 0.06, x0a = xh(a, ys) - 0.15, x0b = xh(b, ys) - 0.15; B.quad(V(sx * x0a, ys, a), V(sx * x0b, ys, b), V(sx * xh(b, ys), ys, b), V(sx * xh(a, ys), ys, a), COL.wood, n, n, n, n, PANEL); });
    fiddle(sx, z0, z1, ysh + 0.06, 0.15);
  };
  // Books, jars and a shell on a shelf (x0 = the shelf's inner edge at the middle).
  const shelfThings = (sx, z0, z1, ys, seed) => {
    B.tag('cabin-things');
    let z = z0, k = seed;
    const rnd = () => { k = (k * 9301 + 49297) % 233280; return k / 233280; };
    while (z < z1 - 0.05) {
      const inAt = (q) => Math.min(xh(q, ys + 0.1), xh(q, ys + 0.002)) - 0.15, xin = Math.min(inAt(z), inAt(z + 0.08));   // (they stand on the shelf: where the hull flares, set out by its width higher up, their feet were behind the lining)
      if (rnd() < (PAL.books ?? 0.78)) {   // a run of books
        const n = 3 + Math.floor(rnd() * 6);
        for (let i = 0; i < n && z < z1 - 0.04; i++) {
          const t = 0.022 + rnd() * 0.02, hgt = 0.13 + rnd() * 0.07, d = 0.1 + rnd() * 0.03, lean = i === n - 1 ? 0.18 : 0;
          B.box(d, hgt, t, COL.books[Math.floor(rnd() * COL.books.length)], sx * (inAt(z + t / 2) + 0.02 + d / 2), ys + hgt / 2 + 0.002, z + t / 2, lean, 0, 0);
          z += t + 0.002;
        }
        z += 0.03 + rnd() * 0.05;
      } else if (PAL.books && rnd() < 0.7) {   // the racer's: charts rolled and tied, signal flags folded in their pigeon holes
        if (rnd() < 0.5) { const l = Math.min(0.42, z1 - z - 0.03); for (const [dx, dy] of [[0.05, 0.024], [0.1, 0.024], [0.075, 0.066]]) if (l > 0.12) { B.geo(new THREE.CylinderGeometry(0.023, 0.023, l, 8), '#efe4c8', B.at(sx * (inAt(z + l / 2) + dx), ys + dy, z + l / 2, Math.PI / 2, 0, 0)); B.geo(new THREE.CylinderGeometry(0.0245, 0.0245, 0.02, 8, 1, true), '#a83a32', B.at(sx * (inAt(z + l / 2) + dx), ys + dy, z + l / 2, Math.PI / 2, 0, 0)); } z += l + 0.05; }
        else for (let i = 0; i < 4 && z < z1 - 0.1; i++) { B.box(0.11, 0.055 + 0.015 * (i % 2), 0.075, ['#c8372d', '#2f5f86', '#e0ae3a', '#e9dfc2'][(i + seed) % 4], sx * (inAt(z + 0.04) + 0.075), ys + 0.034, z + 0.04, 0, 0, 0, CLOTH); z += 0.083; }
        z += 0.04;
      } else if (rnd() < 0.5) {   // a jar
        B.geo(new THREE.CylinderGeometry(0.035, 0.035, 0.1, 10), '#c9d9d2', B.at(sx * (xin + 0.06), ys + 0.05, z + 0.04));
        B.geo(new THREE.CylinderGeometry(0.037, 0.037, 0.02, 10), COL.brass, B.at(sx * (xin + 0.06), ys + 0.11, z + 0.04), METAL);
        z += 0.11;
      } else {   // a conch shell
        const g = new THREE.ConeGeometry(0.045, 0.13, 9); g.rotateZ(Math.PI / 2);
        B.geo(g, '#f2c9a8', B.at(sx * (xin + 0.07), ys + 0.04, z + 0.06, 0, 0.6, 0)); z += 0.14;
      }
    }
  };
  // Lockers with framed doors, from y0 to y1, at the face x (sx side), between z0 and z1.
  const locker = (sx, x, y0, y1, z0, z1, doors) => {
    B.tag('cabin-lockers');
    const f = V(-sx, 0, 0);
    B.quad(V(sx * x, y0, z0), V(sx * x, y0, z1), V(sx * x, y1, z1), V(sx * x, y1, z0), COL.wood, f, f, f, f, PANEL);
    const w = (z1 - z0) / doors;
    for (let i = 0; i < doors; i++) {
      const zc = z0 + w * (i + 0.5), hy = y1 - y0;
      B.box(0.012, hy - 0.04, 0.03, COL.woodDark, sx * (x - 0.006), (y0 + y1) / 2, zc - w / 2 + 0.035, 0, 0, 0, PANEL);
      B.box(0.012, hy - 0.04, 0.03, COL.woodDark, sx * (x - 0.006), (y0 + y1) / 2, zc + w / 2 - 0.035, 0, 0, 0, PANEL);
      B.box(0.012, 0.03, w - 0.07, COL.woodDark, sx * (x - 0.006), y0 + 0.035, zc, 0, 0, 0, PANEL);
      B.box(0.012, 0.03, w - 0.07, COL.woodDark, sx * (x - 0.006), y1 - 0.035, zc, 0, 0, 0, PANEL);
      B.geo(new THREE.SphereGeometry(0.014, 6, 4), COL.brass, B.at(sx * (x - 0.014), (y0 + y1) / 2, zc + w / 2 - 0.07), METAL);
    }
  };

  // A stove's pipe from a (the stove's top) to its deck iron at (fx, fz), in one run: it bends under the lowest deckhead or beam it passes,
  // so where the stove stands forward of the step in the deckhead the pipe goes aft under the step and up again to the roof.
  let pipe = null;   // its corners (tests/cabin/pipe-node.mjs)
  const stovePipe = (a, fx, fz, r) => {
    const head = (z) => (z < zst - r ? yc : yd(z)), low = (z) => (z < zst - r ? yc - 0.055 : yd(z) - 0.07) - r - 0.015, yT = head(fz), run = Math.hypot(fx - a.x, fz - a.z);
    let y1 = lerp(a.y, yT, 0.78); for (let i = 0; i <= 12; i++) y1 = Math.min(y1, low(lerp(a.z, fz, i / 12)));
    const b = V(a.x, Math.max(a.y + 0.03, Math.min(run > 0.7 ? y1 : lerp(a.y, y1, 0.6), y1 - (run > 0.7 ? 0.12 : 0.45) * run)), a.z), c = V(fx, y1, fz), d = V(fx, yT + 0.03, fz);
    B.rod(a, b, r, r, '#57534e', 8); B.rod(b, c, r, r, '#57534e', 8); B.rod(c, d, r, r, '#57534e', 8);
    for (const q of [b, c]) B.geo(new THREE.SphereGeometry(r * 1.12, 8, 4), '#57534e', B.at(q.x, q.y, q.z), METAL);   // the elbows
    B.geo(new THREE.CylinderGeometry(r + 0.012, r + 0.012, 0.02, 10, 1, true), COL.brass, B.at(fx, lerp(c.y, d.y, 0.35), fz), METAL);   // a brass band
    B.geo(new THREE.CylinderGeometry(r + 0.03, r + 0.034, 0.015, 12), COL.brass, B.at(fx, yT - 0.01, fz), METAL);   // the deck iron
    pipe = { a, b, c, d, r, low }; eyeBlocks.push({ x0: fx - r - 0.075, x1: fx + r + 0.075, z0: fz - r - 0.075, z1: fz + r + 0.075, eyes: true });
  };

  const lamps = [];    // { obj?, local: Vector3, col, power, flicker, kind }
  if (stairLamps) lamps.push({ local: V(0, stairLamps[0].y, stairLamps[0].z + 0.12), col: new THREE.Color('#ffc274'), power: 0.05, flicker: 0.3 });   // (the pair by the stair light it as one)
  let galley = null, tank = null, ice = null;   // what galley.js built on the starboard side (where each is, for the E spots)
  // What galley.js needs of this cabin: the batches, the codes, the hull and house lines, the helpers, the lamp list.
  const galleyCtx = () => ({
    B, Bg, COL, K: { PAINT, PANEL, METAL, GLOW, SOLE, CLOTH }, sole, xs, xh, xWall, yd, yc, run, locker, shapePiece, lamps, hang, PAL, S,
    plate(key, text, sub, x, y, z, w, hh) {   // a brass plate on a cabinet front that faces +x (the starboard side's)
      const pg = new THREE.PlaneGeometry(w, hh); pg.rotateY(Math.PI / 2); pg.setAttribute('aDeck', new THREE.BufferAttribute(new Float32Array(pg.attributes.position.count), 1));
      const pm = new THREE.Mesh(pg, picture('plate-' + key, 256, Math.round(256 * hh / w), plaque(text, sub))); pm.position.set(x, y, z); pm.name = 'cabin-plate'; group.add(pm);
    },
  });
  let clock = null;   // { hour, min, glass }: the hands of the clock and the barometer (lightUp turns them; dir -1: on a bulkhead you face looking forward)
  const hand = (len, w, col, x, z, y) => { const g = new THREE.BoxGeometry(w, len, 0.003); g.translate(0, len * 0.38, 0); g.setAttribute('aDeck', new THREE.BufferAttribute(new Float32Array(24), 1)); const m = new THREE.Mesh(g, picture('hand-' + col, 4, 4, (c, a, b) => { c.fillStyle = col; c.fillRect(0, 0, a, b); })); m.position.set(x, y, z); m.name = 'cabin-hand'; group.add(m); return m; };
  // What makes a cabin you move about in a home: a clock and a glass that work, curtains, a rug, grab rails, a reading lamp, boots by the door.
  const roamFit = () => {
    B.tag('cabin-dials');   // on the after bulkhead to starboard, over the settee (under the place of the wall chart)
    const zb = za + 0.014, dy = yseat + 0.32;
    for (const [x, key] of [[-0.62, 'clock'], [-0.84, 'glass']]) {
      const dg = new THREE.CircleGeometry(0.075, 28); dg.setAttribute('aDeck', new THREE.BufferAttribute(new Float32Array(dg.attributes.position.count), 1));
      const dm = new THREE.Mesh(dg, picture('dial-' + key, 256, 256, drawDial(key))); dm.position.set(x, dy, zb + 0.022); dm.name = 'cabin-dial'; group.add(dm);
      B.geo(new THREE.CylinderGeometry(0.105, 0.105, 0.016, 24), COL.woodDark, B.at(x, dy, zb + 0.006, Math.PI / 2, 0, 0), PANEL);
      B.geo(new THREE.CylinderGeometry(0.084, 0.09, 0.03, 24, 1, true), COL.brass, B.at(x, dy, zb + 0.016, Math.PI / 2, 0, 0), METAL);
      B.geo(new THREE.TorusGeometry(0.08, 0.009, 6, 26), COL.brass, B.at(x, dy, zb + 0.03), METAL);
    }
    clock = { hour: hand(0.045, 0.008, '#2a2420', -0.62, zb + 0.026, dy), min: hand(0.066, 0.005, '#2a2420', -0.62, zb + 0.03, dy), glass: hand(0.066, 0.005, '#7a1f17', -0.84, zb + 0.028, dy) };
    if (wins) {   // curtains drawn back at the ends of the side windows, on a brass rod
      B.tag('cabin-curtains');
      const yt = WY + WH + 0.035, yb = WY - WH - 0.05, k = xWall(yb, 0) - xWall(yt, 0), a = wins[0][0] - 0.045, b = wins[wins.length - 1][1] + 0.045;
      for (const sx of [1, -1]) {
        B.rod(V(sx * (xWall(yt, a) - 0.045), yt, a), V(sx * (xWall(yt, b) - 0.045), yt, b), 0.007, 0.007, COL.brass, 6, true);
        for (const [z, d] of [[a, 1], [b, -1]]) for (let i = 0; i < 4; i++) {   // four folds, gathered lower down by a tie
          const zt = z + d * (i * 0.028 + 0.01), zm = z + d * (i * 0.012 + 0.008), ym = lerp(yt, yb, 0.62), o = 0.036 + (i % 2) * 0.012, xt = xWall(yt, z) - o, xm = xt + k * 0.62, xl = xt + k, col = i % 2 ? '#f2ead8' : '#c9493a';
          B.rod(V(sx * xt, yt, zt), V(sx * xm, ym, zm), 0.015, 0.01, col, 6, true); B.rod(V(sx * xm, ym, zm), V(sx * xl, yb, z + d * (i * 0.018 + 0.008)), 0.01, 0.015, col, 6, true);
        }
      }
    }
    B.tag('cabin-rug'); B.box(0.5, 0.006, zf - 0.5 - (za + 0.5), COL.rug, -0.02, sole + 0.003, (za + zf) / 2, 0, 0, 0, RUG);
    B.tag('cabin-grabrails');
    for (const sx of [1, -1]) { const x = 0.52, z0 = za + 0.75, z1 = zf - 0.3; B.rod(V(sx * x, yc - 0.06, z0), V(sx * x, yc - 0.06, z1), 0.014, 0.014, COL.wood, 6, true); for (const z of [z0 + 0.05, (z0 + z1) / 2, z1 - 0.05]) B.box(0.026, 0.055, 0.035, COL.wood, sx * x, yc - 0.03, z, 0, 0, 0, PANEL); }
    B.tag('cabin-sconces');   // a brass oil lamp on the after bulkhead each side of the door; the shader lights the pair as one, between them
    for (const sx of [1, -1]) {
      const x = sx * 0.73, y = yseat + 0.55, z = zb + 0.085;
      B.box(0.05, 0.13, 0.012, COL.wood, x, y - 0.03, zb + 0.004); B.rod(V(x, y - 0.06, zb), V(x, y - 0.075, z), 0.008, 0.008, COL.brass, 5, true);
      B.geo(new THREE.CylinderGeometry(0.034, 0.022, 0.045, 10), COL.brass, B.at(x, y - 0.055, z), METAL); B.geo(new THREE.SphereGeometry(0.03, 8, 6), COL.glowLamp, B.at(x, y, z, 0, 0, 0, 0.8, 1.25, 0.8), GLOW);
      B.geo(new THREE.ConeGeometry(0.04, 0.03, 10, 1, true), COL.brass, B.at(x, y + 0.075, z), METAL); B.rod(V(x, y + 0.085, zb), V(x, y + 0.085, z), 0.004, 0.004, COL.brass, 4);
    }
    lamps.push({ local: V(0, yseat + 0.5, za + 0.42), col: new THREE.Color('#ffbe6e'), power: 0.15, flicker: 0.6 });
    B.tag('cabin-boots');   // a pair of sea boots at the foot of the bunk, by the door
    for (const s2 of [0, 1]) { const x = 0.5 + s2 * 0.15, z = za + 0.17 + s2 * 0.02; B.geo(new THREE.CylinderGeometry(0.052, 0.045, 0.26, 10), COL.oilskin, B.at(x, sole + 0.15, z)); B.geo(new THREE.SphereGeometry(0.055, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), COL.oilskin, B.at(x, sole + 0.02, z + 0.06, 0, 0, 0, 0.9, 1.1, 1.6)); B.box(0.1, 0.02, 0.2, COL.iron, x, sole + 0.012, z + 0.045); }
    B.tag('cabin-things');   // two cushions on the settee, a mug on the table
    for (const [z, col, r] of [[za + 0.62, '#c9493a', 0.25], [za + 0.95, '#f2ead8', -0.2]]) { B.geo(squareCushion(0.12, 0.29, 0.3), col, B.at(-(xh(z, yseat) - 0.235), yseat + 0.13, z, 0, r, -0.3), CLOTH); }
    if (bunk) {   // the reading lamp at the head of the bunk, and a few things on the shelf over it
      shelfThings(1, za + 0.55, za + 1.05, ysh + 0.06, 23);
      B.tag('cabin-readinglamp');
      const x = xs + 0.16, y = WY - WH - 0.12, z = zf - 0.02;
      B.box(0.05, 0.05, 0.016, COL.brass, x, y, z, 0, 0, 0, METAL); B.rod(V(x, y, z), V(x, y + 0.03, z - 0.09), 0.007, 0.007, COL.brass, 5, true);
      B.geo(new THREE.CylinderGeometry(0.022, 0.048, 0.055, 12, 1, true), COL.brass, B.at(x, y + 0.01, z - 0.09), METAL); B.geo(new THREE.SphereGeometry(0.018, 6, 4), COL.glowLamp, B.at(x, y - 0.006, z - 0.09), GLOW);
      lamps.push({ local: V(x, y - 0.05, z - 0.14), col: new THREE.Color('#ffc274'), power: 0.09, flicker: 0.4 });
    }
  };
  // the chart pinned to the forward bulkhead (or, where the cabin runs on under the foredeck, to the step down from the
  // roof, at eye height), the clock and the barometer either side
  const chartBoard = () => { B.tag('cabin-chart');
    const cw = CA ? CA.w : S.board || S.chartW || 0.5, chh = cw * 0.72, cy = chartY(chh), cz = chartZ - 0.006;   // (S.board: a low cabin with a doghouse over its after end has it on the doghouse's forward end)
    const faces = [[new THREE.PlaneGeometry(cw, chh), 0, 0, 0, 0, 0, 512, 368]];   // the chart and the two dials: one picture, one draw
    for (const [x, y] of [[-cw / 2 + 0.02, cy + chh / 2 - 0.02], [cw / 2 - 0.02, cy + chh / 2 - 0.02], [-cw / 2 + 0.02, cy - chh / 2 + 0.02], [cw / 2 - 0.02, cy - chh / 2 + 0.02]]) B.geo(new THREE.SphereGeometry(0.008, 5, 3), COL.brass, B.at(chartX + x, y, chartZ - 0.008), METAL);
    const one = S.dials ? null : CA ? CA.dials : S.board ? null : bunk ? 0.43 : null;   // (with the stove in, its flue comes up on the starboard side: the two dials hang one over the other to port)
    for (const [xs0, key, up2] of [[-0.43, 'clock', 0.1], [0.43, 'baro', -0.1]]) {
      const at = S.dials && S.dials[key === 'clock' ? 0 : 1], x = at ? at[0] : one ?? (S.board ? Math.sign(xs0) * (cw / 2 + 0.11) : xs0), dy = at ? at[1] : S.board ? 0 : one == null ? 0.12 : up2, gl = key === 'clock' ? 0 : 136;
      if (Math.abs(x) + 0.08 > (CA ? xh(chartZ, cy) : xWall(cy + dy, chartZ))) continue;
      faces.push([new THREE.CircleGeometry(0.065, 24), x - chartX, dy, -0.006, gl, 376, 128, 128]);
      const zh = chartZ - 0.015; clock ||= { dir: -1 };
      if (key === 'clock') { clock.hour = hand(0.04, 0.008, '#2a2420', x, zh, cy + dy); clock.min = hand(0.056, 0.005, '#2a2420', x, zh - 0.002, cy + dy); } else clock.glass = hand(0.056, 0.005, '#7a1f17', x, zh, cy + dy);
      B.geo(new THREE.TorusGeometry(0.072, 0.012, 5, 22), COL.brass, B.at(x, cy + dy, chartZ - 0.012), METAL);
      B.geo(new THREE.CylinderGeometry(0.075, 0.075, 0.02, 24, 1, true), COL.brass, B.at(x, cy + dy, chartZ - 0.006, Math.PI / 2, 0, 0), METAL);
      Bg.geo(new THREE.CircleGeometry(0.065, 20), '#ffffff', Bg.at(x, cy + dy, chartZ - 0.02, 0, Math.PI, 0));
    }
    if (!S.sit && !S.noLedge) {   // a ledge under the chart with its fiddle: the rule, the dividers and a pencil lie in it, a rolled chart beside them; a brass lamp on a bent arm over it
      const w = cw + 0.06, y = cy - chh / 2 - 0.045, z = chartZ - 0.045, zf2 = chartZ - 0.012;
      B.geo(rbox(w, 0.014, 0.085, 0.004), COL.wood, B.at(chartX, y, z), WOODX); B.geo(rbox(w, 0.026, 0.01, 0.003), COL.wood, B.at(chartX, y + 0.012, z - 0.042), WOODX); for (const k of [-1, 1]) { B.geo(rbox(0.01, 0.026, 0.085, 0.003), COL.wood, B.at(chartX + k * w / 2, y + 0.012, z), WOODZ); B.box(0.016, 0.05, 0.05, COL.woodDark, chartX + k * (w / 2 - 0.05), y - 0.03, z + 0.015); }
      const yt = y + 0.0085; B.box(0.2, 0.005, 0.022, '#4a2f1c', chartX - 0.1, yt + 0.002, z + 0.014); B.box(0.2, 0.005, 0.022, '#4a2f1c', chartX - 0.094, yt + 0.002, z - 0.014); for (const k of [-0.07, 0.07]) B.box(0.008, 0.002, 0.05, COL.brass, chartX - 0.097 + k, yt + 0.006, z, 0, 0.3, 0, METAL);   // the parallel rule
      for (const k of [-1, 1]) B.rod(V(chartX + 0.05, yt + 0.004, z + 0.002), V(chartX + 0.16, yt + 0.003, z + k * 0.018), 0.0035, 0.0012, COL.brass, 5, true); B.geo(new THREE.SphereGeometry(0.006, 6, 4), COL.brass, B.at(chartX + 0.05, yt + 0.004, z + 0.002), METAL);   // the dividers
      B.rod(V(chartX + 0.1, yt + 0.004, z + 0.026), V(chartX + 0.2, yt + 0.004, z + 0.03), 0.0035, 0.0035, '#c9493a', 6, true);
      const lx = chartX - cw / 2 - (one == null && !S.dials ? 0.02 : -0.01) , ly = cy + chh / 2 + 0.035; if (ly < yc - 0.07) { B.geo(new THREE.CylinderGeometry(0.018, 0.018, 0.01, 10), COL.brass, B.at(lx, ly, zf2, Math.PI / 2, 0, 0), METAL); B.rod(V(lx, ly, zf2), V(lx + 0.05, ly + 0.025, zf2 - 0.08), 0.005, 0.005, COL.brass, 6, true); B.rod(V(lx + 0.05, ly + 0.025, zf2 - 0.08), V(lx + 0.13, ly, zf2 - 0.1), 0.005, 0.005, COL.brass, 6, true); B.geo(loft([[0.02, 0.01, 0.01], [0.012, 0.022, 0.022], [-0.02, 0.036, 0.036]], 12), COL.brass, B.at(lx + 0.13, ly - 0.01, zf2 - 0.1), METAL); B.geo(new THREE.SphereGeometry(0.014, 7, 5), COL.glowLamp, B.at(lx + 0.13, ly - 0.018, zf2 - 0.1), GLOW); }
    }
    if (clock && !(clock.hour && clock.glass)) clock = null;
    const pm = new THREE.Mesh(faceSheet(faces), picture('chart-dials', 1024, 1024, (g) => {
      g.scale(2, 2); drawChart(g, 512, 368); g.translate(0, 376); drawDial('clock')(g, 128, 128); g.translate(136, 0); drawDial('glass')(g, 128, 128);
    })); pm.name = 'cabin-chart'; pm.position.set(chartX, cy, cz); group.add(pm);
  };
  if (S.sit) {
    // ── a sitting cabin (the sloop's cuddy): a berth each side running forward into the bow. With a galley (S.galley) the
    //    starboard berth stops short of it and the galley, at sitting height, takes the forward end of that side. ──
    const zg = S.galley ? zf - S.galley : zf;
    for (const sx of [1, -1]) { const z1 = sx < 0 ? zg - (S.galley ? 0.009 : 0.03) : zf; if (bunk && sx > 0) bunkAt(sx, za + 0.42, z1); else settee(sx, za + 0.42, z1); }
    shelfThings(-1, za + 0.5, zg - 0.12, ysh, 11);
    if (S.roam) locker(-1, xs - 0.022, sole + 0.06, yseat - 0.1, za + 0.56, zg - 0.12, 2);   // (a cabin you move about in: the hold's locker under the starboard settee)
    if (S.roam && S.house) {   // (the catamaran's saloon is lived in: the chart spread on the table)
      const pg = new THREE.PlaneGeometry(0.4, 0.29); pg.rotateX(-Math.PI / 2); pg.rotateY(Math.PI); pg.setAttribute('aDeck', new THREE.BufferAttribute(new Float32Array(4), 1));
      const pm = new THREE.Mesh(pg, picture('chart', 512, 368, drawChart)); pm.position.set(0.2, sole + 0.637, zf - 0.76); pm.name = 'cabin-chart'; group.add(pm);
      B.tag('cabin-chart'); for (const [x, z] of [[0.03, -0.12], [0.37, -0.12], [0.37, 0.12]]) B.geo(new THREE.CylinderGeometry(0.018, 0.022, 0.018, 10), COL.brass, B.at(0.2 + (x - 0.2) * 0.98, sole + 0.647, zf - 0.76 + z), METAL);   // brass weights on its corners
      roamFit();
    }
    shelfThings(1, za + 0.5, zf - 0.1, bunk ? ysh + 0.06 : ysh, 29);
    if (CA || S.board) chartBoard();   // (the chart and the dials on her forward bulkhead)
    if (S.roam && !S.house) {   // a rug between the berths; a grab rail each side under the deckhead
      B.tag('cabin-rug'); B.box(2 * xs - 0.08, 0.006, zf - za - 0.75, COL.rug, 0, sole + 0.003, (za + zf) / 2 + 0.14, 0, 0, 0, RUG);
    }
    if (S.galley) {
      galley = galleyUnit({ ...galleyCtx(), counter: S.counter }, zg, zf);
      // the galley's after end: a panel from the counter's front out to the hull, down to the sole
      B.tag('cabin-galley');
      { const yt = sole + S.counter, s2 = new THREE.Shape(), n = 6; s2.moveTo(xs, sole + 0.002);
        for (let k = 0; k <= n; k++) { const y = lerp(sole + 0.002, yt, k / n); s2.lineTo(xh(zg, y) - 0.004, y); }
        s2.lineTo(xs, yt); s2.closePath(); shapePiece(B, s2, (u, v) => [-u, v, zg - 0.006], V(0, 0, -1), COL.wood, PANEL); }
      if (bunk) {   // the stove's flue: from the back of the stove up through the deckhead to the pipe on the roof (ship.js)
        B.tag('cabin-stove');
        const zc = (galley.stove.z0 + galley.stove.z1) / 2, yt = sole + S.counter, fx = -h.w * 0.4, fz = h.flueZ ?? h.z1 - 0.4;
        B.box(0.1, 0.1, 0.1, COL.iron, -(xs + 0.42), yt + 0.06, zc, 0, 0, 0, METAL);   // the flue's collar on the stove's back
        stovePipe(V(-(xs + 0.42), yt + 0.1, zc), fx, fz, 0.025);
      }
    }
  } else {
    // ── a standing cabin: port settee or bunk; the starboard side is the galley, then (when fitted) the livewell tank and
    //    the ice room, then the saloon's settee and lockers (galley.js cabinLayout) ──
    const zs0 = za + 0.5, zEnd = bunk ? zStove0 : zf, ctx = galleyCtx();
    const zb = bunk && zf - zs0 > 3.2 ? zf - 2.3 : zs0;   // (a saloon longer than a bunk: a settee abaft it)
    if (bunk) bunkAt(1, zb, zf); else settee(1, zs0, zf);
    if (bunk && zb > zs0) { settee(1, zs0, zb - 0.03); shelfThings(1, zs0 + 0.1, zb - 0.1, ysh, 11); }
    // lockers outboard above the port settee's shelf (the bunk has a shelf of its own)
    if (!bunk) {
      const zl0 = zs0 + 0.05, zl1 = zf - 0.05, ys = ysh, yt = yd((zl0 + zl1) / 2) - 0.005;
      const xl = xh((zl0 + zl1) / 2, yt) - 0.2, zm0 = lerp(zl0, zl1, 0.36), zm1 = lerp(zl0, zl1, 0.68);
      locker(1, xl, ys + 0.004, yt, zl0, zm0, 1); locker(1, xl, ys + 0.004, yt, zm1, zl1, 1);
      shelfThings(1, zm0 + 0.03, zm1 - 0.02, ys, 5);
      bookZ1 = (zm0 + zm1) / 2;
    }
    // the starboard side, run by run
    const layout = cabinLayout(tier, up, za, zEnd);
    for (const seg of layout) {
      const len = seg.z1 - seg.z0;
      if (seg.kind === 'galley') galley = galleyUnit(ctx, seg.z0, seg.z1);
      else if (seg.kind === 'tank') tank = tankUnit(ctx, seg.z0, seg.z1, tier);
      else if (seg.kind === 'ice') ice = iceUnit(ctx, seg.z0, seg.z1, tier);
      else if (len >= 0.45) {   // the saloon's settee, with lockers above it (and the bookshelf where there is room)
        settee(-1, seg.z0, seg.z1);
        const zl0 = seg.z0 + 0.05, zl1 = seg.z1 - 0.05, ys = ysh, yt = yd((zl0 + zl1) / 2) - 0.005, xl = xh((zl0 + zl1) / 2, yt) - 0.2;
        if (len >= 0.75) {
          const zm0 = lerp(zl0, zl1, 0.36), zm1 = lerp(zl0, zl1, 0.68);
          locker(-1, xl, ys + 0.004, yt, zl0, zm0, 1); locker(-1, xl, ys + 0.004, yt, zm1, zl1, 1);
          shelfThings(-1, zm0 + 0.03, zm1 - 0.02, ys, 17);
          bookZ = (zm0 + zm1) / 2;
        } else locker(-1, xl, ys + 0.004, yt, zl0, zl1, 1);
      } else {   // too short for a settee: a low cabinet with a top, like the counter
        const yt = sole + 0.78;
        locker(-1, xs, sole + 0.002, yt, seg.z0, seg.z1, 1);
        B.tag('cabin-counter');
        B.box(0.022, 0.05, len, COL.woodDark, -(xs - 0.01), sole + 0.025, (seg.z0 + seg.z1) / 2, 0, 0, 0, PANEL);
        run(seg.z0, seg.z1, (a, b) => { const n = V(0, 1, 0); B.quad(V(-xs + 0.02, yt, a), V(-xs + 0.02, yt, b), V(-xh(b, yt), yt, b), V(-xh(a, yt), yt, a), COL.teak, n, n, n, n, PANEL); });
      }
    }
    if (bunk) shelfThings(1, zb + 0.1, zf - 0.08, ysh + 0.06, 23);
    // aft corner beside the ladder, port: a hanging locker (oilskins on a hook)
    const zl0 = za + 0.005, zl1 = zs0 - 0.005;
    {
      const sx = 1, yt = yd(zl0) - 0.005;
      locker(sx, xs, sole + 0.002, yt, zl0, zl1, 1);
      B.tag('cabin-oilskin');   // her skipper's coat on a hook on the locker's face (PAL.coat: an oilskin and its sou'wester, a pea jacket, a captain's coat with brass buttons, the trader's indigo and a straw hat): it swings as she rolls, never into the locker
      const jz = Math.max((zl0 + zl1) / 2, za + 0.27), jy = Math.min(sole + 1.46, yt + 0.02);
      hang(xs - 0.03, jy, jz, { lx: [-0.16, 0.04], lz: [-0.7, 0.02], len: 0.6 }, () => { const [cc, hat] = PAL.coat || [COL.oilskin, 'oil']; oilskinCoat(B, xs + 0.012, jy, jz, -Math.PI / 2, cc, { hat: hat === 'oil', dark: hat === 'brass' ? COL.brass : undefined, hatSide: 0, s: 0.84 }); if (hat === 'straw') B.geo(loft([[-0.03, 0.17, 0.17], [-0.02, 0.165, 0.165], [0.03, 0.09, 0.09], [0.085, 0.012, 0.012], [0.09, 0.001, 0.001]], 16), '#d2b06a', B.at(xs - 0.012, jy + 0.02, jz, 0, 0, Math.PI / 2 - 0.25), CLOTH); });
    }
    // a rug down the middle
    B.tag('cabin-rug');
    if (!S.carpet) { const z0 = zs0 + 0.12, z1 = (S.walkZ1 ?? zf) + 0.02; B.box(0.62, 0.008, z1 - z0, COL.rug, 0, sole + 0.004, (z0 + z1) / 2, 0, 0, 0, RUG); }
    // grab rails along the ceiling
    B.tag('cabin-grabrails');
    for (const sx of [1, -1]) {
      const x = 0.42, z0 = hz1 + 0.12, z1 = zr - 0.12;
      B.rod(V(sx * x, yc - 0.075, z0), V(sx * x, yc - 0.075, z1), 0.018, 0.018, COL.wood, 6, true);
      for (const z of [z0 + 0.05, (z0 + z1) / 2, z1 - 0.05]) B.box(0.03, 0.07, 0.04, COL.wood, sx * x, yc - 0.04, z, 0, 0, 0, PANEL);
    }
    // the stove (bunk part): an iron box stove on a tiled hearth to starboard, forward; its flue up to the deck pipe
    if (bunk) {
      B.tag('cabin-stove');
      const zc = (zStove0 + zf) / 2, x0 = xs, x1 = xh(zc, yseat) - 0.02, ybase = yseat - 0.02;
      // the hearth locker under it
      B.box(0.02, ybase - sole, zf - zStove0, COL.wood, -(x0 - 0.01), (sole + ybase) / 2, zc, 0, 0, 0, PANEL);
      run(zStove0, zf, (a, b) => { const n = V(0, 1, 0); B.quad(V(-x0, ybase, a), V(-x0, ybase, b), V(-xh(b, ybase), ybase, b), V(-xh(a, ybase), ybase, a), '#b9533e', n, n, n, n, PAINT); });
      B.box(0.02, 0.05, zf - zStove0, COL.brass, -(x0 - 0.01), ybase + 0.025, zc, 0, 0, 0, METAL);
      const sx0 = -0.42 - 0.12, sw = 0.24, sh = 0.3, sd = 0.24, sy = ybase + 0.045 + sh / 2, fx = sx0 + sw / 2, I = COL.iron;
      B.geo(rbox(sw, sh, sd, 0.022), I, B.at(sx0, sy, zc), METAL); B.geo(rbox(sw + 0.035, 0.022, sd + 0.035, 0.007), I, B.at(sx0, sy + sh / 2 + 0.008, zc), METAL); B.geo(rbox(sw + 0.02, 0.02, sd + 0.02, 0.006), I, B.at(sx0, sy - sh / 2 + 0.012, zc), METAL);
      for (const a of [-1, 1]) for (const c2 of [-1, 1]) B.geo(loft([[-0.05, 0.02, 0.02], [-0.03, 0.013, 0.013], [0, 0.022, 0.022]], 7), I, B.at(sx0 + a * (sw / 2 - 0.03), sy - sh / 2 + 0.004, zc + c2 * (sd / 2 - 0.03)), METAL);
      B.box(0.004, 0.12, 0.13, COL.glowStove, fx + 0.003, sy + 0.005, zc, 0, 0, 0, GLOW);   // the fire behind its door: a brass frame, iron bars, a coiled knob; the ash drawer under it
      for (const d of [-1, 1]) { B.geo(rbox(0.014, 0.155, 0.018, 0.004), COL.brass, B.at(fx + 0.006, sy + 0.005, zc + d * 0.073), METAL); B.geo(rbox(0.014, 0.018, 0.16, 0.004), COL.brass, B.at(fx + 0.006, sy + 0.005 + d * 0.069, zc), METAL); }
      for (const d of [-0.036, 0, 0.036]) B.rod(V(fx + 0.007, sy - 0.06, zc + d), V(fx + 0.007, sy + 0.07, zc + d), 0.0045, 0.0045, I, 5); B.geo(new THREE.SphereGeometry(0.012, 8, 6), COL.brass, B.at(fx + 0.026, sy + 0.01, zc - 0.088), METAL);
      B.geo(rbox(0.012, 0.04, 0.15, 0.004), I, B.at(fx + 0.003, sy - 0.112, zc), METAL); B.geo(new THREE.SphereGeometry(0.009, 7, 5), COL.brass, B.at(fx + 0.014, sy - 0.112, zc), METAL);
      { const y = sy + sh / 2 - 0.005, x = fx + 0.045; B.rod(V(x, y, zc - sd / 2 + 0.01), V(x, y, zc + sd / 2 - 0.01), 0.006, 0.006, COL.brass, 7, true); for (const d of [-1, 1]) B.rod(V(fx, y, zc + d * (sd / 2 - 0.03)), V(x, y, zc + d * (sd / 2 - 0.03)), 0.004, 0.004, COL.brass, 5); }   // the rail across the front
      // tiles on the hearth, and up the side behind it
      for (let a = 0; a < 3; a++) for (let b2 = 0; b2 < 3; b2++) if ((a + b2) % 2) B.box(0.13, 0.004, 0.13, '#8f3f30', -(x0 + 0.09 + a * 0.14), ybase + 0.002, zc + (b2 - 1) * 0.14);
      // flue: up from the top, a dog-leg to where the deck's pipe stands, up through the deckhead
      stovePipe(V(sx0 - 0.04, sy + sh / 2 + 0.02, zc + 0.03), -h.w * 0.4, h.flueZ ?? h.z1 - 0.4, 0.03);   // (ship.js puts the pipe on the roof at the same place)
      // a copper kettle on top
      { const kx = sx0 + 0.05, ky = sy + sh / 2 + 0.02, kz = zc - 0.05, cu = '#c8693c'; B.geo(loft([[0, 0.05, 0.05], [0.008, 0.062, 0.062], [0.042, 0.061, 0.061], [0.074, 0.042, 0.042], [0.082, 0.028, 0.028], [0.09, 0.016, 0.016], [0.092, 0.001, 0.001]], 14), cu, B.at(kx, ky, kz), METAL); B.geo(new THREE.SphereGeometry(0.008, 6, 4), COL.woodDark, B.at(kx, ky + 0.098, kz)); B.rod(V(kx + 0.03, ky + 0.035, kz - 0.045), V(kx + 0.05, ky + 0.075, kz - 0.075), 0.012, 0.007, cu, 6, true); B.geo(new THREE.TorusGeometry(0.045, 0.004, 5, 10, Math.PI), I, B.at(kx, ky + 0.066, kz, 0, Math.PI * 0.68, 0), METAL); }
      lamps.push({ local: V(sx0 + sw / 2 + 0.12, sy - 0.03, zc), col: new THREE.Color('#ff6a26'), power: 0.07, flicker: 3.5, stove: true });
    }
    // the reading lamp over the bunk's head
    if (bunk) {
      B.tag('cabin-readinglamp');
      const lx = xs + 0.3, ly = ysh + 0.42, lz = zf - 0.07;
      B.box(0.06, 0.06, 0.02, COL.brass, lx, ly, zf - 0.01, 0, 0, 0, METAL);
      B.rod(V(lx, ly, zf - 0.02), V(lx - 0.03, ly - 0.04, lz - 0.05), 0.01, 0.01, COL.brass, 4, true);
      B.geo(new THREE.CylinderGeometry(0.03, 0.06, 0.07, 12, 1, true), COL.brass, B.at(lx - 0.03, ly - 0.07, lz - 0.05), METAL);
      B.geo(new THREE.SphereGeometry(0.022, 6, 4), COL.glowLamp, B.at(lx - 0.03, ly - 0.09, lz - 0.05), GLOW);
      lamps.push({ local: V(lx - 0.03, ly - 0.14, lz - 0.08), col: new THREE.Color('#ffc274'), power: 0.08, flicker: 0.4 });
    }
    chartBoard();
  }
  // The hanging lamp: gimballed from the deckhead (it hangs plumb while the boat rolls about it). Its own group.
  // Standing cabins: over the starboard settee, out of the way of your head as you walk the sole.
  const lampZ = S.lampAt ? S.lampAt[1] : S.roam && S.house ? zf - 0.76 : S.sit ? zf - 0.3 : (za + 0.5 + (bunk ? zStove0 : zf)) / 2, lampX = S.lampAt ? S.lampAt[0] : S.roam && S.house ? 0.2 : S.sit ? 0 : -(xs + 0.08);   // (the cuddy's: forward, clear of your eyes on the berth)
  const lampG = new THREE.Group(); lampG.name = 'cabin-lamp';
  lampG.position.set(lampX, (lampZ > zr && !S.house ? yd(lampZ) : yc) - 0.01, lampZ); if (S.roam && S.house) lampG.scale.setScalar(0.75); group.add(lampG);
  {
    const L = makeBatch(), drop = S.sit ? 0.18 : 0.3;
    L.tag('cabin-lamp');
    const y = -drop;   // (the flame at y + 0.02) a hook and chain, an opal shade that glows, the glass, a brass font in its ring
    L.rod(V(0, 0, 0), V(0, y + 0.115, 0), 0.004, 0.004, COL.brass, 4); L.geo(new THREE.CylinderGeometry(0.03, 0.034, 0.012, 12), COL.brass, L.at(0, -0.004, 0), METAL);
    L.geo(loft([[0.12, 0.012, 0.012], [0.112, 0.03, 0.03], [0.095, 0.045, 0.045], [0.055, 0.092, 0.092], [0.05, 0.094, 0.094]], 18), '#f3e6c6', L.at(0, y, 0), PAPER);
    L.geo(new THREE.TorusGeometry(0.094, 0.0035, 4, 20), COL.brass, L.at(0, y + 0.05, 0, Math.PI / 2, 0, 0), METAL);
    for (let k = 0; k < 3; k++) { const a = k / 3 * Math.PI * 2, x = Math.sin(a), z = Math.cos(a); L.rod(V(x * 0.093, y + 0.05, z * 0.093), V(x * 0.05, y - 0.05, z * 0.05), 0.003, 0.003, COL.brass, 4); }
    L.geo(loft([[-0.12, 0.004, 0.004], [-0.112, 0.012, 0.012], [-0.1, 0.03, 0.03], [-0.075, 0.049, 0.049], [-0.05, 0.05, 0.05], [-0.036, 0.034, 0.034], [-0.03, 0.02, 0.02], [-0.012, 0.02, 0.02], [-0.01, 0.001, 0.001]], 16), COL.brass, L.at(0, y, 0), METAL);
    L.geo(new THREE.SphereGeometry(0.013, 8, 6), COL.glowLamp, L.at(0, y + 0.012, 0, 0, 0, 0, 1, 1.9, 1), GLOW);   // the flame
    const lm = L.mesh(M.body); lm.castShadow = lm.receiveShadow = false; lampG.add(lm);
    const LG = makeBatch(); LG.geo(loft([[-0.012, 0.02, 0.02], [0.01, 0.03, 0.03], [0.035, 0.022, 0.022], [0.09, 0.018, 0.018]], 12), '#ffffff', LG.at(0, -drop, 0));
    const lgm = LG.mesh(M.glass); lgm.castShadow = lgm.receiveShadow = false; lgm.renderOrder = 2; lampG.add(lgm);
    lamps.push({ obj: lampG, local: V(0, -drop + 0.02, 0), col: new THREE.Color('#ffc47a'), power: S.lamp ?? (S.house ? 0.4 : S.sit ? 0.42 : 0.36), flicker: 0.6, hanging: true });
  }
  // ── the second compartment's daylight: its deck hatch (a frosted light in the deckhead with its coaming) or deck prisms ──
  const opens = [];   // { cx, hx (negative: no sun patch), z0, z1, y, rz0, rz1, w, drop }
  const yo = well ? top - yc : 0;   // (under a deckhead the openings are up at the roof)
  opens.push({ cx: 0, hx: xo, z0: h.z0, z1: hz1, y: yc + yo + 0.2, rz0: za - 1, rz1: zf + 0.004, w: 0.75, drop: yc + yo + 0.2 - sole });
  if (sky) opens.push({ cx: 0, hx: skr, z0: skz - skr, z1: skz + skr, y: yc + yo + 0.14, rz0: za - 1, rz1: zf + 0.004, w: 0.5, drop: yc + yo + 0.14 - sole });
  const prismAt = (z, y) => { for (const x of [-0.22, 0.22]) {   // a deck prism: a glass lens let into the deck, its bronze rim
    B.geo(new THREE.CylinderGeometry(0.05, 0.035, 0.04, 6), '#dfeef0', B.at(x, y - 0.01, z), PRISM);
    B.geo(new THREE.TorusGeometry(0.055, 0.008, 4, 6), COL.brass, B.at(x, y - 0.004, z, Math.PI / 2, 0, 0), METAL);
  } };
  if (S.prisms) { B.tag('cabin-prisms'); for (const z of S.prisms) prismAt(z, yd(z) - 0.004); opens.push({ cx: 0, hx: -0.25, z0: S.prisms[0] - 0.05, z1: S.prisms[S.prisms.length - 1] + 0.05, y: yd(S.prisms[0]), rz0: za - 1, rz1: zf + 0.004, w: 0.42, drop: 1 }); }
  if (F) {
    B.tag('cabin-forehatch');
    const lights = [];
    if (F.hatch) { const z0 = Math.max(F.hatch[0], zf + 0.12), z1 = Math.min(F.hatch[1], zx - 0.04); if (z1 > z0 + 0.15) lights.push({ z0, z1, hw: Math.min(F.hw ?? 0.3, xh((z0 + z1) / 2, yd(z1)) - 0.25), sun: true }); }
    if (F.prisms) for (const z of F.prisms) lights.push({ z0: z - 0.05, z1: z + 0.05, hw: 0.05, prism: true });
    for (const L of lights) {
      const zc = (L.z0 + L.z1) / 2, y = Math.min(yd(L.z0), yd(L.z1)) - 0.004;
      if (L.prism) prismAt(zc, y);
      else {
        B.quad(V(-L.hw, y, L.z0), V(-L.hw, y, L.z1), V(L.hw, y, L.z1), V(L.hw, y, L.z0), '#e3eef0', V(0, -1, 0), V(0, -1, 0), V(0, -1, 0), V(0, -1, 0), SKY);
        for (const sx of [1, -1]) {   // the coaming round it, under the deck, and the hatch's bars
          B.box(0.045, 0.09, L.z1 - L.z0 + 0.09, PAL.beam, sx * (L.hw + 0.022), y - 0.04, zc, 0, 0, 0, PANEL);
          B.box(2 * L.hw + 0.09, 0.09, 0.045, PAL.beam, 0, y - 0.04, zc + sx * ((L.z1 - L.z0) / 2 + 0.022), 0, 0, 0, PANEL);
        }
        for (let z = L.z0 + 0.3; z < L.z1 - 0.15; z += 0.3) B.box(2 * L.hw, 0.03, 0.03, PAL.beam, 0, y - 0.02, z, 0, 0, 0, PANEL);
      }
    }
    const hs = lights.filter((L) => L.sun), ps = lights.filter((L) => L.prism);
    if (hs.length) opens.push({ cx: 0, hx: hs[0].hw, z0: hs[0].z0, z1: hs[0].z1, y: yd(hs[0].z0), rz0: zf + 0.004, rz1: zx + 1, w: 0.7, drop: yd(hs[0].z0) - sole2 });
    if (ps.length) opens.push({ cx: 0, hx: -0.25, z0: ps[0].z0, z1: ps[ps.length - 1].z1, y: yd(ps[0].z0), rz0: zf + 0.004, rz1: zx + 1, w: 0.3, drop: 1 });
  }
  // ── the furniture of cabinfit.js and the like, built into this cabin's own batch (a build hook marked pre: true) ──
  const ctxOf = () => ({ tier, S, group, lamps, LAMPS, xh, yd, xWall, deckAt, yc, za, zf, zr, zx, sole, sole2, soleAt, door, partDoor, masts: mastsBelow, opens, F, PAL, bunk,
    walkX: Math.max(0.02, S.xs - (S.sit && !S.house ? BODY_LOW : BODY) - 0.02), makeBatch, material: cabinMaterial, mats: M, codes: { PAINT, SOLE, PANEL, CLOTH, BATTEN, PBOARD, QUILT, RUG, METAL, GLOW, SKY, PAPER }, COL,
    ports: portsIn, py, PR, chartZ, chartY, up, galley, run, locker, shapePiece, lampZ, lampX, hang, hullN, beamAtZ, BM });
  const hookSpots = [], hookBlocks = [...eyeBlocks];   // (blocks: furniture standing in a walk forward, S.walkFwd)
  for (const f of CABIN_HOOKS.build) if (f.pre) { const r = f({ ...ctxOf(), B, Bg }); if (r && r.spots) hookSpots.push(...r.spots); if (r && r.blocks) hookBlocks.push(...r.blocks); }
  const body = B.mesh(M.body); body.name = 'cabin-body'; body.castShadow = body.receiveShadow = false; group.add(body);
  const glass = Bg.mesh(M.glass); glass.name = 'cabin-glass'; glass.castShadow = glass.receiveShadow = false; glass.renderOrder = 2; group.add(glass);
  group.traverse((o) => { o.frustumCulled = false; });
  const aftX = (y) => (y > yd(za) ? xWall(y, za) : xh(za, y));   // the inside half width of the after bulkhead at height y
  for (const f of CABIN_HOOKS.build) if (!f.pre) { const r = f({ ...ctxOf(), body, aftX }); if (r && r.spots) hookSpots.push(...r.spots); if (r && r.blocks) hookBlocks.push(...r.blocks); }
  if (S.aft) for (const l of lamps) if (l.local.z < za + 0.6 && !l.obj) l.power *= S.aft;   // (the galley's lamp is the only one near the after bulkhead: turned up where the hanging lamp is too far forward to light that end)
  // the shafts of daylight down through the openings (one draw call)
  const sg = shaftGeometry(opens);
  if (sg) { const sm = new THREE.Mesh(sg, shaftMaterial()); sm.name = 'cabin-shafts'; sm.renderOrder = 3; sm.frustumCulled = false; sm.castShadow = sm.receiveShadow = false; group.add(sm); }

  // ── the plan: where you walk, where the camera may go, what E does, what ship.js cuts open ──
  const zFoot = za + 0.5 + S.ladder + 0.2;   // standing at the foot of the ladder
  const bunk0 = !S.sit && zf - za - 0.5 > 3.2 ? zf - 2.3 : za + 0.5, midBunk = (bunk0 + zf) / 2;   // (bunk0: where the bunk starts, abaft it a settee: above)
  // the deck under the house (the boat is drawn as a shell with her deck across it): open inside the house walls
  let dLo = 9, dHi = -9; for (let z = za; z <= zr; z += 0.1) { dLo = Math.min(dLo, deckAt(z)); dHi = Math.max(dHi, deckAt(z)); }
  const deckCut = [wb - 0.035, dLo - 0.15, dHi + 0.035, za - 0.02, zr + 0.01];
  const plan = {
    bunk0, tier, sit: !!S.sit, roam: S.roam || (S.sit ? 0 : EYE), sole, body: S.sit && !S.house ? BODY_LOW : BODY,   // (roam: eye height, m: a cabin you move about in, using what you look at; 0: you sit still)
    za, zf, zr, yc, top, well, bunk, sky, yStep: yd(zr),   // (well: a deckhead under the roof; yStep: the deck's underside at the step forward of it)
    walk: { x: Math.max(0.02, xs - (S.sit && !S.house ? BODY_LOW : BODY) - 0.02), z0: S.sit && S.roam && !S.house ? zFoot - 0.1 : zFoot, z1: S.sit ? (S.roam && !S.house ? zf - 0.46 : zFoot) : (S.walkZ1 ?? zf - 0.25) },
    blocks: [],
    camBox: { x: S.sit ? 0.35 : Math.max(0.3, xWall(yc - 0.1, (za + zr) / 2) - 0.1), y0: sole + (S.sit ? 0.6 : 0.95), y1: yc - 0.07, z0: za + 0.08, z1: (S.sit ? zf : zr) - 0.08 },
    ladder: { top: V(0, deckAt(za - 0.05) + 0.02, za - 0.12), foot: V(0, sole, zFoot) },
    deckSpot: { x: S.deckX ?? 0, z: h.z0 - 0.42 },       // where you come out on deck (boat space)
    hatchZone: { x: 0.42, z0: h.z0 - 0.85, z1: h.z0 },  // stand here on deck: E goes below
    seat: S.sit ? { x: -(xs + 0.2), z: S.seatZ ?? (za + zf) / 2 + 0.05, y: S.seat + 0.07 } : null,
    room: S.room || 'cuddy',
    spots: [],
    lamps, clock, hangs,
    shade: { room: [za, zf, zx, xs], door: door ? [door.x0, door.x1, door.y0, door.y1] : [0, 0, 0, 0], deck: S.house ? [9, 0, 0, 9] : [yd(za), (yd(zx) - yd(za)) / (zx - za), wb - 0.015, zr + 0.03] },   // (cabinkit.js CABIN_SHADE: the corners, the doorway a lamp shines through, the deckhead)
    light: { fill: S.fill ?? 1, win: wins ? { x: xWall(WY, (za + zr) / 2), y: WY, h: WH, zs: wins } : null, hatch: V(0, yc + yo + 0.25, (h.z0 + hz1) / 2), sky: sky ? V(0, yc + yo + 0.1, skz) : null, opens: opens.slice(0, OPENS) },
    rooms: [{ name: S.room || (S.sit ? 'cuddy' : 'cabin'), z0: za, z1: zf }].concat(F ? (F.part ? [{ name: F.name, z0: zf, z1: F.part.z, seen: true }, { name: F.part.name, z0: F.part.z, z1: zx, seen: true }] : [{ name: F.name, z0: zf, z1: zx, seen: true }]) : []),
    door, zx,
    deckhead: S.house ? null : (() => { const a = yd(za), k = (yd(zx) - a) / (zx - za); let lo = 0; for (let i = 1; i < 16; i++) { const z = za + (zx - za) * i / 16; lo = Math.min(lo, yd(z) - a - k * (z - za)); } return [za, zx + 0.1, a + lo + 0.01, k]; })(),   // (setCuts: the ship's own fittings are not drawn below it)
    deep: !!S.deep,   // (setCuts: her own planking is not drawn through it)
    cuts: {
      ports: wins ? wins.map(([a, b]) => [xWall(WY + WH, a) - 0.02, WY, (a + b) / 2, -(b - a) / 2 - 0.004]).concat(fore ? [[-fore.x, fore.y, fore.z, -fore.w - 0.004]] : []) : portsIn.map((z) => [xWall(py, z) - 0.02, py, z, PR + 0.006]),
      boxes: [[xo + 0.02, deckAt(h.z0) + 0.015, top + 0.4, h.z0 - 0.08, hz1 - 0.01], deckCut, [wb - 0.012, sole - 0.05, yc + 0.02, za - 0.005, zr + 0.004, 'inside']].concat(sky ? [[skr - 0.005, top - 0.06, top + 0.4, skz - skr + 0.005, skz + skr - 0.005]] : []),
    },
  };
  plan.spots.push({ id: 'up', x: 0, z: zFoot, r: S.sit ? 9 : 0.55, label: 'E go up on deck' });
  if (bed) plan.bed = bed;
  if (bunk) plan.spots.push({ id: 'bunk', x: S.sit ? 0.1 : xs - BODY, z: S.sit ? (za + zf) / 2 : midBunk, zr: S.sit ? 9 : (zf - bunk0) / 2, r: S.sit ? 9 : 0.4, label: 'E sleep until morning' });
  if (!S.sit) plan.spots.push({ id: 'chart', x: clamp(CA ? -chartX : chartX, -plan.walk.x, plan.walk.x), z: Math.min(chartZ - 0.3, plan.walk.z1), r: 0.5, label: 'E look at the chart' });
  if (!S.sit) {   // the journal: the starboard bookshelf, else the port one (no bunk), else the shelf over the bunk, by the ladder
    if (bookZ != null) plan.spots.push({ id: 'journal', x: -plan.walk.x, z: bookZ, r: 0.42, label: 'E read the journal' });
    else plan.spots.push({ id: 'journal', x: plan.walk.x, z: bookZ1 != null ? bookZ1 : za + 0.8, r: 0.42, label: 'E read the journal' });
  }
  if (S.roam && S.house) {   // at: what E there acts on, looked at from anywhere within r of it
    Object.assign(plan.walk, { x: xs - BODY, z0: zFoot - 0.1, z1: zf - 0.32, table: { x: -0.22, z: zf - 1.19 } });
    plan.spots.length = 0;
    plan.spots.push({ id: 'up', at: [0, za], r: 1.6, label: 'E go up on deck' }, { id: 'chart', at: [0.2, zf - 0.76], r: 1.3, label: 'E look at the chart' },
      { id: 'journal', at: [-0.95, za + 1.2], r: 1.25, label: 'E read the journal' }, { id: 'hold', at: [-0.5, za + 0.75], r: 1.0, y: sole + 0.1, label: 'E open the hold' });
    if (bunk) plan.spots.push({ id: 'bunk', at: [0.8, (za + zf) / 2 - 0.4], r: 1.3, label: 'E sleep until morning' });
    if (galley) plan.spots.push({ id: 'stove', at: [-(xs + 0.25), (galley.stove.z0 + galley.stove.z1) / 2], r: 1.15, label: LABEL.stove }, { id: 'sink', at: [-(xs + 0.25), galley.sink.z], r: 0.75, label: LABEL.sink });
    const Y = { up: sole + 0.6, chart: sole + 0.64, journal: ysh + 0.1, bunk: yberth + 0.12, stove: sole + S.counter + 0.08, sink: sole + S.counter + 0.05 };
    for (const sp of plan.spots) { sp.x = sp.at[0]; sp.z = sp.at[1]; sp.y ??= Y[sp.id]; sp.reach = sp.r; }
  } else if (S.roam) {   // a low cabin with a berth each side
    plan.spots.push({ id: 'journal', x: -plan.walk.x, z: za + 1.0, r: 0.5, label: 'E read the journal' });
    if (CA) plan.spots.push({ id: 'chart', x: chartX, z: plan.walk.z1, at: [chartX, zf], y: chartY(CA.w * 0.72), r: 0.8, label: 'E look at the chart' });
    if (S.chart) plan.spots.push({ id: 'chart', x: S.chart[0], z: S.chart[1], at: S.chart.slice(0, 2), y: S.chart[2], r: 0.8, label: 'E look at the chart' });
  }
  if ((S.roam && !S.house) || !S.sit) plan.spots.push({ id: 'hold', x: plan.walk.x, z: (za + 0.5 + zf) / 2, at: [(S.sit ? -1 : 1) * xs, S.sit ? (za + 0.56 + zf - (S.galley || 0) - 0.12) / 2 : za + 1.05], y: sole + 0.15, r: 0, label: 'E open the hold' });   // (r 0: only by looking down at the locker's front)
  const wx = -plan.walk.x;   // the galley fittings, on the starboard side
  if (galley && !(S.roam && S.house)) {
    plan.spots.push({ id: 'stove', x: wx, z: (galley.stove.z0 + galley.stove.z1) / 2, zr: (galley.stove.z1 - galley.stove.z0) / 2 + 0.05, r: 0.4, label: LABEL.stove });
    plan.spots.push({ id: 'sink', x: wx, z: galley.sink.z, zr: 0.17, r: 0.4, label: LABEL.sink });
  }
  if (tank) plan.spots.push({ id: 'tank', x: wx, z: tank.z, zr: tank.zr, r: 0.4, label: LABEL.tank });
  if (ice) plan.spots.push({ id: 'ice', x: wx, z: ice.z, zr: ice.zr, r: 0.4, label: LABEL.ice });
  plan.spots.push(...hookSpots);   // (a build hook's own: the ketch's lab bench)
  if (!S.house && (!S.sit || S.roam)) walkForward(plan, { S, F, zf, zx, sole2, door, partDoor, xh, masts: mastsBelow, blocks: hookBlocks });
  else if (S.house && S.roam) plan.blocks.push(...hookBlocks.filter((b) => b.eyes));
  plan.tank = tank ? { box: tank.box, slots: LIVE_SLOTS[tier] } : null; plan.hasIce = !!ice;
  for (const f of CABIN_HOOKS.plan) f(plan, { tier, S, up });
  if (plan.roam) {
    eyeLine(plan, plan.roam, (z) => (S.house ? yc + 0.02 : z < zr ? yc - 0.055 : yd(z) - 0.07), (z) => (plan.sole2 != null ? sole + (sole2 - sole) * smooth((z - zf + 0.15) / 0.3) : sole), za, zx);
    const jb = S.sit ? { x: -(xh(za + 1, ysh) - 0.12), z: za + 1.0, y: ysh + 0.1 } : bookZ != null ? { x: -(xs + 0.3), z: bookZ, y: ysh + 0.1 } : bookZ1 != null && !journalNear.has(tier) ? { x: xs + 0.3, z: bookZ1, y: ysh + 0.1 } : { x: xs + JOURNAL_NEAR.dx, z: za + 0.5 + JOURNAL_NEAR.dz, y: (bunk ? yberth + 0.16 : yseat) + 0.03 };   // (the bunk's: the book on the quilt)
    if (journalNear.has(tier)) Object.assign(jb, { x: xs + JOURNAL_NEAR.dx, z: za + 0.5 + JOURNAL_NEAR.dz, y: (bunk ? yberth + 0.16 : yseat) + 0.03 });
    aimSpots(plan, { S, xh, sole, galley, tank, ice, chartY, chartZ, book: jb });
  }
  plan.pipe = pipe;
  return { group, plan };
}

// ───────────────────────────── The module ─────────────────────────────
export function createCabins({ scene, boat, player, crew, cam, yard, state, map = null, camera, net = null, journal = null, inv = null }) {
  const CSS = `.twcab-fade { position: fixed; inset: 0; background: #07121a; opacity: 0; pointer-events: none; z-index: 6; transition: none; }`;
  let fadeEl = null;
  if (typeof document !== 'undefined') {
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    fadeEl = document.createElement('div'); fadeEl.className = 'twcab-fade'; document.body.appendChild(fadeEl);
  }
  const setFade = (a) => { if (fadeEl) { const v = clamp(a, 0, 1); if (fadeEl._v !== v) { fadeEl._v = v; fadeEl.style.opacity = String(v); } } };

  let built = null, builtKey = '';            // { group, plan } for the boat as she is
  const my = { below: false, lx: 0, lz: 0, vx: 0, vz: 0, hPrev: NaN, seq: null, hat: null, turnT: 0, rest: null };   // rest: lying on the bunk { t, k (0 to 1, how far the eyes are down on the pillow), asked, lie }
  const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _m = new THREE.Matrix4();
  const _up = new THREE.Vector3(), _e = new THREE.Euler(0, 0, 0, 'YXZ');
  const spec = () => (yard && yard.shown) || { tier: 0, up: {} };
  const keyOf = (s) => `${s.tier | 0}:${s.up && s.up.bunk ? 1 : 0}:${s.up && s.up.livewell ? 1 : 0}:${s.up && s.up.icebox ? 1 : 0}${CABIN_HOOKS.key.map((f) => f(s)).join('')}`;
  function ensure() {
    const s = spec(), key = keyOf(s);
    if (built && key === builtKey) return built;
    if (built) { boat.group.remove(built.group); built.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); }
    built = buildInterior(s.tier | 0, s.up || {}); builtKey = key;
    if (built && built.plan.tank) {   // the livewell tank's fish: one mesh for each place in the tank, shown for the live fish in the hold
      built.fish = makeTankFish(mats().body, built.plan.tank.slots, built.plan.tank.box); built.fishSig = null; built.group.add(built.fish.group);
    }
    if (built) boat.group.add(built.group);
    return built;
  }
  const hasCabin = () => !!SPECS[spec().tier | 0];

  // boat space <-> world, riding her heave, pitch and roll (as crew.js places a player on deck)
  const toWorld = (x, y, z, out) => out.set(x, y, z).applyEuler(boat.group.rotation).add(boat.group.position);
  const _lq = new THREE.Quaternion(), _lv = new THREE.Vector3();
  function localOf(p) {   // the player's place on deck in boat space, by the boat's whole transform (heading, heel and pitch, heave)
    _lv.set(p.x - boat.group.position.x, p.y - boat.group.position.y, p.z - boat.group.position.z);
    _lv.applyQuaternion(_lq.setFromEuler(boat.group.rotation).invert());
    return { x: _lv.x, z: _lv.z };
  }

  // A cabin drawn fuller than her own bottom (deep): the sea's cut follows it while you are below, or a band of sea shows along the lining.
  let seaTier = -1; const seaP = new Float32Array(HULL_MASK_N * 4);
  function seaOut(on) {
    const t = spec().tier | 0;
    if (on ? seaTier === t : seaTier < 0) return;
    hullMaskProfile(t, seaP); if (on) seaCut(seaP); seaTier = on ? t : -1;
    for (let i = 0; i < HULL_MASK_N; i++) HULL.uHull.value[i].fromArray(seaP, i * 4);
  }
  function setCuts(on) {
    seaOut(!!(on && built && built.plan && built.plan.deep));
    SHIP_CUT.uCutOn.value = on ? (built && built.plan && built.plan.deep ? 2 : 1) : 0;
    for (const v of SHIP_CUT.uCutP.value) v.set(0, 0, 0, 0);
    for (const v of SHIP_CUT.uCutB.value) v.set(0, 0, 0, 0);
    const dh = on && built && built.plan && built.plan.deckhead; if (dh) SHIP_CUT.uCutR.value.fromArray(dh); else SHIP_CUT.uCutR.value.set(0, 0, 0, 0);
    if (!on || !built) return;
    built.plan.cuts.ports.slice(0, 6).forEach((c, i) => SHIP_CUT.uCutP.value[i].set(c[0], c[1], c[2], c[3]));
    built.plan.cuts.boxes.slice(0, 4).forEach((b, i) => { SHIP_CUT.uCutB.value[2 * i].set(b[0], b[1], b[2], 0); SHIP_CUT.uCutB.value[2 * i + 1].set(b[3], b[4], 0, 0); });
  }
  const rig = () => (player.model && player.model.userData && player.model.userData.rig) || null;
  // The boat's own sidelights are on the deckhouse sides, a hand's breadth outside the cabin wall: unseen from inside.
  const navHidden = [];
  function hideNav(on) {
    if (!on) { for (const o of navHidden) o.visible = true; navHidden.length = 0; return; }
    const nm = boat.debug && boat.debug.model && boat.debug.model.navMat; if (!nm) return;
    boat.group.traverse((o) => { if (o.isMesh && o.material === nm && o.visible) { o.visible = false; navHidden.push(o); } });
  }
  function enterInside() {
    my.below = true; player.indoors = true; SHARED.indoors.value = 1; audio.setIndoors(true);
    built.group.visible = true; setCuts(true); hideNav(true);
    cam.room = roomView; roomCam.first = true; roomCam.fp = 0;
    U.uSole.value.set(built.plan.sole, built.plan.yc);
    const r = rig(); if (r) { r.hatOff = true; if (r.hat) r.hat.visible = false; }   // hats off below (character.js keeps it off)
  }
  function getUp() { if (my.sit) { my.sitOut = my.sit; my.sit = null; player.benchSeat = 0; } if (my.rest) { if (my.rest.lie && player.lie === my.rest.lie) player.lie = null; my.rest = null; } }
  function leaveInside() {
    getUp(); my.below = false; player.indoors = false; SHARED.indoors.value = 0; audio.setIndoors(false);
    if (built) built.group.visible = false; setCuts(false); hideNav(false);
    cam.room = null; camera.up.set(0, 1, 0);
    if (player.model) player.model.visible = true;
    const r = rig(); if (r) r.hatOff = false;   // character.js puts it back on the next frame
  }

  // ── going below and coming up ──
  function goBelow() {
    if (my.below || my.seq || player.mode !== 'crew' || !hasCabin()) return false;
    my.seq = { kind: 'down', t: 0, phase: 'fade' };
    return true;
  }
  function goUp() {
    if (!my.below || my.seq) return false;
    getUp();
    my.seq = { kind: 'up', t: 0, phase: 'ladder' };
    return true;
  }
  function useSpot(sp, t) {
    if (sp.id === 'up') goUp();
    else if (sp.seat) { getUp(); my.sit = { seat: sp.seat, t: 0, k: 0, at: player.placed | 0 }; }   // sit at the table, until you step off it or press E again
    else if (sp.id === 'bunk') {   // lie down on it, then sleep (a cabin you sit in: at once)
      const P = built.plan; if (my.rest) my.rest.asked = false; else if (P.bed && (!P.sit || P.roam)) my.rest = { t: 0, k: 0, asked: false, lie: null, bed: sp.bed || P.bed }; else if (yard && yard.sleepAboard) yard.sleepAboard({ rest: true });
    }
    else if (sp.id === 'chart') { if (map && map.open) map.open(); }
    else if (sp.id === 'hold') { if (inv && inv.open && ownBoat()) inv.open('hold'); }
    else if (sp.id === 'journal') { if (journal && journal.open) journal.open(); }
    else if (sp.id === 'stove' || sp.id === 'sink' || sp.id === 'tank' || sp.id === 'ice') tellAbout(sp.id, t);
    else if (sp.say) { const text = sp.say(); player.say(text, t + clamp(text.length * 0.05, 3.2, 9) - 3.2); }   // (a build hook's spot: the ketch's lab bench)
    else for (const f of CABIN_HOOKS.use) if (f(sp, t)) break;
  }
  // What a galley or fish-keeping fitting is for, as one plain sentence (galley.js SAY). Cooking is Phase 6: it says so.
  const liveKg = () => LIVE_KG[clamp((spec().up && spec().up.livewell) | 0, 0, LIVE_KG.length - 1)];   // the fitted livewell's size limit (shipyard.js)
  const tier = () => spec().tier | 0, ownBoat = () => !yard || !yard.record || yard.shown === yard.record;
  function tellAbout(id, t) {
    if (GALLEY_USE.fn && GALLEY_USE.fn(id)) return;   // cooking.js: the grill, the stove and the smoker open the cook panel
    let text = SAY[id] || '';
    if (id === 'livewell' || id === 'tank') {
      const live = ownBoat() ? liveItems(state.g.hold, tier(), liveKg()) : [], by = new Map();
      for (const f of live) by.set(f.name.toLowerCase(), (by.get(f.name.toLowerCase()) || 0) + 1);
      const X = id === 'livewell' && boat.debug?.model?.extra; if (X && X.well) { X.wellT = 4.5; X.wellFish = live.length; }   // (the catamaran's opens: ship.js wellLid)
      text = SAY.livewell(live.length, [...by].map(([n, k]) => (k > 1 ? `${k} ${n}` : `one ${n}`)).join(', '), LIVE_SLOTS[clamp(tier(), 0, LIVE_SLOTS.length - 1)], liveKg());
    } else if (id === 'icebox' && boat.debug && boat.debug.model && boat.debug.model.extra && boat.debug.model.extra.lid) { boat.debug.model.extra.lidT = 4.5; text = SAY.icebox(ownBoat() ? state.g.hold.filter((f) => !f.loot).length : 0); }   // (the catamaran's opens: ship.js iceLid)
    else if (id === 'ice' || id === 'icebox') text = SAY.icebox(ownBoat() ? state.g.hold.filter((f) => !f.loot).length : 0);
    const dur = clamp(text.length * 0.05, 3.2, 9);
    player.say(text, t + dur - 3.2);   // (the HUD shows a message for 3.2 s after its time)
  }
  // The galley fittings on deck (the grill, the smoker, the livewell, the ice chest): E near one tells what it is.
  const holdLabel = 'E open the hold';
  function atWindlass() {
    if (my.below || my.seq || player.mode !== 'crew' || !ownBoat() || player.near?.shore) return false;
    const w = RIG[tier()]?.deck?.windlass;
    if (!w) return false;
    const p = localOf(player.position);
    return Math.hypot(p.x-w.x,p.z-w.z) < 0.65;
  }
  function atHold() {
    if (!inv || my.below || my.seq || player.mode !== 'crew' || !ownBoat() || player.near?.shore) return false;
    const hatches = RIG[tier()]?.deck?.holdHatches;
    if (!hatches) return false;
    const p = localOf(player.position);
    return hatches.some(h => Math.hypot(p.x - h.x, p.z - h.z) <= h.reach);
  }
  let deckKey = '', deckList = [];
  function deckSpotNear() {
    if (my.below || my.seq || player.mode !== 'crew') return null;
    const s = spec(), t = s.tier | 0; if (t === 4 || t === 5) return null;   // (the open boats have no deck fittings of the galley's)
    const key = keyOf(s); if (key !== deckKey) { deckKey = key; deckList = deckSpots(t, s.up || {}, hullOf(t)); }
    const p = localOf(player.position); let best = null, bd = 1e9;
    const wide = RIG[t]?.landOnDeck;
    if (wide && (player.near?.shore || player.near?.ladderDown?.d < 0.42)) return null;
    for (const sp of deckList) {
      let d = Math.hypot(p.x - sp.x, p.z - sp.z), reach = sp.r;
      // Use the installed tank or chest footprint, including its upgraded length.
      if (wide && (sp.id === 'livewell' || sp.id === 'icebox')) {
        let edge = Infinity;
        for (const b of boat.deck?.boxes || []) if (b.part === sp.id && b.cx !== undefined) {
          edge = Math.min(edge, Math.hypot(Math.max(0, Math.abs(p.x - b.cx) - b.hx), Math.max(0, b.z0 - p.z, p.z - b.z1)));
        }
        if (edge < Infinity) { d = edge; reach = 0.34; }
      }
      if (d < reach && d < bd) { bd = d; best = sp; }
    }
    return best;
  }
  const afterDark = () => state.hour() >= 18 || state.hour() < 5;   // the bunk is for after dark (yard.sleepAboard says so too)
  function spotNear() {
    if (!built || my.seq) return null;
    const P = built.plan;
    if (P.roam) return pickSpot(P, { x: my.lx, z: my.lz }, cam.yaw - boat.heading, roomCam.pitch || 0, { night: afterDark(), day: true, hold: !!(inv && ownBoat()) });
    // a cuddy you sit still in: what you look at is what E uses (aft: the hatch; forward: the galley if she has one, else the berth)
    const aft = Math.abs(wrap(cam.yaw - boat.heading - Math.PI)) < 1.1;
    const bunkSp = P.spots.find((x) => x.id === 'bunk'), stoveSp = P.spots.find((x) => x.id === 'stove');
    if (stoveSp && Math.abs(wrap(cam.yaw - boat.heading)) < 0.7) return stoveSp;   // (the galley is ahead of the seat, on the same side)
    return (!aft && afterDark() && bunkSp) ? bunkSp : P.spots.find((x) => x.id === 'up');
  }
  function atHatch() {
    if (my.below || my.seq || player.mode !== 'crew' || !hasCabin()) return false;
    const G = RIG[spec().tier | 0], h = G.houses[G.cabin || 0], p = localOf(player.position);
    return Math.abs(p.x) < (SPECS[spec().tier | 0].hatchX ?? 0.42) && p.z > h.z0 - 0.85 && p.z < h.z0 + 0.05;
  }

  // E and the prompt: outermost hooks (installed last)
  let otherI = player.onInteract || null, otherN = player.onNear || null;
  const NOTHING_NEAR = 'Nothing within reach here. The ladder up to the deck is the way out.';
  const mineI = (t) => {
    if (my.seq) return true;
    if (my.sit) { if (my.sit.t > 0.25) getUp(); return true; }
    if (my.below) { const sp = spotNear(); if (sp) useSpot(sp, t); else if (player.say) player.say(NOTHING_NEAR, t); return true; }   // (never a dead key: say so)
    if (atHatch()) { goBelow(); return true; }
    if (player.prompt === holdLabel && atHold()) { inv.open('hold'); return true; }
    const ds = deckSpotNear(); if (ds && player.prompt === LABEL[ds.id]) { player.using = { x: ds.x, z: ds.z, act: ds.id === 'grill' || ds.id === 'smoker' ? 'tend' : 'peer', t: ds.id === 'icebox' || ds.id === 'livewell' ? 4.3 : 5 }; tellAbout(ds.id, t); return true; }
    return otherI ? otherI(t) : false;
  };
  const mineN = () => {
    if (otherN) otherN();
    if (my.seq) { player.prompt = ''; return; }
    if (my.below) { const sp = my.sit ? null : spotNear(), C = coopHub.inst, l = sp && (sp.id === 'bunk' && !afterDark() ? REST_LABEL : sp.label); player.prompt = sp ? (sp.id === 'bunk' && C && C.sleepPrompt ? C.sleepPrompt(l) : l) : ''; }   // co-op: the bunk says you wait for the others (coophome.js)
    else if (atHatch()) player.prompt = 'E go below';
    else if (isPlainPrompt(player.prompt) && atWindlass()) player.prompt = 'X work the anchor';
    else if (atHold() && isPlainPrompt(player.prompt)) player.prompt = holdLabel;
    else { const ds = deckSpotNear(); if (ds && isPlainPrompt(player.prompt)) player.prompt = LABEL[ds.id]; }
    if (crew) crew.prompt = player.prompt;
  };
  Object.defineProperty(player, 'onInteract', { configurable: true, get: () => mineI, set: (f) => { otherI = f; } });
  Object.defineProperty(player, 'onNear', { configurable: true, get: () => mineN, set: (f) => { otherN = f; } });

  // Walking below: the cabin sole in boat space, instead of crew.js's deck.
  const deckMove = player.crewMove;
  function constrain(p, ox = p.x, oz = p.z) {
    const P = built.plan, W = P.walk;
    if (W.zones) return constrainZones(p, ox, oz, W.zones, P.blocks);
    p.z = clamp(p.z, W.z0, W.z1); p.x = clamp(p.x, -W.x, W.x);
    if (W.table && p.x > W.table.x && p.z > W.table.z) { if (p.x - W.table.x < p.z - W.table.z) p.x = W.table.x; else p.z = W.table.z; }   // (round the table: past it to the stove)
    for (const b of P.blocks) if (p.x > b.x0 && p.x < b.x1 && p.z > b.z0 && p.z < b.z1) {
      const dx = b.x1 - p.x, dz = p.z - b.z0;
      if (dx < dz) p.x = b.x1; else p.z = b.z0;
    }
    return p;
  }
  const _p = { x: 0, z: 0 }, ZERO = new THREE.Vector3();
  player.crewMove = (dt, t, input, want, position, velocity) => {
    if (!my.below && !(my.seq && my.seq.inside)) {
      return deckMove ? deckMove(dt, t, input, my.seq ? ZERO : want, position, velocity) : 0;   // (fading on deck: stand still)
    }
    const h = boat.heading, c = Math.cos(h), s = Math.sin(h), P = built.plan;
    const dH = Number.isNaN(my.hPrev) ? 0 : wrap(h - my.hPrev); my.hPrev = h;
    let y = P.sole2 != null ? P.sole + (P.sole2 - P.sole) * smooth((my.lz - P.zf + 0.15) / 0.3) : P.sole, turn = dH;   // (a walk forward: up the step at the doorway)
    if (my.seq && my.seq.inside) {   // on the ladder: scripted
      const q = my.seq, L = P.ladder, u = clamp(q.t / q.dur, 0, 1), e = u * u * (3 - 2 * u);
      const a = q.kind === 'down' ? L.top : L.foot, b = q.kind === 'down' ? L.foot : L.top;
      const ox = my.lx, oz = my.lz;
      my.lx = lerp(a.x, b.x, e); my.lz = lerp(a.z, b.z, e); y = lerp(a.y, b.y, e) + Math.sin(u * Math.PI * (q.kind === 'down' ? 5 : 4)) * 0.025;
      my.vx = dt > 0 ? (my.lx - ox) / dt : 0; my.vz = dt > 0 ? (my.lz - oz) / dt : 0;
      const face = h + Math.PI + (q.kind === 'down' && u > 0.86 ? Math.PI * smoothT((u - 0.86) / 0.14) : 0);   // facing the ladder; at the foot, turn round
      turn += wrap(face - player.facing - dH) * damp(14, dt);
    } else if (P.sit && !P.roam) {   // the sloop's cuddy: seated on the berth
      my.lx = P.seat.x; my.lz = P.seat.z; my.vx = my.vz = 0; y = P.sole;
    } else {
      const has = want.lengthSq() > 0.01 && !input.locked;
      const tx = has ? (want.x * c - want.z * s) * WALK : 0, tz = has ? (want.x * s + want.z * c) * WALK : 0;
      const dvx = tx - my.vx, dvz = tz - my.vz, dv = Math.hypot(dvx, dvz), acc = ACC * dt;
      if (dv <= acc) { my.vx = tx; my.vz = tz; } else { my.vx += dvx / dv * acc; my.vz += dvz / dv * acc; }
      const ox = my.lx, oz = my.lz;
      if (P.doors && Math.abs(tz) > 0.5) for (const D of P.doors) {   // making for a doorway you are not quite in line with: the way in is found for you
        const d = D.z - my.lz; if (d * tz > 0 && Math.abs(d) < 0.75 && Math.abs(my.lx - D.x) < 0.75 && (my.lx < D.x0 || my.lx > D.x1)) my.vx = clamp(my.vx + Math.sign(D.x - my.lx) * 0.5, -WALK, WALK);
      }
      _p.x = ox + my.vx * dt; _p.z = oz + my.vz * dt; constrain(_p, ox, oz);
      my.lx = _p.x; my.lz = _p.z;
      if (dt > 0) { my.vx = (my.lx - ox) / dt; my.vz = (my.lz - oz) / dt; }
    }
    if (my.sit) {   // at a cabin table, until he moves off (my.lx, my.lz: where he stood, and stands again)
      const Q = my.sit, B = Q.seat; Q.t += dt; Q.k = Math.min(1, Q.k + dt * 1.8);
      if (my.seq || (want.lengthSq() > 0.01 && !input.locked && Q.t > 0.3) || Q.at !== (player.placed | 0)) getUp();
      else {
        const e = smoothT(Q.k); my.vx = my.vz = 0; toWorld(lerp(my.lx, B.x, e), P.sole, lerp(my.lz, B.z, e), position); velocity.set(0, 0, 0);
        player.benchSeat = Q.k > 0.35 ? B.y - P.sole : 0;
        return dH + wrap(h + B.f - player.facing - dH) * damp(9, dt);
      }
    }
    if (my.rest) {   // on the bunk, his head on the pillow, until he moves off
      const B = my.rest.bed || P.bed, L = my.rest.lie;
      if (!B || my.seq || (want.lengthSq() > 0.01 && !input.locked && my.rest.t > 0.3) || (L && player.lie !== L && my.rest.t > 0.3)) getUp();
      else {
        my.vx = my.vz = 0; toWorld(B.x, P.sole, B.z, position); velocity.set(0, 0, 0);
        if (!L) { my.rest.lie = player.lie = { h: B.y - P.sole, prop: 0.1, yaw: h + Math.PI }; } else L.yaw = h + Math.PI;
        return turn;
      }
    }
    toWorld(my.lx, y, my.lz, position);
    velocity.set(my.vx * c + my.vz * s, 0, -my.vx * s + my.vz * c);
    return turn;
  };
  const smoothT = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };

  // ── the inside camera ──
  // On the ladder: over the shoulder at a short boom, kept inside the cabin's box (each axis clamped, so it slides
  // along the walls instead of jumping in), so you see yourself climb down. Once you stand on the sole the view eases
  // into your own eyes: a cabin is too small for a camera behind you (it would only see the back of your head).
  // Everything is in boat space, then carried by the boat: the roll and the pitch are hers.
  const roomCam = { first: true, pos: new THREE.Vector3(), look: new THREE.Vector3(), dist: 1.4, fp: 0, bob: 0 };
  const _target = new THREE.Vector3(), _want = new THREE.Vector3(), _cw = new THREE.Vector3(), _lw = new THREE.Vector3(), _eye = new THREE.Vector3();
  function roomView(dt, camYaw, pitchFoot, cameraObj) {
    const P = built.plan, Bx = P.camBox;
    if (P.sit && !P.roam && !(my.seq && my.seq.inside)) return seatView(dt, camYaw, pitchFoot, cameraObj);
    const ladder = !!(my.seq && my.seq.inside);
    roomCam.fp += ((ladder ? 0 : 1) - roomCam.fp) * damp(ladder ? 8 : 3.5, dt);
    if (roomCam.fp > 0.995) roomCam.fp = 1;
    const fp = roomCam.fp, ly = camYaw - boat.heading;
    const pitch = lerp(clamp(pitchFoot - 0.3, -0.35, 0.85), clamp(pitchFoot - 0.3, -1.1, 0.9), fp), cp = Math.cos(pitch);   // your own eyes: up to about 63 degrees up (camera.js FOOT_PITCH)
    // the look point: the head (sitting: the head on the berth), boat space
    roomCam.pitch = pitch;
    const headY = P.roam && (P.sit || !ladder) ? P.eyeY(my.lz) + 0.04 : P.sit ? P.seat.y + 0.95 : (ladder ? lerpHead() : P.sole + 1.5);
    _target.set(my.lx, headY, my.lz);
    const d = P.sit ? 1.05 : 1.55;
    _want.set(_target.x - Math.sin(ly) * cp * d, _target.y + Math.sin(pitch) * d + 0.12, _target.z - Math.cos(ly) * cp * d);
    _want.x = clamp(_want.x, -Bx.x, Bx.x); _want.y = clamp(_want.y, Bx.y0, Bx.y1); _want.z = clamp(_want.z, Bx.z0, Bx.z1);
    // your eyes: a little ahead of the head's centre, with a soft step as you walk
    const sp = Math.hypot(my.vx, my.vz); roomCam.bob += dt * sp * 7.5;
    _eye.set(my.lx + Math.sin(ly) * 0.07, P.eyeY(my.lz) + Math.sin(roomCam.bob) * 0.012 * clamp(sp / WALK, 0, 1), my.lz + Math.cos(ly) * 0.07);
    if (my.rest && P.bed) { const q = my.rest.bed || P.bed; _eye.lerp(_v.set(q.px, q.py, q.pz - 0.06), smoothT(my.rest.k)); }   // lying down: your eyes go down to the pillow
    { const Q = my.sit || my.sitOut; if (Q) _eye.lerp(_v.set(Q.seat.x + Math.sin(Q.seat.f) * 0.1, Q.seat.eye, Q.seat.z + Math.cos(Q.seat.f) * 0.1), smoothT(Q.k)); }   // sitting: down to the seat, and up again
    _want.lerp(_eye, fp);
    if (roomCam.first) { roomCam.pos.copy(_want); roomCam.look.copy(_target); roomCam.first = false; }
    else { const k = damp(lerp(9, 30, fp), dt); roomCam.pos.lerp(_want, k); roomCam.look.lerp(_target, damp(14, dt)); }
    // looking past the head (where the camera points), so turning the view looks around the room
    _v.set(Math.sin(ly) * cp, -Math.sin(pitch) * lerp(0.6, 1, fp), Math.cos(ly) * cp);
    _lw.copy(roomCam.look).lerp(roomCam.pos, fp).addScaledVector(_v, 0.6);
    boat.group.updateMatrixWorld();
    _cw.copy(roomCam.pos).applyMatrix4(boat.group.matrixWorld); _lw.applyMatrix4(boat.group.matrixWorld);
    cameraObj.position.copy(_cw);
    _up.set(0, 1, 0).applyQuaternion(boat.group.quaternion).lerp(_w.set(0, 1, 0), 0.12).normalize();
    cameraObj.up.copy(_up); cameraObj.lookAt(_lw);
    const dist = roomCam.pos.distanceTo(_target);
    if (player.model) player.model.visible = fp < 0.5 && dist > 0.42;
    roomCam.dist = fp > 0.5 ? 0 : dist;
    return { dist: roomCam.dist, fov: FOV, near: NEAR };
  }
  // The cuddy: you sit on the berth; the view is your own eyes (head height when seated), looking about with the mouse.
  function seatView(dt, camYaw, pitchFoot, cameraObj) {
    const P = built.plan, ly = camYaw - boat.heading, pitch = clamp(pitchFoot - 0.45, -1.0, 0.9), cp = Math.cos(pitch);
    _want.set(P.seat.x, Math.min(P.seat.y + 0.74, P.yc - 0.2), P.seat.z);   // (clear of the deckhead: with your eyes against it you saw little else)
    if (roomCam.first) { roomCam.pos.copy(_want); roomCam.first = false; } else roomCam.pos.lerp(_want, damp(6, dt));
    _lw.copy(roomCam.pos).add(_v.set(Math.sin(ly) * cp, -Math.sin(pitch), Math.cos(ly) * cp));
    boat.group.updateMatrixWorld();
    _cw.copy(roomCam.pos).applyMatrix4(boat.group.matrixWorld); _lw.applyMatrix4(boat.group.matrixWorld);
    cameraObj.position.copy(_cw);
    _up.set(0, 1, 0).applyQuaternion(boat.group.quaternion).lerp(_w.set(0, 1, 0), 0.12).normalize();
    cameraObj.up.copy(_up); cameraObj.lookAt(_lw);
    if (player.model) player.model.visible = false;
    roomCam.dist = 0;
    return { dist: 0, fov: FOV + 6, near: NEAR };
  }
  function lerpHead() { const P = built.plan; return P.sole + 1.5 + Math.max(0, (player.position.y - toWorld(0, P.sole, my.lz, _w).y)) * 0.5; }

  // ── per frame: the go-below sequence, lamps and light ──
  let clockT = 0;
  function update(dt, t) {
    clockT += dt;
    const q = my.seq;
    if (q) {
      q.t += dt;
      if (q.kind === 'down') {
        if (q.phase === 'fade') {
          setFade(q.t / FADE);
          if (q.t >= FADE && !q.dark) q.dark = true;   // (one frame quite black first: her cabin is built, and its programs linked, where nobody sees the wait)
          else if (q.t >= FADE && !ensure()) { my.seq = null; setFade(0); }
          else if (q.t >= FADE) {   // in the dark: inside, at the top of the ladder
            enterInside(); const P = built.plan;
            my.lx = P.ladder.top.x; my.lz = P.ladder.top.z; my.vx = my.vz = 0; my.hPrev = NaN;
            q.phase = 'ladder'; q.inside = true; q.t = 0; q.dur = P.sit ? 0.8 : DOWN_T;
            if (cam.reset) cam.reset(boat.heading + Math.PI * 0.85, 0.12);   // looking aft and up the ladder
            roomCam.first = true;
          }
        } else {
          setFade(1 - q.t / 0.32);
          if (q.t >= q.dur) {
            my.seq = null; setFade(0); const P = built.plan;
            if (P.sit && !P.roam) { my.lx = P.seat.x; my.lz = P.seat.z; }
            player.say(P.sit && !P.roam ? (P.bunk || P.spots.some((x) => x.id === 'stove') ? `Below in the ${P.room}. Look aft to the hatch and press E to go back on deck.${P.spots.some((x) => x.id === 'stove') ? ' Look forward to the galley and press E to cook.' : ''}` : `Below in the ${P.room}. E to go back on deck.`) : (SPECS[P.tier] || {}).wayOut === 'door' ? 'Below deck. WASD to move about, E at the door to go up.' : 'Below deck. WASD to move about, E at the ladder to go up.', t);
            my.turnT = 0.9;
          }
        }
      } else {   // up
        if (q.phase === 'ladder') {
          if (!q.inside) { q.inside = true; q.dur = built.plan.sit ? 0.6 : UP_T; q.t = 0; const P = built.plan; my.lx = clamp(my.lx, -0.3, 0.3); if (P.sit) { my.lx = P.ladder.foot.x; my.lz = P.ladder.foot.z; } }
          setFade(smoothT((q.t - q.dur + FADE) / FADE));
          if (q.t >= q.dur) {   // at the top, in the dark: out on deck by the hatch
            const P = built.plan; leaveInside();
            if (crew && crew.standAt) crew.standAt(P.deckSpot.x, P.deckSpot.z);
            else player.setMode('crew', { x: toWorld(P.deckSpot.x, 0.7, P.deckSpot.z, _w).x, y: _w.y, z: _w.z, facing: boat.heading });
            if (cam.reset) cam.reset(boat.heading, 0.32);
            q.phase = 'out'; q.inside = false; q.t = 0;
          }
        } else {
          setFade(1 - q.t / 0.3);
          if (q.t >= 0.3) { my.seq = null; setFade(0); }
        }
      }
    }
    // left the boat some other way (a wave, a teleport, a co-op seat): no longer below
    if (my.below && (player.mode !== 'crew' || !built || !hasCabin())) { leaveInside(); my.seq = null; setFade(0); }
    // the boat changed under us (co-op: the host refitted her): rebuild, stay inside if she still has a cabin
    if (my.below && keyOf(spec()) !== builtKey) { const lz = my.lz; ensure(); if (built) { built.group.visible = true; setCuts(true); hideNav(false); hideNav(true); my.lz = clamp(lz, built.plan.walk.z0, built.plan.walk.z1); my.lx = 0; } }
    if (!my.below) return;
    if (my.turnT > 0) {   // after the ladder: the view swings round to look forward down the cabin
      my.turnT -= dt; const k = damp(4, dt);
      if (cam.addYaw) cam.addYaw(wrap(boat.heading + (built.plan.sit && !built.plan.roam ? Math.PI / 2 : 0) - cam.yaw) * k);
    }
    if (my.rest) { const R = my.rest; R.t += dt; R.k = Math.min(1, R.k + dt / 1.1); if (R.k < 1 && cam.addYaw) cam.addYaw(wrap(boat.heading + Math.PI + 0.4 - cam.yaw) * damp(4, dt)); if (!R.asked && R.k >= 1) { R.asked = true; if (yard && yard.sleepAboard) yard.sleepAboard({ rest: true }); } }   // (rest: by day he sleeps until the evening)
    if (my.sit && my.sit.k < 1 && cam.addYaw) cam.addYaw(wrap(boat.heading + my.sit.seat.f - cam.yaw) * damp(4, dt));   // (you turn to the table as you sit)
    if (my.sitOut) { my.sitOut.k -= dt * 2.6; if (my.sitOut.k <= 0) my.sitOut = null; }
    lightUp(dt);
    if (built.fish) {   // the live fish swim in the tank (the first ones in the hold, up to what the tank holds)
      const live = ownBoat() ? liveItems(state.g.hold, built.plan.tier, liveKg()) : [], sig = live.map((f) => f.id).join(',');
      if (sig !== built.fishSig) { built.fishSig = sig; built.fish.sync(live); }
      built.fish.tick(clockT);
    }
  }

  // Lamps swing plumb, flicker, and light the cabin after dark; daylight comes in through the hatch and the skylight.
  const swing = { x: 0, z: 0, vx: 0, vz: 0 };
  function lightUp(dt) {
    const P = built.plan;
    boat.group.updateMatrixWorld();
    U.uBoatInv.value.copy(boat.group.matrixWorld).invert();
    const night = SHARED.night.value, sunY = SHARED.sunDir.value.y;
    const warm = smoothT((0.3 - sunY) / 0.3) * (1 - night);
    const day = clamp(1 - night * 1.05, 0, 1);
    U.uDayCol.value.setRGB(lerp(0.055, lerp(0.86, 1.0, warm), day), lerp(0.065, lerp(0.88, 0.72, warm), day), lerp(0.1, lerp(0.9, 0.55, warm), day));
    const on = clamp((night - 0.25) / 0.35, 0, 1);
    U.uLampOn.value += (on - U.uLampOn.value) * damp(2, dt);
    U.uHatch.value.set(P.light.hatch.x, P.light.hatch.y, P.light.hatch.z, 0.8);
    if (P.light.sky) U.uSky.value.set(P.light.sky.x, P.light.sky.y, P.light.sky.z, 0.55); else U.uSky.value.w = 0;
    for (let i = 0; i < OPENS; i++) {   // the openings (buildInterior plan.light.opens)
      const o = P.light.opens[i];
      if (!o) { U.uOpB.value[i].set(0, 0, 0, 0); continue; }
      U.uOpA.value[i].set(o.cx, o.hx, o.z0, o.z1); U.uOpB.value[i].set(o.y, o.rz0, o.rz1, o.w);
    }
    // the sun in boat space, kept steep (a low sun through a hatch would light the far wall of the next room), and how strong:
    // by day the sun, warm low down; after dark a little cold moonlight
    _v.copy(SHARED.sunDir.value).applyQuaternion(_q.copy(boat.group.quaternion).invert());
    if (_v.y < 0.55) { const hz = Math.hypot(_v.x, _v.z) || 1, k = Math.sqrt(1 - 0.55 * 0.55) / hz; _v.set(_v.x * k, 0.55, _v.z * k); }
    const sunUp = smoothT((sunY - 0.02) / 0.2);
    U.uSunB.value.set(_v.x, _v.y, _v.z, sunUp * day * (1 - 0.6 * (SHARED.overcast ? SHARED.overcast.value : 0)) + night * 0.12);
    U.uSunCol.value.setRGB(lerp(0.55, lerp(1.0, 1.0, warm), day), lerp(0.62, lerp(0.95, 0.8, warm), day), lerp(0.85, lerp(0.84, 0.55, warm), day));
    U.uTime.value = clockT;
    if (camera) U.uEye.value.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(U.uBoatInv.value);
    { const Q = P.shade; U.uRoom.value.set(...Q.room); U.uDoor.value.set(...Q.door); U.uDeck.value.set(...Q.deck); }
    if (P.clock) {   // the clock tells the game's hour; the glass falls as the sky closes in
      const h = state.hour(), C = P.clock, d = C.dir || 1; C.hour.rotation.z = -d * h / 12 * Math.PI * 2; C.min.rotation.z = -d * (h % 1) * Math.PI * 2;
      const g = lerp(0.75, -1.0, clamp(SHARED.overcast ? SHARED.overcast.value : 0, 0, 1)); C.glassA = C.glassA == null ? g : C.glassA + (g - C.glassA) * damp(0.5, dt); C.glass.rotation.z = -d * C.glassA;
    }
    // the hanging lamp: a damped pendulum toward plumb (world down), in the boat's frame
    _q.copy(boat.group.quaternion).invert();
    _v.set(0, -1, 0).applyQuaternion(_q);          // plumb, in boat space
    const tx = Math.atan2(-_v.z, -_v.y), tz = Math.atan2(_v.x, -_v.y);   // rotation about x and z that hangs the lamp plumb
    swing.vx += ((tx - swing.x) * 30 - swing.vx * 2.2) * dt; swing.x += swing.vx * dt;
    swing.vz += ((tz - swing.z) * 30 - swing.vz * 2.2) * dt; swing.z += swing.vz * dt;
    for (let i = 0; i < P.hangs.length; i++) {   // what hangs: each a pendulum of its own length, held off the wall behind it
      const H = P.hangs[i], w2 = 9.8 / Math.max(0.12, H.len), h = Math.min(dt, 0.05), c = 0.35 * Math.sqrt(w2);
      H.va += ((-tx * H.ax - H.a) * w2 - H.va * c) * h; H.a += H.va * h; H.vb += ((tz * H.az - H.b) * w2 - H.vb * c) * h; H.b += H.vb * h;
      if (H.a < H.lx[0] || H.a > H.lx[1]) { H.a = clamp(H.a, H.lx[0], H.lx[1]); H.va *= -0.2; } if (H.b < H.lz[0] || H.b > H.lz[1]) { H.b = clamp(H.b, H.lz[0], H.lz[1]); H.vb *= -0.2; }
      U.uHangP.value[i].set(H.x, H.y, H.z); U.uHangR.value[i].set(H.a, H.b);
    }
    const lit = U.uLampOn.value, W = P.light.win, dw = W ? FILL.windows : P.sit ? 0.09 : FILL.prisms, D = U.uDayCol.value, Fl = U.uFill.value.setRGB(D.r * dw * FILL.wood[0], D.g * dw * FILL.wood[1], D.b * dw * FILL.wood[2]);
    U.uWin.value.set(W ? W.x : 0, W ? W.y : 0, W ? W.h : 0, W ? 0.8 : 0); if (W) for (let i = 0; i < 3; i++) { const z = W.zs[i]; U.uWinZ.value[i].set(z ? z[0] : 0, z ? z[1] : -1); }
    for (let i = 0; i < LAMPS; i++) {
      const L = P.lamps[i];
      if (!L) { U.uLampP.value[i].set(0, -99, 0, 0); U.uLampC.value[i].setRGB(0, 0, 0); continue; }
      if (L.obj) { L.obj.rotation.set(-swing.x, 0, swing.z); L.obj.updateMatrix(); _w.copy(L.local).applyMatrix4(L.obj.matrix); }
      else _w.copy(L.local);
      U.uLampP.value[i].set(_w.x, _w.y, _w.z, L.hanging ? 2 : 1);
      const f = 1 + 0.06 * L.flicker * (Math.sin(clockT * 13.1 + i) * 0.5 + Math.sin(clockT * 7.3 + i * 2.1) * 0.5) * (L.stove ? 1.6 : 1);
      const k = L.power * f * (L.stove ? 1 : lit * 1.3);
      U.uLampC.value[i].copy(L.col).multiplyScalar(k); Fl.r += L.col.r * k * FILL.lamps; Fl.g += L.col.g * k * FILL.lamps * 0.95; Fl.b += L.col.b * k * FILL.lamps * 0.9;
    }
    Fl.multiplyScalar(P.light.fill);   // (the great cabin and the saloon: large pale rooms, whose far walls no lamp reaches)
  }

  const api = {
    update,
    get below() { return my.below; },
    get busy() { return !!my.seq; },
    get plan() { return built ? built.plan : null; },
    get group() { return built ? built.group : null; },
    get local() { return { x: my.lx, z: my.lz }; },
    goBelow, goUp, atHatch,
    /** Tests: stand at (lx, lz) on the cabin sole (boat space). */
    standAt(lx, lz) { if (!built) return; getUp(); my.lx = lx; my.lz = lz; const p = constrain({ x: lx, z: lz }); my.lx = p.x; my.lz = p.z; my.vx = my.vz = 0; },
    /** Tests: turn to look at a spot from where you stand. */
    lookAtSpot(id) { const sp = built && built.plan.spots.find((x) => x.id === id); if (!sp || !sp.at) return false; const dx = sp.at[0] - my.lx, dz = sp.at[1] - my.lz; cam.reset(boat.heading + Math.atan2(dx, dz), Math.atan2(built.plan.eyeY(my.lz) - sp.y, Math.max(0.25, Math.hypot(dx, dz))) + 0.3); return true; },
    /** A save made below (save-place.js): back in her cabin, hold or half deck at (lx, lz) on the sole, facing `facing`, with no
     *  ladder and no fade. False when she has no cabin now (the caller stands you on deck). */
    restoreBelow(lx, lz, facing) {
      if (my.below) leaveInside();   // (a load made while below: start from the deck as a new page does)
      my.seq = null; setFade(0);
      if (!hasCabin() || !ensure()) return false;
      const P = built.plan;
      if (player.mode !== 'crew') { if (crew && crew.standAt) crew.standAt(P.deckSpot.x, P.deckSpot.z); else player.setMode('crew', { x: toWorld(P.deckSpot.x, 0.7, P.deckSpot.z, _w).x, y: _w.y, z: _w.z, facing: boat.heading }); }
      if (player.mode !== 'crew') return false;
      enterInside();
      const p = P.sit && !P.roam ? { x: P.seat.x, z: P.seat.z } : constrain({ x: lx, z: lz }, lx, lz);   // (the saloon, the hold or the half deck: kept in the room it is in)
      my.lx = p.x; my.lz = p.z; my.vx = my.vz = 0; my.hPrev = NaN; my.turnT = 0;
      toWorld(my.lx, P.sole, my.lz, _w);
      player.setMode('crew', { x: _w.x, y: _w.y, z: _w.z, facing: facing ?? boat.heading });
      if (cam.reset) cam.reset(facing ?? boat.heading, 0);
      roomCam.first = true;
      return true;
    },
    debug: { my, U, roomCam, deckSpots: () => { deckSpotNear(); return deckList; } },
  };
  return api;
}
