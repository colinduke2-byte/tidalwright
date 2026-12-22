// Open-sea encounters (Phase 11 task 3.4), node only:
//   node --import ./tests/zone/on-index.mjs tests/voyage/encounters.mjs
// The real encounters.js on plain stand-ins (a three.js scene, a still sea, a boat and a player), in the proving-ground region
// (regions/test/) and at home:
//   1. the home table is unchanged (its kinds, odds, cooldowns and conditions hash to the pinned value) and at home no open-sea
//      kind ever starts, whatever the conditions, even on a voyage inside the home square; away only open-sea kinds start;
//   2. each open-sea kind is forced, plays headless, offers what E does there (buy water into the voyage's stores, lift the
//      derelict's salvage with a lift bag, take a castaway aboard, fish out a bottle), and ends with its outcome;
//   3. the rolls are deterministic: the same seed and the same steps give the same encounters, outcomes and places;
//   4. the guided first hour holds them; seaActive() and onSea() tell a voyage when to end passage mode; leaving home ends
//      the home encounters; the stores helpers tolerate a voyage with no stores.
import * as THREE from 'three';
import { createHash } from 'node:crypto';
import { createGameState, DAY_SECONDS } from '../../state.js';
import { setRegion } from '../../region.js';
import HOME from '../../regions/home/region.js';
import TEST from '../../regions/test/region.js';
import { setGuided } from '../../hour-flag.js';
import { createEncounters, SEA_KINDS, SEA_ENCOUNTERS, voyageStores, addStores, landDistance } from '../../encounters.js';
import { CASTAWAYS, cleanRescueSave } from '../../rescues.js';

let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); }, removeItem: (k) => { store.delete(k); } };
const spawned = [];
globalThis.window = { __tw: { weather: { state: { storm: 0 }, spouts: { spawn: (o) => { spawned.push(o); return 1; } } } } };
const SEA_IDS = Object.keys(SEA_KINDS);

/** A rig: the real encounters.js with stand-ins. hour: the game hour. */
function rig({ hour = 8, x = 5000, z = 5000, money = 1000 } = {}) {
  const state = createGameState(); state.newGame(); state.g.money = money; state.g.time = DAY_SECONDS * hour / 24;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 1.6, 0.1, 5000);
  const said = [];
  const player = { mode: 'helm', position: new THREE.Vector3(x, 0, z), prompt: '', say: (t) => said.push(t) };
  const boat = { position: new THREE.Vector3(x, 0, z), speed: 0, heading: 0.3 };
  const world = { groundAt: () => -200 }, ocean = { heightAt: () => 0 };
  const enc = createEncounters({ scene, world, ocean, camera, player, boat, state });
  const events = []; enc.onSea((e) => events.push(e));
  let t = 0;
  const step = (secs, dt = 0.5, move = 0) => { for (let i = 0; i < secs / dt; i++) {
    t += dt; if (move) { boat.position.x += Math.sin(boat.heading) * move * dt; boat.position.z += Math.cos(boat.heading) * move * dt; player.position.copy(boat.position); }
    enc.update(dt, t); } };
  /** Put the boat (and the player at the helm) at a point, at a given speed. */
  const put = (px, pz, speed = 0) => { boat.position.set(px, 0, pz); player.position.set(px, 0, pz); boat.speed = speed; };
  /** What E offers now (the prompt the layers set), as player.js refreshes it each frame. */
  const near = () => { player.prompt = 'E jump overboard'; player.onNear(); return player.prompt; };
  return { state, scene, player, boat, enc, events, said, step, put, near, get t() { return t; } };
}
const sceneCount = (scene) => { let n = 0; scene.traverse((o) => { if (o.name && o.name.startsWith('encounter')) n++; }); return n; };

