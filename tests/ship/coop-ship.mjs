// Co-op: the host's anchor and reefs reach the guest, and a guest at the helm can ask for both (keys X and R).
// node tests/ship/coop-ship.mjs <port> [page]
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const port = process.argv[2] || '8785', pageName = process.argv[3] || 'index.html';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 960, height: 540 } });
const errs = [];
const open = async (tag) => {
  const p = await ctx.newPage();
  p.on('console', (m) => { if (m.type() === 'error') errs.push(tag + ': ' + m.text()); });
  p.on('pageerror', (e) => errs.push(tag + ' pageerror: ' + e.message));
  await p.goto(`http://127.0.0.1:${port}/${pageName}?net=local&play=1&lag=80&jit=20`);
  await p.waitForFunction(() => window.__tw && window.__tw.net, null, { timeout: 120000 });
  await p.evaluate(() => { __tw.noRender = true; __tw.freeze = true; });
  return p;
};
const A = await open('host'), B = await open('guest');
const adv = async (s, step = 0.1) => { for (let k = 0; k < s / step; k++) { await A.evaluate((x) => __tw.advance(x), step); await B.evaluate((x) => __tw.advance(x), step); await A.waitForTimeout(15); } };
const S = (p) => p.evaluate(() => ({ anchor: __tw.boat.anchorState, reef: __tw.boat.reef, hoist: +__tw.boat.hoist.toFixed(2), spd: +__tw.boat.speed.toFixed(2), seat: __tw.crew.mySeat,
  x: +__tw.boat.position.x.toFixed(1), z: +__tw.boat.position.z.toFixed(1) }));
const press = async (p, code) => { await p.evaluate((c) => __tw.pressed.add(c), code); };
const out = [];
const h = await A.evaluate(() => __tw.net.host({ name: 'Ana', pal: 'islander' }));
const j = await B.evaluate((c) => __tw.net.join(c, { name: 'Ben', pal: 'coral' }), h.code);
out.push(['host/join', h.ok, j.ok]);
await adv(3);
await press(A, 'KeyR'); await adv(1.5);
out.push(['host pressed R', await S(A), await S(B)]);
await press(A, 'KeyX'); await adv(6);
out.push(['knock lean reaches the guest', await A.evaluate(() => { const h = __tw.boat.heading; __tw.boat.knock(-Math.cos(h), Math.sin(h), 1); __tw.advance(0.3); return +__tw.boat.kick.toFixed(2); }), await (async () => { await adv(0.6); return B.evaluate(() => +__tw.boat.kick.toFixed(2)); })()]);
out.push(['host pressed X', await S(A), await S(B)]);
await press(A, 'KeyX'); await adv(14);
out.push(['host pressed X again', await S(A), await S(B)]);
// the host leaves the helm, the guest takes it and works the ship
await press(A, 'KeyE'); await adv(2);
await B.evaluate(() => __tw.net.request('seat', { seat: 'helm' })); await adv(2);
await press(B, 'KeyR'); await adv(2);
out.push(['guest at the helm pressed R', await S(A), await S(B)]);
await press(B, 'KeyX'); await adv(6);
out.push(['guest pressed X', await S(A), await S(B)]);
console.log(out.map((r) => JSON.stringify(r)).join('\n'));
console.log(errs.length ? 'ERRORS\n' + errs.join('\n') : 'no console errors');
await browser.close();
