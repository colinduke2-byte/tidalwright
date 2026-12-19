// Co-op follow-ups seen in the two-page run (Phase 14, wip/p14-coopfollow). Node only, no browser, about a minute:
//   node --import ./tests/zone/on-index.mjs tests/coop/coopfollow-node.mjs
// a  Climbing aboard from the water: the swim along her side to her ladder goes hand over hand at 3 m/s (was 1.5, a 16 s scripted
//    swim round from 3 m off her side), and a move key while still in the water on the way lets go (the swimmer swims on).
// b  C7: a mode set from outside in the middle of a climb ends the climb (a guest put on the dock was put aboard ~12 s later), and
//    so does the body being moved somewhere else (a teleport).
// c  The planner's forecast: a guest and the host at the same place get the same sentence. The seed was the clock's second, and
//    a guest's clock follows the host's only to within seconds; with a voyage under way the host used its seed and the guest had none.
// d  The lighthouse keeps nothing for a guest whose request to the host did not go (net.request gave 0).
// e  On the host, friends aboard (a place from crew.js, presence cr.s) count as crew for the stores ("for 1 aboard" was shown).
import { readFileSync } from 'node:fs';

let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info !== '' ? '  ' + (typeof info === 'string' ? info : JSON.stringify(info)) : '')); if (!cond) fails++; };
const src = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
const store = new Map();
globalThis.localStorage ??= { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); }, removeItem: (k) => { store.delete(k); }, key: (i) => [...store.keys()][i] ?? null, get length() { return store.size; } };

