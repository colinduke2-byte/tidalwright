// Every shop and menu panel fits the screen and can be used: node --import ./tests/zone/on-index.mjs tests/ui/panels-fit.mjs
//   [--views=1280x720,1920x1080] [--only=market,yard] [--shots=before|after]
// Opens each panel (and each of its tabs) at 1280x720, 1366x768, 1536x864, 1920x1080, 2560x1440 and 3840x2160 (device
// scale factor 1, as a 4K panel at 100%; a scaled 4K screen lands on one of the smaller sizes) and checks:
//   box     the panel's box lies inside the viewport
//   reach   every button, field, tab and row is visible, or its scroll container scrolls to it (scrollIntoView, then it is
//           inside the viewport and inside every box that clips it); nothing is cut off sideways
//   close   the close button is on screen and on top, also with the list scrolled to its end (header kept in view)
//   wheel   the mouse wheel over the list scrolls it, no wheel event reaches the game and the camera zoom does not change
//   keys    keyboard navigation: arrows or Tab move the focus to something on screen, and Esc (or the panel's key) closes it
//   text    the body text is not tiny on a big screen (median size at least max(11 px, 0.95 % of the viewport height))
// Prints PASS or FAIL per panel and viewport, and exits 1 on any FAIL. --shots writes p4shots/panels-fit/<tag>/ for the
// shops at 1280x720 and 1920x1080.
import { open, ROOT } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';

const args = process.argv.slice(2), arg = (k) => (args.find((a) => a.startsWith(`--${k}=`)) || '').slice(k.length + 3);
const ALL_VIEWS = [[1280, 720], [1366, 768], [1536, 864], [1920, 1080], [2560, 1440], [3840, 2160]];
const VIEWS = arg('views') ? arg('views').split(',').map((s) => s.split('x').map(Number)) : ALL_VIEWS;
const ONLY = arg('only') ? arg('only').split(',') : null;
const SHOTS = arg('shots'), SHOT_VIEWS = ['1280x720', '1920x1080'], SHOT_DIR = ROOT + 'p4shots/panels-fit/' + SHOTS + '/';
if (SHOTS) mkdirSync(SHOT_DIR, { recursive: true });

const h = await open('index.html', 'play=1&mute=1&hour=11', { width: 1280, height: 720 });
const { page } = h; page.setDefaultTimeout(240000);
const ev = (fn, a) => page.evaluate(fn, a);
const rows = []; let fails = 0;
const report = (name, view, bad) => { const line = `${bad.length ? 'FAIL' : 'PASS'}  ${name.padEnd(30)} ${view.padEnd(10)} ${bad.join('; ')}`; console.log(line); rows.push(line); if (bad.length) fails++; };

// ── a game in progress at Gullhaven: money, a full bag of mixed fish, jobs taken, the town built ──
await ev(async () => {
  const T = window.__tw; T.freeze = true; T.noRender = true; localStorage.clear();
  T.state.newGame(); T.advance(0.2); T.state.g.money = 250000;
  if (T.menu.isOpen) T.menu.close();
  const L = T.town.computeLayout(); __twTeleport(L.spots.head.x, L.spots.head.z, 'walk');
  for (let i = 0; i < 120 && !T.town.built; i++) T.advance(0.5);
  __twTeleport(L.spots.quayRoot.x - 4, L.spots.quayRoot.z - 10, 'walk', null, Math.atan2(L.ax, L.az) + 2.4); T.advance(1);
  const sp = ['mackerel', 'snapper', 'grouper', 'tuna', 'mahi', 'barracuda', 'parrotfish', 'bass', 'bream', 'sardine', 'squid', 'lobster'];
  T.state.g.upgrades.bag = 3;   // the biggest bag (16 fish), so the sell list and the bag are long enough to scroll
  for (let i = 0; i < 40; i++) T.state.addCatch({ speciesId: sp[i % sp.length], name: sp[i % sp.length], length: 0.4, weight: 0.8 + (i % 5), method: i % 2 ? 'rod' : 'spear' });
  for (let i = 0; i < 20; i++) T.state.g.hold && T.state.g.hold.push && T.state.g.hold.push({ ...T.state.g.bag[0], id: 'h' + i });
  const M = T.missions; try { for (const o of M.offers('gull').slice(0, 3)) M.accept(o.id, 'gull'); } catch (e) { /* the board may be empty */ }
  T.state.emit && T.state.emit('change');
});

