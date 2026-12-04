// Time to build each species' mesh (fishrig geometry + material), to size the per-frame build budget.
// node tests/school/buildcost.mjs
import { open } from '../zone/harness.mjs';
const h = await open('index-school.html', 'play=1&eager=0');
const r = await h.ev(async () => {
  const T = __tw; T.freeze = true; T.noRender = true;
  const out = [];
  for (const p of T.life.populations) {
    if (p.mesh) continue;
    const t0 = performance.now(); p.build(); const ms = performance.now() - t0;
    out.push([p.sp.id, ms, p.triEach | 0, p.n]); p.unbuild({ x: 0, z: 0 });
  }
  // second pass (warm JIT)
  const ms2 = [];
  for (const p of T.life.populations) { if (p.mesh) continue; const t0 = performance.now(); p.build(); ms2.push([p.sp.id, performance.now() - t0]); p.unbuild({ x: 0, z: 0 }); }
  return { out, ms2 };
});
const v = r.ms2.map((a) => a[1]).sort((a, b) => a - b);
console.log(`species built: ${v.length}; build ms median ${v[v.length >> 1].toFixed(2)}, p90 ${v[Math.floor(v.length * 0.9)].toFixed(2)}, max ${v[v.length - 1].toFixed(2)}`);
console.log('slowest:', r.ms2.sort((a, b) => b[1] - a[1]).slice(0, 6).map((a) => `${a[0]} ${a[1].toFixed(1)}`).join(', '));
console.log(h.errors.length ? h.errors.slice(0, 5).join('\n') : 'no console errors');
await h.close();
