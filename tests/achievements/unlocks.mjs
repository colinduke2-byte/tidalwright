import assert from 'node:assert/strict';
import { ACHIEVEMENTS, createAchievements } from '../../achievements.js';
import { createGameState } from '../../state.js';

const storage = new Map();
globalThis.localStorage = {
  getItem: (key) => storage.get(key),
  setItem: (key, value) => storage.set(key, value),
};
const state = createGameState();
storage.set(state.saveKey, JSON.stringify({ version: 1, money: 41, day: 7 }));
const notices = [];
const boat = { pointOfSail: 'Beam reach', speed: 2, twa: 1.5 };
const docking = { moored: false };
let page;
const ach = createAchievements({ state, boat, docking,
  journal: { addPage: (value) => { page = value; } },
  toast: { show: (entry) => notices.push(entry.number), clear() {} },
});
assert.equal(state.load(), true);
assert.equal(state.g.achievements, undefined);
assert.equal(state.g.money, 41);
assert.match(page.html(), /Hidden achievement/);
assert.doesNotMatch(page.html(), /Reef before rain/);

const checks = [
  [1, () => { if (!ach.dayOf('wind-across-the-beam')) { ach.update(9); assert.equal(ach.dayOf('wind-across-the-beam'), null); } ach.update(1); }],
  [2, () => { boat.twa = 0.9; ach.update(0.1); boat.twa = 0.1; ach.update(0.1); boat.twa = -0.9; ach.update(0.1); }],
  [4, () => {
    if (!ach.dayOf('easy-alongside')) {
      docking.moored = true;
      docking.mooring = { berth: { id: 'home:l' } };
      ach.update(0.1);
      assert.equal(ach.dayOf('easy-alongside'), null);
    }
    docking.mooring = { berth: { id: 'gull:r' } };
    ach.update(0.1);
  }],
  [5, () => { state.g.yard = { tier: 0, fleet: [{ up: { cleats: 1 } }] }; state.emit('change'); }],
  [9, () => state.emit('catch', { method: 'rod' })],
  [10, () => { state.emit('released', { how: 'hand' }, 'aquarium'); state.emit('released', { how: 'hand' }); }],
  [22, () => { state.g.cliffdive = { all: true }; state.emit('cliffdive', {}); }],
  [23, () => state.emit('photo', { key: 'bird:pelican', paid: 20 })],
  [25, () => { state.g.birding = { ph: { osprey: [2, 3, 2, 1] } }; state.emit('photo', { key: 'bird:osprey' }); }],
  [30, () => state.emit('home-built', 'house')],
  [34, () => { state.g.wild = { aq: { fish: [{}] } }; state.emit('change'); }],
  [35, () => { state.g.wild.res = { log: [{ o: 'released' }] }; state.emit('change'); }],
  [36, () => state.emit('cooked', { r: 'wahoostew' })],
  [48, () => { state.g.carvings = { test: 7 }; state.emit('change'); }],
];
for (const [number, act] of checks) {
  const count = notices.length;
  act();
  act();
  assert.deepEqual(notices.slice(count), [number]);
}
assert.deepEqual(checks.map(([number]) => number), ACHIEVEMENTS.filter((entry) => entry.event).map((entry) => entry.number));
assert.deepEqual(page.count(), [checks.length, 49]);
assert.match(page.html(), /Unlocked on day 7\./);
assert.equal(state.load(), true);
assert.equal(ach.dayOf('first-fish-aboard'), 7);
assert.equal(state.g.money, 41);
console.log(`PASS: ${checks.length} unlock conditions fire once and optional progress survives loading.`);
