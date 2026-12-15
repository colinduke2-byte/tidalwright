// Phase 11 task 1.1: the sea from the helm just before and just after a shift of the moving origin (origin.js), one frozen
// moment (browser, one page):
//   node --import ./tests/zone/on-index.mjs tests/region/origin-shot.mjs [outDir]   (default p3shots/region/)
// Every system re-centres itself (its onShift subscriber; task 2.3 added the rest: camera, player, sky, life...), and then one
// step of 0.1 ms runs, as in the game, where the shift comes at the top of a step: what is placed every frame (the sun's light
// and its shadow box, the stars, the birds) is placed then. The before frames get the same tiny step. The water's waves,
// noise, ripples, chop, lace, rain cells and cat's-paws must not pop: the after shot must match the before shot as closely as
// two frames of the frozen scene match each other. Two controls show what a pop looks like and that this measure sees it:
// the same shift with the waves' phase term (uWavePh) held back, and with the look-only patterns' offsets (uNzO, uOrgRip,
// uSdOrg, uSdLace, uGustQ) held back.
// The before and after frames are not bit-identical even with no pop: after the shift every position is a smaller float32,
// so the glints and the finest ripples round differently. The yardstick for "invisible" is measured, not guessed: the same
// frame with only the camera moved 1 mm (a change no one can see, which re-rounds the same way). The shift must stay within
// twice that, and within 0.2% / mean 0.5 if those are larger.
// Scenes: a shift from the origin at 0, and one from far out (the origin first moved to 131072, -40960), both in a test region.
// "Sea" is the lower half of the frame less the boat and the player (and their shadows): those pixels are found by drawing
// the frame once with both hidden. The deck under the helm camera is a float32 surface that re-rounds where it lies after a
// shift (shadow-map speckle at local 6300 against 1900), which is not the water popping; the whole-frame numbers still
// count it.
// Prints per scene: mean |difference| (0..255) and the share of pixels off by more than 8 and 24 levels; ALL PASS or FAIL.
import { open, ROOT } from '../zone/harness.mjs';
import { mkdirSync, writeFileSync } from 'fs';
const out = (process.argv[2] || `${ROOT}p3shots/region`).replace(/\/$/, '') + '/';
mkdirSync(out, { recursive: true });
const W = 960, H = 540;
const h = await open('index.html', 'play=1&hour=12', { width: W, height: H });
await h.ev(() => { const s = document.createElement('style'); s.textContent = 'body > *:not(canvas) { visibility: hidden !important; }'; document.head.appendChild(s); window.__tw.freeze = true; });
// A test region of open sea first (region.js setRegion, as the region loader does before the origin ever moves: the home sea
// never shifts, and away from home its islands and modules step aside), so that what the shots compare is the sea itself.
await h.ev(async () => {
  const Rg = await import('/region.js'), HOME = Rg.current();
  Rg.setRegion({ id: 'origin-shot', name: 'A test sea', version: 1, at: { x: 98304, z: -40960 }, half: 8000,
    atlas: { islands: [], zones: [], climate: HOME.atlas.climate, wrecks: [] }, kinds: {}, seabed: null, look: null, life: null, people: null,
    story: null, discs: null, recipes: null, approaches: [], systems: async () => ({ install: () => ({ update() {}, hide() {}, dispose() {} }) }), warm: () => [] });
});
const frames = (n = 3) => h.page.evaluate((n) => new Promise((r) => { const f = (k) => (k ? requestAnimationFrame(() => f(k - 1)) : r()); f(n); }), n);

