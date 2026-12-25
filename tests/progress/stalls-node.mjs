// Steps that could not be finished in the real game: node --import ./tests/zone/on-index.mjs tests/progress/stalls-node.mjs   (no browser)
//   quests that let a small fish go or keep it for the well, the blue crab off Driftwood Key, and the two far-shore boat achievements
import assert from 'node:assert';
const store = new Map(); globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const { createQuests } = await import('../../quests.js'), { createGameState } = await import('../../state.js'), { ISLANDS } = await import('../../atlas.js');
const { potZone, potTable } = await import('../../activities.js'), { createAchievements } = await import('../../achievements.js');
const { REGION, setRegion } = await import('../../region.js');
const isl = (id) => ISLANDS.find((i) => i.id === id);
function quest(id, island, choice, night = false) {
  const state = createGameState(); state.g.time = night ? 1150 : 500; const I = isl(island), player = { mode: 'walk', position: { x: I.x, y: 0, z: I.z } };
  if (night) state.isNight = () => true;
  const tw = { rowing: { out: false } }, Q = createQuests({ state, player, get: () => tw }); assert.ok(Q.take(id).ok);
  for (const m of ['walk', 'swim']) { player.mode = m; tw.rowing.out = m === 'swim'; Q.update(1); }
  assert.ok(Q.choose(id, choice), id + ' can be chosen'); return { state, Q };
}
// the fish the choice gives back are asked about by fishing.js, for exactly as long as the step stands
for (const [id, island, sp, c, night] of [['q05', 'cliffs', 'frenchgrunt', 'a'], ['q06', 'cliffs', 'stripedmullet', 'b'], ['q23', 'cays', 'sardine', 'b'], ['q24', 'cays', 'frenchgrunt', 'a', true], ['q29', 'mangrove', 'stripedmullet', 'b']]) {
  const g = quest(id, island, c, night);
  assert.equal(g.state.letGo(sp, 'rod'), true, `${id}: goes back`); assert.equal(g.state.letGo('cod', 'rod'), false, `${id}: other fish do not`);
  g.state.emit('released', { speciesId: sp, method: 'rod' }); assert.equal(g.state.letGo(sp, 'net'), true, `${id}: the rest of the same net too`); g.Q.update(1); assert.equal(g.state.letGo(sp, 'rod'), false, `${id}: over`); assert.ok(g.Q.done().some((d) => d.id === id), `${id} done`);
  const h = quest(id, island, c, night); if (id === 'q05') { h.state.emit('bag-release', { speciesId: sp, method: 'net' }); assert.ok(!h.Q.done().some((d) => d.id === id), 'q05 asks for a fish caught on rod and line'); }
  h.state.emit('bag-release', { speciesId: sp, method: id === 'q05' ? 'rod' : 'net' }); assert.ok(h.Q.done().some((d) => d.id === id), `${id}: from the bag counts too`);
  const k = quest(id, island, c === 'a' ? 'b' : 'a', night); assert.equal(k.state.letGo(sp, 'net'), false, `${id}: a kept fish stays kept`);
}
{ const g = quest('q23', 'cays', 'a'); g.state.emit('welled', { speciesId: 'sardine', method: 'net' }); assert.ok(g.Q.done().some((d) => d.id === 'q23'), 'sardines in the bait well are kept sardines'); }
// the pot off the Key
const crab = (x, z, d) => potTable(potZone(x, z, d), d).some((q) => q.sp.id === 'bluecrab');
assert.ok(crab(-120, 100, 3) && crab(0, 190, 4), 'blue crabs in the Key\'s shallows'); assert.ok(!crab(60, -84, 4), 'not on the reef itself'); assert.equal(potZone(300, 0, 12), 'reef', 'deeper is as it was'); assert.equal(potZone(60, -84, 4), 'reef');
// achievements 56 and 57 in the one sea: the loader stays on home, region.js has the part
const home = REGION.pkg;
for (const [part, boatId, hoist, row, want] of [['coral', 'outrigger', 1, null, 56], ['north', 'fjordboat', 0, { out: true }, 57]]) for (const at of [part, 'home']) {
  store.clear(); const state = createGameState(), got = [], boat = { pointOfSail: 'Close hauled', speed: 4, twa: 0, hoist, anchored: false };
  const tw = { player: { mode: 'helm', position: { x: 0, y: 0, z: 0 } }, tierId: (r) => r?.id ?? null, regionLoader: { current: { id: 'home' } }, yard: { shown: { id: boatId } }, rowing: row };
  const A = createAchievements({ state, boat, docking: { moored: false }, get: () => tw, journal: { addPage() {} }, toast: { show: (e) => got.push(e.number), clear() {} } });
  setRegion(at === 'home' ? home : { ...home, id: part }); for (let i = 0; i < 800; i++) A.update(1);
  assert.equal(got.includes(want), at !== 'home', `${want} by the ${at}`);
}
setRegion(home);
console.log('PASS: the quests, the crab and the two achievements can be finished');
