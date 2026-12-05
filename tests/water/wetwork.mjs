// Wetwork in the browser: another boat is masked out of the water and gets her foam; rain rings follow the rain, above
// and below the surface; the spray is one draw call. node tests/water/wetwork.mjs [--png]   (shots: p4shots/wetwork/test-*.png)
import { open, ROOT } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
const keep = process.argv.includes('--png');
if (keep) mkdirSync(`${ROOT}p4shots/wetwork`, { recursive: true });
const h = await open('index.html', 'play=1&hour=12&mute=1', { width: 960, height: 540 });
h.page.setDefaultTimeout(600000);
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };
await h.ev(() => { const s = document.createElement('style'); s.textContent = 'body > *:not(canvas) { visibility: hidden !important; }'; document.head.appendChild(s); window.__tw.freeze = true; });
const frames = () => h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
const shot = async (name) => { await frames(); return (await h.page.screenshot(keep ? { path: `${ROOT}p4shots/wetwork/test-${name}.png` } : {})).toString('base64'); };
// pixel statistics of one screenshot against another, inside a rectangle (or the whole frame)
const stats = (a, b, rect = null) => h.ev(async ([a, b, rect]) => {
  const load = async (b64) => { const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode(); const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0); return g; };
  const A = await load(a), B = b ? await load(b) : null, [x0, y0, w, hh] = rect ?? [0, 0, A.canvas.width, A.canvas.height];
  const da = A.getImageData(x0, y0, w, hh).data, db = B ? B.getImageData(x0, y0, w, hh).data : null;
  let magenta = 0, white = 0, diff = 0;
  for (let i = 0; i < da.length; i += 4) {
    if (da[i] > 180 && da[i + 2] > 180 && da[i + 1] < 90) magenta++;
    if (Math.min(da[i], da[i + 1], da[i + 2]) > 205) white++;
    if (db && Math.max(Math.abs(da[i] - db[i]), Math.abs(da[i + 1] - db[i + 1]), Math.abs(da[i + 2] - db[i + 2])) > 14) diff++;
  }
  const n = da.length / 4;
  return { n, magenta: magenta / n, white, diff: diff / n };
}, [a, b, rect]);

