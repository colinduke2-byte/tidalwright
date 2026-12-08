// Frame budget at every coral reef (agent P): node tests/coral/perf.mjs [ids,comma]
// Same counting as tests/perf/views.mjs (main pass plus the shadow pass), on index-coral.html, diving at each reef spot
// from the two views of tests/coral/shots.mjs. Budget: 1.7 M triangles and 400 draw calls per view.
import { open } from '../dive/harness.mjs';
const args = process.argv.slice(2), only = args.find((a) => !a.startsWith('--')) || '', DETAIL = args.includes('--detail') || args.includes('--mine'), MINE = args.includes('--mine');
const h = await open('index-coral.html', 'play=1&hour=11');
await h.ev(() => {
  const tw = window.__tw; tw.freeze = true; tw.corals.finish(); tw.advance(0.5);
  const R = tw.renderer, info = R.info.render, orig = R.renderBufferDirect.bind(R);
  window.__acc = null;
  R.renderBufferDirect = function (camera, scene, geometry, material, object, group) {
    const acc = window.__acc; if (!acc) return orig(camera, scene, geometry, material, object, group);
    const t0 = info.triangles, r = orig(camera, scene, geometry, material, object, group);
    const d = info.triangles - t0;
    if (!scene) { acc.sc++; acc.st += d; }
    if (acc.by) { const names = []; for (let o = object; o && names.length < 3; o = o.parent) if (o.name) names.push(o.name); const k = (scene ? 'main ' : 'shadow ') + (names.reverse().join('/') || object.type); acc.by[k] = (acc.by[k] || 0) + d; }
    return r;
  };
});
const VIEW = {
  fringing: [[4, -10, 2.2, 0.8, 0.35], [24, 0, 3, 3.14, 0.3]], barrier: [[-4, 0, 1.8, 0, 0.45], [26, 6, 4, 2.6, 0.25]],
  patch: [[0, -20, 3, 0.6, 0.35], [0, 0, 6, 1.5, 0.6]], pinnacle: [[0, -18, 20, 0, 0.15], [-12, 0, 27, 0.9, 0.45]],
  lagoon: [[0, -24, 2.5, 0.5, 0.3], [6, 6, 4.5, 2.4, 0.55]], mesophotic: [[-10, 0, 3, 0.2, 0.35], [0, -20, 3, 1.4, 0.3]],
  spurgroove: [[6, 4.5, 2, 0, 0.25], [-2, -8, 3.5, 0.6, 0.45]], cave: [[12, 0, 1.6, 3.14, 0.1], [3.8, 0, 0.4, 3.14, -0.1]],
};
const sites = await h.ev(() => __tw.corals.sitesInfo());
let over = 0;
for (const s of sites) {
  if (only && !only.split(',').includes(s.id)) continue;
  for (let k = 0; k < 2; k++) {
    const [sv, uv, hv, yo, pitch] = VIEW[s.type][k];
    const r = await h.ev(([id, sv, uv, hv, yo]) => {
      const S = __tw.corals.sites.find((q) => q.id === id), x = S.x + S.nx * sv + S.nz * uv, z = S.z + S.nz * sv - S.nx * uv;
      return { x, z, y: Math.min(-1.2, __tw.world.groundAt(x, z) + hv), yaw: Math.atan2(S.nx, S.nz) + yo };
    }, [s.id, sv, uv, hv, yo]);
    await h.go(r.x, r.y, r.z, r.yaw, pitch, 1.5);
    await h.ev(() => { __tw.corals.finish(); __tw.advance(2); });
    await h.go(r.x, r.y, r.z, r.yaw, pitch, 0.6);
    const m = await h.ev((MINE) => {
      const tw = __tw, R = tw.renderer; R.render(tw.scene, tw.camera); window.__acc = { sc: 0, st: 0, by: {} }; R.render(tw.scene, tw.camera);
      const a = window.__acc; window.__acc = null;
      // the same view without anything of the coral reefs (rock, coral, their reef life, the home dressing)
      tw.corals.root.visible = false; R.render(tw.scene, tw.camera); window.__acc = { sc: 0, st: 0 }; R.render(tw.scene, tw.camera);
      const b = window.__acc; window.__acc = null; tw.corals.root.visible = true;
      const without = R.info.render.triangles + b.st, withoutCalls = R.info.render.calls + b.sc;
      const t0 = performance.now(); tw.advance(20 / 30); const step = (performance.now() - t0) / 20;
      const top = Object.entries(a.by).filter(([k]) => !MINE || /coral|reeflife/.test(k)).sort((p, q) => q[1] - p[1]).slice(0, 16).map(([k, v]) => k + ' ' + Math.round(v / 1000) + 'k');
      R.render(tw.scene, tw.camera); window.__acc = { sc: 0, st: 0 }; R.render(tw.scene, tw.camera); const c = window.__acc; window.__acc = null;
      return { top, without, withoutCalls, tris: R.info.render.triangles + c.st, calls: R.info.render.calls + c.sc, shadowTris: a.st, coral: tw.corals.stats.lod.tris, lodK: tw.corals.stats.lod.lodK, step: +step.toFixed(2) };
    }, MINE);
    const bad = m.tris > 1.7e6 || m.calls > 400; if (bad) over++;
    console.log(`${(s.id + '-' + (k + 1)).padEnd(18)} ${String(m.tris).padStart(8)} tris ${String(m.calls).padStart(4)} calls (without the reefs ${Math.round(m.without / 1000)}k/${m.withoutCalls}c, shadow ${Math.round(m.shadowTris / 1000)}k, coral ${Math.round(m.coral / 1000)}k, lodK ${m.lodK})  step ${m.step} ms${bad ? '  OVER BUDGET' : ''}`);
    if (DETAIL) for (const l of m.top) console.log('     ' + l);
  }
}
console.log(over ? `${over} views over budget` : 'all views within budget');
await h.close();
