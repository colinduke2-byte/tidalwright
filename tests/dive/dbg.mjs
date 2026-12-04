// What is under a pixel? node tests/dive/dbg.mjs
import { open } from './harness.mjs';
const h = await open('index-dive.html', 'play=1&hour=11&mute=1');
await h.go(-1200, -34, 5585, 0.1, 0.5, 4);
const r = await h.ev(async () => {
  const T = __tw, THREE = await import('three'); const rc = new THREE.Raycaster(); const out = [];
  T.scene.updateMatrixWorld(true);
  for (const [px, py] of [[300, 290], [330, 320], [270, 265], [350, 330]]) {
    rc.setFromCamera(new THREE.Vector2(px / 1280 * 2 - 1, -(py / 720 * 2 - 1)), T.camera);
    const hits = rc.intersectObjects(T.scene.children, true).filter((x) => x.object.visible).slice(0, 4);
    out.push(hits.map((x) => { let n = [], o = x.object; while (o && n.length < 5) { n.push(o.name || o.type); o = o.parent; } return x.distance.toFixed(1) + ' ' + n.join('<') + ' mat=' + (x.object.material?.type) + ' ' + (x.object.material?.name || ''); }));
  }
  return out;
});
console.log(JSON.stringify(r, null, 1));
await h.close();
