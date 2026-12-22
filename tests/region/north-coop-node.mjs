// Four players in the cold north (Phase 13 task 3.5), node only, no browser, about half a minute:
//   node --import ./tests/zone/on-index.mjs tests/region/north-coop-node.mjs
// The host and three guests, each with a save of its own (its own game day: 9 for the host, 2, 40 and 300 for the guests), with fake
// co-op hubs and sessions, as tests/region/coral-coop-node.mjs does for the coral chain:
//   1. the fleet crossing: three guests leave home only after the host and arrive in the north only while the host is there; the
//      turn-back words name the north in a sentence; the host's places written at the north's origin read the same for a guest at
//      home, on the open sea or in the north (net.js WIRE_METRES, exact).
//   2. Join the fleet into the north: three guests left at home after the host's landfall each cross (fleet.jump 'north'), come aboard
//      and pay for the passage from their own stores.
//   3. Ravenhithe's stall, host-authoritative, each player trading for themselves: every guest's purchase reaches the host's record,
//      money and pantry stay each player's own; all four see the same stock and the same price although their saves are on four
//      different days (net.js sharedDay); the host's world block with the stall in it is one the room accepts. The drysuit is each
//      player's own (state.g.upgrades.drysuit), never in the host's stall record.
//   4. Ravenhithe's people stand in the same places for every player at the same hour (town.js whereAt).
//   5. each player's own cold meter (coldwater.js): four players in and out of the 4 degree water, with and without the drysuit,
//      each meter fills and empties on its own save only.
//   6. the icebergs and the town boats are where the host has them for every guest, on four save days, at four frame rates.
//   7. the whales: every player sees the host's day's bubble-net bout at its place, and the orca pod on the host's clock.
//   8. the gusts down the fjord and the northern lights: three guests following the host's weather and sky snapshots have its gusts,
//      snow and wind, and its aurora night, though their own days would give others.
//   9. room aboard the fjord boat (she takes four): four players have the four places, a fifth asking is refused with the carry-limit
//      words (crew.js roomText), and a room never holds a fifth (net.js maxPlayers).
// Prints ALL PASS.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); }, removeItem: (k) => { store.delete(k); }, key: (i) => [...store.keys()][i] ?? null, get length() { return store.size; } };

const THREE = await import('three');
const { createField } = await import('../../terrain.js');
const R = await import('../../region.js');
const { setNow } = await import('../../oneworld.js');
const { default: HOME } = await import('../../regions/home/region.js');
const { default: P } = await import('../../regions/north/region.js');
const LY = await import('../../regions/north/layout.js');
const T = await import('../../regions/north/trade.js');
const TOWN = await import('../../regions/north/town.js');
const { PEOPLE } = await import('../../regions/north/people.js');
const NB = await import('../../regions/north/boats.js');
const IC = await import('../../ice.js');
const EN = await import('../../encounters.js');
const E = await import('../../events.js');
const CW = await import('../../coldwater.js');
const NET = await import('../../net.js');
const { presenceProblem } = await import('../../net-transport.js');
const { SHIFT_STEP } = await import('../../origin.js');
const { createGameState, DAY_SECONDS } = await import('../../state.js');
const { PANTRY_BY } = await import('../../cooking.js');
const { createEconomy } = await import('../../economy.js');
const { createTradeUI } = await import('../../trade-ui.js');
const { createWeather } = await import('../../weather.js');
const { rig } = await import('../voyage/make-polars.mjs');
const VOY = await import('../../voyage.js');
const { TIERS } = await import('../../shipyard.js');
const { roomText, createCrew } = await import('../../crew.js');
const BOAT_RIG = await rig(0, 7, 100);   // (the real boat for the fleet's join and the room aboard, built before the DOM stub below)
// a small DOM for trade-ui.js and events.js (after the imports: audio.js wants a real window when one is defined)
const el = (d = 0) => ({ style: {}, className: '', innerHTML: '', textContent: '', firstChild: d < 2 ? el(d + 1) : null, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, setAttribute() {}, addEventListener() {}, appendChild() {}, append() {}, remove() {}, querySelector: () => null, querySelectorAll: () => [] });
globalThis.document = { createElement: () => el(), head: el(), body: el(), getElementById: () => null, querySelector: () => null, querySelectorAll: () => [] };
globalThis.window = globalThis; globalThis.addEventListener = () => {}; globalThis.removeEventListener = () => {};
globalThis.innerWidth = 1280; globalThis.innerHeight = 720;
globalThis.__tw = { weather: { state: { storm: 0 } } };

