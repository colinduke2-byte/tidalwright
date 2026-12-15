// The fleet rule (Phase 11 task 4.1, docs/PHASE11.md section 6), node only, about 30 s:
//   node --import ./tests/zone/on-index.mjs tests/coop/fleet-node.mjs
// The real boat under voyage.js with stand-ins for co-op (net), the weather and the region loader:
//   crossings   fleetCross: solo and the host cross as before; a guest leaves only a region the host has left and arrives only in
//               the host's; the turn-back text names the host's region.
//   the watch   a host with a friend aboard and one swimming 600 m off asks first (w.wt = { a }); the watch starts when both agree
//               (requests 'watch'), not before; a friend 3 km off is not asked and does not hold it up; a friend who does not answer
//               in 30 s means no watch; on watch w.wt = { on: 1 }; a new friend within 1 km ends it ('guest'), one far off does not.
//   a guest     hears the question, E agrees (one request, the prompt), one swimming is brought aboard; in another region: none.
//   join        a guest left in another region after the host's landfall gets Join the fleet: it crosses (fleet.jump), comes aboard
//               and its stores pay for the days of the passage (joinDays).
// Prints ALL PASS.
import { rig } from '../voyage/make-polars.mjs';
import { createGameState, DAY_SECONDS } from '../../state.js';
import { createVoyage, fleetCross, fleetBackText, joinDays, FLEET } from '../../voyage.js';
import { PASSAGE } from '../../voyage-rules.js';
import { vaneRudder } from '../../travel.js';
import { REGION } from '../../region.js';

const { SHARED } = await import('../../shared.js');
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); }, removeItem: (k) => { store.delete(k); }, key: (i) => [...store.keys()][i] ?? null, get length() { return store.size; } };

// ---- crossings ----
const R = (id) => ({ id });
ok('solo and the host cross every way, as before', ['solo', 'host'].every((m) => fleetCross('leave', R('home'), m, 'home') && fleetCross('arrive', R('test'), m, 'sea')));
ok('a guest does not leave the home sea while the host is in it', !fleetCross('leave', R('home'), 'guest', 'home'));
ok('a guest leaves it once the host is on the open sea, or elsewhere', fleetCross('leave', R('home'), 'guest', 'sea') && fleetCross('leave', R('home'), 'guest', 'test'));
ok("a guest arrives only in the host's region", fleetCross('arrive', R('test'), 'guest', 'test') && !fleetCross('arrive', R('test'), 'guest', 'sea') && !fleetCross('arrive', R('home'), 'guest', 'test'));
ok('a guest with no host frame yet counts the host at home', !fleetCross('leave', R('home'), 'guest', undefined) && !fleetCross('leave', null, 'guest', 'sea'));
ok('the turn-back text, as the plan has it', fleetBackText('home') === "Your host is still in the home sea. Voyages start from the host's boat." && /still at Tern Cay\./.test(fleetBackText('test', 'Tern Cay')) && /on the open sea/.test(fleetBackText('sea')));
{ const d = joinDays(100000, 3.0864); ok('joinDays: 100 km at 6 kn under a watch is about 0.9 of a game day', Math.abs(d - 100000 / (3.0864 * PASSAGE.factor) / DAY_SECONDS) < 1e-12 && d > 0.85 && d < 0.95, d.toFixed(3)); }

