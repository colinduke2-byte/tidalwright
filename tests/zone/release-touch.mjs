// The release button for an undersize fish on a touch device (hud.js, calls catch.js log.release): shown only while the
// release prompt is up, 44 px high, clear of the other touch controls, tapping it lets the fish go. Not shown with a mouse.
//   node --import ./tests/zone/on-index.mjs tests/zone/release-touch.mjs [tag]     -> p4shots/release/<tag>-<w>x<h>.png
import { createRequire } from 'module';
import { mkdirSync } from 'fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const tag = process.argv[2] || 'now', OUT = new URL('../../p4shots/release/', import.meta.url).pathname; mkdirSync(OUT, { recursive: true });
let fails = 0; const ok = (n, c, i = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (i ? '  ' + (typeof i === 'string' ? i : JSON.stringify(i)) : '')); if (!c) fails++; };
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
for (const [w, hh, touch] of [[390, 844, true], [844, 390, true], [1280, 720, false]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: hh }, hasTouch: touch, isMobile: touch, deviceScaleFactor: 1 });
  const page = await ctx.newPage(); const errors = [];
  page.on('console', (m) => { if (m.type() === 'error' && !/AudioContext/.test(m.text())) errors.push(m.text()); }); page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await page.goto('http://127.0.0.1:1/index.html?play=1&mute=1');
  await page.waitForFunction(() => window.__tw && window.__tw.player && window.__tw.hud, null, { timeout: 180000 });
  await page.evaluate(() => { __tw.freeze = true; __tw.state.g.time = 10 / 24 * 1200; __twTeleport(14, -88, 'helm'); __tw.advance(2); __tw.hud.apply(); });
  const tag2 = `${w}x${hh}${touch ? '' : ' (mouse)'}`;
  const R = () => page.evaluate(() => { const e = document.querySelector('.tw-rel'); if (!e) return null; const b = e.getBoundingClientRect(), c = getComputedStyle(e); return { l: Math.round(b.left), r: Math.round(b.right), t: Math.round(b.top), b: Math.round(b.bottom), shown: c.display !== 'none' && c.visibility !== 'hidden' && b.width > 2 }; });
  let r = await R();
  ok(`${tag2}: no release button before a catch`, !r || !r.shown, r);
  // an undersize fish (the first species with size data, 3 cm under its fair minimum)
  const id = await page.evaluate(async () => {
    const C = await import('/catch.js'), S = (await import('/species/index.js')).default, e = S.find((q) => C.legalCm(q.id) > 6);
    const w2 = __tw.log.add({ speciesId: e.id, name: e.name, length: (C.legalCm(e.id) - 3) / 100, weight: 0.8, method: 'spear' }); __tw.hud.apply();
    return { id: e.id, where: w2, pending: !!__tw.log.pending, bag: __tw.state.g.bag.length };
  });
  await page.waitForTimeout(300);
  r = await R();
  if (touch) {
    ok(`${tag2}: the button shows while the release prompt is up, 44 px high`, id.pending && r && r.shown && r.b - r.t === 44, r);
    const others = await page.evaluate(() => ['.touch', '.tw-eye', '.tw-star', '.twg-gear', '.twg-fps', '.inv-bar', '.fx-lure', '.fx-panel', '.tw-col', '.twm-pause', '.twmap-open', '.twc', '.tw-release', '.tw-mid'].map((s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(), c = getComputedStyle(e); return { c: s, l: b.left, r: b.right, t: b.top, b: b.bottom, shown: c.display !== 'none' && c.visibility !== 'hidden' && b.width > 2 && !e.hidden && +c.opacity > 0.05 }; }).filter(Boolean));
    const hit = others.filter((o) => o.shown && r.l < o.r && r.r > o.l && r.t < o.b && r.b > o.t).map((o) => o.c);
    ok(`${tag2}: the button covers none of the other controls or panels`, hit.length === 0 && r.l >= 0 && r.r <= w && r.b <= hh, hit.join(', ') || `${r.l}-${r.r} ${r.t}-${r.b}`);
    await page.screenshot({ path: `${OUT}${tag}-${w}x${hh}.png`, timeout: 240000 });
    // (the screenshot is slow on this machine and the prompt lasts 11 s: land a fresh undersize fish just before the tap)
    const id2 = await page.evaluate(async (id) => { const C = await import('/catch.js'), S = (await import('/species/index.js')).default, e = S.find((q) => q.id === id);
      __tw.log.add({ speciesId: e.id, name: e.name, length: (C.legalCm(e.id) - 2) / 100, weight: 0.7, method: 'spear' }); __tw.hud.apply(); return { bag: __tw.state.g.bag.length, rel: __tw.state.g.stats.released | 0 }; }, id.id);
    await page.waitForTimeout(250);
    await page.tap('.tw-rel', { timeout: 300000 }); await page.waitForTimeout(300);
    const after = await page.evaluate(() => ({ bag: __tw.state.g.bag.length, pending: !!__tw.log.pending, rel: __tw.state.g.stats.released | 0 }));
    ok(`${tag2}: tapping it releases the fish and the button goes`, after.bag === id2.bag - 1 && !after.pending && after.rel === id2.rel + 1, after);
    r = await R(); ok(`${tag2}: no button once the prompt is gone`, !r.shown, r);
  } else {
    ok(`${tag2}: a mouse device does not get the button (the Y key is the control)`, !r || !r.shown, r);
  }
  ok(`${tag2}: no console errors`, errors.length === 0, errors.slice(0, 3).join(' | '));
  await ctx.close();
}
await browser.close();
console.log(fails ? `release-touch: ${fails} FAILED` : 'release-touch: ALL PASSED');
process.exit(fails ? 1 : 0);
