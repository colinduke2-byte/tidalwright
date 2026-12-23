// Tidewright: the far coral chain's layout (Phase 12, task 1.1; docs/PHASE12.md section 1). Owned by task 1.1: the islands, zones,
// wrecks, climate, approaches and the named sites, in region-local metres (the loader shifts the origin to AT before it builds).
// Data and small pure helpers only; no home-bound module (regions/modules.js) is imported here or anywhere in regions/coral/.
//
// The plan of the chain, in region-local metres (the wind blows from about +x, so +x is windward and -x the lee):
//   Ringwater (ringatoll), centre (-1500, 300), its rim 1750 m out: a lagoon 15 to 30 m deep, the Gate on the lee (-x) side,
//     three motu on the rim, Brightwater on the largest.
//   The Long Reef: a barrier reef along x = 3000 (z -4700 to 4700) on the windward side, its crest awash and its outer face the
//     Blue Edge, past 300 m within 400 m of the crest; the steamer on the wall's terrace at 28 to 40 m; the deep blue beyond.
//   Shearwater Isle (highisle) at (-4000, 4800), on the same shelf (about 34 m deep) as the atoll.
//
// Every test reads these from the package (regions/coral/region.js), never as copied numbers.
import { WRECK } from './wreck.js';
import { ringPlan, highPlan } from './islands/plan.js';
import { ONE, shiftOf } from '../../places.js';

// In the one connected sea (places.js) every place below is in the sea's metres: made in the package's own, then moved with its island.
const A = shiftOf('coral-ringwater'), B = shiftOf('coral-shearwater');   // the Long Reef, the wall and the wreck go with Ringwater

/** The chain's centre, in global metres (-22 and 19 times 4096: about 119 km from home). Colin's choice; one constant. */
export const MADE_AT = { x: -90112, z: 77824 };
export const AT = ONE ? { x: 0, z: 0 } : MADE_AT;
export const HALF = 8000;   // the 16 km fog grid of map.js still fits

// atlas.js CLIMATE shape. prevailingDir is where the wind blows FROM (weather.js turns it by PI): about east, the trades.
// The Blue Edge is the squally corner; the lagoon side is fair.
export const CLIMATE = {
  prevailingDir: 1.6,
  storminess: [{ x: 5600 + A.x, z: A.z, r: 3200, k: 0.45 }, { x: -1500 + A.x, z: 300 + A.z, r: 3500, k: 0.15 }],
  baseStorminess: 0.25,
};
/** A bearing (rad, the climate's convention: x = sin, z = cos) as a unit step. */
export const dirOf = (a) => ({ x: Math.sin(a), z: Math.cos(a) });
const LEE = CLIMATE.prevailingDir + Math.PI;   // the way the wind blows toward: the Gate faces it

// ---- the islands ---------------------------------------------------------------------------------------------------------------
// atlas.js ISLANDS shape { id, name, kind, x, z, r, seed, note }. r is the island's reach: its shape (task 1.2's generator) is the
// ground inside 1.25 r and blends into the seabed (seabed.js) by 1.6 r, as terrain.js createField does. Islands keep 1.6 r clear
// of each other, of the Long Reef's back slope and of the region edge (tests/region/coral-region.mjs checks).
//
// The extra fields are the layout's word to the generators (task 1.2). They may refine them but should keep the places, since
// the sites below, the village (2.3) and the tests read them:
//   ringatoll: rim (m, the reef ring's radius: 3.5 km across), rimW (m, the reef flat's width), lagoon [min, max] depth (m),
//              gate (bearing from the centre to the pass, on the lee), gateW (m, the pass's width), gateDepth [min, max] (m),
//              motu: [{ id, name, at (bearing), len (m along the rim) }]; the first is the largest, Brightwater's.
//   highisle:  top (m, the summit), spring (bearing from the centre to the freshwater spring), colony (bearing to the
//              seabird cliffs, on the windward side).
//   both:      wind (the climate's FROM bearing: the Gate, the cliffs and the colony follow it) and floor (the depth the island's
//              outer slopes level out on: the shelf, seabed.js SHELF, which cannot be imported here as seabed.js imports this file).
// Task 1.2: the generators read rim, gate, motu (at and len), top, spring and colony through islands/plan.js, which the sites
// below read too, so every island site is where the generator put it. rimW, gateW and gateDepth are the layout's word only:
// the generator's flat is 140 to 300 m wide (wider to windward), the Gate 110 m across its floor and about 20 m deep.
export const ISLANDS = [
  { id: 'coral-ringwater', name: 'Ringwater', kind: 'ringatoll', x: -1500 + A.x, z: 300 + A.z, r: 2200, seed: 1201, wind: CLIMATE.prevailingDir, floor: -34,
    note: 'A great atoll, a reef ring about 3.5 km across round a clear lagoon, with one deep pass on the lee side and three motu on the rim',
    rim: 1750, rimW: 160, lagoon: [15, 30], gate: LEE, gateW: 120, gateDepth: [10, 22],
    motu: [
      { id: 'brightwater', name: 'Brightwater motu', at: LEE - 2.25, len: 1100 },   // the largest: the village (2.3)
      { id: 'little-motu', name: 'The little motu', at: LEE + 1.7, len: 520 },
      { id: 'windward-motu', name: 'The windward motu', at: LEE + 2.95, len: 420 },
    ] },
  { id: 'coral-shearwater', name: 'Shearwater Isle', kind: 'highisle', x: -4000 + B.x, z: 4800 + B.z, r: 450, seed: 1202, wind: CLIMATE.prevailingDir, floor: -34,
    note: 'A small, worn high island with a seabird colony on its windward cliffs and a freshwater spring',
    top: 130, spring: LEE + 0.4, colony: CLIMATE.prevailingDir },
];
const isle = (id) => ISLANDS.find((I) => I.id === id);
const RW = isle('coral-ringwater'), SW = isle('coral-shearwater');
/** A point on a bearing from an island's centre, `d` metres out. */
export const off = (I, a, d) => ({ x: I.x + Math.sin(a) * d, z: I.z + Math.cos(a) * d });

