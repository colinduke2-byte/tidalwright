// Frame cost at Gullhaven (main + shadow pass), same counting as tests/perf/views.mjs.
// node tests/town/perf-town.mjs <page> <label>   e.g. index.html before, index-town.html after
import { open } from '../zone/harness.mjs';
const page = process.argv[2] || 'index-town.html', label = process.argv[3] || 'now';
const h = await open(page, 'play=1&hour=11');
await h.ev(() => {
  const tw = window.__tw; tw.freeze = true; tw.advance(0.5);
  const R = tw.renderer, info = R.info.render, orig = R.renderBufferDirect.bind(R);
  window.__perfAcc = null;
  R.renderBufferDirect = function (camera, scene, geometry, material, object, group) {
    const acc = window.__perfAcc; if (!acc) return orig(camera, scene, geometry, material, object, group);
    const t0 = info.triangles; const r = orig(camera, scene, geometry, material, object, group);
    const names = []; for (let o = object; o && names.length < 2; o = o.parent) if (o.name) names.push(o.name);
    const key = (scene ? 'main ' : 'shadow ') + (names.reverse().join('/') || object.type);
    const e = acc[key] || (acc[key] = [0, 0]); e[0]++; e[1] += info.triangles - t0; return r;
  };
});
// fixed views (the town's layout is a pure function of the island; these points are on the quay, at the head, offshore)
const VIEWS = [['gull-quay', 'walk', -1531.8, -3071.6, 2.6], ['gull-head', 'walk', -1531.1, -3157.8, 0.45], ['gull-offshore', 'helm', -1470, -2930, 3.6], ['gull-lookout', 'walk', -1194, -3174, -1.57]];
for (const [name, kind, x, z, yaw] of VIEWS) {
  const r = await h.ev(async ([kind, x, z, yaw]) => {
    const tw = window.__tw, W = tw.world, B = tw.boat, P = tw.player;
    if (kind === 'helm') { B.position.set(x, 0, z); B.heading = yaw; B.speed = 0; P.setMode('helm'); tw.advance(4); tw.cam.reset(B.heading); tw.cam.settle(); }
    else { B.position.set(x + 60, 0, z + 60); P.setMode('walk', { x, z, facing: yaw }); tw.advance(4); tw.cam.reset(yaw); tw.cam.settle(); }
    for (let k = 0, calm = 0; k < 60 && calm < 4; k++) { calm = W.stats.tiles.queued > 0 || W.stats.islands.loading || (tw.town && !tw.town.built) ? 0 : calm + 1; tw.advance(0.5); }
    tw.advance(0.1);
    const R = tw.renderer; R.render(tw.scene, tw.camera); window.__perfAcc = {}; R.render(tw.scene, tw.camera);
    const acc = window.__perfAcc; window.__perfAcc = null;
    let sc = 0, st = 0, town = [0, 0]; for (const [k, v] of Object.entries(acc)) { if (k.startsWith('shadow')) { sc += v[0]; st += v[1]; } if (/town/.test(k)) { town[0] += v[0]; town[1] += v[1]; } }
    const t0 = performance.now(); tw.advance(20 / 30); const stepMs = (performance.now() - t0) / 20;
    return { calls: R.info.render.calls + sc, tris: R.info.render.triangles + st, town, stepMs };
  }, [kind, x, z, yaw]);
  console.log(`${label} ${name.padEnd(14)} ${String(r.tris).padStart(9)} tris ${String(r.calls).padStart(4)} calls  (town ${r.town[1]} tris / ${r.town[0]} calls)  step ${r.stepMs.toFixed(2)} ms`);
}
console.log('errors', h.errors);
await h.close();
