// The region loader (Phase 11, task 2.1; regions/loader.js, world.setRegion, the dispose queue, regions/open/). Node only, no browser:
//   node --import ./tests/zone/on-index.mjs tests/region/loader.mjs
// The whole world is built as the game builds it (tests/layout/world-node.mjs), with the real loader, a stand-in renderer for the
// warmer, and index.html's step order: loader.update, then maybeShift while AUTO_SHIFT is on, then world.update.
// 1. Home: the loader only watches (no ledger slice, nothing queued, the home field and tiles as built).
// 2. home -> open: past home's ring the world switches to the open sea, AUTO_SHIFT turns on, the origin moves under the boat,
//    nothing home-bound answers (the gate.mjs probes on the world: anchors, lists, groundAt, walkHeight, island streaming; a
//    stand-in home module's own scene mesh is hidden), the home tiles are retired and the dispose queue empties.
// 3. A shift moves the terrain tiles by exactly the shift; roots that leave the 32 km square are remade on the other side.
// 4. open -> test: within 40 km the package is fetched and warmed (one item a frame), inside its ring the origin stands on its
//    `at` and the world builds its field and islands (Tern Cay loads, its land stands above water); its systems install.
// 5. test -> open: its islands and tiles are freed through the queue: every geometry they drew is disposed, without long steps.
// 6. open -> home: the origin is back at 0, the home field, the Key, the stand-in mesh and the probes answer as before.
// The generic modules (task 2.5) run alongside: zones.js (its zones, wrecks, cells and the water tint it bakes into a stand-in
// ocean), landproxy.js, horizon.js's island air, sealife.js's zone kind and sites, weather.js and waterspouts.js's climate,
// rarity.js, travel.js and sharks.js. On the open sea none of the home sea's shows; at the proving ground its own zones, wreck,
// kelp, islands and air show and none of home's; back home every one of them is as it was (the zones hash is pinned).
import './as-made.mjs';
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);

const t00 = performance.now();
const THREE = await import('three');
const { W } = await import('../layout/world-node.mjs');
const O = await import('../../origin.js');
const Rg = await import('../../region.js');
const G = await import('../../regiongate.js');
const { frameBudget } = await import('../../lod.js');
const { createRegionLoader, ringOf } = await import('../../regions/loader.js');
const { createWarmer } = await import('../../prewarm.js');
const { hiddenAway } = await import('../../regions/home-hide.js');
const { default: HOME } = await import('../../regions/home/region.js');
const { default: TEST } = await import('../../regions/test/region.js');
const { createProbeModule } = await import('./loader-probe.js');
const Z = await import('../../zones.js');
const SL = await import('../../sealife.js');
const { createLandProxies } = await import('../../landproxy.js');
const { HAZE } = await import('../../horizon.js');
const WX = await import('../../weather.js');
const SP = await import('../../waterspouts.js');
const RA = await import('../../rarity.js');
const TR = await import('../../travel.js');
const SH = await import('../../sharks.js');

