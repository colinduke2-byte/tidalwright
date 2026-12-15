// Node checks for the Phase 7 gear (agent gear): rare parts, second-hand boats, hands per mast, deep gear.
//   node --import ./tests/zone/on-index.mjs tests/gear/rules-node.mjs
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const Y = await import('../../shipyard.js');
const RP = await import('../../rareparts.js');
const UB = await import('../../usedboats.js');
const CR = await import('../../crew.js');
const DV = await import('../../dive.js');
const P2 = await import('../../parts2.js');
let fails = 0;
const ok = (c, msg, v = '') => { console.log(`${c ? 'PASS' : 'FAIL'} ${msg}${v !== '' ? ' : ' + (typeof v === 'string' ? v : JSON.stringify(v)) : ''}`); if (!c) fails++; };
const near = (a, b, e = 1e-9) => Math.abs(a - b) <= e;
const tune = (tier, up) => { const b = { tune: {} }; Y.applyTune(b, tier, up); return b.tune; };
const T = (id) => Y.tierOf(id);

// ── rare parts: levels and how they count ──
const R = RP.RARE_BY_ID;
ok(RP.RARE.every((r) => r.lv > Y.UPGRADES[r.key].levels.filter((q) => !q.rare).length), 'every rare part sits after its part\'s levels for sale');
ok(RP.RARE.every((r) => r.fits.every((id) => T(id) >= 0 && Y.partFits(T(id), r.key))), 'every rare part fits only boats its part fits', RP.RARE.map((r) => r.fits.filter((id) => !(T(id) >= 0 && Y.partFits(T(id), r.key))).map((id) => r.rid + ':' + id)).flat());
ok(RP.effLv('keel', R.keelshoe.lv) === 2 && RP.drawLv('keel', R.keelshoe.lv) === 2 && RP.effLv('keel', 3) === 3, 'effLv / drawLv map a rare level and leave the rest');
ok(RP.RARE.every((r) => !P2.PARTS2[r.key]) && Object.keys(P2.PARTS2).every((k) => Y.UPGRADES[k] === P2.PARTS2[k] && !Y.UPGRADES[k].levels.some((L) => L.alt)), 'no rare part sits on a parts2.js part: its table and its own rare levels are untouched');
{ const s = Y.specOf({ tier: T('ketch'), up: { rods: R.swivel.lv, keel: R.keelshoe.lv, livewell: R.baitwell.lv }, look: {}, name: '' });
  ok(s.up.rods === 3 && s.up.keel === 2 && s.up.livewell === 2, 'specOf draws a rare part as its `as` level', s.up); }
// handling: each rare part is its eff level plus its own difference, nothing else moves
const sch = T('schooner'), kt = T('ketch'), ct = T('cutter');
{ const a = tune(ct, { keel: 2 }), b = tune(ct, { keel: R.keelshoe.lv });
  ok(near(b.lee, a.lee * 0.92) && near(b.turn, a.turn * 0.94) && near(b.heel, a.heel) && near(b.point, a.point), 'keel shoe: 8% less leeway and 6% slower turn than the deep keel', { a: a.lee, b: b.lee }); }
{ const a = tune(kt, { livewell: 1 }), b = tune(kt, { livewell: R.baitwell.lv });
  ok(JSON.stringify(a) === JSON.stringify(b), 'the flow-through bait well handles as the livewell'); }
{ const a = tune(sch, { winch: 1 }), b = tune(sch, { winch: R.longwinch.lv });
  ok(near(b.sheetRate, a.sheetRate * 0.9) && near(b.anchorK, a.anchorK * 1.12), 'long-arm winch: sheets 10% slower than two-speed, anchor 12% faster'); }
{ const a = tune(sch, { copper: 1 }), b = tune(sch, { copper: R.sheathing.lv });
  ok(near(b.hull, a.hull) && near(b.acc, a.acc), 'overlapped sheathing sails as the copper sheathing'); }
{ const a = tune(sch, { rods: 3 }), b = tune(sch, { rods: R.swivel.lv });
  ok(near(b.acc, a.acc * 0.97), 'swivel rod mounts: 3% slower to gather way'); }
{ const a = tune(0, {}), b = tune(0, {}); ok(JSON.stringify(a) === JSON.stringify(b) && a.hull === 1 && a.lee === 1, 'the bare sloop keeps her own numbers'); }
// fitting rules
{ const y = Y.cleanYard({ tier: 0, owned: [0, ct, sch], fleet: { 0: { up: {} }, [ct]: { up: { keel: 3 } }, [sch]: { up: {} } } });
  ok(/not made for/.test(Y.fitProblem(y, sch, 'keel', R.keelshoe.lv)), 'a rare part refuses a boat it is not made for', Y.fitProblem(y, sch, 'keel', R.keelshoe.lv));
  ok(Y.fitProblem(y, ct, 'keel', R.keelshoe.lv) === '', 'the keel shoe replaces the bulb keel on the cutter (a rare part and a sold one swap)');
  y.fleet[ct].up.keel = R.keelshoe.lv;
  ok(Y.fitProblem(y, ct, 'keel', 3) === '' && /already has/.test(Y.fitProblem(y, ct, 'keel', R.keelshoe.lv)), 'and back; the same rare part twice is refused');
  y.fleet[ct].up.keel = 3;
  ok(/already has/.test(Y.fitProblem(y, ct, 'keel', 2)), 'a worse part for sale is still refused'); }
{ const y = Y.cleanYard({ tier: 0, owned: [0, sch], fleet: { 0: { up: {} }, [sch]: { up: { keel: R.keelshoe.lv } } } }, true);
  ok(!y.fleet[sch].up.keel && y.store.some((p) => p.k === 'keel' && p.lv === R.keelshoe.lv), 'a saved rare part on a boat it does not fit goes to storage'); }
