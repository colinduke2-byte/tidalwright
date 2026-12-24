// Tidewright closed beta on screen: the version label, the error log and "Send feedback" (docs/BETA.md).
// Usage (index.html): const beta = createBeta({ state, menu, renderer, settings, get: () => window.__tw }); beta.update(dt) each frame.
// The plain parts (version, report text, the GitHub link) are in beta-rules.js.
//
// The error log starts when this module loads (index.html imports it among the first), so errors while the game builds
// are caught too. It keeps the last few errors of this run in memory only; a report includes them only if the player
// keeps "Include game details" on, and nothing leaves the computer until the player sends, copies or saves the report.
import { VERSION, CHANNEL, VERSION_LABEL, SHORT_LABEL, FEEDBACK, KINDS, LIMITS, createErrorLog, errorText, composeReport,
  githubIssueUrl, feedbackLink, reportFileName } from './beta-rules.js';
import { isAction } from './controls-settings.js';

const DESKTOP = (typeof window !== 'undefined' && window.tidewrightDesktop) || null;
const T0 = typeof performance !== 'undefined' ? performance.now() : 0;
const runSecs = () => (performance.now() - T0) / 1000;

// ---- the error log, from the first moment ----------------------------------------------------------------------------
export const errors = createErrorLog({ now: runSecs });
if (typeof window !== 'undefined') {
  window.addEventListener('error', (e) => {
    if (e && e.target && e.target !== window && e.target.tagName) { errors.add('load', `${e.target.tagName.toLowerCase()} failed to load`, e.target.src || e.target.href || ''); return; }   // a script or image that failed
    errors.add('error', errorText(e.error) || e.message || 'unknown error', e.filename ? `${e.filename}:${e.lineno}` : '');
  }, true);
  window.addEventListener('unhandledrejection', (e) => errors.add('promise', errorText(e.reason) || 'a promise failed'));
  const orig = console.error;
  console.error = function (...args) {
    try { errors.add('console', args.map((a) => (typeof a === 'string' ? a : errorText(a))).join(' ')); } catch (e) { /* never in the way */ }
    return orig.apply(this, args);
  };
}

