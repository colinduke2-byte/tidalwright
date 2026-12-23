// Tidewright on a touch screen: one place for messages, and one at a time. Some forty modules each put their own notice somewhere on the
// screen (the message line, a discovery, a new bird, a tip, "Saved", work on offer, the lookout, the tide...). With a mouse there is room;
// on a phone they lay over each other and over the buttons. Here, where the pointer is coarse (and only there):
//   sources    those notices keep their modules, their words and their timing, but are not drawn: they are read (NEWS, STAND below)
//   the queue  createSayQueue: one card; a notice waits its turn and stays long enough to be read; what is always up (the first hour's
//              step, a race) shows when nothing is new
//   cards      what must be itself (it has buttons, or is a page to read) takes the same place, and the queue waits: the first-hour
//              question is alone until it is answered
// The place is under the compass (a phone upright: under the map button, beside the readouts), at most a quarter of the screen.
// tests/ui/touch-overlap.mjs measures every card and button; tests/ui/touchcards-node.mjs has the queue's rules. No words of its own.

const NEWS = ['.msg', '.inv-note', '.poi-toast', '.geo-toast', '.wk-toast', '.lm-toast', '.ru-toast', '.lh-toast', '.bw-toast', '.gd-toast', '.kelp-toast', '.isx-toast', '.twev', '.tw-tip-toast', '.tw-tip-card',
  '.twb-toast', '.twt-toast', '.tw-toast', '.tw-best', '.twj-toast', '.twach-toast', '.twm-toast', '.rp-toasts', '.twl-toasts', '.twcd-score', '.twbd-heard', '.twc-hint', '.twr-sheet', '.tw-tide', '.twset-caps', '.twl-card', '.tw-col .twy-chip'];
const STAND = ['.twfh-hint', '.sailhint', '.twcn-strip', '.twr-hud', '.twb-hud', '.twd-hud', '.twc-chip'];   // up as long as they are true
const CARDS = ['.tw-hudnote', '.twfh-offer', '.fx-photo', '.fly-card', '.poi-note', '.lm-note', '.wk-note', '.lh-card', '.tk-box'];   // themselves, before the queue
const LAST = ['.twsv'];                                                                                    // itself, when nothing is new
const FLOATS = ['.poi-prompt', '.lm-prompt', '.wk-prompt', '.kelp-prompt', '.lh-prompt', '.ru-prompt', '.geo-prompt', '.twe', '.twbk'];   // tags on things in the world: not over a card or a button
export const TOUCH_BUTTONS = ['.touch button', '.tw-tkey', '.tw-tmore', '.tw-touch2 button', '.twg-gear', '.twmap-open', '.twm-pause', '.inv-bar .inv-slot'];

export const SAY = { base: 1.4, word: 0.26, min: 2.4, max: 7, stale: 40, keep: 5, turn: 8 };
const words = (h) => h.replace(/<[^>]*>/g, ' ').split(/\s+/).filter(Boolean).length;
const same = (h) => h.replace(/style="[^"]*"/g, '').replace(/\d+([.:]\d+)?/g, '#');   // a count or a bar that moves is not a new message
/** The queue. see(src, html, on, now, stand): a source as it is now; step(now, hold) -> the html to show, or ''. Times in s. */
export function createSayQueue() {
  const srcs = new Map(), wait = []; let cur = null, turn = 0, at = 0;
  const readT = (h) => Math.min(SAY.max, Math.max(SAY.min, SAY.base + SAY.word * words(h)));
  return {
    see(src, html, on, now, stand = false) {
      let s = srcs.get(src);
      if (!on || !html) { if (s) { srcs.delete(src); if (cur && cur.src === src) cur.on = false; for (const w of wait) if (w.src === src) w.on = false; } return; }
      const k = same(html);
      if (s && s.k === k) { if (s.html !== html) { s.html = html; for (const e of [cur, ...wait]) if (e && e.src === src && e.k === k) e.html = html; } return; }
      if (cur && cur.src === src) cur.on = false;
      srcs.set(src, { k, html, stand }); if (stand) return;
      if ((cur && !cur.stand && cur.k === k) || wait.some((w) => w.k === k)) return;
      wait.push({ src, k, html, t: now, on: true }); if (wait.length > SAY.keep) wait.shift();
    },
    step(now, hold = false) {
      if (hold) { if (cur && !cur.stand && now - cur.from < 1) { wait.unshift(cur); } cur = null; return ''; }
      for (let i = wait.length - 1; i >= 0; i--) if (now - wait[i].t > SAY.stale) wait.splice(i, 1);
      if (cur && !cur.stand && now - cur.from >= readT(cur.html) && (!cur.on || wait.length || now - cur.from > 2 * SAY.max)) cur = null;
      if ((!cur || cur.stand) && wait.length) { cur = wait.shift(); cur.from = now; cur.stand = false; }
      if (!cur || cur.stand) {
        const st = [...srcs].filter(([, s]) => s.stand); cur = null;
        if (st.length) { if (now - at > SAY.turn) { at = now; turn++; } const [src, s] = st[turn % st.length]; cur = { src, k: s.k, html: s.html, stand: true }; }
      }
      return cur ? cur.html : '';
    },
    get waiting() { return wait.length; }, get cur() { return cur; }, clear() { wait.length = 0; cur = null; srcs.clear(); },
  };
}

