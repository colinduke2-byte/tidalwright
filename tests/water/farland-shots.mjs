// Far-land shots: node --import ./tests/zone/on-index.mjs tests/water/farland-shots.mjs <label> [--only=a,b]
// morning: from east-north-east of Driftwood Key heading SW at 08:00 (the complaint's shot); sunset: open sea at 18.5 h looking at the islands.
import { open, ROOT } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
const args = process.argv.slice(2), label = args.find((a) => !a.startsWith('--')) || 'now';
const only = (args.find((a) => a.startsWith('--only=')) || '').slice(7);
mkdirSync(`${ROOT}p4shots/far`, { recursive: true });
const SHOTS = [['morning', 8, 'calm', 330, 150, 217], ['sunset', 18.6, 'calm', -3000, -300, 270], ['sunset2', 18.6, 'calm', 600, -1500, 300]];
const h = await open('index.html', 'play=1&hour=12', { width: 1280, height: 720 });
await h.ev(() => { const s = document.createElement('style'); s.textContent = 'body > *:not(canvas) { visibility: hidden !important; }'; document.head.appendChild(s); window.__tw.freeze = true; });
for (const [name, hour, wx, x, z, hdg] of SHOTS) {
  if (only && !only.split(',').includes(name)) continue;
  await h.ev(async ([hour, wx, x, z, hdg]) => {
    const tw = window.__tw, B = tw.boat, P = tw.player;
    tw.weather.force(wx, { instant: true }); tw.state.g.time = hour / 24 * 1200;
    B.position.set(x, 0, z); B.heading = hdg * Math.PI / 180; B.speed = 0; P.setMode('helm');
    tw.advance(6); tw.cam.reset(B.heading); tw.cam.settle(); tw.state.g.time = hour / 24 * 1200; tw.advance(4);
  }, [hour, wx, x, z, hdg]);
  await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
  await h.page.screenshot({ path: `${ROOT}p4shots/far/${name}-${label}.png`, timeout: 180000 });
  console.log(name);
}
console.log(h.errors.length ? h.errors.join('\n') : 'no console errors');
await h.close();
