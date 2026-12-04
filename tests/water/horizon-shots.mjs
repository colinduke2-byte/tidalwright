// Horizon shots from the helm: node --import ./tests/zone/on-index.mjs tests/water/horizon-shots.mjs <label> [--only=a,b]
import { open, ROOT } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
const args = process.argv.slice(2), label = args.find((a) => !a.startsWith('--')) || 'now';
const only = (args.find((a) => a.startsWith('--only=')) || '').slice(7);
mkdirSync(`${ROOT}p4shots/horizon`, { recursive: true });
const SHOTS = [['dawn', 5.9, 'calm'], ['noon', 12, 'calm'], ['sunset', 18.5, 'calm'], ['sunset-sun', 18.5, 'calm', false, true], ['sunset2', 19.4, 'calm'], ['sunset2-sun', 19.4, 'calm', false, true], ['dawn-sun', 5.9, 'calm', false, true], ['noon-sun', 12, 'calm', false, true], ['night-moon', 23, 'calm', false, true], ['dusk', 19.9, 'calm'], ['night', 23, 'calm'], ['fog', 12, 'fog'], ['storm', 16, 'storm'], ['island', 12, 'calm', true], ['island-sunset', 18.9, 'calm', true]];
const h = await open('index.html', 'play=1&hour=12', { width: 1280, height: 720 });
await h.ev(() => { const s = document.createElement('style'); s.textContent = 'body > *:not(canvas) { visibility: hidden !important; }'; document.head.appendChild(s); window.__tw.freeze = true; });
for (const [name, hour, wx, isl, sunward] of SHOTS) {
  if (only && !only.split(',').includes(name)) continue;
  await h.ev(async ([hour, wx, isl, sunward]) => {
    const tw = window.__tw, B = tw.boat, P = tw.player, W = tw.world;
    tw.weather.force(wx, { instant: true });
    tw.state.g.time = hour / 24 * 1200;
    if (isl) { const { ISLANDS } = await import('/atlas.js'); const I = ISLANDS.find((q) => q.id === 'volcano'); const d = 3500, l = Math.hypot(I.x, I.z); const x = I.x - I.x / l * d, z = I.z - I.z / l * d; B.position.set(x, 0, z); B.heading = Math.atan2(I.x - x, I.z - z); }
    else { B.position.set(W.spawn?.x ?? 14, 0, W.spawn?.z ?? -88); B.heading = 2.3; }
    if (sunward) { tw.state.g.time = hour / 24 * 1200; tw.advance(0.5); const d = tw.sky && window.__tw.sun ? window.__tw.sun.position : null; const { SHARED } = await import('/shared.js'); B.heading = Math.atan2(SHARED.sunDir.value.x, SHARED.sunDir.value.z); }
    B.speed = 0; P.setMode('helm'); tw.advance(4); tw.cam.reset(B.heading); tw.cam.settle(); tw.state.g.time = hour / 24 * 1200; tw.advance(3);
  }, [hour, wx, isl, sunward]);
  await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
  await h.page.screenshot({ path: `${ROOT}p4shots/horizon/${name}-${label}.png` });
  console.log(name);
}
console.log(h.errors.length ? h.errors.join('\n') : 'no console errors');
await h.close();
