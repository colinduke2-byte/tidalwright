// Tidewright co-op screens: "Play with friends" in the title and pause menus, host and join screens, a small in-game
// player list and connection status messages. In the desktop app with Steam, friends join through Steam invites instead of
// typing the code: the host screen offers Steam's invite dialog, and an invite accepted in Steam joins straight away.
// Usage: const lobby = createLobbyUI({ net, state, menu });  lobby.update(dt) once per frame.
//   lobby.open() / lobby.close() / lobby.isOpen / lobby.view
// Needs the menu.js hook: menu.extras, menu.act(name), menu.suspend, menu.refresh().
import { PALETTES } from './character.js';
import { CODE_ALPHABET, cleanName, normalizeCode } from './net.js';
import { isAction } from './controls-settings.js';   // the player's chosen keys

const CSS = `
.twl, .twl * { box-sizing: border-box; }
.twl { --u: clamp(14px, calc(0.35vw + 0.35vh + 9px), 36px); position: fixed; inset: 0; z-index: 60; display: none; color: #eaf7ff;
  font: 400 var(--u)/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; background: rgba(4,16,26,0.66); -webkit-tap-highlight-color: transparent; }
.twl.on { display: block; animation: twlIn .2s ease-out; }
@keyframes twlIn { from { opacity: 0; } to { opacity: 1; } }
.twl-scroll { position: absolute; inset: 0; overflow: auto; display: flex; overscroll-behavior: contain;
  padding: max(16px, env(safe-area-inset-top)) max(16px, env(safe-area-inset-right)) max(16px, env(safe-area-inset-bottom)) max(16px, env(safe-area-inset-left)); }
.twl-col { margin: auto; width: min(26em, 100%); display: flex; flex-direction: column; gap: .9em; }
.twl h1 { margin: 0; font-weight: 400; font-size: 2em; text-align: center; letter-spacing: .02em; text-shadow: 0 2px 20px rgba(0,0,0,.5); }
.twl-lead { margin: -.3em 0 0; text-align: center; color: #a9cbe0; }
.twl-panel { background: rgba(8,30,46,0.72); backdrop-filter: blur(4px); border-radius: 10px; padding: .8em; display: grid; gap: .6em; }
.twl-btn { appearance: none; border: 0; border-radius: 8px; min-height: max(40px, 2.6em); padding: .35em 1em; width: 100%; cursor: pointer;
  background: rgba(255,255,255,0.08); color: #eaf7ff; font: inherit; font-size: 1em; transition: background .12s; }
.twl-btn:hover { background: rgba(255,255,255,0.17); }
.twl-btn.primary { background: #ffd27a; color: #10293a; font-weight: 600; }
.twl-btn.primary:hover { background: #ffdd96; }
.twl-btn.danger { color: #ffc9bd; box-shadow: inset 0 0 0 1px rgba(255,160,140,0.45); }
.twl-btn:disabled { opacity: .5; cursor: default; }
.twl-btn:focus-visible, .twl input:focus-visible { outline: 3px solid #ffd27a; outline-offset: 2px; }
.twl-row { display: flex; gap: .6em; }
.twl-row > * { flex: 1; }
.twl label { display: grid; gap: .25em; color: #a9cbe0; font-size: .9em; }
.twl input[type=text] { font: inherit; font-size: 1.05em; color: #eaf7ff; background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.18);
  border-radius: 8px; padding: .45em .7em; width: 100%; min-height: 44px; }
.twl input.code { text-transform: uppercase; letter-spacing: .5em; font-size: 1.8em; text-align: center; padding-left: 1em; font-variant-numeric: tabular-nums; }
.twl-pals { display: flex; gap: .5em; flex-wrap: wrap; border: 0; margin: 0; padding: 0; }
.twl-pals legend { color: #a9cbe0; font-size: .9em; padding: 0; margin-bottom: .25em; }
.twl-pal { appearance: none; border: 0; cursor: pointer; display: flex; align-items: center; gap: .45em; padding: .35em .75em .35em .45em; border-radius: 999px;
  background: rgba(255,255,255,0.08); color: #eaf7ff; font: inherit; font-size: .9em; min-height: 40px; }
.twl-pal i, .twl-dot { display: inline-block; width: 1.1em; height: 1.1em; border-radius: 50%; box-shadow: inset 0 0 0 2px rgba(255,255,255,0.35); flex: none; }
.twl-pal[aria-checked="true"] { background: rgba(255,210,122,0.22); box-shadow: inset 0 0 0 2px #ffd27a; }
.twl-msg { margin: 0; padding: .55em .8em; border-radius: 8px; background: rgba(255,170,150,0.14); color: #ffd3c8; font-size: .92em; }
.twl-msg:empty { display: none; }
.twl-note { margin: 0; color: #a9cbe0; font-size: .88em; text-align: center; }
.twl-text { margin: 0; text-align: center; }
.twl-code { font-size: 3.4em; font-weight: 600; letter-spacing: .28em; text-align: center; color: #ffd27a; padding-left: .28em; line-height: 1.1;
  font-variant-numeric: tabular-nums; user-select: all; }
.twl-players { list-style: none; margin: 0; padding: 0; display: grid; gap: .3em; }
.twl-players li { display: flex; align-items: center; gap: .55em; padding: .3em .5em; border-radius: 8px; background: rgba(255,255,255,0.05); }
.twl-players small { margin-left: auto; color: #a9cbe0; }
.twl-wait { color: #a9cbe0; font-style: italic; }
.twl-list { position: fixed; right: max(16px, env(safe-area-inset-right)); top: calc(max(16px, env(safe-area-inset-top)) + 76px); z-index: 30;
  min-width: 11em; max-width: min(17em, calc(100vw - 32px)); padding: 8px 10px; background: rgba(8,30,46,0.72); backdrop-filter: blur(4px); border-radius: 10px;
  font: 12.5px/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #eaf7ff; display: none; pointer-events: none; }
.twl-list.on { display: block; }
.twl-list h2 { margin: 0 0 4px; font-size: 11.5px; font-weight: 600; color: #ffd27a; letter-spacing: .02em; }
.twl-list div { display: flex; align-items: center; gap: 6px; white-space: nowrap; }
.twl-list .twl-dot { width: 10px; height: 10px; box-shadow: none; }
.twl-list span { overflow: hidden; text-overflow: ellipsis; }
.twl-list small { margin-left: auto; padding-left: 8px; color: #a9cbe0; font-size: 11.5px; }
.twl-list small.bad { color: #ffb4a0; }
.twl-toasts { position: fixed; left: 50%; transform: translateX(-50%); bottom: calc(max(16px, env(safe-area-inset-bottom)) + 112px); z-index: 70;
  display: grid; gap: 6px; justify-items: center; pointer-events: none; width: max-content; max-width: calc(100vw - 32px); }
.twl-toasts.low { bottom: max(16px, env(safe-area-inset-bottom)); }
.twl-toast { padding: 7px 13px; border-radius: 10px; background: rgba(8,30,46,0.82); color: #eaf7ff; text-align: center;
  font: 13px/1.4 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; transition: opacity .3s; }
.twl-toast.out { opacity: 0; }
@media (pointer: coarse) { .twl-list { top: calc(max(16px, env(safe-area-inset-top)) + 128px); } }
@media (prefers-reduced-motion: reduce) { .twl.on { animation: none; } .twl-toast { transition: none; } }
`;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const PAL_KEYS = Object.keys(PALETTES);
const palColour = (k) => (PALETTES[k] && PALETTES[k].shirt) || PALETTES.islander.shirt;
const palLabel = (k) => k.charAt(0).toUpperCase() + k.slice(1);
const PREFS_KEY = 'tidewright.coop';
const UNAVAILABLE = 'Co-op works in the published demo for people the demo is shared with.';
const STEAM_JOIN = 'On Steam, friends join through invites. Ask your friend to invite you from their game, or choose Join Game on their name in your Steam friends list.';

