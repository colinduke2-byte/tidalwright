// Save-file robustness (node): every fixture in tests/saves/fixtures/ goes through the real state.js load().
//   node --import ./tests/zone/on-index.mjs tests/saves/saves-node.mjs
import { readFileSync } from 'node:fs';
import { createGameState, SAVE_KEY, SAVE_VERSION } from '../../state.js';
import { CREATIVE_SAVE_KEY } from '../../modes.js';

// Checks that fail because of a real bug in the game (not in this test). Each entry is "fixture: check name" and is described in the
// report. An expected failure that starts to pass is reported as FIXED and fails the run, so this list cannot go stale.
const EXPECTED_FAILURES = [
];

let fails = 0;
const ok = (name, cond, info = '') => {
  const key = currentFixture + ': ' + name;
  if (EXPECTED_FAILURES.includes(key)) {
    if (cond) { console.log('FIXED (remove from EXPECTED_FAILURES) ' + key); fails++; } else console.log('XFAIL ' + key + (info ? '  ' + info : ''));
    return;
  }
  console.log((cond ? 'PASS ' : 'FAIL ') + key + (info ? '  ' + info : '')); if (!cond) fails++;
};
let currentFixture = '';

const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); }, removeItem: (k) => { store.delete(k); } };
const raw = (f) => readFileSync(new URL('./fixtures/' + f, import.meta.url), 'utf8');
const count = (o) => (o && typeof o === 'object' ? Object.keys(o).length : 0);

/** Put a fixture into storage under `key`, make a state whose save key is `key`, and load it. */
function loadFixture(file, key = SAVE_KEY) {
  store.clear(); store.set(key, raw(file));
  const S = createGameState(); S.saveKey = key;
  const before = JSON.stringify(S.g);
  let loaded, threw = null;
  try { loaded = S.load(); } catch (e) { threw = e; }
  return { S, before, loaded, threw, stored: store.get(key) };
}

const GOOD = ['fresh.json', 'midgame.json', 'old-version.json', 'missing-newer.json', 'unknown-extra.json'];
for (const f of GOOD) {
  currentFixture = f;
  const src = JSON.parse(raw(f)), { S, loaded, threw } = loadFixture(f);
  ok('loading does not throw', !threw, threw && threw.message);
  ok('load reports success', loaded === true);
  const g = S.g;
  ok('coins are kept', g.money === src.money, `${g.money} vs ${src.money}`);
  ok('day is kept', g.day === src.day);
  ok('bag and hold sizes are kept', g.bag.length === (src.bag || []).length && g.hold.length === (src.hold || []).length);
  ok('owned boats are kept', JSON.stringify(g.yard && g.yard.owned) === JSON.stringify(src.yard && src.yard.owned));
  ok('journal counts are kept', count(g.journal && g.journal.p) === count(src.journal && src.journal.p) && ((g.journal && g.journal.s) || []).length === ((src.journal && src.journal.s) || []).length);
  ok('found places are kept', JSON.stringify(g.found) === JSON.stringify(src.found));
  ok('the version is current', g.version === SAVE_VERSION);
  ok('every base field exists', ['money', 'time', 'day', 'upgrades', 'bag', 'hold', 'stats', 'explored', 'found'].every((k) => k in g) && ['rod', 'spear', 'fins', 'sails', 'hold', 'bag'].every((k) => Number.isFinite(g.upgrades[k])));
  ok('fish ids stay unique after load (a new catch never reuses any fish id, boat holds included)', (() => {
    const used = new Set([...g.bag, ...g.hold, ...Object.values((g.yard && g.yard.fleet) || {}).flatMap((x) => x.hold || [])].map((x) => x.id));
    S.g.bag.length = 0; const r = S.addCatch({ speciesId: 'greysnapper', name: 'Grey snapper', length: 30, weight: 0.5, method: 'rod' }); return r === 'bag' && !used.has(S.g.bag[0].id); })());
}

