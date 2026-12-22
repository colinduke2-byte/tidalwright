// The display: one right-hand column (same width, radius, type), the sounder only when it matters, H hides everything.
// Sizes, colours and type are checked against the exported HUD_STYLE (ui-style.js passes the same values to the menus).
//   node --import ./tests/zone/on-index.mjs tests/zone/hud.mjs
import { open, ROOT } from '../dive/harness.mjs';
import { createRequire } from 'module';
import { readFileSync, existsSync } from 'fs';
import { join, extname } from 'path';
import { HUD_STYLE as S } from '../../hud.js';
const rgb = (c) => { const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(c); return m ? `rgb(${parseInt(m[1], 16)}, ${parseInt(m[2], 16)}, ${parseInt(m[3], 16)})` : String(c).replace(/\s+/g, ' ').replace(/\(\s*/, '(').replace(/\s*,\s*/g, ', '); };
const px = (n) => n + 'px';
const h = await open('index.html', 'play=1&mute=1');
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + (typeof info === 'string' ? info : JSON.stringify(info)) : '')); if (!cond) fails++; };
const panels = () => h.ev(() => [...document.querySelectorAll('.tw-col > .stats, .tw-col > .inv-hud, .tw-col .twy-chip, .tw-col .twy-sonar')].filter((e) => { const s = getComputedStyle(e); return s.display !== 'none' && e.getBoundingClientRect().height > 2 && getComputedStyle(e.parentElement).display !== 'none'; })
  .map((e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return { c: e.className.split(' ').pop(), l: Math.round(r.left), r: Math.round(r.right), t: Math.round(r.top), b: Math.round(r.bottom), radius: s.borderRadius, font: s.fontSize, pad: s.padding, bg: s.backgroundColor, vis: s.visibility }; }));
