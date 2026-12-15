// One short crossing at speed in the real page (Phase 11, task 2.1): home -> the open sea -> the proving ground -> the open sea ->
// home, with the region loader and the moving origin (AUTO_SHIFT) as the game runs them. One headless browser, a few minutes:
//   node --import ./tests/zone/on-index.mjs tests/region/crossing.mjs
// The boat is carried at speed (100 m a frame near the rings, 2 km a frame across the open sea) at the helm, one 1/30 s step
// a frame, drawing off. Each step is timed (the sim and the loader, not the GPU), and the report lists the worst frames of each
// leg and the frames around every crossing. Checks: the crossings happen where the rings are; the destination's warm list is
// done before arrival (the warmer's queue empty) and drawing at the proving ground (Tern Cay loaded) links no new program;
// the home sea's own meshes are hidden away (regions/home-hide.js); the dispose queue empties and every geometry in the scene
// at the cay that left it was disposed (the renderer's dispose listener gone) and no texture is left; back home the counts
// come back; no page errors. Phase 11 (2.5): at the proving ground the map and zones.js hold its own islands, zones and
// wrecks only, and on the open sea and at the cay no home-bound module draws a top-level scene object (the home-hide audit). Prints `ALL PASS`.
import { open } from '../zone/harness.mjs';