let fails = 0;
const ok = (name, cond, why = '') => { if (!cond) fails++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + why}`); };

// the scene the world was built into, a stand-in home module and a stand-in renderer (compile counts programs by material)
let scene = W._tiles.group; while (scene.parent) scene = scene.parent;
const probe = G.homeBound('tests/region/loader-probe.js', createProbeModule(THREE, scene));
const progs = new Set(), compiled = [];
const renderer = { info: { programs: [] }, compile(o) { o.traverse((q) => { if (q.material) { compiled.push(q.material); if (!progs.has(q.material.uuid)) { progs.add(q.material.uuid); renderer.info.programs.push(q.material.uuid); } } }); }, initTexture() {} };
const warmer = createWarmer({ renderer, scene, camera: new THREE.PerspectiveCamera() });
const L = createRegionLoader({ world: W, warmer });
// the generic modules (2.5): a stand-in ocean that keeps the tint zones.js bakes into it
const bakes = [];
const ocean = { setZoneTint(fn, centre = null) { bakes.push({ fn, centre, region: Rg.REGION.id }); }, heightAt: () => 0 };
const zones = createZones();
function createZones() { return Z.createZones({ scene, world: W, ocean, camera: new THREE.PerspectiveCamera() }); }
const land = createLandProxies({ world: W });
const zhash = () => {   // the zone tint, weights and kinds over the home square, and the wreck sites (as on main before 2.5)
  let h = 2166136261 >>> 0; const put = (v) => { v = Math.round(v * 1e6); h = Math.imul(h ^ (v & 0xffff), 16777619) >>> 0; h = Math.imul(h ^ ((v >> 16) & 0xffff), 16777619) >>> 0; };
  const t = Z.newTint();
  for (let i = 0; i < 64; i++) for (let j = 0; j < 64; j++) {
    const x = -9000 + i * 285.7 + 0.5, z = -9000 + j * 285.7 + 0.5;
    Z.tintAt(x, z, t);
    for (const k of ['shallow', 'mid', 'deep', 'uwShallow', 'uwDeep']) { put(t[k].r); put(t[k].g); put(t[k].b); }
    put(t.clarity); put(t.caustic); for (const k of Z.KINDS) put(t.w[k]);
    put(['open', 'reef', 'kelp', 'deep', 'wreck', 'flats'].indexOf(SL.zoneKindAt(x, z)));
  }
  for (const w of Z.WRECKS) { put(w.x); put(w.z); put(w.r); }
  for (const w of SL.SITES.wreck) { put(w.x); put(w.z); put(w.r); }
  return h.toString(16);
};
const ZHASH = 'b669a6ac';   // main before task 2.5 (tests/region/loader.mjs zhash)
const hazeNow = () => JSON.stringify([HAZE.isle.vec.map((v) => v.toArray()), HAZE.isleTint.vec.map((v) => v.toArray())]);
const HAZE0 = hazeNow();
SL.SITES.kelp.push({ x: -2000, z: -3000, r: 30, id: 'kelp-probe' });   // (kelpforest.js fills it in the game: a home clearing)
const generic = () => {   // what the generic modules hold now
  const t = Z.newTint(), at = (x, z) => { Z.tintAt(x, z, t); return t; };
  return {
    wrecks: zones.wrecks.map((w) => w.id).join(), sites: SL.SITES.wreck.map((w) => w.id).join(), kelpSites: SL.SITES.kelp.length,
    land: land.list.map((E) => E.I.id).join(), haze: HAZE.isle.vec.filter((v) => v.z > 0).length,
    storm: +WX.storminessAt(700, 5700).toFixed(3), spouts: SP.spoutParents(0), legend: RA.placeAt(RA.PLACES[0].x, RA.PLACES[0].z), travel: TR.placeAt(0, -80),
    whalebone: SH.census(700 + 600, 5700, 0, () => -40, {}).area,
  };
};
const G0 = generic();

const focus = { x: W.spawn.x, y: 0, z: W.spawn.z };
O.onShift((dx, dz) => { focus.x -= dx; focus.z -= dz; }, 'test focus');   // the boat moves with the origin (its own subscriber in the game)
let T = 0, frames = 0;
const slow = [];   // frames whose loader + shift + world steps took over 20 ms (node, this machine)
function step(dt = 1 / 30) {
  frameBudget.begin(6); T += dt; frames++;
  const t0 = performance.now();
  L.update(dt, focus);
  if (O.AUTO_SHIFT.on && !G.atHome()) O.maybeShift(focus.x, focus.z, true);
  W.update(T, focus);
  zones.update(dt, T, focus, 'dive'); land.update(focus, 3);
  const ms = performance.now() - t0; if (ms > 20) slow.push([frames, L.state, +ms.toFixed(1)]);
}
const glob = () => [focus.x + O.ORIGIN.x, focus.z + O.ORIGIN.z];
/** sail (teleport in steps of `stepM`) toward a global point until `until()` or `max` steps */
async function sailTo(gx, gz, stepM, until, max = 400) {
  for (let i = 0; i < max; i++) {
    const [x, z] = glob(), d = Math.hypot(gx - x, gz - z); if (until()) return true;
    const k = Math.min(1, stepM / Math.max(d, 1e-9)); focus.x += (gx - x) * k; focus.z += (gz - z) * k;
    step(); await new Promise((r) => setImmediate(r));   // fetch() is a promise: let it settle between frames
  }
  return until();
}
const drain = (max = 600) => { let n = 0; while (W.disposer.pending && n < max) { step(); n++; } return n; };
const homeProbe = () => ({
  anchors: ['dock', 'dockDeck', 'hut', 'fire', 'palms'].filter((k) => W[k] != null).length,
  lists: W.obstacles.length + W.boxes.length,
  near: W.obstaclesNear(W.spawn.x, W.spawn.z + 40, 60).length + W.boxesNear(W.spawn.x, W.spawn.z + 40, 60).length,
  ground: +W.groundAt(-3, 4).toFixed(3), walk: +W.walkHeight(0.5, -30).toFixed(3),
  homeLoaded: W._islands.list.filter((E) => !E.region && (E.state === 'loaded' || E.state === 'loading')).length,
  probeShown: probe.mesh.visible,
});

// ---- 1. home --------------------------------------------------------------------------------------------------------------
const homeField = W.field, homeTiles = W._tiles, homeRing = ringOf(HOME);
for (let i = 0; i < 20; i++) step();
const H0 = homeProbe();
ok(`home ring is Whalebone's edge plus 7500 m (${homeRing.toFixed(0)} m)`, Math.abs(homeRing - 13703) < 5);
ok('at home: state home, region home, AUTO_SHIFT off, origin 0', L.state === 'home' && Rg.isHome() && !O.AUTO_SHIFT.on && O.ORIGIN.x === 0 && O.ORIGIN.z === 0);
ok('at home: the loader takes no ledger slice and queues nothing', !frameBudget.stats.takers.region && W.disposer.pending === 0 && W.disposer.stats.queued === 0);
ok('at home: the world keeps the home field and the tiles it built', W.field === homeField && W._tiles === homeTiles && W.region === HOME);
ok(`at home the zones hash is main's (${ZHASH}) and the generic modules hold the home sea`, zhash() === ZHASH && G0.wrecks === 'galleon,schooner,steamer,trawler' && G0.sites === G0.wrecks &&
  G0.land.split(',').length === 8 && G0.haze === 8 && G0.legend === 'galleon' && G0.travel === 'home' && G0.whalebone === 'whalebone' && G0.spouts === 2 && bakes.length === 1, `${zhash()} ${JSON.stringify(G0)}`);
