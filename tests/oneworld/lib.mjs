// The one sea's ground, headless, as world.js builds it with ?oneworld=1 (oneworld.js, oneworld-land.js), for the layout checks and the crossings.
// Driftwood Key's own terrain lives in world.js, so here the Key is the bare home floor: keep 480 m off it.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
globalThis.TW_ONEWORLD = 1;
export const T = await import('../../terrain.js');
export const O = await import('../../oneworld.js');
export const L = await import('../../oneworld-land.js');
export const A = await import('../../atlas.js');
const kinds = {};
for (const k of ['atoll', 'volcano', 'mangrove', 'cliffs', 'cays', 'kelprock', 'whalebone']) kinds[k] = await import(`../../islands/${k}.js`);
export const homeField = T.createField({ kinds, islands: A.ISLANDS, mods: false });   // the home sea alone, as today
const far = await L.farKinds();
export const field = T.createField({ kinds: { ...kinds, ...far }, islands: [...A.ISLANDS, ...O.FAR_ISLANDS], seabed: L.oneFloor(T.seabed), zones: [...A.ZONES, ...O.FAR_ZONES], mods: false });
export const ALL = [...A.ISLANDS, ...O.FAR_ISLANDS];
