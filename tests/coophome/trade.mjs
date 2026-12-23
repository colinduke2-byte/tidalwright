// Co-op trading (agent modes, Phase 7): two pages over the local transport. The guest gives the host a fish; the host gives the
// guest a boat part, which goes to the guest's shipyard storage; the host sells the guest a fish at the fair price; an offer is
// declined and another withdrawn, and both come back; the shared stall sells the guest's fish and pays the guest; the panel
// opens and gives; a Creative sandbox cannot trade with a normal game; the host leaves and what the guest had put up comes back.
//   node --import ./tests/zone/on-index.mjs tests/coophome/trade.mjs
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 960, height: 540 } });
const errs = [];
let fails = 0, checks = 0;
const ok = (name, cond, detail = '') => { checks++; if (!cond) fails++; console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${detail ? '  ' + detail : ''}`); };
const open = async (tag) => {
  const p = await ctx.newPage();
  p.on('console', (m) => { if (m.type() === 'error') errs.push(tag + ': ' + m.text()); });
  p.on('pageerror', (e) => errs.push(tag + ' pageerror: ' + e.message));
  await p.goto('http://127.0.0.1:8740/index.html?net=local&play=1&lag=80&jit=20');
  await p.waitForFunction(() => window.__tw && window.__tw.net && window.__tw.coophome && window.__tw.coopTrade && window.__tw.yard, null, { timeout: 180000 });
  await p.evaluate(() => { __tw.noRender = true; __tw.freeze = true; localStorage.removeItem('tidewright.save.v1'); });
  return p;
};
const A = await open('host'), B = await open('guest');
await A.evaluate(() => { __tw.state.saveKey = 'tidewright.test.host'; });   // two players have two saves; these two pages share one browser's storage, where the second to save the same game is refused (state.js 'tab')
const adv = async (s, step = 0.1) => { for (let k = 0; k < s / step; k++) { await A.evaluate((x) => __tw.advance(x), step); await B.evaluate((x) => __tw.advance(x), step); await A.waitForTimeout(15); } };
const fish = (sp, name, kg, len) => ({ speciesId: sp, name, length: len, weight: kg, method: 'rod' });
const view = (p) => p.evaluate(() => { const T = __tw, C = T.coopTrade; return { money: T.state.g.money, bag: T.state.g.bag.map((f) => f.speciesId), inbox: C.inbox().map((e) => e.lot[1] + (e.lot[0] === 'p' ? ':' + e.lot[2] : '')), esc: C.escrow().length,
  store: T.yard.record.store.map((s) => s.k + ':' + s.lv), offers: C.book().offers.length, stall: C.book().stall.length, sold: C.book().sold.slice() }; });

await A.evaluate((f) => { const T = __tw; T.state.g.money = 1000; T.state.g.time = 10 / 24 * 1200; T.state.addCatch(f[0], { nearBoat: true }); T.state.addCatch(f[1], { nearBoat: true }); T.yard.record.store.push({ k: 'keel', lv: 1 }); },
  [fish('bluestripesnapper', 'Bluestripe snapper', 0.45, 0.3), fish('bluestripesnapper', 'Bluestripe snapper', 0.6, 0.33)]);
await B.evaluate((f) => { const T = __tw; T.state.g.money = 500; for (const x of f) T.state.addCatch(x, { nearBoat: true }); },
  [fish('sardine', 'Sardine', 0.1, 0.15), fish('sardine', 'Sardine', 0.12, 0.16), fish('bluestripesnapper', 'Bluestripe snapper', 0.5, 0.31), fish('sardine', 'Sardine', 0.11, 0.15), fish('sardine', 'Sardine', 0.1, 0.15)]);
const h = await A.evaluate(() => __tw.net.host({ name: 'Ana', pal: 'islander' }));
const j = await B.evaluate((c) => __tw.net.join(c, { name: 'Ben', pal: 'coral' }), h.code);
ok('host and guest are in one game', h.ok && j.ok, j.reason || '');
await adv(3);
for (let k = 0; k < 40 && !(await B.evaluate(() => __tw.net.mode === 'guest' && __tw.coopTrade.friends().length === 1)); k++) await adv(0.5);   // a busy machine admits the guest later
const peers = { A: await A.evaluate(() => __tw.net.selfPeer), B: await B.evaluate(() => __tw.net.selfPeer) };
ok('each sees the other to trade with', (await A.evaluate(() => __tw.coopTrade.friends().map((f) => f.name).join())) === 'Ben' && (await B.evaluate(() => __tw.coopTrade.friends().map((f) => f.name).join())) === 'Ana');

// ── 1. the guest gives the host a sardine
let r = await B.evaluate((to) => { const C = __tw.coopTrade, L = C.lots().find((x) => x.lot[1] === 'sardine'); return C.give(to, L.src); }, peers.A);
let b = await view(B);
ok('guest: the gift leaves the bag at once and is held until handed on', r.ok && b.bag.filter((x) => x === 'sardine').length === 3 && b.esc === 1, JSON.stringify({ r, b }));
await adv(3);
let a = await view(A); b = await view(B);
ok('host: the sardine is in the gift crate', a.inbox.join() === 'sardine', JSON.stringify(a));
ok('guest: told the host has it, nothing held any more', b.esc === 0, JSON.stringify(b));
r = await A.evaluate(() => __tw.coopTrade.takeGift(0)); a = await view(A);
ok('host: takes it into the bag', r.ok && a.bag.includes('sardine') && !a.inbox.length, JSON.stringify(r));

// ── 2. the host gives the guest a boat part from its storage
r = await A.evaluate((to) => __tw.coopTrade.give(to, { from: 'store', k: 'keel', lv: 1 }), peers.B);
await adv(3);
a = await view(A); b = await view(B);
ok('host: the lead ballast leaves its storage', r.ok && !a.store.includes('keel:1'), JSON.stringify(a.store));
ok('guest: the part is in the gift crate', b.inbox.includes('keel:1'), JSON.stringify(b.inbox));
r = await B.evaluate(() => __tw.coopTrade.takeGift(__tw.coopTrade.inbox().findIndex((e) => e.lot[0] === 'p')));
b = await view(B);
ok('guest: taken, it is in the shipyard storage to fit', r.ok && b.store.includes('keel:1') && /shipyard storage/.test(r.text), JSON.stringify(r));
ok('a gift is free: nobody\'s purse moved', a.money === 1000 && b.money === 500, JSON.stringify([a.money, b.money]));

// ── 3. the host sells the guest a snapper at the fair price
const fair = await A.evaluate(() => { const C = __tw.coopTrade, L = C.lots().find((x) => x.lot[1] === 'bluestripesnapper'); const it = __tw.state.g.bag.find((f) => f.id === L.src.id); return { lot: L.price, market: __tw.market.price(it) }; });
ok('the fair price is the market\'s price of the day (economy.js not wired)', fair.lot === fair.market && fair.lot > 0, JSON.stringify(fair));
r = await A.evaluate((to) => { const C = __tw.coopTrade, L = C.lots().find((x) => x.lot[1] === 'bluestripesnapper'); return C.offer(to, L.src, L.price); }, peers.B);
await adv(3);
b = await view(B);
ok('guest: sees the offer', r.ok && b.offers === 1, JSON.stringify({ r, b }));
r = await B.evaluate(() => { const o = __tw.coopTrade.book().offers[0]; return __tw.coopTrade.accept(`${o.from}:${o.id}`); });
await adv(4);
a = await view(A); b = await view(B);
ok('guest: paid the fair price and has the snapper in the crate', r.ok && b.money === 500 - fair.lot && b.inbox.includes('bluestripesnapper') && b.offers === 0, JSON.stringify({ r, b }));
ok('host: paid, the offer closed', a.money === 1000 + fair.lot && a.offers === 0 && a.esc === 0, JSON.stringify(a));

// ── 4. an offer declined, another withdrawn: both come back to the seller's crate
await B.evaluate((to) => { const C = __tw.coopTrade, L = C.lots().filter((x) => x.lot[1] === 'sardine'); C.offer(to, L[0].src, 3); C.offer(to, L[1].src, 4); }, peers.A);
await adv(3);
a = await view(A);
ok('host: two offers from the guest', a.offers === 2, JSON.stringify(a));
r = await A.evaluate(() => { const o = __tw.coopTrade.book().offers.find((x) => x.price === 3); return __tw.coopTrade.decline(`${o.from}:${o.id}`); });
const r2 = await B.evaluate(() => { const o = __tw.coopTrade.book().offers.find((x) => x.price === 4); return __tw.coopTrade.cancel(o.id); });
await adv(3);
b = await view(B); a = await view(A);
ok('declined and withdrawn: both sardines are back in the guest\'s crate, no coins moved', r.ok && r2.ok && b.inbox.filter((x) => x === 'sardine').length === 2 && b.esc === 0 && a.offers === 0 && b.money === 500 - fair.lot, JSON.stringify({ b, a }));
await B.evaluate(() => __tw.coopTrade.takeAll());

// ── 5. the shared stall: the guest puts a sardine up; the stall sells it while the host plays and pays the guest
const spot = await B.evaluate(() => __tw.coopTrade.stallSpot());
r = await B.evaluate(() => { const C = __tw.coopTrade, L = C.lots().find((x) => x.lot[1] === 'sardine'); return C.putOnStall(L.src); });
ok('away from the stall: refused, with the reason', !r.ok && /Go to the shared stall/.test(r.reason), r.reason);
await B.evaluate((s) => { __twTeleport(s.x, s.z, 'walk'); __tw.advance(0.3); }, spot);
const near = await B.evaluate(() => { const n = __tw.state.nearestInteractable(__tw.player.position.x, __tw.player.position.z); return n ? n.id : null; });
ok('at the stall: E opens the shared stall', near === 'coop-stall', near);
const price = await B.evaluate(() => { const C = __tw.coopTrade, L = C.lots().find((x) => x.lot[1] === 'sardine'); return L.price; });
r = await B.evaluate(() => { const C = __tw.coopTrade, L = C.lots().find((x) => x.lot[1] === 'sardine'); return C.putOnStall(L.src); });
await adv(3);
a = await view(A);
ok('the sardine is on the shared stall for everyone to see', r.ok && a.stall === 1 && (await view(B)).stall === 1, JSON.stringify({ r, a }));
const m0 = (await view(B)).money;
await adv(45, 0.5);
a = await view(A); b = await view(B);
ok('the stall sold it and paid the guest', a.stall === 0 && b.money === m0 + price && b.esc === 0, JSON.stringify({ price, m0, b }));
ok('the sale is in the stall\'s log', a.sold.some((l) => l === `Ben: Sardine sold for ${price} coins.`), JSON.stringify(a.sold));

// ── 6. the panel: open it on the stall tab with E, then give from the panel
await B.evaluate(() => __tw.state.nearestInteractable(__tw.player.position.x, __tw.player.position.z).use());
ok('E at the stall opens the panel on its tab', await B.evaluate(() => __tw.coopTrade.isOpen && /Shared stall/.test(document.querySelector('.twct-tabs .on').textContent)));
await B.evaluate(() => document.querySelector('.twct [data-act=tab][data-t=give]').click());
const before = (await view(B)).bag.length;
await B.evaluate(() => document.querySelector('.twct [data-act=give]').click());
const msg = await B.evaluate(() => document.querySelector('.twct-msg').textContent);
ok('the panel gives the first thing in the bag to Ana', /to Ana/.test(msg) && (await view(B)).bag.length === before - 1, msg);
await B.evaluate(() => document.querySelector('.twct [data-act=close]').click());
await adv(3);
ok('it arrives in the host\'s crate', (await view(A)).inbox.length === 1, JSON.stringify(await view(A)));

// ── 7. a Creative sandbox does not trade with a normal game
await B.evaluate(() => { __tw.state.g.mode = { id: 'creative', wx: 'natural', freeze: 0, unlocked: 1 }; __tw.state.emit('mode', 'creative'); });
await adv(2);
r = await A.evaluate((to) => { const C = __tw.coopTrade, L = C.lots()[0]; return C.give(to, L.src); }, peers.B);
ok('a normal game cannot give to a Creative one, with the reason', !r.ok && /Creative sandbox and a normal game cannot trade/.test(r.reason), r.reason);
await B.evaluate(() => { __tw.state.g.mode = { id: 'normal' }; __tw.state.emit('mode', 'normal'); });
await adv(2);

// ── 8. the host leaves while the guest has a lot on the stall: it comes back to the guest's crate
r = await B.evaluate(() => { const C = __tw.coopTrade, L = C.lots().find((x) => x.src.from === 'bag'); return C.putOnStall(L.src); });
await adv(2);
ok('the guest has a lot on the stall', r.ok && (await view(A)).stall === 1);
await A.evaluate(() => __tw.net.leave());
await adv(6);
b = await view(B);
ok('the host left: the guest\'s lot is back in its crate', (await B.evaluate(() => __tw.net.mode)) === 'solo' && b.esc === 0 && b.inbox.length === 1, JSON.stringify(b));
ok('alone, the pause menu still offers the gift crate', await B.evaluate(() => { __tw.menu.open(); const has = [...document.querySelectorAll('.twm .twm-btn')].some((x) => /Trade with friends/.test(x.textContent)); __tw.menu.close(); return has; }));
const bytes = await A.evaluate(() => __tw.net.stats.maxBytes);
ok('the host\'s presence stayed under the 3 KiB budget', bytes < 3072, `${bytes} bytes`);

console.log(`errors: ${errs.length}`); for (const e of errs.slice(0, 10)) console.log('   ' + e.slice(0, 400));
if (errs.length) fails++;
console.log(`${checks - fails} of ${checks} checks passed.`);
await browser.close();
process.exit(fails ? 1 : 0);
