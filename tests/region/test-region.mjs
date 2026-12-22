// The proving ground, regions/test/ (Phase 11, task 2.4). Node only, no browser:
//   node --import ./tests/zone/on-index.mjs tests/region/test-region.mjs
// 1. The package answers the contract (region.js header) the way the home package does, sits where the plan puts it, and imports
//    no home-bound module (regions/modules.js) itself.
// 2. Each island's shape is land where the atlas says and water round it; the field built from the package (its seabed and its
//    island shapes, blended by terrain.js createField's rule) has no NaN, land only at the islands, sea everywhere else, the
//    zones at their depths and the approaches in water a keel boat can lie in.
// 3. Both islands build headless through their kinds (build and buildFar, as world.js Islands drives them), with no NaN in any
//    drawn buffer, and use only materials the home islands already draw (so warm() has nothing to add). systems() installs; region.js
//    switches to the package and back, and its zoneAt answers the package's zones.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { MODULES } from '../../regions/modules.js';
import { ROOT, importsOf } from './graph.mjs';

const THREE = await import('three');
const shore = await import('../../shore.js');
const { makeToonMaterial, twinBase } = await import('../../shared.js');
const { mulberry, sm, mix } = await import('../../islands/common.js');
const R = await import('../../region.js');
const { default: HOME } = await import('../../regions/home/region.js');
const { default: P } = await import('../../regions/test/region.js');

let fails = 0;
const ok = (name, cond, why = '') => { if (!cond) fails++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : ' ' + why}`); };

// ---- 1. the package ----------------------------------------------------------------------------------------------------------
for (const k of ['id', 'name', 'version', 'at', 'half', 'atlas', 'kinds', 'approaches', 'systems', 'warm', 'look', 'life', 'seabed']) ok(`the package has "${k}"`, k in P);
ok('it is region "test", at {98304, -40960} (multiples of 4096), half 8000', P.id === 'test' && P.at.x === 98304 && P.at.z === -40960 && P.at.x % 4096 === 0 && P.at.z % 4096 === 0 && P.half === 8000);
ok('about 106 km out from home', Math.abs(Math.hypot(P.at.x, P.at.z) / 1000 - 106.5) < 1, `${(Math.hypot(P.at.x, P.at.z) / 1000).toFixed(1)} km`);
const { islands: IS, zones: ZS, climate: CL, wrecks: WR } = P.atlas;
ok('atlas islands, zones and wrecks are arrays; the climate has a prevailing wind', Array.isArray(IS) && Array.isArray(ZS) && Array.isArray(WR) && Number.isFinite(CL.prevailingDir) && Array.isArray(CL.storminess));
ok('the atlas shares nothing with the home sea', IS !== HOME.atlas.islands && ZS !== HOME.atlas.zones && CL !== HOME.atlas.climate && CL.prevailingDir !== HOME.atlas.climate.prevailingDir);
ok('two islands of two different kinds, each with id, name, kind, x, z, r and seed', IS.length === 2 && new Set(IS.map((I) => I.kind)).size === 2 &&
  IS.every((I) => typeof I.id === 'string' && I.name && I.kind && [I.x, I.z, I.r, I.seed].every(Number.isFinite)));
ok('island ids do not clash with home ids', IS.every((I) => !HOME.atlas.islands.some((H) => H.id === I.id)));
ok('every island has a kind in the package', IS.every((I) => typeof P.kinds[I.kind] === 'function'));
ok('islands lie inside the region, 1.6 r clear of its edge and of each other', IS.every((I) => Math.abs(I.x) + I.r * 1.6 < P.half && Math.abs(I.z) + I.r * 1.6 < P.half) &&
  Math.hypot(IS[0].x - IS[1].x, IS[0].z - IS[1].z) > (IS[0].r + IS[1].r) * 1.6);
const kindsOfZones = new Set(ZS.map((Z) => Z.kind));
ok('dive and fish sites: a reef, a kelp bed, a wreck ground and a deep drop', ['reef', 'kelp', 'wreck', 'deep'].every((k) => kindsOfZones.has(k)));
ok('the wrecks lie in the wreck zone', WR.length > 0 && WR.every((W) => ZS.some((Z) => Z.kind === 'wreck' && Math.hypot(W.x - Z.x, W.z - Z.z) < Z.r)));
ok('look: tint, haze per island, and a landfall cloud over each island', P.look && P.look.tint && IS.every((I) => P.look.haze[I.id]) && IS.every((I) => P.look.landfall.some((L) => L.id === I.id && L.x === I.x && L.z === I.z && L.top > L.base)));
ok('life: a pelagic spot inside the region', P.life.pelagicSpots.length > 0 && P.life.pelagicSpots.every((s) => Math.abs(s.x) < P.half && Math.abs(s.z) < P.half));
ok('approaches have an id, a name and a place inside the region', P.approaches.length >= 1 && P.approaches.every((a) => a.id && a.name && Math.abs(a.x) < P.half && Math.abs(a.z) < P.half));

// imports: the package's own files import no home-bound module (directly), and every module they import is in the table
const pkgFiles = [];
const walk = (d) => { for (const f of readdirSync(join(ROOT, d))) { const p = `${d}/${f}`; if (statSync(join(ROOT, p)).isDirectory()) walk(p); else if (p.endsWith('.js')) pkgFiles.push(p); } };
walk('regions/test');
const direct = new Map(pkgFiles.map((f) => [f, importsOf(f).filter((t) => !t.startsWith('regions/test/'))]));
const homeBound = [...direct].flatMap(([f, ts]) => ts.filter((t) => MODULES[t]?.[0] === 'home-bound').map((t) => `${f} -> ${t}`));
ok(`the package's ${pkgFiles.length} files import no home-bound module`, !homeBound.length, homeBound.join(', '));
const unknown = [...new Set([...direct.values()].flat())].filter((t) => !MODULES[t]);
ok('every module the package imports is in the module table', !unknown.length, unknown.join(', '));
ok('no package file names atlas.js, zones.js, islands-extra/ or a home generator', pkgFiles.every((f) => !/['"][^'"]*(?:\/atlas\.js|\/zones\.js|islands-extra\/|islands\/(?:home|atoll|volcano|mangrove|cliffs|cays|kelprock|whalebone)\.js)['"]/.test(readFileSync(join(ROOT, f), 'utf8'))));
// (what they reach further down is the kits' business: shore.js -> horizon.js -> atlas.js is a generic path that 2.5 moves to region.js)
{ const seen = new Set(), todo = [...pkgFiles]; while (todo.length) { const f = todo.pop(); if (seen.has(f)) continue; seen.add(f); todo.push(...importsOf(f)); }
  const deep = [...seen].filter((f) => MODULES[f]?.[0] === 'home-bound');
  console.log(`(reached through the kits, not imported by the package: ${deep.join(' ') || 'nothing home-bound'})`); }

