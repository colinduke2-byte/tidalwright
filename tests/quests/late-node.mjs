// node --import ./tests/zone/on-index.mjs tests/quests/late-node.mjs
// What the late-game review of version 75 found in the side quests, and stays mended: the landing you marked, two boats in trouble at once,
// an empty pot, a fish let go from the bag, a crab from another island, the helm for a swim, a picture without its fish, a sold load, a guest's whales.
import { rig, ISL, ALL, fish } from './rig.mjs';
import { QUESTS } from '../../quests.js';
import { spotXZ } from '../../quest-parts.js';
let bad = 0, n = 0; const ok = (name, c, why = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + name + (c || !why ? '' : ': ' + why)); if (!c) bad++; };
const Qof = (id) => QUESTS.find((q) => q.id === id), LIST = QUESTS;
const on = (id, rec, o = {}) => { const R = rig({ list: LIST, ...o }); R.quests.data().a[id] = { s: 0, c: null, n: 0, day: 1, ...rec }; return R; };
const rec = (R, id) => R.quests.data().a[id] || null;

// the landing
for (const [c, at] of [['a', [-216, -300]], ['b', [-160, -350]]]) {
  const R = on('q32', { s: 3, c: 'b' }), W = ISL.whalebone, other = c === 'a' ? [-160, -350] : [-216, -300]; R.quests.data().d.q31 = { c, day: 2 };
  R.at(W.x + other[0], W.z + other[1], 'boat'); R.tick(4); ok(`q32: crew are not put ashore at the other landing (marked ${c})`, rec(R, 'q32')?.s === 3);
  R.at(W.x + at[0], W.z + at[1], 'boat'); R.tick(4); ok(`q32: they are at the one you marked (${c})`, !rec(R, 'q32') || rec(R, 'q32').s === 4);
}
{ const R = on('q32', { s: 3, c: 'b' }); R.at(ISL.whalebone.x - 216, ISL.whalebone.z - 300, 'boat'); R.tick(4); ok('q32: a save with no mark can still be finished', !rec(R, 'q32') || rec(R, 'q32').s === 4); }

// two boats at once
{ const R = on('q04', {}); R.quests.data().a.q21 = { s: 0, c: null, n: 0, day: 1 }; const A = { x: -1660, z: -2740 }, B = { x: 4500, z: -172 }, ref = () => R.rescues.incident?.ref;
  R.at(A.x + 2000, A.z, 'boat'); R.tick(3); ok('two rescues: the nearer boat is out', ref() === 'q04', ref()); R.at(B.x - 900, B.z, 'boat'); R.tick(3); ok('two rescues: and the other when you go there', ref() === 'q21', ref());
  R.at(B.x + 9, B.z, 'boat'); R.tick(6); ok('two rescues: she can be reached', rec(R, 'q21').s === 1, JSON.stringify(rec(R, 'q21')));
  R.quests.choose('q21', 'b'); R.tick(3); const inc = R.rescues.incident; inc.towing = true; R.at(A.x, A.z, 'boat'); R.quests.update(0.25); ok('two rescues: never swapped with a boat on your towline', ref() === 'q21b', ref()); }

// the pots, the crab, the swim
{ const R = on('q10', { s: 2, c: 'a', at: { x: 0, z: 200 } }); R.state.emit('pot-hauled', { x: 10, z: 200 }, []); ok('q10: a second pot too close does not count', rec(R, 'q10').s === 2); R.state.emit('pot-hauled', { x: 60, z: 200 }, []); ok('q10: an empty pot on the second patch counts', !rec(R, 'q10') || rec(R, 'q10').s === 3); }
{ const R = on('q10', {}); const c = { ...fish('bluecrab'), method: 'trap' }; R.state.emit('catch', c, 'bag', { x: 4500, z: 0 }); ok('q10: a blue crab from the Cays is not one from the Key', rec(R, 'q10').s === 0); R.state.emit('catch', c, 'bag', { x: 0, z: 300 }); ok('q10: one from off the Key is', rec(R, 'q10').s === 1); }
{ const R = on('q12', {}); R.at(0, 200, 'boat'); R.tick(4); ok('q12: at the helm is not swimming', rec(R, 'q12').s === 0); R.at(0, 200, 'under'); R.tick(4); ok('q12: swimming is', rec(R, 'q12').s === 1); }

