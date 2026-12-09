// node --import ./tests/zone/on-index.mjs tests/traders/coop.mjs
// The trading ships in co-op (traders.js): two pages over the local transport. The host sails the fleet and the guest
// draws the same ships in the same places; a ship the host moves moves for the guest; a guest's hail makes her heave to
// on the host. Prints ok or FAIL per check; exits 1 on a failure or a console error.
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 960, height: 540 } });
const errs = [];
let fails = 0;
const ok = (name, cond, detail = '') => { if (!cond) fails++; console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${detail ? '  ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) : ''}`); };
const open = async (tag) => {
  const p = await ctx.newPage(); p.setDefaultTimeout(300000);
  p.on('console', (m) => { if (m.type() === 'error') errs.push(tag + ': ' + m.text()); });
  p.on('pageerror', (e) => errs.push(tag + ' pageerror: ' + e.message));
  await p.goto('http://127.0.0.1:8743/index.html?net=local&play=1&lag=80&jit=20');
  await p.waitForFunction(() => window.__tw && window.__tw.net && window.__tw.traders && window.__tw.coophome, null, { timeout: 300000 });
  await p.evaluate(() => { __tw.noRender = true; __tw.freeze = true; localStorage.removeItem('tidewright.save.v1'); });
  return p;
};
const A = await open('host'), B = await open('guest');
const adv = async (s, step = 0.1) => { for (let k = 0; k < s / step; k++) { await A.evaluate((x) => __tw.advance(x), step); await B.evaluate((x) => __tw.advance(x), step); await A.waitForTimeout(15); } };
const ships = (p) => p.evaluate(() => __tw.traders.ships.map((s) => ({ x: s.x, z: s.z, h: s.h, v: s.v, mode: s.mode, hold: s.hold, bound: s.bound })));
const h = await A.evaluate(() => __tw.net.host({ name: 'Ana', pal: 'islander' }));
const j = await B.evaluate((c) => __tw.net.join(c, { name: 'Ben', pal: 'coral' }), h.code);
ok('host and guest are in one game', h.ok && j.ok, j.reason || '');
// the guest starts with its own fleet somewhere else: move the host's ships so the two differ by kilometres
await A.evaluate(() => { for (let i = 0; i < 8; i++) __tw.traders.put(i, 2600 + 300 * i, 900 + 150 * i, 0.4 * i); });
await adv(5);
let a = await ships(A), b = await ships(B);
const gap = () => Math.max(...a.map((s, i) => Math.hypot(s.x - b[i].x, s.z - b[i].z)));
ok('the guest draws every ship where the host has her (within 6 m, with 80 ms of lag)', gap() < 6, `${gap().toFixed(2)} m`);
const dh = Math.max(...a.map((s, i) => Math.abs(Math.atan2(Math.sin(s.h - b[i].h), Math.cos(s.h - b[i].h))))), dv = Math.max(...a.map((s, i) => Math.abs(s.v - b[i].v)));
// a ship still turning onto her course leads the guest's copy by the 4 Hz publish plus the smoothing, about half a second of turn
ok('heading (within 0.25 rad while turning), speed and next port agree', dh < 0.25 && dv < 0.3 && a.every((s, i) => s.bound === b[i].bound), `heading ${dh.toFixed(3)} rad, speed ${dv.toFixed(2)} m/s, ports ${a.filter((s, i) => s.bound !== b[i].bound).length} differ`);
const size = await A.evaluate(() => JSON.stringify(__tw.net.hostPresence?.()?.w?.tr ?? __tw.coophome.hostW?.('tr') ?? []).length);
const pub = await B.evaluate(() => JSON.stringify(__tw.coophome.hostW('tr') || []).length);
ok('the fleet is one block of under 300 bytes in the host\'s presence', pub > 40 && pub < 300, `${pub} bytes`);
await adv(6);
a = await ships(A); b = await ships(B);
ok('and they stay together as the ships sail on', gap() < 6 && a.some((s) => s.v > 2), `${gap().toFixed(2)} m`);
// a ship lying off a port on the host lies there for the guest, sails down
await A.evaluate(() => { const v = __tw.traders.view(2); v.S.mode = 'port'; v.S.wait = 200; });
await adv(10);
b = await ships(B);
ok('a ship lying off her port on the host lies there for the guest, stopped', b[2].mode === 'port' && b[2].v < 0.5, b[2]);
// the guest hails a ship: she heaves to on the host
await A.evaluate(() => { __tw.traders.put(4, __tw.boat.position.x + 40, __tw.boat.position.z + 10, 0.3); });
await adv(1.5);
const hailed = await B.evaluate(() => { const T = __tw.traders; const r = T.hail(4); return { r, open: T.isOpen, ship: T.openShip, html: (document.querySelector('.twt-panel') || {}).textContent || '' }; });
ok('the guest hails the Ebb Tern and her panel opens for the guest', hailed.r && hailed.open && hailed.ship === 'ebbtern' && /Rafael Soto/.test(hailed.html), hailed.html.slice(0, 80));
await B.evaluate(() => { __tw.state.paused = false; });   // (the panel pauses the guest's own game; let its net run for the test)
await adv(9);
a = await ships(A);
ok('and she heaves to on the host', a[4].hold === true && a[4].v < 1.2, a[4]);
await B.evaluate(() => { __tw.traders.close(); });
const sum = await A.evaluate(() => ({ mode: __tw.net.mode, hostShips: __tw.traders.ships.length })), gsum = await B.evaluate(() => ({ mode: __tw.net.mode }));
ok('host and guest are still in the game', sum.mode === 'host' && gsum.mode === 'guest', { sum, gsum, size });
console.log(errs.length ? errs.slice(0, 20).join('\n') : 'no console errors');
await browser.close();
console.log(fails || errs.length ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails || errs.length ? 1 : 0);
