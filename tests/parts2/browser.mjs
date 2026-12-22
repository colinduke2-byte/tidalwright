// Browser test of parts2.js in the real game:
//   node --import ./tests/zone/on-index.mjs tests/parts2/browser.mjs
// At the home dock, on the cutter and on the pearl lugger: buy each new part up to its best (the rare level is refused),
// see each one drawn on the boat (ship.js tags p2<key>) and the shipyard's Upgrades tab list it, and see it work:
//   chair   boat.fightTire, and fishing.js multiplies a new fight's tire time by it
//   hauler  a pot 18 m off is hauled (E) with the bronze hauler, and not without it
//   storm   the boat's tune: the gale starts later, a breaking sea knocks less
//   chart   the glass line in the boat HUD, while at the helm
//   bait    boat.biteQuiet lying still, not under way
//   casks   modes.caskExtra (Survival cask)
// Then a rare part: granted to storage once, fitted from storage in the Fitting tab, drawn and stronger than the best.
// The dinghy and skiff take none of them. Prints PASS / FAIL rows and console errors; exits 1 on any FAIL or error.
import { open } from '../zone/harness.mjs';
const h = await open('index.html', 'play=1&hour=11');
let fails = 0;
const ok = (c, msg, v = '') => { console.log(`${c ? 'PASS' : 'FAIL'} ${msg}${v !== '' ? ' : ' + (typeof v === 'string' ? v : JSON.stringify(v)) : ''}`); if (!c) fails++; };
const until = async (fn, ms = 20000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await h.ev(fn)) return true; await h.page.waitForTimeout(100); } return false; };
if (!await until(() => !!(window.__tw && window.__tw.parts2 && window.__tw.yard), 180000)) { console.log('FAIL the game did not load parts2.js'); process.exit(1); }

