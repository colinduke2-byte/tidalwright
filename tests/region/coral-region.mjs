// The far coral chain, regions/coral/ (Phase 12, task 1.1; docs/PHASE12.md sections 1 and 4). Node only, no browser:
//   node --import ./tests/zone/on-index.mjs tests/region/coral-region.mjs
// 1. The package answers the region contract (region.js header) as regions/test/ does, sits where it says (every number is read
//    from the package), is a KNOWN region of the loader (not dev) and ships in the desktop build; its data files are there with
//    their exports; nothing in regions/coral/ imports a home-bound module (regions/modules.js).
// 2. The ground: the field built as world.setRegion builds it (terrain.js createField with the package's seabed, islands and kinds)
//    has no NaN out to past the ring, land only at the islands, water deeper than 5 m away from them except on the Long Reef's
//    crest, every named site (layout.js SITES) at its depth, the Blue Edge past 300 m within 400 m of the crest all along the reef,
//    the approaches in keel water, and the seabed within 50 m of the open floor at the ring with no step on the way out.
// 3. Both islands build headless through their kinds (build and buildFar, as world.js Islands drives them): task 1.2's real
//    generators (no placeholder left), every drawing check running.
import './as-made.mjs';
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { MODULES } from '../../regions/modules.js';
import { ROOT, importsOf } from './graph.mjs';

const THREE = await import('three');
const shore = await import('../../shore.js');
const { twinBase } = await import('../../shared.js');   // perf review 2 (P2-09): a twin shares its material's program
const { makeToonMaterial } = await import('../../shared.js');
const { mulberry } = await import('../../islands/common.js');
const { createField } = await import('../../terrain.js');
const R = await import('../../region.js');
const { KNOWN, ringOf, FETCH_AT } = await import('../../regions/loader.js');
const { default: HOME } = await import('../../regions/home/region.js');
const { default: TEST } = await import('../../regions/test/region.js');
const { default: OPEN } = await import('../../regions/open/region.js');
const { default: P } = await import('../../regions/coral/region.js');
const SB = await import('../../regions/coral/seabed.js');
const LY = await import('../../regions/coral/layout.js');

