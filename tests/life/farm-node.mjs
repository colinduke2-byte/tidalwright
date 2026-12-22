// The islands' animals on the worked land (landlife.js, island-life.js with the farmland.js plans), without a browser:
//   node --import ./tests/reef/register.mjs tests/life/farm-node.mjs [island,...]
//  1. each planned island is built for real and its animals are placed on it: none starts in a wall, a building or a crop row, each where its
//     habitat allows, as many of each as without the plan; the sheds, wells, gardens and footpaths are used as well as the old ground;
//  2. two minutes of them moving, with a player who keeps walking up to them: no walker goes through a wall or a building or into a crop, no
//     butterfly through a wall; the goats (Gullhaven only) stay in their fields; the land crabs stay on damp ground;
//  3. the farm's perches stand on something (a ray down onto what was built), and the island's own birds use them;
//  4. an island with no plan is exactly as it was: a seeded run on a made-up ground gives the numbers the files gave before the worked land
//     came (GOLD). They were taken from commit c0ecb3d with: LIFE_BASE=<suffix of the old files' copies> node ... tests/life/farm-node.mjs gold
import * as THREE from 'three';
import * as S from '../../shore.js';
import * as F from '../../farmland.js';
import '../../flora.js';
import { ISLANDS } from '../../atlas.js';
import { makeToonMaterial, SHARED } from '../../shared.js';
import { mulberry } from '../../islands/common.js';
const SFX = process.env.LIFE_BASE || ''; let dice = mulberry(1); Math.random = () => dice();   // every run the same (the modules keep the Math.random they were loaded with)
const L = await import(`../../landlife${SFX}.js`), IL = await import(`../../island-life${SFX}.js`), { createBirds } = await import('../../birds.js');
let bad = 0; const ok = (name, cond, info = '') => { console.log(`  ${cond ? 'PASS' : 'FAIL'} ${name}${info !== '' ? '  ' + info : ''}`); if (!cond) bad++; };
const args = (process.argv[2] || '').split(',').filter(Boolean), hyp = Math.hypot;
const boxD = (b, x, z) => { const c = Math.cos(b.rot || 0), s = Math.sin(b.rot || 0), dx = x - b.x, dz = z - b.z; return hyp(Math.max(0, Math.abs(dx * c - dz * s) - b.hw), Math.max(0, Math.abs(dx * s + dz * c) - b.hd)); };
const camera = () => { const c = new THREE.PerspectiveCamera(60, 1.6, 0.1, 4000); return c; };
const near = (list, rad) => (x, z, r) => list.filter((o) => hyp(o.x - x, o.z - z) <= r + rad(o));
function worldOf(I, g, o = {}) { return { groundAt: g, islands: [{ id: I.id, name: I.id, kind: I.kind, x: I.x, z: I.z, r: I.r, loaded: true, landmarks: o.landmarks || [] }], obstaclesNear: near(o.obstacles || [], (q) => q.r || 0.5), boxesNear: near(o.boxes || [], (b) => hyp(b.hw, b.hd)), boxes: [], _islands: { list: [{ I, res: o.res || null, state: 'near' }], homeRes: null } }; }
function stage(I, world, hour, withBirds) {   // both modules on one world, with the animals placed
  let h = hour; const state = { g: { day: 3 }, hour: () => h, emit() {} }, player = { position: new THREE.Vector3(I.x, 5, I.z) }, scene = new THREE.Scene(), cam = camera();
  const land = L.createLandlife({ scene, world, camera: cam, state, player }), isl = IL.createIslandLife({ scene, world, camera: cam, state }), birds = withBirds ? createBirds({ scene, world, camera: cam, state, player, islandLife: isl }) : null;
  const st = { I, state, player, land, isl, birds, t: 0, set hour(v) { h = v; }, step(dt) { st.t += dt; SHARED.night.value = h < 5.5 || h > 18.5 ? 1 : 0; cam.position.copy(player.position).add(new THREE.Vector3(0, 4, 6)); cam.lookAt(player.position); land.update(dt, st.t); isl.update(dt, st.t, player.position, 'walk'); } };
  for (let i = 0; i < 6000; i++) { st.step(0.001); const C = isl._colonies.get(I.id); if (C && C.ready && i > 40) break; }
  st.col = isl._colonies.get(I.id); return st;
}