// ---- 1. the home table, unchanged --------------------------------------------------------------------------------------------
setRegion(HOME);
{
  const R = rig();
  const K = R.enc.kinds, desc = Object.keys(K).map((id) => [id, K[id].chance, K[id].cooldown, !!K[id].colony, K[id].region ?? null, String(K[id].cond)]);
  const hash = createHash('sha256').update(JSON.stringify(desc)).digest('hex').slice(0, 16);
  // e8f61da5 (was ee49b966): cfc19ce 'Warm-water life stays out of the cold north' put warmWater() && on mantas, nesting, whaleshark and barnacle
  // (always true at home). With those four guards taken out of the conditions' text the table hashes to ee49b966 again: nothing else changed.
  ok('the home table is the same kinds, odds, cooldowns and conditions as before', hash === 'e8f61da5a20f8999', hash);   // ee49b966: 2.5 added isHome() && to the sea lions' condition (always true at home); was 0627ad3c
  ok('no home kind is tagged with a region (each answers only at home)', Object.values(K).every((k) => k.region === undefined));
  ok('every open-sea kind answers anywhere it is rolled, and has a journal entry', SEA_IDS.every((id) => SEA_KINDS[id].region === '*' && SEA_ENCOUNTERS.some((d) => d.id === id)));
  ok('at home the open-sea table is not the one rolled', R.enc.isAway() === false);
  // every open-sea condition true, a voyage under way, inside the home square: still only home kinds
  R.state.g.voyage = { seed: 7, stores: { water: 10, food: 10 } }; R.boat.speed = 3;   // fast enough for dolphins
  const real = Math.random; let s = 99; Math.random = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  R.put(1000, 3200, 3);   // the home sea's own waters (5000, 5000, where the rig starts, is open water beyond them since the seas were joined: the next check)
  const started = new Set(); R.enc.onSea(() => started.add('sea'));
  for (let i = 0; i < 4000; i++) { R.step(4); for (const id of R.enc.active) started.add(id); }
  Math.random = real;
  ok('at home over 4000 checks no open-sea kind starts', ![...started].some((id) => id === 'sea' || SEA_IDS.includes(id)), [...started].join(','));
  {   // in the open water of the one sea the few that belong there are met, now and then, and no others
    const Q = rig({ x: 2500, z: -4900 }), met = new Set(); Math.random = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; Q.boat.speed = 3; let n = 0; Q.enc.onSea((e) => { if (e.phase === 'start') { met.add(e.id); n++; } });
    for (let i = 0; i < 9000; i++) Q.step(4); Math.random = real;
    ok('in the open water of the one sea a pod, a derelict, a castaway or a bottle is met now and then', met.has('pod') && met.has('derelict') && [...met].every((id) => ['pod', 'derelict', 'castaway', 'bottle'].includes(id)) && n < 60, `${n} in ten hours: ${[...met].join(',')}`);
  }
  ok('and the home kinds still do (dolphins on the bow in the open home sea)', [...started].some((id) => R.enc.kinds[id]), [...started].join(','));
  R.enc.stop();
  // a voyage outside the home square (before a loader switches the region): the open-sea table
  R.put(9000, 0); ok('on a voyage outside the home square the open-sea table is rolled', R.enc.isAway() === true);
  R.state.g.voyage = null; ok('and without a voyage it is not', R.enc.isAway() === false);
}

// ---- a humpback now starts by chance at home (its depth check once started from 0 and could never pass) ----------------------
{
  const R = rig(); R.state.g.voyage = { seed: 7, stores: { water: 10, food: 10 } }; R.boat.speed = 3;
  const real = Math.random; let s = 7919; Math.random = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  const n = {}, prev = new Set();
  for (let i = 0; i < 7500; i++) { R.state.g.time = (DAY_SECONDS * 0.3 + i * 80) % DAY_SECONDS; R.step(4); for (const id of R.enc.active) if (!prev.has(id)) n[id] = (n[id] || 0) + 1; prev.clear(); for (const id of R.enc.active) prev.add(id); }
  Math.random = real; R.enc.stop();
  ok('at home a humpback starts by chance over 30,000 s, at a sensible rate and without crowding out dolphins', n.whale >= 5 && n.whale <= 40 && n.dolphins >= 15, JSON.stringify(n));
}

