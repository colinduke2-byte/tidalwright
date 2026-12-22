// Tidewright discovery hints (Phase 6, agent discover): small, one-time ways to find the Phase 6 features.
//
//   const tips = createTips({ state, player, boat, travel, outposts, busy });   // once, after those exist; busy(): a menu or panel is open
//   tips.update(dt)      once per frame while playing: the one-time toasts and the morning tip card
//   tipsOf(state)        state.g.tips with its defaults filled in (old saves have none): { seen: { flag: 1 }, outposts: { siteId: 1 }, card: { id: 1 }, cardDay: 0 }
//
// Nothing here nags: every toast is shown once (its flag is in state.g.tips.seen), the card shows one tip each morning until all
// of the player's mode tips have been seen, and a toast waits while a menu is open. The pure parts (tipsOf, cardTips, nextCardTip)
// run in node (tests/discover/rules.mjs). The map mark for outpost sites is drawn by outposts.js from tips.outposts.
import { MODES } from './modes.js';
import { keyText } from './controls-settings.js';
import { MOMENT_TOASTS } from './tips-text.js';   // Phase 14 (teach): the boat tips' words, kept apart so they are reviewed as text
export { MOMENT_TOASTS };   // "press E" in a tip reads the player's own key

export const TIPS = {
  seenR: 450,            // m: a boat or a player this close to an unbuilt outpost site has seen it, and the map marks it from then on
  graceS: 8,             // s of play after a load before a toast or the morning card may show
  cardFrom: 6.5,         // the morning card shows from this hour (the game starts at 07:00)
  cardS: 7, toastS: 6,   // s each stays up
  gap: 1.5,              // s between one toast and the next
};

/** One-time toasts: { title, line }. Plain sentences, sentence case. */
export const TOASTS = {
  outpost: { title: 'Outpost site', line: 'Marked on your map. Stand at it and press E to build a jetty, a hut and more.' },
  skipper: { title: 'A skipper can sail this route', line: 'Pause menu, Travel and crew: hire one for a route you have sailed.' },
};

/** Tips for the morning card, by game mode: the pause menu entries first, then the mode's own tips (modes.js). */
export const MENU_TIPS = [
  { id: 'crew', text: 'Pause menu, Travel and crew: hire a skipper for a route you have sailed, fast travel between outposts and hire hands.' },
  { id: 'skills', text: 'Pause menu, Skills: see what sailing, fishing, diving, cooking and spotting have taught you.' },
  { id: 'camera', text: 'Once you own a camera from the market, press 3 to take it in hand and click to raise it to your eye, anywhere, even under water. Photograph animals for Dr Quayle, and places for your album.' },
];
export function cardTips(modeId) {
  const m = MODES[modeId] || MODES.normal;
  return [...MENU_TIPS, ...(m.tips || []).map((text, i) => ({ id: `${m.id}:${i}`, text }))];
}
/** The next tip not yet seen, or null when all have been. */
export function nextCardTip(modeId, seen) {
  const s = seen || {};
  return cardTips(modeId).find((t) => !s[t.id]) || null;
}

/** True while the guided first hour (firsthour.js, state.g.firstHour) is running: its one line at a time is the only
 *  teaching on screen, so the toasts and the morning card wait until it is over, skipped or turned off. */
export function guiding(state) {
  const f = state && state.g && state.g.firstHour;
  return !!(f && typeof f === 'object' && f.choice === 'guided' && !f.done && !f.off);
}

/** state.g.tips, created or repaired in place (a save without it loads with the defaults). */
export function tipsOf(state) {
  const g = state.g; if (!g) return { seen: {}, outposts: {}, card: {}, cardDay: 0 };
  let t = g.tips; if (!t || typeof t !== 'object') t = g.tips = {};
  for (const k of ['seen', 'outposts', 'card']) if (!t[k] || typeof t[k] !== 'object' || Array.isArray(t[k])) t[k] = {};
  if (!Number.isFinite(t.cardDay)) t.cardDay = 0;
  return t;
}

/** The moments (Phase 14): watch.<name>() is a getter handed in by index.html; the tip fires the first time it is truthy.
 *  anchorDepth is not polled: it fires when boat.setAnchor refuses for depth (see createTips). */
export const MOMENTS = {
  shipwright: (w) => !!(w.yardOpen && w.yardOpen()),
  oars: (w) => !!(w.oarsOut && w.oarsOut()),
  vane: (w) => !!(w.vaneFitted && w.vaneFitted()),
  reef: (w) => /overpowered/i.test(String(w.sailHint ? w.sailHint() || '' : '')),
  chart: (w) => !!(w.chartOpen && w.chartOpen()),
  shipsBoat: (w) => !!(w.shipsBoatHint && w.shipsBoatHint()),
  cold: (w) => !!(w.coldMeter && w.coldMeter() > 0.05),
};