let fails = 0;
const ok = (name, cond, why = '') => { if (!cond) fails++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : ' ' + why}`); };
const f1 = (v) => v.toFixed(1);

// ---- 1. the package ----------------------------------------------------------------------------------------------------------
for (const k of ['id', 'name', 'version', 'at', 'half', 'atlas', 'kinds', 'approaches', 'systems', 'warm', 'look', 'life', 'seabed', 'people', 'story', 'discs', 'recipes']) ok(`the package has "${k}"`, k in P);
ok('it is region "coral", "The far coral chain", half 8000, at a whole number of 4096 m steps', P.id === 'coral' && P.name === 'The far coral chain' && P.half === 8000 && P.at.x % 4096 === 0 && P.at.z % 4096 === 0);
const km = Math.hypot(P.at.x, P.at.z) / 1000;
ok('about 119 km from home', Math.abs(km - 119) < 2, `${f1(km)} km`);
const K = KNOWN.find((k) => k.id === 'coral');
ok('the loader knows it: a KNOWN entry at the package\'s `at`, not dev', !!K && K.at.x === P.at.x && K.at.z === P.at.z && !K.dev);
ok('the KNOWN entry loads this very package', !!K && (await K.load()) === P);
const ring = ringOf(P);
ok('its ring keeps clear of home\'s and the proving ground\'s (fetch reach and rings apart)', [HOME, TEST].every((Q) => Math.hypot(P.at.x - Q.at.x, P.at.z - Q.at.z) > ring + ringOf(Q) + FETCH_AT), `ring ${Math.round(ring)} m`);
const { DIRS } = createRequire(import.meta.url)('../../desktop/game-files.js');
ok('the desktop build ships regions/coral', DIRS.includes('regions/coral'));

const { islands: IS, zones: ZS, climate: CL, wrecks: WR } = P.atlas;
ok('atlas islands, zones and wrecks are arrays; the climate has a prevailing wind', Array.isArray(IS) && Array.isArray(ZS) && Array.isArray(WR) && Number.isFinite(CL.prevailingDir) && Array.isArray(CL.storminess));
ok('the atlas shares nothing with the home sea or the proving ground', [HOME, TEST].every((Q) => IS !== Q.atlas.islands && ZS !== Q.atlas.zones && CL !== Q.atlas.climate));
ok('two islands: Ringwater (ringatoll) and Shearwater Isle (highisle), each with id, name, kind, x, z, r and seed',
  IS.length === 2 && IS.some((I) => I.name === 'Ringwater' && I.kind === 'ringatoll') && IS.some((I) => I.name === 'Shearwater Isle' && I.kind === 'highisle') &&
  IS.every((I) => typeof I.id === 'string' && I.note && [I.x, I.z, I.r, I.seed].every(Number.isFinite)));
const RW = IS.find((I) => I.kind === 'ringatoll');
ok('Ringwater: a reef ring about 3.5 km across, a lagoon 15 to 30 m, the Gate on the lee side, three motu', Math.abs(RW.rim * 2 - 3500) < 300 && RW.lagoon[0] === 15 && RW.lagoon[1] === 30 &&
  Math.cos(RW.gate - (CL.prevailingDir + Math.PI)) > 0.9 && RW.motu.length === 3 && RW.motu[0].id === 'brightwater' && RW.motu.every((m) => m.len > 0) && RW.motu[0].len === Math.max(...RW.motu.map((q) => q.len)));
ok('island ids do not clash with home or proving-ground ids', IS.every((I) => ![HOME, TEST].some((Q) => Q.atlas.islands.some((H) => H.id === I.id))));
ok('every island has a kind in the package', IS.every((I) => typeof P.kinds[I.kind] === 'function'));
ok('islands lie inside the region, 1.6 r clear of its edge and of each other', IS.every((I) => Math.abs(I.x) + I.r * 1.6 < P.half && Math.abs(I.z) + I.r * 1.6 < P.half) &&
  Math.hypot(IS[0].x - IS[1].x, IS[0].z - IS[1].z) > (IS[0].r + IS[1].r) * 1.6);
ok('the Long Reef\'s back slope keeps clear of every island\'s 1.6 r', IS.every((I) => { for (let z = LY.LONG_REEF.z0; z <= LY.LONG_REEF.z1; z += 100) if (Math.hypot(LY.crestX(z) - 900 - I.x, z - I.z) < I.r * 1.6) return false; return true; }));
const kindsOfZones = new Set(ZS.map((Z) => Z.kind));
ok('dive and fish sites: reefs (the ring, the Long Reef, the Blue Edge), a wreck ground and the deep blue', ['reef', 'wreck', 'deep'].every((k) => kindsOfZones.has(k)) &&
  ['coral-ringwater-reef', 'coral-longreef', 'coral-wall', 'coral-wreck', 'coral-blue'].every((id) => ZS.some((Z) => Z.id === id)));
ok('every zone lies inside the region and has a known kind', ZS.every((Z) => Math.abs(Z.x) + (Z.r ?? Z.rx) <= P.half && Math.abs(Z.z) + (Z.r ?? Z.rz) <= P.half && ['reef', 'wreck', 'deep', 'kelp', 'flats'].includes(Z.kind)));
ok('one wreck, a steamer, in the wreck zone', WR.length === 1 && WR[0].type === 'steamer' && WR.every((W) => ZS.some((Z) => Z.kind === 'wreck' && Math.hypot(W.x - Z.x, W.z - Z.z) < Z.r)));
const L = P.look;
ok('look: a tint brighter and bluer than home\'s open water, haze per island, a landfall cloud over each island', (() => {
  const c = (h) => new THREE.Color(h), home = c('#1670b4'), o = c(L.tint.open), s = c(L.tint.shallow);
  return o.b >= home.b && o.r + o.g + o.b > home.r + home.g + home.b && s.b > s.r && IS.every((I) => L.haze[I.id]) && IS.every((I) => L.landfall.some((F) => F.id === I.id && F.x === I.x && F.z === I.z && F.top > F.base));
})());
const homeVis = +readFileSync(join(ROOT, 'dive.js'), 'utf8').match(/const VIS = (\d+)/)[1];
ok(`look.water.vis: the clearest water in the game (${L.water.vis} m, home ${homeVis} m)`, Number.isFinite(L.water.vis) && L.water.vis > homeVis);
ok('the home package still has no look (dive.js keeps VIS at home)', HOME.look === null);
ok('approaches: three, each with an id, a name and a place inside the region', P.approaches.length === 3 && P.approaches.every((a) => a.id && a.name && Math.abs(a.x) < P.half && Math.abs(a.z) < P.half));

// the data files: each one there with its export, each owner's stub empty, and region.js reading them
const DATA = { 'life.js': 'LIFE', 'people.js': 'PEOPLE', 'trade.js': 'TRADE', 'recipes.js': 'RECIPES', 'discs.js': 'DISCS', 'story.js': 'STORY', 'wreck.js': 'WRECK', 'layout.js': 'ISLANDS' };
const dm = {};
for (const f of Object.keys(DATA)) dm[f] = existsSync(join(ROOT, 'regions/coral', f)) ? await import(`../../regions/coral/${f}`) : null;
ok('the data files are there with their exports (layout, life, people, trade, recipes, discs, story, wreck)', Object.entries(DATA).every(([f, k]) => dm[f] && k in dm[f]));
ok('region.js reads them: life, people, trade, recipes, discs and story are the files\' own values', P.life === dm['life.js'].LIFE && P.people === dm['people.js'].PEOPLE && P.trade === dm['trade.js'].TRADE &&
  P.recipes === dm['recipes.js'].RECIPES && P.discs === dm['discs.js'].DISCS && P.story === dm['story.js'].STORY && P.atlas.islands === dm['layout.js'].ISLANDS);
ok('life has the contract\'s keys (species, birds, pelagicSpots, schools)', ['species', 'birds', 'pelagicSpots', 'schools'].every((k) => k in P.life) && Array.isArray(P.life.pelagicSpots));

// imports: the package's own files import no home-bound module (directly), and every module they import is in the table
const pkgFiles = [];
const walk = (d) => { for (const f of readdirSync(join(ROOT, d))) { const p = `${d}/${f}`; if (statSync(join(ROOT, p)).isDirectory()) walk(p); else if (p.endsWith('.js')) pkgFiles.push(p); } };
walk('regions/coral');
const direct = new Map(pkgFiles.map((f) => [f, importsOf(f).filter((t) => !t.startsWith('regions/coral/'))]));
const homeBound = [...direct].flatMap(([f, ts]) => ts.filter((t) => MODULES[t]?.[0] === 'home-bound').map((t) => `${f} -> ${t}`));
ok(`the package's ${pkgFiles.length} files import no home-bound module`, !homeBound.length, homeBound.join(', '));
const tabled = (t) => !!MODULES[t] || Object.keys(MODULES).some((k) => k.endsWith('/*') && t.startsWith(k.slice(0, -1)) && !t.slice(k.length - 1).includes('/'));   // a folder row ('species/*') covers its files
const unknown = [...new Set([...direct.values()].flat())].filter((t) => !tabled(t));
ok('every module the package imports is in the module table', !unknown.length, unknown.join(', '));
const untabled = pkgFiles.filter((f) => !MODULES[f]);
ok('every file of the package is in the module table', !untabled.length, untabled.join(', '));
ok('no package file names atlas.js, zones.js, islands-extra/ or a home generator', pkgFiles.every((f) => !/['"][^'"]*(?:\/atlas\.js|\/zones\.js|islands-extra\/|islands\/(?:home|atoll|volcano|mangrove|cliffs|cays|kelprock|whalebone)\.js)['"]/.test(readFileSync(join(ROOT, f), 'utf8'))));