// ---- the scene: as tests/voyage/watch.mjs, a sloop on the open sea with the vane ----
const S = createGameState(); S.g.day = 4; S.g.time = 9 / 24 * DAY_SECONDS;
const Rg = await rig(0, 7, 100), boat = Rg.boat, ocean = Rg.ocean;
const world = { groundAt: () => -60 };
const yard = { pilot: { on: false, twa: 0, compass: false, hdg: 0 }, shown: { tier: 0, up: { vane: 1 } } }; yard.record = yard.shown;
const weather = { rogueActive: false, spouts: { nearest: null }, at() { return { sigma: 0 }; } };
const encounters = { active: [], sea: [], seaActive: () => encounters.sea }, damage = { lastHit: null, view: () => ({ water: 0 }) };
// net: the host's or a guest's view; peers are { peer, name, away, p: { pl } } as net.js keeps them (places already in our frame)
const handlers = [], sent = [];
const net = { mode: 'host', list: [], peers: () => net.list, onRequest: (fn) => handlers.push(fn), request: (k, a) => { sent.push({ k, ...a }); return sent.length; },
  hostP: null, hostPresence: () => net.hostP, hf: null, hostFrame: () => net.hf };
const said = [], player = { mode: 'helm', say: (t) => said.push(t), prompt: '', position: { x: 0, y: 0, z: 0 } };
player.onInteract = () => false; player.onNear = () => { player.prompt = ''; };
const w = {};
const travel = { pace: 1, debug: { vane: { h0: 0 } } };
const base = boat.update;
boat.update = (dt, t, inp) => base(dt, t, yard.pilot.on && inp && !inp.rudder ? { ...inp, rudder: vaneRudder(boat, yard.pilot) } : inp);
const jumps = [], aboardCalls = [];
const fleet = { jump: async (id) => { jumps.push(id); REGION.id = id; }, aboard: () => { aboardCalls.push(1); player.mode = 'crew'; }, name: (id) => (id === 'test' ? 'the proving ground' : id) };
const V = createVoyage({ state: S, boat, ocean, player, yard, world, weather, net, damage, encounters, travel, tierId: () => 'sloop', draught: () => 1.2, islands: () => [], w, fleet });
let t = 0;
const inp = { rudder: 0, trim: 0, crewed: true };
function frame(dt = 1 / 60) { t += dt; SHARED.time.value = t; S.advanceTime(dt); ocean.update(t, boat.position); boat.update(dt, t, inp); V.update(dt, t); }
const run = (secs, dt = 1 / 60) => { for (let i = 0; i < Math.round(secs / dt); i++) frame(dt); };
const friend = (peer, name, dx, dz, m = 'swim', away = false) => ({ peer, name, away, p: { pl: { m, x: boat.position.x + dx, z: boat.position.z + dz } } });
const agree = (peer, i) => { for (const fn of handlers) fn(peer, { k: 'watch', i }); };

run(20);
yard.pilot.on = true; yard.pilot.twa = boat.twa;
run(10);
ok('the host may stand a watch here', V.canStart().ok, V.canStart().text);

// ---- the host asks ----
net.list = [friend('a', 'Ben', 0, 2, 'crew'), friend('b', 'Cai', 600, 0), friend('c', 'Dee', 3000, 0)];
const r = V.start();
ok('with friends aboard and near, the host asks first: no watch yet', r.ok && r.asked && !V.on && /Waiting for Ben and Cai to agree/.test(r.text), r.text);
ok('the question rides in the host world block (w.wt = { a })', w.wt && Number.isInteger(w.wt.a) && w.wt.a === V.asking.id);
ok('a friend 3 km off is not asked (left behind)', !/Dee/.test(r.text));
agree('a', V.asking.id); run(0.5);
ok('one of two agreeing does not start it', !V.on && V.asking && V.asking.ok.join() === 'a');
agree('b', V.asking.id + 7); run(0.5);
ok('an answer to another question does not count', !V.on);
agree('b', V.asking.id); run(0.2);
ok('when everyone near has agreed the watch starts', V.on && !V.asking && w.wt && w.wt.on === 1);
ok('the friends with her are the fleet', V.fleet.crew.sort().join() === 'a,b', V.fleet.crew.join());
const x0 = boat.position.x;
run(3);
ok('she sails on watch with them aboard (no guest interrupt)', V.on && boat.position.x !== x0);
net.list = [...net.list, friend('d', 'Eve', 50000, 0)];
run(3);
ok('a new friend far away does not end the watch', V.on);
net.list = [...net.list, friend('e', 'Fin', 300, 0)];
run(3);
ok('a new friend within 1 km ends it (the guest interrupt: greet them)', !V.on && V.lastWhy === 'guest', V.lastWhy);
ok('off watch the world block says nothing of a watch', !w.wt);