// Move the whole world by (-dx, -dz) through origin.js (its subscribers do the moving).
async function shiftWorld(dx, dz, hold = '') {
  return h.ev(async ([dx, dz, hold]) => {
    const tw = window.__tw, O = await import('/origin.js'), S = tw.scene, U = tw.ocean.uniforms;
    const keep = hold ? { ph: U.uWavePh.value.slice(), nz: U.uNzO.value.slice(), q: [U.uOrgRip.value.clone(), U.uSdOrg.value.clone(), U.uSdLace.value.clone(), U.uGustQ.value.clone()] } : null;
    O.shift(dx, dz);
    const own = O.shiftSubscribers().length;
    tw.advance(1e-4, 1e-4);   // the rest of the step the shift came in (see the top)
    S.updateMatrixWorld(true); tw.camera.updateMatrixWorld(true);
    if (hold === 'phase') for (let i = 0; i < U.uWavePh.value.length; i++) U.uWavePh.value[i] = keep.ph[i];   // the old phases: a pop
    if (hold === 'frame') { U.uNzO.value.set(keep.nz); [U.uOrgRip, U.uSdOrg, U.uSdLace, U.uGustQ].forEach((u, i) => u.value.copy(keep.q[i])); }
    return { own, origin: [O.ORIGIN.x, O.ORIGIN.z] };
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
async function diff(a, b, mask = null) {
  return h.page.evaluate(async ([a, b, mask]) => {
    const load = async (s) => { const im = await createImageBitmap(await (await fetch('data:image/png;base64,' + s)).blob()); const c = new OffscreenCanvas(im.width, im.height), x = c.getContext('2d'); x.drawImage(im, 0, 0); return x.getImageData(0, 0, im.width, im.height); };
    const A = await load(a), B = await load(b), n = A.width * A.height, half = A.width * Math.floor(A.height / 2);
    // the mask: pixels where the frame with the boat and the player hidden differs from the before frame, grown by 3 px
    let M = null, seaN = n - half;
    if (mask) {
      const K = await load(mask), w = A.width, hh = A.height, m0 = new Uint8Array(n); M = new Uint8Array(n);
      for (let i = 0; i < n; i++) { const o = i * 4; m0[i] = Math.max(Math.abs(A.data[o] - K.data[o]), Math.abs(A.data[o + 1] - K.data[o + 1]), Math.abs(A.data[o + 2] - K.data[o + 2])) > 8; }
      for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) if (m0[y * w + x]) for (let v = -3; v <= 3; v++) for (let u = -3; u <= 3; u++) { const X = x + u, Y = y + v; if (X >= 0 && Y >= 0 && X < w && Y < hh) M[Y * w + X] = 1; }
      for (let i = half; i < n; i++) seaN -= M[i];
    }
    const r = { all: { mean: 0, gt8: 0, gt24: 0 }, sea: { mean: 0, gt8: 0, gt24: 0 } };
    for (let i = 0; i < n; i++) {
      if (M && i >= half && M[i]) continue;
      const o = i * 4, d0 = Math.abs(A.data[o] - B.data[o]), d1 = Math.abs(A.data[o + 1] - B.data[o + 1]), d2 = Math.abs(A.data[o + 2] - B.data[o + 2]), m = Math.max(d0, d1, d2);
      for (const k of i >= half ? ['all', 'sea'] : ['all']) { r[k].mean += (d0 + d1 + d2) / 3; r[k].gt8 += m > 8; r[k].gt24 += m > 24; }
    }
    r.seaPx = seaN;
    for (const [k, c] of [['all', n], ['sea', seaN]]) { r[k].mean /= c; r[k].gt8 = 100 * r[k].gt8 / c; r[k].gt24 = 100 * r[k].gt24 / c; }
    return r;
  }, [a, b, mask]);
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
    tw.advance(1e-4, 1e-4);   // the same tiny step the after frames get
  }, sc);
  const O0 = await h.ev(async () => { const O = await import('/origin.js'); return [O.ORIGIN.x, O.ORIGIN.z]; });
  const a1 = await shot(`${sc.name}-before`), a2 = await shot(`${sc.name}-before-again`);
  const hideBoat = (v) => h.ev((v) => { const tw = window.__tw; tw.boat.group.visible = v; tw.player.model.visible = v; }, v);
  await hideBoat(false); const mk = await shot(`${sc.name}-mask`); await hideBoat(true);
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
  const nudge = await diff(a1, n1, mk);
  const floor = await diff(a1, a2, mk), d = await diff(a1, b1, mk), d2 = await diff(a1, b2, mk), cp = await diff(a1, c1, mk), cf = await diff(a1, c2, mk);
  report[sc.name] = { origin: { before: O0, after: s.origin }, boatLocal: local, shift: [dx, dz], subscribers: s.own, floor, after: d, afterAgain: d2, controlPhase: cp, controlFrame: cf, nudge1mm: nudge };
  console.log(`${sc.name}: origin ${O0.join(', ')} -> ${s.origin.join(', ')}, boat at local ${local.map((v) => v.toFixed(1)).join(', ')}, shift ${dx}, ${dz}; ${s.own} shift subscribers, sea pixels compared ${d.seaPx}`);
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
