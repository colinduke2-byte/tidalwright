// Tidewright cold water and the drysuit (Phase 13 task 1.6; docs/PHASE13.md section 5).
//
// A region's `look.water.temp` (degrees C) sets how fast a swimmer or a diver chills. Home, the open sea and the far coral chain
// set none, so nothing here moves there: the meter stays at 0, player.chill stays null and player.js runs as before.
//
//   const cold = createCold({ state, player, modes, tier });   // index.html, once, after modes.js; tier: () => the boat's yard tier
//   cold.update(dt, t)          once a frame while the game runs (not while paused)
//   cold.meter                  0..1: how cold the player is (1: too cold to stay in)
//   cold.temp                   the water temperature here (degrees C), or null where the water does not chill
//   cold.drysuit                true when state.g.upgrades.drysuit is set (task 2.5 sells it at Ravenhithe)
//   cold.warm(amount)           a hot drink (task 2.5): takes `amount` (0..1) off the meter at once; returns the meter
//   (fires)                     the current package's town.fires [{ id, x, z, r, rate }] (regions/north/town.js, task 2.4) warm
//                               within r without any call; rate: how fast the meter empties there, per second (else 1 / warmSec)
//   cold.addWarmth(place)       a region's fire (systems ctx key `cold`): place { x, z, r, rate? } in the region's local metres, or a
//                               function (x, z) -> true where it is warm. Counts only while the region that added it is current.
//                               Returns a function that removes it (call it from the system's dispose).
//
// What the meter does, all in COLD below:
//   in the water   fills at 1 / fullSec a second at ref degrees (3 minutes at 4 degrees), 1 / suitSec with the drysuit (25 minutes),
//                  faster in colder water and slower in warmer, none at warmAt and above; survival mode fills it `survival` times faster
//   out of it      empties in drainSec (aboard or ashore), in warmSec by a stove (below deck on a boat with a galley stove or a
//                  cabin stove) or a region's fire (task 2.4: Ravenhithe's hall)
//   as it fills    breath and swim speed fall, to breathAtFull and swimAtFull when full (player.js reads player.chill)
//   full           the player is told once (TOO_COLD) and turned for the surface; no duck-dive until out of the water.
//                  It never hurts and never touches anything else in the save.
//
// Co-op: per player. Each client runs its own meter for its own player on its own save; nothing is sent.
// Save: state.g.cold = { meter } (written only once the meter has moved), and the suit in state.g.upgrades.drysuit (save-migrate.js
// keeps unknown upgrade keys). A missing or broken record reads as { meter: 0 } and no suit (cleanCold, hasDrysuit).
// tests/cold/cold-node.mjs checks all of this headless.
import { look as regionLook, current as regionPkg, REGION } from './region.js';
import { stationsOf } from './galley.js';

export const COLD = {
  ref: 4,               // degrees C the two times below are set at
  warmAt: 20,           // degrees C at or above which water does not chill
  coldest: -2,          // sea water freezes about here: colder numbers count as this
  fullSec: 180,         // seconds in the water at ref degrees from warm to full, without the drysuit
  suitSec: 1500,        // the same with the drysuit
  survival: 1.5,        // survival mode's share: the meter fills this many times faster
  drainSec: 150,        // seconds from full to empty out of the water
  warmSec: 30,          // the same by a stove or a fire
  breathAtFull: 0.6,    // breath lasts this share as long when the meter is full
  swimAtFull: 0.75,     // swim speed at a full meter
  clearAt: 0.8,         // the meter must fall below this before the too-cold sentence can be said again
};
export const TOO_COLD = 'You are too cold to stay in. Get out of the water and warm up.';

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const IN_WATER = { swim: 1, dive: 1 };

/** The water temperature of a region's look (degrees C), or null where the water does not chill (no number). */
export function waterTemp(look) {
  const t = look && look.water ? look.water.temp : undefined;
  return typeof t === 'number' && Number.isFinite(t) ? t : null;
}

