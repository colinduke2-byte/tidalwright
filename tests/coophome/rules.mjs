// Co-op home sync rules (agent coophome). No browser:
//   node --import ./tests/zone/on-index.mjs tests/coophome/rules.mjs
// Checks coophome-rules.js: the garden share, the sleep vote, the fast travel rule, who pays for a build, the gifts, the
// grants (each applied once), the rescue joiners and the encodings the host publishes (they must fit the presence limits:
// strings of 64 characters, arrays of 32 entries). Includes randomised property checks.
import * as R from '../../coophome-rules.js';

let fails = 0, passes = 0;
const ok = (c, msg, v = '') => { if (c) passes++; else fails++; if (!c || process.env.V) console.log(`${c ? 'PASS' : 'FAIL'} ${msg}${v !== '' ? ' : ' + JSON.stringify(v) : ''}`); };
let seed = 777; const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
const ri = (n) => Math.floor(rnd() * n);
const fits = (v, d = 0) => d <= 6 && (typeof v === 'string' ? v.length <= 64 : typeof v === 'number' ? Math.abs(v) <= 1e6 : Array.isArray(v) ? v.length <= 32 && v.every((x) => fits(x, d + 1)) : v && typeof v === 'object' ? Object.keys(v).length <= 48 && Object.values(v).every((x) => fits(x, d + 1)) : true);

// ---- 1. the garden share
ok(R.pickShare(7, false) === 7, 'alone a pick takes all of it');
ok(R.pickShare(7, true) === 4 && R.pickShare(1, true) === 1 && R.pickShare(0, true) === 0, 'in co-op half, rounded up');
for (let i = 0; i < 500; i++) { const n = ri(200), s = R.pickShare(n, true); if (!(s <= n && s >= n / 2 && n - s <= s)) { ok(false, 'share bounds', [n, s]); break; } }
ok(true, 'the share never takes more than there is, nor leaves the other player more than the picker');   // lint-allow always-true: a property loop reports ok(false) on the first violation, this row is its pass
ok(R.pickShare(-3, true) === 0 && R.pickShare(NaN, false) === 0, 'bad counts take nothing');

// ---- 2. the sleep vote
ok(R.sleepAllReady(true, []) === true, 'alone in a game the night passes at once');
ok(R.sleepAllReady(true, [true, true]) && !R.sleepAllReady(true, [true, false]) && !R.sleepAllReady(false, [true]), 'the night passes only when everyone has turned in');

// ---- 3. fast travel
ok(R.travelBlock('solo', 'Ann', []) === null, 'solo: fast travel as before');
ok(/host decides/.test(R.travelBlock('guest', 'Ann', [])) && /Ann/.test(R.travelBlock('guest', 'Ann', [])), 'a guest is told the host decides, by name');
ok(R.travelBlock('host', '', [{ name: 'Bo', role: 'guest', aboard: true }]) === null, 'host with everyone aboard may go');
const tb = R.travelBlock('host', '', [{ name: 'Bo', role: 'guest', aboard: false }, { name: 'Cy', role: 'guest', aboard: false }]);
ok(/Bo and Cy are not on the boat/.test(tb) && /^[A-Z]/.test(tb) && /\.$/.test(tb), 'host is told who is missing, in a sentence', tb);

// ---- 4. who pays for a build
let p = R.payBuild(500, 200, 1000);
ok(p.ok && p.fromFund === 200 && p.fromPurse === 300, 'the fund pays first, then the purse', p);
p = R.payBuild(500, 800, 0); ok(p.ok && p.fromFund === 500 && p.fromPurse === 0, 'a full fund pays alone', p);
p = R.payBuild(500, 100, 300); ok(!p.ok && /Not enough money/.test(p.reason) && /100/.test(p.reason), 'short: the reason names the fund and the purse', p.reason);
for (let i = 0; i < 500; i++) {
  const c = ri(5000), f = ri(5000), m = ri(5000), q = R.payBuild(c, f, m);
  if (q.fromFund + q.fromPurse !== c || q.fromFund > f || q.fromFund < 0 || q.fromPurse < 0 || q.ok !== (q.fromPurse <= m) || (q.fromPurse > 0 && q.fromFund !== f)) { ok(false, 'payBuild property', [c, f, m, q]); break; }
}
ok(true, 'payBuild: the parts always add up, the fund is emptied before the purse, never overspent');   // lint-allow always-true: a property loop reports ok(false) on the first violation, this row is its pass
ok(R.guestPays(300, 300).ok && !R.guestPays(301, 300).ok && /Key fund holds 300/.test(R.guestPays(301, 300).reason), 'a guest build needs the whole cost in the fund');