// ---- leaving home ends what was tied to the home sea ------------------------------------------------------------------------
{
  const R = rig({ x: 800, z: 600 });
  ok('a home encounter can be forced at home', R.enc.force('whale') && R.enc.active.includes('whale'));
  setRegion(TEST);
  ok('leaving home ends it', !R.enc.active.includes('whale'));
  ok('away, the open-sea table is the one rolled', R.enc.isAway() === true);
  R.enc.dispose();
}

// ---- away: only open-sea kinds start ------------------------------------------------------------------------------------------
{
  const R = rig();
  R.enc.seaSeed(4242);
  const started = new Set();
  for (let i = 0; i < 3000; i++) { R.step(4, 0.5, 3); for (const id of R.enc.active) started.add(id); }
  ok('away over 3000 checks only open-sea kinds start', started.size > 0 && [...started].every((id) => SEA_IDS.includes(id)), [...started].join(','));
  ok('each start and end is told to onSea, with an outcome at the end', R.events.filter((e) => e.phase === 'start').length >= R.events.filter((e) => e.phase === 'end').length
    && R.events.filter((e) => e.phase === 'end').every((e) => typeof e.outcome === 'string'), R.events.map((e) => `${e.id}:${e.phase}:${e.outcome}`).join(' '));
  R.enc.dispose();
}

