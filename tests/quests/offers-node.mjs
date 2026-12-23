// node --import ./tests/zone/on-index.mjs tests/quests/offers-node.mjs [-v]
// When the 26 quests are offered: a player on the income curve of tests/econ/sim.mjs, from hour 1 to hour 45, who puts in at the next island
// every ROUND minutes, takes what is offered there and ends it by his next visit. One offer at a time, in order; the hours without anything
// new (19.5 to 23.5 and 34 to 42) get something; the coins stay within 5 % of the income of those hours. Then: co-op, the switches, old saves.
import assert from 'node:assert/strict';
import { rig, ALL, ISL, walk } from './rig.mjs';
import { QUESTS, WAITING, createQuests } from '../../quests.js';
import { QUEST_ON, WHEN, ORDER, questOn, MORE } from '../../quests-more.js';
import { playHours } from '../../quest-parts.js';
import * as SR from '../../seasons-rules.js';
let n = 0; const ok = (name, c, why = '') => { n++; assert.ok(c, `${name} ${why}`); console.log('PASS  ' + name); };
const CURVE = [[0, 0], [1, 455], [5, 4203], [20, 43467], [50, 162280]], earned = (h) => { for (let i = 1; i < CURVE.length; i++) if (h <= CURVE[i][0]) { const [a, x] = CURVE[i - 1], [b, y] = CURVE[i]; return x + (h - a) / (b - a) * (y - x); } return 162280; };
const ISLES = ['home', 'cliffs', 'atoll', 'whalebone', 'volcano', 'mangrove', 'cays', 'cliffs'];
const LV = [['aquarium', 25.4], ['smokehouse', 5.4], ['house', 17.2]];
function play(round, rest = 0) {   // round: minutes between two landings; rest: the share of visits on which he takes nothing
  const R = rig({ ready: false }), g = R.state.g, log = [], open = new Map(); let k = 0, most = 0, seen = new Set(), x = 7; const rnd = () => (x = (x * 16807) % 2147483647) / 2147483647;
  for (let h = 1; h < 45; h += round / 60, k++) {
    g.day = 1 + Math.floor(h * 3); g.stats.earned = earned(h) * 0.6; g.money = 5000; R.setHour(12); g.light = h > 12 ? { lit: 3 } : null; for (const [b, at] of LV) g.home.lv[b] = h >= at ? 1 : 0;
    R.season = SR.calendar(g.day).season;
    const isle = ISLES[k % ISLES.length], I = ISL[isle], d = R.quests.data(); R.at(I.x, I.z, 'land'); R.quests.update(0.25);
    for (const id of Object.keys(d.a)) if (open.get(id) < k) { const Q = ALL.find((q) => q.id === id), c = rnd() < 0.5 ? 'a' : 'b'; delete d.a[id]; d.d[id] = { c, day: g.day }; log.find((e) => e.id === id).done = h; }   // (each quest itself is played in walk-node.mjs)
    const s = R.quests.shown(); most = Math.max(most, s.length);
    for (const id of s) { if (!seen.has(id)) { seen.add(id); log.push({ id, h, isle }); } if (rnd() >= rest && R.quests.take(id).ok) open.set(id, k + 1); }
  }
  return { log, most };
}
for (const [round, rest] of [[8, 0], [12, 0.3], [20, 0.3]]) {
  const { log, most } = play(round, rest), hs = log.map((e) => e.h), inR = (a, b) => hs.filter((h) => h >= a && h <= b);
  if (process.argv.includes('-v')) console.log(log.map((e) => `${e.h.toFixed(1)} ${e.id} ${e.isle}`).join('\n'));
  const cnt = {}; for (const h of hs) cnt[Math.floor(h)] = (cnt[Math.floor(h)] || 0) + 1; console.log(`landing every ${round} min: ${log.length} offered;`, Object.entries(cnt).map(([h, c]) => `${h}:${c}`).join(' '));
  ok(`${round} min: never two offers at one place`, most <= 1);
  ok(`${round} min: none before hour 15`, hs[0] >= 15, hs[0]);
  ok(`${round} min: new work between hours 19.5 and 23.5`, inR(19.5, 23.5).length >= 3, inR(19.5, 23.5).length); ok(`${round} min: and between 34 and 42`, inR(34, 42).length >= 3, inR(34, 42).length);
  let gap = 0, at = 0; const H = [15, ...hs, 42]; for (let i = 1; i < H.length; i++) if (H[i] - H[i - 1] > gap) { gap = H[i] - H[i - 1]; at = H[i - 1]; } console.log(`  longest wait ${gap.toFixed(1)} h, from hour ${at.toFixed(1)}`); ok(`${round} min: no wait over 4 hours between hours 15 and 42`, gap < 4, gap.toFixed(1));
  ok(`${round} min: each offered once done what it follows`, log.every((e) => !WHEN[e.id].after || log.find((f) => f.id === WHEN[e.id].after)?.done <= e.h));
  if (round === 8) ok('all 26 are offered by hour 45', log.length === 26, MORE.map((q) => q.id).filter((id) => !log.some((e) => e.id === id)).join());
  for (const [a, b] of [[15, 24], [24, 34], [34, 45], [15, 45]]) { const pay = log.filter((e) => e.done >= a && e.done < b).reduce((s, e) => s + ALL.find((q) => q.id === e.id).coins, 0), inc = earned(b) - earned(a); console.log(`  hours ${a} to ${b}: ${pay} coins from quests, ${Math.round(inc)} income: ${(100 * pay / inc).toFixed(1)} %`); if (a === 15 && b === 45) ok(`${round} min: pay within 5 % of income over hours 15 to 45`, pay / inc < 0.05, (pay / inc).toFixed(3)); }
}
ok('the hour of play is read from what is earned, never ahead of the clock and never under half of it', (() => { const g = { day: 61, stats: { earned: 43467 * 0.6 } }; return Math.abs(playHours(g) - 20) < 0.1 && playHours({ day: 4, stats: { earned: 1e6 } }) === 1 && playHours({ day: 121, stats: { earned: 0 } }) === 20 && Number.isFinite(playHours({})) && Number.isFinite(playHours(null)); })());
// the switches
// All 26 are on since their words were approved (23 December). FIRST: the game as it is with every one of them switched off.
const FIRST = QUESTS.filter((q) => !WHEN[q.id]);
ok('every quest has its switch, and all are on', MORE.length === 26 && MORE.every((q) => QUEST_ON[q.id] === true) && ORDER.length === 26);
ok('on: in the game, and none is listed as waiting', QUESTS.length === 36 && FIRST.length === 10 && WAITING.length === 0); ok('one line turns one off', (() => { QUEST_ON.q25 = false; const r = !questOn('q25', '') && questOn('q01', ''); QUEST_ON.q25 = true; return r; })());
{ const R = rig({ list: FIRST }); for (const I of Object.values(ISL)) { R.at(I.x, I.z, 'land'); R.tick(1); ok(`off: nothing of the 26 at ${I.id}`, !R.quests.offers().some((id) => WHEN[id])); } ok('off: it cannot be taken', !R.quests.take('q25').ok && !R.state.questCrabs && !R.rescues.incident?.ref?.startsWith('q')); }
{ const R = rig({ list: [...FIRST, MORE.find((q) => q.id === 'q25')] }); const I = ISL.mangrove; R.at(I.x, I.z, 'land'); R.tick(1); ok('switched on: the first ten come before it at the same place', R.quests.shown().length === 1 && R.quests.shown()[0] !== 'q25'); }
{ const R = rig({ list: [MORE.find((q) => q.id === 'q20')] }), I = ISL.cays; R.at(I.x, I.z, 'land'); R.tick(1); ok('q20 alone switched on is offered although q19 is off', R.quests.shown()[0] === 'q20'); const g = R.state.g;
  R.quests.take('q20'); R.setHour(12); R.at(I.x - 74, I.z + 112, 'row'); R.tick(2); ok('q20: rowing out by day does not count', g.quests.a.q20.s === 0); R.setHour(22); R.at(I.x - 74, I.z + 112, 'boat'); R.tick(2); ok('q20: nor under sail', g.quests.a.q20.s === 0);
  R.at(I.x - 74, I.z + 112, 'row'); R.tick(2); R.look(I.x + 10, I.z); R.tick(1); R.state.emit('photo', { key: 'scene:x', stars: 1 }); ok('q20: a one-star picture does not count', g.quests.a.q20.s === 1); R.look(I.x - 300, I.z + 400); R.tick(1); R.state.emit('photo', { key: 'scene:x', stars: 3 }); ok('q20: nor one facing away', g.quests.a.q20.s === 1); }