currentFixture = 'midgame.json';
{ const src = JSON.parse(raw('midgame.json')), { S } = loadFixture('midgame.json');
  ok('the bag and hold weights are kept exactly', S.g.bag.reduce((a, f) => a + f.weight, 0) === src.bag.reduce((a, f) => a + f.weight, 0) && S.holdKgUsed() === src.hold.reduce((a, f) => a + f.weight, 0));
  ok('the second boat and its hold are kept', Object.keys(S.g.yard.fleet).length === 2 && S.g.yard.fleet['1'].hold.length === 1);
  ok('world position is kept as saved (and marked as the home sea, region 0)', JSON.stringify(S.g.world.boat) === JSON.stringify(src.world.boat) && JSON.stringify(S.g.world.player) === JSON.stringify(src.world.player) && S.g.world.region === 'home' && S.g.world.origin.ix === 0 && S.g.world.origin.iz === 0);
  ok('a save, read back, is the same game', (() => { S.save(); const back = JSON.parse(store.get(SAVE_KEY)); return JSON.stringify({ ...back, world: 0 }) === JSON.stringify({ ...S.g, world: 0 }); })()); }

currentFixture = 'old-version.json';
{ const { S } = loadFixture('old-version.json');
  ok('a species that left the sea is mapped to its stand-in in the bag', S.g.bag[0].speciesId === 'blueparrot' && S.g.bag[0].name === 'Blue parrotfish' && S.g.bag[1].speciesId === 'bluestripedgrunt');
  ok('records of the old species move over, none are lost', S.g.stats.best.blueparrot === 9 && !('napoleonwrasse' in S.g.stats.best) && S.g.stats.best.queenangel === 0.4);
  ok('journal entries are mapped', S.g.journal.s[0] === 'rockbeauty' && !!S.g.journal.p.blueparrot && !S.g.journal.p.napoleonwrasse);
  ok('missing upgrades fall back to level 0', S.g.upgrades.rod === 1 && S.g.upgrades.bag === 0 && S.stat('bagSlots') === 6); }

currentFixture = 'missing-newer.json';
{ const { S } = loadFixture('missing-newer.json');
  ok('the newer fields are simply absent (modules create them on first use)', ['caves', 'seasons', 'contests', 'landlife', 'achievements', 'firstHour'].every((k) => !(k in S.g))); }

currentFixture = 'unknown-extra.json';
{ const src = JSON.parse(raw('unknown-extra.json')), { S } = loadFixture('unknown-extra.json');
  ok('unknown top-level fields survive a load', JSON.stringify(S.g.futureSystem) === JSON.stringify(src.futureSystem));
  ok('unknown fields inside known records survive', S.g.upgrades.telescope === 2 && S.g.stats.hoursPlayed === 12.5 && S.g.bag[0].colour === 'silver' && !!S.g.journal.zz);
  ok('unknown fields survive a save', (() => { S.save(); const back = JSON.parse(store.get(SAVE_KEY)); return !!back.futureSystem && back.upgrades.telescope === 2; })()); }

currentFixture = 'creative.json';
{ const src = JSON.parse(raw('creative.json')), { S, loaded, threw } = loadFixture('creative.json', CREATIVE_SAVE_KEY);
  ok('loading does not throw', !threw && loaded === true);
  ok('coins and mode are kept', S.g.money === src.money && S.g.mode && S.g.mode.id === 'creative' && S.g.mode.unlocked === 1);
  ok('a Creative save is stored apart from the normal game', S.saveKey === CREATIVE_SAVE_KEY && CREATIVE_SAVE_KEY !== SAVE_KEY);
  ok('saving writes back under the Creative key only', (() => { S.save(); return store.has(CREATIVE_SAVE_KEY) && !store.has(SAVE_KEY); })());
  const wrong = loadFixture('creative.json', SAVE_KEY);
  ok('the normal Continue also reads it without throwing (the key decides which game it is)', !wrong.threw); }

// ---- damaged saves: no throw, load() says no, the stored text is left alone
for (const f of ['damaged-truncated.json', 'damaged-garbage.json', 'damaged-null.json']) {
  currentFixture = f;
  const { S, before, loaded, threw, stored } = loadFixture(f);
  ok('loading does not throw', !threw, threw && threw.message);
  ok('load says no', loaded === false);
  ok('the saved text in storage is untouched', stored === raw(f));
  ok('a failed load leaves the game state untouched', JSON.stringify(S.g) === before);
  ok('hasSave still sees it (so the title can say it is damaged)', S.hasSave() === true);
}