// ---- 2. the ground -----------------------------------------------------------------------------------------------------------
const mods = {};
for (const I of IS) mods[I.kind] = await P.kinds[I.kind]();
ok('every kind resolves to a module with shape, build and buildFar', IS.every((I) => ['shape', 'build', 'buildFar'].every((f) => typeof mods[I.kind][f] === 'function')));
ok('the generators are task 1.2\'s, not the placeholders', Object.values(mods).every((m) => m.PLACEHOLDER !== true));
ok('both islands are told the climate\'s wind and level out on the shelf (seabed.js SHELF)', IS.every((I) => I.wind === CL.prevailingDir && I.floor === SB.SHELF));
// the field as world.setRegion builds it for a package with a seabed (world.js adopt)
const F = createField({ kinds: mods, islands: IS, seabed: P.seabed, zones: ZS, mods: false });
const groundAt = F.groundAt;
ok('the field uses each island\'s own shape (no fallback shape)', F.shapes.length === IS.length && F.shapes.every((S) => S.own));
const isleOf = (x, z, k = 1) => IS.find((I) => Math.hypot(x - I.x, z - I.z) < I.r * k);
const crestBand = (x, z) => { const u = x - LY.crestX(z); return u > -320 && u < 90 && Math.abs(z) < LY.LONG_REEF.z1 + 50; };
let nan = 0, landAway = [], shallowAway = [], pts = 0, minH = 1e9, maxH = -1e9;
for (let x = -P.half; x <= P.half; x += 50) for (let z = -P.half; z <= P.half; z += 50) {
  const h = groundAt(x, z); pts++;
  if (!Number.isFinite(h)) { nan++; continue; }
  minH = Math.min(minH, h); maxH = Math.max(maxH, h);
  if (h > 0 && !isleOf(x, z)) landAway.push(`${x},${z}`);
  if (!isleOf(x, z, 1.6) && !crestBand(x, z) && h > -5) shallowAway.push(`${x},${z} ${f1(h)}`);
}
for (let a = 0; a < 720; a++) for (const d of [P.half * 1.2, ring * 0.8, ring, ring + 2000]) { const h = groundAt(Math.sin(a / 720 * 2 * Math.PI) * d, Math.cos(a / 720 * 2 * Math.PI) * d); pts++; if (!Number.isFinite(h)) nan++; }
console.log(`field: ${pts} points, ground from ${f1(minH)} to ${f1(maxH)} m inside the region; ring ${Math.round(ring)} m`);
ok('groundAt: no NaN or infinity in the region or out past the ring', nan === 0, `${nan}`);
ok('groundAt: land only within r of a declared island', !landAway.length, landAway.slice(0, 6).join(' '));
ok('groundAt: sea elsewhere (deeper than 5 m beyond 1.6 r of every island, but on the Long Reef\'s crest)', !shallowAway.length, `${shallowAway.length}: ${shallowAway.slice(0, 6).join(' ')}`);
let crestLand = 0, crestShallow = 0, crestN = 0;
for (let z = -4000; z <= 4000; z += 40) for (let u = -150; u <= 30; u += 10) { const h = groundAt(LY.crestX(z) + u, z); crestN++; if (h >= 0) crestLand++; if (h > -4) crestShallow++; }
ok('the Long Reef\'s crest is awash and never land (z -4 to 4 km)', crestLand === 0 && crestShallow > crestN * 0.8, `${crestLand} land, ${crestShallow} of ${crestN} shallower than 4 m`);

