// The return voyage (returnvoyage.js), node only: node --import ./tests/zone/on-index.mjs tests/voyage/return-node.mjs
// The cards (seeds, only known places, nothing sailed lately), every leg of every stop done as a player would and paid once, a save and a load in the middle of each
// leg, putting back, broken records, old finished games, the freight's room and weight through a change of boat, the captain's own marks, and the stops on the real sea.
import { register } from 'node:module'; register('../ship/hooks.mjs', import.meta.url);
import * as THREE from 'three';
{ let a = 7; Math.random = () => { a = (a * 48271) % 2147483647; return a / 2147483647; }; }   // the same run every time
let fails = 0; const ok = (n, c, i = '') => { console.log(`${c ? 'PASS' : 'FAIL'}  ${n}${i !== '' ? '  ' + i : ''}`); if (!c) fails++; };
const store = new Map(); globalThis.localStorage ??= { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const RVM = await import('../../returnvoyage.js'), { STOPS, BOARD, RV, makeCards, cleanVoyage, legsOf, legPay, kmOf, share, ownMarks, allDone, mayVoyage, createReturnVoyage, freightPay, HARBOUR_IDS } = RVM;
const { createGameState } = await import('../../state.js'), { createEconomy } = await import('../../economy.js'), { emptyYard, TIERS } = await import('../../shipyard.js'), { QUESTS } = await import('../../quests.js');
const everywhere = new Set(Object.values(STOPS).flatMap((S) => [S.been, S.found]).filter(Boolean)), ISL_IDS = [...everywhere].filter((q) => !q.startsWith('lm:'));
const allQuests = (c = 'a') => Object.fromEntries(QUESTS.map((Q) => [Q.id, { c, day: 5 }])), J = (o) => JSON.stringify(o);

// ---- the cards
{
  let same = true, known = true, size = true, start = true, repeats = 0, long = 0, kinds = new Set(), seen = new Set(), quests = true;
  for (let seed = 0; seed < 400; seed++) for (const board of ['gull', 'home']) {
    const been = new Set(['home', 'cliffs', ...[...everywhere].filter((_, i) => (seed * 7 + i * 13) % 3)]), o = { seed, n: seed % 5, board, been, last: [], done: seed % 2 ? allQuests(seed % 4 > 1 ? 'b' : 'a') : {} };
    const A = makeCards(o); if (J(A) !== J(makeCards(o))) same = false; if (A.length > 3 || new Set(A.map((c) => c.k)).size !== A.length) size = false;
    for (const c of A) { kinds.add(c.k); if (c.s.length < 2 || c.s.length > 3) { if (!(c.k === 'home' && c.s.length === 2)) size = false; } if (c.s[0][0] === BOARD[board]) start = false; let p = BOARD[board];
      for (const [id, t] of c.s) { seen.add(id); const S = STOPS[id]; if (!been.has(S.found || S.been) || id === p) known = false; p = id; if (t === 'channel' && !o.done.q01) quests = false; if (t === 'landing' && !o.done.q31) quests = false; if (id === 'whalebone' && c.k === 'home' && o.done.q31 && t !== 'landing') quests = false; }
      if (c.k === 'home') long = Math.max(long, legsOf({ ...c, b: board }).reduce((s, L) => s + L.km, 0)); }
  }
  ok('the same seed, count and places make the same cards', same); ok('at most three cards, one of a kind, two or three stops', size, [...kinds].join()); ok('only places the captain has been to, never the harbour she lies in first', known && start);
  ok('every stop is offered somewhere', seen.size === Object.keys(STOPS).length, Object.keys(STOPS).filter((id) => !seen.has(id)).join()); ok('the short round is short', long <= RV.alone, long.toFixed(1) + ' km'); ok('the captain\'s own channel and landing are used, and only when they are theirs', quests);
  for (let seed = 0; seed < 200; seed++) { let last = []; for (let n = 0; n < 8; n++) { const c = makeCards({ seed, n, board: n % 2 ? 'home' : 'gull', been: everywhere, last })[(seed + n) % 3], mid = c.s.slice(0, -1).map(([id]) => id), old = last.slice(-2).flat(), pool = c.k === 'home' ? 99 : c.k === 'freight' ? 5 : c.k === 'north' ? 4 : 3; const spare = pool - new Set(old.filter((id) => (c.k === 'freight' ? STOPS[id].goods : STOPS[id].region === c.k))).size; if (mid.some((id) => old.includes(id)) && spare >= 2) repeats++; last = [...last, c.s.map(([id]) => id)].slice(-3); } }
  ok('no place of the last two voyages while there are others to go to', repeats === 0, repeats);
  ok('a captain who knows only home gets no voyage to an unknown place', makeCards({ seed: 3, n: 0, board: 'home', been: new Set(['home']) }).length === 0);
  const far = makeCards({ seed: 3, n: 0, board: 'home', been: new Set(['home', 'cliffs', 'north-skerries']) }).find((c) => c.k === 'north'); ok('one known place in the north is enough for a return', !!far && far.s.length === 2 && far.s[1][0] === 'cliffs', far && J(far.s));
  ok('a leg pays 60 and 55 a km, to the nearest 5', legPay(3.36) === 245 && legPay(0) === 60 && legPay(kmOf('key', 'gate')) % 5 === 0); ok('lots are shared out whole', [1, 2, 7, 200].every((n) => share(n, 3).reduce((a, b) => a + b, 0) === n && Math.max(...share(n, 3)) - Math.min(...share(n, 3)) <= 1));
}

// ---- a small game
function rig(g = null) {
  const state = createGameState(); state.newGame(); let saves = 0; state.save = () => { saves++; R.disk = J(state.g); }; const G = state.g; G.yard = emptyYard(); G.upgrades = { ...(G.upgrades || {}), hold: 3 };
  G.day = 190; G.stats.earned = 200000; G.money = 100; G.explored = 'e2:50:8000:;i=' + ISL_IDS.join('.') + ';z='; G.found = Object.fromEntries([...everywhere].filter((q) => q.startsWith('lm:')).map((q) => [q, 1])); if (g) Object.assign(state, { g });
  const R = { state, disk: '', said: [], toasts: [], get saves() { return saves; } };
  R.yard = { record: { get tier() { return state.g.yard.tier | 0; }, up: {} } }; state.stat = (k) => (k === 'holdKg' ? 1000 * TIERS[R.yard.record.tier].holdK : 1);
  R.boat = { position: new THREE.Vector3(1, 0, -51), speed: 0 }; R.player = { position: new THREE.Vector3(1, 1, -51), mode: 'helm', say: (t) => R.said.push(t) }; R.camera = new THREE.PerspectiveCamera(); R.world = { groundAt: () => -30, mapPlaces: [] };
  R.economy = createEconomy({ state, boatId: () => TIERS[R.yard.record.tier].id }); R.tw = { yard: R.yard, economy: R.economy, camera: R.camera, rowing: { out: false }, world: R.world };
  R.V = createReturnVoyage({ state, player: R.player, boat: R.boat, world: R.world, missions: { toast: (t) => R.toasts.push(t) }, get: () => R.tw });
  R.put = (x, z, mode = 'helm') => { R.boat.position.set(x, 0, z); R.player.position.set(x, 1, z); R.player.mode = mode; };
  /** Sail there at 200 m a look, as the clock runs. */
  R.sail = (x, z, tick = true) => { const p = R.boat.position.clone(), d = Math.hypot(x - p.x, z - p.z), n = Math.ceil(d / 200); R.player.mode = 'helm'; R.boat.speed = 5; for (let i = 1; i <= n; i++) { R.put(p.x + (x - p.x) * i / n, p.z + (z - p.z) * i / n); if (tick) R.V.update(0.5); } R.boat.speed = 0; };
  R.reload = () => { state.g = JSON.parse(R.disk); state.emit('load'); };
  R.look = (x, z) => { const p = R.player.position; R.camera.position.set(p.x, 2, p.z); R.camera.lookAt(x, 2, z); R.camera.updateMatrixWorld(true); };
  /** Do what the stop asks, as a player would. */
  R.work = (L) => { const S = STOPS[L.id], T = L.task, c = (state.g.quests && state.g.quests.d.q01 && state.g.quests.d[T && T.quest] || {}).c || 'a', s = T ? { at: S.at, ...T, ...(T.quest ? T[c] : {}) } : { k: 'call', at: S.at }, i0 = R.V.active().i, n0 = R.V.data().n, moved = () => !R.V.active() || R.V.active().i !== i0 || R.V.data().n !== n0, wait = () => { for (let i = 0; i < 24 && !moved(); i++) R.V.update(0.5); };
    if (s.k === 'route') { for (const [x, z] of s.pts) { R.put(x, z); R.V.update(0.5); if (moved()) return true; } return moved(); }
    if (s.on === 'land') { R.put(s.at[0], s.at[1], 'walk'); } else R.put(s.at[0], s.at[1]);
    if (s.k === 'shot') { R.look(...(s.look[0] === s.at[0] && s.look[1] === s.at[1] ? [s.look[0] + 5, s.look[1]] : s.look)); state.emit('photo', { key: 'scene:test', stars: 1 }); return moved(); }
    wait(); return moved(); };
  return R;
}
// ---- each kind of voyage from the board to its end; the game is saved and loaded half way along every leg and straight after it
{
  const R = rig(); R.state.g.quests = { a: {}, d: allQuests('b'), keep: [] }; const tasks = new Set(); let paidOnce = true, right = true, stuck = '', legs = 0, ends = 0;
  for (let v = 0; v < 400; v++) {
    const board = v % 2 ? 'home' : 'gull', home = STOPS[BOARD[board]].at; R.put(home[0], home[1]); const cards = R.V.cards(board), c = cards[(v >> 1) % cards.length]; if (!c) { stuck = 'no card'; break; }
    const t = R.V.take(board, c.k, 5); if (!t.ok) { stuck = t.reason; break; }
    for (const L of R.V.legs()) {
      const i = R.V.active().i, m0 = R.state.g.money, to = STOPS[L.id].at, p = R.boat.position.clone(); tasks.add(L.id + ':' + (L.task ? L.task.id : 'freight'));
      R.sail((p.x + to[0]) / 2, (p.z + to[1]) / 2); R.state.save(); const at = R.boat.position.clone(); R.reload(); R.put(at.x, at.z); if (R.V.active().i !== i || R.state.g.money !== m0) paidOnce = false;
      R.sail(to[0], to[1]); if (R.V.active() && R.V.active().i === i && !(R.state.g.money > m0)) R.work(L);
      const got = R.state.g.money - m0; if (got !== L.pay + L.fee) { right = false; stuck ||= `${L.id} ${L.task && L.task.id}: ${got} for ${L.pay + L.fee}`; }
      const money = R.state.g.money; R.reload(); for (let k = 0; k < 12; k++) R.V.update(0.5); R.state.emit('photo', { key: 'scene:test', stars: 5 }); if (R.state.g.money !== money) paidOnce = false; legs++;
      if (stuck) break;
    }
    if (stuck) break; if (!R.V.active()) ends++;
  }
  ok('every voyage taken comes to its end and leaves the board free', ends === 400, stuck || `${ends} voyages, ${legs} legs`); ok('each leg pays what the card said', right); ok('and pays it once, with a save and a load half way and straight after', paidOnce);
  const every = Object.entries(STOPS).flatMap(([id, S]) => S.tasks.filter((T) => !(['cliffs', 'whalebone'].includes(id) && !T.quest)).map((T) => id + ':' + T.id)); ok('every task of every stop was done on the way', every.every((q) => tasks.has(q)), every.filter((q) => !tasks.has(q)).join());
}
{ // the tasks a quest's own mark stands in for
  const R = rig(); for (const [id, t] of [['cliffs', 'post'], ['whalebone', 'post'], ['whalebone', 'bones'], ['ice', 'ice']]) { R.state.g.rv = { v: 1, seed: 1, n: 0, last: [], a: { k: 'home', b: 'gull', s: [['key', 'post'], [id, t]], i: 1, m: 99999 } }; const m = R.state.g.money; R.work(legsOf(R.V.active())[1]); ok(`${id}: ${t}`, !R.V.active() && R.state.g.money > m); }
  R.state.g.rv = { v: 1, seed: 1, n: 0, last: [], a: { k: 'north', b: 'gull', s: [['ice', 'ice']], i: 0, m: 99999 } }; R.put(3000, -11500); R.state.emit('photo', { key: 'gannet', stars: 3 }); ok('a gannet is no whale', !!R.V.active()); R.state.emit('photo', { key: 'orca', stars: 1 }); ok('a whale\'s picture off the ice does it too', !R.V.active());
}

// ---- a skipper's leg, hurry, putting back
{
  const R = rig(); R.V.take('home', 'home'); const L = R.V.legs()[0]; R.V.update(0.5); R.put(...STOPS[L.id].at); const m = R.state.g.money; R.V.update(0.5); R.work(L); ok('a leg made in one jump counts, but is not paid', R.V.active().i === 1 && R.state.g.money === m, R.toasts.join());
  const b = R.V.putBack(); ok('put back: free, and the place is not forgotten', b.ok && !R.V.active() && R.state.g.money === m && R.V.data().n === 1 && R.V.data().last.length === 1);
  const before = J(R.V.cards('gull')), was = J(R.V.data()); R.V.take('gull', 'home'); ok('one voyage at a time', !!R.V.active() && !R.V.take('gull', 'freight', 1).ok); R.V.putBack(); ok('put back before the first leg: the same cards', J(R.V.cards('gull')) === before && J(R.V.data()) === was); ok('nothing to put back without a voyage', !R.V.putBack().ok);
  R.V.take('gull', 'home'); const card = J(R.V.active().s), pay = J(R.V.legs().map((q) => q.pay)); R.state.g.day += 400; R.state.g.explored = ''; ok('a card taken stays as it was, whatever the season', J(R.V.active().s) === card && J(R.V.legs().map((q) => q.pay)) === pay && R.V.offered());
  R.V.putBack(); const T = rig(); T.V.update(0.5); ok('nothing is saved or drawn on the chart without a voyage', T.state.g.rv === undefined && !T.world.mapPlaces.length); T.V.take('home', 'home'); ok('the next stop stands on the chart', T.world.mapPlaces.filter((p) => p.voyage).length === 1); T.world.mapPlaces.push({ id: 'other' }); T.V.putBack(); ok('and goes with the voyage, alone', T.world.mapPlaces.length === 1 && T.world.mapPlaces[0].id === 'other');
  const F = rig(); F.V.take('home', 'home'); const q = F.V.legs()[0], S = STOPS[q.id]; F.sail(S.at[0], S.at[1] + 1); F.boat.speed = 4; for (let i = 0; i < 20; i++) F.V.update(0.5); if (q.task.k === 'call' || q.task.slow) ok('sailing past at speed does not do', F.V.active().i === 0 && F.said.length > 0, F.said[0]);
}

// ---- when they open; old and broken saves
{
  ok('closed before hour 40', !mayVoyage({ day: 60, stats: { earned: 20000 } })); ok('open from hour 40', mayVoyage({ day: 190, stats: { earned: 90000 } })); ok('open to a captain with every quest, whatever the hour', mayVoyage({ day: 3, stats: {}, quests: { d: allQuests() } })); ok('35 quests are not all', !allDone({ quests: { d: Object.fromEntries(Object.entries(allQuests()).slice(1)) } }));
  const good = { v: 1, seed: 5, n: 2, last: [['atoll', 'key']], a: { k: 'freight', b: 'home', s: [['atoll', 'freight'], ['cliffs', 'freight']], i: 1, m: 1200.5, lots: [3, 4], boat: 'smack' } }; ok('a good record comes back as it was', J(cleanVoyage(good)) === J(good));
  const bad = [5, 'x', [], { a: 1 }, { seed: 'q', n: NaN, last: 'no', a: { k: 'home' } }, { ...good, a: { ...good.a, i: 2 } }, { ...good, a: { ...good.a, i: -1 } }, { ...good, a: { ...good.a, s: [['nowhere', 'post']] } }, { ...good, a: { ...good.a, lots: [1] } }, { ...good, a: { ...good.a, lots: [1, -5] } }, { ...good, a: { ...good.a, boat: 'raft' } }, { ...good, a: { ...good.a, k: 'home' } }, { ...good, a: { ...good.a, s: [['__proto__', 'x'], ['constructor', 'y']] } }, { ...good, a: { ...good.a, k: 'toString' } }, { ...good, last: [['zz', 'atoll'], 4, null], a: null }];
  ok('a broken voyage is put back, the rest kept', bad.every((r) => { const c = cleanVoyage(r); return c === null || (c.a === null && Number.isFinite(c.seed) && Number.isFinite(c.n) && c.last.every(Array.isArray)); }), bad.map((r) => { const c = cleanVoyage(r); return c && c.a ? 1 : 0; }).join('')); ok('no metres are no trouble', cleanVoyage({ ...good, a: { ...good.a, m: null } }).a.m === 0);
  let threw = ''; for (const r of [...bad, null, undefined]) try { const R = rig(); R.state.g.rv = r; R.state.emit('load'); R.V.update(0.5); R.V.hudRow(); R.V.cards('home'); R.V.take('home', 'home'); R.V.putBack(); } catch (e) { threw = J(r) + e.message; } ok('any of them loads and plays on', !threw, threw);
  const R = rig(), g0 = J(R.state.g); R.state.emit('load'); R.V.update(0.5); ok('an old save is not written to by a load', J(R.state.g) === g0);
}

// ---- freight
{
  const R = rig(), i = (id) => TIERS.findIndex((T) => T.id === id), sm = i('smack'), sl = 0; R.state.g.yard.owned = [0, sm]; R.state.g.yard.fleet[sm] = { up: {}, hold: [] }; R.state.g.yard.tier = sm; R.put(...STOPS.key.at);
  const max = R.V.maxLots(); ok('the smack holds 48 lots', max === 48, max); ok('not more than fits', !R.V.take('home', 'freight', max + 1).ok); ok('nor none', !R.V.take('home', 'freight', 0).ok); R.put(3000, 3000); ok('nor away from the harbour', !R.V.take('home', 'freight', 5).ok); R.put(...STOPS.key.at);
  R.state.g.hold.push({ id: 'f', speciesId: 'grunt', weight: 150 }); ok('fish in the hold leave less room', R.V.maxLots() === 46); R.economy.addCargo('salt', 1); const free = R.economy.freeKg(), n = R.V.maxLots(); const t = R.V.take('home', 'freight', n); ok('loaded', t.ok && R.V.active().boat === 'smack', t.reason || '');
  ok('it takes the hold\'s room', Math.abs(R.economy.freeKg() - (free - n * 100)) < 1e-6 && R.V.maxLots() === 0); ok('it is not cargo that could be sold', R.economy.cargo().length === 1 && R.economy.cargo()[0].good === 'salt'); ok('she cannot be sold with it (the yard asks the economy)', R.economy.cargoKgOf('smack') >= n * 100);
  R.state.g.yard.tier = sl; ok('it stays in the ship when you sail another', R.economy.cargoKgOf('smack') >= n * 100 && R.state.holdKgUsed() < 200, R.state.holdKgUsed());
  const L = R.V.legs()[0]; R.sail(...STOPS[L.id].at); for (let k = 0; k < 10; k++) R.V.update(0.5); ok('another boat does not deliver it', R.V.active().i === 0 && /smack/.test(R.V.hudRow().text), R.V.hudRow().text);
  R.state.g.yard.tier = sm; const used = R.state.holdKgUsed(), m = R.state.g.money; R.put(...STOPS[L.id].off); for (let k = 0; k < 10; k++) R.V.update(0.5); ok('she does, from where she lies off as well, and the hold is lighter by it', R.V.active().i === 1 && R.state.g.money === m + L.pay + L.fee && Math.abs(used - R.state.holdKgUsed() - L.lots * 100) < 1e-6);
  R.V.putBack(); ok('put back, the hold is free again', Math.abs(R.economy.freeKg() - (free)) < 1e-6 && R.economy.cargoKgOf('smack') < 200);
  R.state.g.shipsBoat = { out: 1, x: STOPS.key.off[0], z: STOPS.key.off[1] }; R.put(5, -40); ok('with her small boat out it is the ship that counts', R.V.take('home', 'freight', 3).ok);
  ok('the fee goes with the lots aboard and the way', freightPay(200, 3) === 1260 && freightPay(0, 3) === 0); R.V.putBack(); R.state.g.yard.tier = i('outrigger'); R.state.stat = () => 54; ok('a hold too small for a lot says so', /no room for a lot/i.test(R.V.take('home', 'freight', 1).reason));
}

// ---- the ending
{
  for (const c of ['a', 'b']) { const M = ownMarks({ quests: { d: allQuests(c) } }); ok(`every quest (${c}): marks with places from an old save without them`, M.length >= 8 && M.every((m) => Number.isFinite(m.x) && Number.isFinite(m.z) && m.name) && !!M.find((m) => m.id === 'q01' && m.pts.length === 3) && !!M.find((m) => m.id === 'q31'), M.map((m) => m.name).join(', ')); }
  ok('a saved place is used', ownMarks({ quests: { d: { q10: { c: 'a', day: 1, mp: [10, -20] } } } })[0].x === 10); ok('broken quest records do no harm', ownMarks({ quests: { d: { q01: 5, q10: { c: 'a', mp: ['x', 2] } } } }).length === 1 && ownMarks({}).length === 0 && ownMarks(null).length === 0);
  const page = { html: () => '<p>old</p>' }, st = rig(); st.state.g.quests = { a: {}, d: allQuests(), keep: [] }; const V = createReturnVoyage({ state: st.state, player: st.player, boat: st.boat, world: st.world, quests: { journalPage: page }, get: () => st.tw }), m = st.state.g.money; ok('one entry in the journal, and no coins', page.html().split('The waters you charted').length === 2 && page.html().endsWith('<p>old</p>') && st.state.g.money === m && V.complete()); st.state.g.quests.d = {}; ok('gone in a game without it', page.html() === '<p>old</p>');
}

// ---- the stops on the real sea
{
  const { collect } = await import('../layout/collect-node.mjs'), W = (await collect()).W, D = (p) => -W.groundAt(p[0], p[1]), bad = [], wide = (p, r) => { let q = 99; for (let a = 0; a < 16; a++) q = Math.min(q, D([p[0] + r * Math.cos(a * 0.3927), p[1] + r * Math.sin(a * 0.3927)])); return Math.min(q, D(p)); };
  for (const id of HARBOUR_IDS) if (wide(STOPS[id].off, 25) < 6.2 || D(STOPS[id].at) < 2) bad.push(`${id} ${wide(STOPS[id].off, 25).toFixed(1)} ${D(STOPS[id].at).toFixed(1)}`); ok('water for the barque off every harbour, and for a boat at its berth', !bad.length, bad.join('; ')); bad.length = 0;
  for (const [id, S] of Object.entries(STOPS)) for (const T of S.tasks) for (const c of T.quest ? ['a', 'b'] : ['']) { const s = { at: S.at, ...T, ...(c ? T[c] : {}) }; if (s.k === 'call') { if (D(S.at) < 2) bad.push(id); continue; } if (s.on === 'land') { if (D(s.at) > -0.3) bad.push(`${id} ${T.id} ${D(s.at).toFixed(1)}`); } else for (const p of s.pts || [s.at]) if (D(p) < 1.5) bad.push(`${id} ${T.id}${c} ${D(p).toFixed(1)}`); }
  ok('every other stop is water for a boat, or dry ground to walk on', !bad.length, bad.join('; '));
}
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
