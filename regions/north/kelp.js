// Tidewright: Kelp Sound's forest (Phase 13; docs/PHASE13.md section 7, task 2.1). life.js hands it on as `pkg.life.kelp`;
// kelpforest.js section 6 grows it (regionKelpField and the region forest), and sealife.js lists its clearings as the region's
// kelp sites. Data only; no home-bound import.
//
// Shape (region-local metres; every key but zones may be left out):
//   zones      [{ id, x, z, r, depth: [min, max] }]  where the forest grows: inside r (thinning over `edge` m inside it) and between
//              min and max metres deep (soft at both ends). Here the 'north-kelp' zone of layout.js, on Kelp Sound's bank.
//   edge       m over which the forest thins out to a zone's edge (140)
//   density    0..1, how thick the forest is at its thickest; clump { scale, lo, hi }: the patches (noise per metre and the
//              smoothstep window that turns it into thick and thin ground)
//   clearings  [{ id, x, z, r }]  open sand rooms in the forest (the sunbeams find them; sealife.js SITES.kelp)
//   slot       m between plant places (one plant at most per slot); salt: the cells' seed
//   plants     { oarweed: share of oarweed (the rest sugar kelp), height: { oarweed: [min, max], sugar: [min, max] } } in metres
//   lod        [near, mid, far] m: full plants, lighter ones, the far stalks (64 m covers the north's 35 m of visibility)
//   look       colours: stipeLo/Hi, bladeLo/Hi (oarweed), sugarLo/Hi/Edge, epiphyte, epiphyte2 (the red weed on the stipes), hold,
//              rock, crust (the pink coralline crust on the stones), urchin { body, tip }, crab { shell, leg, claw }, seal { back, belly, spot }
//   life       the forest's own animals: 'crab' (spider crabs on the oarweed stipes), 'urchin' (green urchins round the
//              stones), 'seal' (a harbour seal or two through the stalks now and then). The fish are the region's own species
//              in the kelp zone (sealife.js).
//   water      [r, g, b]: the water seen in the forest, scaled channel by channel on top of the region's look.water, as far as
//              zones.js's kelp-zone weight reaches the lens (zones.js tints a kelp zone for home's warm green kelp water; this
//              takes it back to the region's own). Left out: unchanged
//   shade      how much darker the water is under a full canopy (0.3, home's)
import { ZONES } from './layout.js';

const Z = ZONES.find((q) => q.id === 'north-kelp');
const at = (dx, dz) => ({ x: Z.x + dx, z: Z.z + dz });

export const KELP = {
  zones: [{ id: Z.id, x: Z.x, z: Z.z, r: Z.r, depth: [6, 20] }],
  edge: 140,
  density: 0.95,
  clump: { scale: 0.022, lo: 0.12, hi: 0.5 },
  clearings: [
    { id: 'hall', ...at(-90, 40), r: 15 },      // the biggest, near the middle of the sound
    { id: 'east', ...at(150, -80), r: 10 },
    { id: 'north', ...at(30, -190), r: 9 },
    { id: 'south', ...at(-40, 200), r: 11 },
    { id: 'west', ...at(-210, -110), r: 8 },
  ],
  slot: 2.1,
  salt: 47,
  plants: { oarweed: 0.68, height: { oarweed: [1.8, 3.4], sugar: [2.4, 4.4] } },
  lod: [18, 40, 64],
  // Brown and golden, not home's giant kelp: the north's green-grey water takes some red out with depth, so these are redder
  // than the plants' real colour to read golden brown at 10 m (the visual pass; the near plants warm, the far ones olive-brown).
  look: {
    stipeLo: '#563016', stipeHi: '#8a4c26', bladeLo: '#743c16', bladeHi: '#c86a28', sugarLo: '#843f1a', sugarHi: '#d07a32', sugarEdge: '#e09448',
    epiphyte: '#b04a52', epiphyte2: '#8a6a38', hold: '#40321e', rock: '#9a9c92', crust: '#c8909a',
    urchin: { body: '#5e7434', tip: '#8a9c52' }, crab: { shell: '#8a4e2c', leg: '#a8683e', claw: '#b4744a' }, seal: { back: '#7c7d78', belly: '#b2ada0', spot: '#3c3e3c' },
  },
  life: ['crab', 'urchin', 'seal'],
  // The water in the sound: zones.js's kelp kind makes it pea green; this brings it back to the north's blue-green-grey
  // (region.js look.water). A light shade: the plants stand 2 to 4 m tall on the bank, so there is no real canopy overhead.
  water: [1.42, 0.69, 1.33],
  shade: 0.18,
};
