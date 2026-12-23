// The plant layers of the far regions and the bare home islands (Phase 14, islands review I-02, I-03, I-14, I-17, I-19). Node only:
//   node --import ./tests/zone/on-index.mjs tests/flora/regions-node.mjs [island,...]
// Checks:
//  1. the new plants (flora.js buttonwood, turkscap, sprout; flora-cold.js birch, heather, crowberry, thrift, bog cotton, lichen) build,
//     stay inside their triangle allowance, have a lighter far look-alike, and the small ones a draw distance (farD);
//  2. lod.js lodSplit's farD: an instance past it is drawn by neither set, one inside it by the near or the far set;
//  3. every island with new layers builds with them, through the frame ledger as world.js drives it, and:
//     (flora.js's own steps, those ending at its 'flora' yields, are under 30 ms)
//     - each layer places most of what it asks for, and the features (Gullhaven's pond and wall, Whalebone's pond) are there;
//     - nothing a layer placed floats (base more than 8 cm over the ground at its middle) or is swallowed (the ground in its
//       footprint above its base by more than 60% of a tree's height, 100% of a bush's, 160% of ground cover's), and a lichen crust
//       lies on the ground (within 12 cm);
//     - nothing a layer placed stands on built ground: the island's own keep-out (K.floraClear: a town, a village, a trail, the
//       story's cairns and stones), its walls (K.boxes), walks (K.walk), within 10 m of a dock, or on a trail;
//     - no Caribbean plant in the north and no northern one in the warm seas;
//     - what the new sets draw from a set viewpoint (each island's landing or town, the far sets re-packed by lodSplit as the game
//       does) stays under a triangle allowance, and each island adds at most six instanced sets;
//     - nothing grows on islandsC's new landforms: the Gate's palm islet, Stillwater Rock's zawn, the Lantern Cays' low-water bar;
//     - a far-region island's near group, plants and all, draws under its 250000-triangle cap (Longfjord printed only);
//  4. the Tangle Isles' ground under the mangroves is mud and olive, not lawn green (I-17).
import '../cputime.mjs';   // step times are this thread's processor time, not the wall clock of a shared machine
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const THREE = await import('three');
const S = await import('../../shore.js');
let SNAP0 = null; S.onFinishIsland(function* pre(K) { SNAP0 = new Map([...K.sc.items].map(([k, l]) => [k, l.length])); });   // before flora.js's hook
const F = await import('../../flora.js');
const FC = await import('../../flora-cold.js');
const T = await import('../../trails.js');
const { lodSplit, frameBudget } = await import('../../lod.js');
const { makeToonMaterial } = await import('../../shared.js');
const { mulberry } = await import('../../islands/common.js');
const { ISLANDS } = await import('../../atlas.js');
let K = null, SNAP1 = null; S.onFinishIsland(function* post(k) { K = k; SNAP0 = k.floraFrom || SNAP0; SNAP1 = new Map([...k.sc.items].map(([a, l]) => [a, l.slice()])); });   // after it (flora.js K.floraFrom: what the island placed itself, after its swaps)

let bad = 0; const fail = (m) => { console.log('  FAIL ' + m); bad++; };
const only = (process.argv[2] || '').split(',').filter(Boolean);

