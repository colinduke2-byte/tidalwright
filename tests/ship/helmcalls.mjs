// Draw calls of the player's boat in the perf home-helm view, per pass and per mesh (with which flags it has):
//   node --import ./tests/zone/on-index.mjs tests/ship/helmcalls.mjs [yard=3full]
import { open } from '../zone/harness.mjs';
const q = process.argv.slice(2).find((a) => a.includes('=')) || '';
const h = await open('index.html', 'play=1&hour=11' + (q ? '&' + q : ''), { width: 1280, height: 720 });
h.page.setDefaultTimeout(600000);
const out = await h.ev(async () => {
  const tw = window.__tw; tw.freeze = true; tw.advance(0.5);
  const { PASS } = await import('/shared.js');
  const R = tw.renderer, orig = R.renderBufferDirect.bind(R), B = tw.boat, P = tw.player, W = tw.world;
  const under = (o) => { for (; o; o = o.parent) if (o === B.group) return true; return false; };
  let acc = null;
  R.renderBufferDirect = function (camera, scene, geometry, material, object, group) {
    if (acc && under(object)) { const pass = scene ? (PASS ? PASS.name : 'main') : 'shadow', names = [];
      for (let o = object; o && o !== B.group && names.length < 3; o = o.parent) names.push(o.name || o.type);
      const k = pass + ' ' + names.join('<'); acc[k] = (acc[k] || 0) + 1; }
    return orig(camera, scene, geometry, material, object, group);
  };
  const x = W.spawn?.x ?? B.position.x, z = W.spawn?.z ?? B.position.z; B.position.set(x, 0, z);
  B.speed = 0; P.setMode('helm'); tw.advance(4); tw.cam.reset(B.heading); tw.cam.settle(); tw.advance(1);
  for (let k = 0; k < 20; k++) tw.advance(0.5);
  tw.advance(0.1);
  const pre = () => { if (tw.fx && tw.fx.prepass) tw.fx.prepass(true); };
  pre(); R.render(tw.scene, tw.camera); acc = {}; pre(); R.render(tw.scene, tw.camera);
  const st = B.debug.st;
  return { d: tw.camera.position.distanceTo(B.group.position).toFixed(1), far: st.far, fine: st.fine, rows: Object.entries(acc).sort() };
});
console.log(`camera ${out.d} m, far ${out.far}, fine ${out.fine}`);
const tot = {}; for (const [k, n] of out.rows) { const p = k.split(' ')[0]; tot[p] = (tot[p] || 0) + n; console.log(`  ${n}  ${k}`); }
console.log('totals', JSON.stringify(tot));
console.log(h.errors.slice(0, 10).join('\n') || 'no console errors');
await h.close();
