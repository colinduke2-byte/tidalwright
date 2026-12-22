// Hotbar, money and clock HUD, and the bag / hold / catch log panel (Tab or I).
// createInventoryUI({ state, player, boat, log }) -> { update(dt), open(), close(), isOpen }
// The game keeps running while the panel is open. WASD and Shift still reach the game, so you can walk with it open.
// Keys the panel uses (arrows, Enter, Space, Delete, 1, 2, E) are kept from the game while focus is inside it.
import { UI, UI_VARS, UI_SCALE_CSS, scalePx, keysKnown } from './ui-style.js';
import { isAction, kbd } from './controls-settings.js';   // the player's chosen keys
import { TACKLE_BY } from './tackle.js';   // the Tackle tab lists baits and lures (state.g.tackle)
import { PANTRY_BY, GOODS_BY, RECIPE_BY } from './cooking.js';   // Phase 14 (E-02): the Pantry tab names dishes, ingredients and goods
import { MATS } from './crafting.js';   // ... and crafting supplies
import { BAG_TEXT as BT } from './shop-text.js';   // Phase 14 (shops review SH-09): values, sorting, throwing a find away

const CSS = `
.inv-hud { position: fixed; right: calc(16px + env(safe-area-inset-right, 0px)); top: calc(92px + env(safe-area-inset-top, 0px));
  background: rgba(8, 30, 46, 0.72); color: #eaf7ff; border-radius: 10px; padding: 7px 12px; font-size: 12.5px; line-height: 1.5;
  min-width: 132px; backdrop-filter: blur(4px); font-variant-numeric: tabular-nums; }
.inv-hud .r { display: flex; justify-content: space-between; gap: 14px; }
.inv-hud .q { color: #a9cbe0; }
.inv-hud .coin { color: #ffd27a; font-weight: 600; }
.inv-hud .full { color: #ffb4a0; }
.inv-hud .r[hidden] { display: none; }
.inv-bar { position: fixed; right: calc(16px + env(safe-area-inset-right, 0px)); bottom: calc(16px + env(safe-area-inset-bottom, 0px));
  display: flex; gap: 6px; padding: 6px; background: rgba(8, 30, 46, 0.72); border-radius: 10px; backdrop-filter: blur(4px); z-index: 5; }
.inv-slot { all: unset; box-sizing: border-box; cursor: pointer; padding: 6px 12px; border-radius: 7px; color: #a9cbe0; font-size: 12.5px;
  min-width: 112px; border: 1px solid transparent; }
.inv-slot:hover { background: rgba(255,255,255,0.08); }
.inv-slot:focus-visible { outline: 2px solid #ffd27a; outline-offset: 1px; }
.inv-slot.on { background: rgba(255, 210, 122, 0.22); color: #eaf7ff; border-color: rgba(255, 210, 122, 0.5); }
.inv-slot kbd { color: #ffd27a; font: inherit; margin-right: 5px; }
.inv-slot small { display: block; color: #a9cbe0; font-size: 11px; margin-top: 1px; }
.inv-slot b { font-weight: 600; }
.inv-note { position: fixed; left: 50%; top: calc(132px + env(safe-area-inset-top, 0px)); transform: translate(-50%, -8px);
  background: rgba(8, 30, 46, 0.86); color: #eaf7ff; padding: 8px 14px; border-radius: 10px; font-size: 13px; text-align: center;
  opacity: 0; transition: opacity .25s, transform .25s; pointer-events: none; max-width: calc(100vw - 64px); z-index: 20; }
.inv-note.show { opacity: 1; transform: translate(-50%, 0); }
.inv-panel { ${UI_VARS} position: fixed; left: 50%; top: 50%; transform: translate(-50%, -50%); box-sizing: border-box; width: min(560px, calc(100vw - 32px));
  max-height: min(520px, calc(100vh - 32px)); max-height: min(520px, calc(100dvh - 32px)); display: none; flex-direction: column; background: var(--ui-panel-menu); color: var(--ui-ink);
  border-radius: var(--ui-radius); font: ${UI.fontSizeMenu}px/${UI.lineHeight} ${UI.fontFamily}; backdrop-filter: blur(${UI.blur}px); box-shadow: 0 8px 30px rgba(0,0,0,0.35); z-index: 62; }
.inv-panel *, .inv-panel *::before { box-sizing: border-box; }
.inv-panel.open { display: flex; }
.inv-panel :focus-visible { outline: 2px solid var(--ui-focus); outline-offset: 2px; }
.inv-head { display: flex; align-items: center; flex-wrap: wrap; gap: 4px; padding: ${UI.padY}px ${UI.padX}px 0; }
.inv-tab { all: unset; box-sizing: border-box; cursor: pointer; padding: 6px 12px; border-radius: var(--ui-radius-s); color: var(--ui-quiet); white-space: nowrap; }
.inv-tab:hover { background: var(--ui-fill); color: var(--ui-ink); }
.inv-tab.on { background: var(--ui-on); color: var(--ui-ink); box-shadow: inset 0 0 0 1px var(--ui-on-line); }
.inv-tab:focus-visible, .inv-btn:focus-visible, .inv-x:focus-visible { outline: 2px solid var(--ui-focus); outline-offset: 2px; }
.inv-x { all: unset; box-sizing: border-box; cursor: pointer; margin-left: auto; padding: 4px 10px; border-radius: var(--ui-radius-s); color: var(--ui-quiet); font-size: ${UI.fontSizeStrong + 1}px; line-height: 1.3; }
.inv-x:hover { background: var(--ui-fill-hover); color: var(--ui-ink); }
.inv-sum { padding: ${UI.padY}px ${UI.padX + 2}px 6px; color: var(--ui-quiet); display: flex; justify-content: space-between; gap: 10px; align-items: center; flex-wrap: wrap; }
.inv-sum b { color: var(--ui-ink); font-weight: 600; }
.inv-sum kbd, .inv-foot kbd { background: var(--ui-fill-hover); color: var(--ui-ink); border-radius: 4px; padding: 0 4px; font: inherit; }
.inv-list { overflow-y: auto; overflow-x: hidden; overscroll-behavior: contain; padding: 0 8px 8px; flex: 1 1 auto; min-height: 60px; }
.inv-head, .inv-sum, .inv-foot { flex: none; }
.inv-row { display: grid; grid-template-columns: 22px minmax(90px, 1fr) 46px 52px 62px 48px 152px; align-items: center; gap: 8px; padding: 5px 6px;
  border-radius: var(--ui-radius-s); outline: none; }
.inv-row:hover, .inv-row:focus { background: var(--ui-fill); }
.inv-row:focus-visible { outline: 2px solid var(--ui-focus); outline-offset: -2px; }
.inv-row .n { font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.inv-row .v { color: var(--ui-quiet); text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
.inv-row .ic { text-align: center; font-size: 14px; }
.inv-row .c { color: var(--ui-accent); text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
.inv-row .c.none { color: var(--ui-quiet); }
.inv-sort { display: inline-flex; gap: 2px; align-items: center; }
.inv-sort span { margin-right: 4px; }
.inv-sort .inv-btn { padding: 2px 8px; background: none; color: var(--ui-quiet); }
.inv-sort .inv-btn.on { background: var(--ui-on); color: var(--ui-ink); box-shadow: inset 0 0 0 1px var(--ui-on-line); }
.inv-grp { padding: 8px 6px 2px; color: var(--ui-quiet); font-size: ${UI.fontSizeSmall}px; }
.inv-fresh { height: 6px; border-radius: 3px; background: rgba(255,255,255,0.16); overflow: hidden; }
.inv-fresh i { display: block; height: 100%; border-radius: 3px; }
.inv-acts { display: flex; gap: 4px; justify-content: flex-end; }
.inv-btn { all: unset; box-sizing: border-box; cursor: pointer; padding: 4px 10px; border-radius: var(--ui-radius-s); background: var(--ui-fill-hover); color: var(--ui-ink); font-size: ${UI.fontSizeMenu - 1}px; line-height: 1.3; white-space: nowrap; }
.inv-btn:hover { background: rgba(255,255,255,0.24); }
.inv-btn.warn { background: rgba(255, 123, 107, 0.3); }
.inv-btn.warn:hover { background: rgba(255, 123, 107, 0.5); }
.inv-btn[disabled] { opacity: 0.4; cursor: default; }
.inv-empty { padding: 18px 14px; color: var(--ui-quiet); text-align: center; }
.inv-why { margin: 6px ${UI.padX + 2}px 14px; padding: ${UI.padY}px ${UI.padX}px; border-radius: var(--ui-radius-s); background: rgba(255, 210, 122, 0.12); color: var(--ui-accent); }
.inv-foot { padding: 8px ${UI.padX + 2}px ${UI.padY}px; color: var(--ui-quiet); font-size: ${UI.fontSizeSmall}px; border-top: 1px solid var(--ui-line); }
@media (pointer: coarse) { .inv-foot { display: none; } }   /* no keyboard: every row has its buttons */
.inv-panel.knows:not(:has(.inv-row)) .inv-foot { display: none; }   /* the keys pick, move and release a fish: once they are known, a page with no fish on it does not repeat them */
.inv-lrow { display: grid; grid-template-columns: minmax(0, 1fr) 80px 90px; gap: 8px; padding: 5px 10px; border-radius: var(--ui-radius-s); }
.inv-lrow .n { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.inv-lrow:nth-child(odd) { background: rgba(255,255,255,0.04); }
.inv-lrow.h { color: var(--ui-quiet); font-size: ${UI.fontSizeSmall}px; background: none; }
.inv-lrow .v { text-align: right; color: var(--ui-quiet); }
@media (max-width: 520px) {
  .inv-panel { max-height: calc(100vh - 32px); max-height: calc(100dvh - 32px); }
  .inv-row { grid-template-columns: 22px minmax(0, 1fr) auto auto auto; row-gap: 4px; padding: 7px 6px; }
  .inv-row > :nth-child(3) { grid-column: 3; } .inv-row > :nth-child(4) { grid-column: 4; min-width: 52px; } .inv-row > .c { grid-column: 5; }
  .inv-row .inv-fresh { grid-column: 2; grid-row: 2; }
  .inv-row .inv-acts { grid-column: 3 / 6; grid-row: 2; }
  .inv-btn, .inv-x, .inv-tab { min-height: 34px; display: inline-flex; align-items: center; }
  .inv-lrow { grid-template-columns: minmax(0, 1fr) 64px 72px; }
}
`;

