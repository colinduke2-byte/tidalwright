// The voyage's lifecycle in play (the Phase 11 fix before Phase 12), node only, a few seconds:
//   node --import ./tests/zone/on-index.mjs tests/voyage/lifecycle.mjs
// No g.voyage is set by hand here: the voyage comes from the real path. The real boat (ocean.js) under voyage.js with its real
// createStores, the real state.js (clock, sleep, save and load), worldchart-rules.js, and stand-in region packages switched through
// region.js as the region loader does when she crosses a ring.
// 1. Home play: a watch stood at home and ended leaves no voyage (as before).
// 2. A watch carries her over the ring: its own record becomes the voyage (from home, to and dest from the planner's waypoint), the
//    stores are provisioned, the route fronts are set from the waypoint's global place, and the voyage outlives the watch.
// 3. The stores run down over game days (the clock, sleep), the morale holds while they last.
// 4. A save and load keeps the voyage and its stores, and they go on running down after the load.
// 5. Landfall at the cay ends it (the stores stop). Sailing out again with no watch starts a second voyage from the cay, and a
//    return to the home sea, moored, ends it.
// 6. A co-op guest crossing makes no voyage (the host's is the fleet's). The wayfinder's star path lives in g.wayfind.voyage and
//    never touches g.voyage.
import { rig } from './make-polars.mjs';
import { createGameState, DAY_SECONDS } from '../../state.js';
import { createVoyage } from '../../voyage.js';
import { vaneRudder } from '../../travel.js';
import * as WC from '../../worldchart-rules.js';
import { setRegion, REGION } from '../../region.js';
import { beginPath, pathStep } from '../../wayfinder.js';

const { SHARED } = await import('../../shared.js');
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); }, removeItem: (k) => { store.delete(k); }, key: (i) => [...store.keys()][i] ?? null, get length() { return store.size; } };

const pkg = (id, name, islands) => ({ id, name, at: { x: 0, z: 0 }, atlas: { islands, zones: [] } });
const OPEN = pkg('open', 'The open sea', []), CAY = pkg('cay', 'Test Cay', [{ id: 'c1', x: 0, z: 0, r: 300 }]);
const HOME0 = REGION.pkg;
const S = createGameState(); S.g.day = 4; S.g.time = 9 / 24 * DAY_SECONDS;
const R = await rig(0, 7, 100), boat = R.boat, ocean = R.ocean;
const env = { islands: [], anchored: false };
Object.defineProperty(boat, 'anchored', { get: () => env.anchored, configurable: true });
const world = { groundAt: () => -60 };
const yard = { pilot: { on: false, twa: 0, compass: false, hdg: 0 }, shown: { tier: 0, up: { vane: 1 } } }; yard.record = yard.shown;
const wx = { set: [] }, weather = { rogueActive: false, spouts: { nearest: null }, at() { return { sigma: 0 }; }, setVoyage(v) { wx.set.push(v); } };
const encounters = { active: [], seaActive: () => [] }, damage = { lastHit: null, view: () => ({ water: 0 }) }, net = { mode: 'solo', peers: () => [] };
const said = [], player = { mode: 'helm', say: (t) => said.push(t) };
const travel = { pace: 1, debug: { vane: { h0: 0 } } };
const chart = { beginLeg: (m) => WC.beginLeg(WC.ensureChart(S.g), { day0: S.g.day, ...m }), recordPoint: () => WC.addPoint(WC.ensureChart(S.g), boat.position.x, boat.position.z), endLeg: (m) => WC.endLeg(WC.ensureChart(S.g), { day1: S.g.day, ...m }) };
const base = boat.update;
boat.update = (dt, t, inp) => base(dt, t, yard.pilot.on && inp && !inp.rudder ? { ...inp, rudder: vaneRudder(boat, yard.pilot) } : inp);
const V = createVoyage({ state: S, boat, ocean, player, yard, world, weather, net, damage, encounters, chart, travel, tierId: () => 'sloop', draught: () => 1.2, islands: () => env.islands });
let t = 0;
const inp = { rudder: 0, trim: 0, crewed: true };
function frame(dt = 1 / 30) { t += dt; SHARED.time.value = t; S.advanceTime(dt); ocean.update(t, boat.position); boat.update(dt, t, inp); V.update(dt, t); }
const run = (secs, dt = 1 / 30) => { for (let i = 0; i < Math.round(secs / dt); i++) frame(dt); };
/** Game time passing with her at sea (sailing is not what is tested here): the clock in steps of a minute, voyage.js each step. */
const days = (n) => { for (let i = 0; i < Math.round(n * DAY_SECONDS / 60); i++) { S.advanceTime(60); V.update(1 / 30, t); } };
const near = () => { env.islands = [{ x: boat.position.x + 900, z: boat.position.z, r: 300 }]; };
const far = () => { env.islands = []; };
const gsec = () => S.g.day * DAY_SECONDS + S.g.time;

