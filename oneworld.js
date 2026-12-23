// Tidewright: one connected sea. Data and pure helpers: the far islands' records in the sea, how the climate blends by place, and
// which package's look and life rule where.
//
// The frame: home metres, ORIGIN at 0, 0. places.js says how far each far island is moved from the metres it was made in; the packages'
// own layouts already carry that, so everything here is read from them as it stands. Nothing is rotated.
import { ISLANDS as CORAL_ISLANDS, ZONES as CORAL_ZONES, WRECKS as CORAL_WRECKS, LONG_REEF, CLIMATE as CORAL_CLIMATE, LOOK as CORAL_LOOK } from './regions/coral/layout.js';
import { ISLANDS as NORTH_ISLANDS, ZONES as NORTH_ZONES, WRECKS as NORTH_WRECKS, CLIMATE as NORTH_CLIMATE, FJORD, SKERRIES, LOOK as NORTH_LOOK } from './regions/north/layout.js';
import { ONE, PLACE } from './places.js';
export { ONE, PLACE };

export const FAR_ISLANDS = [...CORAL_ISLANDS, ...NORTH_ISLANDS];
export const FAR_ZONES = [...CORAL_ZONES, ...NORTH_ZONES];
export const FAR_WRECKS = [...CORAL_WRECKS, ...NORTH_WRECKS];
/** The regions that lie in the one sea (each a set of look and life tables, not a separate world). */
export const PARTS = { home: 1, coral: 1, north: 1 };
/** The world a region belongs to: the one sea's three answer 'home'; a region apart (the open sea, a test region) its own id. */
export const worldOf = (id) => (ONE && PARTS[id] ? 'home' : id);
/** Which part of the one sea a thing of the layout (an island, zone or wreck id) belongs to; null while the regions are apart. */
export const partOf = (id) => (!ONE ? null : /^(coral|north)-/.test(id) ? id.slice(0, 5) : 'home');
/** The one sea's atlas over the home one: every island, zone, wreck and stormy place. The home entries keep their order and come first. */
export function oneAtlas(A) {
  if (!ONE) return A;
  return { ...A, islands: [...A.islands, ...FAR_ISLANDS], zones: [...A.zones, ...FAR_ZONES], wrecks: [...A.wrecks, ...FAR_WRECKS],
    climate: { ...A.climate, storminess: [...A.climate.storminess, ...CORAL_CLIMATE.storminess, ...NORTH_CLIMATE.storminess],
      air: NORTH_CLIMATE.air, smoke: NORTH_CLIMATE.smoke, falls: NORTH_CLIMATE.falls } };   // (weather.js gives the cold rows by place, by the north's weight)
}

// ---- places a boat sails to and from (water, outside the shallows; tests and the crossing table) -------------------------------
export const HARBOURS = {
  gullhaven: { x: -1330, z: -2760, name: 'Gullhaven' }, stillwater: { x: -4080, z: -2350, name: 'Stillwater Rock' },
  cays: { x: 4300, z: 250, name: 'Lantern Cays' }, tangle: { x: 3000, z: 2900, name: 'Tangle Isles' },
  whalebone: { x: 1200, z: 5250, name: 'Whalebone' }, palmring: { x: 2400, z: -1650, name: 'Palm Ring' },
  ravenhithe: { x: FJORD.harbour.x, z: FJORD.harbour.z, name: 'Ravenhithe' },
  skerries: { x: SKERRIES.sound.x + 900, z: SKERRIES.sound.z + 1000, name: 'The Skerries' },
  mouth: { x: FJORD.at(-120, 0).x, z: FJORD.at(-120, 0).z, name: 'Longfjord, off the Sill' },
};

