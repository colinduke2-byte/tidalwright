// Save and load in the cold north (Phase 13 task 3.4). Node only, under a minute:
//   node --import ./tests/zone/on-index.mjs tests/region/north-saves-node.mjs
// 1. What the north adds to a save survives a save and a load through the real state.js and save-migrate.js, and reads back the
//    same through the owners' own cleaners and readers:
//      the town's stall (state.g.regionTrade.north: its stock and prices at the same game time), the dishes Ravenhithe's people taught
//      (state.g.cook.known), the cairns read (state.g.found 'north-cairns/<id>', read back by cairns.js createThread), the Kenwyn's
//      finds and pages (state.g.found 'north-trawler/<point id>') and her loot in the bag, the north's discs (state.g.discs), the cold
//      meter (state.g.cold, read back by coldwater.js createCold) and the drysuit (state.g.upgrades.drysuit), and the fjord boat
//      owned and sailed (state.g.yard, shipyard.js cleanYard) with where she lies (state.g.world).
//    Town goodwill: the town keeps none on main (town.js counts talks for the session only), so there is nothing to save.
// 2. The committed fixture tests/saves/fixtures/history/v3-north.json (a version 3 save made in Ravenhithe) loads unchanged, with no
//    version step: every field the north uses defaults (v3-sea and v3-coral, made before it, load as an empty north stall, no
//    cairns, no north discs, a warm player and no drysuit, and no fjord boat).
// 3. The four places: saves made in Ravenhithe on foot, diving on the Kenwyn (the boat anchored on the Sill above her), aboard the
//    fjord boat at the helm under way in the fjord, and aboard her in the pack ice go back to the north through the real region
//    loader with the origin on the package's `at`, as index.html applyWorld does, and the ground the place is judged on answers at
//    once: land at the town (an on-foot save resumes on foot above -0.75 m), water at the other three (a save in the water resumes
//    at the helm, as at home and in the coral chain). In the pack ice the floes come from the game clock and the shared day alone, so
//    the loaded game has the same floes in the same places round her as the saved one, none of them over her.
// 4. Co-op: a guest's trades go to the host's stall and never into the guest's own save; a guest's own north stall (from its own
//    solo play) comes back from its save unchanged (trade-ui.js stallRecord, as for the coral chain).
import './as-made.mjs';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
register('../ship/hooks.mjs', import.meta.url);

