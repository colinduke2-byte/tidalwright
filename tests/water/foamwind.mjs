// Whitecaps follow the wind. Open sea, noon, seen from 45 m up with no boat moving (no wake), at 5, 12, 18 and 25 knots:
// the fraction of near-white pixels (foam) must be near zero at 5 kn and rise steadily with the wind.
// node --import ./tests/zone/on-index.mjs tests/water/foamwind.mjs [--shots]
import { open, ROOT } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
const KN = 0.5144, STEPS = [5, 12, 18, 25], shots = process.argv.includes('--shots');
mkdirSync(ROOT + 'p4shots/water', { recursive: true });
const h = await open('index-water.html', 'play=1&hour=12', { width: 960, height: 540 });
await h.ev(() => { const s = document.createElement('style'); s.textContent = 'body > *:not(canvas) { visibility: hidden !important; }'; document.head.appendChild(s); window.__tw.freeze = true; });
const out = [], night = [];
async function shot(kn, hour, file) {
  await h.ev(async ({ ws, hour }) => {
    const tw = window.__tw, B = tw.boat, W = tw.world, x = 900, z = 900, hd = 1.0;
    tw.weather.force('calm', { instant: true });
    tw.state.g.time = hour / 24 * 1200; tw.clock.t = 100;
    tw.player.setMode('helm'); B.position.set(x, 0, z); B.heading = hd; B.speed = 0;
    tw.advance(0.2);
    for (let k = 0, calm = 0; k < 60 && calm < 4; k++) {
      calm = W.stats.tiles.queued > 0 || W.stats.tiles.buildMs > 0.05 || W.stats.islands.loading ? 0 : calm + 1;
      tw.advance(0.5); B.position.x = x; B.position.z = z; B.heading = hd; B.speed = 0;
    }
    tw.clock.t = 130; tw.state.g.time = hour / 24 * 1200;
    for (let k = 0; k < 12; k++) { B.speed = 0; tw.advance(0.5); }
    tw.cam.reset(hd); tw.cam.settle(); tw.advance(0.1);
    const C = tw.camera, bp = B.position, up = 45, back = 60, ahead = 40;
    C.position.set(bp.x - Math.sin(hd) * back, up, bp.z - Math.cos(hd) * back);
    C.lookAt(bp.x + Math.sin(hd) * ahead, 0, bp.z + Math.cos(hd) * ahead); C.updateMatrixWorld();
    tw.ocean.setWeather({ windSpeed: ws, wave: Math.min(2.5, Math.max(0.5, ws / 7)), chop: Math.min(2.2, Math.max(0.6, ws / 7)), cap: 0, rain: 0, murk: 0 });
  }, { ws: kn * KN, hour });
  await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
  const png = await h.page.screenshot({ path: shots ? `${ROOT}p4shots/water/${file}` : undefined });
  return png;
}
const imgStats = (png, night) => h.page.evaluate(async ({ b64, night }) => {
  const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
  const y0 = Math.floor(img.height * 0.25), H = img.height - y0, d = g.getImageData(0, y0, img.width, H).data, W = img.width;
  const B = 32, bw = Math.ceil(W / B), bh = Math.ceil(H / B), hit = new Uint8Array(bw * bh);
  let n = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4, r = d[i], gg = d[i + 1], b = d[i + 2];
    const on = night ? (gg >= 120 && gg > r + 60) : Math.min(r, gg, b) > 215;   // night: the teal glow of breaking crests; day: white foam
    if (on) { n++; hit[((y / B) | 0) * bw + ((x / B) | 0)] = 1; }
  }
  let blocks = 0; for (const v of hit) blocks += v;
  return { frac: n / (W * H), blocks: blocks / hit.length };
}, { b64: png.toString('base64'), night });
for (const kn of STEPS) {
  const png = await shot(kn, 12, `foamwind-${kn}kn.png`);
  const { frac } = await imgStats(png, false);
  out.push([kn, frac]); console.log(`${String(kn).padStart(2)} kn  foam ${(frac * 100).toFixed(2)} % of the sea pixels`);
}
// Night: the crest glow must be scattered patches, not lines of it across the whole sea (it was regular teal stripes).
for (const kn of [5, 25]) {
  const png = await shot(kn, 23, `foamwind-night-${kn}kn.png`);
  const r = await imgStats(png, true);
  night.push([kn, r]); console.log(`night ${String(kn).padStart(2)} kn  glow ${(r.frac * 100).toFixed(2)} % of the sea pixels, in ${(r.blocks * 100).toFixed(0)} % of the 32 px blocks`);
}
let ok = true; const why = [];
if (out[0][1] > 0.004) { ok = false; why.push(`5 kn has ${(out[0][1] * 100).toFixed(2)} % foam (needs under 0.4 %)`); }
for (let i = 1; i < out.length; i++) if (out[i][1] < out[i - 1][1] * 1.15 + 0.0005) { ok = false; why.push(`${out[i][0]} kn (${(out[i][1] * 100).toFixed(2)} %) does not rise over ${out[i - 1][0]} kn (${(out[i - 1][1] * 100).toFixed(2)} %)`); }
if (out[3][1] < 0.02) { ok = false; why.push('25 kn has under 2 % foam'); }
const nt = night[1][1]; // LIMITS_NIGHT
if (night[0][1].frac > 0.004) { ok = false; why.push('night 5 kn glows ' + (night[0][1].frac * 100).toFixed(2) + ' %'); }
if (nt.frac < 0.0005) { ok = false; why.push('night 25 kn has no crest glow'); }
if (nt.frac > 0.03) { ok = false; why.push('night 25 kn glow is ' + (nt.frac * 100).toFixed(2) + ' % (too bright)'); }
if (nt.blocks > 0.5) { ok = false; why.push('night 25 kn glow covers ' + (nt.blocks * 100).toFixed(0) + ' % of the sea (stripes, not patches)'); }
console.log(ok ? 'PASS foam rises steadily with the wind' : 'FAIL ' + why.join('; '));
console.log(h.errors.length ? h.errors.join('\n') : 'no console errors');
await h.close();
process.exit(ok && !h.errors.length ? 0 : 1);