const HOLD_REACH = 6;                 // metres from the boat within which the hold can be used

// Phase 14 (E-02): the words the new Pantry tab adds. Kept apart so the text commit can be held back: with an empty tab label the
// tab is not drawn at all and nothing else changes.
export const P14 = { tab: 'Pantry', dishes: 'Dishes', pantry: 'Pantry', goods: 'Goods', supplies: 'Crafting supplies', none: 'You carry no dishes, ingredients, goods or crafting supplies.' };

/** What the bag holds besides fish and treasure, read-only: dishes cooked, pantry ingredients, preserved goods and crafting supplies
 *  (state.g.cook and state.g.craft). Pure: -> { dishes: [{ id, name, n }], pantry: [...], goods: [...], supplies: [...] }, each with n > 0 only. */
export function pantryRows(g) {
  const out = { dishes: [], pantry: [], goods: [], supplies: [] }, c = g && g.cook, k = g && g.craft;
  if (c && typeof c === 'object') {
    const by = new Map();
    for (const d of Array.isArray(c.dishes) ? c.dishes : []) { const r = d && RECIPE_BY[d.r]; if (r) by.set(r.id, (by.get(r.id) || 0) + 1); }
    for (const [id, n] of by) out.dishes.push({ id, name: RECIPE_BY[id].name, n });
    for (const [id, n] of Object.entries(c.pantry || {})) if (n > 0 && PANTRY_BY[id] && id !== 'ice') out.pantry.push({ id, name: PANTRY_BY[id].name, n: Math.floor(n) });
    for (const [id, n] of Object.entries(c.goods || {})) if (n > 0 && GOODS_BY[id]) out.goods.push({ id, name: GOODS_BY[id].name, n: Math.floor(n) });
  }
  if (k && typeof k === 'object') for (const [id, n] of Object.entries(k.stock || {})) if (n > 0 && MATS[id]) out.supplies.push({ id, name: MATS[id].name, n: Math.floor(n) });
  return out;
}
const ICON = { spear: '\u{1F531}', rod: '\u{1F3A3}', found: '\u{1F48E}' };
const METHOD = { spear: 'Speared', rod: 'Caught on the rod', found: 'Treasure found while diving' };

