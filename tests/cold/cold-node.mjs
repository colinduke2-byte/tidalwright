// Cold water and the drysuit (Phase 13 task 1.6, coldwater.js). Node only, no browser, about a second:
//   node --import ./tests/zone/on-index.mjs tests/cold/cold-node.mjs
// 1. Home, the open sea and the far coral chain (their real packages through region.js): ten minutes swimming, ten diving and
//    ten aboard, and the meter never moves, player.chill stays null and nothing is written to the save.
// 2. A test region (the proving ground's package with look.water.temp 4): a swimmer is full, told TOO_COLD once and turned for
//    the surface (player.chill.full) in about 3 minutes; with the drysuit in about 25; the breath and swim multipliers fall as
//    it fills; colder water is faster, warmer slower, 20 degrees and up never.
// 3. Warm-up: out of the water it empties in COLD.drainSec, below deck on a boat with a stove (galley.js stationsOf) or at a
//    region's fire (ctx.cold.addWarmth) in COLD.warmSec; a fire counts only in the region that added it, and its remover works;
//    the package's own town.fires (regions/north/town.js shape) warm at their rate with no call; a hot drink (warm) takes its
//    share off at once. The cold north's own package (task 1.1) reads 4 degrees and fills in 3 minutes.
// 4. Survival mode fills it COLD.survival times faster.
// 5. Co-op: two players' meters (two clients, two saves) do not touch each other.
// 6. A save round trip through the real state.js and save-migrate.js: the meter and the suit come back; a save without them
//    (and a broken one) loads with no cold and no suit; the v3 fixtures load unchanged.
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
register('../ship/hooks.mjs', import.meta.url);

