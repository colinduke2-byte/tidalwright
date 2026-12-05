// Wetwork shots: spray (close and far, fair and strong wind), rain on the sea (above and below), other boats in the water.
//   node tests/water/wetwork-shots.mjs <label> [--only=a,b] [--base=<commit>]
// Writes p4shots/wetwork/<scene>-<label>.png. --base=<commit>: serve that commit's water files instead (before shots);
// the companion boats are then plain models in the water, as any second boat was before ocean.hulls existed.
import { createRequire } from 'module';
import { readFileSync, existsSync } from 'fs';
import { join, extname } from 'path';
const ROOT = new URL('../../', import.meta.url).pathname;
import { execFileSync } from 'child_process';
import { mkdirSync } from 'fs';
const args = process.argv.slice(2), label = args.find((a) => !a.startsWith('--')) || 'now';
const only = (args.find((a) => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean);
const base = (args.find((a) => a.startsWith('--base=')) || '').slice(7);
const fast = args.includes('--fast');   // a shorter run-up (for a quick look while tuning)
mkdirSync(`${ROOT}p4shots/wetwork`, { recursive: true });
// [name, hour, weather, view, opts]: speed m/s, rain (overrides the sea's rain uniform), boats (companions: [tier, dx, dz]), dive (depth)
const SC = [
  ['spray-close-fair', 12, 'calm', 'bowclose', { speed: 4.6 }],
  ['spray-far-fair', 12, 'calm', 'far', { speed: 4.6 }],
  ['spray-close-gale', 15, 'squall', 'bowclose', { speed: 5.2 }],
  ['spray-wake-gale', 15, 'squall', 'quarter', { speed: 5.2 }],
  ['spray-far-gale', 15, 'squall', 'far', { speed: 5.2 }],
  ['spray-far-storm', 15, 'storm', 'far', { speed: 5.0 }],
  ['spray-close-night', 23, 'breezy', 'bowclose', { speed: 4.8 }],
  ['rain-helm-storm', 14, 'storm', 'helm', { speed: 3 }],
  ['rain-close-storm', 14, 'storm', 'down', { speed: 0 }],
  ['rain-close-light', 14, 'squall', 'down', { speed: 0, rain: 0.3 }],
  ['rain-close-mid', 14, 'squall', 'down', { speed: 0, rain: 0.6 }],
  ['rain-far-storm', 14, 'storm', 'far', { speed: 3 }],
  ['rain-below-storm', 14, 'storm', 'dive', { dive: -2.2 }],
  ['rain-below-light', 14, 'squall', 'dive', { dive: -2.2, rain: 0.3 }],
  ['rain-below-deep', 14, 'storm', 'dive', { dive: -7 }],
  ['boats-noon', 12, 'calm', 'pair', { speed: 4.2, boats: [[0, -7.5, 3], [2, 9, -6]] }],
  ['boats-noon-wl', 12, 'calm', 'otherwl', { speed: 4.2, boats: [[0, -7.5, 3]] }],
  ['boats-noon-deck', 12, 'calm', 'otherdeck', { speed: 4.2, boats: [[0, -7.5, 3]] }],
  ['boats-night', 23, 'calm', 'pair', { speed: 4.2, boats: [[0, -7.5, 3], [2, 9, -6]] }],
  ['boats-night-wl', 23, 'calm', 'otherwl', { speed: 4.2, boats: [[0, -7.5, 3]] }],
  ['boats-three-noon', 12, 'breezy', 'high', { speed: 4.5, boats: [[1, -9, 4], [3, 12, -8], [0, -4, -16]] }],
  // the wet line and the thin foam ring at the waterline: the player's boat at rest from outside and from the deck, and every hull class
  ['wl-own-calm-noon', 12, 'calm', 'ownwl', { speed: 0 }],
  ['wl-own-breezy-noon', 12, 'breezy', 'ownwl', { speed: 0 }],
  ['wl-own-storm-noon', 12, 'storm', 'ownwl', { speed: 0 }],
  ['wl-own-calm-dusk', 18.6, 'calm', 'ownwl', { speed: 0 }],
  ['wl-own-storm-dusk', 18.6, 'storm', 'ownwl', { speed: 0 }],
  ['wl-deck-calm-noon', 12, 'calm', 'owndeck', { speed: 0 }],
  ['wl-deck-breezy-noon', 12, 'breezy', 'owndeck', { speed: 0 }],
  ['wl-deck-storm-dusk', 18.6, 'storm', 'owndeck', { speed: 0 }],
  ['wl-own-breezy-sail', 12, 'breezy', 'ownwl', { speed: 3.6 }],
  ['wl-tier0-calm', 12, 'calm', 'otherwl', { speed: 0, boats: [[0, -7.5, 3]] }],
  ['wl-tier1-calm', 12, 'calm', 'otherwl', { speed: 0, boats: [[1, -7.5, 3]] }],
  ['wl-tier2-breezy', 12, 'breezy', 'otherwl', { speed: 0, boats: [[2, -7.5, 3]] }],
  ['wl-tier3-breezy', 12, 'breezy', 'otherwl', { speed: 0, boats: [[3, -9, 3]] }],
  ['wl-tier0-storm-dusk', 18.6, 'storm', 'otherwl', { speed: 0, boats: [[0, -7.5, 3]] }],
  ['wl-tier4-calm', 12, 'calm', 'smallwl', { speed: 0, boats: [[4, -3.5, 1.5]] }],
  ['wl-tier4-breezy', 12, 'breezy', 'smallwl', { speed: 0, boats: [[4, -3.5, 1.5]] }],
  ['wl-tier5-calm', 12, 'calm', 'smallwl', { speed: 0, boats: [[5, -4.5, 1.5]] }],
  ['wl-tier5-breezy', 12, 'breezy', 'smallwl', { speed: 0, boats: [[5, -4.5, 1.5]] }],
  ['boats-below', 12, 'calm', 'under', { speed: 3, boats: [[0, -7.5, 3]] }],
];
// (its own page opener: the baseline routes must be in place before the page loads, and a loaded machine needs long timeouts)
const { chromium } = createRequire(import.meta.url)('playwright');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.css': 'text/css' };
const BASE = new Set(base ? ['ocean.js', 'dive.js', 'weather.js', 'ship.js', 'sky.js', 'town.js', 'remote-players.js'] : []);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
page.setDefaultTimeout(600000);
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push('error: ' + m.text()); });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
await page.route('http://tw.test/**', (route) => {
  const rel = decodeURIComponent(new URL(route.request().url()).pathname).slice(1), f = join(ROOT, rel);
  if (BASE.has(rel)) return route.fulfill({ status: 200, contentType: 'text/javascript', body: execFileSync('git', ['show', `${base}:${rel}`], { cwd: ROOT, maxBuffer: 1 << 26 }) });
  if (!existsSync(f)) return route.fulfill({ status: 404, body: 'not found' });
  route.fulfill({ status: 200, contentType: TYPES[extname(f)] ?? 'application/octet-stream', body: readFileSync(f) });
});
await page.goto('http://tw.test/index.html?play=1&hour=12&mute=1', { timeout: 600000 });
await page.waitForFunction(() => window.__tw && window.__tw.player, null, { timeout: 600000 });
const h = { page, errors, ev: (fn, arg) => page.evaluate(fn, arg), close: () => browser.close() };
await h.ev(() => { const s = document.createElement('style'); s.textContent = 'body > *:not(canvas) { visibility: hidden !important; }'; document.head.appendChild(s); window.__tw.freeze = true; window.__wwBoats = []; });
for (const [name, hour, wx, view, o] of SC) {
  if (only.length && !only.some((k) => name.startsWith(k))) continue;
  await h.page.evaluate(`(async () => {
    const tw = __tw, B = tw.boat, C = tw.camera, O = ${JSON.stringify(o)}, T = ${hour} / 24 * 1200;
    const ship = await import('./ship.js'), oc = await import('./ocean.js'), THREE = await import('three');
    for (const c of window.__wwBoats) { tw.scene.remove(c.group); c.handle?.remove(); }
    window.__wwBoats = [];
    tw.weather.force('${wx}', { instant: true });
    tw.player.setMode('helm'); B.position.set(-2142, 0, 1289); B.heading = 1.658; B.speed = O.speed ?? 4; B.autoTrim = true;
    for (let i = 0; i < ${fast ? 5 : 16}; i++) { tw.state.g.time = T; B.speed = Math.max(B.speed, O.speed ?? 0); tw.advance(0.5); }
    tw.cam.reset(B.heading); tw.cam.settle();
    // companions keep station on her through the last seconds, so their wakes and foam have settled
    const place = () => {
      const hh = B.heading, c = Math.cos(hh), s = Math.sin(hh), p = B.position, t = tw.clock.t;
      for (const b of window.__wwBoats) {
        const x = p.x + b.dx * c + b.dz * s, z = p.z - b.dx * s + b.dz * c;
        const f = tw.ocean.heightAt(x + s * b.L * 0.3, z + c * b.L * 0.3, t), a = tw.ocean.heightAt(x - s * b.L * 0.3, z - c * b.L * 0.3, t);
        b.group.position.set(x, (f + a) / 2, z); b.group.rotation.set(-Math.atan2(f - a, b.L * 0.6) * 0.8, hh, 0.12);
        b.group.updateMatrixWorld(true);
        if (b.handle) { b.handle.speed = B.speed; b.handle.heel = -0.12; }
      }
    };
    for (const [tier, dx, dz] of O.boats ?? []) {
      const wet = ship.makeHullWet ? ship.makeHullWet() : null, model = ship.buildBoatModel(oc.LOOK, wet ? { wet } : undefined); if (tier) ship.refitBoatModel(model, oc.LOOK, { tier });
      const group = new THREE.Group(); group.rotation.order = 'YXZ'; group.add(model.root); tw.scene.add(group);
      const b = { group, dx, dz, L: [7, 9.4, 13, 14.6, 3.5, 6][tier], handle: null };
      if (tw.ocean.hulls) b.handle = tw.ocean.hulls.add({ object: group, tier, wake: true, wet });
      window.__wwBoats.push(b);
    }
    for (let i = 0; i < ${fast ? 25 : 60}; i++) { tw.state.g.time = T; if (O.speed) B.speed = Math.max(B.speed, O.speed * 0.97); tw.advance(0.1); place(); tw.ocean.hulls?.sync(tw.clock.t); }
    const ob = window.__wwBoats[0]?.group.position.clone();
    if (O.dive || '${view}' === 'under') {
      const at = ob ? [ob.x - 4, ob.z + 4] : [B.position.x - 14, B.position.z + 6];
      __twTeleport(at[0], at[1], 'dive', O.dive ?? -2.6, 0.4);
      for (let i = 0; i < 10; i++) { tw.state.g.time = T; tw.advance(0.2); tw.ocean.hulls?.sync(tw.clock.t); }
    }
    if (O.rain != null) tw.ocean.uniforms.uRain.value = O.rain;
    const look = (dx, dy, dz, tx, ty, tz, fov = 45, o = B.position, hh = B.heading) => {
      const c = Math.cos(hh), s = Math.sin(hh);
      const Wp = (x, y, z) => [o.x + x * c + z * s, y, o.z - x * s + z * c];
      C.position.set(...Wp(dx, dy, dz)); C.fov = fov; C.updateProjectionMatrix(); C.lookAt(...Wp(tx, ty, tz)); B.viewFade(C.position, null, false, 0.016);
    };
    const V = '${view}', P = tw.player.position;
    if (V === 'dive') { C.position.set(P.x + 2.5, P.y - 0.4, P.z + 2.5); C.fov = 70; C.updateProjectionMatrix(); C.lookAt(P.x + 5, P.y + 3.2, P.z + 6.5); }   // (beside the diver, looking up and away)
    if (V === 'bowclose') look(-3.2, 1.1, 6.2, 0, 0.35, 3.0, 50);
    if (V === 'quarter') look(-5.5, 1.6, -7.5, 0.5, 0.2, -1.0, 50);
    if (V === 'far') look(-34, 5, 6, 0, 0.5, 0, 30);
    if (V === 'down') look(-2.5, 2.4, 9, -6, 0, 15, 55);
    if (V === 'pair') look(-1, 7.5, -19, 0.5, 0.5, 3, 50);
    if (V === 'high') look(2, 17, -30, 1, 0, 0, 50);
    if (V === 'ownwl') look(-4.6, 0.9, -1.6, -0.2, 0.15, 0.4, 45);
    if (V === 'owndeck') look(-1.1, 1.75, 0.2, -1.55, 0.0, 1.4, 55);
    if (V === 'smallwl') look(-2.6, 0.55, -1.7, 0, 0.1, 0.3, 45, ob);
    if (V === 'otherwl') look(-4.2, 0.9, -3.2, 0, 0.15, 1.2, 45, ob);
    if (V === 'otherdeck') look(-2.2, 3.4, -5.8, 0, 0.6, 0.2, 50, ob);
    if (V === 'under') { C.position.set(ob.x - 3.2, -2.4, ob.z + 3.6); C.fov = 65; C.updateProjectionMatrix(); C.lookAt(ob.x, 0.4, ob.z); }
  })()`);
  await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
  await h.page.screenshot({ path: `${ROOT}p4shots/wetwork/${name}-${label}.png`, timeout: 300000 });
  console.log(name);
}
console.log(h.errors.length ? h.errors.slice(0, 10).join('\n') : 'no console errors');
await h.close();
