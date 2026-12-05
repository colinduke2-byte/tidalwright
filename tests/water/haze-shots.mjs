// Haze shots: node --import ./tests/zone/on-index.mjs tests/water/haze-shots.mjs <label> [--only=a,b]
// Each scene is shot twice: from the helm looking at Emberpeak from 3.5 km away (helm), and from a hill of Emberpeak looking out to sea (hill).
// Saved to p4shots/haze/<scene>-<view>-<label>.png
import { open, ROOT } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
const args = process.argv.slice(2), label = args.find((a) => !a.startsWith('--')) || 'now';
const only = (args.find((a) => a.startsWith('--only=')) || '').slice(7);
mkdirSync(`${ROOT}p4shots/haze`, { recursive: true });
const SCENES = [['dawn', 5.9, 'calm'], ['noon', 12, 'calm'], ['dusk', 19.6, 'calm'], ['night', 23, 'calm'], ['fog', 12, 'fog'], ['rain', 16, 'storm']];
const h = await open('index.html', 'play=1&hour=12', { width: 1280, height: 720 });
await h.ev(() => { const s = document.createElement('style'); s.textContent = 'body > *:not(canvas) { visibility: hidden !important; }'; document.head.appendChild(s); window.__tw.freeze = true; });
for (const [name, hour, wx] of SCENES) {
  for (const view of ['helm', 'hill']) {
    if (only && !only.split(',').includes(name + '-' + view) && !only.split(',').includes(name)) continue;
    const info = await h.ev(async ([hour, wx, view]) => {
      const tw = window.__tw, B = tw.boat, P = tw.player, W = tw.world;
      tw.weather.force(wx, { instant: true });
      tw.state.g.time = hour / 24 * 1200;
      const { ISLANDS } = await import('/atlas.js'); const I = ISLANDS.find((q) => q.id === 'volcano');
      if (view === 'helm') {
        const x = I.x, z = I.z - 3500;   // 3.5 km south of the peak, looking north at it
        P.setMode('helm'); B.position.set(x, 0, z); B.heading = Math.atan2(I.x - x, I.z - z); B.speed = 0;
        tw.advance(4); tw.cam.reset(B.heading); tw.cam.settle(); tw.state.g.time = hour / 24 * 1200; tw.advance(3);
        return 'helm';
      }
      // the hill: walk out from the peak towards the sea (east, to the home island) until the ground is about 70 m high
      const l = Math.hypot(I.x, I.z), ux = -I.x / l, uz = -I.z / l; let best = null;
      for (let r = 0; r < I.r * 1.2; r += 10) { const x = I.x + ux * r, z = I.z + uz * r, g = W.groundAt(x, z); if (g > 45 && g < 110) best = { x, z, g }; }
      if (!best) return 'no hill';
      B.position.set(best.x + ux * 2000, 0, best.z + uz * 2000); B.speed = 0;
      P.setMode('walk', { x: best.x, z: best.z, facing: Math.atan2(ux, uz) });
      tw.advance(6); tw.cam.reset?.(Math.atan2(ux, uz)); tw.cam.turn?.(0, -0.75); tw.cam.settle?.(); tw.state.g.time = hour / 24 * 1200; tw.advance(4);
      return 'hill ' + best.g.toFixed(0) + ' m at ' + best.x.toFixed(0) + ',' + best.z.toFixed(0);
    }, [hour, wx, view]);
    await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
    await h.page.screenshot({ path: `${ROOT}p4shots/haze/${name}-${view}-${label}.png`, timeout: 180000 });
    console.log(name, view, info);
  }
}
console.log(h.errors.length ? h.errors.join('\n') : 'no console errors');
await h.close();
