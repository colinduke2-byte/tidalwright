// Water look shots (agent Q). node tests/water/shots.mjs <label> [--only=a,b] [--page=index-water.html]
// Each scene: place the boat, set the hour and the weather, advance, set the camera (helm, or a free orbit camera),
// hide the HUD and save p4shots/water/<scene>-<label>.png. Same clock for every label so before/after line up.
import { open, ROOT } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
const args = process.argv.slice(2), label = args.find((a) => !a.startsWith('--')) || 'now';
const only = (args.find((a) => a.startsWith('--only=')) || '').slice(7);
const PAGE = (args.find((a) => a.startsWith('--page=')) || '--page=index-water.html').slice(7);
mkdirSync(ROOT + 'p4shots/water', { recursive: true });
// cam: 'helm' | [up, back, yawOffset(rad from heading), lookAhead]
export const SCENES = [
  ['night-wind-helm', { x: 900, z: 900, h: 1.0, hour: 23, speed: 4, wind: 12.9, wave: 1.8, chop: 1.8 }],
  ['night-wind-orbit', { x: 900, z: 900, h: 1.0, hour: 23, speed: 4, wind: 12.9, wave: 1.8, chop: 1.8, cam: [60, 110, 0, 60], sun: true }],
  ['night-storm', { x: 900, z: 900, h: 1.0, hour: 23, wx: 'storm', speed: 4, cam: [30, 70, 0.5, 40] }],
  ['red-sail-noon', { x: 900, z: 900, h: 1.0, hour: 12, speed: 3, cam: [3, 14, 0.9, 20] }],
  ['red-sail-sunset', { x: 900, z: 900, h: 1.0, hour: 19.0, speed: 3, sun: true, cam: [3, 14, 0.9, 20] }],
  ['red-sail-low', { x: 900, z: 900, h: 1.0, hour: 12, speed: 3, cam: [2.5, 24, 2.4, 20] }],
  ['shelf-home-noon', { x: -300, z: -120, h: 1.19, hour: 12, speed: 0, cam: [60, 70, 0, 120] }],
  ['shelf-atoll-noon', { island: 'atoll', off: 120, hour: 12, speed: 0, cam: [90, 80, 0, 150] }],
  ['shelf-atoll-sunset', { island: 'atoll', off: 120, hour: 19.3, speed: 0, sun: true, cam: [90, 80, 0, 150] }],
  ['night-rain', { x: 900, z: 900, h: 1.0, hour: 23, wx: 'squall', speed: 4, cam: [5, 18, 0.6, 10] }],
  ['night-storm-low', { x: 900, z: 900, h: 1.0, hour: 23, wx: 'storm', speed: 4, cam: [5, 18, 0.6, 10] }],
  ['day-rain', { x: 900, z: 900, h: 1.0, hour: 12, wx: 'squall', speed: 4, cam: [5, 18, 0.6, 10] }],
  ['chop-stern', { x: 900, z: 900, h: 1.0, hour: 10.9, speed: 8.2, wind: 10.8, wave: 1.6, chop: 1.7, rain: 0.3, cam: [6, 20, 0, 40] }],
  ['chop-quarter', { x: 900, z: 900, h: 1.0, hour: 10.9, speed: 8.2, wind: 9.8, wave: 1.5, chop: 1.6, rain: 0.3, cam: [4, 22, 0.8, 30] }],
  ['chop-high', { x: 900, z: 900, h: 1.0, hour: 10.9, speed: 8.2, wind: 10.8, wave: 1.6, chop: 1.7, rain: 0.3, cam: [60, 90, 0.5, 40] }],
  ['calm-stern', { x: 900, z: 900, h: 1.0, hour: 10.9, speed: 3, wind: 1.0, wave: 0.3, chop: 0.3, rain: 0, cam: [4, 22, 0.8, 30] }],
  ['night-wading', { wade: true, hour: 23, speed: 0 }],
  ['day-wading', { wade: true, hour: 12, speed: 0 }],
  ['night-wade', { x: 150, z: -150, h: -0.8, hour: 23, speed: 0, cam: [3, 20, 0, 60] }],
  ['night-shallows', { x: 150, z: -150, h: -0.8, hour: 23, speed: 0, cam: [45, 60, 0, 60] }],
  ['day-wade', { x: 150, z: -150, h: -0.8, hour: 12, speed: 0, cam: [3, 20, 0, 60] }],
  ['day-wind-orbit', { x: 900, z: 900, h: 1.0, hour: 12, speed: 4, wind: 12.9, wave: 1.8, chop: 1.8, cam: [60, 110, 0, 60] }],
].filter((s) => !only || only.split(',').some((o) => s[0].startsWith(o)));
if (process.argv[1].endsWith('night-shots.mjs')) {
  const h = await open(PAGE, 'play=1&hour=12', { width: 1280, height: 720 });
  await h.ev(() => { const s = document.createElement('style'); s.textContent = 'body > *:not(canvas) { visibility: hidden !important; }'; document.head.appendChild(s); window.__tw.freeze = true; });
  for (const [name, a] of SCENES) {
    const t0 = Date.now();
    await h.ev(async (a) => {
      const tw = window.__tw, B = tw.boat, P = tw.player, W = tw.world;
      const { ISLANDS } = await import('/atlas.js');
      let x = a.x, z = a.z, hd = a.h;
      if (a.island) { const I = ISLANDS.find((q) => q.id === a.island), dx = -I.x, dz = -I.z, l = Math.hypot(dx, dz), d = I.r + a.off; x = I.x + dx / l * d; z = I.z + dz / l * d; hd = Math.atan2(I.x - x, I.z - z); }
      tw.weather.force(a.wx || 'calm', { instant: true });
      tw.state.g.time = a.hour / 24 * 1200;
      tw.clock.t = 100;
      if (a.wade) {
        const gA = tw.world.groundAt;
        let wx = 0, wz = 0;
        for (let r = 120; r < 260; r += 1) { const px = -Math.cos(0.6) * r, pz = -Math.sin(0.6) * r; if (gA(px, pz) < -0.45) { wx = px; wz = pz; break; } }
        x = wx; z = wz; hd = Math.atan2(-wx, -wz) + Math.PI;
        B.position.set(x - 40, 0, z - 40); P.setMode('walk', { x, z, facing: Math.atan2(wx, wz) });
      } else
      P.setMode('helm'); B.position.set(x, 0, z); B.heading = hd; B.speed = 0;
      tw.advance(0.2);
      for (let k = 0, calm = 0; k < 60 && calm < 4; k++) {
        calm = W.stats.tiles.queued > 0 || W.stats.tiles.buildMs > 0.05 || W.stats.islands.loading ? 0 : calm + 1;
        tw.advance(0.5); B.position.x = x; B.position.z = z; B.heading = hd; B.speed = 0;
      }
      tw.clock.t = 130; tw.state.g.time = a.hour / 24 * 1200;
      // sail the last 12 s at a fixed speed along the heading so there is a wake
      for (let k = 0; k < 24; k++) { B.speed = a.speed; B.heading = hd; tw.advance(0.5); }
      let yaw = hd;
      if (a.sun) { const s = tw.ocean.uniforms.uSun.value; yaw = Math.atan2(s.x, s.z); }
      tw.cam.reset(yaw); tw.cam.settle(); tw.advance(0.1);
      if (Array.isArray(a.cam)) {
        const [up, back, yo, ahead] = a.cam, C = tw.camera, y2 = yaw + yo, bp = B.position;
        const d0 = C.position.distanceTo(bp);
        C.position.set(bp.x - Math.sin(y2) * back, up, bp.z - Math.cos(y2) * back);
        C.lookAt(bp.x + Math.sin(y2) * ahead, 0, bp.z + Math.cos(y2) * ahead); C.updateMatrixWorld();
        const dd = C.position.distanceTo(bp) - d0, L = tw.ocean.look;
        tw.scene.fog.near += dd; tw.scene.fog.far += dd; L.fogNear.value += dd; L.fogFar.value += dd;
      }
      tw.ocean.setWarmCloudy(a.warm || 0);
      if (a.wind) tw.ocean.setWeather({ windSpeed: a.wind, wave: a.wave ?? 0.4, chop: a.chop ?? 0.5 });   // a true calm (the weather never drops this low on its own)
    }, a);
    await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
    await h.page.screenshot({ path: `${ROOT}p4shots/water/${name}-${label}.png` });
    console.log(name, ((Date.now() - t0) / 1000).toFixed(0) + 's');
  }
  console.log(h.errors.length ? h.errors.join('\n') : 'no console errors');
  await h.close();
}
