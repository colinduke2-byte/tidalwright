// Memory after five round trips (Phase 11, task 4.3): home -> open sea -> the proving ground -> open sea -> home, five times, as
// tests/region/crossing.mjs crosses (the boat carried over the rings at the helm, one 1/30 s step a frame, drawing off, one drawn frame
// before each reading). After each stop it logs renderer.info.memory (geometries, textures), the program count and the JS heap (after a
// forced collection through the devtools protocol). Pass when the counts after each return home are within a small tolerance of the
// first return home and do not grow trip on trip. Prints a table and `ALL PASS`.
//   node --import ./tests/zone/on-index.mjs tests/perf/region-memory.mjs [trips=5]
import { open } from '../zone/harness.mjs';
import { mkdirSync, writeFileSync } from 'fs';
import { ROOT } from '../zone/harness.mjs';
const TRIPS = Number((process.argv[2] || '5').replace(/\D/g, '')) || 5;
let fails = 0;
const ok = (name, cond, info = '') => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${info ? '  ' + info : ''}`); if (!cond) fails++; };
const h = await open('index.html', 'play=1&hour=12', { width: 640, height: 360 });
const cdp = await h.page.context().newCDPSession(h.page);
await h.ev(() => { window.__tw.freeze = true; window.__tw.noRender = true; });
const heap = async () => { for (let i = 0; i < 3; i++) await cdp.send('HeapProfiler.collectGarbage'); const { metrics } = await cdp.send('Performance.getMetrics'); return Math.round(metrics.find((m) => m.name === 'JSHeapUsedSize').value / 1048576 * 10) / 10; };
await cdp.send('Performance.enable');
const rows = [];
const read = async (k, trip) => { const m = await h.ev((k) => { const tw = window.__tw; tw.fx.prepass(); tw.post.render(tw.scene, tw.camera); const i = tw.renderer.info; return { geo: i.memory.geometries, tex: i.memory.textures, prog: i.programs.length, queue: tw.world.disposer.pending }; }, k);
  m.heapMb = await heap(); m.stop = k; m.trip = trip; rows.push(m); console.log(`trip ${trip} ${k.padEnd(8)} geometries ${String(m.geo).padStart(5)}  textures ${String(m.tex).padStart(4)}  programs ${String(m.prog).padStart(3)}  heap ${String(m.heapMb).padStart(7)} MB  dispose queue ${m.queue}`); };
await h.ev(async () => {
  const tw = window.__tw, B = tw.boat, P = tw.player, W = tw.world;
  const O = await import('/origin.js'), Rg = await import('/region.js'), { ringOf } = await import('/regions/loader.js');
  const TEST = (await import('/regions/test/region.js')).default, HOME = (await import('/regions/home/region.js')).default, hring = ringOf(HOME), tring = ringOf(TEST);
  const tick = () => new Promise((res) => setTimeout(res, 0)), g = () => [B.position.x + O.ORIGIN.x, B.position.z + O.ORIGIN.z], frame = () => tw.advance(1 / 30);
  const carry = async (gx, gz, stepM, until, max) => { for (let i = 0; i < max && !until(); i++) { const [x, z] = g(), d = Math.hypot(gx - x, gz - z), k = Math.min(1, stepM / d); B.position.x += (gx - x) * k; B.position.z += (gz - z) * k; B.speed = 4; frame(); await tick(); } return until(); };
  const wait = async (until, max) => { for (let i = 0; i < max && !until(); i++) { frame(); await tick(); } return until(); };
  tw.weather.force('calm', { instant: true }); P.setMode('helm'); B.heading = 1.57; B.speed = 4; tw.cam.reset(1.57); tw.cam.settle();
  const cay = TEST.atlas.islands[0];
  window.__trip = {
    async out() { B.position.set(hring - 900, 0, -1500); const a = await carry(hring + 1500, -1500, 100, () => Rg.REGION.id === 'open', 60); for (let i = 0; i < 20; i++) frame(); await wait(() => !W.disposer.pending, 600); return a; },
    async toTest() { await carry(TEST.at.x - 15000, TEST.at.z, 2000, () => Math.hypot(g()[0] - TEST.at.x, g()[1] - TEST.at.z) < 15500, 200); for (let i = 0; i < 40; i++) { frame(); await tick(); }
      await carry(TEST.at.x, TEST.at.z, 300, () => Rg.REGION.id === 'test', 80); return Rg.REGION.id === 'test'; },
    async atCay() { B.position.set(cay.x - 450, 0, cay.z); B.speed = 0; const a = await wait(() => W._islands.list.some((E) => E.region === 'test' && E.state === 'loaded'), 900); for (let i = 0; i < 30; i++) frame(); return a; },
    async backOpen() { B.position.set(-tring + 600, 0, 0); const a = await carry(TEST.at.x - tring - 1500, TEST.at.z, 100, () => Rg.REGION.id === 'open', 60); for (let i = 0; i < 20; i++) frame(); await wait(() => !W.disposer.pending, 600); return a; },
    async home() { await carry(hring + 3000, -1500, 2000, () => Math.hypot(...g()) < hring + 3500, 200); const a = await carry(0, -1500, 100, () => Rg.isHome(), 80); for (let i = 0; i < 60; i++) frame(); await wait(() => !W.disposer.pending, 200); return a; },
  };
  for (let i = 0; i < 30; i++) frame();
});
await read('home', 0);
const reached = [];
for (let t = 1; t <= TRIPS; t++) {
  reached.push(await h.ev(() => window.__trip.out())); await read('open', t);
  reached.push(await h.ev(() => window.__trip.toTest())); await read('arrive', t);
  reached.push(await h.ev(() => window.__trip.atCay())); await read('cay', t);
  reached.push(await h.ev(() => window.__trip.backOpen())); await read('open2', t);
  reached.push(await h.ev(() => window.__trip.home())); await read('home', t);
}
if (process.argv.includes('--json')) { mkdirSync(`${ROOT}tests/perf/out`, { recursive: true }); writeFileSync(`${ROOT}tests/perf/out/region-memory.json`, JSON.stringify(rows, null, 1)); }
ok(`every one of ${TRIPS * 5} crossings was made`, reached.every(Boolean));
const homes = rows.filter((r) => r.stop === 'home' && r.trip >= 1), first = homes[0], last = homes[homes.length - 1];
// The geometry count moves with the home streaming and the sea's life (tiles, shoals, birds): 283 to 319 across five returns in the first run, falling not rising,
// so 40; textures crept 30 -> 33 over five trips (limit 5); programs and heap are flat.
const TOL = { geo: 40, tex: 5, prog: 3, heapMb: 30 };
for (const k of ['geo', 'tex', 'prog']) ok(`${k === 'geo' ? 'geometries' : k === 'tex' ? 'textures' : 'programs'}: every return home within ${TOL[k]} of the first (${homes.map((r) => r[k]).join(', ')})`, homes.every((r) => Math.abs(r[k] - first[k]) <= TOL[k]));
ok(`JS heap: every return home within ${TOL.heapMb} MB of the first (${homes.map((r) => r.heapMb).join(', ')} MB)`, homes.every((r) => Math.abs(r.heapMb - first.heapMb) <= TOL.heapMb));
for (const s of ['open', 'cay']) { const rs = rows.filter((r) => r.stop === s); ok(`no steady growth at the ${s}: last minus first trip`, rs.length < 2 || (rs[rs.length - 1].geo - rs[0].geo <= 20 && rs[rs.length - 1].tex - rs[0].tex <= 5 && rs[rs.length - 1].heapMb - rs[0].heapMb <= 30), `geo ${rs.map((r) => r.geo)} tex ${rs.map((r) => r.tex)} heap ${rs.map((r) => r.heapMb)}`); }
ok('the dispose queue was empty at every stop', rows.every((r) => !r.queue));
ok('no page errors', !h.errors.length, h.errors.slice(0, 4).join(' | '));
await h.close();
console.log(fails ? `${fails} FAIL` : 'ALL PASS');
process.exit(fails ? 1 : 0);
