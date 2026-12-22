// The first real voyage to the far coral chain (Phase 12 task 3.1), node only:
//   node --import ./tests/zone/on-index.mjs tests/voyage/farsea.mjs
// 1. Hearing of it: Old Tam's rumour (the real town.js on the game's own ground, a real game state) puts the chain on the world
//    chart as heard of, from the seventh day he tells it first, and the planner then offers every approach of the package.
// 2. Its chart (charts.js, bought with coins) puts it on as charted, its words name the real distance and direction, and a home
//    chart is still applied only at home.
// 3. Coming into the region charts it; a dev region (the proving ground) and home are never written.
// 4. The waypoint's origin mark: one set on the open sea marks the same water after the origin shifts (it drifted before), home
//    waypoints are saved as before, and voyage.js reads the global place.
// 5. The landfall cue: on the open sea, land within 30 km of the chain's islands brings coconuts and birds that point at it;
//    mid-ocean there is no land within reach and over thousands of checks neither comes.
import '../region/as-made.mjs';   // the far seas as they were made, each beyond the open sea (the one sea's own planner and chart: tests/oneworld, tests/map)
import * as THREE from 'three';
import { createGameState, DAY_SECONDS } from '../../state.js';
import * as R from '../../worldchart-rules.js';
import { setRegion, REGION } from '../../region.js';
import { ORIGIN, shiftTo, SHIFT_STEP } from '../../origin.js';
import HOME from '../../regions/home/region.js';
import OPEN from '../../regions/open/region.js';
import CORAL from '../../regions/coral/region.js';
import { KNOWN } from '../../regions/loader.js';

let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); }, removeItem: (k) => { store.delete(k); }, key: (i) => [...store.keys()][i] ?? null, get length() { return store.size; } };
// a do-nothing page: any property of an element is another stand-in (town.js and worldchart.js build their panels on it)
const stub = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : stub()), apply: () => stub(), set: () => true });
globalThis.document = stub(); globalThis.window = globalThis; globalThis.addEventListener = () => {}; globalThis.removeEventListener = () => {};
globalThis.innerWidth = 1280; globalThis.innerHeight = 720; globalThis.devicePixelRatio = 1; globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
globalThis.__tw = { weather: { state: { storm: 0 } } };   // the weather encounters.js reads (calm)
globalThis.requestAnimationFrame = () => 0; globalThis.cancelAnimationFrame = () => {};
const until = async (fn, ms = 8000) => { const t0 = Date.now(); while (!fn() && Date.now() - t0 < ms) await new Promise((r) => setTimeout(r, 20)); return fn(); };
const { createWorldChart } = await import('../../worldchart.js');
const { buyChart, chartById, chartWhere, CHARTS } = await import('../../charts.js');
const STEP = SHIFT_STEP, K = KNOWN.find((k) => k.id === 'coral');
setRegion(HOME);

ok('the loader knows the chain where its package stands', K && K.at.x === CORAL.at.x && K.at.z === CORAL.at.z && !K.dev);
const approachKeys = CORAL.approaches.map((a) => `coral:${a.id}`);