// ---- 2. shapes and the field -------------------------------------------------------------------------------------------------
const mods = {};
for (const I of IS) mods[I.kind] = await P.kinds[I.kind]();
ok('every kind resolves to a module with shape, build and buildFar', IS.every((I) => ['shape', 'build', 'buildFar'].every((f) => typeof mods[I.kind][f] === 'function')));
const shapes = IS.map((I) => { const sh = mods[I.kind].shape(I); const R1 = I.r * 1.6; return { I, sh, R0: I.r * 1.25, R1, R1sq: R1 * R1 }; });
// The field as terrain.js createField builds it (home = null): the seabed, and inside 1.6 r an island's shape, blended in from 1.25 r.
// (createField reads atlas.js ISLANDS and its own seabed today; 2.1 has it take the package's. Same rule, kept in step here.)
function groundAt(x, z) {
  let h = P.seabed(x, z);
  for (const S of shapes) {
    const dx = x - S.I.x, dz = z - S.I.z, d2 = dx * dx + dz * dz; if (d2 >= S.R1sq) continue;
    const v = S.sh.height(x, z); if (v == null || !Number.isFinite(v)) continue;
    h = mix(h, v, sm(S.R1, S.R0, Math.sqrt(d2))); break;
  }
  return h;
}
const isleOf = (x, z, k = 1) => shapes.find((S) => Math.hypot(x - S.I.x, z - S.I.z) < S.I.r * k);
for (const S of shapes) {
  const { I, sh } = S; let land = 0, n = 0, bad = 0, nulls = 0, outer = 0, top = -1e9;
  for (let x = -S.R1; x <= S.R1; x += 3) for (let z = -S.R1; z <= S.R1; z += 3) {
    const d = Math.hypot(x, z), h = sh.height(I.x + x, I.z + z);
    if (d > S.R1 + 1) { if (h != null) nulls++; continue; }
    if (d > S.R1 - 1) continue;
    n++; if (h == null || !Number.isFinite(h)) { bad++; continue; }
    if (h > 0) { land++; if (d > I.r) outer++; } top = Math.max(top, h);
  }
  const area = land * 9;
  console.log(`${I.id} (${I.kind}): land ${Math.round(area)} m2, top ${top.toFixed(1)} m, centre ${sh.height(I.x, I.z).toFixed(1)} m`);
  ok(`${I.id}: the shape answers a finite height everywhere inside 1.6 r (${n} points)`, bad === 0, `${bad} bad`);
  ok(`${I.id}: the shape is null outside 1.6 r`, nulls === 0, `${nulls} not null`);
  ok(`${I.id}: small land (500 to 20000 m2), all of it inside r`, area > 500 && area < 20000 && outer === 0, `${Math.round(area)} m2, ${outer} points past r`);
  ok(`${I.id}: the centre is land`, sh.height(I.x, I.z) > 0.5);
}
ok('the two islands are distinct (heights differ by more than 5 m at the top)', (() => { const t = shapes.map((S) => { let m = -1e9; for (let i = -60; i <= 60; i += 2) for (let j = -60; j <= 60; j += 2) m = Math.max(m, S.sh.height(S.I.x + i, S.I.z + j) ?? -1e9); return m; }); return Math.abs(t[0] - t[1]) > 5; })());

