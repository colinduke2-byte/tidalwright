// Landfall and the route log's legs (Phase 11, wip/p11-seasave), node only, a few seconds:
//   node --import ./tests/zone/on-index.mjs tests/voyage/landfall.mjs
// The real boat (ocean.js) under voyage.js, the real state.js and worldchart-rules.js, stand-in region packages switched through
// region.js as the region loader does, and a stand-in anchor and mooring (ocean.js's anchor is tested on its own).
// 1. The rule (voyage-rules.js isLandfall): a voyage that has been on the open sea, in a content region, anchored, moored or
//    beached within LANDFALL.near of an island edge.
// 2. A voyage provisioned at home and anchored at home has made no landfall; on the open sea it is marked `sea`.
// 3. The watches of one voyage are one leg of the route log (a watch stood again carries on the last leg; hours and stores add).
// 4. Off the cay and not anchored: still under way, the stores still go down. Anchored: the voyage closes by itself; the watch ends,
//    the leg is closed and named for the landfall, the log is kept, the stores stop, the voyage's weather is cleared.
// 5. A second voyage makes landfall at home moored; a watch's own record (no voyage under way) never makes landfall.
import { rig } from './make-polars.mjs';
import { createGameState, DAY_SECONDS } from '../../state.js';
import { createVoyage } from '../../voyage.js';
import { isLandfall, LANDFALL } from '../../voyage-rules.js';
import { vaneRudder } from '../../travel.js';
import * as WC from '../../worldchart-rules.js';
import { setRegion, REGION } from '../../region.js';

const { SHARED } = await import('../../shared.js');
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); }, removeItem: (k) => { store.delete(k); }, key: (i) => [...store.keys()][i] ?? null, get length() { return store.size; } };

// ---- 1. the rule ----
{ const c = { sea: 1, region: 'cay', anchored: true, moored: false, depth: 12, draught: 1.2, speed: 0, land: 800 };
  ok('the rule: anchored near an island of a content region after the open sea is landfall', isLandfall(c));
  ok('the rule: not on the open sea itself', !isLandfall({ ...c, region: 'open' }));
  ok('the rule: not before the voyage has been out on the open sea', !isLandfall({ ...c, sea: 0 }));
  ok('the rule: not under way (not anchored, moored or beached)', !isLandfall({ ...c, anchored: false }));
  ok('the rule: moored counts', isLandfall({ ...c, anchored: false, moored: true }));
  ok('the rule: beached (stopped in water shallower than her draught) counts', isLandfall({ ...c, anchored: false, depth: 0.8 }) && !isLandfall({ ...c, anchored: false, depth: 0.8, speed: 2 }));
  ok(`the rule: not anchored ${LANDFALL.near} m or more off the islands`, !isLandfall({ ...c, land: LANDFALL.near + 1 })); }

