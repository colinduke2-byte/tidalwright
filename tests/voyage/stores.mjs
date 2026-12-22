// The voyage's stores, the sea anchor, the log line, the chronometer and the hold (Phase 11 task 3.3), node only, under a minute:
//   node --import ./tests/zone/on-index.mjs tests/voyage/stores.mjs
// stores-rules.js on its own (capacity, provisioning, consumption per crew-day, the cook topping up from the catch, morale, rations,
// dead reckoning and star fixes), then voyage.js createStores on the real state.js and modes.js (Normal and Survival, a save round
// trip, home play untouched with no voyage), a real boat on watch that the stores call up on deck, and travel.js sleeping at sea on
// a sea anchor. Prints PASS / FAIL rows and ALL PASS; exits 1 on any FAIL.
import { rig } from './make-polars.mjs';
import { createGameState, DAY_SECONDS } from '../../state.js';
import { createVoyage, createStores } from '../../voyage.js';
import * as SR from '../../stores-rules.js';
import { createModes, newGameMode, litresFor, SURVIVAL } from '../../modes.js';
import { islands as regionIslands } from '../../region.js';
import { setGuided } from '../../hour-flag.js';
import { ONE as ONE_SEA } from '../../places.js';
import { voyageStores as encStores, addStores as encAdd } from '../../encounters.js';
import { VOYAGE_PARTS, VP_KEYS, VP_KIND, P2_KEYS } from '../../parts2.js';

const { STORES, DR } = SR;
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info !== '' ? '  ' + (typeof info === 'string' ? info : JSON.stringify(info)) : '')); if (!cond) fails++; };
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); }, removeItem: (k) => { store.delete(k); }, key: (i) => [...store.keys()][i] ?? null, get length() { return store.size; } };

