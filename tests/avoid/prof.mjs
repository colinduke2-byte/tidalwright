// Where avoid.js spends its time in the real game: counts and timings of the world and ocean lookups it makes, per frame,
// and which lines of avoid.js make the ground lookups (the stack sampling slows the lookups, so read the counts, not the ms).
//   node --import ./tests/zone/on-index.mjs tests/avoid/prof.mjs [frames=300]
import { open } from './lib.mjs';
const N = +(process.argv[2] || 300);
const h = await open('play=1&hour=10&mute=1'); await h.seed(5);
const r = await h.page.evaluate((N) => {
  const T = __tw; T.player.setMode('helm'); T.advance(8);
  const W = T.world, O = T.ocean, g0 = W.groundAt, h0 = O.heightAt;
  // cost of one call, outside avoid
  let t0 = performance.now(), s = 0; for (let i = 0; i < 20000; i++) s += g0.call(W, (i % 200) - 100, (i % 173) - 80); const gUs = (performance.now() - t0) / 20000 * 1000;
  t0 = performance.now(); for (let i = 0; i < 20000; i++) s += h0.call(O, (i % 200) - 100, (i % 173) - 80, 10); const hUs = (performance.now() - t0) / 20000 * 1000;
  let gn = 0, hn = 0, inAv = false;
  const av = T.avoid, u0 = av.update.bind(av);
  const by = {}; W.groundAt = function (x, z) { if (inAv) { gn++; if ((gn & 15) === 0) { const l = (new Error().stack.split('\n')[3] || '').replace(/.*avoid\.js[^:]*:/, 'avoid.js:'); by[l] = (by[l] || 0) + 16; } } return g0.call(W, x, z); };
  O.heightAt = function (x, z, t) { if (inAv) hn++; return h0.call(O, x, z, t); };
  av.update = function (...a) { inAv = true; try { return u0(...a); } finally { inAv = false; } };
  const ms = []; let G = 0, H = 0;
  for (let i = 0; i < N; i++) { gn = hn = 0; T.advance(1 / 60); ms.push(av.stats.ms); G += gn; H += hn; }
  W.groundAt = g0; O.heightAt = h0; av.update = u0;
  ms.sort((a, b) => a - b);
  const PT = av.PT ? { ...av.PT() } : null; if (PT) for (const k in PT) PT[k] /= N;
  const top = Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => k + ' ' + (v / N).toFixed(0));
  return { PT, top, gUs, hUs, groundPerFrame: G / N, heightPerFrame: H / N, median: ms[N >> 1], stats: { ...av.stats }, s };
}, N);
console.log(JSON.stringify(r));
console.log(`groundAt ${r.gUs.toFixed(2)} us/call, ${r.groundPerFrame.toFixed(0)} calls/frame in avoid -> ${(r.gUs * r.groundPerFrame / 1000).toFixed(2)} ms;  heightAt ${r.hUs.toFixed(2)} us/call, ${r.heightPerFrame.toFixed(0)} calls/frame -> ${(r.hUs * r.heightPerFrame / 1000).toFixed(2)} ms;  avoid median ${r.median.toFixed(2)} ms`);
await h.close();
