// The voyage north and back (Phase 13 task 3.1), node only:
//   node --import ./tests/zone/on-index.mjs tests/voyage/farsea-north.mjs
// 1. Hearing of it: Old Tam (the real town.js on the home sea's own ground, a real game state) does not know of the cold north before
//    day 10; from then he tells it first, after the coral chain when both are untold. Hearing it puts the north on the world chart and
//    the planner offers the package's approaches, Ravenhithe among them, about 130 km north.
// 2. Its chart (charts.js): bought with coins, it charts the north; the market's line names the coast, the chain's line is as before.
// 3. Coming into the north charts it, and from there the planner offers the way home: the home sea's harbours and the islands the
//    save has found at home, never the north's own islands under the home sea's name (they were, before this task).
// 4. The compass shows the map's waypoint, a far region's included; without a map it shows a home waypoint only, as before.
// 5. The landfall signs of a cold coast: near the north, ice drifting from land and puffins point at it, the sea turns cold once on a
//    voyage bound there, and no coconuts drift from it; near the coral chain and mid-ocean none of the cold signs comes.
import '../region/as-made.mjs';   // the far seas as they were made, each beyond the open sea (the one sea's own planner and chart: tests/oneworld, tests/map)
import * as THREE from 'three';
import { createGameState, DAY_SECONDS } from '../../state.js';
import * as R from '../../worldchart-rules.js';
import { setRegion, REGION } from '../../region.js';
import { ORIGIN, shiftTo, SHIFT_STEP } from '../../origin.js';
import HOME from '../../regions/home/region.js';
import OPEN from '../../regions/open/region.js';
import CORAL from '../../regions/coral/region.js';
import NORTH from '../../regions/north/region.js';
import { KNOWN } from '../../regions/loader.js';

let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); }, removeItem: (k) => { store.delete(k); }, key: (i) => [...store.keys()][i] ?? null, get length() { return store.size; } };
// a do-nothing page: any property of an element is another stand-in (town.js, worldchart.js and compass.js build on it)
const stub = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : stub()), apply: () => stub(), set: () => true });
globalThis.document = stub(); globalThis.window = globalThis; globalThis.addEventListener = () => {}; globalThis.removeEventListener = () => {};
globalThis.innerWidth = 1280; globalThis.innerHeight = 720; globalThis.devicePixelRatio = 1; globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
globalThis.__tw = { weather: { state: { storm: 0 } } };   // the weather encounters.js reads (calm)
globalThis.requestAnimationFrame = () => 0; globalThis.cancelAnimationFrame = () => {};
const until = async (fn, ms = 8000) => { const t0 = Date.now(); while (!fn() && Date.now() - t0 < ms) await new Promise((r) => setTimeout(r, 20)); return fn(); };
const { createWorldChart } = await import('../../worldchart.js');
const { buyChart, chartById, chartBlurb, CHARTS } = await import('../../charts.js');
const STEP = SHIFT_STEP, K = KNOWN.find((k) => k.id === 'north');
const GULL = HOME.atlas.islands.find((I) => I.id === 'cliffs');
setRegion(HOME);

ok('the loader knows the north where its package stands', K && K.at.x === NORTH.at.x && K.at.z === NORTH.at.z && !K.dev);
const approachKeys = NORTH.approaches.map((a) => `north:${a.id}`);
const RAVEN = NORTH.approaches.find((a) => a.id === 'ravenhithe');
ok('the package has an approach at Ravenhithe', !!RAVEN);

