// Tidewright: standing a watch, the passage mode of the open sea (Phase 11 task 3.1; docs/PHASE11.md section 4).
// With the wind vane or the course keeper steering, more than 3 km from land, deep water ahead and no storm, the player can stand
// a watch (the pause menu, or voyage.start()). While it runs the boat's physics is not stepped: she moves along the heading the vane
// holds at her measured passage speed (voyage-polars.json through voyage-rules.js, scaled for her sails, reefs, hull, bilge and the
// sea), and she sails 30 times faster while the game clock runs at its normal speed (a 100 km leg is about one game day). Land or
// shallow water ahead, a rogue sea, a waterspout or an encounter, a change in the weather, damage, low stores, a friend arriving or a key ends it, and the physics takes over from a steady state.
//
// const voyage = createVoyage({ state, boat, ocean, player, yard, world, weather, net, damage, encounters, chart, travel, menu,
//                               tierId, draught, islands, storesLow, polars })
//   Create it after travel.js: it wraps boat.update outermost. Hooks a node test (or another task) may pass:
//     tierId() -> 'sloop' ...      draught() -> m      islands() -> [{ x, z, r }] of the current region      storesLow() -> bool (task 3.3)
//   voyage.update(dt, t)   once per step after the boat has moved: the checks, the route log
//   voyage.start() / stop(why?, text?)   -> { ok, text };  voyage.canStart() -> { ok, text }; voyage.on; voyage.watch (the saved state)
//   voyage.cruiseSpeed()   m/s for the world chart's planner (worldchart.js cruiseSpeed hook): the polar over the reaching angles
//   voyage.polarNow()      { speed, lee, twa } for the boat as she is now;  voyage.key(code) a key press while on watch
//   Weather (task 3.2): a watch with a destination (g.voyage.dest, global metres, or a waypoint in the current region) gives the
//   weather its route (weather.setVoyage): route fronts and the ocean swell. g.voyage.route keeps that route for the voyage. With no
//   destination, or a waypoint in another region without the global place the planner gives it (gx, gz), nothing is set. A front arriving ends the watch
//   through the weather check below (the sea worsening by PASSAGE.sigmaRise), as any change in the weather does.
// The voyage (the Phase 11 fix before Phase 12): g.voyage is made when she sails out of a region onto the open sea (lifecycle()
// below; from: the region she left, to and dest: the planner's waypoint in another region), or a watch carrying her over the ring
// turns its own record into it. It lasts across watches, sleep and saves until landfall. Solo and the host only.
// The stores (task 3.3, stores-rules.js): createStores below keeps g.voyage.stores = { water, food } in crew-days on a voyage between
// regions, and the morale and the dead reckoning beside them. createVoyage makes one unless it is given `stores`; its storesLow()
// is then real: a watch ends when the stores fall from enough to low, or from low to out. A watch's own short-lived g.voyage (one
// it made in the home sea, with no voyage under way) carries no stores, so home play is as before.
//   stores.update()  once per step (createVoyage.update calls it)    stores.active / view() / level() / reckoned() / fix()
//   Co-op (Phase 14): the voyage is the host's. The host publishes its stores in the world block (w.vy = { f, w, n, lv }) and a guest
//   on the open sea or aboard the host's boat reads them there: view() gives them with host: true, so the HUD line and the planner
//   show the fleet's stores. A guest never eats from them and never has a voyage of its own.
// Landfall (voyage-rules.js isLandfall): a voyage between regions that has been out on the open sea (g.voyage.sea) is over once the boat
// lies anchored, moored or beached near an island of a content region (inside its ring). The watch, if any, ends; the route log's leg
// is closed and named for the landfall; the stores stop (g.voyage = null); the log is kept. The watches of one voyage are one leg in
// the route log: a watch stood again on the same voyage (a tack, a squall) carries on the leg the last one closed.
// Save: the watch lives in state.g.voyage.watch (voyage-rules.js cleanWatch). With no voyage between regions under way, a watch makes
// g.voyage for its own time and puts it back to null when it ends, unless she crossed onto the open sea on it (see above). Off watch nothing here touches the boat: the trace is unchanged.
// The fleet (task 4.1; docs/PHASE11.md section 6). One region, or one voyage, per co-op session: the host's.
//   Only the host stands a watch. With friends aboard or within FLEET.near (1 km) it first asks them (host presence w.wt = { a: id }):
//   each presses E to agree (net.request('watch', { i })), and one swimming is brought aboard; when all have agreed the watch starts
//   (w.wt = { on: 1 }). They ride the host's boat, so they move with her. Nobody answering in FLEET.askFor seconds: no watch. A friend
//   not with the fleet who comes within 1 km while it runs ends it (the 'guest' interrupt), as a friend arriving always did.
//   fleetCross(kind, R, mode, hostRg) is the rule index.html gives the region loader: a guest crosses only toward the host's region,
//   and one heading out alone is turned back at the ring (fleetBackText).
//   Join the fleet: a guest left in another region once the host has made landfall gets "Join the fleet" in the pause menu. It
//   crosses to the host's region (the hook fleet.jump), puts the guest aboard the host's boat (fleet.aboard) and charges the
//   guest's voyage stores for the days the passage would take (joinDays, at the cruising speed under a watch).
//   createVoyage({ ..., w, fleet: { jump(id) -> Promise, aboard(), name(id) } })   w: the host's world block (index.html sharedW)
import POLARS from './voyage-polars.json' with { type: 'json' };
import { PASSAGE, polar, cruise, watchHeading, advance, landDistance, shoalAlong, interrupt, cleanWatch, wrapPi, isLandfall } from './voyage-rules.js';
import { islands as regionIslands, REGION, worldId } from './region.js';
import { ONE, partOf } from './oneworld.js';
import { ensureChart, openLeg, reopenLeg, gameSecond, voyageSeed } from './worldchart-rules.js';
import { DAY_SECONDS } from './state.js';
import { onShift, ORIGIN } from './origin.js';
import { STORES, DAY, voyageStores, cleanStores, capacity, provision, consume, daysLeft, storesLevel, stowCatch, stepMorale, rationFrom, guestsAboard,
  DR, cleanDr, drStep, drFix, drError } from './stores-rules.js';
import { litresFor } from './modes.js';
import { nowOf } from './cooking.js';
import { getStarNav } from './starnav.js';
import { isAction } from './controls-settings.js';
import { guided, noteHeld } from './hour-flag.js';   // the guided first hour: the stores say nothing while it runs

