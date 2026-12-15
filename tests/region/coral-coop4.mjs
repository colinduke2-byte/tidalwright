// Four players in the far coral chain (Phase 12 task 3.3): one browser, four pages over the local BroadcastChannel transport. Heavy on
// a shared machine: run it alone, a few minutes on software GL:
//   node --import ./tests/zone/on-index.mjs tests/region/coral-coop4.mjs
// The host starts in the chain (?region=coral), three guests at home on saves of their own days (2, 40 and 300; the host's is 9).
//   1. they join the host's game. The first joins from its own helm: it is put aboard the host's boat and its own loader carries it
//      into the chain with her (the fleet crossing). The other two are swimming at home: they are told the host made landfall at the
//      far coral chain and Join the fleet: each crosses into the chain (its own loader, the host's origin) and comes aboard;
//   2. under way in the chain: the host's boat each guest holds is where the host had her, and each guest is where it stood, within
//      0.05 m (the same measure as tests/coop/fleet-voyage.mjs);
//   3. the villagers of Brightwater stand in the same places on every page (village.js whereAt at each page's own hour);
//   4. the stall is the host's and each player trades for itself: everyone buys coconuts, the host's record has them all, every page
//      sees the same stock, each pays from its own purse, and the host's presence is never refused by the room;
//   5. the whale shark the host meets is the one every guest sees (same seed, same place), and the Blue Edge patrol runs on the same
//      clock on every page (the host's day, net.js sharedDay);
//   6. room aboard the reef outrigger (task 1.6; she takes two): the host takes her (the tier with regionYard 'coral') while the
//      three guests are on deck; every page fits her; the host lets the last two places go, those two are told politely there is no
//      room and go over the side, and one put on her deck again (as Join the fleet does) is refused again;
//   7. no console errors on any page. Prints ALL PASS.
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const port = process.argv[2] || '8753';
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
    window.__O = await import('/origin.js'); window.__R = await import('/region.js'); window.__V = await import('/regions/coral/village.js');
    window.__P = (await import('/regions/coral/people.js')).PEOPLE; window.__T = await import('/regions/coral/trade.js'); window.__SH = await import('/sharks.js');
    window.__hist = []; window.__said = []; window.__pub = [];
    // what this page publishes of itself (pl), when: the guest -> host measure reads the value the wire carried at that moment
    const sp = __tw.net.setPresence.bind(__tw.net);
    __tw.net.setPresence = (patch) => { if (patch && patch.pl) { const O = __O.ORIGIN; __pub.push([performance.timeOrigin + performance.now(), patch.pl.x + O.x, patch.pl.z + O.z]); if (__pub.length > 600) __pub.shift(); } return sp(patch); };
    const say = __tw.player.say.bind(__tw.player); __tw.player.say = (t, ...a) => { __said.push(String(t)); return say(t, ...a); };
  }, day);
  return p;
};
const A = await open('host', '&region=coral', 9);
await A.waitForFunction(() => window.__tw.regionLoader.state === 'coral', null, { timeout: 180000 });
const B = await open('guest1', '', 2), C = await open('guest2', '', 40), D = await open('guest3', '', 300);
const G = [B, C, D], ALL = [A, ...G];
console.log(`four pages open (${secs()} s)`);
const adv = async (n = 1, dt = 1 / 30) => { for (let i = 0; i < n; i++) { for (const p of ALL) await p.evaluate((x) => __tw.advance(x), dt); await A.waitForTimeout(20); } };

