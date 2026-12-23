// Tidewright: the cold north's layout (Phase 13, task 1.1; docs/PHASE13.md section 3). Owned by tasks 1.1 and 1.2 (task 3.2 adds
// CLIMATE rows only): the islands, zones, wreck, climate, approaches and the named sites, in region-local metres (the loader
// shifts the origin to AT before it builds). Data and small pure helpers only; no home-bound module (regions/modules.js) is
// imported here or anywhere in regions/north/.
//
// The plan of the north, in region-local metres (north is -z; the wind blows from about west-south-west, so -x is windward):
//   Longfjord (fjordland), centre (500, -500): one large island standing in for a mainland coast, about 8.6 by 6 km, its long
//     axis running south-west to north-east. A fjord 7 km long cuts up it from the mouth at its south-west end (about
//     (-2540, 2540)): 1200 m across at the mouth, 600 at the head, 200 to 260 m deep inside the Sill (about 25 m) at the mouth,
//     ending at the Ice Wall, a glacier front 40 m high. Ravenhithe stands on a shelf on the north-west shore just inside the
//     mouth, the lee shore for the prevailing wind.
//   The Skerries (skerries), centre (-5900, 5900), about 4.8 km off the mouth toward home: low bare rocks round Kelp Sound (6 to
//     20 m), Puffin Stack on their windward side. The Herring Grounds lie in the outer sound between them and the mouth.
//
// Every test reads these from the package (regions/north/region.js), never as copied numbers.
import { WRECK } from './wreck.js';
import { fjordPlan, skerryPlan } from './islands/plan.js';
import { ONE, shiftOf } from '../../places.js';

// In the one connected sea (places.js) every place below is in the sea's metres: made in the package's own, then moved with its island.
const A = shiftOf('north-longfjord'), B_ = shiftOf('north-skerries');

/** The north's centre, in global metres (4 and -32 times 4096: about 132 km north of home). Colin's choice; one constant. */
export const MADE_AT = { x: 16384, z: -131072 };
export const AT = ONE ? { x: 0, z: 0 } : MADE_AT;
export const HALF = 8000;   // the 16 km fog grid of map.js still fits

// atlas.js CLIMATE shape. prevailingDir is where the wind blows FROM (weather.js turns it by PI): about west-south-west, up the
// fjord. Harder than anywhere else in the game: the outer coast and the skerries are the stormy corner; the fjord is sheltered
// from the sea but task 3.2 adds its night gusts off the walls.
// Task 3.2's rows (weather.js "Cold climates" names their shapes): more gales (a stormier base, the skerries and a gale corner off
// the outer coast brew their own weather above 0.4 as Whalebone does at home: squalls about twice as often as over home; the fjord
// itself stays sheltered from the sea's weather), the air (about 4.5 degrees on an afternoon,
// -1.5 before dawn, colder toward the Ice Wall: `cold` is set below, once the fjord's plan exists), so showers fall as snow at night
// and up the fjord; sea smoke over the 4 degree water when the air is much colder and still; and the fall wind down the fjord at
// night (`falls`, below).
export const CLIMATE = {
  prevailingDir: 4.98,
  storminess: [{ x: -9000 + A.x, z: 1500 + A.z, r: 4200, k: 0.8 }, { x: -5900 + B_.x, z: 5900 + B_.z, r: 3400, k: 0.62 }, { x: -2500 + A.x, z: 2500 + A.z, r: 2500, k: 0.4 }],
  baseStorminess: 0.55,
  air: { mean: 1.5, swing: 3, warmest: 14, rain: 3, snow: 0.5, cold: [] },
  smoke: { water: 4, from: 3.5, full: 8, fog: 0.4 },
  falls: [],
};
/** A bearing (rad, the climate's convention: x = sin, z = cos) as a unit step. */
export const dirOf = (a) => ({ x: Math.sin(a), z: Math.cos(a) });

