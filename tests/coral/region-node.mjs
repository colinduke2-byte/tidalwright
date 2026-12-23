// The far coral chain's reef dressing (Phase 12 task 2.1): corals.js section 11 and regions/coral/reefs.js. Node only:
//   node --import ./tests/zone/on-index.mjs tests/coral/region-node.mjs [--quick]
// 1. Home is unchanged: away from a region nothing answers (regionReefFor is null for every home zone), reef.js still builds the
//    home outer reefs itself, and the home coral reefs (every spot loaded, the home reef dressed) hash as on main 0bb0279.
// 2. The plan: every reef zone of the package has cells and dive sites, ids unique, cells inside their zone, bands known, only
//    kit kinds and none of the Caribbean-only ones, a colour for each; reefs.js imports no home-bound module and is in the table.
// 3. The hook: in the region, the zones.js outer-reef hook (reef-life.js createReefSites.buildReefFor, as index.html wires it)
//    gives every reef zone of the chain a reef; a zone of another kind and a region without a reef plan get none.
// 4. Five views built through the frame's build ledger (lod.js frameBudget, a 3 ms slice a frame): the wall dive, the wall from
//    the helm, the Long Reef's crest at the helm, a lagoon head and the Gate. Each: the dressing's draw calls and triangles in
//    the view within its share of the coral budget (1.2 M triangles and 300 calls a view), few build steps over 4 ms, nothing
//    out of the water. The wall dive: outcrops, overhangs and giant fans on the face, and the face reads from 30 m out (rock,
//    coral colour and coral drawn down the face in view). A diver is pushed out of an outcrop.
// 5. Reef life: the plan's own dive sites carry the chain's own fish only (a site loads with anchors once its coral is built), and
//    task 2.2's region life sites (Manta Rock's cleaning station) build through the same zone handle as the coral.
// 6. A cell builds the same on every visit (hash of two builds); dispose frees everything.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MODULES } from '../../regions/modules.js';
import { ROOT, importsOf } from '../region/graph.mjs';

const QUICK = process.argv.includes('--quick');
const THREE = await import('three');
const R = await import('../../region.js');
const C = await import('../../corals.js');
const REEF = await import('../../reef.js');
const { frameBudget } = await import('../../lod.js');
const { createField } = await import('../../terrain.js');
const { createReefSites } = await import('../../reef-life.js');
const { default: P } = await import('../../regions/coral/region.js');
const { default: TEST } = await import('../../regions/test/region.js');
const LY = await import('../../regions/coral/layout.js');
const PLAN = await import('../../regions/coral/reefs.js');

