// Phase 11 task 1.1: the sea from the helm just before and just after a shift of the moving origin (origin.js), one frozen
// moment (browser, one page):
//   node --import ./tests/zone/on-index.mjs tests/region/origin-shot.mjs [outDir]   (default p3shots/region/)
// The ocean, the boat, her wakes and spray, the gusts and the weather re-centre themselves (their onShift subscribers); every
// other object in the scene and the camera are moved here by hand, as the subscribers of task 2.3 will. The water's waves,
// noise, ripples, chop, lace, rain cells and cat's-paws must not pop: the after shot must match the before shot as closely as
// two frames of the frozen scene match each other. Two controls show what a pop looks like and that this measure sees it:
// the same shift with the waves' phase term (uWavePh) held back, and with the look-only patterns' offsets (uNzO, uOrgRip,
// uSdOrg, uSdLace, uGustQ) held back.
// The before and after frames are not bit-identical even with no pop: after the shift every position is a smaller float32,
// so the glints and the finest ripples round differently. The yardstick for "invisible" is measured, not guessed: the same
// frame with only the camera moved 1 mm (a change no one can see, which re-rounds the same way). The shift must stay within
// twice that, and within 0.2% / mean 0.5 if those are larger.
// Scenes: a shift from the home origin, and one from far out (the origin first moved to 131072, -40960).
// Prints per scene: mean |difference| (0..255) and the share of pixels off by more than 8 and 24 levels; ALL PASS or FAIL.
import { open, ROOT } from '../zone/harness.mjs';
import { mkdirSync, writeFileSync } from 'fs';
const out = (process.argv[2] || `${ROOT}p3shots/region`).replace(/\/$/, '') + '/';
mkdirSync(out, { recursive: true });
const W = 960, H = 540;
const h = await open('index.html', 'play=1&hour=12', { width: W, height: H });
await h.ev(() => { const s = document.createElement('style'); s.textContent = 'body > *:not(canvas) { visibility: hidden !important; }'; document.head.appendChild(s); window.__tw.freeze = true; });
const frames = (n = 3) => h.page.evaluate((n) => new Promise((r) => { const f = (k) => (k ? requestAnimationFrame(() => f(k - 1)) : r()); f(n); }), n);