// ── the checker, in the page ──
await ev(() => {
  window.__pfLeak = 0;
  window.addEventListener('wheel', () => { window.__pfLeak++; }, { passive: true });   // bubble phase: only a wheel the panel did not stop gets here
  const shown = (e) => { const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && !e.closest('[hidden]'); };
  const clippers = (e) => { const out = []; for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) { const cs = getComputedStyle(p); if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') out.push(p); } return out; };
  const inside = (r, b, tol = 1.5) => r.left >= b.left - tol && r.right <= b.right + tol && r.top >= b.top - tol && r.bottom <= b.bottom + tol;
  const vp = () => ({ left: 0, top: 0, right: innerWidth, bottom: innerHeight, width: innerWidth, height: innerHeight });
  const name = (e) => (e.tagName.toLowerCase() + (e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\s+/).join('.') : '') + ' "' + (e.textContent || e.value || e.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 24) + '"');
  // seen: the element (or, for one taller than its box, the box it fills) is inside the viewport and inside every clipping box
  const seen = (e) => {
    const r = e.getBoundingClientRect();
    for (const b of [vp(), ...clippers(e).map((c) => c.getBoundingClientRect())]) {
      if (r.height > b.height + 1 || r.width > b.width + 1) { if (!(r.top <= b.top + 2 && r.bottom >= b.bottom - 2 || r.height <= b.height + 1) || !(r.left >= b.left - 1.5 && r.right <= b.right + 1.5 || r.width > b.width + 1 && r.left <= b.left + 2)) return false; }
      else if (!inside(r, b)) return false;
    }
    return true;
  };
  const onTop = (e) => { const r = e.getBoundingClientRect(), x = Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2)), y = Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2)), t = document.elementFromPoint(x, y); return !!t && (t === e || e.contains(t)); };
  window.__pf = (spec) => {
    const bad = [], root = document.querySelector(spec.box);
    if (!root || !shown(root)) return { bad: ['panel not open: ' + spec.box] };
    const br = root.getBoundingClientRect();
    if (!inside(br, vp())) bad.push(`box outside the viewport (${Math.round(br.left)},${Math.round(br.top)} to ${Math.round(br.right)},${Math.round(br.bottom)})`);
    const scope = spec.scope ? [...document.querySelectorAll(spec.scope)] : [root];
    const sel = 'button, a[href], input, select, textarea, [data-act], [role=tab], [tabindex="0"]' + (spec.rows ? ', ' + spec.rows : '');
    const items = scope.flatMap((s) => [...s.querySelectorAll(sel)]).filter(shown);
    const scrollers = new Set(); for (const s of scope) { for (const e of [s, ...s.querySelectorAll('*')]) { const cs = getComputedStyle(e); if (/(auto|scroll)/.test(cs.overflowY + cs.overflowX)) scrollers.add(e); } for (const c of clippers(s)) scrollers.add(c); }
    const saved = [...scrollers].map((s) => [s, s.scrollTop, s.scrollLeft]);
    let unreached = [];
    for (const e of items) { if (seen(e)) continue; e.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' }); if (!seen(e)) unreached.push(name(e)); }
    if (unreached.length) bad.push(`${unreached.length} of ${items.length} items cannot be reached: ${unreached.slice(0, 3).join(', ')}`);
    for (const s of scrollers) if (s.scrollWidth > s.clientWidth + 2 && getComputedStyle(s).overflowX !== 'hidden' && s.clientWidth > 0) bad.push(`${name(s).split(' ')[0]} scrolls sideways (${s.scrollWidth} > ${s.clientWidth})`);
    // the close button: on screen at the top of the list and with the list at its end
    const close = document.querySelector(spec.close);
    const main = spec.scroller ? document.querySelector(spec.scroller) : null;
    for (const where of ['top', 'end']) {
      if (main) main.scrollTop = where === 'top' ? 0 : main.scrollHeight;
      if (!close || !shown(close)) { bad.push('no close button ' + spec.close); break; }
      if (!seen(close) || !onTop(close)) { bad.push(`close button not visible with the list at the ${where}`); break; }
    }
    for (const [s, t, l] of saved) { s.scrollTop = t; s.scrollLeft = l; }
    // text size: the median of the panel's text
    const sizes = []; for (const s of scope) for (const e of s.querySelectorAll('*')) if (shown(e) && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) { let z = 1; for (let p = e; p; p = p.parentElement) z *= parseFloat(getComputedStyle(p).zoom) || 1; sizes.push(parseFloat(getComputedStyle(e).fontSize) * z); }   // the size on screen (the map zooms its panels on a big screen)
    sizes.sort((a, b) => a - b);
    const med = sizes.length ? sizes[sizes.length >> 1] : 0, want = Math.max(11, innerHeight * 0.0095);
    if (med < want - 0.05) bad.push(`text too small: median ${med.toFixed(1)} px, want at least ${want.toFixed(1)} px`);
    // the list for the wheel check: its scroll range and where its middle is
    let wheel = null;
    if (main && shown(main)) { main.scrollTop = 0; const r = main.getBoundingClientRect(), v = vp(); wheel = { range: main.scrollHeight - main.clientHeight, x: (Math.max(r.left, 0) + Math.min(r.right, v.right)) / 2, y: (Math.max(r.top, 0) + Math.min(r.bottom, v.bottom)) / 2 }; }
    else if (spec.scroller) bad.push('no list ' + spec.scroller);
    return { bad, wheel, n: items.length, med };
  };
  window.__pfZoom = () => { const s = window.__tw.cam.debug.state; return s.zoom + '/' + s.footZoom; };
});

