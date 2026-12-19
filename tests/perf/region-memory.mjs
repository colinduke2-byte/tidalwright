// Memory after five round trips (Phase 11, task 4.3): home -> open sea -> the proving ground -> open sea -> home, five times, as
// tests/region/crossing.mjs crosses (the boat carried over the rings at the helm, one 1/30 s step a frame, drawing off, one drawn frame
// before each reading). After each stop it logs renderer.info.memory (geometries, textures), the program count and the JS heap (after a
// forced collection through the devtools protocol). Pass when the counts after each return home are within a small tolerance of the
// first return home and do not grow trip on trip. Prints a table and `ALL PASS`.
// Phase 12 (task 3.4): each trip then goes on to the far coral chain: home -> open sea (out over the home ring on the chain's side) -> the
// chain's arrival -> off Brightwater's jetty (Ringwater and the village built, the village boats out) -> open sea -> home. The returns
// home from the chain are checked with the others; the chain's stops must not grow trip on trip either. --no-coral: the Phase 11 path only.
// Phase 13 (task 1.7, a skeleton): once regions/north/region.js exists each trip also goes home -> open sea -> the north's arrival (the ring) -> open
// sea -> home, before the coral leg (home, north, home, coral, home). Its stops are 'openN', 'north', 'openN2' and 'homeN'; the returns home from the
// north join the others and the north stop must not grow trip on trip. Later tasks add stops inside the region (the town, the fjord; task 3.6).
// Task 3.6 (first pass): a stop 'fjord' after 'north', in Ravenhithe's anchorage with Longfjord streamed in and a town boat's full model
// built; it must not grow trip on trip either. The town, the bergs and the humpbacks join in the second pass, once they are on main.
// Task 3.6 (second pass): the 'fjord' stop also waits for Ravenhithe's people to be built (the town is within their build reach of the
// anchorage), and a stop 'ice' follows it: in the pack's open lead 5.6 km up the fjord, the pack's near tiles built (the floes, the
// bergs up the fjord and the cairns on its shores in view). Neither may grow trip on trip.
// --heap-sample: V8's sampling heap profiler runs from the second trip's first reading to the last trip's, and the run ends with the
// call sites holding the most live sampled memory (a trace for a slow heap rise; it changes no check).
// --no-north: leave the north out even when it exists. Without the package nothing changes.
// The clock (memcreep): every trip starts at the same time of day (the clock is put back to the run's start, noon), so the stops are
// compared at the same game time. With the clock running, twenty trips (about 800 game seconds) go from noon into the night, and every
// stop gained 23 to 30 geometries and 2 to 3 textures from about trip 10 (19:00) on: things that are only drawn after dark, all of them
// built once and kept or streamed in and out by the clock (traced to their creation stacks: the sea life's night risers and roster,
// sealife.js Population.build; the traders' far models first coming into view, traders.js; the evening folk acts' lantern, mug and
// ladder kinds, folk-acts.js kindMesh; the night sky's spheres and planes), not a leak: with the clock put back each trip the same
// twenty trips hold every stop within 6 geometries. The clock's own cost is the day leg instead: after the trips the boat is held in
// home's harbour, where the run started, while the clock is stepped through the hours of two days (15:00 to noon, nine steps of 45 s a day); the noon after each day must come
// back within the geometry and texture tolerance of the noon before the first, and the second day must not end above the first.
// --clock: let the clock run through the trips as before (the old measure). --no-day: leave the day leg out.
// Phase 14 (perf): the day leg failed now and then by a hair (noons 384, 405, 426; the limit 40 over the first). Not growth: the
// noons were not read alike. The first was read after 90 s held at noon, each later one 45 s after the 08:00 step, and the sea life
// keeps a species' mesh for 60 s after it is last wanted (sealife.js keepS), so the later noons still held the morning's species (the
// diff by creation site, first noon to the next: +13 of +23 were sea life meshes; the rest made at load and first drawn that night,
// once). Every noon is now read after the same 90 s at noon. Each reading also prints how many sea life species are built.
// --days N: the day leg's number of days (default 2); each day must end no higher than the one before it.
// Phase 14 (perf): at each return home a census of the three.js objects alive in the page (Object3D, BufferGeometry, Material,
// Texture, counted through the devtools protocol, Runtime.queryObjects, after a collection), whether drawn or not. A region that left
// something behind when it unloaded (a mesh kept by a listener, a group never taken off the scene) shows here whatever the renderer
// draws; renderer.info only counts what has been drawn at least once, so its stops also step up when something made at load is first
// drawn (a trader's far model coming into view) and move with the sea life's roster. From the second trip on, no return home may hold
// more than a few more objects than the first (five trips: 2611 to 2623 objects, 1221 to 1241 geometries, 806 to 818 materials,
// 57 textures; a region's leftovers would be hundreds a trip).
//   node --import ./tests/zone/on-index.mjs tests/perf/region-memory.mjs [trips=5] [--no-coral] [--no-north] [--clock] [--no-day] [--days N] [--heap-sample] [--json]
import { open } from '../zone/harness.mjs';
import { mkdirSync, writeFileSync, existsSync } from 'fs';
import { ROOT } from '../zone/harness.mjs';
const ARGS = process.argv.slice(2), DAYS_AT = ARGS.indexOf('--days'), DAYS = DAYS_AT >= 0 ? Math.max(2, Number(ARGS[DAYS_AT + 1]) || 2) : 2;
const TRIPS = Number((ARGS.find((a, i) => !a.startsWith('--') && !(DAYS_AT >= 0 && i === DAYS_AT + 1)) || '5').replace(/\D/g, '')) || 5;
const CLOCK = process.argv.includes('--clock'), DAY = !process.argv.includes('--no-day'), SAMPLE = process.argv.includes('--heap-sample');
const CORAL = !process.argv.includes('--no-coral'), NORTH = !process.argv.includes('--no-north') && existsSync(`${ROOT}regions/north/region.js`);
let fails = 0;
const ok = (name, cond, info = '') => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${info ? '  ' + info : ''}`); if (!cond) fails++; };
const h = await open('index.html', 'play=1&hour=12', { width: 640, height: 360 });
const cdp = await h.page.context().newCDPSession(h.page);
await h.ev(() => { window.__tw.freeze = true; window.__tw.noRender = true; });
const heap = async () => { for (let i = 0; i < 3; i++) await cdp.send('HeapProfiler.collectGarbage'); const { metrics } = await cdp.send('Performance.getMetrics'); return Math.round(metrics.find((m) => m.name === 'JSHeapUsedSize').value / 1048576 * 10) / 10; };
await cdp.send('Performance.enable');
await h.ev(async () => { window.__T3 = await import('/vendor/three.module.js'); });
const census = async () => {   // the three.js objects alive (own instances, not the prototypes), after the collection heap() made
  const out = {};
  for (const [k, cls] of [['obj', 'Object3D'], ['geoJs', 'BufferGeometry'], ['mat', 'Material'], ['texJs', 'Texture']]) {
    const { result } = await cdp.send('Runtime.evaluate', { expression: `window.__T3.${cls}.prototype`, objectGroup: 'census' });
    const { objects } = await cdp.send('Runtime.queryObjects', { prototypeObjectId: result.objectId, objectGroup: 'census' });
    const r = await cdp.send('Runtime.callFunctionOn', { objectId: objects.objectId, returnByValue: true, objectGroup: 'census',
      functionDeclaration: 'function () { let n = 0; for (const o of this) if (Object.prototype.hasOwnProperty.call(o, "uuid")) n++; return n; }' });
    out[k] = r.result.value;
    await cdp.send('Runtime.releaseObjectGroup', { objectGroup: 'census' });
  }
  return out;
};
const rows = [];
// (Phase 14) The reading's frame draws the sea floor as seen from the surface: world.js draws sea-floor tiles at half resolution while
// the focus is above y -0.6 and at full resolution below it, and a boat heaving in the harbour's swell dips to -0.75. With drawing off
// between readings, a reading that fell in a trough drew every sea-floor tile in view at full resolution once, and the renderer then
// counted both of its geometries (the same buffers) for as long as the tile lived: +26 geometries at home's noon in one run, a step
// at home and the cay and noise at every stop. The world is updated once more for the boat's place at the surface (same time, no step).
const read = async (k, trip) => { const m = await h.ev((k) => { const tw = window.__tw, B = tw.boat.position; if (tw.player.mode === 'helm') tw.world.update(tw.clock.t, { x: B.x, y: Math.max(0, B.y), z: B.z }); tw.fx.prepass(); tw.post.render(tw.scene, tw.camera); const i = tw.renderer.info; return { geo: i.memory.geometries, tex: i.memory.textures, prog: i.programs.length, queue: tw.world.disposer.pending, sea: tw.life && tw.life.stats ? tw.life.stats.built : '-' }; }, k);
  m.heapMb = await heap(); m.stop = k; m.trip = trip; if (/^(home|noon)/.test(k)) Object.assign(m, await census()); rows.push(m); console.log(`trip ${trip} ${k.padEnd(8)} geometries ${String(m.geo).padStart(5)}  textures ${String(m.tex).padStart(4)}  programs ${String(m.prog).padStart(3)}  heap ${String(m.heapMb).padStart(7)} MB  dispose queue ${m.queue}  sea life ${m.sea}${m.obj != null ? `  alive: objects ${m.obj}, geometries ${m.geoJs}, materials ${m.mat}, textures ${m.texJs}` : ''}`); };
await h.ev((n) => { window.__north = n; }, NORTH);
await h.ev(async () => {
  const tw = window.__tw, B = tw.boat, P = tw.player, W = tw.world;
  const O = await import('/origin.js'), Rg = await import('/region.js'), { ringOf } = await import('/regions/loader.js');
  const TEST = (await import('/regions/test/region.js')).default, HOME = (await import('/regions/home/region.js')).default, hring = ringOf(HOME), tring = ringOf(TEST);
  const tick = () => new Promise((res) => setTimeout(res, 0)), g = () => [B.position.x + O.ORIGIN.x, B.position.z + O.ORIGIN.z], frame = () => tw.advance(1 / 30);
  const carry = async (gx, gz, stepM, until, max) => { for (let i = 0; i < max && !until(); i++) { const [x, z] = g(), d = Math.hypot(gx - x, gz - z), k = Math.min(1, stepM / d); B.position.x += (gx - x) * k; B.position.z += (gz - z) * k; B.speed = 4; frame(); await tick(); } return until(); };
  const wait = async (until, max) => { for (let i = 0; i < max && !until(); i++) { frame(); await tick(); } return until(); };
  tw.weather.force('calm', { instant: true }); P.setMode('helm'); B.heading = 1.57; B.speed = 4; tw.cam.reset(1.57); tw.cam.settle();
  const cay = TEST.atlas.islands[0];
  // the far coral chain (Phase 12 task 3.4): u is the way from home toward it; the jetty's end from the region's own village system
  const CO = (await import('/regions/coral/region.js')).default, cring = ringOf(CO), cl = Math.hypot(CO.at.x, CO.at.z), ux = CO.at.x / cl, uz = CO.at.z / cl, stage = cring + 3500;
  const L = tw.regionLoader, nearC = (r) => Math.hypot(g()[0] - CO.at.x, g()[1] - CO.at.z) < r;
  // the cold north (Phase 13 task 1.7): the same crossing as the chain's, to the north's ring
  let NO = null, nring = 0, nx = 0, nz = 0, nstage = 0, NF = null;
  if (window.__north) { NO = (await import('/regions/north/region.js')).default; nring = ringOf(NO); const nl = Math.hypot(NO.at.x, NO.at.z); nx = NO.at.x / nl; nz = NO.at.z / nl; nstage = nring + 3500; NF = (await import('/regions/north/layout.js')).FJORD; }
  const nearN = (r) => NO && Math.hypot(g()[0] - NO.at.x, g()[1] - NO.at.z) < r;
  window.__trip = {
    async out() { B.position.set(hring - 900, 0, -1500); const a = await carry(hring + 1500, -1500, 100, () => Rg.REGION.id === 'open', 60); for (let i = 0; i < 20; i++) frame(); await wait(() => !W.disposer.pending, 600); return a; },
    async toTest() { await carry(TEST.at.x - 15000, TEST.at.z, 2000, () => Math.hypot(g()[0] - TEST.at.x, g()[1] - TEST.at.z) < 15500, 200); for (let i = 0; i < 40; i++) { frame(); await tick(); }
      await carry(TEST.at.x, TEST.at.z, 300, () => Rg.REGION.id === 'test', 80); return Rg.REGION.id === 'test'; },
    async atCay() { B.position.set(cay.x - 450, 0, cay.z); B.speed = 0; const a = await wait(() => W._islands.list.some((E) => E.region === 'test' && E.state === 'loaded'), 900); for (let i = 0; i < 30; i++) frame(); return a; },
    async backOpen() { B.position.set(-tring + 600, 0, 0); const a = await carry(TEST.at.x - tring - 1500, TEST.at.z, 100, () => Rg.REGION.id === 'open', 60); for (let i = 0; i < 20; i++) frame(); await wait(() => !W.disposer.pending, 600); return a; },
    async home() { await carry(hring + 3000, -1500, 2000, () => Math.hypot(...g()) < hring + 3500, 200); const a = await carry(0, -1500, 100, () => Rg.isHome(), 80); for (let i = 0; i < 60; i++) frame(); await wait(() => !W.disposer.pending, 200); return a; },
    async outC() { B.heading = Math.atan2(ux, uz); B.position.set(ux * (hring - 900), 0, uz * (hring - 900)); const a = await carry(ux * (hring + 1500), uz * (hring + 1500), 100, () => Rg.REGION.id === 'open', 60); for (let i = 0; i < 20; i++) frame(); await wait(() => !W.disposer.pending, 600); return a; },
    async toCoral() { await carry(CO.at.x - ux * stage, CO.at.z - uz * stage, 2000, () => nearC(stage + 500), 200);
      for (let i = 0; i < 40 || (i < 1500 && !(L.regions.get('coral').status === 'ready' && L.state === 'sea')); i++) { frame(); await tick(); }
      await carry(CO.at.x, CO.at.z, 300, () => Rg.REGION.id === 'coral', 80); return Rg.REGION.id === 'coral'; },
    async atVillage() { const J = L.regions.get('coral').sys.parts.village; const jx = (J && J.plan ? J.plan.jetty.end.x : -560) + 12, jz = J && J.plan ? J.plan.jetty.end.z : -940;
      B.position.set(jx, 0, jz); B.speed = 0;
      const a = await wait(() => W._islands.list.some((E) => E.region === 'coral' && E.I.id === 'coral-ringwater' && E.state === 'loaded'), 1500); for (let i = 0; i < 60; i++) frame(); return a; },
    async backOpenC() { B.position.set(-ux * (cring - 600), 0, -uz * (cring - 600)); const a = await carry(CO.at.x - ux * (cring + 1500), CO.at.z - uz * (cring + 1500), 100, () => Rg.REGION.id === 'open', 60); for (let i = 0; i < 20; i++) frame(); await wait(() => !W.disposer.pending, 600); return a; },
    async homeC() { await carry(ux * (hring + 3000), uz * (hring + 3000), 2000, () => Math.hypot(...g()) < hring + 3500, 200); const a = await carry(0, -1500, 100, () => Rg.isHome(), 80); for (let i = 0; i < 60; i++) frame(); await wait(() => !W.disposer.pending, 200); return a; },
    async outN() { B.heading = Math.atan2(nx, nz); B.position.set(nx * (hring - 900), 0, nz * (hring - 900)); const a = await carry(nx * (hring + 1500), nz * (hring + 1500), 100, () => Rg.REGION.id === 'open', 60); for (let i = 0; i < 20; i++) frame(); await wait(() => !W.disposer.pending, 600); return a; },
    async toNorth() { await carry(NO.at.x - nx * nstage, NO.at.z - nz * nstage, 2000, () => nearN(nstage + 500), 200);
      for (let i = 0; i < 40 || (i < 1500 && !(L.regions.get('north').status === 'ready' && L.state === 'sea')); i++) { frame(); await tick(); }
      await carry(NO.at.x, NO.at.z, 300, () => Rg.REGION.id === 'north', 80); for (let i = 0; i < 60; i++) { frame(); await tick(); } return Rg.REGION.id === 'north'; },
    // Phase 13 task 3.6: inside the north, in Ravenhithe's anchorage: Longfjord streamed in and a town boat built up close (the kit's full model)
    async atFjord() { B.position.set(NF.harbour.x, 0, NF.harbour.z); B.speed = 0; const nb = () => L.regions.get('north').sys.parts.boats;
      const a = await wait(() => W._islands.list.some((E) => E.region === 'north' && E.I.id === 'north-longfjord' && E.state === 'loaded') && nb() && nb().boats.some((b) => b.nearBuilt), 1500);
      const t = () => L.regions.get('north').sys.parts.town, b = await wait(() => t() && t().people.every((q) => q.built), 900);   // (3.6 second pass)
      for (let i = 0; i < 60; i++) frame(); return a && b; },
    // Task 3.6 (second pass): in the pack's open lead 5.6 km up the fjord, the pack's near tiles built
    async atIce() { const I = L.regions.get('north').sys.ice, K = I.pack.plan, c = K.F.at(5600, K.leadU(5600)); B.position.set(c.x, 0, c.z); B.speed = 0;
      tw.cam.reset(B.heading); tw.cam.settle(); frame();   // (the camera with her: the pack measures its tiles from the camera)
      const near = (p) => p.tiles.filter((q) => q.d < 420), a = await wait(() => { B.position.set(c.x, 0, c.z); const p = I.pack; return !!p.floes && near(p).length > 0 && near(p).every((q) => q.near); }, 2400);
      for (let i = 0; i < 60; i++) frame();
      const p = I.pack; window.__iceInfo = { bergsBuilt: I.bergs.filter((q) => q.built).length, bergsNear: I.bergs.filter((q) => q.near).length, bergs: I.bergs.length, tilesNear: p.tiles.filter((q) => q.near).length, tiles: p.tiles.length };   // (printed with the reading)
      return a; },
    async backOpenN() { B.position.set(-nx * (nring - 600), 0, -nz * (nring - 600)); const a = await carry(NO.at.x - nx * (nring + 1500), NO.at.z - nz * (nring + 1500), 100, () => Rg.REGION.id === 'open', 60); for (let i = 0; i < 20; i++) frame(); await wait(() => !W.disposer.pending, 600); return a; },
    async homeN() { await carry(nx * (hring + 3000), nz * (hring + 3000), 2000, () => Math.hypot(...g()) < hring + 3500, 200); const a = await carry(0, -1500, 100, () => Rg.isHome(), 80); for (let i = 0; i < 60; i++) frame(); await wait(() => !W.disposer.pending, 600); return a && Rg.isHome(); },
  };
  for (let i = 0; i < 30; i++) frame();
});
await read('home', 0);
const START = await h.ev(async () => { const O = (await import('/origin.js')).ORIGIN, B = window.__tw.boat; return { x: B.position.x + O.x, z: B.position.z + O.z }; });   // where the run starts: home's harbour (the day leg's spot)
const reached = [], T0 = await h.ev(() => window.__tw.state.g.time);   // the run's time of day (noon): every trip starts at it unless --clock
for (let t = 1; t <= TRIPS; t++) {
  if (!CLOCK) await h.ev((t0) => { window.__tw.state.g.time = t0; }, T0);
  reached.push(await h.ev(() => window.__trip.out())); await read('open', t);
  if (SAMPLE && t === 2) await cdp.send('HeapProfiler.startSampling', { samplingInterval: 16384, includeObjectsCollectedByMajorGC: false, includeObjectsCollectedByMinorGC: false });
  reached.push(await h.ev(() => window.__trip.toTest())); await read('arrive', t);
  reached.push(await h.ev(() => window.__trip.atCay())); await read('cay', t);
  reached.push(await h.ev(() => window.__trip.backOpen())); await read('open2', t);
  reached.push(await h.ev(() => window.__trip.home())); await read('home', t);
  if (NORTH) {
    reached.push(await h.ev(() => window.__trip.outN())); await read('openN', t);
    reached.push(await h.ev(() => window.__trip.toNorth())); await read('north', t);
    reached.push(await h.ev(() => window.__trip.atFjord())); await read('fjord', t);
    reached.push(await h.ev(() => window.__trip.atIce())); await read('ice', t);
    console.log(`       the ice: ${JSON.stringify(await h.ev(() => window.__iceInfo))} (near models built: bergs, pack tiles)`);
    reached.push(await h.ev(() => window.__trip.backOpenN())); await read('openN2', t);
    reached.push(await h.ev(() => window.__trip.homeN())); await read('homeN', t);
  }
  if (!CORAL) continue;
  reached.push(await h.ev(() => window.__trip.outC())); await read('openC', t);
  reached.push(await h.ev(() => window.__trip.toCoral())); await read('coral', t);
  reached.push(await h.ev(() => window.__trip.atVillage())); await read('village', t);
  reached.push(await h.ev(() => window.__trip.backOpenC())); await read('openC2', t);
  reached.push(await h.ev(() => window.__trip.homeC())); await read('homeC', t);
}
if (SAMPLE && TRIPS >= 2) {   // the live sampled memory allocated since trip 2's first reading, by the call site that allocated it (self) and by script
  for (let i = 0; i < 3; i++) await cdp.send('HeapProfiler.collectGarbage');
  const { profile } = await cdp.send('HeapProfiler.getSamplingProfile'); await cdp.send('HeapProfiler.stopSampling');
  const site = {}, file = {}, walk = (n, path) => { const f = n.callFrame, here = `${f.functionName || '(anon)'} ${f.url.replace(/^.*tw\.test\//, '')}:${f.lineNumber + 1}`, p = [...path, here].slice(-4);
    if (n.selfSize) { const k = p.join(' < '); site[k] = (site[k] || 0) + n.selfSize; const u = f.url.replace(/^.*tw\.test\//, '') || '(native)'; file[u] = (file[u] || 0) + n.selfSize; }
    for (const c of n.children) walk(c, p); };
  walk(profile.head, []);
  const kb = (v) => (v / 1024).toFixed(0) + ' KB', total = Object.values(site).reduce((a, v) => a + v, 0);
  console.log(`heap sample: ${kb(total)} live, allocated since trip 2 (sampled every 16 KB). By script:`);
  for (const [k, v] of Object.entries(file).sort((a, b) => b[1] - a[1]).slice(0, 12)) console.log(`  ${kb(v).padStart(9)}  ${k}`);
  console.log('by call site (the last four frames):');
  for (const [k, v] of Object.entries(site).sort((a, b) => b[1] - a[1]).slice(0, 20)) console.log(`  ${kb(v).padStart(9)}  ${k}`);
}
// The day leg: the boat held still in home's harbour (where the run started) while the clock goes through two whole days, a reading at each step.
const days = [];
if (DAY) {
  const hold = (hr) => h.ev(async (hr) => {
    const tw = window.__tw, B = tw.boat, x = B.position.x, z = B.position.z;
    tw.state.g.time = hr / 24 * 1200;
    for (let i = 0; i < 1350; i++) { B.position.x = x; B.position.z = z; B.speed = 0; tw.advance(1 / 30); if (i % 30 === 29) await new Promise((r) => setTimeout(r, 0)); }
    tw.state.g.time = hr / 24 * 1200; for (let i = 0; i < 30; i++) { B.position.x = x; B.position.z = z; B.speed = 0; tw.advance(1 / 30); }
  }, hr);
  const noonHr = Math.round(T0 / 1200 * 24);
  await h.ev(async (P) => { const O = (await import('/origin.js')).ORIGIN; window.__tw.boat.position.set(P.x - O.x, 0, P.z - O.z); }, START);   // back to where the run started, the harbour
  const noon = async (d) => { await hold(noonHr); await hold(noonHr); await read('noon', d); days.push(rows[rows.length - 1]); };   // (every noon alike: 90 s held at noon, past the sea life's 60 s keep)
  await noon(0);
  for (let d = 1; d <= DAYS; d++) {
    for (const hr of [15, 18, 20, 22, 0, 3, 5, 8]) { await hold(hr); await read(`day${d}-${String(hr).padStart(2, '0')}`, d); }
    await noon(d);
  }
}
if (process.argv.includes('--json')) { mkdirSync(`${ROOT}tests/perf/out`, { recursive: true }); writeFileSync(`${ROOT}tests/perf/out/region-memory.json`, JSON.stringify(rows, null, 1)); }
ok(`every one of ${reached.length} crossings was made`, reached.every(Boolean), reached.map((r) => (r ? 1 : 0)).join(''));
// With the chain, the first trip's return home from the test region comes before the chain was ever seen (its kit's programs, materials and
// shared geometry are made on the first visit and kept, as home's are), so the baseline is the first return home from the chain, and the
// stops are compared from the second trip on (the first trip's stops after the chain all rose by about 40 geometries once, then held).
const FROM = CORAL ? 2 : 1;
const homes = rows.filter((r) => (r.stop === 'home' || r.stop === 'homeC' || r.stop === 'homeN') && (r.trip >= FROM || (CORAL && r.trip === 1 && r.stop === 'homeC'))), first = homes[0];
// The geometry count moves with the home streaming and the sea's life (tiles, shoals, birds): 283 to 319 across five returns in the first run, falling not rising,
// so 40; textures crept 30 -> 33 over five trips (limit 5); programs and heap are flat.
const TOL = { geo: 40, tex: 5, prog: 3, heapMb: 30 };
for (const k of ['geo', 'tex', 'prog']) ok(`${k === 'geo' ? 'geometries' : k === 'tex' ? 'textures' : 'programs'}: every return home within ${TOL[k]} of the first (${homes.map((r) => r[k]).join(', ')})`, homes.every((r) => Math.abs(r[k] - first[k]) <= TOL[k]));
{ const hs = homes.filter((r) => r.trip >= 2 || !CORAL), TOLC = { obj: 60, geoJs: 40, mat: 40, texJs: 5 }, NAME = { obj: 'objects', geoJs: 'geometries', mat: 'materials', texJs: 'textures' };
  for (const k of Object.keys(TOLC)) ok(`alive in the page (${NAME[k]}): no return home more than ${TOLC[k]} over the first (${hs.map((r) => r[k]).join(', ')})`, hs.every((r) => r[k] - hs[0][k] <= TOLC[k])); }
ok(`JS heap: every return home within ${TOL.heapMb} MB of the first (${homes.map((r) => r.heapMb).join(', ')} MB)`, homes.every((r) => Math.abs(r.heapMb - first.heapMb) <= TOL.heapMb));
for (const s of ['open', 'cay', ...(CORAL ? ['coral', 'village'] : []), ...(NORTH ? ['north', 'fjord', 'ice'] : [])]) { const rs = rows.filter((r) => r.stop === s && r.trip >= FROM); ok(`no steady growth at the ${s}: last minus first trip`, rs.length < 2 || (rs[rs.length - 1].geo - rs[0].geo <= 20 && rs[rs.length - 1].tex - rs[0].tex <= 5 && rs[rs.length - 1].heapMb - rs[0].heapMb <= 30), `geo ${rs.map((r) => r.geo)} tex ${rs.map((r) => r.tex)} heap ${rs.map((r) => r.heapMb)}`); }
if (DAY) {
  const peak = (d) => Math.max(...rows.filter((r) => r.trip === d && r.stop.startsWith('day')).map((r) => r.geo));
  ok(`the day leg: each noon within ${TOL.geo} geometries and ${TOL.tex} textures of the first (${days.map((r) => r.geo).join(', ')}; textures ${days.map((r) => r.tex).join(', ')}; sea life ${days.map((r) => r.sea).join(', ')}; the night's peak ${days.slice(1).map((r, i) => peak(i + 1)).join(', ')})`, days.every((r) => Math.abs(r.geo - days[0].geo) <= TOL.geo && Math.abs(r.tex - days[0].tex) <= TOL.tex));
  for (let d = 2; d <= DAYS; d++) ok(`the day leg: day ${d} ends no higher than day ${d - 1} (geometries ${days[d - 1].geo} then ${days[d].geo}, at most 20 more; textures ${days[d - 1].tex} then ${days[d].tex}, at most 5 more)`, days[d].geo - days[d - 1].geo <= 20 && days[d].tex - days[d - 1].tex <= 5);
}
ok('the dispose queue was empty at every stop', rows.every((r) => !r.queue));
ok('no page errors', !h.errors.length, h.errors.slice(0, 4).join(' | '));
await h.close();
console.log(fails ? `${fails} FAIL` : 'ALL PASS');
process.exit(fails ? 1 : 0);
