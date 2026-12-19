// Tidewright: the Creative sandbox (Phase 7, agent modes). Chosen on the title screen (modes.js MODES.creative). Every boat is
// yours, every personal upgrade is at its best, the shipyard storage holds the best of every boat part, every sea chart and star
// chart is known, and money is no object (the purse fills itself). The time and the weather are yours to set. A Creative game is
// saved under its own key (modes.js CREATIVE_SAVE_KEY), so it never replaces a normal game, and it has its own Continue button.
//
//   const creative = createCreative({ state, modes, menu, weather, net });   // after modes, menu, weather and net
//   creative.open() / close() / isOpen         the Sandbox panel (pause menu: Sandbox)
//   creative.setHour(h) / setFreeze(on) / setWeather(kind)   what the panel's buttons do (tests call them too)
//   applyUnlocks(g, data) (pure, node-tested)  what "everything unlocked" writes into a save
//
// How it is wired: state.advanceTime is wrapped (outermost) so a stopped clock stands still; weather.force sets the weather
// (weather.js's own switch for a forced kind, the same one its tests use). In a friend's game the host's clock and weather rule,
// so a guest's panel says so and changes nothing there. The save field is the mode record: state.g.mode = { id: 'creative',
// wx (a CREATIVE.weather kind), freeze (0 | 1), unlocked (0 | 1) }.
import { pauseHold, pauseRelease } from './pause.js';   // the counted pause: take a hold, give it back
import { CREATIVE, CREATIVE_SAVE_KEY } from './modes.js';
import { UPGRADES as PLAYER_UPGRADES } from './state.js';
import { TIERS, UPGRADES as PARTS, UP_KEYS, LOOKS, cleanYard } from './shipyard.js';
import { CHARTS as SEA_CHARTS } from './charts.js';
import { CHARTS as STAR_CHARTS } from './starnav.js';
import { saveStore } from './save-store.js';   // Phase 9: files with Steam Cloud in the desktop app, localStorage on the web link

const DAY = 20 * 60;   // state.js DAY_SECONDS
/** What the sandbox unlocks, from the game's own tables (a new boat or part added later is unlocked too). */
export function unlockData() {
  return {
    upgrades: Object.fromEntries(Object.entries(PLAYER_UPGRADES).map(([k, u]) => [k, u.levels.length - 1])),
    tiers: TIERS.length,
    parts: Object.fromEntries(UP_KEYS.map((k) => [k, PARTS[k].levels.length])),
    looks: Object.fromEntries(Object.entries(LOOKS).map(([k, L]) => [k, L.opts.length])),
    charts: SEA_CHARTS.map((c) => c.id), stars: STAR_CHARTS.map((c) => c.id),
  };
}
/** Everything unlocked, written into a save record g (changed in place, returned). Safe to run again on every load: it only adds. */
export function applyUnlocks(g, data = unlockData()) {
  g.upgrades = { ...(g.upgrades || {}) };
  for (const [k, lv] of Object.entries(data.upgrades)) g.upgrades[k] = Math.max(g.upgrades[k] | 0, lv);
  const y = g.yard && typeof g.yard === 'object' ? g.yard : {};
  const store = Array.isArray(y.store) ? y.store.slice() : [];
  const fl = y.fleet && typeof y.fleet === 'object' ? y.fleet : {};
  for (const [k, lv] of Object.entries(data.parts)) {
    const has = store.some((p) => p && p.k === k && p.lv === lv) || Object.values(fl).some((b) => b && b.up && (b.up[k] | 0) === lv);
    if (!has) store.push({ k, lv });
  }
  const paid = {};
  for (const [k, n] of Object.entries(data.looks)) paid[k] = Array.from({ length: Math.max(0, n - 1) }, (_, i) => i + 1);
  g.yard = { tier: y.tier | 0, owned: Array.from({ length: data.tiers }, (_, i) => i), fleet: fl, store, kits: 99, paid };
  g.charts = [...new Set([...(Array.isArray(g.charts) ? g.charts : []), ...data.charts])];
  const sn = g.starnav && typeof g.starnav === 'object' ? g.starnav : {};
  g.starnav = { ...sn, c: { ...(sn.c || {}), ...Object.fromEntries(data.stars.map((id) => [id, 1])) } };
  if (!(g.money >= CREATIVE.floor)) g.money = CREATIVE.money;
  if (g.mode && g.mode.id === 'creative') g.mode.unlocked = 1;
  return g;
}
/** The clock time (seconds into the day) for an hour 0..24. */
export const timeOfHour = (h) => (((h % 24) + 24) % 24) / 24 * DAY;
const hhmm = (h) => `${String(Math.floor(h) % 24).padStart(2, '0')}:${String(Math.round((h % 1) * 60) % 60).padStart(2, '0')}`;