// ---- the islands ---------------------------------------------------------------------------------------------------------------
// atlas.js ISLANDS shape { id, name, kind, x, z, r, seed, note }. r is the island's reach: land only within r, its shape (task
// 1.2's generator) is the ground inside 1.25 r and blends into the seabed (seabed.js) by 1.6 r, as terrain.js createField does.
// Islands keep 1.6 r clear of each other and of the region edge (tests/region/north-region.mjs checks). Longfjord's reach is
// large (r 4600, 1.6 r 7.4 km) because the island is long; the water inside it stays seabed.js's (islands/plan.js header).
//
// The extra fields are the layout's word to the generators (task 1.2), read through islands/plan.js:
//   fjordland: axis (bearing from the mouth up the fjord), half and wide (the island's half length and half width, m),
//              fjord { len, width [mouth, head], bend, sill (s of the crest) }, town { s, side, back }, ice { height },
//              top [min, max] (m, the snowy tops), snow (m, the snow line)
//   skerries:  stack { at, dist, rad, top } (Puffin Stack), rocks (how many low rocks), ring [min, max] (m: the rocks keep to it,
//              so Kelp Sound in the middle stays open)
//   both:      wind (the climate's FROM bearing) and floor (the depth the island's slopes reach at their foot; the seabed
//              decides the real depth, see islands/plan.js)
export const ISLANDS = [
  { id: 'north-longfjord', name: 'Longfjord', kind: 'fjordland', x: 500 + A.x, z: -500 + A.z, r: 4600, seed: 1301, wind: CLIMATE.prevailingDir, floor: -30,
    note: 'A long snowy coast cut by a deep fjord, with a glacier at its head and the fishing town of Ravenhithe inside its mouth',
    axis: 2.356, half: 4300, wide: 3000,
    // hanging: valleys that come down to the walls' top and stop there, so the skyline over the water is broken: s and side (+1: the town's shore), w (half
    // width), drop (m under the wall's top at its lip), lean (m along the fjord per m inland)
    fjord: { len: 7000, width: [1200, 600], bend: 300, sill: 220,
      hanging: [{ s: 2050, side: -1, w: 330, drop: 240, lean: 0.35 }, { s: 3650, side: -1, w: 270, drop: 200, lean: -0.2 }, { s: 5650, side: -1, w: 300, drop: 250, lean: 0.3 },
        { s: 2650, side: 1, w: 280, drop: 220, lean: 0.25 }, { s: 4350, side: 1, w: 350, drop: 260, lean: -0.3 }, { s: 5900, side: 1, w: 260, drop: 210, lean: 0.15 }] },
    // Phase 14 (I-13): the outer coast, all of it placed along the coast from the mouth's two headlands (`at`, m; side -1: the south-east
    // coast a ship comes in from, the default; +1: the north-west one), so it moves with the plan. coves { at, r (m), beach (0..1), flat
    // (narrower across the coast than along it under 1, a slot over 1: a geo), way (where in the bay the way up from the beach lies, -0.5 to
    // 0.5) }, rocks off it { at, off (m out from the waterline), r, top }, bays (m: how deep the small bays bite into the coast all along it), the stack off the south-east headland { at, off, r, top } (the
    // landfall mark) and the sea cliffs: on the headlands { reach (m along the coast from the mouth), high [min, max] (m) } and on the points
    // between the coves { points [min, max] (m high), from, to (m along each side: south-east, north-west) }. The north-west coast behind
    // Ravenhithe keeps its shape (the town's ground is the same with the coast and without it: tests/p14/longfjord-coast-node.mjs).
    coast: { bays: 105,
      coves: [{ at: 140, r: 55, flat: 1.3 }, { at: 430, r: 70, flat: 1.2 },   // geos in the south-east headland
        { at: 1250, r: 190, beach: 1, flat: 0.7, way: 0.2 }, { at: 2300, r: 150, flat: 0.9 }, { at: 3350, r: 230, beach: 1, flat: 0.6, way: -0.25 }, { at: 4700, r: 170, beach: 0.6, flat: 0.8 },
        { side: 1, at: 2500, r: 180, beach: 1, flat: 0.7, way: 0.15 }, { side: 1, at: 3500, r: 120, flat: 1 }, { side: 1, at: 4500, r: 210, beach: 0.8, flat: 0.65, way: -0.2 }],
      // (close in, on the coast's own foot: a boat saved off this coast before they stood here is less likely to lie where one is now)
      rocks: [{ at: 1750, off: 50, r: 26, top: 6 }, { at: 1820, off: 78, r: 14, top: 3 }, { at: 2780, off: 62, r: 34, top: 9 }, { at: 4050, off: 48, r: 22, top: 4 },
        { at: 4120, off: 82, r: 16, top: 7 }, { at: 5300, off: 56, r: 30, top: 5 }, { side: 1, at: 2950, off: 58, r: 28, top: 7 }, { side: 1, at: 3060, off: 86, r: 17, top: 4 }],
      stack: { at: 260, off: 92, r: 34, top: 68 },
      // the plateau's tors, knolls of bare split rock with blocks piled on them: s, u (the fjord's frame), r and top (m), blocks (how many the pile has, 7 if not said). The first three are where the
      // great rock piles have stood since the plateau got its rocks.
      tors: [{ s: 3479, u: 1880, r: 95, top: 17, blocks: 26 }, { s: 5308, u: 1526, r: 85, top: 14, blocks: 16 }, { s: 5399, u: -983, r: 80, top: 13, blocks: 16 }, { s: 1500, u: -1250, r: 70, top: 12 },
        { s: 2350, u: 1290, r: 75, top: 13 }, { s: 2700, u: -1500, r: 90, top: 15 }, { s: 4250, u: -1330, r: 65, top: 11 }, { s: 4420, u: 1240, r: 70, top: 13 },
        { s: 6330, u: 1300, r: 80, top: 12 }, { s: 6450, u: -1350, r: 75, top: 14 }],
      cliffs: { reach: 900, high: [160, 260], points: [30, 85], from: [500, 1900], to: [6200, 5600] },
    },
    town: { s: 900, side: 1, back: 150 }, ice: { height: 40 }, top: [400, 700], snow: 220,
    proxyCell: 25 },   // task 3.6: the land proxy's cell (landproxy.js; m): 122,000 triangles in the mirror and the far shadow, not 386,000 at 14 m
  { id: 'north-skerries', name: 'The Skerries', kind: 'skerries', x: -5900 + B_.x, z: 5900 + B_.z, r: 900, seed: 1302, wind: CLIMATE.prevailingDir, floor: -14,
    note: 'Low bare rocks round a kelp sound, with a puffin colony on the stack and seals on the ledges',
    stack: { at: CLIMATE.prevailingDir, dist: 560, rad: 85, top: 55 }, rocks: 8, ring: [380, 760] },
];
const isle = (id) => ISLANDS.find((I) => I.id === id);
const LF = isle('north-longfjord'), SK = isle('north-skerries');
/** A point on a bearing from an island's centre, `d` metres out. */
export const off = (I, a, d) => ({ x: I.x + Math.sin(a) * d, z: I.z + Math.cos(a) * d });