// the plain effects read the eff level: the bait well keeps small fish alive as the livewell, the mounts carry four rods
ok(RP.effLv('livewell', R.baitwell.lv) === 1 && RP.effLv('rods', R.swivel.lv) === 3, 'the bait well counts as the livewell, the mounts as four rods');
// wreck sites
ok(RP.WRECK_SITES.length === 4 && RP.WRECK_SITES.every((s) => R[s.rid] && R[s.rid].from.site === s.id), 'four wreck sites, each with its rare part');
ok(RP.RARE.every((r) => RP.whereText(r).length > 20), 'every rare part says where it comes from');
{ const g = RP.siteGeometry(RP.WRECK_SITES[0]); const tris = g.attributes.position.count / 3; ok(tris > 100 && tris < 3000, 'a wreck site is one small mesh', tris); }
ok(JSON.stringify(RP.cleanRare({ got: { vane: 4, bogus: 2 }, rel: { 12: 9.4, x: 3 } })) === JSON.stringify({ v: 1, got: { vane: 4 }, rel: { 12: 9.4 } }), 'cleanRare keeps known parts only');

// ── second-hand boats ──
ok(UB.USED.every((u) => T(u.boat) >= 0), 'every listing is a boat of the fleet');
ok(UB.USED.every((u) => !u.rare || (R[u.rare] && R[u.rare].fits.includes(u.boat))), 'every rare part a listing carries fits her');
{ const prices = UB.USED.map((u) => [u.id, UB.priceOf(u, Y.TIERS[T(u.boat)].price), UB.fixPriceOf(u, Y.TIERS[T(u.boat)].price)]);
  ok(prices.every(([id, p], i) => p < Y.TIERS[T(UB.USED[i].boat)].price && p > 0), 'every listing is cheaper than new', prices); }
{ const all = () => true, on = [], off = [];
  for (let d = 1; d <= 20; d++) (UB.offerOn(d, 7, all) ? on : off).push(d);
  ok(JSON.stringify(on) === JSON.stringify([2, 3, 4, 8, 9, 10, 14, 15, 16, 20]), 'a listing is up three days in six from day 2', on);
  ok(UB.offerOn(3, 7, all).u === UB.offerOn(2, 7, all).u && UB.offerOn(3, 7, all).until === 4, 'the same boat for the whole three days');
  const seen = new Set(); for (let d = 2; d < 400; d += 6) seen.add(UB.offerOn(d, 11, all).u.id);
  ok(seen.size === UB.USED.length, 'over a year every listing comes up', [...seen]);
  ok(UB.offerOn(3, 7, () => false) === null, 'no listing when none can be sold');
  ok(UB.nextOfferDay(5) === 8 && UB.nextOfferDay(3) === 3, 'next offer day'); }
