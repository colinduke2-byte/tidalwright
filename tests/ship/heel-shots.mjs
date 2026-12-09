// Pictures for the heel pass: every boat at her hardest lean, seen from her lee side and from ahead on the lee bow.
//   node --import ./tests/zone/on-index.mjs tests/ship/heel-shots.mjs <label> [--tier=0,8] [--only=close,beam] [--out=dir]
// close: a breezy day (18 kn, cat's-paws on), close reaching (60 degrees off the wind) under full sail. beam: a squall (24 kn), beam reach, one reef.
// She is sailed for 25 s, then on until she leans as far as she did in that time (a gust), and the frame is taken there.
// TW_BASE=<commit> serves ocean.js, shipyard.js and boatsound.js as they were at that commit (the "before" pictures).
// Prints her drawn lean, pitch and speed at each frame. Writes <out>/<label>-<boat>-<scene>-<view>.png.
import { createRequire } from 'module';
import { mkdirSync, readFileSync, existsSync } from 'fs';
import { join, extname } from 'path';
const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = new URL('../../', import.meta.url).pathname;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.css': 'text/css' };
import { execFileSync } from 'child_process';
const args = process.argv.slice(2), label = args.find((a) => !a.startsWith('--')) || 'now';
const opt = (k, d) => (args.find((a) => a.startsWith(`--${k}=`)) || `--${k}=${d}`).slice(k.length + 3);
const tiers = opt('tier', '0,1,2,3,4,5,6,7,8,9,10,11').split(',').map(Number), only = opt('only', 'close,beam').split(',');
const OUT = opt('out', `${ROOT}p8shots/heel/`); mkdirSync(OUT, { recursive: true });
const SC = { close: { wx: 'breezy', twa: 1.05, reef: 0 }, beam: { wx: 'squall', twa: Math.PI / 2, reef: 1 } };
let errors = 0; const live = [];
// (the harness gives a page two minutes to load, which a loaded machine does not always manage: this one waits ten)
async function open(pageName, query, { width, height }) {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  try {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 }), errs = [];
    page.setDefaultTimeout(600000);
    page.on('console', (m) => { if (m.type() === 'error') errs.push('error: ' + m.text()); });
    page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
    await page.route('http://tw.test/**', (route) => {
      const f = join(ROOT, decodeURIComponent(new URL(route.request().url()).pathname));
      if (!existsSync(f)) return route.fulfill({ status: 404, body: 'not found' });
      route.fulfill({ status: 200, contentType: TYPES[extname(f)] ?? 'application/octet-stream', body: readFileSync(f) });
    });
    await page.goto(`http://tw.test/${pageName}?${query}`, { timeout: 600000 });
    await page.waitForFunction(() => window.__tw && window.__tw.player, null, { timeout: 600000 });
    live.push(browser);
    return { browser, page, errors: errs, ev: (fn, arg) => page.evaluate(fn, arg), close: () => browser.close() };
  } catch (e) { await browser.close().catch(() => 0); throw e; }
}
async function shoot(tier) {
  const h = await open('index.html', `play=1&hour=12&yard=${tier}`, { width: 960, height: 540 });
  if (process.env.TW_BASE) {
    for (const f of ['ocean.js', 'shipyard.js', 'boatsound.js']) {
      const body = execFileSync('git', ['show', `${process.env.TW_BASE}:${f}`], { cwd: ROOT, maxBuffer: 1 << 26 });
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
      tw.weather.force('${S.wx}', { instant: true }); if ('autoRogues' in tw.weather) tw.weather.autoRogues = false;
      tw.clock.t = 500; tw.state.g.time = 12 / 24 * 1200;
      const { islandNear } = await import('./atlas.js'); let spot = null;
      for (let r = 2500; r <= 7000 && !spot; r += 500) for (let a = 0; a < 6.28 && !spot; a += 0.4) {
        const x = Math.sin(a) * r, z = Math.cos(a) * r;
        if (islandNear(x, z).dist > 1600 && tw.world.groundAt(x, z) < -40) spot = [x, z];
      }
      Object.defineProperty(B, 'autoTrim', { get: () => true, set() {}, configurable: true });   // the sheet trims itself, as with the best winches (shipyard.js switches it off each frame without them)
      B.position.set(spot[0], 0, spot[1]); B.speed = 4; B.reef = ${S.reef}; tw.player.setMode('helm');
      tw.advance(1 / 30); B.heading = tw.ocean.wind.dir + Math.PI - ${S.twa};
      const lean = () => Math.abs(B.group.rotation.z);
      const sail = (sec, stop) => { for (let i = 0, n = Math.round(sec * 30); i < n; i++) {
        tw.advance(1 / 30);
        const e = B.twa - ${S.twa}, d = e - 2 * Math.PI * Math.round(e / (2 * Math.PI));
        B.heading += Math.max(-0.01, Math.min(0.01, d * 0.2));   // a steady hand on the tiller
        if (stop && stop()) return true;
      } return false; };
      let top = 0; sail(14); sail(14, () => { top = Math.max(top, lean()); });
      const hit = sail(20, () => lean() >= top * 0.97);
      tw.state.g.time = 12 / 24 * 1200;
      return { wind: +tw.ocean.weather.windSpeed.toFixed(1), wave: +tw.ocean.weather.wave.toFixed(2), knots: +(B.speed * 1.944).toFixed(1),
        lean: +(lean() * 57.3).toFixed(1), top: +(top * 57.3).toFixed(1), pitch: +(-B.group.rotation.x * 57.3).toFixed(1), hit, L: B.tune.bow + 3.3, lee: Math.sign(B.group.rotation.z) };
    })()`);
    console.log(`${label} t${tier} ${name}`, JSON.stringify(info));
    for (const view of ['lee', 'bow']) {
      await h.page.evaluate(`(() => {
        const tw = __tw, B = tw.boat, C = tw.camera, p = B.position;
        const L = ${info.L}, mid = -3.3 + L / 2, hh = B.heading, c = Math.cos(hh), s = Math.sin(hh), sd = -(${info.lee} || 1);   // rotation.z > 0: her port side (+x) is up
        const Wp = (x, y, z) => [p.x + x * c + z * s, y, p.z - x * s + z * c];
        if ('${view}' === 'lee') { C.position.set(...Wp(sd * (4 + 1.25 * L), 1.5 + 0.16 * L, mid)); C.lookAt(...Wp(0, 0.5 + 0.06 * L, mid)); }
        else { C.position.set(...Wp(sd * (2 + 0.55 * L), 1.2 + 0.2 * L, mid + 2 + 1.25 * L)); C.lookAt(...Wp(0, 0.4 + 0.05 * L, mid + 0.1 * L)); }
        C.fov = 42; C.updateProjectionMatrix();
        B.viewFade(C.position, null, false, 0.016);
      })()`);
      await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
      await h.page.screenshot({ path: `${OUT}${label}-t${tier}-${name}-${view}.png`, timeout: 180000 });
    }
  }
  const errs = h.errors.filter((e) => !/favicon|404/.test(e));
  if (errs.length) { errors += errs.length; console.log(`t${tier} console errors:`, errs.slice(0, 5)); }
  await h.close();
  return 1;
}
// (a loaded machine can crash a headless page: each boat gets three tries)
for (const tier of tiers) for (let n = 0; n < 3; n++) { try { await shoot(tier); break; } catch (e) { for (const b of live.splice(0)) await b.close().catch(() => 0); console.log(`t${tier} try ${n + 1} failed: ${String(e.message).split('\n')[0]}`); if (n === 2) errors++; } }
console.log(errors ? `${errors} console error(s)` : 'no console errors');
process.exitCode = errors ? 1 : 0;