// ---- 1. Old Tam's rumour ---------------------------------------------------------------------------------------------------------
{
  const { W } = await import('../layout/world-node.mjs');   // the home sea's own ground, for the town
  const st = createGameState(); st.newGame(); st.g.money = 500; st.g.day = 3;
  const state = new Proxy(st, { get: (t, k) => (k in t ? t[k] : stub()) });
  const chart = createWorldChart({ state: st, boat: { position: { x: 0, z: 0 } } });
  const { createTown, FAR_RUMOURS } = await import('../../town.js');
  const town = createTown({ scene: new THREE.Scene(), world: W, state, player: stub(), boat: { position: new THREE.Vector3(), heading: 0 }, camera: new THREE.PerspectiveCamera(), cam: null, net: null, get: () => null });
  const far = () => town.rumours().find((r) => r.region === 'coral');
  const F = far();
  ok('the tavern knows a rumour of the far coral chain', !!F && F.src === 'farsea' && FAR_RUMOURS.some((x) => x.region === 'coral'));
  const want = chartWhere({ region: 'coral', area: { x: 0, z: 0 } }, { x: 0, z: 0 }).match(/(\d+) km ([a-z-]+)/);
  ok('it names the real distance and direction from Gullhaven', !!F && F.text.includes(`about ${want[1]} km ${want[2]} of here`), F && F.text);
  ok('before the seventh day it is one rumour among the others', !!F && !F.timely && town.rumours().length > 5);
  ok('a new game has nothing but home on the world chart', chart.destinations().every((d) => d.region === 'home'));
  st.g.day = 7;
  const h = town.hearRumour();
  ok('from the seventh day Old Tam tells it first', h.ok && h.rumour.region === 'coral', h.ok ? h.rumour.id : h.reason);
  ok('hearing it puts the chain on the world chart as heard of, at once', R.regionState(st.g.chart, 'coral') === 'heard' && st.g.chart.regions.coral.at.x === CORAL.at.x);
  await until(() => chart.destinations().filter((d) => d.region === 'coral').length === CORAL.approaches.length);
  const ds = chart.destinations().filter((d) => d.region === 'coral');
  ok('then the planner offers every approach of the package, with its name', ds.map((d) => d.key).join() === approachKeys.join() && ds.every((d) => d.name.includes(CORAL.name) && d.x === CORAL.at.x + d.local.x), ds.map((d) => d.name).join(' | '));
  ok('its name and size come from the package', st.g.chart.regions.coral.name === CORAL.name && st.g.chart.regions.coral.half === CORAL.half);
  chart.open(); const p = chart.plan(ds[0].key); chart.close();   // (the planner works on the list it fills when the chart opens)
  ok('a plan from home to the Gate is about the package\'s distance, bearing south-west', p && Math.abs(p.metres - Math.hypot(ds[0].x, ds[0].z)) < 1 && p.bearing > 200 && p.bearing < 250, p && `${Math.round(p.km)} km, ${Math.round(p.bearing)}°`);
  ok('once heard, the rumour leaves the pool', !far());
  st.g.day = 8; ok('and the next day Tam tells something else', (() => { const r = town.hearRumour(); return r.ok && !r.rumour.region; })());
  // through a save and load: the region stays on the chart with its approaches
  st.save(); const st2 = createGameState(); st2.load();
  ok('a save keeps the chain on the chart with its approaches', R.regionState(st2.g.chart, 'coral') === 'heard' && (st2.g.chart.regions.coral.approaches || []).length === CORAL.approaches.length);
}

// ---- 2. the chart for sale -------------------------------------------------------------------------------------------------------
{
  const st = createGameState(); st.newGame(); st.g.money = 1000;
  const chart = createWorldChart({ state: st, boat: { position: { x: 0, z: 0 } } });
  const c = chartById('farcoral');
  ok('the market sells a chart of the far coral chain', !!c && c.region === 'coral' && CHARTS.includes(c) && c.price > 0);
  ok('too little money: the reason names the price and the purse', (() => { st.g.money = 10; const r = buyChart(st, 'farcoral'); st.g.money = 1000; return !r.ok && r.reason === `Not enough money: it costs ${c.price} coins and you have 10.`; })());
  const r = buyChart(st, 'farcoral');
  ok('buying it puts the chain on the world chart as charted', r.ok && R.regionState(st.g.chart, 'coral') === 'charted' && st.g.money === 1000 - c.price);
  await until(() => chart.destinations().filter((d) => d.region === 'coral').length === CORAL.approaches.length);
  ok('and the planner offers its approaches', chart.destinations().filter((d) => d.region === 'coral').map((d) => d.key).join() === approachKeys.join());
  ok('the chart is not heard of again by a rumour (charted stays charted)', (() => { st.emit('heardOf', 'coral', 'heard'); return R.regionState(st.g.chart, 'coral') === 'charted'; })());
  ok('a save that owns the chart puts the chain on a chart made after it (creative mode, an old save)', (() => {
    const s3 = createGameState(); s3.newGame(); s3.g.charts = ['farcoral']; createWorldChart({ state: s3, boat: { position: { x: 0, z: 0 } } });
    return R.regionState(s3.g.chart, 'coral') === 'charted'; })());
  ok('the home charts are as they were (no region)', CHARTS.filter((x) => x.id !== 'farcoral' && x.id !== 'farnorth').every((x) => !x.region));   // (farnorth: Phase 13 3.1, the cold north's chart)
}