const WX_NAMES = { natural: 'As it comes', calm: 'Calm', breezy: 'Breezy', squall: 'Squalls', storm: 'Storm', fog: 'Fog' };
const HOURS = [[5.5, 'Dawn'], [9, 'Morning'], [13, 'Midday'], [17, 'Afternoon'], [19.6, 'Sunset'], [23, 'Night']];
const CSS = `
.twcr { position: fixed; inset: 0; z-index: 60; display: grid; place-items: center; background: rgba(4,14,22,0.45); font: 400 14px/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #eaf7ff; }
.twcr-p { width: min(520px, calc(100vw - 32px)); max-height: calc(100vh - 40px); overflow: auto; background: rgba(8,30,46,0.94); border: 1px solid rgba(190,230,255,0.22); border-radius: 12px; padding: 16px 18px; }
.twcr-p header { display: flex; justify-content: space-between; align-items: center; gap: 12px; }
.twcr-p h2 { margin: 0; font-size: 18px; font-weight: 600; }
.twcr-p h3 { margin: 14px 0 6px; font-size: 13px; font-weight: 600; color: #a9cbe0; }
.twcr-p p { margin: 6px 0; color: #cfe6f3; }
.twcr-row { display: flex; flex-wrap: wrap; gap: 6px; }
.twcr button { font: inherit; color: #eaf7ff; background: rgba(255,255,255,0.08); border: 1px solid rgba(190,230,255,0.25); border-radius: 7px; padding: 5px 10px; cursor: pointer; }
.twcr button:hover, .twcr button:focus-visible { background: rgba(255,255,255,0.16); outline: none; }
.twcr button.on { background: #ffd27a; color: #10232f; border-color: #ffd27a; }
.twcr input[type=range] { width: 100%; }
.twcr-note { font-size: 12px; color: #a9cbe0; }
`;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function createCreative({ state, modes, menu = null, weather = null, net = null } = {}) {
  const on = () => !!(modes && modes.isCreative);
  const rec = () => state.g.mode;
  const guest = () => !!(net && net.mode === 'guest');
  const say = (t) => state.emit('message', t);

  // ---- everything unlocked, and the purse that fills itself
  function unlock() {
    if (!on()) return;
    applyUnlocks(state.g);
    state.emit('money', state.g.money); state.emit('change');
    for (const id of state.g.charts) state.emit('chart', id);   // map.js reveals each chart's area
  }
  let filling = false;
  state.on('money', (m) => {
    if (!on() || filling || !(m < CREATIVE.floor)) return;
    filling = true; try { state.g.money = CREATIVE.money; state.emit('money', state.g.money); } finally { filling = false; }
  });

  // ---- the clock: a stopped clock stands still (outermost wrap of state.advanceTime)
  const advance0 = state.advanceTime.bind(state);
  state.advanceTime = (dt) => { if (on() && rec().freeze && !guest()) return; advance0(dt); };
  function setHour(h) {
    if (!on()) return { ok: false, reason: 'The time can be set only in a Creative game.' };
    if (guest()) return { ok: false, reason: 'In a friend\'s game the host\'s clock rules. Ask the host to set the time.' };
    if (!Number.isFinite(h)) return { ok: false, reason: 'That is not a time of day.' };
    state.g.time = timeOfHour(h); state.emit('time', Math.floor(state.hour())); state.emit('change');
    render(); return { ok: true, text: `The clock now reads ${hhmm(state.hour())}.` };
  }
  function setFreeze(v) {
    if (!on()) return { ok: false, reason: 'The clock can be stopped only in a Creative game.' };
    if (guest()) return { ok: false, reason: 'In a friend\'s game the host\'s clock rules.' };
    rec().freeze = v ? 1 : 0; state.emit('change'); render();
    return { ok: true, text: v ? 'The clock is stopped.' : 'The clock runs again.' };
  }
  // ---- the weather: weather.force (null hands it back to the drifting fronts)
  let forcedByUs = false;
  function applyWeather() {
    if (!weather || !weather.force || guest()) return;
    const k = on() ? rec().wx : 'natural';
    if (k && k !== 'natural') { weather.force(k, { instant: true }); forcedByUs = true; }
    else if (forcedByUs) { weather.force(null); forcedByUs = false; }
  }
  function setWeather(kind) {
    if (!on()) return { ok: false, reason: 'The weather can be set only in a Creative game.' };
    if (guest()) return { ok: false, reason: 'In a friend\'s game the host\'s weather rules. Ask the host to set it.' };
    if (!CREATIVE.weather.includes(kind)) return { ok: false, reason: `There is no weather called ${kind}.` };
    rec().wx = kind; applyWeather(); state.emit('change'); render();
    return { ok: true, text: kind === 'natural' ? 'The weather comes and goes as it will.' : `The weather is now ${WX_NAMES[kind].toLowerCase()}.` };
  }
  function sync() {
    if (on() && 'saveKey' in state && state.saveKey !== CREATIVE_SAVE_KEY) state.saveKey = CREATIVE_SAVE_KEY;   // sandbox money is saved only under the sandbox's own key
    if (on()) unlock(); applyWeather(); render();
  }
  state.on('mode', sync); state.on('load', sync);

  // ---- the panel (pause menu: Sandbox)
  let root = null, isOpen = false, wasPaused = false, status = '';
  function html() {
    const m = rec(), h = state.hour(), g = guest();
    return `<div class="twcr-p" role="dialog" aria-label="Sandbox"><header><h2>Sandbox</h2><button data-act="close">Close</button></header>
      <p>Every boat, part and chart is yours. Money is no object: the purse fills itself.</p>
      ${g ? '<p class="twcr-note">You are in a friend\'s game: the host\'s clock and weather rule here.</p>' : ''}
      <h3>Time of day: ${hhmm(h)}${m.freeze ? ', clock stopped' : ''}</h3>
      <div class="twcr-row">${HOURS.map(([hr, n]) => `<button data-act="hour" data-h="${hr}">${esc(n)}</button>`).join('')}</div>
      <input type="range" min="0" max="23.75" step="0.25" value="${h.toFixed(2)}" data-act="slide" aria-label="Time of day">
      <div class="twcr-row"><button data-act="freeze" class="${m.freeze ? 'on' : ''}">${m.freeze ? 'Start the clock' : 'Stop the clock'}</button></div>
      <h3>Weather</h3>
      <div class="twcr-row">${CREATIVE.weather.map((k) => `<button data-act="wx" data-k="${k}" class="${m.wx === k ? 'on' : ''}">${esc(WX_NAMES[k])}</button>`).join('')}</div>
      <p class="twcr-note" role="status">${esc(status)}</p></div>`;
  }
  function render() { if (root) { const f = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.act + (document.activeElement.dataset.k || document.activeElement.dataset.h || '') : ''; root.innerHTML = html(); const b = f && [...root.querySelectorAll('[data-act]')].find((x) => x.dataset.act + (x.dataset.k || x.dataset.h || '') === f); if (b) b.focus(); } }
  function act(b) {
    const a = b.dataset.act; let r = null;
    if (a === 'close') { close(); return; }
    if (a === 'hour') r = setHour(+b.dataset.h);
    else if (a === 'freeze') r = setFreeze(!rec().freeze);
    else if (a === 'wx') r = setWeather(b.dataset.k);
    if (r) { status = r.ok ? r.text : r.reason; render(); }
  }
  function open() {
    if (isOpen || typeof document === 'undefined' || !on()) return false;
    if (!document.getElementById('twcr-css')) { const st = document.createElement('style'); st.id = 'twcr-css'; st.textContent = CSS; document.head.appendChild(st); }
    root = document.createElement('div'); root.className = 'twcr'; status = '';
    root.addEventListener('click', (e) => { const b = e.target.closest('button[data-act]'); if (b) act(b); else if (e.target === root) close(); });
    root.addEventListener('input', (e) => { if (e.target.dataset.act === 'slide') { const r = setHour(+e.target.value); status = r.ok ? r.text : r.reason; const n = root.querySelector('.twcr-note[role=status]'); if (n) n.textContent = status; } });
    for (const ev of ['pointerdown', 'mousedown', 'wheel', 'keydown']) root.addEventListener(ev, (e) => e.stopPropagation(), { passive: ev === 'wheel' ? true : undefined });
    isOpen = true; wasPaused = state.paused; pauseHold(state, 'creative', () => isOpen); document.body.appendChild(root); render();
    const f = root.querySelector('button'); if (f) f.focus();
    return true;
  }
  function close() { if (!isOpen) return; isOpen = false; if (root) root.remove(); root = null; pauseRelease(state, 'creative'); if (menu && menu.open && wasPaused && !menu.isOpen) menu.open(); }
  if (typeof window !== 'undefined') window.addEventListener('keydown', (e) => { if (!isOpen) return; if (e.code === 'Escape') { if (!e.repeat) close(); e.preventDefault(); } e.stopImmediatePropagation(); }, true);

  // ---- the menus: the sandbox's own Continue on the title screen, and Sandbox in the pause menu
  const peek = () => { try { const g = JSON.parse((state.store || saveStore).getItem(CREATIVE_SAVE_KEY) || 'null'); return g && Number.isFinite(g.day) ? `Day ${g.day}` : 'Saved sandbox found'; } catch (e) { return ''; } };
  if (menu && Array.isArray(menu.extras)) {
    menu.extras.push({ label: 'Continue the Creative sandbox', get sub() { return peek(); }, show: (v) => v === 'title' && state.hasSave(CREATIVE_SAVE_KEY),
      run: () => { state.saveKey = CREATIVE_SAVE_KEY; menu.act('continue-slot'); } });
    menu.extras.push({ label: 'Sandbox', sub: 'Set the time of day and the weather.', show: (v) => v === 'pause' && on(), run: () => { if (menu.close) menu.close(); open(); } });
    if (menu.refresh) menu.refresh();
  }
  sync();
  return { open, close, get isOpen() { return isOpen; }, setHour, setFreeze, setWeather, unlock, get on() { return on(); } };
}