// an old save, a save from a build that had the quest on, broken records
{ const R = rig({ list: FIRST }); R.state.g.quests = undefined; R.reload(); ok('a save without quests loads', Object.keys(R.quests.data().a).length === 0);
  R.state.g.quests = { a: { q25: { s: 2, n: 1, c: '', w: 3 } }, d: { q01: { c: 'a', day: 4 }, q05: { c: 'a', day: 3 } }, keep: ['A shallow approach mark'] }; R.reload(); const d = R.quests.data();
  ok('one under way whose switch is off is let go, what was done is kept', !d.a.q25 && d.d.q01 && d.d.q05 && d.keep.length === 1); R.quests.journalPage.count(); }
{ const R = rig(); R.state.g.quests = { a: { q25: { s: 99 }, q01: { s: 'x' }, q26: null, q31: { s: 1, n: 'z', w: 'q', c: 7 } }, d: {}, keep: [] }; R.reload(); R.tick(8); ok('broken records do no harm: the quests still answer, and offer one', Array.isArray(R.quests.offers()) && Array.isArray(R.quests.shown())); const a = R.state.g.quests.a; ok('a record that is no record is not kept running', !a.q26 && (!a.q25 || Number.isFinite(a.q25.s)) && (!a.q01 || Number.isFinite(a.q01.s)), JSON.stringify(a)); }
// co-op: a guest is offered no boat in trouble (the host's sea is the one that is drawn), and what one player does is his own
{ const R = rig({ mode: 'guest' }), I = ISL.cliffs; R.at(I.x, I.z, 'land'); R.tick(1); ok('a guest is not offered the boats in trouble', !['q04', 'q21', 'q32'].some((id) => { const Q = ISL[ALL.find((q) => q.id === id).island]; R.at(Q.x, Q.z, 'land'); R.quests.data().d.q31 = { c: 'a', day: 1 }; R.tick(1); return R.quests.offers().includes(id); }));
  for (const id of ['q01', 'q07', 'q13', 'q19', 'q25', 'q30', 'q33', 'q35']) { const S = rig({ mode: 'guest' }); S.quests.data().d.q27 = { c: 'a', day: 1 }; const r = walk(S, ALL.find((q) => q.id === id), 'b'); ok(`a guest plays ${id} to its reward`, r.ok, r.why); }
  for (const id of ['q04', 'q21', 'q32']) for (const c of ['a', 'b']) { const S = rig({ mode: 'host' }); S.quests.data().d.q31 = { c: 'a', day: 1 }; const r = walk(S, ALL.find((q) => q.id === id), c); ok(`a host plays ${id} ${c} to its reward`, r.ok, r.why); } }
{ // the save of a quest boat goes through the rescue record's own cleaner; the ordinary rescues still come
  const R = rig(); R.season = 'rains'; const Q = ALL.find((q) => q.id === 'q04'), I = ISL.cliffs; R.at(I.x, I.z, 'land'); R.tick(1); R.quests.take('q04'); R.tick(3); ok('her boat is out while the quest asks for her', R.rescues.incident?.ref === 'q04'); const m = R.quests.data().a.q04; m.s = 9; R.at(9000, 9000, 'boat'); R.tick(2); ok('and gone when it does not', !R.rescues.incident || !/^q\d/.test(R.rescues.incident.ref)); }
console.log(`${n} checks\nALL PASS`); process.exit(0);
