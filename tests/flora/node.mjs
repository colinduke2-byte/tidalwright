// Plants and trails without a browser (Phase 8, plants): node --import ./tests/zone/on-index.mjs tests/flora/node.mjs [island,...]
// Checks:
//  1. every Caribbean plant (flora.js PLANTS) builds, carries the leaf attributes, stays inside its triangle allowance, and its far
//     look-alike is lighter; the leaf atlas holds the new cells inside its bounds; the wind uniform's default is the old look;
//  2. Driftwood Key's keep-clear list (veg-kit.js HOME_CLEAR) covers every building plot of home.js PLOTS, the claim post, every
//     settler plot (settlers.js, at its biggest house) and the carving stones on the Key (carvings.js);
//  3. minutesOnFoot follows Naismith; findPath keeps to its grade limit (it zigzags up a steep hill) and never crosses a wall;
//  4. every island builds with the plant layers and trails: the expected trails exist, run over land the trail may use, climb no
//     steeper than the steepest grade allowed between samples, and their corridor is clear of ground cover and shrubs; the new plants
//     stay inside their height bands and off docks and walks; no gorse, heath or pine is left (SWAP); manchineel has its warning posts.
import * as THREE from 'three';
import * as S from '../../shore.js';
import * as F from '../../flora.js';
import * as T from '../../trails.js';
import { CELLS, FOLIAGE_WIND } from '../../foliage.js';
import { HOME_CLEAR } from '../../veg-kit.js';
import { PLOTS as SETTLER_PLOTS, SIZE_DIM } from '../../settlers.js';
import { CARVINGS } from '../../carvings.js';
import { PLOTS, CLAIM } from '../../home.js';
import { ISLANDS } from '../../atlas.js';
import { makeToonMaterial } from '../../shared.js';
import { mulberry } from '../../islands/common.js';
import { GROUND_WAYS as WAYS, WAYS_LOOK } from '../../ground-ways.js';

let bad = 0; const fail = (m) => { console.log('  FAIL ' + m); bad++; };
const only = (process.argv[2] || '').split(',').filter(Boolean);

// 1. the plants
console.log('plants');
const MAXT = { seagrape: 520, manchineel: 760, blackmangrove: 420, pneumato: 220, glory: 260, purslane: 140, naupaka: 420, gumbo: 380, treefern: 420, heliconia: 300, bayrum: 460, canopy: 560, dryscrub: 320 };
for (const key of Object.keys(F.PLANTS)) {
  const e = S.libGeo(key), g = e.geo, tris = g.attributes.position.count / 3;
  const lod = F.PLANTS[key][3] ? F.PLANTS[key][3]() : null, lt = lod ? lod.attributes.position.count / 3 : 0;
  const leafy = F.PLANTS[key][1] === 'leaf';
  if (leafy && (!g.attributes.aLf || !g.attributes.aSway)) fail(`${key}: leaf attributes missing`);
  if (tris > (MAXT[key] ?? 400)) fail(`${key}: ${tris} triangles (allowance ${MAXT[key]})`);
  if (lod && lt >= tris * 0.75) fail(`${key}: far look-alike ${lt} triangles is not lighter than ${tris}`);
  const f = S.footOf(key); if (!(f.r > 0) || !(f.top > f.y0)) fail(`${key}: footprint ${JSON.stringify(f)}`);
  // the far look-alike is the same plant: about as big, standing in the same place, about the same colour; and every trunk goes into the ground
  const bounds = (q) => { const p = q.attributes.position, c = q.attributes.color, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], m = [0, 0, 0]; let w = 0;
    for (let i = 0; i < p.count; i += 3) { const v = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(p, i + k)), a = v[1].clone().sub(v[0]).cross(v[2].clone().sub(v[0])).length(); w += a; for (const e of v) e.toArray().forEach((x, k) => { lo[k] = Math.min(lo[k], x); hi[k] = Math.max(hi[k], x); }); for (let k = 0; k < 3; k++) m[k] += a * (c.array[i * 3 + k] + c.array[i * 3 + 3 + k] + c.array[i * 3 + 6 + k]) / 3; }
    return { lo, hi, m: m.map((x) => x / w) }; };
  if (lod) {
    const a = bounds(g), b = bounds(lod), big = Math.max(...a.hi.map((v, k) => v - a.lo[k]));
    for (let k = 0; k < 3; k++) if (Math.abs(a.lo[k] - b.lo[k]) > big * 0.2 || Math.abs(a.hi[k] - b.hi[k]) > big * 0.2) { fail(`${key}: the far look-alike has another outline (axis ${'xyz'[k]}: ${b.lo[k].toFixed(1)} to ${b.hi[k].toFixed(1)}, near ${a.lo[k].toFixed(1)} to ${a.hi[k].toFixed(1)})`); break; }
    const la = a.m[0] + a.m[1] + a.m[2], lb = b.m[0] + b.m[1] + b.m[2]; if (Math.abs(la - lb) > la * 0.3) fail(`${key}: the far look-alike is ${lb > la ? 'lighter' : 'darker'} (${(lb / la).toFixed(2)})`);
  }
  if (F.PLANTS[key][4] === 'tree' && !(f.y0 < -0.1)) fail(`${key}: its trunk starts at ${f.y0.toFixed(2)} m, not in the ground`);
  console.log(`  ${key.padEnd(14)} ${String(tris).padStart(4)} tris${lod ? `, far ${lt}` : ''}, ${f.kind}, ${(f.top - f.y0).toFixed(1)} m tall`);
}
for (const [k, [x, y, w, h]] of Object.entries(CELLS)) if (x < 0 || y < 0 || x + w > 512 || y + h > 1024) fail(`atlas cell ${k} out of bounds`);
if (FOLIAGE_WIND.value.x !== 0 || FOLIAGE_WIND.value.y !== 0 || FOLIAGE_WIND.value.z !== 1) fail('the wind uniform does not default to the old look (0, 0, 1)');

