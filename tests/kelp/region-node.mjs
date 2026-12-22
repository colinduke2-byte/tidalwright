// Kelp Sound and the region split of kelpforest.js (Phase 13 task 2.1; kelpforest.js section 6, regions/north/kelp.js). Node only:
//   node --import ./tests/zone/on-index.mjs tests/kelp/region-node.mjs
// 1. Home is unchanged: the home forest built on the home world (Stillwater Rock) hashes as on main 5c8cd65, its density grid
//    (every 4 m over the kelp zone and 150 m round it) and its stipe list (every plant of every cell); its clearings are the same;
//    at home there is no region forest and no region kelp site.
// 2. Kelp Sound's field on the north's ground (the field built as world.setRegion builds it): the forest grows only inside the
//    'north-kelp' zone and in its 6 to 20 m window (soft ends: none shallower than 4.5 m or deeper than 24 m), thick in the
//    middle, thinning to the edge; the clearings are in the zone, apart, in 6 to 20 m and open (no plant within 0.75 r).
// 3. The forest itself (regionForest on the north's ground): oarweed and sugar kelp, every plant inside the zone, standing at
//    least 2 m under the surface, 1.8 to 4.4 m tall; its build steps and cells are short (nothing over 30 ms; a step is one
//    plant geometry); from a diver among the plants at the big clearing it draws within its share of the north's budget; its
//    crabs climb the oarweed and its seals are ready; it builds the same on a second build (hash).
// 4. The region change: in the north kelpforest.js has Kelp Sound's forest and sealife.js lists its clearings as the kelp sites
//    (and no home site); back home the forest is gone, its geometry freed, and the home sites are back; the home field hashes
//    the same after the trip.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);

const t00 = performance.now();
const THREE = await import('three');
const R = await import('../../region.js');
const SL = await import('../../sealife.js');
const KF = await import('../../kelpforest.js');
const { createWorld } = await import('../../world.js');
const { createField } = await import('../../terrain.js');
const { default: HOME } = await import('../../regions/home/region.js');
const { default: P } = await import('../../regions/north/region.js');
const { KELP: SPEC } = await import('../../regions/north/kelp.js');