// ---- 1. Old Tam's rumour ---------------------------------------------------------------------------------------------------------
{
  const { W } = await import('../layout/world-node.mjs');   // the home sea's own ground, for the town
  const st = createGameState(); st.newGame(); st.g.money = 500; st.g.day = 9;
  const state = new Proxy(st, { get: (t, k) => (k in t ? t[k] : stub()) });
  const chart = createWorldChart({ state: st, boat: { position: { x: 0, z: 0 } } });
  const { createTown, FAR_RUMOURS } = await import('../../town.js');
  const town = createTown({ scene: new THREE.Scene(), world: W, state, player: stub(), boat: { position: new THREE.Vector3(), heading: 0 }, camera: new THREE.PerspectiveCamera(), cam: null, net: null, get: () => null });
  const far = (id) => town.rumours().find((r) => r.region === id);
  ok('the tavern has a rumour of the cold north, after the chain\'s', FAR_RUMOURS.map((F) => F.region).join() === 'coral,north');
  ok('before day 10 Tam has not heard of the north (the home rumours are as they were)', !far('north') && !!far('coral'));
  const h9 = town.hearRumour();
  ok('on day 9 he tells of the chain first, as before', h9.ok && h9.rumour.region === 'coral', h9.ok ? h9.rumour.id : h9.reason);
  st.g.day = 10;
  const F = far('north');
  const km = Math.round(Math.hypot(K.at.x - GULL.x, K.at.z - GULL.z) / 10000) * 10;
  ok('from day 10 the north is in the pool, told first, naming the real distance and direction from Gullhaven', !!F && F.timely && F.src === 'farsea' && F.text.includes(`went north once, about ${km} km, to a cold coast`), F && F.text);
  console.log('    rumour: ' + (F && F.text));
  const h = town.hearRumour();
  ok('on day 10 Old Tam tells of the north', h.ok && h.rumour.region === 'north', h.ok ? h.rumour.id : h.reason);
  ok('hearing it puts the north on the world chart as heard of, at once', R.regionState(st.g.chart, 'north') === 'heard' && st.g.chart.regions.north.at.x === NORTH.at.x && st.g.chart.regions.north.at.z === NORTH.at.z);
  await until(() => chart.destinations().filter((d) => d.region === 'north').length === NORTH.approaches.length);
  const ds = chart.destinations().filter((d) => d.region === 'north');
  ok('then the planner offers every approach of the package, Ravenhithe among them', ds.map((d) => d.key).join() === approachKeys.join() && ds.every((d) => d.name.endsWith(NORTH.name) && d.x === NORTH.at.x + d.local.x && d.z === NORTH.at.z + d.local.z), ds.map((d) => d.name).join(' | '));
  chart.open(); const p = chart.plan('north:ravenhithe'); chart.close();
  ok('a plan from home to Ravenhithe is about 130 km, bearing a little east of north', p && Math.abs(p.metres - Math.hypot(NORTH.at.x + RAVEN.x, NORTH.at.z + RAVEN.z)) < 1 && p.metres > 125000 && p.metres < 136000 && p.bearing > 2 && p.bearing < 15, p && `${Math.round(p.metres / 1000)} km, ${Math.round(p.bearing)}°, ${p.need.food} food`);
  ok('once heard, the rumour leaves the pool', !far('north'));
  // Saved here, before the second game below: that one saves over the same key, and since the two-tabs guard (state.js otherTabSaved) a game
  // then leaves another's save alone, so st.save() after it wrote nothing and this check read the second game's chart.
  st.save(); const st3 = createGameState(); st3.load();
  ok('a save keeps the north on the chart with its approaches', R.regionState(st3.g.chart, 'north') === 'heard' && (st3.g.chart.regions.north.approaches || []).length === NORTH.approaches.length);
  { const st2 = createGameState(); st2.newGame(); st2.g.day = 12; st2.g.money = 50;
    const town2 = createTown({ scene: new THREE.Scene(), world: W, state: new Proxy(st2, { get: (t, k) => (k in t ? t[k] : stub()) }), player: stub(), boat: { position: new THREE.Vector3(), heading: 0 }, camera: new THREE.PerspectiveCamera(), cam: null, net: null, get: () => null });
    const a = town2.hearRumour(); st2.g.day = 13; const b = town2.hearRumour();
    ok('with both untold, the chain comes first and the north the next day', a.ok && b.ok && a.rumour.region === 'coral' && b.rumour.region === 'north', `${a.ok && a.rumour.id} then ${b.ok && b.rumour.id}`); }
}

