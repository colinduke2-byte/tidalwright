// Four players in the far coral chain (Phase 12 task 3.3), node only, no browser, about a minute:
//   node --import ./tests/zone/on-index.mjs tests/region/coral-coop-node.mjs
// The host and three guests, each with a save of its own (its own game day), with fake co-op hubs and sessions:
//   1. the fleet crossing: the fleet rule (voyage.js fleetCross) lets three guests leave home only after the host, and arrive only in
//      the chain while the host is there; a host's places written at the chain's origin read the same for a guest at home, on the
//      open sea or in the chain (net.js WIRE_METRES, exact); the chain's origin is within what the wire carries.
//   2. Join the fleet into the chain: three guests left at home after the host's landfall each cross (fleet.jump 'coral'), come
//      aboard and pay for the passage from their own stores; the words name the chain in a sentence ('the far coral chain').
//   3. the stall, host-authoritative, each player trading for themselves: the host's world block with the stall in it is one the room
//      accepts (the key is an identifier: it was 'rstall.coral', which the room refuses, so the host's whole presence would have been
//      refused); every guest's purchase reaches the host's record, money and pantry stay each player's own; all four see the same
//      stock and the same price for the next coconut although their saves are on days 9, 2, 40 and 300 (net.js sharedDay).
//   4. the villagers stand in the same places: village.js whereAt is the same for every player at the same hour.
//   5. the grey reef sharks of the Blue Edge: four players on days 9, 2, 40 and 300 in lockstep see each patrolling shark in the same
//      place (sharks.js runs the patrols on the host's day for a guest); without that the guest's own day put them elsewhere.
//   6. the mantas of Manta Rock: every player's station starts the same (the site's seed), and at four frame rates the three mantas keep
//      to Manta Rock for every player (their paths are each player's own, as the home reef's life is).
//   7. the whale shark at the Gate: three guests near the host see the host's whale shark in the same place, one joining late.
//   8. the wreck finds are each player's own: the steamer on the wall (a stand-in pick point while task 2.6 is not on main) gives
//      the host's find to the host and is still there for a guest, who takes it for itself; neither takes it twice.
//   9. room aboard (crew.js roomText): the words a third hand hears on the reef outrigger, the only boat with a limit (she takes two).
// Prints ALL PASS.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); }, removeItem: (k) => { store.delete(k); }, key: (i) => [...store.keys()][i] ?? null, get length() { return store.size; } };

const THREE = await import('three');
const { createField } = await import('../../terrain.js');
const R = await import('../../region.js');
const { default: HOME } = await import('../../regions/home/region.js');
const { default: P } = await import('../../regions/coral/region.js');
const LY = await import('../../regions/coral/layout.js');
const T = await import('../../regions/coral/trade.js');
const V = await import('../../regions/coral/village.js');
await import('../../regions/coral/islands/ringatoll.js');   // (hands village.js Ringwater's shape)
const { PEOPLE } = await import('../../regions/coral/people.js');
const RL = await import('../../reef-life.js');
const EN = await import('../../encounters.js');
const SH = await import('../../sharks.js');
const NET = await import('../../net.js');
const { presenceProblem } = await import('../../net-transport.js');
const { SHIFT_STEP } = await import('../../origin.js');
const { createGameState, DAY_SECONDS } = await import('../../state.js');
const { PANTRY_BY } = await import('../../cooking.js');
const { createEconomy } = await import('../../economy.js');
const { createTradeUI } = await import('../../trade-ui.js');
const { rig } = await import('../voyage/make-polars.mjs');
const VOY = await import('../../voyage.js');
const { TIERS } = await import('../../shipyard.js');
const { roomText } = await import('../../crew.js');
const Z = await import('../../zones.js');
const WK = await import('../../wrecks.js');
const { SHARED } = await import('../../shared.js');
const BOAT_RIG = await rig(0, 7, 100);   // (the real boat for the fleet's join, built before the DOM stub below)
// a small DOM for trade-ui.js and wrecks.js (after the imports: audio.js wants a real window when one is defined)
const el = (d = 0) => ({ style: {}, className: '', innerHTML: '', firstChild: d < 2 ? el(d + 1) : null, classList: { add() {}, remove() {}, toggle() {} }, setAttribute() {}, addEventListener() {}, appendChild() {}, append() {}, remove() {}, querySelector: () => null });
globalThis.document = { createElement: () => el(), head: el(), body: el(), getElementById: () => null, querySelector: () => null, querySelectorAll: () => [] };
globalThis.window = globalThis; globalThis.addEventListener = () => {}; globalThis.removeEventListener = () => {};
globalThis.innerWidth = 1280; globalThis.innerHeight = 720;
globalThis.__tw = { weather: { state: { storm: 0 } } };

