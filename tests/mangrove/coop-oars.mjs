// Co-op rowing (agent U): node tests/mangrove/coop-oars.mjs <port>
// Two players on index-mangrove.html over the local transport. The host ships the oars (O) and rows; the guest's copy
// of the boat must show the oars out and the sails furled, and move; the guest pressing O gets a plain sentence and
// changes nothing; the host stows the oars and the guest's oars go away.
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const port = process.argv[2] || '8821';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 960, height: 540 } });
const errs = [];
const open = async (tag) => {
  const p = await ctx.newPage();
  p.on('console', (m) => { if (m.type() === 'error') errs.push(tag + ': ' + m.text()); });
  p.on('pageerror', (e) => errs.push(tag + ' pageerror: ' + e.message));
  await p.goto(`http://127.0.0.1:${port}/index-mangrove.html?net=local&play=1&lag=80&jit=20`);
  await p.waitForFunction(() => window.__tw && window.__tw.net, null, { timeout: 120000 });
  await p.evaluate(() => { __tw.noRender = true; __tw.freeze = true; });
  return p;
};
const A = await open('host'), B = await open('guest');
const adv = async (s, step = 0.1) => { for (let k = 0; k < s / step; k++) { await A.evaluate((x) => __tw.advance(x), step); await B.evaluate((x) => __tw.advance(x), step); await A.waitForTimeout(15); } };
let fails = 0; const check = (ok, text) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}`); if (!ok) fails++; };
const h = await A.evaluate(() => __tw.net.host({ name: 'Ana', pal: 'islander' }));
const j = await B.evaluate((c) => __tw.net.join(c, { name: 'Ben', pal: 'coral' }), h.code);
check(h.ok && j.ok, 'host and join');
await adv(3);
const S = (p) => p.evaluate(() => ({ out: __tw.rowing.out, shown: +__tw.rowing.shown.toFixed(2), hoist: +__tw.boat.hoist.toFixed(2), spd: +__tw.boat.speed.toFixed(2), x: +__tw.boat.position.x.toFixed(1), z: +__tw.boat.position.z.toFixed(1), msg: __tw.player.message }));
await A.evaluate(() => { __tw.boat.speed = 0; __tw.pressed.add('KeyO'); }); await adv(1);
await A.evaluate(() => { __tw.keys.add('KeyW'); }); await adv(8);
const a1 = await S(A), b1 = await S(B);
check(a1.out && a1.hoist < 0.05 && a1.spd > 0.6, `host rows: ${JSON.stringify(a1)}`);
check(b1.shown > 0.9 && b1.hoist < 0.15 && Math.hypot(b1.x - a1.x, b1.z - a1.z) < 3, `guest sees the oars out, sails furled, the boat where the host has her: ${JSON.stringify(b1)}`);
await B.evaluate(() => { __tw.pressed.add('KeyO'); }); await adv(0.5);
const b2 = await S(B), a2 = await S(A);
check(a2.out, `guest pressing O: "${b2.msg}" (host still rowing: ${a2.out})`);
await A.evaluate(() => { __tw.keys.delete('KeyW'); __tw.pressed.add('KeyO'); }); await adv(4);
const a3 = await S(A), b3 = await S(B);
check(!a3.out && a3.hoist > 0.95 && b3.shown < 0.05, `host stows the oars: host ${JSON.stringify(a3)}, guest ${JSON.stringify(b3)}`);
check(errs.length === 0, errs.length ? 'ERRORS ' + errs.join(' | ') : 'no console errors');
await browser.close();
process.exitCode = fails ? 1 : 0;
