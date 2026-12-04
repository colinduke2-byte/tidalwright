// node tests/zone/species.mjs [ids] : close-up of each zone species (p3shots/zone/sp-<id>.png). Teleports to the
// species' zone, re-places the fish around the diver, finds the nearest one and points the camera at it.
import { open } from './harness.mjs';
const only = process.argv[2] || '';
const h = await open('index-zone.html', 'play=1&hour=11');
await h.ev(() => { __tw.freeze = true; __tw.advance(0.5); });
const AT = { kelp: [-3920, -1640], deep: [2400, 6900], wreck: [3228, -3244], flats: [1920, 2200], open: [1200, 1500] };
const LIST = [
  ['calicobass', 'kelp'], ['sheephead', 'kelp'], ['garibaldi', 'kelp'], ['seal', 'kelp'],
  ['swordfish', 'deep'], ['marlin', 'deep'], ['giantsquid', 'deep'], ['humpback', 'deep'],
  ['goliath', 'wreck'], ['amberjack', 'wreck'], ['moray', 'wreck'],
  ['bonefish', 'flats'], ['permit', 'flats'], ['stingray', 'flats'],
  ['mahi', 'open'], ['flyingfish', 'open'], ['sailfish', 'open'],
];
for (const [id, zone] of LIST) {
  if (only && !only.split(',').includes(id)) continue;
  const [x, z] = AT[zone];
  const r = await h.ev(([id, x, z]) => {
    __twTeleport(x - 4, z, 'dive', -5, 0); __tw.boat.position.set(x + 70, 0, z + 70);
    __tw.advance(2); 
    let f = null;
    for (let tries = 0; tries < 6 && !f; tries++) {
      __tw.life.reset(__tw.player.position); __tw.advance(1);
      const p = __tw.player.position;
      f = __tw.life.fishNear(p.x, p.y, p.z, 400).find((q) => q.species.id === id) || null;
    }
    if (!f) return { id, found: false };
    const L = (f.species.length ?? 1) * (f.species.show ?? 1), d = Math.max(2.2, L * 1.8), c = __tw.camera;
    const y = Math.min(f.y, -0.8);
    __tw.player.position.set(f.x + 30, Math.min(f.y, -3), f.z + 30);
    c.position.set(f.x + d * 0.75, y + d * 0.35, f.z + d * 0.75); c.lookAt(f.x, y, f.z); c.updateMatrixWorld();
    return { id, found: true, name: f.species.name, y: +f.y.toFixed(1), len: L };
  }, [id, x, z]);
  if (r.found) await h.shot('sp-' + id);
  console.log(JSON.stringify(r));
}
console.log(h.errors.length ? h.errors.slice(0, 20).join('\n') : 'no console errors');
await h.close();
