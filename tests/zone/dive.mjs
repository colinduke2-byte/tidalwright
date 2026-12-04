// node tests/zone/dive.mjs [names] : dive at zone spots and take screenshots (p3shots/zone/<name>.png).
import { open } from './harness.mjs';
const only = process.argv[2] || '';
const hour = process.argv[3] || '11';
const h = await open('index-zone.html', `play=1&hour=${hour}`);
await h.ev(() => { __tw.freeze = true; __tw.advance(0.5); });
const WZ = { x: 3100, z: -3200 };
// [name, x, z, y (diver depth), camYaw, camPitch or null, extra seconds]
const SPOTS = [
  ['dive-kelp', -4300 + 380, -1900 + 260, -6, 0.4, null],
  ['dive-kelp2', -4300 + 300, -1900 - 420, -9, 2.4, null],
  ['dive-galleon', WZ.x + 150 - 22, WZ.z - 40 - 4, -14, 1.6, null],
  ['dive-schooner', WZ.x - 60 + 14, WZ.z - 250 + 16, -12, -2.4, null],
  ['dive-steamer', WZ.x - 230 - 26, WZ.z + 110 + 10, -12, 1.9, null],
  ['dive-trawler', WZ.x + 290 + 10, WZ.z + 230 - 8, -15, -1.2, null],
  ['dive-flats', 2300 - 380, 2500 - 300, -1.2, 0.5, null],
  ['dive-trench', -1200, 5585, -10, 0.1, null],
  ['dive-deep', 2400, 6900, -14, 0.6, null],
  ['dive-open', 1200, 1500, -6, 0.6, null],
  ['dive-atoll', 1900 + 560, -1300 + 120, -5, 0.6, null],
];
for (const [name, x, z, y, yaw, pitch] of SPOTS) {
  if (only && !only.split(',').some((o) => name.includes(o))) continue;
  const r = await h.ev(([x, z, y, yaw, pitch]) => {
    __twTeleport(x - 4, z, 'dive', y, yaw);
    __tw.boat.position.set(x + 70, 0, z + 70);   // keep the boat out of the picture
    __tw.life.reset(__tw.player.position);
    __tw.advance(4);
    __tw.cam.reset(yaw, pitch); __tw.cam.settle();
    __tw.advance(1.5);
    const p = __tw.player.position;
    return { mode: __tw.player.mode, p: [+p.x.toFixed(1), +p.y.toFixed(1), +p.z.toFixed(1)], g: +__tw.world.groundAt(p.x, p.z).toFixed(1),
      w: Object.fromEntries(Object.entries(__tw.zones.weights).filter(([, v]) => v > 0.01).map(([k, v]) => [k, +v.toFixed(2)])), awake: __tw.life.awakeSpecies.join(','),
      fish: __tw.life.fishNear(p.x, p.y, p.z, 40).slice(0, 12).map((f) => f.species.id).join(',') };
  }, [x, z, y, yaw, pitch]);
  await h.shot(name);
  const info = await h.ev(() => { const i = __tw.renderer.info; return { calls: i.render.calls, tris: i.render.triangles }; });
  console.log(name, JSON.stringify(r), JSON.stringify(info));
}
console.log(h.errors.length ? h.errors.slice(0, 20).join('\n') : 'no console errors');
await h.close();
