// The ship's boat saves its real region and place (node): shipsboat-rules.js and a state.js save and load round trip.
//   node --import ./tests/zone/on-index.mjs tests/saves/shipsboat-node.mjs
import { createGameState, SAVE_KEY } from '../../state.js';
import { stamp, isHere, localIn, adopt, STEP } from '../../shipsboat-rules.js';
import { SHIFT_STEP } from '../../origin.js';

let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); }, removeItem: (k) => { store.delete(k); } };
const roundTrip = (g) => { store.clear(); const A = createGameState(); Object.assign(A.g, g); A.save(); const B = createGameState(); B.load(); return B.g.shipsBoat; };

ok('the rules use the origin step', STEP === SHIFT_STEP);

// at sea: the open sea, origin (14, 3) steps, local (1200, -340)
const sea = stamp({ out: 1, x: 1200, z: -340, h: 1.5, tier: 4 }, 'open', 14 * STEP, 3 * STEP);
ok('stamped at sea: the real region and the origin in steps', sea.region === 'open' && sea.origin.ix === 14 && sea.origin.iz === 3);
const g1 = { x: sea.x + 14 * STEP, z: sea.z + 3 * STEP };
ok('at sea: origin + local is the global place', g1.x === 58544 && g1.z === 11948);
const back = roundTrip({ shipsBoat: sea });
ok('at sea: a save and load round trip keeps every field', JSON.stringify(back) === JSON.stringify(sea), JSON.stringify(back));
ok('at sea: it is here in the open sea and not at home or in the test region', isHere(back, 'open') && !isHere(back, 'home') && !isHere(back, 'test'));
ok('at sea: entered at the same origin it is where it was saved', JSON.stringify(localIn(back, 14 * STEP, 3 * STEP)) === JSON.stringify({ x: 1200, z: -340 }));
{ const l = localIn(back, 15 * STEP, 3 * STEP);
  ok('at sea: entered one step east it is one step west, in local metres', l.x === 1200 - STEP && l.z === -340, JSON.stringify(l));
  const c = { ...back }; adopt(c, 15 * STEP, 3 * STEP);
  ok('adopt moves the record into the new frame and marks the new origin', c.x === 1200 - STEP && c.origin.ix === 15 && c.origin.iz === 3 && c.region === 'open'); }

// in the test region, whose origin is its `at`
const tst = stamp({ out: 1, x: -50, z: 80, h: 0, tier: 4 }, 'test', 3 * STEP, -2 * STEP);
const tback = roundTrip({ shipsBoat: tst });
ok('in the test region: kept by a round trip, and here only in the test region', JSON.stringify(tback) === JSON.stringify(tst) && isHere(tback, 'test') && !isHere(tback, 'open') && !isHere(tback, 'home'));
ok('in the test region: a boat left there stays recorded while the player is elsewhere', roundTrip({ shipsBoat: tback }).region === 'test' && tback.x === -50 && tback.origin.ix === 3 && tback.origin.iz === -2);

// home, and saves from before the marks
const home = stamp({ out: 1, x: 10, z: 20, h: 0.5, tier: 4 }, 'home', 0, 0);
ok('at home: region home, origin 0, and it is here at home', home.region === 'home' && home.origin.ix === 0 && home.origin.iz === 0 && isHere(home, 'home') && !isHere(home, 'open'));
ok('a v3 record with no origin is the home sea at origin 0', JSON.stringify(localIn({ out: 1, x: 7, z: 9, region: 'home' }, 0, 0)) === '{"x":7,"z":9}' && isHere({ out: 1, x: 1, z: 1 }, 'home'));
ok('a hoisted boat is not here anywhere', !isHere({ out: 0 }, 'home') && !isHere(null, 'home'));
ok('a damaged origin is read as the home sea', JSON.stringify(localIn({ out: 1, x: 5, z: 6, origin: { ix: 'a' } }, 0, 0)) === '{"x":5,"z":6}');
ok('(sanity) the save key is the usual one', typeof SAVE_KEY === 'string');

console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