// Move the whole world by (-dx, -dz) through origin.js, doing by hand what the subscribers of task 2.3 will do.
async function shiftWorld(dx, dz, hold = '') {
  return h.ev(async ([dx, dz, hold]) => {
    const tw = window.__tw, O = await import('/origin.js'), S = tw.scene, U = tw.ocean.uniforms;
    const keep = hold ? { ph: U.uWavePh.value.slice(), nz: U.uNzO.value.slice(), q: [U.uOrgRip.value.clone(), U.uSdOrg.value.clone(), U.uSdLace.value.clone(), U.uGustQ.value.clone()] } : null;
    O.shift(dx, dz);
    let moved = 0, own = 0;
    for (const o of S.children) {
      if (o.userData.twOrigin) { own++; continue; }
      o.position.x -= dx; o.position.z -= dz; moved++;
    }
    if (tw.camera.parent !== S) { tw.camera.position.x -= dx; tw.camera.position.z -= dz; }
    S.updateMatrixWorld(true); tw.camera.updateMatrixWorld(true);
    if (hold === 'phase') for (let i = 0; i < U.uWavePh.value.length; i++) U.uWavePh.value[i] = keep.ph[i];   // the old phases: a pop
    if (hold === 'frame') { U.uNzO.value.set(keep.nz); [U.uOrgRip, U.uSdOrg, U.uSdLace, U.uGustQ].forEach((u, i) => u.value.copy(keep.q[i])); }
    return { moved, own, origin: [O.ORIGIN.x, O.ORIGIN.z] };
  }, [dx, dz, hold]);
}
// Restore what a control held back (the subscribers' values for the current origin).
async function reapply() {
  await h.ev(async () => { const O = await import('/origin.js'); O.shift(4096, 0); O.shift(-4096, 0); });   // (the ocean's own subscribers recompute; positions go and come back)
}
async function shot(name) {
  await frames(4);
  const buf = await h.page.screenshot({ path: `${out}${name}.png` });
  return buf.toString('base64');
}
// Pixel difference of two PNGs (decoded in the page): mean |d| over RGB (0..255), share of pixels with max |d| > 8 and > 24,
// over the whole frame and over the sea (the lower half).
async function diff(a, b) {
  return h.page.evaluate(async ([a, b]) => {
    const load = async (s) => { const im = await createImageBitmap(await (await fetch('data:image/png;base64,' + s)).blob()); const c = new OffscreenCanvas(im.width, im.height), x = c.getContext('2d'); x.drawImage(im, 0, 0); return x.getImageData(0, 0, im.width, im.height); };
    const A = await load(a), B = await load(b), n = A.width * A.height, half = A.width * Math.floor(A.height / 2);
    const r = { all: { mean: 0, gt8: 0, gt24: 0 }, sea: { mean: 0, gt8: 0, gt24: 0 } };
    for (let i = 0; i < n; i++) {
      const o = i * 4, d0 = Math.abs(A.data[o] - B.data[o]), d1 = Math.abs(A.data[o + 1] - B.data[o + 1]), d2 = Math.abs(A.data[o + 2] - B.data[o + 2]), m = Math.max(d0, d1, d2);
      for (const k of i >= half ? ['all', 'sea'] : ['all']) { r[k].mean += (d0 + d1 + d2) / 3; r[k].gt8 += m > 8; r[k].gt24 += m > 24; }
    }
    for (const [k, c] of [['all', n], ['sea', n - half]]) { r[k].mean /= c; r[k].gt8 = 100 * r[k].gt8 / c; r[k].gt24 = 100 * r[k].gt24 / c; }
    return r;
  }, [a, b]);
}
const fmt = (d) => `mean ${d.sea.mean.toFixed(3)}, >8: ${d.sea.gt8.toFixed(3)}%, >24: ${d.sea.gt24.toFixed(3)}% (whole frame: mean ${d.all.mean.toFixed(3)}, >8: ${d.all.gt8.toFixed(3)}%)`;

