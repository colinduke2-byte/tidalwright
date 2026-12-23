// Tidewright on a touch screen: the two things the steering buttons could not do. There was no E at all there: a player could not
// take the helm, climb aboard, step ashore, haul a pot or talk, and could not dive, gaff, let a fish go, change bait or anchor.
//   the prompt    the shown prompt itself is a button (its own words, without the key): press it, or hold it where E is held
//   one button    in the empty place between the steering arrows: what the moment has (keyFrom): dive in the water, the gaff in
//                 a fight, letting go of a landed fish, the next bait with the rod in hand, else the anchor aboard
//   two more      above the prompt at the helm, while they do something: reef the sails, oars out or in (index.html's `more` says when)
// They send the action's own key events, so every module that listens for the key hears them (as gamepad.js does).
// Made only where the pointer is coarse; elsewhere update() returns at once. No new words: names are the Keys list's own.
import { ACTIONS, keyFor, keyValue } from './controls-settings.js';

const svg = (d) => `<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICON = {
  dive: svg('<path d="M3 6c2 0 2-1.5 4.5-1.5S10 6 12 6s2-1.5 4.5-1.5S19 6 21 6"/><path d="M12 10v9M8 15.5l4 4 4-4"/>'),
  anchor: svg('<circle cx="12" cy="5" r="2"/><path d="M12 7v13M8 10.5h8M4.5 13.5c0 4 3.5 6.5 7.5 6.5s7.5-2.5 7.5-6.5"/>'),
  gaff: svg('<path d="M5 20L15.5 8.5"/><path d="M15.5 8.5c2.5-3 5-1.5 4 1.2-.8 2-2.8 2-3.5 1"/>'),
  release: svg('<path d="M4 9c3-4 9-4 12 0-3 4-9 4-12 0zM16 9l4-3v6z"/><path d="M10 15v5M7.5 17.5L10 20l2.5-2.5"/>'),
  reef: svg('<path d="M12 3v18M12 4c5 2.5 7 6 7 9.5h-7"/><path d="M10 13.5H4.5c.5-3.5 2.5-6.5 5.5-8.5"/><path d="M4 17h16M7 15.5v3M17 15.5v3"/>'),
  oars: svg('<path d="M5 4l11 12.5M19 4L8 16.5"/><path d="M16 16.5l3.5 3.5M8 16.5L4.5 20" stroke-width="4"/>'),
  bait: svg('<path d="M14 4v9.5a4 4 0 1 1-8 0V12l2.5 2"/><circle cx="14" cy="3.5" r="1.2"/>'),
};
/** Which action the middle button has now, or ''. m: player.mode, tool: in the hand, rod: fishing.state. */
export function keyFrom(m, tool, rod) {
  if (m === 'swim' || m === 'dive') return 'dive';
  if (rod === 'fight') return 'gaff';
  if (rod === 'landed') return 'release';
  if (tool === 'rod' && (m === 'walk' || m === 'crew') && rod === 'idle') return 'bait';
  return m === 'helm' || m === 'crew' ? 'anchor' : '';
}
/** The prompt's words on the button: without the key it names. */
export const promptWords = (p) => String(p || '').replace(/^E /, '').replace(/ hold E /, ' hold: ').trim();

export function createTouchKeys({ player, rodState = () => '', more = () => '', busy = () => false, coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches }) {
  if (!coarse) return { update() {}, on: false };
  const st = document.createElement('style'); st.textContent = `
.tw-tkey { position: fixed; right: calc(208px + env(safe-area-inset-right, 0px)); bottom: calc(16px + env(safe-area-inset-bottom, 0px)); z-index: 60; min-height: 56px; max-width: min(240px, calc(100vw - 224px)); padding: 8px 14px; border: 0; border-radius: 12px; background: var(--panel); color: var(--ink); font: inherit; font-size: 15px; text-align: center; touch-action: none; }
.tw-tmore { position: fixed; right: calc(208px + env(safe-area-inset-right, 0px)); bottom: calc(80px + env(safe-area-inset-bottom, 0px)); z-index: 60; width: 56px; height: 56px; padding: 0; border: 0; border-radius: 12px; background: var(--panel); color: var(--ink); touch-action: none; display: grid; place-items: center; }
.tw-tmore.two { right: calc(272px + env(safe-area-inset-right, 0px)); }
:is(.tw-tkey, .tw-tmore)[hidden] { display: none; }
@media (max-height: 520px) { .tw-tkey { max-width: min(240px, calc(100vw - 536px)); } }   /* (a phone on its side: the tool bar has the bottom left) */`;
  document.head.appendChild(st);
  const held = new Map();   // button -> the key it holds down
  const send = (type, code) => document.body.dispatchEvent(new KeyboardEvent(type, { code, key: keyValue(code, false), bubbles: true, cancelable: true, composed: true }));
  const let_ = (b) => { const c = held.get(b); if (c) { held.delete(b); send('keyup', c); } };
  function button(cls, action) {
    const b = document.createElement('button'); b.type = 'button'; b.className = cls;
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); const id = action(); if (!id || held.has(b)) return; try { b.setPointerCapture(e.pointerId); } catch (x) { /* a made-up pointer */ } const c = keyFor(id); held.set(b, c); send('keydown', c); });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(t, () => let_(b));
    b.addEventListener('contextmenu', (e) => e.preventDefault());
    return b;
  }
  const say = button('tw-tkey', () => 'interact'); say.hidden = true; document.body.appendChild(say);
  const one = button('tw-tone', () => what); let what = '', words = null;
  const slot = document.querySelector('.touch span'); if (slot) slot.replaceWith(one);
  one.style.visibility = 'hidden';
  const extra = ['reef', 'oars'].map((id) => { const b = button('tw-tmore', () => id); b.innerHTML = ICON[id]; b.setAttribute('aria-label', ACTIONS.find((a) => a.id === id).name); b.hidden = true; document.body.appendChild(b); return [id, b]; });
  window.addEventListener('blur', () => { let_(say); let_(one); for (const [, b] of extra) let_(b); });
  return { on: true,
    update() {
      const off = busy(), p = off ? '' : promptWords(player.prompt), k = off ? '' : keyFrom(player.mode, player.tool, rodState());
      if (p !== words && !(held.has(say) && !p)) { words = p; say.textContent = p; say.hidden = !p; }   // (E held on it: it stays under the finger)
      const m = off ? '' : more(); let n = 0;
      for (const [id, b] of extra) { const on = m.includes(id) || held.has(b); if (b.hidden === on) b.hidden = !on; if (on) b.classList.toggle('two', n++ > 0); }
      if (k !== what && !held.has(one)) { what = k; one.style.visibility = k ? '' : 'hidden'; if (k) { one.innerHTML = ICON[k]; one.setAttribute('aria-label', ACTIONS.find((a) => a.id === k).name); } }
    } };
}
