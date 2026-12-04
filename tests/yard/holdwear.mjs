// Each boat's own hold, and light damage and repair (docs/BOATS.md sections 4 and 5):
//   node --import ./tests/zone/on-index.mjs tests/yard/holdwear.mjs
import { open } from '../zone/harness.mjs';
const rows = []; const ok = (name, pass, info = '') => rows.push(`${pass ? 'PASS' : 'FAIL'}  ${name}${info ? '  ' + (typeof info === 'string' ? info : JSON.stringify(info)) : ''}`);
const h = await open(process.env.PAGE || 'index-yard.html', 'play=1', { width: 1280, height: 720 });
h.page.on('pageerror', (e) => console.log('pageerror stack:', String(e.stack).slice(0, 900)));
const r = await h.ev(async () => {
  const tw = __tw, { yard, state, boat, world } = tw, o = {};
  const M = await import('./shipyard.js');
  tw.freeze = true; tw.noRender = true; state.g.money = 1e6;
  boat.position.set(world.dock.x + 4, 0, world.dock.zend - 2);
  const rec = () => yard.record, fish = (id, kg) => ({ id, speciesId: 'snapper', name: 'Snapper', length: 40, weight: kg, method: 'rod', caughtDay: 1, caughtTime: 0 });
  const kg = () => Math.round(state.holdKgUsed());
  // ---- holds
  state.g.hold.push(fish(1, 50), fish(2, 20)); const sloopCap = state.stat('holdKg');
  o.s0 = { kg: kg(), cap: sloopCap };
  yard.buyTier(1); tw.advance(0.1);
  o.c0 = { kg: kg(), cap: state.stat('holdKg'), sloopAboard: rec().fleet[0].hold.length };
  state.g.hold.push(fish(3, 33)); o.c1 = kg();
  const pv = JSON.stringify(state.g.hold);
  yard.preview({ tier: 3, up: {}, look: {}, owned: [0, 1, 3] }); tw.advance(0.1); const underPreview = JSON.stringify(state.g.hold) === pv; yard.preview(null); tw.advance(0.1);
  o.previewKeepsHold = underPreview && kg() === 33;
  yard.buyTier(0); tw.advance(0.1); o.back0 = { kg: kg(), n: state.g.hold.length, cutterAboard: rec().fleet[1].hold.map((f) => f.id) };
  yard.buyTier(1); o.back1 = { kg: kg(), ids: state.g.hold.map((f) => f.id), sloopAboard: rec().fleet[0].hold.map((f) => f.id) };
  o.sellFull = yard.sellBoat(0); yard.buyTier(0); o.sellFull2 = yard.sellBoat(1);   // the cutter has fish aboard: refused with the cause
  o.stillOwned = rec().owned.includes(1);
  // save and load keep every boat's fish; new fish get fresh ids
  state.save(); state.load(); tw.advance(0.1);
  o.afterLoad = { tier: rec().tier, kg: kg(), cutter: rec().fleet[1].hold.map((f) => f.id), activeEmpty: rec().fleet[rec().tier].hold.length };
  state.g.bag.length = 0; const where = state.addCatch({ speciesId: 'snapper', name: 'Snapper', length: 30, weight: 1, method: 'rod' }, {});
  o.newId = Math.max(...state.g.bag.map((f) => f.id));
  // old save: one hold, no fleet: it stays on the boat sailed
  const key = Object.keys(localStorage).find((k) => JSON.parse(localStorage[k])?.upgrades), g = JSON.parse(localStorage[key]);
  g.hold = [fish(7, 80)]; g.yard = { tier: 1, owned: [0, 1], up: { keel: 1 }, look: {}, paid: {}, name: 'Old' }; localStorage[key] = JSON.stringify(g);
  state.load(); tw.advance(0.1); o.old = { tier: rec().tier, kg: kg(), sloop: rec().fleet[0].hold.length, cap: state.stat('holdKg') };
  // ---- wear
  state.newGame(); tw.advance(0.1); state.g.money = 1e6; boat.position.set(world.dock.x + 4, 0, world.dock.zend - 2); tw.advance(0.1);
  const base = { hull: boat.tune.hull, acc: boat.tune.acc, turn: boat.tune.turn };
  o.fresh = { w: yard.wear(), same: boat.tune.hull === base.hull };
  yard.addWear('hull', 40); tw.advance(0.1);
  o.hullWorn = { w: yard.wear(), ratio: boat.tune.hull / base.hull, accSame: boat.tune.acc === base.acc };
  yard.addWear('sail', 60); tw.advance(0.1);
  o.sailWorn = { w: yard.wear(), accRatio: boat.tune.acc / base.acc, hullRatio: boat.tune.hull / base.hull, turnSame: boat.tune.turn === base.turn };
  o.cap = [yard.addWear('hull', 500), yard.addWear('hull', -5), yard.addWear('keel', 3)];
  yard.buyTier(1); o.cutterFresh = yard.wear().hull + yard.wear().sail; tw.advance(0.1); o.cutterTune = boat.tune.hull; yard.buyTier(0); tw.advance(0.1);
  o.sloopStillWorn = yard.wear(0).hull; o.sloopTune = boat.tune.hull / base.hull;
  // repair at the shipyard
  o.rateSloop = [M.repairRate(0, 'hull'), M.repairRate(1, 'hull'), M.repairRate(3, 'hull')];
  const w = yard.wear(), m0 = state.g.money, expect = M.repairCost(0, 'hull', w.hull) + M.repairCost(0, 'sail', w.sail);
  o.rep = yard.repair(0, 'all'); o.paid = m0 - state.g.money; o.expect = expect; tw.advance(0.1);
  o.afterRep = { w: yard.wear(), hull: boat.tune.hull === base.hull, acc: boat.tune.acc === base.acc };
  o.repNothing = yard.repair(0, 'all');
  yard.addWear('hull', 20); state.g.money = 3; o.repPoor = yard.repair(0, 'hull');
  state.g.money = 1e6;
  const bp = boat.position.clone(); boat.position.set(bp.x + 500, 0, bp.z - 500); o.repAway = yard.repair(0, 'hull'); o.kitAway = yard.buyKit(); boat.position.copy(bp);
  // kits
  o.noKit = yard.useKit(); const m1 = state.g.money; o.kit = yard.buyKit(); o.kitPaid = m1 - state.g.money; o.kits1 = yard.wear().kits;
  yard.addWear('sail', 50); yard.addWear('hull', 40);   // hull 60, sail 50
  o.use1 = yard.useKit(); o.afterUse1 = { hull: yard.wear().hull, sail: yard.wear().sail, kits: yard.wear().kits };
  yard.repair(0, 'all'); yard.buyKit(); o.useClean = yard.useKit(); o.kitsKept = yard.wear().kits;
  // save and load
  yard.buyKit(); yard.addWear('hull', 33); yard.addWear('sail', 12); state.save(); state.load(); tw.advance(0.1);
  o.loaded = { w: yard.wear() };
  // gentle: the worst case costs little
  yard.addWear('hull', 100); yard.addWear('sail', 100); tw.advance(0.1); o.worst = { hull: boat.tune.hull / base.hull, acc: boat.tune.acc / base.acc };
  // a friend's boat drawn: no wear on it
  yard.preview({ tier: 0, up: {}, look: {}, owned: [0] }); tw.advance(0.1); o.friend = boat.tune.hull / base.hull; yard.preview(null); tw.advance(0.1);
  o.back = boat.tune.hull / base.hull;
  return o;
});
ok('each boat has her own hold: the sloop keeps its fish when I buy a cutter', r.s0.kg === 70 && r.c0.kg === 0 && r.c0.sloopAboard === 2, [r.s0, r.c0]);
ok('the hold figure follows the boat sailed', r.c0.cap > r.s0.cap && r.c1 === 33, [r.s0.cap, r.c0.cap]);
ok('a preview of another boat does not touch my hold', r.previewKeepsHold);
ok('switching back brings each boat\'s fish', r.back0.kg === 70 && r.back0.n === 2 && r.back0.cutterAboard.join() === '3' && r.back1.kg === 33 && r.back1.ids.join() === '3' && r.back1.sloopAboard.join() === '1,2', [r.back0, r.back1]);
ok('a boat with fish in her hold cannot be sold', !r.sellFull2.ok && /kg of fish/.test(r.sellFull2.reason) && r.stillOwned, r.sellFull2.reason);
ok('save and load keep every boat\'s fish', r.afterLoad.tier === 0 && r.afterLoad.kg === 70 && r.afterLoad.cutter.join() === '3' && r.afterLoad.activeEmpty === 0, r.afterLoad);
ok('fish caught after a load get fresh ids', r.newId > 3, r.newId);
ok('old save: the one hold stays on the boat being sailed', r.old.tier === 1 && r.old.kg === 80 && r.old.sloop === 0, r.old);
ok('fresh boat: no wear, handling untouched', r.fresh.w.hull === 0 && r.fresh.w.sail === 0 && r.fresh.w.speedK === 1 && r.fresh.same, r.fresh);
ok('hull wear slows her a little: 40 points = 2.4%', r.hullWorn.w.hull === 40 && Math.abs(r.hullWorn.ratio - 0.976) < 1e-9 && r.hullWorn.accSame, r.hullWorn);
ok('sail wear slows her gathering way too', r.sailWorn.w.sail === 60 && Math.abs(r.sailWorn.accRatio - 0.94) < 1e-9 && Math.abs(r.sailWorn.hullRatio - (1 - 0.0006 * 40 - 0.0003 * 60)) < 1e-9 && r.sailWorn.turnSame, r.sailWorn);
ok('wear is clamped to 0..100 and a bad part is ignored', r.cap[0] === 100 && r.cap[1] === 100 && r.cap[2] === -1, r.cap);
ok('wear belongs to one boat', r.cutterFresh === 0 && r.sloopStillWorn === 100 && r.sloopTune < 1, [r.cutterFresh, r.sloopStillWorn]);
ok('repairs are priced to the boat', r.rateSloop[0] < r.rateSloop[1] && r.rateSloop[1] < r.rateSloop[2], r.rateSloop);
ok('the shipwright repairs for the listed price and handling returns exactly', r.rep.ok && r.paid === r.expect && r.expect > 0 && r.afterRep.w.hull === 0 && r.afterRep.w.sail === 0 && r.afterRep.hull && r.afterRep.acc, [r.rep.text, r.paid, r.expect]);
ok('nothing to repair is said plainly', !r.repNothing.ok && /as good as new/.test(r.repNothing.reason), r.repNothing.reason);
ok('too poor to repair: the cause is named', !r.repPoor.ok && /Not enough money/.test(r.repPoor.reason), r.repPoor.reason);
ok('repairs and kits are sold only at the shipyard', !r.repAway.ok && !r.kitAway.ok && /Bring the boat/.test(r.repAway.reason), r.repAway.reason);
ok('a repair kit: refused with none, then bought and counted', !r.noKit.ok && r.kit.ok && r.kitPaid === M0() && r.kits1 === 1, [r.noKit.reason, r.kitPaid]);
function M0() { return 60; }
ok('a kit takes 30 points off the worse part and is used up', r.use1.ok && r.afterUse1.hull === 30 && r.afterUse1.sail === 50 && r.afterUse1.kits === 0, r.afterUse1);
ok('a kit is kept when there is nothing to repair', !r.useClean.ok && r.kitsKept === 1 && /as good as new/.test(r.useClean.reason), r.useClean.reason);
ok('wear and kits survive save and load', r.loaded.w.hull === 33 && r.loaded.w.sail === 12 && r.loaded.w.kits === 2, r.loaded);
ok('the worst case is gentle (under 7% speed, 11% acceleration)', r.worst.hull > 0.9 && r.worst.hull < 0.92 && r.worst.acc > 0.89 && r.worst.acc < 0.91, r.worst);
ok('a friend\'s boat shows no wear of mine', r.friend === 1 && Math.abs(r.back - r.worst.hull) < 1e-9, [r.friend, r.back]);