// ───────── the rules ─────────
{
  const c = SR.capacity({ boatId: 'sloop' });
  ok('capacity: the sloop\'s 20 litre cask is 5 crew-days of water, her lockers 6 of food', c.water === 5 && c.food === 6 && litresFor('sloop') === 20, c);
  const c2 = SR.capacity({ boatId: 'cutter', litres: litresFor('cutter') + 35 + 20 });   // modes.capacity: her cask, two casks (parts2.js) and a story cask
  ok('capacity: the cask is modes.js litresFor plus caskExtra (casks and rewards)', c2.water === (40 + 35 + 20) / 4, c2);
  const h = [0, 1, 2, 3].map((L) => SR.capacity({ boatId: 'ketch', holdLv: L }));
  ok('capacity: each level of the long-voyage hold carries more of both', h.every((x, i) => i === 0 || (x.water > h[i - 1].water && x.food > h[i - 1].food)) && near(h[3].food / h[0].food, 3.5), h.map((x) => `${x.water}/${x.food}`).join(' '));
  ok('capacity: an unknown boat counts as a sloop', SR.capacity({ boatId: 'raft' }).food === 6);

  const n = { water: 0, food: 0 }; SR.provision(n, c, { crew: 2 });
  ok('provision, Normal: the cask full and ship\'s biscuit for two days for the crew', n.water === 5 && n.food === 4 && n.full.water === 5);
  const s = { water: 1, food: 0 }; SR.provision(s, c, { crew: 2, survival: true, caskLitres: 12 });
  ok('provision, Survival: the water in the cask and no food but the catch (a trader\'s water kept)', s.water === 3 && s.food === 0, s);

  const st = { water: 5, food: 6 };
  SR.consume(st, 1, 3);
  ok('consumption: one game day with three aboard uses three crew-days of each', near(st.water, 2) && near(st.food, 3), st);
  SR.consume(st, 0.25, 2);
  ok('consumption: a quarter day with two aboard uses half a crew-day', near(st.water, 1.5) && near(st.food, 2.5), st);
  const ran = SR.consume(st, 1, 2);
  ok('consumption: never below nothing, and says what ran out', st.water === 0 && near(st.food, 0.5) && ran.water && !ran.food, { st, ran });
  ok('levels: enough, low (under a day for the crew), out', SR.storesLevel({ water: 4, food: 4 }, 2) === 0 && SR.storesLevel({ water: 1.5, food: 4 }, 2) === 1 && SR.storesLevel({ water: 0, food: 4 }, 1) === 2 && SR.storesLevel(null, 1) === 0);

  // the cook: fresh fish first, then salted, smoked and dried; only food fish; never past capacity
  const hold = [{ id: 1, speciesId: 'atlmackerel', weight: 1.6, pres: 'dry' }, { id: 2, speciesId: 'atlmackerel', weight: 2.4 }, { id: 3, speciesId: 'sulphurmolly', weight: 3 },
    { id: 4, loot: true, weight: 5 }, { id: 5, speciesId: 'atlmackerel', weight: 1.6, pres: 'salt' }];
  ok('food in a fish: 1.2 kg fresh, 0.8 kg salted, 0.6 kg dried a crew-day; nothing from loot or a fish that is not food',
    near(SR.foodDaysOf(hold[1]), 2) && near(SR.foodDaysOf(hold[4]), 2) && near(SR.foodDaysOf(hold[0]), 1.6 / 0.6) && SR.foodDaysOf(hold[2]) === 0 && SR.foodDaysOf(hold[3]) === 0);
  const f = { water: 3, food: 0.5 }, took = SR.stowCatch(f, hold, { crew: 2, cap: 10 });
  ok('the cook takes the fresh fish first, then the salted, until two days for the crew', JSON.stringify(took.ids) === '[2,5]' && near(f.food, 4.5), { took, f });
  const f2 = { water: 3, food: 1.5 }; ok('the cook leaves the hold alone while there is a day\'s food for the crew', SR.stowCatch(f2, hold, { crew: 1, cap: 10 }).ids.length === 0);
  const f3 = { water: 3, food: 0 }; SR.stowCatch(f3, hold, { crew: 4, cap: 3 });
  ok('the cook never stows past capacity', f3.food === 3, f3);

  ok('morale: falls while short, recovers when not, stays 0 to 100', SR.stepMorale(100, 0.5, true) === 60 && SR.stepMorale(60, 0.25, false) === 70 && SR.stepMorale(10, 1, true) === 0 && SR.stepMorale(90, 1, false) === 100);
  const r = { water: 2, food: 2.5 };
  ok('Survival ration: one crew-day of food for the meter\'s day of food, only when it is low', SR.rationFrom(r, 50) === 0 && SR.rationFrom(r, 30) === SURVIVAL.drainPerDay.food && near(r.food, 1.5) && SR.rationFrom({ food: 0.5 }, 10) === 0);

  ok('cleanStores: a damaged record is repaired, null stays null', JSON.stringify(SR.cleanStores({ water: -3, food: 'x', full: { water: 5 } })) === '{"water":0,"food":0,"full":{"water":5,"food":0}}' && SR.cleanStores(null) === null);
  ok('encounters.js reads and adds through the same API', encStores === SR.voyageStores && encAdd === SR.addStores);

  // dead reckoning
  const d0 = SR.cleanDr(null, 7), d3 = SR.cleanDr(null, 7);
  SR.drStep(d0, 10000, 0); SR.drStep(d3, 10000, 3);
  ok('the log: no line drifts 12% of the run, the patent log 1.5%', near(SR.drError(d0), 1200) && near(SR.drError(d3), 150) && d0.km === 10, [SR.drError(d0), SR.drError(d3)]);
  ok('the drift direction is seeded: the same voyage, the same error', SR.cleanDr(null, 7).th === d0.th && SR.cleanDr(null, 8).th !== d0.th);
  const a = SR.cleanDr(null, 3); a.ex = 4000; a.ez = -3000; SR.drFix(a, 0, 3);
  ok('a star sight without a chronometer fixes the latitude only', a.ex === 4000 && a.ez === -DR.latFix && a.fixes === 1);
  const b = SR.cleanDr(null, 3); b.ex = 4000; b.ez = -3000; SR.drFix(b, 2, 3);
  ok('with the marine chronometer the longitude as well', b.ex === DR.chrono[2] && b.ez === -DR.chrono[2] && SR.drError(b) < 1000, b);
  ok('each chronometer fixes closer than the one before', DR.chrono[1] > DR.chrono[2] && DR.chrono[2] > DR.chrono[3] && DR.rate.every((v, i) => i === 0 || v < DR.rate[i - 1]));
}