// ---- 3. coming into a region ------------------------------------------------------------------------------------------------------
{
  const st = createGameState(); st.newGame();
  createWorldChart({ state: st, boat: { position: { x: 0, z: 0 } } });
  setRegion(OPEN); setRegion(CORAL);
  ok('coming into the chain charts it, with its approaches', R.regionState(st.g.chart, 'coral') === 'charted' && st.g.chart.regions.coral.approaches.length === CORAL.approaches.length);
  setRegion(HOME);
  ok('home and the open sea are never written as regions', !st.g.chart.regions.home && !st.g.chart.regions.open);
  const TEST = (await import('../../regions/test/region.js')).default;
  setRegion(TEST); setRegion(HOME);
  ok('a dev region (the proving ground) is not put on the chart', !st.g.chart.regions.test);
  ok('the rumour event names only known regions', (() => { st.emit('heardOf', 'nowhere', 'heard'); st.emit('heardOf', 'test', 'heard'); return !st.g.chart.regions.nowhere && !st.g.chart.regions.test; })());
}

// ---- 4. the waypoint's origin mark ------------------------------------------------------------------------------------------------
{
  ok('a home waypoint is saved as before: { x, z } only', JSON.stringify(R.markWaypoint(120.5, -40, 'home', { x: 0, z: 0 })) === '{"x":120.5,"z":-40}');
  ok('a home waypoint reads where it was saved, at home', JSON.stringify(R.waypointHere({ x: 120.5, z: -40 }, 'home', { x: 0, z: 0 })) === '{"x":120.5,"z":-40}');
  // set on the open sea, 60 km out on the way to the chain, with the origin standing on the boat
  const o1 = { x: -12 * STEP, z: 10 * STEP }, local = { x: 1800, z: -2600 };
  const w = R.markWaypoint(local.x, local.z, 'open', o1);
  ok('one set on the open sea carries its region, origin mark and global place', w.region === 'open' && w.ox === -12 && w.oz === 10 && w.gx === o1.x + local.x && w.gz === o1.z + local.z);
  const o2 = { x: o1.x - 2 * STEP, z: o1.z + STEP };   // the boat sails on and the origin shifts twice west, once south
  const p = R.waypointHere(w, 'open', o2);
  ok('after the origin shifts it still marks the same water', p && p.x + o2.x === w.gx && p.z + o2.z === w.gz, JSON.stringify(p));
  const legacy = { x: local.x, z: local.z, region: 'open' };   // the old save shape: no mark
  const q = R.waypointHere(legacy, 'open', o2);
  ok('(without the mark it drifted by the shift: the BACKLOG gap)', q && q.x + o2.x !== w.gx);
  ok('it survives a save (JSON) and the migration\'s copy', (() => { const s = JSON.parse(JSON.stringify({ ...w, region: w.region })); const r = R.waypointHere(s, 'open', o2); return r && r.x === p.x && r.z === p.z; })());
  const gate = CORAL.approaches[0], wc = { x: gate.x, z: gate.z, region: 'coral', gx: CORAL.at.x + gate.x, gz: CORAL.at.z + gate.z };   // as the planner sets it
  const fromSea = R.waypointHere(wc, 'open', o2), inCoral = R.waypointHere(wc, 'coral', CORAL.at), atHome = R.waypointHere(wc, 'home', { x: 0, z: 0 });
  ok('the planner\'s waypoint at the Gate points at the same water from the open sea, from home and inside the chain', fromSea.x + o2.x === wc.gx && atHome.x === wc.gx && inCoral.x === gate.x && inCoral.z === gate.z);
  const homeWp = { x: 300, z: -200, region: 'home' };
  ok('a home waypoint seen from the open sea is at its home place', (() => { const r = R.waypointHere(homeWp, 'open', o2); return r.x === 300 - o2.x && r.z === -200 - o2.z; })());
  ok('a region\'s own waypoint with no mark reads as saved there (its origin is its own place)', (() => { const r = R.waypointHere({ x: 5, z: 6, region: 'coral' }, 'coral', CORAL.at); return r.x === 5 && r.z === 6 && R.waypointHere({ x: 5, z: 6, region: 'coral' }, 'open', o2) === null; })());
  // voyage.js: the destination of a waypoint set at sea is its global place
  const { createVoyage } = await import('../../voyage.js').catch(() => ({}));
  ok('voyage.js reads gx, gz first (source check: one line, before the region rule)', /if \(Number\.isFinite\(wp\.gx\) && Number\.isFinite\(wp\.gz\)\) return \{ x: wp\.gx, z: wp\.gz \};/.test((await import('node:fs')).readFileSync(new URL('../../voyage.js', import.meta.url), 'utf8')) && typeof createVoyage === 'function');
}

