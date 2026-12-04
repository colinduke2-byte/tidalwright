// Frame budget inside the mangroves (agent U): node tests/mangrove/perf.mjs
// Same counting as tests/perf/views.mjs (main pass + shadow pass), for views tests/perf/views.mjs does not have:
// rowing a tunnel, diving the nursery, walking the mud, the Grandmother Tree. Prints the top objects per view.
import { open } from '../zone/harness.mjs';
const h = await open('index-mangrove.html', 'play=1&hour=11', { width: 1280, height: 720 });
await h.ev(async () => {
  const tw = window.__tw; tw.freeze = true; tw.noRender = true;
  const R = tw.renderer, info = R.info.render, orig = R.renderBufferDirect.bind(R);
  window.__acc = null;
  R.renderBufferDirect = function (camera, scene, geometry, material, object, group) {
    const acc = window.__acc; if (!acc) return orig(camera, scene, geometry, material, object, group);
    const t0 = info.triangles, r = orig(camera, scene, geometry, material, object, group);
    const key = (scene ? 'main ' : 'shadow ') + (object.name || object.type), e = acc[key] || (acc[key] = [0, 0]); e[0]++; e[1] += info.triangles - t0; return r;
  };
  const { ISLANDS } = await import('/atlas.js'); const I = ISLANDS.find((i) => i.id === 'mangrove');
  tw.boat.position.set(I.x - 300, 0, I.z - 104); tw.player.setMode('helm');
  for (let k = 0; k < 240 && !tw.mangroves.forests.some((f) => f.canals.length); k++) tw.advance(0.5);
  for (let k = 0; k < 16; k++) tw.advance(0.5);
  window.__at = (id, f) => { const F = tw.mangroves.forests.find((f) => f.canals.length), C = F.canals.find((c) => c.id === id), s = C.len * f, P = C.pts; let i = 0; while (i < P.length - 2 && C.cum[i + 1] < s) i++; const u = (s - C.cum[i]) / (C.cum[i + 1] - C.cum[i]); return [P[i][0] + (P[i + 1][0] - P[i][0]) * u, P[i][1] + (P[i + 1][1] - P[i][1]) * u, Math.atan2(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1])]; };
});
const VIEWS = {
  'heron-tunnel-helm': () => { const tw = window.__tw, [x, z, hd] = window.__at('heron', 0.32); tw.player.setMode('helm'); tw.boat.position.set(x, 0, z); tw.boat.heading = hd; tw.advance(2); tw.cam.zoom = 1.5; tw.cam.reset(hd, null); tw.cam.settle(); tw.advance(0.5); },
  'eel-mid-helm-low': () => { const tw = window.__tw, [x, z, hd] = window.__at('eel', 0.5); tw.boat.position.set(x, 0, z); tw.boat.heading = hd; tw.advance(2); tw.cam.zoom = 0.6; tw.cam.reset(hd + 0.5, 0.3); tw.cam.settle(); tw.advance(0.5); },
  'nursery-swim': () => { const tw = window.__tw, [x, z, hd] = window.__at('lantern', 0.5); tw.player.setMode('swim', { x: x + 2, z, facing: hd }); tw.advance(2); tw.cam.reset(hd, 0.1); tw.cam.settle(); tw.advance(0.3); },
  'mud-walk': () => { const tw = window.__tw, F = tw.mangroves.forests.find((f) => f.canals.length), c = F.crabs[(F.crabs.length / 2) | 0]; tw.player.setMode('walk', { x: c.x + 4, z: c.z + 4, facing: 3.9 }); tw.advance(2); tw.cam.reset(3.9, 0.5); tw.cam.settle(); tw.advance(0.3); },
  'grandmother': () => { const tw = window.__tw, P = tw.mangroves.forests.find((f) => f.canals.length).pools.find((p) => p.id === 'grandmother'); tw.player.setMode('helm'); tw.boat.position.set(P.x, 0, P.z + 6); tw.boat.heading = Math.PI; tw.advance(2); tw.cam.zoom = 1.5; tw.cam.reset(Math.PI, null); tw.cam.settle(); tw.advance(0.3); },
};
for (const [name, fn] of Object.entries(VIEWS)) {
  const r = await h.ev(([src]) => {
    const tw = window.__tw; (0, eval)('(' + src + ')')();
    for (let k = 0, calm = 0; k < 40 && calm < 3; k++) { calm = tw.world.stats.tiles.queued > 0 || tw.world.stats.islands.loading ? 0 : calm + 1; tw.advance(0.5); }
    const R = tw.renderer; R.render(tw.scene, tw.camera); window.__acc = {}; R.render(tw.scene, tw.camera);
    const acc = window.__acc; window.__acc = null;
    let mt = 0, mc = 0, st = 0, sc = 0; for (const [k, [c, t]] of Object.entries(acc)) { if (k.startsWith('main')) { mt += t; mc += c; } else { st += t; sc += c; } }
    const top = Object.entries(acc).sort((a, b) => b[1][1] - a[1][1]).slice(0, 8).map(([k, [c, t]]) => `${k} ${c}c ${Math.round(t / 1000)}k`);
    const t0 = performance.now(); tw.advance(20 / 30); const stepMs = (performance.now() - t0) / 20;
    return { tris: mt + st, calls: mc + sc, mt, mc, st, sc, top, stepMs, near: tw.mangroves.stats.map((s) => s.nearRoots).join(',') };
  }, [fn.toString()]);
  console.log(`${name.padEnd(20)} ${String(r.tris).padStart(8)} tris ${String(r.calls).padStart(4)} calls (main ${Math.round(r.mt / 1000)}k/${r.mc}c, shadow ${Math.round(r.st / 1000)}k/${r.sc}c) step ${r.stepMs.toFixed(2)} ms  near roots ${r.near}`);
  console.log('    ' + r.top.join(' | '));
}
console.log(h.errors.length ? 'errors: ' + h.errors.join(' | ') : 'no console errors');
await h.close();