ok('at home the probes answer (anchors, lists, Key ground, dock walk, the stand-in mesh)', H0.anchors === 5 && H0.lists > 0 && H0.ground > 0 && H0.walk > 0.5 && H0.probeShown, JSON.stringify(H0));

// ---- 2. home -> open --------------------------------------------------------------------------------------------------------
await sailTo(homeRing + 600, -2000, 1500, () => L.state !== 'home');
const A = homeProbe();
ok(`past the ring (+${600 - 100} m) the world is on the open sea`, Rg.REGION.id === 'open' && W.region.id === 'open' && W.field !== homeField, `${Rg.REGION.id} ${L.state}`);
ok('AUTO_SHIFT is on away from home', O.AUTO_SHIFT.on);
step();
ok(`the origin moved under the boat (${O.ORIGIN.x}, ${O.ORIGIN.z}), the boat within 6144 m of local zero`, O.ORIGIN.x % 4096 === 0 && O.ORIGIN.x > 0 && Math.abs(focus.x) <= 6144 && Math.abs(focus.z) <= 6144);
ok('away: no home anchor, list, obstacle or box answers', A.anchors === 0 && A.lists === 0 && A.near === 0, JSON.stringify(A));
ok('away: groundAt and walkHeight read the open floor (deeper than 1000 m)', A.ground < -1000 && A.walk < -1000, `${A.ground} ${A.walk}`);
ok('away: no home island streams', A.homeLoaded === 0);
ok('away: a home module\'s own scene mesh (no handle for the gate) is hidden', !A.probeShown && hiddenAway().some((h) => h.file === 'tests/region/loader-probe.js'), JSON.stringify(hiddenAway()));
ok('away: the home tiles stopped drawing and were queued', !homeTiles.group.visible && W._tiles !== homeTiles);
const nDrain1 = drain();
{ const g = generic(), b = bakes[bakes.length - 1], t = b.fn(1234, -567), o = Z.newTint(); Z.tintAt(1e7, 1e7, o);
  ok('open sea: no wreck, no wreck or kelp site, no island proxy or island air, no home legend, place or shark ground', g.wrecks === '' && g.sites === '' && g.kelpSites === 0 && g.land === '' && g.haze === 0 && g.legend === null && g.travel === null && g.whalebone === '' && g.spouts === 0, JSON.stringify(g));
  ok('open sea: zones.js baked the tint again round local zero, open water everywhere', b.region === 'open' && b.centre && b.centre.x === 0 && b.centre.z === 0 && Math.abs(t.mid.r - o.mid.r) < 1e-12 && t.w.open === 1, JSON.stringify(b.centre));
  const home = Z.WRECKS[0];
  ok('open sea: the home wreck field reads open water (zone kind, tint weights)', SL.zoneKindAt(home.x, home.z) === 'open' && (() => { const q = Z.newTint(); Z.tintAt(home.x, home.z, q); return q.w.wreck === 0; })()); }
