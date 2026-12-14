// Tidewright: key rebinding and accessibility options.
//
// Keys. Every key in the Controls table can be moved to another key in Settings (Keys). The bindings live in localStorage
// under their own key (KEYS_STORAGE), apart from the game save. A bad or missing entry falls back to the default key.
//
// How the game sees a moved key. The game's thirty-odd input sites check the default key codes (KeyX for the anchor and so
// on). This module is imported first in index.html, so its window capture listeners run before every other key listener:
// a press on a moved key is stopped and sent on again as the same event carrying the action's default code, and a press on
// a default key whose action has moved elsewhere is dropped. So after this layer an event for an action always carries that
// action's default code, wherever it is read. With the default keys nothing is touched at all.
//
//   import { keyFor, keyLabel, isAction, held, bindings } from './controls-settings.js';
//   keyFor('anchor')          -> 'KeyX' (the physical key the player has chosen; for hints and display)
//   keyLabel('anchor')        -> 'X'
//   isAction(event, 'anchor') -> true for a keydown or keyup meant for that action (use this in new code, not e.code)
//   held(keys, 'forward')     -> true while that action's key is down, for a Set of codes like index.html's `keys`
//   bindings                  -> get, set, reset, resetAll, clashes, subscribe (see createBindings)
//
// Accessibility (Settings, Accessibility): mouse sensitivity and invert Y (kept by camera.js, also used by photocam.js),
// larger text (HUD and panels at 100, 125 or 150 percent), captions for town voice lines (barks.js), and colour-blind-safe
// map markers (map.js). Kept in localStorage under ACCESS_STORAGE; every option applies at once.
//
// This file imports nothing from the game on purpose: it must be evaluated before any module that adds a key listener.

export const TUNING = {
  captionSeconds: 6,          // how long a caption stays up
  captionMax: 3,              // captions shown at once (the oldest goes first)
  textSizes: [1, 1.25, 1.5],  // the Larger text choices
  menuZoomWithText: true,     // the pause menu column grows with the text size too
};
export const KEYS_STORAGE = 'tidewright.keys.v1';
export const ACCESS_STORAGE = 'tidewright.access.v1';