// ---- the Long Reef -------------------------------------------------------------------------------------------------------------
// The crest line, x as a function of z: a gentle bow toward the atoll. u = x - crestX(z) is the distance across the reef (negative
// on the lagoon side, positive out over the Blue Edge). seabed.js shapes the reef and the wall from u.
export const LONG_REEF = { x: 3000 + A.x, z: A.z, bow: 150, z0: -4700 + A.z, z1: 4700 + A.z, half: 4700 };   // z: its middle; half: half its length
export const crestX = (z) => LONG_REEF.x + LONG_REEF.bow * Math.cos((z - LONG_REEF.z) / 2600);

// ---- the zones -----------------------------------------------------------------------------------------------------------------
// atlas.js ZONES shape { id, name, kind, x, z, r | rx, rz, rot, note }; later zones win (region.js zoneAt). The Blue Edge's face
// has kind 'reef' (id coral-wall) and not 'wall': zones.js KINDS has no 'wall' channel, so a 'wall' zone would bake the water tint
// to black there. Task 2.1 may give it its own kind once zones.js knows one.
export const ZONES = [
  { id: 'coral-blue', name: 'The deep blue', kind: 'deep', x: 5800 + A.x, z: A.z, rx: 1900, rz: 4800, rot: 0,
    note: 'Beyond the Blue Edge the floor is lost past 500 m. Pelagic fish.' },
  { id: 'coral-ringwater-reef', name: 'Ringwater reef', kind: 'reef', x: RW.x, z: RW.z, r: RW.rim + 450,
    note: 'The reef ring of Ringwater, its lagoon 15 to 30 m and the Gate.' },
  { id: 'coral-longreef', name: 'The Long Reef', kind: 'reef', x: LONG_REEF.x + 30, z: LONG_REEF.z, rx: 560, rz: 4650, rot: 0,
    note: 'A barrier reef, its crest awash, its back slope falling to the shelf at 30 m.' },
  { id: 'coral-wall', name: 'The Blue Edge', kind: 'reef', x: LONG_REEF.x + 420, z: LONG_REEF.z, rx: 260, rz: 4300, rot: 0,
    note: 'The outer face of the Long Reef drops past 300 m within 400 m of the crest.' },
];

// ---- the wreck -----------------------------------------------------------------------------------------------------------------
// zones.js WRECKS shape { id, type, name, x, z, heading, roll, r, seed }, plus wreck.js (task 2.6, with task 1.7's loot, pick and
// pages) merged over it. She lies on the terrace of the wall, 170 m out from the crest, at 28 to 40 m.
const WZ = -1500 + A.z;
export const WRECKS = [
  { id: 'coral-steamer', type: 'steamer', name: 'The inter-island steamer', x: crestX(WZ) + 170, z: WZ, heading: 0.12, roll: 0.18, r: 26, seed: 1203, ...WRECK },
];
ZONES.push({ id: 'coral-wreck', name: 'The steamer ground', kind: 'wreck', x: WRECKS[0].x, z: WRECKS[0].z, r: 140,
  note: 'An inter-island steamer on the terrace of the wall, 28 to 40 m.' });