let fails = 0;
const ok = (name, cond, why = '') => { if (!cond) fails++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + why}`); };
const near = (a, b, tol) => Math.abs(a - b) <= tol;

const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); }, removeItem: (k) => { store.delete(k); } };

const C = await import('../../coldwater.js');
const Rg = await import('../../region.js');
const { setNow } = await import('../../oneworld.js');
const { createGameState } = await import('../../state.js');
const { stationsOf } = await import('../../galley.js');
const { default: HOME } = await import('../../regions/home/region.js');
const { default: OPEN } = await import('../../regions/open/region.js');
const { default: CORAL } = await import('../../regions/coral/region.js');
const { default: TEST } = await import('../../regions/test/region.js');
const { default: NORTH } = await import('../../regions/north/region.js');
const COLDTEST = { ...TEST, id: 'coldtest', look: { ...(TEST.look || {}), water: { ...((TEST.look && TEST.look.water) || {}), temp: 4 } } };

// a stand-in player: the fields coldwater.js reads and writes (player.js has the same names)
const mkPlayer = () => ({ mode: 'helm', indoors: false, chill: null, position: { x: 0, y: 0, z: 0 }, said: [], say(text, t) { this.said.push([text, t]); } });
const mkGame = (opts = {}) => { const state = createGameState(), player = mkPlayer(); const cold = C.createCold({ state, player, ...opts }); return { state, player, cold }; };
const DT = 1 / 30;
// run until cond() or `limit` seconds; returns the seconds taken (Infinity when it never happened)
function run(g, secs, cond = () => false, t0 = 0) {
  let t = t0;
  for (let i = 0; i < Math.round(secs / DT); i++) { t += DT; g.cold.update(DT, t); if (cond()) return t - t0; }
  return Infinity;
}

// ---- 1. home, the open sea and the coral chain -------------------------------------------------------------------------------
for (const [name, pkg] of [['home', HOME], ['the open sea', OPEN], ['the far coral chain', CORAL]]) {
  Rg.setRegion(pkg);
  const g = mkGame(); const before = JSON.stringify(g.state.g);
  let moved = 0, chilled = 0;
  for (const mode of ['swim', 'dive', 'helm', 'walk']) {
    g.player.mode = mode;
    for (let i = 0; i < 600 / DT / 30; i++) { g.cold.update(30 * DT, i); if (g.cold.meter !== 0) moved++; if (g.player.chill !== null) chilled++; }
  }
  ok(`${name}: no water temperature (cold.temp null)`, g.cold.temp === null && C.waterTemp(pkg.look) === null, String(g.cold.temp));
  ok(`${name}: 40 minutes in and out of the water, the meter never moves and player.chill stays null`, moved === 0 && chilled === 0 && g.player.said.length === 0, `${moved} ${chilled}`);
  ok(`${name}: nothing written to the save`, JSON.stringify(g.state.g) === before && !('cold' in g.state.g));
}

// ---- 2. the test region at 4 degrees -----------------------------------------------------------------------------------------
Rg.setRegion(COLDTEST);
{
  const g = mkGame(); g.player.mode = 'swim';
  ok('the test region reads 4 degrees', g.cold.temp === 4);
  let half = null;
  const tFull = run(g, 600, () => { if (half === null && g.cold.meter >= 0.5) half = { ...g.player.chill }; return g.player.chill && g.player.chill.full; });
  ok(`without the suit a swimmer is full in about 3 minutes (${tFull.toFixed(1)} s)`, near(tFull, 180, 2));
  ok('told once, in the plan\'s words', g.player.said.length === 1 && g.player.said[0][0] === 'You are too cold to stay in. Get out of the water and warm up.' && C.TOO_COLD === g.player.said[0][0]);
  ok('half full: breath and swim already fall', half && near(half.breath, 0.8, 0.01) && near(half.swim, 0.875, 0.01), JSON.stringify(half));
  ok('full: breath at 0.6 and swim at 0.75 of normal, and full (player.js turns the diver up)', g.player.chill.full && near(g.player.chill.breath, C.COLD.breathAtFull, 1e-9) && near(g.player.chill.swim, C.COLD.swimAtFull, 1e-9));
  run(g, 60, () => false, 1000);
  ok('a minute more in the water: still full, never more, said only once', g.cold.meter === 1 && g.player.said.length === 1);
  g.player.mode = 'dive';
  run(g, 1);
  ok('diving while full: still full (forceUp)', g.player.chill.full === true);
  g.player.mode = 'helm'; run(g, 2);
  ok('aboard: the body is no longer slowed and not full', g.player.chill && g.player.chill.breath === 1 && g.player.chill.swim === 1 && !g.player.chill.full);
}
{
  const g = mkGame(); g.player.mode = 'dive'; g.state.g.upgrades.drysuit = 1;
  ok('the suit is read from state.g.upgrades.drysuit', g.cold.drysuit === true);
  const tFull = run(g, 3000, () => g.player.chill && g.player.chill.full);
  ok(`with the drysuit a diver is full in about 25 minutes (${(tFull / 60).toFixed(2)} min)`, near(tFull, 1500, 3));
}
ok('colder water fills faster, warmer slower, 20 degrees and up never', C.fillRate(0) > C.fillRate(4) && C.fillRate(10) < C.fillRate(4) && C.fillRate(10) > 0 && C.fillRate(20) === 0 && C.fillRate(28) === 0 && C.fillRate(null) === 0 && C.fillRate(NaN) === 0);
ok('below freezing counts as -2 degrees', C.fillRate(-30) === C.fillRate(-2));
ok('a bad temp reads as none', [undefined, null, '4', NaN, Infinity].every((v) => C.waterTemp({ water: { temp: v } }) === null) && C.waterTemp(null) === null && C.waterTemp({}) === null);

// the cold north's own package (task 1.1): 4 degrees, 3 minutes
{
  Rg.setRegion(NORTH); setNow(-1245, -8900);   // (in the one sea the water's cold goes by the place: off Ravenhithe)
  const g = mkGame(); g.player.mode = 'swim';
  ok('the cold north reads look.water.temp 4', g.cold.temp === 4, String(g.cold.temp));
  const t = run(g, 600, () => g.player.chill && g.player.chill.full);
  ok(`in the cold north a swimmer is full in about 3 minutes (${t.toFixed(1)} s); its town stub (no fires) is harmless`, near(t, 180, 2) && g.cold.warmHere === false);
  setNow(0, 0); Rg.setRegion(COLDTEST);
}

// ---- 3. warm-up places ---------------------------------------------------------------------------------------------------------
{
  const time = (setup) => { const g = mkGame(setup.opts || {}); g.state.g.cold = { meter: 1 }; Object.assign(g.player, setup.player || {}); if (setup.fire) setup.fire(g); return { g, t: run(g, 600, () => g.cold.meter === 0) }; };
  const aboard = time({ player: { mode: 'helm' } });
  ok(`aboard it empties in COLD.drainSec (${aboard.t.toFixed(1)} s)`, near(aboard.t, C.COLD.drainSec, 1));
  ok('empty: player.chill back to null', aboard.g.player.chill === null);
  const ashore = time({ player: { mode: 'walk' } });
  ok(`ashore the same (${ashore.t.toFixed(1)} s)`, near(ashore.t, C.COLD.drainSec, 1));
  const stoveTier = [0, 1, 2, 3, 4, 5, 6, 7, 8].find((k) => stationsOf(k).includes('stove'));
  const noStove = [0, 1, 2, 3, 4, 5, 6, 7, 8, -1].find((k) => !stationsOf(k).includes('stove'));
  const stove = time({ player: { mode: 'crew', indoors: true }, opts: { tier: () => stoveTier } });
  ok(`below deck on a boat with a stove (tier ${stoveTier}) it empties in COLD.warmSec (${stove.t.toFixed(1)} s)`, stoveTier !== undefined && near(stove.t, C.COLD.warmSec, 1));
  const cuddy = time({ player: { mode: 'crew', indoors: true }, opts: { tier: () => noStove } });
  ok(`below on a boat with no stove (tier ${noStove}): only the usual rate`, near(cuddy.t, C.COLD.drainSec, 1));
  const fire = time({ player: { mode: 'walk', position: { x: 105, y: 2, z: -40 } }, fire: (g) => g.cold.addWarmth({ x: 100, z: -40, r: 8 }) });
  ok(`at a region's fire (addWarmth) it empties in COLD.warmSec (${fire.t.toFixed(1)} s)`, near(fire.t, C.COLD.warmSec, 1));
  const fn = time({ player: { mode: 'walk', position: { x: 5, y: 2, z: 5 } }, fire: (g) => g.cold.addWarmth((x, z) => x > 0 && z > 0) });
  ok('a fire given as a function counts too', near(fn.t, C.COLD.warmSec, 1));
  const far = time({ player: { mode: 'walk', position: { x: 130, y: 2, z: -40 } }, fire: (g) => g.cold.addWarmth({ x: 100, z: -40, r: 8 }) });
  ok('away from the fire: the usual rate', near(far.t, C.COLD.drainSec, 1));
  // the package's own town.fires (regions/north/town.js shape: { id, x, z, r, rate }), read with no call
  const withFires = { ...COLDTEST, id: 'coldfires', town: { fires: [{ id: 'hall', x: 10, z: 10, r: 6, rate: 0.1 }, { id: 'smoke', x: -50, z: 0, r: 4 }, { id: 'bad', x: 'a', z: 0, r: 3 }] } };
  Rg.setRegion(withFires);
  const hall = time({ player: { mode: 'walk', position: { x: 12, y: 2, z: 9 } } });
  ok(`by the package's hall fire (rate 0.1) it empties in 10 s (${hall.t.toFixed(1)} s)`, near(hall.t, 10, 0.1));
  const smoke = time({ player: { mode: 'walk', position: { x: -51, y: 2, z: 1 } } });
  ok(`by a package fire with no rate: COLD.warmSec (${smoke.t.toFixed(1)} s)`, near(smoke.t, C.COLD.warmSec, 1));
  const out = time({ player: { mode: 'walk', position: { x: 30, y: 2, z: 30 } } });
  ok('outside the fires (and a bad record ignored): the usual rate', near(out.t, C.COLD.drainSec, 1));
  ok('fireRate: inside, outside, bad', C.fireRate({ x: 0, z: 0, r: 2, rate: 0.5 }, 1, 1) === 0.5 && C.fireRate({ x: 0, z: 0, r: 2 }, 3, 0) === 0 && C.fireRate({ x: 0, z: 0, r: 0 }, 0, 0) === 0 && C.fireRate(null, 0, 0) === 0);
  Rg.setRegion(COLDTEST);
  // a fire added in another region does not warm here, and the remover takes it away
  const g = mkGame(); g.player.mode = 'walk'; g.player.position = { x: 0, y: 2, z: 0 };
  Rg.setRegion(CORAL); g.cold.addWarmth({ x: 0, z: 0, r: 10 }); Rg.setRegion(COLDTEST);
  ok('a fire counts only in the region that added it', g.cold.warmHere === false);
  const off = g.cold.addWarmth({ x: 0, z: 0, r: 10 });
  ok('one added here counts', g.cold.warmHere === true);
  off();
  ok('its remover takes it away', g.cold.warmHere === false);
  ok('a bad place is ignored and its remover is harmless', typeof g.cold.addWarmth({ x: 1 }) === 'function' && g.cold.warmHere === false);
  const swimmer = mkGame({}); swimmer.state.g.cold = { meter: 0.5 }; swimmer.player.mode = 'swim'; swimmer.player.position = { x: 0, y: 0, z: 0 };
  swimmer.cold.addWarmth({ x: 0, z: 0, r: 50 }); run(swimmer, 10);
  ok('a fire does not warm someone still in the water', swimmer.cold.meter > 0.5);
  const drink = mkGame(); drink.state.g.cold = { meter: 0.7 };
  ok('a hot drink takes its share off at once', near(drink.cold.warm(0.4), 0.3, 1e-9) && near(drink.cold.meter, 0.3, 1e-9) && drink.cold.warm(5) === 0 && drink.cold.warm(NaN) === 0);
}

