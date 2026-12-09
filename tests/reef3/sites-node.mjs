// Node checks for the outer reef sites (agent J): placement, build time per step, triangle counts, collide.
// Run from the repo root: node --import ./tests/reef/register.mjs tests/reef3/sites-node.mjs
import * as THREE from 'three';
const { createWorld } = await import('../../world.js');
const { ZONES } = await import('../../atlas.js');
const { buildReefFor } = await import('../../reef.js');
const kinds = {}; for (const k of ['home', 'atoll', 'cays']) kinds[k] = await import(`../../islands/${k}.js`);
const shore = await import('../../shore.js');
const w = createWorld(new THREE.Scene(), { kinds, shore });
const CPU_TICK = 4;
const cpuMs = () => { const u = (process.threadCpuUsage ?? process.cpuUsage)(); return (u.user + u.system) / 1000; };
let bad = 0; const fail = (m) => { bad++; process.exitCode = 1; console.log('FAIL', m); };
const cam = new THREE.PerspectiveCamera(38, 1.78, 0.5, 2000);
for (const Z of ZONES.filter((z) => z.kind === 'reef' && z.id !== 'reef-home')) {
  const parent = new THREE.Group();
  const R = buildReefFor(Z, { groundAt: w.groundAt, parent, budgetMs: 0.001 });   // one build step per update, timed below
  for (const s of R.sites) {
    let frames = 0, maxStep = 0;
    R.stats.stepMs = 0;
    // Each step's cost is min(wall time, main-thread CPU time + 4 ms): on the shared machine other agents' work pre-empts this
    // process for tens of ms at a time, which the wall clock counts as ours; the thread CPU clock (process.threadCpuUsage)
    // does not, but it ticks in about 4 ms steps, so 4 ms is added to keep the figure an upper bound on the real cost.
    const steps = [], walls = [];
    while (s.state !== 'in' && frames < 400) {
      const c0 = cpuMs(), t0 = performance.now(); R.update(1 / 60, { x: s.x, z: s.z }, null, null);
      const wall = performance.now() - t0; walls.push(wall); steps.push(Math.min(wall, cpuMs() - c0 + CPU_TICK)); frames++;
    }
    steps.sort((a, b) => b - a); walls.sort((a, b) => b - a); maxStep = steps[1] ?? steps[0];   // second worst (one GC pause is not ours)
    cam.position.set(s.x - s.nx * 12, s.y + 9, s.z - s.nz * 12); cam.lookAt(s.x, s.y, s.z); cam.updateMatrixWorld();
    s.reef.update(0.016, cam, null);
    const st = s.reef.stats, A = s.anchors;
    console.log(Z.id, s.theme.padEnd(8), 'at', s.x.toFixed(0), s.z.toFixed(0), 'y', s.y.toFixed(1), 'frames', frames, 'build', st.buildMs + 'ms', 'maxStep', maxStep.toFixed(1) + 'ms (' + (walls[1] ?? walls[0]).toFixed(1) + 'ms wall) after line ' + R.stats.stepAt,
      'domes', st.domes, 'items', st.items, 'full', st.fullTris, 'lod', st.lod.tris, 'rock', st.rockTris,
      'anchors', Object.entries(A).map(([k, v]) => k + ':' + v.length).join(' '), 'features', Object.keys(s.features).join(','));
    if (maxStep > 12) fail('build step too long ' + maxStep.toFixed(1) + ' ms (top steps ' + steps.slice(0, 4).map((v) => v.toFixed(1)).join(', ') + ')');
    // collide: a diver swimming in towards each head top-down never ends up inside rock
    const p = new THREE.Vector3(); let inside = 0;
    for (const h of A.heads.slice(0, 10)) for (let a = 0; a < 6.28; a += 0.5) {
      p.set(h.x + Math.sin(a) * (h.r + 4), h.y - 0.5, h.z + Math.cos(a) * (h.r + 4));
      if (R.solidTop(p.x, p.z, -1e9) > p.y - 0.5) continue;   // start points inside a neighbouring head do not count
      for (let k = 0; k < 120; k++) { p.x -= Math.sin(a) * 0.05; p.z -= Math.cos(a) * 0.05; p.y = Math.max(p.y, w.groundAt(p.x, p.z) + 0.45); R.collide(p, 0.45); }
      if (R.solidTop(p.x, p.z, -1e9) > p.y + 0.2) inside++;
    }
    if (inside) fail(s.id + ' diver ended inside rock ' + inside + ' times');
    for (const hh of A.holes) { const l = Math.hypot(hh.nx, hh.ny, hh.nz); if (Math.abs(l - 1) > 0.1) fail('hole normal'); }
    const t0 = performance.now(); for (let i = 0; i < 1e5; i++) { p.set(s.x + Math.sin(i) * 20, s.y + 2 + Math.cos(i * 0.3) * 2, s.z + Math.cos(i) * 20); R.collide(p, 0.45); } 
    console.log('   collide us/call', ((performance.now() - t0) / 1e5 * 1000).toFixed(2));
  }
  const before = parent.children.length; R.dispose(); console.log('   disposed; children', before, '->', parent.children.length);
}
console.log(bad ? bad + ' failures' : 'all checks passed');
