// Tidewright: typing with a controller (Phase 10, wave 2). A small on-screen letter picker for every place the game asks for a
// name or a code (the boat's name in the shipyard, the pet's name, your name and the game code in the co-op lobby, the feedback
// box). gamepad.js opens it when the player presses A on a text field while a controller is in use.
//
//   createTextPicker({ value, max, charset })   pure: the grid, the cursor and the text (node tests: tests/ui/padtext.mjs)
//     .move(dx, dy)  .press() -> { done?, cancel? }  .backspace()  .space()  .toggleCase()  .text  .cell  .rows
//   openTextPicker(input, { onClose })           the DOM part: an overlay for one <input> or <textarea>; returns { handle(ev), close() }
//
// The pad drives it through gamepad.js: D-pad or left stick move, A types the letter under the cursor, B cancels, X or LB deletes,
// RB types a space, Y switches capitals and small letters, and the Done button keeps the text. A mouse can click the cells too.

export const GRID = ['ABCDEFGHI', 'JKLMNOPQR', 'STUVWXYZ-', "0123456789'"];
export const ACTIONS_ROW = ['Aa', 'Space', 'Delete', 'Done'];

export function createTextPicker({ value = '', max = 16, charset = null, upper = true } = {}) {
  const limit = Number.isFinite(+max) && +max > 0 ? Math.floor(+max) : 64;
  let text = String(value || '').slice(0, limit), cap = !!upper, row = 0, col = 0;
  const allowed = (ch) => !charset || charset.test(ch);
  const rows = () => [...GRID.map((r) => r.split('')), ACTIONS_ROW.slice()];
  const clampCol = () => { const r = rows()[row]; col = Math.max(0, Math.min(r.length - 1, col)); };
  const api = {
    get text() { return text; }, get upper() { return cap; }, get row() { return row; }, get col() { return col; }, get rows() { return rows(); },
    get cell() { return rows()[row][col]; },
    /** The character a cell types now (capitals or small letters), '' for a command cell. */
    charOf(cell) { return ACTIONS_ROW.includes(cell) ? '' : /[A-Z]/.test(cell) && !cap ? cell.toLowerCase() : cell; },
    move(dx, dy) {
      const n = rows().length;
      if (dy) { const from = rows()[row].length, frac = from > 1 ? col / (from - 1) : 0; row = (row + dy + n) % n; const to = rows()[row].length; col = Math.round(frac * (to - 1)); }
      if (dx) { const len = rows()[row].length; col = (col + dx + len) % len; }
      clampCol(); return api;
    },
    goto(r, c) { const all = rows(); row = Math.max(0, Math.min(all.length - 1, r | 0)); col = c | 0; clampCol(); return api; },
    put(ch) { if (text.length >= limit || !allowed(ch)) return false; text += ch; return true; },
    space() { return text.length > 0 && !text.endsWith(' ') && api.put(' '); },
    backspace() { if (!text) return false; text = text.slice(0, -1); return true; },
    toggleCase() { cap = !cap; return cap; },
    /** Press the cell under the cursor. { done: true } when Done is pressed. */
    press() {
      const c = api.cell;
      if (c === 'Done') return { done: true };
      if (c === 'Delete') { api.backspace(); return {}; }
      if (c === 'Space') { api.space(); return {}; }   // key-ok: a cell of the picker, not a key
      if (c === 'Aa') { api.toggleCase(); return {}; }
      api.put(api.charOf(c));
      // a name starts with a capital and goes on in small letters: after the first letter the picker does it for you
      if (text.length === 1 && cap && /[A-Za-z]/.test(text)) cap = false;
      return {};
    },
  };
  return api;
}

/** True for a field a player types a line into. */
export function isTextField(el) {
  if (!el || !el.tagName) return false;
  if (el.readOnly || el.disabled) return false;
  if (el.tagName === 'TEXTAREA') return true;
  return el.tagName === 'INPUT' && /^(text|search|)$/.test(el.type || '');
}

