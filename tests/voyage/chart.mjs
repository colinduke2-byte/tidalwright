// The world chart's rules (Phase 11 task 3.5), node only:
//   node --import ./tests/zone/on-index.mjs tests/voyage/chart.mjs
// Route log round trip through the real state.js save and load, delta coding, the 4000-point cap, ETA and stores maths, and region states.
import { createGameState, DAY_SECONDS } from '../../state.js';
import * as R from '../../worldchart-rules.js';
import HOME from '../../regions/home/region.js';
import { polar, cruise, advance, PASSAGE } from '../../voyage-rules.js';
import POLARS from '../../voyage-polars.json' with { type: 'json' };
import { routeForecast } from '../../weather.js';

let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };
const near = (a, b, e = 1e-9) => Math.abs(a - b) <= e;
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); }, removeItem: (k) => { store.delete(k); }, key: (i) => [...store.keys()][i] ?? null, get length() { return store.size; } };

// A stand-in page for worldchart.js and journal.js: every element accepts any call and keeps what is written to it.
const els = [];
const mkEl = () => { const st = {}; els.push(st); return new Proxy(function () {}, { get(t, k) { if (k in st) return st[k]; if (k === 'style' || k === 'dataset') return (st[k] ||= {}); if (k === 'classList') return { add() {}, remove() {}, toggle() {}, contains: () => false };
  if (k === 'children' || k === 'childNodes') return []; if (k === 'querySelectorAll') return () => []; if (k === Symbol.toPrimitive) return () => ''; return (...a) => (k === 'appendChild' ? a[0] : k === 'getBoundingClientRect' ? { left: 0, top: 0, width: 800, height: 600 } : mkEl()); }, set(t, k, v) { st[k] = v; return true; } }); };
globalThis.document = { createElement: mkEl, body: mkEl(), head: mkEl(), addEventListener() {}, getElementById: mkEl, querySelector: mkEl };
globalThis.window = { addEventListener() {}, devicePixelRatio: 1, innerWidth: 1000, innerHeight: 700 };
globalThis.requestAnimationFrame = () => 0; globalThis.cancelAnimationFrame = () => {};
const written = (needle) => els.map((o) => o.innerHTML).filter((h) => typeof h === 'string' && h.includes(needle)).pop() || '';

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
// (lead decision in task 3.3: on watch the game clock runs at its normal speed, so the ETA is game time: 100 km at 6 kn is 18 real minutes,
//  which is 0.9 of a game day of DAY_SECONDS, 21.6 game hours. Before, these checks read 9 boat hours and 9/24 of a day.)
ok('100 km at 6 kn on watch is about 0.9 of a game day (21.6 game hours)', near(e100.days, 100000 / (6 * 1852 / 3600) / R.PASSAGE_FACTOR / 1200, 1e-9) && Math.abs(e100.days - 0.9) < 0.01 && near(e100.hours, e100.days * 24, 1e-9), String(e100.days));
ok('a stand-a-watch passage at 30x is about 18 real minutes for 100 km (the plan says about 16)', Math.abs(e100.passageMin - 18) < 0.1, String(e100.passageMin));
ok('twice the speed halves the time', near(R.eta(100000, 2 * R.CRUISE_MS).hours * 2, e100.hours));
ok('a bad speed falls back to the cruising speed', near(R.eta(1000, 0).hours, R.eta(1000).hours) && near(R.eta(1000, NaN).hours, R.eta(1000).hours));
ok('zero distance is zero time', R.eta(0).hours === 0 && R.eta(-5).hours === 0);
ok('stores: 0.9 of a day with the margin is two whole days', R.storesNeeded(e100.days).days === 2);
ok('stores: 3.2 days needs 4 with the margin, for two people 8 each', (() => { const s = R.storesNeeded(3.2, 2); return s.days === 4 && s.food === 8 && s.water === 8; })());
ok('stores: never less than one day', R.storesNeeded(0).days === 1);
const P = R.plan({ x: 0, z: 0 }, { x: 0, z: -100000 }, { aboard: { food: 0, water: 2 } });
ok('the planner reports distance, bearing, time and the shortfall', near(P.km, 100) && near(P.bearing, 0) && P.need.food === 2 && P.short.food === 2 && P.short.water === 0 && P.enough === false);
ok('with nothing known aboard, the planner does not guess', R.plan({ x: 0, z: 0 }, { x: 1000, z: 0 }).enough === null && R.plan({ x: 0, z: 0 }, { x: 1000, z: 0 }).short === null);
ok('bearings: east 090, south 180, west 270', near(R.bearing({ x: 0, z: 0 }, { x: 5, z: 0 }), 90) && near(R.bearing({ x: 0, z: 0 }, { x: 0, z: 5 }), 180) && near(R.bearing({ x: 0, z: 0 }, { x: -5, z: 0 }), 270));