// 2. Driftwood Key's plots
console.log('home plots');
for (const [id, p] of Object.entries(PLOTS)) {
  const need = Math.hypot(p.w, p.d) / 2;
  if (!HOME_CLEAR.some(([x, z, r]) => Math.hypot(x - p.x, z - p.z) + need <= r + 1.0)) fail(`plot ${id} (${p.x}, ${p.z}) not covered by HOME_CLEAR`);
}
if (!HOME_CLEAR.some(([x, z, r]) => Math.hypot(x - CLAIM.x, z - CLAIM.z) < r)) fail('the claim post is not covered by HOME_CLEAR');
for (const p of SETTLER_PLOTS) {
  const [w, d] = SIZE_DIM[p.max], need = Math.hypot(w, d) / 2;
  if (!HOME_CLEAR.some(([x, z, r]) => Math.hypot(x - p.x, z - p.z) + need <= r + 0.01)) fail(`settler plot ${p.id} (${p.x}, ${p.z}) not covered by HOME_CLEAR`);
}
for (const c of CARVINGS) if (c.from === 'home' && Math.hypot(c.site.x, c.site.z) < 200 && !HOME_CLEAR.some(([x, z, r]) => Math.hypot(x - c.site.x, z - c.site.z) + 1.2 <= r)) fail(`the ${c.name} (${c.site.x}, ${c.site.z}) is not covered by HOME_CLEAR`);