// Keyboard: inventory-ui.js and others listen on window in the capture phase (Tab, I, Esc...), so the lobby must be
// first in line. Registering at import time puts this listener ahead of every module created later in index.html.
let activeLobby = null;
window.addEventListener('keydown', (e) => { if (activeLobby) activeLobby(e); }, true);

export function createLobbyUI({ net, state, menu }) {
  const style = document.createElement('style'); style.textContent = CSS; document.head.appendChild(style);
  const root = document.createElement('div'); root.className = 'twl'; root.id = 'twl';
  root.innerHTML = '<div class="twl-scroll"><section class="twl-col" role="dialog" aria-modal="true" aria-labelledby="twlH"></section></div>';
  const col = root.querySelector('.twl-col');
  const listEl = document.createElement('div'); listEl.className = 'twl-list'; listEl.setAttribute('aria-live', 'polite');
  const toastsEl = document.createElement('div'); toastsEl.className = 'twl-toasts'; toastsEl.setAttribute('role', 'status'); toastsEl.setAttribute('aria-live', 'polite');
  document.body.append(root, listEl, toastsEl);

  let isOpen = false, view = 'start', from = 'title', msg = '', busy = false, copied = '';
  const prefs = loadPrefs();
  let codeDraft = '';

  const api = { update, open, close, get isOpen() { return isOpen; }, get view() { return view; }, toast };
  const onSteam = () => !!net.invites;   // the desktop app on Steam: invites, not typed codes
  const hostingLabel = () => (onSteam() ? 'Hosting on Steam' : `Hosting, code ${net.code}`);

  // ---------- menu hook ----------
  if (menu && Array.isArray(menu.extras)) {
    menu.extras.push({
      label: 'Play with friends',
      get sub() { return net.mode === 'host' ? hostingLabel() : net.mode === 'guest' ? (onSteam() ? 'In a game on Steam' : `In a game, code ${net.code}`) : ''; },
      run: (menuView) => open(menuView === 'title' ? 'title' : 'pause'),
    });
    if (menu.refresh) menu.refresh();
  }
  net.on('status', (t) => toast(t));
  net.on('mode', () => { if (menu && menu.refresh) menu.refresh(); if (isOpen && !busy) { view = sessionView(); render(); } listDirty = true; });
  net.on('peerJoin', () => { listDirty = true; if (isOpen && (view === 'host' || view === 'guest')) render(); });
  net.on('peerLeave', () => { listDirty = true; if (isOpen && (view === 'host' || view === 'guest')) render(); });
  net.on('available', () => { if (isOpen && (view === 'checking' || view === 'unavailable')) { view = net.available ? sessionView() : 'unavailable'; render(); } });
  net.on('invite', (inv) => takeInvite(inv));
  // an invite accepted in Steam before the game had started (Steam started the game for it)
  net.ready.then(() => { if (net.invites) net.invites.take().then((inv) => { if (inv) takeInvite(inv); }); });
  function loadPrefs() {
    let p = {};
    try { p = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') || {}; } catch (e) { p = {}; }
    return { name: cleanName(p.name) || '', pal: PAL_KEYS.includes(p.pal) ? p.pal : PAL_KEYS[0] };
  }
  function savePrefs() { try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch (e) { /* storage blocked: fine */ } }
  function sessionView() { return net.mode === 'host' ? 'host' : net.mode === 'guest' ? 'guest' : 'start'; }

  // ---------- toasts ----------
  const toasts = [];
  function toast(text, secs = 4) {
    if (!text) return;
    const el = document.createElement('div'); el.className = 'twl-toast'; el.textContent = text;
    toastsEl.appendChild(el); toasts.push({ el, ttl: secs });
    while (toasts.length > 3) toasts.shift().el.remove();
  }

  // ---------- screens ----------
  const btn = (act, label, cls = '', extra = '') => `<button type="button" class="twl-btn ${cls}" data-act="${act}" ${extra}>${esc(label)}</button>`;
  function identityFields() {
    return `<label>Your name<input type="text" id="twlName" maxlength="16" autocomplete="nickname" spellcheck="false" value="${esc(prefs.name)}" placeholder="Shown to the others"></label>
      <fieldset class="twl-pals" role="radiogroup" aria-label="Your colours"><legend>Your colours</legend>
      ${PAL_KEYS.map((k) => `<button type="button" class="twl-pal" role="radio" aria-checked="${k === prefs.pal}" data-pal="${k}"><i style="background:${palColour(k)}"></i>${esc(palLabel(k))}</button>`).join('')}
      </fieldset>`;
  }
  function playersHtml() {
    const me = `<li><i class="twl-dot" style="background:${palColour(prefs.pal)}"></i>${esc(prefs.name || 'Sailor')} (you)<small>${net.mode === 'host' ? 'host' : 'guest'}</small></li>`;
    const others = net.peers().map((p) => `<li><i class="twl-dot" style="background:${palColour(p.pal)}"></i>${esc(p.name)}<small>${p.role === 'host' ? 'host' : 'guest'}</small></li>`).join('');
    return `<ul class="twl-players">${me}${others}</ul>${net.peers().length ? '' : '<p class="twl-wait">Waiting for friends to join…</p>'}`;
  }
  function html() {
    const back = from === 'title' ? 'Back to the title' : 'Back to the menu';
    if (view === 'checking') return `<h1 id="twlH">Play with friends</h1><div class="twl-panel"><p class="twl-text">Checking whether co-op works here…</p>${btn('back', back)}</div>`;
    if (view === 'unavailable') return `<h1 id="twlH">Play with friends</h1><div class="twl-panel"><p class="twl-text">${esc(UNAVAILABLE)}</p>
      <p class="twl-note">Here you can keep playing on your own.</p>${btn('back', back, 'primary')}</div>`;
    if (view === 'start') return `<h1 id="twlH">Play with friends</h1><p class="twl-lead">Up to 4 players on one boat.</p>
      <div class="twl-panel">${btn('to-host', 'Host a game', 'primary')}${btn('to-join', 'Join a game')}${btn('back', back)}</div>`;
    if (view === 'host-setup') return `<h1 id="twlH">Host a game</h1><p class="twl-lead">${onSteam() ? 'Then invite your Steam friends.' : 'You get a code to give your friends.'}</p>
      <div class="twl-panel">${identityFields()}<p class="twl-msg" role="alert">${esc(msg)}</p>
      ${btn('host', busy ? 'Opening the game…' : 'Start hosting', 'primary', busy ? 'disabled' : '')}${btn('to-start', 'Back')}</div>`;
    if (view === 'join' && onSteam()) return `<h1 id="twlH">Join a game</h1>
      <div class="twl-panel"><p class="twl-text">${esc(busy ? "Joining your friend's game…" : STEAM_JOIN)}</p><p class="twl-msg" role="alert">${esc(msg)}</p>
      ${btn('to-start', 'Back', '', busy ? 'disabled' : '')}</div>`;
    if (view === 'join') return `<h1 id="twlH">Join a game</h1><p class="twl-lead">Type the code your friend sees on their screen.</p>
      <div class="twl-panel"><label>Game code<input type="text" id="twlCode" class="code" maxlength="4" autocomplete="off" autocapitalize="characters" spellcheck="false" inputmode="text" value="${esc(codeDraft)}" placeholder="K7QF"></label>
      ${identityFields()}<p class="twl-msg" role="alert">${esc(msg)}</p>
      ${btn('join', busy ? `Looking for game ${codeDraft}…` : 'Join', 'primary', busy ? 'disabled' : '')}${btn('to-start', 'Back')}</div>`;
    if (view === 'invite') return `<h1 id="twlH">Join your friend's game?</h1>
      <div class="twl-panel"><p class="twl-text">Steam started Tidewright to join a game. Join it only if a friend invited you.</p>
      ${btn('invite-yes', 'Join', 'primary')}${btn('invite-no', 'No thanks')}</div>`;
    if (view === 'host' && onSteam()) return `<h1 id="twlH">You are hosting</h1>
      <div class="twl-panel">${btn('invite', 'Invite Steam friends', 'primary')}
      <p class="twl-note">Friends accept your invite in Steam, or choose Join Game on your name in their Steam friends list.</p>
      ${playersHtml()}<p class="twl-msg" role="alert">${esc(msg)}</p>
      ${btn('play', from === 'title' ? 'Start sailing' : 'Back to the game')}${btn('stop', 'Stop hosting', 'danger')}</div>`;
    if (view === 'host') return `<h1 id="twlH">You are hosting</h1>
      <div class="twl-panel"><p class="twl-note">Your game code</p><div class="twl-code" id="twlCodeShow">${esc(net.code || '')}</div>
      ${btn('copy', copied || 'Copy code')}
      <p class="twl-note">Friends open the same demo, choose Play with friends, then Join a game, and type this code.</p>
      ${playersHtml()}<p class="twl-msg" role="alert">${esc(msg)}</p>
      ${btn('play', from === 'title' ? 'Start sailing' : 'Back to the game', 'primary')}${btn('stop', 'Stop hosting', 'danger')}</div>`;
    if (view === 'guest') {
      const h = net.peers().find((p) => p.role === 'host');
      return `<h1 id="twlH">${esc(h ? `You are in ${h.name}'s game` : 'You are in a game')}</h1><p class="twl-lead">${esc(onSteam() ? 'On Steam' : `Code ${net.code || ''}`)}</p>
      <div class="twl-panel">${playersHtml()}${btn('play', from === 'title' ? 'Start sailing' : 'Back to the game', 'primary')}${btn('leave', 'Leave the game', 'danger')}</div>`;
    }
    return '';
  }
  function render(focusSel) {
    col.innerHTML = html();
    root.classList.toggle('on', isOpen);
    if (!isOpen) return;
    const t = (focusSel && col.querySelector(focusSel)) || col.querySelector('input, .twl-btn:not([disabled])');
    if (t) t.focus({ preventScroll: true });
  }
  function go(v, focusSel) { view = v; msg = ''; copied = ''; render(focusSel); }

  function open(fromView = 'pause') {
    from = fromView === 'title' ? 'title' : 'pause';
    isOpen = true; activeLobby = onKey;
    if (menu) menu.suspend = true;
    menuEl(true); toastsEl.classList.add('low');
    msg = ''; copied = '';
    view = net.available ? sessionView() : 'checking';
    render();
    if (!net.available) net.ready.then((ok) => { if (isOpen && view === 'checking') { view = ok ? sessionView() : 'unavailable'; render(); } });
  }
  function close(toGame = false) {
    if (!isOpen) return;
    isOpen = false; activeLobby = null; root.classList.remove('on');
    menuEl(false); toastsEl.classList.remove('low');
    if (document.activeElement && root.contains(document.activeElement)) document.activeElement.blur();
    if (menu) {
      menu.suspend = false;
      if (toGame) {
        if (from === 'title' && menu.onTitle) menu.act(state && state.hasSave && state.hasSave() ? 'continue' : 'new-yes');
        else menu.close();
      } else if (menu.refresh) menu.refresh();
    }
  }

  // the menu stays open underneath; hide it so the two panels do not show through each other
  function menuEl(hide) { const m = document.getElementById('twm'); if (m) m.style.visibility = hide ? 'hidden' : ''; }
  function readIdentity() {
    const n = col.querySelector('#twlName');
    if (n) prefs.name = cleanName(n.value);
    savePrefs();
    return { name: prefs.name || (net.invites && net.invites.selfName) || 'Sailor', pal: prefs.pal };
  }
  async function doHost() {
    if (busy) return;
    const id = readIdentity();
    busy = true; msg = ''; render();
    const r = await net.host(id);
    busy = false;
    if (!isOpen) return;
    if (r.ok) go('host', onSteam() ? '[data-act="invite"]' : '[data-act="copy"]'); else { msg = r.reason; render(); }
  }
  async function doJoin() {
    if (busy) return;
    const c = col.querySelector('#twlCode');
    codeDraft = normalizeCode(c ? c.value : codeDraft).slice(0, 4);
    const id = readIdentity();
    busy = true; msg = ''; render();
    const r = await net.join(codeDraft, id);
    busy = false;
    if (!isOpen) return;
    if (r.ok) { const h = net.peers().find((p) => p.role === 'host'); toast(h ? `You joined ${h.name}'s game.` : 'You joined the game.'); close(true); }
    else { msg = r.reason; render('#twlCode'); }
  }
  // Steam: the player accepted a friend's invite in Steam (or Steam started the game for it). Join at once, with the name
  // and colours they last used; an invite cannot be taken while already in a game.
  function takeInvite(inv) {
    if (!inv) return;
    if (inv.error) { toast(inv.error, 6); return; }
    if (!inv.code) return;
    const c = normalizeCode(inv.code).slice(0, 4);
    if ((busy && view === 'join' && codeDraft === c) || (net.mode === 'guest' && net.code === c)) return;   // already on it
    if (net.mode !== 'solo' || busy) {
      if (net.invites) net.invites.decline();
      toast(net.mode === 'host' ? 'A Steam friend invited you. Stop hosting first, then accept the invite again.'
        : 'A Steam friend invited you. Leave this game first, then accept the invite again.', 6);
      return;
    }
    if (!isOpen) open(menu && menu.onTitle ? 'title' : 'pause');
    codeDraft = c;
    if (inv.confirm) { go('invite', '[data-act="invite-yes"]'); return; }   // from the command line: ask first
    view = 'join'; msg = ''; render();
    doJoin();
  }
  async function copyCode() {
    const text = net.code || '';
    let ok = false;
    try { if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(text); ok = true; } } catch (e) { ok = false; }
    if (!ok) {
      try {
        const ta = document.createElement('textarea'); ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
        document.body.appendChild(ta); ta.select(); ok = document.execCommand('copy'); ta.remove();
      } catch (e) { ok = false; }
    }
    copied = ok ? 'Copied' : 'Copy is blocked here: read the code out instead';
    if (isOpen && view === 'host') { const b = col.querySelector('[data-act="copy"]'); if (b) b.textContent = copied; }
  }
  function act(a) {
    switch (a) {
      case 'back': close(false); return;
      case 'to-start': readIdentity(); go('start'); return;
      case 'to-host': go('host-setup'); return;
      case 'to-join': go('join'); return;
      case 'host': doHost(); return;
      case 'join': doJoin(); return;
      case 'copy': copyCode(); return;
      case 'invite': if (net.invites) net.invites.inviteFriends(); return;
      case 'invite-yes': view = 'join'; msg = ''; render(); doJoin(); return;
      case 'invite-no': if (net.invites) net.invites.decline(); go('start'); return;
      case 'play': close(true); return;
      case 'stop': case 'leave': net.leave(); toast(a === 'stop' ? 'You stopped hosting. Your friends sail on their own now.' : 'You left the game.'); go('start'); return;
    }
  }
  root.addEventListener('click', (e) => {
    const p = e.target.closest && e.target.closest('[data-pal]');
    if (p) { prefs.pal = p.dataset.pal; savePrefs(); for (const b of col.querySelectorAll('[data-pal]')) b.setAttribute('aria-checked', String(b === p)); return; }
    const b = e.target.closest && e.target.closest('[data-act]');
    if (b && !b.disabled) act(b.dataset.act);
  });
  root.addEventListener('input', (e) => {
    if (e.target.id === 'twlCode') {
      const v = normalizeCode(e.target.value).split('').filter((ch) => CODE_ALPHABET.includes(ch) || /[0O1I]/.test(ch)).join('').slice(0, 4);
      if (v !== e.target.value) e.target.value = v;
      codeDraft = v;
    }
  });
  for (const t of ['pointerdown', 'mousedown', 'click', 'dblclick', 'contextmenu', 'touchstart', 'wheel']) root.addEventListener(t, (e) => e.stopPropagation(), { passive: true });

  function onKey(e) {
    if (isAction(e, 'fps')) return;   // the graphics panel's key
    e.stopImmediatePropagation();
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'Escape') {
      e.preventDefault(); if (e.repeat || busy) return;
      if (view === 'invite') act('invite-no'); else if (view === 'host-setup' || view === 'join') act('to-start'); else close(false);   // back to the menu it came from
      return;
    }
    if ((e.code === 'Enter' || e.code === 'NumpadEnter') && !e.repeat) {
      const t = e.target;
      if (t && t.tagName === 'INPUT') { e.preventDefault(); if (view === 'join') doJoin(); else if (view === 'host-setup') doHost(); }
      else if (t && t.dataset && t.dataset.act && root.contains(t)) { e.preventDefault(); act(t.dataset.act); }
    }
  }

  // ---------- in-game player list ----------
  let listDirty = true, listT = 0, listSig = '';
  function connText(c) { return c === 'slow' ? 'slow connection' : c === 'lost' ? 'connection lost' : ''; }
  function updateList() {
    const on = net.mode !== 'solo' && !(menu && menu.onTitle);
    listEl.classList.toggle('on', on);
    if (!on) { listSig = ''; return; }
    const peers = net.peers();
    let sig = net.mode + net.code + (net.connected ? 1 : 0) + prefs.name + prefs.pal;
    for (const p of peers) sig += '|' + p.peer + p.name + p.pal + p.role + p.conn;
    if (sig === listSig) return;
    listSig = sig;
    const row = (pal, name, role, c) => `<div><i class="twl-dot" style="background:${palColour(pal)}"></i><span>${esc(name)}</span><small class="${c ? 'bad' : ''}">${esc(c || role)}</small></div>`;
    listEl.innerHTML = `<h2>${esc(net.mode === 'host' ? hostingLabel() : onSteam() ? 'On Steam' : `Code ${net.code || ''}`)}</h2>`
      + row(prefs.pal, (prefs.name || 'Sailor') + ' (you)', net.mode === 'host' ? 'host' : 'guest', net.connected ? '' : 'connection lost')
      + peers.map((p) => row(p.pal, p.name, p.role === 'host' ? 'host' : 'guest', connText(p.conn))).join('');
  }

  function update(dt) {
    for (let i = toasts.length - 1; i >= 0; i--) {
      const t = toasts[i]; t.ttl -= dt;
      if (t.ttl <= 0.35 && !t.el.classList.contains('out')) t.el.classList.add('out');
      if (t.ttl <= 0) { t.el.remove(); toasts.splice(i, 1); }
    }
    listT -= dt;
    if (listT <= 0 || listDirty) { listT = 0.25; listDirty = false; updateList(); }
  }

  render();
  return api;
}