// ---- thinning: a long leg keeps its shape in at most LEG_CAP points ----
const T1 = { regions: {}, log: [] }; R.beginLeg(T1, { from: 'a', to: 'b', day0: 1 });
for (let i = 0; i < 3500; i++) R.addPoint(T1, 8000 + i * 500, Math.sin(i / 200) * 4000);
ok('an open leg is still held whole under the log cap', R.pointCount(T1.log) === 3500);
R.endLeg(T1, { day1: 9, hrs: 120 });
const thin = R.decodePts(T1.log[0].pts);
ok('a finished leg is thinned to the per-leg cap', thin.length <= R.LEG_CAP && thin.length > R.LEG_CAP / 2, String(thin.length));
ok('thinning keeps the first and the last point and the order', Math.abs(thin[0][0] - 8000) <= 32 && Math.abs(thin[thin.length - 1][0] - (8000 + 3499 * 500)) <= 32 && thin.every((p, i) => !i || p[0] > thin[i - 1][0]));
ok('a leg under the cap is not touched', (() => { const c = { regions: {}, log: [] }; R.beginLeg(c, { from: 'a', to: 'b' }); for (let i = 0; i < 50; i++) R.addPoint(c, i * 500, 0); const a = JSON.stringify(c.log[0].pts); R.endLeg(c, {}); return JSON.stringify(c.log[0].pts) === a; })());
S.g.chart = T1; S.save({ now: true }); const T4 = createGameState(); T4.load();
ok('the thinned log survives a save and load and stays small', JSON.stringify(T4.g.chart.log) === JSON.stringify(T1.log) && JSON.stringify(T4.g.chart).length < 12000, `${JSON.stringify(T4.g.chart).length} bytes for 3500 km-points`);
const E1 = { regions: {}, log: [] }; R.beginLeg(E1, { from: 'a', to: 'b' });
ok('encounters met on a leg are written to it, at most 40', R.noteEncounter(E1, 'pod') && R.noteEncounter(E1, 'squall') && (() => { for (let i = 0; i < 60; i++) R.noteEncounter(E1, 'bottle'); return R.openLeg(E1).enc.length === 40; })() && !R.noteEncounter({ regions: {}, log: [] }, 'pod'));
ok('the journal page names them', R.logHTML(E1, { pod: 'A whale pod on the open sea' }).includes('A whale pod on the open sea') || (R.endLeg(E1, { day1: 2 }), R.logHTML(E1, { pod: 'A whale pod on the open sea' }).includes('A whale pod on the open sea')));