// ── the panels ──
// open(arg) runs in the page and opens the panel; tabs: a selector of tab buttons (each tab is checked as its own page);
// keys: 'arrows' (arrows walk the buttons), 'tab' (Tab walks the buttons), 'menu' (arrows, the pause menu), 'rows' (arrows walk the rows)
const shop = (box, scroller, close) => ({ box, scroller, close });
const PANELS = [
  // Phase 14 (SH-03): the market's tabs sit in five groups; each group is checked as its own panel, so every tab is still visited
  { id: 'market-sell', shop: true, open: () => { window.__tw.market.unlockAll?.(); window.__tw.market.open(); document.querySelector('.twm-groups [data-group="sell"]').click(); }, ...shop('.twm-panel', '.twm-body', '.twm-x'), tabs: '.twm-tabs [data-act="tab"]', rows: '.twm-row', keys: 'tab', closeKey: 'Escape', isOpen: () => window.__tw.market.isOpen, shut: () => window.__tw.market.close() },
  { id: 'market-fishing', shop: true, open: () => { window.__tw.market.unlockAll?.(); window.__tw.market.open(); document.querySelector('.twm-groups [data-group="fishing"]').click(); }, ...shop('.twm-panel', '.twm-body', '.twm-x'), tabs: '.twm-tabs [data-act="tab"]', rows: '.twm-row', keys: 'tab', closeKey: 'Escape', isOpen: () => window.__tw.market.isOpen, shut: () => window.__tw.market.close() },
  { id: 'market-diving', shop: true, open: () => { window.__tw.market.unlockAll?.(); window.__tw.market.open(); document.querySelector('.twm-groups [data-group="diving"]').click(); }, ...shop('.twm-panel', '.twm-body', '.twm-x'), tabs: '.twm-tabs [data-act="tab"]', rows: '.twm-row', keys: 'tab', closeKey: 'Escape', isOpen: () => window.__tw.market.isOpen, shut: () => window.__tw.market.close() },
  { id: 'market-boat', shop: true, open: () => { window.__tw.market.unlockAll?.(); window.__tw.market.open(); document.querySelector('.twm-groups [data-group="boat"]').click(); }, ...shop('.twm-panel', '.twm-body', '.twm-x'), tabs: '.twm-tabs [data-act="tab"]', rows: '.twm-row', keys: 'tab', closeKey: 'Escape', isOpen: () => window.__tw.market.isOpen, shut: () => window.__tw.market.close() },
  { id: 'market-more', shop: true, open: () => { window.__tw.market.unlockAll?.(); window.__tw.market.open(); document.querySelector('.twm-groups [data-group="more"]').click(); }, ...shop('.twm-panel', '.twm-body', '.twm-x'), tabs: '.twm-tabs [data-act="tab"]', rows: '.twm-row', keys: 'tab', closeKey: 'Escape', isOpen: () => window.__tw.market.isOpen, shut: () => window.__tw.market.close() },
  { id: 'tavern', shop: true, open: () => window.__tw.town.openPanel('tavern'), ...shop('.twt-panel', '.twt-body', '.twt-x'), rows: '.twt-body section, .twt-body tr', keys: 'tab', closeKey: 'Escape', isOpen: () => !!document.querySelector('.twt-root'), shut: () => window.__tw.town.closePanel() },
  { id: 'chandlery', shop: true, open: () => window.__tw.town.openPanel('chandlery'), ...shop('.twt-panel', '.twt-body', '.twt-x'), tabs: '.twt-tabs [data-act="chtab"]', rows: '.twt-body section, .twt-body tr', keys: 'tab', closeKey: 'Escape', isOpen: () => !!document.querySelector('.twt-root'), shut: () => window.__tw.town.closePanel() },
  { id: 'shipyard', shop: true, open: () => window.__tw.yard.open({ x: window.__tw.player.position.x, z: window.__tw.player.position.z, r: 500, name: 'Gullhaven' }), ...shop('.twy-panel', '.twy-body', '.twy-x'), tabs: '.twy-tabs [data-act="tab"]', rows: '.twy-card:not(.twy-one), .twy-one > *, .twy-pick, .twy-part', keys: 'arrows', closeKey: 'Escape', isOpen: () => !!document.querySelector('.twy-root'), shut: () => window.__tw.yard.close() },
  { id: 'jobs-gull', shop: true, open: () => window.__tw.missions.openBoard('gull'), ...shop('.twb-panel', '.twb-body', '.twb-x, [data-act="close"]'), tabs: '.twb-panel [data-act="tab"]', rows: '.twb-card', keys: 'tab', closeKey: 'Escape', isOpen: () => window.__tw.missions.isOpen, shut: () => window.__tw.missions.closeBoard() },
  { id: 'jobs-home', shop: true, open: () => window.__tw.missions.openBoard('home'), ...shop('.twb-panel', '.twb-body', '.twb-x, [data-act="close"]'), rows: '.twb-card', keys: 'tab', closeKey: 'Escape', isOpen: () => window.__tw.missions.isOpen, shut: () => window.__tw.missions.closeBoard() },
  { id: 'bag', open: () => window.__tw.inv.open('bag'), ...shop('.inv-panel', '.inv-list', '.inv-x'), tabs: '.inv-tab', rows: '.inv-row, .inv-lrow', keys: 'rows', closeKey: 'Escape', isOpen: () => window.__tw.inv.isOpen, shut: () => window.__tw.inv.close() },
  { id: 'journal', open: () => window.__tw.journal.open('creatures'), ...shop('.twj-scroll', '.twj-scroll', '.twj-x'), scope: '.twj', tabs: '.twj-tab', rows: '.twj-card, .twj-sp', keys: 'journal', closeKey: 'Escape', isOpen: () => window.__tw.journal.isOpen, shut: () => window.__tw.journal.close() },
  { id: 'map', open: () => window.__tw.map.open(), box: '.twmap', close: '.twmap [data-a="close"]', keys: 'none', closeKey: 'KeyM', isOpen: () => window.__tw.map.isOpen, shut: () => window.__tw.map.close() },
  { id: 'pause', open: 'Escape', ...shop('.twm-scroll', '.twm-scroll', '.twm [data-act="resume"]'), scope: '.twm-col', keys: 'menu', closeKey: 'Escape', isOpen: () => window.__tw.menu.isOpen, shut: () => window.__tw.menu.close() },
  { id: 'controls', open: 'Escape', then: 'controls', ...shop('.twm-scroll', '.twm-scroll', '.twm [data-act="back"]'), scope: '.twm-col', rows: '.twm-sec', keys: 'controls', closeKey: 'Escape', isOpen: () => document.querySelector('.twm').dataset.view === 'controls', shut: () => window.__tw.menu.close() },
  { id: 'settings', open: 'Escape', then: 'settings', ...shop('.twg-panel', '.twg-panel', '.twm [data-act="back"]'), scope: '.twg-panel, .twm-col', rows: '.twg-row', keys: 'tab', closeKey: 'Escape', isOpen: () => document.querySelector('.twm').dataset.view === 'settings', shut: () => window.__tw.menu.close() },
  { id: 'co-op', open: 'Escape', thenText: 'friends', ...shop('.twl-scroll', '.twl-scroll', '.twl [data-act="back"], .twl [data-act="close"]'), scope: '.twl-col', keys: 'tab', closeKey: 'Escape', isOpen: () => window.__tw.lobby.isOpen, shut: () => window.__tw.lobby.close() },
].filter((p) => !ONLY || ONLY.some((o) => p.id.startsWith(o)));