let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info !== '' ? '  ' + (typeof info === 'string' ? info : JSON.stringify(info)) : '')); if (!cond) fails++; };
const errors = []; const cerr = console.error; console.error = (...a) => { errors.push(a.map(String).join(' ')); cerr(...a); };

const DAYS = [9, 2, 40, 300];   // the host's save, then each guest's
const HOUR = 14.5;
// a fake session as net.js gives it: a guest reads the host's clock (index.html publishes w.clock = { day, time })
const hostClock = { day: DAYS[0], time: Math.round(DAY_SECONDS * HOUR / 24) };
const guestNet = () => ({ mode: 'guest', hostPresence: () => ({ w: { clock: { ...hostClock } } }) });
const hostNet = (reqs) => ({ mode: 'host', onRequest: (fn) => reqs.push(fn), hostPresence: () => null });

// ---- 1. the fleet crossing --------------------------------------------------------------------------------------------------------
{
  const C = { id: 'coral' }, H = { id: 'home' };
  const g3 = (f) => [1, 2, 3].every(f);
  ok('three guests do not leave home while the host is in it', g3(() => !VOY.fleetCross('leave', H, 'guest', 'home')));
  ok('they leave once the host is on the open sea, and arrive in the chain only while the host is there', g3(() => VOY.fleetCross('leave', H, 'guest', 'sea') && !VOY.fleetCross('arrive', C, 'guest', 'sea') && VOY.fleetCross('arrive', C, 'guest', 'coral')));
  ok('a guest does not arrive in the chain while the host is at home', !VOY.fleetCross('arrive', C, 'guest', 'home'));
  ok('the turn-back words name the chain in a sentence', VOY.fleetBackText('coral', P.name) === "Your host is still at the far coral chain. Voyages start from the host's boat.", VOY.fleetBackText('coral', P.name));
  const ox = P.at.x / SHIFT_STEP, oz = P.at.z / SHIFT_STEP;
  ok('the chain stands on whole origin steps the wire carries', Number.isInteger(ox) && Number.isInteger(oz) && NET.frameOf({ rg: 'coral', ox, oz }).ox === ox && NET.frameOf({ rg: 'coral', ox, oz }).oz === oz, [ox, oz]);
  // the host at the chain's origin: its boat at the stall's jetty, its avatar, an encounter, a flare (local metres there)
  const hostP = () => ({ rg: 'coral', ox, oz, pl: { x: 120.25, z: -340.5 }, fl: { x: 99.5, z: 1.25 }, w: { boat: { x: 118.75, z: -338.5 }, enc: { x: 120, z: -340, e: [{ c: { x: 120, z: -340, px: 121, pz: -339 } }] } } });
  const frames = [[0, 0], [ox + 3, oz - 2], [ox, oz]];   // a guest at home, one on the open sea near the chain, one in the chain
  let worst = 0;
  for (const [gx, gz] of frames) {
    const p = hostP(), [dx, dz] = NET.frameOffset(ox, oz, gx * SHIFT_STEP, gz * SHIFT_STEP);
    NET.moveWire(p, dx, dz);
    const back = (x, z, x0, z0) => Math.hypot(x + gx * SHIFT_STEP - (x0 + P.at.x), z + gz * SHIFT_STEP - (z0 + P.at.z));
    worst = Math.max(worst, back(p.pl.x, p.pl.z, 120.25, -340.5), back(p.fl.x, p.fl.z, 99.5, 1.25), back(p.w.boat.x, p.w.boat.z, 118.75, -338.5), back(p.w.enc.e[0].c.px, p.w.enc.e[0].c.pz, 121, -339));
  }
  ok('the host\'s places read the same for a guest at home, on the open sea and in the chain (exact)', worst === 0, worst);
}

