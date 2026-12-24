// The on-screen display grows with the window, like the shop and menu panels (one unit, hud.js hudZoom / ui-style.js UI_PX).
//   node --import ./tests/zone/on-index.mjs tests/ui/hud-scale.mjs [--views=1280x720,1920x1080,2560x1440,3840x2160] [--shots=<tag>]
// A busy scene at the helm (readouts, purse, sounder, sail line, lookout, compass, tide line, a message, the fishing panel and
// lure chip, tool bar, frame rate, gear, map button, title card, key strip), then at each window size it checks:
//   text     every piece of text in the display is at least max(11 px, 0.95 % of the window height) as drawn (its font size
//            times the zoom it sits in), the same minimum as the panels
//   overlap  no two boxes of the display overlap (each panel of the right-hand column and each fixed piece counts)
//   inside   every box lies inside the window
//   grow     the readout panel's drawn width follows the unit (width 280 * unit)
// --shots=<tag> writes p4shots/hud/<tag>/<w>x<h>.png. Exits 1 on any FAIL.
import { open, ROOT } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';

const args = process.argv.slice(2), arg = (k) => (args.find((a) => a.startsWith(`--${k}=`)) || '').slice(k.length + 3);
const VIEWS = (arg('views') || '1280x720,1920x1080,2560x1440,3840x2160').split(',').map((s) => s.split('x').map(Number));
const SHOTS = arg('shots'), DIR = ROOT + 'p4shots/hud/' + SHOTS + '/';
if (SHOTS) mkdirSync(DIR, { recursive: true });

const h = await open('index.html', 'play=1&mute=1&hour=11', { width: 1280, height: 720 });
const { page } = h; page.setDefaultTimeout(300000);
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + (typeof info === 'string' ? info : JSON.stringify(info)) : '')); if (!cond) fails++; };

await h.ev(async () => {
  const T = window.__tw; T.freeze = true;
  T.state.g.time = 11 / 24 * 1200; __twTeleport(14, -88, 'helm');
  Object.assign(T.state.g.yard.up, { sonar: 2, nest: 1, vane: 1, signal: 1 });
  T.advance(3); T.hud.apply();
  T.player.message = 'Caught a snapper'; T.advance(0.3);
  for (let i = 0; i < 100 && !T.fishing; i++) await new Promise((r) => setTimeout(r, 100));
  // the fishing panel and the lure chip are shown by fishing.js while a line is out: show them as they look then
  const panel = document.querySelector('.fx-panel'), lure = document.querySelector('.fx-lure');
  if (panel) { panel.style.display = 'block'; const st = panel.querySelector('.fx-status'); if (st && !st.textContent) st.textContent = 'Waiting for a bite'; const sub = panel.querySelector('.fx-sub'); if (sub && !sub.textContent) sub.textContent = 'Bamboo rod, worm'; panel.querySelectorAll('.fx-row').forEach((r) => { r.style.display = 'flex'; }); }
  if (lure) { lure.style.display = 'block'; if (!lure.textContent.trim()) lure.innerHTML = '<kbd>F</kbd> Lure: <b>worm</b>'; }
  for (const sel of ['.sailhint']) { const e = document.querySelector(sel); if (e && !e.textContent) e.textContent = 'Running'; }
});

const measure = () => h.ev(() => {
  const W = innerWidth, H = innerHeight;
  const zoomOf = (e) => { let z = 1; for (let p = e; p && p.nodeType === 1; p = p.parentElement) { const v = parseFloat(getComputedStyle(p).zoom); if (v > 0) z *= v; } return z; };
  const shown = (e) => { const s = getComputedStyle(e), r = e.getBoundingClientRect(); return s.display !== 'none' && s.visibility !== 'hidden' && +s.opacity > 0.05 && r.width > 1 && r.height > 1; };
  const alive = (e) => { for (let p = e; p && p !== document.body; p = p.parentElement) { const s = getComputedStyle(p); if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity < 0.05) return false; } return true; };
  const label = (e) => e.tagName.toLowerCase() + (typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\s+/).join('.') : '');
  const boxes = [];
  const col = document.querySelector('.tw-col');
  for (const e of col ? col.querySelectorAll(':scope > .stats, :scope > .inv-hud, :scope > .twl-list, :scope .twy-chip, :scope .twy-sonar') : []) if (shown(e) && alive(e)) boxes.push(e);
  for (const e of document.body.children) {
    if (e === col || e.tagName === 'CANVAS' || e.tagName === 'SCRIPT' || e.tagName === 'STYLE' || e.classList.contains('tw-touch2') || e.classList.contains('tw-mid')) continue;
    const s = getComputedStyle(e); if (s.position !== 'fixed' || !shown(e)) continue;
    const r = e.getBoundingClientRect(); if (r.width >= W - 2 && r.height >= H - 2) continue;   // full-window veils and tag layers
    if (e.classList.contains('twm-toast')) continue;   // the save notice is placed by menu.js under the column for two seconds, and may cover the fishing panel on a short window
    if (+s.opacity < 0.05 || (e.classList.contains('rp-tags') || !e.textContent.trim() && !e.querySelector('svg,canvas,button'))) continue;
    boxes.push(e);
  }
  const rect = (e) => { const r = e.getBoundingClientRect(); return { n: label(e), l: r.left, t: r.top, r: r.right, b: r.bottom }; };
  const R = boxes.map(rect);
  const overlaps = [];
  for (let i = 0; i < R.length; i++) for (let j = i + 1; j < R.length; j++) {
    const a = R[i], b = R[j], w = Math.min(a.r, b.r) - Math.max(a.l, b.l), hh = Math.min(a.b, b.b) - Math.max(a.t, b.t);
    if (w > 1 && hh > 1) overlaps.push(`${a.n} / ${b.n} (${Math.round(w)}x${Math.round(hh)})`);
  }
  const outside = R.filter((r) => r.l < -0.5 || r.t < -0.5 || r.r > W + 0.5 || r.b > H + 0.5).map((r) => `${r.n} ${Math.round(r.l)},${Math.round(r.t)}-${Math.round(r.r)},${Math.round(r.b)}`);
  // text as drawn
  const minPx = Math.max(11, 0.0095 * H), small = []; let texts = 0, least = 1e9;
  for (const b of boxes) {
    const walker = document.createTreeWalker(b, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.textContent.trim()) continue; const el = n.parentElement; if (!alive(el)) continue;
      const rg = document.createRange(); rg.selectNodeContents(n); const rr = rg.getBoundingClientRect(); if (rr.width < 1 || rr.height < 1) continue;
      const eff = parseFloat(getComputedStyle(el).fontSize) * zoomOf(el); texts++; least = Math.min(least, eff);
      if (eff < minPx - 0.05) small.push(`${label(el)} "${n.textContent.trim().slice(0, 24)}" ${eff.toFixed(1)}px`);
    }
  }
  const stats = document.querySelector('.tw-col > .stats'), sr = stats && stats.getBoundingClientRect();
  return { W, H, n: R.length, names: R.map((r) => r.n), overlaps, outside, small: [...new Set(small)], texts, least: +least.toFixed(2), minPx: +minPx.toFixed(2), statsW: sr ? sr.width : 0, z: parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--hud-z')) || 1 };
});

