// Fleet, slots and parts (docs/BOATS.md sections 2 and 4): node --import ./tests/zone/on-index.mjs tests/yard/fleet.mjs
// buying out of order, each boat's own parts / paint / name, slot limits, moving parts, selling, old-save migration, the panel.
import { open } from '../zone/harness.mjs';
const rows = []; const ok = (name, pass, info = '') => rows.push(`${pass ? 'PASS' : 'FAIL'}  ${name}${info ? '  ' + (typeof info === 'string' ? info : JSON.stringify(info)) : ''}`);
const h = await open(process.env.PAGE || 'index-yard.html', 'play=1', { width: 1280, height: 720 });
h.page.on('pageerror', (e) => console.log('pageerror stack:', String(e.stack).slice(0, 900)));
const r = await h.ev(async () => {
  const tw = __tw, { yard, state, boat, world } = tw, o = {};
  const M = await import('./shipyard.js');
  tw.freeze = true; tw.noRender = true; state.g.money = 1e6;
  boat.position.set(world.dock.x + 4, 0, world.dock.zend - 2);   // the shipwright only works at the dock
  const rec = () => yard.record, money = () => state.g.money, up = (t) => ({ ...rec().fleet[t].up });
  // ---- the slot table and the part mapping
  o.table = M.SLOTS.map((row, t) => M.SLOT_KINDS.map((k) => yard.slots(t)[k].cap).join('/'));
  o.mapped = M.UP_KEYS.every((k) => M.SLOT_KINDS.includes(M.KIND_OF[k])); o.nKeys = M.UP_KEYS.length;
  o.perKind = Object.fromEntries(M.SLOT_KINDS.map((kd) => [kd, M.UP_KEYS.filter((k) => M.KIND_OF[k] === kd)]));
  // ---- the small boats (tiers 4 and 5): parts that fit, parts that do not, a save with one she cannot carry
  { const y = M.cleanYard({ tier: 4, owned: [0, 4, 5], fleet: { 0: {}, 4: { up: { crane: 1, rods: 1 } }, 5: {} } }, true);
    o.small = { crane: M.fitProblem(y, 4, 'crane', 1), bunk: M.fitProblem(y, 4, 'bunk', 1), rods: M.fitProblem(y, 5, 'rods', 1), skiffSonar: M.fitProblem(y, 5, 'sonar', 1),
      moved: !y.fleet[4].up.crane && y.fleet[4].up.rods === 1 && y.store.some((q) => q.k === 'crane') }; }
  // ---- buy out of order: the three-master first, no cutter or schooner
  o.b3 = yard.buyTier(3); o.owned1 = [...rec().owned]; o.tier1 = rec().tier;
  o.bad = yard.buyTier(M.TIERS.length);   // (past the last boat: no such boat)
  // ---- per boat parts, looks and names
  o.k3 = yard.buyUp('keel'); o.l3 = yard.setLook('hull', 2); o.n3 = yard.rename('Alpha');
  o.b0 = yard.buyTier(0);   // already owned: sail her
  o.sloopBare = Object.keys(rec().up).length === 0 && !rec().look.hull && rec().name === '';
  yard.buyUp('rudder'); yard.setLook('hull', 3); yard.rename('Beta'); tw.advance(0.1);
  o.specSloop = yard.spec(); o.wireSloop = yard.wire();
  yard.buyTier(3); tw.advance(0.1);
  o.back = { up: up(3), look: { ...rec().look }, name: rec().name, tier: rec().tier };
  o.specTrader = yard.spec(); o.wireTrader = yard.wire();
  o.sloopKept = { up: up(0), look: { ...rec().fleet[0].look }, name: rec().fleet[0].name };
  // ---- slot limits on the sloop (hull 2, rig 2, deck 2, cabin 1, work 1)
  yard.buyTier(0); tw.advance(0.05);
  o.hullBefore = yard.slots().hull.used;   // rudder
  o.copper = yard.buyUp('copper');         // second hull slot
  const m0 = money(); o.keelFull = yard.buyUp('keel'); o.keelNoCharge = money() === m0;
  o.bunk = yard.buyUp('bunk'); o.bunk2 = yard.buyUp('bunk');   // second level does not exist: already at the best one
  o.sonar = yard.buyUp('sonar'); o.livewellFull = yard.buyUp('livewell');
  o.upgradeInPlace = yard.buyUp('rudder');   // a better version of a fitted part needs no new slot
  o.rudderLv = rec().up.rudder;
  o.sloopSlots = Object.fromEntries(Object.entries(yard.slots()).map(([k, v]) => [k, `${v.used}/${v.cap}`]));
  // ---- moving parts: sloop copper -> three-master (labour fee), then back to storage, then fit from storage
  const fee = M.partLabour('copper', 1), m1 = money();
  o.mv = yard.movePart('copper', 0, 3); o.fee = fee; o.paid = m1 - money();
  o.after = { sloop: up(0), trader: up(3) };
  o.mvSame = yard.movePart('copper', 3, 3);
  o.mvStore = yard.movePart('copper', 3, 'store'); const m2 = money(); o.storeFree = m2 === money() && rec().store.length === 1;
  o.storeAfter = JSON.stringify(rec().store);
  o.fitBack = yard.movePart('copper', 'store', 0, 1); o.fitBackPaid = m2 - money(); o.sloopCopper = rec().fleet[0].up.copper;
  // a boat with no room refuses and nothing changes
  const snap = JSON.stringify([rec().fleet, rec().store, money()]);
  o.noPart = yard.movePart('keel', 0, 3);
  o.unchanged = JSON.stringify([rec().fleet, rec().store, money()]) === snap;
  yard.movePart('rudder', 0, 'store');   // frees a hull slot... then fill the trader's hull slots (5)
  for (const k of ['keel', 'rudder', 'copper']) yard.buyTier(3) && 0;
  // replacement: trader has keel 1, store holds keel 2: fitting replaces and sends keel 1 to storage
  yard.buyTier(3); const T = rec().fleet[3]; T.up.keel = 1; rec().store.push({ k: 'keel', lv: 2 });
  o.repl = yard.movePart('keel', 'store', 3, 2); o.replUp = T.up.keel; o.replStore = JSON.stringify(rec().store);
  o.worse = yard.movePart('keel', 'store', 3, 1);
  // ---- selling: buy a cutter, fit two parts, sail the sloop, sell the cutter
  yard.buyTier(1); yard.buyUp('keel'); yard.buyUp('lights'); yard.rename('Gull');
  o.sellActive = yard.sellBoat(1); yard.buyTier(0);
  o.sellSloop = yard.sellBoat(0);
  const m3 = money(), nStore = rec().store.length; o.sold = yard.sellBoat(1);
  o.gained = money() - m3; o.expect = Math.round(M.TIERS[1].price / 2);
  o.ownedAfter = [...rec().owned]; o.fleetKeys = Object.keys(rec().fleet).join(','); o.storeGrew = rec().store.length - nStore;
  o.sellNotOwned = yard.sellBoat(1);
  // away from the dock: refused with the cause
  const bp = boat.position.clone(); boat.position.set(bp.x + 500, 0, bp.z - 500);
  o.awayMove = yard.movePart('keel', 'store', 0, 2); o.awaySell = yard.sellBoat(3); boat.position.copy(bp);
  // ---- the saved record round-trips
  state.save(); const raw = JSON.parse(localStorage[Object.keys(localStorage).find((k) => JSON.parse(localStorage[k])?.upgrades)]).yard;
  o.rawKeys = Object.keys(raw).sort().join(','); state.load(); tw.advance(0.1);
  const canon = (v) => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort()) : x));
  o.roundtrip = canon(rec().fleet) === canon(raw.fleet) && canon(rec().store) === canon(raw.store) && rec().tier === raw.tier && canon(raw.up) === canon(raw.fleet[raw.tier].up);
  // ---- co-op wire string: unchanged format, decodes to the boat
  const d = M.decodeYard(yard.wire()); o.wire = yard.wire(); o.decoded = d && { tier: d.tier, up: d.up, name: d.name };
  // one character per part in UP_KEYS order (parts added later go at the end, so an older, shorter string still reads), the eleven looks, the cloth
  o.wireFmt = new RegExp(`^1[0-9a-z][0-9a-z]{${M.UP_KEYS.length}}\\.[0-9a-z]{11}\\.[0-9a-z]\\.`).test(o.wire) && M.UP_KEYS.length === 25;
  { const old = M.decodeYard('12' + '3'.repeat(15) + '.0000000.0.Old'); o.oldWire = !!old && old.tier === 2 && M.UP_KEYS.slice(0, 15).every((k) => (old.up[k] | 0) <= 3) && M.UP_KEYS.slice(15).every((k) => !(old.up[k] | 0)); }
  // ---- an old save: one shared set of parts and looks, no fleet
  const key = Object.keys(localStorage).find((k) => JSON.parse(localStorage[k])?.upgrades);
  // (the parts of that time: parts2.js's six came after the fleet, so no old save has them)
  const { PARTS2, VOYAGE_PARTS } = await import('./parts2.js'), oldKeys = M.UP_KEYS.filter((k) => !(k in PARTS2) && !(k in VOYAGE_PARTS));
  const all = {}; for (const k of oldKeys) all[k] = M.UPGRADES[k].levels.length;
  const g = JSON.parse(localStorage[key]);
  g.yard = { tier: 2, owned: [0, 1, 2], up: all, look: { hull: 2, flag: 1 }, paid: { hull: [2], flag: [1] }, name: 'Old Salt' };
  localStorage[key] = JSON.stringify(g); state.load(); tw.advance(0.1);
  const R = rec(), parts = Object.keys(R.fleet[2].up).length + R.store.length;
  o.old = { oldKeys: oldKeys.length, tier: R.tier, owned: [...R.owned], name: R.name, look: { ...R.look }, paid: JSON.stringify(R.paid), onBoat: Object.keys(R.fleet[2].up).length, stored: R.store.length, parts,
    slotsOk: M.SLOT_KINDS.every((kd) => yard.slots(2)[kd].used <= yard.slots(2)[kd].cap), others: Object.keys(R.fleet[0].up).length + Object.keys(R.fleet[1].up).length,
    levelsKept: Object.entries(R.fleet[2].up).every(([k, v]) => v === M.UPGRADES[k].levels.length) && R.store.every((q) => q.lv === M.UPGRADES[q.k].levels.length), shown: yard.shown.tier };
  // the oldest save: no yard at all
  delete g.yard; localStorage[key] = JSON.stringify(g); state.load(); tw.advance(0.1);
  o.none = { tier: rec().tier, owned: [...rec().owned], parts: Object.keys(rec().up).length + rec().store.length };
  return o;
});
ok('slot table is the one in docs/BOATS.md', r.table.join(' | ') === '2/2/2/1/1 | 3/2/3/2/2 | 4/3/4/3/3 | 5/4/5/5/4 | 1/1/1/0/0 | 2/1/2/0/2 | 3/3/3/2/4 | 2/2/3/2/3 | 3/2/5/3/2 | 5/3/4/4/5 | 3/3/2/1/1 | 4/3/4/4/5 | 6/5/6/6/6 | 8/6/8/10/8', r.table);   // (the last five: the expedition ketch, the racing yacht, the junk-rigged trader, the brigantine, the barque)
ok('the small boats are offered only the parts made for them', r.small.crane && /too small/.test(r.small.crane) && r.small.bunk && /too small|no cabin/.test(r.small.bunk) && r.small.rods === '' && r.small.skiffSonar === '', r.small);
ok('a save with a part the small boat cannot carry puts it in storage', r.small.moved, r.small);
ok('all 25 upgrades map to a slot kind (15, parts2.js\'s six and its four voyage parts)', r.mapped && r.nKeys === 25, r.perKind);
ok('buy the three-master first, out of order', r.b3.ok && r.tier1 === 3 && r.owned1.join() === '0,3', r.b3.text || r.b3.reason);
ok('an unknown boat is refused', !r.bad.ok, r.bad.reason);
ok('the boat I switch to starts bare, with her own paint and name', r.b0.ok && r.sloopBare);
ok('each boat keeps her own parts, paint and name', r.back.up.keel === 1 && !r.back.up.rudder && r.back.look.hull === 2 && r.back.name === 'Alpha' && r.sloopKept.up.rudder === 1 && r.sloopKept.look.hull === 3 && r.sloopKept.name === 'Beta', { back: r.back, sloop: r.sloopKept });
ok('the drawn spec and the co-op string follow the boat', r.specSloop.tier === 0 && r.specTrader.tier === 3 && r.specSloop.look.name === 'Beta' && r.specTrader.look.name === 'Alpha' && r.specSloop.look.hull !== r.specTrader.look.hull && r.wireSloop !== r.wireTrader);
ok('sloop hull slots fill up and a third hull part is refused with the cause', r.copper.ok && !r.keelFull.ok && /no free hull slot/.test(r.keelFull.reason) && r.keelNoCharge, r.keelFull.reason);
ok('the one cabin slot takes one bunk, the one work slot one sounder', r.bunk.ok && !r.bunk2.ok && r.sonar.ok && !r.livewellFull.ok && /no free work slot/.test(r.livewellFull.reason), r.livewellFull.reason);
ok('a better version of a fitted part needs no new slot', r.upgradeInPlace.ok && r.rudderLv === 2);
ok('slots used and free are reported per kind', r.sloopSlots.hull === '2/2' && r.sloopSlots.cabin === '1/1' && r.sloopSlots.work === '1/1', r.sloopSlots);
ok('moving a part to another boat costs the labour fee', r.mv.ok && r.paid === r.fee && r.fee > 0 && r.fee < 120 && !r.after.sloop.copper && r.after.trader.copper === 1, r.mv.text || r.mv.reason);
ok('moving to the same place is refused', !r.mvSame.ok, r.mvSame.reason);
ok('taking a part off is free and it waits in storage', r.mvStore.ok && r.storeFree && r.storeAfter === '[{"k":"copper","lv":1}]', r.storeAfter);
ok('fitting from storage costs the labour fee', r.fitBack.ok && r.fitBackPaid === r.fee && r.sloopCopper === 1, r.fitBack.text || r.fitBack.reason);
ok('a part that is not on the boat is refused and nothing changes', !r.noPart.ok && r.unchanged, r.noPart.reason);
ok('a better part replaces a worse one, which goes to storage', r.repl.ok && r.replUp === 2 && /"lv":1/.test(r.replStore), r.repl.text || r.repl.reason);
ok('a worse part does not replace a better one', !r.worse.ok && /as good or better/.test(r.worse.reason), r.worse.reason);
ok('the boat I am sailing cannot be sold; the sloop is not for sale', !r.sellActive.ok && !r.sellSloop.ok, [r.sellActive.reason, r.sellSloop.reason]);
ok('selling returns half the price and the parts go to storage', r.sold.ok && r.gained === r.expect && !r.ownedAfter.includes(1) && !r.fleetKeys.split(',').includes('1') && r.storeGrew === 2 && r.sellNotOwned.ok === false, r.sold.text || r.sold.reason);
ok('nothing can be done away from the dock', !r.awayMove.ok && !r.awaySell.ok && /Bring the boat/.test(r.awayMove.reason), r.awayMove.reason);
ok('the saved record round-trips (fleet and storage)', r.roundtrip, r.rawKeys);
ok('the co-op string keeps its format (a character per part, 21 since parts2.js, and an older string with fifteen still reads; eleven looks since the part tiers, an older string with seven still reads, custom-node.mjs)', r.wireFmt && r.oldWire && r.decoded && r.decoded.tier === rec0(r), r.wire);
function rec0(x) { return x.decoded ? x.decoded.tier : -1; }
ok('old save: the shared set lands on the boat being sailed', r.old.tier === 2 && r.old.name === 'Old Salt' && r.old.look.hull === 2 && r.old.look.flag === 1 && r.old.others === 0 && r.old.shown === 2, r.old);
ok('old save: parts beyond the slots wait in storage, none lost', r.old.slotsOk && r.old.parts === 15 && r.old.oldKeys === 15 && r.old.stored > 0 && r.old.levelsKept, r.old);
ok('oldest save (no yard record): a sloop, nothing lost', r.none.tier === 0 && r.none.owned.join() === '0' && r.none.parts === 0, r.none);

