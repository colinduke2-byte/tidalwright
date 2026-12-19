// Phase 14 wave 2, co-op in the page (audit C11, C13, C19, C20 and the guest's Continue): one browser, two pages over the local
// transport, about 4 minutes. Run it alone (the machine is shared):
//   node --import ./tests/zone/on-index.mjs tests/coop/coop2-browser.mjs
// C20  the guest ashore with the host's boat 3 km off: the world chart marks the guest where it stands.
// C13  the guest gives coins to the Key fund 22 times while the host's page is busy for 3 s: every coin that left the guest
//      reached the fund, the ones refused came back, and the guest was told.
// Continue  the guest ashore does Quit to title and Continue: it is still ashore where it was, not at the host's helm 3 km off.
// C19  the host sails onto the open sea with the guest aboard: the guest's HUD line and planner show the host's stores.
// C11  the host stands a watch and opens the pause menu for 10 s: she waits (she sailed 1.3 km with the clock stopped).
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 900, height: 500 } });
const errs = [];
let fails = 0;
const ok = (name, cond, info = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${info !== '' ? '  ' + (typeof info === 'string' ? info : JSON.stringify(info)) : ''}`); if (!cond) fails++; };
const open = async (tag) => {
  const p = await ctx.newPage(); p.setDefaultTimeout(240000);
  p.on('console', (m) => { if (m.type() === 'error') errs.push(tag + ': ' + m.text()); });
  p.on('pageerror', (e) => errs.push(tag + ' pageerror: ' + e.message));
  await p.goto('http://127.0.0.1:8867/index.html?net=local&play=1&mute=1&hour=12');
  await p.waitForFunction(() => window.__tw && window.__tw.net && window.__tw.regionLoader && window.__twChart && window.__tw.home, null, { timeout: 240000 });
  await p.evaluate(async () => { __tw.noRender = true; __tw.freeze = true; window.__O = await import('/origin.js'); window.__R = await import('/region.js'); });
  return p;
};
const A = await open('host'), B = await open('guest');
const h = await A.evaluate(() => __tw.net.host({ name: 'Ana', pal: 'islander' }));
const j = await B.evaluate((c) => __tw.net.join(c, { name: 'Ben', pal: 'coral' }), h.code);
ok('host and guest in one game', h.ok && j.ok);
const step = async (n) => { for (let i = 0; i < n; i++) { await A.evaluate(() => __tw.advance(1 / 30)); await B.evaluate(() => __tw.advance(1 / 30)); await A.waitForTimeout(12); } };
await step(60);
const G = (P) => P.evaluate(() => { const T = __tw, b = T.boat.position, p = T.player.position, O = __O.ORIGIN; return { mode: T.player.mode, net: T.net.mode, title: T.menu.onTitle, paused: T.state.paused,
  boat: [Math.round(b.x + O.x), Math.round(b.z + O.z)], me: [Math.round(p.x + O.x), Math.round(p.z + O.z)] }; });

// ---- C20: the guest ashore, the host's boat 3 km off
await A.evaluate(() => { const T = __tw; T.weather.force('calm', { instant: true }); T.player.setMode('helm'); T.boat.speed = 0; });
await B.evaluate(() => { const T = __tw, f = T.world.fire; T.player.setMode('walk', { x: f.x + 2, z: f.z }); });
await step(20);
await A.evaluate(() => { __tw.boat.position.x += 3000; __tw.boat.position.z += 1500; __tw.boat.speed = 0; });
await step(40);
{
  const g = await G(B), w = await B.evaluate(() => __twChart.where());
  ok('C20: the guest\'s "You" is where the guest stands ashore, not the host\'s boat', Math.hypot(w.x - g.me[0], w.z - g.me[1]) < 2 && Math.hypot(g.boat[0] - g.me[0], g.boat[1] - g.me[1]) > 2000, { you: [Math.round(w.x), Math.round(w.z)], g });
  const a = await G(A), wa = await A.evaluate(() => __twChart.where());
  ok('C20: the host at the helm: "You" is the boat', Math.hypot(wa.x - a.boat[0], wa.z - a.boat[1]) < 2, { you: [Math.round(wa.x), Math.round(wa.z)], a });
}

// ---- C13: the host's page busy for 3 s while the guest gives 22 times
{
  await B.evaluate(() => { __tw.state.g.money = 5000; window.__st = []; __tw.net.on('status', (t) => __st.push(t)); });
  const f0 = await A.evaluate(() => __tw.home.fund);
  const busy = A.evaluate(() => { const end = performance.now() + 3000; while (performance.now() < end) { /* a long frame */ } });
  await B.waitForTimeout(300);
  const res = [];
  for (let k = 0; k < 22; k++) { res.push(await B.evaluate(() => __tw.home.giveCoins(100))); await B.waitForTimeout(100); }
  await busy; await step(90);
  const f1 = await A.evaluate(() => __tw.home.fund), g = await B.evaluate(() => ({ money: __tw.state.g.money, st: __st.slice() }));
  const refused = res.filter((r) => !r.ok);
  ok('C13: every coin that left the guest reached the Key fund', f1 - f0 === 5000 - g.money, { spent: 5000 - g.money, fund: f1 - f0 });
  ok('C13: past 16 waiting, a give is refused, the coins stay, and the guest is told plainly', refused.length > 0 && refused.every((r) => r.reason && r.reason === g.st[0]) && g.st.length > 0 && 5000 - g.money === 100 * (22 - refused.length),
    { refused: refused.length, said: g.st[0] });
}

// ---- Continue: the guest ashore quits to the title and continues
{
  const g0 = await G(B);
  const click = (act) => B.evaluate((act) => { const b = [...document.querySelectorAll(`button[data-act="${act}"]`)].find((x) => x.offsetParent); if (b) b.click(); return !!b; }, act);
  await B.evaluate(() => __tw.menu.open()); await step(5);
  const c = [await click('quit'), await click('quit-save')]; await step(20);
  const mid = await G(B);
  c.push(await click('continue')); await step(60);
  const g1 = await G(B);
  ok('Continue: the guest is back in the game, in the session', c.every(Boolean) && mid.title && !g1.title && !g1.paused && g1.net === 'guest', { c, g1 });
  ok('Continue: the guest is ashore where it was (it went to the host\'s helm 3 km off)', g1.mode === 'walk' && Math.hypot(g1.me[0] - g0.me[0], g1.me[1] - g0.me[1]) < 3, { before: g0, after: g1 });
}

// ---- C19: the guest aboard, the host sails onto the open sea
await A.evaluate(() => { __tw.boat.position.x -= 3000; __tw.boat.position.z -= 1500; });
await step(20);
await B.evaluate(() => __tw.crew.standAt(0, 0)); await step(30);
const ring = await A.evaluate(async () => { const { ringOf } = await import('/regions/loader.js'); return ringOf((await import('/regions/home/region.js')).default); });
await A.evaluate((x) => { __tw.boat.position.x = x; __tw.boat.position.z = -1500; __tw.boat.heading = Math.PI / 2; }, ring - 900);
for (let k = 0; k < 50; k++) { await A.evaluate(() => { __tw.boat.position.x += 100; __tw.boat.speed = 4; }); await step(1); }
await step(60);
{
  const s = (P) => P.evaluate(() => { const v = __twVoyage.stores.view(), el = document.querySelector('.twy-stores'); __twChart.open(); const pl = document.querySelector('.twwc-plan').innerText.replace(/\s+/g, ' '); __twChart.close();
    return { region: __R.REGION.id, mode: __tw.player.mode, voyage: !!__tw.state.g.voyage, view: v && { food: v.food, water: v.water, crew: v.crew, host: !!v.host }, hud: el && el.style.display !== 'none' ? el.textContent : '', plan: /Stores aboard (.*?)(Forecast|$)/.exec(pl)?.[1] || pl.slice(0, 80) }; });
  const a = await s(A), b = await s(B);
  ok('C19: the host is on a voyage on the open sea with its stores', a.region === 'open' && a.voyage && a.view && !a.view.host, a);
  ok('C19: the guest aboard reads the host\'s stores (no voyage of its own)', b.mode === 'crew' && !b.voyage && b.view && b.view.host && Math.abs(b.view.food - a.view.food) < 0.05 && Math.abs(b.view.water - a.view.water) < 0.05, b);
  ok('C19: the guest\'s HUD line shows them', /^Water \d+\.\d and food \d+\.\d crew-days for \d+ aboard\.$/.test(b.hud), b.hud);
  ok('C19: the guest\'s planner shows what is aboard, not "not tracked yet"', !/not tracked/.test(b.plan) && /aboard \(/.test(b.plan), b.plan);
}

// ---- C11: the host on a watch opens the menu
{
  await step(30);
  const st = () => A.evaluate(() => { const T = __tw, b = T.boat.position, O = __O.ORIGIN; return { on: __twVoyage.on, why: __twVoyage.lastWhy, gx: b.x + O.x, gz: b.z + O.z, time: T.state.g.time, paused: T.state.paused }; });
  await A.evaluate(() => { const T = __tw; T.yard.shown.up.vane = 1; T.yard.record.up.vane = 1; }); await step(20);
  // the guest aboard is asked first: it agrees with E
  const r = await A.evaluate(() => { const T = __tw; T.yard.pilot.on = true; T.yard.pilot.compass = true; T.yard.pilot.hdg = Math.PI / 2; return __twVoyage.start(); });
  for (let k = 0; k < 20 && !(await A.evaluate(() => __twVoyage.on)); k++) { await B.evaluate(() => { __tw.pressed.add('KeyE'); __tw.advance(0.05); }); await step(5); }
  await step(30);
  const s0 = await st();
  ok('C11: the host stands a watch (the guest aboard agreed)', s0.on, { r: r.text, why: s0.why });
  await A.evaluate(() => __tw.menu.open());
  const p0 = await st(); await step(300); const p1 = await st();
  const moved = Math.hypot(p1.gx - p0.gx, p1.gz - p0.gz);
  ok('C11: with the host\'s menu open for 10 s she waits on watch (no sailing with the clock stopped)', p1.paused && p1.on && moved < 0.01, `${moved.toFixed(2)} m`);
  await A.evaluate(() => __tw.menu.close()); await step(30);
  const s1 = await st();
  ok('C11: the menu closed, she sails on watch again', s1.on && Math.hypot(s1.gx - p1.gx, s1.gz - p1.gz) > 50, `${Math.hypot(s1.gx - p1.gx, s1.gz - p1.gz).toFixed(0)} m in 1 s`);
}

console.log('console errors: ' + errs.length + (errs.length ? '\n  ' + errs.slice(0, 8).join('\n  ') : ''));
ok('no console errors', errs.length === 0);
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
await browser.close();
process.exit(fails ? 1 : 0);
