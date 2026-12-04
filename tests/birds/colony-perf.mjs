// Busiest bird view: standing in the Lantern Cays sooty tern colony. Prints birds' own share and the whole frame.
// Run: node tests/birds/colony-perf.mjs
import { openBirds, goIsland } from './lib.mjs';
const h = await openBirds('play=1&hour=10');
await goIsland(h, 'cays', 150);
const r = await h.ev(() => {
  const tw = window.__tw, c = [...tw.birds._test.islandCols].find((q) => q.I.id === 'cays'), o = c.colonyCentre;
  tw.player.setMode('walk', { x: o.x + 14, z: o.z + 14, facing: Math.atan2(-14, -14) }); tw.advance(4);
  const C = tw.camera, gy = tw.world.groundAt(o.x + 14, o.z + 14);
  C.position.set(o.x + 14, gy + 1.7, o.z + 14); C.fov = 60; C.updateProjectionMatrix(); C.lookAt(o.x, gy + 3, o.z); C.updateMatrixWorld();
  tw.birds.update(0, tw.clock.t, tw.player.position, 'walk'); tw.islandLife.update(0, tw.clock.t, tw.player.position, 'walk');
  const R = tw.renderer; R.info.autoReset = false; R.info.reset(); R.render(tw.scene, C);
  const all = { tris: R.info.render.triangles, calls: R.info.render.calls }; R.info.autoReset = true;
  const s = tw.birds.stats;
  return { agents: s.agents, drawn: s.drawn, near: s.near, far: s.far, nests: s.nests, birdTris: s.tris, birdCalls: s.drawCalls, frame: all };
});
console.log(JSON.stringify(r));
console.log('errors', h.errors.length);
await h.close();
