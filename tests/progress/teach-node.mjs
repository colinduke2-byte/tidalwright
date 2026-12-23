// The boat lessons, rewards in turn, jobs that lead somewhere, and the word after a break: node --import ./tests/zone/on-index.mjs tests/progress/teach-node.mjs
import assert from 'node:assert';
const store = new Map(); globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const { createTips, tipsOf, MOMENT_TOASTS } = await import('../../tips.js'), { createGameState } = await import('../../state.js'), { STEPS } = await import('../../firsthour.js');
const { createTurns } = await import('../../reward-turns.js'), { createQuests, QUEST_TUNE } = await import('../../quests.js'), { ISLANDS } = await import('../../atlas.js');
// ---- words: the guide's own
const step = (id) => STEPS.find((s) => s.id === id);
assert.equal(MOMENT_TOASTS.tack.line, step('tack').say); assert.equal(MOMENT_TOASTS.dock.line, step('dock').say);
// ---- lessons
function game(sail = {}, watch = {}) {
  const state = createGameState(); state.hour = () => 12; const s = { twa: 1.2, speed: 2, sailing: true, big: false, moored: false, near: false, ...sail }, w = { reef: 0, hint: '', oars: false };
  const T = createTips({ state, player: { mode: 'helm', position: { x: 0, z: 0 } }, boat: { position: { x: 0, z: 0 } }, watch: { sail: () => s, reefed: () => w.reef > 0, sailHint: () => w.hint, oarsOut: () => w.oars, ...watch } });
  return { state, s, w, T, run: (secs) => { for (let i = 0; i < secs * 2; i++) T.update(0.5); } };
}
{ const g = game(); g.s.twa = 0.2; g.s.speed = 0.1; g.run(10); assert.ok(!g.T.seen('tack'), 'not at once'); g.run(12); assert.ok(g.T.seen('tack'), 'stuck head to wind: how to tack'); }
{ const g = game(); g.run(2); g.s.twa = 0.1; g.run(2); g.s.twa = -1.2; g.run(1); assert.ok(g.T.seen('tack'), 'she tacked: never said'); }
{ const g = game(); g.w.reef = 1; g.run(1); g.w.hint = 'Overpowered: reef the sails (R)'; const seen = tipsOf(g.state).seen; g.run(1); assert.ok(seen.reef, 'reefed by themselves first: never said'); }
{ const g = game({ big: true }); g.run(5); assert.ok(!g.T.seen('dock')); g.s.near = true; g.run(3); assert.ok(g.T.seen('dock'), 'a bigger boat comes up to a dock'); }
{ const g = game({ big: true, moored: true, near: true, speed: 0 }); g.run(5); assert.ok(!g.T.seen('dock'), 'bought and lying at the quay is not docking her'); }
{ const g = game({ near: true }); g.run(5); assert.ok(!g.T.seen('dock'), 'the first boat has the guide'); }
{ const g = game({ big: true }); g.state.g.yard = { tier: 2 }; g.T.reset(); assert.ok(g.T.seen('dock') && g.state.g.tips.seen, 'an old save with a bigger boat is not taught it'); }
{ const g = game(); g.state.on('load', () => g.T.reset()); g.state.newGame(); assert.ok(!g.T.seen('tack'), 'a new game (its load comes before the guide is made) can still be taught to tack');
  g.state.g.firstHour = { choice: 'free', done: false, off: true, seen: {} }; g.s.twa = 0.2; g.s.speed = 0.1; g.run(25); assert.ok(g.T.seen('tack'), 'and is, head to wind'); }
{ const g = game(); g.state.g.savedAt = 1; delete g.state.g.firstHour; g.T.reset(); assert.ok(g.T.seen('tack'), 'a save from before the guide is not'); }
{ const g = game(); g.state.g.firstHour = { choice: 'guided', done: false, off: false, seen: {} }; g.w.oars = true; g.run(5); g.w.oars = false; g.run(2); g.state.g.firstHour.done = true; const n = Object.keys(tipsOf(g.state).seen).join(); g.run(3); assert.equal(n, 'oars', 'a tip that waited through the guide and is no longer needed is dropped'); }
// ---- rewards in turn
{ let t = 0; const q = [], T = createTurns({ now: () => t, later: (fn, ms) => { const h = { fn, at: t + ms }; q.push(h); return h; }, stop: (h) => { const i = q.indexOf(h); if (i >= 0) q.splice(i, 1); } });
  const to = (x) => { for (;;) { q.sort((a, b) => a.at - b.at); if (!q.length || q[0].at > x) break; const h = q.shift(); t = Math.max(t, h.at); h.fn(); } t = x; };
  const log = []; const put = (n, ms, o) => T.take(() => log.push([n, t]), ms, o);
  put('job', 5200); put('job2', 5200); put('ach', 4200, 'a'); assert.deepEqual(log, [['job', 0]], 'the first at once'); to(20000);
  assert.deepEqual(log.map((l) => l[0]), ['job', 'job2', 'ach']); assert.ok(log[1][1] >= 5200 && log[2][1] >= log[1][1] + 5200, 'none over another'); assert.ok(!T.busy());
  T.hold(9000); put('late', 100); to(24100); assert.equal(log.at(-1)[0], 'late', 'waits four seconds for the journal, no more');
  put('x', 100, 'a'); put('y', 100, 'a'); T.drop('a'); to(40000); assert.ok(!log.some((l) => l[0] === 'y')); }
// ---- the word after a break
for (const [mins, want] of [[90, 1], [5, 0]]) {
  store.clear(); const s = createGameState(), I = ISLANDS.find((i) => i.id === 'home'), said = [];
  s.g.quests = { a: { q10: { s: 0, c: null, n: 0, day: 1 } }, d: {}, keep: [] };
  const Q = createQuests({ state: s, player: { mode: 'walk', position: { x: I.x, z: I.z } }, journal: { toast: (h) => said.push(h), recheck() {} }, get: () => ({}) });
  s.g.savedAt = Date.now() - mins * 60000; s.emit('load'); for (let i = 0; i < 80; i++) Q.update(0.25);
  assert.equal(said.filter((h) => /Set a pot on the mud/.test(h)).length, want, `${mins} minutes away`);
}
console.log('PASS: lessons, rewards in turn, the word after a break'); process.exit(0);
