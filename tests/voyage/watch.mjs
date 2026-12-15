// Standing a watch (Phase 11 task 3.1), node only, about a minute:
//   node --import ./tests/zone/on-index.mjs tests/voyage/watch.mjs
// The real boat (ocean.js, shipyard.js tune) under voyage.js with a wind vane steering as shipyard.js does (travel.js vaneRudder), the
// real state.js save, and stand-ins for the weather, encounters, damage and co-op: the rules for starting, the passage itself (no
// physics step, the boat 30 times faster at the table's speed while the game clock runs at its normal speed, the route log), a save and load in the middle of a watch,
// every interrupt, the hand-back to the physics in a steady state, and that a boat never put on watch sails bit for bit as without it.
import { rig } from './make-polars.mjs';
import { createGameState, DAY_SECONDS } from '../../state.js';
import { createVoyage } from '../../voyage.js';
import { PASSAGE, polar, cruise, INTERRUPTS } from '../../voyage-rules.js';
import { vaneRudder } from '../../travel.js';
import * as WC from '../../worldchart-rules.js';
import P from '../../voyage-polars.json' with { type: 'json' };
import { AUTO_SHIFT, ORIGIN, maybeShift, shift } from '../../origin.js';

const { SHARED } = await import('../../shared.js');
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); }, removeItem: (k) => { store.delete(k); }, key: (i) => [...store.keys()][i] ?? null, get length() { return store.size; } };
const wrapPi = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));

// ---- the scene: a sloop on the open sea, an island 9 km off, a shoal patch that can be put ahead of her ----
const S = createGameState(); S.g.day = 4; S.g.time = 9 / 24 * DAY_SECONDS;
const R = await rig(0, 7, 100), boat = R.boat, ocean = R.ocean;
const env = { islands: [{ x: 0, z: 9000, r: 400 }], shoal: null, low: false, peers: [], water: 0 };
const world = { groundAt: (x, z) => { for (const I of env.islands) if (Math.hypot(x - I.x, z - I.z) < I.r) return 4; if (env.shoal && Math.hypot(x - env.shoal.x, z - env.shoal.z) < 300) return -1.5; return -60; } };
const yard = { pilot: { on: false, twa: 0, compass: false, hdg: 0 }, shown: { tier: 0, up: { vane: 1 } } }; yard.record = yard.shown;
const weather = { sigma: 0, rogueActive: false, spouts: { nearest: null }, at() { return { sigma: weather.sigma }; } };
const encounters = { active: [], sea: [], seaActive: () => encounters.sea }, damage = { lastHit: null, view: () => ({ water: env.water }) }, net = { mode: 'solo', peers: () => env.peers };
const said = [], player = { mode: 'helm', say: (t) => said.push(t) };
const travel = { pace: 1, debug: { vane: { h0: 0 } } };
const chart = { beginLeg: (m) => WC.beginLeg(WC.ensureChart(S.g), { day0: S.g.day, ...m }), recordPoint: () => WC.addPoint(WC.ensureChart(S.g), boat.position.x, boat.position.z), endLeg: (m) => WC.endLeg(WC.ensureChart(S.g), { day1: S.g.day, ...m }) };
// the vane, as shipyard.js steers with yard.pilot (travel.js fills pilot.steer with vaneRudder)
const base = boat.update;
boat.update = (dt, t, inp) => base(dt, t, yard.pilot.on && inp && !inp.rudder ? { ...inp, rudder: vaneRudder(boat, yard.pilot) } : inp);
const V = createVoyage({ state: S, boat, ocean, player, yard, world, weather, net, damage, encounters, chart, travel, tierId: () => 'sloop', draught: () => 1.2, islands: () => env.islands, storesLow: () => env.low });
let t = 0;
const inp = { rudder: 0, trim: 0, crewed: true };
function frame(dt = 1 / 60) { if (AUTO_SHIFT.on) maybeShift(boat.position.x, boat.position.z, true);   // index.html's step, before anything moves
  t += dt; SHARED.time.value = t; S.advanceTime(dt); ocean.update(t, boat.position); boat.update(dt, t, inp); V.update(dt, t); }
