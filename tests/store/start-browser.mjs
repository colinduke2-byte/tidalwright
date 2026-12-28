// The start and the step down in the real page, with the graphics card's name and the frame times made up (no real speed is measured here).
//   node --import ./tests/zone/on-index.mjs tests/store/start-browser.mjs
// A new player: the check picks a start (Ultra only for a fast card on a fast screen), slow play steps down to Medium and Low and never up. A player with a saved choice
// (Ultra, their own mix, a file from before this version): nothing changes, not a letter of the file, however slow it is. No graphics card in use and no WebGL2: plain cards.
import { createRequire } from 'module';
import { readFileSync, existsSync } from 'fs';
import { join, extname } from 'path';
const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = new URL('../../', import.meta.url).pathname, KEY = 'tidewright.graphics.v1';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.css': 'text/css' };
let fails = 0; const ok = (n, p, i = '') => { if (!p) fails++; console.log(`${p ? 'PASS' : 'FAIL'} ${n}${i ? `  [${i}]` : ''}`); };
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const only = process.argv[2] || '', out = process.argv[3] || '';
async function open({ gpu = 'ANGLE (NVIDIA, NVIDIA GeForce RTX 4070 Direct3D11)', save = null, none = false }) {
  const ctx = await browser.newContext({ viewport: { width: 640, height: 360 } }), page = await ctx.newPage(), errors = [];
  page.setDefaultTimeout(200000); page.on('pageerror', (e) => errors.push(e.message));
  await page.route('http://tw.test/**', (r) => { const f = join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); if (!existsSync(f)) return r.fulfill({ status: 404, body: '' }); r.fulfill({ status: 200, contentType: TYPES[extname(f)] ?? 'application/octet-stream', body: readFileSync(f) }); });
  await page.addInitScript(({ gpu, save, none, KEY }) => {
    Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false });
    const P = WebGL2RenderingContext.prototype, g = P.getParameter; P.getParameter = function (n) { return n === 0x1F01 ? 'WebKit WebGL' : n === 0x9246 ? gpu : g.call(this, n); };
    if (none) { const c = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...a) { return /webgl/.test(t) ? null : c.call(this, t, ...a); }; }
    if (save && !localStorage.getItem(KEY)) localStorage.setItem(KEY, save);
    let real; Object.defineProperty(window, '__tw', { configurable: true, get: () => real, set(v) { real = v; if (v) { v.freeze = true; v.noRender = true; } } });
  }, { gpu, save, none, KEY });
  await page.goto('http://tw.test/index.html?play=1&mute=1&prewarm=0&whatsnew=0&focuspause=0');
  if (!none) {
    await page.waitForFunction(() => window.__tw && window.__tw.bench && window.__tw.player && window.__tw.docking);
    await page.evaluate(() => { const b = __tw.bench; window.__feed = b.sample; b.sample = () => {}; window.__now = 1e7; window.__said = []; __tw.state.on && __tw.state.on('message', (m) => window.__said.push(String(m)));
      window.__play = (ms, sec) => { __tw.state.paused = false; for (let t = 0; t < sec * 1000; t += ms) { window.__now += ms; window.__feed(window.__now); } return { preset: __tw.settings.settings.preset, file: localStorage.getItem('tidewright.graphics.v1'), card: document.querySelectorAll('.tw-bench:not(.off)').length }; }; });
  }
  return { page, errors, close: () => ctx.close(), play: (ms, sec) => page.evaluate(([a, b]) => window.__play(a, b), [ms, sec]) };
}
const run = async (name, fn) => { if (only && !name.includes(only)) return; try { await fn(); } catch (e) { ok(`${name} ran`, false, e.message); } };
await run('new', async () => {
  const P = await open({}); ok('new: the checking card is up', (await P.page.locator('.tw-bench').innerText()).includes('Checking your graphics'));
  let r = await P.play(5, 20); ok('new: a very fast card starts at Ultra', r.preset === 'ultra' && r.card === 0, r.preset);
  r = await P.play(16.7, 300); ok('new: smooth play changes nothing', r.preset === 'ultra');
  await P.play(16.7, 20); await P.play(1000, 3); r = await P.play(16.7, 100); ok('new: hitches of a second change nothing', r.preset === 'ultra');
  r = await P.play(45, 60); ok('new: slow play steps down once', r.preset === 'high', r.preset);
  r = await P.play(45, 90); ok('new: and once more', r.preset === 'medium', r.preset);
  r = await P.play(20, 400); ok('new: and stays there when it is better', r.preset === 'medium', r.preset);
  r = await P.play(60, 60); r = await P.play(16, 900); ok('new: never back up', r.preset !== 'high', r.preset);
  await P.close();
});
const v77 = (o) => JSON.stringify({ preset: 'ultra', scale: 1, shadows: true, shadowSize: 4096, ...o });
await run('saved', async () => {
  const seen = await open({ gpu: 'x' }); const full = await seen.page.evaluate(() => ({ ...__tw.settings.settings })); await seen.close(); delete full.auto;
  for (const [n, o] of [['Ultra', { ...full, preset: 'ultra', shadowSize: 4096 }], ['Low chosen by hand', { ...full, preset: 'low', scale: 0.5, shadows: false, shadowSize: 1024, reflections: false, farShadows: false }], ['a mix of their own', { ...full, preset: 'custom', scale: 0.9, reflections: false }], ['an old short file', JSON.parse(v77())]]) {
    const file = JSON.stringify(o), P = await open({ save: file, gpu: 'ANGLE (Intel, Intel(R) UHD Graphics 620)' }), a = await P.page.evaluate(() => JSON.stringify(__tw.settings.settings));
    const r = await P.play(180, 900), b = await P.page.evaluate(() => JSON.stringify(__tw.settings.settings));
    ok(`saved, ${n}: no card, nothing changed in 15 slow minutes`, r.card === 0 && a === b && r.file === file && (n !== 'Ultra' || JSON.parse(b).preset === 'ultra'), `${JSON.parse(b).preset}`); await P.close();
  }
});
await run('software', async () => {
  const P = await open({ gpu: 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device), SwiftShader driver)' });
  const t = await P.page.locator('.tw-bench').innerText(); ok('software: the card says so', /not using your graphics card/.test(t), t.replace(/\n/g, ' '));
  if (out) await P.page.screenshot({ path: join(out, 'card-software.jpg'), type: 'jpeg', quality: 80 });
  await P.page.locator('.tw-bench button').click(); const r = await P.play(400, 5); ok('software: Play anyway goes on, at Low', r.card === 0 && r.preset === 'low', r.preset);
  await P.close();
});
await run('none', async () => {
  const P = await open({ none: true }); await P.page.waitForSelector('.tw-bench'); const t = await P.page.locator('.tw-bench').innerText(); ok('no WebGL2: a plain card, not a black page', /cannot draw the game/.test(t), t.replace(/\n/g, ' '));
  if (out) await P.page.screenshot({ path: join(out, 'card-none.jpg'), type: 'jpeg', quality: 80 });
  ok('no WebGL2: one clear error', P.errors.length <= 1, P.errors.join(' | ')); await P.close();
});
await browser.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
