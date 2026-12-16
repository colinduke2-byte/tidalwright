// Tidewright: the cold north's life table (Phase 13; docs/PHASE13.md section 7). Task 1.1 wrote the stub; task 1.4 fills `species`
// and `birds`, task 2.3 the big animals. Data only; no home-bound import.
//
// Shape (region.js life(), the package contract's life: { species, birds, pelagicSpots, schools }):
//   species       a list of species group names or ids (species/index.js speciesSet) that decides what spawns, bites, sells and is
//                 listed here: the northern group (species/north.js NORTH) and the cold species the home catalogue already has
//   birds         the bird ids of the north (birds.js ids), most numerous first. NOT YET IN birds.js: 'eider' (common eider) and
//                 'seaeagle' (white-tailed eagle); task 2.3, which touches birds.js for the colony, adds them. A reader must skip an
//                 id it does not know (birds.js does not read this yet).
//   pelagicSpots  [{ id, x, y, z, r, life: { bait } }]  landmarks.js lifeSpots shape, region-local metres
//   schools       null, or the schools table (schools.js)
//   kelp          kelp.js KELP (task 2.1 reads `pkg.life.kelp`)
// Task 2.3 may add its own keys beside these (for example the humpbacks' hours at the Herring Grounds, the orcas' pass, the
// seal ledges and the colony on Puffin Stack); layout.js SITES and SKERRIES name the places.
// Warm-water, reef and Caribbean species are left out, so they do not spawn, bite or sell here; the northern group is out of every
// other list, so northern species stay in the north.
import { KELP } from './kelp.js';

export const SPECIES = [
  'north',
  // already in the catalogue: the cold fish of the kelp and the open water
  'atlanticcod', 'pollack', 'herring', 'atlmackerel', 'deepredfish', 'lingcod',
  // mammals (watched, never taken)
  'seal', 'porpoise', 'orca', 'humpback',
];
export const BIRDS = ['puffin', 'guillemot', 'kittiwake', 'gannet', 'eider', 'seaeagle'];
export const LIFE = { species: SPECIES, birds: BIRDS, pelagicSpots: [], schools: null, kelp: KELP };

// ---- Phase 13 task 2.3: the big animals --------------------------------------------------------------------------------------------
// Keys of task 2.3 only, set on LIFE here so the lines above stay task 1.4's. Region-local metres; every place comes from layout.js
// SITES, its FJORD and SKERRIES plans, or the skerries generator's own ledges, so it is where the ground was built. The modules that
// read them are generic (encounters.js and birds.js); the schedules are functions of the game day and hour only, read on the host's
// day in co-op (net.js sharedDay), so every player sees the same feeding and the same pass at the same time and place.
//   bubbleNet   encounters.js: humpbacks bubble-net feeding at the Herring Grounds. The day `hours` [from, to) are cut into bouts
//               `every` game hours apart; each bout happens with `chance` (seeded by the day and the bout), starting within the
//               first `jitter` of its slot at a seeded spot inside `r * spot` of the grounds' centre. A player within `reach` m of
//               the spot (aboard, swimming or diving) when it starts sees it: the ring of bubbles, the lunge, the gulls.
//   orcaPass    encounters.js: an orca pod passing through Longfjord along `path` (the fjord's centre line, from outside the mouth to
//               the edge of the pack ice) at `speed` m/s, on a day with `chance`, starting at a seeded hour in `hours`, inward or
//               outward. A player within `reach` m of the pod sees it.
//   haulouts    encounters.js: harbour and grey seals hauled out on the Skerries' seal ledges by day (`hours`); a player within
//               `reach` m of a ledge sees them; they slip into the water when someone comes close and haul out again after.
//   encounters  the sights' names and the lines said the first time (encounters.js reads these beside its own ENCOUNTERS).
//   colonies    birds.js: Puffin Stack's colony (its birds from BIRDS above, how each lives there in COLONY_HOW) and the
//               white-tailed eagles soaring over the fjord's walls.
//   seaBirds    birds.js: the sea birds of the north (no boobies or frigatebirds): the work mix over bait balls and bubble nets,
//               the high bird (a skua, robbing the kittiwakes), the boat's followers, the rafts (eiders), the dusk flights.
import { SITES, ISLANDS, FJORD, SKERRIES } from './layout.js';
import { skerries } from './islands/skerries.js';

const LF = ISLANDS.find((I) => I.id === 'north-longfjord'), SK = ISLANDS.find((I) => I.id === 'north-skerries');

LIFE.bubbleNet = {
  id: 'herring-grounds', name: SITES.herring.name, x: SITES.herring.x, z: SITES.herring.z, r: SITES.herring.r,
  hours: [6.5, 17.5], every: 1.5, jitter: 0.3, chance: 0.7, spot: 0.6, reach: 700, whales: [3, 5], seed: 1331,
};
// the centre line from 1.2 km outside the mouth to 600 m short of the pack ice (layout.js SITES.packIce: the inner 2 km)
const PATH = [];
for (let s = -1200; s <= FJORD.len - 2600; s += 200) { const p = FJORD.at(s, 0); PATH.push({ x: p.x, z: p.z }); }
LIFE.orcaPass = { path: PATH, speed: 3.4, chance: 0.6, hours: [5, 19], reach: 650, pod: 5, seed: 1332 };

