// Two players on the main page over the local transport: host + join, shared boat, guest steers, host leaves.
// node tests/light/coop-light.mjs <port>  (lighthouse sync: guest finds go to the host, the host's relit light shows for the guest)
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const port = process.argv[2] || '8740';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 960, height: 540 } });
const errs = [];
const open = async (tag) => {
  const p = await ctx.newPage();
  p.on('console', (m) => { if (m.type() === 'error') errs.push(tag + ': ' + m.text()); });
  p.on('pageerror', (e) => errs.push(tag + ' pageerror: ' + e.message));
  await p.goto(`http://127.0.0.1:${port}/index-light.html?net=local&play=1&lag=80&jit=20`);
  await p.waitForFunction(() => window.__tw && window.__tw.net, null, { timeout: 120000 });
  await p.evaluate(() => { __tw.noRender = true; __tw.freeze = true; });
  return p;
};
const A = await open('host'), B = await open('guest');
const adv = async (s, step = 0.1) => { for (let k = 0; k < s / step; k++) { await A.evaluate((x) => __tw.advance(x), step); await B.evaluate((x) => __tw.advance(x), step); await A.waitForTimeout(15); } };
const out = []; let bad = 0;
const ok = (c, msg) => { console.log((c ? 'PASS ' : 'FAIL ') + msg); if (!c) bad++; };
const h = await A.evaluate(() => __tw.net.host({ name: 'Ana', pal: 'islander' }));
const j = await B.evaluate((c) => __tw.net.join(c, { name: 'Ben', pal: 'coral' }), h.code);
ok(h.ok && j.ok, 'host and guest connected');
await adv(3);
// the guest finds the lens: it is sent to the host's lighthouse
await B.evaluate(() => { __tw.state.g.light.p.lens = 1; __tw.net.request('lh', { p: 'lens' }); }); await adv(1.5);
const hostLens = await A.evaluate(() => __tw.state.g.light.p.lens || 0);
ok(hostLens === 1, `the guest's lens reached the host (host lens state ${hostLens})`);
const guestLit0 = await B.evaluate(() => __tw.lighthouse.isLit);
ok(!guestLit0, 'the guest sees a dark lighthouse while the host has not relit it');
// the host fits everything and lights it
await A.evaluate(() => { const g = __tw.state.g.light; for (const id of ['log', 'lens', 'weights', 'lamp', 'bell', 'oil']) g.p[id] = 2; g.door = 1; g.lit = 1; });
await adv(2);
const snapA = await A.evaluate(() => JSON.stringify(__tw.lighthouse.snapshot()));
const r = await B.evaluate(() => ({ lit: __tw.lighthouse.isLit, own: __tw.state.g.light.lit || 0, snap: JSON.stringify(__tw.lighthouse.snapshot()) }));
ok(r.lit && !r.own, `the guest sees the host's relit light (guest view ${r.snap}, host ${snapA}; guest's own save unlit)`);
// night: the guest's lamp is on
await B.evaluate(() => { __tw.state.g.time = 23 / 24 * 1200; __tw.weather.force("calm", { instant: true }); }); await A.evaluate(() => { __tw.state.g.time = 23 / 24 * 1200; __tw.weather.force("calm", { instant: true }); }); await adv(1);
const on = await B.evaluate(() => __tw.lighthouse.isOn);
ok(on, 'at night the lamp burns for the guest');
await A.evaluate(() => __tw.net.leave()); await adv(2);
const after = await B.evaluate(() => __tw.lighthouse.isLit);
ok(!after, 'after the host leaves the guest falls back to their own (dark) lighthouse');
ok(errs.length === 0, 'zero console errors' + (errs.length ? '\n' + errs.join('\n') : ''));
console.log(bad ? `${bad} FAILED` : 'ALL PASS');
await browser.close();
process.exit(bad ? 1 : 0);