// ---------------------------------------------------------------------------------------------------------------------------
// The actions. def: the default code (the one the game's input sites check). fixed: extra keys that always work and cannot
// be changed (shown beside the key). One action per default key: a key that does different things in different places
// (E, Space, G) is one action, so it moves as one.
export const ACTIONS = [
  { id: 'forward', group: 'Moving', name: 'Forward: walk, swim or row. At the helm, trim the sails', def: 'KeyW', fixed: ['ArrowUp'] },
  { id: 'back', group: 'Moving', name: 'Back: walk, swim or row. At the helm, trim the sails the other way', def: 'KeyS', fixed: ['ArrowDown'] },
  { id: 'left', group: 'Moving', name: 'Left. At the helm, steer left', def: 'KeyA', fixed: ['ArrowLeft'] },
  { id: 'right', group: 'Moving', name: 'Right. At the helm, steer right', def: 'KeyD', fixed: ['ArrowRight'] },
  { id: 'sprint', group: 'Moving', name: 'Run ashore, swim faster', def: 'ShiftLeft', fixed: ['ShiftRight'] },
  { id: 'jump', group: 'Moving', name: 'Jump, swim up while diving, or the underwater view at the helm', def: 'Space' },
  { id: 'dive', group: 'Moving', name: 'Dive, and keep going down', def: 'KeyC' },
  { id: 'interact', group: 'Moving', name: 'Use what is nearby: board, take the helm, talk, pick up, moor', def: 'KeyE' },
  { id: 'anchor', group: 'Sailing', name: 'Drop or raise the anchor', def: 'KeyX' },
  { id: 'reef', group: 'Sailing', name: 'Reef the sails', def: 'KeyR' },
  { id: 'oars', group: 'Sailing', name: 'Oars out or in', def: 'KeyO' },
  { id: 'sailGroup', group: 'Sailing', name: 'Next group of sails. With the spear under water, scratch the bottom', def: 'KeyG' },
  { id: 'vane', group: 'Sailing', name: 'Wind vane steering', def: 'KeyV' },
  { id: 'flare', group: 'Sailing', name: 'Fire a signal flare', def: 'KeyB' },
  { id: 'sleep', group: 'Sailing', name: 'Sleep aboard', def: 'KeyZ' },
  { id: 'pump', group: 'Sailing', name: 'Bilge pump (hold). With Shift, mend a knock', def: 'KeyQ' },
  { id: 'stars', group: 'Sailing', name: 'Star charts and the sextant', def: 'KeyK' },
  { id: 'starFix', group: 'Sailing', name: 'Take a star fix, or read the sea in Wayfinder mode', def: 'KeyU' },
  { id: 'giveUp', group: 'Sailing', name: 'Give up a night voyage (press twice)', def: 'KeyN' },
  { id: 'spear', group: 'Tools', name: 'Spear', def: 'Digit1' },
  { id: 'rod', group: 'Tools', name: 'Rod', def: 'Digit2' },
  { id: 'camera', group: 'Tools', name: 'Camera', def: 'Digit3' },
  { id: 'bait', group: 'Tools', name: 'Next bait or lure. Hold for the tackle box', def: 'KeyT' },
  { id: 'gaff', group: 'Tools', name: 'Gaff a fish, or take the leader', def: 'KeyF' },
  { id: 'release', group: 'Tools', name: 'Let a fish go at the boat', def: 'KeyY' },
  { id: 'light', group: 'Tools', name: 'Dive light on or off', def: 'KeyL' },
  { id: 'bag', group: 'Menus', name: 'Bag, hold and catch log', def: 'KeyI', fixed: ['Tab'] },
  { id: 'map', group: 'Menus', name: 'Map', def: 'KeyM' },
  { id: 'journal', group: 'Menus', name: 'Journal', def: 'KeyJ' },
  { id: 'pause', group: 'Menus', name: 'Pause menu', def: 'KeyP', fixed: ['Escape'] },
  { id: 'hud', group: 'Menus', name: 'Hide or show the display', def: 'KeyH' },
  { id: 'photoMode', group: 'Menus', name: 'Photo mode: stop the game and fly the camera', def: 'F2' },
  { id: 'fps', group: 'Menus', name: 'Frame rate readout', def: 'F3' },
  { id: 'fullscreen', group: 'Menus', name: 'Full screen', def: 'F9' },
];
const BY_ID = Object.fromEntries(ACTIONS.map((a) => [a.id, a]));
const DEF_OWNER = Object.fromEntries(ACTIONS.map((a) => [a.def, a.id]));

// Keys that cannot take an action, with the reason the player is told.
const RESERVED = {
  Escape: 'Esc cancels and closes things, so it cannot be moved.',
  Tab: 'Tab opens the bag and moves between buttons, so it cannot be used.',
  Enter: 'Enter closes notes and confirms, so it cannot be used.', NumpadEnter: 'Enter closes notes and confirms, so it cannot be used.',
  ArrowUp: 'The arrow keys always move, like W A S D, so they cannot be used.', ArrowDown: 'The arrow keys always move, like W A S D, so they cannot be used.',
  ArrowLeft: 'The arrow keys always move, like W A S D, so they cannot be used.', ArrowRight: 'The arrow keys always move, like W A S D, so they cannot be used.',
  ControlLeft: 'Ctrl, Alt and the system key are kept for the browser.', ControlRight: 'Ctrl, Alt and the system key are kept for the browser.',
  AltLeft: 'Ctrl, Alt and the system key are kept for the browser.', AltRight: 'Ctrl, Alt and the system key are kept for the browser.',
  MetaLeft: 'Ctrl, Alt and the system key are kept for the browser.', MetaRight: 'Ctrl, Alt and the system key are kept for the browser.',
  F5: 'The browser uses F5 to reload the page.', F11: 'The browser uses F11 for full screen.', F12: 'The browser uses F12 for its tools.',
};
const VALID = /^(Key[A-Z]|Digit[0-9]|Numpad[0-9]|F([1-9]|1[0-2])|Space|ShiftLeft|ShiftRight|Backquote|Minus|Equal|BracketLeft|BracketRight|Backslash|Semicolon|Quote|Comma|Period|Slash|IntlBackslash|Backspace|Delete|Insert|Home|End|PageUp|PageDown|NumpadAdd|NumpadSubtract|NumpadMultiply|NumpadDivide|NumpadDecimal)$/;
const PUNCT = { Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', IntlBackslash: '\\',
  NumpadAdd: '+', NumpadSubtract: '-', NumpadMultiply: '*', NumpadDivide: '/', NumpadDecimal: '.' };