// ---- 2. Join the fleet into the chain, three guests ---------------------------------------------------------------------------------
{
  const boat = BOAT_RIG.boat, ocean = BOAT_RIG.ocean;
  const world = { groundAt: () => -60 };
  const weather = { rogueActive: false, spouts: { nearest: null }, at() { return { sigma: 0 }; } };
  const encounters = { active: [], sea: [], seaActive: () => [] }, damage = { lastHit: null, view: () => ({ water: 0 }) };
  const results = [];
  for (let g = 1; g <= 3; g++) {
    const S = createGameState(); S.g.day = DAYS[g]; S.g.time = hostClock.time;
    S.g.voyage = { from: 'home', to: 'coral', seed: 7 + g, day0: DAYS[g], stores: { water: 12, food: 12, full: { water: 12, food: 12 } }, legKm: 0 };
    const said = [], player = { mode: 'swim', say: (t) => said.push(t), prompt: '', position: { x: boat.position.x - 119000 + g * 3, y: 0, z: boat.position.z } };
    player.onInteract = () => false; player.onNear = () => { player.prompt = ''; };
    const yard = { pilot: { on: false, twa: 0, compass: false, hdg: 0 }, shown: { tier: 2, up: {} } }; yard.record = yard.shown;
    const net = { mode: 'guest', list: [], peers: () => [], onRequest: () => {}, request: () => 1, hostPresence: () => ({ w: {} }), hostFrame: () => ({ rg: 'coral', ox: P.at.x / SHIFT_STEP, oz: P.at.z / SHIFT_STEP }) };
    const jumps = [];
    const fleet = { jump: async (id) => { jumps.push(id); R.REGION.id = id; }, aboard: () => { player.mode = 'crew'; }, name: (id) => (id === 'coral' ? P.name : id) };
    const Vg = VOY.createVoyage({ state: S, boat, ocean, player, yard, world, weather, net, damage, encounters, travel: { pace: 1, debug: { vane: { h0: 0 } } }, tierId: () => 'schooner', draught: () => 2, islands: () => [], w: {}, fleet });
    R.REGION.id = 'home';
    Vg.update(0.2, 1);
    const told = said.some((s) => s === 'Your host has made landfall at the far coral chain. Join the fleet from the pause menu.');
    const can = Vg.joinable(), w0 = S.g.voyage.stores.water, j = await Vg.join();
    results.push({ g, told, can, ok: j.ok, jumps: jumps.join(), mode: player.mode, paid: w0 - S.g.voyage.stores.water, text: j.text });
  }
  R.REGION.id = 'home';
  ok('each of three guests left at home hears the host made landfall at the far coral chain', results.every((r) => r.told && r.can === 'coral'), results.map((r) => r.can));
  ok('each joins the fleet: crosses to the chain and comes aboard', results.every((r) => r.ok && r.jumps === 'coral' && r.mode === 'crew'), results.map((r) => [r.ok, r.jumps, r.mode]));
  ok('each pays for the passage from its own stores', results.every((r) => r.paid > 0.5 && r.paid < 2), results.map((r) => +r.paid.toFixed(3)));
  ok('the words name the chain in a sentence', /^You join the fleet at the far coral chain, aboard your host's boat\. The passage took about [\d.]+ days?, and the stores paid for it\.$/.test(results[0].text), results[0].text);
}

// ---- 3. the stall: the host's, each player trading for themselves -----------------------------------------------------------------
{
  R.setRegion(P);
  const W = {}, reqs = [], sent = [];
  const hub = (mode) => ({ mode, publish: (k, v) => { if (mode === 'host') { if (v === null) delete W[k]; else W[k] = v; } }, hostW: (k) => (mode === 'guest' ? W[k] ?? null : null),
    send: (kind, args) => { sent.push({ k: kind, ...args }); } });   // (a request reaches the host later, as over the network)
  const STALL_AT = { x: 0, z: 0 };
  const game = (i) => {
    const state = createGameState(); state.save = () => true; state.g.money = 1000; state.g.day = DAYS[i]; state.g.time = hostClock.time;
    const pantry = {}, cooking = { addIngredient: (id, n = 1) => { if (!PANTRY_BY[id]) return false; pantry[id] = (pantry[id] || 0) + n; return true; } };
    const coop = hub(i ? 'guest' : 'host'), net = i ? guestNet() : hostNet(reqs);
    const economy = createEconomy({ state, coop: () => coop });
    const ui = createTradeUI({ state, economy, player: null, boat: { position: { x: STALL_AT.x + 30, z: STALL_AT.z } }, coop: () => coop, net });
    return { state, ui, pantry, cooking, i };
  };
  const G4 = [0, 1, 2, 3].map(game);
  const act = (g, a, d) => { globalThis.__tw.cooking = g.cooking; return g.ui.stallAct('coral', a, d); };
  const tick = () => { for (const r of sent.splice(0)) for (const fn of reqs) fn('guest', r); for (const g of G4) g.ui.regionTick(1, 'coral'); };
  tick();
  const now = (g) => g.state.g.day + g.state.g.time / DAY_SECONDS;
  const res = G4.map((g) => act(g, 'st-buy', { line: 'coconut', n: String(g.i + 1) }));   // the host buys 1, the guests 2, 3 and 4
  tick();
  ok('every player buys coconuts at the stall', res.every((r) => !r.bad), res.map((r) => r.note));
  ok('each player\'s coconuts are in its own pantry', G4.every((g) => g.pantry.coconut === g.i + 1), G4.map((g) => g.pantry.coconut));
  ok('and each paid from its own money', G4.every((g) => g.state.g.money < 1000 && g.state.g.money > 900), G4.map((g) => g.state.g.money));
  const hostLeft = T.stockLeft(G4[0].state.g.regionTrade.coral, 'coconut', now(G4[0]));
  ok('the host\'s record has all four trades (ten coconuts gone)', hostLeft === T.LINE.coconut.stock - 10, hostLeft);
  const lefts = G4.map((g) => T.stockLeft(g.ui.stallRecord('coral'), 'coconut', now(G4[0])));   // (the host's now: a guest counts the stall on the host's day)
  ok('every player sees the stall\'s stock as the host has it', lefts.every((n) => n === hostLeft), lefts);
  const quote = (g) => { const day = g.i ? NET.sharedDay(guestNet(), g.state.g.day, g.state.g.time, DAY_SECONDS) : g.state.g.day; return T.stallQuote(g.ui.stallRecord('coral'), 'coconut', 1, day, day + g.state.g.time / DAY_SECONDS).total; };
  const qs = G4.map(quote);
  const shell = (g) => { const day = g.i ? NET.sharedDay(guestNet(), g.state.g.day, g.state.g.time, DAY_SECONDS) : g.state.g.day; return T.stallQuote(g.ui.stallRecord('coral'), 'pearlshell', 1, day, day + g.state.g.time / DAY_SECONDS).total; };
  const ps = G4.map(shell), own = G4.map((g) => T.stallQuote(g.ui.stallRecord('coral'), 'pearlshell', 1, g.state.g.day, g.state.g.day + g.state.g.time / DAY_SECONDS).total);
  ok('a pearl shell is priced alike for all four, though on their own saves\' days the swing would differ', ps.every((q) => q === ps[0]) && new Set(own).size > 1, { shared: ps, ownDays: own });
  ok('every player is asked the same price for the next coconut, whatever its own save\'s day', qs.every((q) => q === qs[0]), qs);
  const m = G4.map((g) => g.state.g.money);
  const next = G4.map((g) => act(g, 'st-buy', { line: 'coconut', n: '1' }));
  ok('and pays exactly that', next.every((r, k) => !r.bad && m[k] - G4[k].state.g.money === qs[0]), G4.map((g, k) => m[k] - g.state.g.money));
  ok('only the host keeps the stall in its save', !!G4[0].state.g.regionTrade && G4.slice(1).every((g) => !g.state.g.regionTrade));
  ok('the host\'s world block with the stall in it is one the room accepts', Object.keys(W).length > 0 && presenceProblem({ w: W }) === '', [Object.keys(W), presenceProblem({ w: W })]);
  ok('(the old dotted key is one the room refuses)', /keys must be identifiers/.test(presenceProblem({ w: { 'rstall.coral': 'x' } })));
  ok('a guest\'s day, counted for the stall, is the host\'s, across midnight too', NET.sharedDay(guestNet(), 300, 600, DAY_SECONDS) === 9 &&
    NET.sharedDay({ mode: 'guest', hostPresence: () => ({ w: { clock: { day: 9, time: DAY_SECONDS - 2 } } }) }, 300, 1, DAY_SECONDS) === 10 &&
    NET.sharedDay({ mode: 'guest', hostPresence: () => ({ w: { clock: { day: 9, time: 1 } } }) }, 300, DAY_SECONDS - 1, DAY_SECONDS) === 8 &&
    NET.sharedDay({ mode: 'host' }, 300, 600, DAY_SECONDS) === 300 && NET.sharedDay(null, 300, 600, DAY_SECONDS) === 300 && NET.sharedDay({ mode: 'guest', hostPresence: () => ({ w: {} }) }, 300, 600, DAY_SECONDS) === 300);
}

// ---- 4. the villagers --------------------------------------------------------------------------------------------------------------
{
  const plan = V.brightwater();
  let worst = 0;
  for (let m = 0; m < 24 * 60; m += 7) {
    const h = m / 60;
    for (let i = 0; i < PEOPLE.length; i++) {
      const a = V.whereAt(PEOPLE[i], h, plan, i, {});
      for (let k = 0; k < 3; k++) { const b = V.whereAt(PEOPLE[i], h, plan, i, { x: 1e9, z: 1e9 }); worst = Math.max(worst, Math.hypot(a.x - b.x, a.z - b.z)); }
    }
  }
  ok(`every villager is in the same place for every player at the same hour (${PEOPLE.length} people, the whole day)`, !!plan && worst === 0, worst);
}

// ---- the coral ground, as world.setRegion builds it
const mods = { ringatoll: await import('../../regions/coral/islands/ringatoll.js'), highisle: await import('../../regions/coral/islands/highisle.js') };
const F = createField({ kinds: mods, islands: LY.ISLANDS, seabed: P.seabed, zones: LY.ZONES, mods: false });
const world = { groundAt: (x, z) => F.groundAt(x, z) };
const ocean = { heightAt: () => 0, setZoneTint() {} };
R.setRegion(P);

const DOC = globalThis.document; delete globalThis.document;   // (sharks.js and reef-life.js draw their own textures only with a real page)
// ---- 5. the grey reef sharks of the Blue Edge ---------------------------------------------------------------------------------------
{
  const z0 = 800, x0 = LY.crestX(z0) + 240;
  const rigOf = (i) => {
    const state = createGameState(); state.newGame(); state.g.day = DAYS[i]; state.g.time = hostClock.time;
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 1.6, 0.1, 2000);
    const player = { position: new THREE.Vector3(x0 + i * 4, 0, z0), velocity: new THREE.Vector3(), mode: 'helm', animState: null, facing: 0, say() {} };
    camera.position.set(x0, 2, z0); camera.lookAt(x0 + 10, 0, z0);
    const sharks = SH.createSharks({ scene, world, camera, player, state, seed: 5 + i * 31 });
    const net = i ? guestNet() : null;
    return { i, state, sharks, net };
  };
  const run = (rigs) => {
    let pairs = 0, worst = 0, seen = 0;
    for (let k = 0; k < 1800; k++) {
      hostClock.time += 0.1;
      for (const X of rigs) { globalThis.__tw.net = X.net; X.state.g.time = hostClock.time; X.sharks.update(0.1, hostClock.time); }
      globalThis.__tw.net = null;
      for (const s of rigs[0].sharks.list) {
        if (!s.patrol || s.state !== 'patrol' || s.st < 20) continue;
        seen++;
        for (const X of rigs.slice(1)) {
          const b = X.sharks.list.find((q) => q.patrol === s.patrol && q.pslot === s.pslot && q.state === 'patrol' && q.st > 20);
          if (b) { pairs++; worst = Math.max(worst, Math.hypot(s.x - b.x, s.z - b.z)); }
        }
      }
    }
    return { pairs, worst, seen };
  };
  // start where a patrol slot is about to pass the players (on the host's day), so a few minutes see it come and go
  let t0 = hostClock.time; while (SH.patrolsNear(x0, z0, DAYS[0] * DAY_SECONDS + t0 + 60, 90).length === 0 && t0 < DAY_SECONDS) t0 += 5;
  hostClock.time = t0;
  const A = run([0, 1, 2, 3].map(rigOf));
  ok('four players on days 9, 2, 40 and 300 see each patrolling grey reef shark in the same place (within 3 m)', A.pairs > 200 && A.worst < 3, { pairs: A.pairs, worst: +A.worst.toFixed(2) });
  // without the host's day: the same guests run as if solo, each on its own save's day
  hostClock.time = t0;
  const solo = [0, 1, 2, 3].map(rigOf); for (const X of solo) X.net = null;
  const B = run(solo);
  ok('(on its own save\'s day a guest would see them elsewhere: the fix is what keeps them together)', B.pairs === 0 || B.worst > 20, { pairs: B.pairs, worst: +B.worst.toFixed(1) });
  hostClock.time = Math.round(DAY_SECONDS * HOUR / 24);
}

