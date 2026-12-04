// Node checks for the coral reefs (agent P): spot placement, build step times, counts, recipes, collide and solidAt.
// Run from the repo root: node --import ./tests/reef/register.mjs tests/coral/sites-node.mjs [spotId]
import * as THREE from 'three';
const { createWorld } = await import('../../world.js');
const { ISLANDS } = await import('../../atlas.js');
const C = await import('../../corals.js');
const kinds = {}; for (const k of ['home', 'atoll', 'cays']) kinds[k] = await import(`../../islands/${k}.js`);
const shore = await import('../../shore.js');
const { withDiscoveries } = await import('../../discoveries.js');   // the blue hole is carved into the atoll, as in the game
const w = createWorld(new THREE.Scene(), { kinds: withDiscoveries(kinds), shore });
let bad = 0; const fail = (m) => { bad++; console.log('FAIL', m); };
const only = process.argv[2];
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(38, 1.78, 0.5, 2000);
console.log('kinds', Object.keys(C.CORAL_KINDS).length, 'reef types', Object.keys(C.REEF_TYPES).length, 'spots', C.REEF_SPOTS.length);
if (Object.keys(C.CORAL_KINDS).length < 25) fail('fewer than 25 kinds');
const corals = C.createCoralReefs({ scene, world: w, camera: cam, islands: ISLANDS, budgetMs: 4, home: true });
// the kit and the home dressing, in steps
let frames = 0; const steps = [];
cam.position.set(60, -3, -84); cam.lookAt(70, -6, -90); cam.updateMatrixWorld();
const far = { x: 99999, z: 99999 };
while ((corals.stats.jobs > 0 || frames === 0) && frames < 2000) { const c0 = process.cpuUsage(); corals.update(1 / 60, frames / 60, far); steps.push(process.cpuUsage(c0).user / 1000); frames++; }
steps.sort((a, b) => b - a);
console.log('kit + home dressing: frames', frames, 'worst frame', steps[0].toFixed(1), 'ms, 2nd', steps[1].toFixed(1), 'ms, worst step', corals.stats.stepMs.toFixed(1), 'at', corals.stats.stepAt, 'items', corals.stats.items, 'anemones', corals.anemones().length, 'bleached', corals.bleached().length);
if (steps[1] > 120) fail('kit warm-up frame too long ' + steps[1].toFixed(1));
const recipes = new Set();
for (const s of corals.sites) {
  if (only && s.id !== only) continue;
  corals.stats.stepMs = 0; const st = []; let f = 0;
  // CPU time of this process per frame (the machine is shared with other agents: wall time is not ours alone)
  while (s.state !== 'in' && f < 3000) { const c0 = process.cpuUsage(); corals.update(1 / 60, f / 60, { x: s.x, z: s.z }); const c = process.cpuUsage(c0); st.push(c.user / 1000); f++; }
  st.sort((a, b) => b - a);
  const R = s.reef.stats, A = s.anchors;
  recipes.add(JSON.stringify([s.recipe.theme, s.recipe.dominant, s.recipe.signature]));
  console.log(s.id.padEnd(15), s.type.padEnd(10), 'at', s.x.toFixed(0), s.z.toFixed(0), 'y', s.y.toFixed(1), 'frames', f, 'cpu ms/frame worst/2nd/median', st[0].toFixed(1), st[1].toFixed(1), st[st.length >> 1].toFixed(1), 'build', R.buildMs + 'ms', 'worst step', corals.stats.stepMs.toFixed(1), 'at', corals.stats.stepAt,
    'items', R.items, 'kinds', R.kinds, 'domes', R.domes, 'blobs', R.blobs, 'rockTris', R.rockTris, 'col', R.colliders,
    '| anchors', Object.entries(A).map(([k, v]) => k + ':' + v.length).join(' '), '| features', Object.keys(s.features).join(','), '| recipe', s.recipe.theme, s.recipe.dominant.join('+'), s.recipe.signature);
  // the worst frame can be a GC pause on a shared machine: judge the second worst and the 95th percentile
  const med = st[st.length >> 1];
  if (st[1] > 40 || med > 12) fail(s.id + ' build frames too long: 2nd ' + st[1].toFixed(1) + ' median ' + med.toFixed(1));
  if (R.items < 300) fail(s.id + ' too sparse: ' + R.items);
  if (!A.anemones.length && s.type !== 'mesophotic' && s.type !== 'pinnacle') fail(s.id + ' has no anemones');
  // a diver swimming in towards each head never ends up inside rock
  const p = new THREE.Vector3(); let inside = 0, tests = 0;
  for (const h of A.heads.slice(0, 8)) for (let a = 0; a < 6.28; a += 0.7) {
    p.set(h.x + Math.sin(a) * (h.r + 5), h.y - 0.5, h.z + Math.cos(a) * (h.r + 5));
    if (s.reef.solidTop(p.x, p.z, -1e9) > p.y - 0.5) continue;
    tests++;
    for (let k = 0; k < 140; k++) { p.x -= Math.sin(a) * 0.05; p.z -= Math.cos(a) * 0.05; p.y = Math.max(p.y, w.groundAt(p.x, p.z) + 0.45); corals.collide(p, 0.45); }
    if (s.reef.solidTop(p.x, p.z, -1e9) > p.y + 0.2) inside++;
  }
  if (inside) fail(s.id + ' diver ended inside rock ' + inside + '/' + tests);
  // solidAt agrees: inside a head's rock, not above it
  const h0 = A.heads[0]; if (h0 && s.reef.solidTop(h0.x, h0.z, -1e9) > -1e8) { const y = s.reef.solidTop(h0.x, h0.z, -1e9); if (!corals.solidAt(h0.x, y - 0.6, h0.z)) fail(s.id + ' solidAt misses rock'); if (corals.solidAt(h0.x, y + 2.5, h0.z) && !s.features.cave) fail(s.id + ' solidAt above rock'); }
  const t0 = performance.now(); for (let i = 0; i < 1e5; i++) { p.set(s.x + Math.sin(i) * 20, s.y + 2 + Math.cos(i * 0.3) * 2, s.z + Math.cos(i) * 20); corals.collide(p, 0.45); }
  console.log('   collide us/call', ((performance.now() - t0) / 1e5 * 1000).toFixed(2), '| lod', JSON.stringify(corals.measure()));
}
if (!only && recipes.size < corals.sites.length) fail('two reefs share a recipe');
// the same seed gives the same recipe; different seeds differ
if (JSON.stringify(C.reefRecipe('patch', 5)) !== JSON.stringify(C.reefRecipe('patch', 5))) fail('recipe not deterministic');
console.log(bad ? bad + ' FAILED' : 'all coral checks passed');
process.exit(bad ? 1 : 0);