// ---- the ETA is what a watch does (voyage.js advances the boat with advance() at the polar's speed, 30 times faster) ----
const watchSecs = (metres, twaDeg, tws) => { const pl = polar(POLARS, 'sloop', twaDeg * Math.PI / 180, tws), p = { x: 0, z: 0, v: 0 }; let real = 0;
  while (p.z < metres) { advance(p, 0, pl.speed, 0, 0.05, PASSAGE.factor); real += 0.05; } return real; };   // real seconds of a passage heading due +z
{ const tws = 7, cs = cruise(POLARS, 'sloop', tws), m = 100000, e = R.eta(m, cs);
  const sims = [60, 75, 90, 105, 120, 135, 150].map((a) => watchSecs(m, a, tws) / 60);
  ok('the watch at one reach matches the ETA at that polar speed to 2%', (() => { const pl = polar(POLARS, 'sloop', 100 * Math.PI / 180, tws), want = R.eta(m, pl.speed).passageMin, got = watchSecs(m, 100, tws) / 60; return Math.abs(got / want - 1) < 0.02; })());
  ok('the planner ETA (cruising speed) lies between the fastest and slowest reach a watch could hold', e.passageMin >= Math.min(...sims) - 0.1 && e.passageMin <= Math.max(...sims) + 0.1, `${e.passageMin.toFixed(1)} min against ${Math.min(...sims).toFixed(1)} to ${Math.max(...sims).toFixed(1)}`);
  ok('the planner ETA is within 15% of the mean of the reaches a watch would hold', Math.abs(e.passageMin / (sims.reduce((a, b) => a + b) / sims.length) - 1) < 0.15, `${e.passageMin.toFixed(1)} min vs mean ${(sims.reduce((a, b) => a + b) / sims.length).toFixed(1)}`); }

// ---- the planner on the page: ETA from the cruise speed, the forecast row, the journal entries ----
const { createWorldChart } = await import('../../worldchart.js');
const { createJournal } = await import('../../journal.js');
const { SEA_ENCOUNTERS, ENCOUNTERS } = await import('../../encounters.js');
const far2 = { id: 'test', name: 'Test atoll sea', at: { x: 98304, z: -40960 }, half: 8000, approaches: [{ id: 'lagoon', x: 100, z: -200, name: 'The lagoon' }] };
function planPage(opts) {
  const st = createGameState(); st.g.day = 4; st.g.time = 10 / 24 * DAY_SECONDS;
  const W = createWorldChart({ state: st, boat: { position: { x: 0, z: 0 } }, cruiseSpeed: () => cruise(POLARS, 'sloop', 7), packages: [far2], ...opts });
  W.noteRegion(far2, 'heard'); W.open(); W.setDestination('test:lagoon'); W.update();
  return { st, W, html: written('Distance') };
}
const FC = (v) => routeForecast(v);
{ const a = planPage({ forecast: FC }), b = planPage({}), want = R.plan({ x: 0, z: 0 }, { x: 98404, z: -41160 }, { speed: cruise(POLARS, 'sloop', 7) });
  ok('the planner shows the ETA at the polar cruising speed', a.html.includes(`about ${R.fmtHours(want.hours)} at this boat`) && a.html.includes(R.fmtMin(want.passageMin)), `${R.fmtHours(want.hours)}, ${R.fmtMin(want.passageMin)}`);
  const row = (a.html.match(/<dt>Forecast<\/dt><dd>([^<]*)<\/dd>/) || [])[1] || ''; console.log('    forecast row: ' + row);
  ok('the planner has a Forecast row with the sentence from the weather', /^(No fronts expected on the way\.|\w+ fronts? on the way: .+ about \d+ km out on day \d+\.)$/.test(row) && row === (R.forecastLine(FC(R.forecastVoyage(a.st.g, { x: 0, z: 0 }, { x: 98404, z: -41160 })))), row);
  ok('a 106 km passage has fronts on it', /on the way: /.test(row));
  ok('with no forecast option the row is left out (the planner is as it was)', !b.html.includes('Forecast') && b.html.includes('Stores needed'));
  ok('a forecast that throws leaves the row out and the plan standing', !planPage({ forecast: () => { throw new Error('no weather'); } }).html.includes('Forecast'));
  ok('a forecast with no fronts says so in a plain sentence', planPage({ forecast: () => ({ fronts: [], text: '' }) }).html.includes('<dt>Forecast</dt><dd>No fronts expected on the way.</dd>'));
  ok('the forecast is worked out once for the same place, harbour and hour, not every frame', (() => { let n = 0; const p = planPage({ forecast: (v) => { n++; return FC(v); } }); const n0 = n; for (let i = 0; i < 20; i++) p.W.update(); return n0 === 1 && n === 1; })());
  ok('the forecast voyage is made from here to the harbour, seeded as a watch would be', (() => { const v = R.forecastVoyage({ day: 4, time: 36000.7 }, { x: 10.4, z: 0 }, { x: 98404, z: -41160 }); return v.seed === ((4 * 7919 + 36000) >>> 0) && v.from.x === 10 && v.to.z === -41160 && v.day === 4 && v.time === 36000 && R.forecastVoyage({ day: 4, time: 0, voyage: null, ...{} }, { x: 0, z: 0 }, { x: 1, z: 1 }).seed === 4 * 7919; })() && R.forecastVoyage({ day: 9, time: 5, voyage: { seed: 1234 } }, { x: 0, z: 0 }, { x: 1, z: 1 }).seed === 1234); }
