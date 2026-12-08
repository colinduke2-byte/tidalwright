// Travel and outposts rules, in node (no browser): route recording, the skipper and fast travel prices and rules, the
// hands' share, the crew roster, the save (state.g.travel and state.g.outposts through a real save and load), and the
// outpost build steps.
//   node --import ./tests/zone/on-index.mjs tests/travel/rules.mjs      (or plain node: it registers its own hook)
// Prints PASS / FAIL rows and ends with ALL PASS or the number of failures (exit 1).
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const T = await import('../../travel.js');
const OP = await import('../../outposts.js');
const { createGameState } = await import('../../state.js');

let fails = 0;
const ok = (name, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra ? ': ' + extra : ''}`); if (!cond) fails++; };
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;

// ── route recording ──
{
  const tv = T.cleanTravel(null), mem = {};
  const home = T.placeById('home'), atoll = T.placeById('atoll'), cliffs = T.placeById('cliffs');
  // sail from home to Palm Ring in 1 s samples at 4 m/s
  const path = [];
  const leg = (A, B) => { const d = Math.hypot(B.x - A.x, B.z - A.z), n = Math.ceil(d / 4); for (let i = 0; i <= n; i++) path.push([A.x + (B.x - A.x) * i / n, A.z + (B.z - A.z) * i / n]); };
  leg({ x: 0, z: -60 }, { x: atoll.x, z: atoll.z });
  let arrived = null, rec = null;
  for (const [x, z] of path) { const ev = T.stepRoute(tv, x, z, 1, true, mem); if (ev) { arrived = ev.arrived; rec = ev.route || rec; } }
  ok('starts at home', path.length > 0 && arrived === 'atoll', `arrived ${arrived}`);
  const r = tv.routes[T.routeKey('home', 'atoll')];
  const straight = (Math.hypot(atoll.x, atoll.z + 60) - home.land - atoll.land) / 1000;
  ok('home to Palm Ring recorded', !!r && rec && rec.first && r.n === 1, JSON.stringify(r));
  ok('recorded distance runs from landing to landing', r && r.km > straight * 0.97 && r.km < straight * 1.05, `${r && r.km.toFixed(2)} km vs ${straight.toFixed(2)} km`);
  ok('recorded time is the voyage at the pace sailed (4 m/s)', r && near(r.sec, r.km * 1000 / 4, 3), `${r && r.sec} s`);
  ok('key is the same both ways', T.routeKey('atoll', 'home') === T.routeKey('home', 'atoll'));
  // a teleport (skipper, fast travel, load) breaks the leg: no route home to Gullhaven
  const tv2 = T.cleanTravel(null), m2 = {};
  for (let z = -60; z > -800; z -= 4) T.stepRoute(tv2, 0, z, 1, true, m2);
  T.stepRoute(tv2, cliffs.x, cliffs.z + 600, 1, true, m2);   // a jump
  for (let k = 0; k < 400; k++) T.stepRoute(tv2, cliffs.x, cliffs.z + 600 - k * 4, 1, true, m2);
  ok('a jump does not make a route', Object.keys(tv2.routes).length === 0, JSON.stringify(tv2.routes));
  // not sailing (drifting with nobody aboard) adds no distance, so a drift is not a route
  const tv3 = T.cleanTravel(null), m3 = {};
  path.length = 0; leg({ x: 0, z: -60 }, { x: atoll.x, z: atoll.z });
  for (const [x, z] of path) T.stepRoute(tv3, x, z, 1, false, m3);
  ok('a voyage not sailed by you is not a route', Object.keys(tv3.routes).length === 0);
  // a second, faster voyage keeps the best
  const tv4 = T.cleanTravel(null), m4 = {};
  for (const sp of [4, 8]) { path.length = 0; const A = { x: 0, z: -60 }, B = { x: atoll.x, z: atoll.z }; const d = Math.hypot(B.x - A.x, B.z - A.z), n = Math.ceil(d / sp); for (let i = 0; i <= n; i++) path.push([A.x + (B.x - A.x) * i / n, A.z + (B.z - A.z) * i / n]); for (let i = n; i >= 0; i--) path.push([A.x + (B.x - A.x) * i / n, A.z + (B.z - A.z) * i / n]); for (const [x, z] of path) T.stepRoute(tv4, x, z, 1, true, m4); }
  const r4 = tv4.routes[T.routeKey('home', 'atoll')];
  ok('there and back twice counts four voyages and keeps the best time', r4 && r4.n === 4 && r4.sec < r.sec * 0.6, JSON.stringify(r4));
  // a short hop inside one place is not a route
  const tv5 = T.cleanTravel(null), m5 = {};
  for (let k = 0; k < 100; k++) T.stepRoute(tv5, 0, -60 - k, 1, true, m5);
  ok('pottering round home records nothing', Object.keys(tv5.routes).length === 0 && tv5.at === 'home');
}

// ── the skipper ──
{
  const routes = { [T.routeKey('home', 'atoll')]: { km: 2.4, sec: 700, n: 1 } };
  const q = T.skipperQuote({ routes, from: 'home', to: 'atoll', money: 1000 });
  ok('skipper: 20 coins a km, at least 40', q.ok && q.fee === 48, `fee ${q.fee}`);
  ok('skipper: a little slower than you', near(q.sec, 700 * T.TRAVEL.skipper.slow), `${q.sec} s`);
  ok('skipper: either way along the route', T.skipperQuote({ routes, from: 'atoll', to: 'home', money: 1000 }).ok);
  const no = T.skipperQuote({ routes, from: 'home', to: 'cliffs', money: 1000 });
  ok('skipper: only routes you sailed', !no.ok && /not sailed between Driftwood Key and Gullhaven/.test(no.reason), no.reason);
  const poor = T.skipperQuote({ routes, from: 'home', to: 'atoll', money: 10 });
  ok('skipper: names the price when you cannot pay', !poor.ok && /asks 48 coins and you have 10/.test(poor.reason), poor.reason);
  const storm = T.skipperQuote({ routes, from: 'home', to: 'atoll', money: 1000, weatherAt: () => 0.8 });
  ok('skipper: no casting off in a storm', !storm.ok && /storm/.test(storm.reason), storm.reason);
  const squall = T.skipperQuote({ routes, from: 'home', to: 'atoll', money: 1000, weatherAt: (x, z, t) => (t > 100 ? 0.4 : 0) });
  ok('skipper: a squall on the way holds you up', squall.ok && squall.delay > 0 && squall.line === T.LINES.skipperSquall, `delay ${squall.delay}`);
  const blow = T.skipperQuote({ routes, from: 'home', to: 'atoll', money: 1000, weatherAt: (x, z, t) => (t > 100 ? 0.7 : 0) });
  ok('skipper: a storm on the way means waiting in the lee', blow.ok && blow.delay > squall.delay && blow.line === T.LINES.skipperStorm);
  ok('skipper: solo only for now', !T.skipperQuote({ routes, from: 'home', to: 'atoll', money: 1000, solo: false }).ok);
}

// ── fast travel ──
{
  const home = { id: 'home', name: 'Driftwood Key', x: 0, z: 0, home: true }, a = { id: 'a', name: 'Lee berth', x: 0, z: 5000, jetty: true }, b = { id: 'b', name: 'Kelp steps', x: 3000, z: 4000, jetty: true, beacon: true };
  const q = T.fastQuote({ from: home, to: a, money: 1000 });
  ok('fast travel: 30 plus 25 a km', q.ok && q.price === 155 && near(q.km, 5), `price ${q.price}`);
  ok('fast travel: the clock moves on by the voyage', near(q.sec, 5000 / T.TRAVEL.fast.speed));
  ok('fast travel: a beacon takes a quarter off', T.fastQuote({ from: a, to: b, money: 1000 }).price === Math.round((30 + 25 * Math.hypot(3000, 1000) / 1000) * 0.75));
  ok('fast travel: PROGRESSION example, 2.3 km is about 88 coins', T.fastQuote({ from: home, to: { ...a, z: 2300 }, money: 1000 }).price === 88);
  const noJetty = T.fastQuote({ from: home, to: { ...a, jetty: false }, money: 1000 });
  ok('fast travel: needs a jetty at the far end', !noJetty.ok && /no jetty/.test(noJetty.reason), noJetty.reason);
  ok('fast travel: needs a jetty where you start', !T.fastQuote({ from: { ...a, jetty: false }, to: b, money: 1000 }).ok);
  ok('fast travel: not to where you are', !T.fastQuote({ from: a, to: a, money: 1000 }).ok);
  const away = T.fastQuote({ from: home, to: a, money: 1000, here: false });
  ok('fast travel: only from an outpost you are at', !away.ok && /Bring the boat/.test(away.reason), away.reason);
  ok('fast travel: money', /costs 155 coins and you have 20/.test(T.fastQuote({ from: home, to: a, money: 20 }).reason));
  ok('fast travel: not into a storm', !T.fastQuote({ from: home, to: a, money: 1000, weatherAt: (x, z) => (z > 1000 ? 0.9 : 0) }).ok);
  ok('fast travel: solo only for now', !T.fastQuote({ from: home, to: a, money: 1000, solo: false }).ok);
}

// ── hands: share and places aboard, the roster ──
{
  ok('share: a tenth of yesterday per hand', T.shareDue(400, 2) === 80 && T.shareDue(-50, 3) === 0 && T.shareDue(400, 0) === 0);
  const tiers = [{ crew: 2 }, { crew: 3 }, { crew: 4 }];
  ok('places aboard: crew less you', T.handCap(0, tiers) === 1 && T.handCap(2, tiers) === 3);
  const tv = T.cleanTravel({ hands: [{ type: 'quiet' }, { type: 'wary', job: 'look' }, { type: 'nobody' }, { type: 'quiet' }] });
  ok('save: unknown and doubled hands are dropped', tv.hands.length === 2 && tv.hands[1].job === 'look');
  // the roster is roster.js's (one list with agent people's rescued crew); old saves' hands move onto it
  const { getRoster } = await import('../../roster.js');
  const mini = () => { const fns = {}; return { g: { day: 4 }, on: (e, f) => (fns[e] = fns[e] || []).push(f), emit: (e, ...a) => (fns[e] || []).forEach((f) => f(...a)) }; };
  const S0 = mini(); S0.g.travel = tv;
  ok('roster: an old save\'s hands move onto roster.js', T.migrateHands(S0) === 2 && tv.hands.length === 0 && getRoster(S0).get('hand-wary').source === 'hired' && getRoster(S0).at('look').id === 'hand-wary');
  const R = T.createRoster(S0), RO = getRoster(S0);
  let changes = 0; R.onChange(() => changes++);
  ok('roster: lists hired hands', R.list().length === 2 && R.list()[0].kind === 'hired' && R.list()[0].lines.id === 'quiet');
  ok('roster: one hand per job', R.assign('hand-quiet', 'look', 3).ok && R.jobOf('look').id === 'hand-quiet' && RO.get('hand-wary').station === null);
  const full = R.assign('hand-wary', 'helm', 1);
  ok('roster: a full boat refuses another hand', !full.ok && /room for 1 hand/.test(full.text), full.text);
  // agent people's rescued crew are on the same roster and share the stations
  RO.add({ id: 'hedra', name: 'Hedra', source: 'rescue' });
  ok('roster: rescued crew join the list', R.list().length === 3 && R.list()[2].kind === 'rescued' && R.list()[2].lines === null);
  ok('roster: a rescued crew member takes the helm', R.assign('hedra', 'helm', 3).ok && R.jobOf('helm').name === 'Hedra' && RO.get('hedra').station === 'helm');
  ok('roster: a hired hand takes her station over', R.assign('hand-wary', 'helm', 3).ok && RO.get('hedra').station === null && R.jobOf('helm').id === 'hand-wary');
  R.assign('hedra', 'helm', 3);
  ok('roster: and stands down again', R.assign('hedra', null).ok && RO.get('hedra').station === null && changes >= 3);
  RO.setStatus('hedra', 'villager');
  ok('roster: a villager is not aboard, so takes no station', !R.assign('hedra', 'sails', 3).ok && R.list().length === 2);
  ok('roster: hired hands counted for the share', T.hiredOf(RO).length === 2);
  T.migrateHands(S0); ok('roster: migrating twice adds nobody', RO.list().length === 3);
}

// ── outposts: steps, materials, the save ──
{
  const O = OP.cleanOutposts(null);
  const id = 'lee-berth';
  let q = OP.quoteStep(O, id, 'hut', { money: 9999, near: true });
  ok('outposts: the hut needs the jetty first', !q.ok && /jetty first/.test(q.reason), q.reason);
  q = OP.quoteStep(O, id, 'jetty', { money: 9999, near: true });
  ok('outposts: materials are a second price', !q.ok && /20 sawn timber, 6 rope more/.test(q.reason), q.reason);
  O.mats = { wood: 100, stone: 100, rope: 100 };
  q = OP.quoteStep(O, id, 'jetty', { money: 100, near: true });
  ok('outposts: and coins', !q.ok && /costs 500 coins and you have 100/.test(q.reason), q.reason);
  ok('outposts: build where you are', !OP.quoteStep(O, id, 'jetty', { money: 9999, near: false }).ok);
  q = OP.quoteStep(O, id, 'jetty', { money: 9999, near: true });
  ok('outposts: the jetty can be built', q.ok && q.coins === 500 && q.hours === 3);
  OP.applyStep(O, id, 'jetty');
  ok('outposts: building takes the materials', O.mats.wood === 80 && O.mats.rope === 94 && O.sites[id].built.join() === 'jetty');
  for (const s of ['hut', 'store', 'smoke', 'beacon', 'stall']) { const qq = OP.quoteStep(O, id, s, { money: 9999, near: true }); if (qq.ok) OP.applyStep(O, id, s); }
  ok('outposts: upgraded in steps to the full set, in order', O.sites[id].built.join() === 'jetty,hut,stall,store,smoke,beacon', O.sites[id].built.join());
  ok('outposts: nothing is built twice', !OP.quoteStep(O, id, 'hut', { money: 9999, near: true }).ok);
  ok('outposts: prices follow PROGRESSION.md', OP.OUTPOST_STEPS.map((s) => s.coins).join() === '500,700,900,600,1200,1500');
  const C = OP.cleanOutposts({ sites: { 'lee-berth': { built: ['hut', 'jetty', 'castle'], store: [{ id: 5, weight: 2 }, null] }, nowhere: { built: ['jetty'] } }, mats: { wood: '7', stone: -3 } });
  ok('outposts save: cleaned on load', C.sites['lee-berth'].built.join() === 'jetty,hut' && C.sites['lee-berth'].store.length === 1 && !C.sites.nowhere && C.mats.wood === 7 && C.mats.stone === 0);
}

// ── the save, through state.js: travel and outposts survive a save and load; an old save loads with neither ──
{
  const mem = new Map();
  globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
  const S = createGameState();
  S.g.travel = T.cleanTravel(null);
  S.g.travel.routes[T.routeKey('home', 'cliffs')] = { km: 3.7, sec: 1300, n: 2 };
  S.g.travel.hands.push({ id: 'hand:cook', type: 'cook', job: 'sails' });   // an old save's hand, kept in g.travel
  { const { getRoster } = await import('../../roster.js'); T.migrateHands(S); getRoster(S); }
  S.g.outposts = OP.cleanOutposts({ sites: { 'kelp-steps': { built: ['jetty', 'hut', 'store'], store: [{ id: 41, speciesId: 'snapper', name: 'Snapper', weight: 3, caughtDay: 1, caughtTime: 0 }] } }, mats: { wood: 12 } });
  ok('save: written', S.save());
  const S2 = createGameState(); ok('save: read back', S2.load());
  const t2 = T.cleanTravel(S2.g.travel), o2 = OP.cleanOutposts(S2.g.outposts);
  ok('save: routes kept', t2.routes['cliffs~home'] && t2.routes['cliffs~home'].km === 3.7 && t2.routes['cliffs~home'].n === 2);
  const { cleanRoster } = await import('../../roster.js'), r2 = cleanRoster(S2.g.roster).m;
  ok('save: hands and their jobs kept (on the roster)', t2.hands.length === 0 && r2.length === 1 && r2[0].id === 'hand-cook' && r2[0].src === 'hired' && r2[0].stn === 'sails' && r2[0].data.type === 'cook', JSON.stringify(r2));
  ok('save: outposts, storage and materials kept', o2.sites['kelp-steps'].built.join() === 'jetty,hut,store' && o2.sites['kelp-steps'].store[0].id === 41 && o2.mats.wood === 12);
  S2.addCatch({ speciesId: 'sardine', name: 'Sardine', length: 0.15, weight: 0.1, method: 'rod' });
  ok('save: a stored fish\'s id is never handed out again', S2.g.bag[S2.g.bag.length - 1].id > 41, `new id ${S2.g.bag[S2.g.bag.length - 1].id}`);
  const old = { version: 1, money: 300, time: 400, day: 3 };
  mem.set('tidewright.save.v1', JSON.stringify(old));
  const S3 = createGameState(); S3.load();
  const t3 = T.cleanTravel(S3.g.travel), o3 = OP.cleanOutposts(S3.g.outposts);
  ok('save: an old save loads with no routes, hands or outposts', Object.keys(t3.routes).length === 0 && t3.hands.length === 0 && Object.keys(o3.sites).length === 0 && S3.g.money === 300);
}

// ── voyage lines come from the draft ──
{
  const L = T.voyageLines(T.placeById('home'), T.placeById('whalebone'), { outpost: true });
  ok('voyage lines: home to Whalebone passes Kestrel Light and ends at the jetty', L[0] === T.LINES.between.fromHome && L.includes(T.LINES.between.kestrel) && L.includes(T.LINES.between.whalebone) && L[L.length - 1] === T.LINES.between.jetty, L.join(' | '));
}

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