// ---- 4. survival mode's share -------------------------------------------------------------------------------------------------
{
  const g = mkGame({ modes: { isSurvival: true } }); g.player.mode = 'swim';
  const t = run(g, 600, () => g.player.chill && g.player.chill.full);
  ok(`survival mode: full in ${t.toFixed(1)} s (COLD.survival ${C.COLD.survival} times faster)`, near(t, 180 / C.COLD.survival, 2));
  const n = mkGame({ modes: { isSurvival: false } }); n.player.mode = 'swim';
  ok('normal mode through modes: 3 minutes', near(run(n, 600, () => n.player.chill && n.player.chill.full), 180, 2));
}

// ---- 5. co-op: per player ---------------------------------------------------------------------------------------------------
{
  const a = mkGame(), b = mkGame(); a.player.mode = 'swim'; b.player.mode = 'helm';
  let t = 0; for (let i = 0; i < 60 / DT; i++) { t += DT; a.cold.update(DT, t); b.cold.update(DT, t); }
  ok('two players: the swimmer chills, the one aboard does not', near(a.cold.meter, 60 / 180, 0.01) && b.cold.meter === 0 && b.player.chill === null && !('cold' in b.state.g));
  b.state.g.upgrades.drysuit = 1;
  ok('one player\'s suit is not the other\'s', b.cold.drysuit && !a.cold.drysuit);
}