// ───────── the parts: on the shipyard ladder ─────────
{
  const Y = await import('../../shipyard.js');
  ok('four voyage parts, apart from parts2.js\'s six', VP_KEYS.join() === 'seaanchor,logline,chrono,hold' && P2_KEYS.length === 6);
  ok('registered after every older part (old co-op strings read the same)', Y.UP_KEYS.slice(-4).join() === VP_KEYS.join() && VP_KEYS.every((k) => Y.UPGRADES[k] === VOYAGE_PARTS[k] && Y.KIND_OF[k] === VP_KIND[k]));
  for (const k of VP_KEYS) {
    const L = VOYAGE_PARTS[k].levels, steps = L.slice(1).map((l, i) => l.price / L[i].price);
    ok(`${k}: basic, good and best, each about three times the one before`, L.length === 3 && L.every((l) => !l.rare) && steps.every((s) => s >= 2.7 && s <= 3.3), L.map((l) => l.price).join(' '));
    ok(`${k}: names in sentence case, texts are sentences`, L.every((l) => /^[A-Z][^A-Z]*$/.test(l.name) && /^[A-Z].*\.$/.test(l.text)) && /\.$/.test(VOYAGE_PARTS[k].does));
    const on = Y.TIERS.map((T, i) => (Y.partFits(i, k) ? T.id : null)).filter(Boolean);
    ok(`${k} fits ${on.join(', ')}, each with a ${VP_KIND[k]} slot, never the dinghy or the skiff`, on.length >= 10 && !on.includes('dinghy') && !on.includes('skiff') && on.every((id) => Y.slotCap(Y.tierOf(id), VP_KIND[k]) >= 1));
  }
  ok('the racing yacht carries no long-voyage hold', !Y.partFits(Y.tierOf('yacht'), 'hold') && Y.partFits(Y.tierOf('yacht'), 'seaanchor'));
  ok('the dearest voyage part costs no more than the schooner', Math.max(...VP_KEYS.flatMap((k) => VOYAGE_PARTS[k].levels.map((l) => l.price))) <= Y.TIERS[Y.tierOf('schooner')].price);
  const y = Y.emptyYard(); y.tier = Y.tierOf('barque'); y.name = 'Sixteen letters!'; y.up = Object.fromEntries(Y.UP_KEYS.filter((k) => Y.partFits(y.tier, k)).map((k) => [k, Y.UPGRADES[k].levels.length]));
  const w = Y.encodeYard(y, 3), back = Y.decodeYard(w);
  ok('the co-op string carries the voyage parts and still fits in 64 characters', w.length <= 64 && VP_KEYS.every((k) => back.up[k] === 3), `${w.length}: ${w}`);
  const t0 = (up) => { const b = { tune: {} }; Y.applyTune(b, 1, up); return JSON.stringify(b.tune); };
  ok('the voyage parts leave her sailing alone (applyTune)', t0({}) === t0({ seaanchor: 3, logline: 3, chrono: 3, hold: 3 }));
}

