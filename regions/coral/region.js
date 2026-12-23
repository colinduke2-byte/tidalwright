// Tidewright: the far coral chain (Phase 12, task 1.1; docs/PHASE12.md sections 1 and 4). Region id `coral`, about 119 km from
// home: the great atoll Ringwater with its lagoon village Brightwater, the Long Reef and its drop-off the Blue Edge, and the
// small high island Shearwater Isle.
//
// The package in the shape of the contract at the top of region.js and of regions/test/region.js, in region-local metres (the
// loader shifts the origin to `at` before it builds). Its parts live in small files, one owner each, so this file is not edited
// again after wave 1:
//   layout.js   islands, zones, wrecks, climate, sites, approaches (1.1)      seabed.js  the floor, the Blue Edge, the blend (1.1)
//   life.js     species and big animals (1.4, 2.2)                           people.js and trade.js  Brightwater (2.3, 2.4)
//   recipes.js and discs.js (2.5)                                           story.js and wreck.js (2.6)
//   islands/    the ringatoll and highisle generators (1.2)                  systems.js  install(ctx) (later tasks add theirs)
// Nothing in regions/coral/ imports a home-bound module (regions/modules.js); tests/region/coral-region.mjs checks.
import { gardenWarm } from './garden.js';
import { groveWarm } from './grove.js';
import { roomMaterial } from '../../town-rooms.js';
import * as THREE from 'three';
import { mats } from '../../shore.js';
import { makeToonMaterial } from '../../shared.js';
import { kitWarm } from '../../boatkit.js';   // global: the boat kit's and the character rigs' programs (task 1.7)
import { AT, HALF, ISLANDS, ZONES, CLIMATE, WRECKS, SITES, SIGHTS, APPROACHES, LOOK } from './layout.js';
import { seabed } from './seabed.js';
import { LIFE } from './life.js';
import { PEOPLE } from './people.js';
import { TRADE } from './trade.js';
import { RECIPES } from './recipes.js';
import { DISCS } from './discs.js';
import { STORY } from './story.js';
import { lightsWarm } from './village-lights.js';

// The island generators (task 1.2), the islands/ contract: shape, build, buildFar. A generator module may also export
// warm() -> [materials]: the loader fetches the kinds before it asks for warm(), so their own materials join the list below.
const loaded = {};

// Programs the chain is the first to draw that no package part lists (task 3.4b; hitch-path --coral --check found them): the
// boat's damage decal (damage.js buildDecals: a stock transparent lambert with a map, drawn once the hull is scuffed on the
// reef, as on the run in through the lagoon), Brightwater's work props (folk-acts.js: a toon material with key 'folk-props',
// instanced, vertex-coloured) and the coconuts drifting off the chain's shores (encounters.js makeCoconuts: toon, key
// 'enc-coconut', instanced). All are stock or shared.js materials with no shader of their own, so a lookalike links the very
// program the real one uses. Made once and kept (a disposed material would release its program).
let extra = null;
function warmExtra() {
  if (extra) return extra;
  const tex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, THREE.RGBAFormat); tex.needsUpdate = true;
  // a Mesh, not a bare material: the warmer would also link an instanced variant no decal uses (the decal receives no shadow)
  const decal = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.44), new THREE.MeshLambertMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  decal.name = 'coral-warm-decal';
  extra = [decal, makeToonMaterial({ vertexColors: true, key: 'folk-props' }), makeToonMaterial({ key: 'enc-coconut' })];
  return extra;
}
const kind = (k, f) => () => f().then((m) => { loaded[k] = m; return m; });
const KINDS = {
  ringatoll: kind('ringatoll', () => import('./islands/ringatoll.js')),
  highisle: kind('highisle', () => import('./islands/highisle.js')),
};

export default {
  id: 'coral', name: 'The far coral chain', version: 1,
  at: AT, half: HALF,
  atlas: { islands: ISLANDS, zones: ZONES, climate: CLIMATE, wrecks: WRECKS },
  kinds: KINDS,
  seabed,
  look: {
    ...LOOK,   // the water's colour and how far you see in it, and each island's air (layout.js: the one connected sea blends them by place)
    sky: null,   // the home sky
    // Landfall cumulus: the cloud that stands over land and shows an island before it lifts above the horizon.
    landfall: ISLANDS.map((I) => (I.kind === 'ringatoll'
      ? { id: I.id, x: I.x, z: I.z, r: I.rim * 1.2, base: 650, top: 1500 }
      : { id: I.id, x: I.x, z: I.z, r: I.r * 3, base: 550, top: 2100 })),
  },
  life: LIFE,
  people: PEOPLE, story: STORY, discs: DISCS, recipes: RECIPES,
  trade: TRADE,    // (not in region.js's contract yet: task 2.4 reads it)
  sites: SITES,    // named places with their depths (layout.js); later tasks and the tests read them
  sights: SIGHTS,  // what the camera can picture besides the islands and the wreck (photocam.js regionPlaces; task 3.6)
  approaches: APPROACHES,
  systems: () => import('./systems.js'),
  // The generators share the shore kit's materials (shore.js mats()); a kind's own warm() adds what it draws besides.
  warm: () => [
    ...Object.values(mats()).filter((m) => m && m.isMaterial),
    ...Object.values(loaded).flatMap((m) => (typeof m.warm === 'function' ? m.warm() : [])),
    ...warmExtra(),
    ...lightsWarm(),   // Brightwater's lights (P14 S-02): the glow, the fire's flame and the far points
    ...groveWarm(),   // the motu's undergrowth (grove.js)
    ...gardenWarm(),   // the sea floor's fans, grass and lettuce coral (garden.js)
    roomMaterial(),   // the rooms (rooms.js)
    ...kitWarm({ boats: ['outrigger'], rigs: [{ ...PEOPLE[0].look, age: PEOPLE[0].age, kit: false }] }),   // the near outrigger and a village person's rig
  ],
};
