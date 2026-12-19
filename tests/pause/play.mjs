// The stuck pause, played (Phase 14, audit C1 and C2; pause.js). One headless browser, about a minute:
//   flock <lock> node --import ./tests/zone/on-index.mjs tests/pause/play.mjs
// Esc is pressed while each of the three timed covers is up, and the pause menu is opened and closed over each in the
// orders that used to freeze the game: the "slept until morning" card (travel.js), the market bed (market.js) and the
// "Loading the sea where you saved" cover (index.html). After each the game must be running: no hold left, the clock moving.
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');

let fail = 0;
const ok = (name, cond, info = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond || !info ? '' : '  ' + (typeof info === 'string' ? info : JSON.stringify(info))}`); if (!cond) fail++; };
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 960, height: 540 } });
const p = await ctx.newPage();
const errs = [];
p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
p.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
p.setDefaultTimeout(240000);
await p.goto('http://127.0.0.1:8843/index.html?play=1&mute=1');
await p.waitForFunction(() => window.__tw && window.__tw.player && window.__tw.travel && window.__tw.pauseHolders, null, { timeout: 240000 });
const q = (fn, a) => p.evaluate(fn, a);
const snap = () => q(() => ({ menu: __tw.menu.isOpen, paused: __tw.state.paused, holders: __tw.pauseHolders(), card: __tw.travel.busy, bed: __tw.market.sleeping }));
const esc = async () => { await p.keyboard.press('Escape'); await p.waitForTimeout(300); };
/** The game is running: nobody holds the pause, and the game clock moves in real time. */
async function runs(what) {
  const a = await q(() => ({ paused: __tw.state.paused, holders: __tw.pauseHolders(), menu: __tw.menu.isOpen, t: __tw.state.g.day * 1200 + __tw.state.g.time }));
  let moved = true;
  try { await p.waitForFunction((t0) => __tw.state.g.day * 1200 + __tw.state.g.time > t0 + 0.2, a.t, { timeout: 30000 }); } catch (e) { moved = false; }
  ok(`${what}: the game runs (nothing holds the pause, the clock moves)`, a.paused === false && a.holders.length === 0 && !a.menu && moved, { ...a, moved });
}
await q(() => { __tw.noRender = true; });
await runs('at the start');

// ---- A. the "slept until morning" card ----
await q(() => { __tw.state.g.time = 21 / 24 * 1200; __tw.travel.sleep({ ashore: true }); });
let s = await snap();
ok('A. sleeping: the card is up and holds the pause', s.card && s.paused && s.holders.includes('travel-card'), s);
await p.waitForTimeout(300);
await esc(); s = await snap();
ok('A. Esc on the card does not open the pause menu', !s.menu && s.paused && s.card, s);
await q(() => __tw.menu.open()); s = await snap();   // anything else that opens it (menu.open is public: the lost-focus pause, a panel going back to it)
ok('A. the menu opened over the card by code: both hold the pause', s.menu && s.holders.includes('menu') && s.holders.includes('travel-card'), s);
await p.waitForFunction(() => !__tw.travel.busy, null, { timeout: 60000 });
s = await snap();
ok('A. the card ended under the open menu: still paused, by the menu alone', s.menu && s.paused && s.holders.join() === 'menu', s);
await esc();
await runs('A. the menu closed after the card ended under it (this froze the game before)');
await esc(); await esc();
await runs('A. the menu opened and closed once more');

// ---- B. the market bed ----
await q(() => { __tw.state.g.time = 21 / 24 * 1200; __tw.market.sleep(); });
s = await snap();
ok('B. the market bed: the fade is up and holds the pause', s.bed && s.paused && s.holders.includes('market-sleep'), s);
await p.waitForTimeout(300);
await esc(); s = await snap();
ok('B. Esc on the bed\'s card does not open the pause menu', !s.menu && s.paused && s.bed, s);
await q(() => __tw.menu.open());
await p.waitForFunction(() => !__tw.market.sleeping, null, { timeout: 60000 });
s = await snap();
ok('B. the bed\'s card ended under the open menu: still paused, by the menu alone', s.menu && s.paused && s.holders.join() === 'menu', s);
await esc();
await runs('B. the menu closed after the bed\'s card ended under it');

// ---- C. the "Loading the sea where you saved" cover (a save in the proving ground; its package is held back 4 s) ----
await q(() => {
  const L = __tw.regionLoader, real = L.prefetch.bind(L);
  L.prefetch = (id) => real(id).then((r) => new Promise((res) => setTimeout(() => res(r), 4000)));
  __tw.state.g.world = { region: 'test', origin: { ix: 24, iz: -10 }, boat: { x: 0, z: 0, heading: 0, anchor: 0, reef: 0 }, player: { mode: 'helm', x: 0, z: 0 } };
  __tw.menu.onContinue();   // what the title's Continue does after state.load()
});
const cover = () => q(() => [...document.body.children].some((e) => e.getAttribute('role') === 'status' && e.style.display !== 'none' && /Loading the sea/.test(e.textContent)));
s = await snap();
ok('C. loading: the cover is up and holds the pause', (await cover()) && s.paused && s.holders.includes('world-load'), s);
await esc(); s = await snap();
ok('C. Esc on the cover opens the pause menu (a way out while it loads)', s.menu && s.holders.includes('menu') && s.holders.includes('world-load'), s);
await esc(); s = await snap();
ok('C. the menu closed while it still loads: the cover alone keeps the pause', !s.menu && s.paused && s.holders.join() === 'world-load' && (await cover()), s);
await esc();
await p.waitForFunction(() => !__tw.pauseHolders().includes('world-load'), null, { timeout: 120000 });
s = await snap();
ok('C. the load ended under the open menu: the cover is gone, still paused by the menu alone', s.menu && s.paused && s.holders.join() === 'menu' && !(await cover()), s);
await esc();
await runs('C. the menu closed after the load ended under it');
ok('C. the save was placed in its region', (await q(() => __tw.regionLoader.state)) === 'test');

ok(errs.length === 0 ? 'no console errors' : `${errs.length} console errors`, errs.length === 0, errs.slice(0, 4));
await browser.close();
console.log(fail ? `${fail} FAILED` : 'ALL PASS');
process.exit(fail ? 1 : 0);
