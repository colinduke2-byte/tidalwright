// The frame's render loop does no work twice (performance package A), node only, on three's real WebGLRenderer over a context
// that draws nothing (mock-gl.mjs).
//   node --import ./tests/zone/on-index.mjs tests/perf/render-loop-node.mjs
//  - matrices: the frame as index.html draws it (scene.updateMatrixWorld() in fx.prepass, then mirror.render(true) and
//    post.render(scene, camera, true)) composes each auto-updating object's matrix once; the old way (both passes update)
//    composes it twice. The scene's matrixWorldAutoUpdate is back on afterwards, also when a pass throws, and a plain
//    post.render(scene, camera) (photo thumbnails, tests) still updates the matrices itself.
//  - shadow stand-ins (lod.js shadowOnly, shadowNear): with hookShadowPass the main pass never draws them and the visible
//    material is not re-resolved each frame; the shadow pass draws them exactly as often as before. The control (stand-ins
//    made before the hook, so on layer 0) must show the old cost, or the test would prove nothing.
import * as THREE from 'three';
import { mockGL } from './mock-gl.mjs';
import { createPost } from '../../post.js';
import { createReflection } from '../../reflect.js';
import { shadowOnly, shadowNear, hookShadowPass, updateShownMatrices } from '../../lod.js';
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };

function world() {
  const { gl, canvas } = mockGL(64, 36);
  const renderer = new THREE.WebGLRenderer({ canvas, context: gl });
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;   // as index.html
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 1000);
  camera.position.set(0, 5, 20); camera.lookAt(0, 0, 0);
  const sun = new THREE.DirectionalLight(0xffffff, 1); sun.castShadow = true; sun.position.set(30, 60, 20); scene.add(sun, sun.target);
  const hemi = new THREE.HemisphereLight(); scene.add(hemi);
  return { renderer, scene, camera, sun, hemi };
}
// updateMatrix calls on the scene's own objects (cameras and the post passes' quads compose theirs too, once each, either way)
const countMatrices = (scene, fn) => { const own = new Set(); scene.traverse((o) => own.add(o)); const P = THREE.Object3D.prototype, f = P.updateMatrix; let n = 0; P.updateMatrix = function () { if (own.has(this)) n++; return f.call(this); }; try { fn(); } finally { P.updateMatrix = f; } return n; };

// ── matrices once a frame
{
  const W = world(), { renderer, scene, camera } = W;
  const geo = new THREE.BoxGeometry(), mat = new THREE.MeshLambertMaterial();
  const moving = [];
  for (let g = 0; g < 20; g++) { const grp = new THREE.Group(); grp.position.set(g * 3 - 30, 0, 0); scene.add(grp); for (let i = 0; i < 10; i++) { const m = new THREE.Mesh(geo, mat); m.position.set(0, i, 0); m.castShadow = true; grp.add(m); moving.push(m); } }
  const ocean = { uniforms: { uReflTex: { value: null }, uReflK: { value: 0 }, uReflMat: { value: new THREE.Matrix4() } } };
  const land = { scene: new THREE.Scene() }; land.scene.matrixWorldAutoUpdate = false;
  const post = createPost(renderer), mirror = createReflection({ renderer, scene, camera, ocean, land, sun: W.sun, hemi: W.hemi });
  let auto = 0; scene.traverse((o) => { if (o.matrixAutoUpdate) auto++; });
  const oldFrame = () => { mirror.render(); post.render(scene, camera); };
  const newFrame = () => { scene.updateMatrixWorld(); mirror.render(true); post.render(scene, camera, true); };   // index.html's fx.prepass and frame
  for (let i = 0; i < 3; i++) oldFrame();   // (the mirror waits for the first frames)
  const nOld = countMatrices(scene, oldFrame), drewOld = mirror.stats.renders;
  const nNew = countMatrices(scene, newFrame);
  ok('control: the mirror pass is drawn in these frames', drewOld > 0 && mirror.stats.renders === drewOld + 1, `${mirror.stats.renders} renders`);
  ok('the old frame composes every auto-updating matrix twice', nOld === 2 * auto, `${nOld} for ${auto} objects`);
  ok('the frame composes every auto-updating matrix once', nNew === auto, `${nNew} for ${auto} objects`);
  ok('the scene updates its own matrices again after the frame', scene.matrixWorldAutoUpdate === true);
  // an object moved in the step is drawn where it now is
  const m = moving[37]; m.position.x += 5; m.rotation.y = 0.7; newFrame();
  const want = new THREE.Matrix4().multiplyMatrices(m.parent.matrixWorld, new THREE.Matrix4().compose(m.position, m.quaternion, m.scale));
  ok('a moved object has its new world matrix for the frame', m.matrixWorld.equals(want));
  // perf review 2 (P2-01 a): index.html's prepass now runs lod.js updateShownMatrices: hidden groups are not composed, the
  // shown ones once, and the mirror and post passes compose nothing more
  {
    const groups = scene.children.filter((o) => o.isGroup); for (let g = 0; g < groups.length; g += 2) groups[g].visible = false;
    let shown = 0; const walkN = (o) => { if (!o.visible) return; if (o.matrixAutoUpdate) shown++; o.children.forEach(walkN); }; walkN(scene);
    const shownFrame = () => { updateShownMatrices(scene); mirror.render(true); post.render(scene, camera, true); };
    const nS = countMatrices(scene, shownFrame);
    ok('the frame with updateShownMatrices composes each shown auto-updating matrix once, and no hidden one', nS === shown && shown < auto, `${nS} for ${shown} shown of ${auto}`);
    for (const g of groups) g.visible = true; shownFrame();
    const want2 = new THREE.Matrix4().multiplyMatrices(m.parent.matrixWorld, new THREE.Matrix4().compose(m.position, m.quaternion, m.scale));
    ok('a group shown again is drawn where it now is', m.matrixWorld.equals(want2));
  }
  // a plain post.render (no prepass) still updates the matrices itself
  m.position.y += 2; const n1 = countMatrices(scene, () => post.render(scene, camera));
  ok('post.render without the flag updates the matrices as before', n1 === auto && m.matrixWorld.elements[13] === m.parent.matrixWorld.elements[13] + m.position.y, `${n1}`);
  // a pass that throws leaves the flag as it was
  const r0 = renderer.render; renderer.render = () => { throw new Error('boom'); };
  let threw = 0; try { post.render(scene, camera, true); } catch (e) { threw++; } try { mirror.render(true); } catch (e) { threw++; }
  renderer.render = r0;
  ok('a pass that throws leaves matrixWorldAutoUpdate on', threw >= 1 && scene.matrixWorldAutoUpdate === true, `${threw} threw`);
}

