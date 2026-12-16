// shared.js twinMaterial: a material shared by plain and instanced meshes makes three choose its program again at every switch
// between the two kinds in the draw list; a twin for one kind of user stops that and uses the very same program.
//   node --import ./tests/zone/on-index.mjs tests/perf/twin-material-node.mjs
// three's real WebGLRenderer on a context that draws nothing (mock-gl.mjs). A toon material like the shore kit's solid2 is drawn
// by plain meshes and by instanced ones with their own colours, at interleaved distances (so the draw list alternates).
// Passes when: the shared material re-enters getProgram every frame (the control: else the test proves nothing); with a twin
// for the instanced users it does not; the twin links no program of its own (same program cache keys); and the twin has the
// same settings, shader hook and cache key as the material it twins.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const THREE = await import('three');
const { mockGL } = await import('./mock-gl.mjs');
const { makeToonMaterial, twinMaterial } = await import('../../shared.js');
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };

function run(useTwin) {
  const { gl, canvas } = mockGL();
  const renderer = new THREE.WebGLRenderer({ canvas, context: gl });
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 1, 0.1, 1000);
  scene.add(new THREE.HemisphereLight(), new THREE.DirectionalLight());
  const mat = makeToonMaterial({ vertexColors: true, side: THREE.DoubleSide, key: 'twin-test' });
  const inst = useTwin ? twinMaterial(mat, 'instanced') : mat;
  const geo = new THREE.BoxGeometry(); geo.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(geo.attributes.position.count * 3).fill(1), 3));
  for (let i = 0; i < 8; i++) {
    const m = i % 2 ? new THREE.InstancedMesh(geo, inst, 2) : new THREE.Mesh(geo, mat);
    if (m.isInstancedMesh) { m.setColorAt(0, new THREE.Color(1, 0, 0)); m.setColorAt(1, new THREE.Color(0, 1, 0)); }
    m.position.set(0, 0, -3 - i * 2); scene.add(m);
  }
  let calls = 0; const count = (m) => { const f = m.customProgramCacheKey; m.customProgramCacheKey = function () { calls++; return f.call(this); }; };
  count(mat); if (inst !== mat) count(inst);
  renderer.render(scene, camera);   // first frame: every material picks its program
  calls = 0; for (let f = 0; f < 3; f++) renderer.render(scene, camera);
  return { perFrame: calls / 3, programs: renderer.info.programs.map((p) => p.cacheKey).sort().join('|'), mat, inst };
}
const shared = run(false), twin = run(true);
ok('control: one material for plain and instanced meshes re-enters getProgram every frame', shared.perFrame >= 4, `${shared.perFrame} a frame`);
ok('with a twin for the instanced meshes it does not', twin.perFrame === 0, `${twin.perFrame} a frame`);
ok('the twin links no program of its own (the same program cache keys)', twin.programs === shared.programs && twin.programs.length > 0);
{
  const m = twin.mat, t = twin.inst;
  ok('the twin is a separate material with the same settings', t !== m && t.type === m.type && t.color.equals(m.color) && t.side === m.side && t.vertexColors === m.vertexColors && t.gradientMap === m.gradientMap && t.transparent === m.transparent && t.opacity === m.opacity);
  ok('and the same shader hook and cache key', t.onBeforeCompile === m.onBeforeCompile && t.customProgramCacheKey() === m.customProgramCacheKey());
  ok('one twin per material and kind', twinMaterial(m, 'instanced') === t && twinMaterial(m, 'plain') !== t);
}
console.log(fails ? `${fails} check(s) failed` : 'twin material: all checks pass');
process.exit(fails ? 1 : 0);
