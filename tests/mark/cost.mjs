// node tests/mark/cost.mjs [x z mode] : what landmarks.js and pelagic.js add to one view (render with and without them)
import { open } from '../zone/harness.mjs';
const [x = 3000, z = 1203, mode = 'helm'] = process.argv.slice(2);
const h = await open('index-mark.html', 'play=1&hour=11');
const r = await h.ev(async ([x, z, mode]) => {
  __tw.freeze = true; __twTeleport(+x, +z, mode, mode === 'dive' ? -3 : null, 0); if (mode === 'helm') __tw.boat.position.set(+x, 0, +z);
  __tw.advance(8);
  const R = __tw.renderer, S = __tw.scene, C = __tw.camera, lm = S.getObjectByName('landmarks'), pe = S.getObjectByName('pelagic');
  const m = () => { R.info.reset(); R.info.autoReset = false; R.render(S, C); const o = { tris: R.info.render.triangles, calls: R.info.render.calls }; R.info.autoReset = true; return o; };
  const all = m(); lm.visible = false; const noLm = m(); pe.visible = false; const none = m(); lm.visible = pe.visible = true;
  const per = {}; for (const c of pe.children) if (c.visible && c.isInstancedMesh) { const g = c.geometry, t = (g.index ? g.index.count : g.attributes.position.count) / 3; per[c.name] = Math.round(t); }
  return { all, landmarks: { tris: all.tris - noLm.tris, calls: all.calls - noLm.calls }, pelagic: { tris: noLm.tris - none.tris, calls: noLm.calls - none.calls }, trisPerAnimal: per, stats: { ...__tw.pelagic.stats } };
}, [x, z, mode]);
console.log(JSON.stringify(r, null, 1));
console.log(h.errors.length ? h.errors.slice(0, 20).join('\n') : 'no console errors');
await h.close();
