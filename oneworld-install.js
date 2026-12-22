// Tidewright: one connected sea, the rough version's hook-up (oneworld.js header; loaded by index.html only with ?oneworld=1).
//   install(kinds)          before the world is built: the far islands, zones and wrecks and the one sea's floor go into the home
//                           package, the far generators into kinds, and the game stops writing its save (a trial never touches one)
//   .start({ world, boat }) after it: the longer clear-day view, the wind by place, the fog of the cold current, the nearest eight
//                           islands' air. Nothing of the far packages' people, stalls, boats, ice, tint or life is here (docs: the
//                           world design's build order says where each comes in).
import HOME from './regions/home/region.js';
import { REGION, setRegion } from './region.js';
import { seabed as homeSeabed } from './terrain.js';
import { WEATHER_HOOKS } from './weather.js';
import { HAZE, ISLE_AIR, ISLE_AIR_REACH } from './horizon.js';
import { saveStore } from './save-store.js';
import * as O from './oneworld.js';
import { oneFloor, farKinds } from './oneworld-land.js';

export const VIEW = 2.7;   // times world.js VIEW_STRETCH: a clear day's haze ends near 8 km, so the far mountains show from the home islands
export async function install(kinds) {
  saveStore.setItem = () => {}; saveStore.removeItem = () => {};
  Object.assign(kinds, await farKinds());
  const A = HOME.atlas, was = { ...HOME };
  HOME.atlas = { ...A, islands: [...A.islands, ...O.FAR_ISLANDS], zones: [...A.zones, ...O.FAR_ZONES], wrecks: [...A.wrecks, ...O.FAR_WRECKS] };
  HOME.seabed = oneFloor(homeSeabed);
  setRegion(was); setRegion(HOME);   // the modules that read the layout when they loaded read it again (region.js listeners)
  return { O, start };
}
function start({ world, boat }) {
  world.viewStretch *= VIEW;
  WEATHER_HOOKS.turn = (x, z) => O.prevailingAt(x, z) - O.HOME_FROM;
  const under = WEATHER_HOOKS.adjust;
  WEATHER_HOOKS.adjust = (x, z, T, a) => { if (under) under(x, z, T, a); a.fog = Math.max(a.fog, 0.45 * O.currentFog(x, z) * (0.5 + 0.5 * Math.sin(T / 170))); };
  // horizon.js has eight places for island air: the eight nearest islands, looked at twice a second
  const extend = world.extendView; let n = 0;
  world.extendView = (scene, camera, look) => {
    if (n++ % 30 === 0) {
      const L = REGION.pkg.atlas.islands.map((I) => ({ I, d: Math.hypot(I.x - boat.position.x, I.z - boat.position.z) - I.r })).sort((a, b) => a.d - b.d).slice(0, 8);
      L.forEach(({ I }, i) => { const A = ISLE_AIR[I.id] || ISLE_AIR.home; HAZE.isle.vec[i].set(I.x, I.z, I.r * ISLE_AIR_REACH, A.mist * (I.r > 2000 ? 0.4 : 1)); const c = parseInt(A.tint.slice(1), 16); HAZE.isleTint.vec[i].set(((c >> 16) / 255) ** 2.2, ((c >> 8 & 255) / 255) ** 2.2, ((c & 255) / 255) ** 2.2, A.height); });
    }
    extend.call(world, scene, camera, look);
  };
}
