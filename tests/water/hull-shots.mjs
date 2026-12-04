// Phase 5 water: the hull in the water, every look. node --import ./tests/zone/on-index.mjs tests/water/hull-shots.mjs <label> [--only=a,b] [--tier=0,3]
// Writes p4shots/water5/<label>-t<tier>-<scene>.png. TW_BASE=1 serves the committed water files (before shots).
// Views: chase (the sailing camera), deck (looking down on deck and cockpit from the quarter), wl (the waterline from
// alongside, low), bow (the bow wave from ahead and to the side). Times: dawn, noon, dusk, night; weather fog and storm.
import { open, ROOT } from '../zone/harness.mjs';
import { useBaseline } from './baseline.mjs';
import { mkdirSync } from 'fs';
const args = process.argv.slice(2), label = args.find((a) => !a.startsWith('--')) || 'now';
const only = (args.find((a) => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean);
const tiers = (args.find((a) => a.startsWith('--tier=')) || '--tier=0,3').slice(7).split(',').map(Number);
mkdirSync(`${ROOT}p4shots/water5`, { recursive: true });
const SC = [
  ['noon-chase', 12, 'calm', 'chase'], ['noon-deck', 12, 'calm', 'deck'], ['noon-wl', 12, 'calm', 'wl'], ['noon-bow', 12, 'calm', 'bow'],
  ['dawn-chase', 5.9, 'calm', 'chase'], ['dusk-deck', 19.9, 'calm', 'deck'], ['night-chase', 23, 'calm', 'chase'], ['night-wl', 23, 'calm', 'wl'],
  ['night-deck', 23, 'calm', 'deck'], ['noon-close', 12, 'calm', 'close'], ['dusk-close', 19.9, 'breezy', 'close'], ['fog-chase', 12, 'fog', 'chase'], ['storm-chase', 16, 'storm', 'chase'], ['storm-bow', 16, 'storm', 'bow'],
];
for (const tier of tiers) {
  const h = await open('index.html', `play=1&hour=12&yard=${tier}`, { width: 1280, height: 720 });
  await useBaseline(h);
  await h.ev(() => { const s = document.createElement('style'); s.textContent = 'body > *:not(canvas) { visibility: hidden !important; }'; document.head.appendChild(s); window.__tw.freeze = true; });
  for (const [name, hour, wx, view] of SC) {
    if (only.length && !only.includes(name)) continue;
    await h.page.evaluate(`(async () => {
      const tw = __tw, B = tw.boat, W = tw.world, C = tw.camera;
      tw.weather.force('${wx}', { instant: true });
      B.position.set(-2142, 0, 1289); B.heading = 1.658; B.speed = 4; B.autoTrim = true; tw.player.setMode('helm');
      for (let i = 0; i < 16; i++) { tw.state.g.time = ${hour} / 24 * 1200; tw.advance(0.5); }
      tw.cam.reset(B.heading); tw.cam.settle(); tw.state.g.time = ${hour} / 24 * 1200; tw.advance(1.5);
      const L = (${tier} ? [9.4, 13, 17][${tier} - 1] : 7), mid = -3.3 + L / 2;
      const look = (dx, dy, dz, tx, ty, tz, fov = 45) => {
        const hh = B.heading, c = Math.cos(hh), s = Math.sin(hh), p = B.position;
        const Wp = (x, y, z) => [p.x + x * c + z * s, p.y + y, p.z - x * s + z * c];
        C.position.set(...Wp(dx, dy, dz)); C.fov = fov; C.updateProjectionMatrix(); C.lookAt(...Wp(tx, ty, tz)); B.viewFade(C.position, null, false, 0.016);
      };
      const k = L / 7;
      if ('${view}' === 'deck') look(-2.2 * k, 3.4 * k, -3.3 - 2.5 * k, 0, 0.6, mid, 50);
      if ('${view}' === 'wl') look(-4.5 * k, 0.9, mid - 0.5 * L, 0, 0.1, mid + 0.1 * L, 45);
      if ('${view}' === 'close') look(-2.6 * k, 0.55, mid - 0.15 * L, 0, 0.25, mid + 0.15 * L, 50);
      if ('${view}' === 'bow') look(-3.8 * k, 1.6 * k, mid + 0.95 * L, 0, 0.2, mid + 0.2 * L, 45);
      if (${!!process.env.TW_NOSPRAY}) tw.scene.traverse((o) => { if (o.isInstancedMesh && o.geometry.attributes.aAge) o.visible = false; });   // TW_NOSPRAY=1: bow spray hidden (A/B)
      if (${!!process.env.TW_NORAIN}) tw.scene.traverse((o) => { const u = o.material && o.material.uniforms; if (u && u.uRain) u.uRain.value = 0; });   // TW_NORAIN=1: no rain rings on the water (A/B)
      if (${!!process.env.TW_WETOFF}) (await import('./ship.js')).HULL_WET.uWetZ.value.z = 0;   // TW_WETOFF=1: without the wet line (A/B)
    })()`);
    await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
    await h.page.screenshot({ path: `${ROOT}p4shots/water5/${label}-t${tier}-${name}.png`, timeout: 180000 });
    if (process.env.TW_AB) {   // TW_AB=1: the same frame again with the bow spray hidden, then also without rain rings
      const raf = () => h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      await h.ev(() => __tw.scene.traverse((o) => { if (o.isInstancedMesh && o.geometry.attributes.aAge) o.visible = false; })); await raf();
      await h.page.screenshot({ path: `${ROOT}p4shots/water5/${label}-t${tier}-${name}-nospray.png`, timeout: 180000 });
      await h.ev(() => __tw.scene.traverse((o) => { const u = o.material && o.material.uniforms; if (u && u.uRain) u.uRain.value = 0; })); await raf();
      await h.page.screenshot({ path: `${ROOT}p4shots/water5/${label}-t${tier}-${name}-nospray-norain.png`, timeout: 180000 });
      await h.ev(() => __tw.scene.traverse((o) => { if (o.isInstancedMesh && o.geometry.attributes.aAge) o.visible = true; })); await raf();
      await h.page.screenshot({ path: `${ROOT}p4shots/water5/${label}-t${tier}-${name}-norain.png`, timeout: 180000 });
    }
    console.log(`t${tier} ${name}`);
  }
  console.log(h.errors.length ? h.errors.slice(0, 10).join('\n') : 'no console errors');
  await h.close();
}