// ---- 5b. the village boats (Phase 13 3.5): a guest on another save day sees them where the host does --------------------------------------
{
  const CB = await import('../../regions/coral/boats.js');
  const runs = DAYS.map((own, i) => { const st = { g: { day: own, time: hostClock.time } }; const b = CB.installBoats({ state: st, net: i ? guestNet() : null }); b.update(0.1); const r = b.boats.map((v) => ({ x: v.x, z: v.z, yaw: v.yaw })); b.dispose(); return r; });
  let worst = 0; for (const r of runs.slice(1)) r.forEach((b, k) => { worst = Math.max(worst, Math.hypot(b.x - runs[0][k].x, b.z - runs[0][k].z)); });
  ok('the coral village boats are in the host\'s places for guests on days 2, 40 and 300', worst < 1e-6, { worst });
}
// ---- 6. the mantas of Manta Rock -----------------------------------------------------------------------------------------------------
{
  const zone = P.atlas.zones.find((Zn) => Zn.id === 'coral-ringwater-reef');
  const siteRig = () => {
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 1.6, 0.1, 3000);
    const sites = RL.createReefSites({ scene, world, ocean, camera });
    const h = sites.buildReefFor(zone);
    const site = h.sites.find((x) => x.P.id === 'manta-rock').P;
    camera.position.set(site.x, 6, site.z + 0.01); camera.lookAt(site.x, -20, site.z); camera.updateMatrixWorld();
    scene.add(h.object);
    let t = 0; const focus = { x: site.x, z: site.z };
    const run = (secs, dt) => { for (let i = 0, n = Math.round(secs / dt); i < n; i++) { t += dt; h.update(dt, t, focus); } };
    run(2, 0.1);
    const life = sites.regionSites().find((x) => x.id === 'manta-rock')?.life;
    return { run, M: life && life.systems.mantas };
  };
  const rigs = [0, 1, 2, 3].map(siteRig);
  // (the site builds within a frame-time budget, so each page starts them moving at its own frame: compare what the seed decides)
  const start = rigs.map((X) => X.M ? [X.M.station.x, X.M.station.z, ...X.M.state.map((m) => [m.R0, +m.s.toFixed(6), m.dir])] : null);
  ok('every player\'s Manta Rock has the same three mantas on the same bommie (the site\'s seed: size, circle, way round)', start.every((s) => s && s.length === 5 && JSON.stringify(s) === JSON.stringify(start[0])), start[0]);
  const rates = [1 / 60, 1 / 30, 1 / 20, 0.1];
  let far = 0, maxD = 0;
  for (let k = 0; k < 4; k++) {
    const X = rigs[k], S = X.M.station;
    for (let s = 0; s < 300; s++) { X.run(1, rates[k]); for (const m of X.M.state) { const d = Math.hypot(m.x - S.x, m.z - S.z); maxD = Math.max(maxD, d); if (d > 30) far++; } }
  }
  ok('at four frame rates, every player\'s mantas keep circling Manta Rock (five minutes, within 30 m)', far === 0, { maxD: +maxD.toFixed(1) });
}

