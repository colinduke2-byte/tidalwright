// Store screenshots: a fixed list of the best views, one picture each (docs/STEAM-ART.md, docs/PHASE10.md wave 3).
//   node --import ./tests/zone/on-index.mjs tests/store/shots.mjs [--only=name,name] [--out=dir]
//   FULL=1 ...   1920 x 1080 on the machine's own graphics card (Colin's PC; see docs/STEAM-ART.md)
//   (default)    a quick check at 640 x 360 in software drawing: the same list, the same camera, a small picture
// Pictures go to p10shots/store/<name>.png. The game's own test hooks do the setting: `__tw` (time of day state.g.time, weather.force,
// yard.preview for the boat, the camera, photoMode for the last shot); no display is shown (HUD and menus are hidden).
// Screenshots only: no verdict. Exits non-zero if a shot could not be taken or the page logged an error.
import { createRequire } from 'module';
import { mkdirSync, readFileSync, existsSync } from 'fs';
import { join, extname } from 'path';
const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = new URL('../../', import.meta.url).pathname;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.css': 'text/css' };
const args = process.argv.slice(2);
const only = (args.find((a) => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean);
const OUT = (args.find((a) => a.startsWith('--out=')) || '').slice(6) || ROOT + 'p10shots/store/';
const FULL = process.env.FULL === '1';
const asked = /^(\d+)x(\d+)$/.exec(process.env.SIZE || '');   // SIZE=3840x2160 for the capsule key art
const SIZE = asked ? { width: +asked[1], height: +asked[2] } : FULL ? { width: 1920, height: 1080 } : { width: 640, height: 360 };   // the store wants at least 1920 x 1080
mkdirSync(OUT, { recursive: true });

const FULL_MOON_DAY = 8;   // a day with a full moon at 23:00 (stars.js MOON_AGE_AT_START)
// The list. at: { x, z, h } open water | { isle, bearing, depth } first water that deep on that bearing from the island | { town: true } Gullhaven.
// tier: a boat from the shipyard (id). view: { look: [dx,dy,dz, tx,ty,tz, fov] } boat frame, metres at sloop size (+z bow, +x port), scaled by the
// boat's length | { dive: 'floor+1.2', pitch } a diver | { town: true } | { photo: {...} } the free camera of photo mode.
export const SHOTS = [
  ['01-boats-under-sail', { at: { x: 900, z: 900, h: 1 }, tier: 'schooner', sail: true, hour: 17.4, wx: 'breezy', view: { look: [-11, 2.8, 3.5, 0, 3.4, 0.5, 42] } }],
  ['02-reef-dive', { at: { isle: 'home', bearing: 270, depth: 3.2 }, hour: 12, view: { dive: 'floor+1.2', pitch: -0.05 } }],
  ['03-night-sky', { at: { x: 900, z: 900, h: 1 }, tier: 'sloop', hour: 23, day: FULL_MOON_DAY, view: { look: [0, 1.8, -2.5, 0.5, 14, 30, 78] } }],
  ['04-gullhaven-dusk', { at: { town: true }, hour: 18.7, view: { town: true } }],
  ['05-barque-at-anchor', { at: { isle: 'home', bearing: 180, depth: 14 }, tier: 'barque', anchor: true, hour: 9.5, wx: 'calm', view: { look: [-9, 1.7, 2.5, 0, 2.2, 0.2, 42] } }],
  ['06-brigantine', { at: { x: 900, z: 900, h: 1 }, tier: 'brig', sail: true, hour: 16, wx: 'breezy', view: { look: [-8, 1.4, 3.5, 0, 3.0, 0.3, 40] } }],
  ['07-photo-mode', { at: { isle: 'home', bearing: 200, depth: 4 }, tier: 'cutter', hour: 12, view: { photo: { hour: 18.3, fov: 34, fstop: 2.8, filter: 'warm', vignette: 0.25, look: [-9, 2.2, 4, 0, 2.4, 0.5] } } }],
];

async function open() {
  const browser = await chromium.launch({ args: FULL ? ['--ignore-gpu-blocklist'] : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: SIZE, deviceScaleFactor: 1 });
  page.setDefaultTimeout(FULL ? 600000 : 2400000);
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error' || (m.type() === 'warning' && !/GL Driver|GPU stall|WebGL|AudioContext/.test(m.text()))) errors.push(m.type() + ': ' + m.text()); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await page.route('http://tw.test/**', (route) => {
    const f = join(ROOT, decodeURIComponent(new URL(route.request().url()).pathname));
    if (!existsSync(f)) return route.fulfill({ status: 404, body: 'not found' });
    route.fulfill({ status: 200, contentType: TYPES[extname(f)] ?? 'application/octet-stream', body: readFileSync(f) });
  });
  // play=1 skips the title; mute keeps it quiet; hour is reset per shot. bench=0 and focuspause=0: nothing may cover or stop the picture.
  await page.goto('http://tw.test/index.html?play=1&mute=1&hour=12&bench=0&focuspause=0&prewarm=' + (FULL ? '1' : '0'));
  await page.waitForFunction(() => window.__tw && window.__tw.player, null, { timeout: FULL ? 600000 : 2400000 });
  await page.evaluate(() => {
    const s = document.createElement('style'); s.textContent = 'body > *:not(canvas):not(script):not(style), .twbk, .twbk.on { visibility: hidden !important; }'; document.head.appendChild(s);
    __tw.freeze = true; __tw.noRender = true; __tw.advance(0.3);
  });
  return { browser, page, errors };
}

