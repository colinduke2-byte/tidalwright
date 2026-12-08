// Whitecaps follow the wind. Open sea, noon, seen from 45 m up with no boat moving (no wake), at 5, 12, 18 and 25 knots:
// the fraction of near-white pixels (foam) must be near zero at 5 kn and rise steadily with the wind.
// node --import ./tests/zone/on-index.mjs tests/water/foamwind.mjs [--shots]
import { open, ROOT } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
const KN = 0.5144, STEPS = [5, 12, 18, 25], shots = process.argv.includes('--shots');
mkdirSync(ROOT + 'p4shots/water', { recursive: true });
const h = await open('index-water.html', 'play=1&hour=12', { width: 960, height: 540 });
await h.ev(() => { const s = document.createElement('style'); s.textContent = 'body > *:not(canvas) { visibility: hidden !important; }'; document.head.appendChild(s); window.__tw.freeze = true; });
const out = [];
for (const kn of STEPS) {
  await h.ev(async ({ ws }) => {
    const tw = window.__tw, B = tw.boat, W = tw.world, x = 900, z = 900, hd = 1.0;
    tw.weather.force('calm', { instant: true });
    tw.state.g.time = 12 / 24 * 1200; tw.clock.t = 100;
    tw.player.setMode('helm'); B.position.set(x, 0, z); B.heading = hd; B.speed = 0;
    tw.advance(0.2);
    for (let k = 0, calm = 0; k < 60 && calm < 4; k++) {
      calm = W.stats.tiles.queued > 0 || W.stats.tiles.buildMs > 0.05 || W.stats.islands.loading ? 0 : calm + 1;
      tw.advance(0.5); B.position.x = x; B.position.z = z; B.heading = hd; B.speed = 0;
    }
    tw.clock.t = 130;
    for (let k = 0; k < 12; k++) { B.speed = 0; tw.advance(0.5); }
    tw.cam.reset(hd); tw.cam.settle(); tw.advance(0.1);
    const C = tw.camera, bp = B.position, up = 45, back = 60, ahead = 40;
    C.position.set(bp.x - Math.sin(hd) * back, up, bp.z - Math.cos(hd) * back);
    C.lookAt(bp.x + Math.sin(hd) * ahead, 0, bp.z + Math.cos(hd) * ahead); C.updateMatrixWorld();
    tw.ocean.setWeather({ windSpeed: ws, wave: Math.min(2.5, Math.max(0.5, ws / 7)), chop: Math.min(2.2, Math.max(0.6, ws / 7)), cap: 0, rain: 0, murk: 0 });
  }, { ws: kn * KN });
  await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
  const png = await h.page.screenshot({ path: shots ? `${ROOT}p4shots/water/foamwind-${kn}kn.png` : undefined });
  const frac = await h.page.evaluate(async (b64) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    const d = g.getImageData(0, Math.floor(img.height * 0.25), img.width, Math.floor(img.height * 0.75)).data;   // sea only (below the horizon)
    let n = 0; for (let i = 0; i < d.length; i += 4) if (Math.min(d[i], d[i + 1], d[i + 2]) > 215) n++;
    return n / (d.length / 4);
  }, png.toString('base64'));
  out.push([kn, frac]); console.log(`${String(kn).padStart(2)} kn  foam ${(frac * 100).toFixed(2)} % of the sea pixels`);
}
let ok = true; const why = [];
if (out[0][1] > 0.004) { ok = false; why.push(`5 kn has ${(out[0][1] * 100).toFixed(2)} % foam (needs under 0.4 %)`); }
for (let i = 1; i < out.length; i++) if (out[i][1] < out[i - 1][1] * 1.15 + 0.0005) { ok = false; why.push(`${out[i][0]} kn (${(out[i][1] * 100).toFixed(2)} %) does not rise over ${out[i - 1][0]} kn (${(out[i - 1][1] * 100).toFixed(2)} %)`); }
if (out[3][1] < 0.02) { ok = false; why.push('25 kn has under 2 % foam'); }
console.log(ok ? 'PASS foam rises steadily with the wind' : 'FAIL ' + why.join('; '));
console.log(h.errors.length ? h.errors.join('\n') : 'no console errors');
await h.close();
process.exit(ok && !h.errors.length ? 0 : 1);