// ---- 5. gifts and counts
const ids = ['wood', 'stone', 'rope', 'glass'];
ok(JSON.stringify(R.decodeCounts(ids, R.encodeCounts(ids, { wood: 12, rope: 3 }))) === JSON.stringify({ wood: 12, rope: 3 }), 'counts round trip');
ok(JSON.stringify(R.decodeCounts(ids, 'junk')) === '{}' && JSON.stringify(R.decodeCounts(ids, [-4, 'x', 2.7])) === JSON.stringify({ rope: 2 }), 'damaged counts decode safely');
for (let i = 0; i < 300; i++) {
  const have = {}, want = {}; for (const id of ids) { if (rnd() < 0.7) have[id] = ri(50); if (rnd() < 0.7) want[id] = ri(50); }
  const g = R.giftOf(have, want);
  if (!Object.entries(g.give).every(([id, n]) => n > 0 && n <= (have[id] | 0) && n <= (want[id] | 0)) || g.total !== Object.values(g.give).reduce((a, b) => a + b, 0)) { ok(false, 'giftOf property', [have, want, g]); break; }
}
ok(true, 'a gift never gives more than the giver has, nor more than is wanted');   // lint-allow always-true: a property loop reports ok(false) on the first violation, this row is its pass
ok(JSON.stringify(R.giftOf({ wood: 5 }).give) === '{"wood":5}', 'give all gives everything');
ok(JSON.stringify(R.missingMats({ wood: 10, stone: 4 }, { wood: 3, stone: 9 })) === '{"wood":7}', 'what is missing from the store');

// ---- 6. grants are applied once each
const seen = new Set(), cg = { n: 5, g: [['bob', 1, 'coins', 200, 'Paid.'], ['ann', 2, 'note', 0, 'Hi.'], ['bob', 3, 'note', 0, 'Done.']] };
let got = R.decodeGrants(cg, 'bob', seen);
ok(got.length === 2 && got[0].kind === 'coins' && got[0].a === 200 && got[1].b === 'Done.', 'a guest reads only its own grants', got);
ok(R.decodeGrants(cg, 'bob', seen).length === 0, 'the same grants again are not applied twice');
cg.g.push(['bob', 4, 'coins', 50, 'More.']); got = R.decodeGrants(cg, 'bob', seen);
ok(got.length === 1 && got[0].seq === 4, 'a new grant is applied');
ok(R.decodeGrants({ g: [['bob', 'x', 1], 'junk', null] }, 'bob', new Set()).length === 0 && R.decodeGrants(null, 'bob', new Set()).length === 0, 'damaged grants are ignored');

// ---- 7. rescue joiners
const players = [{ peer: 'h', role: 'host', x: 0, z: 0 }, { peer: 'g1', role: 'guest', x: 100, z: 0 }, { peer: 'g2', role: 'guest', x: 5000, z: 0 }, { peer: 'g3', role: 'guest', x: 9000, z: 0 }];
const j = R.rescueJoiners(players, 0, 0, new Set(['g3']));
ok(j.includes('g1') && j.includes('g3') && !j.includes('g2') && !j.includes('h'), 'joiners: guests close by and those who helped, never the host', j);

// ---- 8. outposts, village and rescue as published
const sites = {}; for (let i = 0; i < 40; i++) sites['site' + i] = { built: ['jetty', 'hut', 'stall', 'store', 'smoke', 'beacon'].slice(0, 1 + ri(6)) };
const eo = R.encodeOutposts(sites), dO = R.decodeOutposts(eo);
ok(fits(eo), 'outposts fit the presence limits');
ok(eo.every(([id]) => JSON.stringify(dO[id]) === JSON.stringify(sites[id].built)), 'outposts round trip');
ok(JSON.stringify(R.decodeOutposts([['BAD ID!', 'j'], ['ok', 'jzq'], 7])) === '{"ok":["jetty"]}', 'damaged outposts decode safely');
const members = [{ id: 'nell', source: 'rescue', status: 'crew', station: 'look' }, { id: 'rosa', source: 'rescue', status: 'villager', job: 'landingkeeper', home: 'house' }, { id: 'town1', source: 'town', status: 'villager' }];
const ev = R.encodeVillage(members), dv = R.decodeVillage(ev, (id) => id.toUpperCase());
ok(fits(ev) && dv.length === 2 && dv[0].station === 'look' && dv[1].job === 'landingkeeper' && dv[1].name === 'ROSA', 'the village round trips, townsfolk stay out', dv);
ok(R.decodeVillage({ a: [['<script>', 'helm']], v: [['x', 'BAD JOB', 'h']] }).length === 1 && R.decodeVillage({ v: [['x', 'BAD JOB', 'h']] })[0].job === null, 'damaged village entries are dropped');
const inc = { ref: 'nell', kind: 'ship', x: 123.456, z: -88.04, h: 1.2345, step: 2, taken: 1, towing: true, sink: 41.6, seen: true, pump: 3 };
const er = R.encodeRescue(inc, 2), dr = R.decodeRescue(er);
ok(fits(er) && dr.ref === 'nell' && dr.kind === 'ship' && Math.abs(dr.x - 123.5) < 0.06 && dr.step === 2 && dr.towing && dr.sink === 42 && dr.seen && dr.gc === 2 && dr.pump === 1, 'the rescue round trips', dr);
ok(R.encodeRescue(null) === null && R.decodeRescue(null) === null && R.decodeRescue(['BAD REF']) === null, 'no rescue, or a damaged one, is none');

// ---- 9. the tables
ok(R.COOP_RULES.giveCoins.every((n) => Number.isInteger(n) && n > 0) && R.COOP_PICK_SHARE === R.COOP_RULES.pickShare, 'the numbers are in the table');

console.log(`${fails ? 'FAIL' : 'PASS'} coophome rules: ${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
