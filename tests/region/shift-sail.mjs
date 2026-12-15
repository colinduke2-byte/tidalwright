// Phase 11 task 2.3: 30 s of sailing across a shift of the moving origin with the main loop's switch on (browser, one page):
//   node --import ./tests/zone/on-index.mjs tests/region/shift-sail.mjs [outDir]   (default p3shots/region/)
// The page goes to a test region of open sea (region.js setRegion, as the loader does), turns origin.js AUTO_SHIFT on (the
// region loader's job in 2.1; off by default) and sails the boat east from local x 6110 m in a breeze, so that index.html's
// step calls maybeShift and the origin moves 4096 m under her a few seconds in. The run is 30 s of game time in 1/30 s steps.
// Checks: the origin moved exactly once, by (8192, 0) (origin.js: the nearest multiple of 4096 once past 6144), and only past
// local x 6144; the boat's and the camera's step in the
// frame of the shift (the shift taken out) is like the steps before and after it (no jump); the frames drawn either side of
// the shift differ no more than neighbouring frames do (mean |difference| at most 1.5 times the largest neighbouring pair,
// plus 0.5 levels); and the page logs no error.
// Prints `ALL PASS` or FAIL lines (exit 1).
import { open, ROOT } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
const out = (process.argv[2] || `${ROOT}p3shots/region`).replace(/\/$/, '') + '/';
mkdirSync(out, { recursive: true });

