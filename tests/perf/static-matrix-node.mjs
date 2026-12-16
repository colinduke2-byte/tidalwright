// Static matrices (performance package F), node only:
//   node --import ./tests/zone/on-index.mjs tests/perf/static-matrix-node.mjs
// world.js, corals.js and shore.js freeze what they build once and never move (freezeMatrix: one updateMatrix, then
// matrixAutoUpdate off, marked userData.staticMatrix). Here the home world, its islands and the coral reefs are built as the game
// builds them and driven over a tour: the Key, the reef, every atlas island (each loads its near and far versions), an origin shift
// out and back, and home again. At every stop each marked object's matrix is recomposed from its position, quaternion and scale
// and must equal the stored one bit for bit (anything that moved it without updateMatrix() would show here), and the world
// matrices three works out with the frozen ones equal those of a pass that composes every matrix again.
import * as THREE from 'three';
const { W } = await import('../layout/world-node.mjs');   // createWorld with every island kind and the ground mods, as index.html
const { ISLANDS } = await import('../../atlas.js');
const C = await import('../../corals.js');
const O = await import('../../origin.js');
const { frameBudget } = await import('../../lod.js');

let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };

// world-node built the world on a scene of its own: find it from the world's root
const root = W._islands.group.parent, scene = root.parent;
const camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.5, 4000); scene.add(camera);
const corals = C.createCoralReefs({ scene, world: W, camera, islands: ISLANDS, budgetMs: 50, home: true });

const _m = new THREE.Matrix4();
const pathOf = (o) => { const n = []; for (let q = o; q && q.parent; q = q.parent) n.push(q.name || q.type); return n.reverse().join('/'); };
function check(stop) {
  scene.updateMatrixWorld();
  const frozen = []; scene.traverse((o) => { if (o.userData.staticMatrix) frozen.push(o); });
  const bad = [];
  for (const o of frozen) {
    _m.compose(o.position, o.quaternion, o.scale);
    if (o.matrixAutoUpdate || !_m.elements.every((v, i) => Object.is(v, o.matrix.elements[i]))) bad.push(pathOf(o));
  }
  // the world matrices: what the frozen path gives, then what composing every matrix again gives
  const all = []; scene.traverse((o) => all.push(o));
  const w0 = all.map((o) => Float64Array.from(o.matrixWorld.elements));
  for (const o of frozen) o.matrixAutoUpdate = true;
  scene.updateMatrixWorld(true);
  let wdiff = 0; all.forEach((o, i) => { if (!o.matrixWorld.elements.every((v, k) => Object.is(v, w0[i][k]))) wdiff++; });
  for (const o of frozen) o.matrixAutoUpdate = false;
  ok(`${stop}: ${frozen.length} frozen objects hold their composed matrices`, frozen.length > 0 && bad.length === 0, bad.slice(0, 5).join(', '));
  ok(`${stop}: world matrices equal a full recompose (${all.length} objects)`, wdiff === 0, `${wdiff} differ`);
  return frozen.length;
}

let t = 0;
function visit(x, z, y = 0, steps = 400) {
  const focus = { x, y, z };
  camera.position.set(x - 30, Math.max(y, 0) + 6, z - 30); camera.lookAt(x, y, z); camera.updateMatrixWorld();
  for (let i = 0; i < steps; i++) {
    frameBudget.begin(30); t += 1 / 30; W.update(t, focus); corals.update(1 / 30, t, focus);
    if (i > 40 && !W.stats.islands.loading && !corals.stats.jobs && i % 20 === 0) { let more = false; for (let k = 0; k < 5; k++) { frameBudget.begin(30); t += 1 / 30; W.update(t, focus); corals.update(1 / 30, t, focus); if (W.stats.islands.loading || corals.stats.jobs) more = true; } if (!more) break; }
  }
}
const counts = {};
visit(W.spawn.x, W.spawn.z); counts.key = check('Driftwood Key');
visit(W.reef.x, W.reef.z, -5); counts.reef = check('the home reef');
{ const sites = corals.sites.filter((q) => q.state === 'in'); let n = 0; for (const q of sites) q.group.traverse((o) => { if (o.userData.staticMatrix) n++; });
  let pooled = 0; corals.root.children.forEach((o) => { if (o.isInstancedMesh && o.userData.staticMatrix) pooled++; });
  ok(`the home coral sites (${sites.map((q) => q.id).join(', ')}) and the coral pools are frozen`, sites.length > 0 && n >= sites.length * 2 && pooled > 20, `${n} in the sites, ${pooled} pooled sets`); }
const nearFrozen = {};
for (const I of ISLANDS) {
  if (I.kind === 'home') continue;
  visit(I.x + I.r + 60, I.z, 0, 900); counts[I.id] = check(`${I.name || I.id}`);
  const g = W._islands.group.children.find((o) => o.name === 'isle-' + I.id); let n = 0; g?.traverse((o) => { if (o.userData.staticMatrix) n++; }); nearFrozen[I.id] = n;
}
ok('every island loaded near on the tour, its group and shore sets frozen', Object.values(nearFrozen).every((n) => n >= 5), JSON.stringify(nearFrozen));
// an origin shift (the open sea's rule) and back: no subscriber may move a frozen object
O.shift(O.SHIFT_STEP, -O.SHIFT_STEP); check('after an origin shift'); O.shift(-O.SHIFT_STEP, O.SHIFT_STEP);
visit(W.spawn.x, W.spawn.z); check('home again (islands unloaded)');
// the freeze helper itself on a placed object: the stored matrix is the composed one and three no longer composes it
{
  const before = []; scene.traverse((o) => { if (o.userData.staticMatrix) before.push(o); });
  const P = THREE.Object3D.prototype, f = P.updateMatrix; let n = 0; const own = new Set(before);
  P.updateMatrix = function () { if (own.has(this)) n++; return f.call(this); };
  try { scene.updateMatrixWorld(); } finally { P.updateMatrix = f; }
  ok(`a frame composes none of the ${before.length} frozen matrices`, n === 0, `${n} composed`);
}
// control: a frozen object moved without updateMatrix() is caught
{
  let o = null; scene.traverse((q) => { if (!o && q.userData.staticMatrix && q.name === 'islands') o = q; });
  o.position.y += 0.25; _m.compose(o.position, o.quaternion, o.scale); const caught = !_m.equals(o.matrix); o.position.y -= 0.25;
  ok('control: moving a frozen object without updateMatrix() shows in the recompose', caught);
}
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
