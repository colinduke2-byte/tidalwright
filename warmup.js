// Tidewright: shader warm-up for what is built during play (prewarm.js covers what exists before the first frame).
// Islands, the town, the player's own look and the boat are built after the loading card, and three compiles a material's
// shader the first time it draws it, which stalls that frame while the driver finishes the program. This watches what is
// added to the scene and, once a frame before the scene is drawn, hands any newly attached piece whose materials have no
// program yet to renderer.compile (the same call town.js makes for its own buildings). The compile and link are then
// started early: what is built out of view or in a hidden LOD is ready by the time it is first drawn, and the driver
// can finish it in parallel (KHR_parallel_shader_compile) instead of during the frame that first shows it.
// It draws nothing and changes no material, so the picture is the same.
//   const warm = createWarmup({ renderer, scene, camera });   each frame, before the scene is drawn: warm.update()
//   warm.stats: { queued, compiled, ms }
import * as THREE from 'three';

let hooked = false;
const added = [];   // objects passed to Object3D.add since the last update (and the parents they were added to)

/** Patch Object3D.add once to note what is attached (a push per call; nothing else runs in add). */
function hookAdd() {
  if (hooked) return; hooked = true;
  const add = THREE.Object3D.prototype.add;
  // a page that does not draw (tests with noRender) never empties the list: past 4000 it is dropped, so it holds nothing for long
  THREE.Object3D.prototype.add = function (...objs) { const r = add.apply(this, objs); if (added.length > 4000) added.length = 0; for (const o of objs) if (o && o.isObject3D) added.push(o); return r; };
}

export function createWarmup({ renderer, scene, camera, maxMs = 4 } = {}) {
  hookAdd();
  const props = renderer.properties, stats = { queued: 0, compiled: 0, ms: 0 };
  const seen = new WeakSet();
  const inScene = (o) => { for (let p = o; p; p = p.parent) if (p === scene) return true; return false; };
  let need = false;
  const check = (o) => {
    if (need || !o.material) return;
    const m = o.material;
    if (Array.isArray(m)) { for (const x of m) if (x && !props.get(x).currentProgram) { need = true; return; } }
    else if (!props.get(m).currentProgram) need = true;
  };
  return {
    stats,
    update() {
      if (!added.length) return;
      const t0 = performance.now();
      let i = 0;
      for (; i < added.length; i++) {
        if (performance.now() - t0 > maxMs) break;   // the rest waits for the next frame (it is drawn then anyway)
        const o = added[i];
        if (seen.has(o) || !inScene(o)) continue;   // a piece still being built off the scene is seen when it is attached
        seen.add(o); stats.queued++;
        need = false; o.traverse(check);
        if (!need) continue;
        try { renderer.compile(o, camera, scene); stats.compiled++; } catch (e) { /* best effort: the draw compiles it as before */ }
      }
      added.splice(0, i);
      stats.ms = performance.now() - t0;
    },
  };
}
