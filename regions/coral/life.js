// Tidewright: the far coral chain's life table (Phase 12; docs/PHASE12.md section 1). A stub written by task 1.1 so that region.js
// is not edited again: task 1.4 fills `species`, task 2.2 the stations and the big animals. Data only; no home-bound import.
//
// Shape (region.js life(), the package contract's life: { species, birds, pelagicSpots, schools }):
//   species       null: the catalogue by zone kind, as at home; or a list of species group names or ids (species/*) that
//                 decides what spawns, bites, sells and is listed here (task 1.4)
//   birds         null, or the seabird table for the region (birds.js reads the home one while null)
//   pelagicSpots  [{ id, x, y, z, r, life: { bait } }]  landmarks.js lifeSpots shape, region-local metres
//   schools       null, or the schools table (schools.js)
// Task 2.2 may add its own keys beside these (for example stations: [{ id, x, z, depth }] for Manta Rock, and the whale shark
// ground's hours); layout.js SITES names the places.
// The far coral chain's species (task 1.4): the whole far coral group (species/farcoral.js, whatever it holds) and the home
// sea's species that also live on Indo-Pacific reefs and in the open ocean round them. Caribbean, Atlantic, kelp and temperate
// species are left out, so they do not spawn, bite or sell here. Species ids and group names: species/index.js speciesSet.
export const SPECIES = [
  'farcoral',
  // reef fish
  'clownfish', 'bluetang', 'moorishidol', 'lionfish', 'raccoonbutterfly', 'greenchromis', 'coraltrout', 'cleanerwrasse', 'sweetlips',
  'yellowtang', 'unicornfish', 'foxface', 'longnosehawk', 'porcupinefish', 'longhorncowfish', 'cornetfish', 'guineafowlpuffer',
  'mandarinfish', 'reef-puffer', 'reef-boxfish', 'flashlightfish', 'soldierfish', 'flyinggurnard', 'gardeneel', 'seamoth',
  'shrimpfish', 'ghostpipefish', 'batfish', 'glassfish', 'snowflakemoray', 'giantmoray', 'ribboneel', 'seakrait',
  // sharks and rays
  'whitetip', 'tigershark', 'hammerhead', 'zebrashark', 'wobbegong', 'ribbontail', 'guitarfish', 'manta', 'whaleshark',
  // the open ocean and the deep beyond the Edge
  'yellowfin', 'skipjack', 'bigeye', 'narrowbarred', 'gianttrevally', 'bluefintrevally', 'rainbowrunner', 'pilotfish', 'remora',
  'stripedmarlin', 'marlin', 'sailfish', 'spearfish', 'mahi', 'wahoo', 'flyingfish', 'cobia', 'almaco', 'mola', 'oarfish',
  'escolar', 'lancetfish', 'hatchetfish', 'anglerfish', 'viperfish', 'fangtooth', 'nautilus', 'seasnake',
  // invertebrates
  'paintedcrayfish', 'bandedshrimp', 'peacockmantis', 'giantclam', 'tigercowrie', 'geographycone', 'tritontrumpet', 'spanishdancer',
  'chromodoris', 'crownofthorns', 'bluelinckia', 'featherstar', 'pineapplecucumber', 'slatepencil', 'blueringed', 'reefsquid',
  'moonjelly', 'bluedragon', 'tigerprawn',
  // mammals and turtles (watched, never taken)
  'dolphin', 'spinner', 'humpback', 'spermwhale', 'dugong', 'turtle', 'hawksbill', 'loggerhead', 'oliveridley', 'leatherback',
];
export const LIFE = { species: SPECIES, birds: null, pelagicSpots: [], schools: null };

// ---- Phase 12 task 2.2: the big animals ----------------------------------------------------------------------------------------
// Keys of task 2.2 only, set on LIFE here so the line above stays task 1.4's. Region-local metres; every place comes from layout.js
// SITES or the generators' plans (islands/plan.js), so it is where the ground was built. The modules that read them are generic:
//   stations     reef-life.js: a cleaning station on a bommie, mantas circling and waiting their turn, cleaner wrasse on the top
//   lagoons      reef-life.js: lagoon grazing grounds; the turtles graze between `heads` and never leave lagoon water
//   whaleSharks  encounters.js: the feeding grounds and their hours (game hours); odds are per encounter check (every 4 s)
//   sharkPatrols sharks.js: sharks of `kind` (a sharks.js KINDS id) patrolling a line; their beat runs on the game clock, so
//                every player sees each shark at the same place while it patrols
//   colonies     birds.js: a seabird colony on an island's cliffs (nests, a wheeling crowd, boobies fishing off the point)
import { SITES, ISLANDS, crestX, LONG_REEF } from './layout.js';
import { ringPlan, highPlan } from './islands/plan.js';