const R = await h.ev(async () => {
  const T = window.__tw, Yd = T.yard, B = T.boat, P = T.player, W = T.world, out = { boats: {} };
  const SY = await import('/shipyard.js'), P2 = await import('/parts2.js');
  T.freeze = true; T.noRender = true; localStorage.clear(); T.state.newGame(); T.weather.force('calm', { instant: true });
  T.state.g.money = 1e6; T.advance(0.2);
  const atDock = (fn) => { const p = B.position.clone(); B.position.set(W.dock.x + 4, 0, W.dock.zend - 2); const r = fn(); B.position.copy(p); return r; };
  const tagsOn = () => { const s = new Set(), root = B.debug.model.root; for (const c of root.children) for (const [n] of c.userData.parts || []) if (n.startsWith('p2')) s.add(n); return [...s].sort(); };
  for (const id of ['cutter', 'lugger']) {
    const t = SY.tierOf(id), o = out.boats[id] = { buy: {}, refused: {}, tags: {} };
    o.tier = atDock(() => Yd.buyTier(t)).ok && Yd.record.tier === t;
    for (const k of P2.P2_KEYS) {
      if (!SY.partFits(t, k)) continue;
      const m0 = T.state.g.money, rs = [];
      for (let i = 0; i < 3; i++) { rs.push(atDock(() => Yd.buyUp(k))); T.advance(0.05); o.tags[k + (i + 1)] = tagsOn().includes('p2' + k); }
      o.buy[k] = { ok: rs.every((r) => r.ok), lv: Yd.record.up[k], paid: m0 - T.state.g.money, why: rs.filter((r) => !r.ok).map((r) => r.reason) };
      if (P2.PARTS2[k].levels.length > 3) { const r = atDock(() => Yd.buyUp(k)); o.refused[k] = { ok: r.ok, reason: r.reason, lv: Yd.record.up[k] }; }
    }
    o.all = tagsOn(); o.fight = [B.fightTire(20), B.fightTire(2)];
    // the Upgrades tab lists them
    B.position.set(W.dock.x + 4, 0, W.dock.zend - 2); P.setMode('helm'); T.advance(0.1);
    if (Yd.open()) { const b = document.querySelector('[data-act="tab"][data-tab="upgrades"]'); if (b) b.click(); T.advance(0.05);
      const txt = document.body.innerText; o.listed = P2.P2_KEYS.filter((k) => SY.partFits(t, k)).every((k) => txt.includes(P2.PARTS2[k].name)); Yd.close(); }
  }

  // ── the effects, on the lugger (now the boat she sails), every part at its best ──
  const E = out.fx = {};
  E.chair = B.fightTire ? [B.fightTire(20), B.fightTire(2)] : null;   // (the lugger has no chair: 1)
  const fsrc = await (await fetch('/fishing.js')).text(); E.fishHook = /F\.tire \*= B\.fightTire\(fish\.wt\)/.test(fsrc);
  E.storm = { gale: B.tune.gale, knock: B.tune.knock };
  B.speed = 0; B.anchored = false; P.setMode('helm'); T.advance(0.1);
  E.bait = [B.biteQuiet(B.position.x, B.position.z)];
  B.speed = 3; E.bait.push(B.biteQuiet(B.position.x, B.position.z)); B.speed = 0;
  E.casks = T.modes.caskExtra ? T.modes.caskExtra() : null;
  // the glass in the boat HUD
  B.position.set(300, 0, -900); P.setMode('helm'); for (let i = 0; i < 20; i++) T.advance(0.2);
  const chip = document.querySelector('.twy-glass'); E.glass = chip ? { text: chip.textContent, shown: getComputedStyle(chip).display !== 'none' } : null;
  E.reading = T.parts2.reading();

  // ── the pot hauler: a pot 18 m off, E on deck ──
  const A = T.activities, M = await import('/activities.js'); let spot = null;
  for (let i = 0; i < 600 && !spot; i++) { const x = W.reef.x + (i % 30) * 6 - 90, z = W.reef.z + Math.floor(i / 30) * 6 - 60; if (W.groundAt(x, z) < -4 && W.groundAt(x - 18, z) < -4 && M.potSpot(W.groundAt, x, z).ok) spot = { x, z }; }
  E.spot = !!spot;
  if (spot) {
    T.state.g.money += 500; A.buyPot(); const sp = A.setPot(spot.x, spot.z); E.set = sp.ok ? 'ok' : sp.reason;
    T.state.g.day += 1; T.state.g.time = 9 / 24 * 1200;
    B.position.set(spot.x - 18, 0, spot.z); B.heading = 0; B.speed = 0; T.advance(0.5);
    P.setMode('crew'); T.advance(0.5); T.crew.standAt(-1.0, 1.0); T.advance(0.3);
    P.prompt = ''; P.onNear(); E.promptFar = P.prompt; E.reach = B.potReach();
    // without the hauler (taken off to storage) the same pot is out of reach
    const r0 = atDock(() => Yd.movePart('hauler', Yd.record.tier, 'store')); T.advance(0.1);
    P.prompt = ''; P.onNear(); E.promptBare = P.prompt; E.reachBare = B.potReach();
    const r1 = atDock(() => Yd.movePart('hauler', 'store', Yd.record.tier, 3)); T.advance(0.1);
    E.moved = [r0.ok, r1.ok, Yd.record.up.hauler];
    P.prompt = ''; P.onNear(); E.promptBack = P.prompt;
    const n = A.status().pots.length; P.onInteract(0); A.keys.add('KeyE'); const lie = T.boat.position.clone(); for (let i = 0; i < 200 && A.status().pots.length === n; i++) { T.boat.position.x = lie.x; T.boat.position.z = lie.z; T.boat.speed = 0; T.advance(0.1); } A.keys.delete('KeyE'); E.hauled = n - A.status().pots.length;
    P.setMode('helm'); T.advance(0.2);
  }

  // ── a rare part: the weather station, from the wreck to storage to the boat ──
  const Q = out.rare = {};
  const g1 = T.parts2.grant('chart', 'A test find.'), g2 = T.parts2.grant('chart', 'Again.');
  Q.granted = [g1, g2, Yd.record.store.filter((p) => p.k === 'chart' && p.lv === 4).length];
  const mv = atDock(() => Yd.movePart('chart', 'store', Yd.record.tier, 4)); T.advance(0.1);
  Q.fit = { ok: mv.ok, text: mv.text || mv.reason, lv: Yd.record.up.chart, stored3: Yd.record.store.some((p) => p.k === 'chart' && p.lv === 3) };
  Q.tag = tagsOn().includes('p2chart'); Q.reading = T.parts2.reading();
  Q.money = T.state.g.money;

  // ── the small boats take none ──
  out.small = ['dinghy', 'skiff'].map((id) => P2.P2_KEYS.filter((k) => SY.partFits(SY.tierOf(id), k)));
  return out;
});