// ---- 1. join, and Join the fleet into the chain ----
await A.evaluate(() => { __tw.weather.force('calm', { instant: true }); });
const h = await A.evaluate(() => __tw.net.host({ name: 'Ana', pal: 'islander' }));
// guest 1 joins from the helm of its own boat (it is put aboard the host's boat and its loader carries it across with her: the fleet
// crossing); guests 2 and 3 are swimming at home, so they are left behind and Join the fleet
for (const p of [C, D]) await p.evaluate(() => { const b = __tw.boat.position; __tw.player.setMode('swim', { x: b.x + 6, z: b.z }); });
const js = [];
for (const [k, p] of G.entries()) js.push(await p.evaluate(([c, n]) => __tw.net.join(c, { name: n, pal: 'coral' }), [h.code, ['Ben', 'Cai', 'Dee'][k]]));
ok('four players in one game', h.ok && js.every((j) => j.ok), js.map((j) => j.reason || 'in'));
await adv(60);
// (the notice's words are checked in tests/region/coral-coop-node.mjs: on these new saves the guided first hour may hold it, as it holds
// other notes, hour-flag.js; the pause menu offers Join the fleet either way)
const told = await Promise.all([C, D].map((p) => p.evaluate(() => ({ can: __twVoyage.joinable(), menu: __tw.menu.extras.some((e) => /join the fleet/i.test(String(e.label || e.text || e.name || ''))) }))));
ok('the two left at home can join the fleet into the chain (the pause menu offers it)', told.every((t) => t.can === 'coral' && t.menu), told);
const g1 = await B.evaluate(() => ({ rg: __R.REGION.id, mode: __tw.player.mode, can: __twVoyage.joinable() }));
ok('the guest who joined at the helm crossed into the chain with the host\'s boat (nothing to join)', g1.rg === 'coral' && g1.mode === 'crew' && g1.can === null, g1);
const joined = [];
for (const p of [C, D]) { joined.push(await p.evaluate(async () => { const j = await __twVoyage.join(); return { ok: j.ok, text: j.text }; })); await adv(5); }
await adv(30);
const where = await Promise.all(ALL.map((p) => p.evaluate(() => ({ rg: __R.REGION.id, ox: __O.ORIGIN.x, oz: __O.ORIGIN.z, mode: __tw.player.mode, loader: __tw.regionLoader.state }))));
ok('each of the two joins the fleet: the chain, aboard', joined.every((j) => j.ok && /^You join the fleet at the far coral chain, aboard your host's boat\./.test(j.text)), joined.map((j) => j.text));
ok('all four are in the chain on the same origin', where.every((w) => w.rg === 'coral' && w.loader === 'coral' && w.ox === where[0].ox && w.oz === where[0].oz), where);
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
for (let i = 0; i < 45; i++) {
  await hostStep(); for (const p of G) await guestStep(p); await A.waitForTimeout(25);
  for (const p of G) { const a = await hostToGuest(p); if (a != null) { worstHG = Math.max(worstHG, a); nHG++; } const b = await guestToHost(p); if (b != null) { worstGH = Math.max(worstGH, b); nGH++; } }
}
ok('host -> guests: the boat each guest holds is where the host had her (within 0.05 m)', nHG > 60 && worstHG <= 0.05, `worst ${worstHG.toFixed(4)} m over ${nHG} reads`);
ok('guests -> host: each guest is where it stood (within 0.05 m)', nGH > 60 && worstGH <= 0.05, `worst ${worstGH.toFixed(4)} m over ${nGH} reads`);
console.log(`under way (${secs()} s)`);

// ---- 3. the villagers ----
const people = await Promise.all(ALL.map((p) => p.evaluate(() => { const plan = __V.brightwater(), O = __O.ORIGIN, h = __tw.state.hour();
  return { h, at: __P.map((Q, i) => { const w = __V.whereAt(Q, h, plan, i, {}); return [w.x + O.x, w.z + O.z]; }) }; })));
let vWorst = 0; for (const g of people.slice(1)) g.at.forEach((q, i) => { vWorst = Math.max(vWorst, Math.hypot(q[0] - people[0].at[i][0], q[1] - people[0].at[i][1])); });
const dh = Math.max(...people.slice(1).map((g) => Math.abs(g.h - people[0].h)));
ok('every villager stands in the same place on all four pages (within 1.5 m: the guests\' clocks follow the host\'s)', vWorst < 1.5, { worst: +vWorst.toFixed(3), hours: people.map((g) => +g.h.toFixed(4)), gameMinutesApart: +(dh * 60).toFixed(2) });

// ---- 4. the stall ----
const m0 = await Promise.all(ALL.map((p) => p.evaluate(() => { __tw.state.g.money = 500; return __tw.state.g.money; })));
const buys = [];
for (const p of ALL) { buys.push(await p.evaluate(() => __tw.trade.stallAct('coral', 'st-buy', { line: 'coconut', n: '2' }))); await adv(3); }
await adv(40);
const stall = await Promise.all(ALL.map((p) => p.evaluate(() => { const r = __tw.trade.stallRecord('coral'), day = __tw.state.g.day + __tw.state.g.time / 1200;
  return { money: __tw.state.g.money, refused: __tw.net.stats.refused || 0, mode: __tw.net.mode, rec: JSON.stringify(r.mk) }; })));
const host = await A.evaluate(() => { const now = __tw.state.g.day + __tw.state.g.time / 1200; return { left: __T.stockLeft(__tw.state.g.regionTrade.coral, 'coconut', now), stock: __T.LINE.coconut.stock, wire: __tw.net.hostPresence().w.rstall_coral || null }; });
const seen = await Promise.all(G.map((p) => p.evaluate(() => { const hc = __tw.net.hostPresence().w.clock, now = hc.day + __tw.state.g.time / 1200; return __T.stockLeft(__tw.trade.stallRecord('coral'), 'coconut', now); })));
ok('every player buys at the stall', buys.every((b) => b && !b.bad), buys.map((b) => b && b.note));
ok('the host\'s record has all eight coconuts', host.left === host.stock - 8, host);
ok('every guest sees the stock as the host has it', seen.every((n) => n === host.left), seen);
ok('each paid from its own purse', stall.every((s, i) => s.money < m0[i] && s.money > m0[i] - 40), stall.map((s) => s.money));
ok('the host\'s presence, with the stall in it, was never refused, and every guest is still in the game', stall[0].refused === 0 && typeof host.wire === 'string' && stall.slice(1).every((s) => s.mode === 'guest'), { refused: stall[0].refused, wire: host.wire, modes: stall.map((s) => s.mode) });

// ---- 5. the whale shark and the patrol clock ----
const forced = await A.evaluate(() => __tw.encounters.force('whaleshark'));
await adv(60);
const sharkAt = (p) => p.evaluate(() => { const e = __tw.encounters.get('whaleshark'); let m = null; __tw.scene.traverse((o) => { if (!m && o.isInstancedMesh && o.name.startsWith('encounter') && o.count === 1 && o.visible !== false) m = o; });
  const a = m ? m.instanceMatrix.array : null, O = __O.ORIGIN; return { seed: e ? e.seed : null, at: a ? [a[12] + O.x, a[14] + O.z] : null }; });
const ws = await Promise.all(ALL.map(sharkAt));
const wsApart = ws.slice(1).map((w) => (w.at && ws[0].at ? +Math.hypot(w.at[0] - ws[0].at[0], w.at[1] - ws[0].at[1]).toFixed(2) : null));
ok('the host\'s whale shark is the one every guest sees (same seed, within 1.5 m)', forced && ws.every((w) => w.seed != null && w.seed === ws[0].seed) && wsApart.every((d) => d != null && d < 1.5), { seeds: ws.map((w) => w.seed), apart: wsApart });
const pc = await Promise.all(ALL.map((p) => p.evaluate(() => { const Gs = __tw.sharks.debug.G, P = __R.life().sharkPatrols[0], q = __SH.patrolPlace(P, 0, Gs.pclock, {}), O = __O.ORIGIN; return { clock: Gs.pclock, own: Gs.clock, at: [q.x + O.x, q.z + O.z] }; })));
const pcApart = Math.max(...pc.slice(1).map((q) => Math.hypot(q.at[0] - pc[0].at[0], q.at[1] - pc[0].at[1])));
ok('the Blue Edge patrol runs on the host\'s clock on every page (a shark\'s place within 1 m)', pcApart < 1, { apart: +pcApart.toFixed(3), clocks: pc.map((q) => Math.round(q.clock)), ownDayClocks: pc.map((q) => Math.round(q.own)) });
console.log(`stall and animals (${secs()} s)`);

// ---- 6. room aboard the reef outrigger: she takes two ----
await Promise.all(ALL.map((p) => p.evaluate(() => { __said.length = 0; })));
const reefTier = await A.evaluate(async () => { const t = (await import('/shipyard.js')).TIERS.findIndex((T) => T.regionYard === 'coral');
  if (t >= 0) { const Y = JSON.parse(JSON.stringify(__tw.yard.record)); Y.owned = [...new Set([...(Y.owned || [0]), t])]; Y.tier = t; __tw.state.g.yard = Y; }   // (as tests/region/coral-saves.mjs makes her the player's own)
  return t; });
await adv(40);
const lim = await Promise.all(ALL.map((p) => p.evaluate(() => ({ tier: __tw.yard.shown.tier, carries: __tw.boat.carries }))));
ok('every page sails the host\'s reef outrigger and knows she takes two', reefTier >= 0 && lim.every((c) => c.tier === reefTier && c.carries && c.carries.n === 2 && c.carries.name === 'Reef outrigger'), lim);
await adv(90);   // the host lets the last two places go; those two ask again, are refused and go over the side
await D.evaluate(() => { __said.push('(put aboard again)'); __tw.crew.standAt(0, 0.5); });   // one of them is put on her deck again (as Join the fleet does)
await adv(60);
const room = await Promise.all(G.map((p) => p.evaluate(() => ({ mode: __tw.player.mode, seat: __tw.crew.mySeat, said: __said.slice() }))));
const NO_ROOM = 'The reef outrigger takes two, and both places are taken. There is no room aboard for you.';
const hostRoom = await A.evaluate(() => ({ n: __tw.crew.debug.aboardCount(), seats: Object.entries(__tw.crew.seats).filter(([, v]) => v).map(([k]) => k) }));
ok('the host and one guest have the two places', hostRoom.n === 2 && room[0].mode === 'crew' && /^deck/.test(room[0].seat || ''), { host: hostRoom, first: room[0] });
ok('the other two are told politely there is no room, and are in the water beside her (one twice: put on her deck again, it is refused again)', room.slice(1).every((r) => r.mode === 'swim' && r.said.includes(NO_ROOM)) && room[2].said.slice(room[2].said.indexOf('(put aboard again)')).includes(NO_ROOM), room.slice(1));

console.log(errs.length ? 'ERRORS\n' + errs.slice(0, 12).join('\n') : 'no console errors');
ok('no console errors on any page', errs.length === 0);
console.log(`${secs()} s`);
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
await browser.close();
process.exit(fails ? 1 : 0);