const CSS = `.twpt{position:fixed;inset:0;z-index:100;display:flex;align-items:center;justify-content:center;background:rgba(2,10,16,.55);font:16px/1.2 system-ui,-apple-system,"Segoe UI",sans-serif;color:#eaf7ff}
.twpt .box{background:rgba(10,28,38,.96);border:1px solid rgba(190,230,255,.3);border-radius:12px;padding:14px 16px;box-shadow:0 10px 30px rgba(0,0,0,.45);max-width:94vw}
.twpt .txt{min-height:1.5em;font-size:1.25em;letter-spacing:.04em;padding:6px 10px;border-radius:6px;background:rgba(0,0,0,.35);border:1px solid rgba(255,255,255,.18);margin-bottom:10px;white-space:pre-wrap;word-break:break-all}
.twpt .txt i{display:inline-block;width:2px;height:1.1em;background:#ffd27a;vertical-align:text-bottom;margin-left:1px}
.twpt .r{display:flex;gap:6px;margin:6px 0;justify-content:center}
.twpt button{font:inherit;min-width:2.2em;padding:7px 8px;border-radius:6px;border:1px solid rgba(255,255,255,.25);background:#1d4150;color:#fff;cursor:pointer}
.twpt button.cur{outline:3px solid #ffd27a;background:#2f6a82}
.twpt .r.cmd button{min-width:5em}
.twpt .help{font-size:.8em;color:#a9c3cb;margin-top:8px;text-align:center}`;

/** Open the picker over `input`. Returns { handle(ev), close(), picker }. ev is a gamepad.js event: the picker takes the ones it
 *  uses and returns true; otherwise false. onClose(committed) runs after it closes. */
export function openTextPicker(input, { onClose = null, doc = typeof document !== 'undefined' ? document : null } = {}) {
  if (!doc) return null;
  const max = input.maxLength > 0 ? input.maxLength : 64;
  const code = input.classList && input.classList.contains('code');   // the lobby's game code: capitals only
  const P = createTextPicker({ value: input.value, max, upper: true, charset: code ? /[A-Za-z0-9]/ : null });
  if (!doc.getElementById('twptCss')) { const st = doc.createElement('style'); st.id = 'twptCss'; st.textContent = CSS; doc.head.appendChild(st); }
  const root = doc.createElement('div'); root.className = 'twpt'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', 'Type with the controller');
  const label = input.getAttribute('aria-label') || (input.labels && input.labels[0] && input.labels[0].firstChild && input.labels[0].firstChild.textContent) || input.placeholder || 'Text';
  root.innerHTML = `<div class="box"><div class="txt" aria-live="polite"></div><div class="rows"></div>
    <div class="help">${String(label).replace(/[<>&]/g, '')}. D-pad moves, A types, B cancels, X deletes, RB space, Y capitals.</div></div>`;
  const txt = root.querySelector('.txt'), rowsEl = root.querySelector('.rows');
  const upperCode = (s) => (code ? s.toUpperCase() : s);
  function draw() {
    txt.textContent = ''; txt.append(upperCode(P.text), doc.createElement('i'));
    rowsEl.textContent = '';
    P.rows.forEach((r, ri) => {
      const d = doc.createElement('div'); d.className = 'r' + (ri === P.rows.length - 1 ? ' cmd' : '');
      r.forEach((c, ci) => {
        const b = doc.createElement('button'); b.type = 'button'; b.tabIndex = -1; b.textContent = ri === P.rows.length - 1 ? c : P.charOf(c);
        if (ri === P.row && ci === P.col) b.className = 'cur';
        b.addEventListener('click', () => { P.goto(ri, ci); act(P.press()); });
        d.appendChild(b);
      });
      rowsEl.appendChild(d);
    });
  }
  function commit() {
    input.value = upperCode(P.text);
    input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new Event('change', { bubbles: true }));
  }
  let closed = false;
  function close(committed) {
    if (closed) return; closed = true;
    if (committed) commit();
    root.remove();
    try { input.focus({ preventScroll: true }); } catch (e) { /* the field went away */ }
    if (onClose) onClose(!!committed);
  }
  function act(r) { if (r && r.done) close(true); else draw(); }
  draw(); doc.body.appendChild(root);
  return {
    picker: P, root, close,
    handle(ev) {
      if (closed) return false;
      if (ev.t === 'key' && ev.code && ev.code.startsWith('Arrow')) {
        if (ev.down) { P.move(ev.code === 'ArrowLeft' ? -1 : ev.code === 'ArrowRight' ? 1 : 0, ev.code === 'ArrowUp' ? -1 : ev.code === 'ArrowDown' ? 1 : 0); draw(); }
        return true;
      }
      if (ev.t === 'key' && ev.code === 'Escape') { if (ev.down) close(false); return true; }
      if (ev.t === 'menu') {
        if (ev.what === 'confirm') act(P.press());
        else if (ev.what === 'prev') { P.backspace(); draw(); } else if (ev.what === 'next') { P.space(); draw(); }
        return true;
      }
      if (ev.t === 'action') {
        if (ev.down && ev.id === 'interact') { P.backspace(); draw(); }
        else if (ev.down && ev.id === 'bag') { P.toggleCase(); draw(); }
        return true;
      }
      return ev.t !== 'mouse';
    },
  };
}
