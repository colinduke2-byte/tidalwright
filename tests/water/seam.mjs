// Shallow/deep seam test: the bright rim of a shelf must not meet the deep floor behind it in a hard line.
//   node --import ./tests/zone/on-index.mjs tests/water/seam.mjs [noon|dusk|above|deep|map]   (no word: all of them; one part each on a slow machine)
// From the helm at the home reef wall (noon and dusk) the sea is drawn with the drop-off veil off (the seabed shaded
// exactly as before the fix) and on. For 40 px wide strips across the wall the test takes the largest change in
// luminance over 6 rows (means over the strip, so sparkle does not count; foam pixels, bright and pale, are left out of
// the means) within 20 rows of the wall (found per strip as the largest change in the seabed's own shading without the
// veil: the wall runs from the left edge at about row 545 up to the boat), and requires
//   1. see-through water (post.refract = false, the fallback without the copy of the scene: the seabed's own water tint,
//      where the seam comes from, and the veil laid on it): with the veil the median change over the strips is under 75%
//      of what it is without (the waves and the water's own toon bands are part of this number either way);
//   2. the same with the sea surface hidden (the seabed's own shading): under 50%;
//   3. refracting water (the game's look: the seabed is drawn bare and the water tints it by the water really crossed,
//      easing the step over its blurred depth, ocean.js): the line is under 75% of the see-through water's without the
//      veil (the bar check 1 sets for the veil), and the veil is not laid on the seabed a second time (veil on and off
//      differ by less than 1/255 on average: before, it darkened a band along the wall by a tenth);
//   4. the look elsewhere is kept: seen from straight above (170 m) and from the deep side, veil on and off differ by
//      less than 1/255 on average (see-through water, where the veil is drawn), and the shallows stay turquoise (green
//      and blue well above red at the helm scene's near shelf, refracting water);
//   5. the veil map is ready, re-centres when the boat moves on, and bakes in small steps (mean step under 1 ms, under
//      3% of steps over 2 ms: the odd long one on a busy test machine is the machine).
// (Until the water refracted, checks 1 and 2 ran on the game's look and no strip window or foam rule was needed: the sea
// surface pass's foam and the dusk sky's reflection above the wall now swamp a measure over the whole band of rows.)
import { open } from '../zone/harness.mjs';
import { place } from './seam-shots.mjs';
const PARTS = ['noon', 'dusk', 'above', 'deep', 'map'], part = process.argv[2] || '', want = (p) => !part || part === p;
if (part && !PARTS.includes(part)) { console.log(`no part "${part}": ${PARTS.join(', ')}`); process.exit(1); }
const h = await open('index.html', 'play=1&hour=12', { width: 1280, height: 720 });
await h.ev(() => { const s = document.createElement('style'); s.textContent = 'body > *:not(canvas) { visibility: hidden !important; }'; document.head.appendChild(s); window.__tw.freeze = true; });
let fails = 0;
const ok = (name, cond, detail = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (detail ? '  ' + detail : '')); if (!cond) fails++; };
const set = (veil, water, refract = true) => h.ev(async ([veil, water, refract]) => {
  window.__tw.post.refract = refract;
  const { SHARED } = await import('/shared.js'); if (window.__vz === undefined || SHARED.veilRect.value.z > 0) window.__vz = SHARED.veilRect.value.z;
  SHARED.veilRect.value.z = veil ? window.__vz : 0;
  window.__tw.scene.traverse((o) => { if (o.material && o.material.uniforms && o.material.uniforms.uDepthRect) o.visible = water; });
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r))));
}, [veil, water, refract]);
const pixels = async () => { const buf = await h.page.screenshot(); return h.ev(async (b64) => {
  const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
  return Array.from(g.getImageData(0, 0, 1280, 720).data);
}, buf.toString('base64')); };
const lum = (p, x, y) => { const k = (y * 1280 + x) * 4; return 0.2126 * p[k] + 0.7152 * p[k + 1] + 0.0722 * p[k + 2]; };
const foam = (p, x, y) => { const k = (y * 1280 + x) * 4, mn = Math.min(p[k], p[k + 1], p[k + 2]), mx = Math.max(p[k], p[k + 1], p[k + 2]); return mn > 150 && (mx - mn) / mx < 0.35; };
// Per 40 px wide strip (x from 40 to 560), for rows 360 to 620: the change in luminance over 6 rows, each value a mean over
// the strip's width and 5 rows (so sparkle and coral heads do not count; a hard edge still does, a gradual fade does not)
const X0 = []; for (let x0 = 40; x0 <= 520; x0 += 40) X0.push(x0);
const steps = (p, noFoam) => X0.map((x0) => {
  const prof = [];
  for (let y = 360; y <= 620; y++) { let v = 0, n = 0; for (let yy = y - 2; yy <= y + 2; yy++) for (let x = x0; x < x0 + 40; x += 2) if (!noFoam || !foam(p, x, yy)) { v += lum(p, x, yy); n++; } prof.push(n > 10 ? v / n : NaN); }
  return prof.map((v, i) => (i < 6 || Number.isNaN(v) || Number.isNaN(prof[i - 6]) ? 0 : Math.abs(v - prof[i - 6])));
});
const wallRows = (p) => steps(p, false).map((d) => d.indexOf(Math.max(...d)));
const jumps = (p, wall) => steps(p, true).map((d, s) => Math.max(...d.slice(Math.max(0, wall[s] - 20), wall[s] + 21)));
const median = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];
const meanDiff = (p0, p1) => { let d = 0; for (let k = 0; k < p0.length; k += 4) d += Math.abs(p0[k] - p1[k]) + Math.abs(p0[k + 1] - p1[k + 1]) + Math.abs(p0[k + 2] - p1[k + 2]); return d / (p0.length / 4 * 3); };
for (const [tn, hour] of [['noon', 12], ['dusk', 19.4]]) {
  if (!want(tn)) continue;
  await place(h, { x: 14, z: -88, h: 2.3 }, hour);
  await set(false, false, false); const bedOff = await pixels(), wall = wallRows(bedOff);
  const seeThroughOff = {};
  for (const water of [true, false]) {
    const off = water ? jumps(await (set(false, true, false).then(pixels)), wall) : jumps(bedOff, wall);
    await set(true, water, false); const on = jumps(await pixels(), wall);
    const a = median(off), b = median(on), share = water ? 0.75 : 0.5;
    if (water) seeThroughOff.a = a;
    ok(`${tn}, see-through water, ${water ? 'with the sea surface' : 'seabed alone'}: the line across the reef wall is blended (median change over 6 rows ${b.toFixed(1)}; without the veil ${a.toFixed(1)}; must be under ${Math.round(share * 100)}% of it)`, b <= a * share, `worst strip ${Math.max(...on).toFixed(1)} (was ${Math.max(...off).toFixed(1)})`);
  }
  await set(false, true); const pR0 = await pixels(); await set(true, true); const pOn = await pixels(), r = median(jumps(pOn, wall));
  ok(`${tn}, refracting water: the line across the reef wall is blended (median change over 6 rows ${r.toFixed(1)}; see-through water without the veil ${seeThroughOff.a.toFixed(1)}; must be under 75% of it)`, r <= seeThroughOff.a * 0.75);
  const dv = meanDiff(pR0, pOn);
  ok(`${tn}, refracting water: the veil is not laid on the seabed a second time (veil on and off differ by ${dv.toFixed(3)} of 255 on average, limit 1)`, dv < 1);
  if (tn === 'noon') {   // the near shelf (lower right of the picture, left of the dock) is still turquoise shallows
    let r = 0, g = 0, bl = 0, n = 0; for (let y = 600; y < 700; y += 4) for (let x = 500; x < 900; x += 4) { const k = (y * 1280 + x) * 4; r += pOn[k]; g += pOn[k + 1]; bl += pOn[k + 2]; n++; }
    ok('the near shelf is still turquoise shallows', g / n > r / n + 25 && bl / n > r / n + 10 && g / n > 150, `mean rgb ${(r / n).toFixed(0)}, ${(g / n).toFixed(0)}, ${(bl / n).toFixed(0)}`);
  }
}
for (const [name, a] of [['from straight above the wall (170 m)', { x: 60, z: -130, h: 2.3, cam: [170, 1, 0, 1] }], ['from the deep side, looking at the island', { x: 110, z: -190, h: 2.3 + Math.PI }]]) {
  if (!want(name.startsWith('from straight') ? 'above' : 'deep')) continue;
  await place(h, a, 12);
  await set(false, true, false); const p0 = await pixels(); await set(true, true, false); const p1 = await pixels();   // (see-through water: the veil is drawn there)
  const d = meanDiff(p0, p1);
  ok(`look kept ${name}, see-through water: veil on and off differ by ${d.toFixed(3)} of 255 on average (limit 1)`, d < 1);
}
// the map: ready, centred near the focus, and re-baked inside its budget when the boat moves on
if (want('map')) {
const bake = await h.ev(async () => {
  const tw = window.__tw, V = tw.world.stats.tiles.veil, B = tw.boat, { SHARED } = await import('/shared.js');
  V.maxMs = 0; V.steps = 0; V.slowSteps = 0; V.stepMs = 0; const b0 = V.bakes;
  B.position.set(900, 0, 900); let frames = 0, worst = 0;
  for (; frames < 2000 && V.bakes === b0; frames++) { tw.advance(1 / 60); B.position.set(900, 0, 900); B.speed = 0; worst = Math.max(worst, V.ms); }
  return { frames, bakes: V.bakes - b0, steps: V.steps, slowSteps: V.slowSteps, meanStepMs: +(V.stepMs / V.steps).toFixed(3), maxStepMs: +V.maxMs.toFixed(2), worstFrameMs: +worst.toFixed(2), rect: SHARED.veilRect.value.toArray(), cx: V.cx, cz: V.cz };
});
ok('the veil map re-centres on the boat after a move, a few rows per frame', bake.bakes >= 1 && Math.abs(bake.cx - 900) <= 6 && Math.abs(bake.cz - 900) <= 6 && bake.rect[2] > 0 && bake.frames > 10, JSON.stringify(bake));
ok('baking runs in small steps (mean under 1 ms, under 3% over 2 ms)', bake.meanStepMs < 1 && bake.slowSteps <= bake.steps * 0.03, `${bake.steps} steps, mean ${bake.meanStepMs} ms, ${bake.slowSteps} over 2 ms, longest ${bake.maxStepMs} ms`);
}
console.log(h.errors.length ? h.errors.join('\n') : 'no console errors');
await h.close();
if (fails || h.errors.length) { console.log(`${fails} check(s) failed`); process.exit(1); }
console.log(part ? `seam, ${part} only: pass` : 'seam: all checks pass');