const run = (secs, dt = 1 / 60) => { for (let i = 0; i < Math.round(secs / dt); i++) frame(dt); };
const gameSec = () => S.g.day * DAY_SECONDS + S.g.time;

// ---- before the vane: no watch ----
run(25);
ok('no watch without the vane or the course keeper', !V.canStart().ok && /wind vane/.test(V.canStart().text), V.canStart().text);
yard.pilot.on = true; yard.pilot.twa = boat.twa;
run(15);
ok('with the vane on the open sea a watch can start', V.canStart().ok, V.canStart().text);
const refuse = (name, set, reset, re) => { set(); const c = V.canStart(); reset(); ok(`no watch ${name}`, !c.ok && re.test(c.text), c.text); };
refuse('within 3 km of land', () => env.islands.push({ x: boat.position.x + 2000, z: boat.position.z, r: 300 }), () => env.islands.pop(), /km off/);
refuse('with shallow water ahead', () => { env.shoal = { x: boat.position.x + Math.sin(boat.heading) * 2000, z: boat.position.z + Math.cos(boat.heading) * 2000 }; }, () => { env.shoal = null; }, /Shallow water/);
refuse('in a storm', () => { weather.sigma = 0.6; }, () => { weather.sigma = 0; }, /storm/);
refuse('in a gale', () => { R.wind.speed = 14; }, () => { R.wind.speed = 7; }, /Too much wind/);
refuse('for a co-op guest', () => { net.mode = 'guest'; }, () => { net.mode = 'solo'; }, /host/);
refuse('with a waterspout near', () => { weather.spouts.nearest = { dist: 1200 }; }, () => { weather.spouts.nearest = null; }, /waterspout/);
refuse('with the bilge filling', () => { env.water = 55; }, () => { env.water = 0; }, /Pump the bilge/);
refuse('ashore or in the water', () => { player.mode = 'swim'; }, () => { player.mode = 'helm'; }, /aboard/);

// ---- the watch ----
const st = boat.debug.st, frozen = () => JSON.stringify([st.heave, st.pitch, st.roll, st.boom, st.sheet, st.press, st.twa, st.aws]);
const x0 = boat.position.x, z0 = boat.position.z, g0 = gameSec(), v0 = boat.speed;
const r = V.start();
ok('a watch starts', r.ok && V.on && /30 times faster/.test(r.text), r.text);
ok('the watch is saved in g.voyage, which it made', S.g.voyage && S.g.voyage.watch && S.g.voyage.watch.on && S.g.voyage.watch.made);
ok('travel.js counts the route in game seconds', travel.pace === PASSAGE.factor);
ok('a watch in the home sea, with no voyage under way, carries no stores (task 3.3)', S.g.voyage.stores === null && !V.stores.active && V.stores.level() === 0);
const f0 = frozen();
run(10);
const moved = Math.hypot(boat.position.x - x0, boat.position.z - z0), pl = V.polarNow();
ok('the physics is not stepped while on watch', frozen() === f0);
ok('the game clock runs at its normal speed on watch (lead decision, task 3.3; it ran 30 times faster)', Math.abs((gameSec() - g0) - 10) < 0.5, `${(gameSec() - g0).toFixed(2)} game s in 10 s`);
const expect = PASSAGE.factor * 10 * Math.hypot(pl.speed, pl.lee);
ok('she moves at the table speed times 30 (after easing from her own speed)', Math.abs(moved / expect - 1) < 0.04, `${moved.toFixed(0)} m, table ${expect.toFixed(0)} m (speed ${pl.speed.toFixed(3)} m/s, she had ${v0.toFixed(3)})`);
ok('her heading is the vane\'s angle to the wind', Math.abs(wrapPi(boat.twa - yard.pilot.twa)) < 1e-9 || Math.abs(wrapPi(ocean.windAt(t).dir + Math.PI - boat.heading - yard.pilot.twa)) < 1e-9);
ok('her speed reads as her real speed, not 30 times it', Math.abs(boat.speed - pl.speed) < 0.05, boat.speed.toFixed(3));
const leg = WC.openLeg(WC.ensureChart(S.g));
ok('the route log records the watch every 500 m', leg && leg.pts.length / 2 >= Math.floor(moved / 500) && leg.km > 0, leg ? `${leg.pts.length / 2} points, ${leg.km} km` : 'no leg');
ok('the world chart planner gets the polar (cruiseSpeed)', Math.abs(V.cruiseSpeed() - cruise(P, 'sloop', ocean.windAt(t).speed, { drive: 1, reef: 0, hull: boat.tune.hull, lee: boat.tune.lee })) < 1e-9 && V.cruiseSpeed() > 2, `${V.cruiseSpeed().toFixed(3)} m/s; 100 km in ${WC.eta(100000, V.cruiseSpeed()).passageMin.toFixed(1)} real min`);
{ const a = V.polarNow().speed; boat.driveMult = 1.22; const b = V.polarNow().speed; env.water = 60; const c = V.polarNow().speed; boat.driveMult = 1; env.water = 0;
  ok('better sails make her faster on watch, a full bilge slower', b > a * 1.05 && c < b, `${a.toFixed(3)} -> ${b.toFixed(3)} -> ${c.toFixed(3)} m/s`); }