let nan = 0, landAway = [], shallowAway = 0, pts = 0, minH = 1e9, maxH = -1e9;
for (let x = -P.half; x <= P.half; x += 50) for (let z = -P.half; z <= P.half; z += 50) {
  const h = groundAt(x, z); pts++;
  if (!Number.isFinite(h)) { nan++; continue; }
  minH = Math.min(minH, h); maxH = Math.max(maxH, h);
  if (h > 0 && !isleOf(x, z)) landAway.push(`${x},${z}`);
  if (!isleOf(x, z, 1.6) && h > -5) shallowAway++;
}
for (const S of shapes) for (let x = -S.R1; x <= S.R1; x += 2) for (let z = -S.R1; z <= S.R1; z += 2) {
  const h = groundAt(S.I.x + x, S.I.z + z); pts++; if (!Number.isFinite(h)) nan++; else if (h > 0 && Math.hypot(x, z) > S.I.r) landAway.push(`${S.I.id}+${x},${z}`);
}
console.log(`field: ${pts} points, ground from ${minH.toFixed(1)} to ${maxH.toFixed(1)} m`);
ok('groundAt: no NaN or infinity anywhere in the region', nan === 0, `${nan}`);
ok('groundAt: land only within r of a declared island', !landAway.length, landAway.slice(0, 6).join(' '));
ok('groundAt: sea elsewhere (deeper than 5 m beyond 1.6 r of every island)', shallowAway === 0, `${shallowAway} points`);
ok('groundAt: land at each island centre', shapes.every((S) => groundAt(S.I.x, S.I.z) > 0.5));
const depthIn = (Z) => -groundAt(Z.x, Z.z);
const zd = Object.fromEntries(ZS.map((Z) => [Z.kind, depthIn(Z)]));
console.log(`zone centres (depth m): ${ZS.map((Z) => `${Z.id} ${depthIn(Z).toFixed(1)}`).join(', ')}`);
ok('the drop is deeper than 150 m', zd.deep > 150);
ok('the kelp bed is 8 to 25 m deep half way out', (() => { const Z = ZS.find((q) => q.kind === 'kelp'); return [0, 1, 2, 3].every((i) => { const a = i * Math.PI / 2, d = -groundAt(Z.x + Math.sin(a) * Z.r * 0.5, Z.z + Math.cos(a) * Z.r * 0.5); return d >= 8 && d <= 25; }); })());
ok('the wreck ground is 18 to 30 m deep at each wreck', WR.every((W) => { const d = -groundAt(W.x, W.z); return d >= 18 && d <= 30; }));
ok('every approach is in 4 to 40 m of water', P.approaches.every((a) => { const d = -groundAt(a.x, a.z); return d >= 4 && d <= 40; }), P.approaches.map((a) => `${a.id} ${(-groundAt(a.x, a.z)).toFixed(1)}`).join(', '));
const zoneAtPkg = (x, z) => { R.setRegion(P); const r = R.zoneAt(x, z); R.setRegion(HOME); return r; };
ok('region.js zoneAt answers the package zones', ZS.every((Z) => zoneAtPkg(Z.x, Z.z).id === Z.id) && zoneAtPkg(-P.half + 10, P.half - 10).kind === 'open');

// ---- 3. build both islands headless ------------------------------------------------------------------------------------------
// the materials the home islands already draw: the kit's shared set, and the far surf (a module singleton) from a home far build
const shared = new Set(Object.values(shore.mats()));
{ const KR = await import('../../islands/kelprock.js'), A = await import('../../atlas.js'), I = A.ISLANDS.find((q) => q.kind === 'kelprock');
  const f = KR.buildFar(I, {}); (f.group || f).traverse((o) => { if (o.material) for (const m of [].concat(o.material)) shared.add(m); }); }
