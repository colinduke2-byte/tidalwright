// Water look shots for before/after comparisons: from the helm, low over the water, and diving looking up, at noon, dusk,
// night and in a storm, over shallow water off the home island (where the seabed shows through) and over open sea.
//   node --import ./tests/zone/on-index.mjs tests/water/look.mjs <label> [--only=a,b] [--ov=<dir>]
// --only: scenes whose name starts with one of these. --ov=<dir>: serve the files listed in <dir>/LIST from <dir> instead
// (the old code, for the "before" shots). Saves p4shots/water/look-<scene>-<label>.png; same clock for every label.
// Fails on console errors.
import { open, ROOT } from '../dive/harness.mjs';
import { mkdirSync, readFileSync } from 'fs';
import { hold, picture } from './still.mjs';
const args = process.argv.slice(2), label = args.find((a) => !a.startsWith('--')) || 'now';
const only = (args.find((a) => a.startsWith('--only=')) || '').slice(7);
const ovDir = (args.find((a) => a.startsWith('--ov=')) || '').slice(5);
const override = ovDir ? Object.fromEntries(readFileSync(ovDir + '/LIST', 'utf8').trim().split(/\s+/).map((f) => [f, readFileSync(ovDir + '/' + f, 'utf8')])) : {};
mkdirSync(ROOT + 'p4shots/water', { recursive: true });
const SH = { x: 150, z: -150, h: -0.8 };          // the home shallows (sand and reef a few metres down)
const SEA = { x: 900, z: 900, h: 1.0 };           // open sea
const T = { noon: { hour: 12 }, dusk: { hour: 19.3, sun: true }, night: { hour: 23, sun: true }, storm: { hour: 11, wx: 'storm' } };
// view: 'helm' | 'low' (2 m over the water beside her, looking past her bow) | 'up' (diving 4 m down, looking up at her)
const SCENES = [];
for (const [tn, tv] of Object.entries(T)) {
  SCENES.push([`helm-${tn}`, { ...SH, ...tv, view: 'helm', speed: 3 }]);
  SCENES.push([`low-${tn}`, { ...SH, ...tv, view: 'low', speed: 3 }]);
  SCENES.push([`up-${tn}`, { ...SH, ...tv, view: 'up', speed: 0 }]);
  SCENES.push([`sea-${tn}`, { ...SEA, ...tv, view: 'low', speed: 4 }]);
}
const list = SCENES.filter((s) => !only || only.split(',').some((o) => s[0].startsWith(o)));
const h = await open('index.html', 'play=1&mute=1&hour=12', { override });
h.page.setDefaultTimeout(300000);
await h.ev(() => { const s = document.createElement('style'); s.textContent = 'body > *:not(canvas) { visibility: hidden !important; }'; document.head.appendChild(s); window.__tw.freeze = true; });
await hold(h);
for (const [name, a] of list) {
  const r = await h.ev((a) => {
    const tw = window.__tw, B = tw.boat, P = tw.player, W = tw.world;
    tw.weather.force(a.wx || 'calm', { instant: true });
    const setT = () => { tw.state.g.time = a.hour / 24 * 1200; };
    tw.clock.t = 100; setT();
    P.setMode('helm'); B.position.set(a.x, 0, a.z); B.heading = a.h; B.speed = 0;
    tw.advance(0.2);
    for (let k = 0, calm = 0; k < 60 && calm < 4; k++) {
      calm = W.stats.tiles.queued > 0 || W.stats.tiles.buildMs > 0.05 || W.stats.islands.loading ? 0 : calm + 1;
      tw.advance(0.5); B.position.x = a.x; B.position.z = a.z; B.heading = a.h; B.speed = 0; setT();
    }
    tw.clock.t = 130; setT();
    for (let k = 0; k < 16; k++) { B.speed = a.speed; B.heading = a.h; tw.advance(0.5); setT(); }   // a wake behind her
    let yaw = a.h;
    if (a.sun) { const s = tw.ocean.uniforms.uSun.value; yaw = Math.atan2(s.x, s.z); }
    const bp = B.position.clone();
    if (a.view === 'up') {
      __twTeleport(bp.x - Math.sin(yaw) * 9, bp.z - Math.cos(yaw) * 9, 'dive', -4, yaw, 0.5);
      for (let k = 0; k < 8; k++) { P.velocity?.set(0, 0, 0); tw.advance(0.25); setT(); }
      tw.cam.reset(yaw, 0.5); tw.cam.settle(); tw.advance(0.05);
    } else {
      tw.cam.reset(yaw); tw.cam.settle(); tw.advance(0.1);
      if (a.view === 'low') {
        const C = tw.camera, y2 = yaw + 0.5, d0 = C.position.distanceTo(bp);
        C.position.set(bp.x - Math.sin(y2) * 14, 2.0, bp.z - Math.cos(y2) * 14);
        C.lookAt(bp.x + Math.sin(yaw) * 18, 0, bp.z + Math.cos(yaw) * 18); C.updateMatrixWorld();
        const dd = C.position.distanceTo(bp) - d0, L = tw.ocean.look;
        tw.scene.fog.near += dd; tw.scene.fog.far += dd; L.fogNear.value += dd; L.fogFar.value += dd;
      }
    }
    return { under: tw.dive?.under, y: +tw.camera.position.y.toFixed(1) };
  }, a);
  const { rgba } = await picture(h, { path: `${ROOT}p4shots/water/look-${name}-${label}.png` });
  if (rgba.every((v, i) => (i & 3) === 3 || v === rgba[i & 3])) h.errors.push(`error: ${name} is one flat colour, nothing was drawn`);
  console.log(name.padEnd(12), `camera y ${r.y}${r.under ? ' (under water)' : ''}`);
}
console.log(h.errors.length ? 'CONSOLE:\n' + h.errors.join('\n') : 'no console errors');
await h.browser.close();
if (h.errors.length) process.exit(1);