// ---- save and load in the middle of a watch ----
S.save({ now: true });
const T2 = createGameState(); T2.load();
ok('a save mid-watch holds the watch', T2.g.voyage && T2.g.voyage.watch && T2.g.voyage.watch.on && Math.abs(T2.g.voyage.watch.hdg - V.watch.hdg) < 1e-12 && T2.g.voyage.watch.made);
const keepX = boat.position.x, keepZ = boat.position.z; yard.pilot.on = false;   // a fresh page: the vane is off until the watch puts it back
S.load();
ok('loading it resumes the watch with the vane set', V.on && yard.pilot.on && S.g.voyage.watch.on, V.lastWhy || '');
run(2);
ok('and she sails on under it', V.on && Math.hypot(boat.position.x - keepX, boat.position.z - keepZ) > 100);
const legs = WC.ensureChart(S.g).log.filter((L) => L.open).length;
ok('a resumed watch does not open a second leg', legs === 1, String(legs));
V.stop('key', null);
ok('ending it gives g.voyage back as it was (null)', S.g.voyage === null && travel.pace === 1 && !WC.openLeg(WC.ensureChart(S.g)));
const oldSave = createGameState(); oldSave.g.voyage = { from: 'home', to: 'test', seed: 1, day0: 2, stores: { food: 3, water: 3 }, legKm: 12, watch: { on: true, twa: 'x' } };
ok('a bad saved watch is dropped, the voyage kept', (() => { const keep = S.g; S.g = oldSave.g; V.resume(); const out = S.g.voyage && S.g.voyage.watch === null && S.g.voyage.legKm === 12 && !V.on; S.g = keep; return out; })());

