// The camera's viewfinder and the display lines it shares the window with never print over each other.
//   node --import ./tests/zone/on-index.mjs tests/ui/viewfinder-fit.mjs [desk|phone] [--shots=<folder>]
// The camera is at the eye at the helm (two-line key hints in a small window) and under water (the breath bar), with a subject
// named, a message up and a picture card shown. At each window size: no two of the subject name, message, key hints, breath bar,
// readout (shutter and aperture, exposure scale, focal length and count) and picture card overlap, and each lies inside the window.
import { createRequire } from 'module';
import { mkdirSync } from 'fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const which = ['desk', 'phone'].filter((w) => !process.argv[2] || process.argv[2].startsWith('--') || process.argv[2] === w);
const SHOTS = (process.argv.find((a) => a.startsWith('--shots=')) || '').slice(8);
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const SETS = { desk: { sizes: [[960, 540], [1280, 720], [1920, 1080], [3840, 2160]], ctx: {} }, phone: { sizes: [[844, 390], [390, 844]], ctx: { hasTouch: true, isMobile: true } } };
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let fails = 0;
const errors = [];
for (const set of which) {
  const S = SETS[set], [w0, h0] = S.sizes[0];
  const ctx = await browser.newContext({ viewport: { width: w0, height: h0 }, deviceScaleFactor: 1, ...S.ctx });
  const page = await ctx.newPage(); page.setDefaultTimeout(200000);
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('http://127.0.0.1:8000/index.html?play=1&mute=1&hour=19');
  await page.waitForFunction(() => window.__tw && window.__tw.player && window.__tw.photo, null, { timeout: 180000 });
  await page.evaluate(() => { __tw.freeze = true; __tw.noRender = true; __tw.wildlife.data().cam = 1; __tw.advance(0.5); });   // (the camera is owned)
  for (const mode of ['helm', 'dive']) {
    for (const [w, h] of S.sizes) {
      await page.setViewportSize({ width: w, height: h });
      const R = await page.evaluate(async ({ mode }) => {
        const tw = window.__tw;
        if (tw.photo.active) { tw.photo.lower(); tw.advance(0.2); }
        __twTeleport(14, -88, mode, mode === 'dive' ? -3 : null, 0, 0.1); tw.advance(0.5);
        tw.photo.raise(); tw.advance(0.6);
        dispatchEvent(new Event('resize')); await new Promise((r) => setTimeout(r, 300));
        tw.player.message = 'Photograph a black land crab on its way to the sea.'; tw.player.messageAt = tw.clock.t;
        tw.advance(0.6); await new Promise((r) => setTimeout(r, 600));   // (the message fades in; hud.js places it on its own timer)
        document.querySelector('.twl-vf .sub').textContent = 'Emberpeak at sunset, 193 m';
        const card = document.querySelector('.twl-card'); card.innerHTML = '<b>Emberpeak at sunset</b><span class="st">\u2605\u2605\u2605\u2605\u2605</span><span>Well placed in the frame, the sun low in the sky.</span><span class="pay">New in your album.</span>'; card.classList.add('on');
        tw.noRender = false; tw.advance(0.02); tw.noRender = true;
        const parts = { name: '.twl-vf .sub', message: '#msg', hints: '#hint', breath: '#breath', exposure: '.twp-ovf .l', scale: '.twp-ovf .ev', focal: '.twp-ovf .r', card: '.twl-card' };
        const boxes = [];
        for (const [n, q] of Object.entries(parts)) {
          const e = document.querySelector(q); if (!e) continue;
          const s = getComputedStyle(e); if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity < 0.05) continue;
          let r = e.getBoundingClientRect();
          if (n === 'exposure' || n === 'focal') { const g = document.createRange(); g.selectNodeContents(e); r = g.getBoundingClientRect(); }   // the words, not the span's minimum width
          if (r.width < 1 || r.height < 1) continue;
          boxes.push({ n, l: r.left, t: r.top, r: r.right, b: r.bottom + (n === 'scale' ? 9 : 0) });   // (the scale's marker hangs 9 px under it)
        }
        return { on: tw.photo.active, W: innerWidth, H: innerHeight, boxes };
      }, { mode });
      const bad = [];
      const B = R.boxes;
      for (let i = 0; i < B.length; i++) {
        const a = B[i];
        if (a.l < -0.5 || a.t < -0.5 || a.r > R.W + 0.5 || a.b > R.H + 0.5) bad.push(`${a.n} outside the window`);
        for (let j = i + 1; j < B.length; j++) { const b = B[j], x = Math.min(a.r, b.r) - Math.max(a.l, b.l), y = Math.min(a.b, b.b) - Math.max(a.t, b.t); if (x > 0.5 && y > 0.5) bad.push(`${a.n} over ${b.n} (${Math.round(x)}x${Math.round(y)})`); }
      }
      const need = ['name', 'exposure', 'scale', 'focal', 'card', ...(set === 'desk' ? ['message', 'hints'] : []), ...(mode === 'dive' ? ['breath'] : [])];
      const gone = need.filter((n) => !B.some((b) => b.n === n));
      const pass = R.on && !bad.length && !gone.length; if (!pass) fails++;
      console.log(`${pass ? 'PASS' : 'FAIL'} ${set} ${mode} ${w}x${h}: ${B.map((b) => `${b.n} ${Math.round(b.t)}-${Math.round(b.b)}`).join(', ')}${bad.length ? '  [' + bad.join('; ') + ']' : ''}${gone.length ? '  missing ' + gone.join(' ') : ''}${R.on ? '' : '  camera not at the eye'}`);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/vf-${mode}-${w}x${h}.jpg`, type: 'jpeg', quality: 80 });
    }
  }
  await ctx.close();
}
if (errors.length) { fails++; console.log(errors.slice(0, 8).join('\n')); }
console.log(fails ? `FAIL ${fails}` : 'ALL PASS');
await browser.close();
process.exit(fails ? 1 : 0);