/** A key code as the player reads it: KeyX -> 'X', Digit3 -> '3', ShiftLeft -> 'Shift', Escape -> 'Esc'. */
export function codeLabel(code) {
  if (typeof code !== 'string' || !code) return '?';
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit[0-9]$/.test(code)) return code.slice(5);
  if (/^Numpad[0-9]$/.test(code)) return 'Num ' + code.slice(6);
  if (code === 'ShiftLeft') return 'Shift';
  if (code === 'ShiftRight') return 'Right Shift';
  if (code === 'Escape') return 'Esc';
  if (code.startsWith('Arrow')) return code.slice(5) + ' arrow';
  if (PUNCT[code]) return (code.startsWith('Numpad') ? 'Num ' : '') + PUNCT[code];
  if (code === 'PageUp') return 'Page Up';
  if (code === 'PageDown') return 'Page Down';
  return code;
}
// the `key` value a keyboard would give for the code (for the re-sent event)
function keyValue(code, shift) {
  if (/^Key[A-Z]$/.test(code)) return shift ? code.slice(3) : code.slice(3).toLowerCase();
  if (/^Digit[0-9]$/.test(code)) return code.slice(5);
  if (code === 'Space') return ' ';
  if (code.startsWith('Shift')) return 'Shift';
  return PUNCT[code] || code;
}

/** Why `code` cannot take an action, or '' when it can. */
export function refuseReason(code) {
  if (RESERVED[code]) return RESERVED[code];
  if (typeof code !== 'string' || !VALID.test(code)) return `The ${codeLabel(code)} key cannot be used for an action.`;
  return '';
}

// ---------------------------------------------------------------------------------------------------------------------------
/** The bindings, pure (no DOM). storage: something with getItem and setItem (localStorage), or null to keep them in memory. */
export function createBindings({ storage = null, key = KEYS_STORAGE } = {}) {
  let moved = {};                 // id -> code, only for actions away from their default
  const subs = new Set();
  let byCode = null;              // code -> [ids], rebuilt on change
  const problems = [];            // what load() threw away, for tests and the console

  function load() {
    moved = {}; problems.length = 0;
    let raw = null;
    try { raw = storage ? storage.getItem(key) : null; } catch (e) { problems.push('storage could not be read: ' + (e && e.message)); }
    if (raw == null) { byCode = null; return; }
    let o = null;
    try { o = JSON.parse(raw); } catch (e) { problems.push('the saved keys are not valid JSON'); }
    if (!o || typeof o !== 'object' || Array.isArray(o)) { if (o !== null || raw !== 'null') problems.push('the saved keys are not a list of actions'); byCode = null; return; }
    for (const [id, code] of Object.entries(o)) {
      if (!BY_ID[id]) { problems.push(`unknown action ${id}`); continue; }
      if (refuseReason(code)) { problems.push(`${id}: ${String(code)} is not a usable key`); continue; }
      if (code !== BY_ID[id].def) moved[id] = code;
    }
    byCode = null;
  }
  function persist() { try { if (storage) storage.setItem(key, JSON.stringify(moved)); } catch (e) { /* storage blocked: the change lasts until reload */ } }
  function emit() { byCode = null; for (const f of subs) { try { f(); } catch (e) { console.error(e); } } }
  const get = (id) => (BY_ID[id] ? moved[id] ?? BY_ID[id].def : null);
  function index() {
    if (byCode) return byCode;
    byCode = new Map();
    for (const a of ACTIONS) { const c = get(a.id); if (!byCode.has(c)) byCode.set(c, []); byCode.get(c).push(a.id); }
    return byCode;
  }
  /** The actions on `code` (other than `except`). */
  const usersOf = (code, except = null) => (index().get(code) || []).filter((id) => id !== except);

  load();
  return {
    get, problems,
    label: (id) => codeLabel(get(id)),
    isMoved: (id) => id in moved,
    usersOf,
    /** Move an action to `code`. Returns { ok, reason, clashes: [ids that also use the key] }. A clash is allowed (both
     *  actions then answer to the key) but reported, so the caller can warn. */
    set(id, code) {
      if (!BY_ID[id]) return { ok: false, reason: `There is no action called ${id}.`, clashes: [] };
      const why = refuseReason(code); if (why) return { ok: false, reason: why, clashes: [] };
      if (code === BY_ID[id].def) delete moved[id]; else moved[id] = code;
      persist(); emit();
      return { ok: true, reason: '', clashes: usersOf(code, id) };
    },
    reset(id) { if (id in moved) { delete moved[id]; persist(); emit(); } },
    resetAll() { moved = {}; persist(); emit(); },
    /** Keys with more than one action: [{ code, ids }]. */
    clashes() { const out = []; for (const [code, ids] of index()) if (ids.length > 1) out.push({ code, ids: [...ids] }); return out; },
    /** For an incoming key code: null to let the event through untouched, [] to drop it, or the default codes to send on. */
    targetsFor(code) {
      const ids = index().get(code);
      if (ids && ids.length) {
        const defs = [...new Set(ids.map((id) => BY_ID[id].def))];
        return defs.length === 1 && defs[0] === code ? null : defs;
      }
      const owner = DEF_OWNER[code];
      return owner && get(owner) !== code ? [] : null;   // a default key whose action moved away is dropped
    },
    reload() { load(); emit(); },
    subscribe(f) { subs.add(f); return () => subs.delete(f); },
    get moved() { return { ...moved }; },
  };
}

