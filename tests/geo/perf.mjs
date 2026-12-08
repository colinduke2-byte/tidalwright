// Frame cost at the seafloor's own views, counted like tests/perf/views.mjs (main pass + shadow pass, by wrapping
// renderBufferDirect). Usage: node tests/geo/perf.mjs [page]   Budget: 1.7 M triangles, 400 draw calls.
import { open } from './h.mjs';
const page = process.argv[2] || 'index-geo.html';
const h = await open('play=1&hour=11', page);
await h.ev(() => {
  const tw = window.__tw; tw.freeze = true; tw.advance(0.5);
  const R = tw.renderer, info = R.info.render, orig = R.renderBufferDirect.bind(R);
  window.__acc = null;
  R.renderBufferDirect = function (camera, scene, geometry, material, object, group) {
    const acc = window.__acc; if (!acc) return orig(camera, scene, geometry, material, object, group);
    const t0 = info.triangles, r = orig(camera, scene, geometry, material, object, group), k = scene ? 'main' : 'shadow';
    acc[k][0]++; acc[k][1] += info.triangles - t0;
    let o = object, geo = false; while (o) { if (o.name === 'seafloor') { geo = true; break; } o = o.parent; }
    if (geo) { acc.geo[0]++; acc.geo[1] += info.triangles - t0; }
    return r;
  };
});
const L = await h.ev(() => {
  const s = window.__tw.seafloor; if (!s) return null;
  const w = (i, u, sv) => s.wallWorld(i, u, sv), r = s.recs.reduce((o, q) => (o[q.d.id] = { x: q.d.x, z: q.d.z, box: q.d.box }, o), {});
  return { w0c: w(0, -60, 40), w0a: w(0, 40, 34), w1b: w(1, 30, 36), r, B: s.layout.BENCH, D: s.layout.DUNE, br: s.layout.WALLS[0].brine, brOut: w(0, -150, 46), far: w(0, 0, 150) };
});
const P = L || { w0c: { x: 659, z: 6321, th: -0.1 }, w0a: { x: 741, z: 6315, th: 0.07 }, w1b: { x: -2640, z: 1858, th: 6.44 }, r: { tooth: { x: 808, z: 6223 }, cinder: { x: -2794, z: 1227 } }, B: { x: -2875, z: 1273 }, D: { x: 3150, z: -2830 }, br: { x: 557, z: 6255 }, brOut: { x: 549, z: 6316 }, far: { x: 700, z: 6435 } };
const views = [
  ['wall-face (dive -48 m, facing the Whalebone Wall)', P.w0c.x, P.w0c.z, -48, P.w0c.th + Math.PI, -0.1, 'dive'],
  ['wall-along (dive -30 m, raking along it)', P.w0a.x, P.w0a.z, -30, P.w0a.th + Math.PI / 2 + 0.5, -0.35, 'dive'],
  ['tooth (dive -14 m, towards the island)', P.r.tooth.x + 24, P.r.tooth.z + 14, -14, Math.atan2(-24, -14), -0.1, 'dive'],
  ['brine fall (dive -62 m)', P.brOut.x, P.brOut.z, -62, Math.atan2(P.br.x - P.brOut.x, P.br.z - P.brOut.z), 0.25, 'dive'],
  ['ember wall (dive -40 m)', P.w1b.x, P.w1b.z, -40, P.w1b.th + Math.PI, -0.05, 'dive'],
  ['lava bench (dive -17 m)', P.B.x, P.B.z, -17, 3.8 + 1.4, -0.3, 'dive'],
  ['cinder arch + bore (dive -18 m, towards Emberpeak)', P.r.cinder.x + 16, P.r.cinder.z + 14, -18, Math.atan2(-16, -14), 0.1, 'dive'],
  ['dunes (dive)', P.D.x, P.D.z, -19, 2.3, -0.3, 'dive'],
  ['wall from the boat (helm 150 m off, facing Whalebone)', P.far.x, P.far.z, 0, Math.PI, 0, 'helm'],
];
console.log(`page ${page}`); console.log('view'.padEnd(54), 'tris(main)', 'calls(main)', 'tris(shadow)', 'calls(shadow)', 'TOTAL tris', 'TOTAL calls', 'seafloor tris/calls', 'step ms');
let worst = 0, worstCalls = 0;
for (const [name, x, z, y, yaw, pitch, mode] of views) {
  if (mode === 'helm') await h.ev(async ([x, z, yaw]) => { const tw = __tw; tw.boat.position.set(x, 0, z); tw.boat.heading = yaw; tw.boat.speed = 0; tw.player.setMode('helm'); if (tw.seafloor) tw.seafloor.buildNow(x, z, 0); for (let i = 0; i < 30; i++) { tw.advance(0.15); await new Promise((r) => setTimeout(r, 30)); } tw.cam.reset(yaw); tw.cam.settle(); tw.advance(0.1); }, [x, z, yaw]);
  else await h.go(x, z, y, yaw, pitch, mode, 3);
  const r = await h.ev(async () => {
    const tw = __tw, raf = () => new Promise((r) => requestAnimationFrame(() => r()));
    await raf(); window.__acc = { main: [0, 0], shadow: [0, 0], geo: [0, 0] }; await raf(); await raf(); const a = window.__acc; window.__acc = null;
    const frames = 2; let t0 = performance.now(); for (let i = 0; i < 30; i++) tw.advance(1 / 30); const ms = (performance.now() - t0) / 30;
    return { main: a.main.map((v) => Math.round(v / frames)), shadow: a.shadow.map((v) => Math.round(v / frames)), geo: a.geo.map((v) => Math.round(v / frames)), ms, st: tw.seafloor ? tw.seafloor.stats : null };
  });
  const T = r.main[1] + r.shadow[1], C = r.main[0] + r.shadow[0]; worst = Math.max(worst, T); worstCalls = Math.max(worstCalls, C);
  console.log(name.padEnd(54), String(r.main[1]).padStart(9), String(r.main[0]).padStart(5), String(r.shadow[1]).padStart(9), String(r.shadow[0]).padStart(5), String(T).padStart(9), String(C).padStart(5), `${r.geo[1]}/${r.geo[0]}`.padStart(14), r.ms.toFixed(2).padStart(7));
}
console.log(`busiest: ${worst} triangles (budget 1700000), ${worstCalls} calls (budget 400): ${worst <= 1.7e6 && worstCalls <= 400 ? 'WITHIN BUDGET' : 'OVER BUDGET'}`);
if (L) console.log('seafloor stats', JSON.stringify(await h.ev(() => __tw.seafloor.stats)));
console.log('console errors', h.errors.length, h.errors.slice(0, 3));
await h.close();
