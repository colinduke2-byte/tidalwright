// Browser test of the Phase 7 gear (agent gear) in the real game:
//   node --import ./tests/zone/on-index.mjs tests/gear/browser.mjs
// Rare parts: each wreck site lies on the sea bed at its depth; diving to one, E raises its part into the shipyard's storage
//   (once); fitted from storage it is drawn and changes what it says; an island's burgee and a released fish on contest day bring
//   theirs; the Fitting tab lists them all; the sheathing slows hull wear and dearer hull repairs.
// Second-hand boats: Piran's listing at Gullhaven is bought from the Boats tab (only there), comes with her wear and fault, the
//   fault's wear stays through repairs and kits until Piran fixes it.
// Hands per mast: a hand at the ketch's main sheet trims it toward its best; the travel panel offers the mast stations.
// Deep gear: both pieces are in the Dive gear tab; the stone sinks a diver faster and saves air going down; the shot line saves air
//   near it while she lies at anchor.
// Prints PASS / FAIL rows and console errors; exits 1 on any FAIL or error.
import { open } from '../zone/harness.mjs';
const h = await open('index.html', 'play=1&hour=11');
let fails = 0;
const ok = (c, msg, v = '') => { console.log(`${c ? 'PASS' : 'FAIL'} ${msg}${v !== '' ? ' : ' + (typeof v === 'string' ? v : JSON.stringify(v)) : ''}`); if (!c) fails++; };
const until = async (fn, ms = 20000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await h.ev(fn)) return true; await h.page.waitForTimeout(100); } return false; };
if (!await until(() => !!(window.__tw && window.__tw.rare && window.__tw.used && window.__tw.deepGear), 180000)) { console.log('FAIL the game did not load the gear modules'); process.exit(1); }