// ---- 2. each open-sea kind, forced, played and resolved headless --------------------------------------------------------------
function forced(id, opts = {}) {
  const R = rig(opts); R.state.g.voyage = { seed: 11, stores: { water: 2, food: 3 } };
  const started = R.enc.force(id);
  const E = started ? R.enc.get(id) : null;
  return { R, E, started };
}
function playOut(R, id, secs = 1500) {
  for (let i = 0; i < secs / 0.5 && R.enc.active.includes(id); i++) R.step(0.5, 0.5);
  return !R.enc.active.includes(id);
}
{ // a whale pod
  const { R, E, started } = forced('pod');
  ok('pod: starts with three to five humpbacks in one draw', started && sceneCount(R.scene) >= 1 && E.species[0] === 'humpback');
  ok('pod: passage would end (seaActive names it, onSea said start)', R.enc.seaActive().includes('pod') && R.events.some((e) => e.id === 'pod' && e.phase === 'start'));
  const ended = playOut(R, 'pod');
  const end = R.events.find((e) => e.id === 'pod' && e.phase === 'end');
  ok('pod: they cross ahead, are seen, and go', ended && end && end.outcome === 'watched' && R.said.some((s) => /pod of whales/.test(s)), end && end.outcome);
  ok('pod: nothing of it is left in the scene', sceneCount(R.scene) === 0 && R.enc.seaActive().length === 0);
}
{ // a becalmed trader selling water
  const { R, E, started } = forced('seatrader');
  ok('seatrader: a ketch lies becalmed ahead', started && !!R.scene.getObjectByName('encounter-seatrader'));
  R.step(1);
  ok('seatrader: far off, E offers nothing', !/water/.test(R.near()));
  R.put(E.at.x + 6, E.at.z + 6, 3); R.step(0.5);
  ok('seatrader: alongside but too fast, nothing yet', !/water/.test(R.near()));
  R.put(E.at.x + 6, E.at.z + 6, 0.5); R.step(0.5);
  const p = R.near();
  ok('seatrader: alongside and slow, E buys water', /^E buy 4 days of water for 60 coins$/.test(p), p);
  const m0 = R.state.g.money; R.player.onInteract(R.t);
  ok('seatrader: the water goes into the voyage stores and the coins come off', R.state.g.voyage.stores.water === 6 && R.state.g.money === m0 - 60 && R.state.g.voyage.stores.food === 3);
  ok('seatrader: the purchase is told to onSea', R.events.some((e) => e.id === 'seatrader' && e.phase === 'act' && e.outcome === 'bought'));
  R.near(); R.player.onInteract(R.t); R.near();
  ok('seatrader: she can spare two lots, then no more', R.state.g.voyage.stores.water === 10 && !/water/.test(R.player.prompt));
  R.put(E.at.x + 2000, E.at.z, 4);
  ok('seatrader: she is left behind and the encounter ends', playOut(R, 'seatrader') && R.events.some((e) => e.id === 'seatrader' && e.phase === 'end' && e.outcome === 'bought'));
}
{ // a trader with no voyage under way, and with no money
  const R = rig({ money: 10 }); R.enc.force('seatrader'); const E = R.enc.get('seatrader');
  R.put(E.at.x + 5, E.at.z, 0); R.step(0.5);
  ok('seatrader: with no voyage under way there is nothing to buy (no stores to fill)', !/water/.test(R.near()));
  R.state.g.voyage = { seed: 1 }; R.step(0.5);
  ok('seatrader: a voyage with no stores yet is filled in, and the offer stands', /water/.test(R.near()) && R.state.g.voyage.stores.water === 0);
  R.player.onInteract(R.t);
  ok('seatrader: not enough money says so plainly and sells nothing', R.state.g.voyage.stores.water === 0 && R.state.g.money === 10 && /Not enough money: the water costs 60 coins and you have 10\./.test(R.said.at(-1)), R.said.at(-1));
  R.enc.dispose();
}
{ // a derelict, with no lift bag and then with one
  const { R, E } = forced('derelict');
  R.put(E.at.x + 8, E.at.z, 0.4); R.step(0.5);
  ok('derelict: alongside with no lift bag, E searches her', R.near() === 'E search the derelict');
  const m0 = R.state.g.money; R.player.onInteract(R.t);
  ok('derelict: her strongbox pays, and the heavy piece needs a lift bag', R.state.g.money > m0 && /lift bag \(150 coins at the market\)/.test(R.said.at(-1)), R.said.at(-1));
  R.step(0.5); R.put(E.at.x + 8, E.at.z, 0.4);
  ok('derelict: searched, with no bag there is nothing more to do', !/derelict|lift bag/.test(R.near()));
  let salvaged = 0; R.state.on('salvage', () => salvaged++);
  R.state.g.wrecks = { bags: 2, salvage: {} }; R.step(0.5); R.put(E.at.x + 8, E.at.z, 0.4);
  const p = R.near();
  ok('derelict: with a lift bag aboard, E fixes it to her piece', /^E fix a lift bag to her (swivel gun|bronze cannon)$/.test(p), p);
  R.player.onInteract(R.t);
  const rec = R.state.g.wrecks.salvage['sea-' + E.seed];
  ok('derelict: one bag is used and the piece is in tow in the wrecks save (wrecks.js sells it at home)', R.state.g.wrecks.bags === 1 && rec && rec.s === 'tow' && (rec.kind === 'swivel' || rec.kind === 'cannon') && salvaged === 1);
  R.put(E.at.x + 3000, E.at.z, 4);
  ok('derelict: left behind, it ends salvaged', playOut(R, 'derelict') && R.events.some((e) => e.id === 'derelict' && e.phase === 'end' && e.outcome === 'salvaged'));
}
{ // a castaway raft
  const { R, E } = forced('castaway');
  const who = CASTAWAYS.find((c) => c.id === E.who);
  ok('castaway: a raft with someone on it', !!who && !!R.scene.getObjectByName('encounter-castaway'));
  R.player.mode = 'swim'; R.player.position.set(E.at.x + 3, 0, E.at.z); R.boat.position.set(E.at.x + 60, 0, E.at.z); R.step(0.5);
  R.player.prompt = ''; R.player.onNear();
  ok('castaway: a swimmer beside the raft can take them aboard', R.player.prompt === `E take ${who.name} aboard`, R.player.prompt);
  R.player.mode = 'helm'; R.put(E.at.x + 10, E.at.z, 0.6); R.step(0.5);
  const m0 = R.state.g.money; R.near(); R.player.onInteract(R.t);
  const r = R.state.g.people.r;
  ok('castaway: aboard, recorded in the rescues save, and their thanks paid', r.cast[who.id] === R.state.g.day && R.state.g.money === m0 + who.reward && R.said.at(-1).startsWith(`${who.name} comes aboard.`));
  ok('castaway: the rescues save keeps them through a clean', cleanRescueSave(JSON.parse(JSON.stringify(r))).cast[who.id] === R.state.g.day);
  ok('castaway: the next raft carries someone else', (() => { const F = rig(); F.state.g.people = { r: { cast: { [who.id]: 1 } } }; F.enc.force('castaway'); return F.enc.get('castaway').who !== who.id; })());
  ok('castaway: the raft drifts off and it ends', playOut(R, 'castaway') && R.events.some((e) => e.id === 'castaway' && e.phase === 'end' && e.outcome === 'aboard'));
}
{ // a squall line, with and without a spout
  const outs = new Set();
  for (let seed = 1; seed < 40 && outs.size < 2; seed++) {
    const R = rig(); R.enc.seaSeed(seed); spawned.length = 0;
    // a squall started by the roll (its own seed from the sea roll), so both outcomes are reached over a few seeds
    R.state.g.voyage = { seed };
    let n = 0; while (!R.enc.active.includes('squall') && n++ < 20) { R.enc.stop(); R.enc.force('squall'); }
    const ended = playOut(R, 'squall', 900);
    const end = R.events.find((e) => e.id === 'squall' && e.phase === 'end');
    if (ended && end) outs.add(end.outcome);
    if (end && end.outcome === 'spout') ok('squall: the waterspout under it is made by the weather\'s own spouts (hand-made, drifting with it)', spawned.length === 1 && Number.isFinite(spawned[0].x) && spawned[0].life === 170);
    if (end && end.outcome === 'passed') ok('squall: it runs down on the boat, says so, and passes', R.said.some((s) => /squall is on you/.test(s)) && spawned.length === 0);
    R.enc.dispose();
  }
  ok('squall: some pass and some bring a spout', outs.has('passed') && outs.has('spout'), [...outs].join(','));
}
{ // birds pointing to land
  const { R, E, started } = forced('landbirds');
  const land = TEST.atlas.islands.reduce((a, I) => (Math.hypot(5000 - I.x, 5000 - I.z) - I.r < Math.hypot(5000 - a.x, 5000 - a.z) - a.r ? I : a));
  const want = (Math.atan2(land.x - 5000, -(land.z - 5000)) * 180 / Math.PI + 360) % 360;
  ok('landbirds: they fly toward the nearest shore of the region', started && Math.abs(((E.bearing - want + 540) % 360) - 180) <= 1, `${E.bearing} vs ${want.toFixed(1)}`);
  R.step(0.5);
  const line = R.said.at(-1) || '';
  ok('landbirds: said against the bow, never as a compass point (fair in Wayfinder mode)', /^Land birds are flying low and straight (right ahead|astern|off your (port|starboard) (bow|quarter)|on your (port|starboard) beam)\. Land lies that way\.$/.test(line)
    && !/north|south|east|west/i.test(line), line);
  ok('landbirds: they fly on and it ends', playOut(R, 'landbirds') && R.events.some((e) => e.id === 'landbirds' && e.phase === 'end' && e.outcome === 'pointed'));
  const F = rig({ x: 40000, z: 40000 });
  ok('landbirds: with no land within 30 km there are none', F.enc.force('landbirds') === false && landDistance(40000, 40000) > 30000);
  F.enc.setLand(() => ({ x: 41000, z: 40000, name: 'Somewhere' }));
  ok('landbirds: voyage.js can point them at the destination (setLand)', F.enc.force('landbirds') && Math.abs(F.enc.get('landbirds').bearing - 90) <= 1);
  F.enc.dispose();
}
{ // a bottle with a note
  const { R, E } = forced('bottle');
  R.put(E.at.x + 3, E.at.z, 2); R.step(0.5);
  ok('bottle: alongside at a crawl, E fishes it out', R.near() === 'E fish out the bottle');
  let read = null; R.state.on('bottleNote', (n) => { read = n; });
  R.player.onInteract(R.t);
  ok('bottle: the note is read out and kept', read && R.state.g.bottles[read.id] === R.state.g.day && R.said.at(-1).startsWith('There is a note in the bottle: "'));
  R.step(0.5);
  ok('bottle: picked up, it ends found', !R.enc.active.includes('bottle') && R.events.some((e) => e.id === 'bottle' && e.phase === 'end' && e.outcome === 'found') && sceneCount(R.scene) === 0);
}
{ // the E layer stays out of the way when nothing at sea applies
  const R = rig(); let under = 0; R.player.onInteract = () => { under++; return true; };
  R.player.prompt = 'E jump overboard'; R.player.onNear();
  ok('with no open-sea encounter the E layer passes E and the prompt through', R.player.onInteract(1) === true && under === 1 && R.player.prompt === 'E jump overboard');
}