// 3. trail maths
console.log('trail maths');
if (T.minutesOnFoot(1000, 0) !== 12) fail(`1 km on the flat should be 12 min, got ${T.minutesOnFoot(1000, 0)}`);
if (T.minutesOnFoot(2000, 300) !== 55) fail(`2 km with 300 m of climb should be 55 min, got ${T.minutesOnFoot(2000, 300)}`);
if (T.minutesOnFoot(30, 2) !== 1) fail('a short path should be a minute');
{ // a steep cone (grade 0.6) with a wall across one side: the path to the top keeps under the grade limit and off the wall
  const Hc = (x, z) => Math.max(0, 60 - 0.6 * Math.hypot(x, z)), wall = (x, z) => Math.abs(x - 20) < 2 && z > -30 && z < 60;
  const it = T.findPath(Hc, { x: 90, z: 0 }, { x: 0, z: 0 }, (x, z, h) => wall(x, z), null, { grades: [0.3], margin: 40 });
  let r = it.next(); while (!r.done) r = it.next();
  const P = r.value;
  if (!P) fail('findPath found no way up the cone');
  else {
    let worst = 0, len = 0; for (let i = 1; i < P.length; i++) { const d = Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); len += d; if (i > 1 && i < P.length - 1) worst = Math.max(worst, Math.abs(Hc(...P[i]) - Hc(...P[i - 1])) / d); }
    if (worst > 0.31) fail(`findPath climbs at ${worst.toFixed(2)} (limit 0.3)`);
    if (P.some(([x, z]) => wall(x, z))) fail('findPath crosses the wall');
    if (len < 140) fail(`findPath went straight up (${len.toFixed(0)} m): no switchbacks`);
    console.log(`  cone: ${P.length} cells, ${len.toFixed(0)} m to climb 60 m, steepest ${worst.toFixed(2)}`);
  }
}

// 4. the islands
const EXPECT = { atoll: ['lagoon-rim'], mangrove: ['root-walk'], volcano: ['ravine-steps'], whalebone: ['windward-rise'], cliffs: ['quay-cliff'], cays: [], kelprock: [] };
const NEW = new Set(Object.keys(F.PLANTS));
/** The old band mesh (GROUND_WAYS.on false) still faces up: a band wound the other way is culled and never shows; a few slivers folded
 *  inside the tightest hairpins, under 1 % of the band, are allowed. */