let fails = 0;
const ok = (name, cond, why = '') => { if (!cond) fails++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + why}`); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const t0 = performance.now();

const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); }, removeItem: (k) => { store.delete(k); } };

const THREE = await import('three');
const { createGameState, SAVE_VERSION, DAY_SECONDS } = await import('../../state.js');
const { migrateSave } = await import('../../save-migrate.js');
const { default: P } = await import('../../regions/north/region.js');
const LY = await import('../../regions/north/layout.js');
const T = await import('../../regions/north/trade.js');
const { TOWN } = await import('../../regions/north/town.js');
const { STORY } = await import('../../regions/north/story.js');
const { WRECK } = await import('../../regions/north/wreck.js');
const { DISCS: NORTH_DISCS } = await import('../../regions/north/discs.js');
const { createThread } = await import('../../regions/north/cairns.js');
const K = await import('../../cooking.js');
const CW = await import('../../coldwater.js');
const { TIERS, tierOf, cleanYard } = await import('../../shipyard.js');
const IC = await import('../../ice.js');
const { frameBudget } = await import('../../lod.js');

const FJ = tierOf('fjordboat'), FB = TIERS[FJ];
const F = LY.FJORD, WR = LY.WRECKS[0];
const at = { ix: Math.round(P.at.x / 4096), iz: Math.round(P.at.z / 4096) };
ok('the north\'s `at` is whole 4096 m steps, so a save\'s origin there is exact', at.ix * 4096 === P.at.x && at.iz * 4096 === P.at.z, JSON.stringify(P.at));
ok(`the fjord boat is a yard tier (${FJ}) built at Ravenhithe`, FJ > 0 && FB.regionYard === 'north');

// ---- the save's game clock, and the pack ice at it ----
const DAY = 14, TIME = 610;   // day 14, 12:12
const clockOf = (g) => (g.day - 1) * DAY_SECONDS + g.time;
function packAt(day, time) {   // the pack as a game on this save's clock has it (ice.js installIce, built through the ledger)
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(), st = { g: { day, time }, emit() {} };
  const sys = IC.installIce({ pkg: P, state: st, scene, camera }), PK = sys.pack.plan, m = F.at(5600, PK.leadU(5600));
  camera.position.set(m.x, 3, m.z);
  for (let i = 0; i < 4000 && !sys.pack.floes; i++) { frameBudget.begin(); sys.update(0); }
  return { sys, PK };
}
// how far the boat's three circles (damage.js obstacleTick: bow, middle and stern, each half her beam) stand clear of the obstacles
const clearOf = (b, obs) => { const fx = Math.sin(b.heading), fz = Math.cos(b.heading); let w = Infinity;
  for (const off of [FB.bow * 0.85, FB.mid, -FB.stern * 0.7]) { const x = b.x + fx * off, z = b.z + fz * off; for (const o of obs) w = Math.min(w, Math.hypot(x - o.x, z - o.z) - o.r - FB.beam / 2); }
  return w; };
const A = packAt(DAY, TIME), PK = A.PK, h0 = Math.atan2(F.d.x, F.d.z);
ok(`the pack's floes are thrown headless (${A.sys.pack.floes ? A.sys.pack.floes.length : 0})`, !!A.sys.pack.floes && A.sys.pack.floes.length > 1000);
// a place in the thick of the pack, well off the lead, in deep water, with solid floes round her and none over her
let ice = null;
for (let s = 5300; s < 6300 && !ice; s += 7) for (let u = -400; u <= 400 && !ice; u += 5) {
  const p = F.at(s, u); if (PK.dragAt(p.x, p.z, clockOf({ day: DAY, time: TIME })) < 0.9 || P.seabed(p.x, p.z) > -40 || PK.leadGap(s, u) < 40) continue;
  const b = { x: p.x, z: p.z, heading: h0 }, obs = A.sys.pack.obstacles(p, 40), c = clearOf(b, obs);
  if (obs.length >= 10 && c > 3) ice = { s, u, ...b, obs, c };
}
ok(`a place in the pack ice: ${ice ? `${ice.s} m up the fjord, ${Math.abs(ice.u)} m off its middle, ${ice.obs.length} parts of solid floes within 40 m, the nearest ${ice.c.toFixed(1)} m off her side` : 'none found'}`, !!ice);

// ---- the places a save is made (region-local metres, from the package) ----
const sill = { x: WR.x + Math.sin(WR.heading + Math.PI / 2) * 14, z: WR.z + Math.cos(WR.heading + Math.PI / 2) * 14 };   // anchored 14 m off the Kenwyn
const helm = F.at(2000, 60);
const PLACES = {
  town: { boat: { x: LY.SITES.harbour.x, z: LY.SITES.harbour.z, heading: 1.2, anchor: 1, reef: 0 }, player: { mode: 'walk', x: TOWN.stall.x, z: TOWN.stall.z } },
  kenwyn: { boat: { x: sill.x, z: sill.z, heading: 2.0, anchor: 1, reef: 0 }, player: { mode: 'walk', x: WR.x, z: WR.z } },   // (writeWorld saves a diver as 'walk')
  helm: { boat: { x: helm.x, z: helm.z, heading: h0 + 0.3, anchor: 0, reef: 1 }, player: { mode: 'helm', x: helm.x, z: helm.z } },
  ice: { boat: { x: ice ? ice.x : 0, z: ice ? ice.z : 0, heading: h0, anchor: 0, reef: 0 }, player: { mode: 'helm', x: ice ? ice.x : 0, z: ice ? ice.z : 0 } },
};
const worldAt = (k) => ({ ...JSON.parse(JSON.stringify(PLACES[k])), region: 'north', origin: { ...at } });

