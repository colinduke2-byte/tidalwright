// Tidewright: the home sea's drawn things away from home (Phase 11, task 2.1; the "hide()" left by task 2.2). regiongate.js
// homeBound() rests the home-bound modules away from home and hides the ones that hand it a `group`, a `root` or a
// hide()/show() pair; about 30 of them add their meshes to the scene themselves and hand nothing back, so their meshes stayed
// drawn (still and silent) away from home. This hides those too, without touching the modules:
//   watchSceneAdds(scene)   world.js calls it before anything else is built: every object added straight to the scene is
//                           marked with the module that added it (from the call stack, read only when a region changes)
//   on leaving home         every top-level scene object added by a module registered with homeBound() that is still drawn
//                           is hidden; back home exactly those are shown again (one the gate hid itself is the gate's)
//   hiddenAway()            what is hidden now: [{ file, name }] (tests/region/loader.mjs)
import { onWorldChange } from '../region.js';
import { worldOf } from '../oneworld.js';
import { homeBoundList } from '../regiongate.js';

const ROOT_URL = new URL('../', import.meta.url).href;   // the game's folder: stack frames name files below it
const SELF = new Set(['regions/home-hide.js']);
let watched = null;
const hidden = [];   // [object, file]

/** The module (path from the game's folder) that made a stack, skipping this file. */
export function fileOfStack(stack) {
  for (const line of String(stack || '').split('\n').slice(1)) {
    const i = line.indexOf(ROOT_URL); if (i < 0) continue;
    const m = line.slice(i + ROOT_URL.length).match(/^([^?#:)\s]+\.(?:js|html))/);
    if (m && !SELF.has(m[1])) return m[1];
  }
  return null;
}

export function watchSceneAdds(scene) {
  if (!scene || watched === scene) return;
  watched = scene;
  const add = scene.add;
  scene.add = function (...objs) {
    const e = new Error();   // the stack is only formatted when a region changes (fileOfStack)
    for (const o of objs) if (o && o.isObject3D && !o.userData.twAddedBy) o.userData.twAddedBy = e;
    return add.apply(this, objs);
  };
}

function hideHome() {
  if (!watched) return;
  const files = new Set(homeBoundList().map((m) => m.file));
  for (const o of watched.children) {
    const e = o.userData.twAddedBy; if (!e || !o.visible) continue;
    const f = typeof e === 'string' ? e : (o.userData.twAddedBy = fileOfStack(e.stack) || '?');
    if (files.has(f)) { o.visible = false; hidden.push([o, f]); }
  }
}
function showHome() { for (const [o] of hidden) o.visible = true; hidden.length = 0; }
export const hiddenAway = () => hidden.map(([o, file]) => ({ file, name: o.name || o.type }));

onWorldChange((pkg, prev) => {
  const home = worldOf(pkg.id) === 'home', was = prev && worldOf(prev.id) === 'home';
  if (was && !home) hideHome(); else if (home && !was) showHome();
});
