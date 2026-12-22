// Tidewright: the world chart (Phase 11 task 3.5; docs/PHASE11.md section 5). A second view of the M map, in global kilometres:
// the regions you have charted or heard of, your route log and a voyage planner. map.js stays the chart of the region you are in.
//
//   createWorldChart({ state, map, boat, player?, journal?, packages?, cruiseSpeed?, storesAboard?, canOpen? }) -> { open(), close(), isOpen, update(dt),
//     noteRegion(pkg, state), learn(id, state), beginLeg(meta), recordPoint(), endLeg(meta), plan(destKey) }
//   Phase 12 (3.1): how a far region gets on the chart. Old Tam's rumour (town.js, state 'heardOf' (id, 'heard')) and the region's chart
//   from the market (charts.js `region`, state 'chart') put it on, and so does coming into it (charted). learn(id) writes what the
//   loader knows (regions/loader.js KNOWN: its place) at once, then its name, size and approaches from its package, so the planner
//   offers its harbours. Each player's knowledge is their own save's: in co-op a guest hears and buys for themselves, and a guest who
//   crosses with the fleet has the region charted on arrival like the host.
//   Opens from a button the chart adds to the map's panel (map.root). Nothing is drawn or recorded unless the player opens it or a voyage
//   calls beginLeg/recordPoint/endLeg (task 3.x), so the home sea behaves as before. Everything it saves goes to state.g.chart.
//   HOOKS: cruiseSpeed() is m/s of the current boat (3.1: passage polars; today the plan's 6 kn); storesAboard() is { food, water } in
//   crew-days, with crew (3.3: voyage.stores.view(); null off a voyage, which the planner shows as "not tracked yet").
import { UI, UI_VARS, UI_BASE_CSS, UI_SCALE_CSS, scalePx } from './ui-style.js';
import { ENCOUNTERS, SEA_ENCOUNTERS } from './encounters.js';
import { isAction } from './controls-settings.js';
import { worldId, onRegionChange, home as homeRegion } from './region.js';
import { ONE, worldOf, partOf } from './oneworld.js';
import { PART_AREA } from './places.js';
import { KNOWN } from './regions/loader.js';   // Phase 12 (3.1): the regions a voyage can reach
import { chartById } from './charts.js';
import { ORIGIN } from './origin.js';   // Phase 13 (3.1): where the boat is now, in global metres (the save's origin is written only on a save)
import {
  STEP, CRUISE_MS, ensureChart, noteRegion as noteRegionRule, regionState, listRegions, destinations, decodePts, plan as planRule,
  beginLeg as beginLegRule, addPoint, noteEncounter, forecastVoyage, forecastLine, endLeg as endLegRule, openLeg, fmtKm, fmtHours, fmtMin, gameSecond, logHTML,
} from './worldchart-rules.js';

const ROOT = '.twwc';
const encounterNames = Object.fromEntries([...ENCOUNTERS, ...SEA_ENCOUNTERS].map((E) => [E.id, E.name]));
const CSS = `
${ROOT} { ${UI_VARS} position: fixed; inset: 0; z-index: 46; display: none; background: #071a28; color: var(--ui-ink); font: ${UI.fontSizeMenu}px/${UI.lineHeight} ${UI.fontFamily};
  user-select: none; -webkit-user-select: none; touch-action: none; }
${ROOT}.on { display: flex; }
${ROOT} canvas { flex: 1; min-width: 0; height: 100%; cursor: grab; }
${ROOT} canvas.drag { cursor: grabbing; }
${ROOT} .twwc-side { width: 340px; max-width: 46vw; display: flex; flex-direction: column; gap: 8px; padding: 12px; background: var(--ui-panel-menu); overflow-y: auto; }
${ROOT} h2 { margin: 0; font-size: ${UI.fontSizeTitle}px; } ${ROOT} h3 { margin: 4px 0 2px; font-size: ${UI.fontSizeStrong}px; font-weight: 600; }
${ROOT} p { margin: 0; color: var(--ui-quiet); } ${ROOT} .twwc-big { color: var(--ui-ink); font-size: ${UI.fontSizeStrong}px; }
${ROOT} .twwc-row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; } ${ROOT} select { width: 100%; }
${ROOT} dl { margin: 0; display: grid; grid-template-columns: auto 1fr; gap: 2px 12px; } ${ROOT} dt { color: var(--ui-quiet); } ${ROOT} dd { margin: 0; }
${ROOT} .warn { color: var(--ui-warn); } ${ROOT} .good { color: var(--ui-good); }
${ROOT} ul { margin: 0; padding: 0 0 0 1.1em; color: var(--ui-quiet); } ${ROOT} li { margin: 0 0 4px; } ${ROOT} li b { color: var(--ui-ink); font-weight: 600; }
${ROOT} .twwc-log { overflow-y: auto; min-height: 3em; }
@media (max-width: 700px) { ${ROOT}.on { flex-direction: column; } ${ROOT} canvas { height: 46%; flex: none; } ${ROOT} .twwc-side { width: auto; max-width: none; flex: 1; } }
.twmap .twmap-btns .twwc-open { font-size: 11PX; line-height: 1.1; }
${UI_BASE_CSS(ROOT)}
`;

