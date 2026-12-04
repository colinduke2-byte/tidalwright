// Co-op on the town page (routing, no server): tests/coop/coop-main.mjs's flow on index-town.html, plus the town:
// the guest sees the host's job board, the host's voyage marker, and the host's catch on the tavern board.
// node tests/town/coop-town.mjs
import { createRequire } from 'module';
import { readFileSync, existsSync } from 'fs';
import { join, extname } from 'path';
const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = new URL('../../', import.meta.url).pathname;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.css': 'text/css' };
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 960, height: 540 } });
await ctx.route('http://tw.test/**', (route) => {
  const u = new URL(route.request().url()), f = join(ROOT, decodeURIComponent(u.pathname));
  if (!existsSync(f)) return route.fulfill({ status: 404, body: 'not found' });
  route.fulfill({ status: 200, contentType: TYPES[extname(f)] ?? 'application/octet-stream', body: readFileSync(f) });
});
const errs = [];
const open = async (tag) => {
  const p = await ctx.newPage();
  p.on('console', (m) => { if (m.type() === 'error') errs.push(tag + ': ' + m.text()); });
  p.on('pageerror', (e) => errs.push(tag + ' pageerror: ' + e.message));
  await p.goto('http://tw.test/index-town.html?net=local&play=1&lag=80&jit=20');
  await p.waitForFunction(() => window.__tw && window.__tw.net, null, { timeout: 120000 });
  await p.evaluate(() => { __tw.noRender = true; __tw.freeze = true; });
  return p;
};
const A = await open('host'), B = await open('guest');
const adv = async (s, step = 0.1) => { for (let k = 0; k < s / step; k++) { await A.evaluate((x) => __tw.advance(x), step); await B.evaluate((x) => __tw.advance(x), step); await A.waitForTimeout(15); } };
let fails = 0; const ok = (c, m, v = '') => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}${v !== '' ? ' : ' + JSON.stringify(v) : ''}`); if (!c) fails++; };
const h = await A.evaluate(() => __tw.net.host({ name: 'Ana', pal: 'islander' }));
const j = await B.evaluate((c) => __tw.net.join(c, { name: 'Ben', pal: 'coral' }), h.code);
ok(h.ok && j.ok, 'host and join');
await adv(3);
const S = (p) => p.evaluate(() => ({ mode: __tw.net.mode, peers: __tw.net.peers().map((x) => x.name), pm: __tw.player.mode, remote: __tw.remote.count }));
const sa = await S(A), sb = await S(B);
ok(sa.peers.includes('Ben') && sb.peers.includes('Ana') && sb.mode === 'guest', 'both see each other', [sa, sb]);
await A.evaluate(() => { __tw.pressed.add('KeyE'); }); await adv(2);
await B.evaluate(() => __tw.net.request('seat', { seat: 'helm' })); await adv(2);
const h0 = await A.evaluate(() => __tw.boat.heading);
await B.evaluate(() => __tw.keys.add('KeyA')); await adv(3); await B.evaluate(() => __tw.keys.delete('KeyA')); await adv(1);
const h1 = await A.evaluate(() => __tw.boat.heading);
ok(Math.abs(h1 - h0) > 0.05, 'guest at the helm steers the shared boat', +(h1 - h0).toFixed(3));
// the town: shared board, voyage, catches
const boardA = await A.evaluate(() => __tw.missions.offers('gull').map((x) => x.id + ':' + x.title));
const boardB = await B.evaluate(() => __tw.missions.offers('gull').map((x) => x.id + ':' + x.title));
const seedA = await A.evaluate(() => __tw.missions.data().seed), seedB = await B.evaluate(() => __tw.missions.data().seed);
console.log(boardA, boardB);
ok(seedA !== seedB && boardA.length >= 3 && JSON.stringify(boardA.filter((x) => !/together/.test(x))) === JSON.stringify(boardB.filter((x) => !/together/.test(x))), 'the guest sees the host\'s board (different own seeds)', { host: boardA.length, guest: boardB.length });
await A.evaluate(() => __tw.town.setVoyage({ x: 2400, z: -1800, n: 'Whale water' })); await adv(2);
const vB = await B.evaluate(() => __tw.town.voyage);
ok(vB && vB.x === 2400 && vB.n === 'Whale water', 'the host\'s voyage marker reaches the guest', vB);
await A.evaluate(() => __tw.state.addCatch({ speciesId: 'tuna', name: 'Bluefin tuna', length: 2, weight: 41.2, method: 'rod' })); await adv(2);
const rowsB = await B.evaluate(() => { __tw.town.openPanel('tavern'); const t = document.querySelector('.twt-panel').innerText; __tw.town.closePanel(); return t; });
ok(/Ana/.test(rowsB) && /41\.2 kg/.test(rowsB), 'the guest\'s tavern catch board shows the host\'s catch', rowsB.split('\n').filter((l) => /Ana|You/.test(l)));
const pres = await A.evaluate(() => JSON.stringify(__tw.net.peers ? (window.__tw.net.debug?.presence ?? null) : null));
void pres;
await A.evaluate(() => __tw.net.leave()); await adv(2);
const after = await S(B);
ok(after.mode !== 'guest', 'guest falls back when the host leaves', after);
ok(errs.length === 0, 'no console errors', errs.slice(0, 5));
await browser.close();
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
