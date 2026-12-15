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
//   destination, or a waypoint in another region (its `at` is not known here yet), nothing is set. A front arriving ends the watch
//   through the weather check below (the sea worsening by PASSAGE.sigmaRise), as any change in the weather does.
// The stores (task 3.3, stores-rules.js): createStores below keeps g.voyage.stores = { water, food } in crew-days on a voyage between
// regions, and the morale and the dead reckoning beside them. createVoyage makes one unless it is given `stores`; its storesLow()
// is then real: a watch ends when the stores fall from enough to low, or from low to out. A watch's own short-lived g.voyage (one
// it made in the home sea, with no voyage under way) carries no stores, so home play is as before.
//   stores.update()  once per step (createVoyage.update calls it)    stores.active / view() / level() / reckoned() / fix()
// Landfall (voyage-rules.js isLandfall): a voyage between regions that has been out on the open sea (g.voyage.sea) is over once the boat
// lies anchored, moored or beached near an island of a content region (inside its ring). The watch, if any, ends; the route log's leg
// is closed and named for the landfall; the stores stop (g.voyage = null); the log is kept. The watches of one voyage are one leg in
// the route log: a watch stood again on the same voyage (a tack, a squall) carries on the leg the last one closed.
// Save: the watch lives in state.g.voyage.watch (voyage-rules.js cleanWatch). With no voyage between regions under way, a watch makes
// g.voyage for its own time and puts it back to null when it ends. Off watch nothing here touches the boat: the trace is unchanged.
import POLARS from './voyage-polars.json' with { type: 'json' };
import { PASSAGE, polar, cruise, watchHeading, advance, landDistance, shoalAlong, interrupt, cleanWatch, wrapPi, isLandfall } from './voyage-rules.js';
import { islands as regionIslands, REGION } from './region.js';
import { ensureChart, openLeg, reopenLeg, gameSecond } from './worldchart-rules.js';
import { DAY_SECONDS } from './state.js';
import { onShift, ORIGIN } from './origin.js';
import { STORES, DAY, voyageStores, cleanStores, capacity, provision, consume, daysLeft, storesLevel, stowCatch, stepMorale, rationFrom,
  DR, cleanDr, drStep, drFix, drError } from './stores-rules.js';
import { litresFor } from './modes.js';
import { nowOf } from './cooking.js';
import { getStarNav } from './starnav.js';
import { guided, noteHeld } from './hour-flag.js';   // the guided first hour: the stores say nothing while it runs

const MENU_KEYS = new Set(['Escape', 'KeyP', 'KeyM', 'KeyJ', 'KeyI', 'Tab', 'KeyH', 'F2', 'F3', 'F9', 'ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight', 'AltLeft', 'AltRight', 'MetaLeft', 'MetaRight']);

export function createVoyage({ state, boat, ocean, player = null, yard = null, world = null, weather = null, net = null, damage = null, encounters = null,
  chart = null, travel = null, menu = null, tierId = () => 'sloop', draught = () => 1.2, islands = regionIslands, storesLow = null, polars = POLARS, factor = PASSAGE.factor,
  modes = null, stores = null } = {}) {
  const say = (text) => { if (!text) return; if (player && player.say) player.say(text); else if (state.emit) state.emit('message', text); };
  const pilot = () => (yard && yard.pilot) || null;
  const aboard = () => !player || player.mode === 'helm' || player.mode === 'crew';
  const mine = () => !yard || !yard.shown || !yard.record || yard.shown === yard.record;
  const peerCount = () => (net && net.peers ? net.peers().length : 0);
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
    if (!isXZ(wp) || (wp.region && wp.region !== REGION.id)) return null;   // another region's harbour: skipped (see above)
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
  const S = stores || createStores({ state, boat, player, yard, modes, travel, tierId });
  // ---- the watch ----
  const run = { on: false, W: null, p: { x: 0, z: 0, v: 0 }, sigma0: 0, peers0: 0, hit0: null, enc0: new Set(), checkT: 0, key: false, made: false, why: null, stores0: 0 };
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
      vane: !!(P && P.on), anchored: !!boat.anchored, guestJoined: !start && peerCount() > run.peers0,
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
    run.sigma0 = sigmaAt(run.p.x, run.p.z); run.peers0 = peerCount(); run.hit0 = damage ? damage.lastHit : null;
    run.enc0 = new Set(encounters && encounters.active ? encounters.active : []);   // a new one ends the watch
    if (!state.g.voyage) { state.g.voyage = { from: REGION.id, to: null, seed: (state.g.day * 7919 + Math.floor(state.g.time)) >>> 0, day0: state.g.day, stores: null, legKm: 0 }; W.made = true; }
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
    if (v) { v.legKm = Math.round(((v.legKm || 0) + W.km) * 100) / 100; if (W.made) state.g.voyage = null; else v.watch = null; }
    syncWeather();   // a voyage made for this watch is over: no fronts, no swell
    syncMenu(); showBanner(false);
    if (text !== null) say(text || 'You take the helm. The watch is over.');
    return { ok: true, why, text };
  }

  // ---- landfall: the end of a voyage between regions ----
  let landT = 0;
  function landfallCheck(dt) {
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
    state.g.voyage = null; landT = 0;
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
    if (!run.on || MENU_KEYS.has(code) || /^F\d+$/.test(code)) return false;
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
  function syncMenu() {
    if (!menu || !Array.isArray(menu.extras)) return;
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
    update(dt, t) { S.update(); landfallCheck(dt); if (!run.on) { clockT = t; if (!state.paused) tip(dt, t); return; } update(dt, t); },
    start, stop, canStart, cruiseSpeed, polarNow, polar: polarFor, key, resume, stores: S,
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
export function createStores({ state, boat, player = null, yard = null, modes = null, travel = null, tierId = () => 'sloop' } = {}) {
  const say = (text) => { if (!text || guided()) { if (text) noteHeld('stores'); return; } if (player && player.say) player.say(text); else if (state.emit) state.emit('message', text); };
  const M = () => modes || (typeof window !== 'undefined' && window.__tw && window.__tw.modes) || null;
  const survival = () => !!(state.g.mode && state.g.mode.id === 'survival');
  const V = () => { const v = state.g && state.g.voyage; return v && typeof v === 'object' && !(v.watch && v.watch.made) ? v : null; };
  const up = (k) => (yard && yard.record && yard.record.up && (!yard.shown || yard.shown === yard.record) ? yard.record.up[k] | 0 : 0);
  const hands = () => { try { const r = travel && travel.roster; return r && r.list ? r.list().length : 0; } catch (e) { return 0; } };
  const crew = () => 1 + hands();
  const litres = () => { const m = M(); return m && Number.isFinite(m.capacity) ? m.capacity : litresFor(tierId()); };
  const cap = () => capacity({ boatId: tierId(), litres: litres(), holdLv: up('hold') });
  const sec = () => (state.g.day | 0) * DAY + (state.g.time || 0);
  const mem = { v: null, t: null, x: 0, z: 0, cask: null, level: 0, out: { water: false, food: false } };
  let banner = null;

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
    if (!v) { if (mem.v) { mem.v = null; hud(); } return; }   // (the voyage is over: the stores' line goes)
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
    const v = V(); if (!v || !v.stores) return null;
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
    banner.style.display = t ? '' : 'none';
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