// ---- nobody answers ----
net.list = [friend('a', 'Ben', 0, 2, 'crew')];
V.start();
run(FLEET.askFor + 1);
ok('a friend who does not answer in 30 s: no watch, and the host is told who', !V.on && !V.asking && said.some((s) => /Ben did not agree in time/.test(s)), said[said.length - 1]);
net.list = [friend('z', 'Zed', 0, 0, 'swim', true)];
const r2 = V.start(); run(0.2);
ok('a friend in another region is not asked: the watch starts at once', r2.ok && !r2.asked && V.on);
V.stop('key');

// ---- a guest ----
net.mode = 'guest'; net.list = []; player.mode = 'swim'; player.position.x = boat.position.x + 400; player.position.z = boat.position.z;
net.hostP = { w: { wt: { a: 9 } } }; net.hf = { rg: 'home', ox: 0, oz: 0 }; REGION.id = 'home';
said.length = 0; run(0.2);
ok('a guest near the host boat hears the question', said.some((s) => /Press E to come along/.test(s)), said.join(' | '));
player.onNear(); ok('the prompt says E comes along', player.prompt === 'E come along on the watch', player.prompt);
const handled = player.onInteract(0);
ok('E agrees: one watch request with the question id', handled && sent.length === 1 && sent[0].k === 'watch' && sent[0].i === 9);
ok('a guest in the water is brought aboard', aboardCalls.length === 1 && player.mode === 'crew');
run(0.2); player.onNear();
ok('once agreed the question is not asked again', V.fleet.pending === 0 && player.prompt === '');
net.hostP = { w: { wt: { a: 10 } } }; net.hf = { rg: 'sea', ox: 3, oz: 0 }; run(0.2);
ok('a guest in another region from the host is not asked', V.fleet.pending === 0);

// ---- join the fleet ----
net.hostP = { w: {} }; net.hf = { rg: 'test', ox: 24, oz: -10 }; REGION.id = 'home'; player.mode = 'swim';
player.position.x = boat.position.x - 120000; player.position.z = boat.position.z;   // the host's boat is 120 km off, in our frame
S.g.voyage = { from: 'home', to: 'test', seed: 7, day0: 4, stores: { water: 10, food: 10, full: { water: 10, food: 10 } }, legKm: 0 };
said.length = 0; run(0.2);
ok('a guest left behind after the host made landfall is told it can join', V.joinable() === 'test' && said.some((s) => /made landfall at the proving ground\. Join the fleet/.test(s)), said.join(' | '));
const days = joinDays(Math.hypot(boat.position.x - player.position.x, boat.position.z - player.position.z), V.cruiseSpeed()), w0 = S.g.voyage.stores.water, f0 = S.g.voyage.stores.food, j = await V.join();
ok('Join the fleet crosses to the host region and comes aboard', j.ok && jumps.join() === 'test' && player.mode === 'crew', j.text);
ok('the stores pay for the days of the passage', Math.abs(S.g.voyage.stores.water - (w0 - days)) < 1e-9 && Math.abs(S.g.voyage.stores.food - (f0 - days)) < 1e-9, `${days.toFixed(3)} days for 1 aboard: water ${w0.toFixed(2)} -> ${S.g.voyage.stores.water.toFixed(2)}`);
ok('the text names the place and the days', /You join the fleet at the proving ground, aboard your host's boat\. The passage took about [\d.]+ days?, and the stores paid for it\./.test(j.text), j.text);
REGION.id = 'test'; run(0.2);
ok('once together there is nothing to join', V.joinable() === null);
REGION.id = 'home';

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