let fails = 0;
const ok = (name, cond, why = '') => { if (!cond) fails++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : ' ' + why}`); };
const BUDGET = { tris: 1.2e6, calls: 300 };   // the coral region's budget per view (docs/PHASE12.md 3.4)
const SHARE = { tris: 0.45e6, calls: 90 };      // the reef dressing's share of it (terrain, islands, sea, boat and life take the rest)

// ---- 1. home ---------------------------------------------------------------------------------------------------------------------
ok('at home the current region is home', R.isHome());
const homeReefs = R.zones().filter((Z) => Z.kind === 'reef');
ok('at home regionReefFor answers no zone (home has no reef plan)', R.zones().filter((Z) => !/^(coral|north)-/.test(Z.id)).every((Z) => C.regionReefFor(Z, { groundAt: () => -10, parent: null }) === null));
const g0 = new THREE.Group();
const atoll = REEF.buildReefFor(homeReefs.find((Z) => Z.id === 'reef-atoll'), { groundAt: () => -10, parent: g0 });
ok('reef.js still builds the home outer reefs itself (Palm Ring: its own personality, no region reef)', !!atoll && !atoll.regionReef && atoll.personality?.island === 'atoll');
if (!QUICK) {   // the home coral reefs as on main: every spot built and the home reef dressed, hashed (about 30 s)
  const { createWorld } = await import('../../world.js');
  const { ISLANDS } = await import('../../atlas.js');
  const kinds = {}; for (const k of ['home', 'atoll', 'cays']) kinds[k] = await import(`../../islands/${k}.js`);
  const shore = await import('../../shore.js');
  const { withDiscoveries } = await import('../../discoveries.js');
  const w = createWorld(new THREE.Scene(), { kinds: withDiscoveries(kinds), shore });
  const corals = C.createCoralReefs({ scene: new THREE.Scene(), world: w, camera: new THREE.PerspectiveCamera(50, 1.78, 0.3, 2000), islands: ISLANDS, budgetMs: 50, home: true });
  for (const s of corals.sites) corals.loadNow(s.id);
  corals.finish();
  const mixF = (h, a) => { for (let i = 0; i < a.length; i++) h = Math.imul(h ^ (Math.round(a[i] * 1000) | 0), 16777619) >>> 0; return h; };
  let hp = 2166136261 >>> 0, hc = hp;
  for (const [, p] of [...corals.pools.pools.entries()].sort()) for (const c of p.chunks) { hp = mixF(hp, c.M); hc = mixF(hc, c.Cc); }
  const places = hp.toString(16), colours = hc.toString(16), items = corals.pools.count();
  // (18d96ba0 at first; 6bb9be86 after the home islands' land work moved 298 colonies by 6 cm at most; 1fc59662 with the ridges of the home reef rounded alone; both together:)
  // (places and colours were one hash, de00dd58, until each reef got its own colours; the places are still those)
  ok(`every colony of the home coral reefs stands where it was pinned (hash ${places}, ${items} colonies; 1346e9d8, 13787)`, places === '1346e9d8' && items === 13787);
  ok(`and has the colour it was pinned with (hash ${colours}; ec948a23)`, colours === 'ec948a23');
  corals.dispose();
}

// ---- 2. the plan -----------------------------------------------------------------------------------------------------------------
const reefZones = P.atlas.zones.filter((Z) => Z.kind === 'reef');
ok('every reef zone of the chain has a plan (the Long Reef, the Blue Edge, Ringwater)', reefZones.length === 3 && reefZones.every((Z) => PLAN.ZONES[Z.id]));
const all = PLAN.allCells(), ids = new Set(all.map((c) => c.id));
console.log(`plan: ${all.length} cells, ${Object.values(PLAN.ZONES).reduce((n, Z) => n + Z.sites().length, 0)} dive sites`);
ok('cell ids are unique', ids.size === all.length);
ok('every cell has a known band and finite numbers', all.every((c) => PLAN.BANDS[c.band] && [c.x, c.z, c.tx, c.tz, c.nx, c.nz, c.w, c.l, c.seed].every(Number.isFinite) && Math.abs(Math.hypot(c.tx, c.tz) - 1) < 1e-6));
const outside = [];
for (const Z of reefZones) for (const c of PLAN.ZONES[Z.id].cells()) if (PLAN.zoneDist(Z, c.x, c.z) > 60) outside.push(c.id);
ok('every cell lies in its zone (its centre within 60 m of the edge)', !outside.length, outside.slice(0, 5).join(' '));
const CARIB = ['elkhorn', 'pillar', 'vase', 'rope'];
ok('the chain grows only kit kinds, none of the Caribbean-only ones, each with a colour', PLAN.KINDS.every((k) => C.CORAL_KINDS[k] && !CARIB.includes(k) && PLAN.PALETTE[k]?.length) &&
  PLAN.ZONATION.every(([, W]) => Object.keys(W).every((k) => PLAN.KINDS.includes(k))) && Object.values(PLAN.BANDS).every((B) => [B.mul, B.add].every((M) => !M || Object.keys(M).every((k) => PLAN.KINDS.includes(k)))));
const imp = importsOf('regions/coral/reefs.js');
ok('reefs.js imports no home-bound module, and is in the module table (global)', imp.every((t) => MODULES[t] && MODULES[t][0] !== 'home-bound') && MODULES['regions/coral/reefs.js']?.[0] === 'global', imp.join(', '));
ok('corals.js reaches the plan only by a dynamic import (it is not loaded at home)', !/^import[^\n]*regions\/coral/m.test(readFileSync(join(ROOT, 'corals.js'), 'utf8')));

// ---- 3. the hook -----------------------------------------------------------------------------------------------------------------
const mods = {}; for (const I of P.atlas.islands) mods[I.kind] = await P.kinds[I.kind]();
const F = createField({ kinds: mods, islands: P.atlas.islands, seabed: P.seabed, zones: P.atlas.zones, mods: false });
const groundAt = F.groundAt, world = { groundAt };
R.setRegion(TEST);
ok('in a region without a reef plan (the proving ground) its reef zones get none', R.zones().filter((Z) => Z.kind === 'reef').every((Z) => C.regionReefFor(Z, { groundAt: () => -10, parent: null }) === null));
R.setRegion(P);
await C.loadRegionReefs('coral');
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(55, 16 / 9, 0.3, 3000);
const reefSites = createReefSites({ scene, world, ocean: null, camera });
const handles = R.zones().map((Z) => [Z, reefSites.buildReefFor(Z)]);
ok('the zones.js hook gives every reef zone of the chain a reef (reef-life.js -> reef.js -> corals.js)', handles.filter(([Z]) => Z.kind === 'reef').every(([, h]) => h && h.object && h.reef?.regionReef));
ok('and declines the zones of other kinds (the deep blue, the steamer ground)', handles.filter(([Z]) => Z.kind !== 'reef').every(([, h]) => h === null));
for (const [, h] of handles) h?.dispose();

// ---- 4. the views ----------------------------------------------------------------------------------------------------------------
const RW = P.atlas.islands.find((I) => I.kind === 'ringatoll');
const gate = PLAN.ZONES['coral-ringwater-reef'].sites().find((s) => s.id === 'the-gate');
const lag = (() => {   // a coral head in the lagoon: the highest ground within 300 m of the lagoon's first site
  const s0 = PLAN.ZONES['coral-ringwater-reef'].sites().find((s) => s.id === 'lagoon-1'); let best = { x: s0.x, z: s0.z, y: -1e9 };
  for (let x = -300; x <= 300; x += 25) for (let z = -300; z <= 300; z += 25) { const g = groundAt(s0.x + x, s0.z + z); if (g > best.y && g < -4) best = { x: s0.x + x, z: s0.z + z, y: g }; }
  return best;
})();
ok(`the lagoon has coral heads (one at ${lag.y.toFixed(1)} m)`, lag.y > -14);
const wx = LY.crestX(800);
const VIEWS = [
  { id: 'the wall dive (30 m out from the face at 50 m)', pos: [wx + 300, -50, 800], look: [wx + 250, -62, 812], wall: true },
  { id: 'the wall from the helm', pos: [wx + 260, 3, 760], look: [wx + 230, -25, 820] },
  { id: 'the Long Reef crest at the helm', pos: [LY.crestX(0) - 60, 3, 0], look: [LY.crestX(60) - 20, -6, 60], dry: true },
  { id: 'a lagoon head', pos: [lag.x, -10, lag.z], look: [lag.x + 30, -18, lag.z + 20] },
  { id: 'the Gate', pos: [gate.x, -12, gate.z], look: [gate.x - 30, -16, gate.z + 10] },
];
const views = QUICK ? VIEWS.slice(0, 1) : VIEWS;
function buildView(V, ctx = {}) {
  camera.position.set(...V.pos); camera.lookAt(...V.look); camera.updateMatrixWorld();
  const root = new THREE.Group(); scene.add(root);
  const reefs = reefZones.map((Z) => C.regionReefFor(Z, { groundAt, parent: root, budgetMs: 3, ...ctx }));
  const focus = { x: V.pos[0], z: V.pos[2] };
  let frames = 0, worst = 0;
  for (; frames < 4000; frames++) {
    frameBudget.begin(); const t0 = performance.now();
    for (const r of reefs) r.update(1 / 60, focus, camera);
    if (frames) worst = Math.max(worst, performance.now() - t0);
    if (frames > 2 && reefs.every((r) => !r.stats.building && !r.stats.pending)) break;
  }
  for (const r of reefs) r.update(1 / 60, focus, camera);
  return { reefs, root, frames, worst };
}
function count(reefs) {
  let calls = 0, tris = 0, inst = 0;
  for (const r of reefs) for (const m of r.drawn()) { calls++; inst += m.count; tris += m.count * m.geometry.attributes.position.count / 3; }
  return { calls, tris, inst };
}
const _m = new THREE.Matrix4(), _p = new THREE.Vector3();
let wallKeep = null;
for (const V of views) {
  const { reefs, root, frames, worst } = buildView(V);
  const n = count(reefs), st = reefs.map((r) => r.stats), steps = st.reduce((a, s) => a + s.steps, 0), slow = st.flatMap((s) => s.slow ?? []).filter((w) => !w.startsWith('kit'));
  const far = st.reduce((a, s) => a + s.far, 0), near = st.reduce((a, s) => a + s.near, 0);
  console.log(`${V.id}: ${frames} frames, ${far} cells far and ${near} near, ${steps} build steps (worst frame ${worst.toFixed(1)} ms; steps over 4 ms: ${slow.join(', ') || 'none'})`);
  console.log(`   drawn: ${n.calls} calls, ${Math.round(n.tris / 1000)} k triangles, ${n.inst} instances`);
  ok(`${V.id}: the dressing builds (cells near and far)`, far > 0 && near > 0);
  ok(`${V.id}: within the dressing's share of the coral budget (${SHARE.tris / 1e6} M triangles, ${SHARE.calls} calls; the region's whole view: ${BUDGET.tris / 1e6} M, ${BUDGET.calls})`, n.tris <= SHARE.tris && n.calls <= SHARE.calls, `${n.calls} calls, ${Math.round(n.tris)} triangles`);
  ok(`${V.id}: built through the ledger in small steps (under 5 % of ${steps} steps over 4 ms, kit kinds aside)`, slow.length <= Math.max(2, steps * 0.05), slow.join(', '));
  let wet = 0, dry = 0;
  for (const r of reefs) for (const m of r.drawn()) for (let i = 0; i < m.count; i++) { m.getMatrixAt(i, _m); _p.setFromMatrixPosition(_m); if (_p.y > -0.3) dry++; else wet++; }
  ok(`${V.id}: nothing stands out of the water`, dry === 0 && wet > 0, `${dry} of ${wet + dry} above -0.3 m`);
  if (V.wall) { wallKeep = { reefs, root, n }; continue; }
  for (const r of reefs) r.dispose(); scene.remove(root);
}

// the wall dive in detail
if (wallKeep) {
  const wall = wallKeep.reefs[reefZones.findIndex((Z) => Z.id === 'coral-wall')], V = VIEWS[0];
  camera.position.set(...V.pos); camera.lookAt(...V.look); camera.updateMatrixWorld();   // (the other views moved the camera)
  for (const r of wallKeep.reefs) r.update(1 / 60, { x: V.pos[0], z: V.pos[2] }, camera);
  const rows = wall._cells().filter((c) => c.tier === 2 && c.band === 'edge');
  const out = rows.reduce((a, c) => a + c.outcrops, 0), ovh = rows.reduce((a, c) => a + c.overhangs, 0), fans = rows.reduce((a, c) => a + (c.kinds.fan ?? 0) + (c.kinds.black ?? 0), 0), cups = rows.reduce((a, c) => a + (c.kinds.cup ?? 0), 0);
  console.log(`the Blue Edge near the diver: ${rows.length} cells, ${out} outcrops, ${ovh} overhangs, ${fans} sea fans and black coral, ${cups} sun corals`);
  ok('the wall has rock outcrops, overhangs with sun corals under them, and giant sea fans on the face', rows.length >= 3 && out >= rows.length * 6 && ovh >= rows.length * 2 && fans >= rows.length * 8 && cups >= ovh * 4);
  // the face reads from 30 m out: what is drawn in the view's frustum down the face (40 to 130 m), by kind
  camera.updateMatrixWorld(); const fr = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  const seen = { rock: 0, lump: 0, coral: 0 };
  for (const r of wallKeep.reefs) for (const m of r.drawn()) for (let i = 0; i < m.count; i++) {
    m.getMatrixAt(i, _m); _p.setFromMatrixPosition(_m); if (_p.y > -38 || _p.y < -130 || !fr.containsPoint(_p)) continue;
    seen[/-rock-/.test(m.name) ? 'rock' : /-lump-/.test(m.name) ? 'lump' : 'coral']++;
  }
  console.log(`the face in view (40 to 130 m): ${seen.rock} rocks, ${seen.lump} coral colour patches, ${seen.coral} colonies`);
  ok('the wall reads as a wall from 30 m out: rock, coral colour and colonies drawn down the face in view', seen.rock >= 25 && seen.lump >= 150 && seen.coral >= 150, JSON.stringify(seen));
  // a diver swimming into an outcrop is pushed out
  const o = wall._outcrop();
  const p = new THREE.Vector3(o.x + 0.3, o.y + 0.2, o.z - 0.1), hit = wall.collide(p, 0.45);
  ok('a diver is pushed out of an outcrop', !!o && hit && Math.hypot(p.x - o.x, p.y - o.y, p.z - o.z) >= o.r + 0.4);
  ok('solidTop stands over an outcrop', wall.solidTop(o.x, o.z, groundAt(o.x, o.z)) > groundAt(o.x, o.z));
  for (const r of wallKeep.reefs) r.dispose(); scene.remove(wallKeep.root);
}

// ---- 5. reef life ----------------------------------------------------------------------------------------------------------------
// The plan's own dive sites are on, with reef-life.js's Indo-Pacific profiles. A site loads with anchors from its built coral. Either way task 2.2's own life sites (life.js stations and lagoons) come
// through the same zone handle as the coral: at Manta Rock both the dressing and the cleaning station build.
{
  // (Changed when the Indo-Pacific profiles came: the sites are on, and what is checked is what the switch was off for.)
  const themes = new Set(Object.values(PLAN.ZONES).flatMap((Z) => Z.sites().map((x) => x.theme)));
  ok('the plan hands its dive sites to reef-life.js with the Indo-Pacific profiles alone', PLAN.REEF_LIFE === true && [...themes].every((t) => t.startsWith('indo-')), [...themes].join(', '));
  const { createReefLife } = await import('../../reef-life.js'), { livesHere } = await import('../../sealife.js');
  const site = PLAN.ZONES['coral-longreef'].sites()[0], y = groundAt(site.x, site.z), g = new THREE.Group();
  const L = createReefLife({ scene: g, world, ocean: null, camera, anchors: { heads: [0, 1, 2, 3].map((i) => ({ x: site.x + i * 9, y: y + 1, z: site.z, r: 2.5 })), sand: [{ x: site.x, z: site.z + 12, r: 4 }] }, profile: site.theme, centre: site });
  const t = L.systems.swarms.tally(), bad = Object.keys(t).filter((id) => !livesHere(id));
  ok('every shoal at such a site is a species of the chain (no Caribbean reef fish)', Object.keys(t).length === 7 && !bad.length, JSON.stringify(t) + ' ' + bad.join());
  L.dispose();
}
{
  const site = PLAN.ZONES['coral-wall'].sites().find((s) => Math.abs(s.z - 800) < 500) ?? PLAN.ZONES['coral-wall'].sites()[0];
  const Z = reefZones.find((q) => q.id === 'coral-wall'), root = new THREE.Group(), loaded = [];
  const r = C.createRegionReef(Z, { groundAt, parent: root, budgetMs: 3 }, { ...PLAN, REEF_LIFE: true });
  r.onLoad((s) => loaded.push(s));
  const gy = groundAt(site.x, site.z);
  camera.position.set(site.x + 20, gy + 8, site.z); camera.lookAt(site.x, gy, site.z); camera.updateMatrixWorld();
  let f = 0; for (; f < 3000 && !loaded.length; f++) { frameBudget.begin(); r.update(1 / 60, { x: site.x, z: site.z }, camera); }
  const L = loaded[0];
  console.log(`with REEF_LIFE on, ${site.id} loads after ${f} frames: ${L ? Object.entries(L.anchors).map(([k, v]) => k + ' ' + v.length).join(', ') : 'nothing'}`);
  ok('with REEF_LIFE on, a Blue Edge site loads once its coral is built, with heads, ledges and caves for reef life', !!L && L.id === site.id && L.regionReef && L.anchors.heads.length > 0 && L.anchors.ledges.length > 0 && L.anchors.caves.length > 0);
  r.dispose();
}
{
  const RS = createReefSites({ scene, world, ocean: null, camera, budgetMs: 3 });
  const ringZone = reefZones.find((Z) => Z.id === 'coral-ringwater-reef'), h = RS.buildReefFor(ringZone); scene.add(h.object);
  const st = R.life()?.stations?.[0];
  if (st) {
    camera.position.set(st.x + 15, -8, st.z); camera.lookAt(st.x, -14, st.z); camera.updateMatrixWorld();
    for (let f = 0; f < 3000 && !RS.regionSites().length; f++) { frameBudget.begin(); h.update(1 / 60, f / 60, { x: st.x, z: st.z }); }
    for (let f = 0; f < 200; f++) { frameBudget.begin(); h.update(1 / 60, f / 60, { x: st.x, z: st.z }); }
    const live = RS.regionSites(), m = h.reef.measure();
    console.log(`Manta Rock through the hook: coral ${m.items} instances; region life sites ${live.map((q) => q.id + ' ' + JSON.stringify({ mantas: q.counts.mantas, swarmFish: q.counts.swarmFish })).join(', ')}`);
    ok('at Manta Rock the zone handle builds both the coral dressing and task 2.2\'s cleaning station (mantas, no reef-fish swarms)', h.reef.regionReef && m.items > 0 && live.some((q) => q.kind === 'station' && q.counts.mantas > 0) && RS.sites().every((q) => !q.life));
  } else ok('the chain\'s life table has a station (task 2.2)', false);
  h.dispose(); scene.remove(h.object);
  ok('dispose frees the zone (nothing left drawn, the region life gone too)', !h.object.children.some((o) => o.children?.length) && RS.regionSites().length === 0);
}

// ---- 6. the same reef on every visit --------------------------------------------------------------------------------------------
{
  const V = VIEWS[0], hashOf = () => {
    const { reefs, root } = buildView(V), rows = [];   // every drawn instance, rounded, in a sorted list (the build order may differ)
    for (const r of reefs) for (const m of r.drawn()) { const a = m.instanceMatrix.array; for (let i = 0; i < m.count; i++) rows.push(m.name + Array.from(a.subarray(i * 16, i * 16 + 16), (v) => Math.round(v * 100)).join(',')); }
    for (const r of reefs) r.dispose(); scene.remove(root);
    rows.sort(); let h = 2166136261 >>> 0; for (const t of rows) for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619) >>> 0;
    return h.toString(16) + ':' + rows.length;
  };
  const a = hashOf(), b = hashOf();
  ok(`the wall builds the same on a second visit (${a})`, a === b, b);
}

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exitCode = fails ? 1 : 0;