// ───────────────────────────── the fleet (task 4.1) ─────────────────────────────
export const FLEET = { near: 1000, askFor: 30, backEvery: 4, join: 300, tellAfter: 5 };   // join: m from the host's boat from which a guest in the same sea may join her; tellAfter: s a guest is past `near` before it is told so
const wireRg = (id) => (id === 'open' ? 'sea' : id || 'home');
/** The fleet rule for a crossing (regions/loader.js canCross): kind 'leave' or 'arrive', R the region ({ id }), mode the net mode,
 *  hostRg the host's region ('sea' on the open sea). Solo and the host cross as before; a guest leaves a region only once the host
 *  has left it, and arrives only in the region the host is in. */
export function fleetCross(kind, R, mode, hostRg) {
  if (mode !== 'guest') return true;
  const h = hostRg || 'home';
  if (!R) return false;
  return kind === 'arrive' ? R.id === h : R.id !== h;
}
/** What a guest heading out alone hears at the ring. */
/** A region's name inside a sentence: 'The far coral chain' reads 'the far coral chain' there (Phase 12 task 3.3). */
export const nameInText = (name) => String(name || '').replace(/^The /, 'the ');
export const fleetBackText = (rg, name = '') => `Your host is still ${rg === 'home' ? 'in the home sea' : rg === 'sea' ? 'on the open sea' : `at ${nameInText(name) || 'the islands'}`}. Voyages start from the host's boat.`;
/** Join the fleet: the game days a passage of dist metres takes at speed m/s under a watch (factor times faster). */
export function joinDays(dist, speed, factor = PASSAGE.factor) {
  if (!(dist > 0)) return 0;
  return dist / (Math.max(0.5, speed || 0) * factor) / DAY_SECONDS;
}

// Keys that do not end a watch: the modifiers and the player's own keys for the menus, read from the bindings so a rebound Map or Journal key still counts.
const MODIFIER_KEYS = new Set(['ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight', 'AltLeft', 'AltRight', 'MetaLeft', 'MetaRight']);   // key-ok: modifier keys
const MENU_ACTIONS = ['pause', 'map', 'journal', 'bag', 'hud', 'photoMode', 'fps', 'fullscreen'];
export const isMenuKey = (code) => code === 'Escape' || MODIFIER_KEYS.has(code) || MENU_ACTIONS.some((id) => isAction({ code }, id));