// ---- 7. the whale shark at the Gate --------------------------------------------------------------------------------------------------
{
  const S = P.sites;
  const encRig = (i, dx) => {
    const state = createGameState(); state.newGame(); state.g.day = DAYS[i]; state.g.time = DAY_SECONDS * HOUR / 24;
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 1.6, 0.1, 3000);
    const x = S.gate.x + dx, z = S.gate.z;
    const player = { mode: 'dive', position: new THREE.Vector3(x, -6, z), prompt: '', say() {} };
    camera.position.set(x, -6, z); camera.lookAt(x + 10, -6, z);
    const enc = EN.createEncounters({ scene, world, ocean, camera, player, boat: { position: new THREE.Vector3(x + 20, 0, z), speed: 0, heading: 0 }, state });
    enc.seaSeed(11 + i * 88);
    let t = 0;
    const step = (secs, dt = 0.5) => { for (let k = 0; k < secs / dt; k++) { t += dt; enc.update(dt, t); } };
    return { enc, scene, step };
  };
  const H = encRig(0, 0), Gs = [encRig(1, 25), encRig(2, -30), encRig(3, 60)];
  let n = 0; while (!H.enc.active.includes('whaleshark') && n++ < 300) H.step(4);
  ok('the host meets a whale shark at the Gate in the afternoon', H.enc.active.includes('whaleshark'), n);
  for (let k = 0; k < 40; k++) { H.step(0.5, 0.5); const w = H.enc.share(); for (let g = 0; g < 3; g++) { if (g === 2 && k < 20) continue; Gs[g].enc.follow(w); Gs[g].step(0.5, 0.5); } }   // the third guest joins 10 s late
  const mesh = (sc) => { let m = null; sc.traverse((o) => { if (!m && o.isInstancedMesh && o.name.startsWith('encounter') && o.count === 1) m = o; }); return m; };
  const at = (sc) => { const m = mesh(sc); return m && new THREE.Vector3().setFromMatrixPosition(new THREE.Matrix4().fromArray(m.instanceMatrix.array, 0)); };
  const ph = at(H.scene), apart = Gs.map((G) => { const p = at(G.scene); return ph && p ? +ph.distanceTo(p).toFixed(2) : null; });
  ok('three guests near the host see the host\'s whale shark in the same place (one joined late)', Gs.every((G) => G.enc.active.includes('whaleshark')) && apart.every((d) => d != null && d < 1.5), apart);
  ok('the same animal: the host\'s seed', Gs.every((G) => G.enc.get('whaleshark').seed === H.enc.get('whaleshark').seed));
  H.enc.dispose(); for (const G of Gs) G.enc.dispose();
}