ok(`the dispose queue empties (${nDrain1} frames; longest step ${W.disposer.stats.maxStepMs.toFixed(2)} ms)`, W.disposer.pending === 0 && !homeTiles.group.parent && W.disposer.stats.failed === 0);

// ---- 3. a shift moves the terrain tiles --------------------------------------------------------------------------------------
for (let i = 0; i < 40; i++) step();   // let the open tiles build a little
const t3 = W._tiles, mesh = t3.group.children.find((m) => m.isMesh && m.geometry && m.geometry.attributes.position);
{ const p = new THREE.Vector3(); let before = null;
  if (mesh) { mesh.updateMatrixWorld(true); p.fromBufferAttribute(mesh.geometry.attributes.position, 0).applyMatrix4(mesh.matrixWorld); before = p.clone(); }
  O.shift(4096, -8192);
  if (mesh) { t3.group.updateMatrixWorld(true); p.fromBufferAttribute(mesh.geometry.attributes.position, 0).applyMatrix4(mesh.matrixWorld); }
  ok('a shift moves every terrain tile by exactly the shift (float32 rounding)', !!mesh && Math.abs(p.x - (before.x - 4096)) <= Math.abs(before.x) * 2 ** -22 + 1e-9 && Math.abs(p.z - (before.z + 8192)) <= Math.abs(before.z) * 2 ** -22 + 1e-9, mesh ? `${before.x},${before.z} -> ${p.x},${p.z}` : 'no tile built');
  ok(`... the same set keeps them; roots that left the 32 km square were remade on the other side (${t3.stats.rootsRemade})`, W._tiles === t3 && t3.stats.rootsRemade >= 8 && t3.roots.length === 64 &&
    t3.roots.every((r) => Math.abs(r.x) < 16384 && Math.abs(r.z) < 16384) && new Set(t3.roots.map((r) => r.x + ',' + r.z)).size === 64);
  for (let i = 0; i < 60; i++) step();
  const under = t3.group.children.find((m) => m.isMesh && m.visible && m.name === 'tile' && Math.abs(m.userData.node.x - focus.x) <= m.userData.node.size / 2 && Math.abs(m.userData.node.z - focus.z) <= m.userData.node.size / 2);
  let at = null; if (under) { under.updateMatrixWorld(true); at = new THREE.Vector3().fromBufferAttribute(under.geometry.attributes.position, 0).applyMatrix4(under.matrixWorld); }
  ok('... a tile is drawn under the boat, its buffer where its (moved) node says', !!under && Math.abs(at.x - under.userData.node.x0) < 0.01 && Math.abs(at.z - under.userData.node.z0) < 0.01, under ? `${at.x},${at.z} vs ${under.userData.node.x0},${under.userData.node.z0}` : 'none'); }
drain();