let fails = 0;
const ok = (name, cond, info = '') => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${info ? '  ' + info : ''}`); if (!cond) fails++; };

const W = 480, H = 270;
const h = await open('index.html', 'play=1&hour=12', { width: W, height: H });
await h.ev(() => { const s = document.createElement('style'); s.textContent = 'body > *:not(canvas) { visibility: hidden !important; }'; document.head.appendChild(s);
  window.__tw.freeze = true; window.__tw.noRender = true; });
const setup = await h.ev(async () => {
  const tw = window.__tw, B = tw.boat, P = tw.player, O = await import('/origin.js'), Rg = await import('/region.js'), HOME = Rg.current();
  Rg.setRegion({ id: 'shift-sail', name: 'A test sea', version: 1, at: { x: 98304, z: -40960 }, half: 8000,
    atlas: { islands: [], zones: [], climate: HOME.atlas.climate, wrecks: [] }, kinds: {}, seabed: null, look: null, life: null, people: null,
    story: null, discs: null, recipes: null, approaches: [], systems: async () => ({ install: () => ({ update() {}, hide() {}, dispose() {} }) }), warm: () => [] });
  tw.weather.force('breezy', { instant: true });
  P.setMode('helm'); B.position.set(6110, 0, -300); B.heading = Math.PI / 2; B.speed = 4.5;
  tw.cam.reset(Math.PI / 2); tw.cam.settle(); tw.advance(0.5);
  B.position.set(6110, B.position.y, -300); B.heading = Math.PI / 2; B.speed = Math.max(B.speed, 4.5);
  O.AUTO_SHIFT.on = true;
  window.__sail = { O, log: [], T: 0 };
  return { on: O.AUTO_SHIFT.on, origin: [O.ORIGIN.x, O.ORIGIN.z], net: tw.net.mode };
});
console.log('set-up:', JSON.stringify(setup));

// One 1/30 s step; returns the boat, the camera and the origin after it.
const stepOne = () => h.ev(() => {
  const tw = window.__tw, S = window.__sail; tw.advance(1 / 30); S.T += 1 / 30;
  const r = { T: S.T, bx: tw.boat.position.x, bz: tw.boat.position.z, cx: tw.camera.position.x, cz: tw.camera.position.z, ox: S.O.ORIGIN.x, oz: S.O.ORIGIN.z, seq: S.O.ORIGIN.seq };
  S.log.push(r); return r;
});
const shotNow = async () => {
  await h.ev(() => { window.__tw.noRender = false; });
  await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const b = (await h.page.screenshot()).toString('base64');
  await h.ev(() => { window.__tw.noRender = true; });
  return b;
};
const diff = (a, b) => h.page.evaluate(async ([a, b]) => {
  const load = async (s) => { const im = await createImageBitmap(await (await fetch('data:image/png;base64,' + s)).blob()); const c = new OffscreenCanvas(im.width, im.height), x = c.getContext('2d'); x.drawImage(im, 0, 0); return x.getImageData(0, 0, im.width, im.height); };
  const A = await load(a), B = await load(b); let m = 0; const n = A.width * A.height;
  for (let i = 0; i < n; i++) { const o = i * 4; m += (Math.abs(A.data[o] - B.data[o]) + Math.abs(A.data[o + 1] - B.data[o + 1]) + Math.abs(A.data[o + 2] - B.data[o + 2])) / 3; }
  return m / n;
}, [a, b]);

const frames = [];   // { i (step), seq, png }
let shiftAt = -1, crossX = null;
for (let i = 0; i < 900; i++) {
  const r = await stepOne();
  if (shiftAt < 0 && r.seq > 0) { shiftAt = i; }
  // draw every step from about 1.5 s before the crossing to 0.5 s after the shift
  const near = shiftAt < 0 ? r.bx > 6144 - 9 : i - shiftAt < 15;
  if (near) frames.push({ i, seq: r.seq, png: await shotNow() });
}
const log = await h.ev(() => window.__sail.log);
const shifts = [];
for (let i = 1; i < log.length; i++) if (log[i].seq !== log[i - 1].seq) shifts.push({ i, d: [log[i].ox - log[i - 1].ox, log[i].oz - log[i - 1].oz], from: log[i - 1].bx });
crossX = shifts.length ? shifts[0].from : null;
ok('the origin moved once, by (8192, 0) (the nearest multiple of 4096), past local x 6144', shifts.length === 1 && shifts[0].d[0] === 8192 && shifts[0].d[1] === 0 && crossX > 6144 - 0.5,
  JSON.stringify(shifts) + ` boat end x ${log.at(-1).bx.toFixed(1)}, origin ${log.at(-1).ox}`);
if (shifts.length) {
  const k = shifts[0].i;
  // steps in global terms (local + origin)
  const stepAt = (j, a, b) => Math.hypot((log[j][a] + log[j].ox) - (log[j - 1][a] + log[j - 1].ox), (log[j][b] + log[j].oz) - (log[j - 1][b] + log[j - 1].oz));
  const around = (a, b) => { const L = []; for (let j = Math.max(1, k - 10); j < Math.min(log.length, k + 10); j++) if (j !== k) L.push(stepAt(j, a, b)); return { at: stepAt(k, a, b), max: Math.max(...L), min: Math.min(...L) }; };
  const bs = around('bx', 'bz'), cs = around('cx', 'cz');
  ok('the boat does not jump in the frame of the shift', bs.at <= bs.max * 1.2 + 0.01, `step ${bs.at.toFixed(4)} m, neighbours ${bs.min.toFixed(4)}..${bs.max.toFixed(4)} m`);
  ok('the camera does not jump in the frame of the shift', cs.at <= cs.max * 1.2 + 0.02, `step ${cs.at.toFixed(4)} m, neighbours ${cs.min.toFixed(4)}..${cs.max.toFixed(4)} m`);
  const fi = frames.findIndex((f) => f.seq > 0);
  if (fi > 0) {
    const pairs = [];
    for (let j = Math.max(1, fi - 6); j < Math.min(frames.length, fi + 6); j++) pairs.push({ j, across: j === fi, d: await diff(frames[j - 1].png, frames[j].png) });
    const across = pairs.find((p) => p.across), others = pairs.filter((p) => !p.across).map((p) => p.d);
    const lim = 1.5 * Math.max(...others) + 0.5;
    ok('the frames either side of the shift differ no more than neighbouring frames', across.d <= lim,
      `across ${across.d.toFixed(3)}, neighbours ${Math.min(...others).toFixed(3)}..${Math.max(...others).toFixed(3)} (limit ${lim.toFixed(3)})`);
    const { writeFileSync } = await import('fs');
    writeFileSync(`${out}shift-sail-before.png`, Buffer.from(frames[fi - 1].png, 'base64'));
    writeFileSync(`${out}shift-sail-after.png`, Buffer.from(frames[fi].png, 'base64'));
  } else ok('frames were drawn either side of the shift', false, `${frames.length} frames`);
}
ok('30 s sailed', log.length === 900 && Math.abs(log.at(-1).T - 30) < 1e-6, `${log.length} steps`);
ok('no console errors', h.errors.length === 0, h.errors.slice(0, 5).join(' | '));
await h.close();
console.log(fails ? `${fails} FAIL` : 'ALL PASS');
process.exitCode = fails ? 1 : 0;