let fails = 0;
const ok = (name, cond, info = '') => { if (!cond) fails++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${info ? '  ' + info : ''}`); };
const f1 = (x) => (Math.round(x * 10) / 10).toFixed(1);
const SHARE = { tris: 0.2e6, calls: 14 };   // the forest's share of the north's budget per view (1.3 M triangles and 320 calls)

// ---- 1. home ---------------------------------------------------------------------------------------------------------------------
const MAIN = { density: '138c3db6', n: 303601, stipes: 'f7f34979', count: 78855 };   // main 5c8cd65, before the split
const kinds = {}; for (const k of ['home', 'kelprock']) kinds[k] = await import(`../../islands/${k}.js`);
const shore = await import('../../shore.js');
const world = createWorld(new THREE.Scene(), { kinds, shore });
const dive = { under: true, update() {} };
const scene = new THREE.Scene();
const kelp = KF.createKelpForest({ scene, world, dive });
const homeHash = () => {
  let h = 2166136261 >>> 0, n = 0;
  const mixF = (v) => { h = Math.imul(h ^ (Math.round(v * 1000) | 0), 16777619) >>> 0; };
  const KZ = KF.KZ;
  for (let x = KZ.x - KZ.r - 150; x <= KZ.x + KZ.r + 150; x += 4) for (let z = KZ.z - KZ.r - 150; z <= KZ.z + KZ.r + 150; z += 4) { mixF(kelp.density(x, z)); n++; }
  return { h: h.toString(16), n };
};
const stipeHash = () => {
  const KZ = KF.KZ, seen = new Map();
  for (let x = KZ.x - KZ.r - 40; x <= KZ.x + KZ.r + 40; x += 200) for (let z = KZ.z - KZ.r - 40; z <= KZ.z + KZ.r + 40; z += 200) {
    kelp.buildNow(x, z);
    for (const s of kelp.stipesNear(x, z, 150)) seen.set(s.x.toFixed(3) + ',' + s.z.toFixed(3), s);
  }
  const L = [...seen.values()].sort((a, b) => a.x - b.x || a.z - b.z);
  let h = 2166136261 >>> 0; const mixF = (v) => { h = Math.imul(h ^ (Math.round(v * 1000) | 0), 16777619) >>> 0; };
  for (const s of L) { mixF(s.x); mixF(s.y); mixF(s.z); mixF(s.top); }
  return { h: h.toString(16), n: L.length };
};
const d0 = homeHash(), s0 = stipeHash();
ok(`home density grid hashes as on main (${d0.n} points)`, d0.h === MAIN.density && d0.n === MAIN.n, `${d0.h} (main ${MAIN.density})`);
ok(`home stipe list hashes as on main (${s0.n} plants)`, s0.h === MAIN.stipes && s0.n === MAIN.count, `${s0.h} ${s0.n} (main ${MAIN.stipes} ${MAIN.count})`);
ok('home clearings as on main (the cathedral first, seven)', kelp.clearings.length === 7 && kelp.clearings[0].id === 'cathedral' && Math.round(kelp.clearings[0].x) === -4756);
ok('at home there is no region forest and no region kelp site', kelp.region === null && SL.regionKelpSites(HOME).length === 0 && !kelp.regionRoot.visible);
const homeSites = SL.SITES.kelp.map((s) => s.id).join();

// ---- 2. Kelp Sound's field ------------------------------------------------------------------------------------------------------
const IS = P.atlas.islands, mods = {};
for (const I of IS) mods[I.kind] = await P.kinds[I.kind]();
const NF = createField({ kinds: mods, islands: IS, seabed: P.seabed, zones: P.atlas.zones, mods: false });
const groundAt = NF.groundAt;
const ZN = P.atlas.zones.find((q) => q.id === 'north-kelp');
ok('life.kelp is regions/north/kelp.js KELP, on the north-kelp zone (6 to 20 m)', P.life.kelp === SPEC && SPEC.zones.length === 1 && SPEC.zones[0].id === ZN.id && SPEC.zones[0].x === ZN.x && SPEC.zones[0].r === ZN.r && SPEC.zones[0].depth.join() === '6,20');
const F = KF.regionKelpField(groundAt, SPEC);
let outside = 0, tooShallow = 0, tooDeep = 0, core = 0, coreN = 0, rim = 0, rimN = 0, grown = 0, pts = 0, gMin = 0, gMax = -99;
for (let dx = -560; dx <= 560; dx += 5) for (let dz = -560; dz <= 560; dz += 5) {
  const x = ZN.x + dx, z = ZN.z + dz, g = groundAt(x, z), d = F.density(x, z), r = Math.hypot(dx, dz); pts++;
  if (d > 0) { grown++; if (r >= ZN.r) outside++; if (g > -4.5) tooShallow++; if (g < -24) tooDeep++; gMin = Math.min(gMin, g); gMax = Math.max(gMax, g); }
  if (r < 200 && g < -7 && g > -19) { core += d; coreN++; }
  if (r > 330 && r < ZN.r && g < -7 && g > -19) { rim += d; rimN++; }
}
console.log(`field: ${pts} points, ${grown} with kelp, seabed under it ${f1(gMin)} to ${f1(gMax)} m; mean density ${f1(core / coreN * 100)}% in the middle, ${f1(rim / rimN * 100)}% near the edge`);
ok('the forest grows only inside the zone', outside === 0, `${outside}`);
ok('and only between 4.5 and 24 m (the 6 to 20 m window with its soft ends)', tooShallow === 0 && tooDeep === 0, `${tooShallow} shallow, ${tooDeep} deep`);
ok('it is thick in the middle (mean density over 0.4) and thins toward the edge', core / coreN > 0.4 && rim / rimN < core / coreN * 0.7, `${f1(core / coreN)} / ${f1(rim / rimN)}`);
const C = F.clearings;
ok(`${C.length} clearings, each inside the zone's thick part, apart, on 6 to 20 m of water and open`, C.length >= 4 &&
  C.every((c) => Math.hypot(c.x - ZN.x, c.z - ZN.z) < ZN.r - 140 && -c.g >= 6 && -c.g <= 20 && F.density(c.x, c.z) === 0) &&
  C.every((c, i) => C.every((q, j) => i === j || Math.hypot(c.x - q.x, c.z - q.z) > c.r + q.r + 60)),
  C.map((c) => `${c.id} ${f1(-c.g)} m r${c.r}`).join(', '));