// 1. the plants
console.log('new plants');
const NEW = { buttonwood: 300, turkscap: 300, sprout: 80, birch: 360, heather: 220, crowberry: 220, thrift: 180, bogcotton: 170, lichen: 60 };
const ALL = { ...F.PLANTS, ...FC.COLD_PLANTS };
for (const [key, max] of Object.entries(NEW)) {
  const P = ALL[key]; if (!P) { fail(`${key}: not in the plant tables`); continue; }
  const g = S.libGeo(key).geo, tris = g.attributes.position.count / 3, lod = P[3] ? P[3]() : null, lt = lod ? lod.attributes.position.count / 3 : 0;
  if (tris > max) fail(`${key}: ${tris} triangles (allowance ${max})`);
  if (!lod || lt >= tris * 0.75) fail(`${key}: far look-alike ${lt} triangles is not lighter than ${tris}`);
  if (P[1] === 'leaf' && (!g.attributes.aLf || !g.attributes.aSway)) fail(`${key}: leaf attributes missing`);
  const f = S.footOf(key); if (!(f.r > 0) || !(f.top > f.y0)) fail(`${key}: footprint ${JSON.stringify(f)}`);
  if (P[4] !== 'tree' && !(P[5] > 0 && P[5] < 1000)) fail(`${key}: a small plant with no draw distance (farD ${P[5]})`);
  console.log(`  ${key.padEnd(11)} ${String(tris).padStart(4)} tris, far ${lt}, ${f.kind}, ${(f.top - f.y0).toFixed(2)} m tall${P[5] ? `, drawn to ${P[5]} m` : ''}`);
}
for (const k of Object.keys(FC.COLD_PLANTS)) if (F.PLANTS[k]) fail(`${k}: in both plant tables`);

// 2. lodSplit farD
console.log('lodSplit farD');
{
  const m = new THREE.Matrix4();
  const make = () => { const im = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 4); [0, 150, 250, 400].forEach((x, i) => im.setMatrixAt(i, m.makeTranslation(x, 0, 0))); return im; };
  const im = make(), sp = lodSplit(im, new THREE.BoxGeometry(), { nearD: 170, farD: 300 }); sp.update({ x: 0, z: 0 });
  if (im.count !== 2 || sp.mesh.count !== 1) fail(`near ${im.count} (want 2), far ${sp.mesh.count} (want 1): the one at 400 m should be dropped`);
  sp.update({ x: 500, z: 0 });   // now 500, 350, 250 and 100 m off: one near, one far, two past farD
  if (im.count !== 1 || sp.mesh.count !== 1) fail(`after moving: near ${im.count} (want 1), far ${sp.mesh.count} (want 1)`);
  const im2 = make(), sp2 = lodSplit(im2, new THREE.BoxGeometry(), { nearD: 170 }); sp2.update({ x: 0, z: 0 });
  if (im2.count + sp2.mesh.count !== 4) fail('without farD every instance is drawn');
}

