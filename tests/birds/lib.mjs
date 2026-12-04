// Shared helpers for the bird tests (agent S). Serves the repo through Playwright routing (tests/zone/harness.mjs).
import { open } from '../zone/harness.mjs';
export const SHOTS = new URL('../../p4shots/birds/', import.meta.url).pathname;
export async function openBirds(query = 'play=1&hour=10', size = { width: 1280, height: 720 }, page = 'index-birds.html') {
  const h = await open(page, query, size);
  await h.ev(() => { const tw = window.__tw; tw.freeze = true; tw.noRender = true; });
  return h;
}
/** Render one frame from a camera placed at `eye` looking at `at`, then screenshot it. */
export async function shotFrom(h, name, eye, at, fov = 38) {
  await h.ev(([eye, at, fov]) => {
    const tw = window.__tw, C = tw.camera; C.position.set(eye[0], eye[1], eye[2]); C.fov = fov; C.updateProjectionMatrix(); C.lookAt(at[0], at[1], at[2]); C.updateMatrixWorld();
    tw.birds.update(0, tw.clock.t, tw.player.mode === 'helm' ? tw.boat.position : tw.player.position, tw.player.mode);   // re-cull for this camera
    tw.islandLife.update(0, tw.clock.t, tw.player.mode === 'helm' ? tw.boat.position : tw.player.position, tw.player.mode);
    tw.renderer.render(tw.scene, C);
  }, [eye, at, fov]);
  await h.page.screenshot({ path: SHOTS + name + '.png' });
}
/** Load an island: put the boat 150 m off its shore toward home and wait for streaming and the colony. */
export async function goIsland(h, id, off = 150, mode = 'helm') {
  return h.ev(async ([id, off, mode]) => {
    const tw = window.__tw, { ISLANDS } = await import('/atlas.js'), I = ISLANDS.find((q) => q.id === id);
    const dx = -I.x, dz = -I.z, l = Math.hypot(dx, dz) || 1, d = I.r + off, x = I.x + dx / l * d, z = I.z + dz / l * d;
    tw.boat.position.set(x, 0, z); tw.boat.heading = Math.atan2(I.x - x, I.z - z); tw.boat.speed = 0; tw.player.setMode('helm');
    for (let k = 0; k < 80; k++) { tw.advance(0.5); if (tw.birds.stats.colonies.includes(id) && !tw.islandLife.stats.loading) break; }
    tw.advance(2);
    return { x, z, colonies: tw.birds.stats.colonies, agents: tw.birds.stats.agents };
  }, [id, off, mode]);
}
