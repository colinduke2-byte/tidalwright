// Browser test (agent integrate): the Phase 6 modules working together in one game.
//   node --import ./tests/zone/on-index.mjs tests/integrate/browser.mjs
// Claim Driftwood Key and build on it, rescue Nell, she moves into the house, hire a hand (one roster, shared stations),
// tie up at the Key's own jetty, sleep aboard, pick the garden into the pantry, cook a dish, photograph a fish (paid
// through the register), a live fish goes to the aquarium and the spear cannot keep one, then save and load with all of it
// in place. Prints PASS / FAIL rows and the console errors; exits 1 on any FAIL or console error.
import { open } from '../zone/harness.mjs';
const h = await open('index.html', 'play=1&hour=11');
let fails = 0;
const ok = (c, msg, v = '') => { console.log(`${c ? 'PASS' : 'FAIL'} ${msg}${v !== '' ? ' : ' + (typeof v === 'string' ? v : JSON.stringify(v)) : ''}`); if (!c) fails++; };
const until = async (fn, ms = 20000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await h.ev(fn)) return true; await h.page.waitForTimeout(100); } return false; };
if (!await until(() => !!(window.__tw && window.__tw.people && window.__tw.integ), 180000)) { console.log('FAIL the game did not load people.js and the integration'); process.exit(1); }

// ── 1. claim the Key and build: house (two beds), workshop, the jetty to the outer landing, garden, aquarium ──
const A = await h.ev(() => {
  const T = window.__tw, H = T.home; T.freeze = true; T.noRender = true; localStorage.clear(); T.state.newGame();
  T.weather.force('calm', { instant: true }); T.state.g.money = 1e6; T.state.g.time = 11 / 24 * 1200; T.advance(0.2);
  const claim = H.claim();
  const order = ['house', 'workshop', 'house', 'workshop', 'docks', 'docks', 'docks', 'garden', 'aquarium'], built = [];
  for (const id of order) { const r = H.build(id, { free: true, instant: true }); built.push(id + (r.ok ? r.level : ':' + r.reason)); }
  T.advance(0.6);
  return { claim: claim.ok, built, lv: { house: H.level('house'), docks: H.level('docks'), garden: H.level('garden'), aquarium: H.level('aquarium') },
    docks: T.integ.docks, berths: T.docking.berths().map((b) => b.id).filter((id) => id.startsWith('key')), homes: T.people.homes() };
});
ok(A.claim && A.lv.house === 2 && A.lv.docks === 3 && A.lv.garden === 1 && A.lv.aquarium === 1, 'the Key is claimed and built on', A.built.join(' '));
ok(A.docks.includes('keyjetty') && A.docks.includes('keylanding') && A.berths.includes('keyjetty:l') && A.berths.includes('keyjetty:r'), 'the jetty and the outer landing are docking berths', A.berths);
ok(A.homes.house >= 1 && A.homes.used === 0, 'the house has a spare bed for a villager', A.homes);

// ── 2. rescue Nell and take her aboard ──
const B = await h.ev(() => {
  const T = window.__tw, P = T.people, R = P.rescues, Bt = T.boat, pl = T.player;
  R.force('nell'); const inc = R.incident;
  pl.setMode('helm'); Bt.position.set(inc.x + 9, 0, inc.z + 2); Bt.speed = 0; Bt.restoreRig({ reef: 0, anchor: 1 }); T.advance(1.5);
  const prompt = pl.prompt; T.pressed.add('KeyE'); T.advance(1 / 30); T.advance(0.2);
  const n = P.roster.get('nell'), look = P.act('station:nell:look');
  return { prompt, status: n && n.status, look: look.ok, at: P.roster.at('look')?.id };
});
ok(B.prompt === 'E take the crew aboard' && B.status === 'crew', 'Nell is taken aboard', B);
ok(B.look && B.at === 'nell', 'Nell stands at the lookout', B);