// ---- 6. the save -------------------------------------------------------------------------------------------------------------
{
  const g = mkGame(); g.player.mode = 'swim'; run(g, 90);
  g.state.g.upgrades.drysuit = 1;
  const m = g.cold.meter;
  ok('the save holds the meter', g.state.g.cold && near(g.state.g.cold.meter, 0.5, 0.01));
  ok('saved', g.state.save({ now: true }));
  const h = mkGame();
  ok('loaded', h.state.load());
  ok('the meter and the suit come back', near(h.cold.meter, m, 1e-12) && h.cold.drysuit === true);
  h.player.mode = 'helm'; h.cold.update(DT, 1);
  ok('after a load the player carries the meter (player.chill set on the first frame)', h.player.chill && near(h.player.chill.meter, m - DT / C.COLD.drainSec, 1e-9));
  // a save made before this task: no cold record, no suit
  for (const f of ['v3-coral.json', 'v3-sea.json', 'v2-home.json']) {
    const raw = readFileSync(new URL(`../saves/fixtures/history/${f}`, import.meta.url), 'utf8');
    store.set(h.state.saveKey, raw);
    const k = mkGame(); const loaded = k.state.load();
    ok(`${f} loads with no cold and no suit`, loaded && k.cold.meter === 0 && k.cold.drysuit === false && !('cold' in k.state.g) && !('drysuit' in k.state.g.upgrades));
  }
  ok('a broken record reads as no cold', [null, 5, 'x', { meter: 'a' }, { meter: NaN }, { meter: -3 }].every((c) => C.cleanCold(c).meter === 0) && C.cleanCold({ meter: 7 }).meter === 1);
  const k = mkGame(); k.state.g.cold = { meter: 'cold' }; k.player.mode = 'walk'; k.cold.update(DT, 1);
  ok('a broken record in play: the meter reads 0 and nothing moves', k.cold.meter === 0 && k.player.chill === null);
  ok('hasDrysuit reads any truthy level and nothing else', C.hasDrysuit({ upgrades: { drysuit: 1 } }) && C.hasDrysuit({ upgrades: { drysuit: true } }) && !C.hasDrysuit({ upgrades: {} }) && !C.hasDrysuit({}) && !C.hasDrysuit(null));
}

// ---- 7. the source: player.js reads the factors, inert while player.chill is null ---------------------------------------------
{
  const src = readFileSync(new URL('../../player.js', import.meta.url), 'utf8');
  ok('player.js: swim speed times player.chill.swim (1 when null)', src.includes("stat('swimSpeed', 1) * (player.chill ? player.chill.swim : 1)"));
  ok('player.js: breath seconds times player.chill.breath (1 when null)', src.includes('* (player.chill ? player.chill.breath : 1)'));
  ok('player.js: a full meter turns a diver for the surface and stops a duck-dive', src.includes('player.breath <= 0 || (player.chill && player.chill.full)) st.forceUp = true') && src.includes("!(player.chill && player.chill.full)) { startDuck(t)"));
  ok('player.js starts with chill null', /chill: null,/.test(src));
}

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