// ---- 2. the chart for sale -------------------------------------------------------------------------------------------------------
{
  const st = createGameState(); st.newGame(); st.g.money = 1000;
  const chart = createWorldChart({ state: st, boat: { position: { x: 0, z: 0 } } });
  const c = chartById('farnorth');
  ok('the market sells a chart of the cold north', !!c && c.region === 'north' && CHARTS.includes(c) && c.price > 0 && c.name === 'Chart of the cold north');
  ok('its line names the distance, the direction and the coast', chartBlurb(c) === 'A far sea about 130 km north of the dock, beyond the open water. It puts the whole coast on your world chart.', chartBlurb(c));
  ok('the chain\'s line is as before', chartBlurb(chartById('farcoral')) === 'A far sea about 120 km south-west of the dock, beyond the open water. It puts the whole chain on your world chart.', chartBlurb(chartById('farcoral')));
  ok('too little money: the reason names the price and the purse', (() => { st.g.money = 10; const r = buyChart(st, 'farnorth'); st.g.money = 1000; return !r.ok && r.reason === `Not enough money: it costs ${c.price} coins and you have 10.`; })());
  const r = buyChart(st, 'farnorth');
  ok('buying it puts the north on the world chart as charted, and only the north', r.ok && R.regionState(st.g.chart, 'north') === 'charted' && R.regionState(st.g.chart, 'coral') === 'unknown' && st.g.money === 1000 - c.price);
  await until(() => chart.destinations().filter((d) => d.region === 'north').length === NORTH.approaches.length);
  ok('and the planner offers its approaches', chart.destinations().filter((d) => d.region === 'north').map((d) => d.key).join() === approachKeys.join());
  ok('a save that owns the chart puts the north on a chart made after it', (() => {
    const s3 = createGameState(); s3.newGame(); s3.g.charts = ['farnorth']; createWorldChart({ state: s3, boat: { position: { x: 0, z: 0 } } });
    return R.regionState(s3.g.chart, 'north') === 'charted'; })());
}

// ---- 3. coming into the north, and the way home from there -------------------------------------------------------------------------
{
  const st = createGameState(); st.newGame();
  st.g.explored = 'e2:50:8000:0;i=atoll.cays;z=';   // a home fog that found the atoll and the cays (map.js's save string)
  const foundHere = { list: [] };
  const map = { bounds: { minX: -8000, maxX: 8000, minZ: -8000, maxZ: 8000 }, get foundIslands() { return foundHere.list; }, root: null, open() { return true; }, close() {}, isOpen: false };
  const chart = createWorldChart({ state: st, map, boat: { position: { x: 0, z: 0 } } });
  foundHere.list = HOME.atlas.islands.filter((I) => ['home', 'cliffs', 'atoll'].includes(I.id));   // at home: the map's found islands, as before
  const atHome = chart.destinations().filter((d) => d.region === 'home').map((d) => d.key).join();
  ok('at home the home harbours are the map\'s found islands, as before', atHome === 'home:home,home:atoll,home:cliffs', atHome);
  setRegion(OPEN); setRegion(NORTH);
  foundHere.list = NORTH.atlas.islands.slice();   // in the north the map's found islands are the north's
  ok('coming into the north charts it, with its approaches', R.regionState(st.g.chart, 'north') === 'charted' && st.g.chart.regions.north.approaches.length === NORTH.approaches.length);
  const home = chart.destinations().filter((d) => d.region === 'home');
  const want = ['home:home', 'home:cliffs', 'home:atoll', 'home:cays'];
  ok('from the north the planner offers the home harbours and the islands found at home', home.map((d) => d.key).join() === want.join(), home.map((d) => d.name).join(' | '));
  ok('none of them is one of the north\'s islands, and each is at its home place', home.every((d) => !NORTH.atlas.islands.some((I) => I.id === d.local.id || d.name.startsWith(I.name)) && HOME.atlas.islands.some((I) => I.x === d.x && I.z === d.z)));
  const gull = home.find((d) => d.key === 'home:cliffs');
  ok('Gullhaven is among them, named', !!gull && gull.name === 'Gullhaven, The home sea');
  { st.g.explored = null; const h2 = chart.destinations().filter((d) => d.region === 'home').map((d) => d.key).join(); st.g.explored = 'e2:50:8000:0;i=atoll.cays;z=';
    ok('a save with no home fog still has the way home (the Key and Gullhaven)', h2 === 'home:home,home:cliffs', h2); }
  // the origin stands on the north (the loader moved it there); the save's origin is still the one of the last save (home's)
  st.g.world = { ...(st.g.world || {}), origin: { ix: 0, iz: 0 } }; shiftTo(NORTH.at.x, NORTH.at.z);
  chart.open(); const p = chart.plan('home:cliffs'); chart.close();
  ok('a plan from the north home to Gullhaven is about 130 km, bearing south, from where she is now (not the last save\'s origin)', p && p.metres > 120000 && p.metres < 140000 && p.bearing > 180 && p.bearing < 195, p && `${Math.round(p.metres / 1000)} km, ${Math.round(p.bearing)}°`);
  shiftTo(0, 0);
  setRegion(HOME);
  ok('home and the open sea are never written as regions', !st.g.chart.regions.home && !st.g.chart.regions.open);
}