// ───────── c: the forecast (pure rules first, so a failure in the player rig below does not hide them) ─────────
{
  const R = await import('../../worldchart-rules.js'), Wx = await import('../../weather.js');
  const here = { x: 1200, z: -800 }, dest = { x: 98404, z: -41160 };
  const text = (g, seed) => R.forecastLine(Wx.routeForecast(R.forecastVoyage(g, here, dest, seed)));
  // the host and a guest whose clock is a few seconds behind (coopclock-rules.js keeps it within 5 s), no voyage under way
  const host = { day: 6, time: 40000.4, voyage: null }, guest = { day: 6, time: 39997.1, voyage: null };
  ok('c: host and guest a few seconds apart get the same seed and the same sentence', R.forecastVoyage(host, here, dest).seed === R.forecastVoyage(guest, here, dest).seed && text(host) === text(guest), [text(host), text(guest)]);
  const old = (g) => ((g.day * 7919 + Math.floor(g.time)) >>> 0);
  ok('c: (the old seed differed between them, so the fronts did)', old(host) !== old(guest));
  ok('c: the voyage a watch begun in the same 10 minutes makes has the planner\'s seed', R.voyageSeed(host.day, host.time + 120) === R.forecastVoyage(host, here, dest).seed);
  ok('c: voyage.js seeds new voyages with voyageSeed (both places)', (src('voyage.js').match(/seed: voyageSeed\(/g) || []).length === 2 && !/7919/.test(src('voyage.js')));
  // a voyage under way: the host forecasts with its seed; a guest given the host's seed (w.vs) gets the same
  const hv = { ...host, voyage: { seed: 424242 } };
  ok('c: with the host\'s voyage seed a guest gets the host\'s sentence', text(guest, 424242) === text(hv) && text(guest) !== text(hv), [text(hv), text(guest, 424242)]);
  ok('c: a guest\'s own voyage (none) or a solo save is not changed by the host seed argument when it has one', R.forecastVoyage(hv, here, dest, 7).seed === 424242);
  // the host publishes the seed; the guest's chart reads it
  const { createGameState } = await import('../../state.js'), { createVoyage, createStores } = await import('../../voyage.js'), { rig } = await import('../voyage/make-polars.mjs');
  const S = createGameState(); S.g.voyage = { from: 'home', to: null, seed: 424242, day0: 1, stores: null, legKm: 0, sea: 1 };
  const W = {}, net = { mode: 'host', peers: () => [] }, Rg = await rig(0, 7, 100);
  const st = createStores({ state: S, boat: Rg.boat, tierId: () => 'sloop', net });
  const V = createVoyage({ state: S, boat: Rg.boat, ocean: Rg.ocean, player: { mode: 'helm', say() {} }, net, w: W, stores: st, tierId: () => 'sloop', islands: () => [] });
  V.update(1 / 60, 0);
  ok('c: the host publishes its voyage\'s seed in the world block (w.vs)', W.vs === 424242, W);
  net.mode = 'solo'; V.update(1 / 60, 0);
  ok('c: a host who is solo again stops publishing it', W.vs === undefined);
  ok('c: the guest\'s chart forecasts with the host\'s seed (index.html hostSeed -> worldchart.js)', /hostSeed: \(\) => \{ try \{ const s = net\.mode === 'guest'[^\n]*w\?\.vs/.test(src('index.html')) && /forecastVoyage\(state\.g, m, p\.dest, hs\)/.test(src('worldchart.js')));
}

// ───────── e: friends aboard are crew for the stores ─────────
{
  const { guestsAboard } = await import('../../stores-rules.js');
  const peers = [{ peer: 'a', p: { cr: { s: 'deck2' } } }, { peer: 'b', p: { cr: { s: 'helm' } } }, { peer: 'c', p: { cr: null } }, { peer: 'd', away: true, p: { cr: { s: 'deck' } } }, { peer: 'e', p: {} }];
  ok('e: guestsAboard counts the friends with a place aboard, not those ashore or in another region', guestsAboard(peers) === 2 && guestsAboard([]) === 0 && guestsAboard(null) === 0);
  const { createGameState } = await import('../../state.js'), { createStores } = await import('../../voyage.js');
  const S = createGameState(); S.g.voyage = { from: 'home', to: null, seed: 7, day0: 1, stores: null, legKm: 0, sea: 1 };
  const list = [];
  const st = createStores({ state: S, boat: { position: { x: 0, z: 0 }, speed: 0 }, tierId: () => 'sloop', net: { mode: 'host', peers: () => list } });
  st.update();
  ok('e: alone aboard the host is one', st.view().crew === 1, st.view().crew);
  list.push(peers[0], peers[3]);
  ok('e: a friend on deck makes two (one in another region does not count)', st.view().crew === 2 && /for 2 aboard\./.test(st.text()), st.text());
  const g = createGameState(); g.g.voyage = { from: 'home', to: null, seed: 7, day0: 1, stores: null, legKm: 0, sea: 1 };
  const gs = createStores({ state: g, boat: { position: { x: 0, z: 0 }, speed: 0 }, tierId: () => 'sloop', net: { mode: 'guest', peers: () => list } });
  gs.update();
  ok('e: a guest does not count the others itself (it reads the host\'s count, w.vy.n)', gs.view() === null || gs.view().crew === 1);
}

// ───────── a and b: the real player.js ─────────
{
  const { playerRig } = await import('../move/node-rig.mjs');
  const R = await playerRig(), P = R.player, st = P.debug.st, B = R.boat;
  const X = 200, Z = -300;
  const startClimb = (id, side = 1, ahead = 0) => {
    const plan = R.setTier(id); R.moor(X, Z, 0);
    // 3 m off her side, abeam of her middle (her ladder is aft, or a side ladder elsewhere)
    const PR = plan.prof, z = (PR.zAft + PR.zFwd) / 2 + ahead, x = side * (PR.at(PR.low, z, 0.3) + 3);
    const v = new R.THREE.Vector3(x, 0, z).applyQuaternion(B.group.quaternion).add(B.group.position);
    R.place('swim', v.x, v.z, Math.atan2(B.position.x - v.x, B.position.z - v.z)); for (let i = 0; i < 20; i++) R.step();
    R.press('KeyE'); R.step();
    return st.transit;
  };
  {
    const T = startClimb('sloop', -1, 0.5);
    ok('a: a swimmer on her far side is taken round to her ladder', T && T.path && T.path.filter((p) => p.w).length >= 3, T && T.path ? T.path.length : null);
    ok('a: and is told so, and how to let go', P.message === 'You swim along her side to the ladder. Move to let go.', P.message);
    R.step(); R.step();
    R.keysTo(['KeyW']); R.step(); R.keysTo();
    ok('a: a move key on the swim to her ladder lets go: no scripted move, swimming', !!T && !st.transit && P.mode === 'swim', { mode: P.mode, tr: !!st.transit });
    const p0 = P.position.clone(); R.keysTo(['KeyW']); for (let i = 0; i < 30; i++) R.step(); R.keysTo();
    ok('a: and the swimmer swims on under control', P.position.distanceTo(p0) > 0.3 && P.mode === 'swim', P.position.distanceTo(p0).toFixed(2));
  }
  {
    const T = startClimb('sloop');
    let n = 0; while (st.transit && n < 900) { const Q = st.transit; if (Q.path && !Q.path[Q.seg - 1].w && Q.path[Q.seg].u > 0.5) break; R.step(); n++; }
    R.keysTo(['KeyW']); R.step(); R.keysTo();
    ok('a: on her ladder or over her rail a move key does not let go (the climb finishes)', !!T && (!!st.transit || P.mode === 'helm'), P.mode);
    n = 0; while (st.transit && n < 900) { R.step(); n++; }
  }
  for (const id of ['sloop', 'smack']) {
    const T = startClimb(id);
    if (!T) { ok(`a: ${id}: E 3 m off her side starts a climb`, false); continue; }
    let swim = 0; if (T.path) for (let i = 1; i < T.path.length; i++) if (T.path[i - 1].w && T.path[i].w) swim += T.ts[i] - T.ts[i - 1];
    ok(`a: ${id}: the climb aboard from 3 m off her side takes under 9 s (the swim along her ${swim.toFixed(1)} s)`, T.dur < 9, T.dur.toFixed(1));
    let n = 0; while (st.transit && n < 900) { R.step(); n++; }
    ok(`a: ${id}: and she is boarded`, !st.transit && (P.mode === 'helm' || P.mode === 'crew'), P.mode);
  }
  {
    // b (C7): a guest is put on the Key's dock (here: ashore on foot, a mode set from outside) in the middle of the climb
    const T = startClimb('smack'); for (let i = 0; i < 30; i++) R.step();
    const at = { x: X + 40, z: Z + 25 };
    P.setMode('walk', { x: at.x, z: at.z, y: 2 });
    for (let i = 0; i < 15 * 60; i++) R.step();
    ok('b: C7: a mode set mid-climb ends the climb; 15 s later the player is not aboard', T && !st.transit && P.mode !== 'helm' && P.mode !== 'crew', P.mode);
    ok('b: C7: and is still where it was put', Math.hypot(P.position.x - at.x, P.position.z - at.z) < 3, Math.hypot(P.position.x - at.x, P.position.z - at.z).toFixed(2));
  }
  {
    const T = startClimb('smack'); for (let i = 0; i < 30; i++) R.step();
    P.position.set(X + 60, P.position.y, Z - 60);   // a teleport with no mode change
    R.step();
    ok('b: moved somewhere else mid-climb (a teleport): the climb ends', T && !st.transit && P.mode === 'swim', P.mode);
  }
  {
    // nothing else ends a climb: one from the helm over the side, and a plain climb, run to the end as before
    const T = startClimb('dinghy'); let n = 0; while (st.transit && n < 900) { R.step(); n++; }
    ok('b: a climb with nothing in its way still ends aboard', T && (P.mode === 'helm' || P.mode === 'crew'), P.mode);
    void B;
  }
}

// ───────── d: the lighthouse and a refused request ─────────
{
  const THREE = await import('three');
  const { createGameState } = await import('../../state.js');
  const { createLighthouse } = await import('../../lighthouse.js');
  // a 2D canvas that draws nothing and whose gradients and patterns draw nothing either (the lighthouse's flare texture)
  const any = new Proxy(function () {}, { get: (o, k) => (k === 'measureText' ? () => ({ width: 10 }) : k === 'getImageData' ? () => ({ data: new Uint8ClampedArray(4) }) : k === Symbol.toPrimitive ? () => 0 : any), apply: () => any, set: () => true });
  const mk0 = document.createElement.bind(document);
  document.createElement = (tag) => {
    const e = mk0(tag); if (tag === 'canvas') { e.getContext = () => any; e.width ??= 64; e.height ??= 64; }
    e.addEventListener ??= () => {}; e.removeEventListener ??= () => {}; e.appendChild ??= (c) => c; e.style ??= {}; e.setAttribute ??= () => {};
    e.classList ??= { add() {}, remove() {}, toggle() {}, contains: () => false }; e.querySelector ??= () => null; e.querySelectorAll ??= () => [];
    return e;
  };
  document.body ??= document.createElement('body'); document.body.appendChild ??= (c) => c; document.head ??= document.body;
  const mkLh = (reqOk) => {
    const S = createGameState(); S.g.bag = [{ id: 1, weight: 4 }, { id: 2, weight: 3 }]; S.g.money = 500;
    S.removeFish = (ids) => { S.g.bag = S.g.bag.filter((f) => !ids.includes(f.id)); };
    const sent = [], net = { mode: 'guest', request: (k, a) => { sent.push([k, a]); return reqOk ? sent.length : 0; }, onRequest() {}, hostPresence: () => null };
    const lh = createLighthouse({ scene: new THREE.Scene(), world: { groundAt: () => 1 }, state: S, net });
    return { S, lh, sent };
  };
  let A = null; try { A = mkLh(false); } catch (e) { ok('d: the lighthouse builds in node', false, String(e && e.stack || e).slice(0, 300)); }
  if (A) {
    const used = [A.lh.use('lens'), A.lh.use('trypot')];
    ok('d: (the take and the try-pot were used)', used.every(Boolean), used);
    ok('d: a guest whose request did not go keeps no part', !A.S.g.light || !A.S.g.light.p || !A.S.g.light.p.lens, A.S.g.light);
    ok('d: nor the oil, and its fish stay in the bag', !(A.S.g.light && A.S.g.light.p && A.S.g.light.p.oil) && A.S.g.bag.length === 2, A.S.g.bag.length);
    const B = mkLh(true); B.lh.use('lens'); B.lh.use('trypot');
    ok('d: a request that goes keeps the part and the oil as before', B.S.g.light.p.lens === 1 && B.S.g.light.p.oil === 1 && B.S.g.bag.length === 0 && B.sent.length === 2, B.S.g.light);
  }
  const s = src('lighthouse.js');
  ok('d: buying oil when the request does not go costs nothing and says why (REQ_FULL)', /if \(!toHost\('oil'\)\) return \{ ok: false, reason: REQ_FULL \};\n\s*state\.addMoney\(-OIL_PRICE\)/.test(s));
}

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