export function createTips({ state, player, boat, travel = null, outposts = null, busy = () => false, watch = {} }) {
  const doc = typeof document !== 'undefined' ? document : null;
  let toastEl = null, cardEl = null, toastT = 0, cardT = 0, gapT = 0, play = 0, tick = 0;
  const queue = [];
  if (doc) {
    const st = doc.createElement('style');
    st.textContent = `.tw-tip { position: fixed; left: 50%; z-index: 30; max-width: min(460px, 90vw); box-sizing: border-box; padding: 10px 16px; background: rgba(8, 22, 30, 0.88);
  color: #eaf7ff; border-radius: 10px; font: 13px/1.4 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; text-align: center; pointer-events: none;
  opacity: 0; transition: opacity 0.9s ease; box-shadow: 0 3px 14px rgba(0,0,0,0.25); }
.tw-tip.show { opacity: 1; transition: opacity 0.4s ease; }
.tw-tip-toast { top: calc(112px + env(safe-area-inset-top, 0px)); transform: translateX(-50%); }
.tw-tip-toast b { display: block; color: #ffd27a; font-size: 14px; }
.tw-tip-card { bottom: calc(76px + env(safe-area-inset-bottom, 0px)); transform: translateX(-50%); font-size: 12px; color: #cfe6f2; }
.tw-tip-card b { color: #8fe3ff; font-weight: 600; margin-right: 6px; }`;
    doc.head.appendChild(st);
    toastEl = doc.createElement('div'); toastEl.className = 'tw-tip tw-tip-toast'; toastEl.setAttribute('role', 'status'); doc.body.appendChild(toastEl);
    cardEl = doc.createElement('div'); cardEl.className = 'tw-tip tw-tip-card'; cardEl.setAttribute('role', 'status'); doc.body.appendChild(cardEl);
  }
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  /** A one-time toast: flag is its key in state.g.tips.seen. Returns false when it was shown before. */
  function once(flag, toast) {
    const T = tipsOf(state); if (T.seen[flag] || queue.some((q) => q.flag === flag)) return false;
    queue.push({ flag, ...toast }); return true;
  }
  // anchoring too deep: boat.setAnchor refuses, and that refusal is the moment (the tip is queued; the refusal line still shows)
  if (boat && typeof boat.setAnchor === 'function' && !boat.__tipsAnchor) {
    const set = boat.setAnchor.bind(boat); boat.__tipsAnchor = true;
    boat.setAnchor = (on) => { const r = set(on); if (on && r && r.ok === false && /Too deep/.test(r.text || '')) once('anchorDepth', MOMENT_TOASTS.anchorDepth); return r; };
  }
  function moments() {
    if (!state.g) return;
    for (const k of Object.keys(MOMENTS)) if (!tipsOf(state).seen[k] && MOMENTS[k](watch)) once(k, MOMENT_TOASTS[k]);
  }
  let mTick = 0;
  const seeIt = (flag) => { tipsOf(state).seen[flag] = 1; };

  // one thing at a time: a tip waits while a fish is on or the guided first hour is being offered
  const wait = () => busy() || !!(doc && doc.querySelector && doc.querySelector('.twfh-offer.on')) || globalThis.__tw?.fishing?.state === 'fight';
  function pump(dt) {
    if (toastT > 0) { toastT -= dt; if (toastT <= 0 && toastEl) { toastEl.classList.remove('show'); gapT = TIPS.gap; } }
    if (cardT > 0) { cardT -= dt; if (cardT <= 0 && cardEl) cardEl.classList.remove('show'); }
    if (gapT > 0) gapT -= dt;
    if (toastT <= 0 && gapT <= 0 && queue.length && !wait() && !guiding(state)) {
      const q = queue.shift(); seeIt(q.flag);
      if (toastEl) { toastEl.innerHTML = `<b>${esc(q.title)}</b>${esc(keyText(q.line))}`; toastEl.classList.add('show'); }
      toastT = TIPS.toastS;
    }
  }

  function morning() {
    const T = tipsOf(state);
    if (T.cardDay === state.g.day || state.hour() < TIPS.cardFrom || state.hour() > 12 || wait() || guiding(state) || toastT > 0 || queue.length) return;
    const mode = state.g.mode && state.g.mode.id || 'normal', tip = nextCardTip(mode, T.card);
    T.cardDay = state.g.day;                      // one look per morning, found or not
    if (!tip) return;
    T.card[tip.id] = 1;
    if (cardEl) { cardEl.innerHTML = `<b>Tip</b>${esc(keyText(tip.text))}`; cardEl.classList.add('show'); }
    cardT = TIPS.cardS;
  }

  function look() {
    const T = tipsOf(state);
    // outposts: an unbuilt site seen from near is marked on the map from then on (outposts.js draws it)
    if (outposts && outposts.sites) {
      const p = player.mode === 'helm' || player.mode === 'crew' ? boat.position : player.position;
      for (const s of outposts.sites) {
        if (T.outposts[s.id] || Math.hypot(p.x - s.x, p.z - s.z) > TIPS.seenR) continue;
        T.outposts[s.id] = 1; if (outposts.refreshMap) outposts.refreshMap();
        if (!outposts.built(s.id).length) once('outpost', TOASTS.outpost);
      }
    }
    // the hired skipper: after the first crossing between two islands the game knows a route
    if (travel && travel.routes && !T.seen.skipper && travel.routes().length) once('skipper', TOASTS.skipper);
    morning();
  }

  return {
    update(dt) {
      mTick -= dt; if (mTick <= 0) { mTick = 0.5; moments(); }   // also while a panel is open: the shipwright's panel is the moment
      if (busy()) { pump(dt); return; }
      play += dt; pump(dt);
      if (play < TIPS.graceS) return;
      tick -= dt; if (tick <= 0) { tick = 1; look(); }
    },
    once, seen: (flag) => !!tipsOf(state).seen[flag],
    reset() { play = 0; queue.length = 0; },
  };
}
