// What the frame loop throws away: bytes allocated per frame once a place has settled, by the function that made them and by the game
// function they were made for (V8's sampling heap profiler, collected objects included; the whole page in node, tests/hitch/page.mjs).
//   node --import ./tests/zone/on-index.mjs tests/perf2/garbage.mjs [--places=helm,sail,town,reef,north] [--frames=900] [--warm=900 frames before it measures: the longer, the more of the code runs as the browser will run it] [--top=25] [--hz=120] [--who=name,name]   (who: the callers of those functions)
import { Session } from 'node:inspector';
const a = process.argv.slice(2), str = (k, d) => (a.find((q) => q.startsWith(`--${k}=`)) || '').slice(k.length + 3) || d, HZ = +str('hz', 120), N = +str('frames', 900), TOP = +str('top', 25);
const S = new Session(); S.connect(); const post = (m, p) => new Promise((r, j) => S.post(m, p, (e, v) => (e ? j(e) : r(v))));
await post('HeapProfiler.enable');
const { openPage } = await import('../hitch/page.mjs'), page = await openPage({ query: 'play=1&hour=11&prewarm=1' }), { tw } = page, B = tw.boat, P = tw.player;
for (let i = 0; i < 400 && !globalThis.__prewarm; i++) await page.settle(5);
const helm = (x, z, h = 0.6) => { B.position.set(x, 0, z); B.heading = h; B.speed = 0; if (P.mode !== 'helm') P.setMode('helm'); };
let run = null;
const PLACES = {
  helm() { helm(60, -60, 0.24); run = null; }, sail() { helm(-300, 900); let k = 0; run = () => { k++; B.position.x = -300 + k * 0.04; B.position.z = 900 + k * 0.05; B.speed = 6; }; },
  town() { const L = tw.town.layout || tw.town.computeLayout(), q = L.spots.quayRoot; B.position.set(q.x + 40, 0, q.z + 40); B.speed = 0; P.setMode('walk', { x: q.x, z: q.z, facing: 0.5 }); run = null; },
  reef() { const { x, z } = tw.world.reef; B.position.set(x - 4, 0, z); B.speed = 0; P.setMode('dive', { x, z, y: -5, facing: 0.8 }); run = null; },
  north() { helm(7600, -16000); run = null; },
};
for (const name of str('places', 'helm,sail,town,reef').split(',')) {
  PLACES[name](); tw.cam.reset(0.6); tw.cam.settle();
  for (let i = 0; i < +str('warm', 900); i++) { run?.(); page.frame(1000 / HZ); if ((i & 3) === 3) await page.settle(); }   // what is built on arrival is not what is meant
  await post('HeapProfiler.startSampling', { samplingInterval: 2048, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
  for (let i = 0; i < N; i++) { run?.(); page.frame(1000 / HZ); if ((i & 7) === 7) await page.settle(); }
  const { profile } = await post('HeapProfiler.stopSampling'), F = new Map(), W = new Map(), Q = new Map(); let tot = 0, mock = 0; const add = (M, k, v) => M.set(k, (M.get(k) || 0) + v);
  const who = str('who', '').split(',').filter(Boolean); (function walk(n, up) { const c = n.callFrame, f = c.url.split('/').pop().replace(/^\.page.*/, 'index.html') || up.f, id = (c.functionName || '(anon)') + '@' + (f || '') + ':' + (c.lineNumber + 1), fake = up.fake || /mock-gl|page\.mjs|garbage|^node:/.test(f || '');
    const own = f && c.url && !/three\.module/.test(f) ? id : up.own; if (fake || !f) mock += n.selfSize; else { tot += n.selfSize; if (n.selfSize) { add(F, id, n.selfSize); add(W, own || '?', n.selfSize); if (who.includes(c.functionName)) add(Q, c.functionName + ' < ' + up.path.slice(-7).reverse().join(' < '), n.selfSize); } }
    for (const q of n.children) walk(q, { f, own, path: [...up.path, id], fake: fake && !/page\.mjs|garbage|^node:/.test(f || '') }); })(profile.head, { f: '', own: '', path: [], fake: false });
  const kb = (v) => (v / N / 1024).toFixed(2).padStart(8);
  console.log(`\n${name}: ${kb(tot).trim()} kB a frame, ${(tot / N * HZ / 1048576).toFixed(2)} MB a second at ${HZ} steps (the stand-in page's own ${kb(mock).trim()} kB not counted)`);
  for (const [t, M] of [['made by', F], ['made for', W], ['called by', Q]]) { console.log(t); for (const [k, v] of [...M].sort((x, y) => y[1] - x[1]).slice(0, TOP)) console.log(kb(v), k); }
}
process.exit(0);
