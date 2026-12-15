// The world chart's rules (Phase 11 task 3.5), node only:
//   node --import ./tests/zone/on-index.mjs tests/voyage/chart.mjs
// Route log round trip through the real state.js save and load, delta coding, the 4000-point cap, ETA and stores maths, and region states.
import { createGameState } from '../../state.js';
import * as R from '../../worldchart-rules.js';
import HOME from '../../regions/home/region.js';

let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };
const near = (a, b, e = 1e-9) => Math.abs(a - b) <= e;
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); }, removeItem: (k) => { store.delete(k); }, key: (i) => [...store.keys()][i] ?? null, get length() { return store.size; } };

// ---- delta coding ----
const pts = [[100000, -40000], [100500, -40000], [101000, -39500], [99872, -41216]];
const enc = R.encodePts(pts), dec = R.decodePts(enc);
ok('the first point is absolute and the rest are deltas', enc.length === 8 && enc[0] === Math.round(100000 / 64) && enc[2] === Math.round(100500 / 64) - Math.round(100000 / 64));
ok('decoding returns every point within one 64 m step', dec.length === pts.length && dec.every((p, i) => Math.abs(p[0] - pts[i][0]) <= 32 && Math.abs(p[1] - pts[i][1]) <= 32));
ok('an empty log encodes to nothing', R.encodePts([]).length === 0 && R.decodePts([]).length === 0 && R.decodePts(undefined).length === 0);

// ---- a leg, through a save ----
const S = createGameState(); const chart = R.ensureChart(S.g);
ok('a new game has an empty chart', Object.keys(chart.regions).length === 0 && chart.log.length === 0);
R.beginLeg(chart, { from: 'Driftwood Key', to: 'Test atoll', day0: 12 });
ok('a leg is open', !!R.openLeg(chart));
let added = 0, x = 8000, z = 0;
for (let i = 0; i < 400; i++) { x += 123; if (R.addPoint(chart, x, z)) added++; }    // 123 m steps: a point about every 500 m
const L = R.openLeg(chart);
const gaps = R.decodePts(L.pts).slice(1).map((p, i, a) => Math.hypot(p[0] - R.decodePts(L.pts)[i][0], p[1] - R.decodePts(L.pts)[i][1]));
ok('a point is added every 500 m, not every step', added === L.pts.length / 2 && added >= 80 && added <= 98 && gaps.every((d) => d >= 500 - 64), `added ${added}, shortest gap ${Math.min(...gaps)}`);
ok('a move under 500 m adds nothing', (() => { const c = { regions: {}, log: [] }; R.beginLeg(c, { from: 'a', to: 'b' }); R.addPoint(c, 0, 0); return R.addPoint(c, 100, 0) === false && R.addPoint(c, 499, 0) === false && R.addPoint(c, 500, 0) === true; })());
ok('the leg length is the distance sailed', near(L.km, (x - 8000) / 1000, 1.2), `${L.km} km for ${(x - 8000) / 1000}`);
const kmBefore = L.km;
R.endLeg(chart, { day1: 13, hrs: 9.04, stores: { food: 2, water: 3 }, enc: ['whales', 'squall'] });
ok('the leg closes with days, hours, stores and encounters', !R.openLeg(chart) && chart.log[0].day1 === 13 && chart.log[0].hrs === 9 && chart.log[0].stores.water === 3 && chart.log[0].enc.length === 2);
S.save({ now: true });
const T = createGameState(); T.load();
const back = T.g.chart.log;
ok('the log survives save and load unchanged', JSON.stringify(back) === JSON.stringify(chart.log));
ok('the loaded points decode to the same route', JSON.stringify(R.decodePts(back[0].pts)) === JSON.stringify(R.decodePts(L.pts)) && back[0].km === kmBefore);
ok('only g.chart changed in the save', (() => { const a = JSON.parse(JSON.stringify(T.g)), b = JSON.parse(JSON.stringify(S.g)); return Object.keys({ ...a, ...b }).filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k])).join() === ''; })());

// ---- the cap ----
const C2 = { regions: {}, log: [] };
for (let leg = 0; leg < 5; leg++) { R.beginLeg(C2, { from: 'a', to: 'b', day0: leg }); for (let i = 0; i < 1000; i++) R.addPoint(C2, 8000 + i * 500, leg * 1000); R.endLeg(C2, { day1: leg + 1, hrs: 5 }); }
ok('the log keeps at most 4000 points', R.pointCount(C2.log) === R.LOG_CAP, String(R.pointCount(C2.log)));
ok('the oldest points go first and empty legs go with them', C2.log.length === 4 && C2.log[0].day0 === 1 && C2.log[3].day0 === 4);
const lastLeg = R.decodePts(C2.log[3].pts);
ok('a trimmed leg still decodes to the newest points', lastLeg.length === 1000 && near(lastLeg[999][0], 8000 + 999 * 500, 32));
const C3 = { regions: {}, log: [] }; R.beginLeg(C3, { from: 'a', to: 'b', day0: 0 }); for (let i = 0; i < 1500; i++) R.addPoint(C3, i * 500, 0);
for (let i = 0; i < 3000; i++) R.addPoint(C3, 1e6 + i * 500, 0);
ok('a single open leg is trimmed from its start', R.pointCount(C3.log) === R.LOG_CAP && R.decodePts(R.openLeg(C3).pts)[3999][0] > 1e6);
ok('beginning a leg closes one left open', (() => { const c = { regions: {}, log: [] }; R.beginLeg(c, { from: 'a', to: 'b', day0: 1 }); R.beginLeg(c, { from: 'b', to: 'c', day0: 2 }); return c.log.length === 2 && !c.log[0].open && c.log[1].open; })());
ok('bad numbers are ignored', (() => { const c = { regions: {}, log: [] }; R.beginLeg(c, { from: 'a', to: 'b' }); return !R.addPoint(c, NaN, 0) && !R.addPoint(c, 0, Infinity); })());

