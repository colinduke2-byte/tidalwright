// Tidewright: the pieces every shop panel shares (Phase 14, shops review SH-04, SH-06, SH-08, SH-11, SH-12, SH-23).
// One rule for each, so the market, the trade counters, the stalls, the quay, the shipyard and the town shops behave alike:
//   - a price you cannot pay: the price is dim, "You need N more" sits under it, and the Buy button is disabled with that as its title;
//   - a purchase of BIG_BUY coins or more takes two presses: the first turns the button into "Confirm: 1,800 coins";
//   - a sell row: name, how many and where, a short line, the value, "Sell one" (the least fresh first) and "Sell all N";
//   - a panel keeps its scroll position (keepScroll) and the button under the keys (redrawPanel) when it redraws after a click;
//   - keys: [ and ] (or Page Up and Page Down) for the previous and next tab, the arrow keys walk the buttons, and the first action is
//     focused on opening.
// Everything here builds HTML strings or works on a panel element it is handed, so the string parts run in node tests.
// The words are in shop-text.js.
//
// Use (a panel with rows in the market's style; pass cls to fit another panel's class names):
//   import { buyButton, priceCell, createConfirm, sellRow, keepScroll, tabStep, walkButtons, focusFirst, ensureShopCss } from './shop-ui.js';
//   const confirm = createConfirm();                       // one per panel
//   h += priceCell(price, money) + buyButton({ price, money, key: 'b-rod', data: { act: 'buy', up: 'rod' }, confirm });
//   act: if (a === 'buy') { if (!confirm.ask(d.key, price)) return render(); ...pay... }   // first press of a big buy only re-draws
//   render: keepScroll(panel.querySelector('.twm-body'), () => { panel.innerHTML = ...; }, sameTab);
import { SHOP_TEXT as T } from './shop-text.js';

/** Purchases at or above this many coins ask for a second press. */
export const BIG_BUY = 500;
export const WALK_AWAY = 6;   // m: every shop's panel closes beyond this from where you use it (market.js, trade-ui.js, shipyard.js)

export const fmtCoins = (n) => Math.round(+n || 0).toLocaleString('en-US');
/** How many more coins the player needs for `price` (0 when they can pay). */
export const needMore = (price, money) => Math.max(0, Math.ceil((+price || 0) - (+money || 0)));
export const canPay = (price, money) => needMore(price, money) === 0;

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const dataAttrs = (data = {}) => Object.entries(data).filter(([, v]) => v != null).map(([k, v]) => ` data-${k.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())}="${esc(v)}"`).join('');

/** The price column: gold when the player can pay, dim with "You need N more" under it when not. */
export function priceCell(price, money, { cls = 'twm-val', unit = 'coins' } = {}) {
  const short = needMore(price, money);
  return `<div class="${cls}${short ? ' dim' : ''}">${fmtCoins(price)}<small> ${esc(unit)}</small>${short ? `<small class="sh-need">${esc(T.needMore(fmtCoins(short)))}</small>` : ''}</div>`;
}

/** A Buy button. Disabled (with the reason as its title) when the player cannot pay; gold when they can; reads "Confirm: N coins"
 *  while `confirm` is waiting for the second press on this key. `data` becomes data-* attributes (data-act and so on). */
export function buyButton({ price, money, key, data = {}, label = 'Buy', confirm = null, cls = '' }) {
  const short = needMore(price, money), waiting = !short && confirm && confirm.isPending(key);
  const title = short ? T.needMore(fmtCoins(short)) : waiting ? T.confirmHint : '';
  const c = [cls, short ? 'sh-off' : 'go', waiting ? 'sh-confirm' : ''].filter(Boolean).join(' ');
  return `<button${c ? ` class="${c}"` : ''}${dataAttrs(data)}${key != null ? ` data-key="${esc(key)}"` : ''}${short ? ' disabled' : ''}${title ? ` title="${esc(title)}"` : ''}>${waiting ? esc(T.confirmBuy(fmtCoins(price))) : esc(label)}</button>`;
}

/** The two-press rule for big purchases. ask(key, price) is true when the purchase should go ahead now: the price is under the
 *  threshold, or this is the second press on the same key. Any other press (another key, or clear()) starts again. */
