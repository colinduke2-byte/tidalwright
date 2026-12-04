// node tests/shark/look.mjs : close-up beauty shots of each species (calm and in threat display) -> p4shots/shark/look-*.png
import { open } from './lib.mjs';
const h = await open();
await h.ev(() => { __tw.freeze = true; });
const spot = await h.findWater(4300, -300, 9);
await h.ev((s) => { __twTeleport(s.x, s.z, 'dive', -4, 0, 0.05); __tw.life.reset(__tw.player.position); __tw.advance(1); __tw.sharks.debug.G.enabled = true; }, spot);
for (const [kind, d] of [['greyreef', 3.0], ['tiger', 5.6], ['hammerhead', 4.4], ['greatwhite', 7.2]]) {
  for (const pose of ['calm', 'display']) {
    await h.ev(([kind, d, pose]) => {
      const T = __tw, S = T.sharks; S.debug.clear(); S.debug.G.censusT = 1e9;
      T.player.breath = 1; T.cam.reset(0, 0.05); T.cam.settle();
      const p = T.player.position, c = T.camera.position;
      T.advance(0.1);
      const s = S.debug.spawn(kind, 1, 0);
      // side on, ahead of the camera
      const f = new T.camera.position.constructor(); T.camera.getWorldDirection(f);
      s.x = c.x + f.x * d - f.z*0 + 0; s.z = c.z + f.z * d; s.y = c.y + f.y * d + (kind === "greyreef" ? 0.25 : kind === "hammerhead" ? 0.45 : 0.9); s.yaw = Math.atan2(f.x, f.z) + Math.PI / 2 + (kind === "hammerhead" ? 0.9 : 0.35); s.scale = 1;
      s.state = 'look'; s.arch = s.pec = pose === 'display' ? 1 : 0; s.speed = 0; s.pitch = 0; s.roll = 0;
      T.sharks.update(1e-4, T.clock.t);
    }, [kind, d, pose]);
    await h.shot(`look-${kind}-${pose}`);
  }
}
console.log(h.errors.length ? h.errors.join('\n') : 'no console errors');
await h.close();
