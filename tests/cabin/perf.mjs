// Frame cost below deck, counted as tests/perf/views.mjs counts it (main pass from renderer.info plus the shadow pass,
// by wrapping renderBufferDirect): for each boat with a cabin, on deck by the hatch and then below looking forward
// and aft, at noon. Budget: 1.5 M triangles and 400 draw calls including shadows.
//   node --import ./tests/zone/on-index.mjs tests/cabin/perf.mjs [tiers]
import { open } from '../zone/harness.mjs';
const tiers = (process.argv[2] || '1,2,0').split(',').map(Number);
const h = await open('index.html', 'play=1', { width: 1280, height: 720 });
await h.ev(() => {
  const tw = window.__tw; tw.freeze = true; tw.advance(0.5);
  const R = tw.renderer, info = R.info.render, orig = R.renderBufferDirect.bind(R);
  window.__acc = null;
  R.renderBufferDirect = function (camera, scene, geometry, material, object, group) {
    const acc = window.__acc; if (!acc) return orig(camera, scene, geometry, material, object, group);
    const t0 = info.triangles, r = orig(camera, scene, geometry, material, object, group);
    const k = scene ? 'main' : 'shadow'; acc[k][0]++; acc[k][1] += info.triangles - t0;
    let o = object, cab = false; while (o) { if (o.name === 'tw-cabin') cab = true; o = o.parent; }
    if (cab) { acc.cabin[0]++; acc.cabin[1] += info.triangles - t0; }
    return r;
  };
  window.__measure = () => {
    const R = tw.renderer, S = tw.scene, C = tw.camera;
    R.render(S, C); window.__acc = { main: [0, 0], shadow: [0, 0], cabin: [0, 0] }; R.render(S, C);
    const a = window.__acc; window.__acc = null;
    const calls = R.info.render.calls + a.shadow[0], tris = R.info.render.triangles + a.shadow[1];
    return { calls, tris, shadowCalls: a.shadow[0], shadowTris: a.shadow[1], cabinCalls: a.cabin[0], cabinTris: a.cabin[1] };
  };
});
let bad = 0;
const row = (name, r) => {
  const ok = r.tris <= 1.5e6 && r.calls <= 400; if (!ok) bad++;
  console.log(`${name.padEnd(22)} ${String(r.tris).padStart(8)} tris ${String(r.calls).padStart(4)} calls (shadow ${Math.round(r.shadowTris / 1000)}k/${r.shadowCalls}c, cabin ${Math.round(r.cabinTris / 1000)}k/${r.cabinCalls}c) ${ok ? 'ok' : 'OVER BUDGET'}`);
};
for (const tier of tiers) {
  await h.ev(async (tier) => {
    const tw = window.__tw, Y = await import('./shipyard.js'); const up = {}; for (const k of Y.UP_KEYS) up[k] = Y.UPGRADES[k].levels.length;
    tw.yard.preview({ tier, owned: [0, 1, 2, 3], up, look: {}, paid: {}, name: '', cloth: 0 });
    tw.weather.force('calm', { instant: true }); tw.state.g.time = 12 * 50; tw.player.setMode('helm');
    tw.boat.position.set(160, 0, -260); tw.boat.heading = 2.2; tw.boat.speed = 0; tw.boat.setAnchor(true); tw.advance(1);
    tw.crew.standAt(0, (tw.yard.shown.tier | 0) === 3 ? 2.0 : -0.75); /* aft of her cabin house (the deckhouse on the three-master) */ tw.cam.reset(tw.boat.heading + 0.5, 0.35); tw.cam.settle(); tw.advance(1);
  }, tier);
  row(`t${tier} deck by the hatch`, await h.ev(() => window.__measure()));
  await h.ev(() => { const tw = window.__tw; tw.cabins.goBelow(); tw.advance(3); tw.cabins.standAt(0, tw.cabins.plan.za + 0.41 + 0.3); tw.cam.reset(tw.boat.heading + (tw.cabins.plan.sit ? 0.9 : 0), 0.4); tw.advance(1); });
  row(`t${tier} below, forward`, await h.ev(() => window.__measure()));
  await h.ev(() => { const tw = window.__tw; tw.cam.reset(tw.boat.heading + Math.PI + (tw.cabins.plan.sit ? -0.9 : 0.2), 0.3); tw.advance(1); });
  row(`t${tier} below, aft`, await h.ev(() => window.__measure()));
  await h.ev(() => { const tw = window.__tw; tw.cabins.goUp(); tw.advance(2.5); });
}
console.log(h.errors.slice(0, 10).join('\n') || 'no console errors');
console.log(bad ? `${bad} views over budget` : 'all views within budget');
await h.close();
process.exit(bad || h.errors.length ? 1 : 0);
