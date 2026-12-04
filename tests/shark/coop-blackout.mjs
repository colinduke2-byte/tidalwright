// node tests/shark/coop-blackout.mjs <port> : a guest blacks out in co-op: no errors, wakes out of harm's way, the session carries on.
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const port = process.argv[2] || '8802';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 960, height: 540 } });
const errs = [];
const open = async (tag) => { const p = await ctx.newPage();
  p.on('console', (m) => { if (m.type() === 'error') errs.push(tag + ': ' + m.text()); }); p.on('pageerror', (e) => errs.push(tag + ' pageerror: ' + e.message));
  await p.goto(`http://127.0.0.1:${port}/index-shark.html?net=local&play=1&lag=80&jit=20&mute=1`);
  await p.waitForFunction(() => window.__tw && window.__tw.net && window.__tw.sharks, null, { timeout: 180000 });
  await p.evaluate(() => { __tw.noRender = true; __tw.freeze = true; }); return p; };
const A = await open('host'), B = await open('guest');
const adv = async (s, step = 0.1) => { for (let k = 0; k < s / step; k++) { await A.evaluate((x) => __tw.advance(x), step); await B.evaluate((x) => __tw.advance(x), step); await A.waitForTimeout(15); } };
const h = await A.evaluate(() => __tw.net.host({ name: 'Ana', pal: 'islander' }));
const j = await B.evaluate((c) => __tw.net.join(c, { name: 'Ben', pal: 'coral' }), h.code);
await adv(3);
await B.evaluate(() => { __tw.pressed.add('KeyE'); }); await adv(3);   // the guest jumps overboard
const before = await B.evaluate(() => ({ mode: __tw.player.mode, seat: __tw.crew.mySeat }));
await B.evaluate(() => { __tw.log.add({ speciesId: 'snapper', name: 'Red snapper', length: 0.6, weight: 2.8, method: 'spear' }); __tw.danger.hurt(1, { by: 'a tiger shark', text: 'A tiger shark took' }); });
await adv(7);
const after = await B.evaluate(() => { const T = __tw, p = T.player.position; return { mode: T.player.mode, seat: T.crew.mySeat, transit: T.player.animState.transit, ground: +T.world.groundAt(p.x, p.z).toFixed(2), boatDist: +Math.hypot(p.x - T.boat.position.x, p.z - T.boat.position.z).toFixed(1), hp: T.player.health, bag: T.state.g.bag.length, net: T.net.mode, out: T.danger.blackedOut, text: T.danger.lastText }; });
const host = await A.evaluate(() => ({ net: __tw.net.mode, peers: __tw.net.peers().length, pm: __tw.player.mode }));
console.log(JSON.stringify({ host: h.ok, join: j.ok, before, after, hostAfter: host }, null, 1));
console.log(errs.length ? errs.slice(0, 10).join('\n') : 'no console errors');
await browser.close();