/** How fast the meter fills, per second, in water of `temp` degrees (null: none). */
export function fillRate(temp, suit = false, survival = false) {
  if (temp === null || temp === undefined || !Number.isFinite(temp) || temp >= COLD.warmAt) return 0;
  const k = (COLD.warmAt - Math.max(COLD.coldest, temp)) / (COLD.warmAt - COLD.ref);
  return k / (suit ? COLD.suitSec : COLD.fullSec) * (survival ? COLD.survival : 1);
}

/** One step of the meter (pure). env: { inWater, temp, suit, survival, warm } -> the new meter. warm: true (a stove or a fire at
 *  1 / warmSec a second) or a rate per second; it counts only out of the water. */
export function stepMeter(meter, dt, env) {
  const m = clamp01(Number.isFinite(meter) ? meter : 0);
  if (!(dt > 0)) return m;
  if (env.inWater) {
    const r = fillRate(env.temp, env.suit, env.survival);
    if (r > 0) return clamp01(m + r * dt);
  }
  if (m <= 0) return 0;
  const base = 1 / COLD.drainSec, w = env.inWater || !env.warm ? 0 : env.warm === true ? 1 / COLD.warmSec : Number.isFinite(env.warm) ? env.warm : 0;
  return clamp01(m - dt * Math.max(base, w));
}

/** What the meter does to the body: { breath, swim } multipliers (1 at an empty meter). */
export function factors(meter) {
  const m = clamp01(Number.isFinite(meter) ? meter : 0);
  return { breath: 1 - (1 - COLD.breathAtFull) * m, swim: 1 - (1 - COLD.swimAtFull) * m };
}

/** A saved cold record, made safe: { meter } with the meter in 0..1. */
export function cleanCold(c) {
  const m = c && typeof c === 'object' && Number.isFinite(c.meter) ? clamp01(c.meter) : 0;
  return { meter: m };
}

/** Whether a save's player owns the drysuit (state.g.upgrades.drysuit, any truthy level). */
export function hasDrysuit(g) {
  return !!(g && g.upgrades && typeof g.upgrades === 'object' && g.upgrades.drysuit);
}

/** The warm-up rate of a fire record ({ x, z, r, rate? }) at x, z, or 0 outside it (a bad record: 0). */
export function fireRate(f, x, z) {
  if (!f || !Number.isFinite(f.x) || !Number.isFinite(f.z) || !(f.r > 0)) return 0;
  if ((x - f.x) ** 2 + (z - f.z) ** 2 > f.r * f.r) return 0;
  return Number.isFinite(f.rate) && f.rate > 0 ? f.rate : 1 / COLD.warmSec;
}

