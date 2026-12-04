// node tests/mark/ground.mjs : the rendered seabed (terrain tiles, raycast) matches world.groundAt at every landmark
import { open } from '../zone/harness.mjs';
const h = await open('index-mark.html', 'play=1&hour=11');
await h.ev(() => { __tw.freeze = true; __tw.advance(0.5); });
const ids = await h.ev(() => __tw.landmarks.places.map((p) => p.id));
let worst = 0;
for (const id of ids) {
  const r = await h.ev(async (id) => {
    const THREE = await import('three');
    const p = __tw.landmarks.places.find((q) => q.id === id);
    __twTeleport(p.x + 5, p.z + 5, 'swim', null, 0); __tw.advance(6);
    const terr = []; __tw.scene.traverse((o) => { if (o.isMesh && o.name === 'tile' && o.visible) terr.push(o); });
    const rc = new THREE.Raycaster(), out = [];
    for (const [dx, dz] of [[0, 0], [8, 3], [-6, 9], [15, -12], [-20, -4]]) {
      const x = p.x + dx, z = p.z + dz; rc.set(new THREE.Vector3(x, 50, z), new THREE.Vector3(0, -1, 0)); rc.far = 300;
      const hit = rc.intersectObjects(terr, false)[0]; const g = __tw.world.groundAt(x, z);
      out.push(hit ? +(hit.point.y - g).toFixed(2) : null);
    }
    return { id, meshes: terr.length, diff: out, g: +__tw.world.groundAt(p.x, p.z).toFixed(1) };
  }, id);
  for (const d of r.diff) if (d != null) worst = Math.max(worst, Math.abs(d));
  console.log(JSON.stringify(r));
}
console.log('worst |mesh - groundAt| =', worst);
console.log(h.errors.length ? h.errors.slice(0, 20).join('\n') : 'no console errors');
await h.close();
