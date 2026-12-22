// A save aboard the fjord boat loads (Phase 13 task 1.5), node only, a few seconds:
//   node --import ./tests/zone/on-index.mjs tests/fleet/fjordboat-save-node.mjs
// The yard record with the fjord boat sailed and owned (every part that fits her, a name and a paint) goes through the real
// state.js save and load and shipyard.js cleanYard (as createShipyard does on load): her tier, parts, name and paint come back,
// and ship.js builds her from that record (specOf, refitBoatModel) with her tune, sail plan and oars. The co-op string
// (encodeYard / decodeYard) carries her too. She is found by tierOf('fjordboat'), never by a number.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const THREE = await import('three');
const { createGameState, SAVE_KEY } = await import('../../state.js');
const Y = await import('../../shipyard.js');
const { createOcean, createBoat } = await import('../../ocean.js');
const { refitBoatModel, RIG } = await import('../../ship.js');
const { ROW_TIERS } = await import('../../rowing.js');

let fails = 0;
const ok = (name, cond, info = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${info ? '  ' + info : ''}`); if (!cond) fails++; };
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); }, removeItem: (k) => { store.delete(k); } };

const F = Y.tierOf('fjordboat');
ok('the fjord boat is a shipyard tier', F > 0 && Y.TIERS[F].id === 'fjordboat' && RIG[F].small === 'fjordboat', `tier ${F}`);
// every part that fits her; of the deck gear as much as she has slots for (the pot hauler is a third choice for them)
const up = {}, kinds = {}; for (const k of [...Y.UP_KEYS].sort((p, q) => (p === 'hauler') - (q === 'hauler'))) { const kind = Y.KIND_OF[k]; if (Y.partFits(F, k) && !(k === 'hauler' && kinds[kind] >= Y.slotCap(F, kind))) { up[k] = Y.UPGRADES[k].levels.length; kinds[kind] = (kinds[kind] | 0) + 1; } }
ok('she takes parts (rudder, copper, lanterns, the bait tub and casks)', ['rudder', 'copper', 'lights', 'bait', 'casks'].every((k) => up[k]), Object.keys(up).join());

{ const all = { ...up, hauler: 3 }, c = Y.cleanYard({ tier: F, owned: [0, F], fleet: { 0: {}, [F]: { up: all } }, store: [], kits: 0, paid: {} }, true), kept = Y.UP_KEYS.filter((k) => c.fleet[F].up[k]).length + c.store.length;
  ok('one part more than she has slots for goes to storage: nothing is lost', kept === Object.keys(all).length && c.store.length === (up.hauler ? 0 : 1), `${kept} of ${Object.keys(all).length}`); }

// a game aboard her: saved, then loaded into a fresh state
const S = createGameState();
S.g.yard = { tier: F, owned: [0, F], fleet: { 0: {}, [F]: { up, look: { hull: 2, flag: 3 }, name: 'Skarv' } }, store: [], kits: 0, paid: {} };
S.g.money = 1234;
ok('the save is written', S.save({ now: true }) === true && !!store.get(SAVE_KEY));
const S2 = createGameState();
ok('the save loads', S2.load() === true);
const y = Y.cleanYard(S2.g.yard, true);
ok('she is the boat sailed, and owned', y.tier === F && y.owned.includes(F), JSON.stringify({ tier: y.tier, owned: y.owned }));
const b = y.fleet[F];
ok('her parts come back, none sent to storage', Y.UP_KEYS.every((k) => (b.up[k] | 0) === (up[k] | 0)) && y.store.length === 0, JSON.stringify(b.up));
ok('her name and paint come back', b.name === 'Skarv' && b.look.hull === 2 && b.look.flag === 3);

// she is built from the loaded record, as the game draws her
const scene = new THREE.Scene(), ocean = createOcean(scene);
const boat = createBoat(scene, ocean, { groundAt: () => -60, spawn: { x: 0, z: 0, heading: 0 } }), model = boat.debug.model;
let threw = null; try { refitBoatModel(model, ocean.look, Y.specOf({ ...y, up: b.up, look: b.look, name: b.name }, 0)); } catch (e) { threw = e; }
ok('ship.js builds her from it', !threw && model.tiller && model.helmGrip > 0, threw ? threw.message : `grip ${model.helmGrip}`);
Y.applyTune(boat, F, b.up); Y.createSailPlan(boat, F);
ok('her tune is hers', boat.tune.tier === F && boat.tune.point < -0.3, `point ${boat.tune.point}`);
ok('her oars are in ROW_TIERS: three pairs', ROW_TIERS[F] && ROW_TIERS[F].pairs === 3);

// co-op: her spec as a friend receives it
const code = Y.encodeYard({ tier: F, up: b.up, look: b.look, name: b.name }, 2), back = Y.decodeYard(code);
ok('the co-op string carries her', back && back.tier === F && back.name === 'Skarv' && back.cloth === 2, code);

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