export function createVoyage({ state, boat, ocean, player = null, yard = null, world = null, weather = null, net = null, damage = null, encounters = null,
  chart = null, travel = null, menu = null, tierId = () => 'sloop', draught = () => 1.2, islands = regionIslands, storesLow = null, polars = POLARS, factor = PASSAGE.factor,
  modes = null, stores = null, w = null, fleet = null } = {}) {
  const say = (text) => { if (!text) return; if (player && player.say) player.say(text); else if (state.emit) state.emit('message', text); };
  const pilot = () => (yard && yard.pilot) || null;
  const aboard = () => !player || player.mode === 'helm' || player.mode === 'crew';
  const mine = () => !yard || !yard.shown || !yard.record || yard.shown === yard.record;
  const peersNow = () => (net && net.peers ? net.peers() : []);
  const isHost = () => !!net && net.mode === 'host', isGuest = () => !!net && net.mode === 'guest';
  /** A friend with the fleet: aboard, or within FLEET.near of the boat, and in our region. One with no place yet counts as near. */
  function friendNear(pe) {
    if (!pe || pe.away) return false;
    const pl = pe.p && pe.p.pl;
    if (!pl || typeof pl !== 'object') return true;
    if (pl.m === 'crew' || pl.m === 'helm') return true;
    return !(Number.isFinite(pl.x) && Number.isFinite(pl.z)) || Math.hypot(pl.x - boat.position.x, pl.z - boat.position.z) <= FLEET.near;
  }
  const nearPeers = () => peersNow().filter(friendNear).map((pe) => pe.peer);
  const windNow = (t) => (ocean.windAt ? ocean.windAt(t) : ocean.wind);
  const groundAt = (x, z) => (world && world.groundAt ? world.groundAt(x, z) : -60);
  const sigmaAt = (x, z) => { try { return weather && weather.at ? weather.at(x, z).sigma || 0 : 0; } catch (e) { return 0; } };
  const waterK = () => { const w = damage && damage.view ? damage.view().water || 0 : 0; return w > 0 ? 1 - 0.0008 * Math.min(100, w) : 1; };   // damage-rules.js waterSpeedK

  // ---- the polar for the boat as she is ----
  function polarFor(twa, tws) {
    const T = boat.tune || {};
    return polar(polars, tierId(), twa, tws, { drive: boat.driveMult, reef: boat.reef, hull: (T.hull || 1) * waterK(), lee: T.lee, wave: ocean.weather && ocean.weather.wave });
  }
  let clockT = 0;
  function polarNow() { const w = windNow(clockT); return polarFor(wrapPi(w.dir + Math.PI - boat.heading), w.speed); }
  function cruiseSpeed() {
    const T = boat.tune || {}, w = windNow(clockT);
    return cruise(polars, tierId(), w.speed, { drive: boat.driveMult, reef: boat.reef, hull: (T.hull || 1) * waterK(), lee: T.lee });
  }

  // ---- the voyage's weather (task 3.2) ----
  let wxSet = false;
  const isXZ = (p) => !!p && Number.isFinite(p.x) && Number.isFinite(p.z);
  /** Where the voyage is bound, in global metres, or null. */
  function destination() {
    const v = V();
    if (v && isXZ(v.dest)) return { x: v.dest.x, z: v.dest.z };
    const wp = state.g.waypoint;
    if (!isXZ(wp)) return null;
    if (Number.isFinite(wp.gx) && Number.isFinite(wp.gz)) return { x: wp.gx, z: wp.gz };   // its global place (the planner's, or the origin mark of one set away from home, Phase 12 3.1)
    if (wp.region && wp.region !== worldId()) return Number.isFinite(wp.gx) && Number.isFinite(wp.gz) ? { x: wp.gx, z: wp.gz } : null;   // another region's harbour: its global place (the planner's gx, gz), else skipped
    const at = (REGION.pkg && REGION.pkg.at) || { x: 0, z: 0 };
    return { x: at.x + wp.x, z: at.z + wp.z };
  }
  function syncWeather() {
    if (!weather || typeof weather.setVoyage !== 'function') return;
    const v = V(), to = v ? destination() : null;
    if (!v || !to) { if (wxSet) { weather.setVoyage(null); wxSet = false; } return; }
    const r = v.route;
    if (!r || !isXZ(r.from) || !isXZ(r.to) || r.to.x !== to.x || r.to.z !== to.z) {
      v.route = { from: { x: Math.round(boat.position.x + ORIGIN.x), z: Math.round(boat.position.z + ORIGIN.z) }, to, day: state.g.day, time: Math.floor(state.g.time || 0) };
    }
    const R = v.route;
    weather.setVoyage({ seed: v.seed, from: R.from, to: R.to, day: R.day, time: R.time }); wxSet = true;
  }

  // ---- the stores (task 3.3): a watch ends when they get worse than they were when it began ----
  const S = stores || createStores({ state, boat, player, yard, modes, travel, tierId, net });
  // ---- the watch ----
  const run = { on: false, W: null, p: { x: 0, z: 0, v: 0 }, sigma0: 0, crew: new Set(), hit0: null, enc0: new Set(), checkT: 0, key: false, made: false, why: null, stores0: 0 };
  const lowNow = storesLow || (() => run.on && S.level() > run.stores0);
  const V = () => state.g.voyage;
  /** The voyage a leg of the route log belongs to (legs of one voyage are merged); null for a watch's own short-lived record. */
  const voyageId = (v) => (v && typeof v === 'object' && !(v.watch && v.watch.made) ? `${v.seed >>> 0}/${v.day0 | 0}/${v.from}` : null);
  /** Everything interrupt() reads, gathered now. */
  function conditions(start) {
    const P = pilot(), x = boat.position.x, z = boat.position.z;
    const sp = weather && weather.spouts && weather.spouts.nearest;
    const enc = encounters && encounters.active ? encounters.active : [];
    const sea = encounters && encounters.seaActive ? encounters.seaActive() : [];   // open-sea encounters (task 3.4): any of them ends a watch
    const w = windNow(clockT), hd = run.on ? run.W.hdg : P && P.on ? watchHeading(P, w.dir) : boat.heading;
    return {
      key: run.key, aboard: aboard() && mine() && !boat.puppet && !(boat.oars && boat.oars.out) && !(boat.moor && boat.moor.on) && !(yard && yard.tender),
      vane: !!(P && P.on), anchored: !!boat.anchored, guestJoined: !start && peersNow().some((pe) => !run.crew.has(pe.peer) && friendNear(pe)),
      land: landDistance(islands(), x, z), shoal: shoalAlong(groundAt, x, z, hd, PASSAGE.shoalM, draught() + 0.6),
      rogue: !!(weather && weather.rogueActive), spout: sp && Number.isFinite(sp.dist) ? sp.dist : sp ? Math.hypot(sp.x - x, sp.z - z) : Infinity,
      encounter: sea.length > 0 || (start ? enc.length > 0 : enc.some((id) => !run.enc0.has(id))), sigma: sigmaAt(x, z), sigma0: run.sigma0, wind: w.speed,
      damage: !start && !!damage && damage.lastHit !== run.hit0, water: damage && damage.view ? damage.view().water || 0 : 0,
      storesLow: !!lowNow(), speed: run.on ? Math.max(run.p.v, polarFor(wrapPi(w.dir + Math.PI - hd), w.speed).speed) : polarFor(wrapPi(w.dir + Math.PI - hd), w.speed).speed,
    };
  }
  function canStart() {
    if (run.on) return { ok: false, text: 'You are already on watch.' };
    if (net && net.mode === 'guest') return { ok: false, text: 'Only the host stands a watch.' };
    const why = interrupt(conditions(true), { start: true });
    return why ? { ok: false, text: why.text } : { ok: true, text: '' };
  }
  function begin(W, { resumed = false } = {}) {
    run.on = true; run.W = W; run.key = false; run.why = null; run.checkT = 0;
    run.p.x = boat.position.x; run.p.z = boat.position.z; run.p.v = W.v || Math.max(0, boat.speed);
    run.sigma0 = sigmaAt(run.p.x, run.p.z); run.crew = new Set(nearPeers()); run.hit0 = damage ? damage.lastHit : null;   // the fleet: who sails with her
    run.enc0 = new Set(encounters && encounters.active ? encounters.active : []);   // a new one ends the watch
    if (!state.g.voyage) { state.g.voyage = { from: REGION.id, to: null, seed: voyageSeed(state.g.day, state.g.time), day0: state.g.day, stores: null, legKm: 0 }; W.made = true; }
    state.g.voyage.watch = W;
    syncWeather();   // route fronts and the swell, when the voyage has a destination
    run.stores0 = S.level(); { const w = S.view(); run.st0 = w ? { food: w.food, water: w.water } : null; }   // the leg's log notes the stores used
    if (!resumed && chart && chart.beginLeg && !openLeg(ensureChart(state.g))) {
      const C = ensureChart(state.g), last = C.log[C.log.length - 1], vid = voyageId(state.g.voyage);
      if (vid && last && last.vid === vid && reopenLeg(C, last)) W.leg = true;   // the same voyage as the last leg: it carries on
      else { try { chart.beginLeg({ from: REGION.pkg ? REGION.pkg.name : REGION.id, to: 'the open sea', vid }); W.leg = true; } catch (e) { W.leg = false; } }
    }
    if (chart && chart.recordPoint) chart.recordPoint();
    if (travel) travel.pace = factor;   // travel.js counts a route sailed under a watch in game seconds
    syncMenu(); showBanner(true);
  }
  function start() {
    const c = canStart(); if (!c.ok) { say(c.text); return c; }
    if (ask) return { ok: false, text: 'Your crew are still answering.' };
    if (isHost()) { const need = nearPeers(); if (need.length) return propose(need); }   // the fleet agrees first
    return startNow();
  }
  function startNow() {
    const P = pilot(), w = windNow(clockT);
    const W = { on: true, compass: !!P.compass, twa: P.compass ? wrapPi(w.dir + Math.PI - P.hdg) : P.twa, hdg: P.compass ? P.hdg : watchHeading(P, w.dir), v: Math.max(0, boat.speed), km: 0, t0: gameSecond(state.g), leg: false, made: false };
    begin(W);
    const text = `You stand a watch. She sails ${factor} times faster. Any key takes the helm back.`;
    say(text); return { ok: true, text };
  }
  /** End the watch and hand her back to the physics in a steady state. */
  function stop(why = 'key', text = '') {
    if (!run.on) return { ok: false, text: '' };
    const W = run.W; run.on = false; run.why = why;
    // her state as the physics sees it: heading held, speed the passage speed (not sped up), no yaw, the leeway of that speed
    const st = boat.debug && boat.debug.st;
    boat.heading = W.hdg; boat.speed = run.p.v;
    if (st) {
      st.yawRate = 0;
      const w = windNow(clockT), pl = polarFor(wrapPi(w.dir + Math.PI - W.hdg), w.speed), twa = wrapPi(w.dir + Math.PI - W.hdg);
      st.lee = -(twa >= 0 ? 1 : -1) * (pl.speed > 0 ? pl.lee * run.p.v / pl.speed : 0);
    }
    if (boat.group) boat.group.rotation.y = W.hdg;
    const P = pilot(); if (P && P.on && !P.compass) P.twa = W.twa;
    if (travel) { travel.pace = 1; if (travel.debug && travel.debug.vane) travel.debug.vane.h0 = W.hdg; }   // the vane's shift warning starts afresh
    if (W.leg && chart && chart.endLeg) { try { const w = run.st0 && S.view(), used = w ? { food: Math.max(0, Math.round((run.st0.food - w.food) * 10) / 10), water: Math.max(0, Math.round((run.st0.water - w.water) * 10) / 10) } : null;
      chart.endLeg({ hrs: Math.round((gameSecond(state.g) - W.t0) / (DAY_SECONDS / 24) * 10) / 10, stores: used }); } catch (e) { /* the log is a record only */ } }
    const v = V();
    if (v) { v.legKm = Math.round(((v.legKm || 0) + W.km) * 100) / 100; if (W.made) { if (ONE) state.g.legKm = v.legKm + (state.g.legKm || 0); state.g.voyage = null; } else v.watch = null; }
    syncWeather();   // a voyage made for this watch is over: no fronts, no swell
    syncMenu(); showBanner(false);
    if (text !== null) say(text || 'You take the helm. The watch is over.');
    return { ok: true, why, text };
  }

  // ---- the voyage's lifecycle: it starts when she leaves a region for the open sea ----
  // A voyage is made (or a watch's own record becomes one) on the step the region goes from a content region (home included) to
  // the open sea: from is the region she left, to and dest the planner's waypoint when it is in another region. It lasts across
  // watches, sleep and saves until landfall (landfallCheck below), in any content region, the one she left included. Only on the
  // crossing itself: a load that puts her on the open sea brings its own g.voyage, and a guest never makes one (the host's
  // voyage is the fleet's, as only the host stands a watch and makes landfall).
  let lastRg = REGION.id, madeNow = false;
  function lifecycle() {
    const rg = REGION.id, was = lastRg; lastRg = rg;
    if (rg !== 'open' || was === 'open' || isGuest()) return;
    const g = state.g, wp = g.waypoint, v0 = V();
    const toRg = isXZ(wp) && wp.region && wp.region !== was && wp.region !== 'open' ? wp.region : null, dest = toRg && Number.isFinite(wp.gx) && Number.isFinite(wp.gz) ? { x: wp.gx, z: wp.gz } : null;
    if (v0 && typeof v0 === 'object' && !(v0.watch && v0.watch.made)) return;   // a voyage under way already (a hand-set one, a test)
    let v = v0;
    if (v && typeof v === 'object') {   // the watch that carried her over the ring: its own record is the voyage now
      v.watch.made = false; v.from = was;
      const L = openLeg(ensureChart(g)); if (L && run.on && run.W.leg && L.vid == null) L.vid = voyageId(v);   // (its leg is the voyage's)
    } else {
      v = g.voyage = { from: was, to: null, seed: voyageSeed(g.day, g.time), day0: g.day, stores: null, legKm: 0 };
    }
    if (toRg) v.to = toRg;
    if (dest && !isXZ(v.dest)) v.dest = dest;
    v.sea = 1; madeNow = true;
  }
  function lifecycleAfterStores() {   // a watch under way when its record became a voyage: the leg's log counts the stores from now
    if (!madeNow) return; madeNow = false;
    if (run.on) { run.stores0 = S.level(); const w = S.view(); run.st0 = w ? { food: w.food, water: w.water } : null; }
    syncWeather();
  }

  // ---- landfall: the end of a voyage between regions ----
  let landT = 0, portT = 0;
  // In the one connected sea the far shores are reached without a voyage record: she has made landfall there once she lies anchored, moored
  // or beached off an island of another part than the one she last lay at (g.port, 'home' when unset). No stores and no log leg; only the
  // event (achievements.js), so the crossings still count: with the kilometres sailed on watches since the last one (g.legKm).
  function portCheck(dt) {
    if (!ONE || worldId() !== 'home' || state.paused || isGuest() || (V() && !(V().watch && V().watch.made)) || (portT -= dt) > 0) return;
    portT = 0.5;
    const x = boat.position.x, z = boat.position.z, moored = !!(boat.moor && boat.moor.on);
    if (!boat.anchored && !moored && Math.abs(boat.speed) > 0.5) return;
    let I = null, d = Infinity; for (const q of islands()) { const e = Math.hypot(x - q.x, z - q.z) - (q.r || 0); if (e < d) { d = e; I = q; } }
    const to = I ? partOf(I.id) : null, from = state.g.port || 'home'; if (!to || to === from) return;
    if (!isLandfall({ sea: 1, region: to, anchored: boat.anchored, moored, depth: -groundAt(x, z), draught: draught(), speed: boat.speed, land: d })) return;
    state.g.port = to; const km = Math.round((state.g.legKm || 0) * 100) / 100; delete state.g.legKm;
    if (state.emit) { state.emit('landfall', { from, to, tier: tierId(), stores: S.level(), km }); state.emit('change'); }
  }
  function landfallCheck(dt) {
    portCheck(dt);
    const v = V(); if (!v || typeof v !== 'object' || (v.watch && v.watch.made)) return;
    if (REGION.id === 'open') { if (!v.sea) v.sea = 1; return; }   // out on the open sea: from now on a harbour ends the voyage
    if (!v.sea || state.paused || (net && net.mode === 'guest') || (landT -= dt) > 0) return;
    landT = 0.5;
    const x = boat.position.x, z = boat.position.z;
    if (isLandfall({ sea: v.sea, region: REGION.id, anchored: boat.anchored, moored: !!(boat.moor && boat.moor.on), depth: -groundAt(x, z), draught: draught(), speed: boat.speed, land: landDistance(islands(), x, z) })) landfall();
  }
  /** Close the voyage: the watch and the log's leg end, the stores stop, the log is kept. Returns the region's name. */
  function landfall() {
    const v = V(); if (!v) return null;
    const name = (REGION.pkg && REGION.pkg.name) || REGION.id, vid = voyageId(v);
    if (run.on) stop('land', null);
    const C = ensureChart(state.g);
    if (openLeg(C) && chart && chart.endLeg) { try { chart.endLeg({}); } catch (e) { /* the log is a record only */ } }
    const L = C.log[C.log.length - 1]; if (L && vid && L.vid === vid && !L.open) L.to = name;
    const arrival = { from: v.from ?? null, to: REGION.id, tier: tierId(), stores: S.level(), km: Number.isFinite(v.legKm) ? v.legKm : 0 };   // achievements.js: read before the record is cleared
    state.g.voyage = null; landT = 0; if (ONE) state.g.port = REGION.id;
    if (state.emit) state.emit('landfall', arrival);
    syncWeather();   // no fronts, no swell
    S.update();      // the stores' line goes
    say(`Landfall at ${name}. The voyage is over, and it is in your route log.`);
    if (state.emit) state.emit('change');
    return name;
  }

  // ---- the passage step: in place of the physics while on watch ----
  const baseUpdate = boat.update;
  boat.update = (dt, t, input) => {
    if (!run.on) return baseUpdate(dt, t, input);
    // The host has a panel or the menu open (co-op keeps crew.update running while paused, solo does not): the watch waits with
    // the rest of the host's game. Its clock, checks, region loader and moving origin are all stopped, so she must not sail on.
    if (state.paused) return;
    if (input && (input.rudder || input.trim)) { stop('key', 'You take the helm. The watch is over.'); return baseUpdate(dt, t, input); }
    const W = run.W, w = windNow(t), h = W.compass ? W.hdg : watchHeading(W, w.dir), d = Math.max(0, Math.min(dt || 0, 0.1));
    W.hdg = wrapPi(h);
    const pl = polarFor(wrapPi(w.dir + Math.PI - h), w.speed);
    const p = run.p; p.x = boat.position.x; p.z = boat.position.z;   // her live position: an origin shift (origin.js) or a tow may have moved her
    const x0 = p.x, z0 = p.z, v0 = p.v;
    const m = advance(p, h, pl.speed, (wrapPi(w.dir + Math.PI - h) >= 0 ? -1 : 1) * pl.lee, d, factor);
    // never onto the ground: stop short where the water is too shallow for her (the 3 km look ahead normally ends the watch first)
    if (-groundAt(p.x + Math.sin(h) * 6, p.z + Math.cos(h) * 6) < draught() + 0.6) { p.x = x0; p.z = z0; p.v = v0; stop('shoal', 'Shallow water under the bow. The watch calls you up on deck.'); return baseUpdate(dt, t, input); }
    boat.position.x = p.x; boat.position.z = p.z; boat.heading = h; boat.speed = p.v;
    if (boat.group) boat.group.rotation.y = h;
    W.km += m / 1000; W.v = p.v;
  };

  // ---- the fleet (task 4.1): the host asks the friends with her, a guest answers ----
  let ask = null, askSeq = 0;
  const nameOf = (peer) => { const pe = peersNow().find((q) => q.peer === peer); return (pe && pe.name) || 'Your friend'; };
  const names = (ids) => { const n = ids.map(nameOf); return n.length < 2 ? n.join('') : `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}`; };
  function propose(need) {
    ask = { id: ++askSeq, left: FLEET.askFor, ok: new Set() };
    const text = `You ask your crew to stand a watch. Waiting for ${names(need)} to agree.`;
    say(text); publishWatch(); return { ok: true, text, asked: true };
  }
  function cancelAsk(text) { ask = null; publishWatch(); if (text) say(text); }
  if (net && net.onRequest) net.onRequest((peer, req) => { if (req && req.k === 'watch' && ask && isHost() && req.i === ask.id) ask.ok.add(peer); });
  function hostAsk(dt) {
    if (!ask) return;
    if (!isHost()) { cancelAsk(''); return; }
    const c = canStart(); if (!c.ok) { cancelAsk(`The watch did not start: ${c.text.charAt(0).toLowerCase()}${c.text.slice(1)}`); return; }
    const need = nearPeers(), wait = need.filter((p) => !ask.ok.has(p));
    if (!wait.length) { ask = null; startNow(); return; }
    if ((ask.left -= dt) <= 0) cancelAsk(`${names(wait)} did not agree in time. The watch did not start.`);
  }
  const WT_ON = { on: 1 };
  /** The host's stores for the guests (w.vy), to a hundredth: the guest's HUD and planner round them as the host's do. */
  function publishStores() {
    if (!w || typeof w !== 'object') return;
    const s = isHost() ? S.view() : null;
    if (!s || s.host) { if (w.vy) delete w.vy; return; }
    const f = Math.round(s.food * 100) / 100, wa = Math.round(s.water * 100) / 100, o = w.vy;
    if (!o || o.f !== f || o.w !== wa || o.n !== s.crew || o.lv !== s.level) w.vy = { f, w: wa, n: s.crew, lv: s.level };
  }
  /** The host's voyage seed for the guests (w.vs): a guest's planner forecasts with it (worldchart.js hostSeed), as the host's does. */
  function publishSeed() {
    if (!w || typeof w !== 'object') return;
    const v = isHost() ? state.g.voyage : null, sd = v && Number.isFinite(v.seed) ? v.seed >>> 0 : null;
    if (sd == null) { if (w.vs !== undefined) delete w.vs; } else if (w.vs !== sd) w.vs = sd;
  }
  function publishWatch() {
    if (!w || typeof w !== 'object') return;
    if (isHost() && run.on) w.wt = WT_ON; else if (isHost() && ask) { if (!w.wt || w.wt.a !== ask.id) w.wt = { a: ask.id }; } else if (w.wt) delete w.wt;
  }
  // a guest: the host's question, E to agree, and Join the fleet
  const G = { asked: 0, agreed: 0, pending: 0, hostOn: false, joinTold: '', joining: false, farT: 0 };
  const myRg = () => wireRg(worldId());
  const nearHost = () => aboard() || (!!player && Math.hypot(player.position.x - boat.position.x, player.position.z - boat.position.z) <= FLEET.near);
  function guestStep(dt) {
    if (!isGuest()) { G.pending = 0; G.hostOn = false; return; }
    const hp = net.hostPresence ? net.hostPresence() : null, wt = hp && hp.w && typeof hp.w === 'object' ? hp.w.wt : null;
    const hf = net.hostFrame ? net.hostFrame() : null, here = !hf || hf.rg === myRg();
    const a = wt && Number.isInteger(wt.a) ? wt.a : 0;
    G.hostOn = !!(wt && wt.on === 1);
    if (a && here && nearHost() && a !== G.agreed) {
      if (G.asked !== a) { G.asked = a; say(`Your host wants to stand a watch: the boat sails ${factor} times faster. Press E to come along.`); }
      G.pending = a;
    } else G.pending = 0;
    const far = hostFar(), rg = far ? null : joinable();
    // the same sea, and the host's boat out of sight: the way to her is said once, and again only after the two have been together
    G.farT = far > FLEET.near && joinable() ? G.farT + (dt || 0) : 0;
    if (G.farT >= FLEET.tellAfter && G.joinTold !== 'far') { G.joinTold = 'far'; say('Join the fleet from the pause menu.'); }
    if (far > FLEET.near * 0.6) return;
    if (rg && G.joinTold !== rg) { G.joinTold = rg; say(`Your host has made landfall ${rg === 'home' ? 'in the home sea' : `at ${regionName(rg)}`}. Join the fleet from the pause menu.`); }
    if (!rg) G.joinTold = '';
  }
  function agree() {
    const a = G.pending; if (!a) return false;
    G.agreed = a; G.pending = 0;
    net.request('watch', { i: a });
    if (!aboard() && fleet && fleet.aboard) fleet.aboard();
    say('You agree to the watch. You sail with your host.');
    return true;
  }
  // E and its prompt: a layer over whatever handles them now. Hooks installed as accessors (cabins.js, rescues.js) keep working:
  // what is set later still goes under them, through their own setter.
  function layer(key, wrap) {
    const D = Object.getOwnPropertyDescriptor(player, key);
    if (D && D.get) {
      const mine = wrap(() => D.get.call(player));
      Object.defineProperty(player, key, { configurable: true, get: () => mine, set: (f) => { if (D.set) D.set.call(player, f); } });
    } else { let under = player[key] || null; const mine = wrap(() => under); Object.defineProperty(player, key, { configurable: true, get: () => mine, set: (f) => { under = f; } }); }
  }
  if (player) {
    layer('onInteract', (under) => (t) => { if (G.pending) return agree(); const f = under(); return f ? f(t) : false; });
    layer('onNear', (under) => () => { const f = under(); if (f) f(); if (G.pending) player.prompt = 'E come along on the watch'; });
  }
  const regionName = (id) => { try { return nameInText((fleet && fleet.name && fleet.name(id)) || id); } catch (e) { return id; } };
  /** How far the host's boat is from a guest who is not aboard her, in the same sea (one sea holds every shore, so regions no longer tell the two apart); 0: aboard, her place not known yet, or in another sea. */
  function hostFar() {
    if (!isGuest() || !player || aboard() || !net.hostFrame) return 0;
    const hf = net.hostFrame(), hp = net.hostPresence ? net.hostPresence() : null;
    if (!hf || hf.rg !== myRg() || !boat.puppet || !(hp && hp.w && hp.w.boat)) return 0;
    const d = Math.hypot(boat.position.x - player.position.x, boat.position.z - player.position.z); return Number.isFinite(d) ? d : 0;
  }
  /** The region a guest left behind can join: the host's, once the host has made landfall there, or our own when her boat is FLEET.join or more away; or null. */
  function joinable() {
    if (!isGuest() || !fleet || !fleet.jump || !net.hostFrame || G.joining) return null;
    const hf = net.hostFrame();
    if (hostFar() >= FLEET.join) return myRg();
    return hf && hf.rg !== 'sea' && hf.rg !== myRg() ? hf.rg : null;
  }
  /** Join the fleet: cross to the host's region, come aboard her, and the stores pay for the passage. */
  async function join() {
    const rg = joinable(); if (!rg) { const text = 'There is no fleet to join just now.'; say(text); return { ok: false, text }; }
    const full = fleet.full ? fleet.full() : ''; if (full) { say(full); return { ok: false, text: full }; }   // no passage paid for a boat that has no room
    const me = player ? player.position : boat.position;
    const dist = Math.hypot(boat.position.x - me.x, boat.position.z - me.z);   // the host's boat (crew.js puppet), in our frame (net.js)
    const days = joinDays(Number.isFinite(dist) ? dist : 0, cruiseSpeed());
    G.joining = true;
    try { await fleet.jump(rg); } catch (e) { G.joining = false; const text = `You could not join the fleet: ${e.message}`; say(text); return { ok: false, text }; }
    G.joining = false;
    if (fleet.aboard) fleet.aboard();
    const st = voyageStores(state.g);
    if (st && days > 0) consume(st, days, S.crew());
    const d = Math.max(0.1, Math.round(days * 10) / 10);
    const text = `You join the fleet ${rg === 'home' ? 'in the home sea' : `at ${regionName(rg)}`}, aboard your host's boat. The passage took about ${d} ${d === 1 ? 'day' : 'days'}${st ? ', and the stores paid for it' : ''}.`;
    say(text); return { ok: true, text, days };
  }

  // the moving origin (origin.js): the passage position moves with everything else (the boat shifts herself)
  onShift((dx, dz) => { run.p.x -= dx; run.p.z -= dz; }, 'voyage');

  // ---- per step: the checks, the log (the game clock runs at its normal speed on watch: index.html moves it) ----
  // After a load the yard refits the boat's model on its first step, and a refit puts the vane off (shipyard.js apply): a resumed watch
  // holds the vane up for those first steps, or it would end as 'the vane has let go' at once.
  let reassert = 0;
  function update(dt, t) {
    clockT = t;
    if (!run.on) { reassert = 0; return; }
    if (reassert > 0) { reassert--; const P = pilot(), W = run.W; if (P && !P.on) { P.on = true; P.compass = W.compass; if (W.compass) P.hdg = W.hdg; else P.twa = W.twa; } }
    if (state.paused) return;
    if ((run.checkT -= dt) > 0) return;
    run.checkT = PASSAGE.check;
    if (chart && chart.recordPoint) chart.recordPoint();
    const why = interrupt(conditions(false));
    if (why) stop(why.why, why.text);
  }
  function key(code) {
    if (!run.on || isMenuKey(code) || /^F\d+$/.test(code)) return false;
    run.key = true; stop('key', 'You take the helm. The watch is over.'); return true;
  }
  if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('keydown', (e) => { if (run.on && !e.repeat && !state.paused) key(e.code); });

  // ---- saves: a watch saved in g.voyage resumes on load ----
  function resume() {
    if (run.on) { run.on = false; showBanner(false); }
    const v = V(), W = v && cleanWatch(v.watch);
    if (!W) { if (v && v.watch) v.watch = null; return false; }
    const P = pilot();
    if (!P || (yard && yard.shown && yard.shown.up && !yard.shown.up.vane)) { if (W.made) state.g.voyage = null; else v.watch = null; return false; }
    P.on = true; P.compass = W.compass; if (W.compass) P.hdg = W.hdg; else P.twa = W.twa;
    boat.heading = W.hdg;
    begin(W, { resumed: true });
    reassert = 4;
    return true;
  }
  if (state.on) state.on('load', () => { resume(); syncWeather(); });   // (a voyage under way between watches keeps its fronts)

  // ---- the pause menu entry and the banner ----
  const extra = { label: 'Stand a watch', sub: `The vane holds her course and she sails ${factor} times faster`, run: () => { if (menu && menu.close) menu.close(); setTimeout(() => (run.on ? stop('key') : start()), 0); } };
  const joinExtra = { label: 'Join the fleet', sub: 'Sail to your host and come aboard. Your stores pay for the passage', run: () => { if (menu && menu.close) menu.close(); setTimeout(() => { join(); }, 0); } };
  function syncMenu() {
    if (!menu || !Array.isArray(menu.extras)) return;
    { const j = menu.extras.indexOf(joinExtra), want = !menu.onTitle && !!joinable();
      if (want && j < 0) { menu.extras.push(joinExtra); if (menu.refresh) menu.refresh(); } else if (!want && j >= 0) { menu.extras.splice(j, 1); if (menu.refresh) menu.refresh(); } }
    extra.label = run.on ? 'End the watch' : 'Stand a watch';
    const i = menu.extras.indexOf(extra), want = !menu.onTitle && (run.on || (aboard() && !!pilot()));
    if (want && i < 0) { menu.extras.push(extra); if (menu.refresh) menu.refresh(); } else if (!want && i >= 0) { menu.extras.splice(i, 1); if (menu.refresh) menu.refresh(); }
  }
  if (menu && typeof setInterval !== 'undefined') setInterval(syncMenu, 500);
  let banner = null, told = false, tipT = 0;
  function showBanner(on) {
    if (typeof document === 'undefined') return;
    if (!banner) {
      banner = document.createElement('div');
      banner.setAttribute('role', 'status');
      banner.style.cssText = 'position:fixed;left:50%;top:12px;transform:translateX(-50%);padding:6px 14px;border-radius:6px;background:rgba(10,24,40,.72);color:#e8f0f8;font:14px/1.3 system-ui,sans-serif;pointer-events:none;z-index:30;display:none';
      document.body.appendChild(banner);
    }
    banner.textContent = `On watch: she sails ${factor} times faster. Any key takes the helm.`;
    banner.style.display = on ? 'block' : 'none';
  }
  // a one-time tip: the first time the vane steers her on open water
  function tip(dt, t) {
    if (told || run.on || !pilot() || !pilot().on || !aboard()) return;
    if ((tipT -= dt) > 0) return; tipT = 2;
    if (canStart().ok) { told = true; say('Open water, and the vane has her. You can stand a watch from the pause menu.'); }
  }

  return {
    update(dt, t) { lifecycle(); S.update(); lifecycleAfterStores(); landfallCheck(dt); guestStep(dt); hostAsk(dt || 0); publishWatch(); publishStores(); publishSeed(); if (!run.on) { clockT = t; if (!state.paused) tip(dt, t); return; } update(dt, t); },
    start, stop, canStart, cruiseSpeed, polarNow, polar: polarFor, key, resume, stores: S,
    join, joinable, agree, get asking() { return ask ? { id: ask.id, left: ask.left, ok: [...ask.ok] } : null; }, get fleet() { return { crew: [...run.crew], pending: G.pending, hostOn: G.hostOn }; },
    syncWeather, destination, landfall,
    get on() { return run.on; }, get watch() { return run.on ? run.W : null; }, get lastWhy() { return run.why; },
    debug: { run, conditions },
  };
}

