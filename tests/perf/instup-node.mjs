// P2-05 (perf review 2): instup.js's upChanged sends an instanced attribute only when its drawn items changed. This runs three's
// real WebGLRenderer over a mock context that keeps every buffer's bytes, and checks after each drawn frame that the GPU copy of
// the drawn items equals the array bit for bit, through random frames: items changed or not, the count growing and shrinking,
// frames that are not drawn, the mesh hidden, another writer flagging the whole buffer, -0 and NaN. It counts the bytes and
// the calls against upTo (which sends the drawn range every frame).
//   node --import ./tests/zone/on-index.mjs tests/perf/instup-node.mjs
import * as THREE from 'three';
import { mockGL } from './mock-gl.mjs';
import { upTo, upChanged } from '../../instup.js';
let fails = 0;
const ok = (name, c, info = '') => { console.log(`${c ? 'ok  ' : 'FAIL'} ${name}${info ? '  ' + info : ''}`); if (!c) fails++; };

function rig() {
  const { gl, canvas } = mockGL(8, 8);
  let bound = null; const io = { bytes: 0, calls: 0 };
  gl.createBuffer = () => ({ data: null });
  gl.bindBuffer = (t, b) => { bound = b; };
  gl.bufferData = (t, src) => { bound.data = new Uint8Array(src.buffer.slice(src.byteOffset, src.byteOffset + src.byteLength)); io.bytes += src.byteLength; io.calls++; };
  gl.bufferSubData = (t, dst, src, srcOff = 0, len = 0) => {
    const B = src.BYTES_PER_ELEMENT, n = len || (src.length - srcOff), bytes = new Uint8Array(src.buffer, src.byteOffset + srcOff * B, n * B);
    bound.data.set(bytes, dst); io.bytes += bytes.length; io.calls++;
  };
  const renderer = new THREE.WebGLRenderer({ canvas, context: gl });
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
  const geo = new THREE.BoxGeometry(), CAP = 64;
  const iA = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 4), 4); iA.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('iA', iA);
  const mesh = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial(), CAP); mesh.frustumCulled = false; mesh.count = 0;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(mesh);
  return { renderer, scene, camera, mesh, iA, io, gl };
}
// the GPU bytes of an attribute: find its buffer through three's attributes cache (renderer internals are not exported, so the
// mock records which buffer was bound when the attribute's array was first given)
function run(mode, seed) {
  const R = rig(); const { mesh, iA, io } = R;
  const bufOf = new Map();   // attribute -> mock buffer, caught at bufferData
  const bd = R.gl.bufferData; R.gl.bufferData = (t, src, u) => { bd(t, src, u); for (const a of [mesh.instanceMatrix, iA]) if (src === a.array) bufOf.set(a, R.glBound()); };
  let cur = null; const bb = R.gl.bindBuffer; R.gl.bindBuffer = (t, b) => { cur = b; bb(t, b); }; R.glBound = () => cur;
  let s = seed; const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const vals = [0, -0, 1, 2.5, NaN, -3];
  let bad = 0, drawn = 0, n = 10;
  const prev = { m: new Float32Array(mesh.instanceMatrix.array.length), a: new Float32Array(iA.array.length) };
  for (let f = 0; f < 4000; f++) {
    if (rnd() < 0.15) n = Math.floor(rnd() * 64);   // the count moves
    const still = rnd() < 0.6;   // most frames nothing changes
    for (const [a, p] of [[mesh.instanceMatrix, prev.m], [iA, prev.a]]) {
      const len = n * a.itemSize;
      if (still) { for (let i = 0; i < len; i++) a.array[i] = p[i]; }   // the writer rewrites the same values
      else { const k = Math.floor(rnd() * Math.max(1, len)); for (let i = 0; i < len; i++) a.array[i] = i === k || rnd() < 0.05 ? vals[Math.floor(rnd() * vals.length)] : p[i]; }
      for (let i = 0; i < len; i++) p[i] = a.array[i];
    }
    mesh.count = n; mesh.visible = n > 0 && rnd() > 0.05;   // sometimes hidden
    for (const a of [mesh.instanceMatrix, iA]) (mode === 'changed' ? upChanged : upTo)(a, n);
    if (rnd() < 0.02) { for (let i = 0; i < 3; i++) mesh.instanceMatrix.array[i] = rnd(); mesh.instanceMatrix.needsUpdate = true; if (rnd() < 0.5) for (let i = 0; i < 3; i++) prev.m[i] = mesh.instanceMatrix.array[i]; }   // another writer (an origin shift; or a one-frame change the writer puts back)
    if (rnd() < 0.1) continue;   // a frame that is not drawn
    R.renderer.render(R.scene, R.camera);
    if (!mesh.visible) continue;
    drawn++;
    for (const a of [mesh.instanceMatrix, iA]) {
      const B = bufOf.get(a); if (!B) { bad++; continue; }
      const want = new Uint8Array(a.array.buffer, 0, n * a.itemSize * 4), got = B.data.subarray(0, want.length);
      if (Buffer.compare(Buffer.from(want), Buffer.from(got)) !== 0) { if (!bad) console.log(`  ${mode}: frame ${f}, ${a === iA ? 'iA' : 'instanceMatrix'} differs on the GPU`); bad++; }
    }
  }
  return { bad, drawn, bytes: io.bytes, calls: io.calls };
}
for (const seed of [1, 2, 3]) {
  const A = run('upTo', seed), B = run('changed', seed);
  ok(`seed ${seed}: upTo keeps the drawn items right (the reference)`, A.bad === 0, `${A.drawn} frames drawn, ${A.bad} wrong`);
  ok(`seed ${seed}: upChanged keeps the drawn items bit-equal on the GPU every drawn frame`, B.bad === 0, `${B.drawn} frames drawn, ${B.bad} wrong`);
  ok(`seed ${seed}: and sends less`, B.bytes < A.bytes * 0.7 && B.calls < A.calls, `bytes ${A.bytes} -> ${B.bytes}, calls ${A.calls} -> ${B.calls}`);
}
process.exit(fails ? 1 : 0);
