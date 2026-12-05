// Underwater hard-line test (player report: "the ocean cuts off view, the jellyfish is cut in half").
//   node --import ./tests/zone/on-index.mjs tests/dive/hardline.mjs [--png=<label>] [--quick]
// Under water the view must fade smoothly into the water with distance and with looking up or down: no straight
// horizontal line across the screen anywhere. For each scene (diver at 2, 11, 30 and 51 m; dawn, the report's 08:00,
// noon, dusk and night with the dive light on; looking level, up and down) the screenshot is cut into 16 px wide
// strips (the strips over the diver in the middle are skipped). In each strip the mean colour of the 3 rows below a
// row is compared with the 3 rows above it; a jump of STEP or more (0..255, any channel) that is sharp (at least SHARP of
// it happens between the row just above and the row just below, so a soft gradient or a blurred band does not count) is an edge. Edges in the
// scenery are short and scattered; a hard line is the same row in many strips. A scene fails when one row (within
// 2 rows) holds edges in WIDE or more of the strips.
//   --png=<label>  also keep the screenshots: p4shots/under/hardline-<scene>-<label>.png
//   --quick        only the report's scene (11 m, 08:00) and the 30 m and 51 m ones, level
//   --only=a,b     only scenes whose name (e.g. 11m-0800-level) contains one of these
//   TW_BEFORE=<dir> serve dive.js and pelagic.js from that directory instead (to show the line on the old code)
import { open, ROOT } from './harness.mjs';
import { mkdirSync, readFileSync } from 'fs';
const args = process.argv.slice(2);
const keep = (args.find((a) => a.startsWith('--png=')) || '').slice(6), quick = args.includes('--quick');
const only = (args.find((a) => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean);   // e.g. --only=11m-0800,02m
const STEP = 5, SHARP = 0.75, WIDE = 0.3;
const OUT = ROOT + 'p4shots/under/'; if (keep) mkdirSync(OUT, { recursive: true });
// [name, x, z, diver y]: open sand over 21 m (no reef or shore within 700 m, the seabed nowhere above 14 m), open sand over
// 44 m, the deep over 64 m. (Not near a shore: a reef or beach that comes up to the surface within sight meets the surface
// in a real edge, the land's own silhouette, which this test does not judge.)
const PLACES = [['02m', -1800, 600, -2], ['11m', -1800, 600, -11], ['30m', -600, -120, -30], ['51m', 0, -850, -51]];
const TIMES = [['dawn', 6.5], ['0800', 8], ['noon', 12], ['dusk', 19.6], ['night', 23]];
const LOOKS = [['level', 0.06], ['up', -0.55], ['down', 0.55]];
const B = process.env.TW_BEFORE, override = B ? Object.fromEntries(['dive.js', 'pelagic.js'].map((f) => [f, readFileSync(B + '/' + f, 'utf8')])) : {};
const h = await open('index.html', 'play=1&mute=1&dl=1', { override });
h.page.setDefaultTimeout(240000);
await h.ev(() => { const s = document.createElement('style'); s.textContent = 'body > *:not(canvas) { visibility: hidden !important; }'; document.head.appendChild(s); });
let fails = 0, n = 0;
for (const [pn, x, z, y] of PLACES) {
  let settled = false;
  for (const [tn, hour] of TIMES) for (const [ln, pitch] of LOOKS) {
    if (quick && !(ln === 'level' && (tn === '0800' && pn !== '02m'))) continue;
    if (only.length && !only.some((o) => `${pn}-${tn}-${ln}`.includes(o))) continue;
    const info = await h.ev(([x, z, y, hour, pitch, settled, night]) => {
      const tw = window.__tw, W = tw.world, P = tw.player, yaw = 0;
      tw.weather.force('calm', { instant: true });
      const put = () => { P.position.set(x, y, z); P.velocity.set(0, 0, 0); tw.state.g.time = hour / 24 * 1200; };
      if (!settled) {
        __twTeleport(x, z, 'dive', y, yaw, pitch);
        for (let k = 0, calm = 0; k < 40 && calm < 3; k++) { calm = W.stats.tiles.queued > 0 || W.stats.tiles.buildMs > 0.05 || W.stats.islands.loading ? 0 : calm + 1; put(); tw.advance(0.4); }
      }
      if (tw.dive.light.on !== night) tw.dive.light.on = night;
      for (let k = 0; k < 4; k++) { put(); tw.advance(0.5); }
      put(); tw.cam.reset(yaw, pitch); tw.cam.settle(); tw.advance(0.5); put(); tw.cam.reset(yaw, pitch); tw.cam.settle(); tw.advance(0.1);
      return { cam: tw.camera.position.y.toFixed(1), under: tw.dive.under, ground: W.groundAt(x, z).toFixed(1) };
    }, [x, z, y, hour, pitch, settled, tn === 'night']);
    settled = true;
    await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
    const name = `${pn}-${tn}-${ln}`;
    const buf = await h.page.screenshot(keep ? { path: `${OUT}hardline-${name}-${keep}.png`, timeout: 180000 } : { timeout: 180000 });
    const r = await h.ev(async ([b64, STEP, SHARP]) => {
      const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
      const W = img.width, H = img.height, c = document.createElement('canvas'); c.width = W; c.height = H;
      const g = c.getContext('2d'); g.drawImage(img, 0, 0); const d = g.getImageData(0, 0, W, H).data;
      const SW = 16, strips = [];
      for (let x0 = 0; x0 + SW <= W; x0 += SW) if (x0 + SW <= W * 0.34 || x0 >= W * 0.66) strips.push(x0);   // skip the diver in the middle third
      const rows = new Int32Array(H);   // per row: how many strips have an edge there
      for (const x0 of strips) {
        const m = new Float32Array(H * 3);
        for (let yy = 0; yy < H; yy++) { let R = 0, G = 0, B = 0; for (let xx = x0; xx < x0 + SW; xx++) { const i = (yy * W + xx) * 4; R += d[i]; G += d[i + 1]; B += d[i + 2]; } m[yy * 3] = R / SW; m[yy * 3 + 1] = G / SW; m[yy * 3 + 2] = B / SW; }
        const hit = new Uint8Array(H);
        for (let yy = 4; yy < H - 4; yy++) {
          let s = 0, kk = 0;
          for (let k = 0; k < 3; k++) { const a = (m[(yy - 3) * 3 + k] + m[(yy - 2) * 3 + k] + m[(yy - 1) * 3 + k]) / 3, b = (m[(yy + 1) * 3 + k] + m[(yy + 2) * 3 + k] + m[(yy + 3) * 3 + k]) / 3; if (Math.abs(b - a) > s) { s = Math.abs(b - a); kk = k; } }
          if (s >= STEP && Math.abs(m[(yy + 1) * 3 + kk] - m[(yy - 1) * 3 + kk]) >= SHARP * s) hit[yy] = 1;
        }
        for (let yy = 2; yy < H - 2; yy++) if (hit[yy - 2] | hit[yy - 1] | hit[yy] | hit[yy + 1] | hit[yy + 2]) rows[yy]++;
      }
      let best = 0, at = 0; for (let yy = 0; yy < H; yy++) if (rows[yy] > best) { best = rows[yy]; at = yy; }
      return { frac: best / strips.length, at, strips: strips.length };
    }, [buf.toString('base64'), STEP, SHARP]);
    const ok = info.under && r.frac < WIDE;
    n++; if (!ok) fails++;
    console.log(`${ok ? 'PASS' : 'FAIL'} ${name.padEnd(16)} widest straight edge: ${(r.frac * 100).toFixed(0)}% of the strips at row ${r.at} (limit ${WIDE * 100}%)  camera y ${info.cam}, seabed ${info.ground}${info.under ? '' : ', NOT under water'}`);
  }
}
console.log(h.errors.length ? 'CONSOLE:\n' + h.errors.join('\n') : 'no console errors');
await h.browser.close();
if (fails || h.errors.length) { console.log(`${fails} of ${n} scene(s) show a hard line`); process.exit(1); }
console.log(`hardline: ALL PASS (${n} scenes)`);
