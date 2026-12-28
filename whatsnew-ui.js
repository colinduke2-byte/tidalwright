// Tidewright "What's new" panel (docs/PHASE10.md, wave 4). Shown once per version after the title screen (not to a new player), and always from
// the pause menu (and the title screen) as "What's new". The notes are a data table in whatsnew.js; the version is the one
// in beta-rules.js. Usage (index.html): const whatsNew = createWhatsNew({ state, menu, net }); whatsNew.update(dt) each frame.
//
// Import this module right after beta.js: its key layer (window, capture phase) must run before the menu's own Esc.
// Solo, the panel stops the game while it is up; in co-op the shared boat keeps sailing, so it only covers the screen.
// Automated browsers do not get the panel on their own (tests would be stopped by it) unless the page has ?whatsnew=1.
import { pauseHold, pauseRelease } from './pause.js';   // the counted pause: take a hold, give it back
import { VERSION, VERSION_LABEL } from './beta-rules.js';
import { NOTES, notesFor, notesToShow, readSeen, writeSeen, neverPlayed } from './whatsnew.js';

let active = null;   // the open panel's key handler
if (typeof window !== 'undefined') window.addEventListener('keydown', (e) => { if (active) active(e); }, true);

const CSS = `
.tww, .tww * { box-sizing: border-box; }
.tww { --u: clamp(14px, calc(0.35vw + 0.35vh + 9px), 36px); position: fixed; inset: 0; z-index: 61; display: none; color: #eaf7ff;
  font: 400 var(--u)/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; background: rgba(4,16,26,0.66); }
.tww.on { display: block; }
.tww-scroll { position: absolute; inset: 0; overflow: auto; display: flex; overscroll-behavior: contain;
  padding: max(16px, env(safe-area-inset-top)) max(16px, env(safe-area-inset-right)) max(16px, env(safe-area-inset-bottom)) max(16px, env(safe-area-inset-left)); }
.tww-col { margin: auto; width: min(30em, 100%); display: flex; flex-direction: column; gap: .8em; }
.tww h1 { margin: 0; font-weight: 400; font-size: 2em; text-align: center; letter-spacing: .02em; text-shadow: 0 2px 20px rgba(0,0,0,.5); }
.tww-ver { margin: -.3em 0 0; text-align: center; color: #a9cbe0; font-size: .9em; }
.tww-panel { background: rgba(8,30,46,0.86); backdrop-filter: blur(4px); border-radius: 10px; padding: .9em 1em; display: grid; gap: .7em; }
.tww-lead { margin: 0; }
.tww ul { list-style: none; margin: 0; padding: 0; display: grid; gap: .6em; }
.tww li b { color: #ffd27a; font-weight: 600; }
.tww-btn { appearance: none; border: 0; border-radius: 8px; min-height: max(40px, 2.6em); padding: .35em 1em; cursor: pointer; width: 100%;
  background: #ffd27a; color: #10293a; font: inherit; font-weight: 600; }
.tww-btn:hover { background: #ffdd96; }
.tww-btn:focus-visible { outline: 3px solid #fff; outline-offset: 2px; }
.tww-older { color: #a9cbe0; font-size: .85em; text-align: center; margin: 0; }
`;

