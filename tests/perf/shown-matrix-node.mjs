// The frame's matrix update skips hidden subtrees (perf review 2, P2-01 a), node only:
//   node --import ./tests/zone/on-index.mjs tests/perf/shown-matrix-node.mjs
// lod.js updateShownMatrices(scene) is what index.html's fx.prepass runs instead of scene.updateMatrixWorld(). Two copies of
// one random scene graph (groups, meshes, instanced and skinned meshes, a camera on a mount, frozen matrices, an object with
// matrixWorldAutoUpdate off, nested hidden subtrees) take the same random moves, shows and hides for 3000 frames; one is
// updated the old way, one the new way. Passes when, every frame, every object that three would draw (itself and every
// ancestor visible) has the very same matrix and world matrix in both (Object.is on each element), which is all the picture
// and the shadow map are drawn from; when the new way composes fewer matrices; when an object named in KEEP_HIDDEN is still
// updated while hidden; when a character rig (character.js: gear hidden by hiding its bone, the whole rig hidden) gives the
// very same bone and skeleton matrices (the control that skips subtrees with bones in them fails); when
// shownMatrices.skip = false is the old update; and when the dev pass (createMatrixCheck) records
// a read of a stale hidden matrix, but not a getWorldPosition (which brings it up to date). Two controls must fail: a walk
// that forgets to compose a subtree the frame it is shown again, and a scene whose hidden matrices some code reads.
import * as THREE from 'three';
import { updateShownMatrices, shownMatrices, createMatrixCheck, KEEP_HIDDEN } from '../../lod.js';
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };

function rng(seed) { let s = seed >>> 0; return () => ((s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9 >>> 0) / 4294967296); }
function build(seed) {
  const r = rng(seed), scene = new THREE.Scene(), all = [scene];
  if (seed % 2) scene.matrixAutoUpdate = false;   // odd seeds: a root that does not recompose everything below it
  const geo = new THREE.BoxGeometry(), mat = new THREE.MeshBasicMaterial();
  const add = (parent, depth) => {
    const n = depth === 0 ? 12 : Math.floor(r() * 4);
    for (let i = 0; i < n; i++) {
      const k = r();
      let o;
      if (k < 0.3) o = new THREE.Group();
      else if (k < 0.75) o = new THREE.Mesh(geo, mat);
      else if (k < 0.85) { o = new THREE.InstancedMesh(geo, mat, 2); }
      else if (k < 0.92) { const bones = [new THREE.Bone(), new THREE.Bone()]; bones[0].add(bones[1]); bones[1].position.y = 1; o = new THREE.SkinnedMesh(geo, mat); o.add(bones[0]); o.bind(new THREE.Skeleton(bones)); all.push(...bones); }
      else { o = new THREE.PerspectiveCamera(); }
      o.name = 'o' + all.length;
      o.position.set(r() * 10 - 5, r() * 4, r() * 10 - 5); o.rotation.set(r(), r() * 6, r() * 0.3); o.scale.setScalar(0.5 + r());
      if (r() < 0.25) { o.updateMatrix(); o.matrixAutoUpdate = false; }       // frozen, as world.js / shore.js freezeMatrix
      if (r() < 0.05) o.matrixWorldAutoUpdate = false;
      if (r() < 0.2) o.visible = false;
      parent.add(o); all.push(o);
      if (depth < 4) add(o, depth + 1);
    }
  };
  add(scene, 0);
  return { scene, all };
}
const drawn = (o) => { for (let q = o; q; q = q.parent) if (!q.visible) return false; return true; };
const same = (a, b) => a.elements.every((v, i) => Object.is(v, b.elements[i]));
// one frame of moves: the same for both copies (index by position in `all`)
function moves(r, A, B) {
  const n = A.all.length;
  for (let k = 0; k < 6; k++) {
    const i = 1 + Math.floor(r() * (n - 1)), a = A.all[i], b = B.all[i], t = r();
    if (t < 0.35) { const v = r() * 2 - 1; a.position.x += v; b.position.x += v; }
    else if (t < 0.5) { const v = r(); a.rotation.y += v; b.rotation.y += v; }
    else if (t < 0.75) { const v = !a.visible; a.visible = v; b.visible = v; }
    else if (t < 0.8 && !a.matrixAutoUpdate) { const v = r(); a.position.z += v; b.position.z += v; a.updateMatrix(); b.updateMatrix(); }   // a frozen one moved the proper way
    else if (t < 0.85) { const v = r(); a.scale.y = 0.5 + v; b.scale.y = 0.5 + v; }
  }
}
const countCompose = (fn) => { const P = THREE.Object3D.prototype, f = P.updateMatrix; let n = 0; P.updateMatrix = function () { n++; return f.call(this); }; try { fn(); } finally { P.updateMatrix = f; } return n; };