// ---------------------------------------------------------------------------------------------------------------------------
// The one set of bindings the game uses.
const hasWindow = typeof window !== 'undefined' && typeof window.addEventListener === 'function';
const store = (() => { try { return hasWindow ? window.localStorage : null; } catch (e) { return null; } })();
export const bindings = createBindings({ storage: store });
if (hasWindow && bindings.problems.length) console.warn('Saved keys: some entries were not usable and the default keys are used for them (' + bindings.problems.join('; ') + ').');

/** The physical key the player has chosen for an action ('KeyX'). */
export const keyFor = (id) => bindings.get(id);
/** The key for an action as the player reads it ('X'). */
export const keyLabel = (id) => bindings.label(id);
/** True when a keyboard event (after the remap layer) is for the action. */
export function isAction(e, id) { const a = BY_ID[id]; return !!(a && e && (e.code === a.def || (a.fixed && a.fixed.includes(e.code)))); }
/** True while the action's key is down, for a Set of codes filled from keydown/keyup (index.html `keys`). */
export function held(keys, id) { const a = BY_ID[id]; if (!a || !keys) return false; if (keys.has(a.def)) return true; if (a.fixed) for (const c of a.fixed) if (keys.has(c)) return true; return false; }
export const onBindingsChange = (f) => bindings.subscribe(f);

// ---- the remap layer (window, capture phase, registered while this module is evaluated: before any other key listener)
const resent = typeof WeakSet === 'function' ? new WeakSet() : null;
let captureHook = null;          // the settings row waiting for a key: (event) => void
const isTyping = (t) => !!t && (t.isContentEditable || t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && !/^(range|checkbox|radio|button|submit|reset|color)$/i.test(t.type || '')) || t.tagName === 'SELECT');
function remap(e) {
  if (resent && resent.has(e)) return;
  if (captureHook) { captureHook(e); return; }
  if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return;
  const targets = bindings.targetsFor(e.code);
  if (!targets) return;
  e.stopImmediatePropagation(); e.preventDefault();
  const to = e.target && e.target.dispatchEvent ? e.target : window;
  for (const code of targets) {
    const ev = new KeyboardEvent(e.type, { code, key: keyValue(code, e.shiftKey), repeat: e.repeat, shiftKey: e.shiftKey, ctrlKey: false, altKey: false, metaKey: false,
      bubbles: true, cancelable: true, composed: true });
    resent && resent.add(ev);
    to.dispatchEvent(ev);
  }
}
if (hasWindow) { window.addEventListener('keydown', remap, true); window.addEventListener('keyup', remap, true); }

// ---------------------------------------------------------------------------------------------------------------------------
// Accessibility options (pure part).
const ACCESS_DEFAULTS = { text: 1, captions: false, markers: 'standard' };
export function readAccess(storage = store) {
  const o = { ...ACCESS_DEFAULTS };
  try {
    const s = JSON.parse((storage && storage.getItem(ACCESS_STORAGE)) || 'null');
    if (s && typeof s === 'object') {
      if (TUNING.textSizes.includes(s.text)) o.text = s.text;
      if (typeof s.captions === 'boolean') o.captions = s.captions;
      if (s.markers === 'standard' || s.markers === 'safe') o.markers = s.markers;
    }
  } catch (e) { /* a damaged entry: the defaults */ }
  return o;
}