/** The fjord's frame and places (islands/plan.js fjordPlan), and the skerries' (skerryPlan): the same objects the generators read. */
export const FJORD = fjordPlan(LF);
export const SKERRIES = skerryPlan(SK);
// CLIMATE rows that need the fjord's plan (task 3.2): the fjord itself sheltered from the sea's weather (it lies inside the outer
// coast's stormy rings, so it comes last and wins), the cold air off the glacier, and the fall wind from the Ice Wall down past the
// Sill and a kilometre out, about 2.3 times the fair wind in a full surge, from 21:00 to 07:00.
for (const s of [1800, 5400]) { const c = FJORD.at(s, 0); CLIMATE.storminess.push({ x: c.x, z: c.z, r: 2800, k: 0.32 }); }
CLIMATE.air.cold.push({ x: FJORD.iceFront.x, z: FJORD.iceFront.z, r: 4200, k: -4 });
CLIMATE.falls.push({ a: { x: FJORD.iceFront.x, z: FJORD.iceFront.z }, b: { x: FJORD.M.x, z: FJORD.M.z }, width: 950, reach: 1200, k: 1.3, period: 190, hours: [21, 7] });
const at = (s, u) => { const p = FJORD.at(s, u); return { x: p.x, z: p.z }; };

// ---- the wreck -----------------------------------------------------------------------------------------------------------------
// zones.js WRECKS shape { id, type, name, x, z, heading, roll, r, seed }, plus wreck.js (task 2.6) merged over it. A steam trawler
// (the steamer hull) lying across the channel on the inner slope of the Sill, at 25 to 35 m.
const W0 = at(470, 110);
export const WRECKS = [
  { id: 'north-trawler', type: 'steamer', name: 'The steam trawler', x: W0.x, z: W0.z, heading: Math.atan2(FJORD.n.x, FJORD.n.z) + 0.1, roll: 0.22, r: 22, seed: 1303, ...WRECK },
];