let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info !== '' ? '  ' + (typeof info === 'string' ? info : JSON.stringify(info)) : '')); if (!cond) fails++; };
const errors = []; const cerr = console.error; console.error = (...a) => { errors.push(a.map(String).join(' ')); cerr(...a); };
const t0 = performance.now();

const DAYS = [9, 2, 40, 300];   // the host's save, then each guest's
const HOUR = DAY_SECONDS / 24;
// a fake session as net.js gives it: a guest reads the host's clock (index.html publishes w.clock = { day, time })
const hostClock = { day: DAYS[0], time: Math.round(HOUR * 14.5) };
const guestNet = () => ({ mode: 'guest', hostPresence: () => ({ w: { clock: { ...hostClock } } }) });
const hostNet = (reqs) => ({ mode: 'host', onRequest: (fn) => reqs.push(fn), hostPresence: () => null });

// ---- 1. the fleet crossing --------------------------------------------------------------------------------------------------------
{
  const N = { id: 'north' }, H = { id: 'home' };
  const g3 = (f) => [1, 2, 3].every(f);
  ok('three guests do not leave home while the host is in it', g3(() => !VOY.fleetCross('leave', H, 'guest', 'home')));
  ok('they leave once the host is on the open sea, and arrive in the north only while the host is there', g3(() => VOY.fleetCross('leave', H, 'guest', 'sea') && !VOY.fleetCross('arrive', N, 'guest', 'sea') && VOY.fleetCross('arrive', N, 'guest', 'north')));
  ok('a guest does not arrive in the north while the host is at home or in the coral chain', !VOY.fleetCross('arrive', N, 'guest', 'home') && !VOY.fleetCross('arrive', N, 'guest', 'coral'));
  ok('the turn-back words name the north in a sentence', VOY.fleetBackText('north', P.name) === "Your host is still at the cold north. Voyages start from the host's boat.", VOY.fleetBackText('north', P.name));
  const ox = P.at.x / SHIFT_STEP, oz = P.at.z / SHIFT_STEP;
  ok('the north stands on whole origin steps the wire carries', Number.isInteger(ox) && Number.isInteger(oz) && NET.frameOf({ rg: 'north', ox, oz }).ox === ox && NET.frameOf({ rg: 'north', ox, oz }).oz === oz, [ox, oz]);
  const hostP = () => ({ rg: 'north', ox, oz, pl: { x: 120.25, z: -340.5 }, fl: { x: 99.5, z: 1.25 }, w: { boat: { x: 118.75, z: -338.5 }, enc: { x: 120, z: -340, e: [{ c: { x: 120, z: -340, px: 121, pz: -339 } }] } } });
  const frames = [[0, 0], [ox - 2, oz + 3], [ox, oz]];   // a guest at home, one on the open sea short of the north, one in the north
  let worst = 0;
  for (const [gx, gz] of frames) {
    const p = hostP(), [dx, dz] = NET.frameOffset(ox, oz, gx * SHIFT_STEP, gz * SHIFT_STEP);
    NET.moveWire(p, dx, dz);
    const back = (x, z, x0, z0) => Math.hypot(x + gx * SHIFT_STEP - (x0 + P.at.x), z + gz * SHIFT_STEP - (z0 + P.at.z));
    worst = Math.max(worst, back(p.pl.x, p.pl.z, 120.25, -340.5), back(p.fl.x, p.fl.z, 99.5, 1.25), back(p.w.boat.x, p.w.boat.z, 118.75, -338.5), back(p.w.enc.e[0].c.px, p.w.enc.e[0].c.pz, 121, -339));
  }
  ok('the host\'s places read the same for a guest at home, on the open sea and in the north (exact)', worst === 0, worst);
}

