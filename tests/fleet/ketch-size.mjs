// The expedition ketch's size as drawn (for shipyard.js TIERS mastH and draught, ketch.js KETCH.mastH / draught), next to the
// three-master's: the top of the highest mast's staff and the bottom of the keel with the deep keel fitted, upright.
//   node --import ./tests/zone/on-index.mjs tests/fleet/ketch-size.mjs
import { open } from '../zone/harness.mjs';
const h = await open('index.html', 'play=1', { width: 640, height: 360 });
const out = await h.ev(async () => {
  const tw = window.__tw, THREE = await import('three'), Y = await import('/shipyard.js'), res = {};
  for (const id of ['classic', 'ketch']) {
    const tier = Y.tierOf(id);
    tw.yard.preview({ tier, owned: [tier], up: { keel: 2 }, look: {}, paid: {}, name: '', cloth: 0 });
    tw.weather.force('calm', { instant: true }); tw.boat.speed = 0; tw.advance(0.5);
    const g = tw.boat.group, q = g.quaternion.clone(), p = g.position.clone();
    g.quaternion.identity(); g.position.set(0, 0, 0); g.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(g);
    g.quaternion.copy(q); g.position.copy(p); g.updateMatrixWorld(true);
    res[id] = { top: +box.max.y.toFixed(2), bottom: +box.min.y.toFixed(2), mastH: Y.TIERS[tier].mastH, draught: Y.TIERS[tier].draught, beam: Y.TIERS[tier].beam, loa: Y.TIERS[tier].loa };
  }
  return res;
});
console.log(JSON.stringify(out));
console.log(h.errors.length ? h.errors.join('\n') : 'no console errors');
await h.close();
