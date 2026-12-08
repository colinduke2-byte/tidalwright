// node --import ./tests/zone/on-index.mjs tests/traders/perf.mjs [--detail]
// The performance budget with the trading ships in view (docs/PHASE7.md: at most 1.7 M triangles and 400 draw calls a view),
// counted as tests/perf/views.mjs counts: the main pass plus the shadow pass, the water's mirrored pass and the far shadow layer.
// Views: mid-sea and the Gullhaven harbour approach, each with two ships close enough for their full models (the most the
// game draws at once), one more inside the wake range and the other five in sight farther off; and mid-sea at night.
// Also prints what the ships add (the same view with every ship sent away) and the cost of traders.update() per frame.
import { open } from '../zone/harness.mjs';
const DETAIL = process.argv.includes('--detail');
const BUDGET = { tris: 1.7e6, calls: 400 };
const h = await open('index.html', 'play=1&hour=11', { width: 1280, height: 720 });
h.page.setDefaultTimeout(300000);
await h.page.waitForFunction(() => window.__tw.traders && window.__tw.town, null, { timeout: 300000 });
await h.ev(async () => {
  const tw = window.__tw; tw.freeze = true; tw.advance(0.5);
  const { PASS } = await import('/shared.js');
  const R = tw.renderer, info = R.info.render, orig = R.renderBufferDirect.bind(R);
  window.__perfAcc = null;
  R.renderBufferDirect = function (camera, scene, geometry, material, object, group) {
    const acc = window.__perfAcc;
    if (!acc) return orig(camera, scene, geometry, material, object, group);
    const t0 = info.triangles; const r = orig(camera, scene, geometry, material, object, group);
    let tr = false; for (let o = object; o; o = o.parent) if (o.name === 'traders') tr = true;
    const names = []; for (let o = object; o && names.length < 3; o = o.parent) if (o.name) names.push(o.name);
    const key = (scene ? (PASS ? PASS.name : 'main') + ' ' : 'shadow ') + (names.reverse().join('/') || object.type);
    const e = acc[key] || (acc[key] = [0, 0, tr]); e[0]++; e[1] += info.triangles - t0;
    return r;
  };
});
const VIEWS = [
  ['mid-sea, ships in view', { x: 3000, z: 1200, yaw: 0, hour: 11, ships: true }],
  ['mid-sea, ships away', { x: 3000, z: 1200, yaw: 0, hour: 11, ships: false }],
  ['mid-sea at night, ships in view', { x: 3000, z: 1200, yaw: 0, hour: 23, ships: true }],
  ['Gullhaven harbour, ships in view', { town: 'quayEnd', off: 70, hour: 11, ships: true }],
  ['Gullhaven harbour, ships away', { town: 'quayEnd', off: 70, hour: 11, ships: false }],
];
const rows = [];
for (const [name, a] of VIEWS) {
  const r = await h.ev(async (a) => {
    const tw = window.__tw, W = tw.world, B = tw.boat, P = tw.player, T = tw.traders;
    let x = a.x, z = a.z, yaw = a.yaw;
    if (a.town) { const L = tw.town.layout || tw.town.computeLayout(), q = L.spots[a.town], r0 = L.spots.quayRoot, dx = q.x - r0.x, dz = q.z - r0.z, l = Math.hypot(dx, dz) || 1; x = q.x + dx / l * a.off; z = q.z + dz / l * a.off; yaw = Math.atan2(-dx, -dz); }
    tw.state.g.time = a.hour * 50;
    B.position.set(x, 0, z); B.heading = yaw; B.speed = 0; P.setMode('helm');
    const fx = Math.sin(yaw), fz = Math.cos(yaw), lx = fz, lz = -fx;
    const place = () => { for (let i = 0; i < 8; i++) {
      if (!a.ships) { T.put(i, x - fx * 6000 + 300 * i, z - fz * 6000, 1); continue; }
      const ahead = [45, 110, 260, 420, 560, 700, 850, 1000][i], side = [22, -30, 60, -120, 150, -200, 240, -60][i];
      T.put(i, x + fx * ahead + lx * side, z + fz * ahead + lz * side, yaw + 1.2 + 0.3 * i, i < 2 ? 0.6 : null); } };
    place(); tw.advance(4); tw.cam.reset(B.heading); tw.cam.settle();
    for (let k = 0, calm = 0; k < 60 && calm < 4; k++) { calm = W.stats.tiles.queued > 0 || W.stats.tiles.buildMs > 0.05 || W.stats.islands.loading ? 0 : calm + 1; place(); tw.advance(0.5); }
    place(); tw.advance(0.6); place(); tw.advance(0.1);
    const R = tw.renderer, S = tw.scene, C = tw.camera;
    const pre = (force) => { if (tw.fx && tw.fx.prepass) tw.fx.prepass(force); };
    pre(true); R.render(S, C); window.__perfAcc = {}; pre(true); R.render(S, C);
    const acc = window.__perfAcc; window.__perfAcc = null;
    const info = { calls: R.info.render.calls, tris: R.info.render.triangles };
    let xc = 0, xt = 0, trC = 0, trT = 0;
    for (const [k, v] of Object.entries(acc)) { if (!k.startsWith('main')) { xc += v[0]; xt += v[1]; } if (v[2]) { trC += v[0]; trT += v[1]; } }
    const top = Object.entries(acc).filter(([, v]) => v[2]).sort((p, q) => q[1][0] - p[1][0]).slice(0, 12).map(([k, v]) => `${k}: ${v[0]}c ${Math.round(v[1] / 100) / 10}k`);
    const t0 = performance.now(); for (let k = 0; k < 200; k++) T.update(1 / 60, 100 + k / 60); const upd = (performance.now() - t0) / 200;
    return { calls: info.calls + xc, tris: info.tris + xt, trC, trT, stats: { ...T.stats }, wakes: tw.ocean.hulls.slots.filter((q) => q && q._wake).length, top, upd };
  }, a);
  rows.push({ name, ...r });
  console.log(`${name.padEnd(34)} ${String(r.tris).padStart(8)} tris ${String(r.calls).padStart(4)} calls   ships: ${r.trC} calls ${Math.round(r.trT / 1000)}k tris (${r.stats.near} full, ${r.stats.far} far, ${r.wakes} hull slots)   traders.update ${r.upd.toFixed(3)} ms`);
  if (DETAIL) for (const l of r.top) console.log('     ' + l);
}
const over = rows.filter((r) => r.tris > BUDGET.tris || r.calls > BUDGET.calls);
const seen = rows.filter((r) => /in view/.test(r.name)).every((r) => r.stats.near === 2 && r.trC > 20);
console.log(seen ? 'PASS the ships were in the measured views (two full models each)' : 'FAIL the ships were not in the measured views');
console.log(over.length ? `FAIL budget: OVER in ${over.map((r) => `${r.name} (${(r.tris / 1e6).toFixed(3)} M tris, ${r.calls} calls)`).join(', ')}` : `PASS budget: every view within ${BUDGET.tris / 1e6} M triangles and ${BUDGET.calls} calls`);
console.log(h.errors.length ? h.errors.slice(0, 20).join('\n') : 'no console errors');
await h.close();
process.exit(over.length || !seen || h.errors.length ? 1 : 0);
