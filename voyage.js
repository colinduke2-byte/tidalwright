// Tidewright: standing a watch, the passage mode of the open sea (Phase 11 task 3.1; docs/PHASE11.md section 4).
// With the wind vane or the course keeper steering, more than 3 km from land, deep water ahead and no storm, the player can stand
// a watch (the pause menu, or voyage.start()). While it runs the boat's physics is not stepped: she moves along the heading the vane
// holds at her measured passage speed (voyage-polars.json through voyage-rules.js, scaled for her sails, reefs, hull, bilge and the
// sea), and she and the game clock run 30 times faster. Land or shallow water ahead, a rogue sea, a waterspout or an encounter, a
// change in the weather, damage, low stores, a friend arriving or a key ends it, and the physics takes over from a steady state.
//
// const voyage = createVoyage({ state, boat, ocean, player, yard, world, weather, net, damage, encounters, chart, travel, menu,
//                               tierId, draught, islands, storesLow, polars })
//   Create it after travel.js: it wraps boat.update outermost. Hooks a node test (or another task) may pass:
//     tierId() -> 'sloop' ...      draught() -> m      islands() -> [{ x, z, r }] of the current region      storesLow() -> bool (task 3.3)
//   voyage.update(dt, t)   once per step after the boat has moved: the clock, the checks, the route log
//   voyage.start() / stop(why?, text?)   -> { ok, text };  voyage.canStart() -> { ok, text }; voyage.on; voyage.watch (the saved state)
//   voyage.cruiseSpeed()   m/s for the world chart's planner (worldchart.js cruiseSpeed hook): the polar over the reaching angles
//   voyage.polarNow()      { speed, lee, twa } for the boat as she is now;  voyage.key(code) a key press while on watch
//   Weather (task 3.2): a watch with a destination (g.voyage.dest, global metres, or a waypoint in the current region) gives the
//   weather its route (weather.setVoyage): route fronts and the ocean swell. g.voyage.route keeps that route for the voyage. With no
//   destination, or a waypoint in another region (its `at` is not known here yet), nothing is set. A front arriving ends the watch
//   through the weather check below (the sea worsening by PASSAGE.sigmaRise), as any change in the weather does.
// Save: the watch lives in state.g.voyage.watch (voyage-rules.js cleanWatch). With no voyage between regions under way, a watch makes
// g.voyage for its own time and puts it back to null when it ends. Off watch nothing here touches the boat: the trace is unchanged.
import POLARS from './voyage-polars.json' with { type: 'json' };
import { PASSAGE, polar, cruise, watchHeading, advance, landDistance, shoalAlong, interrupt, cleanWatch, wrapPi } from './voyage-rules.js';
import { islands as regionIslands, REGION } from './region.js';
import { ensureChart, openLeg, gameSecond } from './worldchart-rules.js';
import { DAY_SECONDS } from './state.js';
import { onShift, ORIGIN } from './origin.js';

const MENU_KEYS = new Set(['Escape', 'KeyP', 'KeyM', 'KeyJ', 'KeyI', 'Tab', 'KeyH', 'F2', 'F3', 'F9', 'ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight', 'AltLeft', 'AltRight', 'MetaLeft', 'MetaRight']);

export function createVoyage({ state, boat, ocean, player = null, yard = null, world = null, weather = null, net = null, damage = null, encounters = null,
  chart = null, travel = null, menu = null, tierId = () => 'sloop', draught = () => 1.2, islands = regionIslands, storesLow = () => false, polars = POLARS, factor = PASSAGE.factor } = {}) {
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

  // ---- the watch ----
  const run = { on: false, W: null, p: { x: 0, z: 0, v: 0 }, sigma0: 0, peers0: 0, hit0: null, enc0: new Set(), checkT: 0, key: false, made: false, why: null };
  const V = () => state.g.voyage;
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
      storesLow: !!storesLow(), speed: run.on ? Math.max(run.p.v, polarFor(wrapPi(w.dir + Math.PI - hd), w.speed).speed) : polarFor(wrapPi(w.dir + Math.PI - hd), w.speed).speed,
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
    if (!resumed && chart && chart.beginLeg && !openLeg(ensureChart(state.g))) { try { chart.beginLeg({ from: REGION.pkg ? REGION.pkg.name : REGION.id, to: 'the open sea' }); W.leg = true; } catch (e) { W.leg = false; } }
    if (chart && chart.recordPoint) chart.recordPoint();
    if (travel) travel.pace = factor;   // travel.js counts a route sailed under a watch in game seconds
    syncMenu(); showBanner(true);
  }
  function start() {
    const c = canStart(); if (!c.ok) { say(c.text); return c; }
    const P = pilot(), w = windNow(clockT);
    const W = { on: true, compass: !!P.compass, twa: P.compass ? wrapPi(w.dir + Math.PI - P.hdg) : P.twa, hdg: P.compass ? P.hdg : watchHeading(P, w.dir), v: Math.max(0, boat.speed), km: 0, t0: gameSecond(state.g), leg: false, made: false };
    begin(W);
    const text = `You stand a watch. Time runs ${factor} times faster. Any key takes the helm back.`;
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
    if (W.leg && chart && chart.endLeg) { try { chart.endLeg({ hrs: Math.round((gameSecond(state.g) - W.t0) / (DAY_SECONDS / 24) * 10) / 10 }); } catch (e) { /* the log is a record only */ } }
    const v = V();
    if (v) { v.legKm = Math.round(((v.legKm || 0) + W.km) * 100) / 100; if (W.made) state.g.voyage = null; else v.watch = null; }
    syncWeather();   // a voyage made for this watch is over: no fronts, no swell
    syncMenu(); showBanner(false);
    if (text !== null) say(text || 'You take the helm. The watch is over.');
    return { ok: true, why, text };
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

  // ---- per step: the clock, the checks, the log ----
  function update(dt, t) {
    clockT = t;
    if (!run.on) return;
    if (state.paused) return;
    state.advanceTime(dt * (factor - 1));   // index.html has moved the clock on by dt already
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
    return true;
  }
  if (state.on) state.on('load', () => { resume(); syncWeather(); });   // (a voyage under way between watches keeps its fronts)

  // ---- the pause menu entry and the banner ----
  const extra = { label: 'Stand a watch', sub: `The vane holds her course and time runs ${factor} times faster`, run: () => { if (menu && menu.close) menu.close(); setTimeout(() => (run.on ? stop('key') : start()), 0); } };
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
    banner.textContent = `On watch: time runs ${factor} times faster. Any key takes the helm.`;
    banner.style.display = on ? 'block' : 'none';
  }
  // a one-time tip: the first time the vane steers her on open water
  function tip(dt, t) {
    if (told || run.on || !pilot() || !pilot().on || !aboard()) return;
    if ((tipT -= dt) > 0) return; tipT = 2;
    if (canStart().ok) { told = true; say('Open water, and the vane has her. You can stand a watch from the pause menu.'); }
  }

  return {
    update(dt, t) { if (!run.on) { clockT = t; if (!state.paused) tip(dt, t); return; } update(dt, t); },
    start, stop, canStart, cruiseSpeed, polarNow, polar: polarFor, key, resume,
    syncWeather, destination,
    get on() { return run.on; }, get watch() { return run.on ? run.W : null; }, get lastWhy() { return run.why; },
    debug: { run, conditions },
  };
}
