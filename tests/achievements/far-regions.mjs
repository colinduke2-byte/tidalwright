// Achievements 51 to 61 (far regions, voyages and big boats), node only, about 2 s:
//   node --import ./tests/zone/on-index.mjs tests/achievements/far-regions.mjs
// Each one is unlocked on a fresh game by the event or samples its real detection path reads (voyage.js's 'landfall' event, the
// shipsboat event, the samples over window.__tw's regionLoader, yard, cold and rowing; fakes stand in for them), and ONLY it
// unlocks (54 with 53, which a 100 km leg earns too): no other achievement is earned on the way. 58 and 60 are the hidden ones. Their text is the approved wording, word for word.
import assert from 'node:assert/strict';
import { ACHIEVEMENTS, createAchievements } from '../../achievements.js';
import { STEAM_NAMES } from '../../achievements-steam.js';
import { createGameState } from '../../state.js';

const storage = new Map();
globalThis.localStorage = { getItem: (k) => (storage.has(k) ? storage.get(k) : null), setItem: (k, v) => storage.set(k, String(v)), removeItem: (k) => storage.delete(k) };

const WORDS = {
  51: ['A far shore', 'Sail yourself from the home sea to the coral chain and make landfall.'],
  52: ['The cold coast', 'Make landfall in the north after a voyage.'],
  53: ['A day by the vane', 'Sail a voyage leg of 100 km with the vane or course keeper steering.'],
  54: ['Stores to spare', 'Make landfall after a long voyage with the water and food not yet low.'],
  55: ['Every sea charted', 'Chart the coral chain and the north.'],
  56: ['The long paddle', 'Sail the reef outrigger three kilometres in the coral chain.'],
  57: ['Oars in the fjord', 'Row the fjord boat two kilometres in the north.'],
  58: ['Warm again', "Chill to nearly full in the north's water, then warm up at a stove or a fire without going under."],
  59: ['Dry for a morning', 'Spend ten minutes in the cold water of the north in a drysuit.'],
  60: ['A ship of four masts', 'Make landfall at another region at the helm of the four-masted barque.'],
  61: ['Down from the davits', "Lower the ship's boat from the barque's davits and hoist it aboard again."],
};
const NEW = ACHIEVEMENTS.filter((a) => a.number >= 51);
assert.equal(ACHIEVEMENTS.length, 61);
assert.deepEqual(NEW.map((a) => a.number), [51, 52, 53, 54, 55, 56, 57, 58, 59, 60, 61]);
for (const a of NEW) {
  assert.deepEqual([a.name, a.description], WORDS[a.number], `the approved text of ${a.number}`);
  assert.equal(a.id, a.name.toLowerCase().replace(/'/g, '').replace(/[^a-z0-9]+/g, '-'), `the id of ${a.number} follows its name`);
  assert.equal(STEAM_NAMES[a.id], 'TW_' + a.id.toUpperCase().replace(/-/g, '_'), `the Steam name of ${a.number}`);
}
assert.deepEqual(NEW.filter((a) => a.hidden).map((a) => a.number), [58, 60], 'only 58 and 60 are hidden');

function game() {
  storage.clear();
  const state = createGameState();
  storage.set(state.saveKey, JSON.stringify({ version: 1, money: 1, day: 5 }));
  let page; const notices = [];
  const boat = { pointOfSail: 'Close hauled', speed: 0, twa: 0, hoist: 0, anchored: true };
  const tw = { player: { mode: 'walk', position: { x: 0, y: 0, z: 0 }, breath: 1 }, tierId: (rec) => rec?.id ?? null,
    regionLoader: { current: { id: 'home' } }, yard: { shown: { id: 'sloop' }, record: { id: 'sloop' } } };
  const ach = createAchievements({ state, boat, docking: { moored: false }, get: () => tw, journal: { addPage: (v) => { page = v; } }, toast: { show: (e) => notices.push(e.number), clear() {} } });
  state.load();
  return { state, boat, tw, ach, notices, page: () => page };
}
const land = (g, ev) => g.state.emit('landfall', { from: 'home', to: 'cay', tier: 'sloop', stores: 2, km: 0, ...ev });
const spin = (g, secs) => { for (let i = 0; i < secs; i++) g.ach.update(1); };

const paths = {
  51: (g) => land(g, { to: 'coral' }),
  52: (g) => land(g, { to: 'north' }),
  53: (g) => land(g, { km: 120 }),
  54: (g) => land(g, { km: 120, stores: 0 }),
  55: (g) => { g.state.g.chart = { regions: { coral: { state: 'charted' }, north: { explored: 'x' } }, log: [] }; g.ach.update(0.1); },
  56: (g) => { Object.assign(g.boat, { hoist: 1, anchored: false, speed: 4 }); g.tw.regionLoader.current = { id: 'coral' }; g.tw.yard.shown = { id: 'outrigger' }; spin(g, 800); },
  57: (g) => { Object.assign(g.boat, { hoist: 0, anchored: false, speed: 4 }); g.tw.regionLoader.current = { id: 'north' }; g.tw.yard.shown = { id: 'fjordboat' }; g.tw.rowing = { out: true }; spin(g, 600); },
  58: (g) => { g.tw.cold = { meter: 0.9, temp: 4, drysuit: false }; g.ach.update(0.1); g.tw.cold.meter = 0.02; g.ach.update(0.1); },
  59: (g) => { g.tw.cold = { meter: 0, temp: 4, drysuit: true }; g.tw.player.mode = 'dive'; spin(g, 650); },
  60: (g) => land(g, { tier: 'barque' }),
  61: (g) => { g.tw.yard.record = { id: 'barque' }; g.state.emit('shipsboat', true); g.state.emit('shipsboat', false); },
};
for (const a of NEW) {
  const g = game();
  assert.equal(g.ach.dayOf(a.id), null);
  paths[a.number](g);
  assert.deepEqual(g.notices, a.number === 54 ? [53, 54] : [a.number], `${a.number} ${a.id} unlocks by itself`);   // (a 100 km leg that ends with the stores not low earns 53 as well as 54)
  assert.equal(g.ach.dayOf(a.id), 5);
}

// near misses that must stay locked
{ const g = game(); land(g, { from: 'north', to: 'coral' }); land(g, { to: 'cay', km: 99 }); land(g, { tier: 'brig' }); assert.deepEqual(g.notices, [], 'near landfalls earn nothing'); land(g, { km: 150, stores: 1 }); assert.deepEqual(g.notices, [53], 'a long leg with the stores low earns 53 but not 54'); }
{ const g = game(); g.state.g.chart = { regions: { coral: { state: 'charted' }, north: { state: 'heard' } }, log: [] }; g.ach.update(0.1); assert.deepEqual(g.notices, [], 'a sea only heard of is not charted'); }
{ const g = game(); g.tw.cold = { meter: 0.7, temp: 4 }; g.ach.update(0.1); g.tw.cold.meter = 0; g.ach.update(0.1); assert.deepEqual(g.notices, [], '58 needs the chill to nearly full first'); }
{ const g = game(); g.state.emit('shipsboat', true); g.state.emit('shipsboat', false); assert.deepEqual(g.notices, [], '61 is the barque\'s boat only'); }
// the distance and the minutes are kept in the save
{ const g = game(); Object.assign(g.boat, { hoist: 1, anchored: false, speed: 4 }); g.tw.regionLoader.current = { id: 'coral' }; g.tw.yard.shown = { id: 'outrigger' }; spin(g, 100);
  assert.equal(Math.round(g.state.g.achProg.outriggerM), 400); }
// the journal: a hidden one reads as hidden until it is earned
{ const g = game(); assert.doesNotMatch(g.page().html(), /Warm again|A ship of four masts/); assert.match(g.page().html(), /Hidden achievement/); assert.match(g.page().html(), /A far shore/); paths[58](g); assert.match(g.page().html(), /Warm again/); }

console.log('PASS: achievements 51 to 61 each unlock alone by their own detection path, near misses stay locked, 58 and 60 are hidden.');
