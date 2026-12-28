// One short browser check (docs/PHASE10.md waves 1 and 4): the "What's new" panel and the pause on lost focus.
//   node --import ./tests/zone/on-index.mjs tests/store/panel-browser.mjs
// Checks, in the real page: the panel opens by itself once the title is gone, stops the game, closes and is remembered; a reload
// does not show it again; the pause menu has "What's new" and it opens and closes back to the menu; a lost window focus opens the pause
// menu when solo and does nothing when the game reports a co-op mode; the first-launch benchmark card shows and picks a preset
// (?bench=1 forces it in an automated browser).
import { createRequire } from 'module';
import { readFileSync, existsSync } from 'fs';
import { join, extname } from 'path';
const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = new URL('../../', import.meta.url).pathname;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.css': 'text/css' };
let fails = 0;
const ok = (name, pass, info = '') => { if (!pass) fails++; console.log(`${pass ? 'ok  ' : 'FAIL'} ${name}${info ? `  [${info}]` : ''}`); };
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
page.setDefaultTimeout(600000);
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
await page.route('http://tw.test/**', (route) => {
  const f = join(ROOT, decodeURIComponent(new URL(route.request().url()).pathname));
  if (!existsSync(f)) return route.fulfill({ status: 404, body: 'not found' });
  route.fulfill({ status: 200, contentType: TYPES[extname(f)] ?? 'application/octet-stream', body: readFileSync(f) });
});
const URL_ = 'http://tw.test/index.html?play=1&mute=1&prewarm=0&whatsnew=1&focuspause=1&bench=0';
await page.goto(URL_);
await page.waitForFunction(() => window.__tw && window.__tw.whatsNew, null, { timeout: 600000 });
await page.evaluate(() => { __tw.noRender = true; });
const panelOn = () => page.evaluate(() => document.getElementById('tww').classList.contains('on'));
const st = () => page.evaluate(() => ({ paused: __tw.state.paused, menu: __tw.menu.isOpen, seen: localStorage.getItem('tidewright.whatsnew.v1'), ver: __tw.beta.version }));

await page.waitForFunction(() => document.getElementById('tww').classList.contains('on'), null, { timeout: 120000 });
let s = await st();
ok('the panel opens by itself after the title screen', await panelOn());
ok('and the game is stopped behind it (solo)', s.paused === true);
ok('it shows the version and the notes', (await page.textContent('#tww')).includes('Closed beta ' + s.ver.split('-')[0]) && (await page.$$('#tww li')).length >= 3);
await page.keyboard.press('Escape');
await page.waitForTimeout(300);
s = await st();
ok('Escape closes it and does not open the pause menu', !(await panelOn()) && s.menu === false && s.paused === false);
ok('closing it saves the version', s.seen === s.ver, s.seen);

await page.reload(); await page.waitForFunction(() => window.__tw && window.__tw.whatsNew, null, { timeout: 600000 });
await page.evaluate(() => { __tw.noRender = true; });
await page.waitForTimeout(4000);
ok('after a reload it does not come back on its own', !(await panelOn()));

await page.keyboard.press('Escape'); await page.waitForTimeout(300);
const btn = page.locator('#twm button', { hasText: "What's new" });
ok('the pause menu has a What\'s new button', (await btn.count()) === 1);
await btn.click(); await page.waitForTimeout(200);
ok('it opens the panel over the menu', await panelOn() && (await page.evaluate(() => document.getElementById('twm').style.visibility)) === 'hidden');
await page.keyboard.press('Escape'); await page.waitForTimeout(200);
s = await st();
ok('Escape goes back to the pause menu, still paused', !(await panelOn()) && s.menu === true && s.paused === true && (await page.evaluate(() => document.getElementById('twm').style.visibility)) === '');
await page.keyboard.press('Escape'); await page.waitForTimeout(200);
s = await st(); ok('and Escape again resumes', s.menu === false && s.paused === false);

// the window loses focus
await page.evaluate(() => window.dispatchEvent(new Event('blur'))); await page.waitForTimeout(200);
s = await st();
ok('solo: losing focus opens the pause menu and stops the game', s.menu === true && s.paused === true);
await page.keyboard.press('Escape'); await page.waitForTimeout(200);
await page.evaluate(() => { Object.defineProperty(__tw.net, 'mode', { get: () => 'host', configurable: true }); window.dispatchEvent(new Event('blur')); });
await page.waitForTimeout(200);
s = await st();
ok('co-op (the game reports host): losing focus does nothing', s.menu === false && s.paused === false);
await page.evaluate(() => { Object.defineProperty(__tw.net, 'mode', { get: () => 'solo', configurable: true }); });

// the first-launch benchmark, forced
await page.evaluate(() => localStorage.removeItem('tidewright.graphics.v1'));
await page.goto(URL_.replace('bench=0', 'bench=1'));
await page.waitForFunction(() => window.__tw && window.__tw.bench, null, { timeout: 600000 });
await page.evaluate(() => { __tw.noRender = true; });   // software drawing takes seconds a frame: skip the drawing so the frame times are the page's own
ok('the benchmark card is up on a first launch', await page.evaluate(() => !!document.querySelector('.tw-bench, .tw-bench.off') || __tw.bench.done));
await page.waitForFunction(() => __tw.bench.done, null, { timeout: 600000 });
const b = await page.evaluate(() => ({ choice: __tw.bench.choice, n: __tw.bench.frames.length, saved: localStorage.getItem('tidewright.graphics.v1'), preset: __tw.settings.settings.preset }));
ok('it measured frames and chose a preset, and the settings took it', b.n >= 20 && ['low', 'medium', 'high', 'ultra'].includes(b.choice) && b.preset === b.choice, JSON.stringify({ n: b.n, choice: b.choice, preset: b.preset }));
ok('a chosen preset is saved, so the next launch does not run it again', !!b.saved);

ok('no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
await browser.close();
console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
process.exit(fails ? 1 : 0);