let fails = 0;
const ok = (name, cond, info = '') => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${info ? '  ' + info : ''}`); if (!cond) fails++; };
const report = {};
// The boat on the open sea, sails up in a fair breeze (the cat's-paws on), heading so that the sun's glitter is in view.
const SCENES = [
  { name: 'home', pre: null, x: 6300, z: -9800, heading: 2.6 },
  { name: 'far', pre: [131072, -40960], x: 6300, z: -9800, heading: 2.6 },
];
for (const sc of SCENES) {
  if (sc.pre) await shiftWorld(sc.pre[0], sc.pre[1]);
  await h.ev(async (sc) => {
    const tw = window.__tw, B = tw.boat, P = tw.player;
    tw.weather.force('calm', { instant: true });
    tw.state.g.time = 0.5 * 1200;
    P.setMode('helm'); B.position.set(sc.x, 0, sc.z); B.heading = sc.heading; B.speed = 0;
    for (let k = 0; k < 12; k++) { tw.advance(0.5); B.position.x = sc.x; B.position.z = sc.z; B.heading = sc.heading; B.speed = 0; }
    tw.state.g.time = 0.5 * 1200; tw.cam.reset(sc.heading); tw.cam.settle(); tw.advance(0.1); tw.state.g.time = 0.5 * 1200; tw.advance(0.05);
  }, sc);
  const O0 = await h.ev(async () => { const O = await import('/origin.js'); return [O.ORIGIN.x, O.ORIGIN.z]; });
  const a1 = await shot(`${sc.name}-before`), a2 = await shot(`${sc.name}-before-again`);
  const local = await h.ev(() => [window.__tw.boat.position.x, window.__tw.boat.position.z]);
  const { dx, dz } = await h.ev(async ([x, z]) => (await import('/origin.js')).shiftFor(x, z), local);
  const s = await shiftWorld(dx, dz);
  const b1 = await shot(`${sc.name}-after`);
  await shiftWorld(-dx, -dz); await shiftWorld(dx, dz, 'phase');
  const c1 = await shot(`${sc.name}-control-phase`);
  await reapply();
  await shiftWorld(-dx, -dz); await shiftWorld(dx, dz, 'frame');
  const c2 = await shot(`${sc.name}-control-frame`);
  await reapply();
  const b2 = await shot(`${sc.name}-after-again`);
  await shiftWorld(-dx, -dz);   // back to the before frame, then the camera alone 1 mm along x
  await h.ev(() => { const c = window.__tw.camera; c.position.x += 0.001; c.updateMatrixWorld(true); });
  const n1 = await shot(`${sc.name}-nudge-1mm`);
  await h.ev(() => { const c = window.__tw.camera; c.position.x -= 0.001; c.updateMatrixWorld(true); });
  await shiftWorld(dx, dz);
  const nudge = await diff(a1, n1);
  const floor = await diff(a1, a2), d = await diff(a1, b1), d2 = await diff(a1, b2), cp = await diff(a1, c1), cf = await diff(a1, c2);
  report[sc.name] = { origin: { before: O0, after: s.origin }, boatLocal: local, shift: [dx, dz], movedByHand: s.moved, ownSubscribers: s.own, floor, after: d, afterAgain: d2, controlPhase: cp, controlFrame: cf, nudge1mm: nudge };
  console.log(`${sc.name}: origin ${O0.join(', ')} -> ${s.origin.join(', ')}, boat at local ${local.map((v) => v.toFixed(1)).join(', ')}, shift ${dx}, ${dz}; ${s.own} scene objects re-centred by their own subscribers, ${s.moved} by hand`);
  console.log(`   frozen frame twice    ${fmt(floor)}`);
  console.log(`   before / after shift  ${fmt(d)}`);
  console.log(`   before / after (again, after the controls) ${fmt(d2)}`);
  console.log(`   camera moved 1 mm     ${fmt(nudge)}`);
  console.log(`   control, uWavePh held ${fmt(cp)}`);
  console.log(`   control, frame held   ${fmt(cf)}`);
  const lim = { gt8: Math.max(0.2, 2 * nudge.sea.gt8), mean: Math.max(0.5, 2 * nudge.sea.mean) };
  ok(`${sc.name}: no visible pop (sea: at most twice the 1 mm camera move's difference, or 0.2% / mean 0.5)`, d.sea.gt8 < lim.gt8 && d.sea.mean < lim.mean && d2.sea.gt8 < lim.gt8, `limit >8: ${lim.gt8.toFixed(3)}%, mean ${lim.mean.toFixed(3)}`);
  ok(`${sc.name}: the 1 mm move is itself small (under 2% of sea pixels off by 8)`, nudge.sea.gt8 < 2);
  ok(`${sc.name}: the controls do pop (so the measure sees one)`, cp.sea.gt8 > 5 * Math.max(0.05, d.sea.gt8) && cf.sea.gt8 > 5 * Math.max(0.05, d.sea.gt8));
  if (sc.pre) await shiftWorld(-sc.pre[0] - dx, -sc.pre[1] - dz);
  else await shiftWorld(-dx, -dz);
}
writeFileSync(`${out}origin-shot.json`, JSON.stringify(report, null, 1));
ok('no console errors', h.errors.length === 0, h.errors.slice(0, 5).join(' | '));
console.log(fails ? `${fails} FAIL` : 'ALL PASS');
await h.close();
process.exitCode = fails ? 1 : 0;