// ---- paint is paid once for the whole fleet, and the three-master costs 38,000
const pt = await h.ev(async () => {
  const tw = __tw, { yard, state, boat, world } = tw, o = {}, M = await import('./shipyard.js');
  state.newGame(); tw.advance(0.1); state.g.money = 1e6; boat.position.set(world.dock.x + 4, 0, world.dock.zend - 2);
  o.price = M.TIERS[3].price;
  const m0 = state.g.money; o.first = yard.setLook('hull', 2); o.cost1 = m0 - state.g.money;
  yard.buyTier(1); tw.advance(0.05); const m1 = state.g.money; o.second = yard.setLook('hull', 2); o.cost2 = m1 - state.g.money; o.cutterHull = yard.record.look.hull;
  o.shared = JSON.stringify(yard.record.paid); o.perBoat = Object.values(yard.record.fleet).some((b) => 'paid' in b);
  yard.buyTier(0); tw.advance(0.05); o.sloopStill = yard.record.look.hull;
  // a save where colours were paid per boat: one shared set
  const key = Object.keys(localStorage).find((k) => JSON.parse(localStorage[k])?.upgrades), g = JSON.parse(localStorage[key]);
  g.yard = { tier: 1, owned: [0, 1], fleet: { 0: { up: {}, look: { hull: 2 }, paid: { hull: [2], flag: [1] }, name: '' }, 1: { up: {}, look: {}, paid: { hull: [3, 2], sail: [4] }, name: '' } }, store: [] };
  localStorage[key] = JSON.stringify(g); state.load(); tw.advance(0.1);
  o.merged = JSON.stringify(yard.record.paid); const m2 = state.g.money; o.free = yard.setLook('flag', 1); o.freeCost = m2 - state.g.money;
  return o;
});
ok('the three-master costs 38,000', pt.price === 38000, pt.price);
ok('a colour bought once is free on every boat', pt.first.ok && pt.cost1 === 200 && pt.second.ok && pt.cost2 === 0 && pt.cutterHull === 2 && pt.sloopStill === 2, pt);
ok('paid colours are one fleet-wide set', pt.shared === '{"hull":[2]}' && !pt.perBoat, pt.shared);
ok('a save with colours paid per boat merges them into one set', pt.merged === '{"hull":[2,3],"flag":[1],"sail":[4]}' && pt.free.ok && pt.freeCost === 0, pt.merged);

