// Weather over co-op: host and guest on index-wx.html with the local transport. The guest must follow the host's weather.
// node tests/wx/coop-wx.mjs <port>
import { createRequire } from 'module';
let chromium;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); }
catch { ({ chromium } = createRequire(process.env.PW_FROM || '/tmp/x.mjs')('playwright')); }
const port = process.argv[2] || '8784';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 960, height: 540 } });
const errs = [];
const open = async (tag) => {
  const p = await ctx.newPage();
  p.on('console', (m) => { if (m.type() === 'error') errs.push(tag + ': ' + m.text()); });
  p.on('pageerror', (e) => errs.push(tag + ' pageerror: ' + e.message));
  await p.goto(`http://127.0.0.1:${port}/index-wx.html?net=local&play=1&lag=80&jit=20`);
  await p.waitForFunction(() => window.__tw && window.__tw.net, null, { timeout: 120000 });
  await p.evaluate(() => { __tw.noRender = true; __tw.freeze = true; });
  return p;
};
const A = await open('host'), B = await open('guest');
const adv = async (s, step = 0.1) => { for (let k = 0; k < s / step; k++) { await A.evaluate((x) => __tw.advance(x), step); await B.evaluate((x) => __tw.advance(x), step); await A.waitForTimeout(15); } };
const out = [];
const h = await A.evaluate(() => __tw.net.host({ name: 'Ana', pal: 'islander' }));
const j = await B.evaluate((c) => __tw.net.join(c, { name: 'Ben', pal: 'coral' }), h.code);
out.push(['host', h.ok, 'join', j.ok]);
await adv(3);
const S = (p) => p.evaluate(() => { const w = __tw.weather, s = w.state, r = __tw.ocean.rogue; return { mode: __tw.net.mode, kind: s.kind, forced: w.forced, time: +w.time.toFixed(1), wind: +s.wind.speed.toFixed(2), dir: +s.wind.dir.toFixed(3), wave: +s.wave.toFixed(2), rain: +s.rain.toFixed(2), rogue: w.rogueActive ? [Math.round(r.x), Math.round(r.z), +r.amp.toFixed(1), +(__tw.clock.t - r.t0).toFixed(1)] : 0 }; });
out.push(['calm host', await S(A)], ['calm guest', await S(B)]);
// The host sails away from the island, then its weather turns to a storm (not instant): the guest's must follow.
await A.evaluate(() => { __tw.boat.position.set(700, 0, -900); __tw.weather.force('storm'); }); await adv(60, 0.5);
out.push(['storm +60 s host', await S(A)], ['storm +60 s guest', await S(B)]);
out.push(['snapshot', await A.evaluate(() => JSON.stringify(__tw.weather.snapshot())), 'bytes', await A.evaluate(() => JSON.stringify(__tw.weather.snapshot()).length)]);
// A rogue wave thrown on the host shows up on the guest, at the same place and age; the guest gets the warning too.
await A.evaluate(() => { __tw.weather.rogue({ offset: 0, amp: 4 }); }); await adv(5);
out.push(['rogue host', await S(A)], ['rogue guest', await S(B)]);
out.push(['snapshot with rogue', await A.evaluate(() => JSON.stringify(__tw.weather.snapshot())), 'bytes', await A.evaluate(() => JSON.stringify(__tw.weather.snapshot()).length)]);
let said = null;
for (let k = 0; k < 16 && !said; k++) { await adv(1); said = await B.evaluate(() => (__tw.player.message ? [__tw.player.message, +(__tw.clock.t - __tw.ocean.rogue.t0).toFixed(1)] : null)); }
out.push(['guest message, wave age s', said, 'host message', await A.evaluate(() => __tw.player.message)]);
await adv(6);
out.push(['after the hit: host mode', await A.evaluate(() => __tw.player.mode), 'guest mode', await B.evaluate(() => __tw.player.mode)]);
// Host leaves: the guest is solo again and its own weather (the drifting fronts) takes over without a jump in the clock.
await A.evaluate(() => __tw.net.leave()); await adv(2);
const g = await S(B); out.push(['after host left, guest', g]);
console.log(out.map((r) => JSON.stringify(r)).join('\n'));
console.log(errs.length ? 'ERRORS\n' + errs.join('\n') : 'no console errors');
await browser.close();