// ---- 1. a game played in the north, saved and loaded ----
const S = createGameState();
S.g.money = 2310; S.g.day = DAY; S.g.time = TIME;
const now = S.g.day + S.g.time / DAY_SECONDS;
const stall = T.cleanStall(null);
T.applyStall(stall, 'stockfish', -3, now - 0.3); T.applyStall(stall, 'potato', -9, now - 0.2); T.applyStall(stall, 'pearlshell', 2, now - 0.1);
S.g.regionTrade = { north: stall };
const cook = K.cleanCook(null), teachers = P.recipes.map((r) => r.teach).filter(Boolean);
for (const id of teachers.slice(0, 2)) K.learnFrom(cook, id);
S.g.cook = cook;
S.g.discs = { [NORTH_DISCS[0].id]: 11, [NORTH_DISCS[1].id]: 13 };
S.g.found = { 'place:ravenhithe': 9 };
const thread = createThread({ state: { g: S.g, emit() {}, save() {} }, story: STORY });   // (the thread saves as it reads; the save below is the one under test)
for (const id of ['quarry', 'raft', 'cold']) thread.read(id);
const wreckKeys = WRECK.pick.filter((p) => ['floats', 'tally', 'cashbox', 'log'].includes(p.id)).map((p) => `${WR.id}/${p.id}`);
for (const k of wreckKeys) S.g.found[k] = 13;
S.g.bag = [
  { id: 5, speciesId: 'loot-north-floats', name: WRECK.loot['north-floats'].name, length: 0.5, weight: 6, method: 'found', loot: 'north-floats', caughtDay: 13, caughtTime: 400 },
  { id: 6, speciesId: 'loot-north-handcompass', name: WRECK.loot['north-handcompass'].name, length: 0.1, weight: 0.4, method: 'found', loot: 'north-handcompass', caughtDay: 13, caughtTime: 420 },
  { id: 7, speciesId: 'loot-stockfish', name: 'Stockfish', length: 0.9, weight: 1.5, method: 'found', loot: true, caughtDay: 14, caughtTime: 500 }];
S.g.cold = { meter: 0.37 };
S.g.upgrades = { ...S.g.upgrades, drysuit: 1 };
{ const Y = cleanYard(null); Y.owned = [0, FJ]; Y.fleet[FJ] = cleanYard({ tier: FJ }).fleet[FJ]; Y.fleet[FJ].name = 'Tern'; Y.tier = FJ; S.g.yard = cleanYard(Y); }
S.g.world = worldAt('town');
ok('the game\'s yard record sails the fjord boat she owns (cleanYard keeps her)', S.g.yard.tier === FJ && S.g.yard.owned.includes(FJ), JSON.stringify({ tier: S.g.yard.tier, owned: S.g.yard.owned }));
const before = JSON.parse(JSON.stringify(S.g));
const quote = (rec) => T.LINES.map((l) => [l.id, T.stockLeft(rec, l.id, now), T.stallQuote(rec, l.id, 1, S.g.day, now).total]);
const q0 = quote(stall);
ok('the game saves', S.save() === true);

const L2 = createGameState();
ok('and loads in a fresh game state, version 3 (no new version)', L2.load() === true && L2.g.version === SAVE_VERSION && SAVE_VERSION === 3);
const g = L2.g;
ok('the stall\'s record is the one saved, and the stall reads it the same (cleanStall)', same(g.regionTrade, before.regionTrade) && same(T.cleanStall(g.regionTrade.north), before.regionTrade.north));
ok('its stock and prices are the same at the same game time', same(quote(g.regionTrade.north), q0), JSON.stringify(quote(g.regionTrade.north)));
ok(`the stall moved: stockfish and potatoes bought out a little (${q0.find((r) => r[0] === 'potato')[1]} potatoes left of ${T.LINE.potato.stock})`, q0.find((r) => r[0] === 'potato')[1] < T.LINE.potato.stock && q0.find((r) => r[0] === 'stockfish')[1] < T.LINE.stockfish.stock);
const learnt = P.recipes.filter((r) => teachers.slice(0, 2).includes(r.teach)).map((r) => r.id);
ok(`the dishes Ravenhithe's people taught stay in the cookbook (${learnt.join(', ')})`, learnt.length === 2 && learnt.every((id) => K.cleanCook(g.cook).known.includes(id)) && same(K.cleanCook(g.cook).known, before.cook.known));
{ const th = createThread({ state: L2, story: STORY }), [n, N] = th.count();
  ok(`the cairns read stay read, and cairns.js reads them back (${n} of ${N}; next unread: ${th.nextUnread() && th.nextUnread().id})`, n === 3 && N === 5 && th.isRead('quarry') && th.isRead('raft') && th.isRead('cold') && !th.isRead('sky') && th.nextUnread().id === 'sky' && !th.done); }
