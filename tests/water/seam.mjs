// Shallow/deep seam test: the bright rim of a shelf must not meet the deep floor behind it in a hard line.
//   node --import ./tests/zone/on-index.mjs tests/water/seam.mjs
// From the helm at the home reef wall (noon and dusk) the sea is drawn with the drop-off veil off (the seabed shaded
// exactly as before the fix) and on. For 40 px wide strips across the wall the test takes the largest change in
// luminance over 6 rows (means over the strip, so sparkle and foam do not count) in the band of rows where the wall is,
// and requires
//   1. with the veil the median change over the strips is under 75% of what it is without (the waves, foam and the
//      water's own toon bands are part of this number either way);
//   2. with the sea surface hidden (the seabed's own shading, where the seam comes from): under 50%;
//   3. the look elsewhere is kept: seen from straight above (170 m) and from the deep side, veil on and off differ by
//      less than 1/255 on average, and the shallows stay turquoise (green and blue well above red at the helm scene's
//      near shelf);
//   4. the veil map is ready, re-centres when the boat moves on, and bakes in small steps (mean step under 1 ms, under
//      3% of steps over 2 ms: the odd long one on a busy test machine is the machine).
import { open } from '../zone/harness.mjs';
import { place } from './seam-shots.mjs';
const h = await open('index.html', 'play=1&hour=12', { width: 1280, height: 720 });
await h.ev(() => { const s = document.createElement('style'); s.textContent = 'body > *:not(canvas) { visibility: hidden !important; }'; document.head.appendChild(s); window.__tw.freeze = true; });
let fails = 0;
const ok = (name, cond, detail = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (detail ? '  ' + detail : '')); if (!cond) fails++; };
const set = (veil, water) => h.ev(async ([veil, water]) => {
  const { SHARED } = await import('/shared.js'); if (window.__vz === undefined || SHARED.veilRect.value.z > 0) window.__vz = SHARED.veilRect.value.z;
  SHARED.veilRect.value.z = veil ? window.__vz : 0;
  window.__tw.scene.traverse((o) => { if (o.material && o.material.uniforms && o.material.uniforms.uDepthRect) o.visible = water; });
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r))));
}, [veil, water]);
const pixels = async () => { const buf = await h.page.screenshot(); return h.ev(async (b64) => {
  const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
  return Array.from(g.getImageData(0, 0, 1280, 720).data);
}, buf.toString('base64')); };
const lum = (p, x, y) => { const k = (y * 1280 + x) * 4; return 0.2126 * p[k] + 0.7152 * p[k + 1] + 0.0722 * p[k + 2]; };
// Per 40 px wide strip: the largest change in luminance over 6 rows, each value a mean over the strip's width and 5 rows
// (so sparkle, foam flecks and coral heads do not count; a hard edge still does, a gradual fade does not), between rows
// 360 and 620: the wall runs from the left edge at about row 545 up to the boat.
const jumps = (p) => {
  const out = [];
  for (let x0 = 40; x0 <= 520; x0 += 40) {
    const prof = [];
    for (let y = 360; y <= 620; y++) { let v = 0; for (let yy = y - 2; yy <= y + 2; yy++) for (let x = x0; x < x0 + 40; x += 2) v += lum(p, x, yy); prof.push(v / 100); }
    let m = 0; for (let i = 6; i < prof.length; i++) m = Math.max(m, Math.abs(prof[i] - prof[i - 6]));
    out.push(m);
  }
  return out.sort((a, b) => a - b);
};
const median = (a) => a[a.length >> 1];
for (const [tn, hour] of [['noon', 12], ['dusk', 19.4]]) {
  await place(h, { x: 14, z: -88, h: 2.3 }, hour);
  for (const water of [true, false]) {
    await set(false, water); const off = jumps(await pixels());
    await set(true, water); const pOn = await pixels(), on = jumps(pOn);
    const a = median(off), b = median(on), share = water ? 0.75 : 0.5;
    ok(`${tn}, ${water ? 'with the sea surface' : 'seabed alone'}: the line across the reef wall is blended (median change over 6 rows ${b.toFixed(1)}; without the veil ${a.toFixed(1)}; must be under ${Math.round(share * 100)}% of it)`, b <= a * share, `worst strip ${on[on.length - 1].toFixed(1)} (was ${off[off.length - 1].toFixed(1)})`);
    if (water && tn === 'noon') {   // the near shelf (lower right of the picture, left of the dock) is still turquoise shallows
      let r = 0, g = 0, bl = 0, n = 0; for (let y = 600; y < 700; y += 4) for (let x = 500; x < 900; x += 4) { const k = (y * 1280 + x) * 4; r += pOn[k]; g += pOn[k + 1]; bl += pOn[k + 2]; n++; }
      ok('the near shelf is still turquoise shallows', g / n > r / n + 25 && bl / n > r / n + 10 && g / n > 150, `mean rgb ${(r / n).toFixed(0)}, ${(g / n).toFixed(0)}, ${(bl / n).toFixed(0)}`);
    }
  }
  await set(true, true);
}
for (const [name, a] of [['from straight above the wall (170 m)', { x: 60, z: -130, h: 2.3, cam: [170, 1, 0, 1] }], ['from the deep side, looking at the island', { x: 110, z: -190, h: 2.3 + Math.PI }]]) {
  await place(h, a, 12);
  await set(false, true); const p0 = await pixels(); await set(true, true); const p1 = await pixels();
  let d = 0; for (let k = 0; k < p0.length; k += 4) d += Math.abs(p0[k] - p1[k]) + Math.abs(p0[k + 1] - p1[k + 1]) + Math.abs(p0[k + 2] - p1[k + 2]);
  d /= p0.length / 4 * 3;
  ok(`look kept ${name}: veil on and off differ by ${d.toFixed(3)} of 255 on average (limit 1)`, d < 1);
}
// the map: ready, centred near the focus, and re-baked inside its budget when the boat moves on
const bake = await h.ev(async () => {
  const tw = window.__tw, V = tw.world.stats.tiles.veil, B = tw.boat, { SHARED } = await import('/shared.js');
  V.maxMs = 0; V.steps = 0; V.slowSteps = 0; V.stepMs = 0; const b0 = V.bakes;
  B.position.set(900, 0, 900); let frames = 0, worst = 0;
  for (; frames < 2000 && V.bakes === b0; frames++) { tw.advance(1 / 60); B.position.set(900, 0, 900); B.speed = 0; worst = Math.max(worst, V.ms); }
  return { frames, bakes: V.bakes - b0, steps: V.steps, slowSteps: V.slowSteps, meanStepMs: +(V.stepMs / V.steps).toFixed(3), maxStepMs: +V.maxMs.toFixed(2), worstFrameMs: +worst.toFixed(2), rect: SHARED.veilRect.value.toArray(), cx: V.cx, cz: V.cz };
});
ok('the veil map re-centres on the boat after a move, a few rows per frame', bake.bakes >= 1 && Math.abs(bake.cx - 900) <= 6 && Math.abs(bake.cz - 900) <= 6 && bake.rect[2] > 0 && bake.frames > 10, JSON.stringify(bake));
ok('baking runs in small steps (mean under 1 ms, under 3% over 2 ms)', bake.meanStepMs < 1 && bake.slowSteps <= bake.steps * 0.03, `${bake.steps} steps, mean ${bake.meanStepMs} ms, ${bake.slowSteps} over 2 ms, longest ${bake.maxStepMs} ms`);
console.log(h.errors.length ? h.errors.join('\n') : 'no console errors');
await h.close();
if (fails || h.errors.length) { console.log(`${fails} check(s) failed`); process.exit(1); }
console.log('seam: all checks pass');