const CARD = CARDS.concat(LAST);
const CSS = `
:root { --tc-l: 16px; --tc-w: 210px; --tc-t: 106px; --tc-h: 25vh; --tc-pl: 16px; --tc-pw: calc(100vw - 32px); --tc-pt: 300px; --tc-ph: 28vh; }
:is(${NEWS.concat(STAND).join(', ')}) { visibility: hidden !important; pointer-events: none !important; }
body .tw-col .twy-chip { position: absolute !important; width: 200px !important; left: 0; top: 0; }   /* (out of the column's flow: it is read here, and shown in the one place) */
.tw-say { position: fixed; left: calc(var(--tc-l) + env(safe-area-inset-left, 0px)); top: calc(var(--tc-t) + env(safe-area-inset-top, 0px)); width: var(--tc-w); max-height: var(--tc-h); z-index: 31; display: flex; justify-content: var(--tc-j, flex-start);
  pointer-events: none; opacity: 0; transition: opacity .25s; }
.tw-say.on { opacity: 1; }
.tw-say > div { box-sizing: border-box; max-width: 100%; max-height: var(--tc-h); overflow: hidden; padding: 8px 12px; border-radius: var(--tw-radius, 10px); background: var(--tw-panel, rgba(8,30,46,.78)); color: var(--tw-ink, #eaf7ff); font: calc(13px * var(--hud-z, 1))/1.4 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; overflow-wrap: anywhere; }
.tw-say :is(b, h3, h4) { display: block; margin: 0; color: var(--tw-accent, #ffd27a); font-size: inherit; font-weight: 600; } .tw-say :is(p, h3, h4) { margin: 0; } .tw-say :is(span b, p b, .r b) { display: inline; }
.tw-say kbd { background: rgba(255,255,255,0.14); border-radius: 4px; padding: 0 5px; font: inherit; } .tw-say img, .tw-say svg { max-width: 40px; max-height: 40px; }
.tw-say .bar { display: block; height: 6px; border-radius: 3px; background: rgba(255,255,255,.18); margin-top: 5px; overflow: hidden; } .tw-say .bar > * { display: block; height: 100%; background: var(--tw-accent, #ffd27a); }
body > .tw-hold { visibility: hidden !important; }
body :is(.twfh-offer, .tw-hudnote, .twsv) { left: calc(var(--tc-l) + env(safe-area-inset-left, 0px)) !important; top: calc(var(--tc-t) + env(safe-area-inset-top, 0px)) !important; bottom: auto !important; right: auto !important; transform: none !important; width: var(--tc-w) !important; max-width: none !important; box-sizing: border-box; margin: 0; }
body .twfh-offer { padding: 10px 14px 12px; flex-wrap: wrap; white-space: normal; gap: 8px; } body .twfh-offer span { flex: 1 1 100%; } body .twfh-offer button { flex: 1 1 auto; min-height: 44px; }
body .twsv button { min-height: 40px; }
body > :is(.fx-photo, .fly-card, .poi-note, .lm-note, .wk-note, .lh-card, .tk-box) { left: calc(var(--tc-pl) + env(safe-area-inset-left, 0px) + var(--tc-pw) / 2) !important; top: calc(var(--tc-pt) + env(safe-area-inset-top, 0px)) !important; bottom: auto !important; right: auto !important; transform: translateX(-50%) !important; box-sizing: border-box; max-width: var(--tc-pw); max-height: var(--tc-ph); overflow: auto; }
@media (max-width: 760px) { :root { --tc-w: calc(100vw - 48px - \${phone}px * var(--hud-z, 1)); } }
/* a panel is open (a shop, the journal, the pause menu): the notices wait until it is shut; only "Saved" is itself, in a corner that is clear of the panel's buttons (corner() below) */
body.tw-panel > .tw-say { opacity: 0; visibility: hidden; }
body.tw-panel > .twm-toast { visibility: visible !important; }
/* room for the place beside the compass and the readouts: tablets, and a phone on its side */
@media (min-width: 761px) { :root { --tc-w: min(460px, calc(100vw - 32px - 2 * \${small}px * var(--hud-z, 1))); --tc-l: calc(50vw - var(--tc-w) / 2); --tc-t: 72px; --tc-j: center; --tc-pl: var(--tc-l); --tc-pw: var(--tc-w); --tc-pt: 72px; --tc-ph: 40vh; } .tw-say > div { text-align: center; } }
@media (min-width: 981px) { :root { --tc-w: min(460px, calc(100vw - 64px - 2 * \${wide}px * var(--hud-z, 1))); } }
@media (min-width: 761px) and (max-height: 520px) { :root { --tc-l: 244px; --tc-w: calc(100vw - 478px); --tc-t: 60px; --tc-h: 45vh; --tc-pt: 60px; --tc-ph: 50vh; } }
`;

