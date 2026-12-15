// A loaded save goes straight to the region it was made in (regions/loader.js ready / prefetch / enter; wip/p11-seasave). Node only:
//   node --import ./tests/zone/on-index.mjs tests/region/load-place.mjs
// The world built as the game builds it (tests/layout/world-node.mjs) with the real loader. index.html applyWorld calls
// loader.enter(region, origin) before it places the boat (after prefetch() when the package is not here yet), so a save at sea or
// in another region loads there, with the origin set, and never stops at home first.
// Checks: home -> enter('home') changes nothing; enter('open', saved origin) is the open sea with that origin and AUTO_SHIFT on,
// and the loader stays there (a boat at the saved place inside the open sea is not pulled home); a region this build does not know
// is the open sea at the saved origin with a sentence for the player; the first saves' 'open-sea' is the open sea; a content
// region needs its package first (ready false, prefetch), then enter puts the origin on its `at`, AUTO_SHIFT off, the warm list
// done; from there enter('home') is the home sea again, origin 0, the home field and ground as they were.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);

const THREE = await import('three');
const { W } = await import('../layout/world-node.mjs');
const O = await import('../../origin.js');
const Rg = await import('../../region.js');
const { frameBudget } = await import('../../lod.js');
const { createRegionLoader } = await import('../../regions/loader.js');
const { createWarmer } = await import('../../prewarm.js');
const { hiddenAway } = await import('../../regions/home-hide.js');
const { default: TEST } = await import('../../regions/test/region.js');

let fails = 0;
const ok = (name, cond, why = '') => { if (!cond) fails++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + why}`); };

let scene = W._tiles.group; while (scene.parent) scene = scene.parent;
const renderer = { info: { programs: [] }, compile() {}, initTexture() {} };
const warmer = createWarmer({ renderer, scene, camera: new THREE.PerspectiveCamera() });
const L = createRegionLoader({ world: W, warmer });
const focus = { x: W.spawn.x, y: 0, z: W.spawn.z };
O.onShift((dx, dz) => { focus.x -= dx; focus.z -= dz; }, 'test focus');
let T = 0;
const step = (dt = 1 / 30) => { frameBudget.begin(6); T += dt; L.update(dt, focus); if (O.AUTO_SHIFT.on && !Rg.isHome()) O.maybeShift(focus.x, focus.z, true); W.update(T, focus); };
const fieldHash = () => { let a = 2166136261 >>> 0; for (let i = 0; i < 16; i++) for (let j = 0; j < 16; j++) { const v = Math.round(W.groundAt(-6000 + i * 800, -6000 + j * 800) * 1000); a = Math.imul(a ^ (v & 0xffff), 16777619) >>> 0; a = Math.imul(a ^ ((v >> 16) & 0xffff), 16777619) >>> 0; } return a; };
const where = () => `${Rg.REGION.id} ${L.state} origin ${O.ORIGIN.x},${O.ORIGIN.z} auto ${O.AUTO_SHIFT.on}`;

for (let i = 0; i < 5; i++) step();
const home0 = { field: W.field, hash: fieldHash(), key: +W.groundAt(-3, 4).toFixed(3), events: L.stats.events.length };

// ---- home: nothing moves ----
ok('ready() at once for home, the open sea and an unknown region; not for a content region not fetched yet', L.ready('home') && L.ready('open') && L.ready('nowhere') && !L.ready('test'));
let text = L.enter('home', 0, 0);
ok('a home save: enter("home") at home changes nothing (no shift, no event, the same field)', text === null && Rg.isHome() && L.state === 'home' && O.ORIGIN.x === 0 && O.ORIGIN.z === 0 && !O.AUTO_SHIFT.on && W.field === home0.field && L.stats.events.length === home0.events && O.ORIGIN.seq === 0, where());

// ---- a save at sea ----
text = L.enter('open', 10 * 4096, -2 * 4096);
ok('a save on the open sea: the open sea at the saved origin, AUTO_SHIFT on', text === null && Rg.REGION.id === 'open' && L.state === 'sea' && O.ORIGIN.x === 40960 && O.ORIGIN.z === -8192 && O.AUTO_SHIFT.on, where());
focus.x = 1500; focus.z = -900;   // the boat placed at its saved local position (applyWorld)
for (let i = 0; i < 30; i++) step();
ok('the loader keeps her there: no crossing home from 42 km out', Rg.REGION.id === 'open' && L.stats.arrivals === 0 && Math.abs(focus.x + O.ORIGIN.x - 42460) < 1 && Math.abs(focus.z + O.ORIGIN.z + 9092) < 1, where());

text = L.enter('open-sea', 14 * 4096, 3 * 4096);
ok('the first v3 saves\' "open-sea" is the open sea, with no sentence', text === null && Rg.REGION.id === 'open' && O.ORIGIN.x === 14 * 4096 && O.ORIGIN.z === 3 * 4096, where());
text = L.enter('nowhere', 8192, 0);
ok('a region this build does not know: the open sea at the saved origin, and the player is told why', typeof text === 'string' && /nowhere, which this build cannot load/.test(text) && Rg.REGION.id === 'open' && O.ORIGIN.x === 8192 && O.ORIGIN.z === 0, `${text} / ${where()}`);

// ---- a save in another region ----
await L.prefetch('test');
ok('prefetch() fetches the package without crossing', L.ready('test') && Rg.REGION.id === 'open');
text = L.enter('test', 0, 0);
ok('a save in the proving ground: the origin is its `at`, AUTO_SHIFT off, the warm list done', text === null && Rg.REGION.id === 'test' && L.state === 'test' && O.ORIGIN.x === TEST.at.x && O.ORIGIN.z === TEST.at.z && !O.AUTO_SHIFT.on && !warmer.pending, where());
const cay = TEST.atlas.islands[0]; focus.x = cay.x - 450; focus.z = cay.z;
for (let i = 0; i < 60; i++) { step(); await new Promise((r) => setImmediate(r)); }
ok('she stays in the proving ground and Tern Cay streams in', Rg.REGION.id === 'test' && W._islands.list.some((q) => q.region === 'test' && (q.state === 'loaded' || q.state === 'loading')), where());

// ---- back home (a new game, or a home save after one away) ----
text = L.enter('home', 0, 0); focus.x = W.spawn.x; focus.z = W.spawn.z;   // (and the boat is placed where the home save says)
for (let i = 0; i < 5; i++) step();
let q = 0; while (W.disposer.pending && q++ < 600) step();
ok('enter("home") from another region: home, origin 0, AUTO_SHIFT off, nothing hidden', text === null && Rg.isHome() && L.state === 'home' && O.ORIGIN.x === 0 && O.ORIGIN.z === 0 && !O.AUTO_SHIFT.on && hiddenAway().length === 0, where());
ok('home is as it was: the field and the Key\'s ground', W.field === home0.field && fieldHash() === home0.hash && +W.groundAt(-3, 4).toFixed(3) === home0.key, `${fieldHash()} vs ${home0.hash}`);

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