// ───────────────────────── 4. no plan: exactly as before ─────────────────────────
/** A made-up island ground: a dome with a wavy shore, a bay and small bumps. */
const domeOf = (I) => (x, z) => { const dx = x - I.x, dz = z - I.z, a = Math.atan2(dx, dz), r = hyp(dx, dz), R = I.r * (0.82 + 0.1 * Math.sin(a * 3 + 1) + 0.05 * Math.sin(a * 7)); const u = 1 - r / R; return u < 0 ? Math.max(-14, u * 60) : 34 * u * u * (3 - 2 * u) + 2.2 * Math.min(1, u * 9) + 0.5 * Math.sin(x * 0.11) * Math.cos(z * 0.09) * Math.min(1, u * 6); };
function seededRun(I) {
  const keep = F.LANDS.get(I.id); F.LANDS.delete(I.id); dice = mulberry(77); const now = performance.now; performance.now = () => 0;   // (the build's own pacing would make each run different)
  const g = domeOf(I), rng = mulberry(I.seed + 5), obstacles = [], boxes = [], landmarks = [];
  for (let i = 0; i < 160; i++) { const a = rng() * 6.283, r = Math.sqrt(rng()) * I.r; obstacles.push({ x: I.x + Math.sin(a) * r, z: I.z + Math.cos(a) * r, r: 0.3 + rng() }); if (i < 12) boxes.push({ x: I.x + Math.cos(a) * r * 0.6, z: I.z + Math.sin(a) * r * 0.6, hw: 2 + rng() * 3, hd: 1.5 + rng() * 2, rot: rng() * 6 }); if (i < 5) landmarks.push({ name: 'place ' + i, x: I.x + Math.sin(a) * r * 0.5, y: 0, z: I.z + Math.cos(a) * r * 0.5 }); }
  const st = stage(I, worldOf(I, g, { obstacles, boxes, landmarks }), 11, false); let h = 2166136261; const mix = (v) => { h = Math.imul(h ^ Math.round(v * 1000), 16777619) >>> 0; };
  const list = () => [...st.land.animals, ...st.col.agents];
  for (const hour of [11, 22]) { st.hour = hour; for (let k = 0; k < 40; k++) { const A = list(), a = A[(k * 13) % A.length]; st.player.position.set(a.x + 2, g(a.x, a.z), a.z + 1); for (let i = 0; i < 25; i++) st.step(0.05); for (const q of list()) { mix(q.x); mix(q.y); mix(q.z); mix(q.ry ?? q.yaw); } } }
  performance.now = now; if (keep) F.LANDS.set(I.id, keep); st.isl.dispose(); st.land.dispose(); return [list().length, h];
}
const GOLD = { home: [53, 3527727167], atoll: [31, 4168828782], volcano: [58, 346803563], mangrove: [43, 2274274912], cliffs: [36, 3069962590], cays: [45, 187823393], kelprock: [18, 1404257071], whalebone: [24, 3804373549] };
if (args[0] === 'gold') { console.log('const GOLD = {' + ISLANDS.map((I) => ` ${I.id}: [${seededRun(I).join(', ')}]`).join(',') + ' };'); process.exit(0); }
console.log('no plan: a seeded run against the files before the worked land');
for (const I of ISLANDS) { if (args.length && !args.includes(I.id)) continue; const [n, h] = seededRun(I), q = GOLD[I.id]; ok(`${I.id}: ${n} animals, the same places, moves and headings`, q && q[0] === n && q[1] === h, `${h}`); }

