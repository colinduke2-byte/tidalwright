// What the first ten quests count: node --import ./tests/zone/on-index.mjs tests/quests/counts-node.mjs   (no browser)
//   birds after a load, one bird not twice, pots measured where they stood, and a choice that can still be changed at its step
import assert from 'node:assert';
const store = new Map(); globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const { createQuests, QUESTS } = await import('../../quests.js'), { createGameState } = await import('../../state.js'), { ISLANDS } = await import('../../atlas.js');
const { createActivities } = await import('../../activities.js');
const isl = (id) => ISLANDS.find((i) => i.id === id), Q = (id) => QUESTS.find((q) => q.id === id);
function game(rec, id) {
  const state = createGameState(), I = isl(Q(id).island), player = { mode: 'walk', position: { x: I.x, y: 0, z: I.z } }, B = { active: true, target: null };
  state.g.quests = { a: { [id]: rec }, d: {}, keep: [] };
  const q = createQuests({ state, player, get: () => ({ birding: B }) });
  const see = (who, x, z, secs = 0.25) => { B.target = who ? { id: Q(id).steps[1].bird, identified: true, who, x, z } : null; for (let t = 0; t < secs; t += 0.25) q.update(0.25); };
  return { state, q, see, player, I, rec: () => state.g.quests.a[id], done: () => q.done().some((d) => d.id === id) };
}
{ // a clock saved by an older version (minutes into another session) does not refuse the birds of this one
  const g = game({ s: 1, c: null, n: 0, day: 1, lt: 900 }, 'q15'); g.see({}, 0, 0); assert.equal(g.rec().s, 2, 'the first pelican after a load counts'); assert.ok(!('lt' in g.rec())); }
{ const g = game({ s: 3, c: 'b', n: 0, day: 1 }, 'q15'), a = {}, b = {}, c = {};
  g.see(a, 0, 0, 60); assert.equal(g.rec().n, 1, 'one bird held in the glasses for a minute is one');
  g.see(null, 0, 0, 5); g.see(a, 90, 0, 2); assert.equal(g.rec().n, 1, 'nor when it is lost for a moment');
  g.see(b, 5, 0); assert.equal(g.rec().n, 2, 'another bird'); g.see(c, 6, 0); assert.equal(g.rec().n, 2, 'too soon to be sure'); g.see(c, 6, 0, 8); assert.ok(g.done(), 'three'); }
{ const g = game({ s: 3, c: 'b', n: 0, day: 1 }, 'q28'), a = {};   // one cuckoo at two perches will do
  g.see(a, 0, 0, 2); g.see(null, 0, 0, 30); g.see(a, 3, 0, 1); assert.equal(g.rec().n, 1, 'the same perch'); g.see(null, 0, 0, 30); g.see(a, 40, 0, 1); assert.ok(g.done(), 'another perch'); }
{ // two pots 32 m apart, hauled from a boat between them (the review's case: 24 m by the boat)
  const g = game({ s: 0, c: null, n: 0, day: 1 }, 'q10'), I = g.I, act = createActivities({ state: g.state, world: { groundAt: () => -4 }, boat: { position: { x: I.x, y: 0, z: I.z }, heading: 0 }, player: g.player }); g.player.mode = 'crew';
  const pot = (id, x) => { g.state.g.activities.pots.push({ id, x: I.x + x, z: I.z, depth: 4, zone: 'flats', setDay: 0, setAbs: 0, q: 1, catch: [{ speciesId: 'bluecrab', name: 'Blue crab', length: 0.2, weight: 0.4 }] }); };
  pot(901, 100); g.player.position.x = I.x + 104; assert.ok(act.haulPot(901).ok); assert.equal(g.rec().s, 1); assert.deepEqual(g.rec().at, { x: I.x + 100, z: I.z }, 'the pot, not the boat');
  g.q.choose('q10', 'a'); pot(902, 132); g.player.position.x = I.x + 128; assert.ok(act.haulPot(902).ok); assert.ok(g.done(), '32 m apart is apart'); }
{ // the way chosen can be changed until its step is done
  const g = game({ s: 2, c: 'b', n: 0, day: 1 }, 'q06'); assert.ok(g.q.journalPage.html().includes('data-act="a"')); assert.ok(!g.q.choose('q06', 'b')); assert.ok(g.q.choose('q06', 'a')); assert.equal(g.state.letGo('stripedmullet'), false);
  g.state.emit('welled', { speciesId: 'stripedmullet', method: 'net' }); assert.equal(g.rec().n, 1); g.q.choose('q06', 'b'); g.q.choose('q06', 'a'); assert.equal(g.rec().n, 0, 'and starts its count again');
  for (let i = 0; i < 2; i++) g.state.emit('welled', { speciesId: 'stripedmullet', method: 'net' }); assert.ok(g.done()); assert.ok(!g.q.choose('q06', 'b'), 'not once it is done'); }
console.log('PASS: what the quests count'); process.exit(0);
