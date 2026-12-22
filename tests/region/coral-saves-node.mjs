// Save and load in the far coral chain (Phase 12 task 3.2). Node only, a few seconds:
//   node --import ./tests/zone/on-index.mjs tests/region/coral-saves-node.mjs
// 1. What the chain adds to a save survives a save and a load through the real state.js and save-migrate.js, and reads back the
//    same through the owners' own cleaners: the stall's record (state.g.regionTrade.coral: its stock and prices at the same game
//    time), the dishes the villagers taught (state.g.cook.known, cooking.js cleanCook), the discs found (state.g.discs), the
//    Helford's finds and pages (state.g.found '<wreck id>/<point id>'), the reef stones read (state.g.found 'coral-stones/<id>',
//    task 2.6; with regions/coral/stones.js present its thread reads them back), far coral fish and wreck loot in the bag. Village
//    goodwill: the village keeps none on main (village.js counts talks for the session only), so there is nothing to save.
// 2. The committed fixture tests/saves/fixtures/history/v3-coral.json (a version 3 save made at Brightwater) loads unchanged, with
//    no version step: every field the chain added defaults (a save without them loads as an empty stall, the starting cookbook,
//    no discs and nothing found).
// 3. The four places: saves made at the village (on foot), diving on the Blue Edge (the boat at the wall), at anchor mid-lagoon
//    and aboard (the helm, under way by the jetty) go back to the far coral chain through the real region loader with the origin
//    on the package's `at`, as index.html applyWorld does (enter(region, saved origin) before the boat is placed), and the ground
//    the place is judged on answers at once: on land at the village (applyWorld keeps an on-foot save on foot where the ground is
//    above -0.75 m), water deep enough for the boat at the other three (a save made in the water resumes at the helm, as at home).
// 4. The coral wreck's own loot has its price in the market's table from the start (catch.js), so after a reload it does not sell at
//    the fallback price until the region is loaded again (the gap task 1.7 left).
import './as-made.mjs';
import { register } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
register('../ship/hooks.mjs', import.meta.url);