// ---- the scene: a sloop, stand-in regions, a cay ----
const pkg = (id, name, islands) => ({ id, name, at: { x: 0, z: 0 }, atlas: { islands, zones: [] } });
const OPEN = pkg('open', 'The open sea', []), CAY = pkg('cay', 'Test Cay', [{ id: 'c1', x: 0, z: 0, r: 300 }]), HOMEISH = pkg('home2', 'Home waters', [{ id: 'k', x: 0, z: 0, r: 300 }]);
const HOME0 = REGION.pkg;
const S = createGameState(); S.g.day = 4; S.g.time = 9 / 24 * DAY_SECONDS;
const R = await rig(0, 7, 100), boat = R.boat, ocean = R.ocean;
const env = { islands: [], anchored: false };
Object.defineProperty(boat, 'anchored', { get: () => env.anchored, configurable: true });   // the stand-in anchor
const world = { groundAt: () => -60 };
const yard = { pilot: { on: false, twa: 0, compass: false, hdg: 0 }, shown: { tier: 0, up: { vane: 1 } } }; yard.record = yard.shown;
const wx = { set: [] }, weather = { sigma: 0, rogueActive: false, spouts: { nearest: null }, at() { return { sigma: 0 }; }, setVoyage(v) { wx.set.push(v); } };
const encounters = { active: [], seaActive: () => [] }, damage = { lastHit: null, view: () => ({ water: 0 }) }, net = { mode: 'solo', peers: () => [] };
const said = [], player = { mode: 'helm', say: (t) => said.push(t) };
const travel = { pace: 1, debug: { vane: { h0: 0 } } };
const chart = { beginLeg: (m) => WC.beginLeg(WC.ensureChart(S.g), { day0: S.g.day, ...m }), recordPoint: () => WC.addPoint(WC.ensureChart(S.g), boat.position.x, boat.position.z), endLeg: (m) => WC.endLeg(WC.ensureChart(S.g), { day1: S.g.day, ...m }) };
const base = boat.update;
boat.update = (dt, t, inp) => base(dt, t, yard.pilot.on && inp && !inp.rudder ? { ...inp, rudder: vaneRudder(boat, yard.pilot) } : inp);
const V = createVoyage({ state: S, boat, ocean, player, yard, world, weather, net, damage, encounters, chart, travel, tierId: () => 'sloop', draught: () => 1.2, islands: () => env.islands, storesLow: () => false });
const landed = []; S.on('landfall', (ev) => landed.push(ev));   // achievements.js 51 to 54, 60
let t = 0;
const inp = { rudder: 0, trim: 0, crewed: true };
function frame(dt = 1 / 30) { t += dt; SHARED.time.value = t; S.advanceTime(dt); ocean.update(t, boat.position); boat.update(dt, t, inp); V.update(dt, t); }
const run = (secs, dt = 1 / 30) => { for (let i = 0; i < Math.round(secs / dt); i++) frame(dt); };
const near = () => { env.islands = [{ x: boat.position.x + 900, z: boat.position.z, r: 300 }]; };   // an island edge 600 m off
const far = () => { env.islands = []; };

// ---- 2. a voyage provisioned at home ----
S.g.voyage = { from: 'home', to: 'cay', seed: 77, day0: 4, stores: { water: 5, food: 5 }, legKm: 0, dest: { x: 0, z: 90000 } };
near(); env.anchored = true; run(2);
ok('provisioned and anchored at home: no landfall (the voyage has not been out yet)', S.g.voyage && !S.g.voyage.sea && REGION.id === 'home');
env.anchored = false; far(); setRegion(OPEN); run(1);
ok('on the open sea the voyage is marked as out (g.voyage.sea)', S.g.voyage.sea === 1);
yard.pilot.on = true; yard.pilot.twa = boat.twa; run(10);

// ---- 3. one leg per voyage ----
const legsOf = (vid) => S.g.chart.log.filter((L) => L.vid === vid);
const vid = '77/4/home';
let r = V.start(); run(20); V.stop('key', null);
const L1 = legsOf(vid), hrs1 = L1[0] && L1[0].hrs, km1 = L1[0] && L1[0].km;
ok('a watch on a voyage starts a leg marked with the voyage', r.ok && L1.length === 1 && !L1[0].open && hrs1 > 0, JSON.stringify(L1.map((L) => ({ hrs: L.hrs, km: L.km }))));
run(3); r = V.start(); run(20); V.stop('key', null); run(3); V.start(); run(20); V.stop('key', null);
const L3 = legsOf(vid);
ok('two more watches of the same voyage (a tack, a squall) carry on the same leg: one leg in the log', L3.length === 1 && S.g.chart.log.length === 1 && L3[0].km > km1 && L3[0].hrs > hrs1, `${L3.length} legs, ${S.g.chart.log.length} in the log, ${km1} -> ${L3[0] && L3[0].km} km, ${hrs1} -> ${L3[0] && L3[0].hrs} h`);
{ const C = { log: [] }; WC.beginLeg(C, { from: 'a', to: 'b', vid: 'v' }); WC.endLeg(C, { hrs: 2, stores: { food: 1, water: 1.5 } }); WC.reopenLeg(C, C.log[0]); WC.endLeg(C, { hrs: 3, stores: { food: 0.5, water: 0.5 } });
  ok('a reopened leg adds the hours and the stores of each watch', C.log.length === 1 && C.log[0].hrs === 5 && C.log[0].stores.food === 1.5 && C.log[0].stores.water === 2);
  WC.beginLeg(C, { from: 'b', to: 'c' }); WC.endLeg(C, {});
  ok('only the last leg reopens, and only a closed one', !WC.reopenLeg(C, C.log[0]) && WC.reopenLeg(C, C.log[1]) && !WC.reopenLeg(C, C.log[1])); }