export function createWorldChart({ state, map = null, boat = null, player = null, journal = null, packages = [], cruiseSpeed = () => CRUISE_MS, forecast = null, storesAboard = () => null, canOpen = () => true, hostSeed = () => null } = {}) {
  // Region 0 is described from the map (its bounds and the islands you have found), so this module need not import the home package or atlas.js.
  // Phase 13 (3.1): away from home the map is another region's chart, so its found islands are not home's. There the home harbours are
  // the home package's harbours (its approaches: Driftwood Key and Gullhaven), then its other islands that the save's home fog
  // (state.g.explored, map.js: ";i=" then ids joined by ".") lists as found; so the planner offers the way home from any sea, and a
  // save loaded away has them too.
  const homeFound = () => {
    const H = homeRegion(), m = /;i=([^;]*)/.exec(String((state.g && state.g.explored) || '')), ids = new Set(m && m[1] ? m[1].split('.') : []);
    const out = (H.approaches || []).slice(), have = new Set(out.map((a) => a.id));
    for (const I of H.atlas.islands) if (ids.has(I.id) && !have.has(I.id)) out.push(I);
    return out;
  };
  const homePkg = () => {
    if (worldId() === 'home' || !map) return { id: 'home', name: 'The home sea', at: { x: 0, z: 0 }, half: ONE ? homeRegion().half : map && map.bounds ? map.bounds.maxX : 8000,
      approaches: (map && map.foundIslands ? map.foundIslands : []).filter((I) => (partOf(I.id) || 'home') === 'home')   // (a far shore's harbours come with its own entry)
        .map((I) => ({ id: I.id, x: I.x, z: I.z, name: I.name })) };
    return { id: 'home', name: 'The home sea', at: { x: 0, z: 0 }, half: homeRegion().half || 8000, approaches: homeFound().map((I) => ({ id: I.id, x: I.x, z: I.z, name: I.name })) };
  };
  const others = packages.filter((p) => p && p.id !== 'home');
  const C = () => ensureChart(state.g);
  // The live origin, not state.g.world.origin: that is written only when the game saves, so between saves away from home it is stale
  // and the planner's distance and the route log's points were off by the shifts since (Phase 13 3.1). At home both are 0.
  const me = () => ({ x: ORIGIN.x + (boat ? boat.position.x : 0), z: ORIGIN.z + (boat ? boat.position.z : 0) });
  // Phase 14 (C20): the "You" mark and the planner start where the player is. Aboard (at the helm, on deck, below) that is the boat;
  // ashore, swimming or diving it is the player. A co-op guest's boat is the host's, so a guest ashore was marked out at sea. The route
  // log (recordPoint) stays the boat's track.
  const you = () => {
    const m = player && player.mode, p = player && player.position;
    if (!p || !m || m === 'helm' || m === 'crew' || !Number.isFinite(p.x) || !Number.isFinite(p.z)) return me();
    return { x: ORIGIN.x + p.x, z: ORIGIN.z + p.z };
  };
  // where a region is drawn: its square, or in the one connected sea the far part's own waters
  const boxOf = (r) => { const M = ONE && PART_AREA[r.id]; return M ? { x: M.x, z: M.z, half: M.r } : { x: r.at.x, z: r.at.z, half: r.half }; };
  const regions = () => listRegions(C(), [homePkg(), ...others]);

  // ---- journal page: the voyages (journal.js addPage) ----
  if (journal && journal.addPage) journal.addPage({ id: 'voyages', label: 'Voyages', count: () => { const n = C().log.filter((L) => !L.open).length; return n ? [n, n] : null; }, html: () => logHTML(C(), encounterNames) });
  if (state.on) state.on('encounter', (id) => { noteEncounter(C(), id); });   // the open leg keeps the encounters met on it

  // ---- far regions: heard of, charted (Phase 12 3.1; see the header) ----
  const known = (id) => KNOWN.find((k) => k.id === id && !k.dev && id !== 'home') || null;
  let refill = null;   // the planner's list is filled again once a package arrives
  function learn(id, st = 'heard') {
    const K = known(id); if (!K) return Promise.resolve(false);
    const r = C().regions[id];
    noteRegionRule(C(), { id, name: (r && r.name) || id, at: K.at, half: (r && r.half) || 8000, approaches: r && r.approaches }, st);
    return Promise.resolve(K.load()).then((pkg) => { if (pkg) noteRegionRule(C(), pkg, st); if (refill) refill(); return true; }, () => true);
  }
  const syncCharts = () => { for (const id of (state.g && state.g.charts) || []) { const c = chartById(id); if (c && c.region && regionState(C(), c.region) !== 'charted') learn(c.region, 'charted'); } };
  if (state.on) {
    state.on('heardOf', (id, st) => { learn(id, st === 'charted' ? 'charted' : 'heard'); });
    state.on('chart', (id) => { const c = chartById(id); if (c && c.region) learn(c.region, 'charted'); });
    state.on('load', syncCharts);
  }
  syncCharts();
  onRegionChange((pkg) => { if (pkg && known(pkg.id) && !pkg.open) noteRegionRule(C(), pkg, 'charted'); });   // coming into a far region charts it

  // ---- DOM ----
  const style = document.createElement('style'); style.textContent = UI_SCALE_CSS + scalePx(CSS); document.head.appendChild(style);
  const root = document.createElement('div'); root.className = 'twwc'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', 'World chart');
  root.innerHTML = `<canvas></canvas><div class="twwc-side">
    <div class="twwc-row" style="justify-content:space-between"><h2>World chart</h2><button class="ui-btn" data-a="close" aria-label="Back to the map">Back to the map</button></div>
    <p>Regions you have charted or heard of, in kilometres from the home sea. <span class="twwc-st"></span></p>
    <h3>Plan a voyage</h3>
    <select class="ui-field" aria-label="Destination"></select>
    <div class="twwc-plan"></div>
    <div class="twwc-row"><button class="ui-btn" data-a="wp">Set waypoint</button><button class="ui-btn" data-a="clear">Clear waypoint</button><button class="ui-btn" data-a="fit">Show all</button></div>
    <h3>Route log</h3><div class="twwc-log"></div></div>`;
  document.body.appendChild(root);
  const cv = root.querySelector('canvas'), cx = cv.getContext('2d'), sel = root.querySelector('select'), planEl = root.querySelector('.twwc-plan');
  const logEl = root.querySelector('.twwc-log'), stEl = root.querySelector('.twwc-st');
  let fcCache = { k: '', t: null }, isOpen = false, W = 0, H = 0, dpr = 1, dests = [], destKey = null, lastPlan = null;
  const view = { cx: 0, cz: 0, s: 0.005 };   // pixels per metre
  const toX = (x) => W / 2 + (x - view.cx) * view.s, toY = (z) => H / 2 + (z - view.cz) * view.s;

  function fit() {
    let x0 = -STEP, x1 = STEP, z0 = -STEP, z1 = STEP;
    for (const r of regions()) if (r.state !== 'unknown') { const b = boxOf(r); x0 = Math.min(x0, b.x - b.half); x1 = Math.max(x1, b.x + b.half); z0 = Math.min(z0, b.z - b.half); z1 = Math.max(z1, b.z + b.half); }
    const pad = 1.35; view.cx = (x0 + x1) / 2; view.cz = (z0 + z1) / 2; view.s = Math.min(W / ((x1 - x0) * pad), H / ((z1 - z0) * pad));
  }
  function resize() { dpr = Math.min(2, window.devicePixelRatio || 1); W = cv.clientWidth; H = cv.clientHeight; cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }

  // ---- the planner ----
  refill = () => { if (isOpen) { fillDestinations(); renderPlan(); } };
  function fillDestinations() {
    dests = destinations(regions()); const keep = destKey;
    sel.innerHTML = dests.length ? dests.map((d) => `<option value="${d.key}">${d.name}</option>`).join('') : '<option value="">No harbour known yet</option>';
    const m = you(); destKey = dests.some((d) => d.key === keep) ? keep : ((dests.find((d) => Math.hypot(d.x - m.x, d.z - m.z) > 1000) || dests[0] || {}).key || null); sel.value = destKey || '';   // first pick: somewhere you are not already sel.value = destKey || '';
  }
  function planFor(key) {
    const d = dests.find((x) => x.key === key); if (!d) return null;
    return { dest: d, ...planRule(you(), d, { speed: cruiseSpeed(boat), aboard: storesAboard(), crew: (storesAboard() || {}).crew || 1 }) };
  }
  function renderPlan() {
    const p = lastPlan = planFor(destKey);
    if (!p) { planEl.innerHTML = '<p>Nothing to plan yet. Tavern talk and charts tell you where other islands lie.</p>'; return; }
    const st = p.aboard ? (p.enough ? `<dd class="good">Enough aboard (${p.aboard.food} food, ${p.aboard.water} water)</dd>` : `<dd class="warn">Short by ${p.short.food} food and ${p.short.water} water crew-days</dd>`) : '<dd>What you carry is not tracked yet</dd>';
    let fc = null;
    if (typeof forecast === 'function') {   // the fronts are a pure function of the voyage: worked out again only when the place, the harbour or the hour changes
      const m = you(), hs = hostSeed(), k = `${p.dest.key}|${Math.round(m.x / 500)}|${Math.round(m.z / 500)}|${state.g.day}|${Math.floor((state.g.time || 0) / 600)}|${state.g.voyage ? state.g.voyage.seed : hs}`;
      if (fcCache.k !== k) { let t = null; try { t = forecastLine(forecast(forecastVoyage(state.g, m, p.dest, hs))); } catch (e) { t = null; } fcCache = { k, t }; }
      fc = fcCache.t;
    }
    planEl.innerHTML = `<p class="twwc-big">${p.dest.name}</p><dl>
      <dt>Distance</dt><dd>${fmtKm(p.metres)}</dd><dt>Bearing</dt><dd>${String(Math.round(p.bearing) % 360).padStart(3, '0')}°</dd>
      <dt>At sea</dt><dd>about ${fmtHours(p.hours)} at this boat's cruising speed</dd><dt>On watch</dt><dd>${fmtMin(p.passageMin)} of play</dd>
      ${ONE && worldOf(p.dest.region) === 'home' && worldId() === 'home' ? '' : `<dt>Stores needed</dt><dd>${p.need.food} food and ${p.need.water} water crew-days</dd><dt>Stores aboard</dt>${st}`}${fc ? `<dt>Forecast</dt><dd>${fc}</dd>` : ''}</dl>`;
  }
  const wpRegionHome = (d) => worldOf(d.region) === 'home';
  function setWaypoint() {
    const p = lastPlan; if (!p) return;
    if (wpRegionHome(p.dest) && map && worldId() === 'home') map.setWaypoint(p.dest.local.x, p.dest.local.z);
    else state.g.waypoint = { x: Math.round(p.dest.local.x), z: Math.round(p.dest.local.z), region: p.dest.region, gx: Math.round(p.dest.x), gz: Math.round(p.dest.z) };   // the compass points at it once the origin makes it local (3.x); gx, gz: its global place, the voyage's destination (voyage.js)
    state.emit('message', `Waypoint set: ${p.dest.name}.`);
  }
  function clearWaypoint() { if (map) map.clearWaypoint(); else state.g.waypoint = null; }

  // ---- drawing ----
  const FONT = (px) => `${px}px ${UI.fontFamily}`;
  function label(t, x, y, color, align = 'center', px = 13) { cx.font = FONT(px); cx.textAlign = align; cx.fillStyle = '#04121d'; cx.globalAlpha = 0.6; cx.fillText(t, x + 1, y + 1); cx.globalAlpha = 1; cx.fillStyle = color; cx.fillText(t, x, y); }
  function draw() {
    cx.setTransform(dpr, 0, 0, dpr, 0, 0); cx.clearRect(0, 0, W, H);
    const g = cx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#0b2a40'); g.addColorStop(1, '#06192a'); cx.fillStyle = g; cx.fillRect(0, 0, W, H);
    // a 4096 m grid: the squares regions sit on
    cx.strokeStyle = 'rgba(169,203,224,0.07)'; cx.lineWidth = 1; cx.beginPath();
    const gs = STEP * Math.max(1, Math.ceil(40 / (STEP * view.s)));
    for (let x = Math.floor((view.cx - W / 2 / view.s) / gs) * gs; toX(x) < W; x += gs) { cx.moveTo(toX(x), 0); cx.lineTo(toX(x), H); }
    for (let z = Math.floor((view.cz - H / 2 / view.s) / gs) * gs; toY(z) < H; z += gs) { cx.moveTo(0, toY(z)); cx.lineTo(W, toY(z)); }
    cx.stroke();
    // open sea: a placeholder around the home sea until more regions are on the chart
    const hr = homePkg().half, os = hr * 3.2;
    cx.setLineDash([6, 8]); cx.strokeStyle = 'rgba(169,203,224,0.25)'; cx.strokeRect(toX(-os), toY(-os), os * 2 * view.s, os * 2 * view.s); cx.setLineDash([]);
    label('Open sea', toX(0), toY(-os) + 20, 'rgba(169,203,224,0.55)', 'center', 12);
    for (const r of regions()) {
      const b = boxOf(r), x = toX(b.x - b.half), y = toY(b.z - b.half), w = b.half * 2 * view.s;
      if (r.state === 'charted') { cx.fillStyle = 'rgba(70,160,170,0.22)'; cx.fillRect(x, y, w, w); cx.strokeStyle = '#7fd3cf'; cx.lineWidth = 2; cx.strokeRect(x, y, w, w); label(r.name, x + w / 2, y + w / 2 - 4, UI.ink, 'center', 14); label('charted', x + w / 2, y + w / 2 + 14, UI.quiet, 'center', 11); }
      else if (r.state === 'heard') { cx.setLineDash([5, 6]); cx.strokeStyle = UI.accent; cx.lineWidth = 1.5; cx.strokeRect(x, y, w, w); cx.setLineDash([]); label(r.name, x + w / 2, y + w / 2 - 4, UI.accent, 'center', 14); label('heard of', x + w / 2, y + w / 2 + 14, UI.quiet, 'center', 11); }
    }
    // the route log
    cx.lineWidth = 2; cx.lineJoin = 'round';
    for (const L of C().log) {
      const pts = decodePts(L.pts); if (pts.length < 2) continue;
      cx.strokeStyle = L.open ? '#ffd27a' : 'rgba(255,210,122,0.6)'; cx.setLineDash(L.open ? [] : [3, 4]); cx.beginPath();
      pts.forEach((p, i) => (i ? cx.lineTo(toX(p[0]), toY(p[1])) : cx.moveTo(toX(p[0]), toY(p[1])))); cx.stroke();
    }
    cx.setLineDash([]);
    const m = you(), bx = toX(m.x), by = toY(m.z);
    if (lastPlan) { cx.strokeStyle = 'rgba(255,211,198,0.7)'; cx.setLineDash([4, 5]); cx.beginPath(); cx.moveTo(bx, by); cx.lineTo(toX(lastPlan.dest.x), toY(lastPlan.dest.z)); cx.stroke(); cx.setLineDash([]); cx.fillStyle = '#ffd3c6'; cx.beginPath(); cx.arc(toX(lastPlan.dest.x), toY(lastPlan.dest.z), 4, 0, 7); cx.fill(); }
    cx.fillStyle = '#fff'; cx.strokeStyle = '#06192a'; cx.lineWidth = 2; cx.beginPath(); cx.arc(bx, by, 5, 0, 7); cx.fill(); cx.stroke(); label('You', bx + 9, by - 8, '#fff', 'left', 12);
    // scale
    const km = [1, 2, 5, 10, 20, 50, 100, 200, 500].find((k) => k * 1000 * view.s >= 70) || 500;
    cx.strokeStyle = UI.quiet; cx.lineWidth = 2; cx.beginPath(); cx.moveTo(16, H - 20); cx.lineTo(16 + km * 1000 * view.s, H - 20); cx.stroke(); label(`${km} km`, 16, H - 28, UI.quiet, 'left', 11);
  }

  // ---- input ----
  const pts = new Map();
  cv.addEventListener('pointerdown', (e) => { cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); cv.classList.add('drag'); });
  cv.addEventListener('pointermove', (e) => { const p = pts.get(e.pointerId); if (!p) return; view.cx -= (e.clientX - p[0]) / view.s; view.cz -= (e.clientY - p[1]) / view.s; p[0] = e.clientX; p[1] = e.clientY; });
  const up = (e) => { pts.delete(e.pointerId); if (!pts.size) cv.classList.remove('drag'); };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.addEventListener('wheel', (e) => { e.preventDefault(); view.s = Math.min(0.2, Math.max(0.0002, view.s * (e.deltaY < 0 ? 1.2 : 1 / 1.2))); }, { passive: false });
  for (const t of ['pointerdown', 'mousedown', 'wheel', 'contextmenu', 'touchstart']) root.addEventListener(t, (e) => e.stopPropagation(), { passive: t === 'wheel' || t === 'touchstart' });
  sel.addEventListener('change', () => { destKey = sel.value; renderPlan(); });
  root.addEventListener('click', (e) => { const b = e.target.closest('button[data-a]'); if (!b) return; const a = b.dataset.a; if (a === 'close') api.close(); else if (a === 'wp') setWaypoint(); else if (a === 'clear') clearWaypoint(); else if (a === 'fit') fit(); });
  // The map stays open underneath: every gate that reads map.isOpen (the pause menu, the game's keys) keeps working. M and Esc reach the map's own
  // key handler first, and it calls map.close(); while the chart is up that call closes the chart and leaves the map.
  if (map) { const mapClose = map.close.bind(map); map.close = () => { if (isOpen) api.close(); else mapClose(); }; }
  window.addEventListener('resize', () => { if (isOpen) resize(); });

  // the button on the map's panel
  const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'twwc-open'; btn.textContent = 'World'; btn.title = 'The world chart: the far islands, your route log and the voyage planner'; btn.setAttribute('aria-label', 'Open the world chart');
  if (map && map.root) { const bar = map.root.querySelector('.twmap-btns'); if (bar) bar.appendChild(btn); }
  btn.addEventListener('click', (e) => { e.stopPropagation(); api.open(); });

  let raf = 0;
  function frame() { cancelAnimationFrame(raf); if (!isOpen) return; api.update(); raf = requestAnimationFrame(frame); }

  // ---- public ----
  const api = {
    get isOpen() { return isOpen; },
    open() {
      if (isOpen || state.paused || !canOpen()) return false;
      if (map && !map.isOpen && !map.open()) return false;
      isOpen = true; root.classList.add('on'); resize(); fit(); fillDestinations(); renderPlan();
      logEl.innerHTML = logHTML(C(), encounterNames); stEl.textContent = ''; frame(); return true;
    },
    close() { if (!isOpen) return; isOpen = false; root.classList.remove('on'); cancelAnimationFrame(raf); },
    update() { if (!isOpen) return; if (state.paused) { api.close(); return; } renderPlan(); draw(); },   // the chart runs its own frame loop while open, so the page's loop needs no change
    /** Put a region on the chart: 'heard' (a rumour) or 'charted'. For the loader, the tavern and the chart shop (3.x). */
    noteRegion(pkg, st = 'heard') { return noteRegionRule(C(), pkg, st); },
    /** Put a known region (regions/loader.js KNOWN) on the chart by id: 'heard' or 'charted'. Resolves once its package filled it in. */
    learn,
    /** Voyage hooks (3.x): begin a leg, call recordPoint() each frame at sea (it adds a point every 500 m), end the leg. Positions are global. */
    beginLeg(meta) { return beginLegRule(C(), { day0: state.g.day, ...meta }); },
    /** For tests and replays: add an explicit global position to the open leg. */
    addPointAt(x, z) { return addPoint(C(), x, z); },
    recordPoint() { const m = me(); return addPoint(C(), m.x, m.z); },
    /** Where the "You" mark is, in global metres (the player ashore or in the water, the boat aboard). */
    where: () => you(),
    endLeg(meta) { return endLegRule(C(), { day1: state.g.day, ...meta }); },
    openLeg: () => openLeg(C()),
    regions, destinations: () => destinations(regions()), plan: (key) => planFor(key), setDestination(key) { destKey = key; if (isOpen) { sel.value = key; renderPlan(); } },
    gameSecond: () => gameSecond(state.g), canvas: cv, root, button: btn, view,
  };
  return api;
}