const LEDGES = skerries(SK).ledges;
LIFE.haulouts = {
  hours: [5, 21], reach: 380,
  ledges: LEDGES.map((L, i) => ({ id: `seal-ledge-${i}`, islet: L.islet, x: L.x, z: L.z, r: L.r, heading: L.heading,
    harbour: [4, 3, 5][i % 3], grey: [1, 2, 0][i % 3] })),
};

// Text the player reads (Colin to see before merge): the encounters' names, hints and first lines.
LIFE.encounters = [
  { id: 'bubblenet', name: 'Humpbacks bubble-net feeding', species: 'humpback',
    hint: 'On the Herring Grounds by day, watch for a ring of bubbles on the water.',
    first: 'A ring of bubbles is rising on the water. The humpbacks are herding the herring inside it. Watch the middle.' },
  { id: 'orcas', name: 'Killer whales in the fjord', species: 'orca',
    hint: 'Now and then a pod of killer whales passes up or down Longfjord.',
    first: 'Killer whales are passing through the fjord. The tall fin is the bull. Keep clear and let them by.' },
  { id: 'seals', name: 'Seals on the ledges', species: 'seal',
    hint: 'Seals haul out on the low rocks of the Skerries by day.',
    first: 'Harbour and grey seals are hauled out on the ledge. Come in slowly or they will slip into the water.' },
];

// How each bird of BIRDS lives on Puffin Stack: puffins in burrows on the turf cap and whirring round the stack, guillemots and
// kittiwakes on the cliff ledges, gannets fishing off it. Birds of BIRDS not named here do not nest on the stack.
export const COLONY_HOW = {
  puffin: [{ how: 'nest', n: 14, chick: 0.3, call: 'puffin' }, { how: 'flock', n: 12, call: 'puffin' }],
  guillemot: [{ how: 'ledge', n: 16, chick: 0.4, call: 'guillemot' }],
  kittiwake: [{ how: 'ledge', n: 10, chick: 0.5, call: 'kittiwake' }],
  gannet: [{ how: 'fish', n: 4 }],
};
// The crowd that makes the stack read as a seabird cliff from a boat (birds.js colonyCrowd): rock ledges on `tiers` (metres up the
// cliff) with lines of guillemots and kittiwakes on nests, white-washed rock under them, puffins on the turf rim by their burrows,
// and `air` birds wheeling round the stack and flying out to sea and back. One mesh for the cliff, one for the air.
const CROWD = { rad: SKERRIES.stack.rad, top: SKERRIES.stack.top, tiers: [9, 14, 19, 24, 29, 34, 39, 44], shelf: 1.4, out: 0.5, scale: 1.8,
  guillemot: 560, kittiwake: 170, puffin: 70, kittiwakeShare: 0.3, air: 260 };
const ST = SKERRIES.stack, wallAt = (s, side) => FJORD.at(s, side * (FJORD.halfW(s) + 60));
LIFE.colonies = [
  { id: 'puffin-stack', island: SK.id, x: ST.x, z: ST.z, th: Math.atan2(ST.x - SK.x, ST.z - SK.z), cx: SK.x, cz: SK.z, seed: 1333,
    birds: BIRDS.flatMap((id) => (COLONY_HOW[id] || []).map((b) => ({ id, ...b }))), crowd: CROWD },
  // white-tailed eagles over the walls: one pair over the wall across from Ravenhithe, one bird over the middle reach
  { id: 'fjord-eagles-mouth', island: LF.id, ...wallAt(1100, -1), th: 0, cx: LF.x, cz: LF.z, seed: 1334,
    birds: [{ id: 'seaeagle', how: 'soar', n: 2, r: 320, above: 90 }] },
  { id: 'fjord-eagles-reach', island: LF.id, ...wallAt(3600, 1), th: 0, cx: LF.x, cz: LF.z, seed: 1335,
    birds: [{ id: 'seaeagle', how: 'soar', n: 1, r: 360, above: 110 }] },
];
LIFE.seaBirds = {
  work: ['kittiwake', 'gull', 'kittiwake', 'gannet', 'gull', 'kittiwake', 'gannet', 'gull'], high: 'skua',
  follow: [['gull', 'stern'], ['kittiwake', 'stern'], ['gull', 'stern']], near: [['gull', 'stern'], ['gull', 'stern'], ['kittiwake', 'stern']],
  raft: ['eider', 'eider', 'eider', 'guillemot', 'eider'], skim: null, commute: ['kittiwake', 'guillemot', 'puffin'],
};
