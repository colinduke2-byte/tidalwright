// Tidewright tides (Phase 4, agent T): a gentle tide clock, in metres of the tide table. The sea itself moves by a share of it
// (sealevel.js, fed once a frame by index.html). The table is read by the places that care about it (the tide-gate cave at
// Gullhaven), by fishing (a bite bonus at the turn of the tide) and by the HUD line under the compass.
//
//   T = game hours since day 1, 00:00            seaHours(state) gives it for the running game
//   tideHeight(T) -> metres (about -1.15 .. 1.15)  0 is the mean sea level the ocean draws
//   tidePhase(T)  -> 0..1                         0 low water, 0.25 rising (flood), 0.5 high water, 0.75 falling (ebb)
//   tideRange(T)  -> amplitude in metres            spring tides (new and full moon) about 1.15 m, neaps about 0.6 m
//   tideTurn(T)   -> 0..1                         1 at slack water (high or low), 0 at mid tide
//   nextTide(T)   -> { kind: 'low' | 'high', inHours }
//   createTides({ state, hidden? }) -> { height(T?), phase(T?), range(T?), turn(T?), next(T?), now(), text(),
//                                       biteSpeed(x, z), update(dt), el }
//     T defaults to the running game's time. text() is the HUD line ("Low tide in 2 h", "High water now").
//     biteSpeed(x, z) multiplies the mean wait for a bite: 0.78 at the turn of the tide near land, 1 at mid tide or far
//     out at sea. It has the shape of fishing.js BITE_HOOKS.speed, so the fishing agents can chain it.
// The moon phase comes from rarity.js (state.g.moon wins when set), so spring and neap tides follow the same moon.
import { moonPhase } from './rarity.js';
import { islandNear } from './region.js';   // Phase 11 (2.5): the current region's layout (region.js; the atlas itself at home)

export const TIDE_PERIOD = 12.42;          // hours from one high water to the next: two tides a day, about 50 minutes later each day
const TIDE_T0 = 3.1;                       // the first low water of day 1 is at about 03:06
const SPRING = 1.15, NEAP = 0.6;           // amplitude in metres
const TAU = Math.PI * 2;

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

let MOON_OVERRIDE = null;   // createTides sets this from state.g.moon
/** Moon phase 0..1 at game hour T (0 new, 0.5 full). */
export function moonAt(T) { if (MOON_OVERRIDE != null) return MOON_OVERRIDE; const day = Math.floor(T / 24) + 1; return moonPhase(day, (T - (day - 1) * 24) / 24); }
/** Tide amplitude (m): springs at new and full moon, neaps at the quarters. */
export function tideRange(T) { const m = moonAt(T); return NEAP + (SPRING - NEAP) * (0.5 + 0.5 * Math.cos(m * 2 * TAU)); }
export function tidePhase(T) { const p = (T - TIDE_T0) / TIDE_PERIOD; return p - Math.floor(p); }
export function tideHeight(T) { return -tideRange(T) * Math.cos(tidePhase(T) * TAU); }
/** 1 at slack water (the turn of the tide), 0 when the tide runs hardest. */
export function tideTurn(T) { return Math.abs(Math.cos(tidePhase(T) * TAU)) ** 3; }
export function nextTide(T) {
  const p = tidePhase(T);
  return p < 0.5 ? { kind: 'high', inHours: (0.5 - p) * TIDE_PERIOD } : { kind: 'low', inHours: (1 - p) * TIDE_PERIOD };
}
/** Hours until the tide height next drops below `level` (0 if it is below now). */
export function hoursUntilBelow(T, level, step = 1 / 12) {
  for (let h = 0; h < TIDE_PERIOD * 1.2; h += step) if (tideHeight(T + h) < level) return h;
  return TIDE_PERIOD;
}
export function gameHours(state) { const g = state.g; return ((g.day || 1) - 1) * 24 + state.hour(); }
/** The hour the SEA goes by. The tide moves on from day to day, and a co-op guest keeps its own save's day number, so in co-op everyone reads the
 *  table on the host's day: seaDay.of(day, time) is net.js sharedDay, set by index.html. gameHours stays the player's own calendar (what a save keeps). */