// ---- every interrupt ----
const seen = new Set();
function interrupt(name, why, set, reset, frames = 30) {
  if (!V.on) { const s = V.start(); if (!s.ok) { ok(`${name}: the watch could start`, false, s.text); return; } }
  set(); let n = 0; while (V.on && n < frames) { frame(); n++; }
  const out = !V.on && V.lastWhy === why; reset();
  if (out) seen.add(why);
  ok(`interrupt: ${name}`, out && S.g.voyage === null, `${V.lastWhy}: "${said[said.length - 1]}" after ${n} frames`);
  run(3);   // back to a steady sail
}
interrupt('a key', 'key', () => V.key('KeyE'), () => {});
interrupt('steering', 'key', () => { inp.rudder = 1; }, () => { inp.rudder = 0; }, 2);
{ V.start(); const k = V.key('KeyM'); ok('the map key does not end a watch', !k && V.on); }
interrupt('land within 3 km', 'land', () => env.islands.push({ x: boat.position.x + Math.sin(boat.heading) * 2900, z: boat.position.z + Math.cos(boat.heading) * 2900, r: 50 }), () => env.islands.pop());
interrupt('shallow water ahead', 'shoal', () => { env.shoal = { x: boat.position.x + Math.sin(boat.heading) * 2500, z: boat.position.z + Math.cos(boat.heading) * 2500 }; }, () => { env.shoal = null; });
interrupt('a rogue sea', 'hazard', () => { weather.rogueActive = true; }, () => { weather.rogueActive = false; });
interrupt('a waterspout', 'hazard', () => { weather.spouts.nearest = { dist: 2500 }; }, () => { weather.spouts.nearest = null; });
interrupt('an encounter', 'hazard', () => { encounters.active.push('whale'); }, () => { encounters.active.length = 0; });
interrupt('an open-sea encounter (encounters.seaActive)', 'hazard', () => { encounters.sea.push('derelict'); }, () => { encounters.sea.length = 0; });
interrupt('the weather changing', 'weather', () => { weather.sigma = 0.3; }, () => { weather.sigma = 0; });
interrupt('a storm', 'weather', () => { weather.sigma = 0.7; }, () => { weather.sigma = 0; });
interrupt('a gale rising', 'weather', () => { R.wind.speed = 15; }, () => { R.wind.speed = 7; });
interrupt('damage', 'damage', () => { damage.lastHit = { cause: 'storm' }; }, () => {});
interrupt('the bilge filling', 'damage', () => { env.water = 45; }, () => { env.water = 0; });
interrupt('low stores', 'stores', () => { env.low = true; }, () => { env.low = false; });
interrupt('a co-op guest arriving', 'guest', () => { env.peers = [{ peer: 'a' }]; }, () => { env.peers = []; });
interrupt('leaving the boat', 'left', () => { player.mode = 'swim'; }, () => { player.mode = 'helm'; });
interrupt('the vane let go', 'vane', () => { yard.pilot.on = false; }, () => { yard.pilot.on = true; yard.pilot.twa = boat.twa; });
interrupt('the wind dying', 'wind', () => { R.wind.speed = 0.4; }, () => { R.wind.speed = 7; }, 400);
run(30);
ok('every kind of interrupt was seen', INTERRUPTS.every((w) => seen.has(w)), INTERRUPTS.filter((w) => !seen.has(w)).join(' '));
ok('every interrupt says why in a sentence', said.every((s) => /^[A-Z].*\.$/.test(s)), said.filter((s) => !/^[A-Z].*\.$/.test(s)).join(' | '));

// ---- the hand-back: the physics resumes from a steady state ----
V.start(); run(20);
const W = V.watch, hdg = W.hdg, vEnd = boat.speed, px = boat.position.x, pz = boat.position.z, heel0 = boat.heel;
V.stop('key');
ok('on ending she keeps her heading and her passage speed', boat.heading === hdg && boat.speed === vEnd && st.yawRate === 0);
frame();
const step1 = Math.hypot(boat.position.x - px, boat.position.z - pz);
ok('the first physics step moves her at her own speed, with no jump', Math.abs(boat.speed - vEnd) < 0.05 && step1 < vEnd / 60 * 1.3 + 0.01, `speed ${vEnd.toFixed(3)} -> ${boat.speed.toFixed(3)} m/s, ${step1.toFixed(3)} m`);
let heelMax = 0, bad = false, hMin = Infinity, hMax = -Infinity;
for (let i = 0; i < 30 * 60; i++) { frame(); heelMax = Math.max(heelMax, Math.abs(boat.heel)); hMin = Math.min(hMin, wrapPi(boat.heading - hdg)); hMax = Math.max(hMax, wrapPi(boat.heading - hdg)); if (!Number.isFinite(boat.speed + boat.position.x + boat.heel)) bad = true; }
let mean = 0; for (let i = 0; i < 10 * 60; i++) { frame(); mean += boat.speed / 600; }
const pp = polar(P, 'sloop', boat.twa, ocean.windAt(t).speed).speed;
ok('then she sails on steadily under the vane: heading held, heel normal, the table speed', !bad && hMax - hMin < 0.08 && heelMax < 0.5 && Math.abs(mean / pp - 1) < 0.03,
  `heading within ${((hMax - hMin) * 180 / Math.PI).toFixed(2)} deg, heel up to ${(heelMax * 180 / Math.PI).toFixed(1)} deg (was ${(heel0 * 180 / Math.PI).toFixed(1)}), mean ${mean.toFixed(3)} m/s vs table ${pp.toFixed(3)}`);