export function createWhatsNew({ state, menu, net = null, version = VERSION, notes = NOTES, storage = null, auto = null } = {}) {
  const store = storage || (typeof localStorage !== 'undefined' ? localStorage : { getItem() { return null; }, setItem() { throw new Error('no storage'); } });
  const style = document.createElement('style'); style.textContent = CSS; document.head.appendChild(style);
  const root = document.createElement('div'); root.className = 'tww'; root.id = 'tww';
  root.innerHTML = '<div class="tww-scroll"><section class="tww-col" role="dialog" aria-modal="true" aria-labelledby="twwH"></section></div>';
  const col = root.querySelector('.tww-col');
  document.body.append(root);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  const wantAuto = auto != null ? auto : !(typeof navigator !== 'undefined' && navigator.webdriver) || new URLSearchParams(location.search).get('whatsnew') === '1';
  // somebody who has never played (no save, no notes read) has no old version to compare with: the notes stay in the menu for them
  const asked = new URLSearchParams(typeof location !== 'undefined' ? location.search : '').get('whatsnew') === '1', newcomer = !asked && neverPlayed(store);
  let isOpen = false, from = 'play', autoDone = false, calm = 0;
  const api = { update, open, close, get isOpen() { return isOpen; }, version };

  if (menu && Array.isArray(menu.extras)) {
    menu.extras.push({ label: "What's new", sub: 'The changes in this version.', show: (v) => v === 'title' || v === 'pause', run: (v) => open(v === 'title' ? 'title' : 'pause') });
    if (menu.refresh) menu.refresh();
  }

  function render() {
    const n = notesFor(version, notes) || notes[0];
    if (!n) { col.innerHTML = '<h1 id="twwH">What\'s new</h1><div class="tww-panel"><p class="tww-lead">There are no update notes for this version yet.</p></div><button class="tww-btn" data-close>Close</button>'; return; }
    col.innerHTML = `<h1 id="twwH">What's new</h1><p class="tww-ver">${esc(n.title || VERSION_LABEL)}</p>
      <div class="tww-panel">${n.lead ? `<p class="tww-lead">${esc(n.lead)}</p>` : ''}<ul>${(n.items || []).map((i) => `<li><b>${esc(i.head)}.</b> ${esc(i.text)}</li>`).join('')}</ul></div>
      <button class="tww-btn" data-close>${from === 'play' ? 'Start sailing' : 'Close'}</button>`;
  }
  function onKey(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'F3' || /^F\d+$/.test(e.code)) return;   // key-ok: the browser's and the game's function keys
    e.stopImmediatePropagation();
    if (e.repeat) return;
    if (e.code === 'Escape' || e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'Space') { e.preventDefault(); close(); }   // key-ok: the panel's own keys
  }
  root.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('[data-close]')) close(); });
  for (const t of ['pointerdown', 'mousedown', 'dblclick', 'contextmenu', 'touchstart', 'wheel']) root.addEventListener(t, (e) => e.stopPropagation(), { passive: true });

  function menuEl(hide) { const m = document.getElementById('twm'); if (m) m.style.visibility = hide ? 'hidden' : ''; }
  const solo = () => !net || net.mode === 'solo';
  function open(fromView = 'pause') {
    if (isOpen) return;
    from = fromView; isOpen = true; active = onKey;
    if (document.pointerLockElement && document.exitPointerLock) document.exitPointerLock();
    if (from === 'play') { if (solo()) pauseHold(state, 'whatsnew', () => isOpen); }
    else { if (menu) menu.suspend = true; menuEl(true); }
    render(); root.classList.add('on');
    const b = col.querySelector('[data-close]'); if (b) b.focus({ preventScroll: true });
  }
  function close() {
    if (!isOpen) return;
    isOpen = false; active = null; root.classList.remove('on');
    writeSeen(store, version);   // seen once the player has closed it, however it was opened
    if (document.activeElement && root.contains(document.activeElement)) document.activeElement.blur();
    if (from === 'play') { pauseRelease(state, 'whatsnew'); }
    else { menuEl(false); if (menu) { menu.suspend = false; if (menu.refresh) menu.refresh(); } }
  }
  /** Each frame: once the title screen is gone and the game has run a moment, show this version's notes if not seen. */
  function update(dt) {
    if (autoDone || isOpen || !wantAuto) return;
    if (!state || state.g == null || (menu && (menu.onTitle || menu.isOpen))) { calm = 0; return; }
    if ((calm += dt) < 1.2) return;
    autoDone = true;
    if (newcomer) writeSeen(store, version); else if (notesToShow(readSeen(store), version, notes)) open('play');
  }
  return api;
}