// the whole shot, run in the page
const SCENE = async (a) => {
  const tw = window.__tw, B = tw.boat, P = tw.player, W = tw.world, C = tw.camera, info = {};
  const Y = await import('/shipyard.js'), { ISLANDS } = await import('/atlas.js');
  tw.noRender = true; tw.freeze = true;
  const setT = (h = a.hour, d = a.day) => { tw.state.g.time = h / 24 * 1200; if (d) tw.state.g.day = d; };
  const tick = (s) => { for (let k = 0; k < Math.round(s / 0.5); k++) { tw.advance(0.5); setT(); } };
  const pump = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  if (tw.photoMode.on) tw.photoMode.leave();
  tw.state.paused = false;
  tw.encounters.stop?.(); tw.schools.force?.(null);
  tw.weather.force(a.wx || 'calm', { instant: true });
  const tierI = a.tier ? Y.TIERS.findIndex((t) => t.id === a.tier) : -1;
  if (a.tier && tierI < 0) return { err: 'no boat ' + a.tier };
  tw.yard.preview(tierI >= 0 ? { tier: tierI, owned: [0, tierI], up: {} } : null);
  tw.clock.t = 100; setT();
  const at = a.at;
  let x, z, hd = at.h || 0;
  if (at.isle) { const I = ISLANDS.find((q) => q.id === at.isle), th = at.bearing * Math.PI / 180; x = I.x; z = I.z;
    for (let r = 30; r < 1200; r += 2) { x = I.x + Math.sin(th) * r; z = I.z + Math.cos(th) * r; if (-W.groundAt(x, z) >= at.depth) break; }
    hd = th + Math.PI; }
  else if (!at.town) { x = at.x; z = at.z; }
  const v = a.view;
  if (at.town) {
    const L = tw.town.computeLayout(); P.setMode('helm'); B.position.set(L.spots.head.x + 40, 0, L.spots.head.z + 40); tw.advance(0.2);
    __twTeleport(L.spots.head.x, L.spots.head.z, 'walk');
    for (let i = 0; i < 80 && !tw.town.built; i++) { tw.advance(0.5); setT(); }
    tick(1); tw.town.update(0.01);
    const c = L.W(150, 40), t = L.W(25, -5);
    C.position.set(c.x, 70, c.z); C.lookAt(t.x, 0, t.z); C.fov = 50; C.updateProjectionMatrix(); C.updateMatrixWorld();
    info.at = [Math.round(L.spots.head.x), Math.round(L.spots.head.z)];
  } else if (v.dive) {
    P.setMode('helm'); B.position.set(x + 25, 0, z + 25); B.heading = hd; B.speed = 0; tick(8);
    const g = W.groundAt(x, z), y = Math.min(-0.5, g + parseFloat(v.dive.split('+')[1]));
    __twTeleport(x, z, 'dive', y, hd, 0.1); B.position.set(x + 25, 0, z + 25); tw.life.reset?.(P.position);
    for (let k = 0; k < 10; k++) { P.velocity?.set(0, 0, 0); P.position.y = y; if (P.breath != null) P.breath = 1; tw.advance(0.3); setT(); }
    tw.cam.reset(hd, 0.1); tw.cam.settle(); tw.advance(0.05);
    const px = P.position.x - Math.sin(hd) * 3.2 + Math.cos(hd) * 1.3, pz = P.position.z - Math.cos(hd) * 3.2 - Math.sin(hd) * 1.3;
    const py = Math.min(-0.45, Math.max(W.groundAt(px, pz) + 0.5, P.position.y + 0.3));
    C.position.set(px, py, pz); C.lookAt(px + Math.sin(hd) * Math.cos(v.pitch) * 10, py + Math.sin(v.pitch) * 10, pz + Math.cos(hd) * Math.cos(v.pitch) * 10); C.updateMatrixWorld();
    info.floor = +g.toFixed(1);
  } else {
    P.setMode('helm'); B.position.set(x, 0, z); B.heading = hd; B.speed = 0; B.autoTrim = true; tick(6);
    if (a.sail) {   // find a heading the wind drives her on: try the compass round, keep the fastest, then sail it for a wake and a heel
      let best = [hd, -1];
      for (let k = 0; k < 12; k++) { const h = k * Math.PI / 6; B.position.set(x, 0, z); B.heading = h; B.speed = 0; tw.advance(7); if (B.speed > best[1]) best = [h, B.speed]; }
      B.position.set(x, 0, z); B.heading = best[0]; B.speed = 0; tick(24); info.speed = +B.speed.toFixed(1); info.heel = +(B.heel ?? 0).toFixed(2);
    }
    if (a.anchor) { B.toggleAnchor(); tick(14); info.anchor = B.anchorState; }
    const T = Y.TIERS[tierI >= 0 ? tierI : 0], k = Math.max(1, T.lengthM / 7), p = B.position, h = B.heading, c = Math.cos(h), s = Math.sin(h);
    const Wd = (dx, dy, dz) => [p.x + (dx * c + dz * s) * k, p.y + dy * k, p.z + (-dx * s + dz * c) * k];
    const look = ([dx, dy, dz, tx, ty, tz, fov]) => { C.position.set(...Wd(dx, dy, dz)); C.fov = fov; C.updateProjectionMatrix(); C.lookAt(...Wd(tx, ty, tz)); C.updateMatrixWorld(); B.viewFade?.(C.position, null, false, 0.016); };
    tw.cam.reset(h); tw.cam.settle(); tw.advance(0.1);
    if (v.look) look(v.look);
    if (v.photo) {   // photo mode itself: the free camera starts where the game camera is; the panel is hidden for the picture
      look(v.photo.look); const pm = tw.photoMode;
      if (!pm.enter('menu')) return { err: 'photo mode would not open' };
      pm.set('hour', v.photo.hour); pm.set('fov', v.photo.fov); pm.set('fstop', v.photo.fstop); pm.set('filter', v.photo.filter); pm.set('vignette', v.photo.vignette);
      const st = document.createElement('style'); st.textContent = '.twpm { display: none !important; }'; document.head.appendChild(st);
      tw.freeze = false; tw.noRender = false; await new Promise((r) => setTimeout(r, a.wait));   // a few frames of the real photo mode: its pass draws the focus blur and the filter
      tw.freeze = true; info.photo = { on: pm.on, hour: pm.settings.hour, fov: pm.settings.fov, filter: pm.settings.filter };
    }
    info.at = [Math.round(p.x), Math.round(p.z)];
  }
  info.tier = a.tier || 'sloop'; info.hour = a.hour; info.wx = a.wx || 'calm';
  tw.noRender = false; await pump();
  return info;
};

