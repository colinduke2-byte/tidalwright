// Integration co-op check (agent Z): node --import ./tests/zone/on-index.mjs tests/zone/z-coop.mjs
// Host presence size with every Phase 4 block, and that a guest uses the host's day for events and the bait-ball schedule.
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const row = (...a) => { console.log(...a); if (String(a[0]).startsWith('FAIL')) process.exitCode = 1; };
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 960, height: 540 } });
const errs = [];
const open = async (tag) => {
  const p = await ctx.newPage();
  p.on('console', (m) => { if (m.type() === 'error') errs.push(tag + ': ' + m.text()); if (m.type() === 'warning' && /presence|Co-op/.test(m.text())) errs.push(tag + ' warning: ' + m.text()); });
  p.on('pageerror', (e) => errs.push(tag + ' pageerror: ' + e.message));
  await p.goto('http://127.0.0.1:8830/index.html?net=local&play=1&lag=80&jit=20&mute=1');
  await p.waitForFunction(() => window.__tw && window.__tw.net, null, { timeout: 120000 });
  await p.evaluate(() => { __tw.noRender = true; __tw.freeze = true; });
  return p;
};
const A = await open('host'), B = await open('guest');
const adv = async (s, step = 0.1) => { for (let k = 0; k < s / step; k++) { await A.evaluate((x) => __tw.advance(x), step); await B.evaluate((x) => __tw.advance(x), step); await A.waitForTimeout(15); } };
await A.evaluate(() => { __tw.state.g.day = 9; __tw.state.g.time = 600; });   // the host is on day 9; the guest's own save says day 1
const h = await A.evaluate(() => __tw.net.host({ name: 'Ana', pal: 'islander' }));
const j = await B.evaluate((c) => __tw.net.join(c, { name: 'Ben', pal: 'coral' }), h.code);
console.log('host', h.ok, 'join', j.ok);
await adv(6);
const probe = () => { const T = __tw, out = []; T.schools.baitBalls(T.boat.position.x, T.boat.position.z, 3000, out);
  const w = T.net.hostPresence()?.w ?? {};
  return { mode: T.net.mode, myDay: T.state.g.day, hour: +T.state.hour().toFixed(2), evDay: T.events.status().day, evActive: T.events.status().active, evLeads: T.events.status().leads,
    balls: out.slice(0, 6).map((b) => [Math.round(b.x), Math.round(b.z)]), nBalls: out.length,
    wKeys: Object.fromEntries(Object.entries(w).map(([k, v]) => [k, JSON.stringify(v).length])), wBytes: JSON.stringify(w).length,
    stats: { bytes: T.net.stats.bytes, maxBytes: T.net.stats.maxBytes }, wx: T.weather.snapshot?.() && JSON.stringify(T.weather.snapshot()).length }; };
const a = await A.evaluate(probe), b = await B.evaluate(probe);
console.log('HOST ', JSON.stringify(a)); console.log('GUEST', JSON.stringify(b));
const same = JSON.stringify(a.balls) === JSON.stringify(b.balls) && a.nBalls === b.nBalls;
row((b.evDay === 9 ? 'PASS' : 'FAIL') + ' guest events use the host day', b.evDay);
row((same ? 'PASS' : 'FAIL') + ' guest bait balls match the host schedule', a.nBalls, b.nBalls);
row((b.myDay === 1 ? 'PASS' : 'FAIL') + ' guest save day untouched', b.myDay);
row((a.stats.maxBytes <= 3072 ? 'PASS' : 'FAIL') + ' host presence within the 3 KiB budget', a.stats.maxBytes);
await B.evaluate(() => __tw.net.leave()); await adv(2);
const c = await B.evaluate(probe);
row((c.evDay === 1 ? 'PASS' : 'FAIL') + ' after leaving, the guest is back on its own day', c.evDay);
console.log(errs.length ? errs.slice(0, 20).join('\n') : 'no console errors');
await browser.close();