ok(`the Kenwyn's finds and pages stay found (${wreckKeys.join(', ')})`, wreckKeys.every((k) => g.found[k] === 13) && same(g.found, before.found));
ok('her hand compass, the crate of floats and a bundle of stockfish stay in the bag with their ids', same(g.bag, before.bag));
ok('the north\'s discs stay found', same(g.discs, before.discs) && NORTH_DISCS.slice(0, 2).every((d) => g.discs[d.id]));
{ const C = CW.createCold({ state: L2, player: null }); L2.emit('load', g);
  ok(`the cold meter comes back as it was (coldwater.js reads ${C.meter}), with the drysuit on`, C.meter === 0.37 && C.drysuit && CW.hasDrysuit(g) && same(CW.cleanCold(g.cold), { meter: 0.37 })); }
{ const Y = cleanYard(g.yard, true);
  ok(`the fjord boat is still hers, the one she sails, her name kept (${Y.fleet[FJ] && Y.fleet[FJ].name})`, Y.tier === FJ && Y.owned.includes(FJ) && Y.owned.includes(0) && Y.fleet[FJ].name === 'Tern' && same(g.yard, before.yard)); }
ok('the place: region north, its origin, the boat and the player as saved', same(g.world, before.world));
ok('everything else is the same game', same({ ...g, savedAt: 0 }, { ...before, savedAt: 0 }));

// ---- 2. the committed fixture: a v3 save made in Ravenhithe ----
const FX = new URL('../saves/fixtures/history/v3-north.json', import.meta.url);
if (process.env.TW_WRITE_NORTH_FIXTURE) { const { writeFileSync } = await import('node:fs'); writeFileSync(FX, JSON.stringify({ ...before, savedAt: undefined }, null, 1) + '\n'); console.log('wrote', FX.pathname); }   // (regenerate only on purpose)
const fx = JSON.parse(readFileSync(FX, 'utf8'));
{ const m = migrateSave(JSON.parse(JSON.stringify(fx)), createGameState().g);
  ok('v3-north: loads as version 3 with no step, exactly as written', m && m.version === 3 && same(m, fx));
  store.clear(); store.set('tidewright.save.v1', JSON.stringify(fx));
  const Fs = createGameState(); ok('v3-north: state.load takes it', Fs.load() === true);
  const G = Fs.g, th = createThread({ state: Fs, story: STORY });
  ok('v3-north: in the north at Ravenhithe, on foot', G.world.region === 'north' && G.world.origin.ix === at.ix && G.world.origin.iz === at.iz && G.world.player.mode === 'walk');
  ok('v3-north: the stall, cookbook, cairns, the Kenwyn\'s finds, discs, cold meter, drysuit and fjord boat are there',
    !!G.regionTrade.north.mk.potato && G.cook.known.includes(learnt[0]) && th.count()[0] === 3 && G.found['north-trawler/log'] === 13 && G.discs.ravenhithe === 11
    && CW.cleanCold(G.cold).meter === 0.37 && CW.hasDrysuit(G) && cleanYard(G.yard).tier === FJ); }
for (const name of ['v3-sea', 'v3-coral']) {
  const old = JSON.parse(readFileSync(new URL(`../saves/fixtures/history/${name}.json`, import.meta.url), 'utf8')), m = migrateSave(JSON.parse(JSON.stringify(old)), createGameState().g);
  const st = { g: m }, Y = cleanYard(m && m.yard);
  ok(`a version 3 save from before the north (${name}) loads with no step, and each owner defaults its north record: an empty stall, no cairns, no north discs, a warm player without a drysuit, no fjord boat`,
    m && same(m, old) && same(T.cleanStall(m.regionTrade && m.regionTrade.north), { v: 1, mk: {} }) && createThread({ state: st, story: STORY }).count()[0] === 0
    && NORTH_DISCS.every((d) => !(m.discs && m.discs[d.id])) && CW.cleanCold(m.cold).meter === 0 && !CW.hasDrysuit(m) && !Y.owned.includes(FJ) && Y.tier !== FJ);
}