function bandFacesUp(id, group) {
  let bands = 0;
  group.traverse((o) => {
    if (o.name !== 'isle-trail' || !o.geometry) return; bands++;
    const p = o.geometry.attributes.position.array; let down = 0;
    for (let i = 0; i < p.length; i += 9) { const ax = p[i + 3] - p[i], az = p[i + 5] - p[i + 2], bx = p[i + 6] - p[i], bz = p[i + 8] - p[i + 2]; if (az * bx - ax * bz < -1e-9) down++; }
    if (down > p.length / 9 * 0.01) fail(`${id}: ${down} of ${p.length / 9} trail band triangles face down`);
  });
  if (!bands) fail(`${id}: no band with the ground's ways switched off`);
}
for (const id of Object.keys(EXPECT)) {
  if (only.length && !only.includes(id)) continue;
  const I = ISLANDS.find((i) => i.id === id), mod = await import(`../../islands/${I.kind}.js`);
  let K = null, SNAP = null; const grab = function* (k) { K = k; SNAP = new Map([...k.sc.items].map(([a, l]) => [a, l.slice()])); }; S.onFinishIsland(grab);   // runs after flora's hook: sees the finished scatter
  const ctx = { makeToonMaterial, THREE, groundAt: null, rng: mulberry(I.seed * 7919 + 13), shore: S, budget: { ms: 6 } };
  const t0 = performance.now(), res = S.runToEnd(mod.build(I, ctx)), ms = performance.now() - t0;
  const H = K.H, trails = T.LIVE.get(id) || [], counts = {};
  res.group.traverse((o) => { if (o.isInstancedMesh && NEW.has(o.name.slice(5).replace('-far', ''))) counts[o.name.slice(5).replace('-far', '')] = (counts[o.name.slice(5).replace('-far', '')] || 0) + o.count; });
  console.log(`${id}: ${ms.toFixed(0)} ms, ${JSON.stringify(counts)}`);
  // the trodden ways are the ground's own (ground-ways.js): no band mesh is laid over it, and the map the shader reads has the whole
  // length of the trail inside the path's edge and the ground 2 m to its side outside it. A boardwalk and Gullhaven's lane have none.
  res.group.traverse((o) => { if (o.name === 'isle-trail' || o.name === 'isle-footpaths') fail(`${id}: a ${o.name} mesh is laid over the ground`); });
  const trod = trails.filter((t) => t.def.surface !== 'boards' && t.def.ends !== 'gull');
  WAYS.release(); if (trod.length) WAYS.pick(trod[0].pts[0][0], trod[0].pts[0][1], true);
  const M = WAYS.live && WAYS.live.id === id ? WAYS.live.M : null;
  if (!!M !== !!trod.length) fail(`${id}: ${trod.length} trodden trails, ${M ? 'a' : 'no'} map of them on the ground`);
  if (M) for (const t of trod) {
    const beside = [...trails, ...(T.FOOTPATHS.get(id) || [])].filter((o) => o !== t);   // the worked land's footpaths meet the trails and run beside them
    const at = (x, z) => M.data[Math.floor((z - M.z0) / M.cell) * M.nx + Math.floor((x - M.x0) / M.cell)] / 255 * (WAYS_LOOK.hi - WAYS_LOOK.lo) + WAYS_LOOK.lo; let gaps = 0, wide = 0;
    t.pts.forEach(([x, z], i) => {
      if (at(x, z) > 0) gaps++;
      const q = t.pts[Math.min(t.pts.length - 1, i + 1)], p = t.pts[Math.max(0, i - 1)], dx = q[0] - p[0], dz = q[1] - p[1], l = Math.hypot(dx, dz) || 1;
      for (const s of [-3, 3]) { const u = x - dz / l * s, v = z + dx / l * s; if (T.distToTrail(t, u, v) > 2.4 && !beside.some((o) => T.distToTrail(o, u, v) < 2.4) && at(u, v) < 0.5) wide++; }
    });
    if (gaps || wide) fail(`${t.id}: ${gaps} gaps in the way on the ground, ${wide} places where it spreads past its edge`);
    console.log(`  the ground draws ${t.id}: ${M.nx} x ${M.nz} cells of ${M.cell.toFixed(2)} m`);
  }
  for (const want of EXPECT[id]) if (!trails.find((t) => t.id === want)) fail(`${id}: trail ${want} not built (${T.FAILS.get(want)})`);
  for (const tr of trails) {
    const boards = tr.def.surface === 'boards'; let steep = 0, low = 0;
    let at = 0; for (let i = 1; i < tr.pts.length; i++) { const d = Math.hypot(tr.pts[i][0] - tr.pts[i - 1][0], tr.pts[i][1] - tr.pts[i - 1][1]) || 1, g = Math.abs(tr.ys[i] - tr.ys[i - 1]) / d; if (g > steep) { steep = g; at = i; } }
    for (const [x, z] of tr.pts) if ((H(x, z) ?? -9) < (boards ? -0.6 : 0.3)) low++;
    // a steep stretch (a bump of rock between the 2 m cells the line was found on) must have cut steps on it; none may be a cliff
    let bare = 0; for (let i = 1; i < tr.pts.length; i++) { const d = Math.hypot(tr.pts[i][0] - tr.pts[i - 1][0], tr.pts[i][1] - tr.pts[i - 1][1]) || 1; if (Math.abs(tr.ys[i] - tr.ys[i - 1]) / d > 0.45 && !tr.steps.some((k) => Math.abs(k - i) <= 1) && !boards) bare++; }
    if (tr.def.ends !== 'gull' && (steep > 1.2 || bare)) fail(`${tr.id}: steepest ${steep.toFixed(2)} (point ${at} of ${tr.pts.length}), ${bare} steep stretches without steps`);
    if (low > tr.pts.length * 0.03) fail(`${tr.id}: ${low} of ${tr.pts.length} points in the water`);
    if (!(tr.minutes >= 1)) fail(`${tr.id}: no time on foot`);
    // the corridor is clear of ground cover and shrubs
    let inWay = 0;
    if (tr.def.ends !== 'gull') for (const [key, l] of SNAP) { const f = S.footOf(key); if (f.kind !== 'cover' && f.kind !== 'bush') continue; for (let i = 0; i < l.length; i += 13) if (T.distToTrail(tr, l[i], l[i + 2]) < T.TRAIL.hw) inWay++; }
    if (inWay) fail(`${tr.id}: ${inWay} plants on the path`);
    console.log(`  trail ${tr.id}: ${tr.pts.length} points, ${tr.len.toFixed(0)} m, climb ${tr.climb.toFixed(0)} m, ${tr.minutes} min, steepest ${steep.toFixed(2)}`);
  }
  // the new plants: in their bands, off the docks, no cool-climate shrubs left
  // (Phase 14: a layer may add to a key the island places itself, as Gullhaven's wind-bent trees, or one more of a forest's own
  // keys; only the plants of the tables, and only those past what the island placed itself, K.floraFrom, are flora.js's to check)
  for (const L of F.LAYERS[id] || []) {
    if (!L.key || !NEW.has(L.key)) continue;
    const im = res.group.children.filter((o) => o.isInstancedMesh && (o.name === 'isle-' + L.key || o.name === 'isle-' + L.key + '-far'));
    const m = new THREE.Matrix4(), p = new THREE.Vector3(), own = (K.floraFrom?.get(L.key) || 0) / 13; let out = 0, n = 0;
    for (const o of im) for (let i = o.name.endsWith('-far') ? 0 : own; i < o.count; i++) {
      o.getMatrixAt(i, m); p.setFromMatrixPosition(m); n++;
      const h = H(p.x, p.z); if (L.where !== 'nearBlack' && (h < L.band[0] - 0.6 || h > L.band[1] + 0.6)) out++;
      if (K.docks.some((d) => Math.hypot(d.x - p.x, d.z - p.z) < 10)) out++;
    }
    if (out > Math.max(2, n * 0.03)) fail(`${id} ${L.key}: ${out} of ${n} out of place`);
  }
  // woods(): it finds plants to draw together, every tree it may move has its collider at its foot (none left behind where it stood), and no tree stands in another
  if (F.WOODS[id]) {
    const w = K.anchors.woods, feet = []; if (!w || w.moved < 40) fail(`${id}: the woods moved ${w?.moved} plants`);
    let loose = 0; for (const key of ['windtree', 'buttonwood', 'gumbo', 'canopy', 'bayrum']) { const l = SNAP.get(key) || []; for (let i = 0; i < l.length; i += 13) { feet.push([l[i], l[i + 2]]); if (!K.obstacles.some((o) => Math.abs(o.x - l[i]) < 0.02 && Math.abs(o.z - l[i + 2]) < 0.02)) loose++; } }
    let tight = 0; for (let i = 0; i < feet.length; i++) for (let j = 0; j < i; j++) if (Math.hypot(feet[i][0] - feet[j][0], feet[i][1] - feet[j][1]) < 0.8) tight++;
    if (loose) fail(`${id}: ${loose} of ${feet.length} trees with no collider at the trunk`); if (tight > feet.length * 0.03) fail(`${id}: ${tight} pairs of trees in one place`);
    console.log(`  woods: ${w?.moved} plants moved, ${w?.kept} stood well, ${feet.length} trees`);
  }
  for (const k of ['gorse', 'heath', 'pine']) if (res.group.getObjectByName('isle-' + k)) fail(`${id}: ${k} still placed (no swap)`);
  if (id === 'atoll') { const M = T.MANCHINEEL_TREES.get('atoll') || []; if (M.length < 3) fail(`atoll: ${M.length} manchineel trees`); if (M.some((t) => Math.hypot(t.post.x - t.x, t.post.z - t.z) > 6)) fail('atoll: a warning post far from its tree'); }
  res.dispose();
  if (T.LIVE.has(id)) fail(`${id}: trails stay on record after the island is disposed`);
}
if (!only.length || only.includes('atoll')) {   // the old band, behind its switch
  const I = ISLANDS.find((i) => i.id === 'atoll'), mod = await import('../../islands/atoll.js');
  WAYS.on = false;
  bandFacesUp('atoll', S.runToEnd(mod.build(I, { makeToonMaterial, THREE, groundAt: null, rng: mulberry(I.seed * 7919 + 13), shore: S, budget: { ms: 6 } })).group);
  WAYS.on = true;
}
console.log(bad ? `FAIL (${bad})` : 'PASS');
process.exit(bad ? 1 : 0);
