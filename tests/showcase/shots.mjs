// Showcase review shots: the water, the reefs and the wildlife as the player sees them (docs/SHOWCASE-REVIEW.md).
//   node --import ./tests/zone/on-index.mjs tests/showcase/shots.mjs [--only=w,r01] [--from=name]
// One browser, one page; each scene places the boat or the diver, sets hour, moon and weather, advances the
// simulation, sets the camera and saves p8shots/showcase/<name>.png. It appends one line per scene to
// p8shots/showcase/shots.jsonl (wind, camera, draw calls and triangles of the main pass) and never stops on a failed
// scene. Screenshots only: no verdict. The machine renders in software, so a full run takes hours; use --only.
import { createRequire } from 'module';
import { mkdirSync, appendFileSync, readFileSync, existsSync } from 'fs';
import { join, extname } from 'path';
const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = new URL('../../', import.meta.url).pathname;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.css': 'text/css' };
// the dive harness's open(), with waits long enough for a loaded machine
async function open(pageName, query) {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  page.setDefaultTimeout(2400000);
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error' || (m.type() === 'warning' && !/GL Driver|GPU stall|WebGL|AudioContext/.test(m.text()))) errors.push(m.type() + ': ' + m.text()); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await page.route('http://tw.test/**', (route) => {
    const f = join(ROOT, decodeURIComponent(new URL(route.request().url()).pathname));
    if (!existsSync(f)) return route.fulfill({ status: 404, body: 'not found' });
    route.fulfill({ status: 200, contentType: TYPES[extname(f)] ?? 'application/octet-stream', body: readFileSync(f) });
  });
  await page.goto(`http://tw.test/${pageName}?${query}`, { timeout: 2400000 });
  await page.waitForFunction(() => window.__tw && window.__tw.player, null, { timeout: 2400000 });
  await page.evaluate(() => { __tw.freeze = true; __tw.noRender = true; __tw.advance(0.3); });
  return { browser, page, errors, ev: (fn, arg) => page.evaluate(fn, arg) };
}
const args = process.argv.slice(2);
const only = (args.find((a) => a.startsWith('--only=')) || '').slice(7);
const from = (args.find((a) => a.startsWith('--from=')) || '').slice(7);
const OUT = ROOT + 'p8shots/showcase/';
mkdirSync(OUT, { recursive: true });

