// Hit tests meet what is drawn: every fishNear hit is at the position its instance is drawn at (scripted pose plus avoid.js offset).
//   node --import ./tests/zone/on-index.mjs tests/avoid/hits.mjs
import { open } from './lib.mjs';
const h = await open('play=1&hour=10&mute=1');
await h.seed(31);
const w = await h.findWater(-200, 600, 12, 500);
const r = await h.page.evaluate((w) => {
  const T = __tw; T.encounters.stop(); T.sharks.debug.clear(); T.player.setMode('dive', { x: w.x, z: w.z, y: -6 }); T.advance(25);
  let n = 0, shifted = 0, maxOff = 0, worst = 0, scripted = 0, worstScripted = 0, missing = 0;
  const o = [0, 0, 0], v = new (T.camera.position.constructor)();
  for (let f = 0; f < 120; f++) {
    T.advance(1 / 30);
    if (f % 10) continue;
    const p = T.player.position, hits = T.life.fishNear(p.x, p.y, p.z, 120);
    for (const hit of hits) {
      const pop = hit.pop; if (!pop.mesh) continue;
      let m = pop.mesh, slot = hit.index;
      if (pop.far) { const s = pop.slot[hit.index]; if (s >= 0) slot = s; else { m = pop.far; slot = ~s; } }
      m.getMatrixAt(slot, T.mat4 ??= new T.camera.matrix.constructor());
      v.setFromMatrixPosition(T.mat4);
      const drawn = [v.x, v.y, v.z], sc = [pop.p[hit.index * 3], pop.p[hit.index * 3 + 1], pop.p[hit.index * 3 + 2]];
      const e = Math.hypot(drawn[0] - hit.x, drawn[1] - hit.y, drawn[2] - hit.z), off = Math.hypot(drawn[0] - sc[0], drawn[1] - sc[1], drawn[2] - sc[2]);
      n++; worst = Math.max(worst, e); maxOff = Math.max(maxOff, off); if (off > 0.01) { shifted++; worstScripted = Math.max(worstScripted, off); }
    }
  }
  return { n, shifted, maxOff, worst, avoid: T.avoid.enabled };
}, w);
console.log(JSON.stringify(r));
console.log(r.n > 0 && r.worst < 0.02 ? `OK: ${r.n} hits, all within ${(r.worst * 100).toFixed(1)} cm of where they are drawn; ${r.shifted} of them were displaced from their script (up to ${r.maxOff.toFixed(2)} m)` : 'FAIL: hit positions differ from the drawn positions');
console.log('console errors:', h.errors.length ? h.errors.slice(0, 5) : 'none');
await h.close();
process.exit(r.n > 0 && r.worst < 0.02 ? 0 : 1);