// Colour-blind-safe markers: the Okabe and Ito palette, and a different shape for every kind of place. Drawn by map.js's
// icon() through map.setAltIcon (in the icon's own space: centre 0,0, about 16 units across). Kinds not listed here (the sea
// floor shapes, which already differ by shape) keep their own look.
const OI = { orange: '#E69F00', sky: '#56B4E9', green: '#009E73', yellow: '#F0E442', blue: '#0072B2', red: '#D55E00', purple: '#CC79A7', white: '#FFFFFF' };
const SHAPES = {
  square: [[-6, -6], [6, -6], [6, 6], [-6, 6]],
  house: [[0, -8], [7, -2], [7, 6], [-7, 6], [-7, -2]],
  triangle: [[0, -8], [7, 6], [-7, 6]],
  down: [[-7, -6], [7, -6], [0, 8]],
  diamond: [[0, -8], [7, 0], [0, 8], [-7, 0]],
  hexagon: [[-4, -7], [4, -7], [8, 0], [4, 7], [-4, 7], [-8, 0]],
  star: [[0, -9], [2.6, -3], [8.5, -2.8], [4, 1.5], [5.4, 8], [0, 4.6], [-5.4, 8], [-4, 1.5], [-8.5, -2.8], [-2.6, -3]],
  plus: [[-2.5, -8], [2.5, -8], [2.5, -2.5], [8, -2.5], [8, 2.5], [2.5, 2.5], [2.5, 8], [-2.5, 8], [-2.5, 2.5], [-8, 2.5], [-8, -2.5], [-2.5, -2.5]],
  cross: [[-5, -8], [0, -3], [5, -8], [8, -5], [3, 0], [8, 5], [5, 8], [0, 3], [-5, 8], [-8, 5], [-3, 0], [-8, -5]],
};
export const SAFE_MARKERS = {
  market: ['square', OI.orange], hut: ['house', OI.yellow], wreck: ['cross', OI.white], fire: ['triangle', OI.red],
  landmark: ['diamond', OI.sky], ruin: ['hexagon', OI.purple], light: ['star', OI.white], 'light-lit': ['star', OI.yellow],
  bird: ['down', OI.sky], fishspot: ['plus', OI.green], fishevent: ['plus', OI.green, 'ring'],
  'landmark-rumour': ['diamond', OI.sky, 'rumour'], 'ruin-rumour': ['hexagon', OI.purple, 'rumour'], 'light-hint': ['star', OI.yellow, 'rumour'],
  'bird-rumour': ['down', OI.sky, 'rumour'], 'fishspot-rumour': ['plus', OI.green, 'rumour'],
};
export function drawSafeMarker(ctx, kind, dark = '#0b2230') {
  const m = SAFE_MARKERS[kind]; if (!m) return false;
  const [shape, colour, extra] = m, pts = SHAPES[shape], s = extra === 'rumour' ? 0.55 : 1;
  const path = () => { ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x * s, y * s) : ctx.moveTo(x * s, y * s))); ctx.closePath(); };
  if (extra === 'rumour' || extra === 'ring') {
    ctx.beginPath(); ctx.arc(0, 0, 11, 0, Math.PI * 2); ctx.lineWidth = 4; ctx.strokeStyle = dark; ctx.setLineDash([]); ctx.stroke();
    ctx.lineWidth = 2; ctx.strokeStyle = colour; if (extra === 'rumour') ctx.setLineDash([3, 3]); ctx.stroke(); ctx.setLineDash([]);
  }
  path(); ctx.lineJoin = 'round'; ctx.lineWidth = 3; ctx.strokeStyle = dark; ctx.stroke(); ctx.fillStyle = colour; ctx.fill();
  return true;
}