export function createConfirm(threshold = BIG_BUY) {
  let pending = null;
  return {
    threshold,
    needs: (price) => (+price || 0) >= threshold,
    isPending: (key) => pending != null && pending === String(key),
    get pending() { return pending; },
    ask(key, price) {
      if ((+price || 0) < threshold) { pending = null; return true; }
      if (pending === String(key)) { pending = null; return true; }
      pending = String(key); return false;
    },
    clear() { pending = null; },
  };
}

/** One sell row in the market's style. g = { key, name, n, where (words, e.g. 'in the bag'), sub (html), tag (text), value, best,
 *  pic (html of a small picture before the name: shop-pics.js, journal.js fishPicture), data (data-* for both buttons, e.g. { where: 'bag', id: 'snapper' }), oneAct, allAct, oneLabel, allLabel }. */
export function sellRow(g, { prefix = 'twm' } = {}) {
  const k = g.key ?? g.name;
  return `<div class="${prefix}-row${g.best ? ' best' : ''}">${g.pic || ''}<div class="${prefix}-name"><b>${esc(g.name)}</b> <small>x${g.n}${g.where ? ' ' + esc(g.where) : ''}</small>`
    + `${g.badge ? `<em>${esc(g.badge)}</em>` : ''}${g.tag ? `<i class="sh-tag">${esc(g.tag)}</i>` : ''}<span>${g.sub || ''}</span></div>`
    + (g.value == null ? '' : `<div class="${prefix}-val">${fmtCoins(g.value)}<small> coins</small></div>`)   // (null: the buttons say the price themselves)
    + `<button${dataAttrs({ act: g.oneAct || 'sell-one', ...(g.data || {}) })} data-key="o-${esc(k)}" title="${esc(T.sellOneTitle)}">${esc(g.oneLabel || 'Sell one')}</button>`
    + `<button${dataAttrs({ act: g.allAct || 'sell-group', ...(g.data || {}) })} data-key="g-${esc(k)}"${g.n < 2 ? ' hidden' : ''}>${esc(g.allLabel || `Sell all ${g.n}`)}</button></div>`;
}

/** The least fresh item first (what "Sell one" sells everywhere). freshness(item) -> 0..1. */
export const leastFreshFirst = (items, freshness) => items.slice().sort((p, q) => freshness(p) - freshness(q));

/** Redraw with `draw()` and keep the scroll position of `scroller` (found again by `selector` inside `panel` after the redraw).
 *  keep = false (a new tab) starts at the top. */
export function keepScroll(panel, selector, draw, keep = true) {
  const before = panel && panel.querySelector(selector), top = before ? before.scrollTop : 0;
  draw();
  if (keep && top) { const after = panel.querySelector(selector); if (after) after.scrollTop = top; }
}

/** -1 for the previous tab, +1 for the next, 0 for any other key: [ and ], or Page Up and Page Down. */
export function tabStep(e) {
  if (!e || e.ctrlKey || e.metaKey || e.altKey) return 0;
  if (e.code === 'BracketLeft' || e.code === 'PageUp') return -1;
  if (e.code === 'BracketRight' || e.code === 'PageDown') return 1;
  return 0;
}
/** The id after `cur` in `ids` by `step` (wrapping), or cur when there is nothing else. */
export const stepId = (ids, cur, step) => { if (!ids.length) return cur; const i = ids.indexOf(cur); return ids[((i < 0 ? 0 : i + step) % ids.length + ids.length) % ids.length]; };

const usable = (b) => !b.disabled && !b.hidden && b.offsetParent !== null;
/** Move the focus to the next (+1) or previous (-1) usable button in `panel`. Returns true when it moved. */
export function walkButtons(panel, dir) {
  const bs = [...panel.querySelectorAll('button')].filter(usable); if (!bs.length) return false;
  const i = bs.indexOf(panel.ownerDocument.activeElement);
  const next = bs[i < 0 ? (dir > 0 ? 0 : bs.length - 1) : Math.max(0, Math.min(bs.length - 1, i + dir))];
  next.focus(); if (next.scrollIntoView) next.scrollIntoView({ block: 'nearest' });
  return true;
}
/** Focus the first usable button matching `selector` (default: any) in `panel`, without scrolling the page. */
export function focusFirst(panel, selector = 'button') {
  const b = Array.from(panel.querySelectorAll ? panel.querySelectorAll(selector) || [] : []).find(usable); if (b) b.focus({ preventScroll: true }); return !!b;
}

