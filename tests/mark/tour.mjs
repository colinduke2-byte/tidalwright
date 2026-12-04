// node tests/mark/tour.mjs [ids] [hour] [boat|dive|both] : screenshots of each landmark from the boat and underwater -> p4shots/mark/
import { open } from '../zone/harness.mjs';
import { join } from 'path';
const only = process.argv[2] && process.argv[2] !== 'all' ? process.argv[2].split(',') : null;
const hour = process.argv[3] || '11', which = process.argv[4] || 'both';
const h = await open('index-mark.html', `play=1&hour=${hour}`);
const OUT = join(new URL('../../', import.meta.url).pathname, 'p4shots/mark/');
await h.ev(() => { __tw.freeze = true; __tw.advance(0.5); });
// per place: [boat distance, boat bearing (rad, from the place), dive offset dx, dz, dive height above ground (or absolute y if < -0.01 given as 'y'), pitch]
const VIEW = {
  needle: [150, 2.2, 30, 22, 'y-7', 0.1], lighthouse: [110, 0.6, 14, 16, 'y-4', 0.1], buoy: [60, 1.0, 14, 10, 'y-6', -0.2], raft: [40, 0.8, 8, 6, 'y-3', -0.3],
  breaker: [160, 2.6, 40, 70, 'y-3', 0.1], steam: [180, 1.2, 10, 12, 3, 0.3], whirlpool: [130, 0.4, 40, 30, 'y-6', 0.2], crown: [200, 1.0, 18, 18, 6, 0.3],
  bluehole: [90, 0.8, 30, 26, 'y-9', 0.3], fall: [90, 2.0, 12, 10, 5, 0.45], fans: [90, 1.5, 12, 12, 4, 0.3], vents: [90, 0.7, 12, 12, 6, 0.3], clams: [80, 2.4, 8, 8, 3, 0.5],
};
const ids = await h.ev(() => __tw.landmarks.places.map((p) => p.id));
for (const id of ids) {
  if (only && !only.includes(id)) continue;
  const v = VIEW[id];
  if (which !== 'dive') {
    const r = await h.ev(([id, v]) => {
      const lm = __tw.landmarks, p = lm.places.find((q) => q.id === id);
      const bx = p.x + Math.sin(v[1]) * v[0], bz = p.z + Math.cos(v[1]) * v[0], yaw = Math.atan2(p.x - bx, p.z - bz);
      __twTeleport(bx, bz, 'helm', null, yaw); __tw.boat.position.set(bx, 0, bz); __tw.boat.heading = yaw; __tw.boat.speed = 0; __tw.cam.zoom = 0.75;
      lm.buildNow(p.x, p.z, 10); __tw.advance(3); __tw.cam.reset(yaw); __tw.cam.settle(); __tw.advance(0.5);
      // a low look past the boat at the place, as a sailor sees it (the helm camera itself sits high above the boat)
      const c = __tw.camera, fx = Math.sin(yaw), fz = Math.cos(yaw);
      c.position.set(bx - fx * 26 + fz * 6, 6.5, bz - fz * 26 - fx * 6); c.lookAt(p.x, v[6] ?? 4, p.z); c.updateMatrixWorld();
      return { found: p.found };
    }, [id, v]);
    await h.shot('../../p4shots/mark/' + id + '-boat' + (hour !== '11' ? '-h' + hour : ''));
    const info = await h.ev(() => { const i = __tw.renderer.info; return { calls: i.render.calls, tris: i.render.triangles }; });
    console.log(id, 'boat', JSON.stringify(r), JSON.stringify(info));
  }
  if (which !== 'boat') {
    const r = await h.ev(([id, v]) => {
      const lm = __tw.landmarks, p = lm.places.find((q) => q.id === id);
      const x = p.x + v[2], z = p.z + v[3], g = __tw.world.groundAt(x, z), y = typeof v[4] === 'string' ? -+v[4].slice(2) : g + v[4];
      const yaw = Math.atan2(p.x - x, p.z - z);
      __twTeleport(x, z, 'dive', y, yaw); __tw.boat.position.set(x + 80, 0, z + 80);
      lm.buildNow(p.x, p.z, 10); __tw.advance(3); __tw.cam.reset(yaw, v[5]); __tw.cam.settle(); __tw.advance(0.5);
      return { found: p.found, y: +__tw.player.position.y.toFixed(1), g: +g.toFixed(1) };
    }, [id, v]);
    await h.shot('../../p4shots/mark/' + id + '-dive' + (hour !== '11' ? '-h' + hour : ''));
    const info = await h.ev(() => { const i = __tw.renderer.info; return { calls: i.render.calls, tris: i.render.triangles }; });
    console.log(id, 'dive', JSON.stringify(r), JSON.stringify(info));
  }
}
console.log(h.errors.length ? h.errors.slice(0, 20).join('\n') : 'no console errors');
await h.close();
