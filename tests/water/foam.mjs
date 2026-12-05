// Open-sea whitecaps: foam, not stickers. Reference: a player's shot of open water from a high chase camera, where each
// whitecap was a flat white blob with a hard edge and a grey rim round it (the lace band drawn as a ring of 40% foam).
//   node --import ./tests/zone/on-index.mjs tests/water/foam.mjs [label] [--shots]
// Views over open sea in a fresh breeze and in a strong wind, from 30 m up looking down and from the helm. In each frame
// (the bottom 70%, the sea) pixels are counted as:
//   white  every channel at least 190 (the foam itself)
//   rim    not white, grey (max - min channel under 34) and brighter than 90: the washed grey ring round a blob
// Checks: rim pixels are at most 0.6 of the white ones in every view (a crisp-edged blob with no ring has few), there is
// foam at all (white at least 0.15% of the sea in a strong wind), and no console errors.
// --shots writes p4shots/water/foam-<view>-<label>.png.
import { open, ROOT } from '../dive/harness.mjs';
import { mkdirSync, writeFileSync } from 'fs';
const args = process.argv.slice(2), label = args.find((a) => !a.startsWith('--')) || 'now', SHOTS = args.includes('--shots');
if (SHOTS) mkdirSync(ROOT + 'p4shots/water', { recursive: true });
const VIEWS = [
  ['high-fresh', { wx: 'breezy', view: 'high' }], ['high-strong', { wx: 'squall', view: 'high' }],
  ['helm-fresh', { wx: 'breezy', view: 'helm' }], ['helm-strong', { wx: 'squall', view: 'helm' }],
];
const h = await open('index.html', 'play=1&mute=1&hour=12', { width: 1280, height: 720 });
h.page.setDefaultTimeout(300000);
await h.ev(() => { const s = document.createElement('style'); s.textContent = 'body > *:not(canvas) { visibility: hidden !important; }'; document.head.appendChild(s); window.__tw.freeze = true; });
let fails = 0;
const check = (ok, msg) => { if (!ok) fails++; console.log(`${ok ? 'pass' : 'FAIL'} ${msg}`); };
for (const [name, a] of VIEWS) {
  const info = await h.ev((a) => {
    const tw = window.__tw, B = tw.boat, P = tw.player, W = tw.world, x = 900, z = 900, hd = 1.0;
    tw.noRender = false;
    let wx = a.wx; try { tw.weather.force(wx, { instant: true }); } catch (e) { wx = 'breezy?'; }
    const setT = () => { tw.state.g.time = 12 / 24 * 1200; };
    tw.clock.t = 100; setT();
    P.setMode('helm'); B.position.set(x, 0, z); B.heading = hd; B.speed = 0; tw.advance(0.2);
    for (let k = 0, calm = 0; k < 60 && calm < 4; k++) {
      calm = W.stats.tiles.queued > 0 || W.stats.tiles.buildMs > 0.05 || W.stats.islands.loading ? 0 : calm + 1;
      tw.advance(0.5); B.position.x = x; B.position.z = z; B.heading = hd; B.speed = 0; setT();
    }
    tw.clock.t = 130; setT();
    for (let k = 0; k < 12; k++) { B.speed = 4; B.heading = hd; tw.advance(0.5); setT(); }
    const bp = B.position.clone();
    tw.cam.reset(hd); tw.cam.settle(); tw.advance(0.1);
    if (a.view === 'high') {
      const C = tw.camera, y2 = hd + 0.6;
      C.position.set(bp.x - Math.sin(y2) * 30, 30, bp.z - Math.cos(y2) * 30); C.lookAt(bp.x + Math.sin(hd) * 20, 0, bp.z + Math.cos(hd) * 20); C.updateMatrixWorld();
    }
    tw.noRender = true;
    for (let i = 0; i < 2; i++) { tw.fx.prepass(true); tw.post.render(tw.scene, tw.camera); }
    return { wind: +tw.ocean.uniforms.uWind.value.toFixed(2), wx };
  }, a);
  const png = await h.page.screenshot();
  if (SHOTS) writeFileSync(`${ROOT}p4shots/water/foam-${name}-${label}.png`, png);
  const n = await h.ev(async (s) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + s; await img.decode();
    const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height;
    const g = cv.getContext('2d'); g.drawImage(img, 0, 0); const d = g.getImageData(0, 0, cv.width, cv.height).data;
    let white = 0, rim = 0, all = 0;
    for (let y = Math.floor(cv.height * 0.3); y < cv.height; y++) for (let x = 0; x < cv.width; x++) {
      const i = (y * cv.width + x) * 4, r = d[i], gg = d[i + 1], b = d[i + 2], mx = Math.max(r, gg, b), mn = Math.min(r, gg, b);
      all++;
      if (mn >= 190) white++;
      else if (mx - mn < 34 && (r + gg + b) / 3 > 90) rim++;
    }
    return { white, rim, all };
  }, png.toString('base64'));
  const ratio = n.rim / Math.max(n.white, 1), cover = 100 * n.white / n.all;
  console.log(`${name.padEnd(12)} wind ${info.wind} (${info.wx})  white ${(cover).toFixed(2)}%  rim ${(100 * n.rim / n.all).toFixed(2)}%  rim/white ${ratio.toFixed(2)}`);
  check(ratio <= 0.6, `${name}: little grey rim round the foam (rim/white ${ratio.toFixed(2)}, at most 0.6)`);
  if (name.endsWith('strong')) check(cover >= 0.15, `${name}: whitecaps show in a strong wind (${cover.toFixed(2)}% white, at least 0.15%)`);
}
console.log(h.errors.length ? h.errors.slice(0, 10).join('\n') : 'no console errors');
if (h.errors.length) fails++;
console.log(fails ? `FAIL ${fails} check(s)` : 'ALL PASS');
await h.browser.close();
process.exit(fails ? 1 : 0);