const nameOf = (b) => { const d = b && b.dataset; if (!d) return ''; return (d.key ? d.key.replace(/-\d+$/, '') : Object.keys(d).filter((k) => k !== 'n' && k !== 'price').map((k) => k + ':' + d[k]).join(' ')) + (d.n && d.n !== '1' ? ' many' : ''); };
/** Redraw a panel and leave the player where he was: the same scroll position (same = false: a new tab, from the top) and the same
 *  button under the keys. When that button is gone, `first` (a selector, the Confirm a press brought up), else the tab, else Close. */
export function redrawPanel(panel, body, draw, { same = true, first = '.twm-confirm .go' } = {}) {
  const doc = panel.ownerDocument, at = doc && doc.activeElement, had = at && at !== panel && panel.contains(at) ? nameOf(at) : null;
  keepScroll(panel, body, draw, same); if (had == null) return;
  const b = had && [...panel.querySelectorAll('button')].find((q) => usable(q) && nameOf(q) === had);
  if (b) b.focus({ preventScroll: true }); else focusFirst(panel, first) || focusFirst(panel, '[role="tab"].on') || focusFirst(panel, '[data-act="close"]');
}
/** The way through a long list: one button per group, [[id, label], ...]. Pressing one scrolls to the heading marked data-at="id" and
 *  puts the keys on the first button under it (ensureShopCss listens for the press, so the panel needs nothing more). */
export const jumpBar = (groups) => `<div class="sh-jump">${groups.map(([id, label]) => `<button data-jump="${esc(id)}" data-key="jump-${esc(id)}">${esc(label)}</button>`).join('')}</div>`;
function jump(b) {
  const box = b.closest('.twm-body,.twt-body'), at = box && box.querySelector(`[data-at="${b.dataset.jump}"]`); if (!at) return;
  const bar = b.parentElement; box.scrollTop += at.getBoundingClientRect().top - bar.getBoundingClientRect().bottom - 4;
  const next = [...box.querySelectorAll('button:not([data-jump])')].find((q) => usable(q) && at.compareDocumentPosition(q) & 4); if (next) next.focus({ preventScroll: true });
}
/** The keys every open shop panel shares: [ and ] (Page Up, Page Down) press the previous or next tab, the arrows walk the buttons. True when used. */
export function panelKeys(e, panel) {
  if (e.target && e.target.tagName === 'INPUT') return false;
  const step = tabStep(e);
  if (step) {
    const ts = [...panel.querySelectorAll('[role="tab"]')], i = ts.findIndex((t) => t.classList.contains('on')); if (ts.length < 2) return false;
    ts[(i + step + ts.length) % ts.length].click(); focusFirst(panel, '[role="tab"].on');
  } else if (/^Arrow(Up|Down|Left|Right)$/.test(e.code)) walkButtons(panel, e.code === 'ArrowUp' || e.code === 'ArrowLeft' ? -1 : 1);
  else return false;
  e.preventDefault(); return true;
}

/** The coins in a panel's head: they count up or down to the new sum when it changes, so a sale or a purchase is seen.
 *  set(n): where the count starts (on opening); show(el, n): write n into el, counting from the last sum shown. */
export function createPurse(word = 'coins') {
  let at = null, run = 0; const text = (n) => `${fmtCoins(n)} ${word}`, W = globalThis;
  return {
    set(n) { at = n; run++; },
    show(el, n) {
      if (!el) return; const from = at == null ? n : at, me = ++run, up = n > from;
      if (from === n || !W.requestAnimationFrame || (W.document && W.document.hidden) || (W.matchMedia && W.matchMedia('(prefers-reduced-motion: reduce)').matches)) { at = n; el.textContent = text(n); return; }
      const t0 = W.performance.now(), ms = 600; el.textContent = text(from); el.classList.add(up ? 'sh-more' : 'sh-less');
      const step = () => { if (me !== run) return; const k = Math.min(1, (W.performance.now() - t0) / ms), e = 1 - (1 - k) ** 3; at = k < 1 ? Math.round(from + (n - from) * e) : n; el.textContent = text(at); if (k < 1) W.requestAnimationFrame(step); };
      W.requestAnimationFrame(step);
    },
  };
}