for (const S of shapes) {
  const { I } = S, mod = mods[I.kind];
  const ctx = { groundAt, makeToonMaterial, THREE, rng: mulberry((I.seed || 1) * 7919 + 13), shore, budget: { ms: 6, farTris: 4000, nearTris: 250000 }, obstacles: null };   // world.js Islands.ctx
  const t0 = performance.now(); const it = mod.build(I, ctx); let r, steps = 0, worst = 0;
  for (;;) { const c0 = performance.now(), s = it.next(); worst = Math.max(worst, performance.now() - c0); steps++; if (s.done) { r = s.value; break; } if (steps > 20000) break; }
  const ms = performance.now() - t0;
  let meshes = 0, tris = 0, badPos = 0, far = 0; const mats = new Set();
  const look = (root) => root.traverse((o) => {
    if (!o.isMesh && !o.isLine && !o.isPoints) return;
    meshes++; const g = o.geometry, p = g.attributes.position;
    tris += (g.index ? g.index.count : p.count) / 3 * (o.isInstancedMesh ? o.count : 1);
    for (let i = 0; i < p.array.length; i++) if (!Number.isFinite(p.array[i])) { badPos++; break; }
    if (o.isInstancedMesh) for (let i = 0; i < o.count * 16; i++) if (!Number.isFinite(o.instanceMatrix.array[i])) { badPos++; break; }
    for (const m of [].concat(o.material)) mats.add(m);
  });
  ok(`${I.id}: build() runs to the end (${steps} steps, ${ms.toFixed(0)} ms, worst step ${worst.toFixed(1)} ms)`, !!r && r.group && typeof r.update === 'function' && typeof r.dispose === 'function');
  if (!r) continue;
  look(r.group);
  const box = new THREE.Box3().setFromObject(r.group), c = box.getCenter(new THREE.Vector3());
  console.log(`${I.id}: ${meshes} meshes, ${Math.round(tris)} triangles, ${r.obstacles.length} obstacles, landmarks ${r.landmarks.map((l) => l.name).join(', ')}`);
  ok(`${I.id}: the near group has meshes and triangles under the near budget`, meshes > 0 && tris > 0 && tris < ctx.budget.nearTris);
  ok(`${I.id}: no NaN in any vertex or instance`, badPos === 0, `${badPos} buffers`);
  ok(`${I.id}: the build stands on its island (bounds centre within r)`, Math.hypot(c.x - I.x, c.z - I.z) < I.r, `${c.x.toFixed(0)}, ${c.z.toFixed(0)}`);
  ok(`${I.id}: obstacles lie on the island`, r.obstacles.length > 0 && r.obstacles.every((o) => Math.hypot(o.x - I.x, o.z - I.z) < I.r * 1.2));
  const fr = mod.buildFar(I, ctx), fg = fr && (fr.group || fr);
  if (fg) fg.traverse((o) => { if (o.isMesh || o.isLine) { far++; for (const m of [].concat(o.material)) mats.add(m); } });
  ok(`${I.id}: buildFar() makes a far group (${far} meshes)`, !!fg && far > 0);
  // A twin of a shared material counts as that material (90ee05b: the kit draws its plain and coloured instanced sets with shared.js
  // twinMaterial copies, the same program and uniforms, at home too). A twin of anything else still fails.
  const own = [...mats].filter((m) => !shared.has(twinBase(m) ?? m));
  ok(`${I.id}: every material is one the home islands already draw (nothing for warm() to add)`, !own.length, own.map((m) => m.name || m.type).join(', '));
  r.update(0.1, 1, { x: I.x, z: I.z }); r.dispose();
}
const sys = await P.systems(), inst = sys.install({});
ok('systems() installs an object with update, hide and dispose', ['update', 'hide', 'dispose'].every((f) => typeof inst[f] === 'function'));
ok('warm() returns an array', Array.isArray(P.warm()));
let heard = null; const off = R.onRegionChange((p, prev) => { heard = [p.id, prev.id]; });
R.setRegion(P);
ok('region.js takes the package: REGION.id is "test", isHome() false, islands() and zones() are its arrays', R.REGION.id === 'test' && !R.isHome() && R.islands() === IS && R.zones() === ZS && R.worldHalf() === 8000 && heard && heard[0] === 'test');
R.setRegion(HOME); off();
ok('and back home', R.isHome() && R.islands() === HOME.atlas.islands);

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
