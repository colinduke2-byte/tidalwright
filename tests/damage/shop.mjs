// The Gullhaven chandlery panel and the Driftwood Key Boat stores tab: buy each kit, screenshots to p4shots/damage/.
//   node --import ./tests/zone/on-index.mjs tests/damage/shop.mjs [label]
import { open, ROOT } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
mkdirSync(ROOT + 'p4shots/damage', { recursive: true });
const label = process.argv[2] || 'now';
const rows = []; const ok = (name, pass, info = '') => rows.push(`${pass ? 'PASS' : 'FAIL'}  ${name}${info ? '  ' + (typeof info === 'string' ? info : JSON.stringify(info)) : ''}`);
const h = await open('index.html', 'play=1&hour=11', { width: 1280, height: 720 });
h.page.on('crash', () => console.log('THE PAGE CRASHED')); h.page.on('close', () => console.log('page closed'));
h.page.on('pageerror', (e) => console.log('pageerror stack:', String(e.stack).slice(0, 600)));
// DOM clicks go through element.click(): a Playwright mouse click can stall on this page while the game holds the pointer
const click = (sel) => h.page.$eval(sel, (el) => el.click());
const raf = () => h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
await h.ev(async () => {
  const tw = __tw; tw.freeze = true; tw.noRender = true; tw.state.g.money = 400;
  const L = tw.town.layout || tw.town.computeLayout(), q = L.spots.chandlery;
  __twTeleport(q.x, q.z + 1, 'walk', null, 0); for (let i = 0; i < 40; i++) tw.advance(0.1);
  for (let i = 0; i < 200 && !tw.state.interactables.some((x) => x.id === 'chandlery'); i++) { for (let k = 0; k < 10; k++) tw.advance(0.05); await new Promise((r) => setTimeout(r, 60)); }   // (the town is built over many frames)
});
const it = await h.ev(() => { const i = __tw.state.interactables.find((x) => x.id === 'chandlery'); if (i) i.use(); return !!i; });
await raf(); ok('the chandlery is there to use', it, await h.ev(() => ({ at: __tw.player.position.toArray().map(Math.round), open: !!document.querySelector('.twt-body'), near: __tw.state.interactables.length })));
await h.page.waitForSelector('.twt-body', { timeout: 20000 }).catch(async () => { console.log(rows.join('\n'), await h.ev(() => [...document.querySelectorAll('[class*="twt"]')].map((e) => e.className + ' ' + getComputedStyle(e).display + ' ' + e.getBoundingClientRect().height))); process.exit(1); });
await click('[data-act="chtab"][data-tab="boat"]'); await raf();   // Phase 14: the chandlery has tabs; the kits are on the Boat tab
ok('chandlery panel opens with the kit stock', it && (await h.page.locator('[data-act="dmgkit"]').count()) === 3, { it });
await h.page.screenshot({ path: `${ROOT}p4shots/damage/${label}-chandlery-0.png` });
const buyAll = async (sel, tag) => {
  for (const id of ['patch', 'sail', 'rope']) { await click(`${sel} [data-kit="${id}"]`); await raf(); }
  await h.page.screenshot({ path: `${ROOT}p4shots/damage/${label}-${tag}.png` });
};
await buyAll('.twt-body', 'chandlery-1');
const a = await h.ev(() => ({ kits: { ...__tw.damage.kits }, money: __tw.state.g.money, note: document.querySelector('.twt-note')?.textContent }));
ok('chandlery: each kit bought once, 100 coins paid', a.kits.patch === 1 && a.kits.sail === 1 && a.kits.rope === 1 && a.money === 300, a);
await click('.twt-x'); await raf();
// the market tab at home
await h.ev(async () => { const tw = __tw; tw.state.g.money = 400; __twTeleport(0, -30, 'walk', null, 0); for (let i = 0; i < 5; i++) tw.advance(0.1); tw.market.unlockAll(); tw.market.open(); });
await raf(); await click(`.twm-groups [data-group="${await h.ev(() => __tw.market.groupOf('boatstores'))}"]`); await raf();   // Phase 14 (SH-03): pick the tab's group first
await click('[data-key="t-boatstores"]'); await raf();
ok('Kits tab lists three kits', (await h.page.locator('.twm-row [data-kit]').count()) === 3);
await h.page.screenshot({ path: `${ROOT}p4shots/damage/${label}-market-0.png` });
await buyAll('', 'market-1');
const b = await h.ev(() => ({ kits: { ...__tw.damage.kits }, money: __tw.state.g.money }));
ok('market: each kit bought once more', b.kits.patch === 2 && b.kits.sail === 2 && b.kits.rope === 2 && b.money === 300, b);
// too poor and too many
await h.ev(() => { __tw.state.g.money = 5; });
await click('[data-kit="patch"]'); await raf();
const c = await h.ev(() => ({ note: document.querySelector('.twm-note')?.textContent, kits: __tw.damage.kits.patch }));
ok('too poor: refused with the cause', c.kits === 2 && /Not enough money: it costs 45 coins and you have 5/.test(c.note || ''), c);
await h.page.screenshot({ path: `${ROOT}p4shots/damage/${label}-market-2.png` });
function document_text(t) { return t || ''; }
console.log(rows.join('\n')); console.log(h.errors.length ? h.errors.slice(0, 8).join('\n') : 'no console errors');
const failed = rows.filter((r) => r.startsWith('FAIL')).length; console.log(failed ? `${failed} FAILED` : 'all passed');
await h.close(); process.exit(failed || h.errors.length ? 1 : 0);