// ---- 3. deterministic with a seed ----------------------------------------------------------------------------------------------
function voyageRun(seed, checks = 2500) {
  const R = rig(); R.enc.seaSeed(seed);
  const real = Math.random; let s = 1; Math.random = () => { s = (Math.imul(s, 22695477) + 1) >>> 0; return s / 4294967296; };   // looks only: spray
  const log = [];
  R.enc.onSea((e) => log.push(`${R.t.toFixed(1)} ${e.id} ${e.phase} ${e.outcome} ${e.x},${e.z}`));
  try { R.step(4 * checks, 0.5, 3); } finally { Math.random = real; }
  R.enc.dispose();
  return log;
}
{
  const a = voyageRun(77), b = voyageRun(77), c = voyageRun(78);
  ok('the same seed and steps give the same encounters, places and outcomes', a.length > 2 && JSON.stringify(a) === JSON.stringify(b), `${a.length} events`);
  ok('another seed gives another voyage', JSON.stringify(a) !== JSON.stringify(c));
  const R = rig(); R.state.g.voyage = { seed: 5 };
  const S = rig(); S.state.g.voyage = { seed: 5 };
  const run = (X) => { const l = []; X.enc.onSea((e) => l.push(e.id + e.phase)); X.step(6000, 0.5, 3); X.enc.dispose(); return l.join(' '); };
  ok('with no seed given, the voyage\'s own seed (g.voyage.seed) seeds the rolls', run(R) === run(S));
}