const CSS = `
.twb, .twb * { box-sizing: border-box; }
.twb { --u: clamp(14px, calc(0.35vw + 0.35vh + 9px), 36px); position: fixed; inset: 0; z-index: 60; display: none; color: #eaf7ff;
  font: 400 var(--u)/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; background: rgba(4,16,26,0.62); }
.twb.on { display: block; }
.twb-scroll { position: absolute; inset: 0; overflow: auto; display: flex; overscroll-behavior: contain;
  padding: max(16px, env(safe-area-inset-top)) max(16px, env(safe-area-inset-right)) max(16px, env(safe-area-inset-bottom)) max(16px, env(safe-area-inset-left)); }
.twb-col { margin: auto; width: min(32em, 100%); display: flex; flex-direction: column; gap: .8em; }
.twb h1 { margin: 0; font-weight: 400; font-size: 2em; text-align: center; letter-spacing: .02em; text-shadow: 0 2px 20px rgba(0,0,0,.5); }
.twb-lead { margin: -.3em 0 0; text-align: center; color: #a9cbe0; font-size: .92em; }
.twb-panel { background: rgba(8,30,46,0.82); backdrop-filter: blur(4px); border-radius: 10px; padding: .8em; display: grid; gap: .65em; }
.twb-btn { appearance: none; border: 0; border-radius: 8px; min-height: max(40px, 2.5em); padding: .35em 1em; cursor: pointer; flex: 1;
  background: rgba(255,255,255,0.08); color: #eaf7ff; font: inherit; font-size: 1em; }
.twb-btn:hover { background: rgba(255,255,255,0.17); }
.twb-btn.primary { background: #ffd27a; color: #10293a; font-weight: 600; }
.twb-btn.primary:hover { background: #ffdd96; }
.twb-btn[aria-pressed="true"] { background: rgba(255,210,122,0.28); box-shadow: inset 0 0 0 2px #ffd27a; }
.twb-btn:disabled { opacity: .5; cursor: default; }
.twb-btn:focus-visible, .twb input:focus-visible, .twb textarea:focus-visible { outline: 3px solid #ffd27a; outline-offset: 2px; }
.twb-row { display: flex; gap: .5em; flex-wrap: wrap; }
.twb label { display: grid; gap: .25em; color: #a9cbe0; font-size: .9em; }
.twb input[type=text], .twb textarea { font: inherit; font-size: 1em; color: #eaf7ff; background: rgba(0,0,0,0.28); border: 1px solid rgba(255,255,255,0.18);
  border-radius: 8px; padding: .45em .6em; width: 100%; }
.twb textarea { min-height: 7em; resize: vertical; }
.twb .twb-check { display: flex; gap: .5em; align-items: center; color: #eaf7ff; font-size: .95em; }
.twb .twb-check input { width: 1.1em; height: 1.1em; }
.twb details { color: #a9cbe0; font-size: .82em; }
.twb summary { cursor: pointer; }
.twb pre { white-space: pre-wrap; word-break: break-word; max-height: 14em; overflow: auto; background: rgba(0,0,0,0.25); border-radius: 6px; padding: .5em; margin: .4em 0 0; font-size: .95em; }
.twb-msg { margin: 0; padding: .5em .8em; border-radius: 8px; background: rgba(143,227,176,0.14); color: #c9f3d8; font-size: .92em; }
.twb-msg.bad { background: rgba(255,170,150,0.14); color: #ffd3c8; }
.twb-msg:empty { display: none; }
.twb-note { margin: 0; color: #a9cbe0; font-size: .85em; text-align: center; }
.tw-betatag { position: fixed; left: 50%; bottom: max(calc(3px * var(--hud-z, 1)), env(safe-area-inset-bottom)); transform: translateX(-50%); z-index: 30; pointer-events: none;
  font: 500 calc(11px * var(--hud-z, 1))/1.2 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: rgba(234,247,255,0.5); text-shadow: 0 1px 3px rgba(0,0,0,0.6); white-space: nowrap; }
body.tw-pm .tw-betatag { display: none; }
`;

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const round = (v) => (Number.isFinite(v) ? Math.round(v) : null);
function browserName() {
  const ua = (typeof navigator !== 'undefined' && navigator.userAgent) || '';
  const m = ua.match(/(Edg|OPR|Firefox|Chrome|Version)\/(\d+)/);
  const name = !m ? 'unknown browser' : m[1] === 'Edg' ? 'Edge' : m[1] === 'OPR' ? 'Opera' : m[1] === 'Version' ? 'Safari' : m[1];
  const os = /Windows/.test(ua) ? 'Windows' : /Mac OS X|Macintosh/.test(ua) ? (/(iPhone|iPad)/.test(ua) ? 'iOS' : 'macOS') : /Android/.test(ua) ? 'Android' : /Linux/.test(ua) ? 'Linux' : 'unknown system';
  return `${name}${m ? ' ' + m[2] : ''} on ${os}`;
}

let activeBeta = null;   // the open feedback panel's key handler (capture phase, ahead of the game's keys)
if (typeof window !== 'undefined') window.addEventListener('keydown', (e) => { if (activeBeta) activeBeta(e); }, true);