// ---- 2. Join the fleet into the north, three guests ---------------------------------------------------------------------------------
{
  const boat = BOAT_RIG.boat, ocean = BOAT_RIG.ocean;
  const world = { groundAt: () => -60 };
  const weather = { rogueActive: false, spouts: { nearest: null }, at() { return { sigma: 0 }; } };
  const encounters = { active: [], sea: [], seaActive: () => [] }, damage = { lastHit: null, view: () => ({ water: 0 }) };
  const results = [];
  for (let g = 1; g <= 3; g++) {
    const S = createGameState(); S.g.day = DAYS[g]; S.g.time = hostClock.time;
    S.g.voyage = { from: 'home', to: 'north', seed: 7 + g, day0: DAYS[g], stores: { water: 12, food: 12, full: { water: 12, food: 12 } }, legKm: 0 };
    const said = [], player = { mode: 'swim', say: (t) => said.push(t), prompt: '', position: { x: boat.position.x + 3 * g, y: 0, z: boat.position.z + 130000 } };
    player.onInteract = () => false; player.onNear = () => { player.prompt = ''; };
    const yard = { pilot: { on: false, twa: 0, compass: false, hdg: 0 }, shown: { tier: 2, up: {} } }; yard.record = yard.shown;
    const net = { mode: 'guest', list: [], peers: () => [], onRequest: () => {}, request: () => 1, hostPresence: () => ({ w: {} }), hostFrame: () => ({ rg: 'north', ox: P.at.x / SHIFT_STEP, oz: P.at.z / SHIFT_STEP }) };
    const jumps = [];
    const fleet = { jump: async (id) => { jumps.push(id); R.REGION.id = id; }, aboard: () => { player.mode = 'crew'; }, name: (id) => (id === 'north' ? P.name : id) };
    const Vg = VOY.createVoyage({ state: S, boat, ocean, player, yard, world, weather, net, damage, encounters, travel: { pace: 1, debug: { vane: { h0: 0 } } }, tierId: () => 'schooner', draught: () => 2, islands: () => [], w: {}, fleet });
    R.REGION.id = 'home';
    Vg.update(0.2, 1);
    const told = said.some((s) => s === 'Your host has made landfall at the cold north. Join the fleet from the pause menu.');
    const can = Vg.joinable(), w0 = S.g.voyage.stores.water, j = await Vg.join();
    results.push({ g, told, can, ok: j.ok, jumps: jumps.join(), mode: player.mode, paid: w0 - S.g.voyage.stores.water, text: j.text, said });
  }
  R.REGION.id = 'home';
  ok('each of three guests left at home hears the host made landfall at the cold north', results.every((r) => r.told && r.can === 'north'), results.map((r) => [r.can, r.said]));
  ok('each joins the fleet: crosses to the north and comes aboard', results.every((r) => r.ok && r.jumps === 'north' && r.mode === 'crew'), results.map((r) => [r.ok, r.jumps, r.mode]));
  ok('each pays for the passage from its own stores', results.every((r) => r.paid > 0.5 && r.paid < 4), results.map((r) => +r.paid.toFixed(3)));
  ok('the words name the north in a sentence', /^You join the fleet at the cold north, aboard your host's boat\. The passage took about [\d.]+ days?, and the stores paid for it\.$/.test(results[0].text), results[0].text);
}

// ---- 3. Ravenhithe's stall: the host's, each player trading for themselves ---------------------------------------------------------
{
  R.setRegion(P); setNow(-1245, -8900);
  const W = {}, reqs = [], sent = [];
  const hub = (mode) => ({ mode, publish: (k, v) => { if (mode === 'host') { if (v === null) delete W[k]; else W[k] = v; } }, hostW: (k) => (mode === 'guest' ? W[k] ?? null : null),
    send: (kind, args) => { sent.push({ k: kind, ...args }); } });   // (a request reaches the host later, as over the network)
  const STALL_AT = { x: 0, z: 0 };
  const game = (i) => {
    const state = createGameState(); state.save = () => true; state.g.money = 5000; state.g.day = DAYS[i]; state.g.time = hostClock.time;
    const pantry = {}, cooking = { addIngredient: (id, n = 1) => { if (!PANTRY_BY[id]) return false; pantry[id] = (pantry[id] || 0) + n; return true; } };
    const coop = hub(i ? 'guest' : 'host'), net = i ? guestNet() : hostNet(reqs);
    const economy = createEconomy({ state, coop: () => coop });
    const ui = createTradeUI({ state, economy, player: null, boat: { position: { x: STALL_AT.x + 30, z: STALL_AT.z } }, coop: () => coop, net });
    return { state, ui, pantry, cooking, i };
  };
  const G4 = [0, 1, 2, 3].map(game);
  const act = (g, a, d) => { globalThis.__tw.cooking = g.cooking; return g.ui.stallAct('north', a, d); };
  const tick = () => { for (const r of sent.splice(0)) for (const fn of reqs) fn('guest', r); for (const g of G4) g.ui.regionTick(1, 'north'); };
  tick();
  const now = (g) => g.state.g.day + g.state.g.time / DAY_SECONDS;
  const res = G4.map((g) => act(g, 'st-buy', { line: 'potato', n: String(g.i + 1) }));   // the host buys 1, the guests 2, 3 and 4
  tick();
  ok('every player buys potatoes at the fish quay stall', res.every((r) => !r.bad), res.map((r) => r.note));
  ok('each player\'s potatoes are in its own pantry', G4.every((g) => g.pantry.potato === g.i + 1), G4.map((g) => g.pantry.potato));
  ok('and each paid from its own money', G4.every((g) => g.state.g.money < 5000 && g.state.g.money > 4800), G4.map((g) => g.state.g.money));
  const hostLeft = T.stockLeft(G4[0].state.g.regionTrade.north, 'potato', now(G4[0]));
  ok('the host\'s record has all four trades (ten potatoes gone)', hostLeft === T.LINE.potato.stock - 10, hostLeft);
  const lefts = G4.map((g) => T.stockLeft(g.ui.stallRecord('north'), 'potato', now(G4[0])));
  ok('every player sees the stall\'s stock as the host has it', lefts.every((n) => n === hostLeft), lefts);
  const dayOf = (g) => (g.i ? NET.sharedDay(guestNet(), g.state.g.day, g.state.g.time, DAY_SECONDS) : g.state.g.day);
  const quote = (g, id) => { const day = dayOf(g); return T.stallQuote(g.ui.stallRecord('north'), id, 1, day, day + g.state.g.time / DAY_SECONDS).total; };
  const qs = G4.map((g) => quote(g, 'potato')), ps = G4.map((g) => quote(g, 'pearlshell'));
  const own = G4.map((g) => T.stallQuote(g.ui.stallRecord('north'), 'pearlshell', 1, g.state.g.day, g.state.g.day + g.state.g.time / DAY_SECONDS).total);
  ok('a pearl shell is priced alike for all four, though on their own saves\' days the swing would differ', ps.every((q) => q === ps[0]) && new Set(own).size > 1, { shared: ps, ownDays: own });
  ok('every player is asked the same price for the next potato, whatever its own save\'s day', qs.every((q) => q === qs[0]), qs);
  const m = G4.map((g) => g.state.g.money);
  const next = G4.map((g) => act(g, 'st-buy', { line: 'potato', n: '1' }));
  ok('and pays exactly that', next.every((r, k) => !r.bad && m[k] - G4[k].state.g.money === qs[0]), G4.map((g, k) => m[k] - g.state.g.money));
  tick();
  // the drysuit: each player buys its own, and the host's stall keeps no stock of it
  const m2 = G4.map((g) => g.state.g.money);
  const suits = G4.map((g) => act(g, 'st-buy', { line: 'drysuit', n: '1' }));
  tick();
  ok('every player buys a drysuit of its own (the stall has no stock of them to run out)', suits.every((r) => !r.bad) && G4.every((g) => CW.hasDrysuit(g.state.g)), suits.map((r) => r.note));
  ok('each paid for its own suit, the same fixed price', G4.every((g, k) => m2[k] - g.state.g.money === T.LINE.drysuit.base), G4.map((g, k) => m2[k] - g.state.g.money));
  ok('the drysuit is never in the host\'s stall record', !('drysuit' in G4[0].state.g.regionTrade.north.mk), Object.keys(G4[0].state.g.regionTrade.north.mk));
  ok('only the host keeps the stall in its save', !!G4[0].state.g.regionTrade && G4.slice(1).every((g) => !g.state.g.regionTrade || !g.state.g.regionTrade.north));
  ok('the host\'s world block with the stall in it is one the room accepts', typeof W.rstall_north === 'string' && presenceProblem({ w: W }) === '', [Object.keys(W), presenceProblem({ w: W })]);
  // (town goodwill: nothing on main keeps any yet; see the BACKLOG section of task 3.5)
}

// ---- 4. Ravenhithe's people ----------------------------------------------------------------------------------------------------------
{
  const plan = TOWN.ravenhithe();
  let worst = 0;
  for (let mn = 0; mn < 24 * 60; mn += 7) {
    const h = mn / 60;
    for (let i = 0; i < PEOPLE.length; i++) {
      const a = TOWN.whereAt(PEOPLE[i], h, plan, i, {});
      for (let k = 0; k < 3; k++) { const b = TOWN.whereAt(PEOPLE[i], h, TOWN.ravenhithe(), i, { x: 1e9, z: 1e9 }); worst = Math.max(worst, Math.hypot(a.x - b.x, a.z - b.z)); }
    }
  }
  ok(`every townsperson is in the same place for every player at the same hour (${PEOPLE.length} people, the whole day)`, !!plan && PEOPLE.length >= 12 && worst === 0, worst);
}

// ---- 5. each player's own cold meter -------------------------------------------------------------------------------------------------
{
  R.setRegion(P); setNow(-1245, -8900);
  const DOC = globalThis.document; delete globalThis.document;   // (coldwater.js draws its meter only on a real page)
  const four = DAYS.map((d, i) => {
    const state = createGameState(); state.g.day = d; state.g.time = hostClock.time;
    const player = { mode: 'aboard', position: { x: 0, z: 0 }, say() {} };
    return { i, state, player, cold: CW.createCold({ state, player }) };
  });
  four[1].state.g.upgrades = { ...(four[1].state.g.upgrades || {}), drysuit: 1 };
  four[0].player.mode = 'swim'; four[1].player.mode = 'swim'; four[3].player.mode = 'dive';   // the host and two guests in, one with the suit; the third guest aboard
  const run = (secs) => { for (let k = 0; k < secs * 10; k++) for (const X of four) X.cold.update(0.1); };
  run(60);
  const m = four.map((X) => X.cold.meter);
  ok(`the north's water is cold (${four[0].cold.temp} degrees)`, four[0].cold.temp === 4, four[0].cold.temp);
  ok('in a minute each meter fills on its own: without the suit about a third, with it far less, aboard not at all', m[0] > 0.25 && m[0] < 0.45 && m[3] === m[0] && m[1] > 0 && m[1] < m[0] / 5 && m[2] === 0, m.map((v) => +v.toFixed(4)));
  ok('each meter is in its own save only', four.every((X, k) => (k === 2 ? !X.state.g.cold || X.state.g.cold.meter === 0 : X.state.g.cold && X.state.g.cold.meter === m[k])));
  four[0].player.mode = 'aboard'; four[0].player.indoors = false;
  four[3].cold.warm(1);   // the fourth drinks Margit's hot drink
  run(5);
  const m2 = four.map((X) => X.cold.meter);
  ok('one warming (a hot drink) empties only its own meter; one climbing out leaves the others\' as they run', m2[3] < m[3] && m2[3] < 0.05 && m2[0] <= m[0] && m2[1] > m[1] && m2[2] === 0, m2.map((v) => +v.toFixed(4)));
  globalThis.document = DOC;
}

// ---- the north's ground, as world.setRegion builds it
const mods = { fjordland: await import('../../regions/north/islands/fjordland.js'), skerries: await import('../../regions/north/islands/skerries.js') };
const F = createField({ kinds: mods, islands: LY.ISLANDS, seabed: P.seabed, zones: LY.ZONES, mods: false });
const world = { groundAt: (x, z) => F.groundAt(x, z) };
const ocean = { heightAt: () => 0, setZoneTint() {} };
R.setRegion(P); setNow(-1245, -8900);

// ---- 6. the icebergs and the town boats ----------------------------------------------------------------------------------------------
{
  const T0 = Math.round(HOUR * 10.5);
  const runIce = (nets, fpsList, secs = 90) => fpsList.map((fps, i) => {
    const st = { g: { day: DAYS[i], time: T0 }, emit() {} };
    const ice = IC.installIce({ pkg: P, state: st, net: nets[i] }), boats = NB.installBoats({ pkg: P, state: st, net: nets[i] });
    const dt = 1 / fps;
    for (let k = 0, n = Math.round(secs * fps); k < n; k++) { st.g.time += dt; ice.update(dt); boats.update(dt); }
    const out = { bergs: ice.bergs, boats: boats.boats, calv: ice.calvings(st.g.time).map((c) => c.j).join() };
    ice.dispose(); boats.dispose();
    return out;
  });
  hostClock.time = T0 + 90;
  const cmp = (runs) => {
    const ref = runs[0]; let worstB = 0, worstT = 0, same = true;
    for (const r of runs.slice(1)) {
      if (r.bergs.length !== ref.bergs.length || r.calv !== ref.calv) same = false;
      for (const b of r.bergs) { const q = ref.bergs.find((x) => x.k === b.k); if (!q) { same = false; continue; } worstB = Math.max(worstB, Math.hypot(b.x - q.x, b.z - q.z)); }
      r.boats.forEach((b, i) => { worstT = Math.max(worstT, Math.hypot(b.x - ref.boats[i].x, b.z - ref.boats[i].z)); });
    }
    return { same, worstB, worstT, n: ref.bergs.length, moving: ref.boats.filter((b) => b.moving).length };
  };
  const nets = [null, guestNet(), guestNet(), guestNet()];
  const A = cmp(runIce(nets, [60, 20, 30, 144]));
  ok(`four players on days 9, 2, 40 and 300 at 60, 20, 30 and 144 frames a second see the same ${A.n} bergs and calvings (within 1 mm)`, A.same && A.n >= 5 && A.worstB < 0.001, { same: A.same, worst: +A.worstB.toFixed(5) });
  ok(`and Ravenhithe's four boats in the same places (within 1 mm, ${A.moving} under way)`, A.worstT < 0.001 && A.moving >= 2, +A.worstT.toFixed(5));
  const B = cmp(runIce([null, null, null, null], [60, 60, 60, 60]));
  ok('(on its own save\'s day a guest would see other bergs and boats: the host\'s day is what keeps them together)', !B.same || B.worstB > 50 || B.worstT > 50, { same: B.same, bergs: +B.worstB.toFixed(1), boats: +B.worstT.toFixed(1) });
  hostClock.time = Math.round(HOUR * 14.5);
}

// ---- 7. the whales ---------------------------------------------------------------------------------------------------------------------
{
  const L = P.life, Bn = L.bubbleNet, O = L.orcaPass;
  let b = null; for (let d = DAYS[0]; !b && d < DAYS[0] + 30; d++) for (let k = 0; k < 7 && !b; k++) { const q = EN.bubbleBout(Bn, d, k); if (q) b = { ...q, day: d }; }
  const clock = { day: b.day, time: HOUR * (b.start + 0.01) };
  const net = (i) => (i ? { mode: 'guest', hostPresence: () => ({ w: { clock: { ...clock } } }) } : null);
  const encRig = (i) => {
    const state = createGameState(); state.newGame(); state.g.day = i ? DAYS[i] : b.day; state.g.time = HOUR * (b.start - 0.02);
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 1.6, 0.1, 3000);
    const x = b.x + 40 + 15 * i, z = b.z;
    const player = { mode: 'helm', position: new THREE.Vector3(x, 0, z), prompt: '', say() {} };
    const boat = { position: new THREE.Vector3(x, 0, z), speed: 0, heading: 0 };
    camera.position.set(x, 3, z); camera.lookAt(x + 10, 0, z);
    const enc = EN.createEncounters({ scene, world, ocean, camera, player, boat, state });
    enc.seaSeed(4242 + i * 17);
    let t = 0;
    const step = (secs, dt = 0.5) => { for (let k = 0; k < secs / dt; k++) { globalThis.__tw.net = net(i); state.g.time += dt; t += dt; enc.update(dt, t); } globalThis.__tw.net = null; };
    return { enc, step };
  };
  const rigs = [0, 1, 2, 3].map(encRig);
  for (const X of rigs) X.step(10);
  const seen = rigs.map((X) => { const e = X.enc.get('bubblenet'); return e ? { seed: e.seed, x: e.debug.x, z: e.debug.z, RR: e.debug.RR } : null; });
  const apart = seen.map((s) => (s ? Math.hypot(s.x - b.x, s.z - b.z) : null));
  ok('four players on four save days see the host\'s day\'s bubble-net bout at its place (same seed, within 1 cm)', seen.every((s) => s && s.seed === seen[0].seed && s.RR === seen[0].RR) && apart.every((d) => d != null && d < 0.01), { seen, apart });
  for (const X of rigs) X.enc.dispose();
  let p = null; for (let d = DAYS[0]; !p && d < DAYS[0] + 40; d++) p = EN.orcaPassOn(O, d);
  const clk = p.start + 300, d = Math.floor(clk / DAY_SECONDS), tm = clk - d * DAY_SECONDS;
  const pods = DAYS.map((own, i) => { const day = i ? NET.sharedDay({ mode: 'guest', hostPresence: () => ({ w: { clock: { day: d, time: tm } } }) }, own, tm, DAY_SECONDS) : d; return EN.orcaPassAt(O, day * DAY_SECONDS + tm); });
  ok('and the orca pod in the same place in the fjord on the host\'s clock', pods.every((q) => q && q.x === pods[0].x && q.z === pods[0].z), pods.map((q) => q && [Math.round(q.x), Math.round(q.z)]));
}