// ---- the zones -----------------------------------------------------------------------------------------------------------------
// atlas.js ZONES shape { id, name, kind, x, z, r | rx, rz, rot, note }; later zones win (region.js zoneAt). Kinds are zones.js
// KINDS (open, reef, kelp, deep, wreck, flats); 'deep' darkens the baked water tint, as the basin should be.
const B = at(3800, 0), K = SKERRIES.sound;
export const ZONES = [
  { id: 'north-basin', name: 'The fjord basin', kind: 'deep', x: B.x, z: B.z, rx: 2700, rz: 260, rot: Math.atan2(FJORD.d.z, FJORD.d.x),
    note: 'Inside the Sill the fjord is 200 to 260 m deep, dark and cold.',
    decorFloor: 60 },   // task 3.6: zones.js dresses its steep walls with outcrops and whips down to 60 m only (a diver's reach and the 25 m visibility)
  { id: 'north-kelp', name: 'Kelp Sound', kind: 'kelp', x: K.x, z: K.z, r: 420,
    note: 'A kelp forest in the sound between the skerries, 6 to 20 m.' },
  { id: 'north-wreck', name: 'The trawler ground', kind: 'wreck', x: WRECKS[0].x, z: WRECKS[0].z, r: 120,
    note: 'A steam trawler on the inner slope of the Sill, 25 to 35 m.' },
];

// ---- the sites -----------------------------------------------------------------------------------------------------------------
// Named places the later tasks build on, with the depth each should have: depth [min, max] in metres below the surface, or
// land: true. island: the site's ground is that island's generator's (task 1.2); the others are the seabed's (seabed.js), even
// inside an island's reach (the fjord's channel and Kelp Sound's bank are seabed.js's; islands/plan.js header).
// tests/region/north-region.mjs checks every one.
const HG = ONE ? { x: -800, z: -6700 } : { x: (FJORD.M.x + SK.x) / 2, z: (FJORD.M.z + SK.z) / 2 };   // (in the one sea: 60 to 70 m of water on the way up from Gullhaven)
export const SITES = {
  sill: { name: 'The Sill', x: FJORD.sill.x, z: FJORD.sill.z, depth: [22, 28] },
  wreck: { name: 'The steam trawler', x: WRECKS[0].x, z: WRECKS[0].z, depth: [25, 35] },
  basin: { name: 'The fjord basin', ...at(3200, 0), depth: [200, 260] },
  packIce: { name: 'The pack ice', ...at(6000, 0), r: 1000, depth: [120, 260] },   // the inner 2 km (tasks 2.2 and 3.3)
  iceWall: { name: 'The Ice Wall', x: FJORD.iceFront.x, z: FJORD.iceFront.z, depth: [40, 120] },   // the water at the glacier's foot
  harbour: { name: 'Ravenhithe anchorage', x: FJORD.harbour.x, z: FJORD.harbour.z, depth: [12, 35] },
  ravenhithe: { name: 'Ravenhithe', x: FJORD.town.x, z: FJORD.town.z, land: true, island: LF.id },
  kelpSound: { name: 'Kelp Sound', x: K.x, z: K.z, r: K.r, depth: [6, 20] },
  puffinStack: { name: 'Puffin Stack', x: SKERRIES.stack.x, z: SKERRIES.stack.z, land: true, island: SK.id },
  herring: { name: 'The Herring Grounds', ...HG, r: 900, depth: [40, 110] },   // humpbacks feed here by day (task 2.3)
};

