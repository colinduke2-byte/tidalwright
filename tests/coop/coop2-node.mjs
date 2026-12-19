// Phase 14 wave 2, co-op (audit C11, C13, C19, C20 and the guest's Continue), node only, about half a minute:
//   node --import ./tests/zone/on-index.mjs tests/coop/coop2-node.mjs
// C11  a watch waits while the host has a panel or the menu open: voyage.js's passage step does not move her while state.paused
//      (co-op keeps crew.update, and so boat.update, running behind the host's menu), and she sails on when it closes.
// C19  the host publishes its voyage's stores in the world block (w.vy); a guest with the fleet reads them (stores.view() with
//      host: true, the HUD line's text, the planner's storesAboard); a guest left ashore at home, and a solo player, do not.
// C13  net.js: a guest's unacked requests are capped at MAX_REQ (16), a new one past it is refused with a status line and 0, and
//      the old ones are never dropped; coophome.js gives a refused gift back at once; damage.js keeps the kit; cooptrade.js puts
//      the lot back; home.js says the coins did not go. (Source checks: net.js needs a transport; the two-page run is
//      tests/coop/coop2-browser.mjs.)
// C20  worldchart.js: the "You" mark and the planner start from the player ashore, the boat aboard; the route log stays the boat's.
// Continue: a guest's Continue does not put the world where its own save was (index.html).
import { readFileSync } from 'node:fs';
import { rig } from '../voyage/make-polars.mjs';
import { createGameState, DAY_SECONDS } from '../../state.js';
import { createVoyage, createStores } from '../../voyage.js';
import { vaneRudder } from '../../travel.js';
import { pauseHold, pauseRelease } from '../../pause.js';

const { SHARED } = await import('../../shared.js');
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info !== '' ? '  ' + (typeof info === 'string' ? info : JSON.stringify(info)) : '')); if (!cond) fails++; };
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); }, removeItem: (k) => { store.delete(k); }, key: (i) => [...store.keys()][i] ?? null, get length() { return store.size; } };
const src = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');

// ───────── C11: the watch and the host's menu ─────────
{
  const S = createGameState(); S.g.day = 4; S.g.time = 9 / 24 * DAY_SECONDS;
  const R = await rig(0, 7, 100), boat = R.boat, ocean = R.ocean;
  const world = { groundAt: () => -60 };
  const yard = { pilot: { on: false, twa: 0, compass: false, hdg: 0 }, shown: { tier: 0, up: { vane: 1 } } }; yard.record = yard.shown;
  const weather = { sigma: 0, rogueActive: false, spouts: { nearest: null }, at() { return { sigma: 0 }; } };
  const W = {}, net = { mode: 'host', peers: () => [], hostPresence: () => ({ w: W }) };
  const player = { mode: 'helm', say() {} };
  const base = boat.update;
  boat.update = (dt, t, inp) => base(dt, t, yard.pilot.on && inp && !inp.rudder ? { ...inp, rudder: vaneRudder(boat, yard.pilot) } : inp);
  const V = createVoyage({ state: S, boat, ocean, player, yard, world, weather, net, w: W, damage: { lastHit: null, view: () => ({ water: 0 }) },
    encounters: { active: [], seaActive: () => [] }, travel: { pace: 1, debug: { vane: { h0: 0 } } }, tierId: () => 'sloop', draught: () => 1.2, islands: () => [], storesLow: () => false });
  let t = 0; const inp = { rudder: 0, trim: 0, crewed: true };
  // index.html's step: solo and unpaused as before; paused in co-op only crew.update (here boat.update) runs, nothing else
  const frame = (dt = 1 / 60) => { t += dt; SHARED.time.value = t; if (S.paused) { boat.update(dt, t, { rudder: 0, trim: 0, crewed: true }); return; } S.advanceTime(dt); ocean.update(t, boat.position); boat.update(dt, t, inp); V.update(dt, t); };
  const run = (secs) => { for (let i = 0; i < Math.round(secs * 60); i++) frame(); };
  run(20); yard.pilot.on = true; yard.pilot.twa = boat.twa; run(10);
  const r = V.start();
  ok('C11: the host (no friends near) stands a watch', r.ok && V.on, r.text);
  run(2);
  const a = { x: boat.position.x, z: boat.position.z }, g0 = S.g.time;
  pauseHold(S, 'menu');
  run(10);
  const moved = Math.hypot(boat.position.x - a.x, boat.position.z - a.z);
  ok('C11: with the host\'s menu open she does not sail on (she had: about 30 times her speed, with no checks)', moved < 1e-9 && S.g.time === g0 && V.on, `${moved.toFixed(3)} m in 10 s`);
  pauseRelease(S, 'menu');
  const b = { x: boat.position.x, z: boat.position.z };
  run(2);
  const on = Math.hypot(boat.position.x - b.x, boat.position.z - b.z);
  ok('C11: the menu closed, the watch sails on at watch speed', V.on && on > 60, `${on.toFixed(0)} m in 2 s`);
  V.stop('key');
}