for (const id of ['cutter', 'lugger']) {
  const o = R.boats[id];
  ok(o.tier, `bought the ${id}`);
  for (const [k, b] of Object.entries(o.buy)) {
    ok(b.ok && b.lv === 3, `${id}: ${k} bought to its best`, b);
    ok(o.tags[k + 1] && o.tags[k + 2] && o.tags[k + 3], `${id}: ${k} is drawn at each level`);
  }
  for (const [k, r] of Object.entries(o.refused)) ok(!r.ok && r.lv === 3 && /not for sale/.test(r.reason), `${id}: the rare ${k} is not for sale`, r.reason);
  ok(o.listed, `${id}: the Upgrades tab lists every new part that fits her`);
}
ok(Object.keys(R.boats.cutter.buy).length === 6, 'the cutter takes all six', Object.keys(R.boats.cutter.buy));
ok(Object.keys(R.boats.lugger.buy).length === 5 && !R.boats.lugger.buy.chair, 'the lugger takes five (no fighting chair in her open cockpit)', Object.keys(R.boats.lugger.buy));
const F = R.fx;
ok(R.boats.cutter.fight[0] === 0.6 && R.boats.cutter.fight[1] === 1, 'teak fighting chair on the cutter: a 20 kg fish tires in 60% of the time, a 2 kg fish as before', R.boats.cutter.fight);
ok(F.chair && F.chair[0] === 1 && F.fishHook, 'no chair on the lugger: fish tire as before; fishing.js multiplies the tire time by boat.fightTire', F.chair);
ok(F.storm.knock < 1 && F.storm.gale >= 4.5, 'storm locker: the gale starts 4.5 m/s later and seas knock less', F.storm);
ok(Math.abs(F.bait[0] / F.bait[1] - 0.72) < 1e-6, 'teak bait tank: bites come 28% sooner lying still, not under way', F.bait);
ok(F.casks >= 60, 'casks and stores: 60 litres more in the Survival cask', F.casks);
ok(F.glass && F.glass.shown && /^The glass is (steady|falling|rising)/.test(F.glass.text), 'the glass reads in the boat HUD at the helm', F.glass);
ok(F.spot && F.set === 'ok', 'a pot is set on the reef', F.set);
ok(F.reach === 20 && F.promptFar === 'E haul the pot', 'with the bronze hauler a pot 18 m off can be hauled', F.promptFar);
ok(F.reachBare === 7 && F.promptBare !== 'E haul the pot', 'without it the same pot is out of reach', F.promptBare);
ok(F.moved[0] && F.moved[1] && F.moved[2] === 3 && F.promptBack === 'E haul the pot' && F.hauled === 1, 'refitted from storage, E hauls it from 18 m', F);
const Q = R.rare;
ok(Q.granted[0] === true && Q.granted[1] === false && Q.granted[2] === 1, 'the weather station goes to storage once', Q.granted);
ok(Q.fit.ok && Q.fit.lv === 4 && Q.fit.stored3 && Q.tag, 'fitted from storage it replaces the best one (which goes to storage) and is drawn', Q.fit);
ok(/^The glass is/.test(Q.reading), 'it reads a day ahead', Q.reading);
ok(R.small.every((l) => l.length === 0), 'the dinghy and the skiff take none of the new parts', R.small);
const errs = h.errors.filter((e) => !/favicon|404/.test(e));
ok(errs.length === 0, 'no console errors', errs.slice(0, 5));
await h.browser.close();
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