const SEA = { x: 900, z: 900, h: 1.0 };            // open water south-east of Driftwood Key, about 55 m deep
const BLUE = { x: -6500, z: 300, h: 1.0 };         // the western deep
const FULL = 8, NEW = 22;                          // days with a full and a new moon at 23:00 (stars.js MOON_AGE_AT_START)
// at: { x, z, h } | { isle, bearing, depth } (first water that deep on that bearing from the island centre) | { spot } (corals.js site)
// view: 'helm' | { low: metres above the sea } | { air: [up, back, yawOffset, lookAhead] } | { dive: y (negative) or 'floor+1.5', pitch (+ up), yaw? }
//       | { eye: metres above the ground, yaw } (standing ashore)
// stage: name of a staging function below, run after the place has loaded
const S = [];
const add = (name, at, view, o = {}) => S.push([name, { at, view, ...o }]);
// ---- water: sea state from the helm and at sea level ----
add('w01-sea-fair-helm', SEA, 'helm', { hour: 12, speed: 4 });
add('w02-sea-fair-low', SEA, { low: 1.2 }, { hour: 12, speed: 4 });
add('w03-sea-glass-helm', SEA, 'helm', { hour: 12, speed: 1, wind: 1.5 });
add('w04-sea-glass-low', SEA, { low: 1.2 }, { hour: 12, speed: 1, wind: 1.5 });
add('w05-sea-storm-helm', SEA, 'helm', { hour: 12, speed: 5, wx: 'storm' });
add('w06-sea-storm-low', SEA, { low: 1.6 }, { hour: 12, speed: 5, wx: 'storm' });
// ---- water and reef: the home lagoon from above, where the user sees it first ----
add('r01-home-air-high', { x: 0, z: 0, h: 0 }, { air: [330, 300, 0, 60] }, { hour: 12 });
add('r02-home-air-oblique', { isle: 'home', bearing: 270, depth: 3 }, { air: [28, 60, 0, 60] }, { hour: 12, face: 'in' });
add('r03-home-helm-shallows', { isle: 'home', bearing: 270, depth: 3 }, 'helm', { hour: 12, face: 'in', speed: 1 });
add('w07-lagoon-sand-down', { isle: 'home', bearing: 45, depth: 3 }, { air: [7, 6, 0, 9] }, { hour: 12 });
add('w08-lagoon-reef-down', { isle: 'home', bearing: 270, depth: 3 }, { air: [7, 6, 0, 9] }, { hour: 12 });
add('r04-home-beach-eye', { isle: 'home', bearing: 270, depth: -1.2 }, { eye: 1.7 }, { hour: 12, face: 'out' });
add('w09-shore-surf-low', { isle: 'home', bearing: 250, depth: 0.5 }, { air: [1.3, 0, 1.2, 30] }, { hour: 12 });
// ---- reef and wildlife: diving the home reef ----
add('r05-home-flat-dive', { isle: 'home', bearing: 270, depth: 2.6 }, { dive: 'floor+1.0', pitch: -0.05 }, { hour: 12, face: 'out' });
add('r06-home-snorkel-down', { isle: 'home', bearing: 270, depth: 3.2 }, { dive: -0.6, pitch: -0.75 }, { hour: 12, face: 'out' });
add('w10-under-up-shallow', { isle: 'home', bearing: 45, depth: 4 }, { dive: 'floor+0.8', pitch: 0.75 }, { hour: 12 });
add('w11-under-across-sand', { isle: 'home', bearing: 45, depth: 4 }, { dive: 'floor+1.2', pitch: 0 }, { hour: 12 });
add('r07-home-forereef-6m', { isle: 'home', bearing: 180, depth: 7 }, { dive: 'floor+1.5', pitch: -0.1 }, { hour: 12, face: 'along' });
add('r08-home-dropoff', { isle: 'home', bearing: 180, depth: 15 }, { dive: 'floor+3', pitch: -0.15 }, { hour: 12, face: 'in' });
add('r09-home-cave-spot', { spot: 'home-cave' }, { dive: 'floor+2.5', pitch: -0.1 }, { hour: 12, face: 'in' });
add('r10-home-wreck', { wreck: true }, { dive: 'floor+3', pitch: -0.1 }, { hour: 12 });
add('l01-home-reef-shark', { isle: 'home', bearing: 200, depth: 8 }, { dive: 'floor+2', pitch: 0 }, { hour: 12, stage: 'shark' });
add('r11-home-night-dive', { isle: 'home', bearing: 270, depth: 3.2 }, { dive: 'floor+1.2', pitch: -0.05 }, { hour: 23, day: FULL, face: 'out' });
// ---- water: time of day, open sea ----
add('w12-dawn-helm', SEA, 'helm', { hour: 6.3, speed: 4, sun: true });
add('w13-sunset-helm', SEA, 'helm', { hour: 19.3, speed: 4, sun: true });
add('w14-sunset-low', SEA, { low: 1.2 }, { hour: 19.3, speed: 4, sun: true });
add('w15-night-moon-helm', SEA, 'helm', { hour: 23, day: FULL, speed: 4, sun: true });
add('w16-night-moon-low', SEA, { low: 1.2 }, { hour: 23, day: FULL, speed: 4, sun: true });
add('w17-night-nomoon-helm', SEA, 'helm', { hour: 23, day: NEW, speed: 4, sun: true });
add('w18-night-nomoon-low', SEA, { low: 1.2 }, { hour: 23, day: NEW, speed: 4, sun: true });
add('w19-squall-rain-low', SEA, { low: 1.4 }, { hour: 11, speed: 3, wx: 'squall' });
add('w20-wake-astern', SEA, { air: [9, 26, 0, 10] }, { hour: 15, speed: 5, wx: 'breezy' });
add('w21-under-storm-up', SEA, { dive: -5, pitch: 0.7 }, { hour: 12, wx: 'storm' });
// ---- wildlife at the surface and in open water ----
add('l02-dolphins-bow', SEA, 'helm', { hour: 10, speed: 5, stage: 'dolphins' });
add('l03-whale-helm', SEA, 'helm', { hour: 10, speed: 3, stage: 'whale' });
add('l04-baitball-dive', SEA, { dive: -7, pitch: -0.1 }, { hour: 10, stage: 'baitball' });
add('l05-birds-baitball-low', SEA, { low: 2.5 }, { hour: 10, speed: 2, stage: 'baitball' });
add('l06-mantas-dusk', SEA, { dive: -4, pitch: 0.1 }, { hour: 18.6, stage: 'mantas' });
add('l07-home-dock-birds', { x: -2, z: -96, h: 1.15 }, { air: [5, 30, 0, 30] }, { hour: 9, face: 'keep' });
// ---- deep blue ----
add('w22-blue-low', BLUE, { low: 1.2 }, { hour: 12, speed: 4 });
add('w23-blue-down', BLUE, { air: [7, 6, 0, 9] }, { hour: 12 });
add('w24-blue-under-across', BLUE, { dive: -12, pitch: 0 }, { hour: 12 });
add('w25-blue-under-up', BLUE, { dive: -12, pitch: 0.8 }, { hour: 12 });
add('l08-whaleshark-blue', BLUE, { dive: -8, pitch: 0 }, { hour: 12, stage: 'whaleshark' });
// ---- Palm Ring (the atoll) ----
add('r12-atoll-air-high', { isleOff: 'atoll', off: 120 }, { air: [330, 260, 0, 250] }, { hour: 12 });
add('r13-atoll-helm-crest', { spot: 'atoll-barrier', back: 60 }, 'helm', { hour: 12, speed: 1, face: 'in' });
add('r14-atoll-barrier-dive', { spot: 'atoll-barrier' }, { dive: 'floor+1.5', pitch: -0.1 }, { hour: 12, face: 'along' });
add('r15-atoll-lagoon-dive', { spot: 'atoll-lagoon' }, { dive: 'floor+1.5', pitch: -0.1 }, { hour: 12 });
add('r16-atoll-twilight-dive', { spot: 'atoll-deep' }, { dive: 'floor+2.5', pitch: -0.1 }, { hour: 12, face: 'in' });
add('w26-far-island-helm', { isleOff: 'atoll', off: 900 }, 'helm', { hour: 12, speed: 3 });
// ---- Lantern Cays ----
add('r17-cays-air-high', { isleOff: 'cays', off: 150 }, { air: [330, 260, 0, 250] }, { hour: 12 });
add('r18-cays-spurs-dive', { spot: 'cays-spurs' }, { dive: 'floor+1.5', pitch: -0.1 }, { hour: 12, face: 'along' });
add('r19-cays-bommie-dive', { spot: 'cays-patch' }, { dive: 'floor+2', pitch: -0.05 }, { hour: 12 });
add('l09-cays-sharks', { spot: 'cays-patch' }, { dive: 'floor+2.5', pitch: 0 }, { hour: 12, stage: 'shark' });
// ---- the flats, the kelp, the wreck field ----
add('w27-flats-air', { x: 1700, z: 2150, h: 0.8 }, { air: [60, 90, 0, 90] }, { hour: 12 });
add('r20-flats-dive', { x: 1916, z: 2200, h: 0.5 }, { dive: -1.2, pitch: -0.1 }, { hour: 12 });
add('r21-kelp-dive', { x: -3924, z: -1640, h: 0.4 }, { dive: -6, pitch: 0.05 }, { hour: 12 });
add('r22-wreckfield-dive', { x: 3224, z: -3244, h: 1.6 }, { dive: -14, pitch: -0.05 }, { hour: 12 });

