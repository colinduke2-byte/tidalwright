// node tests/kelp/hitch.mjs : per-cell build times and frame step while swimming across the densest kelp.
import { open } from '../zone/harness.mjs';
const h = await open('index-kelp.html', 'play=1&hour=11');
const r = await h.ev(() => {
  const tw = window.__tw, K = tw.kelp; tw.freeze = true;
  const c = K.clearings[0];
  // densest spot near the cathedral
  let best = null; for (let a = 0; a < 6.28; a += 0.3) for (let d = 25; d < 90; d += 5) { const x = c.x + Math.sin(a) * d, z = c.z + Math.cos(a) * d, k = K.density(x, z); if (!best || k > best.k) best = { x, z, k }; }
  window.__twTeleport(best.x, best.z, 'dive', -8, 0); tw.advance(2);
  const warm = K.cellTimes();
  // swim 300 m east at 2 m/s in 1/60 s steps, timing each kelp.update
  const steps = [], ku = []; let maxU = 0;
  for (let k = 0; k < 600; k++) {
    window.__twTeleport(best.x + k * 0.5, best.z, 'dive', -8, 0);
    const t0 = performance.now(); tw.advance(1 / 60); steps.push(performance.now() - t0); maxU = Math.max(maxU, K.stats.cpuMs); ku.push(K.stats.cpuMs);
  }
  steps.sort((a, b) => a - b); const kTop = ku.map((v, i) => [i, +v.toFixed(1)]).sort((a, b) => b[1] - a[1]).slice(0, 8); ku.sort((a, b) => a - b);
  return { dens: best.k, warm, after: K.cellTimes(), stepMedian: steps[300], stepP95: steps[570], stepMax: steps[599], kelpUpdateMax: maxU, kelpUpdateP95: ku[570], kelpUpdateMedian: ku[300], kTop, kelpCpuAvg: K.stats.cpuAvg, measure: K.measure() };
});
console.log(JSON.stringify(r, null, 1)); console.log('errors', h.errors); await h.close();