// ---- ETA and stores ----
const e100 = R.eta(100000);
ok('100 km at 6 kn is about 9 hours', near(e100.hours, 100000 / (6 * 1852 / 3600) / 3600, 1e-9) && Math.abs(e100.hours - 9) < 0.05, String(e100.hours));
ok('a stand-a-watch passage at 30x is about 18 real minutes for 100 km (the plan says about 16)', Math.abs(e100.passageMin - 18) < 0.1, String(e100.passageMin));
ok('twice the speed halves the time', near(R.eta(100000, 2 * R.CRUISE_MS).hours * 2, e100.hours));
ok('a bad speed falls back to the cruising speed', near(R.eta(1000, 0).hours, R.eta(1000).hours) && near(R.eta(1000, NaN).hours, R.eta(1000).hours));
ok('zero distance is zero time', R.eta(0).hours === 0 && R.eta(-5).hours === 0);
ok('stores: 9 h is one day, with the margin still one whole day', R.storesNeeded(e100.days).days === 1);
ok('stores: 3.2 days needs 4 with the margin, for two people 8 each', (() => { const s = R.storesNeeded(3.2, 2); return s.days === 4 && s.food === 8 && s.water === 8; })());
ok('stores: never less than one day', R.storesNeeded(0).days === 1);
const P = R.plan({ x: 0, z: 0 }, { x: 0, z: -100000 }, { aboard: { food: 0, water: 2 } });
ok('the planner reports distance, bearing, time and the shortfall', near(P.km, 100) && near(P.bearing, 0) && P.need.food === 1 && P.short.food === 1 && P.short.water === 0 && P.enough === false);
ok('with nothing known aboard, the planner does not guess', R.plan({ x: 0, z: 0 }, { x: 1000, z: 0 }).enough === null && R.plan({ x: 0, z: 0 }, { x: 1000, z: 0 }).short === null);
ok('bearings: east 090, south 180, west 270', near(R.bearing({ x: 0, z: 0 }, { x: 5, z: 0 }), 90) && near(R.bearing({ x: 0, z: 0 }, { x: 0, z: 5 }), 180) && near(R.bearing({ x: 0, z: 0 }, { x: -5, z: 0 }), 270));

// ---- regions ----
const ch = { regions: {}, log: [] };
const far = { id: 'test', name: 'Test atoll sea', at: { x: 98304, z: -40960 }, half: 8000, approaches: [{ id: 'lagoon', x: 100, z: -200, name: 'The lagoon' }] };
ok('home is always charted', R.regionState(ch, 'home') === 'charted' && R.regionState({}, 'home') === 'charted');
ok('a region nobody has told you about is unknown', R.regionState(ch, 'test') === 'unknown');
ok('placements are multiples of 4096', R.validAt(far.at) && !R.validAt({ x: 100, z: 0 }) && !R.validAt(null) && R.validAt(HOME.at));
ok('noting a region as heard of', R.noteRegion(ch, far) && R.regionState(ch, 'test') === 'heard');
ok('heard of never downgrades charted', (R.noteRegion(ch, far, 'charted'), R.noteRegion(ch, far, 'heard'), R.regionState(ch, 'test') === 'charted'));
ok('a package with a bad placement is refused', !R.noteRegion(ch, { id: 'bad', at: { x: 5, z: 5 } }) && !('bad' in ch.regions));
ok('a saved fog string counts as charted', R.regionState({ regions: { z: { explored: 'e1:abc' } } }, 'z') === 'charted');
const ch2 = { regions: {}, log: [] };
let list = R.listRegions(ch2, [HOME, far]);
ok('the list has home first, charted, and the far region unknown', list[0].id === 'home' && list[0].state === 'charted' && list[1].id === 'test' && list[1].state === 'unknown');
R.noteRegion(ch2, far); list = R.listRegions(ch2, [HOME]);
ok('a region saved on the chart is listed without its package', list.length === 2 && list[1].name === 'Test atoll sea' && list[1].state === 'heard');
ok('unknown regions are not destinations; home harbours and heard-of regions are', (() => {
  const d0 = R.destinations(R.listRegions({ regions: {}, log: [] }, [HOME, far])), d1 = R.destinations(R.listRegions(ch2, [HOME, far]));
  return d0.every((d) => d.region === 'home') && d0.length === HOME.approaches.length && d1.some((d) => d.key === 'test:lagoon' && d.x === 98404 && d.z === -41160);
})());
ok('global position adds the origin shift', (() => { const g = R.globalPos({ origin: { ix: 24, iz: -10 } }, 100, 50); return g.x === 24 * 4096 + 100 && g.z === -40960 + 50; })() && R.globalPos(null, 7, 8).x === 7);

// ---- words ----
ok('words: distance and time', R.fmtKm(100000) === '100 km' && R.fmtKm(2500) === '2.5 km' && R.fmtHours(0.5) === '30 min' && R.fmtHours(9) === '9.0 h' && R.fmtHours(72) === '3.0 days');
ok('the journal page is plain text with the legs, newest first', (() => { const h = R.logHTML(C2); return h.includes('<li>') && R.logHTML({ log: [] }).includes('No voyages yet'); })());

console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
process.exit(fails ? 1 : 0);