const R = await h.ev(async () => {
  const T = window.__tw, Yd = T.yard, B = T.boat, P = T.player, W = T.world, S = T.state, out = {};
  const SY = await import('/shipyard.js'), RP = await import('/rareparts.js'), UB = await import('/usedboats.js');
  T.freeze = true; T.noRender = true; localStorage.clear(); S.newGame(); T.weather.force('calm', { instant: true });
  S.g.money = 1e6; T.advance(0.2);
  const atDock = (fn) => { const p = B.position.clone(); B.position.set(W.dock.x + 4, 0, W.dock.zend - 2); const r = fn(); B.position.copy(p); return r; };
  const tagsOn = () => { const s = new Set(), root = B.debug.model.root; for (const c of root.children) for (const [n] of c.userData.parts || []) s.add(n); return s; };
  const store = (rid) => { const Rr = RP.RARE_BY_ID[rid]; return Yd.record.store.filter((p) => p.k === Rr.key && p.lv === Rr.lv).length; };

  // ── the wreck sites ──
  const X = out.sites = [];
  for (const s of T.rare.sites) {
    const g = W.groundAt(s.S.x, s.S.z);
    X.push({ id: s.S.id, depth: +(-g).toFixed(1), want: s.S.depth, tris: s.mesh.geometry.attributes.position.count / 3, partAbove: +(s.py - W.groundAt(s.px, s.pz)).toFixed(2) });
  }
  // dive to the White Wake and raise the sheathing
  const ww = T.rare.sites.find((s) => s.S.id === 'whitewake');
  P.breath = 1; P.setMode('dive', { x: ww.px + 0.8, z: ww.pz, y: ww.py + 0.6, facing: 0 }); P.velocity.set(0, 0, 0); T.advance(0.3);
  out.shown = ww.mesh.visible && ww.glint.visible;
  P.prompt = ''; P.onNear(); out.prompt = P.prompt;
  const s0 = store('sheathing'); P.onInteract(0); T.advance(0.2);
  out.raised = [s0, store('sheathing'), !!T.rare.record.got.sheathing, ww.glint.visible];
  out.again = T.rare.grant('sheathing', 'Again.');
  P.setMode('helm'); T.advance(0.2);

  // fit it on the schooner and see it drawn, named and working
  const sch = SY.tierOf('schooner');
  atDock(() => Yd.buyTier(sch)); T.advance(0.1);
  const mv = atDock(() => Yd.movePart('copper', 'store', sch, RP.RARE_BY_ID.sheathing.lv)); T.advance(0.2);
  out.fit = { ok: mv.ok, text: mv.text || mv.reason, lv: Yd.record.up.copper, drawn: [...tagsOn()].join(',') };
  out.spec = Yd.spec().up.copper;
  Yd.record.fleet[sch].wear.hull = 0; const w1 = Yd.addWear('hull', 10); out.wear = w1;
  out.repairK = SY.yardHooks.repairK(sch, 'hull');
  // the panel: the Upgrades card and the Fitting tab's rare parts
  B.position.set(W.dock.x + 4, 0, W.dock.zend - 2); P.setMode('helm'); T.advance(0.1);
  if (Yd.open()) {
    document.querySelector('[data-act="tab"][data-tab="upgrades"]').click(); T.advance(0.05); out.upTab = /rare find/.test(document.body.innerText);
    document.querySelector('[data-act="tab"][data-tab="fitting"]').click(); T.advance(0.05);
    const txt = document.body.innerText; out.fitTab = { card: /Rare parts/.test(txt), all: RP.RARE.every((r) => txt.includes(r.name)), found: /Found on day/.test(txt), where: /White Thread/.test(txt) };
    Yd.close();
  }

  // ── reputation: an island's burgee ──
  const own = Yd.own, b0 = own.burgees; own.burgees = () => ['whalebone', 'cays'];
  T.rare.checkBurgees(); T.rare.checkBurgees(); own.burgees = b0;
  out.burgee = [store('keelshoe')];
  // the keel shoe refuses the schooner and goes on the cutter
  const ct = SY.tierOf('cutter'); atDock(() => Yd.buyTier(ct)); T.advance(0.1);
  out.keelSch = Yd.movePart ? atDock(() => Yd.movePart('keel', 'store', sch, RP.RARE_BY_ID.keelshoe.lv)) : null;
  const leeBefore = B.tune.lee; const mk = atDock(() => Yd.movePart('keel', 'store', ct, RP.RARE_BY_ID.keelshoe.lv)); T.advance(0.2);
  out.keelCt = { ok: mk.ok, lee0: leeBefore, lee1: B.tune.lee, turn: B.tune.turn };

  // ── the contest: a fish of 8 kg or more released in the contest water ──
  T.events.force('contest'); T.advance(0.2);
  const cev = T.events.contest().event;
  out.contestLive = !!cev;
  if (cev) {
    P.setMode('walk', { x: cev.x, z: cev.z, y: 30 }); S.emit('released', { speciesId: 'x', name: 'Test fish', weight: 9.2, length: 0.9 }, null);
    out.rel = T.rare.record.rel[String(S.g.day | 0)];
    P.setMode('helm');
  }
  T.events.force(null);

  // ── second-hand boats ──
  const U = T.used;
  let day = 0; for (let d = 2; d < 400 && !day; d++) { S.g.day = d; const o = U.offer(); if (o && o.u.id === 'bracken') day = d; }
  S.g.day = day || 2; out.offerDay = day;
  const o = U.offer(), sk = SY.tierOf('skiff');
  out.offer = o && o.u.id;
  // at the home dock the card shows but will not sell
  B.position.set(W.dock.x + 4, 0, W.dock.zend - 2); T.advance(0.1);
  if (Yd.open()) { document.querySelector('[data-act="pick"][data-i="used"]')?.click(); out.homeCard = /For sale at Gullhaven/.test(document.body.innerText) && !document.querySelector('[data-act="used-buy"]'); Yd.close(); }
  // at Gullhaven: buy her
  B.position.set(-1500, 0, -2700); T.advance(0.1);
  const m0 = S.g.money;
  if (Yd.open({ x: B.position.x, z: B.position.z, r: 120, name: 'Gullhaven' })) {
    document.querySelector('[data-act="pick"][data-i="used"]')?.click(); const btn = document.querySelector('[data-act="used-buy"]'); out.buyBtn = !!btn; if (btn) btn.click(); T.advance(0.05);
    const again = document.querySelector('[data-act="used-buy"]'); out.confirmAsked = !!again && again.classList.contains('sh-confirm') && !Yd.record.owned.includes(sk); if (again) again.click(); T.advance(0.05);   // Phase 14: a boat of thousands asks twice
    out.buyNote = (document.querySelector('.twy-note') || {}).textContent || '';
    out.bought = { owned: Yd.record.owned.includes(sk), name: Yd.record.fleet[sk] && Yd.record.fleet[sk].name, wear: Yd.record.fleet[sk] && { ...Yd.record.fleet[sk].wear }, paid: m0 - S.g.money, price: UB.priceOf(UB.USED_BY_ID.bracken, SY.TIERS[sk].price) };
    // ordinary repair cannot clear the fault's wear
    const rp = Yd.repair(sk, 'hull'); out.repair = { ok: rp.ok, hull: Yd.record.fleet[sk].wear.hull, why: rp.reason || rp.text };
    Yd.close(); T.advance(0.05);
    Yd.open({ x: B.position.x, z: B.position.z, r: 120, name: 'Gullhaven' });
    document.querySelector(`[data-act="pick"][data-i="${sk}"]`)?.click(); const fx = document.querySelector('[data-act="used-fix"]'); out.fixBtn = !!fx; if (fx) fx.click(); T.advance(0.05);
    out.fixed = { hull: Yd.record.fleet[sk].wear.hull, fault: T.used.record.fault[sk] || null, note: (document.querySelector('.twy-note') || {}).textContent || '' };
    Yd.close();
  }
  out.offerAfter = U.offer() && U.offer().u.id;

  // ── hands per mast: the ketch ──
  B.position.set(W.dock.x + 4, 0, W.dock.zend - 2); T.advance(0.05); Yd.open(); Yd.close();   // (the panel works where it was last opened: back to the home dock)
  const kt = SY.tierOf('ketch'); out.ketch = atDock(() => Yd.buyTier(kt)); T.advance(0.2);
  const Rs = T.roster; Rs.add({ id: 'hand-test', name: 'Tess', source: 'hired', status: 'crew' });
  const plan = B.plan, gi = plan.groups.findIndex((g) => g.id === 'm1');
  B.position.set(0, 0, -900); B.heading = 1.2; P.setMode('helm'); T.weather.force('breezy', { instant: true }); T.advance(2);
  const g = plan.groups[gi];
  const run = (sec) => { g.off = 0.6; plan.auto = false; for (let i = 0; i < sec * 20; i++) { plan.auto = false; T.advance(0.05); } return Math.abs(g.ideal - B.sheet - g.off); };
  const errNone = run(3);
  out.assign = Rs.assign('hand-test', 'm1');
  const errHand = run(3);
  out.mast = { errNone: +errNone.toFixed(3), errHand: +errHand.toFixed(3), active: T.mastHands.active() };
  // the travel panel offers the ketch's mast stations
  T.travel.open('hands'); T.advance(0.05);
  out.travelBtns = [...document.querySelectorAll('[data-act="job"]')].map((b) => b.textContent);
  T.travel.close();
  Rs.unassign('hand-test');

  // ── deep gear ──
  const mk2 = T.market; S.g.money = 1e6;
  if (mk2.open) { mk2.unlockAll?.(); mk2.open(); document.querySelector('.twm-groups [data-group="diving"]')?.click(); const tb = document.querySelector('[data-act="tab"][data-tab="dive"]'); if (tb) tb.click(); const txt = document.body.innerText; out.diveTab = /Diving stone/.test(txt) && /Shot line/.test(txt); mk2.close(); }
  const dive = (lv) => { S.g.upgrades.stone = lv; P.breath = 1; const x = -1745, z = 806; P.setMode('dive', { x, z, y: -3, facing: 0 }); P.velocity.set(0, 0, 0); T.advance(0.1);
    const y0 = P.position.y; T.keys.add('KeyC'); for (let i = 0; i < 40; i++) T.advance(0.05); T.keys.delete('KeyC'); return { sank: +(y0 - P.position.y).toFixed(2), breath: +(1 - P.breath).toFixed(4) }; };
  out.stone = [dive(0), dive(1), dive(2)];
  S.g.upgrades.stone = 0; S.g.upgrades.shot = 1;
  P.setMode('helm'); B.position.set(-1745, 0, 806); B.speed = 0; T.advance(0.1);
  out.anchor = B.anchorState;
  B.toggleAnchor();
  for (let i = 0; i < 200 && B.anchorState !== 'set'; i++) T.advance(0.1);
  out.anchorSet = B.anchorState;
  const A = B.debug.anc;
  P.setMode('dive', { x: A.x + 2, z: A.z, y: -4 }); P.velocity.set(0, 0, 0); T.advance(0.1);
  out.shot = { near: T.deepGear.nearLine(), burnK: P.burnK(), line: T.deepGear.line.visible };
  P.setMode('dive', { x: A.x + 30, z: A.z, y: -4 }); T.advance(0.1); out.shotFar = P.burnK();
  P.setMode('helm');
  return out;
});

