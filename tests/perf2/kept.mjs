// What the page's heap is made of: the objects still alive, by the function that made them and by file (V8's sampling heap profiler,
// from before the page loads; node, tests/hitch/page.mjs). Typed arrays' own bytes are not in it.
//   node --expose-gc --import ./tests/zone/on-index.mjs tests/perf2/kept.mjs [--frames=600] [--top=40] [--at=x,z]
import { Session } from 'node:inspector';
const a = process.argv.slice(2), arg = (k, d) => +((a.find((q) => q.startsWith(`--${k}=`)) || '').slice(k.length + 3) || d);
const S = new Session(); S.connect(); const post = (m, p) => new Promise((r, j) => S.post(m, p, (e, v) => (e ? j(e) : r(v))));
await post('HeapProfiler.enable'); await post('HeapProfiler.startSampling', { samplingInterval: 16384 });
const { openPage } = await import('../hitch/page.mjs'), page = await openPage({ query: 'play=1&hour=11&prewarm=1' });
for (let i = 0; i < 400 && !globalThis.__prewarm; i++) await page.settle(5);
{ const at = (a.find((q) => q.startsWith('--at=')) || '').slice(5).split(',').map(Number); if (at.length === 2) { page.tw.boat.position.set(at[0], 0, at[1]); if (page.tw.player.mode !== 'helm') page.tw.player.setMode('helm'); } }   // --at=x,z: the boat there first
for (let i = 0; i < arg('frames', 600); i++) { page.frame(1000 / 120); if ((i & 7) === 7) await page.settle(); }
globalThis.gc?.(); globalThis.gc?.(); const m = process.memoryUsage();
const { profile } = await post('HeapProfiler.stopSampling'), F = new Map(), B = new Map(); let tot = 0;
const add = (M, k, v) => M.set(k, (M.get(k) || 0) + v);
(function walk(n, up) { const c = n.callFrame, f = c.url.split('/').pop().replace(/^\.page.*/, 'index.html') || up.f, k = (c.functionName || '(anon)') + '@' + (c.url ? f + ':' + (c.lineNumber + 1) : ''), own = f && !/three\.module|BufferGeometryUtils|mock-gl|page\.mjs/.test(f) ? f + ' ' + c.functionName + ':' + (c.lineNumber + 1) : up.own;
  tot += n.selfSize; add(F, k, n.selfSize); add(B, own || '?', n.selfSize); for (const q of n.children) walk(q, { f, own }); })(profile.head, { f: '', own: '' });
const show = (t, M) => { console.log(t); for (const [k, v] of [...M].sort((x, y) => y[1] - x[1]).slice(0, arg('top', 40))) console.log((v / 1048576).toFixed(2).padStart(8), k); };
console.log('heap', (m.heapUsed / 1048576).toFixed(0), 'MB, arrays', (m.arrayBuffers / 1048576).toFixed(0), 'MB; sampled', (tot / 1048576).toFixed(0)); show('MB by the function that made it', F); show('MB by the game function it was made for', B); process.exit(0);