let fails = 0;
const ok = (name, cond, why = '') => { if (!cond) fails++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + why}`); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); }, removeItem: (k) => { store.delete(k); } };

const { createGameState, SAVE_VERSION } = await import('../../state.js');
const { migrateSave } = await import('../../save-migrate.js');
const T = await import('../../regions/coral/trade.js');
const K = await import('../../cooking.js');
const { default: P } = await import('../../regions/coral/region.js');
const LY = await import('../../regions/coral/layout.js');
const RA = await import('../../regions/coral/islands/ringatoll.js');
const V = await import('../../regions/coral/village.js');
const { DISCS: CORAL_DISCS } = await import('../../regions/coral/discs.js');
const { WRECK } = await import('../../regions/coral/wreck.js');
const { FAR_CORAL } = await import('../../species/index.js');
const { PRICES } = await import('../../market.js');
const STONES = new URL('../../regions/coral/stones.js', import.meta.url);

const RW = P.atlas.islands.find((I) => I.kind === 'ringatoll'), plan = V.villagePlan(RW, RA.shape(RW).height);
const at = { ix: Math.round(P.at.x / 4096), iz: Math.round(P.at.z / 4096) };
ok('the chain\'s `at` is whole 4096 m steps, so a save\'s origin there is exact', at.ix * 4096 === P.at.x && at.iz * 4096 === P.at.z, JSON.stringify(P.at));

// ---- the places a save is made (region-local metres, from the package) ----
const wall = LY.SITES.wall, lagoon = LY.SITES.lagoon, je = plan.jetty.end;
// A wall dive: the boat anchored on the terrace behind the Edge (the first water past 26 m out from the crest; an anchor holds to
// 40 m, ocean.js ANCHOR_DEPTH), the diver out over the face where the bottom is past 80 m.
let terrace = LY.crestX(wall.z); while (P.seabed(terrace, wall.z) > -26) terrace += 2;
let face = terrace; while (P.seabed(face, wall.z) > -80) face += 2;
const PLACES = {
  village: { boat: { x: je.x + 9, z: je.z, heading: 1.1, anchor: 1, reef: 0 }, player: { mode: 'walk', x: plan.centre.x, z: plan.centre.z } },
  wall:    { boat: { x: terrace, z: wall.z, heading: 2.3, anchor: 1, reef: 2 }, player: { mode: 'walk', x: face, z: wall.z - 4 } },   // (writeWorld saves a diver as 'walk')
  lagoon:  { boat: { x: lagoon.x + 300, z: lagoon.z - 200, heading: 0.4, anchor: 1, reef: 0 }, player: { mode: 'helm', x: lagoon.x + 300, z: lagoon.z - 200 } },
  aboard:  { boat: { x: je.x + 40, z: je.z + 25, heading: -0.7, anchor: 0, reef: 1 }, player: { mode: 'helm', x: je.x + 40, z: je.z + 25 } },
};
const worldAt = (k) => ({ ...JSON.parse(JSON.stringify(PLACES[k])), region: 'coral', origin: { ...at } });

// ---- 1. a game played in the chain, saved and loaded ----
const S = createGameState();
S.g.money = 640; S.g.day = 12; S.g.time = 500;
const now = S.g.day + S.g.time / (20 * 60);
const stall = T.cleanStall(null);
T.applyStall(stall, 'taro', -7, now - 0.4); T.applyStall(stall, 'pearlshell', -2, now - 0.2); T.applyStall(stall, 'salt', 4, now - 0.1);
S.g.regionTrade = { coral: stall };
const cook = K.cleanCook(null), teachers = P.recipes.map((r) => r.teach).filter(Boolean);
for (const id of teachers.slice(0, 3)) K.learnFrom(cook, id);
S.g.cook = cook;
S.g.discs = { [CORAL_DISCS[0].id]: 9, [CORAL_DISCS[2].id]: 11 };
const stones = ['pass', 'count'].map((id) => `coral-stones/${id}`);
S.g.found = { 'place:temple': 3, 'coral-steamer/pearlshell': 10, 'coral-steamer/cashbox': 10, 'coral-steamer/manifest': 10, [stones[0]]: 11, [stones[1]]: 12 };
const far = FAR_CORAL[0];
S.g.bag = [{ id: 3, speciesId: far.id, name: far.name, length: 0.6, weight: 4.2, method: 'rod', caughtDay: 12, caughtTime: 400 },
  { id: 4, speciesId: 'loot-pandanusmat', name: 'Pandanus mat', length: 1.8, weight: 1.2, method: 'found', loot: true, caughtDay: 12, caughtTime: 450 }];
S.g.world = worldAt('village');
const before = JSON.parse(JSON.stringify(S.g));
const quote = (rec) => T.LINES.map((l) => [l.id, T.stockLeft(rec, l.id, now), T.stallQuote(rec, l.id, 1, S.g.day, now).total]);
const q0 = quote(stall);
ok('the game saves', S.save() === true);

const L2 = createGameState();
ok('and loads in a fresh game state', L2.load() === true && L2.g.version === SAVE_VERSION);
const g = L2.g;
ok('the stall\'s record is the one saved, and the stall reads it the same (cleanStall)', same(g.regionTrade, before.regionTrade) && same(T.cleanStall(g.regionTrade.coral), before.regionTrade.coral));
ok('its stock and prices are the same at the same game time', same(quote(g.regionTrade.coral), q0), JSON.stringify(quote(g.regionTrade.coral)));
ok(`the stall moved: taro and pearl shell bought out a little, salt sold (${q0.filter((r) => r[0] === 'taro')[0]})`, q0.find((r) => r[0] === 'taro')[1] < T.LINE.taro.stock);
const learnt = P.recipes.filter((r) => teachers.slice(0, 3).includes(r.teach)).map((r) => r.id);
ok(`the dishes the villagers taught stay in the cookbook (${learnt.join(', ')})`, learnt.length === 3 && learnt.every((id) => K.cleanCook(g.cook).known.includes(id)) && same(K.cleanCook(g.cook).known, before.cook.known));
ok('the discs found in the chain stay found', same(g.discs, before.discs));
ok('the Helford\'s finds and pages and the reef stones read stay in state.g.found', same(g.found, before.found));
ok('a far coral fish and a stall find stay in the bag with their ids', same(g.bag, before.bag));
ok('the place: region coral, the chain\'s origin, the boat and the player as saved', same(g.world, before.world));
ok('everything else is the same game', same({ ...g, savedAt: 0 }, { ...before, savedAt: 0 }));
if (existsSync(STONES)) {
  const { createThread } = await import(STONES.href); const { STORY } = await import('../../regions/coral/story.js');
  const th = createThread({ state: L2, story: STORY }), ids = STORY.stones.map((s) => s.id);
  const want = ids.filter((id) => g.found[`${STORY.thread}/${id}`]).length;
  ok(`task 2.6's thread reads the saved stones back (${th.count()[0]} of ${th.count()[1]})`, STORY.thread === 'coral-stones' && th.count()[0] === want && want === stones.filter((k) => ids.includes(k.split('/')[1])).length);
} else console.log('HOOK  regions/coral/stones.js is not on this branch (task 2.6): stones are checked as their saved keys, coral-stones/<id> in state.g.found');