// the grunt
{ const R = on('q05', { s: 1 }); const g = R.state.g; g.day = 200; const old = { ...fish('frenchgrunt'), method: 'rod', caughtDay: 199, caughtTime: 0 }; R.quests.choose('q05', 'a'); R.tick(1);
  R.state.emit('bag-release', old); ok('q05: a grunt caught before you chose does not count', rec(R, 'q05')?.s === 2); R.state.emit('bag-release', { ...old, method: 'net', caughtDay: 201 }); ok('q05: nor a netted one', rec(R, 'q05')?.s === 2);
  R.state.emit('bag-release', { ...old, caughtDay: 201 }); ok('q05: one caught since and let go from the bag does', rec(R, 'q05')?.s !== 2); }
{ const R = on('q05', { s: 1 }); R.quests.choose('q05', 'a'); R.state.emit('released', { speciesId: 'frenchgrunt', method: 'rod' }, null); ok('q05: one let go at the boat does', rec(R, 'q05')?.s !== 2); }

// the load
{ const Q = Qof('q02'), R = on('q02', { s: 2, c: 'a' }); R.quests.data().d.q01 = { c: 'a', day: 1 }; R.economy.addCargo('planks', 3); R.state.emit('cargo-sold', {}); ok('q02: nothing is said while the load is aboard', !R.quests.lines.length, R.quests.lines.join());
  R.economy.takeCargo('planks', 2); R.state.emit('cargo-sold', {}); const line = R.quests.lines.join(); ok('q02: selling part of it says what is missing and where to get it', /You still need 2 × seasoned planks aboard\. You can replace them at [A-Z][\w' ]+\.$/.test(line), line); console.log('     ' + line);
  ok('q02: and the journal shows it', R.quests.journalPage.html().includes('You still need 2 × seasoned planks')); const w = spotXZ(Q, Q.steps[3].a); rec(R, 'q02').s = 3; R.at(w.x, w.z, 'boat'); R.tick(8); ok('q02: it does not finish short', rec(R, 'q02')?.s === 3);
  R.economy.addCargo('planks', 2); R.tick(8); ok('q02: bought again, it does', !rec(R, 'q02') || rec(R, 'q02').s === 4); }

// a guest's whales
{ const asked = [], heard = []; const Q = Qof('q34'), w = spotXZ(Q, Q.steps[0]), R = on('q34', { s: 2, c: 'b' }, { mode: 'guest' }); R.net.request = (k) => asked.push(k); R.net.onRequest = (f) => heard.push(f); R.setHour(12); R.at(w.x, w.z, 'land'); R.tick(8);
  ok('q34: a guest beside the host asks the host for the whales, once', asked.join() === 'qwh' && !R.passed.length, asked.join()); R.tw.encounters.mayStart = () => true; R.tick(4 * 42); ok('q34: far from the host they are the guest\'s own', R.passed.length === 1); }
{ const heard = []; const Q = Qof('q34'), w = spotXZ(Q, Q.steps[0]), R = rig({ list: LIST, mode: 'host' }); R.net.onRequest = (f) => heard.push(f); R.net.peers = () => [{ peer: 'p2', p: { pl: { x: at.x, z: at.z } } }]; const at = { x: 0, z: 0 }; R.setHour(12); R.tick(4);
  const ask = () => { for (const f of heard) f('p2', { k: 'qwh' }); }; ask(); ok('q34: a host does not send whales to a friend who is elsewhere', !R.passed.length); at.x = w.x; at.z = w.z; ask(); ask(); ok('q34: and sends one pass to a friend on the cliff', R.passed.length === 1); }

// the co-op giant: the weight a friend hears of is never above the real one
{ const { readFileSync } = await import('node:fs'); const src = readFileSync(new URL('../../town.js', import.meta.url), 'utf8').match(/catchQ\.push\(\[\+\+catchN, .*?, (Math[^\]]+)\]\)/)[1]; const f = new Function('item', 'return ' + src);
  ok('co-op giant: 129.96 kg is under 130 kg for everyone', f({ weight: 129.96 }) < 130 && f({ weight: 129.99996 }) < 130 && f({ weight: 130 }) >= 130 && f({ weight: 130.004 }) >= 130); }
console.log(`${n - bad} of ${n}`); process.exit(bad ? 1 : 0);
