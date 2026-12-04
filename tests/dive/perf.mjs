// renderer.info above and below the surface at the same spots, and the cost of the per-frame code. node tests/dive/perf.mjs [page]
import { open } from './harness.mjs';
const page = process.argv[2] || 'index-dive.html';
const h = await open(page, 'play=1&hour=11&mute=1&dl=1&dlon=0');
const info = () => h.ev(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => { const i = __tw.renderer.info; r({ calls: i.render.calls, tris: i.render.triangles, dive: __tw.dive ? { ...__tw.dive.stats } : null }); }))));
for (const [name, x, z] of [['home reef', 60, -90], ['open water', -200, -300]]) {
  await h.go(x, 0, z, 0, 0.3, 2, 'swim'); console.log(name, 'swimming (lens above)', JSON.stringify(await info()));
  await h.go(x, -1.6, z, 0, 0.2, 2); console.log(name, 'dive 1.6 m', JSON.stringify(await info()));
  await h.go(x, -6, z, 0, 0.2, 2); console.log(name, 'dive 6 m', JSON.stringify(await info()));
  await h.ev(() => { __tw.dive.light.toggle(); __tw.advance(0.5); }); console.log(name, 'dive 6 m, light on', JSON.stringify(await info())); await h.ev(() => { __tw.dive.light.toggle(); });
}
console.log('cpu', JSON.stringify(await h.ev(() => {
  const T = __tw; T.noRender = true;
  let t0 = performance.now(); for (let i = 0; i < 2000; i++) T.cam.update(1 / 60); const c = (performance.now() - t0) / 2000;
  t0 = performance.now(); for (let i = 0; i < 2000; i++) T.dive.update(1 / 60); const d = (performance.now() - t0) / 2000;
  return { camUpdateMs: +c.toFixed(4), diveUpdateMs: +d.toFixed(4) };
})));
await h.close();