// ───────── createStores in the game: Normal ─────────
const said = [], player = { mode: 'helm', say: (t) => said.push(t) };
const fakeBoat = () => ({ position: { x: 100, z: 200 }, heading: 0.3, speed: 2.5, heel: 0.1 });
const rec = (up = {}) => { const r = { tier: 0, up }; return { record: r, shown: r, pilot: { on: false } }; };
const crewOf = (n) => ({ roster: { list: () => Array.from({ length: n }, (_, i) => ({ id: 'h' + i })) } });
const realVoyage = (o = {}) => ({ from: 'home', to: 'test', seed: 1234, day0: 1, stores: null, legKm: 0, ...o });
const S = createGameState(); S.g.day = 3; S.g.time = 300;
{
  const S = createGameState(); S.g.day = 3; S.g.time = 300;   // (its own state: one createStores wraps a state's stats once in the game)
  const boat = fakeBoat(), g0 = JSON.stringify(S.g), b0 = JSON.stringify(boat);
  const st = createStores({ state: S, boat, player, yard: rec(), travel: crewOf(1), tierId: () => 'sloop' });
  const swim0 = S.stat('swimSpeed'), breath0 = S.stat('breathSeconds');
  for (let i = 0; i < 50; i++) { S.advanceTime(60); st.update(); }
  ok('home play: with no voyage under way nothing changes (state.g, the boat, the stats)', S.g.voyage === null && JSON.stringify({ ...S.g, time: 0, day: 0 }) === JSON.stringify({ ...JSON.parse(g0), time: 0, day: 0 }) && JSON.stringify(boat) === b0 && S.stat('swimSpeed') === swim0 && !st.active && st.level() === 0 && st.view() === null);
  S.g.voyage = realVoyage({ watch: { on: true, made: true } });
  st.update();
  ok('a watch\'s own record in the home sea carries no stores', S.g.voyage.stores === null && !st.active);
  S.g.voyage = null;
}
{
  const boat = fakeBoat(), yard = rec({ logline: 2, chrono: 1 });
  S.g.mode = { id: 'normal' }; S.g.hold = []; said.length = 0;
  const st = createStores({ state: S, boat, player, yard, travel: crewOf(1), tierId: () => 'sloop' });
  S.g.voyage = realVoyage(); st.update();
  const v = S.g.voyage;
  ok('a voyage is provisioned when it is first seen: water full, biscuit for two days for the two aboard', v.stores.water === 5 && v.stores.food === 4 && v.morale === 100 && st.crew() === 2, v.stores);
  S.advanceTime(DAY_SECONDS / 2); st.update();
  ok('half a game day with two aboard uses one crew-day of each', near(v.stores.water, 4) && near(v.stores.food, 3), v.stores);
  S.advanceTime(DAY_SECONDS); st.update();
  ok('the stores say when they run low', st.level() === 1 && said.some((s) => /^Stores are running low: 2\.0 crew-days of water and 1\.0 of food for 2 aboard\.$/.test(s)), said.slice(-1)[0]);
  // fishing on the way tops it up: a fresh mackerel and a dried one in the hold
  S.g.hold.push({ id: 41, speciesId: 'atlmackerel', weight: 4.8, caughtDay: S.g.day, caughtTime: 0 }, { id: 42, speciesId: 'atlmackerel', weight: 1.2, pres: 'dry' });
  S.advanceTime(DAY_SECONDS * 0.3); st.update();
  ok('the catch tops up the food: the cook takes the fresh fish from the hold', near(v.stores.food, 0.4 + 4) && S.g.hold.length === 1 && S.g.hold[0].id === 42 && said.some((s) => /^The cook takes a fish from the hold/.test(s)), { food: v.stores.food, hold: S.g.hold.map((f) => f.id) });
  // Normal: running out costs morale and buffs, never the boat
  S.g.cook = { buff: { main: { k: 'breath', s: 'medium', until: S.g.day + 5 }, side: null } };
  const b0 = JSON.stringify(boat), swim0 = S.stat('swimSpeed'), breath0 = S.stat('breathSeconds');
  boat.position.x += 0; S.advanceTime(DAY_SECONDS * 1.2); st.update();
  ok('Normal: the water runs out', v.stores.water === 0 && said.includes('The water is gone. The crew are thirsty.'));
  ok('Normal: running out spends the buffs of the last meal', S.g.cook.buff.main.until <= S.g.day + S.g.time / DAY_SECONDS + 1e-9 && said.includes('Short rations: the good of your last meal is gone.'));
  S.advanceTime(DAY_SECONDS * 0.5); st.update();
  ok('Normal: short stores cost morale, and low morale slows you in the water', v.morale < STORES.morale.low && near(S.stat('swimSpeed'), swim0 * STORES.slow.swim) && near(S.stat('breathSeconds'), breath0 * STORES.slow.breath), { morale: v.morale });
  ok('Normal: never the boat', JSON.stringify(boat) === b0);
  SR.addStores(S.g, 'water', 4); SR.addStores(S.g, 'food', 4); S.advanceTime(DAY_SECONDS * 1.5); st.update();
  ok('made up again (a trader\'s water), morale comes back', v.morale > STORES.morale.low && near(S.stat('swimSpeed'), swim0), { morale: v.morale, stores: v.stores });
  // the log line and the chronometer
  for (let i = 0; i < 100; i++) { boat.position.x += 100; st.update(); }
  const view = st.view();
  ok('the log line counts the distance run, and the reckoning drifts at its rate', near(view.km, 10, 1e-6) && near(view.err, 10000 * DR.rate[2], 1e-6) && /Log 10\.0 km; the reckoning is good to about 0\.3 km\.$/.test(st.text()), st.text());
  const rk = st.reckoned();
  ok('reckoned(): her dead-reckoning position for the world chart', near(Math.hypot(rk.x - boat.position.x, rk.z - boat.position.z), view.err));
  ok('a star sight with the deck watch fixes her to within 1.5 km', st.fix() && st.view().err <= DR.chrono[1] * Math.SQRT2 && said.some((s) => /^Star sight and the chronometer: your position is fixed to within/.test(s)));
  ok('one sight at a time: the next fix waits', !st.fix());
  // save round trip
  S.save({ now: true });
  const T = createGameState(); T.load();
  ok('save round trip: stores, morale and the reckoning come back', JSON.stringify(T.g.voyage.stores) === JSON.stringify(v.stores) && T.g.voyage.morale === v.morale && JSON.stringify(SR.cleanDr(T.g.voyage.dr)) === JSON.stringify(SR.cleanDr(v.dr)), T.g.voyage.stores);
  const food = v.stores.food; S.load(); const st2 = createStores({ state: S, boat, player, yard, travel: crewOf(1), tierId: () => 'sloop' }); st2.update(); st.update();
  ok('after a load no time is counted twice and nothing is provisioned again', near(S.g.voyage.stores.food, food) && S.g.voyage.stores.full.water === 5, S.g.voyage.stores);
  // the guided first hour holds the messages
  setGuided(true, 'x'); const n0 = said.length; S.g.voyage.stores.water = 0; S.advanceTime(10); st2.update(); setGuided(false);
  ok('while the guided first hour runs the stores say nothing', said.length === n0);
  S.g.voyage = null; st.update(); st2.update();
}

