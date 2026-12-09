// Seasons in co-op (Phase 8, agent seasons): a guest sees the host's year (its calendar offset and day), the host's
// season storm in the weather, and goes back to its own year when the host leaves. Real net.js over the local room:
//   node --import ./tests/zone/on-index.mjs tests/seasons/coop.mjs
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 800, height: 450 } });
const errs = [];
let fails = 0, passes = 0;
const ok = (c, msg, v = '') => { if (c) passes++; else fails++; console.log(`${c ? 'PASS' : 'FAIL'} ${msg}${v !== '' ? ' : ' + JSON.stringify(v) : ''}`); };
const open = async (tag) => {
  const p = await ctx.newPage();
  p.on('console', (m) => { if (m.type() === 'error') errs.push(tag + ': ' + m.text()); });
  p.on('pageerror', (e) => errs.push(tag + ' pageerror: ' + e.message));
  await p.goto('http://127.0.0.1:8741/index.html?net=local&play=1&lag=80&jit=20');
  await p.waitForFunction(() => window.__tw && window.__tw.net && window.__tw.seasons, null, { timeout: 180000 });
  await p.evaluate(() => { __tw.noRender = true; __tw.freeze = true; });
  return p;
};
const A = await open('host'), B = await open('guest');
const adv = async (s, step = 0.1) => { for (let k = 0; k < s / step; k++) { await A.evaluate((x) => __tw.advance(x), step); await B.evaluate((x) => __tw.advance(x), step); await A.waitForTimeout(15); } };
try {
  // the host is in the storm months, the guest's own save in December
  await A.evaluate(() => { __tw.state.g.day = 40; __tw.seasons.goTo(8, 2); __tw.state.g.time = 12 / 24 * 1200; });
  await B.evaluate(() => { __tw.state.g.day = 2; __tw.state.g.time = 9 / 24 * 1200; });
  const own = await B.evaluate(() => __tw.seasons.now());
  const h = await A.evaluate(() => __tw.net.host({ name: 'Ana', pal: 'islander' }));
  const j = await B.evaluate((c) => __tw.net.join(c, { name: 'Ben', pal: 'coral' }), h.code);
  ok(h.ok && j.ok, 'host and join');
  for (let i = 0; i < 30; i++) { await adv(1); if (await B.evaluate(() => { const w = __tw.net.hostPresence()?.w; return !!(w && w.sea); })) break; }
  ok(await B.evaluate(() => __tw.net.mode === 'guest'), 'the guest is connected', await B.evaluate(() => __tw.net.mode));
  const a = await A.evaluate(() => __tw.seasons.now()), b = await B.evaluate(() => __tw.seasons.now());
  ok(a.month === 8 && b.month === a.month && b.dom === a.dom && b.season === a.season && b.off === a.off && b.day === a.day, 'the guest sees the host\'s year', { host: [a.day, a.month, a.dom, a.off], guest: [b.day, b.month, b.dom, b.off] });
  const bytes = await A.evaluate(() => JSON.stringify(__tw.seasons.snapshot()).length);
  ok(bytes < 20, 'the presence field is tiny', bytes);
  // the host's storm: the guest's weather has it too (the weather clock and the offset are the host's)
  const sig = await A.evaluate(async () => {
    const R = await import('./seasons-rules.js'), n = __tw.seasons.now(), E = R.gameHourOfCal(R.stormsOfYear(n.year)[0], n.off);
    return { E, host: __tw.weather.at(0, -300, (E - 1.5) * 50).sigma };
  });
  const gsig = await B.evaluate((E) => __tw.weather.at(0, -300, (E - 1.5) * 50).sigma, sig.E);
  ok(sig.host > 0.55 && Math.abs(gsig - sig.host) < 1e-9, 'the host\'s storm is in the guest\'s weather', [sig.host, gsig]);
  // the host leaves: the guest is back in its own December
  await A.evaluate(() => __tw.net.leave()); await adv(3);
  const back = await B.evaluate(() => __tw.seasons.now());
  ok(back.off === own.off && back.month === own.month, 'after the host leaves, the guest has its own year again', { own: [own.month, own.off], back: [back.month, back.off] });
  const saved = await B.evaluate(() => __tw.state.g.seasons.off);
  ok(saved === own.off, 'the guest\'s own save keeps its own calendar', saved);
} finally {
  ok(errs.length === 0, 'no console errors', errs.slice(0, 5));
  console.log(`${fails ? 'FAIL' : 'ALL PASS'}: ${passes} passed, ${fails} failed`);
  await browser.close();
  process.exit(fails ? 1 : 0);
}
