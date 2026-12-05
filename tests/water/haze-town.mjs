// Gullhaven harbour at night in rain, from the helm: node --import ./tests/zone/on-index.mjs tests/water/haze-town.mjs <label> [hour] [weather]
// Saved to p4shots/haze/town-<weather>-<label>.png
import { open, ROOT } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
const args = process.argv.slice(2), label = args[0] || 'now', hour = +(args[1] || 1.4), wx = args[2] || 'storm', pitch = +(args[3] || 0), tag = pitch ? '-p' + pitch : '';
mkdirSync(`${ROOT}p4shots/haze`, { recursive: true });
const h = await open('index.html', 'play=1&hour=12', { width: 1280, height: 720 });
await h.ev(() => { const s = document.createElement('style'); s.textContent = 'body > *:not(canvas) { visibility: hidden !important; }'; document.head.appendChild(s); window.__tw.freeze = true; });
await h.ev(async ([hour, wx, pitch]) => {
  const tw = window.__tw, B = tw.boat, P = tw.player;
  tw.weather.force(wx, { instant: true }); tw.state.g.time = hour / 24 * 1200;
  const L = tw.town.layout || tw.town.computeLayout(), q = L.spots.quayEnd, r = L.spots.quayRoot, dx = q.x - r.x, dz = q.z - r.z, l = Math.hypot(dx, dz) || 1;
  B.position.set(q.x + dx / l * 30, 0, q.z + dz / l * 30); B.heading = Math.atan2(-dx, -dz); B.speed = 0;
  P.setMode('helm'); tw.advance(4); tw.cam.reset(B.heading); if (pitch) tw.cam.turn?.(0, pitch); tw.cam.settle(); tw.state.g.time = hour / 24 * 1200; tw.advance(4);
}, [hour, wx, pitch]);
await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
await h.page.screenshot({ path: `${ROOT}p4shots/haze/town-${wx}${tag}-${label}.png`, timeout: 180000 });
console.log(h.errors.length ? h.errors.join('\n') : 'no console errors');
await h.close();