// ---- the sites -----------------------------------------------------------------------------------------------------------------
// Named places the later tasks build on (2.2 the animals, 2.3 the village, 2.6 the wreck), with the depth each should have:
// depth [min, max] in metres below the surface, or land: true. island: the site lies inside that island's reach, so its ground is
// the generator's (task 1.2); the others are the seabed's (seabed.js). tests/region/coral-region.mjs checks every one.
// The island sites come from the generators' own plans (islands/plan.js): the Gate on its axis at the rim, Manta Rock on the
// pass's flank, Brightwater at the middle of the largest motu, the spring on its terrace.
const RP = ringPlan(RW), HP = highPlan(SW);
const gate = { x: RP.gate.x, z: RP.gate.z }, manta = { x: RP.mantaRock.x, z: RP.mantaRock.z }, bright = { x: RP.motu[0].x, z: RP.motu[0].z };
export const SITES = {
  gate: { name: 'The Gate', ...gate, depth: RW.gateDepth, island: RW.id },
  mantaRock: { name: 'Manta Rock', ...manta, depth: [4, 18], island: RW.id },   // a bommie on the pass's flank: its top at 4 to 18 m
  lagoon: { name: 'Ringwater lagoon', x: RW.x, z: RW.z, depth: RW.lagoon, island: RW.id },
  brightwater: { name: 'Brightwater', ...bright, land: true, island: RW.id },
  whaleSharks: { name: 'Off the Gate', ...off(RW, RW.gate, ONE ? RW.r + 100 : RW.r * 1.6 + 700), r: 600, depth: [20, 60] },   // afternoons (2.2)
  crest: { name: 'The Long Reef crest', x: crestX(LONG_REEF.z), z: LONG_REEF.z, depth: [0.3, 3] },
  wall: { name: 'The Blue Edge', x: crestX(LONG_REEF.z + 800) + 320, z: LONG_REEF.z + 800, depth: [120, 330] },
  wreck: { name: 'The inter-island steamer', x: WRECKS[0].x, z: WRECKS[0].z, depth: [28, 40] },
  blue: { name: 'The deep blue', x: 5800 + A.x, z: A.z, depth: [500, 2200] },
  spring: { name: 'Shearwater spring', x: HP.spring.x, z: HP.spring.z, land: true, island: SW.id },
};

// ---- the sights ----------------------------------------------------------------------------------------------------------------
// The package's `sights` for photocam.js (task 1.3, regionPlaces): what a landscape picture can be of besides the islands and the
// wreck. { id, name, x, z, y?, r, under? }; an under-water sight without y is aimed 3 m above its ground. Added in task 3.6.
export const SIGHTS = [
  { id: 'gate', name: 'The Gate', x: gate.x, z: gate.z, y: 2, r: 60 },
  { id: 'manta-rock', name: 'Manta Rock', x: manta.x, z: manta.z, r: 15, under: true },
  { id: 'blue-edge', name: 'The Blue Edge', x: crestX(SITES.wall.z) + 240, z: SITES.wall.z, r: 40, under: true },   // the lip at about 45 m, where the wall drops
];

// ---- the approaches ------------------------------------------------------------------------------------------------------------
// Harbours a voyage aims for, { id, x, z, name }, in water a keel boat can lie in (4 to 40 m), outside every island's reach so
// they stand on the seabed whatever the generators do.
export const APPROACHES = [
  { id: 'ringwater-gate', name: 'Ringwater, off the Gate', ...off(RW, RW.gate - 0.12, ONE ? RW.r + 400 : RW.r * 1.6 + 250) },
  { id: 'shearwater-lee', name: 'Shearwater Isle, the lee', ...off(SW, LEE, SW.r * 1.6 + 200) },
  { id: 'longreef-inside', name: 'The Long Reef, inside', x: crestX(LONG_REEF.z - 600) - 700, z: LONG_REEF.z - 600 },
];

// ---- the look of the water and the air (regions/coral/region.js look) ---------------------------------------------------------------
export const LOOK = {
  // The clearest water in the game: brighter and bluer than home's (zones.js open water mid #1670b4, reef shallows #2eb2e2).
  tint: { shallow: '#6fe8e0', open: '#1f8fd0', deep: '#0b4a92' },
  // Underwater visibility in metres for dive.js (task 1.3 reads it; home keeps dive.js VIS, 105 m).
  // absorb, colour: ocean water with next to nothing in it. The light goes far deeper than at home (absorb, per metre of depth), so a wall at 40 m stands in a
  // full blue and its corals keep some colour of their own.
  water: { vis: 230, glow: 1, eye: 4.2, colour: '#1f9cc2', absorb: [0.045, 0.02, 0.015] },
  haze: {   // horizon.js ISLE_AIR shape, by island id
    'coral-ringwater': { tint: '#fffaec', mist: 0.15, height: 6 },    // bright salt haze off the reef ring
    'coral-shearwater': { tint: '#eef2ea', mist: 0.22, height: 32 },  // damp air on the green slopes
  },
};
