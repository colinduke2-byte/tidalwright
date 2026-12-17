// Four players in the cold north (Phase 13 task 3.5): one browser, four pages over the local BroadcastChannel transport. Heavy on a
// shared machine: run it alone, a few minutes on software GL:
//   flock $S/browser.lock node --import ./tests/zone/on-index.mjs tests/region/north-coop4.mjs
// The host starts in the north (?region=north) on day 9, three guests at home on saves of their own days (2, 40 and 300), as
// tests/region/coral-coop4.mjs does for the coral chain:
//   1. they join the host's game. The first joins from its own helm and is carried into the north aboard the host's boat (the fleet
//      crossing); the other two are swimming at home and Join the fleet: each crosses into the north and comes aboard;
//   2. under way in the north: the host's boat each guest holds is where the host had her, and each guest is where it stood, within
//      0.05 m (the measure of tests/coop/fleet-voyage.mjs);
//   3. what every player sees alike: Ravenhithe's people (town.js whereAt), the icebergs and the town boats (where the host's game
//      clock puts each at the page's own moment), the gusts and wind (the host's weather), the night sky's day (the aurora's) and the
//      whales' clock (net.js sharedDay);
//   4. the fish quay stall is the host's and each player trades for itself: everyone buys potatoes and a drysuit, the host's record has
//      the potatoes, every page sees the same stock, each pays from its own purse, the suit is each player's own, and the host's
//      presence is never refused by the room;
//   5. room aboard the fjord boat (she takes four): the host takes her, every page knows she takes four, and all four are aboard with
//      nobody refused;
//   6. each player's own cold meter: two guests go over the side into the 4 degree water, one in her drysuit; each meter fills on its
//      own page only;
//   7. no console errors on any page. Prints ALL PASS.
// Not here yet (built in parallel, a follow-up for this test once on main): the pack ice (task 3.3, floes alike for four) and the
// story (task 2.6, cairns and pages per player).
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const port = process.argv[2] || '8754';
let fails = 0;
const ok = (name, cond, info = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${info !== '' ? '  ' + (typeof info === 'string' ? info : JSON.stringify(info)) : ''}`); if (!cond) fails++; };
const t0 = Date.now(), secs = () => Math.round((Date.now() - t0) / 1000);

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 480, height: 270 } });
const errs = [];
const open = async (tag, q, day) => {
  const p = await ctx.newPage();
  p.on('console', (m) => { if (m.type() === 'error') errs.push(tag + ': ' + m.text()); });
  p.on('pageerror', (e) => errs.push(tag + ' pageerror: ' + e.message));
  await p.goto(`http://127.0.0.1:${port}/index.html?net=local&play=1&hour=14&mute=1${q}`);
  await p.waitForFunction(() => window.__tw && window.__tw.net && window.__tw.regionLoader && window.__twVoyage, null, { timeout: 300000 });
  await p.evaluate(async (d) => {
    __tw.noRender = true; __tw.freeze = true; __tw.state.g.day = d;
    window.__O = await import('/origin.js'); window.__R = await import('/region.js'); window.__NET = await import('/net.js');
    window.__TOWN = await import('/regions/north/town.js'); window.__P = (await import('/regions/north/people.js')).PEOPLE; window.__T = await import('/regions/north/trade.js');
    window.__EN = await import('/encounters.js'); window.__NP = (await import('/regions/north/region.js')).default;
    window.__hist = []; window.__said = []; window.__pub = [];
    const sp = __tw.net.setPresence.bind(__tw.net);
    __tw.net.setPresence = (patch) => { if (patch && patch.pl) { const O = __O.ORIGIN; __pub.push([performance.timeOrigin + performance.now(), patch.pl.x + O.x, patch.pl.z + O.z]); if (__pub.length > 600) __pub.shift(); } return sp(patch); };
    const say = __tw.player.say.bind(__tw.player); __tw.player.say = (t, ...a) => { __said.push(String(t)); return say(t, ...a); };
  }, day);
  return p;
};
const A = await open('host', '&region=north', 9);
await A.waitForFunction(() => window.__tw.regionLoader.state === 'north', null, { timeout: 180000 });
const B = await open('guest1', '', 2), C = await open('guest2', '', 40), D = await open('guest3', '', 300);
const G = [B, C, D], ALL = [A, ...G];
console.log(`four pages open (${secs()} s)`);
const adv = async (n = 1, dt = 1 / 30) => { for (let i = 0; i < n; i++) { for (const p of ALL) await p.evaluate((x) => __tw.advance(x), dt); await A.waitForTimeout(20); } };