const u = await h.ev(async () => {
  const tw = __tw, { yard, state, boat, world } = tw, o = {};
  state.newGame(); tw.advance(0.1); state.g.money = 1e6; boat.position.set(world.dock.x + 4, 0, world.dock.zend - 2);
  yard.buyTier(1); yard.addWear('hull', 30); yard.buyTier(0); yard.addWear('sail', 20); state.g.hold.push({ id: 5, speciesId: 's', name: 'S', length: 1, weight: 12, method: 'rod', caughtDay: 1, caughtTime: 0 });
  yard.open(); tw.advance(0.1);
  const q = (s) => [...document.querySelectorAll(s)], click = (s) => { const b = document.querySelector(s); if (b) b.click(); return !!b; };
  o.repairs = !!q('.twy-card b').find((b) => b.textContent === 'Repairs'); o.bars = q('.twy-wear .w').map((e) => e.getAttribute('aria-label'));
  o.hold = q('.twy-slotline').map((e) => e.textContent).filter((t) => /^Hold/.test(t));
  click('[data-key="kitbuy"]'); o.kitNote = document.querySelector('.twy-note')?.textContent; click('[data-key="kituse"]'); o.useNote = document.querySelector('.twy-note')?.textContent;
  click('[data-key="rp1"]'); o.repNote = document.querySelector('.twy-note')?.textContent; o.cutterClean = yard.wear(1).hull;
  yard.close(); return o;
});
ok('the Boats tab has a Repairs card, wear bars and each hold', u.repairs && u.bars.length === 4 && u.hold.length === 2 && /12 of/.test(u.hold[0]), u);
ok('buy a kit, use it, repair a boat from the panel', /repair kit/.test(u.kitNote) && /Repair kit used/.test(u.useNote) && /repaired the cutter/.test(u.repNote) && u.cutterClean === 0, [u.kitNote, u.useNote, u.repNote]);
const errs = h.errors.filter((e) => !/favicon|404/.test(String(e)));
ok('no console errors', errs.length === 0, errs.slice(0, 3).join(' | '));
await h.close();
for (const l of rows) console.log(l);
process.exit(rows.some((l) => l.startsWith('FAIL')) ? 1 : 0);
