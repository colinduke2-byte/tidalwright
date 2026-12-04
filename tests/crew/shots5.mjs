// Screenshots into p4shots/crew5/: a guest at each crew station of the schooner, seen from the guest's own page.
//   node --import ./tests/zone/on-index.mjs tests/crew/shots5.mjs
import { createRequire } from 'module';
import { mkdirSync } from 'fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = new URL('../../', import.meta.url).pathname, OUT = ROOT + 'p4shots/crew5/';
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 960, height: 540 } });
const errs = [];
const open = async (tag) => {
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(tag + ': ' + e.message));
  await p.goto('http://127.0.0.1:8854/index.html?net=local&play=1&mute=1&hour=10', { timeout: 180000 });
  await p.waitForFunction(() => window.__tw && window.__tw.net && window.__tw.yard, null, { timeout: 180000 });
  await p.evaluate(() => { __tw.noRender = true; __tw.freeze = true; });
  return p;
};
const A = await open('host'), B = await open('guest'), pages = [A, B];
const adv = async (s) => { for (let k = 0; k < Math.round(s * 30); k++) { for (const p of pages) await p.evaluate(() => __tw.advance(1 / 30)); await A.waitForTimeout(8); } };
await A.evaluate(() => { __tw.state.g.money = 1e5; __tw.yard.buyTier(1); __tw.yard.buyTier(2); });
const h = await A.evaluate(() => __tw.net.host({ name: 'Ana', pal: 'islander' }));
await B.evaluate((c) => __tw.net.join(c, { name: 'Ben', pal: 'coral' }), h.code);
await A.evaluate(() => { const tw = __tw, w = tw.ocean.wind; tw.boat.position.set(-60, 0, -260); tw.boat.heading = w.dir + Math.PI / 2; });
await adv(4);
for (let k = 0; k < 40 && !(await B.evaluate(() => __tw.crew.debug.hostCv >= 2 && __tw.yard.shown.tier === 2)); k++) await adv(0.5);
const shot = async (p, name) => { await p.bringToFront(); await p.evaluate(() => new Promise((r) => { __tw.noRender = false; requestAnimationFrame(() => requestAnimationFrame(() => r())); }));
  await p.screenshot({ path: OUT + name + '.png' }); await p.evaluate(() => { __tw.noRender = true; }); };
for (const id of ['helm', 'sails', 'm1', 'head', 'look', 'rod']) {
  await B.evaluate((id) => { const c = __tw.crew, s = c.debug.spotOf(id, { x: 0, z: 0, f: 0 }); c.debug.my.lx = s.x + 0.1; c.debug.my.lz = s.z; }, id);
  await adv(0.4); await B.evaluate(() => __tw.pressed.add('KeyE')); await adv(3);
  const s = await B.evaluate(() => ({ seat: __tw.crew.mySeat, mode: __tw.player.mode }));
  console.log(id, JSON.stringify(s));
  await shot(B, `guest-at-${id}`);
  if (id === 'm1') await shot(A, 'host-view-guest-at-foresail');
  await B.evaluate(() => __tw.pressed.add('KeyE')); await adv(1.5);
}
console.log('page errors:', errs.length, errs.slice(0, 4));
await browser.close();