// ---- 1. join, and Join the fleet into the north ----
await A.evaluate(() => { __tw.weather.force('calm', { instant: true }); });
const h = await A.evaluate(() => __tw.net.host({ name: 'Ana', pal: 'islander' }));
for (const p of [C, D]) await p.evaluate(() => { const b = __tw.boat.position; __tw.player.setMode('swim', { x: b.x + 6, z: b.z }); });
const js = [];
for (const [k, p] of G.entries()) js.push(await p.evaluate(([c, n]) => __tw.net.join(c, { name: n, pal: 'coral' }), [h.code, ['Ben', 'Cai', 'Dee'][k]]));
ok('four players in one game', h.ok && js.every((j) => j.ok), js.map((j) => j.reason || 'in'));
await adv(60);
const told = await Promise.all([C, D].map((p) => p.evaluate(() => ({ can: __twVoyage.joinable(), menu: __tw.menu.extras.some((e) => /join the fleet/i.test(String(e.label || e.text || e.name || ''))) }))));
ok('the two left at home can join the fleet into the north (the pause menu offers it)', told.every((t) => t.can === 'north' && t.menu), told);
const g1 = await B.evaluate(() => ({ rg: __R.REGION.id, mode: __tw.player.mode, can: __twVoyage.joinable() }));
ok('the guest who joined at the helm crossed into the north with the host\'s boat (nothing to join)', g1.rg === 'north' && g1.mode === 'crew' && g1.can === null, g1);
const joined = [];
for (const p of [C, D]) { joined.push(await p.evaluate(async () => { const j = await __twVoyage.join(); return { ok: j.ok, text: j.text }; })); await adv(5); }
await adv(30);
const where = await Promise.all(ALL.map((p) => p.evaluate(() => ({ rg: __R.REGION.id, ox: __O.ORIGIN.x, oz: __O.ORIGIN.z, mode: __tw.player.mode, loader: __tw.regionLoader.state }))));
ok('each of the two joins the fleet: the north, aboard', joined.every((j) => j.ok && /^You join the fleet at the cold north, aboard your host's boat\./.test(j.text)), joined.map((j) => j.text));
ok('all four are in the north on the same origin', where.every((w) => w.rg === 'north' && w.loader === 'north' && w.ox === where[0].ox && w.oz === where[0].oz), where);
ok('the three guests stand on the host\'s deck', where.slice(1).every((w) => w.mode === 'crew'), where.map((w) => w.mode));
console.log(`joined (${secs()} s)`);

// ---- 2. under way: no desync over 0.05 m ----
await A.evaluate(() => { __tw.boat.restoreRig({ reef: 0, anchor: 0 }); __tw.player.setMode('helm'); __tw.boat.speed = 2.5; });
const hostStep = () => A.evaluate(() => { __tw.advance(1 / 30); const s = __tw.crew.debug.snap, O = __O.ORIGIN, b = __tw.boat.position; __hist.push([s.t, b.x + O.x, b.z + O.z]); if (__hist.length > 400) __hist.shift(); });
const guestStep = (p) => p.evaluate(() => { __tw.advance(1 / 30); const O = __O.ORIGIN, q = __tw.player.position; __hist.push([performance.timeOrigin + performance.now(), q.x + O.x, q.z + O.z, __tw.net.selfPeer]); if (__hist.length > 400) __hist.shift(); });
const hostToGuest = async (p) => {
  const g = await p.evaluate(() => { const Gd = __tw.crew.debug.G, s = __tw.crew.debug.buf[Gd.head], O = __O.ORIGIN; return Gd.has ? { raw: Gd.lastRaw, x: s.x + O.x, z: s.z + O.z } : null; });
  if (!g) return null;
  const hh = await A.evaluate((raw) => __hist.find((e) => e[0] === raw) || null, g.raw);
  return hh ? Math.hypot(g.x - hh[1], g.z - hh[2]) : null;
};
const guestToHost = async (p) => {
  const peer = await p.evaluate(() => __tw.net.selfPeer);
  const hp = await A.evaluate((pr) => { const i = __tw.net.peers().find((x) => x.peer === pr), O = __O.ORIGIN; return i && i.p && i.p.pl ? { sent: i.sent, x: i.p.pl.x + O.x, z: i.p.pl.z + O.z } : null; }, peer);
  if (!hp) return null;
  const gg = await p.evaluate((sent) => { let best = null; for (const e of __pub) if (e[0] <= sent) best = e; return best; }, hp.sent);
  return gg ? Math.hypot(hp.x - gg[1], hp.z - gg[2]) : null;
};
let worstHG = 0, worstGH = 0, nHG = 0, nGH = 0;
for (let i = 0; i < 40; i++) {
  await hostStep(); for (const p of G) await guestStep(p); await A.waitForTimeout(25);
  for (const p of G) { const a = await hostToGuest(p); if (a != null) { worstHG = Math.max(worstHG, a); nHG++; } const b = await guestToHost(p); if (b != null) { worstGH = Math.max(worstGH, b); nGH++; } }
}
ok('host -> guests: the boat each guest holds is where the host had her (within 0.05 m)', nHG > 60 && worstHG <= 0.05, `worst ${worstHG.toFixed(4)} m over ${nHG} reads`);
ok('guests -> host: each guest is where it stood (within 0.05 m)', nGH > 60 && worstGH <= 0.05, `worst ${worstGH.toFixed(4)} m over ${nGH} reads`);
console.log(`under way (${secs()} s)`);

// ---- 3. seen alike: the people, the bergs, the town boats, the weather, the sky's day, the whales' clock ----
const look = await Promise.all(ALL.map((p) => p.evaluate(() => {
  const O = __O.ORIGIN, g = __tw.state.g, h = __tw.state.hour(), plan = __TOWN.ravenhithe();
  const sys = __tw.regionLoader.regions.get('north').sys, I = sys && sys.ice, Bt = sys && sys.parts && sys.parts.boats;
  const day = __NET.sharedDay(__tw.net, g.day, g.time, 1200), t = (day - 1) * 1200 + g.time;   // the clock the north's systems read (the host's day for a guest)
  const W = __tw.weather.state, ev = __tw.events.status();
  return { h, t, day, own: g.day, evDay: ev.day,
    people: __P.map((Q, i) => { const w = __TOWN.whereAt(Q, h, plan, i, {}); return [w.x + O.x, w.z + O.z]; }),
    bergs: I ? I.bergs.map((b) => [b.k, b.x + O.x, b.z + O.z]) : null, boats: Bt ? Bt.boats.map((b) => [b.x + O.x, b.z + O.z]) : null,
    wind: [W.wind.speed, W.gust || 0, W.snow || 0], orca: (() => { const q = __EN.orcaPassAt(__NP.life.orcaPass, day * 1200 + g.time); return q ? [q.x, q.z] : null; })() };
})));
const H0 = look[0];
let vWorst = 0; for (const g of look.slice(1)) g.people.forEach((q, i) => { vWorst = Math.max(vWorst, Math.hypot(q[0] - H0.people[i][0], q[1] - H0.people[i][1])); });
ok('every townsperson stands in the same place on all four pages (within 1.5 m: the guests\' clocks follow the host\'s)', vWorst < 1.5, { worst: +vWorst.toFixed(3), hours: look.map((g) => +g.h.toFixed(4)) });
ok('every page runs the north on the host\'s day (bergs, boats, whales, the sky), whatever its own save\'s day', look.every((g) => g.day === H0.own && g.evDay === H0.own) && look.slice(1).every((g) => g.own !== H0.own), look.map((g) => [g.own, g.day, g.evDay]));
// where the host's own ice clock and boat paths put each berg and boat at each guest's moment, against where the guest has them
const at = await A.evaluate((qs) => { const sys = __tw.regionLoader.regions.get('north').sys, I = sys.ice, Bt = sys.parts.boats, O = __O.ORIGIN;
  return qs.map((q) => ({ bergs: q.bergs.map(([k]) => { const w = I.clock.at(k, q.t, {}); return [k, w.x + O.x, w.z + O.z]; }), boats: q.boats.map((_, i) => { const w = Bt.at(i, q.t, {}); return [w.x + O.x, w.z + O.z]; }) })); }, look.map((g) => ({ t: g.t, bergs: g.bergs || [], boats: g.boats || [] })));
let bWorst = 0, tWorst = 0;
look.forEach((g, k) => { (g.bergs || []).forEach((b, i) => { bWorst = Math.max(bWorst, Math.hypot(b[1] - at[k].bergs[i][1], b[2] - at[k].bergs[i][2])); }); (g.boats || []).forEach((b, i) => { tWorst = Math.max(tWorst, Math.hypot(b[0] - at[k].boats[i][0], b[1] - at[k].boats[i][1])); }); });
ok('every page has the icebergs where the host\'s clock puts them (within 0.05 m)', look.every((g) => g.bergs && g.bergs.length >= 5) && bWorst < 0.05, { n: look.map((g) => g.bergs && g.bergs.length), worst: +bWorst.toFixed(4) });
ok('and Ravenhithe\'s boats likewise (within 0.05 m)', look.every((g) => g.boats && g.boats.length === 4) && tWorst < 0.05, +tWorst.toFixed(4));
const wx = Math.max(...look.slice(1).map((g) => Math.max(Math.abs(g.wind[0] - H0.wind[0]) / 10, Math.abs(g.wind[1] - H0.wind[1]), Math.abs(g.wind[2] - H0.wind[2]))));
ok('every page has the host\'s wind, gusts and snow', wx < 0.05, { worst: +wx.toFixed(4), wind: look.map((g) => g.wind.map((v) => +v.toFixed(3))) });
const orcaApart = Math.max(...look.slice(1).map((g) => (g.orca && H0.orca ? Math.hypot(g.orca[0] - H0.orca[0], g.orca[1] - H0.orca[1]) : (g.orca === H0.orca ? 0 : 1e9))));
ok('the orca pod\'s pass is where the host has it on every page (its clock within a few seconds: within 25 m)', orcaApart < 25, +orcaApart.toFixed(2));
console.log(`seen alike (${secs()} s)`);

// ---- 4. the fish quay stall and the drysuit ----
const m0 = await Promise.all(ALL.map((p) => p.evaluate(() => { __tw.state.g.money = 5000; return __tw.state.g.money; })));
const buys = [], suits = [];
for (const p of ALL) { buys.push(await p.evaluate(() => __tw.trade.stallAct('north', 'st-buy', { line: 'potato', n: '2' }))); await adv(3); }
for (const p of [A, C]) { suits.push(await p.evaluate(() => __tw.trade.stallAct('north', 'st-buy', { line: 'drysuit', n: '1' }))); await adv(3); }
await adv(40);
const stall = await Promise.all(ALL.map((p) => p.evaluate(() => ({ money: __tw.state.g.money, suit: !!(__tw.state.g.upgrades && __tw.state.g.upgrades.drysuit), refused: __tw.net.stats.refused || 0, mode: __tw.net.mode }))));
const host = await A.evaluate(() => { const now = __tw.state.g.day + __tw.state.g.time / 1200, r = __tw.state.g.regionTrade.north; return { left: __T.stockLeft(r, 'potato', now), stock: __T.LINE.potato.stock, suitLine: 'drysuit' in r.mk, wire: __tw.net.hostPresence().w.rstall_north || null }; });
const seen = await Promise.all(G.map((p) => p.evaluate(() => { const hc = __tw.net.hostPresence().w.clock, now = hc.day + __tw.state.g.time / 1200; return __T.stockLeft(__tw.trade.stallRecord('north'), 'potato', now); })));
ok('every player buys at the stall', buys.every((b) => b && !b.bad), buys.map((b) => b && b.note));
ok('the host\'s record has all eight potatoes', host.left === host.stock - 8, host);
ok('every guest sees the stock as the host has it', seen.every((n) => n === host.left), seen);
ok('the host and one guest buy a drysuit each: theirs alone, the stall keeps no record of it', suits.every((s) => s && !s.bad) && stall[0].suit && stall[2].suit && !stall[1].suit && !stall[3].suit && !host.suitLine, { suits: suits.map((s) => s && s.note), have: stall.map((s) => s.suit) });
const paid = stall.map((s, i) => m0[i] - s.money);
ok('each paid from its own purse', paid.every((v, i) => (i === 0 || i === 2 ? v > 1000 : v > 0 && v < 40)), paid);
ok('the host\'s presence, with the stall in it, was never refused, and every guest is still in the game', stall[0].refused === 0 && typeof host.wire === 'string' && stall.slice(1).every((s) => s.mode === 'guest'), { refused: stall[0].refused, modes: stall.map((s) => s.mode) });
console.log(`stall (${secs()} s)`);

// ---- 5. room aboard the fjord boat: she takes four ----
await Promise.all(ALL.map((p) => p.evaluate(() => { __said.length = 0; })));
const fjTier = await A.evaluate(async () => { const t = (await import('/shipyard.js')).TIERS.findIndex((T) => T.id === 'fjordboat');
  if (t >= 0) { const Y = JSON.parse(JSON.stringify(__tw.yard.record)); Y.owned = [...new Set([...(Y.owned || [0]), t])]; Y.tier = t; __tw.state.g.yard = Y; }
  return t; });
await adv(60);
const lim = await Promise.all(ALL.map((p) => p.evaluate(() => ({ tier: __tw.yard.shown.tier, carries: __tw.boat.carries, mode: __tw.player.mode, said: __said.slice() }))));
const hostRoom = await A.evaluate(() => ({ n: __tw.crew.debug.aboardCount() }));
const NO_ROOM = 'The fjord boat takes four, and every place is taken. There is no room aboard for you.';
ok('every page sails the host\'s fjord boat and knows she takes four', fjTier >= 0 && lim.every((c) => c.tier === fjTier && c.carries && c.carries.n === 4 && c.carries.name === 'Fjord boat'), lim.map((c) => [c.tier, c.carries]));
ok('all four are aboard her and nobody is refused (a fifth would hear the carry-limit words; a game holds four)', hostRoom.n === 4 && lim.every((c) => c.mode === 'crew' || c.mode === 'helm') && lim.every((c) => !c.said.includes(NO_ROOM)), { aboard: hostRoom.n, modes: lim.map((c) => c.mode) });
console.log(`room aboard (${secs()} s)`);

// ---- 6. each player's own cold meter ----
for (const p of [C, D]) await p.evaluate(() => { const b = __tw.boat.position; __tw.player.setMode('swim', { x: b.x + 5, z: b.z + 3 }); });
await adv(240);
const cold = await Promise.all(ALL.map((p) => p.evaluate(() => ({ mode: __tw.player.mode, meter: __tw.cold.meter, temp: __tw.cold.temp, suit: __tw.cold.drysuit }))));
ok('the two in the 4 degree water chill on their own pages, the one without a suit several times faster', cold[2].mode === 'swim' && cold[3].mode === 'swim' && cold[2].suit && !cold[3].suit && cold[3].meter > 0.02 && cold[2].meter > 0 && cold[3].meter > 4 * cold[2].meter, cold);
ok('the two aboard are not chilled by them', cold[0].meter === 0 && cold[1].meter === 0, cold.map((c) => +c.meter.toFixed(4)));

console.log(errs.length ? 'ERRORS\n' + errs.slice(0, 12).join('\n') : 'no console errors');
ok('no console errors on any page', errs.length === 0);
console.log(`${secs()} s`);
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
await browser.close();
process.exit(fails ? 1 : 0);
