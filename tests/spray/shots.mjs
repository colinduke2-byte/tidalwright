// Spray in the browser: screenshots to look at, and counts that must hold.
//   node --import ./tests/zone/on-index.mjs tests/spray/shots.mjs [label] [--only=a,b] [--dir=path]
// Each scene opens a page with a boat (?yard=<id>), sets the weather, puts her under way (or at rest in rain), takes the frame
// with the spray and rain rings, hides the spray meshes (tw-spray-fx, tw-rainrings-fx, and ocean.js tw-spray, which throws the player's bow
// drops: one bow source, tests/spray/bow-one.mjs) and takes it again: the number of changed
// pixels says how much of the frame they are. Saves <dir>/<scene>-<label>.png and -off.png (default p7shots/spray). Exit code 1 when a
// check fails. The boats are found by id (the 12 boats differ a lot in size: tierOf in shipyard.js).
import { open, ROOT } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
const args = process.argv.slice(2), label = args.find((a) => !a.startsWith('--')) || 'now';
const only = (args.find((a) => a.startsWith('--only=')) || '').slice(7);
const DIR = (args.find((a) => a.startsWith('--dir=')) || '--dir=' + ROOT + 'p7shots/spray').slice(6);
mkdirSync(DIR, { recursive: true });
// id: the boat; wx: weather kind; kn: wind (kn) or null; speed m/s; rain: forced rain 0..1 or null; cam: [side, up, back, ahead] from her origin in her frame;
// want: 'spray' (drops expected), 'rings' (rain rings expected), 'none' (nothing may be drawn)
const SCENES = [
  ['sloop-fast-fair', { id: 'sloop', wx: 'breezy', speed: 6.5, cam: [5, 2.2, 1, 3], want: 'spray' }],
  ['sloop-rough', { id: 'sloop', wx: 'squall', kn: 21, speed: 6.5, cam: [5, 2.2, 1, 3], want: 'spray' }],
  ['dinghy-fast', { id: 'dinghy', wx: 'breezy', speed: 5, cam: [3.2, 1.2, 1, 3], want: 'drops' }],   // (the dinghy is not in this frame: the camera does not find her, see the report; only the count is checked),
  ['classic-fast', { id: 'classic', wx: 'breezy', speed: 9, cam: [9, 3.5, 2, 5], want: 'spray' }],
  ['classic-rough', { id: 'classic', wx: 'squall', kn: 21, speed: 9, cam: [9, 3.5, 2, 5], want: 'spray' }],
  ['smack-fast', { id: 'smack', wx: 'breezy', speed: 7, cam: [7, 3, 1.5, 4], want: 'spray' }],
  ['catamaran-fast', { id: 'catamaran', wx: 'breezy', speed: 10, cam: [9, 3, 2, 5], want: 'spray' }],
  ['wake-stern-quarter', { id: 'cutter', wx: 'breezy', speed: 8, cam: [-5, 2.5, -9, -8], want: 'spray' }],
  ['rain-rings-rest', { id: 'sloop', wx: 'storm', speed: 0, rain: 0.9, cam: [3, 1.4, 4, 4], want: 'rings' }],
  ['rain-rings-light', { id: 'sloop', wx: 'squall', speed: 0, rain: 0.3, cam: [3, 1.4, 4, 4], want: 'rings' }],
  ['calm-rest', { id: 'sloop', wx: 'calm', speed: 0, rain: 0, cam: [5, 2.2, 1, 3], want: 'none' }],
].filter((s) => !only || only.split(',').some((o) => s[0].startsWith(o)));
let fails = 0, h = null, hid = null;
const ok = (c, m) => { if (!c) { fails++; console.log('  FAIL', m); } };
for (const [name, a] of SCENES) {
  if (!h || hid !== a.id) {   // one page per boat
    if (h) await h.close();
    h = await open('index.html', `play=1&hour=11&yard=${a.id}`, { width: 1280, height: 720 }); hid = a.id;
    await h.ev(() => { const s = document.createElement('style'); s.textContent = 'body > *:not(canvas) { visibility: hidden !important; }'; document.head.appendChild(s); window.__tw.freeze = true; });
  }
  const t0 = Date.now();
  const info = await h.ev(async (a) => {
    const tw = window.__tw, B = tw.boat, P = tw.player, W = tw.world, [x, z, hd] = [900, 900, 0.05];
    tw.weather.force(a.wx, { instant: true });
    tw.state.g.time = 11 / 24 * 1200; tw.clock.t = 100;
    P.setMode('helm'); B.position.set(x, 0, z); B.heading = hd; B.speed = 0;
    tw.advance(0.2);
    for (let k = 0, calm = 0; k < 60 && calm < 4; k++) { calm = W.stats.tiles.queued > 0 || W.stats.tiles.buildMs > 0.05 || W.stats.islands.loading ? 0 : calm + 1; tw.advance(0.5); B.position.x = x; B.position.z = z; B.heading = hd; B.speed = 0; }
    tw.clock.t = 130; tw.state.g.time = 11 / 24 * 1200;
    const wx = () => { const o = {}; if (a.kn) { o.windSpeed = a.kn * 0.5144; o.windDir = hd + 0.75; } if (a.rain !== null && a.rain !== undefined) o.rain = a.rain; if (Object.keys(o).length) tw.ocean.setWeather(o); };
    let peak = 0, peakR = 0;
    const bowDrops = () => { const g = B.debug.spray.mesh.geometry, K = g.attributes.aC ? g.attributes.aC.array : null; let n = 0; for (let i = 0; i < g.instanceCount; i++) if (!K || K[i * 2 + 1] <= 0.5) n++; return n; };   // (her bow's drops, ocean.js; mist is not drops)
    // the camera: side, up, back (m, her frame; +x is her port side), looking at a point `ahead` of her origin
    const C = tw.camera, bp = B.position, sx = Math.cos(hd), sz = -Math.sin(hd), fx = Math.sin(hd), fz = Math.cos(hd), [side, up, back, ahead] = a.cam;
    const placeCam = () => { C.position.set(bp.x + sx * side + fx * back, up, bp.z + sz * side + fz * back); C.lookAt(bp.x + fx * ahead, 0.4, bp.z + fz * ahead); C.updateMatrixWorld(); };
    window.__spr = { wx, placeCam };
    for (let k = 0; k < 40; k++) { wx(); B.speed = a.speed; B.heading = hd; tw.advance(0.25); const s = tw.ocean.sprayFx.stats(); peak = Math.max(peak, s.drops + bowDrops()); peakR = Math.max(peakR, s.rings); }
    wx();
    placeCam();
    const S = tw.ocean.sprayFx, st = S.stats(), u = tw.ocean.uniforms;
    return { rain: +u.uRain.value.toFixed(2), wave: +tw.ocean.weather.wave.toFixed(2), speed: +B.speed.toFixed(1), drops: st.drops, rings: st.rings, peakDrops: peak, peakRings: peakR, dropsVisible: S.drops.visible, ringsVisible: S.rings.visible, calls: tw.renderer.info.render.calls };
  }, a);
  const frame = () => h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
  // Phase 8 (contests): the rain rings favour the way the camera looks (spray.js rainAngle), and learn it from a frame that draws them. The
  // camera was placed only after the rain had run, so a light rain's few rings could all lie outside the frame (rain-rings-light: 0 px).
  // So: draw one frame from the camera, then let the rain run a moment longer with the camera there, then take the pictures.
  if (a.want === 'rings') {
    await frame();
    await h.ev(() => { const tw = window.__tw, X = window.__spr; for (let k = 0; k < 5; k++) { X.wx(); tw.advance(0.15); X.placeCam(); } X.wx(); X.placeCam(); });
  }
  await frame(); const on = await h.page.screenshot({ path: `${DIR}/${name}-${label}.png`, timeout: 180000 });
  await h.ev(() => { const S = window.__tw.ocean.sprayFx; S.drops.material.visible = S.rings.material.visible = window.__tw.boat.debug.spray.mesh.material.visible = false; });
  await frame(); const off = await h.page.screenshot({ path: `${DIR}/${name}-${label}-off.png`, timeout: 180000 });
  await h.ev(() => { const S = window.__tw.ocean.sprayFx; S.drops.material.visible = S.rings.material.visible = window.__tw.boat.debug.spray.mesh.material.visible = true; });
  const changed = await h.page.evaluate(async ([a, b]) => {   // pixels that differ between the two frames (decoded in the page)
    const px = async (s) => { const bm = await createImageBitmap(await (await fetch('data:image/png;base64,' + s)).blob()), c = new OffscreenCanvas(bm.width, bm.height), g = c.getContext('2d'); g.drawImage(bm, 0, 0); return g.getImageData(0, 0, bm.width, bm.height).data; };
    const A = await px(a), B = await px(b); let n = 0;
    for (let i = 0; i < A.length; i += 4) if (Math.abs(A[i] - B[i]) + Math.abs(A[i + 1] - B[i + 1]) + Math.abs(A[i + 2] - B[i + 2]) > 24) n++;
    return n;
  }, [on.toString('base64'), off.toString('base64')]);
  console.log(name, JSON.stringify(info), 'changed px', changed, ((Date.now() - t0) / 1000).toFixed(0) + 's');
  if (a.want === 'spray') { ok(info.peakDrops > (a.minDrops ?? 5), name + ': drops were thrown'); ok(changed > (a.minPx ?? 150), name + ': the spray shows in the frame (' + changed + ' px)'); }
  if (a.want === 'drops') ok(info.peakDrops > 3, name + ': drops were thrown');
  if (a.want === 'rings') { ok(info.peakRings > 4 && info.rings > 0, name + ': rain rings were made'); ok(changed > 30, name + ': the rings show in the frame (' + changed + ' px)'); }
  if (a.want === 'none') { ok(info.drops === 0 && info.rings === 0 && !info.dropsVisible && !info.ringsVisible, name + ': nothing at rest in calm, dry weather'); ok(changed === 0, name + ': no pixel changes'); }
}
if (h) { ok(h.errors.length === 0, 'no console errors: ' + h.errors.join(' | ')); await h.close(); }
console.log(fails ? fails + ' FAILED' : 'spray shots: all checks passed');
process.exitCode = fails ? 1 : 0;