// ---- 1. home play ----
run(3); yard.pilot.on = true; yard.pilot.twa = boat.twa; run(10);
let r = V.start(); run(10); V.stop('key', null); run(1);
ok('home play: a watch stood and ended at home leaves no voyage', r.ok && S.g.voyage === null && !V.stores.active, r.text);

// ---- 2. a watch carries her over the ring ----
S.g.waypoint = { x: 400, z: -200, region: 'cay', gx: 98704, gz: -41160 };   // as the planner sets it (worldchart.js setWaypoint)
r = V.start(); run(5);
const made = !!(S.g.voyage && S.g.voyage.watch && S.g.voyage.watch.made);
setRegion(OPEN); run(1);   // (the region loader's leave: the region is the open sea from this step)
const v1 = S.g.voyage;
ok('a watch at home makes only its own record until she crosses', r.ok && made);
ok('over the ring the watch\'s record becomes the voyage: from home, to the planner\'s region, its destination, out at sea',
  v1 && v1.watch && !v1.watch.made && v1.from === 'home' && v1.to === 'cay' && v1.dest && v1.dest.x === 98704 && v1.dest.z === -41160 && v1.sea === 1, JSON.stringify(v1 && { from: v1.from, to: v1.to, dest: v1.dest, sea: v1.sea }));
ok('the stores are provisioned as the rules say (full and stocked)', v1 && v1.stores && v1.stores.full && v1.stores.water > 0 && v1.stores.food > 0 && V.stores.active, JSON.stringify(v1 && v1.stores));
const wxl = wx.set[wx.set.length - 1];
ok('the voyage weather is routed to the waypoint\'s global place', wxl && wxl.to.x === 98704 && wxl.to.z === -41160, JSON.stringify(wxl));
ok('the leg of the route log belongs to the voyage', WC.openLeg(S.g.chart) && WC.openLeg(S.g.chart).vid === `${v1.seed >>> 0}/${v1.day0 | 0}/home`);
run(5); V.stop('key', null); run(1);
ok('the watch ends and the voyage goes on', S.g.voyage === v1 && v1.watch === null && v1.legKm > 0 && V.stores.active);
ok('the planner\'s "Stores aboard" has something to show', !!V.stores.view() && V.stores.view().water > 0);

// ---- 3. the stores run down over game days ----
const st0 = { ...v1.stores }, d0 = gsec();
days(0.5);
const st1 = { ...v1.stores }, crew = V.stores.crew(), gone = (gsec() - d0) / DAY_SECONDS;
ok('half a game day off watch: water and food go down by the days times the crew', Math.abs(st0.water - st1.water - gone * crew) < 0.02 && Math.abs(st0.food - st1.food - gone * crew) < 0.02, `${JSON.stringify(st0)} -> ${JSON.stringify(st1)} in ${gone.toFixed(3)} days, crew ${crew}`);
const h0 = gsec(); S.sleep(); V.update(1 / 30, t);
const st2 = { ...v1.stores }, slept = (gsec() - h0) / DAY_SECONDS;
ok('a night\'s sleep at sea: the stores pay for it, the voyage goes on', S.g.voyage === v1 && slept > 0 && Math.abs(st1.water - st2.water - Math.min(st1.water, slept * crew)) < 0.02, `${slept.toFixed(3)} days, ${JSON.stringify(st1)} -> ${JSON.stringify(st2)}`);
ok('the morale holds while the stores last', v1.morale === 100, String(v1.morale));

