// Tidewright: the current region (Phase 11, task 1.2; docs/PHASE11.md sections 1 and 2).
//
// One region is current at a time: the home sea (region 0), the open sea or a content region. The loader (2.1) calls setRegion()
// through world.setRegion; the generic modules (regions/modules.js) read the sea's layout through the functions below (2.5), so
// at home they read the very atlas.js arrays and away they read the current package's.
//
//   REGION.id           the current package's id ('home' now); REGION.pkg is the package itself
//   isHome()            true while the current region is the home sea (where the home look and life rule, in the one connected sea)
//   worldId()           the id a place is saved and sent under ('home' anywhere in the one connected sea)
//   onRegionChange(fn)  fn(pkg, previous) after a change; returns the function that unsubscribes
//   onWorldChange(fn)   the same, but only when the layout changes too (inside the one connected sea it does not)
//   islands(), zones(), climate(), worldHalf()   the current region's layout, the very arrays of its package's atlas
//   zoneAt(x, z)        { kind, id } at a point: the same rule as atlas.js zoneAt (later zones win, 'open' elsewhere)
//   islandNear(x, z, pad)  { island, dist }: the same rule as atlas.js islandNear over the current islands (island null, dist
//                       Infinity where the region has none: the open sea)
//   wrecks(), look(), life()   the package's wrecks list, look and life tables (look and life are null at home)
//   home()              the home package (for home content a generic module keeps, such as names by island id)
//   inShape(S, x, z)    atlas.js inShape, re-exported (a pure shape test)
//   setRegion(pkg)      switch the current region and tell the listeners (the loader's call; not used yet)
//
// Package contract (regions/<id>/region.js, default export; the home wrapper is regions/home/region.js):
//   id, name, version, at: { x, z }      at is a global metre position, a multiple of 4096; home is {0, 0}
//   half                                 half the side of the region square (8000 at home)
//   atlas: { islands, zones, climate, wrecks }       the shapes of atlas.js (ISLANDS, ZONES, CLIMATE) and zones.js (WRECKS)
//   kinds: { [kind]: () => import(...) }             island generators: build, buildFar, shape (the islands/ contract)
//   seabed?(x, z), look: { tint, haze, sky, landfall }, life: { species, birds, pelagicSpots, schools },
//   people, story, discs, recipes                    content tables; null where the home modules still own them
//   approaches: [{ id, x, z, name }]                 harbours a voyage aims for (region-local metres)
//   systems: () => import('./systems.js')            install(ctx) -> { update, hide, dispose }
//   warm()                                           the package's hidden materials, for prewarm.js: returns an array of
//                                                    three.js materials or meshes (or functions that make one) that prewarm.js
//                                                    dry-draws a few at a frame while the boat is still at sea. An empty array
//                                                    means there is nothing the page has not already drawn.
import { inShape, inShapeIn } from './atlas.js';
export { inShape, inShapeIn };
import HOME from './regions/home/region.js';
import { worldOf, ONE, NOW } from './oneworld.js';

export const REGION = { id: HOME.id, pkg: HOME };
const listeners = new Set();

/** The id a place is saved and sent under: the world whose metres it is in. */
export const worldId = () => worldOf(REGION.id);
export const isHome = () => REGION.id === 'home';
export const current = () => REGION.pkg;
export const islands = () => REGION.pkg.atlas.islands;
export const zones = () => REGION.pkg.atlas.zones;
export const climate = () => REGION.pkg.atlas.climate;
export const worldHalf = () => REGION.pkg.half;
export const wrecks = () => REGION.pkg.atlas.wrecks || [];
/** The look where the boat or the swimmer is. In the one connected sea it is blended by place (oneworld.js); null in the home sea's own waters. */
export const look = () => (ONE && worldOf(REGION.id) === 'home' ? NOW.look : REGION.pkg.look || null);
/** Degrees C at or above which the water counts as warm (the same line as coldwater.js COLD.warmAt). */
export const WARM_AT = 20;
/** True where the sea is warm: a region that sets no water temperature (home, the open sea, the coral chain) or one at WARM_AT and
 *  above. The cold north (look.water.temp 4) is not. Warm-water life (pilot fish, mahi, sargassum, mantas, sardine bait balls) spawns only here. */
export function warmWater(lk = look()) {
  const t = lk && lk.water ? lk.water.temp : undefined;
  return !(typeof t === 'number' && Number.isFinite(t) && t < WARM_AT);
}
export const life = () => REGION.pkg.life || null;
export const home = () => HOME;

/** Zone kind at a point ('open' if none). Same rule as atlas.js zoneAt, over the current region's zones. */
export function zoneAt(x, z) {
  const Z = REGION.pkg.atlas.zones;
  let kind = 'open', id = null;
  for (const S of Z) if (inShape(S, x, z)) { kind = S.kind; id = S.id; }
  return { kind, id };
}

/** Nearest island to a point (its rough radius and `pad` taken off). Same rule as atlas.js islandNear. */
export function islandNear(x, z, pad = 0) {
  let best = null, bd = Infinity;
  for (const I of REGION.pkg.atlas.islands) { const d = Math.hypot(x - I.x, z - I.z) - I.r - pad; if (d < bd) { bd = d; best = I; } }
  return { island: best, dist: bd };
}

/** fn(pkg, previous) when the boat has changed to another WORLD: another layout, floor and frame. Coming under the coral or the northern
 *  look and life inside the one connected sea is a region change but not a world change: the islands, zones and floor are the same. */
export const onWorldChange = (fn) => onRegionChange((pkg, prev) => { if (!prev || worldOf(pkg.id) !== worldOf(prev.id)) fn(pkg, prev); });
export function onRegionChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }

export function setRegion(pkg) {
  if (!pkg || typeof pkg.id !== 'string' || !pkg.atlas || !Array.isArray(pkg.atlas.islands) || !Array.isArray(pkg.atlas.zones)) {
    throw new Error('setRegion needs a region package with an id and an atlas of islands and zones.');
  }
  if (pkg === REGION.pkg) return;
  const prev = REGION.pkg;
  REGION.id = pkg.id; REGION.pkg = pkg;
  for (const fn of [...listeners]) fn(pkg, prev);
}