// ───────────────────────────── the stores, the morale and the reckoning (task 3.3) ─────────────────────────────
/** The voyage's stores in the game. Off a voyage (no g.voyage, or only a watch's own record) it does nothing at all.
 *  hooks: modes (modes.js api; else window.__tw.modes), travel (travel.roster: the crew aboard), yard (her parts), tierId() her id.
 *  Normal: the whole crew eats and drinks from the stores; out of water or food the morale falls, and while it is low the player
 *  swims slower and holds less breath (state.stat), and a meal's buffs (cooking.js) are spent. Never the boat.
 *  Survival: the hands eat and drink from the stores; the player's own water is the cask (modes.js sips from it, the stores follow)
 *  and a ration is eaten when the food meter is low. With the stores out the meters fall as they always do (thirst and hunger). */
export function createStores({ state, boat, player = null, yard = null, modes = null, travel = null, tierId = () => 'sloop', net = null } = {}) {
  const say = (text) => { if (!text || guided()) { if (text) noteHeld('stores'); return; } if (player && player.say) player.say(text); else if (state.emit) state.emit('message', text); };
  const M = () => modes || (typeof window !== 'undefined' && window.__tw && window.__tw.modes) || null;
  const survival = () => !!(state.g.mode && state.g.mode.id === 'survival');
  const V = () => { const v = state.g && state.g.voyage; return v && typeof v === 'object' && !(v.watch && v.watch.made) ? v : null; };
  const up = (k) => (yard && yard.record && yard.record.up && (!yard.shown || yard.shown === yard.record) ? yard.record.up[k] | 0 : 0);
  const hands = () => { try { const r = travel && travel.roster; return r && r.list ? r.list().length : 0; } catch (e) { return 0; } };
  // the crew: you, your hands, and on the host the friends aboard her (a guest reads the host's count, w.vy.n)
  const guests = () => { try { return net && net.mode === 'host' && net.peers ? guestsAboard(net.peers()) : 0; } catch (e) { return 0; } };
  const crew = () => 1 + hands() + guests();
  const litres = () => { const m = M(); return m && Number.isFinite(m.capacity) ? m.capacity : litresFor(tierId()); };
  const cap = () => capacity({ boatId: tierId(), litres: litres(), holdLv: up('hold') });
  const sec = () => (state.g.day | 0) * DAY + (state.g.time || 0);
  const mem = { v: null, t: null, x: 0, z: 0, cask: null, level: 0, out: { water: false, food: false } };
  let banner = null, shown = false;
  const guest = () => !!net && net.mode === 'guest';
  /** A guest with the fleet (on the open sea, or aboard the host's boat): the host's stores as the host publishes them (w.vy), else null. */
  function hostStores() {
    if (!guest() || !(REGION.id === 'open' || (player && (player.mode === 'helm' || player.mode === 'crew')))) return null;
    const hp = net.hostPresence ? net.hostPresence() : null, y = hp && hp.w && typeof hp.w === 'object' ? hp.w.vy : null;
    if (!y || typeof y !== 'object' || !Number.isFinite(y.f) || !Number.isFinite(y.w)) return null;
    const n = Number.isInteger(y.n) && y.n > 0 ? y.n : 1, st = { food: Math.max(0, y.f), water: Math.max(0, y.w) };
    return { water: st.water, food: st.food, crew: n, days: daysLeft(st, n), level: Number.isInteger(y.lv) ? y.lv : storesLevel(st, n), morale: null, full: null, km: null, err: null, host: true };
  }

  /** Start keeping a voyage seen for the first time (or after a load). */
  function attach(v) {
    mem.v = v; mem.t = sec(); mem.x = boat.position.x; mem.z = boat.position.z; mem.cask = null;
    v.stores = cleanStores(v.stores) || voyageStores({ voyage: v });
    if (!v.stores.full) provision(v.stores, cap(), { crew: crew(), survival: survival(), caskLitres: state.g.mode ? state.g.mode.cask || 0 : 0 });
    v.dr = cleanDr(v.dr, v.seed >>> 0);
    if (!survival() && !Number.isFinite(v.morale)) v.morale = STORES.morale.max;
    mem.level = storesLevel(v.stores, crew()); mem.out = { water: v.stores.water <= 0, food: v.stores.food <= 0 };
  }
  function update() {
    const v = V();
    if (!v) { if (mem.v || shown || guest()) { mem.v = null; hud(); } return; }   // (the voyage is over: the stores' line goes; a guest's line follows the host's)
    if (v !== mem.v) attach(v);
    const st = voyageStores(state.g), n = crew(), now = sec();
    let days = (now - mem.t) / DAY; mem.t = now;
    if (!(days > 0) || days > 30) days = 0;   // (a load or a clock set back: no time passed)
    const m = survival() ? state.g.mode : null;
    // Survival: the cask is the water store; what was sipped from it (modes.js) comes off the stores
    if (m) { if (mem.cask != null && Number.isFinite(m.cask)) st.water = Math.max(0, st.water + (m.cask - mem.cask) / STORES.litresPerDay); }
    const ran = consume(st, days, m ? n - 1 : n);
    // the cook takes fish from the hold when the food runs low: the catch tops it up
    const c = cap(), took = stowCatch(st, state.g.hold, { crew: n, cap: c.food });
    if (took.ids.length) {
      if (state.removeFish) state.removeFish(took.ids); else state.g.hold = state.g.hold.filter((f) => !took.ids.includes(f.id));
      say(`The cook takes ${took.ids.length === 1 ? 'a fish' : took.ids.length + ' fish'} from the hold for the stores: ${took.days.toFixed(1)} more crew-days of food.`);
    }
    if (m) {
      const pts = rationFrom(st, m.food), md = M();
      if (pts > 0) { if (md && md.eat) md.eat({ food: pts, name: 'a ration from the stores' }); else m.food = Math.min(100, m.food + pts); }
      m.cask = Math.max(0, st.water * STORES.litresPerDay); mem.cask = m.cask;
    } else {
      const short = st.water <= 0 || st.food <= 0, was = v.morale;
      v.morale = stepMorale(v.morale, days, short);
      if (ran.water || ran.food) spendBuffs();
      if (was >= STORES.morale.low && v.morale < STORES.morale.low) say('The crew are hungry and thirsty, and their spirits are low. You tire sooner in the water until the stores are made up.');
    }
    // the reckoning: the log counts what she ran (the moving origin shifts mem.x and mem.z with her)
    const dx = boat.position.x - mem.x, dz = boat.position.z - mem.z; mem.x = boat.position.x; mem.z = boat.position.z;
    const run = Math.hypot(dx, dz); if (run < 5000) drStep(v.dr, run, up('logline'));   // (a jump is a teleport, not sailing)
    sight(v, now);
    // tell the player when the stores get worse
    const lv = storesLevel(st, n);
    for (const k of ['water', 'food']) if (st[k] <= 0 && !mem.out[k]) say(k === 'water' ? 'The water is gone.' + (m ? ' Thirst will tell soon.' : ' The crew are thirsty.') : 'The food is gone.' + (m ? ' Fish, or go hungry.' : ' Fish, and the cook will make the catch last.'));
    mem.out = { water: st.water <= 0, food: st.food <= 0 };
    if (lv === 1 && mem.level === 0) say(`Stores are running low: ${st.water.toFixed(1)} crew-days of water and ${st.food.toFixed(1)} of food for ${n} aboard.`);
    mem.level = lv;
    hud();
  }
  /** Normal: running out spends the good effects of the last meal (cooking.js buffs). */
  function spendBuffs() {
    const c = state.g.cook; if (!c || !c.buff) return;
    const now = nowOf(state.g); let lost = false;
    for (const k of ['main', 'side']) { const b = c.buff[k]; if (b && b.until > now) { b.until = now; lost = true; } }
    if (lost) say('Short rations: the good of your last meal is gone.');
  }
  /** A star sight in the sextant's ring (starnav.js) fixes the latitude, and with the chronometer the longitude too. */
  function sight(v, now) {
    const sn = getStarNav(); if (!sn || !sn.reading) return;
    fix(now);
  }
  function fix(now = sec()) {
    const v = V(); if (!v) return false;
    if (mem.v !== v) attach(v);
    if (now - v.dr.fixT < DR.every) return false;
    const C = up('chrono'); drFix(v.dr, C, v.seed >>> 0); v.dr.fixT = now;
    say(C ? `Star sight and the chronometer: your position is fixed to within ${(drError(v.dr) / 1000).toFixed(1)} km.` : 'Star sight: your latitude is fixed. Without a chronometer the longitude is still dead reckoning.');
    return true;
  }
  /** Normal, morale low: slower in the water, less breath. Off a voyage this returns every stat as it was. */
  if (state.stat) {
    const stat0 = state.stat.bind(state);
    state.stat = (name) => {
      const v = stat0(name), Vv = V();
      if (!Vv || survival() || !(Vv.morale < STORES.morale.low)) return v;
      return name === 'swimSpeed' ? v * STORES.slow.swim : name === 'breathSeconds' ? v * STORES.slow.breath : v;
    };
  }
  if (state.on) state.on('load', () => { mem.v = null; });
  onShift((dx, dz) => { mem.x -= dx; mem.z -= dz; }, 'voyage-stores');

  /** What the HUD shows: the stores for the crew, and with a log line the distance run and how good the reckoning is. */
  function view() {
    const v = V(); if (!v || !v.stores) return hostStores();
    const n = crew(), st = v.stores, L = up('logline');
    return { water: st.water, food: st.food, crew: n, days: daysLeft(st, n), level: storesLevel(st, n), morale: survival() ? null : v.morale, full: st.full || cap(),
      km: L ? v.dr.km : null, err: L ? drError(v.dr) : null };
  }
  function text() {
    const w = view(); if (!w) return '';
    let s = `Water ${w.water.toFixed(1)} and food ${w.food.toFixed(1)} crew-days for ${w.crew} aboard.`;
    if (w.km != null) s += ` Log ${w.km.toFixed(1)} km; the reckoning is good to about ${Math.max(0.1, w.err / 1000).toFixed(1)} km.`;
    return s;
  }
  function hud() {
    if (typeof document === 'undefined') return;
    if (!banner) { const root = document.querySelector('.twy-hud'); if (!root) return; banner = document.createElement('div'); banner.className = 'twy-chip twy-stores'; root.appendChild(banner); }
    const t = text(); if (banner.textContent !== t) banner.textContent = t;
    banner.style.display = t ? '' : 'none'; shown = !!t;
  }
  return {
    update, view, text, fix,
    get active() { return !!V(); },
    level() { const v = V(); return v && v.stores ? storesLevel(v.stores, crew()) : 0; },
    /** The dead-reckoning position { x, z, err, km } (the truth plus the error), or null off a voyage: for the world chart (worldchart.js). */
    reckoned() { const v = V(); if (!v || !v.dr) return null; return { x: boat.position.x + v.dr.ex, z: boat.position.z + v.dr.ez, err: drError(v.dr), km: v.dr.km }; },
    capacity: cap, crew,
  };
}