// ---- one damaged part: put right on its own, and the rest of the game loads (save-migrate.js repairSave)
currentFixture = 'damaged-bag-null.json';
{ const { S, loaded, threw } = loadFixture(currentFixture);
  ok('it loads without throwing', !threw && loaded === true);
  ok('the coins are kept and the entries that are not fish are dropped', S.g.money === 99 && S.g.bag.length === 0); }
{ store.clear(); const A = createGameState(); A.newGame(); A.save(); const good = JSON.parse(store.get(SAVE_KEY)); const fish = { id: 7, speciesId: 'x', weight: 2 };
  const via = (f) => { const g = JSON.parse(JSON.stringify(good)); g.bag = [fish]; f(g); store.set(SAVE_KEY, JSON.stringify(g)); const T = createGameState(); return T.load() ? T.g : null; };
  ok('a sound save is unchanged', JSON.stringify(via(() => {})) === JSON.stringify({ ...good, bag: [fish] }));
  ok('a missing hold keeps the bag', (() => { const g = via((g) => { delete g.hold; }); return g && g.hold.length === 0 && g.bag[0].id === 7; })());
  ok('coins, clock and day that are not numbers', (() => { const g = via((g) => { g.money = null; g.time = null; g.day = null; }); return g && g.money === 25 && Number.isFinite(g.time) && g.day === 1; })());
  ok('a fish with no number gets its own', (() => { const g = via((g) => { g.bag.push({ speciesId: 'y', weight: null }); }); return g && g.bag.length === 2 && Number.isFinite(g.bag[1].id) && g.bag[1].id !== 7 && g.bag[1].weight === 0; })());
  ok('a boat with no position starts at the dock', via((g) => { g.world = { boat: { x: null, z: 4, heading: 1 } }; })?.world === null);
  // two tabs
  store.clear(); const a = createGameState(), b = createGameState(); a.newGame(); a.g.money = 100; a.save(); b.load(); b.g.money = 9999; b.save(); let why = ''; a.on('savefail', (w) => { why = w; });
  ok('an older tab does not save over a newer save', a.save() === false && why === 'tab' && JSON.parse(store.get(SAVE_KEY)).money === 9999);
  ok('pressing Save does, and the other one is the newest backup', a.save({ now: true, over: true }) === true && JSON.parse(store.get(SAVE_KEY)).money === 100 && JSON.parse(a.store.backups(SAVE_KEY)[0]).money === 9999);
  a.writeWorld = () => { throw new Error('test'); }; const ce = console.error; console.error = () => {}; a.g.money = 5; const okSave = a.save(); console.error = ce;
  ok('a place that cannot be read does not cost the save', okSave && JSON.parse(store.get(SAVE_KEY)).money === 5);
  store.clear(); }

// ---- a newer-version save
currentFixture = 'newer-version.json';
{ const { S, before, loaded, threw, stored } = loadFixture('newer-version.json');
  ok('loading does not throw', !threw);
  ok('the newer save is refused', loaded === false);
  ok('the stored newer save is not overwritten by the load', stored === raw('newer-version.json'));
  ok('the game state is left as a new game', JSON.stringify(S.g) === before);
  ok('no load event fires for a refused save', (() => { store.set(SAVE_KEY, raw('newer-version.json')); const T = createGameState(); let n = 0; T.on('load', () => n++); T.load(); return n === 0; })()); }

// ---- no storage at all, and storage that throws
currentFixture = '(no save)';
{ store.clear(); const S = createGameState(); ok('no save: load says no, no throw', S.load() === false && S.hasSave() === false);
  const saved = globalThis.localStorage; globalThis.localStorage = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); }, removeItem() { throw new Error('blocked'); } };
  const T = createGameState(); let threw = null; let r;
  try { r = [T.load(), T.save(), T.hasSave()]; T.deleteSave(); } catch (e) { threw = e; }
  ok('blocked storage: no throw, load and save say no', !threw && r[0] === false && r[1] === false && r[2] === false, threw && threw.message);
  globalThis.localStorage = saved; }

console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
