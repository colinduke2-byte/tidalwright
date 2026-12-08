// A/B: the surface camera (helm, on foot, swimming) with the new camera.js against the camera.js from before the dive
// rig. node tests/dive/ab-surface.mjs <path to old camera.js>. Prints the largest difference in camera position (m)
// and direction (rad) over the same scripted run; both should be ~0.
import { readFileSync } from 'fs';
import { open } from './harness.mjs';
const old = readFileSync(process.argv[2], 'utf8');
async function run(override) {
  const h = await open('index-dive.html', 'play=1&hour=11&mute=1', { override });
  const out = await h.ev(() => {
    __tw.noRender = true;
    const T = __tw, rec = [], c = T.camera, q = new c.position.constructor();
    const snap = (tag) => { c.getWorldDirection(q); rec.push([tag, c.position.x, c.position.y, c.position.z, q.x, q.y, q.z, c.fov, c.near]); };
    const run = (tag, secs, each) => { for (let i = 0, n = Math.round(secs * 30); i < n; i++) { if (each) each(i); T.advance(1 / 30); if (i % 3 === 0) snap(tag); } };
    // the same start every time (the page ran a few real frames before the test froze it)
    T.clock.t = 100; T.boat.position.set(0.5, 0, -70); T.boat.heading = 3.0; T.boat.speed = 0; T.state.g.time = 11 / 24 * 1200; T.cam.reset(3.0); T.cam.zoom = 1.5; T.cam.settle(); T.advance(6);
    T.clock.t = 200; T.boat.position.set(0.5, 0, -70); T.boat.heading = 3.0; T.boat.speed = 1; T.cam.reset(3.0); T.cam.settle();
    // helm: sail, steer, look around, dive view toggle, zoom
    T.keys.add('KeyD'); run('helm-steer', 3); T.keys.delete('KeyD');
    run('helm-look', 2, (i) => T.cam.look(6, i < 30 ? 2 : -2));
    T.cam.diveView = true; run('helm-diveview', 2.5); T.cam.diveView = false; run('helm-back', 2);
    T.cam.zoom = 0.8; run('helm-zoom', 1.5);
    // on foot on the dock: walk and look
    T.player.setMode('walk', { x: T.world.dock.x, z: T.world.dock.zroot - 8, facing: 0 }); T.cam.reset(0.4); T.cam.settle();
    T.keys.add('KeyW'); run('walk', 3, (i) => T.cam.look(3, i % 20 < 10 ? 1.5 : -1.5)); T.keys.delete('KeyW');
    T.cam.footZoom = 1.4; run('walk-zoom', 1);
    // swimming at the surface (no diving)
    T.player.setMode('swim', { x: 30, z: -118, facing: 0 }); T.cam.reset(1.0); T.cam.settle();
    T.keys.add('KeyW'); run('swim', 4, (i) => T.cam.look(-4, i % 30 < 15 ? 2 : -2)); T.keys.delete('KeyW');
    // jump overboard from the helm
    T.player.setMode('helm'); T.cam.reset(T.boat.heading); T.cam.settle(); run('helm2', 1);
    T.pressed.add('KeyE'); run('overboard', 3);
    return { rec, mode: T.player.mode, cap: T.cam.mode };
  });
  await h.close();
  return out;
}
const A = await run({}), B = await run(process.argv[3] === 'self' ? {} : { 'camera.js': old });
const per = {};
let worstP = 0, worstD = 0, at = '', worstF = 0;
for (let i = 0; i < Math.min(A.rec.length, B.rec.length); i++) {
  const a = A.rec[i], b = B.rec[i];
  const dp = Math.hypot(a[1] - b[1], a[2] - b[2], a[3] - b[3]), dd = Math.acos(Math.min(1, a[4] * b[4] + a[5] * b[5] + a[6] * b[6]));
  per[a[0]] = Math.max(per[a[0]] ?? 0, dp);
  if (dp > worstP) { worstP = dp; at = a[0] + '#' + i; } if (dd > worstD) worstD = dd; worstF = Math.max(worstF, Math.abs(a[7] - b[7]), Math.abs(a[8] - b[8]));
}
console.log(JSON.stringify(per));
console.log(`samples ${A.rec.length}/${B.rec.length}, end mode ${A.mode}/${B.mode}`);
console.log(`largest camera position difference ${worstP.toExponential(2)} m (at ${at}), direction ${worstD.toExponential(2)} rad, fov/near ${worstF.toExponential(2)}`);
// On foot the run is exactly repeatable, so the difference must be zero. At the helm the boat's own state differs a few
// millimetres from one page load to the next (run with a third argument `self` to compare the new camera with itself).
const foot = Math.max(per.walk, per['walk-zoom'], per.swim);
if (!(foot < 1e-9 && worstP < 0.01 && worstD < 1e-4 && worstF === 0)) process.exitCode = 1;
console.log(foot < 1e-9 && worstP < 0.01 && worstD < 1e-4 && worstF === 0 ? 'PASS surface camera unchanged (on foot exactly; helm within the run-to-run noise of the boat)' : 'FAIL');
