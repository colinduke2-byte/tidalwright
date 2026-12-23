// The standing cost of a frame in fixed places (node, the whole page from tests/hitch/page.mjs): processor ms (median and least of
// blocks), garbage a frame by function (V8's sampling heap profiler, collected objects counted) and self time by function.
//   --count: instead, the calls a frame of world.groundAt, world.walkHeight, ocean.heightAt and Math.hypot, by who makes them (every 23rd is asked)
//   node --expose-gc --import ./tests/zone/on-index.mjs tests/perf2/standing.mjs [scene,scene] [--frames=240] [--top=25] [--json=file]
import { Session } from 'node:inspector';
import { writeFileSync } from 'fs';
import { openPage } from '../hitch/page.mjs';
const args = process.argv.slice(2), arg = (k, d) => (args.find((a) => a.startsWith(`--${k}=`)) || '').slice(k.length + 3) || d;
const page = await openPage({ query: `play=1&hour=${arg('hour', 11)}&prewarm=1` }), { tw } = page, MS = 1000 / 120, N = +arg('frames', 240), TOP = +arg('top', 25);
for (let i = 0; i < 400 && !globalThis.__prewarm; i++) await page.settle(5);
const HB = await import('../../oneworld.js'), H = HB.HARBOURS, W = tw.world;
const run = async (n) => { for (let i = 0; i < n; i++) { page.frame(MS); if ((i & 7) === 7) await page.settle(); } };
const at = (x, z, h = 0) => { tw.boat.position.set(x, 0, z); tw.boat.heading = h; tw.boat.speed = 0; if (tw.player.mode !== 'helm') tw.player.setMode('helm'); try { tw.docking.castOff?.(); } catch { /* free */ } };
const foot = (x, z) => globalThis.__twTeleport(x, z, 'walk', null, 0, 0.1);
const SCENES = {
  dock: async () => {}, home: async () => foot(0, 0), reef: async () => globalThis.__twTeleport(60, -84, 'dive', -5, 0.8), sea: async () => at(3000, 1500),
  quay: async () => { at(H.gullhaven.x - 200, H.gullhaven.z); await run(500); const s = (tw.town.layout || tw.town.computeLayout()).spots; foot(s.quayRoot.x, s.quayRoot.z); },
  harbour: async () => at(H.gullhaven.x, H.gullhaven.z),
};
const S = new Session(); S.connect(); const post = (m, p) => new Promise((r, j) => S.post(m, p, (e, v) => (e ? j(e) : r(v))));
await post('Profiler.enable'); await post('Profiler.setSamplingInterval', { interval: 300 }); await post('HeapProfiler.enable');
const nm = (c) => `${c.functionName || '(anon)'}@${c.url.split('/').pop().replace(/^\.page.*/, 'index.html')}:${c.lineNumber + 1}`, out = {};
for (const k of (args.find((a) => !a.startsWith('--')) || 'dock,home,reef,sea,harbour,quay').split(',')) {
  await SCENES[k](); await run(900); globalThis.gc?.();
  const blocks = []; for (let b = 0; b < 6; b++) { const t = []; for (let i = 0; i < 40; i++) { t.push(page.frame(MS)); if ((i & 7) === 7) await page.settle(); } t.sort((a, b) => a - b); blocks.push(t[20]); }
  if (args.includes('--objects')) {   // what the frame's walks (matrices, three's own three passes) go through: the objects under no hidden one, by top part and by kind
    const T = new Map(), K = new Map(), HB = new Map(); let n = 0; const add = (M, k) => M.set(k, (M.get(k) || 0) + 1);
    const go = (o, top) => { if (!o.visible) { let c = 0; o.traverse(() => c++); HB.set(top + '/' + (o.name || o.type), (HB.get(top + '/' + (o.name || o.type)) || 0) + c); return; } n++; add(T, top); add(K, o.type + (o.children.length ? '' : ' (leaf)')); for (const c of o.children) go(c, o === tw.scene ? c.name || c.type : top); }; go(tw.scene, 'scene');
    const l = (M) => [...M].sort((a, b) => b[1] - a[1]).slice(0, TOP).map(([a, v]) => `${v} ${a}`).join(', '); console.log(`== ${k}: ${n} objects walked; the matrix update ${JSON.stringify(tw.shownMatrices.stats)}; hidden ones it looks through for bones ${l(HB)}\n   ${l(T)}\n   ${l(K)}`); continue;
  }
  if (args.includes('--count')) {
    const T = {}, wrap = (o, k, name) => { const f = o[k]; if (typeof f !== 'function') return () => {}; const M = T[name] = { n: 0, by: new Map() };
      const g = function (...a) { if (M.n++ % 23 === 0) { const st = new Error().stack.split('\n').slice(2, 7).map((l) => l.trim().replace(/^at /, '').replace(/file:.*\//, '').replace(/\(|\)/g, '').replace(/\.page-\d+/, 'index')).filter((l) => !/regiongate|floorMemo|terrain.js/.test(l)).slice(0, 3).join(' < '); M.by.set(st, (M.by.get(st) || 0) + 23); } return f.apply(this, a); };
      o[k] = g; return () => { o[k] = f; }; };
    const L = Error.stackTraceLimit; Error.stackTraceLimit = 9; const un = [wrap(W, 'groundAt', 'groundAt'), wrap(tw.ocean, 'heightAt', 'heightAt'), wrap(W, 'walkHeight', 'walkHeight'), wrap(Math, 'hypot', 'hypot')]; await run(N); un.forEach((f) => f()); Error.stackTraceLimit = L;
    for (const [n, M] of Object.entries(T)) console.log(`== ${k} ${n}: ${(M.n / N).toFixed(0)} calls a frame\n${[...M.by].sort((a, b) => b[1] - a[1]).slice(0, TOP).map(([a, v]) => `    ${(v / N).toFixed(1).padStart(7)}  ${a}`).join('\n')}`);
    continue;
  }
  await post('Profiler.start'); await run(N); const { profile } = await post('Profiler.stop');
  await post('HeapProfiler.startSampling', { samplingInterval: 2048, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true }); await run(N); const heap = (await post('HeapProfiler.stopSampling')).profile;
  const self = new Map(), by = new Map(); let tot = 0, sum = 0;
  const id = new Map(profile.nodes.map((q) => [q.id, q])); profile.samples.forEach((s, i) => { const c = id.get(s).callFrame; if (c.functionName === '(idle)' || c.functionName === '(program)') return; const n = nm(c), d = profile.timeDeltas[i] / 1000 / N; self.set(n, (self.get(n) || 0) + d); sum += d; });
  (function walk(q, up = '') { let n = nm(q.callFrame); if (/@:0$/.test(n)) n = n.replace('@:0', '') + ' < ' + up; if (q.selfSize) { by.set(n, (by.get(n) || 0) + q.selfSize); tot += q.selfSize; } q.children.forEach((c) => walk(c, n)); })(heap.head);
  const kb = (v) => v / 1024 / N, list = (m, f, n) => [...m].sort((a, b) => b[1] - a[1]).slice(0, n).map(([a, v]) => `    ${f(v).toFixed(3).padStart(8)}  ${a}`).join('\n');
  out[k] = { least: Math.min(...blocks), median: blocks.sort((a, b) => a - b)[3], kb: kb(tot), calls: tw.renderer.info.render.calls };
  console.log(`== ${k}: frame ms, least block ${out[k].least.toFixed(2)}, middle block ${out[k].median.toFixed(2)}; garbage ${kb(tot).toFixed(1)} KiB a frame; heap ${(globalThis.gc?.(), process.memoryUsage().heapUsed / 1048576).toFixed(0)} MB, arrays ${(process.memoryUsage().arrayBuffers / 1048576).toFixed(0)} MB\n  self ms a frame\n${list(self, (v) => v, TOP)}\n  garbage KiB a frame\n${list(by, kb, TOP)}`);
}
if (args.includes('--count')) { /* printed above */ }
const F = arg('json', ''); if (F) writeFileSync(F, JSON.stringify(out, null, 1));
process.exit(0);