// the Blue Edge: past 300 m within 400 m of the crest, all along the reef
const edge = [];
for (let z = -3600; z <= 3600; z += 200) { const x0 = LY.crestX(z); let at = null; for (let u = 0; u <= 600; u += 5) if (groundAt(x0 + u, z) < -300) { at = u; break; } edge.push([z, at]); }
const worst = Math.max(...edge.map((e) => e[1] ?? 1e9));
console.log(`the Blue Edge: the floor passes 300 m between ${Math.min(...edge.map((e) => e[1]))} and ${worst} m out from the crest`);
ok('the Blue Edge drops past 300 m within 400 m of the crest (z -3.6 to 3.6 km)', worst <= 400, edge.filter((e) => !(e[1] <= 400)).map((e) => `z ${e[0]}: ${e[1]}`).join(', '));

// the sites, at their depths
const depthAt = (x, z) => -groundAt(x, z);
for (const [id, S] of Object.entries(P.sites)) {
  const d = depthAt(S.x, S.z), by = S.island ? ' (the generator)' : '';
  if (S.land) ok(`site ${id}, ${S.name}: land${by}`, d < 0, `${f1(-d)} m`);
  else ok(`site ${id}, ${S.name}: ${S.depth[0]} to ${S.depth[1]} m deep${by}`, d >= S.depth[0] && d <= S.depth[1], `${f1(d)} m`);
}
ok('the steamer lies on the terrace: 28 to 40 m under her whole length', WR.every((W) => [-1, -0.5, 0, 0.5, 1].every((t) => { const d = depthAt(W.x + Math.sin(W.heading) * W.r * t, W.z + Math.cos(W.heading) * W.r * t); return d >= 28 && d <= 40; })));
ok('every approach is in 4 to 40 m of water (keel water) and outside every island\'s reach', P.approaches.every((a) => { const d = depthAt(a.x, a.z); return d >= 4 && d <= 40 && !isleOf(a.x, a.z, 1.6); }),
  P.approaches.map((a) => `${a.id} ${f1(depthAt(a.x, a.z))}`).join(', '));