// ---- 4. the cay ----
setRegion(CAY); near(); V.start(); run(2);
ok('the watch ends by itself near land (as before)', !V.on);
const st0 = { ...S.g.voyage.stores }; run(30);
ok('off the cay and not anchored: still under way, the stores still go down', S.g.voyage && S.g.voyage.stores.water < st0.water, JSON.stringify(S.g.voyage && S.g.voyage.stores));
const nLog = S.g.chart.log.length; wx.set.length = 0;
V.start();   // (refused near land: no new leg)
env.anchored = true; run(1);
const last = S.g.chart.log[S.g.chart.log.length - 1];
ok('anchored off the cay: landfall closes the voyage by itself', S.g.voyage === null);
ok('the log is kept and its leg is closed and named for the landfall', S.g.chart.log.length === nLog && last && !last.open && last.to === 'Test Cay' && last.vid === vid, JSON.stringify(last && { to: last.to, open: last.open }));
ok('the player is told', said.some((s) => /^Landfall at Test Cay\./.test(s)), said.slice(-2).join(' | '));
ok('landfall tells the game once: from, to, her boat, the stores level and the leg\'s km (achievements.js)', landed.length === 1 && landed[0].from === 'home' && landed[0].to === 'cay' && landed[0].tier === 'sloop' && landed[0].stores === 0 && Number.isFinite(landed[0].km), JSON.stringify(landed));
const g1 = S.g.day * DAY_SECONDS + S.g.time; run(30);
ok('after landfall the stores stop: no voyage, nothing to show', S.g.voyage === null && !V.stores.active && V.stores.view() === null && S.g.day * DAY_SECONDS + S.g.time > g1);
ok('the voyage weather is cleared (no fronts left set)', wx.set.length === 0 || wx.set[wx.set.length - 1] === null, JSON.stringify(wx.set.slice(-1)));

// ---- 5. home again, moored; a watch's own record ----
env.anchored = false;
S.g.voyage = { from: 'cay', to: 'home', seed: 99, day0: S.g.day, stores: { water: 4, food: 4 }, legKm: 0, dest: { x: 0, z: 0 } };
run(2); ok('a new voyage at the cay is not closed by the cay (it has not been out yet)', S.g.voyage && !S.g.voyage.sea);
far(); setRegion(OPEN); run(1); setRegion(HOME0); near(); boat.moor = { on: true }; V.update(1, t);   // (the stand-in mooring: voyage.js reads only boat.moor.on, so the physics is not stepped here)
ok('moored at home after the open sea: landfall closes the voyage', S.g.voyage === null && said.some((s) => /^Landfall at /.test(s)));
boat.moor = null; far(); S.g.voyage = null;
setRegion(CAY); env.anchored = false; far(); r = V.start(); const made = !!(S.g.voyage && S.g.voyage.watch && S.g.voyage.watch.made), n0 = said.filter((s) => /^Landfall/.test(s)).length;
S.g.voyage.sea = 1; near(); env.anchored = true; V.update(1, t);   // (even marked as out: a watch's own record is no voyage)
ok('a watch\'s own record (no voyage under way) never makes landfall', r.ok && made && said.filter((s) => /^Landfall/.test(s)).length === n0, `${r.text} made ${made}`);

// ---- a save keeps the mark ----
{ env.anchored = false; far(); if (V.on) V.stop('key', null); setRegion(OPEN);
  S.g.voyage = { from: 'home', to: 'cay', seed: 5, day0: S.g.day, stores: { water: 3, food: 3 }, legKm: 0 }; run(1); S.save();
  const T = createGameState(); T.load();
  ok('a save keeps the voyage\'s open-sea mark', T.g.voyage && T.g.voyage.sea === 1); }
setRegion(HOME0);
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
