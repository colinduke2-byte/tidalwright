// Light and water shots (reflections, far shadows): the same views at the same times, for before/after pairs.
//   node --import ./tests/zone/on-index.mjs tests/light/shots.mjs <label> [--only=view,view] [--times=noon,dusk] [--fx=0]
// Saves p4shots/light/<view>-<time>-<label>.png. Views: helm (the home island ahead), sun (helm, looking up-sun), deck,
// dock, tower (the Lantern Cays light), isle (Emberpeak from 350 m), town (Gullhaven harbour), shade (Emberpeak's shadow
// side, looking across it), up (the clouds overhead), low (a low camera beside the boat, the home island behind her). Times: dawn, noon, dusk,
// night, fog, storm. --fx=0 switches reflections and far shadows off through the settings (the old look on the new code).
import { open, ROOT } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
const args = process.argv.slice(2), label = args.find((a) => !a.startsWith('--')) || 'now';
const opt = (k, d) => (args.find((a) => a.startsWith(`--${k}=`)) || `--${k}=${d}`).slice(k.length + 3);
const only = opt('only', ''), times = opt('times', ''), fx = opt('fx', '1') !== '0';
mkdirSync(`${ROOT}p4shots/light`, { recursive: true });
const TIMES = [['dawn', 6.3, 'calm'], ['noon', 12, 'calm'], ['dusk', 19.2, 'calm'], ['night', 23, 'calm'], ['fog', 12, 'fog'], ['storm', 16, 'storm']]
  .filter((t) => !times || times.split(',').includes(t[0]));
const VIEWS = ['helm', 'sun', 'deck', 'dock', 'tower', 'isle', 'town', 'shade', 'up', 'low'].filter((v) => !only || only.split(',').includes(v));
const h = await open('index.html', 'play=1&hour=12', { width: 1280, height: 720 });
await h.ev((fx) => {
  const s = document.createElement('style'); s.textContent = 'body > *:not(canvas) { visibility: hidden !important; }'; document.head.appendChild(s);
  const tw = window.__tw; tw.freeze = true;
  if (!fx && tw.settings.setFx) tw.settings.setFx({ reflections: false, farShadows: false });
}, fx);
for (const view of VIEWS) for (const [time, hour, wx] of TIMES) {
  await h.ev(async ([view, hour, wx]) => {
    const tw = window.__tw, B = tw.boat, P = tw.player, W = tw.world, C = tw.camera;
    const { ISLANDS } = await import('/atlas.js'); const { SHARED } = await import('/shared.js');
    const setT = () => { tw.state.g.time = hour / 24 * 1200; };
    tw.weather.force(wx, { instant: true }); setT(); tw.advance(0.2);
    const sun = SHARED.sunDir.value, sx = sun.x, sz = sun.z, sl = Math.hypot(sx, sz) || 1;
    let cam = null;   // a hand-placed camera: [x, y, z, look x, y, z]
    const wait = async () => { for (let k = 0, calm = 0; k < 60 && calm < 3; k++) { calm = W.stats.tiles.queued > 0 || W.stats.islands.loading ? 0 : calm + 1; tw.advance(0.5); } };
    if (view === 'helm') { B.position.set(95, 0, -150); B.heading = Math.atan2(0 - 95, 0 + 150); }
    else if (view === 'sun') { B.position.set(-sx / sl * 150, 0, -sz / sl * 150 - 20); B.heading = Math.atan2(sx, sz); }   // the island between her and the sun
    else if (view === 'deck') { B.position.set(95, 0, -150); B.heading = Math.atan2(0 - 95, 0 + 150) + 0.5; }
    else if (view === 'dock') { B.position.set(11, 0, -56); B.heading = 0.4; }
    else if (view === 'up' || view === 'low') { B.position.set(60, 0, -120); B.heading = 2.2; }
    else if (view === 'shade') { const I = ISLANDS.find((q) => q.id === 'volcano'), d = I.r * 0.75 + 260; B.position.set(I.x - sx / sl * d + sz / sl * 120, 0, I.z - sz / sl * d - sx / sl * 120); B.heading = Math.atan2(-sz, sx); }   // down-sun of the island, a little off the shadow's middle, sailing across it
    else if (view === 'tower') { const { TOWER } = await import('/lighthouse.js'); B.position.set(TOWER.X - 46, 0, TOWER.Z + 30); B.heading = 1.2;
      cam = [TOWER.X - 2.5, TOWER.TOP + 3.2, TOWER.Z + 2.0, TOWER.X - 60, 0, TOWER.Z + 44]; }
    else if (view === 'isle') { const I = ISLANDS.find((q) => q.id === 'volcano'), d = I.r + 350, l = Math.hypot(I.x, I.z); const x = I.x - I.x / l * d, z = I.z - I.z / l * d; B.position.set(x, 0, z); B.heading = Math.atan2(I.x - x, I.z - z); }
    else if (view === 'town') { const L = tw.town.layout || tw.town.computeLayout(), q = L.spots.quayEnd, r = L.spots.quayRoot, dx = q.x - r.x, dz = q.z - r.z, l = Math.hypot(dx, dz) || 1;
      B.position.set(q.x + dx / l * 70, 0, q.z + dz / l * 70); B.heading = Math.atan2(-dx, -dz); }
    B.speed = 0; P.setMode('helm'); tw.advance(3); tw.cam.reset(B.heading); tw.cam.settle(); await wait(); setT(); tw.advance(2); setT(); tw.advance(0.2);
    const f = { x: Math.sin(B.heading), z: Math.cos(B.heading) }, bx = B.position.x, bz = B.position.z;
    if (view === 'deck') cam = [bx - f.x * 2.2 + f.z * 0.5, 2.9, bz - f.z * 2.2 - f.x * 0.5, bx + f.x * 30 - f.z * 6, 0.3, bz + f.z * 30 + f.x * 6];
    if (view === 'dock') cam = [-0.6, 2.7, -44, bx + 1, 1.2, bz + 1];
    if (view === 'up') cam = [bx, 3, bz, bx + f.x * 10, 3 + 22, bz + f.z * 10];
    if (view === 'low') cam = [bx + f.z * 13 + f.x * 3, 1.5, bz - f.x * 13 + f.z * 3, bx, 1.6, bz];
    if (view === 'shade') { const I = ISLANDS.find((q) => q.id === 'volcano'), mx = I.x - sx / sl * (I.r + 150), mz = I.z - sz / sl * (I.r + 150); cam = [mx + sz / sl * 620 - sx / sl * 250, 95, mz - sx / sl * 620 - sz / sl * 250, mx, 0, mz]; }   // from the side and above: the island and the sea down-sun of it
    if (cam) { C.position.set(cam[0], cam[1], cam[2]); C.lookAt(cam[3], cam[4], cam[5]); C.updateMatrixWorld(); }
  }, [view, hour, wx]);
  await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
  await h.page.screenshot({ path: `${ROOT}p4shots/light/${view}-${time}-${label}.png`, timeout: 180000 });
  console.log(`${view}-${time}`);
}
console.log(h.errors.length ? h.errors.join('\n') : 'no console errors');
await h.close();