// ---- 3. the four places, through the region loader ----
const { W } = await import('../layout/world-node.mjs');
const O = await import('../../origin.js');
const Rg = await import('../../region.js');
const { createRegionLoader } = await import('../../regions/loader.js');
const { createWarmer } = await import('../../prewarm.js');
let scene = W._tiles.group; while (scene.parent) scene = scene.parent;
const warmer = createWarmer({ renderer: { info: { programs: [] }, compile() {}, initTexture() {} }, scene, camera: new THREE.PerspectiveCamera() });
const L = createRegionLoader({ world: W, warmer });
ok('a north save needs the package first (ready false until prefetch)', !L.ready('north'));
await L.prefetch('north');
ok('prefetch fetches the north without crossing', L.ready('north') && Rg.isHome());
const LAND = -0.75;   // index.html placeWorld: an on-foot save resumes on foot where the ground is above this
for (const k of Object.keys(PLACES)) {
  const w = worldAt(k), text = L.enter(w.region, w.origin.ix * 4096, w.origin.iz * 4096);
  const atOk = text === null && Rg.REGION.id === 'north' && L.state === 'north' && O.ORIGIN.x === P.at.x && O.ORIGIN.z === P.at.z && !O.AUTO_SHIFT.on;
  const gb = W.groundAt(w.boat.x, w.boat.z), gp = W.groundAt(w.player.x, w.player.z);
  if (k === 'town') ok(`in Ravenhithe: the north loaded on its \`at\`, the ground by the stall is land (${gp.toFixed(2)} m) so she resumes on foot; the boat lies at the anchorage in ${(-gb).toFixed(1)} m`, atOk && gp > LAND && gb < -10, `${Rg.REGION.id} ${L.state} ${O.ORIGIN.x},${O.ORIGIN.z} ground ${gp} boat ${gb}`);
  if (k === 'kenwyn') ok(`diving on the Kenwyn: the north loaded, the boat anchored on the Sill ${Math.hypot(w.boat.x - WR.x, w.boat.z - WR.z).toFixed(0)} m off her in ${(-gb).toFixed(0)} m (an anchor holds to 40), the diver over her at ${(-gp).toFixed(0)} m, so she resumes at the helm above the wreck`, atOk && gb < -20 && gb > -40 && gp < -25 && w.boat.anchor === 1, `${gb} ${gp}`);
  if (k === 'helm') ok(`aboard the fjord boat under way in the fjord: the north loaded, ${(-gb).toFixed(0)} m under her, the anchor up and the reef as saved`, atOk && gb < -5 && w.boat.anchor === 0 && w.boat.reef === 1, `${gb}`);
  if (k === 'ice') ok(`aboard her in the pack ice: the north loaded, ${(-gb).toFixed(0)} m under her and the ice thick round her (drag ${PK.dragAt(w.boat.x, w.boat.z, clockOf(g)).toFixed(2)} at the saved clock)`, atOk && gb < -40 && PK.dragAt(w.boat.x, w.boat.z, clockOf(g)) > 0.9, `${gb}`);
}
// the pack in the loaded game: the loaded clock rebuilds it, floe for floe, and none is over her
{ const B = packAt(g.day, g.time), w = worldAt('ice'), sig = (X) => X.sys.pack.floes.map((f) => `${f.x.toFixed(3)},${f.z.toFixed(3)}`).join(';');
  const o1 = A.sys.pack.obstacles(w.boat, 40), o2 = B.sys.pack.obstacles(w.boat, 40);
  let worst = o1.length === o2.length ? 0 : Infinity; o1.forEach((q, i) => { if (o2[i]) worst = Math.max(worst, Math.hypot(q.x - o2[i].x, q.z - o2[i].z), Math.abs(q.r - o2[i].r)); });
  ok(`the loaded game's pack (from the saved day and time) has the same ${B.sys.pack.floes.length} floes, and the same ${o2.length} solid parts round her within 1 mm (worst ${(worst * 1000).toFixed(3)} mm)`, clockOf(g) === clockOf({ day: DAY, time: TIME }) && sig(A) === sig(B) && worst < 0.001);
  ok(`no floe is over her when she loads (the nearest ${clearOf(w.boat, o2).toFixed(1)} m off her side), so damage.js does not move her or count a hit`, clearOf(w.boat, o2) > 1);
  A.sys.dispose(); B.sys.dispose(); }
// no iceberg is over the boat at any of the four places on the saved clock
{ const sysI = IC.installIce({ pkg: P, state: { g: { day: g.day, time: g.time }, emit() {} } }); sysI.update(0);
  const near = Object.keys(PLACES).map((k) => [k, sysI.obstacles(worldAt(k).boat, 60).filter((o) => o.id.startsWith('berg')).length]);
  ok(`no iceberg lies on any of the four places at the saved hour (${near.map(([k, n]) => `${k} ${n}`).join(', ')}; ${sysI.bergs.length} bergs afloat)`, sysI.bergs.length > 0 && near.every(([, n]) => n === 0));
  sysI.dispose(); }
{ const seq = O.ORIGIN.seq, arr = L.stats.arrivals; L.enter('north', P.at.x, P.at.z); ok('a load in the north while in the north moves nothing', O.ORIGIN.seq === seq && L.stats.arrivals === arr && Rg.REGION.id === 'north'); }
L.enter('home', 0, 0);
ok('and a home save after it is the home sea again, origin 0', Rg.isHome() && O.ORIGIN.x === 0 && O.ORIGIN.z === 0);

