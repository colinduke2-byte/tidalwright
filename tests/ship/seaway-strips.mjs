// Frame strips of the boat in a seaway (the water moves the boat): six frames, half a second apart, seen from abeam.
//   node --import ./tests/zone/on-index.mjs tests/ship/seaway-strips.mjs <label> [--tier=0,3] [--only=follow,head,gust] [--wx=storm]
// Writes p4shots/seaway/<label>-t<tier>-<scene>-<n>.png and (with python3 + PIL) the strip <label>-t<tier>-<scene>.png.
// TW_BASE=1 serves ocean.js and weather.js as they were when the seaway branch started (the before strips).
// The clock is set to the same second in both, so before and after show the same waves.
import { open, ROOT } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
import { execFileSync } from 'child_process';
const BASE = 'c4c54c5', FILES = ['ocean.js', 'weather.js'];
const args = process.argv.slice(2), label = args.find((a) => !a.startsWith('--')) || 'now';
const opt = (k, d) => (args.find((a) => a.startsWith(`--${k}=`)) || `--${k}=${d}`).slice(k.length + 3);
const tiers = opt('tier', '0,3').split(',').map(Number), only = opt('only', 'follow,head').split(','), wx = opt('wx', 'storm');
const OUT = `${ROOT}p4shots/seaway/`; mkdirSync(OUT, { recursive: true });
const SC = { follow: { off: 0, reef: 3, view: 'side' }, head: { off: Math.PI - 0.9, reef: 3, view: 'side' }, gust: { off: Math.PI / 2, reef: 0, view: 'helm' } };
for (const tier of tiers) {
  const h = await open('index.html', `play=1&hour=12&yard=${tier}`, { width: 960, height: 540 });
  if (process.env.TW_BASE) {
    for (const f of FILES) {
      const body = execFileSync('git', ['show', `${BASE}:${f}`], { cwd: ROOT });
      await h.page.route(`http://tw.test/${f}`, (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body }));
    }
    await h.page.reload({ timeout: 600000, waitUntil: 'domcontentloaded' });
    await h.page.waitForFunction(() => window.__tw && window.__tw.player, null, { timeout: 600000 });
  }
  await h.ev(() => { const s = document.createElement('style'); s.textContent = 'body > *:not(canvas) { visibility: hidden !important; }'; document.head.appendChild(s); window.__tw.freeze = true; });
  for (const name of only) {
    const S = SC[name];
    const info = await h.page.evaluate(`(async () => {
      const tw = __tw, B = tw.boat;
      tw.weather.force('${name === 'gust' ? opt('wx', 'breezy') : wx}', { instant: true }); if ('autoRogues' in tw.weather) tw.weather.autoRogues = false;
      tw.clock.t = 500; tw.state.g.time = 12 / 24 * 1200;
      // open water: far from every island (no shelter, nothing to hit) and deep
      const { islandNear } = await import('./atlas.js'); let spot = null;
      for (let r = 2500; r <= 7000 && !spot; r += 500) for (let a = 0; a < 6.28 && !spot; a += 0.4) {
        const x = Math.sin(a) * r, z = Math.cos(a) * r;
        if (islandNear(x, z).dist > 1600 && tw.world.groundAt(x, z) < -40) spot = [x, z];
      }
      B.position.set(spot[0], 0, spot[1]); B.heading = 0.8 + ${S.off}; B.speed = 5; B.autoTrim = true; B.reef = ${S.reef}; tw.player.setMode('helm');
      window.__course = B.heading;
      window.__sail = (sec) => { for (let i = 0, n = Math.round(sec * 30); i < n; i++) {
        tw.advance(1 / 30);
        const e = window.__course - B.heading, d = e - 2 * Math.PI * Math.round(e / (2 * Math.PI));
        B.heading += (d > 0 ? 1 : -1) * Math.min(Math.abs(d), 0.01);   // a steady hand on the tiller
      } };
      window.__sail(20);
      return { wave: tw.ocean.weather.wave, wind: tw.ocean.weather.windSpeed, gust: tw.ocean.weather.gust, speed: B.speed, depth: -tw.world.groundAt(B.position.x, B.position.z), at: spot, surf: B.surfing };
    })()`);
    console.log(`t${tier} ${name}`, JSON.stringify(info));
    const files = [];
    for (let n = 0; n < 6; n++) {
      await h.page.evaluate(`(() => {
        const tw = __tw, B = tw.boat, C = tw.camera, p = B.position;
        window.__sail(${name === 'gust' ? 3 : 0.5});
        tw.state.g.time = 12 / 24 * 1200;
        const L = (${tier} ? [9.4, 13, 17][${tier} - 1] : 7), mid = -3.3 + L / 2, hh = B.heading, c = Math.cos(hh), s = Math.sin(hh);
        const Wp = (x, y, z) => [p.x + x * c + z * s, y, p.z - x * s + z * c];
        if ('${S.view}' === 'side') { C.position.set(...Wp(-(6 + 1.5 * L), 1.6 + 0.12 * L, mid)); C.fov = 40; C.updateProjectionMatrix(); C.lookAt(...Wp(0, 0.8 + 0.1 * L, mid)); }
        else { C.position.set(...Wp(0.3 * L, 2.4 + 0.25 * L, mid - 1.6 * L)); C.fov = 60; C.updateProjectionMatrix(); const w = tw.ocean.wind; C.lookAt(p.x - Math.sin(w.dir) * 120, 0, p.z - Math.cos(w.dir) * 120); }
        B.viewFade(C.position, null, false, 0.016);
      })()`);
      await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
      const f = `${OUT}${label}-t${tier}-${name}-${n}.png`;
      await h.page.screenshot({ path: f, timeout: 180000 }); files.push(f);
    }
    try {
      execFileSync('python3', ['-c', `
import sys
from PIL import Image
fs = sys.argv[2:]; ims = [Image.open(f).convert('RGB').resize((640, 360)) for f in fs]
out = Image.new('RGB', (640 * 3, 360 * 2))
for i, im in enumerate(ims): out.paste(im, (640 * (i % 3), 360 * (i // 3)))
out.save(sys.argv[1])`, `${OUT}${label}-t${tier}-${name}.png`, ...files]);
    } catch (e) { console.log('no strip:', e.message.split('\n')[0]); }
  }
  console.log(h.errors.length ? h.errors.slice(0, 10).join('\n') : 'no console errors');
  await h.close();
}