// ───────── C19: the guest reads the host's stores ─────────
{
  const mk = (mode, voyage) => { const S = createGameState(); S.g.voyage = voyage; return S; };
  const boat = { position: { x: 0, z: 0 }, speed: 0 };
  const hostS = mk('host', { from: 'home', to: null, seed: 7, day0: 1, stores: null, legKm: 0, sea: 1 });
  const W = {};
  const hostNet = { mode: 'host', peers: () => [] };
  const hostStores = createStores({ state: hostS, boat, tierId: () => 'sloop', net: hostNet });
  hostStores.update();
  const hv = hostStores.view();
  ok('C19: the host on a voyage keeps its stores (as before)', hv && hv.water > 0 && hv.food > 0 && !hv.host, hv);
  // publish as createVoyage does (publishStores): through a voyage made only to publish
  const R = await rig(0, 7, 100);
  const Vh = createVoyage({ state: hostS, boat: R.boat, ocean: R.ocean, player: { mode: 'helm', say() {} }, net: hostNet, w: W, stores: hostStores, tierId: () => 'sloop', islands: () => [] });
  Vh.update(1 / 60, 0);
  ok('C19: the host publishes them in its world block (w.vy, to a hundredth)', W.vy && W.vy.f === Math.round(hv.food * 100) / 100 && W.vy.w === Math.round(hv.water * 100) / 100 && W.vy.n === hv.crew, W.vy);
  const gp = { mode: 'crew', position: { x: 0, z: 0 } };
  const guestNet = { mode: 'guest', peers: () => [], hostPresence: () => ({ w: W }) };
  const gS = mk('guest', null), gStores = createStores({ state: gS, boat, player: gp, tierId: () => 'sloop', net: guestNet });
  gStores.update();
  const gv = gStores.view();
  ok('C19: a guest aboard the host\'s boat reads the host\'s stores (view().host)', gv && gv.host && gv.water === W.vy.w && gv.food === W.vy.f && gv.crew === W.vy.n, gv);
  ok('C19: its HUD line says them as the host\'s does', gStores.text() === `Water ${W.vy.w.toFixed(1)} and food ${W.vy.f.toFixed(1)} crew-days for ${W.vy.n} aboard.`, gStores.text());
  ok('C19: the guest eats nothing and has no voyage of its own', gS.g.voyage === null && gStores.level() === 0 && !gStores.active);
  gp.mode = 'walk';
  ok('C19: a guest ashore at home (not on the open sea, not aboard) reads nothing', gStores.view() === null);
  gp.mode = 'crew'; delete W.vy;
  ok('C19: nothing published (the host off a voyage): nothing to read', gStores.view() === null);
  const soloS = mk('solo', null), soloStores = createStores({ state: soloS, boat, player: { mode: 'crew' }, tierId: () => 'sloop', net: { mode: 'solo' } });
  ok('C19: solo off a voyage: no stores (as before)', soloStores.view() === null);
  hostNet.mode = 'solo'; Vh.update(1 / 60, 0);
  ok('C19: a host who is solo again stops publishing', W.vy === undefined);
  const ix = src('index.html');
  ok('C19: the planner\'s storesAboard reads stores.view() (so a guest gets the host\'s)', /storesAboard: \(\) => \{ const w = voyage\.stores\.view\(\);/.test(ix));
}

// ───────── C13: requests are never dropped ─────────
{
  const n = src('net.js');
  ok('C13: MAX_REQ is 16 (the host also takes up to 16 from one presence)', /const MAX_REQ = 16;/.test(n) && /Math\.min\(reqs\.length, MAX_REQ\)/.test(n));
  ok('C13: a full queue refuses the new request with a status line and 0', /if \(myReqs\.length >= MAX_REQ\) \{ status\(REQ_FULL\); return 0; \}/.test(n));
  ok('C13: no request is shifted off the queue unacked', !/myReqs\.shift\(\)/.test(n));
  ok('C13: the line is a plain sentence', /export const REQ_FULL = '[A-Z][^'\n]*\.';/.test(n));
  ok('C13: coophome.js gives a refused gift back at once', /if \(id\) pend\.push\(\{ id, refund \}\);\s*else \{ try \{ refund\(\); \}/.test(src('coophome.js')));
  ok('C13: damage.js keeps the kit when the request is refused', /if \(!net\.request\('dmg', \{ a: 'kit', kit: id \}\)\) return;[^\n]*\n\s*save\(\)\.kits\[id\]--;/.test(src('damage.js')));
  ok('C13: cooptrade.js puts the lot back where it came from', /if \(!coop\.send\(kind, args\) && mode\(\) === 'guest'\) \{ t\.esc\.pop\(\);/.test(src('cooptrade.js')));
  ok('C13: home.js says the coins did not go', /if \(!C\.send\('hFund', \{ n \}, \(\) => state\.addMoney\(n\)\)\) return \{ ok: false, reason: REQ_FULL \};/.test(src('home.js')));
}

// ───────── C20 and the guest's Continue ─────────
{
  const w = src('worldchart.js');
  ok('C20: the chart takes the player', /createWorldChart\(\{ state, map = null, boat = null, player = null,/.test(w) && /createWorldChart\(\{ state, map, boat, player, journal,/.test(src('index.html')));
  ok('C20: "You" and the planner start from you(); the route log from the boat', /const m = you\(\), bx = toX/.test(w) && /planRule\(you\(\), d,/.test(w) && /recordPoint\(\) \{ const m = me\(\);/.test(w));
  ok('C20: you() is the boat at the helm and on deck, the player otherwise', /m === 'helm' \|\| m === 'crew'[^\n]*return me\(\);/.test(w));
  ok('Continue: a guest keeps its place in the host\'s game', /menu\.onContinue = \(\) => \{ if \(net\.mode === 'guest'\) \{ state\.worldApplied\(\); return; \} applyWorld\(\); \};/.test(src('index.html')));
}

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