// ---- 4. co-op: a guest's save keeps its own stall, never the host's ----
{
  const el = (d = 0) => ({ style: {}, className: '', innerHTML: '', textContent: '', firstChild: d < 2 ? el(d + 1) : null, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, setAttribute() {}, addEventListener() {}, appendChild() {}, append() {}, remove() {}, querySelector: () => null, querySelectorAll: () => [] });
  globalThis.document = { createElement: () => el(), head: el(), body: el(), getElementById: () => null, querySelector: () => null, querySelectorAll: () => [] };
  globalThis.window = globalThis; globalThis.addEventListener = () => {}; globalThis.removeEventListener = () => {};
  globalThis.__tw = { weather: { state: { storm: 0 } } };
  const { createEconomy } = await import('../../economy.js');
  const { createTradeUI } = await import('../../trade-ui.js');
  const { PANTRY_BY } = await import('../../cooking.js');
  Rg.setRegion(P);
  const Wb = {}, reqs = [], sent = [];
  const hub = (mode) => ({ mode, publish: (k, v) => { if (mode === 'host') { if (v === null) delete Wb[k]; else Wb[k] = v; } }, hostW: (k) => (mode === 'guest' ? Wb[k] ?? null : null), send: (kind, args) => { sent.push({ k: kind, ...args }); } });
  const hostClock = { day: 9, time: 700 };
  const game = (guest, own) => {
    const state = createGameState(); state.g.money = 900; state.g.day = guest ? 40 : 9; state.g.time = hostClock.time; if (own) state.g.regionTrade = { north: own };
    const coop = hub(guest ? 'guest' : 'host'), net = guest ? { mode: 'guest', hostPresence: () => ({ w: { clock: { ...hostClock } } }) } : { mode: 'host', onRequest: (fn) => reqs.push(fn), hostPresence: () => null };
    const ui = createTradeUI({ state, economy: createEconomy({ state, coop: () => coop }), player: null, boat: { position: { x: 30, z: 0 } }, coop: () => coop, net });
    return { state, ui, pantry: {} };
  };
  const mine = T.cleanStall(null); T.applyStall(mine, 'tar', -5, 39.5);   // the guest's own stall from its own solo play, five barrels of tar bought
  const Hst = game(false, null), Gst = game(true, JSON.parse(JSON.stringify(mine)));
  const act = (X, a, d) => { globalThis.__tw.cooking = { addIngredient: (id, n = 1) => { if (!PANTRY_BY[id]) return false; X.pantry[id] = (X.pantry[id] || 0) + n; return true; } }; return X.ui.stallAct('north', a, d); };
  const tick = () => { for (const r of sent.splice(0)) for (const fn of reqs) fn('guest', r); for (const X of [Hst, Gst]) X.ui.regionTick(1, 'north'); };
  tick();
  const r = act(Gst, 'st-buy', { line: 'potato', n: '4' }); tick();
  const hostNow = Hst.state.g.day + Hst.state.g.time / DAY_SECONDS;
  ok(`a guest buys four potatoes at Ravenhithe in the host's game (${r.note})`, !r.bad && Gst.pantry.potato === 4 && T.stockLeft(Hst.state.g.regionTrade.north, 'potato', hostNow) === T.LINE.potato.stock - 4);
  store.clear(); Gst.state.save();
  const back = createGameState(); back.load();
  ok('the guest\'s save keeps its own north stall exactly as its own play left it, not the host\'s', same(back.g.regionTrade.north, mine) && !same(back.g.regionTrade.north, Hst.state.g.regionTrade.north), JSON.stringify(back.g.regionTrade));
  ok('and the guest\'s own day and money: the host\'s day is never written into a guest\'s save', back.g.day === 40 && back.g.money === Gst.state.g.money && back.g.money < 900);
}

console.log(`(${((performance.now() - t0) / 1000).toFixed(0)} s)`);
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