// ---- 8. the gusts down the fjord and the northern lights -----------------------------------------------------------------------------
{
  const DAY = DAY_SECONDS, S = P.sites;
  const mk = (state, net = null) => {
    const sets = [];
    const oc = { weather: { windDir: 0.8, windSpeed: 7 }, setWeather(o) { sets.push(o); }, heightAt: () => 0 };
    const camera = new THREE.PerspectiveCamera(); camera.position.set(0, 3, 0);
    return { w: createWeather({ scene: new THREE.Scene(), camera, ocean: oc, sky: { setWeather() {} }, state, net }), sets };
  };
  const probe = mk(null).w;
  let T0 = null; for (let d = 3; d < 40 && T0 === null; d++) for (let h = 22; h < 28; h += 0.05) { const Tt = ((d - 1) * 24 + h) * HOUR; if (probe.at(S.basin.x, S.basin.z, Tt).gust > 0.5) { T0 = Tt - 30; break; } }
  const hs = { g: { day: Math.floor(T0 / DAY) + 1, time: T0 % DAY } }, H = mk(hs);
  const Gs = DAYS.slice(1).map((d) => mk({ g: { day: d, time: T0 % DAY } }, { mode: 'guest' }));
  let worst = 0, gusty = 0;
  for (let i = 0; i < 1200; i++) {
    hs.g.time += 0.25; if (hs.g.time >= DAY) { hs.g.time -= DAY; hs.g.day++; }
    H.w.update(0.25, i * 0.25, S.basin); const snap = JSON.parse(JSON.stringify(H.w.snapshot()));
    for (const G of Gs) { G.w.apply(snap); G.w.update(0.25, i * 0.25, S.basin); }
    if (i > 40) {
      if (H.w.state.gust > 0.3) gusty++;
      for (const G of Gs) { for (const k of ['gust', 'snow', 'smoke', 'rain']) worst = Math.max(worst, Math.abs(H.w.state[k] - G.w.state[k])); worst = Math.max(worst, Math.abs(H.sets[H.sets.length - 1].windSpeed - G.sets[G.sets.length - 1].windSpeed) / 10); }
    }
  }
  ok('three guests following the host\'s weather have its gusts down the fjord, its snow, smoke and wind (within 0.02)', worst < 0.02 && gusty > 100, { worst: +worst.toFixed(4), gusty });
  // the northern lights (events.js: a guest follows the host's day through its sky snapshot)
  const odds = P.look.sky.aurora;
  let lit = null; for (let d = DAYS[0] + 1; d < 80 && lit === null; d++) { const N = E.regionSkyNight(d, odds); if (N && N.aurora) lit = d; }
  const night = (day, snap) => {
    const state = createGameState(); state.g.day = day; state.g.time = HOUR * 23.5;
    const ev = E.createEvents({ scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), state });
    if (snap) ev.apply(JSON.parse(JSON.stringify(snap)));
    ev.update(0.1, { x: P.sites.basin.x, z: P.sites.basin.z });
    return { ev, out: ev.active().filter((e) => e.sky && e.kind === 'aurora').map((e) => e.id).join() };
  };
  const follow = (hostDay) => { const host = night(hostDay); return { host: host.out, guests: DAYS.slice(1).map((d) => night(d, host.ev.snapshot()).out) }; };
  const A = follow(lit), B = follow(DAYS[0]), own = DAYS.slice(1).map((d) => night(d).out);
  ok(`on a night of northern lights on the host's day (${lit}) every guest following its sky sees them, the same night`, lit !== null && A.host === `aurora-${lit}` && A.guests.every((g) => g === A.host), A);
  ok(`on the host's dark night (day ${DAYS[0]}) no guest sees lights, though on their own days (${DAYS.slice(1).join(', ')}) they would`, B.host === '' && B.guests.every((g) => g === '') && own.some((g) => g !== ''), { B, own });
}

