// Sailing camera zoomed fully in (wheel), each tier: node tests/ship/zoomshots.mjs <label> [tiers]
// Writes p4shots/boats/<label>-t<tier>-helmzoom.png and a crop of the boat at 2x (…-crop.png) for side-by-side checks.
import { open, ROOT } from '../zone/harness.mjs';
const label = process.argv[2] || 'now', tiers = (process.argv[3] || '0,1,2,3').split(',').map(Number);
const h = await open('index.html', 'play=1&hour=11', { width: 1280, height: 720 });
for (const t of tiers) {
  await h.page.evaluate(async (t) => {
    const { boat, advance, player, yard, state, cam } = __tw;
    yard.preview({ tier: t, owned: [0, 1, 2, 3], up: {}, look: {}, paid: {}, name: '', cloth: 0 });
    __tw.freeze = true; state.g.time = 11 * 50; player.setMode('helm'); boat.position.set(160, 0, -260); boat.heading = 2.2; boat.autoTrim = true;
    advance(12); cam.zoom = 0.45; cam.reset(boat.heading); cam.settle(); advance(4); cam.settle(); advance(1);
  }, t);
  await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
  await h.page.screenshot({ path: `${ROOT}p4shots/boats/${label}-t${t}-helmzoom.png` });
  console.log('shot', t);
}
console.log(h.errors.slice(0, 20).join('\n') || 'no console errors');
await h.close();
