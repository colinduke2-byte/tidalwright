// Tidewright difficulty helpers (Phase 9, wave 3): aim assist, easier fish fights, longer breath and auto-trim.
//
// Four switches, all off by default. They are the player's own choice, kept in localStorage under ASSIST_STORAGE (apart from
// the game save, like the keys and the accessibility options), so they hold for every game on this computer and each player in
// co-op keeps their own. Two places show them:
//   Settings: a "Helpers" section of its own in the settings panel (settings.js #twgPanel), next to Accessibility and Keys.
//   New game: a "Helpers for a new game" button on the title screen (a menu.js extra) that opens Settings at that section.
//
// What each one does, through a small hook in the module that owns the feature (with a helper off its hook is a no-op):
//   aim     player.js reads player.aimAssist { cone, ray, pad }: the spear locks on to a fish farther from the aim, and a locked
//           fish is hit a little wider. Off: player.aimAssist is null and player.js uses its own ASSIST_RAY and ASSIST_CONE.
//   fight   fight.js EASE { line, tire, hook, snap }: the line acts stronger, a fish tires sooner, the hook stays in better and
//           a line over the limit takes longer to part. Off: every factor is 1.
//   breath  player.breathSeconds (set by discoveries.js) is wrapped: breath under water lasts ASSIST.breath times as long. The
//           free-dive depth gauge (bluewater.js) reads the same function, so it agrees.
//   trim    shipyard.js reads boat.assistTrim: when you sail alone the sheets trim themselves as with the best winch. Hand
//           trimming still works (ocean.js auto-trims only while the trim keys are up). In co-op the crew rules (crew.js) apply.
//
//   import { createAssist } from './assist.js';
//   const assist = createAssist({ player, boat, menu, state });   // after createDiscoveries (it wraps player.breathSeconds)
//   assist.options -> { aim, fight, breath, trim };  assist.set({ aim: true, ... }) (saved);  assist.reset()
//
// Pure parts (ASSIST, HELPERS, readAssist, applyAssist) are safe to import from node; the DOM is only touched in createAssist.
import { EASE } from './fight.js';

// ───────────────────────────── the numbers (tune here) ─────────────────────────────
export const ASSIST = {
  // aim assist: lock a fish within this many metres of the aim ray or this many radians of the aim line (player.js without the
  // helper: 0.9 m and 0.13 rad, about 7.5 degrees), and widen the hit on the locked fish by pad metres
  aim: { ray: 1.6, cone: 0.26, pad: 0.15 },
  // easier fish fights (fight.js EASE): line acts this much stronger, a fish tires in this share of the time, the hook works
  // loose at this share of the rate, a line over the limit lasts this many times as long before it parts
  // (node sim, tests/assist/assist-node.mjs: an angler who just holds the reel lands every fish to 25 kg instead of few over 12 kg,
  // while a 60 kg fish still gets away about half the time)
  fight: { line: 1.2, tire: 0.75, hook: 0.6, snap: 1.3 },
  breath: 1.5,   // longer breath: seconds of breath under water times this
};
export const ASSIST_STORAGE = 'tidewright.assist.v1';
export const ASSIST_DEFAULTS = { aim: false, fight: false, breath: false, trim: false };

/** The four helpers, in the order Settings shows them. */
export const HELPERS = [
  { id: 'aim', name: 'Aim assist', note: 'The spear locks on to fish farther from where you aim, and a fish you are locked on to is easier to hit.' },
  { id: 'fight', name: 'Easier fish fights', note: 'A hooked fish tires sooner, the line takes more strain before it breaks, and the hook holds better.' },
  { id: 'breath', name: 'Longer breath', note: 'Your breath lasts half as long again under water.' },
  { id: 'trim', name: 'Auto-trim', note: 'The sails trim themselves while you sail alone, as with the best winch. You can still trim by hand.' },
];

/** Read the saved choices: unknown fields are dropped, anything but true is off. */
export function readAssist(storage) {
  const o = { ...ASSIST_DEFAULTS };
  try {
    const raw = storage && storage.getItem(ASSIST_STORAGE), v = raw ? JSON.parse(raw) : null;
    if (v && typeof v === 'object') for (const k of Object.keys(ASSIST_DEFAULTS)) o[k] = v[k] === true;
  } catch (e) { /* storage blocked or a broken entry: all off */ }
  return o;
}

/** Put the choices into the hooks. player / boat may be null (tests). The breath factor is returned for the wrapper. */
export function applyAssist(o, { player = null, boat = null, ease = EASE } = {}) {
  if (player) player.aimAssist = o.aim ? ASSIST.aim : null;
  const F = ASSIST.fight;
  ease.line = o.fight ? F.line : 1; ease.tire = o.fight ? F.tire : 1; ease.hook = o.fight ? F.hook : 1; ease.snap = o.fight ? F.snap : 1;
  if (boat) boat.assistTrim = !!o.trim;
  return o.breath ? ASSIST.breath : 1;
}

/** One line for the title button: which helpers are on. */
export function assistSummary(o) {
  const on = HELPERS.filter((h) => o[h.id]).map((h) => h.name.toLowerCase());
  if (!on.length) return 'All off';
  const s = on.length === 1 ? on[0] : on.slice(0, -1).join(', ') + ' and ' + on[on.length - 1];
  return 'On: ' + s;
}

