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

let fails = 0;
const ok = (name, cond, why = '') => { if (!cond) fails++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + why}`); };

// the scene the world was built into, a stand-in home module and a stand-in renderer (compile counts programs by material)
let scene = W._tiles.group; while (scene.parent) scene = scene.parent;
const probe = G.homeBound('tests/region/loader-probe.js', createProbeModule(THREE, scene));
const progs = new Set(), compiled = [];
const renderer = { info: { programs: [] }, compile(o) { o.traverse((q) => { if (q.material) { compiled.push(q.material); if (!progs.has(q.material.uuid)) { progs.add(q.material.uuid); renderer.info.programs.push(q.material.uuid); } } }); }, initTexture() {} };
const warmer = createWarmer({ renderer, scene, camera: new THREE.PerspectiveCamera() });
const L = createRegionLoader({ world: W, warmer });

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
for (const g of geos) { const k = (where.get(g) || '').split('/isle-')[1]; try { const e = k && S.libGeo(k); if (e && (e.geo === g || e.lodGeo === g)) shared.add(g); } catch { /* not a library key */ } }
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
ok(`crossings: ${L.stats.leaves} leaves, ${L.stats.arrivals} arrivals`, L.stats.leaves === 2 && L.stats.arrivals === 2, JSON.stringify(L.stats.events));
console.log(`frames over 20 ms (node, loader + shift + world.update): ${slow.length} of ${frames}${slow.length ? ': ' + slow.slice(0, 12).map((s) => s.join(' ')).join('; ') : ''}`);
console.log(`(${((performance.now() - t00) / 1000).toFixed(1)} s)`);
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