// ───────── Survival: the meters, the cask and the rations ─────────
{
  const T = createGameState(); T.g.day = 2; T.g.time = 300;
  const boat = fakeBoat(), pl = { mode: 'helm', say: (t) => said.push(t), position: { x: 100, z: 200 } };
  const modes = createModes({ state: T, player: pl, boat, boatId: () => 'sloop', say: (t) => said.push(t) });
  newGameMode(T, 'survival');
  const m = T.g.mode; m.cask = 16; T.g.hold = [];
  const st = createStores({ state: T, boat, player: pl, yard: rec(), travel: crewOf(1), modes, tierId: () => 'sloop' });
  T.g.voyage = realVoyage(); st.update();
  const v = T.g.voyage;
  ok('Survival: the water store is the cask (16 litres: 4 crew-days), no food but the catch, no morale', near(v.stores.water, 4) && v.stores.food === 0 && v.morale === undefined, v.stores);
  m.food = 80; v.stores.food = 5; T.advanceTime(DAY_SECONDS / 2); st.update();
  ok('Survival: the hand drinks and eats from the stores, you from the meters', near(v.stores.food, 4.5) && near(v.stores.water, 3.5, 0.01) && m.food < 80, { stores: v.stores, food: m.food });
  ok('Survival: the cask follows the stores', near(m.cask, v.stores.water * STORES.litresPerDay));
  m.water = 30; T.advanceTime(5); st.update();   // modes.js sips from the cask when thirsty: the stores follow
  ok('Survival: what you sip from the cask (modes.js) comes off the water store', m.water > 30 && near(m.cask, v.stores.water * STORES.litresPerDay) && v.stores.water < 3.5, { water: m.water, cask: m.cask, store: v.stores.water });
  m.food = 30; const f0 = v.stores.food; T.advanceTime(1); st.update();
  ok('Survival: a ration from the stores when the food meter is low', near(v.stores.food, f0 - 1, 0.01) && m.food > 50 && said.includes('You ate a ration from the stores.'), { food: m.food });
  v.stores.food = 0; v.stores.water = 0; m.food = 50; m.water = 50; m.cask = 0; st.update();
  T.advanceTime(DAY_SECONDS / 2); st.update();
  ok('Survival: with the stores out, thirst and hunger (modes.js) take over', m.food < 50 && m.water < 50 && v.stores.water === 0 && v.stores.food === 0 && m.cask === 0, { food: m.food, water: m.water });
  T.g.voyage = null;
}