export const seaDay = { of: null };
export function seaHours(state) { const g = state.g; return ((seaDay.of ? seaDay.of(g.day || 1, g.time) : g.day || 1) - 1) * 24 + state.hour(); }

function fmtIn(h) {
  if (h < 0.75) return `${Math.max(5, Math.round(h * 60 / 5) * 5)} min`;
  const r = Math.round(h * 2) / 2;
  return `${r % 1 ? r.toFixed(1) : r} h`;
}
/** The HUD line for game hour T. */
export function tideText(T) {
  const p = tidePhase(T), n = nextTide(T), prev = n.kind === 'high' ? 'Low' : 'High';
  const since = (n.kind === 'high' ? p : p - 0.5) * TIDE_PERIOD;   // hours since the last turn
  if (since < 0.4) return `${prev} water now · the tide is turning`;
  if (n.inHours < 0.4) return `${n.kind === 'low' ? 'Low' : 'High'} water now · the tide is turning`;
  const range = tideRange(T), kind = range > 1.0 ? 'Spring tide · ' : range < 0.72 ? 'Neap tide · ' : '';
  return `${kind}${n.kind === 'low' ? 'Low' : 'High'} tide in ${fmtIn(n.inHours)}`;
}

const CSS = `
.tw-tide { position: fixed; left: 50%; top: calc(max(8px, env(safe-area-inset-top)) + 66px); transform: translateX(-50%); z-index: 10;
  pointer-events: none; background: rgba(8,30,46,0.55); color: #a9cbe0; border-radius: 9px; padding: 3px 10px 4px;
  font: 500 12px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; white-space: nowrap; transition: opacity .25s; }
.tw-tide.off { opacity: 0; }
.tw-tide.below { top: calc(max(8px, env(safe-area-inset-top)) + 104px); }   /* under the sail hint while it shows */
.tw-tide b { color: #eaf7ff; font-weight: 600; }
`;

export function createTides({ state, hidden = () => false, document: doc = globalThis.document } = {}) {
  let el = null;
  if (doc) {
    const st = doc.createElement('style'); st.textContent = CSS; doc.head.appendChild(st);
    el = doc.createElement('div'); el.className = 'tw-tide off'; el.setAttribute('role', 'status'); el.setAttribute('aria-label', 'Tide');
    doc.body.appendChild(el);
  }
  const now = () => { const g = state.g; MOON_OVERRIDE = Number.isFinite(g.moon) ? g.moon : null; return seaHours(state); };
  let shown = '', off = true, acc = 1, below = false, hintEl;
  const api = {
    el,
    now,
    height: (T = now()) => tideHeight(T),
    phase: (T = now()) => tidePhase(T),
    range: (T = now()) => tideRange(T),
    turn: (T = now()) => tideTurn(T),
    next: (T = now()) => nextTide(T),
    text: (T = now()) => tideText(T),
    /** Multiplier for the mean wait for a bite (fishing.js BITE_HOOKS.speed shape): faster at the turn near land. */
    biteSpeed(x, z) {
      const T = now(), k = tideTurn(T), near = 1 - sm(300, 1500, islandNear(x, z).dist);
      return 1 - 0.22 * k * near;
    },
    update(dt) {
      if (!el) return;
      acc += dt;
      const hide = !!hidden() || !!state.paused;
      if (hide !== off) { off = hide; el.classList.toggle('off', off); }
      if (off) return;
      if (hintEl === undefined) hintEl = doc.getElementById('sailHint');
      const b = !!(hintEl && hintEl.textContent);
      if (b !== below) { below = b; el.classList.toggle('below', b); }
      if (acc < 0.5) return;
      acc = 0;
      const t = tideText(now());
      if (t !== shown) { shown = t; el.textContent = t; }
    },
  };
  return api;
}