function run(seed, frames, { breakForce = false } = {}) {
  const A = build(seed), B = build(seed), r = rng(seed * 7 + 1);
  let bad = 0, firstBad = '', nOld = 0, nNew = 0, hiddenSeen = 0, reshown = 0;
  for (let f = 0; f < frames; f++) {
    moves(r, A, B);
    nOld += countCompose(() => A.scene.updateMatrixWorld());
    if (breakForce) for (const o of B.all) o.__twMwStale = false;   // the control: no compose on showing again
    nNew += countCompose(() => updateShownMatrices(B.scene));
    reshown += shownMatrices.stats.reshown;
    for (let i = 0; i < A.all.length; i++) {
      const a = A.all[i], b = B.all[i];
      if (!drawn(a)) { hiddenSeen++; continue; }
      if (!same(a.matrix, b.matrix) || !same(a.matrixWorld, b.matrixWorld)) { bad++; if (!firstBad) firstBad = `frame ${f} ${a.name} (${a.type})`; }
    }
  }
  return { bad, firstBad, nOld, nNew, hiddenSeen, reshown, objects: A.all.length };
}
{
  let bad = 0, nOld = 0, nNew = 0, hidden = 0, reshown = 0, objects = 0, first = '';
  for (const seed of [1, 2, 3, 4, 5, 6]) { const r = run(seed, 500); bad += r.bad; nOld += r.nOld; nNew += r.nNew; hidden += r.hiddenSeen; reshown += r.reshown; objects += r.objects; if (!first) first = r.firstBad; }
  ok('every drawn object has the very same matrix and world matrix as with scene.updateMatrixWorld(), 3000 frames', bad === 0, `${objects} objects in 6 graphs, ${hidden} hidden object-frames, ${reshown} subtrees shown again${first ? '; first: ' + first : ''}`);
  ok('the new update composes fewer matrices', nNew < nOld, `${nNew} against ${nOld} (${Math.round(100 - 100 * nNew / nOld)} % fewer)`);
  // a frozen group moved the proper way (updateMatrix) while a frozen child of it is hidden: only the compose on showing
  // again brings the child along (nothing else above it is recomposed that frame)
  const frozenCase = (breakForce) => {
    const sc = new THREE.Scene(), F = new THREE.Group(), c = new THREE.Mesh(); F.add(c); sc.add(F);
    sc.matrixAutoUpdate = false; sc.updateMatrix();   // (an auto-updating root recomposes everything below it every frame anyway)
    for (const o of [F, c]) { o.updateMatrix(); o.matrixAutoUpdate = false; }
    updateShownMatrices(sc); c.visible = false; F.position.x = 7; F.updateMatrix(); updateShownMatrices(sc); updateShownMatrices(sc);
    c.visible = true; if (breakForce) c.__twMwStale = false; updateShownMatrices(sc);
    return c.matrixWorld.elements[12];
  };
  ok('a frozen child hidden while its frozen parent moved is composed the frame it is shown again', frozenCase(false) === 7);
  ok('control: without that compose it would be left behind (the check above would fail)', frozenCase(true) === 0);
  const c = run(5, 500, { breakForce: true });
  console.log(`(the random graphs with the compose on showing again switched off: ${c.bad} object-frames differ)`);
}
// rigs (character.js): a piece of gear is hidden by hiding its bone (it scales the bone away), and a hidden rig's animator reads
// its head; the dev pass found both reading stale matrices, so a hidden subtree with a bone in it is walked as before. Two rigs,
// one updated each way, through gear on and off, the whole rig hidden and moved, and shown again: every bone's world matrix and
// the skeleton's bone matrices (what the skinned mesh is drawn with) equal bit for bit.
{
  const { buildCharacter } = await import('../../character.js');
  const rigRun = () => {
  const mk = () => { const sc = new THREE.Scene(), holder = new THREE.Group(); holder.name = 'player'; const rig = buildCharacter({}); holder.add(rig.root); sc.add(holder); return { sc, holder, rig }; };
  const A = mk(), B = mk(); let bad = 0, n = 0;
  const bonesOf = (r) => { const b = []; r.root.traverse((o) => { if (o.isBone) b.push(o); }); return b; };
  const skel = (r) => { let k = null; r.root.traverse((o) => { if (o.isSkinnedMesh) k = o.skeleton; }); return k; };
  const ba = bonesOf(A.rig), bb = bonesOf(B.rig), sa = skel(A.rig), sb = skel(B.rig);
  for (let f = 0; f < 60; f++) {
    for (const X of [A, B]) {
      X.rig.mask.visible = X.rig.LL.fin.visible = X.rig.RL.fin.visible = f % 20 >= 10;   // gear on and off
      X.holder.visible = !(f >= 30 && f < 45);                                          // the whole rig hidden for a while
      X.holder.position.x = f * 0.3; X.rig.root.rotation.y = f * 0.1; ba[3 % ba.length].rotation.x = 0; X.rig.head.rotation.y = Math.sin(f);
    }
    A.sc.updateMatrixWorld(); updateShownMatrices(B.sc);
    for (let i = 0; i < ba.length; i++) { n++; if (!same(ba[i].matrixWorld, bb[i].matrixWorld)) bad++; }
    sa.update(); sb.update(); if (!sa.boneMatrices.every((v, i) => Object.is(v, sb.boneMatrices[i]))) bad++;
  }
  return { bad, n };
  };
  const r = rigRun();
  ok('a rig with gear hidden and shown, and hidden as a whole: every bone and the skeleton\'s bone matrices as before', r.bad === 0, `${r.n} bone-frames, ${r.bad} differ`);
  shownMatrices.rigs = false; const c = rigRun(); shownMatrices.rigs = true;
  ok('control: skipping hidden subtrees with bones in them would change the skinned mesh', c.bad > 0, `${c.bad} differ`);
}
// shownMatrices.skip = false: the old update; KEEP_HIDDEN: updated while hidden
{
  const g = new THREE.Group(), m = new THREE.Mesh(); m.name = 'tw-keep-test'; g.add(m); const sc = new THREE.Scene(); sc.add(g);
  g.visible = false; updateShownMatrices(sc); m.position.x = 3; updateShownMatrices(sc);
  ok('a hidden subtree is not composed', m.matrixWorld.elements[12] === 0);
  shownMatrices.skip = false; updateShownMatrices(sc); shownMatrices.skip = true;
  ok('shownMatrices.skip = false is the old update', m.matrixWorld.elements[12] === 3);
  const k = new THREE.Mesh(); k.name = 'tw-keep-test2'; k.visible = false; sc.add(k); KEEP_HIDDEN.add('tw-keep-test2');
  k.position.y = 2; updateShownMatrices(sc); KEEP_HIDDEN.delete('tw-keep-test2');
  ok('an object named in KEEP_HIDDEN is updated while hidden', k.matrixWorld.elements[13] === 2);
}
// the dev pass
{
  const sc = new THREE.Scene(), g = new THREE.Group(), a = new THREE.Mesh(), b = new THREE.Mesh(); a.name = 'reader-target'; b.name = 'wp-target';
  g.add(a, b); sc.add(g); updateShownMatrices(sc);
  const C = createMatrixCheck(); shownMatrices.check = C;
  try {
    g.visible = false; g.position.x = 5; updateShownMatrices(sc);
    ok('the dev pass finds the stale matrices of the hidden subtree', C.stale >= 3, `${C.stale} stale`);
    const v = new THREE.Vector3();
    b.getWorldPosition(v);                       // brings b (and g) up to date: not a stale read
    ok('getWorldPosition reads the up-to-date position', v.x === 5);
    const x = a.matrixWorld.elements[12];        // reads a stale matrix: recorded
    const keys = [...C.reads.keys()];
    ok('a read of a stale hidden matrix is recorded with its reader', keys.some((k) => k.includes('reader-target .matrixWorld') && k.includes('shown-matrix-node')) && x === 0, keys.join(' | '));
    ok('getWorldPosition is not recorded', !keys.some((k) => k.includes('wp-target')));
    g.visible = true; updateShownMatrices(sc);
    ok('the wraps come off at the next update and the subtree shown again is composed', a.matrixWorld.elements[12] === 5 && C.stale === 0);
  } finally { C.off(); shownMatrices.check = null; }
}
console.log(fails ? `${fails} check(s) failed` : 'ALL PASS'); process.exit(fails ? 1 : 0);