const fnSrc = (f) => `(${f.toString()})()`;
async function openPanel(P) {
  await ev(() => { const T = window.__tw; for (const k of ['market', 'missions', 'inv', 'journal', 'map', 'lobby']) { const m = T[k]; if (m && m.isOpen) (m.close || m.closeBoard).call(m); } if (T.menu.isOpen) T.menu.close(); T.town.closePanel(); T.yard.close && T.yard.close(); document.activeElement && document.activeElement.blur && document.activeElement.blur(); });
  // a player who left the graphics panel open (it is saved open): it must not cover the panel being opened
  await ev(() => window.__tw.settings.setOpen(true));
  if (P.open === 'Escape') { await page.keyboard.press('Escape'); await ev(() => window.__tw.advance(0.05)); if (P.then) await ev((a) => document.querySelector(`.twm [data-act="${a}"]`).click(), P.then);
    if (P.thenText) await ev((t) => [...document.querySelectorAll('.twm .twm-btn')].find((b) => b.textContent.toLowerCase().includes(t)).click(), P.thenText); }
  else await ev(fnSrc(P.open));
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}
const isOpen = (P) => ev(fnSrc(P.isOpen));

async function checkWheel(P, w, bad) {
  const z0 = await ev(() => { window.__pfLeak = 0; return window.__pfZoom(); });
  await page.mouse.move(w.x, w.y);
  for (let i = 0; i < 3; i++) await page.mouse.wheel(0, 200);
  await page.waitForTimeout(250);
  const r = await ev((sel) => ({ top: document.querySelector(sel).scrollTop, leak: window.__pfLeak, zoom: window.__pfZoom() }), P.scroller);
  if (w.range > 2 && r.top < 1) bad.push(`the wheel does not scroll the list (range ${Math.round(w.range)} px)`);
  if (r.leak) bad.push(`${r.leak} wheel events reached the game`);
  if (r.zoom !== z0) bad.push(`the camera zoomed (${z0} to ${r.zoom})`);
  await ev((sel) => { document.querySelector(sel).scrollTop = 0; }, P.scroller);
}

