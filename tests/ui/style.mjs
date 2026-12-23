// Bag and journal share the display's style, fit a phone, and show keyboard focus.
//   node --import ./tests/zone/on-index.mjs tests/ui/style.mjs
import { open } from '../dive/harness.mjs';
import { UI } from '../../ui-style.js';
import { HUD_STYLE } from '../../hud.js';
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + (typeof info === 'string' ? info : JSON.stringify(info)) : '')); if (!cond) fails++; };
const T = { timeout: 280000 };

ok('ui-style.js reads the display values', UI.panel === HUD_STYLE.panel && UI.radius === HUD_STYLE.radius && UI.gap === HUD_STYLE.gap && UI.fontSize === HUD_STYLE.fontSize && UI.ink === HUD_STYLE.ink && UI.accent === HUD_STYLE.accent);

const prep = (h) => h.ev(() => { const S = __tw.state; S.g.money = 340;
  for (const [id, name, len, kg, m] of [['snapper', 'Red snapper', 0.46, 1.8, 'rod'], ['tuna', 'Yellowfin tuna', 0.92, 12.4, 'spear']]) S.addCatch({ speciesId: id, name, length: len, weight: kg, method: m });
  __twTeleport(14, -88, 'helm'); __tw.advance(1); });
// the colour of the panel without its alpha, the radius, the type size, the padding of a panel as drawn
const look = (sel) => document.querySelector(sel) && (() => { const s = getComputedStyle(document.querySelector(sel)); return { bg: s.backgroundColor, radius: s.borderTopLeftRadius, font: s.fontSize }; })();
const rgb = (c) => (c.match(/[\d.]+/g) || []).slice(0, 3).join(',');
const hudRGB = rgb(HUD_STYLE.panel);