export function createBeta({ state, menu, renderer, settings, get = () => window.__tw }) {
  const style = document.createElement('style'); style.textContent = CSS; document.head.appendChild(style);
  const tag = document.createElement('div'); tag.className = 'tw-betatag'; tag.textContent = SHORT_LABEL; tag.setAttribute('aria-hidden', 'true');
  const root = document.createElement('div'); root.className = 'twb'; root.id = 'twb';
  root.innerHTML = '<div class="twb-scroll"><section class="twb-col" role="dialog" aria-modal="true" aria-labelledby="twbH"></section></div>';
  const col = root.querySelector('.twb-col');
  document.body.append(root);
  if (CHANNEL === 'beta') document.body.append(tag);

  const draft = { kind: 'bug', summary: '', text: '', include: true };
  let isOpen = false, from = 'pause', msg = '', msgBad = false, done = false, busy = false, preview = '', warned = false;
  const api = { update, open, close, get isOpen() { return isOpen; }, errors, version: VERSION, label: VERSION_LABEL, gatherDetails, buildReport };

  // ---------- the menus: title and pause ----------
  if (menu && Array.isArray(menu.extras)) {
    menu.extras.push({ label: 'Send feedback', sub: 'Report a bug or share an idea with the team.', show: (v) => v === 'title' || v === 'pause', run: (v) => open(v === 'title' ? 'title' : 'pause') });
    if (menu.refresh) menu.refresh();
  }

  // ---------- what the game knows, for a bug report ----------
  let gpuName = null;
  function gpu() {
    if (gpuName != null) return gpuName;
    gpuName = '';
    try {
      const gl = renderer && renderer.getContext && renderer.getContext();
      const ext = gl && gl.getExtension('WEBGL_debug_renderer_info');
      gpuName = String((ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) || (gl && gl.getParameter(gl.RENDERER)) || '');
    } catch (e) { gpuName = ''; }
    return gpuName;
  }
  async function gatherDetails() {
    const tw = get() || {}, g = (state && state.g) || {}, d = {};
    d.Version = `${VERSION_LABEL} (${VERSION})`;
    let info = null;
    if (DESKTOP && DESKTOP.info) { try { info = await DESKTOP.info(); } catch (e) { info = null; } }
    d.Where = DESKTOP ? `desktop app${info ? `, ${info.platform} ${info.arch || ''}, Electron ${info.electron}, Chrome ${info.chrome}` : ''}` : `web link, ${browserName()}`;
    if (info && info.gpu) d['GPU status'] = `${info.gpu.webgl}${info.gpu.software ? ' (drawn in software)' : ''}`;
    if (info && info.steam) d.Steam = info.steam.available ? 'running' : `off (${info.steam.reason || 'no app ID'})`;
    d['Graphics card'] = gpu() || 'unknown';
    d.Screen = `${window.innerWidth} x ${window.innerHeight} at ${Math.round((window.devicePixelRatio || 1) * 100) / 100}x`;
    try {
      const s = settings && settings.settings;
      if (s) d.Graphics = `${s.preset}, scale ${Math.round(s.scale * 100)}%, shadows ${s.shadows ? s.shadowSize : 'off'}, reflections ${s.reflections ? 'on' : 'off'}, far shadows ${s.farShadows ? 'on' : 'off'}${s.limit ? `, capped at ${s.cap} fps` : ''}`;
      if (settings && Number.isFinite(settings.fps)) d['Frame rate'] = `${round(settings.fps)} fps, 1% low ${round(settings.fpsLow) ?? '?'} fps`;
    } catch (e) { /* settings missing in a test page */ }
    try {
      const onTitle = menu && menu.onTitle;
      d.Game = onTitle ? 'on the title screen' : `${(g.mode && g.mode.id) || 'normal'} mode, ${state.clockText()}`;
      const p = tw.player;
      if (p && !onTitle) {
        const pos = p.position || {};
        d.Player = `${p.mode || '?'} at x ${round(pos.x)}, z ${round(pos.z)}${Number.isFinite(pos.y) && pos.y < -0.5 ? `, ${Math.round(-pos.y * 10) / 10} m deep` : ''}`;
        const tier = tw.yard && tw.yard.shown ? tw.yard.shown.tier : g.yard ? g.yard.tier : null;
        if (Number.isFinite(tier)) { const { TIERS } = await import('./shipyard.js'); if (TIERS[tier]) d.Boat = TIERS[tier].name; }   // (loaded already; not imported at the top, so this module stays early in index.html's load order)
      }
      const net = tw.net;
      if (net && net.mode && net.mode !== 'solo') d['Co-op'] = `${net.mode}, ${(net.peers ? net.peers().length : 0) + 1} players${net.invites ? ', on Steam' : ''}`;
      else d['Co-op'] = 'solo';
    } catch (e) { d.Game = 'could not be read'; }
    d['Played this run'] = `${Math.round(runSecs() / 60)} min`;
    return d;
  }
  async function buildReport() {
    const details = draft.include ? await gatherDetails() : {};
    let logTail = [];
    if (draft.include && DESKTOP && DESKTOP.reports) { try { logTail = (await DESKTOP.reports.logTail()) || []; } catch (e) { logTail = []; } }
    return composeReport({ kind: draft.kind, summary: draft.summary, text: draft.text, include: draft.include, details, errors: errors.entries, logTail });
  }

  // ---------- the panel ----------
  const dest = () => (githubIssueUrl({ title: '', body: '' }) ? 'github' : feedbackLink() ? 'link' : null);
  function html() {
    if (done) {
      return `<h1 id="twbH">Thank you</h1>
        <div class="twb-panel"><p class="twb-msg${msgBad ? ' bad' : ''}" role="status">${esc(msg)}</p>
          <div class="twb-row"><button type="button" class="twb-btn primary" data-act="close">Back to the game</button>
          <button type="button" class="twb-btn" data-act="again">Write another report</button></div></div>`;
    }
    const d = dest();
    const kinds = KINDS.map((k) => `<button type="button" class="twb-btn" data-act="kind" data-kind="${k.id}" aria-pressed="${draft.kind === k.id}">${esc(k.label)}</button>`).join('');
    return `<h1 id="twbH">Send feedback</h1>
      <p class="twb-lead">${esc(VERSION_LABEL)}. Thank you for testing Tidewright.</p>
      <div class="twb-panel">
        <div class="twb-row" role="group" aria-label="What kind of report">${kinds}</div>
        <label>In a few words
          <input type="text" id="twbSum" maxlength="${LIMITS.summary}" value="${esc(draft.summary)}" placeholder="${draft.kind === 'bug' ? 'The boat sank at the jetty' : draft.kind === 'idea' ? 'A way to name my fish' : 'What it is about'}" autocomplete="off" spellcheck="true"></label>
        <label>${draft.kind === 'bug' ? 'What happened, and what were you doing just before?' : 'Tell us more'}
          <textarea id="twbText" maxlength="${LIMITS.text}" spellcheck="true">${esc(draft.text)}</textarea></label>
        <label class="twb-check"><input type="checkbox" id="twbInc"${draft.include ? ' checked' : ''}> Include game details (version, graphics card, settings, where you are, recent errors${DESKTOP ? ', the end of the game log' : ''})</label>
        <details id="twbPrev"><summary>See exactly what the report holds</summary><pre>${esc(preview || 'Opening…')}</pre></details>
        <p class="twb-msg${msgBad ? ' bad' : ''}" role="status">${esc(msg)}</p>
        <div class="twb-row">
          ${d ? `<button type="button" class="twb-btn primary" data-act="send">${d === 'github' ? 'Send report' : 'Open the feedback form'}</button>` : ''}
          <button type="button" class="twb-btn${d ? '' : ' primary'}" data-act="copy">Copy report</button>
          <button type="button" class="twb-btn" data-act="save">Save as a file</button>
        </div>
        <div class="twb-row"><button type="button" class="twb-btn" data-act="close">Cancel</button></div>
      </div>
      <p class="twb-note">${d === 'github' ? 'Send report opens the report in your web browser, ready to post. Nothing is sent until you post it there.'
        : d === 'link' ? 'The report is copied, then the form opens in your web browser: paste it there.'
        : 'Copy the report or save it as a file, then send it to the person who invited you to the beta.'} Your name and saved game are never included.</p>`;
  }
  function render(focusSel) {
    col.innerHTML = html();
    root.classList.add('on');
    const t = (focusSel && col.querySelector(focusSel)) || col.querySelector('input, .twb-btn');
    if (t) t.focus({ preventScroll: true });
  }
  function readForm() {
    const s = col.querySelector('#twbSum'), t = col.querySelector('#twbText'), i = col.querySelector('#twbInc');
    if (s) draft.summary = s.value; if (t) draft.text = t.value; if (i) draft.include = i.checked;
  }
  let previewTimer = 0;
  function refreshPreview() {
    clearTimeout(previewTimer);
    previewTimer = setTimeout(async () => {
      if (!isOpen || done) return;
      readForm();
      const r = await buildReport();
      preview = r.text;
      const pre = col.querySelector('#twbPrev pre'); if (pre) pre.textContent = preview;
    }, 250);
  }
  function say(text, bad = false) { msg = text; msgBad = bad; const m = col.querySelector('.twb-msg'); if (m) { m.textContent = text; m.classList.toggle('bad', bad); } }

  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch (e) { /* fall back below */ }
    try {   // older or sandboxed pages: a hidden text box and the copy command
      const ta = document.createElement('textarea'); ta.value = text; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;left:-9999px;top:0';
      document.body.appendChild(ta); ta.select(); const ok = document.execCommand('copy'); ta.remove(); return ok;
    } catch (e) { return false; }
  }
  function openPage(url) {   // (with noopener, open() returns null even when it worked, so a blocked page cannot be told apart)
    try { window.open(url, '_blank', 'noopener'); return true; } catch (e) { return false; }
  }
  function finish(text, bad = false) { msg = text; msgBad = bad; done = !bad; if (done) { draft.summary = ''; draft.text = ''; preview = ''; } render(done ? '[data-act="close"]' : null); }

  async function act(a, el) {
    if (busy && a !== 'close') return;
    switch (a) {
      case 'kind': readForm(); draft.kind = el.dataset.kind; render(`[data-kind="${draft.kind}"]`); refreshPreview(); return;
      case 'close': close(); return;
      case 'again': done = false; msg = ''; render('#twbSum'); refreshPreview(); return;
    }
    readForm();
    if (!draft.summary.trim() && !draft.text.trim()) { say('Write a few words first, so the team knows what the report is about.', true); const s = col.querySelector('#twbSum'); if (s) s.focus(); return; }
    busy = true;
    try {
      const r = await buildReport();
      if (a === 'copy') {
        if (await copyText(r.text)) finish('The report is copied. Paste it into a message to the person who invited you to the beta.');
        else say('The report could not be copied here. Try "Save as a file" instead.', true);
      } else if (a === 'save') {
        if (DESKTOP && DESKTOP.reports) {
          const res = await DESKTOP.reports.save(r.text);
          if (res && res.ok) { finish(`Saved as ${res.file} in the game's reports folder, which is now open. Send that file to the person who invited you to the beta.`); DESKTOP.reports.show(res.file); }
          else say(`The report could not be saved${res && res.error ? ` (${res.error})` : ''}. Try "Copy report" instead.`, true);
        } else {
          try {
            const a2 = document.createElement('a'); a2.href = URL.createObjectURL(new Blob([r.text], { type: 'text/plain' })); a2.download = reportFileName();
            document.body.appendChild(a2); a2.click(); a2.remove(); setTimeout(() => URL.revokeObjectURL(a2.href), 4000);
            finish(`The report is downloading as ${a2.download}. Send that file to the person who invited you to the beta.`);
          } catch (e) { say('The report could not be saved here. Try "Copy report" instead.', true); }
        }
      } else if (a === 'send') {
        const url = githubIssueUrl(r);
        if (url) { if (openPage(url)) finish(`The report opened in your web browser. Check it and post it there to send it.${DESKTOP ? '' : ' If no new page opened, your browser blocked it: use Copy report instead.'}`); else say('Your browser blocked the new page. Copy the report instead.', true); }
        else if (feedbackLink()) {
          const copied = await copyText(r.text);
          if (openPage(feedbackLink())) finish(copied ? 'The report is copied and the feedback form opened in your browser. Paste the report there.' : 'The feedback form opened in your browser. The report could not be copied, so describe the problem there.');
          else say('Your browser blocked the new page. Copy the report instead.', true);
        }
      }
    } finally { busy = false; }
  }

  function onKey(e) {
    const typing = e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA');
    if (!typing && isAction(e, 'fps')) return;
    e.stopImmediatePropagation();                       // typing here never reaches the game's keys
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'Escape') { e.preventDefault(); if (!e.repeat) close(); return; }
    if ((e.code === 'Enter' || e.code === 'NumpadEnter') && !e.repeat) {
      const t = e.target;
      if (t && t.dataset && t.dataset.act && root.contains(t)) { e.preventDefault(); act(t.dataset.act, t); }
      else if (t && t.id === 'twbSum') { e.preventDefault(); const x = col.querySelector('#twbText'); if (x) x.focus(); }
    }
  }
  root.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('[data-act]'); if (b) act(b.dataset.act, b); });
  root.addEventListener('input', () => { refreshPreview(); if (msgBad) say(''); });
  root.addEventListener('change', refreshPreview);
  root.addEventListener('toggle', refreshPreview, true);
  for (const t of ['pointerdown', 'mousedown', 'click', 'dblclick', 'contextmenu', 'touchstart', 'wheel']) root.addEventListener(t, (e) => e.stopPropagation(), { passive: true });

  function menuEl(hide) { const m = document.getElementById('twm'); if (m) m.style.visibility = hide ? 'hidden' : ''; }
  function open(fromView = 'pause') {
    if (isOpen) return;
    from = fromView; isOpen = true; done = false; msg = ''; msgBad = false; activeBeta = onKey;
    if (document.pointerLockElement && document.exitPointerLock) document.exitPointerLock();
    if (menu) menu.suspend = true;
    menuEl(true);
    render('#twbSum');
    refreshPreview();
  }
  function close() {
    if (!isOpen) return;
    readForm();
    isOpen = false; activeBeta = null; root.classList.remove('on'); clearTimeout(previewTimer);
    if (done) { done = false; msg = ''; }
    if (document.activeElement && root.contains(document.activeElement)) document.activeElement.blur();
    menuEl(false);
    if (menu) { menu.suspend = false; if (menu.refresh) menu.refresh(); }
  }

  // ---------- each frame ----------
  function update() {
    // the first uncaught error of a run: say once where to report it (not on the title screen, not during a test's fast-forward)
    if (!warned && errors.uncaught > 0 && state && !state.paused && !(menu && menu.onTitle) && CHANNEL === 'beta') {
      warned = true;
      try { state.emit('message', 'Something went wrong in the game. If you notice a problem, report it from the pause menu with Send feedback.'); } catch (e) { /* no HUD */ }
    }
  }
  return api;
}