// ───────────────────────── the planned islands ─────────────────────────
const used = {}, WALK = new Set(['wander', 'hop']), KITS = new Set(['crab', 'hermit', 'mudskipper', 'goat']);
for (const [id, plan] of [...F.LANDS]) {
  if (args.length && !args.includes(id)) continue;
  const I = ISLANDS.find((i) => i.id === id), mod = await import(`../../islands/${I.kind}.js`), base = mod.shape(I), g = (x, z) => base.height(x, z) ?? -40;
  const res = S.runToEnd(mod.build(I, { makeToonMaterial, THREE, groundAt: null, rng: mulberry(I.seed * 7919 + 13), shore: S, budget: { ms: 6 } }));
  const world = worldOf(I, g, { res, boxes: res.boxes, obstacles: res.obstacles, landmarks: res.landmarks }), t0 = performance.now(), farm = L.farmOf(world, I), ms = performance.now() - t0;
  console.log(`${id}: ${farm.plots.length} plots, ${res.boxes.length} colliders, farm made in ${ms.toFixed(1)} ms; places ${Object.entries(farm.spots).map(([k, l]) => k + ' ' + l.length).join(', ')}`);
  const crops = []; res.group.traverse((o) => { if (o.isInstancedMesh && /^isle-crop-(maize|cane|greens|yams|beans)$/.test(o.name)) for (let k = 0; k < o.count; k++) crops.push(o.instanceMatrix.array[k * 16 + 12], o.instanceMatrix.array[k * 16 + 14]); });
  const inCrop = (x, z, r) => { for (let i = 0; i < crops.length; i += 2) if (Math.abs(crops[i] - x) < r && Math.abs(crops[i + 1] - z) < r && hyp(crops[i] - x, crops[i + 1] - z) < r) return true; return false; };
  const blds = (plan.buildings || []).map((b) => { const [w, d] = b.size || F.BUILD[b.kind].size; return { x: b.x, z: b.z, rot: b.ry || 0, hw: w / 2, hd: d / 2, kind: b.kind }; });
  const wallAt = (x, z, r) => res.boxes.find((b) => boxD(b, x, z) < r) || blds.find((b) => boxD(b, x, z) < r);
  const say = (a) => `${a.A ? a.A.id : a.kit?.name + ':' + a.spId} (${a.x.toFixed(1)}, ${a.z.toFixed(1)})`;
  dice = mulberry(I.seed + 9);
  const st = stage(I, world, 11, true), land = st.land.animals, C = st.col, walkers = C.agents.filter((a) => a.kit && KITS.has(a.kit.name));
  // 1. where they start: every day of ten, for the animals that are out on some days only
  let start = [...land.map((a) => ({ A: a.A, x: a.hx, z: a.hz }))]; for (let day = 4; day < 14; day++) { const s2 = L.createLandlife({ world, camera: camera(), state: { g: { day }, hour: () => 12 }, player: st.player }); s2.spawn(id); for (let k = 0; k < 20; k++) s2.update(0, 0); start.push(...s2.animals.filter((a) => a.A.rare).map((a) => ({ A: a.A, x: a.hx, z: a.hz }))); s2.dispose(); }
  const all = start.concat(walkers.map((a) => ({ a, x: a.home.x, z: a.home.z })), C.agents.filter((a) => a.kit?.name === 'butterfly').map((a) => ({ a, x: a.hx, z: a.hz })));
  let b1 = all.filter((p) => wallAt(p.x, p.z, 0.1) && !(p.a && p.a.perchY != null)); ok('none starts in a wall or a building', !b1.length, b1.slice(0, 3).map((p) => say({ ...p, kit: p.a?.kit, spId: p.a?.spId })).join(' ') || `${all.length} animals`);
  b1 = all.filter((p) => inCrop(p.x, p.z, 0.45)); ok('none starts in a crop row', !b1.length, b1.slice(0, 3).map((p) => say({ ...p, kit: p.a?.kit, spId: p.a?.spId })).join(' '));
  b1 = start.filter((p) => !L.SITES[p.A.hab](g(p.x, p.z), 0) || g(p.x, p.z) < 0.3); ok('each on ground its habitat allows', !b1.length, b1.slice(0, 3).map(say).join(' '));
  // as many as without the plan
  const count = (l) => { const n = {}; for (const a of l) { const k = a.A ? a.A.id : a.kit ? a.kit.name : a.B ? a.B.id : '?'; n[k] = (n[k] || 0) + 1; } return n; };
  F.LANDS.delete(id); dice = mulberry(I.seed + 9); const s0 = stage(I, world, 11, true), n0 = count([...s0.land.animals, ...s0.col.agents, ...s0.col.birds.agents]); F.LANDS.set(id, plan); s0.isl.dispose(); s0.land.dispose(); s0.birds.dispose?.();
  const n1 = count([...land, ...C.agents, ...C.birds.agents]), diff = [...new Set([...Object.keys(n0), ...Object.keys(n1)])].filter((k) => (n0[k] || 0) !== (n1[k] || 0)).map((k) => `${k} ${n0[k] || 0} to ${n1[k] || 0}`);
  const most = (d) => { const [k] = d.split(' '), A = L.ANIMAL_BY_ID[k]; return A ? n1[k] <= L.countFor(A, id, 3) && n1[k] >= (n0[k] || 0) : /^(crab|hermit|sooty|chick|royaltern|sandwich)$/.test(k); };   // (a land animal that found no place before may find one now, up to its set number)
  ok('as many of each as without the plan', diff.every(most), diff.join(', ') || Object.entries(n1).map(([k, v]) => k + ' ' + v).join(' '));   // (crabs and terns take what clear sand there is round a spot picked at random)
  ok('no new kinds', Object.keys(n1).every((k) => n0[k] || L.ANIMAL_BY_ID[k]?.islands.includes(id)));
  for (const p of land) if (L.FARM_USE[p.A.id]) { const u = (used[p.A.id] ||= { farm: 0, old: 0 }); u[Object.values(farm.spots).some((l) => l.some((q) => hyp(q.x - p.hx, q.z - p.hz) < 0.7)) ? 'farm' : 'old']++; }
  // 2. moving, by day and by night, with a player who will not leave them alone
  const faults = { wall: [], crop: [], fly: [], damp: [], plot: [] }, note = (k, a) => { if (faults[k].length < 40) faults[k].push(say(a)); }, goats = C.agents.filter((a) => a.kit?.name === 'goat'), rng = mulberry(5), was = new Map(); let moved = 0, visits = 0;
  const pester = land.filter((a) => WALK.has(a.A.mode) || a.A.mode === 'flutter').concat(goats, goats, walkers.filter((a, i) => i % 6 === 0));
  for (const hour of [11, 21]) { st.hour = hour; for (let k = 0; k < 24 && pester.length; k++) {
    const a = pester[(rng() * pester.length) | 0], q = rng() * 6.28; st.player.position.set(a.x + Math.sin(q) * 3, g(a.x, a.z), a.z + Math.cos(q) * 3); visits++;
    for (let i = 0; i < 100; i++) {
      if (i % 20 === 10) st.player.position.x += (a.x - st.player.position.x) * 0.5, st.player.position.z += (a.z - st.player.position.z) * 0.5;
      st.step(0.05);
      for (const w of land) { if (w.vis < 0.02) continue; if (WALK.has(w.A.mode)) { if (!w.moving) continue; moved++; if (wallAt(w.x, w.z, 0.02)) note('wall', w); if (inCrop(w.x, w.z, 0.3)) note('crop', w); if (w.A.hab === 'damp' && g(w.x, w.z) > 1.5) note('damp', w); } else if (w.A.mode === 'flutter' && w.y < g(w.x, w.z) + 1.0 && farm.wall(w.x, w.z) < 0.05) note('fly', w); }
      for (const w of walkers) { const p = was.get(w); if (p && w.vis && (p[0] !== w.x || p[1] !== w.z) && w.perchY == null) { if (wallAt(w.x, w.z, 0.02)) note('wall', w); if (inCrop(w.x, w.z, 0.3)) note('crop', w); } was.set(w, [w.x, w.z]); }
      for (const w of goats) if (!w.H.plot || !w.H.plot.graze || !F.inPoly(w.H.plot.f.pts, w.x, w.z) || wallAt(w.x, w.z, 0.3)) note('plot', w);
    } } }
  ok('no walker goes into a wall or a building', !faults.wall.length, faults.wall.slice(0, 3).join(' ') || `${visits} visits, ${moved} steps`); ok('or into a crop', !faults.crop.length, faults.crop.slice(0, 3).join(' ')); ok('no butterfly or bee through a wall', !faults.fly.length, faults.fly.slice(0, 3).join(' ')); ok('land crabs stay on damp ground', !faults.damp.length, faults.damp.slice(0, 3).join(' '));
  if (id === 'cliffs') { ok('six goats, each in the field it was put in, all the time', goats.length === 6 && !faults.plot.length, faults.plot.slice(0, 3).join(' ') || [...new Set(goats.map((a) => a.H.plot.id))].join(', ')); const T = C.herds[0].plot.trough; ok('the first herd is by its trough', T && goats.some((a) => hyp(a.home.x - T.x, a.home.z - T.z) < 14), T ? `${T.x}, ${T.z}` : ''); } else ok('no goats here', !goats.length);
  // 3. perches
  if (C.farm) {
    const gen = IL.farmPerches(farm, res, g, null); let r; do r = gen.next(); while (!r.done); const P = r.value, by = {}; for (const p of P) by[p.on] = (by[p.on] || 0) + 1;
    res.group.updateMatrixWorld(true); const parts = []; res.group.traverse((o) => { if (o.isMesh && /^isle-(field-wall|field-wallc|field-rail|scarecrow|props|land)$/.test(o.name)) parts.push(o); }); const ray = new THREE.Raycaster(), far = []; let checked = 0;
    for (let i = 0; i < P.length; i += 1 + Math.floor(P.length / 60)) { const p = P[i]; let best = 9; for (let q = 0; q < 7; q++) { const a = q * 1.05, r = q ? 0.1 : 0.01; ray.set(new THREE.Vector3(p.x + Math.sin(a) * r, p.y + 1.5, p.z + Math.cos(a) * r), new THREE.Vector3(0, -1, 0)); ray.far = 3; const h = ray.intersectObjects(parts, false)[0], d = h ? h.point.y - p.y : 9; if (Math.abs(d) < Math.abs(best)) best = d; } checked++; if (Math.abs(best) > 0.12) far.push(`${p.on} (${p.x.toFixed(1)}, ${p.z.toFixed(1)}) ${best.toFixed(2)}`); }   // (a foot's width round it: a wall's top is a row of leaning stones)
    ok(`perches stand on something (${checked} looked at)`, !far.length, `${JSON.stringify(by)} ${far.slice(0, 4).join('; ')}`);
    const on = C.birds.agents.filter((a) => a.perch && P.some((p) => p.x === a.perch.x && p.y === a.perch.y && p.z === a.perch.z)); console.log(`       birds given farm perches: ${C.farmBirds.lists} lists, ${C.farmBirds.moved} birds start on one; now on one: ${on.map((a) => a.B.id).join(' ') || 'none'}`);
  }
  st.isl.dispose(); st.land.dispose(); res.dispose();
}
if (Object.keys(used).length) { console.log('new places and old: ' + Object.entries(used).map(([k, u]) => `${k} ${u.farm} / ${u.old}`).join(', ')); if (!args.length) { ok('the geckos, frogs, lizards, tortoises and butterflies use both between them', Object.values(used).some((u) => u.farm) && Object.values(used).some((u) => u.old) && ['gecko', 'whistler', 'anole', 'tortoise', 'julia', 'monarch', 'bee'].filter((k) => used[k]?.farm).length >= 5); } }
console.log(bad ? `FAIL (${bad})` : 'PASS'); process.exit(bad ? 1 : 0);