// ───────── another boat: mask and foam ─────────
// Only the water is drawn, over a magenta clear colour, looking straight down on a companion sloop 14 m to port.
const rect = await h.ev(async () => {
  const tw = __tw, B = tw.boat, C = tw.camera, THREE = await import('three');
  tw.weather.force('calm', { instant: true }); tw.player.setMode('helm');
  B.position.set(-2142, 0, 1289); B.heading = 1.658; B.speed = 0;
  for (let i = 0; i < 6; i++) { tw.state.g.time = 600; tw.advance(0.5); }
  const g = new THREE.Group(); g.rotation.order = 'YXZ'; tw.scene.add(g);
  const hh = B.heading, c = Math.cos(hh), s = Math.sin(hh);
  const gx = B.position.x - 14 * c, gz = B.position.z + 14 * s;
  // she floats: her waterline on the sea's surface where she lies (the calm sea still swells half a metre)
  g.position.set(gx, tw.ocean.heightAt(gx, gz, tw.clock.t), gz); g.rotation.y = hh; g.updateMatrixWorld(true);
  window.__ww = { g, handle: tw.ocean.hulls.add({ object: g, tier: 0, wake: false }), hidden: [] };
  tw.ocean.hulls.sync();
  for (const o of tw.scene.children) if (o !== tw.ocean.mesh && o.visible) { o.visible = false; __ww.hidden.push(o); }
  g.visible = true;
  tw.scene.background = null; tw.renderer.setClearColor(0xff00ff, 1);
  C.position.set(g.position.x, 13, g.position.z); C.up.set(s, 0, c); C.fov = 50; C.updateProjectionMatrix(); C.lookAt(g.position.x, 0, g.position.z); C.updateMatrixWorld();
  // the middle of her deck plan on screen: |x| < 0.45 m, z from -2 to 2 m in her frame
  const P = (x, z) => { const v = new THREE.Vector3(x, 0, z).applyMatrix4(g.matrixWorld).project(C); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; };
  const pts = [P(-0.45, -2), P(0.45, -2), P(-0.45, 2), P(0.45, 2)], xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  return [Math.ceil(Math.min(...xs)), Math.ceil(Math.min(...ys)), Math.floor(Math.max(...xs) - Math.min(...xs)), Math.floor(Math.max(...ys) - Math.min(...ys))];
});
const setHull = (on, speed) => h.ev(([on, speed]) => { __ww.handle.on = on; __ww.handle.speed = speed; __tw.ocean.hulls.sync(); }, [on, speed]);
await setHull(false, 0); const sOff = await shot('mask-off');
await setHull(true, 0); const sStill = await shot('mask-still');
await setHull(true, 4.5); const sFast = await shot('mask-moving');
const mOff = await stats(sOff, null, rect), mOn = await stats(sStill, null, rect), mFast = await stats(sFast, null, rect);
ok('unregistered, the sea runs through where her hull is', mOff.magenta < 0.01, `${(mOff.magenta * 100).toFixed(1)}% of ${mOff.n} px clear`);
ok('registered, no water is drawn inside her hull', mOn.magenta > 0.995 && mFast.magenta > 0.995, `${(mOn.magenta * 100).toFixed(1)}% clear at rest, ${(mFast.magenta * 100).toFixed(1)}% under way`);
const wOff = await stats(sOff), wStill = await stats(sStill), wFast = await stats(sFast);
ok('she gets a foam ring at rest', wStill.white > wOff.white + 150, `${wOff.white} -> ${wStill.white} white px`);
ok('and a bow wave, side lace and stern churn under way', wFast.white > wStill.white * 1.5 + 300, `${wStill.white} -> ${wFast.white} white px`);
const far = await h.ev(() => { const g = __ww.g; g.position.x += 900; g.updateMatrixWorld(true); __tw.ocean.hulls.sync(); const n = __tw.ocean.uniforms.uHullXN.value; g.position.x -= 900; g.updateMatrixWorld(true); __tw.ocean.hulls.sync(); return n; });
ok('a boat far from the focus is not drawn this way at all', far === 0);
await h.ev(() => { const tw = __tw; __ww.handle.remove(); tw.scene.remove(__ww.g); for (const o of __ww.hidden) o.visible = true; tw.camera.up.set(0, 1, 0); });
ok('removed: no slot in use', (await h.ev(() => __tw.ocean.uniforms.uHullXN.value)) === 0);

// ───────── rain rings ─────────
const rainShots = async (tag) => {
  const out = [];
  for (const r of [0, 0, 0.3, 0.65, 1]) { await h.ev((r) => { __tw.ocean.uniforms.uRain.value = r; }, r); out.push(await shot(`${tag}-${r}`)); }
  const same = await stats(out[1], out[0]), d = [];
  for (let i = 2; i < out.length; i++) d.push((await stats(out[i], out[0])).diff);
  return { same: same.diff, d };
};
await h.ev(() => {
  const tw = __tw, B = tw.boat, C = tw.camera;
  tw.weather.force('storm', { instant: true });
  for (let i = 0; i < 6; i++) { tw.state.g.time = 700; tw.advance(0.5); }
  const hh = B.heading, c = Math.cos(hh), s = Math.sin(hh);
  C.position.set(B.position.x + 30 * c, 3.2, B.position.z - 30 * s); C.fov = 55; C.updateProjectionMatrix(); C.lookAt(B.position.x + 36 * c + 4 * s, 0, B.position.z - 36 * s + 4 * c);
  tw.scene.getObjectByName('tw-rain').visible = false;   // (the falling streaks are not what is measured)
});
const above = await rainShots('rain-above');
ok('the frozen frame repeats exactly', above.same < 0.0005, `${(above.same * 100).toFixed(3)}% of pixels differ`);
ok('rain rings and splashes on the sea, more of them as it rains harder', above.d[0] > 0.004 && above.d[1] > above.d[0] * 1.25 && above.d[2] > above.d[1] * 1.1,
  `pixels changed at rain 0.3 / 0.65 / 1: ${above.d.map((v) => (v * 100).toFixed(2) + '%').join(' / ')}`);
