// Phase 5 water: the player's sunset scene (three-master, heading 085, 18:17, 14 kn, deep water, chase camera).
//   node --import ./tests/zone/on-index.mjs tests/water/stripe.mjs <label> [hour] [tier] [extra-js]
import { open, ROOT } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
import { useBaseline } from './baseline.mjs';
const label = process.argv[2] || 'now', hour = +(process.argv[3] || 18.283), tier = +(process.argv[4] || 3), extra = process.argv[5] || '';
mkdirSync(`${ROOT}p4shots/water5`, { recursive: true });
const h = await open('index.html', `play=1&hour=12&yard=${tier}`, { width: 1280, height: 720 });
await useBaseline(h);
await h.ev(() => { const s = document.createElement('style'); s.textContent = 'body > *:not(canvas) { visibility: hidden !important; }'; document.head.appendChild(s); window.__tw.freeze = true; });
const info = await h.page.evaluate(`(async () => {
  const tw = __tw, B = tw.boat, W = tw.world;
  // a deep-water spot (about 125 m)
  let best = null;
  for (let r = 1500; r < 6000 && !best; r += 250) for (let a = 0; a < 6.28; a += 0.2) { const x = Math.cos(a) * r, z = Math.sin(a) * r; const d = -W.groundAt(x, z); if (d > 115 && d < 140) { best = { x, z, d }; break; } }
  const Y = await import('./shipyard.js');
  tw.yard.preview({ tier: ${tier}, owned: [0,1,2,3], up: {}, look: {}, paid: {}, name: '', cloth: 0 });
  tw.weather.force('calm', { instant: true });
  tw.state.g.time = ${hour} / 24 * 1200;
  B.position.set(best.x, 0, best.z); B.heading = Math.PI - 85 * Math.PI / 180; B.speed = 3; B.autoTrim = true;
  tw.player.setMode('helm');
  ${extra}
  for (let i = 0; i < 12; i++) { tw.state.g.time = ${hour} / 24 * 1200; tw.advance(0.5); }
  tw.cam.reset(B.heading); tw.cam.settle(); tw.state.g.time = ${hour} / 24 * 1200; tw.advance(2);
  const SH = (await import("./shared.js")).SHARED; return { sun: SH.sunDir.value.toArray().map((v) => +v.toFixed(3)), best, speed: B.speed, wind: tw.ocean.wind.speed, bio: tw.ocean.look.bio.value, heading: B.heading };
})()`);
console.log(JSON.stringify(info));
await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
await h.page.screenshot({ path: `${ROOT}p4shots/water5/${label}.png` });
console.log(h.errors.length ? h.errors.join('\n') : 'no console errors');
await h.close();