const RWI = ISLANDS.find((I) => I.id === 'coral-ringwater'), SWI = ISLANDS.find((I) => I.id === 'coral-shearwater');
const RPL = ringPlan(RWI), HPL = highPlan(SWI), M0 = RPL.motu[0];
// a point on the line from the atoll's centre through Brightwater motu, `d` metres inside the motu: the lagoon off the village
const inside = (d) => ({ x: RWI.x + Math.sin(M0.th) * (M0.R - d), z: RWI.z + Math.cos(M0.th) * (M0.R - d) });

LIFE.stations = [
  // Manta Rock: the bommie on the Gate's flank, its top about 9 m down (the generator's plan). r: the crown the cleaners work.
  { id: 'manta-rock', name: SITES.mantaRock.name, x: SITES.mantaRock.x, z: SITES.mantaRock.z, r: 4.5, mantas: 3, seed: 1221 },
];
LIFE.lagoons = [
  // the lagoon 350 m inside Brightwater motu, about 21 m deep: green turtles grazing round the bommies
  { id: 'brightwater-lagoon', name: 'The lagoon off Brightwater', ...inside(350), r: 26, heads: 9, turtles: 3, seed: 1222,
    lagoon: { x: RWI.x, z: RWI.z, r: RPL.R0 - 160 } },   // the water a turtle keeps to (inside the reef flat)
];
LIFE.whaleSharks = {
  hours: [12.5, 17.5],   // the afternoon
  chance: 0.06, cooldown: 900,
  grounds: [
    { id: 'off-the-gate', name: SITES.whaleSharks.name, x: SITES.whaleSharks.x, z: SITES.whaleSharks.z, r: SITES.whaleSharks.r },
    { id: 'the-gate', name: SITES.gate.name, x: SITES.gate.x, z: SITES.gate.z, r: 420 },
  ],
};
// The Blue Edge: the line 240 m out from the Long Reef's crest, over the lip of the wall (the floor 40 to 70 m down there),
// along the length of the Blue Edge zone (its ends taper into the Long Reef's).
const EDGE = [];
for (let z = LONG_REEF.z0 + 1500; z <= LONG_REEF.z1 - 1500; z += 200) EDGE.push({ x: crestX(z) + 240, z });
LIFE.sharkPatrols = [
  { id: 'blue-edge', name: 'The Blue Edge', kind: 'greyreefshark', line: EDGE, n: 11, beat: 700, speed: 1.1, sway: 18, depth: [-8, -22], seed: 1223 },
];
LIFE.colonies = [
  // Shearwater Isle's windward cliffs (the generator's colony bearing), over the cliff tops and the ledges below them
  { id: 'shearwater-colony', island: SWI.id, x: HPL.colony.x, z: HPL.colony.z, th: HPL.colony.th, cx: SWI.x, cz: SWI.z, seed: 1224,
    birds: [
      { id: 'masked', how: 'nest', n: 10, chick: 0.5 },
      { id: 'tropicbird', how: 'ledge', n: 8, chick: 0.4, call: 'tropic' },
      { id: 'noddy', how: 'perch', n: 10, call: 'noddy' },
      { id: 'sooty', how: 'flock', n: 12, call: 'sooty' },
      { id: 'booby', how: 'fish', n: 4 },
    ] },
];

// ---- Phase 13 leak fix: the reef's bottom animals and schools ------------------------------------------------------------------
// critters.js, schools.js and the shark census show only species the region lists (sealife.js livesHere). These are the ones the
// chain has always had from them and keeps: the hand-made kinds (hermit crabs, the octopus, seahorses, the morays, buried rays,
// the cleaning stations, the curious grouper), the bottom species of its reef, wreck and open water, and the sardine bait balls
// with their amberjack and tuna. Listed here and not in SPECIES, so sealife.js, fishing and the prices are as before.
LIFE.critters = [
  'hermitcrab', 'dayoctopus', 'seahorse', 'greenmoray', 'moray', 'stingray', 'cleanershrimp', 'nassaugrouper',
  'spinylobster', 'slipperlobster', 'queenconch', 'longspineurchin', 'cushionstar', 'octopus', 'seacucumber', 'stonecrab',
  'sallylightfoot', 'spidercrab', 'bluelegged', 'combjelly',
  'sardine', 'amberjack', 'tuna',
];