// ---- 2. the committed fixture: a v3 save made at Brightwater ----
const FX = new URL('../saves/fixtures/history/v3-coral.json', import.meta.url);
if (process.env.TW_WRITE_CORAL_FIXTURE) { const { writeFileSync } = await import('node:fs'); writeFileSync(FX, JSON.stringify({ ...before, savedAt: undefined }, null, 1) + '\n'); console.log('wrote', FX.pathname); }   // (regenerate only on purpose)
const fx = JSON.parse(readFileSync(FX, 'utf8'));
{ const m = migrateSave(JSON.parse(JSON.stringify(fx)), createGameState().g);
  ok('v3-coral: loads as version 3 with no step, exactly as written', m && m.version === 3 && same(m, fx));
  store.clear(); store.set('tidewright.save.v1', JSON.stringify(fx));
  const F = createGameState(); ok('v3-coral: state.load takes it', F.load() === true);
  ok('v3-coral: in the chain at Brightwater, on foot', F.g.world.region === 'coral' && F.g.world.origin.ix === at.ix && F.g.world.origin.iz === at.iz && F.g.world.player.mode === 'walk');
  ok('v3-coral: the stall, cookbook, discs and finds are there', !!F.g.regionTrade.coral.mk.taro && F.g.cook.known.includes('snappercoconut') && F.g.discs.brightwater === 9 && F.g.found['coral-steamer/pearlshell'] === 10 && F.g.found['coral-stones/pass'] === 11); }
{ const sea = JSON.parse(readFileSync(new URL('../saves/fixtures/history/v3-sea.json', import.meta.url), 'utf8')), m = migrateSave(sea, createGameState().g);
  ok('a version 3 save from before the chain (v3-sea) loads with no step: each owner defaults its missing record (an empty stall, the starting cookbook, no discs)', m && !('regionTrade' in sea) && !('cook' in sea) && !('discs' in sea) && same(T.cleanStall(m.regionTrade && m.regionTrade.coral), { v: 1, mk: {} }) && same(K.cleanCook(m.cook).known, K.cleanCook(null).known) && !K.cleanCook(m.cook).known.includes('snappercoconut') && !m.discs); }

