// Tidewright: one connected sea, the ROUGH version behind ?oneworld=1 (the plan's phase 2, first stage). Data and pure helpers
// only: where the far islands lie in the one sea, how the climate blends by place, and the open crossings between them.
// Without the flag nothing here changes the game: ONE is false and every hook that reads it takes its old road.
//
// The frame: one sea in home metres (ORIGIN stays at 0, 0). A far island keeps the package metres it was made in; PLACE says how far
// each is moved: sea = package metre + PLACE[id]. That is the only table of positions (one layout source of truth), and
// oneworld-land.js moves the ground, the seabed, the built islands and their zones by it. Nothing is rotated: every bearing in a
// package (the Gate, the fjord's axis, the wind sides, building headings) stays as it was made.
import { ISLANDS as CORAL_ISLANDS, ZONES as CORAL_ZONES, WRECKS as CORAL_WRECKS, LONG_REEF } from './regions/coral/layout.js';
import { ISLANDS as NORTH_ISLANDS, ZONES as NORTH_ZONES, WRECKS as NORTH_WRECKS, CLIMATE as NORTH_CLIMATE, FJORD, SKERRIES } from './regions/north/layout.js';

const flag = () => {
  if (globalThis.TW_ONEWORLD != null) return !!globalThis.TW_ONEWORLD;   // node scripts
  try { return new URLSearchParams(location.search).get('oneworld') === '1'; } catch (e) { return false; }
};
export const ONE = flag();

/** Metres each far island is moved from its package's own metres to its place in the one sea. */
export const PLACE = {
  'coral-ringwater':  { x: 10550, z: 400 },     // centre (9050, 700); its Long Reef, wall and wreck go with it
  'coral-shearwater': { x: 10000, z: -600 },    // centre (6000, 4200), 3.4 km off Ringwater's rim (4.6 in its package, and 3.9 in the first try: too long a beat to the Gate)
  'north-longfjord':  { x: 1040,  z: -10490 },  // centre (1540, -10990), the mouth at (-1500, -7950)
  'north-skerries':   { x: 2200,  z: -12400 },  // centre (-3700, -6500), 2.3 km off Longfjord's coast instead of 4.8 km off its mouth
};
export const PARTS = { coral: ['coral-ringwater', 'coral-shearwater'], north: ['north-longfjord', 'north-skerries'] };
export const placeOf = (id) => PLACE[id] || { x: 0, z: 0 };
/** An atlas record (an island, a zone, a wreck: anything with x and z) moved with part `id`. */
export const moved = (o, id) => { const P = placeOf(id); return { ...o, x: o.x + P.x, z: o.z + P.z }; };
/** Which island a package zone or wreck goes with. */
export const partOf = (id) => ({ 'north-kelp': 'north-skerries' }[id] || (id.startsWith('coral') ? 'coral-ringwater' : 'north-longfjord'));

export const FAR_ISLANDS = [...CORAL_ISLANDS, ...NORTH_ISLANDS].map((I) => ({ ...moved(I, I.id), part: I.id, src: I }));
export const FAR_ZONES = [...CORAL_ZONES, ...NORTH_ZONES].map((Z) => moved(Z, partOf(Z.id)));
export const FAR_WRECKS = [...CORAL_WRECKS, ...NORTH_WRECKS].map((W) => moved(W, partOf(W.id)));

// ---- places a boat sails to and from (water, outside the shallows; tests and the crossing table) -------------------------------
const P = (id, x, z) => ({ x: x + PLACE[id].x, z: z + PLACE[id].z });
export const HARBOURS = {
  gullhaven: { x: -1330, z: -2760, name: 'Gullhaven' }, stillwater: { x: -4080, z: -2350, name: 'Stillwater Rock' },
  cays: { x: 4300, z: 250, name: 'Lantern Cays' }, tangle: { x: 3000, z: 2900, name: 'Tangle Isles' },
  whalebone: { x: 1200, z: 5250, name: 'Whalebone' }, palmring: { x: 2400, z: -1650, name: 'Palm Ring' },
  ravenhithe: { ...P('north-longfjord', FJORD.harbour.x, FJORD.harbour.z), name: 'Ravenhithe' },
  skerries: { ...P('north-skerries', SKERRIES.sound.x + 900, SKERRIES.sound.z + 1000), name: 'The Skerries' },
  mouth: { ...P('north-longfjord', FJORD.at(-120, 0).x, FJORD.at(-120, 0).z), name: 'Longfjord, off the Sill' },
};

// ---- climate by place ----------------------------------------------------------------------------------------------------------------
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const coastOf = (x, z) => { const O = PLACE['north-longfjord']; return FJORD.coast(x - O.x, z - O.z); };
const RW = FAR_ISLANDS.find((I) => I.id === 'coral-ringwater'), SW = FAR_ISLANDS.find((I) => I.id === 'coral-shearwater'), SK = FAR_ISLANDS.find((I) => I.id === 'north-skerries');
/** Metres from the shores of each far part (0 on or inside them). */
export function partDistance(x, z) {
  return { north: Math.max(0, Math.min(coastOf(x, z), Math.hypot(x - SK.x, z - SK.z) - 760)),
    coral: Math.max(0, Math.min(Math.hypot(x - RW.x, z - RW.z) - RW.src.rim, Math.hypot(x - SW.x, z - SW.z) - 260, Math.max(Math.abs(x - (LONG_REEF.x + PLACE['coral-ringwater'].x)) - 400, Math.abs(z - PLACE['coral-ringwater'].z) - LONG_REEF.z1))) };
}
export const BELT = { north: [700, 2900], coral: [500, 2300] };   // m off the shore: all of the far climate inside the first, none past the second
/** How much of each climate rules at a place: { home, coral, north }, summing to 1. */
export function climateAt(x, z, out = { home: 1, coral: 0, north: 0 }) {
  const d = partDistance(x, z);
  out.north = 1 - sm(BELT.north[0], BELT.north[1], d.north); out.coral = (1 - sm(BELT.coral[0], BELT.coral[1], d.coral)) * (1 - out.north);
  out.home = 1 - out.north - out.coral; return out;
}
/** The fog bank of the cold current: 0..1, thickest where the two waters meet (half way through the north's belt), none at either shore. */
export function currentFog(x, z) { const w = climateAt(x, z).north; return Math.pow(4 * w * (1 - w), 1.5); }
// The wind the boats really sail in is ocean.js WIND_DIR, 0.8 rad TOWARD, so it blows FROM 3.94 (about north-west) in every region
// today; atlas CLIMATE.prevailingDir (1.2 at home, 1.6 on the coral chain) only sets the drift of the fronts and where things are sited.
export const HOME_FROM = 0.8 + Math.PI;
const wrap = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
/** The steady wind at a place (rad, FROM): today's wind over the home sea and the coral chain, turning 60 degrees to the north's own
 *  west-south-westerly up the fjord. Turned by the shorter way round, never averaged as vectors. */
export function prevailingAt(x, z) { return HOME_FROM + wrap(NORTH_CLIMATE.prevailingDir - HOME_FROM) * climateAt(x, z).north; }