globalThis.document = DOC;
// ---- 8. the wreck finds are each player's own ----------------------------------------------------------------------------------------
{
  // a stand-in pick point on the steamer (task 2.6's stoker's tin, in the stern half's shaft tunnel) while 2.6 is not on main
  const W0 = P.atlas.wrecks.find((w) => w.id === 'coral-steamer');
  const had = W0.pick && W0.pick.some((q) => q.kind === 'money');
  if (!had) (W0.pick = W0.pick || []).push({ id: 'standin-tin', kind: 'money', amount: 40, part: 'stern', x: -0.3, y: 1.95, z: -16.5, label: 'open the stoker\'s tin' });
  const pickId = `coral-steamer/${W0.pick.find((q) => q.kind === 'money').id}`; // the money find (the stoker's tin), whichever place it sits in the list
  const pageOf = (day) => {
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 5000);
    const state = { g: { day }, bag: [], money: 0, saves: 0, addLoot(item) { this.bag.push(item); return 'bag'; }, bagFull() { return false; }, addMoney(n) { this.money += n; }, save() { this.saves++; }, emit() {}, on() {} };
    const player = { position: new THREE.Vector3(), velocity: new THREE.Vector3(), mode: 'helm', prompt: '', say() {} };
    const zones = Z.createZones({ scene, world, ocean, camera });
    const wrecks = WK.createWrecks({ scene, world, zones, state, player, ocean, camera });
    const focus = new THREE.Vector3(W0.x + 20, 0, W0.z);
    let t = 0;
    const step = (n = 1) => { for (let i = 0; i < n; i++) { t += 1 / 30; SHARED.time.value = t; camera.position.set(focus.x, -5, focus.z); zones.update(1 / 30, t, focus, player.mode); wrecks.update(1 / 30, t, focus); } };
    const sec = () => wrecks.sections.find((s) => s.id.startsWith('coral-steamer') && s.pickups && s.pickups.some((p) => p.id === pickId));
    for (let i = 0; i < 4000 && !(sec() && sec().state === 'live'); i++) step();
    const take = () => {
      const w = wrecks.pickupWorld(pickId); if (!w) return false;
      player.mode = 'dive'; player.position.set(w.x, w.y + 0.6, w.z); focus.copy(player.position); step(5);
      const near = wrecks.near && wrecks.near.id === pickId;
      const took = near && player.onInteract(0) === true; step(5);
      player.mode = 'helm'; return took;
    };
    const dbg = () => wrecks.sections.map((q) => [q.id, q.state, (q.pickups || []).map((p) => p.id)]);
    return { state, wrecks, sec, take, dbg, dispose: () => { wrecks.dispose(); zones.dispose && zones.dispose(); } };
  };
  const Hs = pageOf(DAYS[0]);
  ok('the host\'s page streams the steamer with the find in her', !!Hs.sec() && Hs.sec().state === 'live', Hs.dbg());
  const h1 = Hs.take(), h2 = Hs.take();
  ok('the host takes it once, for itself', h1 && !h2 && Hs.state.money === 40 && Hs.state.g.found[pickId] === DAYS[0], { h1, h2, money: Hs.state.money });
  Hs.dispose();
  const Gp = pageOf(DAYS[2]);
  const g1 = Gp.take(), g2 = Gp.take();
  ok('a guest finds it still there and takes it for itself, once', g1 && !g2 && Gp.state.money === 40 && Gp.state.g.found[pickId] === DAYS[2], { g1, g2, money: Gp.state.money });
  Gp.dispose();
  if (!had) W0.pick = W0.pick.filter((q) => q.id !== 'standin-tin');
}

