// The build ledger's grant by frame time (perf review 2, P2-04), node only:
//   node --import ./tests/zone/on-index.mjs tests/perf/frame-grant-node.mjs
// lod.js createFrameGrant: index.html's frame() gives the ledger 6 ms at 60 Hz and slower, as before, and less on a faster
// screen (6 ms x the smoothed frame time / 16.67 ms, never under 2), so a fast screen builds about as many ms a second as a
// 60 Hz one. Passes when: a 60 Hz frame loop (rAF times with jitter and dropped frames) and 30 and 50 Hz loops grant exactly 6
// every frame, so the ledger's grants and refusals over a busy run are the very ones begin(6) gave; 120, 144 and 165 Hz settle
// on 6 x frame / 16.67 (3, 2.5, 2.2 ms) and 240 Hz on the 2 ms floor; the build ms a second at 144 Hz are within 10 % of 60 Hz;
// a hitch on a fast screen never grants more than 6; and index.html begins each frame with the grant (advance() keeps 6).
import { readFileSync } from 'fs';
import { createFrameGrant, createBuildLedger, GRANT } from '../../lod.js';
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };
function rng(seed) { let s = seed >>> 0; return () => ((s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9 >>> 0) / 4294967296); }
// rAF frame intervals at hz: vsync-aligned with timer jitter, now and then a dropped frame (two intervals) or a long hitch
function intervals(hz, n, seed = 1, drops = 0.03) {
  const r = rng(seed), T = 1000 / hz, out = [];
  for (let i = 0; i < n; i++) { let d = T + (r() - 0.5) * 2 * Math.min(1.5, T * 0.15); if (r() < drops) d += T; if (r() < 0.002) d += 120; out.push(d); }
  return out;
}
const grants = (hz, n, seed) => { const g = createFrameGrant(); return intervals(hz, n, seed).map((d) => g(d)); };
for (const hz of [60, 50, 30]) {
  const gs = grants(hz, 20000, hz);
  ok(`${hz} Hz: exactly 6 ms every frame (jitter, dropped frames and hitches)`, gs.every((g) => g === 6), `${gs.filter((g) => g !== 6).length} frames not 6`);
}
{ // 60 Hz with heavy jitter (a busy browser): frames of 10 to 23 ms
  const g = createFrameGrant(), r = rng(9); let other = 0;
  for (let i = 0; i < 20000; i++) if (g(16.67 + (r() - 0.5) * 13) !== 6) other++;
  ok('60 Hz with frames anywhere from 10 to 23 ms: still exactly 6', other === 0, `${other} frames not 6`);
}
const settled = (hz) => { const gs = grants(hz, 3000, hz); const t = gs.slice(1000); return t.reduce((s, x) => s + x, 0) / t.length; };
for (const [hz, want] of [[120, 3], [144, 2.5], [165, 2.18], [240, 2]]) {
  const m = settled(hz);
  ok(`${hz} Hz settles on ${want} ms`, Math.abs(m - want) < 0.12, `mean ${m.toFixed(3)} ms`);
}
{
  const per = (hz) => settled(hz) * hz;
  ok('build ms a second at 144 Hz within 10 % of 60 Hz', Math.abs(per(144) / per(60) - 1) < 0.1, `${per(144).toFixed(0)} against ${per(60).toFixed(0)} ms/s`);
  const g = createFrameGrant(); let max = 0; for (const d of [...intervals(144, 500), 400, 900, ...intervals(144, 50)]) max = Math.max(max, g(d));
  ok('never more than 6 ms, a long hitch on a fast screen included', max <= GRANT.ms, `max ${max}`);
}
{ // the ledger itself: begin(grant) at 60 Hz is begin(6), so a busy run grants and refuses exactly as before
  const play = (useGrant) => {
    let t = 0; const L = createBuildLedger({ now: () => t }), g = createFrameGrant(), d = intervals(60, 600, 5), log = [];
    for (let f = 0; f < 600; f++) {
      L.begin(useGrant ? g(d[f]) : 6);
      for (const [name, own, cost] of [['terrain', 4, 3.1], ['town', 3, 2.4], ['reef', 2, 1.7], ['map', 1.5, 1.2], ['zones', 2, 0.9]]) {
        const ms = L.take(name, own); if (ms > 0) t += Math.min(ms, cost) * (1 + (f % 3) * 0.2); L.spend(name); log.push(ms);
      }
    }
    return log.join(',');
  };
  ok('60 Hz: the ledger grants and refuses exactly as with begin(6) over a busy run', play(true) === play(false));
}
{
  const src = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
  const fr = src.slice(src.indexOf('function frame(now)'), src.indexOf('// the first frame waits for the prewarm'));
  ok('index.html: frame() begins the ledger with the grant for its frame time', /const frameMs = now - last/.test(fr) && /frameBudget\.begin\(frameGrant\(frameMs\)\)/.test(fr) && !/frameBudget\.begin\(6\)/.test(fr));
  ok('index.html: advance() (fixed 1/30 s test steps) keeps 6 ms', /function advance\([^)]*\) \{[^\n]*frameBudget\.begin\(6\)/.test(src));
}
console.log(fails ? `${fails} check(s) failed` : 'ALL PASS'); process.exit(fails ? 1 : 0);