// ---- 4. open -> test --------------------------------------------------------------------------------------------------------
const testRing = ringOf(TEST);
let sawFetch = false, sawWarm = false, warmFrames = 0;
const fetched = await sailTo(TEST.at.x, TEST.at.z, 1000, () => { if (L.state === 'fetching') sawFetch = true; if (L.state === 'warming') { sawWarm = true; warmFrames++; } return Rg.REGION.id === 'test'; }, 600);
const R = L.regions.get('test');
ok('within 40 km the package was fetched, then warmed one item a frame', sawFetch && sawWarm && R.warmItems > 0 && warmer.stats.warmed === R.warmItems && warmFrames >= R.warmItems - 1, `fetch ${sawFetch} warm ${sawWarm} items ${R.warmItems} warmed ${warmer.stats.warmed} frames ${warmFrames}`);
ok('every warm item compiled (plain and instanced) before arrival', compiled.length >= 2 * R.warmItems && !L.stats.warmLate);
const [gx, gz] = glob();
ok(`arrived inside the ring (${testRing.toFixed(0)} m): region test, origin on its at, AUTO_SHIFT off`, fetched && O.ORIGIN.x === TEST.at.x && O.ORIGIN.z === TEST.at.z && !O.AUTO_SHIFT.on && Math.hypot(gx - TEST.at.x, gz - TEST.at.z) < testRing, `${O.ORIGIN.x},${O.ORIGIN.z}`);
ok('the world has the package\'s field and island records (tagged test); its systems installed', W.region === TEST && W.islands.filter((r) => r.region === 'test').length === 2 && R.sys && R.sys.stats.updates === 0);
const cay = TEST.atlas.islands[0];
ok('the field is the package\'s: land at Tern Cay, the drop deeper than 150 m', W.groundAt(cay.x, cay.z) > 1 && W.groundAt(5200, -4200) < -150, `${W.groundAt(cay.x, cay.z)} ${W.groundAt(5200, -4200)}`);
{ const g = generic(), b = bakes[bakes.length - 1], reef = TEST.atlas.zones.find((q) => q.kind === 'reef'), kelpZ = TEST.atlas.zones.find((q) => q.kind === 'kelp'), t = b.fn(reef.x, reef.z);
  const hazeCay = HAZE.isleTint.vec[0], want = new THREE.Color(TEST.look.haze['test-cay'].tint);
  ok('test region: zones.js holds its wreck, sealife its wreck site; no home kelp site', g.wrecks === 'test-schooner' && g.sites === 'test-schooner' && g.kelpSites === 0, JSON.stringify(g));
  ok('test region: the tint is baked from its zones (the reef at Tern Cay), its kinds read there (reef, kelp)', b.region === 'test' && t.w.reef > 0.9 && SL.zoneKindAt(reef.x, reef.z) === 'reef' && SL.zoneKindAt(kelpZ.x, kelpZ.z) === 'kelp' && Rg.zoneAt(kelpZ.x, kelpZ.z).id === 'test-kelp');
  ok('test region: land proxies and island air for its two islands only (the cay\'s tint from its look.haze)', g.land === 'test-cay,test-skerry' && g.haze === 2 && Math.abs(hazeCay.x - want.r) < 1e-6 && Math.abs(hazeCay.y - want.g) < 1e-6, `${g.land} ${g.haze}`);
  ok('test region: its climate (one stormy place) and no home legend, place or shark ground', g.spouts === 1 && g.legend === null && g.travel === null && g.whalebone === '' && Math.abs(WX.storminessAt(0, 0) - 0.2) < 0.05, JSON.stringify(g)); }
// the proving ground's own zones draw: its wreck streams in and the kelp bed grows round the skerry; nothing at home's places
{ const wr = TEST.atlas.wrecks[0], kz = TEST.atlas.zones.find((q) => q.kind === 'kelp');
  focus.x = wr.x; focus.z = wr.z + 60; let built = false;
  for (let i = 0; i < 900 && !built; i++) { step(); built = zones.wrecks.some((w) => w.id === 'test-schooner' && w.state === 'in'); }
  const grp = zones.root.children.find((o) => o.name === 'zones-wreck-test-schooner');
  ok('test region: its schooner streamed in where its package puts it', built && !!grp && grp.children.some((m) => m.isMesh && Math.hypot(m.position.x - wr.x, m.position.z - wr.z) < 30));
  focus.x = kz.x - 150; focus.z = kz.z; for (let i = 0; i < 120; i++) step();
  const kelp = zones.root.children.filter((o) => /^zones-kelp-(near|far)$/.test(o.name)), n = kelp.reduce((a, o) => a + o.count, 0);
  const m = new THREE.Matrix4(); let far = 0;
  for (const o of kelp) for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); if (Math.hypot(m.elements[12] - kz.x, m.elements[14] - kz.z) > kz.r + 80) far++; }
  ok(`test region: kelp grows in its kelp bed (${n} plants), none outside it`, n > 50 && far === 0, `${n} plants, ${far} outside`);
  const wh = Z.WRECKS[0]; focus.x = wh.x; focus.z = wh.z; for (let i = 0; i < 40; i++) step();
  ok('test region: at the home wreck field\'s place no wreck builds and no kelp, reef or trench cell is drawn', !zones.wrecks.some((w) => w.state !== 'out' && w.id !== 'test-schooner') &&
    zones.root.children.filter((o) => /^zones-(kelp|trench|grass)/.test(o.name)).every((o) => !o.count), zones.root.children.filter((o) => o.count).map((o) => o.name + ' ' + o.count).join(', ')); }