// ---------------------------------------------------------------------------------------------------------------------------
// The Settings rows, captions and the text size (browser only). index.html calls this once the settings panel, the camera,
// the map and the barks exist.
const CSS = `
.twset-sec h3 { margin: 14px 0 0; padding-top: 10px; border-top: 1px solid rgba(255,255,255,0.14); font-size: 14px; font-weight: 600; }
.twset-group { margin: 8px 0 2px; color: #a9cbe0; font-size: 11.5px; text-transform: none; }
.twset-key { display: grid; grid-template-columns: 1fr auto; gap: 8px; align-items: center; margin: 4px 0; }
.twset-key span { color: #eaf7ff; font-size: 12px; line-height: 1.3; }
.twset-key small { color: #a9cbe0; }
.twset-key button, .twset-btn { min-width: 64px; padding: 3px 8px; border-radius: 6px; border: 1px solid rgba(255,255,255,0.22); background: rgba(255,255,255,0.1); color: #eaf7ff; font: inherit; cursor: pointer; }
.twset-key button:hover, .twset-btn:hover { color: #ffd27a; }
.twset-key button.twset-wait { color: #ffd27a; border-color: #ffd27a; }
.twset-key.twset-clash button { border-color: #ffb4a0; color: #ffb4a0; }
.twset-key.twset-moved button { font-weight: 700; }
.twset-msg { min-height: 1.2em; color: #ffd27a; font-size: 12px; margin: 6px 0 0; }
.twset-caps { position: fixed; left: 50%; bottom: calc(132px * var(--hud-z, 1)); transform: translateX(-50%); z-index: 22; pointer-events: none;
  display: flex; flex-direction: column; align-items: center; gap: 4px; max-width: min(640px, calc(100vw - 32px)); }
.twset-cap { padding: calc(5px * var(--hud-z, 1)) calc(12px * var(--hud-z, 1)); border-radius: 8px; background: rgba(4, 18, 28, 0.86); color: #eaf7ff;
  font: calc(14px * var(--hud-z, 1))/1.35 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; text-align: center; transition: opacity .4s; }
.twset-cap b { color: #ffd27a; font-weight: 600; }
.twset-cap.twset-out { opacity: 0; }
`;
const textCss = (uiPx) => TUNING.textSizes.filter((s) => s !== 1).map((s) => {
  const p = String(Math.round(s * 100));
  return `:root[data-twset-text="${p}"] { --ui-px: calc(${uiPx} * ${s}); }` + (TUNING.menuZoomWithText ? `\n:root[data-twset-text="${p}"] .twm-col { zoom: ${s}; }` : '');
}).join('\n');

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** cam: camera.js (sensitivity, invertY); map: map.js (setAltIcon); setHudTextScale: hud.js; uiPx: ui-style.js UI_PX. */
export function createControlsSettings({ cam = null, map = null, setHudTextScale = null, uiPx = 'clamp(1px, calc(0.0667vmin + 0.4815px), 2px)', storage = store } = {}) {
  const opts = readAccess(storage);
  const saveOpts = () => { try { storage && storage.setItem(ACCESS_STORAGE, JSON.stringify(opts)); } catch (e) { /* storage blocked */ } };
  const style = document.createElement('style'); style.textContent = CSS + textCss(uiPx); document.head.appendChild(style);

  // ---- larger text
  function applyText() {
    const p = String(Math.round(opts.text * 100));
    if (opts.text === 1) delete document.documentElement.dataset.twsetText; else document.documentElement.dataset.twsetText = p;
    if (setHudTextScale) setHudTextScale(opts.text);
  }
  // ---- map markers
  function applyMarkers() { if (map && map.setAltIcon) map.setAltIcon(opts.markers === 'safe' ? drawSafeMarker : null); }

  // ---- captions: watch the barks' bubbles (barks.js sets a bubble's name and line when someone speaks)
  const caps = document.createElement('div'); caps.className = 'twset-caps'; caps.setAttribute('role', 'log'); caps.setAttribute('aria-live', 'polite'); document.body.appendChild(caps);
  const shown = [];
  function caption(name, line) {
    if (!opts.captions || !line) return;
    const el = document.createElement('div'); el.className = 'twset-cap';
    el.innerHTML = (name ? `<b>${esc(name)}:</b> ` : '') + esc(line);
    caps.appendChild(el); shown.push(el);
    while (shown.length > TUNING.captionMax) shown.shift().remove();
    setTimeout(() => { el.classList.add('twset-out'); setTimeout(() => { el.remove(); const i = shown.indexOf(el); if (i >= 0) shown.splice(i, 1); }, 450); }, TUNING.captionSeconds * 1000);
  }
  let barkObs = null;
  function watchBarks() {
    const root = document.querySelector('.twbk-root'); if (!root) return false;
    barkObs = new MutationObserver((list) => {
      const seen = new Set();
      for (const m of list) { const b = m.target && m.target.closest ? m.target.closest('.twbk') : null; if (b) seen.add(b); }
      for (const b of seen) { const n = b.querySelector('b'), t = b.querySelector('span'); caption(n ? n.textContent : '', t ? t.textContent : ''); }
    });
    barkObs.observe(root, { childList: true, subtree: true, characterData: true });
    return true;
  }
  if (!watchBarks()) { const o = new MutationObserver(() => { if (watchBarks()) o.disconnect(); }); o.observe(document.body, { childList: true }); }

  // ---- the Settings rows
  let sec = null, msgEl = null, waiting = null;
  const rowsById = new Map();
  function keyRows() {
    let html = '', group = '';
    for (const a of ACTIONS) {
      if (a.group !== group) { group = a.group; html += `<div class="twset-group">${esc(group)}</div>`; }
      html += `<div class="twset-key" data-id="${a.id}"><span>${esc(a.name)}${a.fixed ? ` <small>(also ${esc(a.fixed.map(codeLabel).join(', '))})</small>` : ''}</span><button type="button" data-id="${a.id}" aria-label="Change the key for: ${esc(a.name)}"></button></div>`;
    }
    return html;
  }
  function syncKeys() {
    if (!sec) return;
    const clash = new Set(); for (const c of bindings.clashes()) for (const id of c.ids) clash.add(id);
    for (const [id, row] of rowsById) {
      const btn = row.querySelector('button');
      if (waiting !== id) btn.textContent = bindings.label(id);
      row.classList.toggle('twset-clash', clash.has(id)); row.classList.toggle('twset-moved', bindings.isMoved(id));
      const others = bindings.usersOf(bindings.get(id), id);
      btn.title = others.length ? `${bindings.label(id)} is also used for: ${others.map((o) => BY_ID[o].name).join('; ')}.` : '';
    }
  }
  const say = (t) => { if (msgEl) msgEl.textContent = t; };
  function stopWaiting(text) {
    const id = waiting; waiting = null; captureHook = null;
    if (id && rowsById.get(id)) rowsById.get(id).querySelector('button').classList.remove('twset-wait');
    if (text != null) say(text);
    syncKeys();
  }
  const swallowUp = new Set();
  function onCapture(e) {
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.type === 'keyup') return;
    if (e.repeat) return;
    const id = waiting, a = BY_ID[id];
    swallowUp.add(e.code);
    if (e.code === 'Escape') { stopWaiting(`Kept ${bindings.label(id)} for ${a.name.toLowerCase()}.`); return; }
    const r = bindings.set(id, e.code);
    if (!r.ok) { stopWaiting(r.reason + ` ${a.name} stays on ${bindings.label(id)}.`); return; }
    stopWaiting(r.clashes.length
      ? `${codeLabel(e.code)} is now ${a.name.toLowerCase()}. It is also used for ${r.clashes.map((o) => BY_ID[o].name.toLowerCase()).join('; ')}, so one press does both. Change one of them if that is not what you want.`
      : `${a.name} is now on ${codeLabel(e.code)}.`);
  }
  // the key that finished a rebind: its key-up is the settings panel's, not the game's
  if (hasWindow) window.addEventListener('keyup', (e) => { if (swallowUp.delete(e.code)) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);
  function startWaiting(id) {
    if (waiting) stopWaiting(null);
    waiting = id; captureHook = onCapture;
    const btn = rowsById.get(id).querySelector('button'); btn.textContent = 'Press a key'; btn.classList.add('twset-wait');
    say(`Press the new key for ${BY_ID[id].name.toLowerCase()}. Esc cancels.`);
  }

  function build() {
    const panel = document.getElementById('twgPanel'); if (!panel || sec) return !!sec;
    sec = document.createElement('div'); sec.className = 'twset-sec';
    sec.innerHTML = `
      <h3>Accessibility</h3>
      <div class="twset-look"></div>
      <div class="twg-row"><label for="twsetText">Larger text</label>
        <select id="twsetText">${TUNING.textSizes.map((s) => `<option value="${s}">${Math.round(s * 100)}%</option>`).join('')}</select>
        <div class="twg-note twg-full">Text on the display and in the panels.</div></div>
      <div class="twg-row"><label for="twsetCaps">Captions for town voices</label><input id="twsetCaps" type="checkbox">
        <div class="twg-note twg-full">Shows what townsfolk say as a line of text near the bottom of the screen.</div></div>
      <div class="twg-row"><label for="twsetMarks">Map markers</label>
        <select id="twsetMarks"><option value="standard">Standard</option><option value="safe">Colour-blind safe</option></select>
        <div class="twg-note twg-full">Colour-blind safe gives each kind of place its own shape and colour.</div></div>
      <h3>Keys</h3>
      <div id="twsetKeys">
        <p class="twg-note">To change a key, click it, then press the new one. Esc cancels. Mouse buttons cannot be changed.</p>
        ${keyRows()}
        <p class="twset-msg" role="status" aria-live="polite"></p>
        <button type="button" class="twset-btn" id="twsetReset">Reset all keys to the defaults</button>
      </div>`;
    panel.appendChild(sec);
    msgEl = sec.querySelector('.twset-msg');
    for (const row of sec.querySelectorAll('.twset-key')) rowsById.set(row.dataset.id, row);
    sec.querySelector('#twsetKeys').addEventListener('click', (e) => {
      const b = e.target.closest && e.target.closest('.twset-key button'); if (!b) return;
      if (waiting === b.dataset.id) stopWaiting('Kept ' + bindings.label(b.dataset.id) + '.'); else startWaiting(b.dataset.id);
    });
    sec.querySelector('#twsetReset').addEventListener('click', () => { if (waiting) stopWaiting(null); bindings.resetAll(); say('Every key is back to its default.'); });
    const text = sec.querySelector('#twsetText'), capsEl = sec.querySelector('#twsetCaps'), marks = sec.querySelector('#twsetMarks');
    const blur = (e) => e.target.blur && e.target.blur();
    text.addEventListener('change', (e) => { const v = Number(text.value); if (TUNING.textSizes.includes(v)) opts.text = v; saveOpts(); applyText(); blur(e); });
    capsEl.addEventListener('change', (e) => { opts.captions = capsEl.checked; saveOpts(); blur(e); });
    marks.addEventListener('change', (e) => { opts.markers = marks.value === 'safe' ? 'safe' : 'standard'; saveOpts(); applyMarkers(); blur(e); });
    syncAccess(); syncKeys(); adoptLook();
    // camera.js adds its sensitivity and invert rows to the panel a moment later: bring them under Accessibility
    new MutationObserver(adoptLook).observe(panel, { childList: true });
    return true;
  }
  function adoptLook() {
    if (!sec) return;
    const box = sec.querySelector('.twset-look');
    for (const id of ['twcSens', 'twcInv']) { const el = document.getElementById(id), row = el && el.closest('.twg-row'); if (row && row.parentNode !== box) box.appendChild(row); }
  }
  function syncAccess() {
    if (!sec) return;
    sec.querySelector('#twsetText').value = String(opts.text); sec.querySelector('#twsetCaps').checked = opts.captions; sec.querySelector('#twsetMarks').value = opts.markers;
  }
  // leaving the panel (it closes, or a click lands elsewhere) cancels a key wait
  if (hasWindow) window.addEventListener('pointerdown', (e) => { if (waiting && !(sec && sec.contains(e.target))) stopWaiting('Kept ' + bindings.label(waiting) + '.'); }, true);
  bindings.subscribe(syncKeys);

  applyText(); applyMarkers();
  if (!build()) { const o = new MutationObserver(() => { if (build()) o.disconnect(); }); o.observe(document.body, { childList: true, subtree: true }); }

  return {
    get options() { return { ...opts, sensitivity: cam ? cam.sensitivity : 1, invertY: cam ? cam.invertY : false }; },
    /** Set options from code (tests); saved like the rows. */
    set(o = {}) {
      if (TUNING.textSizes.includes(o.text)) { opts.text = o.text; applyText(); }
      if (typeof o.captions === 'boolean') opts.captions = o.captions;
      if (o.markers === 'safe' || o.markers === 'standard') { opts.markers = o.markers; applyMarkers(); }
      if (cam && Number.isFinite(o.sensitivity)) cam.sensitivity = o.sensitivity;
      if (cam && typeof o.invertY === 'boolean') cam.invertY = o.invertY;
      saveOpts(); syncAccess();
    },
    get captions() { return shown.map((el) => el.textContent); },
    /** Start waiting for a key for an action, as a click on its row does (tests). */
    rebind: (id) => { if (BY_ID[id] && build()) startWaiting(id); },
    get waiting() { return waiting; },
    bindings,
  };
}