async function checkKeys(P, bad) {
  // what has the focus, and is it on screen
  const focus = () => ev((box) => { const a = document.activeElement; if (!a || a === document.body) return { in: false }; const r = a.getBoundingClientRect(); const inBox = !!a.closest(box);
    let vis = r.width > 0 && r.top >= -1 && r.bottom <= innerHeight + 1 && r.left >= -1 && r.right <= innerWidth + 1;
    for (let p = a.parentElement; p && vis; p = p.parentElement) { const cs = getComputedStyle(p); if (cs.overflowY !== 'visible' || cs.overflowX !== 'visible') { const b = p.getBoundingClientRect(); if (r.top < b.top - 1 || r.bottom > b.bottom + 1) vis = r.height > b.height; } }
    return { in: inBox, vis, key: a.tagName + (a.dataset.act || a.className || '') + a.textContent.slice(0, 12) }; }, P.scope || P.box);
  const mode = P.keys;
  if (mode === 'arrows' || mode === 'menu' || mode === 'rows' || mode === 'tab') {
    const key = mode === 'tab' ? 'Tab' : 'ArrowDown', seenKeys = new Set(); let lost = 0, hidden = 0;
    for (let i = 0; i < 14; i++) { await page.keyboard.press(key); const f = await focus(); if (!f.in) { lost++; continue; } seenKeys.add(f.key); if (!f.vis) hidden++; }
    const nf = await ev((box) => [...document.querySelectorAll(box)].flatMap((b) => [...b.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex="0"]')]).filter((e) => e.getClientRects().length).length, P.scope || P.box);
    if (seenKeys.size < Math.min(2, nf)) bad.push(`${key} does not move the focus through the panel (${seenKeys.size} stops of ${nf})`);
    if (hidden) bad.push(`${key}: ${hidden} focus stops are off screen`);
  } else if (mode === 'controls' || mode === 'journal') {
    const top0 = await ev((s) => document.querySelector(s).scrollTop, P.scroller), range = await ev((s) => { const e = document.querySelector(s); return e.scrollHeight - e.clientHeight; }, P.scroller);
    for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowDown');
    await page.waitForTimeout(300);
    const top1 = await ev((s) => document.querySelector(s).scrollTop, P.scroller);
    if (range > 2 && top1 <= top0) bad.push('ArrowDown does not scroll the page');
  }
  await ev(() => document.activeElement && document.activeElement.blur && document.activeElement.blur());
  await page.keyboard.press(P.closeKey);
  await ev(() => window.__tw.advance(0.05));
  if (await isOpen(P)) { bad.push(`${P.closeKey} does not close it`); }
  await ev(fnSrc(P.shut));
}

for (const [W, H] of VIEWS) {
  const view = `${W}x${H}`;
  await page.setViewportSize({ width: W, height: H });
  await ev(() => { window.dispatchEvent(new Event('resize')); window.__tw.advance(0.05); });
  const shoot = SHOTS && SHOT_VIEWS.includes(view);
  if (shoot) await ev(async () => { const T = window.__tw; T.noRender = false; for (let i = 0; i < 4; i++) await new Promise((r) => requestAnimationFrame(r)); T.noRender = true; });
  for (const P of PANELS) {
    await openPanel(P);
    const tabs = P.tabs ? await ev((s) => [...document.querySelectorAll(s)].map((b, i) => (b.textContent || '').trim().replace(/\s+/g, ' ').replace(/^\d\s*/, '').replace(/\s*\(?\d+( of \d+)?\)?$/, '') || 'tab' + i), P.tabs) : [null];
    for (let ti = 0; ti < tabs.length; ti++) {
      const nm = P.id + (tabs[ti] ? '/' + tabs[ti] : '');
      if (ti > 0 && !(await isOpen(P))) await openPanel(P);
      if (tabs[ti]) await ev(([s, i]) => document.querySelectorAll(s)[i].click(), [P.tabs, ti]);
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      const res = await ev((spec) => window.__pf(spec), { box: P.box, scroller: P.scroller, close: P.close, scope: P.scope, rows: P.rows });
      const bad = res.bad;
      if (shoot && P.shop) await page.screenshot({ path: `${SHOT_DIR}${view}-${nm.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.png` });
      if (res.wheel) await checkWheel(P, res.wheel, bad);
      report(nm, view, bad);
    }
    // the keyboard, on the panel as it opens (its first tab)
    await openPanel(P);
    const kb = []; await checkKeys(P, kb); report(P.id + ' (keys)', view, kb);
  }
}
const errs = h.errors.filter((e) => !/favicon|net::ERR/.test(e));
console.log(`console errors: ${errs.length}${errs.length ? '\n  ' + errs.slice(0, 5).join('\n  ') : ''}`);
console.log(fails || errs.length ? `${fails} FAIL` : 'ALL PASS');
await h.close();
process.exit(fails || errs.length ? 1 : 0);
