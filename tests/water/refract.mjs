// Looking into the water (post.js grab, ocean.js refraction): the seabed of the shallows shows through the sea, bent by the
// waves and tinted by the water it is seen through, and post.refract = false turns it off.
//   node --import ./tests/zone/on-index.mjs tests/water/refract.mjs [--shots]
// Each view is drawn twice at the same instant, refraction on and off (off is the old see-through water). Checks:
//  - the copy is made once a frame while on, never while off;
//  - reef detail in the shallows is kept: the spread of the 16 px block means of grey level over the water (bottom 55% of the
//    frame) with refraction on is at least 0.95 of that with it off (block means, so the wave ripple does not count);
//  - the colour goes with depth: at noon the water over the home shallows is greener than over the open sea, and the open sea
//    is blue (b > g > r);
//  - no console errors.
// --shots writes the pairs to p4shots/water/refract-<view>-<on|off>.png.
import { open, ROOT } from '../dive/harness.mjs';
import { mkdirSync, writeFileSync } from 'fs';
const SHOTS = process.argv.includes('--shots');
if (SHOTS) mkdirSync(ROOT + 'p4shots/water', { recursive: true });
const SH = { x: 150, z: -150, h: -0.8 }, SEA = { x: 900, z: 900, h: 1.0 };
const VIEWS = [
  ['helm-noon', { ...SH, hour: 12, view: 'helm' }], ['low-noon', { ...SH, hour: 12, view: 'low' }],
  ['helm-dusk', { ...SH, hour: 19.3, view: 'helm', sun: true }], ['low-dusk', { ...SH, hour: 19.3, view: 'low', sun: true }],
  ['helm-storm', { ...SH, hour: 11, view: 'helm', wx: 'storm' }],
  ['sea-noon', { ...SEA, hour: 12, view: 'low' }],
];
const h = await open('index.html', 'play=1&mute=1&hour=12', { width: 1280, height: 720 });
h.page.setDefaultTimeout(300000);
await h.ev(() => { const s = document.createElement('style'); s.textContent = 'body > *:not(canvas) { visibility: hidden !important; }'; document.head.appendChild(s); window.__tw.freeze = true; });
const place = (a) => h.ev((a) => {
  const tw = window.__tw, B = tw.boat, P = tw.player, W = tw.world;
  tw.noRender = false; tw.weather.force(a.wx || 'calm', { instant: true });
  const setT = () => { tw.state.g.time = a.hour / 24 * 1200; };
  tw.clock.t = 100; setT();
  P.setMode('helm'); B.position.set(a.x, 0, a.z); B.heading = a.h; B.speed = 0; tw.advance(0.2);
  for (let k = 0, calm = 0; k < 60 && calm < 4; k++) {
    calm = W.stats.tiles.queued > 0 || W.stats.tiles.buildMs > 0.05 || W.stats.islands.loading ? 0 : calm + 1;
    tw.advance(0.5); B.position.x = a.x; B.position.z = a.z; B.heading = a.h; B.speed = 0; setT();
  }
  tw.clock.t = 130; setT();
  for (let k = 0; k < 8; k++) { B.speed = 3; B.heading = a.h; tw.advance(0.5); setT(); }
  let yaw = a.h; if (a.sun) { const s = tw.ocean.uniforms.uSun.value; yaw = Math.atan2(s.x, s.z); }
  const bp = B.position.clone();
  tw.cam.reset(yaw); tw.cam.settle(); tw.advance(0.1);
  if (a.view === 'low') {
    const C = tw.camera, y2 = yaw + 0.5;
    C.position.set(bp.x - Math.sin(y2) * 14, 2.0, bp.z - Math.cos(y2) * 14);
    C.lookAt(bp.x + Math.sin(yaw) * 18, 0, bp.z + Math.cos(yaw) * 18); C.updateMatrixWorld();
  }
  tw.noRender = true;
}, a);
// draw the same instant with refraction on or off; returns the copies made by the second frame
const draw = (on) => h.ev((on) => {
  const tw = window.__tw; tw.post.refract = on;
  tw.fx.prepass(true); tw.post.render(tw.scene, tw.camera);
  const g0 = tw.post.grabs; tw.fx.prepass(true); tw.post.render(tw.scene, tw.camera);
  return tw.post.grabs - g0;
}, on);
const grab = async () => (await h.page.screenshot()).toString('base64');
const stats = (s) => h.ev(async (s) => {
  const img = new Image(); img.src = 'data:image/png;base64,' + s; await img.decode();
  const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height;
  const g = cv.getContext('2d'); g.drawImage(img, 0, 0); const d = g.getImageData(0, 0, cv.width, cv.height).data, W = cv.width, H = cv.height;
  const B = 16, y0 = Math.floor(H * 0.45 / B) * B, m = [];
  let r = 0, gg = 0, b = 0, n = 0;
  for (let by = y0; by + B <= H; by += B) for (let bx = 0; bx + B <= W; bx += B) {
    let s2 = 0; for (let y = by; y < by + B; y++) for (let x = bx; x < bx + B; x++) { const i = (y * W + x) * 4; s2 += (d[i] + d[i + 1] + d[i + 2]) / 3; r += d[i]; gg += d[i + 1]; b += d[i + 2]; n++; }
    m.push(s2 / (B * B));
  }
  const mean = m.reduce((a, v) => a + v, 0) / m.length, sd = Math.sqrt(m.reduce((a, v) => a + (v - mean) ** 2, 0) / m.length);
  return { sd, r: r / n, g: gg / n, b: b / n };
}, s);
let fails = 0; const out = {};
const check = (ok, msg) => { if (!ok) fails++; console.log(`${ok ? 'pass' : 'FAIL'} ${msg}`); };
for (const [name, a] of VIEWS) {
  await place(a);
  const gOff = await draw(false); const off = await grab();
  const gOn = await draw(true); const on = await grab();
  if (SHOTS) { writeFileSync(`${ROOT}p4shots/water/refract-${name}-on.png`, Buffer.from(on, 'base64')); writeFileSync(`${ROOT}p4shots/water/refract-${name}-off.png`, Buffer.from(off, 'base64')); }
  const A = await stats(on), O = await stats(off); out[name] = A;
  const f = (v) => v.toFixed(1);
  console.log(`${name.padEnd(10)} on: detail ${f(A.sd)} rgb ${f(A.r)} ${f(A.g)} ${f(A.b)} | off: detail ${f(O.sd)} rgb ${f(O.r)} ${f(O.g)} ${f(O.b)} | copies on ${gOn} off ${gOff}`);
  check(gOn === 1 && gOff === 0, `${name}: one copy a frame with refraction on, none with it off`);
  if (!name.startsWith('sea')) check(A.sd >= 0.95 * O.sd, `${name}: reef detail kept (${f(A.sd)} against ${f(O.sd)}, at least 95%)`);
}
const S = out['low-noon'], D = out['sea-noon'];
check(S.g - S.b > D.g - D.b + 10, `noon: the shallows are greener than the open sea (g - b ${(S.g - S.b).toFixed(1)} against ${(D.g - D.b).toFixed(1)})`);
check(D.b > D.g && D.g > D.r, 'noon: the open sea is blue');
await h.ev(() => { window.__tw.post.refract = true; });
console.log(h.errors.length ? h.errors.slice(0, 10).join('\n') : 'no console errors');
if (h.errors.length) fails++;
console.log(fails ? `FAIL ${fails} check(s)` : 'ALL PASS');
await h.browser.close();
process.exit(fails ? 1 : 0);