// 3. the islands
const regions = { coral: (await import('../../regions/coral/region.js')).default, north: (await import('../../regions/north/region.js')).default };
const CARIB = new Set(Object.keys(F.PLANTS)), COLD = new Set(Object.keys(FC.COLD_PLANTS));
// the triangle allowance (what the new sets draw from the viewpoint) and the viewpoint: a landing, the town, the village
const VIEW = {
  cliffs: { tris: 60000, at: (K) => K.anchors.townSite }, kelprock: { tris: 30000, at: (K) => K.I }, whalebone: { tris: 60000, at: (K) => K.anchors.jetty || K.I },   // (since her hollows were cut, more of the sea grapes stand by the jetty; the island as a whole draws less than it did)
 
  volcano: { tris: 110000, at: (K) => K.I }, cays: { tris: Infinity, at: (K) => K.I }, 'coral-ringwater': { tris: 140000, at: (K) => K.anchors.village }, 'coral-shearwater': { tris: 120000, at: (K) => K.anchors.spring },
  'north-longfjord': { tris: 110000, at: (K) => K.anchors.town }, 'north-skerries': { tris: 50000, at: (K) => K.anchors.stack },
};
const jobs = [];
for (const id of ['cliffs', 'kelprock', 'whalebone', 'volcano', 'cays']) { const I = ISLANDS.find((i) => i.id === id); jobs.push({ I, load: () => import(`../../islands/${I.kind}.js`), ground: null }); }
for (const P of Object.values(regions)) for (const I of P.atlas.islands) if (F.LAYERS[I.id]) jobs.push({ I, load: P.kinds[I.kind], sea: P.seabed, region: P.id });
for (const { I, load, sea, region } of jobs) {
  if (only.length && !only.includes(I.id)) continue;
  const M = await load(), shp = M.shape(I);
  const groundAt = (x, z) => shp.height(x, z) ?? (sea ? sea(x, z) : -40);
  const ctx = { groundAt, makeToonMaterial, THREE, rng: mulberry((I.seed || 1) * 7919 + 13), shore: S, budget: { ms: 6, farTris: 4000, nearTris: 250000 }, obstacles: null };
  const it = M.build(I, ctx); let res = null, worst = 0, steps = 0, long = 0; const longAt = [];
  for (let fr = 0; !res && fr < 60000; fr++) {   // as world.js: a 3 ms slice of the frame ledger a frame
    frameBudget.begin(); const ms = frameBudget.take('islands', 3, true), f0 = performance.now();
    while (performance.now() - f0 < ms) { const c0 = performance.now(), s = it.next(), cm = performance.now() - c0; steps++; worst = Math.max(worst, cm); if (cm >= 30) { longAt.push(`${s.value ?? 'a step'} ${cm.toFixed(0)} ms`); if (String(s.value).startsWith('flora')) long++; } if (s.done) { res = s.value; break; } }
    frameBudget.spend('islands');
  }
  if (!res) { fail(`${I.id}: did not build`); continue; }
  // (only the steps that end at one of flora.js's own yields are its: the island's own build is its generator's test, and this
  // machine's load moves the rest)
  if (long) fail(`${I.id}: ${long} of flora.js's build steps took 30 ms or more (${longAt.join(', ')})`);
  else if (longAt.length) console.log(`  (steps of 30 ms or more in the island's own build: ${longAt.join(', ')})`);
  const H = K.H, trails = T.LIVE.get(I.id) || [], layers = F.LAYERS[I.id];
  // what the layers added: every instance past the length a key had before flora.js's hook
  const added = new Map(); for (const [k, l] of SNAP1) { const from = (SNAP0.get(k) || 0); if (l.length > from) added.set(k, l.slice(from)); }
  const want = new Map(); for (const L of layers) if (L.key && !L.feature) want.set(L.key, (want.get(L.key) || 0) + L.n);
  let line = `${I.id}: ${steps} steps, worst ${worst.toFixed(1)} ms |`;
  for (const [k, n] of want) {
    const got = (added.get(k)?.length || 0) / 13; line += ` ${k} ${got}/${n}`;
    if (got < n * (n <= 30 ? 0.3 : 0.45)) fail(`${I.id} ${k}: only ${got} of ${n} placed`);
  }
  if (K.anchors.ponds) line += ` pond ${K.anchors.ponds.length}`;
  console.log(line);
  for (const L of layers) if (L.feature && (I.id === 'cliffs' || I.id === 'whalebone')) {
    if (L.feature === 'pond' && !(K.anchors.ponds || []).length) fail(`${I.id}: no pond`);
    if (L.feature === 'wall' && I.id === 'cliffs' && ((added.get('limeB')?.length || 0) / 13) < 40) fail(`${I.id}: no field wall`);
  }
  // keep off islandsC's new landforms (Phase 14): the Gate's palm islet at Ringwater, Stillwater Rock's zawn and blowhole, the
  // Lantern Cays' bar that dries at low water
  const off = [];
  if (I.id === 'coral-ringwater') { const GI = K.shape.plan?.gateIslet; if (GI) off.push(['the Gate islet', (x, z) => Math.hypot(x - GI.x, z - GI.z) < GI.r * 1.3]); }
  if (I.id === 'kelprock' && shp.zawnAt) {
    const zs = []; for (let a = 0; a <= shp.zawnLen; a += 2) zs.push(shp.zawnAt(a));
    off.push(['the zawn', (x, z) => zs.some(([zx, zz]) => Math.hypot(x - zx, z - zz) < 7)]);
  }
  if (I.id === 'cays' && shp.barE) off.push(['the low-water bar', (x, z) => { const L = shp.local(x, z); return shp.barE(L.u, L.v) < 4 && H(x, z) < 0.7; }]);   // the bar itself, not the cays it joins
  for (const [name, inside] of off) {
    let k = 0; for (const [key, l] of added) for (let i = 0; i < l.length; i += 13) if (inside(l[i], l[i + 2])) { k++; if (k < 4) console.log(`    ${key} on ${name} at (${l[i].toFixed(0)}, ${l[i + 2].toFixed(0)})`); }
    console.log(`  on ${name}: ${k} plants`); if (k) fail(`${I.id}: ${k} plants on ${name}`);
  }
  // on the ground, not on built ground
  let n = 0, float = 0, swallow = 0, built = 0, wrongSea = 0; const ex = [];
  const share = { tree: 0.6, bush: 1.0, cover: 1.6 }, minS = { tree: 0.4, bush: 0.5, cover: 0.8 };
  for (const [key, l] of added) {
    const f = S.footOf(key);
    if (region === 'north' ? CARIB.has(key) : COLD.has(key)) wrongSea += l.length / 13;
    for (let i = 0; i < l.length; i += 13) {
      const x = l[i], y = l[i + 1], z = l[i + 2], s = l[i + 4] * l[i + 6], r = f.r * l[i + 4] * (l[i + 5] + l[i + 7]) * 0.5, base = y + f.y0 * s, hc = H(x, z); n++;
      if (key === 'coconut' || key === 'pool') continue;
      if (f.kind === 'flat') { if (Math.abs(base - hc) > 0.12) { float++; ex.unshift(`${key} at (${x.toFixed(0)}, ${z.toFixed(0)}) ${(base - hc).toFixed(2)} m off the ground`); } }
      else if (share[f.kind]) {
        if (base - hc > 0.08) { float++; ex.push(`${key} at (${x.toFixed(0)}, ${z.toFixed(0)}) ${(base - hc).toFixed(2)} m over the ground`); }
        let hi = hc; for (let a = 0; a < 8; a++) { const g = H(x + Math.sin(a * 0.785) * r, z + Math.cos(a * 0.785) * r); if (g != null && g > hi) hi = g; }
        const hW = (f.top - f.y0) * s; if (hi - base > Math.max(minS[f.kind], share[f.kind] * hW)) { swallow++; ex.push(`${key} at (${x.toFixed(0)}, ${z.toFixed(0)}) ${(hi - base).toFixed(2)} m under the ground`); }
      }
      if (f.kind === 'rock') continue;   // the erratics and the wall's blocks: the island's own clearing, checked as built ground below
      const onBuilt = (K.floraClear && K.floraClear(x, z, 0)) || K.boxes.some((b) => { const dx = x - b.x, dz = z - b.z, c = Math.cos(b.rot || 0), sn = Math.sin(b.rot || 0); return Math.abs(dx * c - dz * sn) < b.hw && Math.abs(dx * sn + dz * c) < b.hd; })
        || K.walk.some((w) => x > w.x0 && x < w.x1 && z > w.z0 && z < w.z1) || K.docks.some((d) => Math.hypot(d.x - x, d.z - z) < 10)
        || trails.some((t) => T.distToTrail(t, x, z) < T.TRAIL.hw);
      if (onBuilt) { built++; ex.push(`${key} at (${x.toFixed(0)}, ${z.toFixed(0)}) on built ground or a trail`); }
    }
  }
  // the walls and erratics are rocks: off built ground too
  for (const k of ['limeB', 'graniteA']) for (const l of [added.get(k) || []]) for (let i = 0; i < l.length; i += 13) if (K.floraClear && K.floraClear(l[i], l[i + 2], 0)) { built++; ex.push(`${k} at (${l[i].toFixed(0)}, ${l[i + 2].toFixed(0)}) on built ground`); }
  if (float > n * 0.01) fail(`${I.id}: ${float} of ${n} float`);
  if (swallow > n * 0.01) fail(`${I.id}: ${swallow} of ${n} are swallowed by the ground`);
  if (built) fail(`${I.id}: ${built} on built ground`);
  if (wrongSea) fail(`${I.id}: ${wrongSea} plants of the wrong sea`);
  if (ex.length && (float > n * 0.01 || swallow > n * 0.01 || built)) console.log('    e.g. ' + ex.slice(0, 5).join('; '));
  // the far regions' cap on the island's near group (250000 triangles; tests/region/coral-islands.mjs and
  // north-islands.mjs count the island's own build at its near models): what the whole group draws, plants and all, with each
  // lodSplit set split at the viewpoint and at the island's middle (the far instances at their far model, none past farD)
  // (Longfjord, some 6 km of fjord, is printed only: its plants are held by the north's view budget in tests/perf/views.mjs)
  const cap = I.id === 'north-longfjord' ? null : 250000; let groupTris = 0;
  for (const at of [VIEW[I.id].at(K) || I, I]) {
    for (const L of res.group.children) if (L.isInstancedMesh && L.userData.lodSplit) L.userData.lodSplit.update({ x: at.x, z: at.z });
    let t = 0; res.group.traverse((o) => { if (!o.isMesh || !o.geometry || !o.visible || o.name.includes('shadow')) return; const g = o.geometry; t += (g.index ? g.index.count : g.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1); });
    groupTris = Math.max(groupTris, t);
  }
  console.log(`  the near group with the plants draws ${Math.round(groupTris)} triangles${region && cap ? ` (cap ${cap})` : ''}`);
  if (region && cap && groupTris >= cap) fail(`${I.id}: the near group with the plants draws ${Math.round(groupTris)} triangles (cap ${cap})`);
  // what the new sets draw from the viewpoint, and how many sets the layers added
  const v = VIEW[I.id], at = v.at(K) || I, newSets = new Set([...added.keys()].filter((k) => !(SNAP0.get(k) > 0)));
  for (const L of res.group.children) if (L.isInstancedMesh && L.userData.lodSplit) L.userData.lodSplit.update({ x: at.x, z: at.z });
  let drawn = 0; const per = {};
  res.group.traverse((o) => { if (!o.isInstancedMesh || o.name.startsWith('isle-shadow') || !o.visible) return; const k = o.name.slice(5).replace(/-far$/, ''); if (!newSets.has(k)) return; const g = o.geometry, t = (g.index ? g.index.count : g.attributes.position.count) / 3 * o.count; drawn += t; per[o.name.slice(5)] = Math.round(t); });
  if (process.env.TW_DETAIL) console.log('   ', JSON.stringify(per));
  console.log(`  ${newSets.size} new sets (${[...newSets].join(', ')}), ${Math.round(drawn)} triangles drawn from the viewpoint (allowance ${v.tris}); ${n} placed: ${float} float, ${swallow} swallowed, ${built} on built ground`);
  if (newSets.size > 6) fail(`${I.id}: ${newSets.size} new instanced sets (at most 6)`);
  if (drawn > v.tris) fail(`${I.id}: ${Math.round(drawn)} triangles drawn by the new sets (allowance ${v.tris})`);
  res.dispose();
}

// 4. the Tangle Isles' ground
console.log('Tangle Isles ground');
if (!only.length || only.includes('mangrove')) {
  const I = ISLANDS.find((i) => i.id === 'mangrove'), shp = (await import('../../islands/mangrove.js')).shape(I), c = new THREE.Color();
  let n = 0, green = 0, gr = 0;
  for (let z = I.z - I.r; z <= I.z + I.r; z += 4) for (let x = I.x - I.r; x <= I.x + I.r; x += 4) {
    const h = shp.height(x, z); if (h == null || h < 0.25 || h > 1.4) continue;
    shp.color(x, z, h, 0.99, c); n++; gr += c.g / Math.max(0.01, c.r); if (c.g > c.r * 1.25 && c.g > c.b * 1.6) green++;
  }
  console.log(`  ${n} points of low ground under the canopy: green over red ${(gr / n).toFixed(2)} on average, ${(green / n * 100).toFixed(0)}% lawn green`);
  if (!n || green / n > 0.12 || gr / n > 1.2) fail('the low ground under the mangroves still reads as lawn');
}
console.log(bad ? `FAIL (${bad})` : 'PASS');
process.exit(bad ? 1 : 0);