export function createCold({ state, player, modes = null, tier = null, look = regionLook, pkg = regionPkg, regionId = () => REGION.id } = {}) {
  const places = new Set();   // { region, test(x, z) }
  let said = false, lastT = 0;

  const meterOf = () => (state && state.g && state.g.cold ? cleanCold(state.g.cold).meter : 0);
  const survival = () => !!(modes && modes.isSurvival);
  const suit = () => hasDrysuit(state && state.g);
  const inWater = () => !!(player && IN_WATER[player.mode]);
  const byStove = () => {
    if (!player || !player.indoors) return false;
    try { return stationsOf(tier ? tier() : -1).includes('stove'); } catch (e) { return false; }
  };
  const fireAt = () => {   // the best warm-up rate here from a fire (0: none)
    const p = player && player.position, id = regionId();
    if (!p) return 0;
    let r = 0;
    for (const q of places) if (q.region === id) r = Math.max(r, q.rate(p.x, p.z));
    const P = pkg(), fires = P && P.town && Array.isArray(P.town.fires) ? P.town.fires : null;
    if (fires) for (const f of fires) r = Math.max(r, fireRate(f, p.x, p.z));
    return r;
  };
  const warmRate = () => Math.max(byStove() ? 1 / COLD.warmSec : 0, fireAt());

  // ---- the meter beside the breath bar (its own element; index.html's breath bar is untouched) ----
  const hud = (() => {
    if (typeof document === 'undefined' || !document.body) return null;
    if (!document.getElementById('cold-css')) {
      const st = document.createElement('style'); st.id = 'cold-css';
      st.textContent = `.tw-cold { position: fixed; left: calc(50% + min(130px, 25vw) + 18px); bottom: 76px; box-sizing: border-box; width: min(110px, calc(25vw - 26px)); padding: 7px 10px 8px;
  border-radius: 10px; background: rgba(8, 24, 40, 0.55); color: #dcecff; font: 13px/1.2 system-ui, sans-serif; pointer-events: none; z-index: 10; display: none; }
.tw-cold .bar { height: 8px; margin-top: 5px; border-radius: 4px; background: rgba(255,255,255,0.14); overflow: hidden; }
.tw-cold .bar i { display: block; height: 100%; width: 100%; background: #cfe2ff; transform-origin: 0 50%; transform: scaleX(0); border-radius: 4px; }
.tw-cold.full { color: #bfd8ff; animation: tw-pulse 0.8s ease-in-out infinite alternate; } .tw-cold.full .bar i { background: #9cc2ff; }`;
      document.head.appendChild(st);
    }
    const el = document.createElement('div'); el.className = 'tw-cold'; el.id = 'cold';
    el.setAttribute('role', 'meter'); el.setAttribute('aria-label', 'Cold'); el.setAttribute('aria-valuemin', '0'); el.setAttribute('aria-valuemax', '100');
    el.innerHTML = 'Cold<div class="bar"><i></i></div>';
    document.body.appendChild(el);
    return { el, fill: el.querySelector('i'), shown: false, val: '', full: false };
  })();
  function paint(m, full) {
    if (!hud) return;
    const show = m > 0.005;
    if (show !== hud.shown) { hud.shown = show; hud.el.style.display = show ? 'block' : 'none'; }
    if (!show) return;
    const v = m.toFixed(3);
    if (v !== hud.val) { hud.val = v; hud.fill.style.transform = `scaleX(${v})`; hud.el.setAttribute('aria-valuenow', String(Math.round(m * 100))); }
    if (full !== hud.full) { hud.full = full; hud.el.classList.toggle('full', full); }
  }

  const api = {
    get meter() { return meterOf(); },
    get temp() { return waterTemp(look()); },
    get drysuit() { return suit(); },
    get warmHere() { return warmRate() > 0; },

    update(dt, t = lastT + dt) {
      lastT = t;
      if (!state || !state.g) return;
      const m0 = meterOf(), wet = inWater(), temp = waterTemp(look());
      if (m0 <= 0 && (!wet || fillRate(temp) <= 0)) {   // the usual case everywhere but cold water: nothing to do, nothing written
        if (player && player.chill) player.chill = null;
        paint(0, false);
        return;
      }
      const m = stepMeter(m0, dt, { inWater: wet, temp, suit: suit(), survival: survival(), warm: wet ? 0 : warmRate() });
      state.g.cold = { meter: m };
      const full = wet && m >= 1;
      if (player) {
        if (m > 0) { const f = factors(wet ? m : 0); player.chill = { meter: m, breath: f.breath, swim: f.swim, full }; }
        else player.chill = null;
      }
      if (full && !said) { said = true; if (player && player.say) player.say(TOO_COLD, t); }
      if (m < COLD.clearAt) said = false;
      paint(m, full);
    },

    warm(amount) {
      const a = Number.isFinite(amount) ? Math.max(0, amount) : 0, m = clamp01(meterOf() - a);
      if (state && state.g && (state.g.cold || a > 0)) state.g.cold = { meter: m };
      if (m <= 0 && player) player.chill = null;
      return m;
    },

    addWarmth(place) {
      let rate = null;
      if (typeof place === 'function') rate = (x, z) => (place(x, z) ? 1 / COLD.warmSec : 0);
      else if (place && Number.isFinite(place.x) && Number.isFinite(place.z) && place.r > 0) rate = (x, z) => fireRate(place, x, z);
      if (!rate) return () => {};
      const q = { region: regionId(), rate };
      places.add(q);
      return () => { places.delete(q); };
    },
  };
  if (state && state.on) state.on('load', () => { said = false; if (player) player.chill = null; if (state.g && state.g.cold) state.g.cold = cleanCold(state.g.cold); });
  return api;
}
