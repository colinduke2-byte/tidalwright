// A night shot of Gullhaven's harbour, the big ship at anchor in rain, from out in the harbour looking back at the quay: the stern lantern's
// pool on the water and the shore foam at night. node tests/water/gullhaven-night.mjs <label> [off] [tier]  -> p4shots/hullmask/<label>-gullhaven-night.png
import { open, ROOT } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
const A = process.argv.slice(2), label = A[0] || 'now', off = +(A[1] || 45), tier = +(A[2] || 3);
mkdirSync(`${ROOT}p4shots/hullmask`, { recursive: true });
const h = await open('index.html', 'play=1&mute=1&hour=1', { width: 960, height: 540 });
await h.ev(async ([off, tier]) => {
  const tw = __tw, { boat, player, yard, state } = tw; tw.freeze = true; tw.noRender = true;
  yard.preview({ tier, owned: [0, 1, 2, 3, 4, 5], up: {}, look: {}, paid: {}, name: '', cloth: 0 });
  tw.weather.force('squall', { instant: true });
  const L = tw.town.layout || tw.town.computeLayout(), q = L.spots.quayEnd, r = L.spots.quayRoot, dx = q.x - r.x, dz = q.z - r.z, l = Math.hypot(dx, dz) || 1;
  boat.position.set(q.x + dx / l * off, 0, q.z + dz / l * off); boat.heading = Math.atan2(-dx, -dz); boat.speed = 0; player.setMode('helm');
  for (let i = 0; i < 40; i++) { state.g.time = 1 / 24 * 1200; tw.advance(0.5); }
  tw.cam.reset(boat.heading); tw.cam.settle();
  for (let i = 0; i < 8; i++) tw.advance(0.25);
}, [off, tier]);
await h.page.evaluate(() => { __tw.noRender = false; return new Promise((q) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(q)))); });
await h.page.screenshot({ path: `${ROOT}p4shots/hullmask/${label}-gullhaven-night.png` });
await h.close?.();
console.log('shot done');