// ---- 9. room aboard the fjord boat: she takes four ------------------------------------------------------------------------------------
{
  const fb = TIERS.find((t) => t.id === 'fjordboat');
  const NO_ROOM = 'The fjord boat takes four, and every place is taken. There is no room aboard for you.';
  ok('the fjord boat takes four', fb && fb.carries === 4 && fb.regionYard === 'north', fb && [fb.carries, fb.regionYard]);
  ok('the words a fifth hears are the carry-limit words, naming her and the four', roomText({ n: fb.carries, name: fb.name }) === NO_ROOM, roomText({ n: fb.carries, name: fb.name }));
  const boat = BOAT_RIG.boat, c0 = boat.carries;
  boat.carries = { n: fb.carries, name: fb.name };
  const player = { mode: 'helm', position: new THREE.Vector3(), seat: { x: 0, z: 0 }, say() {}, setMode() {} };
  const crew = createCrew({ boat, player });
  const D = crew.debug;
  const got = [D.claim('host', 'helm'), D.claim('g1', 'deck'), D.claim('g2', 'deck'), D.claim('g3', 'deck')];
  ok('the host and three guests have her four places', got.every(Boolean) && D.aboardCount() === 4, got);
  ok('a fifth asking for a place is refused, and none of the four loses theirs', D.claim('g5', 'deck') === null && D.claim('g5', 'helm') === null && D.noRoomFor('g5') && D.aboardCount() === 4 && !D.noRoomFor('g3'));
  boat.carries = c0;
  let room = null; globalThis.location = globalThis.location || { search: '', href: 'http://127.0.0.1/' }; try { const n = await NET.createNet({}); room = n.maxPlayers; if (n.leave) n.leave(); } catch (e) { room = e.message; }
  ok('a game holds four players at most, so a fifth is never in the room (net.js maxPlayers; the host refuses one: "This game is full (4 players).")', room === 4, room);
}

R.setRegion(HOME); setNow(0, 0);
console.error = cerr;
ok('no console errors', errors.length === 0, errors.slice(0, 4).join(' | '));
console.log(`${((performance.now() - t0) / 1000).toFixed(1)} s`);
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