const zoneAtPkg = (x, z) => { R.setRegion(P); const r = R.zoneAt(x, z); R.setRegion(HOME); return r; };
ok('region.js zoneAt answers the package zones at their centres', ZS.every((Z) => zoneAtPkg(Z.x, Z.z).id === Z.id) && zoneAtPkg(-P.half + 10, -P.half + 10).kind === 'open');

// the blend to the open floor
const openAt = (x, z) => OPEN.seabed(x + P.at.x, z + P.at.z);
let ringGap = 0, step = 0, stepAt = '';
for (let a = 0; a < 360; a++) {
  const s = Math.sin(a / 180 * Math.PI), c = Math.cos(a / 180 * Math.PI);
  ringGap = Math.max(ringGap, Math.abs(P.seabed(s * ring, c * ring) - openAt(s * ring, c * ring)));
  let prev = P.seabed(s * 8000, c * 8000);
  for (let d = 8025; d <= ring + 1500; d += 25) {   // out across the blend and the ring: no jump between soundings 25 m apart
    const h = d > ring ? openAt(s * d, c * d) : P.seabed(s * d, c * d);
    if (Math.abs(h - prev) > step) { step = Math.abs(h - prev); stepAt = `${a} deg, ${d} m`; }
    prev = h;
  }
}
console.log(`the ring: the seabed is within ${f1(ringGap)} m of the open floor; the largest change between soundings 25 m apart from 8 km out to past the ring is ${f1(step)} m (${stepAt})`);
ok('the seabed is within 50 m of the open floor at the ring', ringGap <= 50, `${f1(ringGap)} m`);
ok('no step on the way out: at most 40 m between soundings 25 m apart from 8 km out, across the ring', step <= 40, `${f1(step)} m at ${stepAt}`);
ok('the seabed is the open floor itself from the end of the blend', [0, 1, 2, 3].every((i) => { const a = i * 1.7, d = SB.BLEND[1] + 10; return P.seabed(Math.sin(a) * d, Math.cos(a) * d) === openAt(Math.sin(a) * d, Math.cos(a) * d); }));

// ---- 3. build both islands headless ------------------------------------------------------------------------------------------
const shared = new Set(Object.values(shore.mats()));
{ const KR = await import('../../islands/kelprock.js'), A = await import('../../atlas.js'), I = A.ISLANDS.find((q) => q.kind === 'kelprock');
  const f = KR.buildFar(I, {}); (f.group || f).traverse((o) => { if (o.material) for (const m of [].concat(o.material)) shared.add(m); }); }
