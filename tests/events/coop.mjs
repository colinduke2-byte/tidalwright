// Events in co-op: guests follow the host's day and forced events, and see the same sky. Served through Playwright routing.
import { createRequire } from 'module';
import { readFileSync, existsSync } from 'fs';
import { join, extname } from 'path';
const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = new URL('../../', import.meta.url).pathname;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png' };
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 800, height: 450 } });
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
  await p.goto('http://tw.test/index-events.html?net=local&play=1&lag=80&jit=20');
  await p.waitForFunction(() => window.__tw && window.__tw.net && window.__tw.events, null, { timeout: 120000 });
  await p.evaluate(() => { __tw.noRender = true; __tw.freeze = true; });
  return p;
};
const A = await open('host'), B = await open('guest');
const adv = async (s, step = 0.1) => { for (let k = 0; k < s / step; k++) { await A.evaluate((x) => __tw.advance(x), step); await B.evaluate((x) => __tw.advance(x), step); await A.waitForTimeout(15); } };
const out = [];
try {
  // the host is on day 20 (contest, a full-moon spawning and the eclipse), the guest's own save is on day 3
  await A.evaluate(() => { __tw.state.g.day = 20; __tw.state.g.time = 23.6 / 24 * 1200; });
  await B.evaluate(() => { __tw.state.g.day = 3; __tw.state.g.time = 9 / 24 * 1200; });
  const h = await A.evaluate(() => __tw.net.host({ name: 'Ana', pal: 'islander' }));
  const j = await B.evaluate((c) => __tw.net.join(c, { name: 'Ben', pal: 'coral' }), h.code);
  out.push(['host', h.ok, 'join', j.ok]);
  await adv(3);
  const S = (p) => p.evaluate(() => { const s = __tw.events.status(); return { day: s.day, hour: +s.hour.toFixed(1), active: s.active, sky: s.sky, snap: JSON.stringify(__tw.events.snapshot()) }; });
  out.push(['eclipse night: host', await S(A)], ['guest', await S(B)]);
  // the host forces a tuna run and an aurora: the guest sees both
  await A.evaluate(() => { __tw.events.force('tunarun', { spot: 'the-seam' }); __tw.events.forceSky('aurora'); __tw.state.g.time = 23.0 / 24 * 1200; });
  await adv(3);
  const a = await S(A), b = await S(B);
  out.push(['forced: host', a], ['guest', b]);
  const same = JSON.stringify(a.active) === JSON.stringify(b.active) && a.day === b.day && Math.abs(a.sky.aurora - b.sky.aurora) < 0.05 && a.sky.moon === b.sky.moon;
  out.push(['same events on both', same, 'snapshot bytes', (await A.evaluate(() => JSON.stringify(__tw.net.hostPresence?.() ?? {}).length)), 'w.ev bytes', a.snap.length]);
  // the host ends them; the guest follows
  await A.evaluate(() => { __tw.events.force(null); __tw.events.forceSky(null); });
  await adv(2);
  out.push(['after end: guest', (await S(B)).active, (await S(B)).sky.aurora]);
  // the host leaves: the guest goes back to its own day
  await A.evaluate(() => __tw.net.leave()); await adv(2);
  out.push(['after host left: guest day', (await S(B)).day]);
} finally {
  console.log(JSON.stringify(out, null, 1));
  console.log(errs.length ? 'ERRORS\n' + errs.join('\n') : 'no console errors');
  await browser.close();
}