// ---- 3. the four places, through the region loader ----
const THREE = await import('three');
const { W } = await import('../layout/world-node.mjs');
const O = await import('../../origin.js');
const Rg = await import('../../region.js');
const { createRegionLoader } = await import('../../regions/loader.js');
const { createWarmer } = await import('../../prewarm.js');
let scene = W._tiles.group; while (scene.parent) scene = scene.parent;
const warmer = createWarmer({ renderer: { info: { programs: [] }, compile() {}, initTexture() {} }, scene, camera: new THREE.PerspectiveCamera() });
const L = createRegionLoader({ world: W, warmer });
ok('a coral save needs the package first (ready false until prefetch)', !L.ready('coral'));
await L.prefetch('coral');
ok('prefetch fetches the chain without crossing', L.ready('coral') && Rg.isHome());
const LAND = -0.75;   // index.html placeWorld: an on-foot save resumes on foot where the ground is above this
for (const k of Object.keys(PLACES)) {
  const w = worldAt(k), text = L.enter(w.region, w.origin.ix * 4096, w.origin.iz * 4096);
  const atOk = text === null && Rg.REGION.id === 'coral' && L.state === 'coral' && O.ORIGIN.x === P.at.x && O.ORIGIN.z === P.at.z && !O.AUTO_SHIFT.on;
  const gb = W.groundAt(w.boat.x, w.boat.z), gp = W.groundAt(w.player.x, w.player.z);
  if (k === 'village') ok(`at the village: the chain loaded on its \`at\`, and the green is land (${gp.toFixed(2)} m) so she resumes on foot; the boat lies off the jetty in ${(-gb).toFixed(1)} m`, atOk && gp > LAND && gb < -2.5, `${Rg.REGION.id} ${L.state} ${O.ORIGIN.x},${O.ORIGIN.z} ground ${gp} boat ${gb}`);
  if (k === 'wall') ok(`diving on the Blue Edge: the chain loaded, the boat on the terrace in ${(-gb).toFixed(0)} m (an anchor holds there), the diver out over the face (${gp.toFixed(0)} m) so she resumes at the helm`, atOk && gb < -20 && gb > -40 && gp < -80 && face - terrace < 200, `${gb} ${gp} ${terrace} ${face}`);
  if (k === 'lagoon') ok(`at anchor mid-lagoon: the chain loaded, ${(-gb).toFixed(1)} m under her (the lagoon is 15 to 30 m), the anchor saved down`, atOk && gb < -12 && gb > -32 && w.boat.anchor === 1, `${gb}`);
  if (k === 'aboard') ok(`aboard by the jetty: the chain loaded, ${(-gb).toFixed(1)} m under her, the anchor up and the reef as saved`, atOk && gb < -2.5 && w.boat.anchor === 0 && w.boat.reef === 1, `${gb}`);
}
// a second load of the same region keeps the frame (no shift, no second arrival)
{ const seq = O.ORIGIN.seq, arr = L.stats.arrivals; L.enter('coral', P.at.x, P.at.z); ok('a load in the chain while in the chain moves nothing', O.ORIGIN.seq === seq && L.stats.arrivals === arr && Rg.REGION.id === 'coral'); }
L.enter('home', 0, 0);
ok('and a home save after it is the home sea again, origin 0', Rg.isHome() && O.ORIGIN.x === 0 && O.ORIGIN.z === 0);

// ---- 4. the wreck's loot is priced before the region is loaded ----
const loot = Object.entries((WRECK && WRECK.loot) || {});
if (loot.length) ok(`the coral wreck's ${loot.length} own finds are priced in the market's table from the start`, loot.every(([id, Lt]) => PRICES['loot-' + id] && PRICES['loot-' + id].base === Lt.price), loot.map(([id]) => id + ' ' + JSON.stringify(PRICES['loot-' + id])).join(', '));
else console.log('HOOK  regions/coral/wreck.js has no loot of its own on this branch (task 2.6): catch.js prices it from the start once it has');
ok('the stall\'s finds sell at their own price at home', PRICES['loot-pandanusmat'] && PRICES['loot-pearlshell'] && PRICES['loot-pandanusmat'].base === T.FIND_PRICES['loot-pandanusmat'].base);

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
