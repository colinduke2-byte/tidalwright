// Frame cost at the ruins (same accounting as tests/perf/views.mjs: main pass + shadow pass). node tests/ruins/perf.mjs [--page=index.html]
// With --page=index.html (no ruins) the same views give the "before" numbers.
import { open } from '../zone/harness.mjs';
const PAGE = (process.argv.find((a) => a.startsWith('--page=')) || '--page=index-ruins.html').slice(7);
const h = await open(PAGE, 'play=1&hour=11', { width: 1280, height: 720 });
await h.ev(() => {
  const tw = window.__tw; tw.freeze = true; tw.advance(0.5);
  const R = tw.renderer, info = R.info.render, orig = R.renderBufferDirect.bind(R); window.__perfAcc = null;
  R.renderBufferDirect = function (camera, scene, geometry, material, object, group) {
    const acc = window.__perfAcc; if (!acc) return orig(camera, scene, geometry, material, object, group);
    const t0 = info.triangles; const r = orig(camera, scene, geometry, material, object, group);
    const names = []; for (let o = object; o && names.length < 2; o = o.parent) if (o.name) names.push(o.name);
    const key = (scene ? 'main ' : 'shadow ') + (names.reverse().join('/') || object.type);
    const e = acc[key] || (acc[key] = [0, 0]); e[0]++; e[1] += info.triangles - t0; return r;
  };
});
const A = { x: 1900, z: -1300 };
const VIEWS = [
  ['seren-helm', 'helm', { x: A.x - 60, z: A.z + 40, yaw: -Math.PI / 2 - 0.3 }],
  ['seren-street-dive', 'dive', { x: A.x - 196, y: -4.2, z: A.z + 40, yaw: Math.PI / 2 }],
  ['seren-above-dive', 'dive', { x: A.x - 150, y: -1.2, z: A.z + 60, yaw: Math.PI / 2 + 0.6 }],
  ['watcher-dive', 'dive', { x: 708 + 8, y: -9, z: 5170 - 10, yaw: Math.PI }],
  ['ring-dive', 'dive', { x: -1300, y: -8, z: 2978, yaw: 0 }],
  ['halls-dive', 'dive', { x: -1101, y: -21, z: -3460, yaw: Math.PI - 0.23 }],
  ['stair-dive', 'dive', { x: 1860, y: -6, z: 2774, yaw: -Math.PI / 2 }],
  ['landing-dive', 'dive', { x: 4650, y: -2.5, z: -140, yaw: 1.38 }],
];
for (const [name, kind, a] of VIEWS) {
  const r = await h.ev(([kind, a]) => {
    const tw = window.__tw, W = tw.world, B = tw.boat, P = tw.player;
    if (kind === 'helm') { B.position.set(a.x, 0, a.z); B.heading = a.yaw; B.speed = 0; P.setMode('helm'); tw.advance(3); tw.cam.reset(B.heading); tw.cam.settle(); }
    else { B.position.set(a.x - 30, 0, a.z); B.speed = 0; P.setMode('dive', { x: a.x, z: a.z, y: a.y, facing: a.yaw }); tw.advance(1); tw.cam.reset(a.yaw); tw.cam.settle(); }
    for (let k = 0, calm = 0; k < 80 && calm < 4; k++) {
      calm = W.stats.tiles.queued > 0 || W.stats.tiles.buildMs > 0.05 || W.stats.islands.loading || (tw.ruins && tw.ruins.stats.building) ? 0 : calm + 1;
      const px = P.position.x, py = P.position.y, pz = P.position.z, m = P.mode; tw.advance(0.5); if (kind === 'dive' && m === 'dive') P.position.set(px, py, pz);
    }
    tw.advance(0.1);
    const R = tw.renderer, S = tw.scene, C = tw.camera; R.render(S, C); window.__perfAcc = {}; R.render(S, C);
    const acc = window.__perfAcc; window.__perfAcc = null;
    let sc = 0, stt = 0, ruinsTris = 0, ruinsCalls = 0; for (const [k, v] of Object.entries(acc)) { if (k.startsWith('shadow')) { sc += v[0]; stt += v[1]; } if (k.includes('ruins')) { ruinsCalls += v[0]; ruinsTris += v[1]; } }
    const t0 = performance.now(); tw.advance(20 / 30); const stepMs = (performance.now() - t0) / 20;
    return { calls: R.info.render.calls + sc, tris: R.info.render.triangles + stt, ruinsCalls, ruinsTris, stepMs, mode: P.mode, live: tw.ruins ? tw.ruins.stats.live : 0 };
  }, [kind, a]);
  console.log(`${name.padEnd(18)} ${String(r.tris).padStart(9)} tris ${String(r.calls).padStart(4)} calls  ruins ${Math.round(r.ruinsTris / 1000)}k/${r.ruinsCalls}c  step ${r.stepMs.toFixed(2)} ms  ${r.mode} live ${r.live}`);
}
console.log(h.errors.length ? h.errors.slice(0, 20).join('\n') : 'no console errors');
await h.close();