let fails = 0;
const ok = (name, cond, info = '') => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${info ? '  ' + info : ''}`); if (!cond) fails++; };

const h = await open('index.html', 'play=1&hour=12', { width: 640, height: 360 });
await h.ev(() => { window.__tw.freeze = true; window.__tw.noRender = true; });
const r = await h.ev(async () => {
  const tw = window.__tw, B = tw.boat, P = tw.player, L = tw.regionLoader, W = tw.world, out = { frames: [], marks: [], mem: {} };
  const O = await import('/origin.js'), Rg = await import('/region.js'), HH = await import('/regions/home-hide.js');
  const { ringOf } = await import('/regions/loader.js'), TEST = (await import('/regions/test/region.js')).default;
  const G = await import('/regiongate.js'), { fileOfStack } = await import('/regions/home-hide.js');
  // the home-hide audit (2.5): every drawn top-level scene object a home-bound module added (scene.add, as home-hide.js marks it)
  const audit = (k) => { const files = new Set(G.homeBoundList().map((m) => m.file)), seen = [];
    for (const o of tw.scene.children) { if (!o.visible) continue; let e = o.userData.twAddedBy; if (!e) continue;
      const f = typeof e === 'string' ? e : fileOfStack(e.stack); if (files.has(f)) seen.push(`${f}:${o.name || o.type}`); }
    (out.audit ||= {})[k] = seen; };
  tw.weather.force('calm', { instant: true });
  const draw = () => { tw.fx.prepass(); tw.post.render(tw.scene, tw.camera); };
  const mem = (k) => { draw(); const m = tw.renderer.info.memory; out.mem[k] = { geo: m.geometries, tex: m.textures, programs: tw.renderer.info.programs.length, region: Rg.REGION.id, queue: W.disposer.pending }; };
  let n = 0, leg = '';
  const frame = () => {
    const was = Rg.REGION.id, t0 = performance.now(); tw.advance(1 / 30); const ms = performance.now() - t0;
    n++; out.frames.push([n, leg, +ms.toFixed(1), L.state]);
    if (Rg.REGION.id !== was) out.marks.push({ n, from: was, to: Rg.REGION.id, origin: [O.ORIGIN.x, O.ORIGIN.z], ms: +ms.toFixed(1) });
  };
  const g = () => [B.position.x + O.ORIGIN.x, B.position.z + O.ORIGIN.z];
  const tick = () => new Promise((res) => setTimeout(res, 0));   // between frames: let the loader's import() settle, as the page's own frames do
  const carry = async (gx, gz, stepM, until, max) => { for (let i = 0; i < max && !until(); i++) { const [x, z] = g(), d = Math.hypot(gx - x, gz - z), k = Math.min(1, stepM / d); B.position.x += (gx - x) * k; B.position.z += (gz - z) * k; B.speed = 4; frame(); await tick(); } return until(); };
  const wait = async (until, max) => { for (let i = 0; i < max && !until(); i++) { frame(); await tick(); } return until(); };
  P.setMode('helm'); B.heading = 1.57; B.speed = 4; tw.cam.reset(1.57); tw.cam.settle();
  leg = 'home'; for (let i = 0; i < 30; i++) frame();
  mem('home');
  const homeRing = ringOf((await import('/regions/home/region.js')).default), testRing = ringOf(TEST);
  // leg 1: out of home at 100 m a frame, across the ring
  B.position.set(homeRing - 900, 0, -1500);
  leg = 'leave home'; out.left = await carry(homeRing + 1500, -1500, 100, () => Rg.REGION.id === 'open', 60);
  out.hidden = HH.hiddenAway().map((x) => x.file);
  out.autoShift = O.AUTO_SHIFT.on;
  for (let i = 0; i < 20; i++) frame();
  leg = 'open'; await wait(() => !W.disposer.pending, 400);
  mem('open1'); audit('open1');
  // leg 2: across the open sea at 2 km a frame to 15 km short of the proving ground, then 300 m a frame to its ring
  leg = 'open sea'; await carry(TEST.at.x - 15000, TEST.at.z, 2000, () => Math.hypot(g()[0] - TEST.at.x, g()[1] - TEST.at.z) < 15500, 200);
  out.warmBefore = { ...(L.regions.get('test').warmItems != null ? { items: L.regions.get('test').warmItems } : {}), pending: null };
  leg = 'approach'; await carry(TEST.at.x, TEST.at.z, 300, () => Rg.REGION.id === 'test', 80);
  out.arrived = Rg.REGION.id === 'test'; out.originAt = [O.ORIGIN.x, O.ORIGIN.z];
  out.warmAfter = { late: L.stats.warmLate || 0, warmed: L.regions.get('test').warmItems };
  mem('arrive'); const progsAtArrive = new Set(tw.renderer.info.programs);
  // at Tern Cay (local metres now): let it load, then draw
  const cay = TEST.atlas.islands[0];
  B.position.set(cay.x - 450, 0, cay.z); B.speed = 0;
  leg = 'test'; out.cayLoaded = await wait(() => W._islands.list.some((E) => E.region === 'test' && E.state === 'loaded'), 900);
  for (let i = 0; i < 30; i++) frame();
  mem('test'); audit('test');
  { // the generic modules at the proving ground: its own islands, zones and wrecks, none of home's (2.5)
    for (let i = 0; i < 3; i++) tw.map.update(1);   // the map's sight scan (index.html calls map.update in the drawn frame, not in advance)
    const ids = new Set([...TEST.atlas.islands, ...TEST.atlas.zones, ...TEST.atlas.wrecks].map((q) => q.id)), M = tw.map;
    const list = (a) => a.map((q) => q.id || q.name);
    out.generic = { found: list(M.foundIslands), features: list(M.features.islands), seen: list(M.seenZones),
      wrecks: list(tw.zones.wrecks), zoneHere: Rg.zoneAt(cay.x, cay.z) && Rg.zoneAt(cay.x, cay.z).id };
    out.genericOk = ['found', 'features', 'seen', 'wrecks'].every((k) => out.generic[k].every((id) => ids.has(id)))
      && out.generic.features.length === TEST.atlas.islands.length && out.generic.found.length > 0; }
  { // the geometries the proving ground draws now (its islands and its tiles; the shore kit's shared library ones are kept on purpose)
    const S = await import('/shore.js'), own = new Set(), lib = new Set();
    const libOf = (o) => { const k = (o.name || '').split('isle-')[1]; try { const e = k && S.libGeo(k); return !!e && (e.geo === o.geometry || e.lodGeo === o.geometry); } catch { return false; } };
    for (const E of W._islands.list) if (E.region === 'test') for (const o of [E.res && E.res.group, E.res && E.res.far, E.far && (E.far.group || E.far)]) if (o && o.visible) o.traverseVisible((q) => { if (q.geometry) (libOf(q) ? lib : own).add(q.geometry); });
    W._tiles.group.traverseVisible((q) => { if (q.geometry) own.add(q.geometry); });
    out.regionGeo = own.size; out.regionLib = lib.size;
    // every geometry in the scene now; one the renderer uploaded still carries its 'dispose' listener until it is disposed
    out._seen = []; tw.scene.traverse((q) => { if (q.geometry && !libOf(q)) out._seen.push([q.geometry, q.name || q.parent && q.parent.name || q.type]); }); }
  const p0 = tw.renderer.info.programs.length; for (let i = 0; i < 3; i++) { frame(); draw(); } out.newProgramsAtTest = tw.renderer.info.programs.length - out.mem.arrive.programs;
  out.newProgramsAfterDraw = tw.renderer.info.programs.length - p0;
  out.newProgramNames = tw.renderer.info.programs.filter((q) => !progsAtArrive.has(q)).map((q) => q.name);
  // leg 3: out of the proving ground westward at 100 m a frame, then the queue empties
  B.position.set(-testRing + 600, 0, 0);
  leg = 'leave test'; out.leftTest = await carry(TEST.at.x - testRing - 1500, TEST.at.z, 100, () => Rg.REGION.id === 'open', 60);
  for (let i = 0; i < 20; i++) frame();
  leg = 'open'; await wait(() => !W.disposer.pending, 600);
  mem('open2'); audit('open2');
  { const now = new Set(); tw.scene.traverse((q) => { if (q.geometry) now.add(q.geometry); });
    const left = new Map(); for (const [geo, name] of out._seen) if (!now.has(geo) && geo._listeners && geo._listeners.dispose && geo._listeners.dispose.length) left.set(geo, name);
    out.leftBehind = [...left.values()]; delete out._seen; }
  // leg 4: home at 2 km a frame, then 100 m a frame across the ring
  leg = 'open sea home'; await carry(homeRing + 3000, -1500, 2000, () => Math.hypot(...g()) < homeRing + 3500, 200);
  leg = 'arrive home'; out.home = await carry(0, -1500, 100, () => Rg.isHome(), 80);
  out.originHome = [O.ORIGIN.x, O.ORIGIN.z]; out.autoShiftHome = O.AUTO_SHIFT.on; out.hiddenHome = HH.hiddenAway().length;
  leg = 'home'; for (let i = 0; i < 60; i++) frame();
  await wait(() => !W.disposer.pending, 200);
  mem('home2');
  out.stats = { loader: L.stats.events, queue: W.disposer.stats, warmer: null };
  return out;
});

const F = r.frames, legs = [...new Set(F.map((f) => f[1]))];
console.log('frame ms (sim and loader, one 1/30 s step; SwiftShader page, drawing off):');
for (const l of legs) { const fs = F.filter((f) => f[1] === l), w = fs.slice().sort((a, b) => b[2] - a[2]).slice(0, 4), med = fs.map((f) => f[2]).sort((a, b) => a - b)[fs.length >> 1];
  console.log(`  ${l.padEnd(14)} ${String(fs.length).padStart(4)} frames, median ${med} ms, worst ${w.map((f) => `#${f[0]} ${f[2]} ms`).join(', ')}`); }
for (const m of r.marks) { const near = F.filter((f) => f[0] >= m.n - 2 && f[0] <= m.n + 5).map((f) => `#${f[0]} ${f[2]}`).join(' ');
  console.log(`  crossing ${m.from} -> ${m.to} at frame #${m.n} (${m.ms} ms; origin ${m.origin}): ${near}`); }