for (const s of R.sites) ok(Math.abs(s.depth - s.want) < 1.2 && s.tris < 3000 && s.partAbove > 0.1, `the ${s.id} lies at ${s.depth} m (wanted ${s.want}), ${s.tris} triangles`, s);
ok(R.shown, 'the White Wake and her part show when you are near');
ok(/^E raise the spare sheathing bundle from the White Wake/.test(R.prompt), 'diving at the White Wake: E raises the sheathing', R.prompt);
ok(R.raised[0] === 0 && R.raised[1] === 1 && R.raised[2] && !R.raised[3] && R.again === false, 'it goes to storage once and the site is empty after', R.raised);
ok(R.fit.ok && R.fit.lv === 4 && R.spec === 1, 'fitted from storage, drawn as copper sheathing', R.fit);
ok(Math.abs(R.wear - 8.8) < 1e-6 && Math.abs(R.repairK - 1.1) < 1e-9, 'hull wear builds 12% slower and repairs cost 10% more', { wear: R.wear, k: R.repairK });
ok(R.upTab && R.fitTab && R.fitTab.card && R.fitTab.all && R.fitTab.found && R.fitTab.where, 'the shipyard shows the rare find and lists every rare part', { up: R.upTab, ...R.fitTab });
ok(R.burgee[0] === 1, 'Whalebone gives its keel shoe once it knows you (once)', R.burgee);
ok(R.keelSch && !R.keelSch.ok && /not made for/.test(R.keelSch.reason), 'the keel shoe will not go on the schooner', R.keelSch && R.keelSch.reason);
ok(R.keelCt.ok && R.keelCt.lee1 < R.keelCt.lee0, 'the keel shoe on the cutter: less leeway', R.keelCt);
ok(R.contestLive && R.rel === 9.2, 'a 9.2 kg fish released in the contest water is noted for the prize', { live: R.contestLive, rel: R.rel });
ok(R.offerDay > 0 && R.offer === 'bracken', 'Demelza\'s skiff comes up for sale', { day: R.offerDay, offer: R.offer });
ok(R.homeCard, 'at the home dock the card says she is at Gullhaven, with no Buy button');
ok(R.buyBtn && R.confirmAsked && R.bought.owned && R.bought.name === 'Bracken' && R.bought.paid === R.bought.price && R.bought.wear.hull === 30, 'bought at Gullhaven: hers, named, at the listed price, with her wear', { ...R.bought, note: R.buyNote });
ok(R.repair.hull === 30 && /fault/.test(R.repair.why), 'an ordinary repair leaves the fault\'s wear', R.repair);
ok(R.fixBtn && R.fixed.hull === 0 && !R.fixed.fault, 'Piran fixes the oarlock and the wear goes', R.fixed);
ok(R.offerAfter !== 'bracken', 'she is not offered again', R.offerAfter);
ok(R.assign && R.assign.ok && R.mast.active && R.mast.errHand < R.mast.errNone && R.mast.errHand < 0.05, 'a hand at the ketch\'s mainsail trims it to its best', { ...R.mast, a: R.assign });
ok(R.travelBtns.includes('Mainsail') && R.travelBtns.includes('Headsails'), 'the hands panel offers the ketch\'s mast stations', R.travelBtns);
ok(R.diveTab, 'the Dive gear tab sells the diving stone and the shot line');
ok(R.stone[1].sank > R.stone[0].sank * 1.4 && R.stone[2].sank > R.stone[1].sank, 'the stone sinks a diver faster', R.stone);
ok(R.stone[1].breath < R.stone[0].breath, 'and uses less air on the way down', R.stone);
ok(R.anchorSet === 'set' && R.shot.near && Math.abs(R.shot.burnK - 0.8) < 1e-9 && R.shot.line && R.shotFar === 1, 'the shot line: a quarter more breath near it while she lies at anchor', { ...R.shot, far: R.shotFar, a: R.anchorSet });
const errs = h.errors.filter((e) => !/favicon|404/.test(e));
ok(errs.length === 0, 'no console errors', errs.slice(0, 5));
await h.browser.close();
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