const warmList = new Set(P.warm().map((m) => (typeof m === 'function' ? null : m.isMesh ? m.material : m)).flat());
ok('warm() returns an array of materials, meshes or makers', Array.isArray(P.warm()) && P.warm().every((m) => typeof m === 'function' || m.isMaterial || m.isMesh));
for (const I of IS) {
  const mod = mods[I.kind];
  const ctx = { groundAt, makeToonMaterial, THREE, rng: mulberry((I.seed || 1) * 7919 + 13), shore, budget: { ms: 6, farTris: 4000, nearTris: 250000 }, obstacles: null };   // world.js Islands.ctx
  const t0 = performance.now(); const it = mod.build(I, ctx); let r, steps = 0, worstStep = 0;
  for (;;) { const c0 = performance.now(), s = it.next(); worstStep = Math.max(worstStep, performance.now() - c0); steps++; if (s.done) { r = s.value; break; } if (steps > 50000) break; }
  ok(`${I.id}: build() runs to the end (${steps} steps, ${(performance.now() - t0).toFixed(0)} ms, worst step ${worstStep.toFixed(1)} ms)`, !!r && !!r.group && typeof r.update === 'function' && typeof r.dispose === 'function');
  if (!r) continue;
  let meshes = 0, tris = 0, badPos = 0, far = 0; const mats = new Set();
  r.group.traverse((o) => {
    if (!o.isMesh && !o.isLine && !o.isPoints) return;
    meshes++; const g = o.geometry, p = g.attributes.position;
    if (!/^(brightwater-skin|town-room)/.test(o.name)) tris += (g.index ? g.index.count : p.count) / 3 * (o.isInstancedMesh ? o.count : 1);   // (Brightwater's close-up surfaces and rooms are drawn only near them and have caps of their own: coral-rooms-node.mjs)
    for (let i = 0; i < p.array.length; i++) if (!Number.isFinite(p.array[i])) { badPos++; break; }
    if (o.isInstancedMesh) for (let i = 0; i < o.count * 16; i++) if (!Number.isFinite(o.instanceMatrix.array[i])) { badPos++; break; }
    for (const m of [].concat(o.material)) mats.add(m);
  });
  const box = new THREE.Box3().setFromObject(r.group), c = box.getCenter(new THREE.Vector3());
  console.log(`${I.id}: ${meshes} meshes, ${Math.round(tris)} triangles, ${r.obstacles.length} obstacles, landmarks ${r.landmarks.map((l) => l.name).join(', ')}`);
  ok(`${I.id}: the near group has meshes and triangles under the near budget`, meshes > 0 && tris > 0 && tris < ctx.budget.nearTris, `${meshes} meshes, ${Math.round(tris)} triangles`);
  ok(`${I.id}: no NaN in any vertex or instance`, badPos === 0, `${badPos} buffers`);
  ok(`${I.id}: the build stands on its island (bounds centre within r)`, Math.hypot(c.x - I.x, c.z - I.z) < I.r, `${c.x.toFixed(0)}, ${c.z.toFixed(0)}`);
  ok(`${I.id}: obstacles lie on the island`, r.obstacles.every((o) => Math.hypot(o.x - I.x, o.z - I.z) < I.r * 1.2));
  const fr = mod.buildFar(I, ctx), fg = fr && (fr.group || fr);
  if (fg) fg.traverse((o) => { if (o.isMesh || o.isLine) { far++; for (const m of [].concat(o.material)) mats.add(m); } });
  ok(`${I.id}: buildFar() makes a far group (${far} meshes)`, !!fg && far > 0);
  const own = [...mats].filter((m) => !shared.has(twinBase(m) ?? m) && !warmList.has(m));
  ok(`${I.id}: every material is one the home islands already draw or one warm() lists`, !own.length, own.map((m) => m.name || m.type).join(', '));
  r.update(0.1, 1, { x: I.x, z: I.z }); r.dispose();
}
const sys = await P.systems(), inst = sys.install({});
ok('systems() installs an object with update, hide and dispose', ['update', 'hide', 'dispose'].every((f) => typeof inst[f] === 'function'));
let heard = null; const off = R.onRegionChange((p, prev) => { heard = [p.id, prev.id]; });
R.setRegion(P);
ok('region.js takes the package: REGION.id is "coral", isHome() false, islands(), zones(), wrecks() and look() are its own', R.REGION.id === 'coral' && !R.isHome() && R.islands() === IS && R.zones() === ZS && R.wrecks() === WR && R.look() === L && R.worldHalf() === 8000 && heard && heard[0] === 'coral');
R.setRegion(HOME); off();
ok('and back home', R.isHome() && R.islands() === HOME.atlas.islands && R.look() === null);

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