const CSS = `
.twas-sec .twas-btn { margin-top: 10px; width: 100%; padding: 5px 8px; border-radius: 6px; border: 1px solid rgba(255,255,255,0.22); background: rgba(255,255,255,0.08); color: #eaf7ff; font: inherit; cursor: pointer; }
.twas-sec .twas-btn:hover { border-color: #ffd27a; }
.twas-sec.twas-flash h3 { color: #ffd27a; }
`;

export function createAssist({ player = null, boat = null, menu = null, state = null, storage = null, panelId = 'twgPanel' } = {}) {
  const hasDoc = typeof document !== 'undefined';
  const store = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
  const opts = readAssist(store);
  let breathK = 1;
  const save = () => { try { store && store.setItem(ASSIST_STORAGE, JSON.stringify(opts)); } catch (e) { /* storage blocked */ } };
  const listeners = new Set();
  function apply() {
    breathK = applyAssist(opts, { player, boat }); sync();
    if (menu && menu.view === 'title' && menu.refresh) menu.refresh();   // (not in the settings view: a redraw there takes the focus off the panel)
    for (const f of listeners) f({ ...opts });
  }

  // longer breath: wrap the breath the game already works out (gear, training, food, Survival meters)
  if (player) {
    const base = typeof player.breathSeconds === 'function' ? player.breathSeconds
      : () => (state && state.stat ? (state.stat('breathSeconds') ?? 45) : 45);
    player.breathSeconds = () => base() * breathK;
  }

  // ---- Settings: a section of its own in the settings panel
  let sec = null;
  function build() {
    if (!hasDoc) return false;
    const panel = document.getElementById(panelId); if (!panel || sec) return !!sec;
    const style = document.createElement('style'); style.textContent = CSS; document.head.appendChild(style);
    sec = document.createElement('div'); sec.className = 'twas-sec'; sec.id = 'twasSec';
    sec.innerHTML = `<h3 id="twasH" tabindex="-1">Helpers</h3>
      <p class="twg-note">Make spearfishing, fish fights, diving and sailing easier. They work in every game on this computer and can be changed at any time.</p>
      ${HELPERS.map((h) => `<div class="twg-row"><label for="twas-${h.id}">${h.name}</label><input id="twas-${h.id}" type="checkbox" data-id="${h.id}">
        <div class="twg-note twg-full">${h.note}</div></div>`).join('')}
      <button type="button" class="twas-btn" id="twasOff">Turn all helpers off</button>`;
    const before = panel.querySelector('.twset-sec');   // ahead of Accessibility and the long Keys list (controls-settings.js), after Sound
    if (before) panel.insertBefore(sec, before); else panel.appendChild(sec);
    sec.addEventListener('change', (e) => {
      const id = e.target && e.target.dataset ? e.target.dataset.id : null;
      if (!id || !(id in ASSIST_DEFAULTS)) return;
      opts[id] = !!e.target.checked; save(); apply();
      if (e.target.blur) e.target.blur();   // hand the keyboard back to the game
    });
    sec.querySelector('#twasOff').addEventListener('click', () => api.reset());
    sync();
    return true;
  }
  function sync() {
    if (!sec) return;
    for (const h of HELPERS) { const c = sec.querySelector('#twas-' + h.id); if (c) c.checked = !!opts[h.id]; }
  }
  if (hasDoc && !build()) { const o = new MutationObserver(() => { if (build()) o.disconnect(); }); o.observe(document.body, { childList: true, subtree: true }); }

  // ---- New game: a title-screen button that opens Settings at the Helpers section
  const extra = {
    get label() { return 'Helpers for a new game'; },
    get sub() { return assistSummary(opts); },
    show: (view) => view === 'title',
    run() {
      if (!menu) return;
      menu.act('settings');
      if (!build() || !sec) return;
      sec.scrollIntoView({ block: 'start' });
      sec.classList.add('twas-flash'); setTimeout(() => sec && sec.classList.remove('twas-flash'), 1600);
      const h = sec.querySelector('#twasH'); if (h) h.focus({ preventScroll: true });   // the heading, not a switch: a Space still held could tick it
    },
  };
  if (menu && Array.isArray(menu.extras)) { menu.extras.push(extra); if (menu.refresh) menu.refresh(); }

  const api = {
    get options() { return { ...opts }; },
    /** Set any of the four from code (tests and other screens); saved like the switches. */
    set(o = {}) { for (const k of Object.keys(ASSIST_DEFAULTS)) if (typeof o[k] === 'boolean') opts[k] = o[k]; save(); apply(); },
    reset() { Object.assign(opts, ASSIST_DEFAULTS); save(); apply(); },
    get breathK() { return breathK; },
    subscribe(f) { listeners.add(f); return () => listeners.delete(f); },
    get section() { return sec; },
    extra,
  };
  breathK = applyAssist(opts, { player, boat });
  if (typeof window !== 'undefined' && window.__tw) window.__tw.assist = api;
  return api;
}