/** A find or treasure (bought at a stall or found diving), not a fish. */
const isFind = (f) => !!f && (!!f.loot || f.method === 'found');
/** Phase 14 (SH-09): the order of the bag's or hold's rows. value(f) -> coins (0 when the market does not buy it), fresh(f) -> 0..1.
 *  'caught' keeps the order they came in; 'kind' groups each species together (largest value first inside). Pure. */
export function sortItems(items, by, { value = () => 0, fresh = () => 1 } = {}) {
  const a = items.slice();
  if (by === 'value') a.sort((p, q) => value(q) - value(p));
  else if (by === 'weight') a.sort((p, q) => q.weight - p.weight);
  else if (by === 'fresh') a.sort((p, q) => fresh(p) - fresh(q));
  else if (by === 'kind') a.sort((p, q) => String(p.name).localeCompare(String(q.name)) || value(q) - value(p));
  return a;
}
export const SORTS = ['caught', 'value', 'weight', 'fresh', 'kind'];

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmtKg = (kg) => (kg < 1 ? `${Math.round(kg * 1000)} g` : `${kg.toFixed(kg < 10 ? 1 : 0)} kg`);

export function createInventoryUI({ state, player, boat, log }) {
  const style = document.createElement('style'); style.textContent = UI_SCALE_CSS + scalePx(CSS, /^\.inv-(hud|bar|slot|note)/); document.head.appendChild(style);   // the panel takes the shared size rule (ui-style.js); the HUD, hotbar and toast keep theirs
  const el = (tag, cls, parent) => { const e = document.createElement(tag); if (cls) e.className = cls; if (parent) parent.appendChild(e); return e; };

  // The old index.html tool bar is replaced by the hotbar; hide it if it is still there.
  const oldBar = document.getElementById('tool'); if (oldBar) oldBar.style.display = 'none';

  // ---- hotbar
  const bar = el('div', 'inv-bar', document.body); bar.setAttribute('role', 'toolbar'); bar.setAttribute('aria-label', 'Tools');
  const SLOTS = [{ tool: 'spear', key: '1', label: 'Spear', up: 'spear' }, { tool: 'rod', key: '2', label: 'Rod', up: 'rod' },
    { tool: 'camera', key: '3', label: 'Camera', up: null }];   // photocam.js: your camera (state.g.wild.cam: bought at the market stall)
  const camSub = () => (state.g.wild && state.g.wild.cam ? 'Click to raise' : 'Not bought yet');
  for (const s of SLOTS) {
    s.btn = el('button', 'inv-slot', bar); s.btn.type = 'button'; s.btn.dataset.tool = s.tool;
    s.btn.addEventListener('click', () => { select(s.tool); s.btn.blur(); });
  }
  function select(tool) { if (player.tool !== tool) { player.tool = tool; } paintBar(); }
  let barKey = '';
  function paintBar() {
    const fly = globalThis.__tw && globalThis.__tw.fly, flyUp = !!(fly && fly.on);   // fly.js: while the fly rod is up the rod slot shows it, not the bamboo rod
    const k = SLOTS.map((s) => `${s.tool === player.tool}${s.up ? state.upgradeLevel(s.up) : camSub()}${s.tool === 'rod' && flyUp}`).join('|');
    if (k === barKey) return; barKey = k;
    for (const s of SLOTS) {
      const on = s.tool === player.tool, ff = flyUp && s.tool === 'rod';
      s.btn.classList.toggle('on', on); s.btn.setAttribute('aria-pressed', on);
      s.btn.innerHTML = `${kbd(s.key)}<b>${ff ? esc(fly.tool.label) : s.label}</b><small>${ff ? esc(fly.tool.sub) : s.up ? esc(state.UPGRADES[s.up].levels[state.upgradeLevel(s.up)]) : camSub()}</small>`;
    }
  }

  // ---- HUD
  const hud = el('div', 'inv-hud', document.body);
  hud.innerHTML = '<div class="r"><span class="q">Coins</span><span class="coin" data-k="coins"></span></div>'
    + '<div class="r"><span class="q">Time</span><span data-k="clock"></span></div>'
    + '<div class="r"><span class="q">Bag</span><span data-k="bag"></span></div>'
    + '<div class="r" data-k="holdRow" hidden><span class="q">Hold</span><span data-k="hold"></span></div>';
  const H = {}; hud.querySelectorAll('[data-k]').forEach((n) => { H[n.dataset.k] = n; });
  const hcache = {};
  const setText = (k, v) => { if (hcache[k] !== v) { hcache[k] = v; H[k].textContent = v; } };

  // ---- message toast (state 'message'), skipping the ones the catch log already explains
  const note = el('div', 'inv-note', document.body); note.setAttribute('role', 'status');
  let noteTimer = 0;
  function flash(text) { note.textContent = text; note.classList.add('show'); clearTimeout(noteTimer); noteTimer = setTimeout(() => note.classList.remove('show'), 2800); }
  state.on('message', (t) => { if (!(log && log.busy)) flash(t); });

  // ---- panel
  const panel = el('div', 'inv-panel', document.body);
  panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'Inventory'); panel.tabIndex = -1;
  const head = el('div', 'inv-head', panel);
  const TABS = [{ id: 'bag', label: 'Bag' }, { id: 'hold', label: 'Hold' }, { id: 'tackle', label: 'Tackle' }, ...(P14.tab ? [{ id: 'pantry', label: P14.tab }] : []), { id: 'log', label: 'Catch log' }];
  for (const t of TABS) {
    t.btn = el('button', 'inv-tab', head); t.btn.type = 'button'; t.btn.textContent = t.label;
    t.btn.addEventListener('click', () => { tab = t.id; confirmId = null; render(); });
  }
  const closeBtn = el('button', 'inv-x', head); closeBtn.type = 'button'; closeBtn.textContent = '×'; closeBtn.setAttribute('aria-label', 'Close inventory');
  closeBtn.addEventListener('click', () => api.close());
  const sum = el('div', 'inv-sum', panel);
  const list = el('div', 'inv-list', panel);
  const foot = el('div', 'inv-foot', panel);
  foot.innerHTML = '' + kbd('Tab') + ' or ' + kbd('I') + ' closes · <kbd>↑</kbd><kbd>↓</kbd> pick a fish · <kbd>Enter</kbd> move it · <kbd>Delete</kbd> release it · you can still walk with ' + kbd('W') + '' + kbd('A') + '' + kbd('S') + '' + kbd('D') + '';

  // Clicks and keys inside the panel must not reach the game. keyup and pointerup are let through so nothing sticks.
  // the panel's own keys, and the actions it keeps from the game (on whatever key the player gave them)
  const PANEL_KEYS = new Set(['Space', 'Enter', 'Delete', 'Backspace', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab', 'Escape']);   // key-ok: the bag's own keys
  const KEPT = ['interact', 'dive', 'jump', 'spear', 'rod', 'camera', 'bag'];
  panel.addEventListener('pointerdown', (e) => e.stopPropagation());
  panel.addEventListener('wheel', (e) => e.stopPropagation(), { passive: true });
  panel.addEventListener('contextmenu', (e) => e.stopPropagation());
  panel.addEventListener('keydown', (e) => {
    if (!PANEL_KEYS.has(e.code) && !KEPT.some((id) => isAction(e, id))) return;        // WASD, Shift: still move the player
    e.stopPropagation();
    if (isAction(e, 'spear')) select('spear'); else if (isAction(e, 'rod')) select('rod'); else if (isAction(e, 'camera')) select('camera');
    else if (e.code === 'ArrowUp' || e.code === 'ArrowDown') { e.preventDefault(); stepFocus(e.code === 'ArrowDown' ? 1 : -1); }
    else if (e.code === 'Enter' && e.target.classList.contains('inv-row')) { e.preventDefault(); const f = findFish(e.target); if (f) moveOne(f); }
    else if ((e.code === 'Delete' || e.code === 'Backspace') && e.target.classList.contains('inv-row')) { e.preventDefault(); const f = findFish(e.target); if (f) askRelease(f); }
    else if (e.code === 'Space' && e.target.tagName !== 'BUTTON') e.preventDefault();   // key-ok: no page scroll in the bag
  });

  let isOpen = false, tab = 'bag', confirmId = null, dirty = true;
  const sortBy = { bag: 'caught', hold: 'kind' };   // SH-09: how each list is sorted (the hold by kind, as the market lists it)
  // what an item fetches at the Key market today (market.js price), or 0 when the market does not take it
  const mkt = () => globalThis.__tw && globalThis.__tw.market;
  const valueOf = (f) => { const m = mkt(); if (!m || !m.price || (state.unsellable && state.unsellable(f))) return 0; try { return m.price(f) || 0; } catch { return 0; } };
  const rowEls = () => [...list.querySelectorAll('.inv-row')];
  function stepFocus(d) {
    const rows = rowEls(); if (!rows.length) return;
    let i = rows.indexOf(document.activeElement.closest?.('.inv-row')); i = i < 0 ? (d > 0 ? 0 : rows.length - 1) : Math.max(0, Math.min(rows.length - 1, i + d));
    rows[i].focus();
  }
  const findFish = (rowEl) => { const id = Number(rowEl.dataset.id); return state.g[tab === 'hold' ? 'hold' : 'bag'].find((f) => f.id === id); };

  // ---- where is the boat?
  const nearHold = () => player.mode === 'helm' || Math.hypot(player.position.x - boat.position.x, player.position.z - boat.position.z) <= HOLD_REACH;

  // ---- actions
  function moveOne(f) {
    const from = tab === 'hold' ? 'hold' : 'bag', to = from === 'bag' ? 'hold' : 'bag';
    if (!nearHold()) { flash('The hold is on the boat. Get within 6 m of it first.'); return; }
    if (state.moveFish([f.id], from, to)) flash(`${f.name} moved ${to === 'hold' ? 'to the boat\'s hold' : 'to your bag'}.`);
    else flash(to === 'bag' ? 'Your bag is full. Release or sell a fish first.' : `The hold is full: ${fmtKg(state.holdKgUsed())} of ${state.stat('holdKg')} kg used.`);
  }
  function moveAll() {
    const from = tab === 'hold' ? 'hold' : 'bag', to = from === 'bag' ? 'hold' : 'bag';
    if (!nearHold()) { flash('The hold is on the boat. Get within 6 m of it first.'); return; }
    const n = state.moveFish(state.g[from].map((x) => x.id), from, to);
    const left = state.g[from].length;
    flash(n ? `Moved ${n} fish ${to === 'hold' ? 'to the boat\'s hold' : 'to your bag'}${left ? `, ${left} left (no room)` : ''}.` : (to === 'bag' ? 'Your bag is full.' : 'The hold is full.'));
  }
  const valuable = () => true;   // Phase 14 (E-02): every release asks first (the row's own Release it / Keep; it was only fish of 3 kg and treasure), so a stray Delete never drops a fish
  function release(f) { if (state.removeFish([f.id]) && !isFind(f) && state.emit) state.emit('bag-release', f); confirmId = null; flash(isFind(f) ? BT.thrown(f.name) : `${f.name} released.`); }
  function askRelease(f) {
    if (valuable(f) && confirmId !== f.id) {
      confirmId = f.id; render(); const b = list.querySelector(`[data-id="${f.id}"] .inv-btn.warn`); if (b) b.focus();
      const v = valueOf(f); if (isFind(f) && v > 0) flash(BT.throwAsk(f.name, v));   // SH-09: a find is thrown away, never "released", and its worth is said first
    } else release(f);
  }

  // ---- rendering
  function freshColor(x) { const t = Math.max(0, Math.min(1, (x - 0.4) / 0.6)); return `hsl(${Math.round(20 + 110 * t)} 70% 55%)`; }
  function fishRow(f) {
    const fr = state.freshness(f), conf = confirmId === f.id;
    const other = tab === 'hold' ? 'bag' : 'hold';
    const freshText = isFind(f) ? 'Never spoils' : state.isLive && state.isLive(f) ? 'Alive in the livewell' : fr >= 0.95 ? 'Fresh' : `${Math.round(fr * 100)}% fresh`;
    const v = valueOf(f), find = isFind(f);
    return `<div class="inv-row" tabindex="0" role="listitem" data-id="${f.id}">`
      + `<span class="ic" title="${METHOD[f.method] ?? ''}" aria-label="${METHOD[f.method] ?? ''}">${ICON[f.method] ?? ''}</span>`
      + `<span class="n">${esc(f.name)}</span><span class="v">${(f.length * 100).toFixed(0)} cm</span><span class="v">${fmtKg(f.weight)}</span>`
      + (v > 0 ? `<span class="c" title="${esc(BT.worth(v))}">${esc(BT.value(v))}</span>` : `<span class="c none" title="${esc(BT.notBought)}">–</span>`)
      + `<span class="inv-fresh" role="img" aria-label="${freshText}" title="${freshText}"><i style="width:${Math.round(fr * 100)}%;background:${freshColor(fr)}"></i></span>`
      + `<span class="inv-acts">` + (conf
        ? `<button type="button" class="inv-btn warn" data-a="release-yes">${find ? esc(BT.throwYes) : 'Release it'}</button><button type="button" class="inv-btn" data-a="release-no">Keep</button>`
        : `<button type="button" class="inv-btn" data-a="move" title="${nearHold() ? '' : 'Too far from the boat'}">To ${other}</button><button type="button" class="inv-btn" data-a="release">${find ? esc(BT.throwAway) : 'Release'}</button>`)
      + `</span></div>`;
  }
  function renderLog() {
    sum.innerHTML = `<span>Species caught: <b>${Object.keys(state.g.stats.best).length}</b></span><span>Fish caught in total: <b>${state.g.stats.caught}</b></span>`;
    const names = new Map(), counts = new Map(), best = { ...state.g.stats.best };
    for (const f of [...state.g.bag, ...state.g.hold]) names.set(f.speciesId, f.name);
    for (const e of log?.entries ?? []) { names.set(e.speciesId, e.name); counts.set(e.speciesId, (counts.get(e.speciesId) ?? 0) + 1); best[e.speciesId] = Math.max(best[e.speciesId] ?? 0, e.weight); }
    const ids = Object.keys(best).sort((a, b) => (names.get(a) ?? a).localeCompare(names.get(b) ?? b));
    list.innerHTML = ids.length
      ? '<div class="inv-lrow h"><span>Species</span><span style="text-align:right">This session</span><span style="text-align:right">Best weight</span></div>'
        + ids.map((id) => `<div class="inv-lrow"><span class="n">${esc(names.get(id) ?? id)}</span><span class="v">${counts.get(id) ?? '–'}</span><span class="v">${fmtKg(best[id])}</span></div>`).join('')
      : '<div class="inv-empty">Nothing caught yet. Throw the spear or cast the rod.</div>';
  }
  // Baits and lures: bought at the market or gathered (dug on wet sand, caught on a sabiki rig). Read-only; the rod uses them (hold T).
  function renderTackle() {
    const t = state.g.tackle, n = (t && t.n) || {}, own = (t && Array.isArray(t.own) ? t.own : ['bait']).filter((id) => TACKLE_BY[id]);
    const count = (id) => (id === 'bait' ? 'never runs out' : `${n[id] | 0}`);
    sum.innerHTML = `<span><b>${own.length}</b> kind${own.length === 1 ? '' : 's'} of bait and lure · hold ${kbd('T')} with the rod out to choose one</span>`;
    list.innerHTML = own.length
      ? '<div class="inv-lrow h"><span>Bait or lure</span><span style="text-align:right">On the line</span><span style="text-align:right">You have</span></div>'
        + own.map((id) => `<div class="inv-lrow"><span class="n">${esc(TACKLE_BY[id].name)}</span><span class="v">${(t ? t.cur === id : id === 'bait') ? 'yes' : '–'}</span><span class="v">${count(id)}</span></div>`).join('')
      : '<div class="inv-empty">No bait or lures yet. Dig on wet sand at the water\'s edge, or buy some at the market.</div>';
  }
  // Dishes, pantry ingredients, preserved goods and crafting supplies (E-02): read-only, from state.g.cook and state.g.craft.
  function renderPantry() {
    const R = pantryRows(state.g), total = R.dishes.length + R.pantry.length + R.goods.length + R.supplies.length;
    sum.innerHTML = `<span><b>${total}</b> kind${total === 1 ? '' : 's'}</span>`;
    const block = (title, rows) => rows.length ? `<div class="inv-lrow h"><span>${esc(title)}</span><span></span><span style="text-align:right">You have</span></div>` + rows.map((r) => `<div class="inv-lrow"><span class="n">${esc(r.name)}</span><span class="v"></span><span class="v">${r.n}</span></div>`).join('') : '';
    list.innerHTML = total ? block(P14.dishes, R.dishes) + block(P14.pantry, R.pantry) + block(P14.goods, R.goods) + block(P14.supplies, R.supplies) : `<div class="inv-empty">${esc(P14.none)}</div>`;
  }
  function render() {
    dirty = false;
    for (const t of TABS) { t.btn.classList.toggle('on', t.id === tab); t.btn.setAttribute('aria-selected', t.id === tab); }
    const keepIdx = rowEls().indexOf(document.activeElement.closest?.('.inv-row')), hadFocus = panel.contains(document.activeElement);
    if (tab === 'log') { renderLog(); return; }
    if (tab === 'tackle') { renderTackle(); return; }
    if (tab === 'pantry') { renderPantry(); return; }
    const isHold = tab === 'hold', items = state.g[tab];
    let worth = 0; for (const f of items) worth += valueOf(f);
    const worthText = worth > 0 ? ` · ${esc(BT.worth(worth))}` : '';
    const sortBar = items.length > 1 ? `<span class="inv-sort" role="group" aria-label="${esc(BT.sortBy)}"><span>${esc(BT.sortBy)}</span>${SORTS.map((k) => `<button type="button" class="inv-btn${sortBy[tab] === k ? ' on' : ''}" data-a="sort" data-sort="${k}" aria-pressed="${sortBy[tab] === k}">${esc(BT.sorts[k])}</button>`).join('')}</span>` : '';
    if (isHold) {
      const used = state.holdKgUsed(), cap = state.stat('holdKg');
      sum.innerHTML = `<span><b>${fmtKg(used)}</b> of ${cap} kg used · ${items.length} fish${worthText}</span>` + (nearHold() && items.length ? '<button type="button" class="inv-btn" data-a="all">All to bag</button>' : '') + sortBar;
      if (!nearHold()) {
        list.innerHTML = `<div class="inv-why">The hold is on the boat and you are ${Math.round(Math.hypot(player.position.x - boat.position.x, player.position.z - boat.position.z))} m away. Get within ${HOLD_REACH} m of it, or step aboard, to put fish in or take them out.</div>`;
        return;
      }
    } else {
      sum.innerHTML = `<span><b>${items.length}</b> of ${state.stat('bagSlots')} slots used${worthText}</span>` + (nearHold() && items.length ? '<button type="button" class="inv-btn" data-a="all">All to hold</button>' : '') + sortBar;
    }
    const by = sortBy[tab], sorted = sortItems(items, by, { value: valueOf, fresh: (f) => state.freshness(f) });
    let rowsHtml = '';
    if (by === 'kind') {   // a short line over each species: how many, their weight and worth (SH-09: the hold grouped as the market groups it)
      for (let i = 0; i < sorted.length;) {
        let j = i, kg = 0, c = 0; while (j < sorted.length && sorted[j].name === sorted[i].name) { kg += sorted[j].weight; c += valueOf(sorted[j]); j++; }
        if (j - i > 1) rowsHtml += `<div class="inv-grp" role="presentation">${esc(BT.group(sorted[i].name, j - i, fmtKg(kg), c))}</div>`;
        rowsHtml += sorted.slice(i, j).map(fishRow).join(''); i = j;
      }
    } else rowsHtml = sorted.map(fishRow).join('');
    list.innerHTML = items.length ? `<div role="list">${rowsHtml}</div>`
      : `<div class="inv-empty">${isHold ? 'The hold is empty. Put fish here when your bag fills up.' : 'Your bag is empty.'}</div>`;
    if (hadFocus && keepIdx >= 0) { const rows = rowEls(); (rows[Math.min(keepIdx, rows.length - 1)] ?? panel).focus(); }
  }
  list.addEventListener('click', (e) => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    const row = b.closest('.inv-row'), f = row ? findFish(row) : null, a = b.dataset.a;
    if (a === 'move' && f) moveOne(f);
    else if (a === 'release' && f) askRelease(f);
    else if (a === 'release-yes' && f) release(f);
    else if (a === 'release-no') { confirmId = null; render(); }
  });
  sum.addEventListener('click', (e) => {
    if (e.target.closest('[data-a="all"]')) moveAll();
    const s = e.target.closest('[data-a="sort"]'); if (s && SORTS.includes(s.dataset.sort) && (tab === 'bag' || tab === 'hold')) { sortBy[tab] = s.dataset.sort; render(); }
  });

  state.on('change', () => { dirty = true; });
  state.on('load', () => { confirmId = null; dirty = true; });

  // ---- open and close
  const api = {
    get isOpen() { return isOpen; },
    open(which) { if (which) tab = which; isOpen = true; panel.classList.toggle('knows', keysKnown('bag')); panel.classList.add('open'); confirmId = null; render(); const r = rowEls()[0]; (r ?? panel).focus({ preventScroll: true }); },
    close() { isOpen = false; panel.classList.remove('open'); confirmId = null; if (panel.contains(document.activeElement)) document.activeElement.blur(); },
    toggle() { isOpen ? api.close() : api.open(); },
    update(dt) {
      // hotbar (player.tool is the source of truth)
      paintBar();
      // HUD
      setText('coins', String(state.g.money));
      setText('clock', state.clockText());
      const bagN = state.g.bag.length, bagMax = state.stat('bagSlots');
      setText('bag', `${bagN}/${bagMax} fish`);
      const full = bagN >= bagMax; if (hcache.full !== full) { hcache.full = full; H.bag.classList.toggle('full', full); }
      const near = nearHold();
      if (hcache.near !== near) { hcache.near = near; H.holdRow.hidden = !near; }
      if (near) setText('hold', `${Math.round(state.holdKgUsed())}/${state.stat('holdKg')} kg`);
      // panel: refresh on data change, or when the boat comes into or out of reach
      if (isOpen) {
        if (tab === 'hold' && hcache.panelNear !== near) dirty = true;
        hcache.panelNear = near;
        if (dirty) render();
      }
    },
  };

  // Tab and I toggle the panel from anywhere; Escape closes it (before the pause menu sees it).
  window.addEventListener('keydown', (e) => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'Tab' || isAction(e, 'bag')) {
      const tg = e.target; if (tg && (tg.tagName === 'INPUT' || tg.tagName === 'TEXTAREA' || tg.isContentEditable)) return;   // typing in a text field (the pet's name at the market): the letter is the field's
      if (!isOpen && state.paused) return;   // a paused menu or shop (pause menu, settings, tavern, chandlery, job board) keeps Tab for its own buttons
      e.preventDefault(); e.stopPropagation(); api.toggle();
    }
    else if (e.code === 'Escape' && isOpen) { e.preventDefault(); e.stopImmediatePropagation(); api.close(); }
  }, true);
  window.addEventListener('keydown', (e) => { if (e.code === 'Tab' && e.repeat) e.preventDefault(); }, true);
  // A click on the game closes nothing: the panel stays up while you play. The close button and Tab close it.

  paintBar();
  return api;
}