// ───────── low stores end a watch (voyage.js storesLow, the real one) ─────────
{
  const T = createGameState(); T.g.day = 4; T.g.time = 9 / 24 * DAY_SECONDS;
  const R = await rig(0, 7, 100), boat = R.boat, ocean = R.ocean;
  const world = { groundAt: () => -60 };
  const yard = { pilot: { on: true, twa: 0, compass: false, hdg: 0 }, shown: { tier: 0, up: { vane: 1 } } }; yard.record = yard.shown;
  const sd = [], pl = { mode: 'helm', say: (s) => sd.push(s) };
  const V = createVoyage({ state: T, boat, ocean, player: pl, yard, world, weather: { at: () => ({ sigma: 0 }), spouts: {} }, net: { mode: 'solo', peers: () => [] }, damage: { lastHit: null, view: () => ({ water: 0 }) },
    encounters: { active: [], seaActive: () => [] }, travel: { pace: 1, roster: { list: () => [] }, debug: { vane: { h0: 0 } } }, tierId: () => 'sloop', islands: () => [] });
  let t = 0; const frame = (dt = 1 / 30) => { t += dt; T.advanceTime(dt); ocean.update(t, boat.position); boat.update(dt, t, { rudder: 0, trim: 0, crewed: true }); V.update(dt, t); };
  for (let i = 0; i < 300; i++) frame();
  yard.pilot.twa = boat.twa;
  T.g.voyage = realVoyage({ stores: { water: 1.02, food: 6, full: { water: 5, food: 6 } } });   // (the clock runs at normal speed on watch: 0.02 of a day is 24 s)
  V.update(0, t);
  ok('with enough stores a watch starts on a voyage', V.start().ok && V.on && V.stores.level() === 0);
  let n = 0; while (V.on && n < 30 * 60) { frame(); n++; }
  ok('the stores falling low end the watch', !V.on && V.lastWhy === 'stores' && /^Stores are running low\. The watch calls you up on deck\.$/.test(sd[sd.length - 1]) && T.g.voyage && T.g.voyage.watch === null, `${V.lastWhy} after ${n} frames: ${sd.slice(-2).join(' | ')}`);
  const c = V.canStart();
  ok('low stores do not stop a new watch: it ends when they get worse again', c.ok, c.text);
  V.start(); T.g.voyage.stores.water = 0.0001; n = 0; while (V.on && n < 30 * 60) { frame(); n++; }
  ok('running out ends that watch too', !V.on && V.lastWhy === 'stores', `${V.lastWhy} after ${n} frames`);
}