const t0 = Date.now(), results = [];
const h = await open();
let bad = 0;
for (const [name, spec] of SHOTS) {
  if (only.length && !only.some((o) => name.startsWith(o) || name.includes(o))) continue;
  let r;
  try {
    r = await h.page.evaluate(`(${SCENE.toString()})(${JSON.stringify({ ...spec, wait: FULL ? 1500 : 4000 })})`);
    if (r.err) throw new Error(r.err);
    await h.page.evaluate(() => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(res)))));
    await h.page.screenshot({ path: `${OUT}${name}.png` });
    await h.page.evaluate(() => { __tw.noRender = true; });
    console.log(`shot ${name} ${SIZE.width}x${SIZE.height} ${JSON.stringify(r)}`);
  } catch (e) { bad++; console.log(`FAILED ${name}: ${String(e.message || e).slice(0, 300)}`); await h.page.evaluate(() => { __tw.noRender = true; }).catch(() => {}); }
  results.push(name);
}
console.log(`${results.length - bad} of ${results.length} shots in ${OUT} (${Math.round((Date.now() - t0) / 1000)} s)`);
console.log(h.errors.length ? 'CONSOLE:\n' + [...new Set(h.errors)].slice(0, 30).join('\n') : 'no console errors');
await h.browser.close();
process.exit(bad || h.errors.length ? 1 : 0);