await h.ev(() => {
  const tw = __tw, B = tw.boat, C = tw.camera, x = B.position.x - 40, z = B.position.z + 40;
  __twTeleport(x, z, 'dive', -2.4, 0.4);
  for (let i = 0; i < 6; i++) { tw.state.g.time = 700; tw.advance(0.3); }
  const P = tw.player.position; C.position.set(P.x + 2.5, P.y - 0.4, P.z + 2.5); C.fov = 70; C.updateProjectionMatrix(); C.lookAt(P.x + 2, P.y + 3, P.z + 3);
});
const below = await rainShots('rain-below');
ok('from below too: the drops dimple the underside of the surface', below.same < 0.0005 && below.d[0] > 0.004 && below.d[1] > below.d[0] * 1.2 && below.d[2] > below.d[1] * 1.05,
  `pixels changed at rain 0.3 / 0.65 / 1: ${below.d.map((v) => (v * 100).toFixed(2) + '%').join(' / ')}`);

// ───────── spray and the cost of three more boats ─────────
const perf = await h.ev(async () => {
  const tw = __tw, B = tw.boat, R = tw.renderer, THREE = await import('three'), ship = await import('./ship.js'), oc = await import('./ocean.js');
  tw.weather.force('squall', { instant: true }); tw.player.setMode('helm');
  B.position.set(-2142, 0, 1289); B.heading = 1.658; B.speed = 5; B.autoTrim = true;
  for (let i = 0; i < 20; i++) { tw.state.g.time = 600; B.speed = Math.max(B.speed, 5); tw.advance(0.5); }
  tw.cam.reset(B.heading); tw.cam.settle(); tw.advance(0.2);
  const sp = B.debug.spray, G = sp.mesh.geometry, kinds = G.attributes.aC.array;
  let mist = 0; for (let i = 0; i < G.instanceCount; i++) if (kinds[i * 2 + 1] > 0.5) mist++;
  const count = () => { R.info.reset(); R.render(tw.scene, tw.camera); return { calls: R.info.render.calls, tris: R.info.render.triangles }; };
  R.info.autoReset = false;
  const before = count();
  const boats = [];
  for (const [tier, dx, dz] of [[0, -8, 3], [1, 10, -5], [2, -3, -18]]) {
    const model = ship.buildBoatModel(oc.LOOK); if (tier) ship.refitBoatModel(model, oc.LOOK, { tier });
    const g = new THREE.Group(); g.rotation.order = 'YXZ'; g.add(model.root); tw.scene.add(g);
    const hh = B.heading, c = Math.cos(hh), s = Math.sin(hh);
    g.position.set(B.position.x + dx * c + dz * s, 0, B.position.z - dx * s + dz * c); g.rotation.y = hh;
    const handle = tw.ocean.hulls.add({ object: g, tier, wake: true }); handle.speed = 5; boats.push({ g, handle, model });
  }
  for (let i = 0; i < 30; i++) { for (const b of boats) b.g.translateZ(0.25); tw.ocean.hulls.sync(tw.clock.t + i * 0.05); }
  const withBoats = count();
  const wakes = boats.filter((b) => b.handle._wake && b.handle._wake.mesh.geometry.drawRange.count > 0).length;
  for (const b of boats) { b.handle.remove(); tw.scene.remove(b.g); }
  R.info.autoReset = true;
  return { live: G.instanceCount, max: G.attributes.aA.count, mist, windy: sp.windy, before, withBoats, wakes, slots: tw.ocean.hulls.max };
});
ok('squall at 5 m/s: spray and mist fly, in one draw call', perf.live > 20 && perf.mist > 3 && perf.windy > 0, `${perf.live} of ${perf.max} particles live (${perf.mist} mist), windy ${perf.windy.toFixed(2)}`);
ok('three more boats: one wake each', perf.wakes === 3, `frame without them ${perf.before.calls} calls / ${perf.before.tris} triangles, with three boats and their wakes ${perf.withBoats.calls} / ${perf.withBoats.tris}`);
console.log(h.errors.length ? h.errors.slice(0, 12).join('\n') : 'no console errors');
await h.close();
if (fails || h.errors.length) { console.log(`${fails} check(s) failed`); process.exit(1); }
console.log('wetwork: all checks pass');
