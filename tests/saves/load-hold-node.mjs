// A load never saves the new game's place over the loaded one (node, state.js; wip/p11-seasave):
//   node --import ./tests/zone/on-index.mjs tests/saves/load-hold-node.mjs
// state.load() fires 'load' and 'change'; a handler that saves then (achievements.js, when the load earns an achievement) ran
// state.save() before the lead's applyWorld had put the boat where the save says, so writeWorld() wrote the spawn over the loaded
// place, in the store and in state.g.world (which applyWorld then read). Now a load holds the world until worldApplied():
//   - a save asked for by the load's own events is owed, not written, and is written by worldApplied() with the place applied;
//   - any other save before worldApplied() writes the loaded world as it is, never writeWorld();
//   - a state with no writeWorld (node tests, the old way) saves at once, as before; a new game holds nothing.
import { createGameState, SAVE_KEY } from '../../state.js';

let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); }, removeItem: (k) => { store.delete(k); } };

const SAVED = { boat: { x: 41234.5, z: -812.25, heading: 1.2, anchor: 0, reef: 1 }, player: { mode: 'helm', x: 41234.5, z: -812.25 }, region: 'open', origin: { ix: 10, iz: 0 } };
const SPAWN = { boat: { x: 12, z: 34, heading: 0, anchor: 0, reef: 0 }, player: { mode: 'helm', x: 12, z: 34 }, region: 'home', origin: { ix: 0, iz: 0 } };
function seed(extra = {}) { const S = createGameState(); S.g.money = 77; S.g.world = SAVED; Object.assign(S.g, extra); store.clear(); S.save(); return store.get(SAVE_KEY); }
const storedWorld = () => JSON.parse(store.get(SAVE_KEY)).world;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ---- the bug: a 'change' handler that saves, as an earned achievement does ----
seed();
{ const S = createGameState(); let place = SPAWN; S.writeWorld = () => JSON.parse(JSON.stringify(place));
  let saves = 0; S.on('saved', () => saves++);
  let inside = null; S.on('change', () => { inside = S.save(); });
  ok('the load succeeds', S.load() === true);
  ok('a save asked for by the load\'s own events says yes', inside === true);
  ok('...but writes nothing yet: the stored save is the one loaded', saves === 0 && same(storedWorld(), SAVED), JSON.stringify(storedWorld()));
  ok('...and the loaded world in state.g is not overwritten with the spawn', same(S.g.world, SAVED), JSON.stringify(S.g.world));
  ok('the world is held until the lead applies it', S.worldHeld === true);
  // another save before the world is applied (closing the window while a region loads): the loaded world, never writeWorld()
  S.g.money = 78; ok('a save while held (not from the load) is written, with the loaded world', S.save({ now: true }) === true && same(storedWorld(), SAVED) && JSON.parse(store.get(SAVE_KEY)).money === 78);
  // the lead puts the boat where the save says (index.html applyWorld) and calls worldApplied()
  place = SAVED; S.worldApplied();
  ok('worldApplied() lets go of the hold', S.worldHeld === false);
  // after that, saves use writeWorld() again
  place = { ...SAVED, boat: { ...SAVED.boat, x: 41300 } }; S.save();
  ok('after the world is applied a save writes the live place again', storedWorld().boat.x === 41300); }

// ---- an owed save is written when the world is applied, with the applied place ----
seed();
{ const S = createGameState(); let place = SPAWN; S.writeWorld = () => JSON.parse(JSON.stringify(place));
  S.on('change', () => S.save());
  S.load(); const before = store.get(SAVE_KEY);
  place = { ...SAVED, boat: { ...SAVED.boat, heading: 2.5 } }; let saves = 0; S.on('saved', () => saves++);
  S.worldApplied();
  ok('the save the load asked for is written by worldApplied(), once, with the applied place', saves === 1 && store.get(SAVE_KEY) !== before && storedWorld().boat.heading === 2.5 && storedWorld().boat.x === SAVED.boat.x);
  S.worldApplied(); ok('worldApplied() again writes nothing more', saves === 1); }

// ---- no handler saves: nothing is written by the load or by worldApplied() ----
seed();
{ const S = createGameState(); S.writeWorld = () => SPAWN; let saves = 0; S.on('saved', () => saves++);
  const before = store.get(SAVE_KEY); S.load(); S.worldApplied();
  ok('a load with no save asked for writes nothing', saves === 0 && store.get(SAVE_KEY) === before); }

// ---- the old way: no writeWorld, saves at once; a new game holds nothing ----
seed();
{ const S = createGameState(); S.on('change', () => S.save()); let saves = 0; S.on('saved', () => saves++);
  S.load(); ok('with no writeWorld (as before) a save in a load handler is written at once, and nothing is held', saves === 1 && S.worldHeld === false); }
{ const S = createGameState(); S.writeWorld = () => SPAWN; S.newGame(); let saves = 0; S.on('saved', () => saves++);
  ok('a new game holds nothing: a save writes writeWorld() at once', S.worldHeld === false && S.save() === true && saves === 1 && same(storedWorld(), SPAWN)); }
{ const S = createGameState(); S.writeWorld = () => SPAWN; seed(); S.load(); S.newGame();
  ok('a new game after a load lets go of the hold', S.worldHeld === false); }

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