/** readouts: { phone, small, wide }: the widths of the readouts' column (hud.js HUD_STYLE), which the place stays clear of. */
export function createTouchCards({ readouts = { phone: 164, small: 196, wide: 280 } } = {}) {
  const st = document.createElement('style'); st.id = 'tw-touchcards-css'; st.textContent = CSS.replace(/\$\{(\w+)\}/g, (m, k) => readouts[k]); document.head.appendChild(st);
  const el = document.createElement('div'), box = document.createElement('div'); el.className = 'tw-say'; el.setAttribute('role', 'status'); el.appendChild(box); document.body.appendChild(el);
  const Q = createSayQueue(), els = new Map(); let next = 0, look = 0, html = null;
  const find = () => { for (const q of [...NEWS, ...STAND, ...CARD]) els.set(q, q.includes(' ') ? [...document.querySelectorAll(q)] : [document.querySelector('body > ' + q)].filter(Boolean)); };
  const up = (e) => { if (!e.offsetHeight) return false; const c = getComputedStyle(e); return c.display !== 'none' && +c.opacity > 0.05; };
  const text = (e) => (e.textContent.trim() ? e.innerHTML : '');
  const cut = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  function floats() {   // a tag in the world that has drifted under a card or a button is not drawn over it
    const R = [...document.querySelectorAll(TOUCH_BUTTONS.join(', '))].filter((b) => b.offsetWidth && getComputedStyle(b).visibility !== 'hidden').map((b) => b.getBoundingClientRect());
    if (el.classList.contains('on')) R.push(box.getBoundingClientRect());
    for (const e of document.querySelectorAll(FLOATS.join(', '))) { if (!e.offsetWidth) continue; const r = e.getBoundingClientRect(); e.style.visibility = R.some((b) => cut(r, b)) ? 'hidden' : ''; }
  }
  function corner() {   // "Saved" over an open panel: the first corner where it covers no button
    const e = document.querySelector('body > .twm-toast.on'); if (!e) return;
    const R = [...document.querySelectorAll('button, [role="button"], a, input, select')].filter((b) => b.offsetWidth && getComputedStyle(b).visibility !== 'hidden').map((b) => b.getBoundingClientRect()), w = e.offsetWidth, h = e.offsetHeight;
    const at = [[innerWidth - w - 16, innerHeight - h - 16], [16, innerHeight - h - 16], [16, 16], [innerWidth - w - 16, 16], [(innerWidth - w) / 2, innerHeight - h - 16]].find(([l, t]) => !R.some((b) => cut(b, { left: l, top: t, right: l + w, bottom: t + h })));
    if (at) for (const [k, v] of [['left', at[0]], ['top', at[1]]]) e.style.setProperty(k, v + 'px', 'important');
  }
  return { Q, el,
    update(now = performance.now() / 1000) {
      if (now < next) return; next = now + 0.1; if (now >= look) { look = now + 1.5; find(); }
      const B = document.body.classList, fight = B.contains('tw-fight');   // (a fish is on: the rest of the news waits)
      if (B.contains('tw-panel')) { corner(); return; }
      let card = null; for (const q of CARDS) for (const e of els.get(q)) if (!card && up(e)) card = e;
      for (const [list, stand] of [[NEWS, false], [STAND, true]]) for (const q of list) if (!fight || stand || q === '.msg' || q === '.tw-toast') els.get(q).forEach((e, i) => Q.see(q + i, up(e) ? text(e) : '', true, now, stand));
      let h = Q.step(now, !!card);
      if (!card && (!h || Q.cur.stand)) for (const q of LAST) for (const e of els.get(q)) if (up(e)) { card = e; h = ''; }
      for (const q of CARD) for (const e of els.get(q)) e.classList.toggle('tw-hold', e !== card);
      if (h !== html) { html = h; if (h) box.innerHTML = h; el.classList.toggle('on', !!h); }
      floats();
    } };
}
