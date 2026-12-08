// Life-system whales are not placed inside one another: crowded() says yes for a spot on another big animal and no for open water.
//   node --import ./tests/zone/on-index.mjs tests/avoid/spawn.mjs
import { open } from './lib.mjs';
const h = await open('play=1&hour=10&mute=1'); await h.seed(7);
const w = await h.findWater(-200, 600, 24, 500);
const r = await h.page.evaluate((w) => {
  const T = __tw; T.encounters.stop(); T.player.setMode('dive', { x: w.x, z: w.z, y: -6 }); T.advance(40);
  const pops = T.life.populations.filter((p) => p.mesh && p.awake && p.sp.length >= 6);
  const out = { bigPops: pops.map((p) => p.sp.id) }; let tested = 0, yes = 0, no = 0;
  for (const a of pops) for (const g of a.groups) { if (g.hidden) continue;
    for (let i = g.i0; i < g.i1; i++) { if (a.gone[i] > 0) continue;
      const x = a.p[i * 3], z = a.p[i * 3 + 2], L = a.sp.length * a.scale[i] / (a.sp.show ?? 1);
      for (const b of pops) { if (b === a) continue; tested++; if (b.crowded(x, z, L, null)) yes++; if (!b.crowded(x + 4000, z, L, null)) no++; } } }
  return { ...out, tested, onTop: yes, openWaterFree: no };
}, w);
console.log(JSON.stringify(r));
if (!(r.tested > 0 && r.onTop === r.tested && r.openWaterFree === r.tested)) process.exitCode = 1;
console.log(r.tested > 0 && r.onTop === r.tested && r.openWaterFree === r.tested ? 'OK: a spot on another big animal is refused, open water is not' : 'FAIL or no pair of big populations to test (' + r.tested + ' pairs)');
console.log('console errors:', h.errors.length ? h.errors.slice(0, 5) : 'none'); await h.close();
