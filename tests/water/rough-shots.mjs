// Rough-sea look shots (the Phase 6 playtest notes): 19 and 21 kn on a broad reach in light rain, day and night, the
// game's own helm camera unless a scene says otherwise. Saves <dir>/<scene>-<label>.png.
// node --import ./tests/zone/on-index.mjs tests/water/rough-shots.mjs <label> [--only=a,b] [--dir=path]
import { open, ROOT } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
const args = process.argv.slice(2), label = args.find((a) => !a.startsWith('--')) || 'now';
const only = (args.find((a) => a.startsWith('--only=')) || '').slice(7);
const DIR = (args.find((a) => a.startsWith('--dir=')) || '--dir=' + ROOT + 'p4shots/water').slice(6);
mkdirSync(DIR, { recursive: true });
const KN = 0.5144;
// kn: wind; hour; speed (m/s); cam: 'helm' or [up, back, yawOffset, lookAhead]; at: [x, z, heading] (default open sea)
export const SCENES = [
  ['day19-helm', { kn: 19, hour: 10.9, speed: 7.5 }],
  ['day19-quarter', { kn: 19, hour: 10.9, speed: 7.5, cam: [4, 22, 0.8, 30] }],
  ['astern21-helm', { kn: 21, hour: 10.9, speed: 8.2 }],
  ['astern21-low', { kn: 21, hour: 10.9, speed: 8.2, cam: [5, 18, 0, 30] }],
  ['night21-helm', { kn: 21, hour: 23, speed: 8.2 }],
  ['night21-high', { kn: 21, hour: 23, speed: 8.2, cam: [45, 60, 0, 40] }],
  ['cays21-helm', { kn: 21, hour: 10.9, speed: 8.2, at: [2900, -150, Math.PI / 2] }],
  ['cays21-low', { kn: 21, hour: 10.9, speed: 8.2, at: [2900, -150, Math.PI / 2], wx: 'breezy', rain: 0.15, cam: [4, 18, 0, 60] }],
  ['spume21-quarter', { kn: 21, hour: 10.9, speed: 8.2, cam: [5, 16, -0.6, 4] }],
  ['night-wade', { hour: 23, speed: 0, at: [150, -150, -0.8], cam: [3, 20, 0, 60], calm: true }],
].filter((s) => !only || only.split(',').some((o) => s[0].startsWith(o)));
const h = await open('index-water.html', 'play=1&hour=12', { width: 1280, height: 720 });
await h.ev(() => { const s = document.createElement('style'); s.textContent = 'body > *:not(canvas) { visibility: hidden !important; }'; document.head.appendChild(s); window.__tw.freeze = true; });
for (const [name, a] of SCENES) {
  const t0 = Date.now();
  const info = await h.ev(async (a) => {
    const tw = window.__tw, B = tw.boat, P = tw.player, W = tw.world;
    const [x, z, hd] = a.at || [900, 900, 0.05];
    tw.weather.force(a.wx || (a.calm ? 'calm' : 'squall'), { instant: true });
    tw.state.g.time = a.hour / 24 * 1200; tw.clock.t = 100;
    P.setMode('helm'); B.position.set(x, 0, z); B.heading = hd; B.speed = 0;
    tw.advance(0.2);
    for (let k = 0, calm = 0; k < 60 && calm < 4; k++) {
      calm = W.stats.tiles.queued > 0 || W.stats.tiles.buildMs > 0.05 || W.stats.islands.loading ? 0 : calm + 1;
      tw.advance(0.5); B.position.x = x; B.position.z = z; B.heading = hd; B.speed = 0;
    }
    tw.clock.t = 130; tw.state.g.time = a.hour / 24 * 1200;
    const wx = () => { if (a.kn) tw.ocean.setWeather({ windSpeed: a.kn * 0.5144, windDir: hd + 0.75, rain: a.rain ?? 0.3 }); };   // wind from the port quarter
    for (let k = 0; k < 24; k++) { wx(); B.speed = a.speed; B.heading = hd; tw.advance(0.5); }
    wx();
    tw.cam.reset(hd); tw.cam.settle(); tw.advance(0.1); wx();
    if (Array.isArray(a.cam)) {
      const [up, back, yo, ahead] = a.cam, C = tw.camera, y2 = hd + yo, bp = B.position;
      const d0 = C.position.distanceTo(bp);
      C.position.set(bp.x - Math.sin(y2) * back, up, bp.z - Math.cos(y2) * back);
      C.lookAt(bp.x + Math.sin(y2) * ahead, 0, bp.z + Math.cos(y2) * ahead); C.updateMatrixWorld();
      const dd = C.position.distanceTo(bp) - d0, L = tw.ocean.look;
      tw.scene.fog.near += dd; tw.scene.fog.far += dd; L.fogNear.value += dd; L.fogFar.value += dd;
    }
    const u = tw.ocean.uniforms;
    return { wind: u.uWind.value.toFixed(2), chop: u.uChop.value.toFixed(2), rain: u.uRain.value.toFixed(2), cap: u.uCap.value.toFixed(2), murk: u.uMurk.value.toFixed(2) };
  }, a);
  await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
  await h.page.screenshot({ path: `${DIR}/${name}-${label}.png`, timeout: 180000 });
  if (args.includes('--noland')) {   // the same frame with the land hidden (sea and sky alone), to see what the land adds
    await h.ev(() => { window.__hid = []; window.__tw.scene.traverse((o) => { if ((o.name === 'terrain' || o.name === 'islands') && o.visible) { o.visible = false; window.__hid.push(o); } }); });
    await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    await h.page.screenshot({ path: `${DIR}/${name}-${label}-noland.png`, timeout: 180000 });
    await h.ev(() => { for (const o of window.__hid) o.visible = true; });
  }
  console.log(name, JSON.stringify(info), ((Date.now() - t0) / 1000).toFixed(0) + 's');
}
console.log(h.errors.length ? h.errors.join('\n') : 'no console errors');
await h.close();
