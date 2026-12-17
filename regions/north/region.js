// Tidewright: the cold north (Phase 13, task 1.1; docs/PHASE13.md sections 3 and 5). Region id `north`, about 132 km north of
// home: Longfjord, a long snowy coast cut by a deep fjord with the Sill at its mouth and the Ice Wall at its head, the fishing
// town of Ravenhithe inside the mouth, and the Skerries off it with Kelp Sound and Puffin Stack.
//
// The package in the shape of the contract at the top of region.js and of regions/coral/region.js, in region-local metres (the
// loader shifts the origin to `at` before it builds). Its parts live in small files, one owner each, so this file is not edited
// again after wave 1:
//   layout.js   islands, zones, wreck, climate, sites, sights, approaches (1.1, 1.2; CLIMATE rows 3.2)
//   seabed.js   the floor: the coast shelf, the fjord's trough, the Sill, Kelp Sound's bank, the blend (1.1)
//   islands/    the fjordland and skerries generators and plan.js (1.2)   life.js  species, birds, big animals (1.4, 2.3)
//   kelp.js     Kelp Sound's forest, as life.kelp (2.1)                    ice.js   bergs, the front, the pack (2.2, 3.3)
//   people.js and town.js  Ravenhithe (2.4)                               trade.js and recipes.js (2.5)
//   story.js, wreck.js and discs.js (2.6)                                 boats.js  the town boats (2.7)
//   systems.js  install(ctx) (later tasks add theirs)
// Nothing in regions/north/ imports a home-bound module (regions/modules.js); tests/region/north-region.mjs checks.
import * as THREE from 'three';
import { mats } from '../../shore.js';
import { AT, HALF, ISLANDS, ZONES, CLIMATE, WRECKS, SITES, SIGHTS, APPROACHES } from './layout.js';
import { seabed } from './seabed.js';
import { LIFE } from './life.js';
import { PEOPLE } from './people.js';
import { TOWN } from './town.js';
import { TRADE } from './trade.js';
import { RECIPES } from './recipes.js';
import { DISCS } from './discs.js';
import { STORY } from './story.js';
import { ICE } from './ice.js';
import { BOATS } from './boats.js';
import { kitWarm } from '../../boatkit.js';   // global: the boat kit's programs (task 1.7), for the town's fjord boats (2.7)
import { encounterNorthWarm } from '../../encounters.js';   // generic: the lunging humpbacks' model and the bubble net's water (2.3)
import { colonyWarm } from '../../birds.js';                 // generic: Puffin Stack's crowd on the ledges and in the air (2.3)

// The island generators (task 1.2), the islands/ contract: shape, build, buildFar. A generator module may also export
// warm() -> [materials]: the loader fetches the kinds before it asks for warm(), so their own materials join the list below.
const loaded = {};
const kind = (k, f) => () => f().then((m) => { loaded[k] = m; return m; });
const KINDS = {
  fjordland: kind('fjordland', () => import('./islands/fjordland.js')),
  skerries: kind('skerries', () => import('./islands/skerries.js')),
};
const LF = ISLANDS.find((I) => I.kind === 'fjordland');
// The boat's damage decal (task 3.6, second pass): damage.js buildDecals draws a scuff as a stock transparent lambert with a map once
// the hull is scuffed, which in the north is the first bump on a floe or a berg (3.3, 2.2); hitch-path --north --check found its
// program linked after the warm, in the pack. A lookalike as the coral chain's (regions/coral/region.js warmExtra): a Mesh, not a
// bare material (the decal is not instanced and receives no shadow), made once and kept (a disposed material would release its program).
let decal = null;
function decalWarm() {
  if (!decal) {
    const tex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, THREE.RGBAFormat); tex.needsUpdate = true;
    decal = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.44), new THREE.MeshLambertMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    decal.name = 'north-warm-decal';
  }
  return [decal];
}