// ── 3. at the Key: hire a hand; the stations are one set for rescued crew and hired hands ──
const C = await h.ev(() => {
  const T = window.__tw, P = T.people, TR = T.travel, Bt = T.boat;
  Bt.restoreRig({ anchor: 0 }); Bt.position.set(T.world.dock.x + 6, 0, T.world.dock.zend + 4); Bt.speed = 0; Bt.restoreRig({ anchor: 1 }); T.advance(0.5);
  const money = T.state.g.money, hire = TR.hire('quiet');
  const R = T.roster, q = R.get('hand-quiet');
  const a1 = TR.roster.assign('hand-quiet', 'look', TR.crewCap());
  const take = { quiet: R.at('look')?.id, nell: R.get('nell').station || null };
  const a2 = P.act('station:nell:look');
  const back = { look: R.at('look')?.id, quiet: R.get('hand-quiet').station || null };
  const cap = TR.crewCap(), a3 = TR.roster.assign('hand-quiet', 'sails', cap);
  return { hire, paid: money - T.state.g.money, q: q && { source: q.source, status: q.status }, a1, take, a2: a2.ok, back, cap, a3, sails: R.at('sails')?.id || null, same: TR.roster.roster === P.roster };
});
ok(C.hire.ok && C.paid > 0 && C.q && C.q.source === 'hired' && C.q.status === 'crew', 'a hand is hired onto the one roster, source hired', C);
ok(C.same, 'travel and people read the same roster object');
ok(C.a1.ok && C.take.quiet === 'hand-quiet' && C.take.nell === null, 'the hand takes the lookout from Nell', C.take);
ok(C.a2 && C.back.look === 'nell' && C.back.quiet === null, 'Nell takes the lookout back from the People page', C.back);
ok(C.cap > 1 ? C.a3.ok && C.sails === 'hand-quiet' : !C.a3.ok && /room for 1 hand/.test(C.a3.text) && C.sails === null, 'the boat\'s room for hands counts rescued crew and hired hands together', { cap: C.cap, a3: C.a3 });

// ── 4. Nell moves to the Key and into the house ──
const D = await h.ev(() => {
  const T = window.__tw, P = T.people, mv = P.act('move:nell'), n = P.roster.get('nell');
  return { mv: mv.ok, status: n.status, home: n.home, job: n.job, homes: P.homes() };
});
ok(D.mv && D.status === 'villager' && D.home === 'house', 'Nell moves to Driftwood Key and into the house', D);
ok(D.homes.used === 1 && D.homes.inHouse === 1, 'a house bed is taken', D.homes);

// ── 5. photograph a fish: the naturalist's pay goes through the register ──
const P = await h.ev(() => {
  const T = window.__tw, W = T.wildlife; if (T.state.g.wild) T.state.g.wild.cam = 1;
  void T.cooking.pantry;   // (makes state.g.cook)
  const reg0 = { ...T.state.g.cook.reg };
  window.__twTeleport(T.world.reef.x, T.world.reef.z, 'dive', -4, 0, 0.1); T.advance(1);
  W.camera.open(); T.advance(0.4);
  const hits = T.life.fishNear(T.camera.position.x, T.camera.position.y, T.camera.position.z, 30, { families: ['bony'] }).filter((x) => x.y < -1);
  if (!hits.length) return { none: true };
  hits.sort((a, b) => b.length - a.length); const f = hits.find((x) => x.length > 0.15) || hits[0];
  const d = Math.max(1.2, f.length * 3.5), c = T.camera; c.position.set(f.x - d * 0.7, Math.min(-0.8, f.y + 0.3), f.z - d * 0.7); c.lookAt(f.x, f.y, f.z); c.updateMatrixWorld();
  const money = T.state.g.money, r = W.camera.shoot(); W.camera.close();
  const reg = T.state.g.cook.reg;
  return { sp: f.species.id, r: r && { key: r.key, stars: r.stars, paid: r.paid }, paid: T.state.g.money - money, res: reg.res - (reg0.res || 0), rn: reg.rn - (reg0.rn || 0) };
});
ok(!P.none && P.r && P.r.key === P.sp && P.paid > 0, 'a fish is photographed and the first picture is paid', P);
ok(P.res === P.paid && P.rn === 1, 'the pay is recorded in the catch register as research', P);

