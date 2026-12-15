// Tidewright: the current region (Phase 11, task 1.2; docs/PHASE11.md sections 1 and 2).
//
// One region is current at a time. Today it is always the home sea, region 0, and nothing imports this file yet: task 2.5 moves
// the generic modules (regions/modules.js) from atlas.js to the functions below, and the loader (2.1) calls setRegion().
//
//   REGION.id           the current package's id ('home' now); REGION.pkg is the package itself
//   isHome()            true while the current region is the home sea
//   onRegionChange(fn)  fn(pkg, previous) after a change; returns the function that unsubscribes
//   islands(), zones(), climate(), worldHalf()   the current region's layout, the very arrays of its package's atlas
//   zoneAt(x, z)        { kind, id } at a point: the same rule as atlas.js zoneAt (later zones win, 'open' elsewhere)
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
import { inShape } from './atlas.js';
import HOME from './regions/home/region.js';

export const REGION = { id: HOME.id, pkg: HOME };
const listeners = new Set();

export const isHome = () => REGION.id === 'home';
export const current = () => REGION.pkg;
export const islands = () => REGION.pkg.atlas.islands;
export const zones = () => REGION.pkg.atlas.zones;
export const climate = () => REGION.pkg.atlas.climate;
export const worldHalf = () => REGION.pkg.half;

/** Zone kind at a point ('open' if none). Same rule as atlas.js zoneAt, over the current region's zones. */
export function zoneAt(x, z) {
  const Z = REGION.pkg.atlas.zones;
  let kind = 'open', id = null;
  for (const S of Z) if (inShape(S, x, z)) { kind = S.kind; id = S.id; }
  return { kind, id };
}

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