export default {
  id: 'north', name: 'The cold north', version: 1,
  at: AT, half: HALF,
  atlas: { islands: ISLANDS, zones: ZONES, climate: CLIMATE, wrecks: WRECKS },
  kinds: KINDS,
  seabed,
  look: {
    // Far plane (metres) at least this: Longfjord is 7 km long and the default (fog far + 1500, about 4.6 km) clips the far water.
    // world.js extendView reads it; depth precision is set by the near plane (0.5 m), so a longer far plane costs nothing visible.
    viewFar: 9000,
    // Green-grey northern water: darker and greener than home's (zones.js open water mid #1670b4, reef shallows #2eb2e2).
    // (No module reads look.tint yet: the surface takes zones.js's tint by zone kind. Kept as the package's stated look.)
    tint: { shallow: '#4f8a80', open: '#2a5c63', deep: '#163942' },
    // Underwater: visibility in metres (dive.js; home keeps VIS, 105 m). colour and absorb (task 1.3: dive.js's water volume
    // and shared.js uwAbs, absorption per metre in red, green and blue; home's are 0.14, 0.05, 0.016). temp (degrees C) is task
    // 1.6's: coldwater.js chills a swimmer by it (home, the open sea and the coral chain set none).
    // The visual pass (Phase 13): cold and green-grey but clear in daylight, a sunny dive in a northern kelp forest. colour is a
    // multiplier on home's blue water (colour / PALETTE.mid), so it reads greener as a hex than the water looks: in the fjord basin
    // at 15 m (zones.js 'deep') it gives a dark teal-grey, and Kelp Sound's own `water` (kelp.js) takes out the extra green that
    // zones.js's kelp kind adds there. absorb keeps some red to 10 m (home 0.14), so the kelp reads brown and gold, not olive;
    // blue goes a little faster than green (green-grey, not blue, with depth). vis 35: the forest 8 m down reads from 3 m.
    water: { vis: 35, colour: '#6ab87e', absorb: [0.1, 0.05, 0.06], temp: 4 },
    haze: {   // horizon.js ISLE_AIR shape, by island id
      'north-longfjord': { tint: '#e4eaee', mist: 0.34, height: 140 },   // cold pale air along the walls
      'north-skerries': { tint: '#dde5e9', mist: 0.3, height: 18 },      // spray and sea smoke over the low rocks
    },
    // The northern lights (task 3.2 reads it through events.js's sky): the odds of the lights on a clear night. Otherwise the home sky.
    sky: { aurora: 0.6 },
    // Landfall cloud: the snow-capped bank that stands over the walls and shows the coast before it lifts above the horizon. The
    // skerries are too low to raise one.
    landfall: [{ id: LF.id, x: LF.x, z: LF.z, r: LF.r * 1.1, base: 500, top: 1900, snow: true }],
  },
  life: LIFE,
  people: PEOPLE, story: STORY, discs: DISCS, recipes: RECIPES,
  trade: TRADE,     // Ravenhithe's stall and boat shed (2.5)
  town: TOWN,       // Ravenhithe's buildings and its fires, the warm-up places (2.4; coldwater.js reads the fires)
  ice: ICE,         // the bergs, the Ice Wall's calving and the pack (2.2, 3.3)
  boats: BOATS,     // the town boats (2.7)
  sites: SITES,     // named places with their depths (layout.js); later tasks and the tests read them
  sights: SIGHTS,   // what the camera can picture besides the islands and the wreck (photocam.js regionPlaces)
  approaches: APPROACHES,
  systems: () => import('./systems.js'),
  // The generators share the shore kit's materials (shore.js mats()); a kind's own warm() adds what it draws besides.
  warm: () => [
    ...Object.values(mats()).filter((m) => m && m.isMaterial),
    ...Object.values(loaded).flatMap((m) => (typeof m.warm === 'function' ? m.warm() : [])),
    ...kitWarm({ boats: ['fjordboat'], fine: true }),   // the town boats' near fjord boat (2.7), in the kit's fine steps as the boats build her (3.6)
    ...encounterNorthWarm(), ...colonyWarm(),   // the big animals (2.3): nothing is compiled when a bout starts or the stack comes near
    ...decalWarm(),   // the hull's scuffs, first drawn on bumping the ice (3.6)
  ],
};
