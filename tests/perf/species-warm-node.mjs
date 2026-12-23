// The sea life's shaders are linked behind the loading card (node, no browser): fishrig.js speciesShaderStandIns.
//   node --import ./tests/zone/on-index.mjs tests/perf/species-warm-node.mjs
// three's real WebGLRenderer runs on a WebGL2 context that answers like a browser's and draws nothing (mock-gl.mjs), so
// its program cache can be read. The real prewarm.js runs over a scene with a shadow-casting sun and the stand-ins; then
// a fish of every species is drawn the ways play draws them (sealife.js: shadow for animals of 1 m and more, a far mesh
// for small fish; reef-life.js: per-instance colours, no shadow). Passes when none of those draws links a new program.
// The control run, without the stand-ins, must link new programs, or the test would prove nothing.
// The browser check over the whole first session is tests/perf/hitch-path.mjs --check.
import * as THREE from 'three';
import { mockGL } from './mock-gl.mjs';
import { prewarmGame } from '../../prewarm.js';
import { speciesShaderStandIns, buildSpeciesMesh, buildSpeciesGeometry } from '../../fishrig.js';
import { ALL_SPECIES } from '../../sealife.js';
globalThis.requestAnimationFrame ??= (f) => setTimeout(f, 0);
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };

function world() {
  const { gl, canvas } = mockGL();
  const renderer = new THREE.WebGLRenderer({ canvas, context: gl });
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;   // as index.html
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 1, 0.1, 1000);
  const sun = new THREE.DirectionalLight(0xffffff, 1); sun.castShadow = true; scene.add(sun, sun.target, new THREE.HemisphereLight());
  scene.fog = new THREE.Fog(0x88aacc, 10, 500);
  const ground = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshLambertMaterial()); ground.receiveShadow = true; scene.add(ground);
  return { renderer, scene, camera };
}
// Every way play draws a species mesh, one species at a time, into a scene that holds it alone with the same lights.
function drawLikePlay({ renderer, scene, camera }) {
  const keys = (r) => new Set(r.info.programs.map((p) => p.cacheKey));
  const before = keys(renderer), added = [];
  const variants = (sp) => {
    const v = [];
    const near = buildSpeciesMesh(sp, 3); near.castShadow = sp.length >= 1; v.push(near);   // sealife.js
    if ((sp.detail ?? 1) === 0) { const far = new THREE.InstancedMesh(buildSpeciesGeometry(sp, true), near.material, 3); far.customDepthMaterial = near.customDepthMaterial; far.castShadow = near.castShadow; v.push(far); }
    const tint = buildSpeciesMesh(sp, 3); tint.castShadow = false; tint.setColorAt(0, new THREE.Color('#ffb066')); v.push(tint);   // reef-life.js
    const herd = buildSpeciesMesh(sp, 3); herd.castShadow = true; herd.setColorAt(0, new THREE.Color('#ffb066')); v.push(herd);   // encounters.js, 1.5 m and over
    const quiet = buildSpeciesMesh(sp, 3); quiet.castShadow = false; v.push(quiet);   // schools, lagoons, caves, critters
    return v;
  };
  for (const sp of ALL_SPECIES) {
    for (const m of variants(sp)) {
      scene.add(m); renderer.render(scene, camera); scene.remove(m);
      for (const p of renderer.info.programs) if (!before.has(p.cacheKey)) { before.add(p.cacheKey); added.push(`${sp.id} (${sp.swim.mode}): ${p.cacheKey.split(',')[0]}`); }
      m.geometry.dispose();   // the materials stay: a disposed material can release a shared program and blur the count
    }
  }
  return added;
}

// The control: no stand-ins, so play links programs as the first fish of each mode appear.
{
  const W = world();
  await prewarmGame({ ...W, card: false });
  const added = drawLikePlay(W);
  ok('control: without the stand-ins, the first fish link programs in play', added.length > 0, `${added.length}: ${added.slice(0, 6).join('; ')}`);
}
// The fix: the stand-ins are in the scene, hidden, when the warm-up runs.
{
  const W = world();
  const warm = speciesShaderStandIns(ALL_SPECIES);
  ok('one stand-in per swim mode and one for the seals (their land pose, sealrig.js), plain and tinted', warm.children.length === 2 * (new Set(ALL_SPECIES.map((s) => s.swim.mode)).size + 1), `${warm.children.length} meshes: ${warm.children.map((m) => m.name).join(' ')}`);
  W.scene.add(warm);
  const p0 = W.renderer.info.programs.length;
  const stats = await prewarmGame({ ...W, card: false });
  ok('the warm-up links the stand-ins\' programs', W.renderer.info.programs.length > p0, `${p0} -> ${W.renderer.info.programs.length} programs`);
  ok('the stand-ins are hidden again after the warm-up', warm.visible === false && warm.children.every((m) => m.visible));
  const added = drawLikePlay(W);
  ok('with the stand-ins, no fish of any species links a program in play', added.length === 0, added.slice(0, 8).join('; '));
  // the hidden group is skipped by the frame's draw: no draw call and no shadow caster
  W.renderer.info.reset(); W.renderer.info.autoReset = false; W.renderer.render(W.scene, W.camera);
  const calls = W.renderer.info.render.calls;
  W.scene.remove(warm); W.renderer.info.reset(); W.renderer.render(W.scene, W.camera);
  ok('the hidden stand-ins add no draw calls to a frame', calls === W.renderer.info.render.calls, `${calls} with, ${W.renderer.info.render.calls} without`);
  void stats;
}
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