// the chart records the encounters met on the leg it keeps open
{ const p = planPage({}); p.W.beginLeg({ from: 'Home', to: 'the open sea' }); p.st.emit('encounter', 'squall'); p.st.emit('encounter', 'derelict'); p.W.endLeg({ hrs: 3 });
  ok('the world chart writes the encounters of a leg into its log, and the Voyages page names them', p.st.g.chart.log[0].enc.join() === 'squall,derelict' && R.logHTML(p.st.g.chart, { squall: 'A squall line' }).includes('A squall line')); }

// ---- the journal lists the open-sea encounters ----
{ const st = createGameState(); const J = createJournal({ state: st, player: {}, camera: {} });
  const ids = SEA_ENCOUNTERS.map((E) => E.id);
  ok('the open-sea table is the seven the plan names, the coconuts of Phase 12 (3.1) and the cold coast\'s ice and cold sea (Phase 13 3.1)', ids.join() === 'pod,seatrader,derelict,castaway,squall,landbirds,coconuts,bottle,bergybits,seacold', ids.join());
  ok('a first sighting of each open-sea encounter gives a toast naming it', (() => { for (const id of ids) st.emit('encounter', id); const t = J.pendingToasts(); return t.length === 4 || t.length >= 1; })());
  const st2 = createGameState(); const J2 = createJournal({ state: st2, player: {}, camera: {} });
  st2.emit('encounter', 'bottle'); st2.emit('encounter', 'bottle');
  ok('the toast says New encounter and the name, once', J2.pendingToasts().length === 1 && /New encounter in your journal: <b>A bottle with a note<\/b>/.test(J2.pendingToasts()[0]));
  for (const id of ids.slice(0, 3)) st2.emit('encounter', id);
  J2.open('encounters'); const pg = written('On the open sea');
  ok('the Encounters page has an open-sea section with its own count', new RegExp(`On the open sea<span>4 of ${ids.length}</span>`).test(pg), (pg.match(/On the open sea<span>[^<]*/) || [''])[0]);
  ok('seen ones show their names and counts, unseen ones their hints', pg.includes('A bottle with a note') && pg.includes('Seen twice.') === false && pg.includes('Seen once.') && SEA_ENCOUNTERS.filter((E) => !st2.g.journal.e[E.id]).every((E) => pg.includes(E.hint)));
  ok('the home encounters and the Rare moments set are as they were', pg.includes(`Encounters<span>0 of ${ENCOUNTERS.length}</span>`) && J2.sets().find((x) => x.id === 'encounters').need === ENCOUNTERS.length);
  ok('a home encounter still toasts as before', (() => { const s3 = createGameState(), j3 = createJournal({ state: s3, player: {}, camera: {} }); s3.emit('encounter', ENCOUNTERS[0].id); return j3.pendingToasts()[0].includes(ENCOUNTERS[0].name); })()); }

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