// ───────── the sea anchor: sleep at sea ─────────
{
  const stub = () => { const f = function () { return P; }; const P = new Proxy(f, { get: (tg, k) => (k === Symbol.iterator ? function* () {} : k === Symbol.toPrimitive ? () => '' : k === 'length' ? 0 : k === 'then' ? undefined : (k in tg.__v ? tg.__v[k] : P)), set: (tg, k, v) => { tg.__v[k] = v; return true; }, apply: () => P }); f.__v = {}; return P; };
  const hadDoc = 'document' in globalThis, hadWin = 'window' in globalThis;
  globalThis.document = stub(); globalThis.window = { addEventListener() {}, __tw: {} };
  const { createTravel, TRAVEL } = await import('../../travel.js');
  const landKm = (x, z) => Math.min(...regionIslands().map((I) => Math.hypot(x - I.x, z - I.z) - (I.r || 0))) / 1000;
  let far = null; for (let r = 4000; r < 8000 && !far; r += 250) for (let a = 0; a < 32 && !far; a++) { const x = Math.cos(a / 32 * 6.283) * r, z = Math.sin(a / 32 * 6.283) * r; if (landKm(x, z) > 3.5) far = { x, z }; }
  const T = createGameState(); T.g.time = 21 / 24 * DAY_SECONDS; const day0 = T.g.day;
  const boat = { position: { x: far.x, z: far.z, y: 0 }, update() {}, speed: 2.2, heading: 0, anchored: false, anchorState: 'up' };
  const sd = [], pl = { mode: 'helm', say: (s) => sd.push(s), position: { x: 0, z: 0 } };
  const r0 = { tier: 0, up: { bunk: 1 } }, yard = { record: r0, shown: r0, pilot: {} };
  let sigma = 0;
  const TR = createTravel({ state: T, boat, player: pl, yard, ocean: {}, world: { dock: null }, weather: { at: () => ({ sigma }) }, menu: null, cam: null, net: null, town: null, outposts: null, tiers: [{ id: 'sloop', draught: 1.2 }], schools: null });
  const before = TR.sleepRule();
  ok('without a sea anchor, sleeping at sea is refused as before', !before.ok && /^Drop the anchor \(X\) or tie up at a dock before you turn in\./.test(before.text), before.text);
  r0.up.seaanchor = 1;
  const ok1 = TR.sleepRule();
  ok(`with a sea anchor, sleep at sea ${landKm(far.x, far.z).toFixed(1)} km from land`, ok1.ok && ok1.sea);
  const res = TR.sleep(); await new Promise((d) => setTimeout(d, 2800));
  ok('travel.sleep works at sea: the night passes, she lies to the sea anchor where she was', res.ok && res.sea && T.g.day === day0 + 1 && near(T.hour(), 6) && boat.speed === 0 && boat.position.x === far.x);
  T.g.time = 21 / 24 * DAY_SECONDS; boat.position.x = 0; boat.position.z = 0;
  if (ONE_SEA) ok('in the one connected sea an ordinary night on the sea anchor needs no sea room', TR.sleepRule().ok); T.g.town ||= {}; T.g.town.m = { ...(T.g.town.m || {}), act: [{ k: 'starvoyage' }] };   // the rule holds on the harbor master's star voyage
  const near1 = TR.sleepRule();
  ok('the sea anchor needs sea room: refused within 3 km of land, with the reason', !near1.ok && /^The sea anchor needs open water, more than 3 km from land\./.test(near1.text), `${landKm(0, 0).toFixed(1)} km: ${near1.text}`);
  ok('each sea anchor rides out more wind; the basic one as much as an anchor', TRAVEL.sleep.seaStorm[1] === TRAVEL.sleep.storm && TRAVEL.sleep.seaStorm[3] > TRAVEL.sleep.seaStorm[2] && TRAVEL.sleep.seaStorm[2] > TRAVEL.sleep.seaStorm[1]);
  boat.position.x = far.x; boat.position.z = far.z; sigma = 0.6; const d1 = T.g.day;
  const res2 = TR.sleep(); await new Promise((d) => setTimeout(d, 2800));
  ok('a storm at sea wakes you on the drogue, not on the storm sea anchor', res2.ok && !(T.g.day === d1 + 1 && near(T.hour(), 6)), `${T.clockText()}`);
  r0.up.seaanchor = 3; T.g.time = 21 / 24 * DAY_SECONDS; const d2 = T.g.day;
  TR.sleep(); await new Promise((d) => setTimeout(d, 2800));
  ok('the storm sea anchor sleeps through it', T.g.day === d2 + 1 && near(T.hour(), 6), T.clockText());
  if (!hadDoc) delete globalThis.document; if (!hadWin) delete globalThis.window;
}

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