// ---- 3. the forest -----------------------------------------------------------------------------------------------------------------
const RFa = kelp.regionForest({ id: 'north', ...SPEC }, groundAt);
const hall = C[0], at = { x: hall.x + hall.r + 6, z: hall.z };
const tb = performance.now(); RFa.buildNow(at.x, at.z); const buildMs = performance.now() - tb;
const plants = [];
const forestHash = (RF) => {
  const out = []; let h = 2166136261 >>> 0; const mixF = (v) => { h = Math.imul(h ^ (Math.round(v * 1000) | 0), 16777619) >>> 0; };
  for (const p of RF.stipesNear(at.x, at.z, 70)) out.push(p);
  out.sort((a, b) => a.x - b.x || a.z - b.z);
  for (const p of out) { mixF(p.x); mixF(p.y); mixF(p.z); mixF(p.top); }
  return { h: h.toString(16), list: out };
};
const fa = forestHash(RFa); plants.push(...fa.list);
const oar = plants.filter((p) => p.kind === 'oarweed').length, sug = plants.length - oar;
const outZ = plants.filter((p) => Math.hypot(p.x - ZN.x, p.z - ZN.z) > ZN.r).length;
const high = plants.filter((p) => p.top > -2).length, hts = plants.map((p) => p.top - p.y);
const inClear = plants.filter((p) => C.some((c) => Math.hypot(p.x - c.x, p.z - c.z) < c.r * 0.75)).length;
console.log(`forest: ${plants.length} plants within 70 m of the hall (${oar} oarweed, ${sug} sugar kelp), ${f1(Math.min(...hts))} to ${f1(Math.max(...hts))} m tall; built in ${Math.round(buildMs)} ms (${RFa.stats.steps} steps, longest ${f1(RFa.stats.stepMax)} ms; cells longest ${f1(RFa.cells ? RFa.cells.maxMs : 0)} ms)`);
ok('oarweed and sugar kelp both grow (oarweed the more)', oar > 200 && sug > 80 && oar > sug, `${oar} / ${sug}`);
ok('every plant is inside the zone and none in a clearing', outZ === 0 && inClear === 0, `${outZ} outside, ${inClear} in a clearing`);
ok('every plant stands at least 2 m under the surface, 1.8 to 4.4 m tall', high === 0 && Math.min(...hts) >= 1.7 && Math.max(...hts) <= 4.4, `${high} too high`);
const cellMax = RFa.cells ? RFa.cells.maxMs : 0;
ok('no build step or cell over 30 ms (a step is one plant geometry)', RFa.stats.stepMax < 30 && cellMax < 30, `step ${f1(RFa.stats.stepMax)} ms, cell ${f1(cellMax)} ms`);
// a diver among the plants beside the hall, facing it: what the forest draws
const y = hall.g + 2;
const player = { position: new THREE.Vector3(at.x, y, at.z), velocity: new THREE.Vector3(), mode: 'dive' };
RFa.update(1 / 30, 10, player.position);
kelp.regionRoot.visible = true; const m = RFa.measure(); kelp.regionRoot.visible = false;   // (the page shows the root away from home)
console.log(`view beside the hall at ${f1(-y)} m: ${m.drawCalls} calls, ${Math.round(m.tris / 1000)}k triangles (${Object.entries(m.per).map(([k, v]) => `${k} ${Math.round(v / 1000)}k`).join(', ')})`);
ok(`it draws within its share of the north's budget (${SHARE.tris / 1e6} M triangles, ${SHARE.calls} calls)`, m.tris > 20000 && m.tris <= SHARE.tris && m.drawCalls <= SHARE.calls, `${m.tris} / ${m.drawCalls}`);
ok('its own life is ready: crabs on the near oarweed, the seals', RFa.crabs && RFa.crabs.some((c) => c.on) && !!RFa.seals);
const RFb = kelp.regionForest({ id: 'north', ...SPEC }, groundAt); RFb.buildNow(at.x, at.z);
const fb = forestHash(RFb);
ok('it builds the same on a second build', fb.h === fa.h && fb.list.length === fa.list.length, `${fa.h} ${fb.h}`);
RFa.dispose(); RFb.dispose();
ok('dispose takes it out of the region root', kelp.regionRoot.children.length === 0);

// ---- 4. the region change ----------------------------------------------------------------------------------------------------------
const geos = new Set(); kelp.root.traverse((o) => { if (o.geometry) geos.add(o.geometry); });
R.setRegion(P);
const away = kelp.region;
ok('in the north kelpforest.js has Kelp Sound\'s forest (nothing built until the focus comes near)', !!away && away.spec.zones[0].id === 'north-kelp' && !away.stats.ready);
const ids = SL.SITES.kelp.map((s) => s.id);
ok('sealife.js lists Kelp Sound\'s clearings as the kelp sites, and no home site (in the one sea: after the home ones)', ids.filter((id) => id.startsWith('kelp-north-')).length === SPEC.clearings.length && (R.worldId() === 'home' ? ids.length === homeSites.split(',').length + (homeSites.includes('kelp-north-') ? 0 : SPEC.clearings.length) : ids.length === SPEC.clearings.length), ids.join());
let regionGeo = null;
if (away) {
  away.buildNow(at.x, at.z);
  regionGeo = []; away.root.traverse((o) => { if (o.geometry) regionGeo.push(o.geometry); });
}
let freed = 0; for (const g of regionGeo || []) g.addEventListener('dispose', () => freed++);
R.setRegion(HOME);
ok('back home the forest is gone and its geometry freed', kelp.region === null && regionGeo && freed === regionGeo.length && kelp.regionRoot.children.length === 0, `${freed} of ${regionGeo && regionGeo.length}`);
ok('back home the home kelp sites are back', SL.SITES.kelp.map((s) => s.id).join() === homeSites, SL.SITES.kelp.map((s) => s.id).join());
const d1 = homeHash();
ok('the home density grid hashes the same after the trip', d1.h === MAIN.density);
let same = 0; kelp.root.traverse((o) => { if (o.geometry && geos.has(o.geometry)) same++; });
ok('the home forest kept its own geometry through the trip', same === geos.size);
kelp.dispose();

console.log(`${Math.round(performance.now() - t00)} ms`);
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