ok(JSON.stringify(UB.cleanUsed({ seed: 5, bought: { bracken: 3, nope: 1 }, fault: { 5: 'bracken', 99: 'bracken', 2: 'x' } })) === JSON.stringify({ v: 1, seed: 5, bought: { bracken: 3 }, fault: { 5: 'bracken', 99: 'bracken' } }), 'cleanUsed keeps known listings');

// ── hands per mast ──
for (const id of ['ketch', 'junk', 'schooner', 'classic', 'lugger', 'cutter', 'sloop', 'dinghy']) {
  const b = { tune: {} }, plan = Y.createSailPlan(b, T(id)), jobs = CR.mastJobs(plan).map((j) => j.id + ':' + j.name);
  const want = { ketch: ['m1:Mainsail', 'head:Headsails'], junk: ['m1:Mainsail', 'm2:Foresail'], schooner: ['m1:Foresail', 'head:Headsails'], classic: ['m1:Mainsail', 'm2:Foresail', 'head:Headsails'],
    lugger: ['m1:Mainsail', 'head:Jib'], cutter: ['head:Headsails'], sloop: [], dinghy: [] }[id];
  ok(JSON.stringify(jobs) === JSON.stringify(want), `mast stations on the ${id}`, jobs);
}
// the barque's fourth sail group (m3, the Fore) can be given to a hired hand, and works like m1 and m2
{ const b = { tune: {} }, plan = Y.createSailPlan(b, T('barque')), jobs = CR.mastJobs(plan).map((j) => j.id + ':' + j.name);
  ok(JSON.stringify(jobs) === JSON.stringify(['m1:Mizzen', 'm2:Main', 'm3:Fore', 'head:Headsails']), 'mast stations on the barque', jobs);
  const { getRoster, MAST_STATIONS } = await import('../../roster.js');
  ok(MAST_STATIONS.includes('m3') && CR.MAST_JOBS.includes('m3'), 'm3 is a mast station in roster.js and a mast job in crew.js');
  const ev = {}, S = { g: { day: 3 }, on: (k, f) => (ev[k] ||= []).push(f), emit: (k, ...a) => (ev[k] || []).forEach((f) => f(...a)) }, RO = getRoster(S);
  RO.add({ id: 'tam', name: 'Tam', source: 'hired' }); RO.setStatus('tam', 'crew');
  ok(RO.assign('tam', 'm3').ok && RO.at('m3').id === 'tam', 'a hired hand can be stationed at m3');
  ok(RO.assign('tam', 'm4').ok === false, 'a station that is not on any boat is still refused');
  plan.groups.forEach((g) => { g.ideal = 0.9; });
  const st = { sheet: 0.5 }, boat = { debug: { st }, plan, update: () => {} }, player = { mode: 'helm' };
  const hands = CR.createMastHands({ boat, yard: null, player, roster: RO });
  for (let i = 0; i < 100; i++) boat.update(0.1, 0, {});
  const g3 = plan.groups.find((g) => g.id === 'm3'), g1 = plan.groups.find((g) => g.id === 'm1');
  ok(hands.active() && hands.at(plan.groups.indexOf(g3)) && g3.off > 0.3 && g1.off === 0, 'the hand at m3 trims the Fore toward its best, and the other sails stay as they were', { fore: g3.off, mizzen: g1.off });
}
{ const g = { off: 0, ideal: 0.9 }; CR.handTrim(g, 0.5, 0.1); ok(near(g.off, 0.04), 'a hand eases the sheet at 0.4 rad/s', g.off);
  for (let i = 0; i < 200; i++) CR.handTrim(g, 0.5, 0.1); ok(near(g.off, 0.4), 'and stops at the best trim', g.off); }

// ── deep gear ──
ok(DV.deepBurn(0, 0, -2, true) === 1, 'no deep gear: breath as before');
ok(DV.deepBurn(1, 0, -2, false) === 0.75 && DV.deepBurn(1, 0, 0, false) === 1 && DV.deepBurn(2, 0, -1, false) === 0.65, 'the stone saves air only while sinking');
ok(near(1 / DV.deepBurn(0, 1, 0, true), 1.25) && DV.deepBurn(0, 1, 0, false) === 1, 'the shot line: a quarter more breath within reach');
ok(DV.DEEP_GEAR.stone.sink[2] > DV.DEEP_GEAR.stone.sink[1] && DV.DEEP_GEAR.stone.sink[1] > 1, 'a heavier stone sinks faster');

console.log(fails ? `${fails} FAILED` : 'all gear rules pass');
process.exit(fails ? 1 : 0);