const list = S.filter((s, i) => (!only || only.split(',').some((o) => s[0].startsWith(o))) && (!from || i >= S.findIndex((q) => q[0].startsWith(from))));
const install = (h) => h.ev(() => {
  const s = document.createElement('style'); s.textContent = 'body > *:not(canvas) { visibility: hidden !important; }'; document.head.appendChild(s);
  const tw = window.__tw; tw.freeze = true;
  const STAGE = {
    shark() { const S = tw.sharks; if (!S?.debug) return 'no sharks.debug'; S.debug.G.censusT = 1e9; tw.danger.health = 1; tw.danger.grace = 0;
      const a = S.debug.spawn('greyreef', 9, 0.3), b = S.debug.spawn('greyreef', 13, -0.6); S.debug.force(a, 'orbit', { esc: 0.2, rad: 8, interest: 1 }); S.debug.force(b, 'orbit', { esc: 0.1, rad: 12, interest: 1 }); return 'two reef sharks'; },
    dolphins() { return 'dolphins ' + tw.encounters.force('dolphins'); },
    whale() { return 'whale ' + tw.encounters.force('whale'); },
    mantas() { return 'mantas ' + tw.encounters.force('mantas'); },
    whaleshark() { return 'whaleshark ' + tw.encounters.force('whaleshark'); },
    baitball() { const b = tw.boat.position, p = tw.player.position, x = (tw.player.mode === 'dive' ? p.x : b.x) + 14, z = (tw.player.mode === 'dive' ? p.z : b.z) + 14;
      tw.schools.force({ x, z, age: 60, preds: { tuna: 4, dolphin: 3, sailfish: 1 } }); window.__lookAt = { x, z }; return 'bait ball'; },
  };
  window.__scene = async (a) => {
    const B = tw.boat, P = tw.player, W = tw.world, C = tw.camera, info = {};
    tw.noRender = true;
    const { ISLANDS } = await import('/atlas.js');
    const depthAt = (x, z) => -W.groundAt(x, z);
    let x, z, hd = 0, cx = 0, cz = 0, isle = null;
    const at = a.at;
    if (at.isle) { isle = ISLANDS.find((q) => q.id === at.isle); cx = isle.x; cz = isle.z; const th = at.bearing * Math.PI / 180;
      let r = at.depth < 0 ? 0 : 30; x = cx; z = cz;
      for (; r < 1200; r += 2) { x = cx + Math.sin(th) * r; z = cz + Math.cos(th) * r; if (depthAt(x, z) >= at.depth) break; }
      hd = th; }
    else if (at.isleOff) { isle = ISLANDS.find((q) => q.id === at.isleOff); cx = isle.x; cz = isle.z; const dx = -cx, dz = -cz, l = Math.hypot(dx, dz), d = isle.r + at.off;
      x = cx + dx / l * d; z = cz + dz / l * d; hd = Math.atan2(cx - x, cz - z); a.face = a.face || 'keep'; }
    else if (at.spot) { const s = tw.corals.sites.find((q) => q.id === at.spot) || tw.corals.sitesInfo?.().find((q) => q.id === at.spot); if (!s) return { err: 'no spot ' + at.spot };
      x = s.x - (s.nx || 0) * 0 + (s.nx || 0) * (at.back || 0); z = s.z + (s.nz || 0) * (at.back || 0); cx = s.x - (s.nx || 0) * 100; cz = s.z - (s.nz || 0) * 100; hd = Math.atan2(s.nx || 0, s.nz || 1); isle = { x: cx, z: cz }; }
    else if (at.wreck) { x = W.wreck.x + 9; z = W.wreck.z + 9; cx = W.wreck.x; cz = W.wreck.z; isle = { x: cx, z: cz }; a.face = 'in'; }
    else { x = at.x; z = at.z; hd = at.h || 0; }
    if (isle && a.face !== 'keep') { const inw = Math.atan2(cx - x, cz - z); hd = a.face === 'in' ? inw : a.face === 'along' ? inw + Math.PI / 2 : a.face === 'out' ? inw + Math.PI : hd; }
    const diving = a.view && a.view.dive !== undefined, eye = a.view && a.view.eye !== undefined;
    tw.encounters.stop?.(); tw.schools.force?.(null); tw.sharks?.debug?.clear?.(); window.__lookAt = null;
    tw.weather.force(a.wx || 'calm', { instant: true });
    const setT = () => { tw.state.g.time = a.hour / 24 * 1200; if (a.day) tw.state.g.day = a.day; };
    tw.clock.t = 100; setT();
    // the boat goes to the place first so the tiles and the island load round it
    const bx = diving || eye ? x + 25 : x, bz = diving || eye ? z + 25 : z;
    P.setMode('helm'); B.position.set(bx, 0, bz); B.heading = hd; B.speed = 0;
    tw.advance(0.2);
    for (let k = 0, calm = 0; k < 80 && calm < 4; k++) {
      calm = W.stats.tiles.queued > 0 || W.stats.tiles.buildMs > 0.05 || W.stats.islands.loading ? 0 : calm + 1;
      tw.advance(0.5); B.position.x = bx; B.position.z = bz; B.heading = hd; B.speed = 0; setT();
    }
    for (let k = 0; k < 20; k++) { tw.advance(0.25); B.position.x = bx; B.position.z = bz; B.speed = 0; if (!tw.corals.sites.some((s) => s.state === 'building')) break; }
    tw.clock.t = 130; setT();
    if (!diving && !eye) for (let k = 0; k < 12; k++) { B.speed = a.speed || 0; B.heading = hd; tw.advance(0.5); setT(); }   // a wake behind her
    if (a.stage && !diving) { info.stage = STAGE[a.stage](); for (let k = 0; k < 16; k++) { B.speed = a.speed || 0; B.heading = hd; tw.advance(0.5); setT(); } }
    let yaw = hd;
    if (a.sun) { const s = tw.ocean.uniforms.uSun.value; yaw = Math.atan2(s.x, s.z); }
    const bp = B.position, v = a.view;
    const fogFix = (d0) => { const dd = C.position.distanceTo(bp) - d0, L = tw.ocean.look; tw.scene.fog.near += dd; tw.scene.fog.far += dd; L.fogNear.value += dd; L.fogFar.value += dd; };
    if (diving) {
      const g = W.groundAt(x, z);
      let y = typeof v.dive === 'string' ? g + parseFloat(v.dive.split('+')[1]) : Math.max(v.dive, g + 0.7); y = Math.min(y, -0.5);
      const dyaw = v.yaw ?? yaw;
      __twTeleport(x, z, 'dive', y, dyaw, 0.1); B.position.set(x + 25, 0, z + 25); tw.life.reset?.(P.position);
      for (let k = 0; k < 10; k++) { P.velocity?.set(0, 0, 0); P.position.y = y; if (P.breath != null) P.breath = 1; tw.advance(0.3); setT(); }
      if (a.stage) { info.stage = STAGE[a.stage](); for (let k = 0; k < 20; k++) { P.velocity?.set(0, 0, 0); P.position.y = y; if (P.breath != null) P.breath = 1; tw.danger.health = 1; tw.advance(0.3); setT(); } }
      tw.cam.reset(dyaw, 0.1); tw.cam.settle(); tw.advance(0.05);
      // the camera: 3.2 m behind the diver and 1.3 m to her right, looking along the heading with the pitch asked for
      let ly = dyaw; if (window.__lookAt) ly = Math.atan2(window.__lookAt.x - P.position.x, window.__lookAt.z - P.position.z);
      const px = P.position.x - Math.sin(ly) * 3.2 + Math.cos(ly) * 1.3, pz = P.position.z - Math.cos(ly) * 3.2 - Math.sin(ly) * 1.3;
      const py = Math.min(-0.45, Math.max(W.groundAt(px, pz) + 0.5, P.position.y + 0.3));
      C.position.set(px, py, pz);
      C.lookAt(px + Math.sin(ly) * Math.cos(v.pitch) * 10, py + Math.sin(v.pitch) * 10, pz + Math.cos(ly) * Math.cos(v.pitch) * 10); C.updateMatrixWorld();
      info.diver = [P.position.x, P.position.y, P.position.z].map((q) => +q.toFixed(1)); info.floor = +g.toFixed(1);
    } else if (eye) {
      const g = Math.max(W.groundAt(x, z), 0);
      tw.cam.reset(yaw); tw.cam.settle(); tw.advance(0.1); const d0 = C.position.distanceTo(bp);
      C.position.set(x, g + v.eye, z); C.lookAt(x + Math.sin(yaw) * 30, g + v.eye - 2.2, z + Math.cos(yaw) * 30); C.updateMatrixWorld(); fogFix(d0);
    } else {
      tw.cam.reset(yaw); tw.cam.settle(); tw.advance(0.1);
      if (v !== 'helm') {
        const d0 = C.position.distanceTo(bp);
        if (v.low !== undefined) { const y2 = yaw + 0.5;
          C.position.set(bp.x - Math.sin(y2) * 14, v.low, bp.z - Math.cos(y2) * 14);
          const t = window.__lookAt; if (t) C.lookAt(t.x, 1, t.z); else C.lookAt(bp.x + Math.sin(yaw) * 18, 0, bp.z + Math.cos(yaw) * 18);
        } else { const [up, back, yo, ahead] = v.air, y2 = yaw + yo;
          C.position.set(bp.x - Math.sin(y2) * back, up, bp.z - Math.cos(y2) * back);
          C.lookAt(bp.x + Math.sin(y2) * ahead, 0, bp.z + Math.cos(y2) * ahead); }
        C.updateMatrixWorld(); fogFix(d0);
      }
    }
    if (a.wind) tw.ocean.setWeather({ windSpeed: a.wind, wave: 0.4, chop: 0.5 });   // a true calm (the weather never drops this low by itself)
    const ow = tw.ocean.weather || {};
    Object.assign(info, { at: [+x.toFixed(0), +z.toFixed(0)], depth: +depthAt(x, z).toFixed(1), windMs: +(ow.windSpeed ?? 0).toFixed(1), windKn: +((ow.windSpeed ?? 0) * 1.944).toFixed(0), wave: ow.wave, cam: [C.position.x, C.position.y, C.position.z].map((q) => +q.toFixed(1)), under: !!tw.dive?.under, moon: tw.stars?.stats?.moon?.fraction });
    tw.noRender = false;
    return info;
  };
});
// The machine is shared and short of memory: the browser is sometimes killed. Then the page is opened again and the scene retried.
const skipDone = args.includes('--skip-done');   // skip the scenes shots.jsonl already lists as taken
const done = new Set(skipDone && existsSync(OUT + 'shots.jsonl') ? readFileSync(OUT + 'shots.jsonl', 'utf8').split('\n').filter((l) => l.includes('"windKn"') && !l.includes('"shotErr"')).map((l) => JSON.parse(l).name) : []);
const boot = async () => {
  for (let k = 0; ; k++) {
    let h = null;
    try { h = await open('index.html', 'play=1&mute=1&hour=12'); await install(h); return h; } catch (e) {
      console.log('page lost while loading: ' + String(e.message || e).slice(0, 80)); await h?.browser.close().catch(() => {});
      if (k >= 12) throw e;
      await new Promise((r) => setTimeout(r, 20000));
    }
  }
};
let h = await boot();
for (const [name, a] of list) {
  if (done.has(name)) continue;
  const t0 = Date.now(); let r;
  for (let attempt = 0; attempt < 3; attempt++) {
    try { r = await h.ev((a) => window.__scene(a), a); break; } catch (e) {
      r = { err: String(e.message || e).slice(0, 300) };
      if (!/crashed|closed/i.test(r.err)) { await h.ev(() => { __tw.noRender = false; }).catch(() => {}); break; }
      console.log(`browser lost in ${name}, attempt ${attempt + 1}: opening again`);
      await h.browser.close().catch(() => {}); h = await boot();
    }
  }
  try {
    await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
    if (r.err) throw new Error('no scene');
    await h.page.screenshot({ path: `${OUT}${name}.png` });
    const i = await h.ev(() => { const i = __tw.renderer.info.render; return { calls: i.calls, tris: i.triangles }; });
    Object.assign(r, i);
    await h.ev(() => { __tw.noRender = true; });
  } catch (e) { r.shotErr = String(e.message || e).slice(0, 200); }
  r.name = name; r.secs = Math.round((Date.now() - t0) / 1000); r.errors = h.errors.length;
  appendFileSync(OUT + 'shots.jsonl', JSON.stringify(r) + '\n');
  console.log(JSON.stringify(r));
}
console.log(h.errors.length ? 'CONSOLE:\n' + [...new Set(h.errors)].slice(0, 30).join('\n') : 'no console errors');
await h.browser.close();
