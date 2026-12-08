// Browser cost of the avoid pass at the home reef: avoid.js's own time per frame (avoid.stats.ms), sampled over 700 frames
// of 1/60 s in the real game scene. Two cases: at the helm at the home start, and diving over the home reef.
//   node --import ./tests/zone/on-index.mjs tests/avoid/cost.mjs [frames=700]
// The machine is shared, so the numbers are an upper bound; tests/avoid/bench.mjs gives the CPU-time cost in node.
// On a build without avoid.js (main before it) the avoid column reads 0 and the whole step is the comparison.
import { open } from './lib.mjs';
const N = Math.max(600, +(process.argv[2] || 700));
const h = await open('play=1&hour=10&mute=1'); await h.seed(5);
const sample = (setup) => h.page.evaluate(([N, setup]) => {
  const T = __tw; new Function('return ' + setup)()(T); T.advance(8);
  const xs = [], st = []; let max = null;
  for (let i = 0; i < N; i++) { const t0 = performance.now(); T.advance(1 / 60); st.push(performance.now() - t0); const a = T.avoid ? T.avoid.stats : { ms: 0 }; xs.push(a.ms); if (!max || a.ms > max.ms) max = { ...a }; }
  const q = (a, p) => { const b = [...a].sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.floor(p * b.length))]; };
  return { frames: N, median: q(xs, 0.5), p95: q(xs, 0.95), p99: q(xs, 0.99), max: Math.max(...xs), stepMedian: q(st, 0.5), share: q(xs, 0.5) / q(st, 0.5), worstFrame: max };
}, [N, setup]);
const f = (r) => `${r.frames} frames: avoid median ${r.median.toFixed(3)} ms, p95 ${r.p95.toFixed(3)} ms, p99 ${r.p99.toFixed(3)} ms, max ${r.max.toFixed(2)} ms (whole step median ${r.stepMedian.toFixed(1)} ms; avoid ${(r.share * 100).toFixed(1)}% of it)\n    worst frame: ${JSON.stringify(r.worstFrame)}`;
const helm = await sample(`(T) => { T.player.setMode('helm'); }`);
console.log('home start, at the helm   ' + f(helm));
const dive = await sample(`(T) => { T.encounters.stop(); T.player.setMode('dive', { x: 60, z: -84, y: -6 }); T.advance(20); }`);
console.log('home reef, diving         ' + f(dive));
console.log('console errors:', h.errors.length ? h.errors.slice(0, 5) : 'none');
await h.close();