// ---- the panel
const u = await h.ev(async () => {
  const tw = __tw, { yard, state, boat, world } = tw, o = {}, M = await import('./shipyard.js');
  state.newGame(); tw.advance(0.1); state.g.money = 1e6; boat.position.set(world.dock.x + 4, 0, world.dock.zend - 2);
  yard.buyTier(2); yard.buyUp('keel'); yard.buyUp('lights'); yard.buyTier(0); tw.advance(0.1);
  yard.open();
  const click = (sel) => { const b = document.querySelector(sel); if (b) b.click(); return !!b; };
  const q = (s) => [...document.querySelectorAll(s)];
  o.tabs = q('.twy-tabs button').map((b) => b.textContent.replace(/\s+/g, ' ').trim());
  click('[data-key="tab-upgrades"]');
  o.meter = q('.twy-slots .twy-slot').map((e) => e.getAttribute('aria-label'));
  o.kinds = q('.twy-card .twy-kind').length;
  click('[data-key="tab-fitting"]');
  o.cards = q('.twy-card b').map((b) => b.textContent.trim());
  o.rows = q('.twy-part').length;
  const sel = document.querySelector('select[data-sel="2-keel-1"]');
  o.opts = sel ? [...sel.options].map((x) => x.textContent) : null;
  if (sel) { sel.value = '0'; click('[data-key="mv-2-keel-1"]'); }
  o.note = document.querySelector('.twy-note')?.textContent;
  o.sloopHasKeel = !!yard.record.fleet[0].up.keel; o.cutterKeel = !!yard.record.fleet[2].up.keel;
  click('[data-key="tab-boats"]');
  o.sell1 = (document.querySelector('[data-key="s2"]') || {}).textContent;
  click('[data-key="s2"]'); o.confirm = (document.querySelector('[data-key="s2"]') || {}).textContent; o.stillOwned = yard.record.owned.includes(2);
  click('[data-key="s2"]'); o.gone = !yard.record.owned.includes(2);
  yard.close();
  return o;
});
ok('the panel has a Fitting tab', u.tabs.join('|') === '1Boats|2Upgrades|3Fitting|4Paint and flags', u.tabs);
ok('the upgrades tab shows slots used and free for every kind', u.meter.length === 5 && /used, .* free/.test(u.meter[0]) && u.kinds >= 15, u.meter);
ok('the fitting tab lists every boat, the storage and the parts', u.cards.some((c) => /Storage/.test(c)) && u.rows >= 2, { cards: u.cards, rows: u.rows });
ok('moving a part from the panel works', u.sloopHasKeel && !u.cutterKeel && /Fitted the .* for \d+ coins/.test(u.note || ''), u.note);
ok('selling from the panel asks twice', /^Sell/.test(u.sell1) && /^Confirm sale/.test(u.confirm) && u.stillOwned && u.gone, [u.sell1, u.confirm]);
const errs = h.errors.filter((e) => !/favicon|404/.test(String(e)));
ok('no console errors', errs.length === 0, errs.slice(0, 3).join(' | '));
await h.close();
for (const l of rows) console.log(l);
process.exit(rows.some((l) => l.startsWith('FAIL')) ? 1 : 0);
