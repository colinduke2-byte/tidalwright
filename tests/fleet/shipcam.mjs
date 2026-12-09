// A ship's own helm camera (camera.js shipCam, ship.js RIG[tier].shipCam, today only the brigantine's), in the real page:
//   node --import ./tests/zone/on-index.mjs tests/fleet/shipcam.mjs [--write=<file>] [--shots=<dir>]
// Every boat is sailed from the same spot at her helm, with the zoom at its default, nearest and farthest; the camera's
// distance, pitch and place in the boat's frame are read. Tiers 0 to 11 must match tests/fleet/shipcam-base.json exactly
// (written with --write on the code before the ship camera: the chase camera every other boat has is not to change), and
// the brigantine's helm view must sit further back and higher. Aboard her on foot (the walk camera) and in the dive view
// (Space) she matches the old numbers too. Taking and leaving her helm, the view blends in and out with the helm-to-deck blend
// every boat has: no bigger jump between two frames than that blend makes on its own.
// --shots: pictures of her under sail from the helm view at the zoom's default, nearest and farthest (helm, helm-near,
// helm-far .png; run it on the old code for the "before").
import { open, ROOT } from '../zone/harness.mjs';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'fs';
const arg = (k) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || '').slice(k.length + 3);
const WRITE = arg('write'), SHOTS = arg('shots');
let fails = 0;
const check = (ok, text, extra) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}${!ok && extra !== undefined ? ' ' + JSON.stringify(extra) : ''}`); if (!ok) fails++; };
const h = await open('index.html', 'play=1&hour=11&mute=1', { width: 1280, height: 720 });
h.page.setDefaultTimeout(600000);
const q = (fn, a) => h.page.evaluate(fn, a);
await q(() => { window.__tw.noRender = true; window.__tw.freeze = true; });
const tiers = await q(async () => (await import('/shipyard.js')).TIERS.length);
const brig = await q(async () => (await import('/shipyard.js')).tierOf('brig'));

// one boat: sailed at her helm (zoom 1.5, then 0.45 and 2.4), the dive view, and (the brigantine) on foot on her deck
const run = (t, walk) => q(async ([t, walk]) => {
  const tw = window.__tw, { boat, camera, cam, player, yard, state } = tw;
  yard.preview({ tier: t, owned: [0, t], up: {}, look: {}, paid: {}, name: '', cloth: 0 });
  tw.weather.force('breezy', { instant: true }); state.g.time = 11 * 50; tw.keys.clear();
  if (tw.rowing.out) tw.rowing.toggle(0);
  player.setMode('helm'); boat.position.set(160, 0, -260); boat.heading = 2.2; boat.speed = 0; boat.autoTrim = true;
  tw.advance(1 / 30);   // (index.html hands the camera the boat's size and ship view in its UI pass, once per advance)
  cam.zoom = 1.5; cam.diveView = false; cam.orbit = 0; cam.reset && cam.reset(boat.heading); cam.settle(); tw.advance(8);
  const r6 = (x) => Math.round(x * 1e6) / 1e6;
  const snap = () => { const h = boat.heading, c = Math.cos(h), s = Math.sin(h), dx = camera.position.x - boat.position.x, dz = camera.position.z - boat.position.z;
    return { dist: r6(cam.distance), pitch: r6(cam.pitch), side: r6(dx * c - dz * s), back: r6(-(dx * s + dz * c)), y: r6(camera.position.y - boat.position.y) }; };
  const o = { helm: snap() };
  cam.zoom = 0.45; tw.advance(3); o.near = snap();
  cam.zoom = 2.4; tw.advance(3); o.far = snap();
  cam.zoom = 1.5; cam.diveView = true; tw.advance(4); o.dive = snap(); cam.diveView = false; tw.advance(4);
  o.shipMix = cam.shipMix ?? 0;
  if (walk) {
    // leave her helm: the view must ease out with no jump; walk forward of the doghouse; take the helm again
    const step = []; let last = camera.position.clone();
    player.setMode('crew'); for (let i = 0; i < 90; i++) { tw.advance(1 / 30); step.push(camera.position.distanceTo(last) - Math.abs(boat.speed) / 30); last.copy(camera.position); }
    tw.crew.standAt(0.6, 6.5); tw.advance(3); o.walk = snap(); o.walkMix = cam.shipMix ?? 0;
    player.setMode('helm'); last = camera.position.clone();
    for (let i = 0; i < 120; i++) { tw.advance(1 / 30); step.push(camera.position.distanceTo(last) - Math.abs(boat.speed) / 30); last.copy(camera.position); }
    o.maxStep = Math.round(Math.max(...step) * 1000) / 1000;
  }
  return o;
}, [t, walk]);

const now = {};
for (let t = 0; t < tiers; t++) { now[t] = await run(t, t === brig); console.log(t, JSON.stringify(now[t])); }

if (SHOTS) {
  mkdirSync(SHOTS, { recursive: true });
  await q((brig) => { const tw = window.__tw; tw.yard.preview({ tier: brig, owned: [0, brig], up: {}, look: {}, paid: {}, name: '', cloth: 0 });
    tw.player.setMode('helm'); tw.boat.position.set(160, 0, -260); tw.boat.heading = 2.2; tw.cam.zoom = 1.5; tw.cam.orbit = 0; tw.cam.settle(); tw.advance(10);
    const s = Object.assign(document.createElement('style'), { id: 'tw-hide-ui' }); s.textContent = 'body > *:not(canvas) { visibility: hidden !important; }'; document.head.appendChild(s);
    tw.noRender = false; tw.advance(0.05); }, brig);
  for (const [name, z] of [['helm', 1.5], ['helm-near', 0.45], ['helm-far', 2.4]]) {
    await q((z) => { const tw = window.__tw; tw.noRender = true; tw.cam.zoom = z; tw.advance(4); tw.noRender = false; tw.advance(0.05); }, z);
    await q(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    await h.page.screenshot({ path: SHOTS.replace(/\/$/, '') + '/' + name + '.png' });
  }
  await q(() => { window.__tw.noRender = true; window.__tw.cam.zoom = 1.5; });
}

if (WRITE) { writeFileSync(WRITE, JSON.stringify(now, null, 1) + '\n'); console.log('wrote', WRITE); }
else {
  const basePath = ROOT + 'tests/fleet/shipcam-base.json';
  check(existsSync(basePath), 'the old camera numbers are on file (tests/fleet/shipcam-base.json)');
  const base = existsSync(basePath) ? JSON.parse(readFileSync(basePath, 'utf8')) : {};
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  for (let t = 0; t < tiers; t++) {
    if (t === brig || !base[t]) continue;
    const a = { ...now[t] }, b = { ...base[t] }; delete a.shipMix; delete b.shipMix;
    check(same(a, b) && !now[t].shipMix, `tier ${t}: the helm camera, its zoom and the dive view are exactly as before (${now[t].helm.dist} m, pitch ${now[t].helm.pitch})`, { now: a, base: b });
  }
  const B = now[brig], O = base[brig] || {};
  check(B.shipMix > 0.99, `the brigantine's helm takes her ship camera (blend ${B.shipMix && B.shipMix.toFixed(3)})`);
  for (const k of ['helm', 'near', 'far']) check(O[k] && B[k].back > O[k].back + 1 && B[k].y > O[k].y + 1, `her ${k === 'helm' ? 'helm view' : k === 'near' ? 'nearest zoom' : 'farthest zoom'} is further back and higher (${O[k] && O[k].back.toFixed(1)} to ${B[k].back.toFixed(1)} m back, ${O[k] && O[k].y.toFixed(1)} to ${B[k].y.toFixed(1)} m up)`, { now: B[k], base: O[k] });
  check(B.near.dist < B.helm.dist && B.helm.dist < B.far.dist, 'the zoom still runs from near to far on her');
  // (the dive view eases in from her own helm view, so after 4 s a trace of it is left in the look point's easing: within 1 cm)
const near = (a, b, e) => !!a && !!b && Object.keys(b).every((k) => Math.abs(a[k] - b[k]) <= e);
check(near(B.dive, O.dive, 0.01), 'her dive view (Space) is as before (within 1 cm)', { now: B.dive, base: O.dive });
  check(O.walk && same(B.walk, O.walk) && B.walkMix === 0, 'on foot on her deck the walk camera is as before', { now: B.walk, base: O.walk, mix: B.walkMix });
  check(B.maxStep < 1.35 * O.maxStep, `leaving and taking her helm the view blends as it always has (largest move in one frame ${B.maxStep} m, ${O.maxStep} m before)`);
}
const errs = h.errors.filter((e) => !/favicon|net::|Failed to load resource/.test(e));
check(!errs.length, 'no errors in the page', errs.slice(0, 5));
await h.close();
console.log(fails ? `${fails} FAILED` : 'all ship camera checks pass');
process.exit(fails ? 1 : 0);