// ---- the sights ----------------------------------------------------------------------------------------------------------------
// The package's `sights` for photocam.js (regionPlaces): what a landscape picture can be of besides the islands and the wreck.
// { id, name, x, z, y?, r, under? }; an under-water sight without y is aimed 3 m above its ground.
export const SIGHTS = [
  { id: 'ice-wall', name: 'The Ice Wall', x: FJORD.head.x, z: FJORD.head.z, y: 20, r: 260 },
  { id: 'puffin-stack', name: 'Puffin Stack', x: SKERRIES.stack.x, z: SKERRIES.stack.z, y: 30, r: 90, ground: 140 },   // (ground: standing on or off its shore it is the picture, not the Skerries it stands in)
];

// ---- the approaches ------------------------------------------------------------------------------------------------------------
// Harbours a voyage aims for, { id, x, z, name }, in water a keel boat can lie in (4 to 40 m). The skerries' one lies outside
// their reach; the other two are in Longfjord's channel, which is seabed.js's water whatever the generator does.
export const APPROACHES = [
  { id: 'skerries-south', name: 'The Skerries, the south side', ...off(SK, 0.35, SK.r * 1.6 + 150) },
  { id: 'longfjord-mouth', name: 'Longfjord, off the Sill', ...at(-120, 0) },
  { id: 'ravenhithe', name: 'Ravenhithe, the anchorage', x: FJORD.harbour.x, z: FJORD.harbour.z },
];

// ---- the look of the water and the air (regions/north/region.js look) ---------------------------------------------------------------
export const LOOK = {
  // Slate-blue northern water seen from above: darker and greyer than home's (zones.js open water mid #1670b4, reef shallows #2eb2e2);
  // (their red stays close to home's: more of it turns the sea purple under cloud and at dusk, when the palette's own red is up)
  // zones.js PLACE_TINT lays it on the surface by how much of the north's climate rules at a place. kelp: the ground over Kelp Sound.
  tint: { shallow: '#229491', open: '#1d5674', deep: '#0e3048', kelp: '#1e7f88' },
  // Underwater: visibility in metres (dive.js; home keeps VIS, 105 m). colour and absorb (task 1.3: dive.js's water volume
  // and shared.js uwAbs, absorption per metre in red, green and blue; home's are 0.14, 0.05, 0.016). temp (degrees C) is task
  // 1.6's: coldwater.js chills a swimmer by it (home, the open sea and the coral chain set none).
  // The visual pass (Phase 13): cold and green-grey but clear in daylight, a sunny dive in a northern kelp forest. colour is a
  // multiplier on home's blue water (colour / PALETTE.mid), so it reads greener as a hex than the water looks: in the fjord basin
  // at 15 m (zones.js 'deep') it gives a dark teal-grey, and Kelp Sound's own `water` (kelp.js) takes out the extra green that
  // zones.js's kelp kind adds there. absorb keeps some red to 10 m (home 0.14), so the kelp reads brown and gold, not olive;
  // blue goes about as fast as green (green-grey, not blue, with depth). vis 60: cold water is clear water, and the Kenwyn, 28 m down,
  // is seen as a ship and not as a shadow (35, and half as much again taken by the depth before the second visual pass).
  water: { vis: 60, colour: '#2fadb0', absorb: [0.1, 0.021, 0.022], temp: 4 },
  haze: {   // horizon.js ISLE_AIR shape, by island id
    'north-longfjord': { tint: '#e4eaee', mist: 0.34, height: 140 },   // cold pale air along the walls
    'north-skerries': { tint: '#dde5e9', mist: 0.3, height: 18 },      // spray and sea smoke over the low rocks
  },
};