console.log('memory (renderer.info, after a drawn frame):', JSON.stringify(r.mem));
console.log('hidden away (home-bound modules\' own scene objects):', [...new Set(r.hidden)].join(' '));
ok('left home across its ring; AUTO_SHIFT on', r.left && r.autoShift);
ok('the home modules\' own scene meshes are hidden away (at least 15 modules)', new Set(r.hidden).size >= 15, `${new Set(r.hidden).size}`);
ok('arrived at the proving ground; the origin stands on its at', r.arrived && r.originAt[0] === 98304 && r.originAt[1] === -40960, JSON.stringify(r.originAt));
ok('the warm list was done before arrival', r.warmAfter.late === 0 && r.warmAfter.warmed > 0, JSON.stringify(r.warmAfter));
ok('Tern Cay loaded through the usual streaming', r.cayLoaded);
ok('drawing at the proving ground linked no new program after arrival', r.newProgramsAtTest === 0 && r.newProgramsAfterDraw === 0, `${r.newProgramsAtTest} / ${r.newProgramsAfterDraw} ${r.newProgramNames.join(' ')}`);
ok('the generic modules show the proving ground\'s own islands, zones and wrecks and none of home\'s (map, zones.js)', r.genericOk, JSON.stringify(r.generic));
for (const k of ['open1', 'test', 'open2']) ok(`home-hide audit (${k}): no home-bound module draws a scene object away from home`, r.audit[k].length === 0, r.audit[k].slice(0, 8).join(' '));
ok('left the proving ground; the dispose queue emptied', r.leftTest && r.mem.open2.queue === 0 && r.stats.queue.failed === 0, JSON.stringify(r.stats.queue));
ok(`what the proving ground uploaded was released (its ${r.regionGeo} drawn geometries; the kit's ${r.regionLib} shared ones stay), and no texture is left`,
  r.leftBehind.length === 0 && r.mem.open2.tex <= r.mem.test.tex,
  `uploaded but neither drawn nor disposed: ${r.leftBehind.length} ${[...new Set(r.leftBehind)].slice(0, 8).join(' ')}; geometries/textures: open before ${r.mem.open1.geo}/${r.mem.open1.tex}, at the cay ${r.mem.test.geo}/${r.mem.test.tex}, open after ${r.mem.open2.geo}/${r.mem.open2.tex}`);
ok('back home: origin 0, AUTO_SHIFT off, nothing hidden', r.home && r.originHome[0] === 0 && r.originHome[1] === 0 && !r.autoShiftHome && r.hiddenHome === 0);
ok('no page errors', !h.errors.length, h.errors.slice(0, 4).join(' | '));
await h.close();
console.log(fails ? `${fails} FAIL` : 'ALL PASS');
process.exit(fails ? 1 : 0);