// ── 6. a live fish goes to the aquarium; the spear cannot keep one ──
const Q = await h.ev(() => {
  const T = window.__tw, L = T.log, A = T.wildlife.aquarium, n0 = A.fish.length, bag0 = T.state.g.bag.length;
  const where = L.addReleased({ speciesId: 'clownfish', name: 'Clownfish', length: 0.08, weight: 0.05, method: 'net', rule: 'aquarium', how: 'hand', photo: true });
  const n1 = A.fish.length;
  const sp = L.add({ speciesId: 'clownfish', name: 'Clownfish', length: 0.08, weight: 0.05, method: 'spear' });
  return { where, n0, n1, n2: A.fish.length, sp, bag: T.state.g.bag.length - bag0, cap: A.cap() };
});
ok(Q.where === 'aquarium' && Q.n1 === Q.n0 + 1, 'a clownfish let go from the net goes into the tank', Q);
ok(Q.sp === null && Q.bag === 0 && Q.n2 === Q.n1, 'a speared clownfish is neither bagged nor put in the tank', Q);

// ── 7. tie up at the Key's own jetty ──
const E = await h.ev(async () => {
  const T = window.__tw, Dk = T.docking, DK = await import('./docking.js'), out = {};
  const tier = T.yard && T.yard.shown ? T.yard.shown.tier | 0 : 0, Hl = DK.hullFor(tier), face = tier % 2 ? -1 : 1, st = T.boat.debug.st;
  T.boat.restoreRig({ reef: 0, anchor: 0 }); T.advance(0.1);
  for (const bid of ['keyjetty:r', 'keyjetty:l']) {
    const B = Dk.berths().find((b) => b.id === bid); if (!B) continue;
    const place = (a, gap, skew, speed) => {
      const th = Math.atan2(B.ax * face, B.az * face) + skew, d = Hl.bmax + gap, cx = B.ox + B.ax * a + B.nx * d, cz = B.oz + B.az * a + B.nz * d;
      T.boat.position.set(cx - Math.sin(th) * Hl.zm, 0, cz - Math.cos(th) * Hl.zm); T.boat.heading = th; T.boat.speed = speed; st.lee = 0; st.yawRate = 0;
    };
    let a = B.a1 - 1.5; place(a, 1.4, 0.1, 0.5); T.player.setMode('helm'); T.advance(0.2);
    for (let k = 0; k < 40 && !Dk.candidate; k++) { a -= 0.5; place(a, 1.4, 0.1, 0.5); T.advance(0.2); }
    if (!Dk.candidate) { out[bid] = 'no candidate'; continue; }
    out.prompt = T.player.prompt; T.pressed.add('KeyE'); T.advance(1 / 30);
    for (let i = 0; i < 150 && !Dk.moored; i++) T.advance(1 / 30);
    out.berth = Dk.info().berth; out.moored = Dk.moored; out.status = T.boat.status;
    if (Dk.moored) break;
  }
  return out;
});
ok(E.moored && /^keyjetty:/.test(E.berth || '') && E.status === 'Moored', 'the boat is made fast at the Driftwood Key jetty', E);

// ── 8. sleep aboard at the jetty ──
const F0 = await h.ev(() => { const T = window.__tw; T.state.g.time = 21 / 24 * 1200; return { day: T.state.g.day, rule: T.travel.sleepRule({}), docked: T.travel.docked() }; });
ok(F0.rule.ok && !!F0.docked, 'tied up at the home jetty, the bunk is allowed', F0);
await h.ev(() => window.__tw.travel.sleep({}));
await until(() => !window.__tw.travel.busy);
const F = await h.ev(() => { const T = window.__tw; T.advance(0.5); return { day: T.state.g.day, hour: +T.state.hour().toFixed(2), moored: T.docking.moored }; });
ok(F.day === F0.day + 1 && Math.abs(F.hour - 6) < 0.6 && F.moored, 'slept aboard until morning, still tied up', F);