/** For a tab whose HTML another module writes (the market's tabs from fishing.js, spear.js and others): every row whose price
 *  column shows a number above what the player has gets its Buy buttons disabled with "You need N more"; a row at or over the
 *  threshold has its Buy button wait for a second press. Works on rows in the market's style: .{prefix}-row with a .{prefix}-val
 *  price and buttons that read "Buy...". Returns the number of buttons it changed. */
export function decorateBuys(panel, money, { prefix = 'twm', confirm = null } = {}) {
  let n = 0, ri = 0;
  for (const row of panel.querySelectorAll(`.${prefix}-row`)) {
    ri++;
    const val = row.querySelector(`.${prefix}-val`); if (!val || val.querySelector('.sh-need')) continue;
    const m = /^([\d,]+)\s*coins/.exec(val.textContent.trim()); if (!m) continue;
    const price = +m[1].replace(/,/g, '');
    const buys = [...row.querySelectorAll('button')].filter((b) => /^Buy\b/.test(b.textContent.trim()) && !b.disabled); if (!buys.length) continue;
    const short = needMore(price, money);
    if (short) {
      val.classList.add('dim');
      const s = panel.ownerDocument.createElement('small'); s.className = 'sh-need'; s.textContent = T.needMore(fmtCoins(short)); val.appendChild(s);
      for (const b of buys) { b.disabled = true; b.classList.add('sh-off'); b.title = T.needMore(fmtCoins(short)); b.classList.remove('go'); n++; }
    } else if (confirm && confirm.needs(price)) {
      buys.forEach((b, bi) => { if (!b.dataset.key) b.dataset.key = `buy-${ri}-${bi}`; });   // a key to wait on, stable from one draw to the next
      for (const b of buys) {
        b.dataset.price = String(price);
        if (confirm.isPending(b.dataset.key || '')) { b.textContent = T.confirmBuy(fmtCoins(price)); b.classList.add('go', 'sh-confirm'); b.title = T.confirmHint; n++; }
      }
    }
  }
  return n;
}

/** The few styles the helper's pieces need; safe to call more than once. Inherits the size rule of the panel it sits in. */
export const SHOP_CSS = `
.sh-need{display:block;color:#ffb3a3;font-weight:400;font-size:.85em;white-space:nowrap}
.sh-tag{display:inline-block;font-style:normal;color:#9cf0b4;border:1px solid rgba(156,240,180,.45);border-radius:6px;font-size:.85em;padding:0 6px;margin-left:6px}
button.sh-off,button.sh-off:hover{opacity:.5;cursor:default}
.sh-pic{flex:none;display:grid;place-items:center;width:2.7em;height:2.7em;border-radius:.55em;background:rgba(190,230,255,.09)}
.sh-pic svg,.sh-pic img{display:block;width:84%;height:84%;object-fit:contain}
.sh-pic.fish{width:4.4em;color:#6f93a8}.sh-pic.fish svg,.sh-pic.fish img{width:94%;height:92%}
.sh-boat{display:block;width:100%;aspect-ratio:12/5;object-fit:cover;border-radius:.45em;margin:0 0 .6em;background:#8cc3d8}
@keyframes sh-more{0%,60%{transform:scale(1.12);text-shadow:0 0 .7em rgba(255,210,122,.8)}100%{transform:none;text-shadow:none}}
.sh-more{animation:sh-more .8s ease-out;transform-origin:right center}
@media (prefers-reduced-motion:reduce){.sh-more{animation:none}}
.sh-jump{position:sticky;top:-.9em;z-index:1;display:flex;flex-wrap:wrap;gap:.4em;margin:0 -1.05em .5em;padding:.6em 1.05em;background:#0b2636}
.twm-panel .sh-jump button,.twt-panel .sh-jump button{padding:.2em .75em;border-radius:1em;font-size:.92em}
button.sh-confirm{box-shadow:0 0 0 2px rgba(255,210,122,.55)}
`;
export function ensureShopCss(doc = globalThis.document) {
  if (!doc || doc.getElementById('sh-css')) return;
  const s = doc.createElement('style'); s.id = 'sh-css'; s.textContent = SHOP_CSS; doc.head.appendChild(s);
  if (doc.addEventListener) doc.addEventListener('click', (e) => { const b = e.target && e.target.closest && e.target.closest('[data-jump]'); if (b) jump(b); });
}
