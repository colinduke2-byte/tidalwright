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
// critters.js bottom animals (spearNear): each hit must be where an animal of the critter meshes is drawn
const c = await h.page.evaluate(() => {
  const T = __tw, W = T.world, v = new (T.camera.position.constructor)(), M = new T.camera.matrix.constructor();
  const meshes = [], findMeshes = () => { meshes.length = 0; T.scene.traverse((o) => { if (o.isInstancedMesh && /^critter-(gen-|clients)/.test(o.name)) meshes.push(o); }); };   // (a species' mesh is made when it is first drawn)
  let n = 0, worst = 0, displaced = 0, maxOff = 0, undrawn = 0;
  const spots = [[W.reef.x, W.reef.z]]; for (let a = 0; a < 6.28; a += 0.9) for (const r of [60, 140, 260]) spots.push([W.reef.x + Math.cos(a) * r, W.reef.z + Math.sin(a) * r]);
  for (const [x, z] of spots) {
    const g = W.groundAt(x, z); if (g > -3) continue;
    T.player.breath = 1; T.player.setMode('dive', { x, z, y: g + 2, facing: 0 }); T.advance(2);
    for (let f = 0; f < 30; f++) {
      T.advance(1 / 30); if (f % 6) continue; findMeshes();
      for (const hit of T.critters.spearNear(x, g, z, 40)) {
        if (!hit.drawn) { undrawn++; continue; }   // not drawn this frame (out of view or past the draw cap): nothing to compare with
        const y0 = hit.y - (hit.client ? 0 : hit.length * 0.15); let best = 1e9, bestOff = 0;
        for (const m of meshes) { const R = T.avoid.rawOf(m); for (let i = 0; i < m.count; i++) { m.getMatrixAt(i, M); v.setFromMatrixPosition(M); const d = Math.hypot(v.x - hit.x, v.y - y0, v.z - hit.z); if (d < best) { best = d; bestOff = R && R.live[i] ? Math.hypot(R.raw[i * 16 + 12] - v.x, R.raw[i * 16 + 13] - v.y, R.raw[i * 16 + 14] - v.z) : 0; } } }
        n++; worst = Math.max(worst, best); if (bestOff > 0.01) { displaced++; maxOff = Math.max(maxOff, bestOff); }
      }
    }
  }
  return { n, worst, displaced, maxOff, undrawn };
});
console.log(JSON.stringify(c));
const cOk = c.n > 0 && c.worst < 0.02;
console.log(cOk ? `OK: ${c.n} critter spear hits, all within ${(c.worst * 100).toFixed(1)} cm of a drawn critter; ${c.displaced} of them displaced by avoid (up to ${c.maxOff.toFixed(2)} m); ${c.undrawn} hits on critters not drawn that frame skipped` : 'FAIL: critter spear hits are not where the critters are drawn');
console.log('console errors:', h.errors.length ? h.errors.slice(0, 5) : 'none');
await h.close();
process.exit(r.n > 0 && r.worst < 0.02 && cOk ? 0 : 1);