// ---- 4. the compass shows a far waypoint --------------------------------------------------------------------------------------------
{
  const { createCompass } = await import('../../compass.js');
  const st = createGameState(); st.newGame();
  const wpRaven = { x: RAVEN.x, z: RAVEN.z, region: 'north', gx: NORTH.at.x + RAVEN.x, gz: NORTH.at.z + RAVEN.z };   // as the planner sets it
  const camera = new THREE.PerspectiveCamera(); camera.lookAt(0, 0, -1);   // looking north
  const boat = { position: new THREE.Vector3(0, 0, 0), heading: Math.PI };
  const player = { mode: 'helm', position: boat.position };
  const ocean = { wind: { dir: 0, speed: 5 } };
  const map = { isOpen: false, foundIslands: [], get waypoint() { const p = R.waypointHere(st.g.waypoint, REGION.id, ORIGIN); return p ? { x: p.x, z: p.z } : null; } };
  const C = createCompass({ camera, boat, player, ocean, state: st, map });
  st.g.waypoint = wpRaven; C.update(0.1);
  const W1 = C.debug.waypoint;
  ok('at home the compass shows the planner\'s waypoint at Ravenhithe: about 130 km, a little east of north', W1 && Math.abs(W1.dist - Math.hypot(wpRaven.gx, wpRaven.gz)) < 1 && W1.bearing > 2 && W1.bearing < 15 && W1.region === 'north', JSON.stringify(W1));
  shiftTo(8 * STEP, -16 * STEP); setRegion(OPEN); boat.position.set(100, 0, -200); C.update(0.1);
  const W2 = C.debug.waypoint, g2 = { x: 8 * STEP + 100, z: -16 * STEP - 200 };
  ok('on the open sea, after the origin moved, it still points at the same water', W2 && Math.abs(W2.dist - Math.hypot(wpRaven.gx - g2.x, wpRaven.gz - g2.z)) < 1, JSON.stringify(W2));
  st.g.waypoint = { x: 300, z: -200 }; C.update(0.1);
  const W3 = C.debug.waypoint;
  ok('a home waypoint seen from the open sea is at its home place', W3 && Math.abs(W3.dist - Math.hypot(300 - g2.x, -200 - g2.z)) < 1 && W3.region === 'home', JSON.stringify(W3));
  shiftTo(0, 0); setRegion(HOME); boat.position.set(0, 0, 0);
  const C0 = createCompass({ camera, boat, player, ocean, state: st });   // no map: as before
  st.g.waypoint = { x: 300, z: -400 }; C0.update(0.1);
  ok('without a map a home waypoint shows as before', C0.debug.waypoint && Math.abs(C0.debug.waypoint.dist - 500) < 1e-6);
  st.g.waypoint = wpRaven; boat.position.set(1, 0, 0); C0.update(0.1);
  ok('without a map a far waypoint is not shown (as before)', C0.debug.waypoint === null);
}

