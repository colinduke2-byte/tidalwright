// P2-11 (perf review 2): the trophies' medal count (the journal's paid sets) is taken again when the journal's paid list changes,
// not every 2 s. Checks, on a fake clock: the count is right after a set is paid and after a load, a set another module adds
// later is still counted within 2 s, and the journal's sets are counted far less often than before (old: every 2 s).
//   node --import ./tests/zone/on-index.mjs tests/own/own-paid-node.mjs
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const THREE = await import('three');
const { createOcean, createBoat } = await import('../../ocean.js');
const Y = await import('../../shipyard.js');
const DL = await import('../../boatlooks.js');
const OW = await import('../../ownership.js');
let fails = 0;
const ok = (name, pass, info = '') => { if (!pass) fails++; console.log(`${pass ? 'ok  ' : 'FAIL'} ${name}${info !== '' ? `  [${typeof info === 'string' ? info : JSON.stringify(info)}]` : ''}`); };
let T = 1000; performance.now = () => T;
const scene = new THREE.Scene(), ocean = createOcean(scene);
const boat = createBoat(scene, ocean, { groundAt: () => -30, spawn: { x: 0, z: 0, heading: 0 } });
const state = { g: { money: 1e6, deck: null, own: null, day: 9, stats: { best: { snapper: 4.2 } }, journal: { r: ['a'] } }, on() {}, emit() {}, save() {}, addLoot() { return 'bag'; } };
const rec = Y.cleanYard({ tier: 0, owned: [0, 1, 2], up: {} });
const yard = { get record() { return rec; }, get shown() { return rec; }, update() {} };
DL.createBoatLooks({ state, boat, yard });
// a journal as journal.js has it: sets() runs every set; paid = its id is in data().r
const ids = ['a', 'b', 'c'];
let setsCalls = 0;
const journal = { data: () => state.g.journal, sets: () => { setsCalls++; const r = state.g.journal.r; return ids.map((id) => ({ id, done: true, paid: r.includes(id) })); } };
const own = OW.createOwnership({ state, boat, yard, journal });
const run = (secs) => { for (let i = 0; i < secs * 60; i++) { T += 1000 / 60; own.update(1 / 60); } };
run(1);
ok('the medals count the paid sets', own.trophies().sets === 1, own.trophies());
setsCalls = 0; run(60);
ok('a minute with nothing paid counts the sets at most twice (before: 30 times)', setsCalls <= 2, `${setsCalls} counts`);
state.g.journal.r.push('b'); run(2.1);
ok('a set paid shows within the trophies\' 2 s, as before', own.trophies().sets === 2, own.trophies());
state.g.journal = { r: ['a', 'b', 'c'] }; run(2.1);
ok('a load (a new journal record) is counted again', own.trophies().sets === 3, own.trophies());
state.g.journal.r.push('late'); run(2.1);
ok('a paid id with no set yet does not count', own.trophies().sets === 3, own.trophies());
ids.push('late'); run(2.1);
ok('a set another module adds later counts within 2 s, as before', own.trophies().sets === 4, own.trophies());
setsCalls = 0; run(60);
ok('and then the count rests again', setsCalls <= 2, `${setsCalls} counts`);
process.exit(fails ? 1 : 0);