const styled = (P, width) => P.every((p) => p.r - p.l === width && p.radius === px(S.radius) && p.font === px(S.fontSize) && p.bg === rgb(S.panel));
const uniform = (P) => new Set(P.map((p) => p.l + ':' + p.r + ':' + p.radius + ':' + p.font + ':' + p.pad + ':' + p.bg)).size === 1;
const gaps = (P) => P.slice(1).map((p, i) => p.t - P[i].b);
try {
  await h.ev(() => { __tw.state.g.time = 10 / 24 * 1200; __twTeleport(14, -88, 'helm'); __tw.advance(2); __tw.hud.apply(); });
  let P = await panels();
  ok('at the helm of a plain boat the column holds the readouts and the purse, nothing else', P.length === 2 && P[0].c === 'stats' && P[1].c === 'inv-hud', P.map((p) => p.c).join(' '));
  await h.ev(() => { Object.assign(__tw.state.g.yard.up, { sonar: 2, nest: 1, vane: 1, signal: 1 }); __tw.advance(4); __tw.hud.apply(); });
  P = await panels();
  ok('a fitted boat adds the sounder to the same column, and no sail line while all sails are worked together', P.length >= 3 && P.some((p) => p.c === 'twy-sonar') && !P.some((p) => p.c === 'twy-chip' ), P.map((p) => p.c).join(' '));
  ok('every panel has the same left and right edge, corner radius, type size, padding and colour', uniform(P), P.map((p) => `${p.c} ${p.l}-${p.r} ${p.radius} ${p.font}`).join(' | '));
  ok('the panels are 8 px apart, in order, none overlapping', gaps(P).every((g) => g === S.gap), gaps(P).join(' '));
  ok('the column stays inside the window, 16 px from the edge', P.every((p) => p.r === 1280 - S.edge && p.l >= 0 && p.t >= S.edge), `${P[0].l}-${P[0].r}`);
  // the exported style constants: what the page draws is what HUD_STYLE says (other modules read it through ui-style.js)
  ok('the column panels are HUD_STYLE: width, corner radius, type size and panel colour', styled(P, S.width), P.map((p) => `${p.c} ${p.r - p.l} ${p.radius} ${p.font} ${p.bg}`).join(' | '));
  const st = await h.ev(() => { const r = getComputedStyle(document.documentElement), s = getComputedStyle(document.querySelector('.tw-col > .stats')), c = getComputedStyle(document.querySelector('.tw-col'));
    return { vars: ['--tw-panel', '--tw-radius', '--tw-gap', '--tw-pad', '--tw-font-size', '--tw-ink', '--tw-quiet', '--tw-accent'].map((v) => r.getPropertyValue(v).trim()), pad: s.padding, lh: parseFloat(s.lineHeight), blur: s.backdropFilter, ink: c.color, family: c.fontFamily }; });
  const want = [S.panel, px(S.radius), px(S.gap), `${S.padY}px ${S.padX}px`, px(S.fontSize), S.ink, S.quiet, S.accent];
  ok('the CSS variables on :root are HUD_STYLE', st.vars.every((v, i) => v === want[i]), st.vars.map((v, i) => v === want[i] ? null : `${v} (want ${want[i]})`).filter(Boolean).join(', ') || 'all eight match');
  ok('panel padding, line height, blur, ink and type face are HUD_STYLE', st.pad === `${S.padY}px ${S.padX}px` && Math.abs(st.lh - S.fontSize * S.lineHeight) < 0.01 && st.blur === `blur(${S.blur}px)` && st.ink === rgb(S.ink) && st.family.replace(/["\s]/g, '') === S.fontFamily.replace(/["\s]/g, ''), st);
  const others = await h.ev(() => { const col = document.querySelector('.tw-col').getBoundingClientRect(); return [...document.body.children].filter((e) => { if (e.classList.contains('tw-col') || e.tagName === 'CANVAS') return false; const s = getComputedStyle(e); if (s.position !== 'fixed' || s.display === 'none' || s.visibility === 'hidden' || +s.opacity < 0.05) return false; const r = e.getBoundingClientRect(); if (r.width < 3 || r.height < 3 || (r.width >= innerWidth && r.height >= innerHeight)) return false; return r.left < col.right && r.right > col.left && r.top < col.bottom && r.bottom > col.top; }).map((e) => e.className || e.id); });
  ok('nothing else on screen lies over the column', others.length === 0, others.join(' '));
  // the sounder only when it matters
  const son = () => h.ev(() => { __tw.hud.apply(); const s = document.querySelector('.tw-col .twy-sonar'); return { shown: !!s && getComputedStyle(s).display !== 'none' && getComputedStyle(s.parentElement).display !== 'none', fish: s ? s.querySelector('.twy-fish').textContent : null, mode: __tw.player.mode }; });
  const s1 = await son();
  ok('the sounder shows at the helm', s1.shown && s1.mode === 'helm', s1);
  await h.page.keyboard.press('KeyE'); await h.adv(1.0);
  const s2 = await son();
  if (s2.mode === 'helm') ok('left the helm for the deck (E)', false, s2);
  else {
    ok('away from the helm with no fish under the boat the sounder goes', /^No fish/.test(s2.fish) ? !s2.shown : true, s2);
    const s3 = await h.ev(() => { const s = document.querySelector('.tw-col .twy-sonar'), was = s.dataset.fish; s.dataset.fish = '1'; __tw.hud.apply(); const shown = getComputedStyle(s).display !== 'none'; s.dataset.fish = was; __tw.hud.apply(); return shown; });
    ok('and comes back while the fish finder has fish to report', s3 === true);
  }

  // H hides and shows the whole display
  await h.ev(() => { __twTeleport(14, -88, 'helm'); __tw.advance(1); });
  const visible = () => h.ev(() => [...document.body.children].filter((e) => { if (e.tagName === 'CANVAS' || e.tagName === 'SCRIPT' || e.tagName === 'STYLE' || e.id === 'err' || e.classList.contains('tw-hudnote')) return false; const s = getComputedStyle(e); const r = e.getBoundingClientRect(); return s.display !== 'none' && s.visibility !== 'hidden' && +s.opacity > 0.05 && r.width > 2 && r.height > 2; }).map((e) => e.className || e.id || e.tagName));
  const v0 = await visible();
  await h.page.keyboard.press('KeyH'); await h.page.waitForTimeout(350);
  const v1 = await visible(), n1 = await h.ev(() => ({ hidden: __tw.hud.hidden, applied: __tw.hud.applied, note: document.querySelector('.tw-hudnote').textContent, deep: [...document.querySelectorAll('.tw-col *, .hint *, .inv-bar *')].filter((e) => getComputedStyle(e).visibility !== 'hidden').length }));
  ok('H hides the whole display', v0.length >= 6 && v1.length === 0 && n1.hidden && n1.applied && n1.deep === 0, `${v0.length} panels before, ${v1.length} after: ${v1.join(' ')}`);
  ok('a short notice says how to bring it back', /Press H to show it again/.test(n1.note), n1.note);
  const ns = await h.ev(() => { const s = getComputedStyle(document.querySelector('.tw-hudnote')); return { bg: s.backgroundColor, radius: s.borderRadius, ink: s.color }; });
  ok('the notice is in HUD_STYLE (panel colour, radius, ink)', ns.bg === rgb(S.panel) && ns.radius === px(S.radius) && ns.ink === rgb(S.ink), ns);
  await h.page.screenshot({ path: new URL('../../p4shots/hud/hidden.png', import.meta.url).pathname, timeout: 240000 });
  // a menu brings the display back while it is open
  await h.page.keyboard.press('KeyJ'); await h.page.waitForTimeout(350);
  const j = await h.ev(() => ({ open: __tw.journal.isOpen, applied: __tw.hud.applied, vis: getComputedStyle(__tw.journal.root).visibility }));
  ok('opening the journal while hidden shows it (the display is back while a menu is open)', j.open && !j.applied && j.vis === 'visible', j);
  await h.page.keyboard.press('KeyH'); await h.page.waitForTimeout(350);
  ok('H does nothing while a menu is open', (await h.ev(() => __tw.hud.hidden)) === true);
  await h.page.keyboard.press('Escape'); await h.page.waitForTimeout(350);
  const j2 = await h.ev(() => ({ open: __tw.journal.isOpen, applied: __tw.hud.applied }));
  ok('closing it hides the display again', !j2.open && j2.applied, j2);
  await h.page.keyboard.press('KeyH'); await h.page.waitForTimeout(350);
  const v2 = await visible();
  ok('H again shows everything that was there', v2.length >= v0.length - 1 && !(await h.ev(() => __tw.hud.applied)), `${v2.length} of ${v0.length}`);
  // small windows
  for (const w of [1280, 1180, 1100, 1000, 900, 760, 660]) {
    await h.page.setViewportSize({ width: w, height: 700 }); await h.ev(() => { __tw.advance(0.3); __tw.hud.apply(); });
    const o = await h.ev(() => { const a = document.querySelector('.tw-col').getBoundingClientRect(), c = document.querySelector('.twc'); if (!c) return null; const b = c.getBoundingClientRect(); return { col: Math.round(a.left), compassRight: Math.round(b.right), clash: b.right > a.left - 4 && b.bottom > a.top && getComputedStyle(c).display !== 'none' }; });
    ok(`${w} px wide: the column keeps clear of the compass`, o && !o.clash, o);
  }
  for (const [w, hh] of [[900, 620], [390, 780]]) {
    await h.page.setViewportSize({ width: w, height: hh }); await h.ev(() => { __tw.advance(0.3); __tw.hud.apply(); });
    const Q = await panels();
    ok(`${w} px wide: the column is one width, inside the window`, uniform(Q) && Q.every((p) => p.l >= S.edge && p.r === w - S.edge) && gaps(Q).every((g) => g === S.gap), Q.map((p) => `${p.c} ${p.l}-${p.r}`).join(' | '));
    const cw = w <= 760 ? S.widthPhone : S.widthSmall;
    ok(`${w} px wide: the column is HUD_STYLE's ${w <= 760 ? 'phone' : 'small'} width (${cw} px), radius, type and colour`, styled(Q, cw), Q.map((p) => `${p.c} ${p.r - p.l} ${p.radius} ${p.font}`).join(' | '));
  }
  // ---- step 2: narrow windows, one stack of notices on the left
  const showAll = () => h.ev(() => { const q = (s) => document.querySelector(s); const set = (s, cls, txt) => { const e = q(s); if (!e) return; if (cls) e.classList.add(cls); if (txt && !e.textContent.trim()) e.textContent = txt; };
    q('.sailhint').textContent = 'Close reach · Sheet in a little'; const t = q('.tw-tide'); if (t) t.classList.remove('off');
    set('.twc-hint', 'show', 'Click to look around. Esc frees the mouse.'); set('.msg', 'show', 'A ray bursts out of the sand in a cloud and glides away.'); set('.inv-note', 'show', 'Your bag is full.'); set('.twm-toast', 'on', 'Saved'); set('.twj-toast', 'on', 'New in your journal: Foureye butterflyfish.'); __tw.hud.apply(); });
  const boxes = () => h.ev(() => { const R = (e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return { c: (e.className || e.id).toString().split(' ')[0], l: Math.round(r.left), r: Math.round(r.right), t: Math.round(r.top), b: Math.round(r.bottom), radius: s.borderRadius, font: s.fontSize, bg: s.backgroundColor, pos: s.position, parent: e.parentElement.className, shown: s.display !== 'none' && r.width > 2 }; };
    const N = ['.sailhint', '.tw-tide', '.twc-hint', '.msg', '.inv-note', '.twm-toast', '.twj-toast'].map((s) => document.querySelector(s)).filter(Boolean).map(R);
    const fixed = [...document.querySelectorAll('.tw-col > .stats, .tw-col > .inv-hud, .tw-col .twy-chip, .tw-col .twy-sonar, .twc, .twmap-open')].filter((e) => getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().width > 2).map(R);
    return { N, fixed }; });
  const hit = (a, b) => a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;
  for (const w of [390, 560, 760]) {
    await h.page.setViewportSize({ width: w, height: 780 }); await h.page.waitForTimeout(150); await h.ev(() => { __tw.advance(0.3); __tw.hud.stack(); }); await showAll();
    const B = await boxes(), N = B.N.filter((n) => n.shown);
    const clashes = []; for (const n of N) { for (const f of B.fixed) if (hit(n, f)) clashes.push(n.c + ' over ' + f.c); for (const m of N) if (m !== n && hit(n, m)) clashes.push(n.c + ' over ' + m.c); }
    ok(`${w} px wide: all seven notices are in the one stack`, N.length === 7 && N.every((n) => n.parent === 'tw-mid' && n.pos === 'static'), N.map((n) => n.c + ':' + n.parent).join(' '));
    ok(`${w} px wide: no notice lies over the compass, the map button, the column or another notice`, clashes.length === 0, clashes.join(', ') || N.map((n) => `${n.c} ${n.l}-${n.r} ${n.t}-${n.b}`).join(' | '));
    ok(`${w} px wide: the notices share one style and stay inside the window`, new Set(N.map((n) => n.radius + n.font + n.bg + n.l)).size === 1 && N.every((n) => n.l >= S.edge && n.r <= w - S.edge), N.map((n) => `${n.radius} ${n.font}`).join(' | '));
    ok(`${w} px wide: that style is HUD_STYLE (radius, type size, panel colour, edge)`, N.every((n) => n.radius === px(S.radius) && n.font === px(S.fontSize) && n.bg === rgb(S.panel) && n.l === S.edge), N.map((n) => `${n.c} ${n.radius} ${n.font} ${n.bg} ${n.l}`).join(' | '));
    if (w === 390) await h.page.screenshot({ path: new URL('../../p4shots/hud/phone-notices-after.png', import.meta.url).pathname, timeout: 240000 });
  }
  await h.page.setViewportSize({ width: 1280, height: 720 }); await h.page.waitForTimeout(150); await h.ev(() => { __tw.advance(0.3); __tw.hud.stack(); __tw.hud.apply(); });
  const wide = (await boxes()).N;
  ok('on a wide window the notices are back where their modules put them', wide.every((n) => n.parent !== 'tw-mid' && n.pos === 'fixed'), wide.map((n) => n.c + ':' + n.pos).join(' '));
  // ---- step 2: the bottom-right group
  await h.ev(() => { __twTeleport(14, -88, 'helm'); __tw.advance(1); const p = document.querySelector('.fx-panel'), l = document.querySelector('.fx-lure'); p.style.display = 'block'; p.querySelector('.fx-status').textContent = 'Fish on: keep the line tight'; l.style.display = 'block'; if (!l.textContent) l.textContent = 'Lure: feather jig'; __tw.hud.apply(); });
  const br = await h.ev(() => { const R = (s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(), c = getComputedStyle(e); return { c: s, l: Math.round(r.left), r: Math.round(r.right), t: Math.round(r.top), b: Math.round(r.bottom), radius: c.borderRadius, bg: c.backgroundColor, shown: c.display !== 'none' }; };
    return { col: R('.tw-col > .stats'), bar: R('.inv-bar'), gear: R('.twg-gear'), fps: R('.twg-fps'), lure: R('.fx-lure'), panel: R('.fx-panel'), hint: R('.hint'), last: (() => { const a = [...document.querySelectorAll('.tw-col > .stats, .tw-col > .inv-hud, .tw-col .twy-chip, .tw-col .twy-sonar')].filter((e) => getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().height > 2).pop().getBoundingClientRect(); return Math.round(a.bottom); })() }; });
  const G = [br.bar, br.gear, br.lure, br.panel];
  ok('tool bar, lure chip and fishing panel have the column\'s left and right edges', [br.bar, br.lure, br.panel].every((p) => p.l === br.col.l && p.r === br.col.r), [br.bar, br.lure, br.panel].map((p) => `${p.c} ${p.l}-${p.r}`).join(' | ') + ` | column ${br.col.l}-${br.col.r}`);
  ok('the group has the column\'s corner radius and panel colour', [...G, br.fps].every((p) => p.radius === br.col.radius && p.bg === br.col.bg), [...G, br.fps].map((p) => `${p.c} ${p.radius} ${p.bg}`).join(' | '));
  ok('tool bar, lure chip and fishing panel are HUD_STYLE: column width, radius and panel colour', [br.bar, br.lure, br.panel].every((p) => p.r - p.l === S.width && p.radius === px(S.radius) && p.bg === rgb(S.panel)) && [br.gear, br.fps].every((p) => p.radius === px(S.radius) && p.bg === rgb(S.panel)), [...G, br.fps].map((p) => `${p.c} ${p.r - p.l} ${p.radius} ${p.bg}`).join(' | '));
  ok('it stacks 8 px apart: tool bar, gear row, lure chip, fishing panel', br.bar.t - br.gear.b === S.gap && br.gear.t - br.lure.b === S.gap && br.lure.t - br.panel.b === S.gap, `${br.bar.t - br.gear.b} ${br.gear.t - br.lure.b} ${br.lure.t - br.panel.b}`);
  ok('the frame rate sits beside the gear on the same row, not over it', br.fps.r <= br.gear.l - S.gap && br.fps.t === br.gear.t && br.fps.b === br.gear.b, `fps ${br.fps.l}-${br.fps.r} ${br.fps.t}-${br.fps.b}, gear ${br.gear.l}-${br.gear.r} ${br.gear.t}-${br.gear.b}`);
  ok('the key hints stop short of the tool bar and the fishing panel stays below the column', br.hint.r <= br.bar.l - S.gap && br.panel.t >= br.last + S.gap, `hint ends ${br.hint.r}, bar starts ${br.bar.l}; column ends ${br.last}, panel starts ${br.panel.t}`);
  await h.ev(() => { const p = document.querySelector('.fx-panel'), l = document.querySelector('.fx-lure'); p.style.display = ''; l.style.display = ''; });
  ok('no console errors', h.errors.length === 0, h.errors.slice(0, 3).join(' | '));
} catch (e) { console.log('FAIL exception: ' + (e && e.stack || e)); fails++; }
await h.browser.close();
// ---- step 2: a touch device (phone): the eye and star buttons
try {
  const { chromium } = createRequire(import.meta.url)('playwright');
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
  const page = await ctx.newPage(); const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.css': 'text/css' };
  await page.route('http://tw.test/**', (route) => { const f = join(ROOT, decodeURIComponent(new URL(route.request().url()).pathname)); if (!existsSync(f)) return route.fulfill({ status: 404, body: 'not found' }); route.fulfill({ status: 200, contentType: TYPES[extname(f)] ?? 'application/octet-stream', body: readFileSync(f) }); });
  await page.goto('http://tw.test/index.html?play=1&mute=1');
  await page.waitForFunction(() => window.__tw && window.__tw.player && window.__tw.hud, null, { timeout: 180000 });
  await page.evaluate(() => { __tw.freeze = true; __tw.state.g.time = 10 / 24 * 1200; __twTeleport(14, -88, 'helm'); __tw.advance(2); __tw.hud.apply(); });
  const T = () => page.evaluate(() => { const R = (s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(), c = getComputedStyle(e); return { c: s, l: Math.round(r.left), r: Math.round(r.right), t: Math.round(r.top), b: Math.round(r.bottom), shown: c.display !== 'none' && c.visibility !== 'hidden' && r.width > 2 && !e.hidden }; };
    return { coarse: matchMedia('(pointer: coarse)').matches, eye: R('.tw-eye'), star: R('.tw-star'), gear: R('.twg-gear'), touch: R('.touch'), pause: R('.twm-pause'), stats: R('.tw-col > .stats'), compass: R('.twc'), map: R('.twmap-open'), hidden: __tw.hud.hidden, applied: __tw.hud.applied }; });
  const hit = (a, b) => a && b && a.shown && b.shown && a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;
  let t = await T();
  const tb = await page.evaluate(() => { const s = getComputedStyle(document.querySelector('.tw-eye')); return { bg: s.backgroundColor, radius: s.borderRadius, ink: s.color }; });
  ok('touch device: the eye button is HUD_STYLE (panel colour, radius, ink)', tb.bg === rgb(S.panel) && tb.radius === px(S.radius) && tb.ink === rgb(S.ink), tb);
  ok('touch device: the eye button shows beside the gear, 44 px, clear of the gear and the steering buttons', t.coarse && t.eye.shown && t.eye.r - t.eye.l === 44 && t.eye.b - t.eye.t === 44 && !hit(t.eye, t.gear) && !hit(t.eye, t.touch), t);
  ok('touch device: the column sits under the pause button and the compass', !hit(t.stats, t.pause) && !hit(t.stats, t.compass) && !hit(t.map, t.compass), `stats ${t.stats.l}-${t.stats.r} ${t.stats.t}-${t.stats.b}`);
  ok('touch device: no star button by day', !t.star.shown);
  const corner = await page.evaluate(() => { document.querySelector('.twg-fps').classList.add('on'); const p = document.querySelector('.fx-panel'), l = document.querySelector('.fx-lure'); if (p) p.style.display = 'block'; if (l) { l.style.display = 'block'; l.textContent = l.textContent || 'Lure: feather jig'; }
    const out = ['.touch', '.tw-eye', '.twg-gear', '.twg-fps', '.inv-bar', '.fx-lure', '.fx-panel', '.tw-col'].filter((s) => document.querySelector(s)).map((s) => { const e = document.querySelector(s), r = e.getBoundingClientRect(); return { c: s, l: Math.round(r.left), r: Math.round(r.right), t: Math.round(r.top), b: Math.round(r.bottom), shown: getComputedStyle(e).display !== 'none' && r.width > 2 }; }); if (p) p.style.display = ''; if (l) l.style.display = ''; return out; });
  const cl = []; for (const a of corner) for (const b of corner) if (a.c < b.c && hit(a, b)) cl.push(a.c + ' over ' + b.c);
  ok('touch device: steering buttons, small buttons, tool bar, lure chip and fishing panel do not overlap', cl.length === 0 && corner.every((c) => c.shown && c.l >= 0 && c.r <= 390), cl.join(', ') || corner.map((c) => `${c.c} ${c.l}-${c.r} ${c.t}-${c.b}`).join(' | '));
  await page.screenshot({ path: new URL('../../p4shots/hud/touch-phone-day-after.png', import.meta.url).pathname, timeout: 240000 });
  await page.tap('.tw-eye', { timeout: 300000 }); await page.waitForTimeout(150); t = await T();
  const left = await page.evaluate(() => [...document.body.children].filter((e) => { if (e.tagName === 'CANVAS' || e.tagName === 'SCRIPT' || e.tagName === 'STYLE' || e.id === 'err' || e.classList.contains('tw-hudnote') || e.classList.contains('tw-touch2')) return false; const s = getComputedStyle(e), r = e.getBoundingClientRect(); return s.display !== 'none' && s.visibility !== 'hidden' && +s.opacity > 0.05 && r.width > 2 && r.height > 2; }).map((e) => e.className || e.id));
  const note = await page.evaluate(() => document.querySelector('.tw-hudnote').textContent);
  ok('touch device: the eye button hides the display and stays to bring it back', t.hidden && t.applied && t.eye.shown && left.length === 0 && /eye button/.test(note), left.join(' ') + ' | ' + note);
  await page.tap('.tw-eye', { timeout: 300000 }); await page.waitForTimeout(150); t = await T();
  ok('touch device: the eye button again shows the display', !t.hidden && !t.applied && t.stats.shown);
  // night, with a chart: the star button
  await page.evaluate(async () => { const S = __tw.state; S.g.time = 1 / 24 * 1200; __tw.sky.setWeather({ cloud: 0, fog: 0 }); __tw.advance(0.5); __tw.stars.update(0, __tw.clock.t, { hour: S.hour(), day: S.g.day, night: __tw.sky.night, cloud: 0, fog: 0 }); const m = await import('./starnav.js'); window.__nav = m.getStarNav(); __nav.unlock('north', true); __tw.hud.apply(); });
  t = await T();
  ok('touch device: at night with a chart the star button shows, clear of the others', t.star.shown && !hit(t.star, t.eye) && !hit(t.star, t.gear) && !hit(t.star, t.touch), t.star);
  await page.tap('.tw-star', { timeout: 300000 }); await page.waitForTimeout(150);
  const on = await page.evaluate(() => { __tw.hud.apply(); return { on: __nav.on, lines: __tw.stars.constellations, pressed: document.querySelector('.tw-star').getAttribute('aria-pressed') }; });
  ok('touch device: the star button turns the constellations on', on.on && on.lines && on.pressed === 'true', on);
  await page.screenshot({ path: new URL('../../p4shots/hud/touch-phone-night-after.png', import.meta.url).pathname, timeout: 240000 });
  ok('touch device: no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
} catch (e) { console.log('FAIL exception (touch): ' + (e && e.stack || e)); fails++; }
console.log(fails ? `hud: ${fails} FAILED` : 'hud: ALL PASSED');
process.exit(fails ? 1 : 0);