// ---- 5. the landfall signs of a cold coast ----------------------------------------------------------------------------------------
{
  const { createEncounters, landDistance, landNear, loadFarLand, LAND_SIGNS, SEA_KINDS, coldPkg } = await import('../../encounters.js');
  await loadFarLand();
  ok('only the north is a cold coast (home, the open sea and the chain set no cold water)', coldPkg(NORTH) && !coldPkg(HOME) && !coldPkg(OPEN) && !coldPkg(CORAL));
  setRegion(OPEN);
  function rig(gx, gz, hour = 10, to = 'north') {
    shiftTo(Math.round(gx / STEP) * STEP, Math.round(gz / STEP) * STEP);
    const x = gx - ORIGIN.x, z = gz - ORIGIN.z;
    const state = createGameState(); state.newGame(); state.g.time = DAY_SECONDS * hour / 24; state.g.voyage = { seed: 31, stores: { water: 4, food: 4 }, sea: 1, from: 'home', to };
    const scene = new THREE.Scene(), said = [];
    const player = { mode: 'helm', position: new THREE.Vector3(x, 0, z), prompt: '', say: (t) => said.push(t) };
    const boat = { position: new THREE.Vector3(x, 0, z), speed: 3, heading: Math.PI };
    const enc = createEncounters({ scene, world: { groundAt: () => -1500 }, ocean: { heightAt: () => 0 }, camera: new THREE.PerspectiveCamera(60, 1.6, 0.1, 5000), player, boat, state });
    let t = 0;
    const step = (secs, dt = 0.5) => { for (let i = 0; i < secs / dt; i++) { t += dt; enc.update(dt, t); } };
    return { state, enc, said, step, x, z, boat };
  }
  const shore = (gx, gz) => Math.min(...NORTH.atlas.islands.map((I) => Math.hypot(gx - NORTH.at.x - I.x, gz - NORTH.at.z - I.z) - I.r));
  const nearG = { x: NORTH.at.x - 4000, z: NORTH.at.z + 26000 };   // on the way up from home, south of the Skerries
  const coralG = { x: CORAL.at.x + 20000, z: CORAL.at.z - 6000 }, midG = { x: NORTH.at.x / 2, z: NORTH.at.z / 2 };
  ok('south of the Skerries the north\'s islands are cold land within reach', (() => { const a = rig(nearG.x, nearG.z); const L = landNear(a.x, a.z); a.enc.dispose(); return Math.abs(L.d - shore(nearG.x, nearG.z)) < 1 && L.d < LAND_SIGNS && L.cold && L.region === 'north' && L.d === landDistance(a.x, a.z); })(), `${Math.round(shore(nearG.x, nearG.z))} m`);
  ok('off the chain the land is not cold, and mid-ocean there is none', (() => { const a = rig(coralG.x, coralG.z); const L = landNear(a.x, a.z); a.enc.dispose(); const b = rig(midG.x, midG.z); const M = landNear(b.x, b.z); b.enc.dispose(); return !L.cold && L.region === 'coral' && M.d > LAND_SIGNS; })());
  {
    const a = rig(nearG.x, nearG.z);
    ok('ice drifting from land can be forced near the north', a.enc.force('bergybits') && a.enc.seaActive().includes('bergybits'));
    const E = a.enc.get('bergybits');
    const I = NORTH.atlas.islands.reduce((b, J) => (shore(nearG.x, nearG.z) === Math.hypot(nearG.x - NORTH.at.x - J.x, nearG.z - NORTH.at.z - J.z) - J.r ? J : b), null);
    const want = (Math.atan2(NORTH.at.x + I.x - nearG.x, -(NORTH.at.z + I.z - nearG.z)) * 180 / Math.PI + 360) % 360;
    ok('it points at the nearest island of the north', Math.abs(((E.bearing - want + 540) % 360) - 180) <= 1, `${E.bearing} vs ${want.toFixed(1)} (${I.name})`);
    for (let i = 0; i < 40 && !a.said.length; i++) a.step(0.5);
    const line = a.said.at(-1) || '';
    ok('said against the bow, never as a compass point', /^Bergy bits are drifting past, lumps of glacier ice riding low in the water\. Land lies (right ahead|astern|off your (port|starboard) (bow|quarter)|on your (port|starboard) beam)\.$/.test(line) && !/north|south|east|west/i.test(line), line);
    for (let i = 0; i < 800 && a.enc.active.includes('bergybits'); i++) a.step(0.5);
    ok('the ice is left astern and it ends, pointed', !a.enc.active.includes('bergybits') && E.outcome === 'pointed');
    a.said.length = 0;
    ok('the birds there are puffins, toward the same land', a.enc.force('landbirds') && Math.abs(((a.enc.get('landbirds').bearing - want + 540) % 360) - 180) <= 1);
    a.step(1);
    ok('and they say so', /^Puffins are flying low and straight (right ahead|astern|off your (port|starboard) (bow|quarter)|on your (port|starboard) beam), their beaks full of fish\. Land lies that way\.$/.test(a.said.at(-1) || ''), a.said.at(-1));
    a.enc.stop(); a.said.length = 0;
    ok('the sea turning cold can be forced, and says so', a.enc.force('seacold') && (a.step(1), a.said.at(-1) === 'The water over the side has turned cold enough to ache, and the air with it. A cold coast is not far off.'), a.said.at(-1));
    a.enc.dispose();
  }
  ok('off the chain the birds are land birds, as before', (() => { const a = rig(coralG.x, coralG.z); a.enc.force('landbirds'); a.step(1); const l = a.said.at(-1) || ''; a.enc.dispose(); return /^Land birds are flying low and straight /.test(l); })());
  /** Kinds that start over `checks` encounter checks at a place, the clock running through the day. */
  function run(g, checks, seed, to = 'north') {
    const a = rig(g.x, g.z, 10, to); a.enc.seaSeed(seed);
    const real = Math.random; let s = seed; Math.random = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
    const n = {};
    try { for (let i = 0; i < checks; i++) { a.state.g.time = (DAY_SECONDS * 0.25 + i * 37) % DAY_SECONDS; const was = new Set(a.enc.active); a.step(4); for (const id of a.enc.active) if (!was.has(id)) n[id] = (n[id] || 0) + 1; } } finally { Math.random = real; a.enc.dispose(); }
    return n;
  }
  const north = run(nearG, 3000, 5), away = run(nearG, 3000, 5, 'home'), coral = run(coralG, 3000, 5), mid = run(midG, 3000, 5);
  ok('near the north over 3000 checks the ice comes, the sea turns cold once and no coconuts drift', north.bergybits >= 3 && north.seacold === 1 && !north.coconuts && Object.keys(north).some((k) => !['bergybits', 'seacold', 'landbirds'].includes(k)), JSON.stringify(north));
  ok('sailing away from the north (bound home) the sea does not "turn cold"', !away.seacold && away.bergybits >= 1, JSON.stringify(away));
  ok('near the chain and mid-ocean no cold sign comes', !coral.bergybits && !coral.seacold && !mid.bergybits && !mid.seacold && coral.coconuts >= 1, `${JSON.stringify(coral)} ${JSON.stringify(mid)}`);
  ok('the cold signs are open-sea kinds, only on a voyage and only near a cold shore', ['bergybits', 'seacold'].every((id) => SEA_KINDS[id].region === '*')
    && !SEA_KINDS.bergybits.cond({ voyage: true, hour: 10, storm: 0, onBoat: true, land: 9000, landCold: false }) && SEA_KINDS.bergybits.cond({ voyage: true, hour: 10, storm: 0, onBoat: true, land: 9000, landCold: true })
    && !SEA_KINDS.bergybits.cond({ voyage: false, hour: 10, storm: 0, onBoat: true, land: 9000, landCold: true })
    && !SEA_KINDS.coconuts.cond({ voyage: true, hour: 10, storm: 0, onBoat: true, land: 9000, landCold: true }) && SEA_KINDS.coconuts.cond({ voyage: true, hour: 10, storm: 0, onBoat: true, land: 9000 }));
  shiftTo(0, 0); setRegion(HOME);
}

ok('the test leaves the world at home with the origin at zero', REGION.id === 'home' && ORIGIN.x === 0 && ORIGIN.z === 0);
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