// sail to the cay and let it load (the usual streaming builds it in slices)
const geos = new Set(); let loaded = false;
for (let i = 0; i < 1500 && !loaded; i++) { focus.x = cay.x - 400; focus.z = cay.z; step(); loaded = W._islands.list.some((E) => E.region === 'test' && E.state === 'loaded'); }
for (let i = 0; i < 30; i++) step();
const where = new Map();
for (const E of W._islands.list) if (E.region === 'test') for (const o of [E.res && E.res.group, E.res && E.res.far, E.far && (E.far.group || E.far)]) if (o) o.traverse((q) => { if (q.geometry) { geos.add(q.geometry); where.set(q.geometry, `${E.I.id}/${q.name || q.type}`); } });
for (const n of W._tiles.group.children) if (n.geometry) geos.add(n.geometry);
ok(`Tern Cay loaded through the usual streaming (${geos.size} geometries drawn by the region)`, loaded && geos.size > 10);
ok('in the test region the systems update each frame', R.sys.stats.updates > 10);
ok('in the test region the home is still asleep (anchors null, the stand-in hidden)', homeProbe().anchors === 0 && !probe.mesh.visible);

// ---- 5. test -> open: the region freed through the queue --------------------------------------------------------------------
const freed = new Set(); for (const g of geos) g.addEventListener('dispose', () => freed.add(g));
// the shore kit's library geometries (palms, rocks, grass: shore.js LIB, shared with the home islands) are kept on purpose
const S = await import('../../shore.js'), shared = new Set();
for (const g of geos) { const k = ((where.get(g) || '').split('/isle-')[1] || '').replace(/-far$/, ''); try { const e = k && S.libGeo(k); if (e && (e.geo === g || e.lodGeo === g)) shared.add(g); } catch { /* not a library key */ } }
await sailTo(TEST.at.x - testRing - 900, TEST.at.z, 1500, () => Rg.REGION.id === 'open');
const sys = R.sys;
ok('past the test ring: the open sea again, AUTO_SHIFT on, the test records gone', Rg.REGION.id === 'open' && O.AUTO_SHIFT.on && !W.islands.some((r) => r.region === 'test') && !W._islands.list.some((E) => E.region === 'test'));
const maxBefore = W.disposer.stats.maxStepMs, n5 = drain();
ok(`the queue freed the region in ${n5} frames`, W.disposer.pending === 0 && W.disposer.stats.failed === 0);
const kept = [...geos].filter((g) => !freed.has(g) && !shared.has(g));
ok(`every geometry the region drew was disposed (${freed.size} of ${geos.size}; the kit's ${shared.size} shared library ones are kept)`, !kept.length, `${kept.length} kept: ${kept.map((g) => where.get(g) || 'tile').join(', ')}`);
ok(`no long dispose step (longest ${W.disposer.stats.maxStepMs.toFixed(2)} ms, before this leg ${maxBefore.toFixed(2)} ms)`, W.disposer.stats.maxStepMs < 30);
void sys;

// ---- 6. open -> home ----------------------------------------------------------------------------------------------------------
await sailTo(0, -6000, 6000, () => Rg.isHome(), 300);
ok('back inside the home ring: home, origin 0, AUTO_SHIFT off', Rg.isHome() && O.ORIGIN.x === 0 && O.ORIGIN.z === 0 && !O.AUTO_SHIFT.on && L.state === 'home');
ok('the home field is the one built at start; new tiles for it', W.field === homeField && W._tiles !== homeTiles);
drain();
focus.x = W.spawn.x; focus.z = W.spawn.z; for (let i = 0; i < 20; i++) step();
const H1 = homeProbe();
ok('back home every probe answers as before, the stand-in mesh is shown again', JSON.stringify(H1) === JSON.stringify(H0), `${JSON.stringify(H0)} -> ${JSON.stringify(H1)}`);
{ const g = generic();
  ok(`back home: the zones hash is main's again (${zhash()}), the island air as at start, every generic module holds the home sea`, zhash() === ZHASH && hazeNow() === HAZE0 && JSON.stringify(g) === JSON.stringify(G0),
    `${JSON.stringify(G0)} -> ${JSON.stringify(g)}`); }
ok(`crossings: ${L.stats.leaves} leaves, ${L.stats.arrivals} arrivals`, L.stats.leaves === 2 && L.stats.arrivals === 2, JSON.stringify(L.stats.events));
console.log(`frames over 20 ms (node, loader + shift + world.update): ${slow.length} of ${frames}${slow.length ? ': ' + slow.slice(0, 12).map((s) => s.join(' ')).join('; ') : ''}`);
console.log(`(${((performance.now() - t00) / 1000).toFixed(1)} s)`);
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