// ── 9. the garden into the pantry (the gate) ──
const G = await h.ev(() => {
  const T = window.__tw, H = T.home; T.advance(1.2);
  const crops = { ...H.crops() }, before = { ...T.cooking.pantry };
  const gate = T.state.interactables.find((i) => i.id === 'integ-garden');
  const en = gate && gate.enabled(), n = gate ? gate.use() : 0;
  return { crops, en, n, gate: gate && [Math.round(gate.x), Math.round(gate.z)], before, after: { ...T.cooking.pantry } };
});
const pantryGain = Object.keys(G.after).reduce((s, k) => s + (G.after[k] - (G.before[k] || 0)), 0);
ok(G.en && G.n > 0 && pantryGain === G.n && G.gate[0] < 1e8, 'E at the garden gate picks the crops into the pantry', G);

// ── 10. cook a dish at the deck grill ──
await h.ev(() => {
  const T = window.__tw; T.state.g.time = 11 / 24 * 1200;
  T.state.addCatch({ speciesId: 'bluestripesnapper', name: 'Bluestripe snapper', length: 0.3, weight: 0.45, method: 'rod' }, { nearBoat: true });
  T.cooking.addIngredient('lime', 1); T.cooking.open('station', 'grill');
});
const took = await h.ev(() => new Promise((res) => {
  const b = document.querySelector('[data-act=cook][data-id=bluestripelime]'); if (!b || b.disabled) return res('no cook button');
  b.click(); const t0 = performance.now();
  const look = () => { const m = document.querySelector('.twc-mark'), x = m ? parseFloat(m.style.left) : NaN;
    if (!m) return res('gone after ' + Math.round(performance.now() - t0) + ' ms');
    if (x >= 66) { document.querySelector('[data-act=take]').click(); return res(x); }
    if (performance.now() - t0 > 30000) return res('timeout');
    setTimeout(look, 15); };
  look();
}));
const Ck = await h.ev(() => { const T = window.__tw; T.cooking.close(); return T.state.g.cook.dishes.map((d) => ({ r: d.r, q: d.q })); });
ok(Ck.some((d) => d.r === 'bluestripelime'), 'a dish is cooked at the grill', { took, dishes: Ck });

// ── 11. save and load: everything is still there ──
const S = await h.ev(() => {
  const T = window.__tw, snap = () => {
    const R = T.roster, n = R.get('nell'), q = R.get('hand-quiet'), c = T.state.g.cook;
    return { claimed: T.home.claimed, house: T.home.level('house'), docks: T.home.level('docks'),
      nell: n && [n.status, n.home, n.job], quiet: q && [q.source, q.status, q.station || null],
      docksAdded: T.integ.docks.slice().sort().join(), moored: T.docking.moored, berth: T.docking.info().berth || null,
      dish: c.dishes.some((d) => d.r === 'bluestripelime'), res: c.reg.res, ph: !!(T.state.g.wild && T.state.g.wild.ph && Object.keys(T.state.g.wild.ph).length),
      aq: T.wildlife.aquarium.fish.length, herbs: c.pantry.herbs || 0, day: T.state.g.day };
  };
  T.state.save(); const before = snap();
  T.state.newGame(); T.advance(0.3); const fresh = { claimed: T.home.claimed, nell: !!T.roster.get('nell'), moored: T.docking.moored, docks: T.integ.docks.length && T.integ.docks.join() };
  T.state.load(); T.advance(1); const after = snap();
  return { before, fresh, after };
});
ok(!S.fresh.claimed && !S.fresh.nell && !S.fresh.moored, 'a new game in between has none of it', S.fresh);
ok(JSON.stringify(S.after) === JSON.stringify(S.before), 'after loading, everything is as it was saved', { before: S.before, after: S.after });
ok(S.after.nell && S.after.nell[0] === 'villager' && S.after.nell[1] === 'house' && S.after.quiet[0] === 'hired' && S.after.moored && S.after.dish && S.after.ph && S.after.aq >= 1 && S.after.res > 0,
  'Nell in the house, the hand aboard, tied up at home, the dish, the photo, the tank and the register', S.after);

console.log(h.errors.length ? h.errors.slice(0, 20).join('\n') : 'no console errors');
await h.close();
process.exit(fails || h.errors.length ? 1 : 0);
