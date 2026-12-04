// Horizon test (agent HZ): the sea must run up to the horizon and meet the sky without a line.
//   node --import ./tests/zone/on-index.mjs tests/water/horizon.mjs [--png=<label>]     (--png: also keep the screenshots, p4shots/horizon/test-<scene>-<label>.png)
// For each scene (sunset first, then dawn, noon, dusk, night, fog, storm) the helm camera looks along the sea; the page
// finds the screen row of the true horizon from the camera, and the test takes the mean colour of a band of columns on
// either side of the boat for every row around it. It requires
//   1. no hard line: between neighbouring rows, from 45 rows above the horizon to 35 below, the luminance (smoothed over 3 rows)
//      changes by at most STEP (0..255 scale);
//   2. the water reaches the horizon: just below the horizon row the colour equals the sky just above it (within GAP),
//      so there is no band of bare sky colour (or dark gap) between where the water ends and the horizon, and the water's
//      far edge (the far plane) is hazed to the horizon colour (>= 98.5%), so where it is cut off it cannot show.
import { open, ROOT } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
const keep = (process.argv.find((a) => a.startsWith('--png=')) || '').slice(6);
const STEP = 5.5, GAP = 14;
const SCENES = [['sunset', 18.5, 'calm'], ['sunset-deep', 19.4, 'calm'], ['dawn', 5.9, 'calm'], ['noon', 12, 'calm'], ['dusk', 19.9, 'calm'], ['night', 23, 'calm'], ['fog', 12, 'fog'], ['storm', 16, 'storm']];
const h = await open('index.html', 'play=1&hour=18.5', { width: 1280, height: 720 });
await h.ev(() => { const s = document.createElement('style'); s.textContent = 'body > *:not(canvas) { visibility: hidden !important; }'; document.head.appendChild(s); window.__tw.freeze = true; });
if (keep) mkdirSync(`${ROOT}p4shots/horizon`, { recursive: true });
let fails = 0, edgeHaze = 0;
for (const [name, hour, wx] of SCENES) {
  const yh = await h.ev(async ([hour, wx]) => {
    const tw = window.__tw, B = tw.boat, P = tw.player, W = tw.world, T = (await import('/vendor/three.module.js').catch(() => null));
    tw.weather.force(wx, { instant: true });
    tw.state.g.time = hour / 24 * 1200;
    B.position.set(W.spawn?.x ?? 14, 0, W.spawn?.z ?? -88); B.heading = 2.3; B.speed = 0; P.setMode('helm');
    tw.advance(4); tw.cam.reset(B.heading); tw.cam.settle(); tw.state.g.time = hour / 24 * 1200; tw.advance(3);
    const C = tw.camera; C.updateMatrixWorld();
    const dir = C.getWorldDirection(C.position.clone()); dir.y = 0; dir.normalize();
    const far = C.position.clone().addScaledVector(dir, 1e6); far.y = C.position.y;       // a point on the horizon
    far.project(C);
    const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    const D = Math.min(C.far, 8192), f = tw.scene.fog;     // the water's far edge: how hazed is it (the same formula as ocean.js)?
    let k = ss(f.near, f.far, D); const hz = ss(150, 900, D) * (1 - ss(0.006, 0.09, C.position.y / D)); k = 1 - (1 - k) * (1 - 0.97 * hz);
    return { row: Math.round((1 - far.y) / 2 * window.innerHeight), edge: k, far: C.far };
  }, [hour, wx]).then((o) => { edgeHaze = o.edge; return o.row; });
  await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
  const buf = await h.page.screenshot(keep ? { path: `${ROOT}p4shots/horizon/test-${name}-${keep}.png`, timeout: 180000 } : { timeout: 180000 });   // a loaded machine can take a while
  const r = await h.ev(async ([b64, yh]) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    const cols = [60, 120, 180, 240, 300, 360, 420, 480, 800, 860, 920, 980, 1040, 1100, 1160, 1220];   // away from the boat
    const lum = [], rgb = [];
    for (let y = yh - 60; y <= yh + 60; y++) {
      let L = 0, R = 0, G = 0, Bc = 0;
      for (const x of cols) { const d = g.getImageData(x, y, 1, 1).data; R += d[0]; G += d[1]; Bc += d[2]; }
      R /= cols.length; G /= cols.length; Bc /= cols.length; rgb.push([R, G, Bc]); lum.push(0.2126 * R + 0.7152 * G + 0.0722 * Bc);
    }
    return { lum, rgb };
  }, [buf.toString('base64'), yh]);
  const { lum, rgb } = r, n = lum.length;
  // smooth over 3 rows so single-pixel sparkle and foam do not count; a hard edge still shows
  const sm = lum.map((_, i) => (lum[Math.max(0, i - 1)] + lum[i] + lum[Math.min(n - 1, i + 1)]) / 3);
  let maxStep = 0, at = 0, total = 0;
  // the horizon region: 45 rows above to 35 below (further down is the near sea and the seabed)
  for (let i = 15; i <= 60 + 35; i++) { const d = Math.abs(sm[i] - sm[i - 1]); if (d > maxStep) { maxStep = d; at = i - 60; } total += d; }
  const above = rgb[60 - 3], below = rgb[60 + 3];
  const gap = Math.max(...above.map((v, k) => Math.abs(v - below[k])));
  const ok = maxStep <= STEP && gap <= GAP && edgeHaze >= 0.985;
  if (!ok) fails++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name.padEnd(12)} horizon row ${yh}  max row-to-row step ${maxStep.toFixed(2)} (at ${at >= 0 ? '+' : ''}${at}, limit ${STEP})  sky/sea colour difference across the horizon ${gap.toFixed(1)} (limit ${GAP})  far edge of the water is ${(edgeHaze * 100).toFixed(1)}% haze (needs 98.5%)`);
}
console.log(h.errors.length ? h.errors.join('\n') : 'no console errors');
await h.close();
if (fails || h.errors.length) { console.log(`${fails} scene(s) failed`); process.exit(1); }
console.log('horizon: all scenes pass');
