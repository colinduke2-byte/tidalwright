// Two players on the main page over the local transport: host + join, shared boat, guest steers, host leaves.
// node tests/swim/coop-routed.mjs   (agent F: tests/coop/coop-main.mjs served from disk by Playwright routing, for when a web
// server cannot be started)
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const port = process.argv[2] || '8740';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 960, height: 540 } });
const errs = [];
import { readFileSync, existsSync } from 'fs';
import { join, extname } from 'path';
const ROOT = new URL('../../', import.meta.url).pathname, TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.css': 'text/css' };
await ctx.route(`http://127.0.0.1:${port}/**`, (route) => {
  const u = new URL(route.request().url()), f = join(ROOT, decodeURIComponent(u.pathname));
  if (process.env.BEFORE && ['/player.js', '/character.js', '/camera.js'].includes(u.pathname)) return route.fulfill({ status: 200, contentType: 'text/javascript', body: readFileSync(join(ROOT, 'tests/swim/before', u.pathname)) });   // BEFORE=1: the Demo 3 modules
  if (!existsSync(f)) return route.fulfill({ status: 404, body: 'not found' });
  route.fulfill({ status: 200, contentType: TYPES[extname(f)] ?? 'application/octet-stream', body: readFileSync(f) });
});
const open = async (tag) => {
  const p = await ctx.newPage();
  p.on('console', (m) => { if (m.type() === 'error') errs.push(tag + ': ' + m.text()); });
  p.on('pageerror', (e) => errs.push(tag + ' pageerror: ' + e.message));
  await p.goto(`http://127.0.0.1:${port}/index.html?net=local&play=1&lag=80&jit=20`);
  await p.waitForFunction(() => window.__tw && window.__tw.net, null, { timeout: 120000 });
  await p.evaluate(() => { __tw.noRender = true; __tw.freeze = true; });
  return p;
};
const A = await open('host'), B = await open('guest');
const adv = async (s, step = 0.1) => { for (let k = 0; k < s / step; k++) { await A.evaluate((x) => __tw.advance(x), step); await B.evaluate((x) => __tw.advance(x), step); await A.waitForTimeout(15); } };
const out = [];
const h = await A.evaluate(() => __tw.net.host({ name: 'Ana', pal: 'islander' }));
out.push(['host', h.ok, h.code]);
const j = await B.evaluate((c) => __tw.net.join(c, { name: 'Ben', pal: 'coral' }), h.code);
out.push(['join', j.ok, j.reason || '']);
await adv(3);
const S = (p) => p.evaluate(() => ({ mode: __tw.net.mode, peers: __tw.net.peers().map((x) => x.name), pm: __tw.player.mode, seat: __tw.crew.mySeat, boat: [+__tw.boat.position.x.toFixed(2), +__tw.boat.position.z.toFixed(2), +__tw.boat.heading.toFixed(3)], remote: __tw.remote.count }));
out.push(['after join host', await S(A)], ['after join guest', await S(B)]);
// host steps away from the helm (jumps overboard), guest takes the helm and steers left
await A.evaluate(() => { __tw.pressed.add('KeyE'); }); await adv(2);
await B.evaluate(() => __tw.net.request('seat', { seat: 'helm' })); await adv(2);
out.push(['seats', await S(A), await S(B)]);
const h0 = await A.evaluate(() => __tw.boat.heading);
await B.evaluate(() => __tw.keys.add('KeyA')); await adv(3); await B.evaluate(() => __tw.keys.delete('KeyA')); await adv(1);
const h1 = await A.evaluate(() => __tw.boat.heading), hb = await B.evaluate(() => __tw.boat.heading);
out.push(['guest steered: host heading change', +(h1 - h0).toFixed(3), 'guest view diff', +(hb - h1).toFixed(3)]);
// a catch is announced
await A.evaluate(() => __tw.log.add({ speciesId: 'tuna', name: 'Bluefin tuna', length: 2, weight: 41.2, method: 'rod' })); await adv(1.5);
out.push(['guest toast', await B.evaluate(() => [...document.querySelectorAll('div')].filter((d) => /caught a/.test(d.textContent) && d.children.length < 3).map((d) => d.textContent).slice(0, 1))]);
// host leaves
await A.evaluate(() => __tw.net.leave()); await adv(2);
out.push(['after host left guest', await S(B)]);
console.log(JSON.stringify(out, null, 1));
console.log(errs.length ? 'ERRORS\n' + errs.join('\n') : 'no console errors');
await browser.close();
