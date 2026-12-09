// Contests (agent contests, Phase 8): the pure rules. node --import ./tests/zone/on-index.mjs tests/contests/pure.mjs
import { addFish, emptyScore, rankKey, rankRows, prizeFor, PRIZE, scoreText, clockText, encodeContest, decodeContest, scoreFromPresence,
  standingFromPresence, migrateContestSave, raceMark, bearingWord, RACE, CONTESTS } from '../../contests.js';
let fails = 0, checks = 0;
const ok = (n, c, d = '') => { checks++; if (!c) fails++; console.log(`${c ? 'ok  ' : 'FAIL'} ${n}${d ? '  ' + d : ''}`); };

const s = emptyScore(), kinds = new Set();
addFish(s, kinds, { speciesId: 'sardine', weight: 0.1 }); addFish(s, kinds, { speciesId: 'sardine', weight: 0.12 }); addFish(s, kinds, { speciesId: 'tuna', weight: 8.4 });
addFish(s, kinds, { speciesId: 'idol', weight: 3, loot: true }); addFish(s, kinds, { speciesId: 'x', weight: 0 }); addFish(s, kinds, null);
ok('fish count, best fish in grams, and kinds', s.c === 3 && s.a === 8400 && s.b === 2, JSON.stringify(s));
ok('treasure and zero-weight fish do not count', !kinds.has('idol') && !kinds.has('x'));

const rows = [{ id: 'a', name: 'Ana', score: { a: 2000, b: 3, c: 4, t: 0 } }, { id: 'b', name: 'Ben', score: { a: 5000, b: 3, c: 2, t: 0 } }, { id: 'c', name: 'Cy', score: emptyScore() }];
let r = rankRows('biggest', rows);
ok('biggest fish: Ben first, Ana second, Cy has no rank', r.map((x) => x.id + x.rank).join() === 'b1,a2,c0', r.map((x) => x.id + x.rank).join());
r = rankRows('species', rows);
ok('most kinds: a tie on kinds goes to the heavier best fish', r.map((x) => x.id + x.rank).join() === 'b1,a2,c0');
r = rankRows('species', [{ id: 'a', name: 'A', score: { a: 100, b: 2, c: 2, t: 0 } }, { id: 'b', name: 'B', score: { a: 100, b: 2, c: 5, t: 0 } }]);
ok('a full tie shares the rank', r[0].rank === 1 && r[1].rank === 1);
r = rankRows('race', [{ id: 'a', name: 'A', score: { a: 0, b: 0, c: 0, t: 900 } }, { id: 'b', name: 'B', score: { a: 0, b: 0, c: 0, t: 612 } }, { id: 'c', name: 'C', score: emptyScore() }]);
ok('race: the faster time is first, no finish is no rank', r.map((x) => x.id + x.rank).join() === 'b1,a2,c0');
ok('rankKey: no score is 0 for every kind', ['biggest', 'species', 'race'].every((k) => rankKey(k, emptyScore()) === 0) && rankKey('nope', s) === 0);

ok('prizes: one per rank, none for a lone scorer or rank 4', prizeFor(1, 2) === PRIZE[0] && prizeFor(2, 3) === PRIZE[1] && prizeFor(3, 3) === PRIZE[2] && prizeFor(1, 1) === 0 && prizeFor(4, 4) === 0 && prizeFor(0, 3) === 0);
ok('prizes are in order and modest', PRIZE[0] > PRIZE[1] && PRIZE[1] > PRIZE[2] && PRIZE[0] <= 500);

ok('texts are plain sentences', scoreText('biggest', { a: 2400 }) === '2.4 kg' && scoreText('species', { a: 8400, b: 1 }) === '1 kind, best 8.4 kg' && scoreText('race', { t: 753 }) === '1 min 15 s' && scoreText('race', { t: 0 }) === 'still racing' && scoreText('biggest', emptyScore()) === 'nothing yet');
ok('clockText', clockText(605) === '10:05' && clockText(0) === '0:00' && clockText(-3) === '0:00');

const C = { id: 'ab', kind: 'race', dur: 1200, left: 801.4, mark: 'the-seam', over: false };
const wire = encodeContest(C, rows);
const back = decodeContest(JSON.parse(JSON.stringify(wire)));
ok('a contest survives the wire', back && back.id === 'ab' && back.kind === 'race' && back.left === 801 && back.mark === 'the-seam' && back.rows.length === 3 && back.rows[1].name === 'Ben' && back.rows[1].score.a === 5000, JSON.stringify(back).slice(0, 160));
ok('the wire block is small', JSON.stringify(wire).length < 400, String(JSON.stringify(wire).length));
ok('bad wire data is refused', decodeContest(null) === null && decodeContest({ i: 'x', k: 'wrestling' }) === null && decodeContest({ k: 'race' }) === null && decodeContest({ i: 'q', k: 'race', m: 'nowhere', r: [[9, 1, 1, 1, 1], 'x'], p: ['a'], n: ['A'] }).rows.length === 0);
ok('a name with control characters is cleaned', decodeContest({ i: 'q', k: 'biggest', p: ['a'], n: ['Be\u0007n'.repeat(10)], r: [[0, 1, 0, 1, 0]] }).rows[0].name.length <= 16);
ok('presence score only counts for its own contest', scoreFromPresence(['ab', 100, 2, 3, 0], 'ab').a === 100 && scoreFromPresence(['zz', 100, 2, 3, 0], 'ab').a === 0 && scoreFromPresence(null, 'ab').a === 0 && scoreFromPresence(['ab', 'x', NaN, -4, 1e12], 'ab').a === 0);
ok('standing from presence', standingFromPresence(['', 0, 0, 0, 0, 4200, 7, 'Tuna']).best === 4200 && standingFromPresence(['', 0, 0, 0, 0, 4200, 7, 'Tuna']).n === 7 && standingFromPresence(undefined).n === 0);
ok('save migration keeps a clean record', migrateContestSave({ paid: ['a:b', 4], wins: 2, played: 3 }).paid.length === 1 && migrateContestSave(null).wins === 0 && migrateContestSave({ wins: -5 }).wins === 0);
ok('race marks are real fishing spots with positions', RACE.marks.every((id) => { const m = raceMark(id); return m && Number.isFinite(m.x) && Number.isFinite(m.z); }) && raceMark('moon') === null);
ok('bearing words (north is -z)', bearingWord(0, 0, 0, -100) === 'north' && bearingWord(0, 0, 100, 0) === 'east' && bearingWord(0, 0, 0, 100) === 'south' && bearingWord(0, 0, -100, 0) === 'west');
ok('every contest has a name and minutes', Object.values(CONTESTS).every((c) => c.name && c.minutes > 0 && c.blurb));
console.log(`${checks - fails} of ${checks} checks passed.`);
process.exit(fails ? 1 : 0);
