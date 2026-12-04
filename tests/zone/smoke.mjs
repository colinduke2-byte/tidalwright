// node tests/zone/smoke.mjs : loads index-zone.html, teleports to each zone, checks species, measures, screenshots.
import { open } from './harness.mjs';
const only = process.argv[2] || '';
const h = await open('index-zone.html', 'play=1&hour=11');
await h.ev(() => { __tw.freeze = true; __tw.advance(0.5); });
const SPOTS = [
  ['home', 6, -64, 'helm'],
  ['kelp', -4300 + 380, -1900 + 260, 'helm'],
  ['wreck', 3100 + 150 + 30, -3200 - 40 + 20, 'helm'],
  ['deep', 2400, 6900, 'helm'],
  ['flats', 2300 - 380, 2500 - 300, 'helm'],
  ['open', 1200, 1500, 'helm'],
  ['atoll', 1900 + 560, -1300 + 120, 'helm'],
];
for (const [name, x, z, mode] of SPOTS) {
  if (only && !only.split(',').includes(name)) continue;
  const r = await h.ev(([x, z, mode]) => {
    __twTeleport(x, z, mode, null, 0.6);
    const t0 = performance.now(); __tw.advance(3); const adv = performance.now() - t0;
    __tw.advance(3);
    const Z = __tw.zones, L = __tw.life;
    const m = Z.measure();
    return { ground: +__tw.world.groundAt(x, z).toFixed(1), w: Object.fromEntries(Object.entries(Z.weights).map(([k, v]) => [k, +v.toFixed(2)])),
      kinds: L.zoneKinds, awake: L.awakeSpecies, zoneTris: m.tris, zoneCalls: m.drawCalls, per: m.per, advMs: Math.round(adv), zonesCpu: +Z.stats.cpuAvg.toFixed(2),
      wrecks: Z.wrecks.map((w) => w.state + ':' + Math.round(w.buildMs) + 'ms:' + Math.round(w.tris)) };
  }, [x, z, mode]);
  // render info
  await h.shot(`${name}-helm`);
  const info = await h.ev(() => { const i = __tw.renderer.info; return { calls: i.render.calls, tris: i.render.triangles }; });
  console.log(name, JSON.stringify(r), 'render', JSON.stringify(info));
}
console.log(h.errors.length ? h.errors.slice(0, 20).join('\n') : 'no console errors');
await h.close();