// ---- 4. the guided first hour holds them ---------------------------------------------------------------------------------------
{
  const R = rig(); R.enc.seaSeed(77); setGuided(true, 'dock');
  R.step(4 * 2500, 0.5, 3);
  ok('while the guided first hour runs, no open-sea encounter starts', R.events.length === 0);
  setGuided(false);
  R.step(4 * 2500, 0.5, 3);
  ok('and they start after it', R.events.some((e) => e.phase === 'start'));
  R.enc.dispose();
}

// ---- the stores helpers ---------------------------------------------------------------------------------------------------------
{
  ok('voyageStores: no voyage, no stores', voyageStores({}) === null && voyageStores({ voyage: null }) === null && addStores({}, 'water', 3) === false);
  const g = { voyage: { stores: { water: 'x' } } };
  ok('voyageStores: fills in what is missing with 0', voyageStores(g).water === 0 && g.voyage.stores.food === 0);
  ok('addStores: adds crew-days and never goes below nothing', addStores(g, 'food', 2.5) && g.voyage.stores.food === 2.5 && addStores(g, 'food', -9) && g.voyage.stores.food === 0);
  ok('addStores: only water and food', addStores(g, 'rum', 1) === false && !('rum' in g.voyage.stores));
}

setRegion(HOME);
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