// ---- climate by place ----------------------------------------------------------------------------------------------------------------
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const RW = FAR_ISLANDS.find((I) => I.id === 'coral-ringwater'), SW = FAR_ISLANDS.find((I) => I.id === 'coral-shearwater'), SK = FAR_ISLANDS.find((I) => I.id === 'north-skerries');
/** Metres from the shores of each far part (0 on or inside them). */
export function partDistance(x, z) {
  return { north: Math.max(0, Math.min(FJORD.coast(x, z), Math.hypot(x - SK.x, z - SK.z) - 760)),
    coral: Math.max(0, Math.min(Math.hypot(x - RW.x, z - RW.z) - RW.rim, Math.hypot(x - SW.x, z - SW.z) - 260, Math.max(Math.abs(x - LONG_REEF.x) - 400, Math.abs(z - LONG_REEF.z) - LONG_REEF.half))) };
}
export const BELT = { north: [700, 2900], coral: [500, 2300] };   // m off the shore: all of the far climate inside the first, none past the second
const NEAR_MAX = Math.max(BELT.north[1], BELT.coral[1]);
const FAR_DISC = FAR_ISLANDS.map((I) => ({ x: I.x, z: I.z, r: (I.kind === 'ringatoll' ? 6900 : I.r) + NEAR_MAX }));   // (Ringwater's: the Long Reef's far ends too)
/** How much of each climate rules at a place: { home, coral, north }, summing to 1. */
export function climateAt(x, z, out = { home: 1, coral: 0, north: 0 }) {
  out.home = 1; out.coral = 0; out.north = 0;
  if (!ONE) return out;
  let near = false; for (const D of FAR_DISC) if ((x - D.x) ** 2 + (z - D.z) ** 2 < D.r * D.r) { near = true; break; }
  if (!near) return out;
  const d = partDistance(x, z);
  out.north = 1 - sm(BELT.north[0], BELT.north[1], d.north); out.coral = (1 - sm(BELT.coral[0], BELT.coral[1], d.coral)) * (1 - out.north);
  out.home = 1 - out.north - out.coral; return out;
}
/** The fog bank of the cold current: 0..1, thickest where the two waters meet (half way through the north's belt), none at either shore. */
export function currentFog(x, z) { const w = climateAt(x, z).north; return Math.pow(4 * w * (1 - w), 1.5); }
// The wind the boats really sail in is ocean.js WIND_DIR, 0.8 rad TOWARD, so it blows FROM 3.94 (about north-west) in every region
// today; atlas CLIMATE.prevailingDir (1.2 at home, 1.6 on the coral chain) only sets the drift of the fronts and where things are sited.
export const HOME_FROM = 0.8 + Math.PI;
export const BASE_STORMY = { coral: CORAL_CLIMATE.baseStorminess, north: NORTH_CLIMATE.baseStorminess };
const wrap = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
/** The steady wind at a place (rad, FROM): today's wind over the home sea and the coral chain, turning 60 degrees to the north's own
 *  west-south-westerly up the fjord. Turned by the shorter way round, never averaged as vectors. */
export function prevailingAt(x, z) { return HOME_FROM + turnAt(x, z); }
export const TURN = wrap(NORTH_CLIMATE.prevailingDir - HOME_FROM), _tc = { home: 1, coral: 0, north: 0 };
/** How far (rad) the steady wind and its seas are turned at a place; exactly 0 away from the north. */
export function turnAt(x, z) { return TURN * climateAt(x, z, _tc).north; }

// ---- the look by place --------------------------------------------------------------------------------------------------------------
/** The far islands' own air, by island id (horizon.js ISLE_AIR shape). */
export const FAR_AIR = { ...CORAL_LOOK.haze, ...NORTH_LOOK.haze };
export const SEA_TINT = { coral: CORAL_LOOK.tint, north: NORTH_LOOK.tint };
const lerp = (a, b, k) => a + (b - a) * k, rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const hex = (c) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
const HOME_WATER = { vis: 105, colour: '#1b8fb2', absorb: [0.14, 0.05, 0.016], temp: 25 };   // dive.js VIS, shared.js PALETTE.mid and UW_ABS_HOME; 25 degrees: warm (region.js WARM_AT)
/** The water under the surface at a place (the shape of a package's look.water), or null in the home sea's own water. */
export function waterAt(x, z) {
  const w = climateAt(x, z, _wc); if (w.home >= 1) return null;
  const N = w.coral > 0 ? { temp: HOME_WATER.temp, ...CORAL_LOOK.water } : NORTH_LOOK.water, k = w.coral > 0 ? w.coral : w.north, glow = N.glow ? { glow: N.glow * k, ...(N.eye ? { eye: 1 + (N.eye - 1) * k } : null) } : null, A = rgb(HOME_WATER.colour), B = rgb(N.colour);
  return { vis: lerp(HOME_WATER.vis, N.vis, k), colour: hex(A.map((v, i) => lerp(v, B[i], k))), absorb: HOME_WATER.absorb.map((v, i) => lerp(v, N.absorb[i], k)), temp: lerp(HOME_WATER.temp, N.temp, k), ...glow };
}
const _wc = { home: 1, coral: 0, north: 0 };

// Where the boat or the swimmer is, kept up once a frame (regions/loader.js): what region.js look() answers from.
export const NOW = { x: 0, z: 0, w: { home: 1, coral: 0, north: 0 }, look: null };
let lookX = NaN, lookZ = NaN;
export function setNow(x, z) {
  NOW.x = x; NOW.z = z; climateAt(x, z, NOW.w);
  if (NOW.w.home >= 1) { NOW.look = null; lookX = NaN; return NOW; }
  if (Math.abs(x - lookX) < 4 && Math.abs(z - lookZ) < 4) return NOW;   // (made again every few metres, not every frame)
  lookX = x; lookZ = z;
  NOW.look = { water: waterAt(x, z), sky: NOW.w.north > 0.3 ? { aurora: 0.6 * sm(0.3, 0.8, NOW.w.north) } : null, haze: FAR_AIR, landfall: [] };
  return NOW;
}