// ---- the moving origin (AUTO_SHIFT on, as away from home): the watch sails on through a shift ----
{
  const keep = env.islands; env.islands = [];   // (the stand-in land is in fixed local metres: off for this part)
  boat.position.x = 5600; run(5);
  V.start(); AUTO_SHIFT.on = true;
  const gx = () => boat.position.x + ORIGIN.x, gz = () => boat.position.z + ORIGIN.z;
  let shifts = 0, worst = 0, px = gx(), pz = gz(), seq = ORIGIN.seq;
  for (let i = 0; i < 20 * 60 && V.on; i++) {
    frame();
    if (ORIGIN.seq !== seq) { shifts++; seq = ORIGIN.seq; }
    worst = Math.max(worst, Math.hypot(gx() - px, gz() - pz)); px = gx(); pz = gz();
  }
  const on = V.on, km = V.watch ? V.watch.km : 0;
  ok('a watch survives an origin shift and sails on with no jump', shifts >= 1 && on && worst < 12 && Math.abs(V.debug.run.p.x - boat.position.x) < 1e-9,
    `${shifts} shift(s), origin x ${ORIGIN.x}, largest step ${worst.toFixed(2)} m, ${km.toFixed(2)} km, ${on ? 'still on watch' : 'ended: ' + V.lastWhy}`);
  V.stop('key', null); AUTO_SHIFT.on = false; shift(-ORIGIN.x, -ORIGIN.z); env.islands = keep;
}

// ---- off watch, voyage.js changes nothing: two boats, one wrapped, sail the same script bit for bit ----
{
  const A = await rig(0, 7, 80), B = await rig(0, 7, 80), SA = createGameState();
  createVoyage({ state: SA, boat: B.boat, ocean: B.ocean, player: { mode: 'helm' }, yard: null, world, tierId: () => 'sloop', islands: () => [] });
  let same = true, tt = 0;
  for (let i = 0; i < 40 * 30; i++) {
    tt += 1 / 30; const u = { rudder: i > 300 && i < 420 ? 1 : 0, trim: i > 600 && i < 700 ? -1 : 0, crewed: true };
    SHARED.time.value = tt; A.ocean.update(tt, A.boat.position); A.boat.update(1 / 30, tt, { ...u });
    SHARED.time.value = tt; B.ocean.update(tt, B.boat.position); B.boat.update(1 / 30, tt, { ...u });
    if (A.boat.position.x !== B.boat.position.x || A.boat.position.z !== B.boat.position.z || A.boat.heading !== B.boat.heading || A.boat.speed !== B.boat.speed || A.boat.heel !== B.boat.heel) same = false;
  }
  ok('a boat never put on watch sails bit for bit as one without voyage.js', same);
}
// ---- and with the stores kept every step (task 3.3): no voyage under way, nothing in the boat or the save moves ----
{
  const A = await rig(0, 7, 80), B = await rig(0, 7, 80), SA = createGameState(), g0 = JSON.stringify(SA.g), sw = SA.stat('swimSpeed');
  const VB = createVoyage({ state: SA, boat: B.boat, ocean: B.ocean, player: { mode: 'helm' }, yard: null, world, tierId: () => 'sloop', islands: () => [] });
  let same = true, tt = 0;
  for (let i = 0; i < 40 * 30; i++) {
    tt += 1 / 30; const u = { rudder: i > 300 && i < 420 ? 1 : 0, trim: i > 600 && i < 700 ? -1 : 0, crewed: true };
    SHARED.time.value = tt; A.ocean.update(tt, A.boat.position); A.boat.update(1 / 30, tt, { ...u });
    SHARED.time.value = tt; B.ocean.update(tt, B.boat.position); B.boat.update(1 / 30, tt, { ...u }); VB.update(1 / 30, tt);
    if (A.boat.position.x !== B.boat.position.x || A.boat.position.z !== B.boat.position.z || A.boat.heading !== B.boat.heading || A.boat.speed !== B.boat.speed || A.boat.heel !== B.boat.heel) same = false;
  }
  ok('with voyage.update (and its stores) every step and no voyage, she sails bit for bit and the save is untouched', same && JSON.stringify(SA.g) === g0 && SA.stat('swimSpeed') === sw && SA.g.voyage === null);
}
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exitCode = fails ? 1 : 0;