// ---- 5. the landfall cue ----------------------------------------------------------------------------------------------------------
{
  const { createEncounters, landDistance, loadFarLand, LAND_SIGNS, SEA_KINDS } = await import('../../encounters.js');
  await loadFarLand();
  setRegion(OPEN);
  /** The real encounters.js with stand-ins, on the open sea at global (gx, gz): the origin stands on the nearest 4096 m step. */
  function rig(gx, gz, hour = 10) {
    shiftTo(Math.round(gx / STEP) * STEP, Math.round(gz / STEP) * STEP);
    const x = gx - ORIGIN.x, z = gz - ORIGIN.z;
    const state = createGameState(); state.newGame(); state.g.time = DAY_SECONDS * hour / 24; state.g.voyage = { seed: 31, stores: { water: 4, food: 4 }, sea: 1 };
    const scene = new THREE.Scene(), said = [];
    const player = { mode: 'helm', position: new THREE.Vector3(x, 0, z), prompt: '', say: (t) => said.push(t) };
    const boat = { position: new THREE.Vector3(x, 0, z), speed: 3, heading: 0 };
    const enc = createEncounters({ scene, world: { groundAt: () => -1500 }, ocean: { heightAt: () => 0 }, camera: new THREE.PerspectiveCamera(60, 1.6, 0.1, 5000), player, boat, state });
    let t = 0;
    const step = (secs, dt = 0.5) => { for (let i = 0; i < secs / dt; i++) { t += dt; enc.update(dt, t); } };
    return { state, enc, said, step, x, z, boat };
  }
  // the chain's nearest shore from a point (global metres), from the package itself
  const shore = (gx, gz) => Math.min(...CORAL.atlas.islands.map((I) => Math.hypot(gx - CORAL.at.x - I.x, gz - CORAL.at.z - I.z) - I.r));
  const nearG = { x: CORAL.at.x + 20000, z: CORAL.at.z - 6000 }, midG = { x: CORAL.at.x / 2, z: CORAL.at.z / 2 };
  ok('20 km east of the chain its islands are land within reach', (() => { const a = rig(nearG.x, nearG.z); const d = landDistance(a.x, a.z); a.enc.dispose(); return Math.abs(d - shore(nearG.x, nearG.z)) < 1 && d < LAND_SIGNS; })());
  ok('mid-ocean, half way from home, no land is within reach', (() => { const a = rig(midG.x, midG.z); const d = landDistance(a.x, a.z); a.enc.dispose(); return d > LAND_SIGNS; })());
  {
    const a = rig(nearG.x, nearG.z);
    ok('coconuts can be forced near the chain', a.enc.force('coconuts') && a.enc.seaActive().includes('coconuts'));
    const E = a.enc.get('coconuts');
    const I = CORAL.atlas.islands.reduce((b, J) => (shore(nearG.x, nearG.z) === Math.hypot(nearG.x - CORAL.at.x - J.x, nearG.z - CORAL.at.z - J.z) - J.r ? J : b), null);
    const want = (Math.atan2(CORAL.at.x + I.x - nearG.x, -(CORAL.at.z + I.z - nearG.z)) * 180 / Math.PI + 360) % 360;
    ok('they point at the nearest island of the chain', Math.abs(((E.bearing - want + 540) % 360) - 180) <= 1, `${E.bearing} vs ${want.toFixed(1)} (${I.name})`);
    a.step(1);
    const line = a.said.at(-1) || '';
    ok('said against the bow, never as a compass point', /^Green coconuts are drifting past, not long in the water\. Land lies (right ahead|astern|off your (port|starboard) (bow|quarter)|on your (port|starboard) beam)\.$/.test(line) && !/north|south|east|west/i.test(line), line);
    for (let i = 0; i < 600 && a.enc.active.includes('coconuts'); i++) a.step(0.5);
    ok('they drift astern and it ends, pointed', !a.enc.active.includes('coconuts'));
    ok('birds can be forced there too, toward the same land', a.enc.force('landbirds') && Math.abs(((a.enc.get('landbirds').bearing - want + 540) % 360) - 180) <= 1);
    a.enc.dispose();
  }
  ok('mid-ocean neither can be forced (no land within reach)', (() => { const a = rig(midG.x, midG.z); const r = !a.enc.force('coconuts') && !a.enc.force('landbirds'); a.enc.dispose(); return r; })());
  /** Kinds that start over `checks` encounter checks at a place, the clock running through the day. */
  function run(g, checks, seed) {
    const a = rig(g.x, g.z); a.enc.seaSeed(seed);
    const real = Math.random; let s = seed; Math.random = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
    const n = {};
    try { for (let i = 0; i < checks; i++) { a.state.g.time = (DAY_SECONDS * 0.25 + i * 37) % DAY_SECONDS; const was = new Set(a.enc.active); a.step(4); for (const id of a.enc.active) if (!was.has(id)) n[id] = (n[id] || 0) + 1; } } finally { Math.random = real; a.enc.dispose(); }
    return n;
  }
  const mid = run(midG, 3000, 5), near = run(nearG, 3000, 5);
  ok('mid-ocean over 3000 checks no coconuts and no land birds', !mid.coconuts && !mid.landbirds && Object.keys(mid).length > 0, JSON.stringify(mid));
  ok('20 km off the chain over 3000 checks the coconuts come (and other open-sea kinds still do)', near.coconuts >= 3 && Object.keys(near).some((k) => k !== 'coconuts' && k !== 'landbirds'), JSON.stringify(near));
  ok('the coconuts are an open-sea kind, only on a voyage', SEA_KINDS.coconuts.region === '*' && !SEA_KINDS.coconuts.cond({ voyage: false, hour: 10, storm: 0, onBoat: true, land: 9000 }) && SEA_KINDS.coconuts.cond({ voyage: true, hour: 10, storm: 0, onBoat: true, land: 9000 }));
  shiftTo(0, 0); setRegion(HOME);
  ok('at home the land is the home sea\'s islands, as before', landDistance(0, 0) === Math.max(0, Math.min(...HOME.atlas.islands.map((I) => Math.hypot(I.x, I.z) - (I.r || 0)))));
}

ok('the test leaves the world at home with the origin at zero', REGION.id === 'home' && ORIGIN.x === 0 && ORIGIN.z === 0);
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