// News arrives one piece at a time (reward-turns.js), so the pieces of news are raised one after another here, each beside a message
// (player.say never waits, so it can be up with any of them). Every size measures every one of them.
const NEWS = [['.inv-note', 'show', 'New bird in your journal: Brown pelican'], ['.twj-toast', 'on', 'Work on offer: Peter has a job for you here'],
  ['.twbd-heard', 'on', 'An unfamiliar call to the north-east, close by.'], ['.tw-tip-toast', 'show', 'A skipper can sail this route'], ['.twc-hint', 'show', 'Click to look around']];
const raise = (k) => h.ev(([NEWS, k]) => {
  const T = window.__tw; T.player.message = 'Caught a snapper'; T.player.messageAt = T.clock.t; T.advance(0.1);
  NEWS.forEach(([sel, on, text], i) => { const e = document.querySelector(sel); if (!e) return; if (i === k) e.textContent = text; e.classList.toggle(on, i === k); });
  T.hud.apply();
}, [NEWS, k]);
const class1 = (sel) => sel.slice(1);

try {
  for (const [w, hh] of VIEWS) {
    await page.setViewportSize({ width: w, height: hh });
    await h.ev(() => { __tw.noRender = true; __tw.advance(0.4); __tw.hud.apply(); });
    const v = `${w}x${hh}`, all = [];
    for (let k = 0; k < NEWS.length; k++) { await raise(k); await page.waitForTimeout(1000); all.push(await measure()); }
    const m = { ...all[0], names: [...new Set(all.flatMap((a) => a.names))], texts: Math.min(...all.map((a) => a.texts)), least: Math.min(...all.map((a) => a.least)),
      small: [...new Set(all.flatMap((a) => a.small))], overlaps: [...new Set(all.flatMap((a) => a.overlaps))], outside: [...new Set(all.flatMap((a) => a.outside))] };
    const missing = NEWS.filter(([sel], k) => !all[k].names.some((n) => n.split('.').includes(class1(sel)))).map(([sel]) => sel);
    ok(`${v}: the display has pieces to check`, m.names.length >= 12 && !missing.length, `${m.names.length}${missing.length ? ` (not raised: ${missing.join(' ')})` : ''}: ${m.names.join(' ')}`);
    ok(`${v}: all text at least ${m.minPx} px as drawn`, m.small.length === 0 && m.texts > 20, m.small.length ? m.small.join(' | ') : `${m.texts} texts, smallest ${m.least} px`);
    ok(`${v}: no boxes overlap`, m.overlaps.length === 0, m.overlaps.join(' | '));
    ok(`${v}: every box is inside the window`, m.outside.length === 0, m.outside.join(' | '));
    const want = 280 * m.z;
    ok(`${v}: the readout panel is 280 x the display unit (${m.z.toFixed(3)}) wide`, Math.abs(m.statsW - want) < 1.5, `${m.statsW.toFixed(1)} vs ${want.toFixed(1)}`);
    if (SHOTS) { await h.ev(() => { __tw.noRender = false; }); await page.waitForTimeout(1500); await h.ev(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); await page.screenshot({ path: DIR + v + '.png', timeout: 300000 }); }
  }
} finally {
  console.log(h.errors.length ? 'CONSOLE:\n' + h.errors.slice(0, 20).join('\n') : 'no console errors');
  await h.close();
}
console.log(fails ? `${fails} FAIL` : 'ALL PASS');
process.exit(fails || h.errors.length ? 1 : 0);