const ONLY = process.argv[2];
for (const [w, hgt] of [[1280, 720], [390, 800]].filter(([w]) => !ONLY || String(w) === ONLY)) {
  const h = await open('index.html', 'play=1&mute=1', { width: w, height: hgt });
  try {
    await prep(h);
    // ---- the bag
    await h.page.keyboard.press('Tab'); await h.page.waitForTimeout(250);
    const bag = await h.ev(() => { const p = document.querySelector('.inv-panel'), s = getComputedStyle(p), r = p.getBoundingClientRect();
      const head = p.querySelector('.inv-head'), tabs = [...p.querySelectorAll('.inv-tab')], hr = head.getBoundingClientRect();
      return { bg: s.backgroundColor, radius: s.borderTopLeftRadius, font: s.fontSize, l: r.left, r: r.right, t: r.top, b: r.bottom, vw: innerWidth, vh: innerHeight,
        docW: document.documentElement.scrollWidth, panelScrollW: p.scrollWidth, panelW: p.clientWidth, listScrollW: p.querySelector('.inv-list').scrollWidth, listW: p.querySelector('.inv-list').clientWidth,
        tabsInside: tabs.every((b) => { const q = b.getBoundingClientRect(); return q.left >= hr.left - 0.5 && q.right <= hr.right + 0.5 && q.width > 20; }), headScroll: head.scrollWidth <= head.clientWidth + 1,
        rows: p.querySelectorAll('.inv-row').length,
        rowFit: [...p.querySelectorAll('.inv-row')].every((e) => e.scrollWidth <= e.clientWidth + 1) };
    });
    ok(`[${w}] bag panel colour is the display's panel colour`, rgb(bag.bg) === hudRGB, bag.bg);
    ok(`[${w}] bag panel radius is the display's radius`, bag.radius === HUD_STYLE.radius + 'px', bag.radius);
    ok(`[${w}] bag panel type is the display's body size or 13`, [HUD_STYLE.fontSize + 'px', '13px'].includes(bag.font), bag.font);
    ok(`[${w}] bag panel is inside the window, page does not scroll sideways`, bag.l >= 0 && bag.r <= bag.vw && bag.t >= 0 && bag.b <= bag.vh && bag.docW <= bag.vw, bag);
    ok(`[${w}] bag tabs are all inside the tab row, nothing clipped`, bag.tabsInside && bag.headScroll, bag);
    ok(`[${w}] bag has rows and none overflows`, bag.rows >= 2 && bag.rowFit && bag.listScrollW <= bag.listW + 1, bag);
    // focus visible: arrow to a row and tab to a button
    await h.page.keyboard.press('ArrowDown'); await h.page.waitForTimeout(100);
    const f1 = await h.ev(() => { const e = document.activeElement, s = getComputedStyle(e); return { cls: e.className, style: s.outlineStyle, width: parseFloat(s.outlineWidth), colour: s.outlineColor }; });
    ok(`[${w}] a focused bag row shows a focus ring`, f1.style !== 'none' && f1.width >= 2, f1);
    await h.ev(() => document.querySelector('.inv-tab:nth-child(2)').focus());
    const f2 = await h.ev(() => { const s = getComputedStyle(document.activeElement); return { style: s.outlineStyle, width: parseFloat(s.outlineWidth) }; });
    ok(`[${w}] a focused tab shows a focus ring`, f2.style !== 'none' && f2.width >= 2, f2);
    for (const t of ['hold', 'tackle', 'log']) {
      await h.ev((t) => __tw.inv.open(t), t); await h.page.waitForTimeout(100);
      const o = await h.ev(() => { const p = document.querySelector('.inv-panel'); return { d: document.documentElement.scrollWidth, vw: innerWidth, l: p.scrollWidth <= p.clientWidth + 1 && p.querySelector('.inv-list').scrollWidth <= p.querySelector('.inv-list').clientWidth + 1 }; });
      ok(`[${w}] bag ${t} tab has no sideways overflow`, o.d <= o.vw && o.l, o);
    }
    await h.page.keyboard.press('Tab'); await h.page.waitForTimeout(150);
    // ---- the journal
    const pages = await h.ev(() => { __tw.journal.close(); __tw.journal.open('creatures'); return [...document.querySelectorAll('.twj-tab')].map((b) => b.dataset.page); });
    ok(`[${w}] the journal has its pages`, pages.length >= 8, pages.join(','));
    const jl = await h.ev(() => { const g = (s) => { const e = document.querySelector(s); if (!e) return null; const c = getComputedStyle(e); return { bg: c.backgroundColor, radius: c.borderTopLeftRadius, font: c.fontSize }; }; return { bar: g('.twj-bar'), page: g('.twj-page'), root: g('.twj') }; });
    ok(`[${w}] journal bar and page use the panel colour and radius`, [jl.bar, jl.page].every((x) => rgb(x.bg) === hudRGB && x.radius === HUD_STYLE.radius + 'px'), jl);
    // journal.js sets one size by the window (shop and menu panels' rule): 0.98vw or 1.74vh, never under 14.5 px so the species cards stay readable, never over 30
    const jsize = await h.ev(() => Math.min(30, Math.max(14.5, Math.min(0.0098 * innerWidth, 0.0174 * innerHeight))));
    ok(`[${w}] journal body type is the panels' size for this window`, Math.abs(parseFloat(jl.root.font) - jsize) < 0.05, { ...jl.root, want: jsize });
    for (const p of pages) {
      await h.ev((p) => { __tw.journal.close(); __tw.journal.open(p); }, p); await h.page.waitForTimeout(120);
      const o = await h.ev(() => { const sc = document.querySelector('.twj-scroll'), tabs = document.querySelector('.twj-tabs'), tr = tabs.getBoundingClientRect(), sr = sc.getBoundingClientRect();
        return { doc: document.documentElement.scrollWidth, vw: innerWidth, scrollX: sc.scrollWidth - sc.clientWidth,
          // narrow and low windows: one row of tabs that slides sideways inside its own box, the open page's tab always in it; else all in view
          slides: getComputedStyle(tabs).flexDirection === 'row' && getComputedStyle(tabs).overflowX === 'auto',
          tabsIn: [...tabs.children].every((b) => { const q = b.getBoundingClientRect(), row = getComputedStyle(tabs).flexDirection === 'row' && !b.classList.contains('on'); return (row || q.left >= sr.left - 0.5 && q.right <= sr.right + 0.5) && q.width > 20 && q.height > 10; }), tabsSX: tabs.scrollWidth - tabs.clientWidth,
          wide: [...document.querySelectorAll('.twj-page *')].filter((e) => e.getBoundingClientRect().right > innerWidth + 1 && getComputedStyle(e).position !== 'fixed' && e.closest('.twj-page') && !e.closest('[hidden]') && e.getBoundingClientRect().width > 0).length };
      });
      ok(`[${w}] journal page ${p}: no sideways scroll, tabs in view`, o.doc <= o.vw && o.scrollX <= 1 && o.tabsIn && (o.slides || o.tabsSX <= 1) && o.wide === 0, o);
    }
    await h.ev(() => { __tw.journal.close(); __tw.journal.open('creatures'); }); await h.page.waitForTimeout(100);
    const jf = await h.ev(() => { document.querySelector('.twj-tab').focus(); const out = [];
      for (const s of ['.twj-tab', '.twj-x', '.twj-tools input', '.twj-tools select']) { const e = document.querySelector(s); if (!e) { out.push([s, 'missing']); continue; } e.focus(); const c = getComputedStyle(e); out.push([s, c.outlineStyle, parseFloat(c.outlineWidth)]); }
      return out; });
    ok(`[${w}] journal tabs, close button, search and filters show a focus ring`, jf.every(([, st, wd]) => st !== 'none' && st !== 'missing' && wd >= 2), jf);
  } finally { console.log(h.errors.length ? 'CONSOLE ' + h.errors.slice(0, 5).join(' | ') : 'no console errors'); await h.browser.close(); }
}
console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