// ---- 4. a save and a load ----
r = V.start(); run(3);
S.save();
const seed = v1.seed, stSaved = { ...S.g.voyage.stores };
const T = createGameState(); T.load();
ok('the save holds the voyage, its stores and the watch', T.g.voyage && T.g.voyage.seed === seed && T.g.voyage.stores.full && T.g.voyage.watch && T.g.voyage.watch.on && T.g.voyage.sea === 1);
S.load();   // the same game loaded again: the 'load' handlers run (voyage.js resumes the watch, the stores take the voyage up again)
run(1);
const v2 = S.g.voyage;
ok('after the load the voyage is back with the same seed and stores, and the watch resumed', v2 && v2 !== v1 && v2.seed === seed && V.on && Math.abs(v2.stores.water - stSaved.water) < 0.05, `on ${V.on}, ${JSON.stringify(v2 && v2.stores)}`);
V.stop('key', null);
const st3 = { ...v2.stores }; days(0.25);
ok('the stores go on running down after the load', v2.stores.water < st3.water && v2.stores.food < st3.food && S.g.voyage === v2);

// ---- 5. landfall, a second voyage, home ----
setRegion(CAY); near(); run(1);
ok('in the cay\'s region, not anchored: still under way', S.g.voyage === v2);
env.anchored = true; run(1);
ok('anchored off the cay: landfall ends the voyage', S.g.voyage === null && said.some((s) => /^Landfall at Test Cay\./.test(s)));
const g1 = gsec(); days(0.1);
ok('after landfall the stores stop: no voyage, no stores line', S.g.voyage === null && !V.stores.active && V.stores.view() === null && gsec() > g1);
env.anchored = false; far(); S.g.waypoint = null;
setRegion(OPEN); run(1);
const v3 = S.g.voyage;
ok('sailing out of the cay\'s region with no watch starts a second voyage from the cay, provisioned', v3 && v3.from === 'cay' && v3.to === null && v3.sea === 1 && v3.stores && v3.stores.full && !v3.watch, JSON.stringify(v3));
days(0.2);
ok('its stores run down too', v3.stores.water < v3.stores.full.water);
setRegion(HOME0); near(); boat.moor = { on: true }; V.update(1, t);
ok('back in the home sea and moored: the voyage ends', S.g.voyage === null && said.filter((s) => /^Landfall at /.test(s)).length === 2);
boat.moor = null; far();

// ---- 6. a guest; the wayfinder's record ----
net.mode = 'guest'; setRegion(OPEN); run(1);
ok('a co-op guest crossing makes no voyage of its own (the host\'s is the fleet\'s)', S.g.voyage === null);
setRegion(HOME0); run(1); net.mode = 'solo';
setRegion(OPEN); run(1);
const v4 = S.g.voyage, W = (S.g.wayfind = { land: {} });
const began = !!beginPath(W, { id: 'pointers', name: 'The Pointers stone', from: 'home', to: 'cliffs' }, 1) && S.g.voyage === v4;
const lapsed = pathStep(W, { x: 0, z: 0, hour: 12, now: 99 });   // (lapsed: the star path is put back to null)
ok('the wayfinder\'s star path is its own record (g.wayfind.voyage): it starts and lapses without touching g.voyage', v4 && began && lapsed && lapsed.kind === 'lapsed' && S.g.voyage === v4 && W.voyage === null);
setRegion(HOME0);

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