// ---- 9. room aboard -------------------------------------------------------------------------------------------------------------------
ok('the words for a boat that takes two', roomText({ n: 2, name: 'Reef outrigger' }) === 'The reef outrigger takes two, and both places are taken. There is no room aboard for you.', roomText({ n: 2, name: 'Reef outrigger' }));
ok('the reef outrigger takes two; every other boat as many as she has places, as before (home unchanged)', TIERS.find((t) => t.id === 'outrigger')?.carries === 2 && TIERS.filter((t) => t.carries && t.regionYard !== 'north').map((t) => t.id).join() === 'outrigger', TIERS.filter((t) => t.carries && t.regionYard !== 'north').map((t) => t.id));
// Phase 13 task 1.5: the north yard's fjord boat is the only other boat with a limit (four), and no home-sold or coral-sold boat other than the outrigger has one
ok('the fjord boat (the north yard\'s) takes four; no other boat has a carry limit', TIERS.find((t) => t.id === 'fjordboat')?.carries === 4 && TIERS.find((t) => t.id === 'fjordboat')?.regionYard === 'north' && TIERS.filter((t) => t.carries).map((t) => t.id).join() === 'outrigger,fjordboat', TIERS.filter((t) => t.carries).map((t) => [t.id, t.carries, t.regionYard]));

R.setRegion(HOME);
console.error = cerr;
ok('no console errors', errors.length === 0, errors.slice(0, 4).join(' | '));
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
