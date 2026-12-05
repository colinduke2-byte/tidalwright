// The pause button (touch devices) must not cover the compass or the wind reading, at 390x844 and 844x390.
//   node --import ./tests/zone/on-index.mjs tests/zone/phone-pause.mjs [tag]
// Saves p4shots/phone/<tag>-<w>x<h>.png and checks the pause button's box against the compass strip and the wind reading
// (the right-hand part of the compass canvas), and against the right-hand column.
import { createRequire } from 'module';
import { mkdirSync } from 'fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const tag = process.argv[2] || 'now', OUT = new URL('../../p4shots/phone/', import.meta.url).pathname; mkdirSync(OUT, { recursive: true });
let fails = 0; const ok = (n, c, i = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (i ? '  ' + (typeof i === 'string' ? i : JSON.stringify(i)) : '')); if (!c) fails++; };
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
for (const [w, hh] of [[390, 844], [844, 390]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: hh }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
  const page = await ctx.newPage(); const errors = [];
  page.on('console', (m) => { if (m.type() === 'error' && !/AudioContext/.test(m.text())) errors.push(m.text()); }); page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await page.goto('http://127.0.0.1:1/index.html?play=1&mute=1');
  await page.waitForFunction(() => window.__tw && window.__tw.player && window.__tw.hud && window.__tw.menu !== undefined || (window.__tw && window.__tw.player), null, { timeout: 180000 });
  await page.evaluate(() => { __tw.freeze = true; __tw.state.g.time = 10 / 24 * 1200; __twTeleport(14, -88, 'helm'); __tw.advance(2); __tw.hud.apply(); });
  await page.waitForTimeout(600);
  const r = await page.evaluate(() => {
    const R = (s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(), c = getComputedStyle(e); return { l: Math.round(b.left), r: Math.round(b.right), t: Math.round(b.top), b: Math.round(b.bottom), shown: c.display !== 'none' && c.visibility !== 'hidden' && b.width > 2 }; };
    const comp = R('.twc'); // the wind reading is the right 20% of the compass (canvas units 340..420 of 420)
    const wind = comp && { ...comp, l: Math.round(comp.l + (comp.r - comp.l) * 340 / 420) };
    return { pause: R('.twm-pause'), compass: comp, wind, stats: R('.tw-col > .stats'), map: R('.twmap-open'), coarse: matchMedia('(pointer: coarse)').matches };
  });
  const hit = (a, b) => a && b && a.shown !== false && b.shown !== false && a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;
  console.log(w + 'x' + hh, JSON.stringify(r));
  ok(`${w}x${hh}: touch device with a visible pause button`, r.coarse && r.pause && r.pause.shown);
  ok(`${w}x${hh}: the pause button does not cover the compass or the wind reading`, !hit(r.pause, r.compass) && !hit(r.pause, r.wind));
  ok(`${w}x${hh}: the pause button does not cover the readout column or the map button`, !hit(r.pause, r.stats) && !hit(r.pause, r.map));
  ok(`${w}x${hh}: the compass stays inside the window`, r.compass.l >= 0 && r.compass.r <= w);
  await page.screenshot({ path: `${OUT}${tag}-${w}x${hh}.png`, timeout: 240000 });
  ok(`${w}x${hh}: no console errors`, errors.length === 0, errors.slice(0, 3).join(' | '));
  await ctx.close();
}
await browser.close();
console.log(fails ? `phone-pause: ${fails} FAILED` : 'phone-pause: ALL PASSED');
process.exit(fails ? 1 : 0);
