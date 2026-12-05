// The "Saving..." badge (menu.js .twm-toast) must not cover the journal tabs or anything else important at 1280x720.
//   node --import ./tests/zone/on-index.mjs tests/zone/save-badge.mjs [tag]     -> p4shots/badge/<tag>-<case>.png
// Cases: the journal open (every page), and plain play with a plain boat and with the fitted-boat panels (sounder, sail line) in the column.
import { open } from '../dive/harness.mjs';
import { mkdirSync } from 'fs';
const tag = process.argv[2] || 'now', OUT = new URL('../../p4shots/badge/', import.meta.url).pathname; mkdirSync(OUT, { recursive: true });
let fails = 0; const ok = (n, c, i = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (i ? '  ' + (typeof i === 'string' ? i : JSON.stringify(i)) : '')); if (!c) fails++; };
const h = await open('index.html', 'play=1&mute=1', { width: 1280, height: 720 });
await h.ev(() => { __tw.state.g.time = 10 / 24 * 1200; __twTeleport(14, -88, 'helm'); __tw.advance(1.5); __tw.hud.apply(); });
const rects = () => h.ev(() => {
  const toast = document.querySelector('.twm-toast'), tb = toast.getBoundingClientRect();
  const R = (s) => [...document.querySelectorAll(s)].filter((e) => { const c = getComputedStyle(e), b = e.getBoundingClientRect(); return c.display !== 'none' && c.visibility !== 'hidden' && b.width > 2 && b.height > 2 && +c.opacity > 0.05; }).map((e) => { const b = e.getBoundingClientRect(); return { c: s + (e.dataset.page ? '[' + e.dataset.page + ']' : ''), l: b.left, r: b.right, t: b.top, b: b.bottom }; });
  const important = [...R('.twj-tab'), ...R('.twj-bar'), ...R('.twj-x'), ...R('.twj-content'), ...R('.twj-col > *'), ...R('.tw-col > *'), ...R('.twc'), ...R('.twm-pause'), ...R('.twmap-open'), ...R('.twm-toast ~ .tw-release')];
  const t = { l: tb.left, r: tb.right, t: tb.top, b: tb.bottom };
  return { toast: t, shown: toast.classList.contains('on'), text: toast.textContent, over: important.filter((o) => t.l < o.r && t.r > o.l && t.t < o.b && t.b > o.t).map((o) => o.c) };
});
const badge = async (name) => {
  await h.ev(() => { __tw.noRender = false; __tw.state.emit('saved'); });
  await h.page.waitForTimeout(150);
  const r = await rects();
  await h.page.screenshot({ path: `${OUT}${tag}-${name}.png`, timeout: 240000 });
  return r;
};
// 1. journal open
await h.ev(() => { __tw.journal.open(); });
await h.page.waitForTimeout(400);
for (const page of ['creatures', 'places', 'fishing']) {
  const ok2 = await h.ev((p) => { const b = document.querySelector(`.twj-tab[data-page="${p}"]`); if (b) b.click(); return !!b; }, page);
  if (!ok2) continue;
  const r = await badge('journal-' + page);
  ok(`journal ${page}: the Saving badge shows and covers no tab, bar, page or HUD panel`, r.shown && /Saving/.test(r.text) && r.over.length === 0, r.over.join(', ') || JSON.stringify(r.toast));
}
await h.ev(() => { __tw.journal.close(); __tw.advance(0.3); });
// 2. plain play, then with the boat fitted (taller column)
let r = await badge('play-plain'); ok('play: the badge covers no HUD panel or the compass', r.shown && r.over.length === 0, r.over.join(', ') || JSON.stringify(r.toast));
await h.ev(() => { Object.assign(__tw.state.g.yard.up, { sonar: 2, nest: 1, vane: 1, signal: 1 }); __tw.advance(4); __tw.hud.apply(); });
r = await badge('play-fitted'); ok('play, fitted boat: the badge covers no HUD panel or the compass', r.shown && r.over.length === 0, r.over.join(', ') || JSON.stringify(r.toast));
ok('no console errors', h.errors.length === 0, h.errors.slice(0, 3).join(' | '));
await h.browser.close();
console.log(fails ? `save-badge: ${fails} FAILED` : 'save-badge: ALL PASSED'); process.exit(fails ? 1 : 0);