// ── shadow stand-ins: drawn in the shadow pass alone
function standIns(scene) {
  // each visible mesh shares its material with its own stand-in, as terrain.js (a plain tile), shore.js and world.js (instanced sets) do
  const mat = new THREE.MeshLambertMaterial(), mat2 = new THREE.MeshLambertMaterial();
  const tile = new THREE.Mesh(new THREE.PlaneGeometry(10, 10, 4, 4).rotateX(-Math.PI / 2), mat); tile.receiveShadow = true; scene.add(tile);
  const so = shadowOnly(new THREE.PlaneGeometry(10, 10).rotateX(-Math.PI / 2), mat); scene.add(so);
  const rocks = new THREE.InstancedMesh(new THREE.BoxGeometry(), mat2, 6);
  for (let i = 0; i < 6; i++) { rocks.setMatrixAt(i, new THREE.Matrix4().makeTranslation(i * 2 - 6, 0.5, 2)); rocks.setColorAt(i, new THREE.Color(i / 6, 0.5, 0.3)); }
  rocks.castShadow = true; scene.add(rocks);
  const sn = shadowNear(rocks); scene.add(sn.mesh); sn.update(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.4, 0.8, 0.3).normalize());
  return { mats: [mat, mat2], stand: new Set([so, sn.mesh]), sn };
}
function measure(W, S, frames = 4) {
  const { renderer, scene, camera } = W;
  const rbd = renderer.renderBufferDirect; const c = { main: 0, shadow: 0, mainObjects: 0, shadowObjects: 0, programs: 0 };
  renderer.renderBufferDirect = function (cam, sc, geo, mat, obj, grp) { const p = sc ? 'main' : 'shadow'; c[p + 'Objects']++; if (S.stand.has(obj)) c[p]++; return rbd.call(this, cam, sc, geo, mat, obj, grp); };
  for (const m of S.mats) { const key = m.customProgramCacheKey; m.customProgramCacheKey = function () { c.programs++; return key.call(this); }; }
  renderer.render(scene, camera);   // (first frame: programs are linked)
  for (const k in c) c[k] = 0;
  try { for (let i = 0; i < frames; i++) renderer.render(scene, camera); } finally { renderer.renderBufferDirect = rbd; for (const m of S.mats) delete m.customProgramCacheKey; }
  for (const k in c) c[k] /= frames;
  return c;
}
{
  const W = world(); const S = standIns(W.scene);   // control: made before the hook
  const before = measure(W, S);
  hookShadowPass(W.renderer);
  const W2 = world(); hookShadowPass(W2.renderer); const S2 = standIns(W2.scene);
  const after = measure(W2, S2);
  ok('control: without the hook the main pass draws the stand-ins (empty) and re-resolves the shared material', before.main === 2 && before.programs >= 2, JSON.stringify(before));
  ok('with the hook the main pass draws no stand-in', after.main === 0, JSON.stringify(after));
  ok('with the hook the shared material is not re-resolved each frame', after.programs === 0, `${after.programs} a frame`);
  ok('the shadow pass draws the stand-ins as often as before', after.shadow === before.shadow && after.shadow === 2, `${before.shadow} -> ${after.shadow}`);
  ok('the shadow pass draws the same objects as before', after.shadowObjects === before.shadowObjects, `${before.shadowObjects} -> ${after.shadowObjects}`);
  ok('the main pass draws the same objects as before, less the stand-ins', after.mainObjects === before.mainObjects - 2, `${before.mainObjects} -> ${after.mainObjects}`);
  ok('the camera keeps its own layers', W2.camera.layers.mask === 1);
}
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
