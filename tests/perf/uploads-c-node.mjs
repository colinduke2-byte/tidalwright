// Perf review 2, package C (P2-05 town and ship, P2-12): two writers send less, and the GPU still holds what they wrote. Node only:
//   node --import ./tests/zone/on-index.mjs tests/perf/uploads-c-node.mjs
// three's real WebGLRenderer over a mock context that keeps every buffer's bytes (as tests/perf/instup-node.mjs):
// 1. Ravenhithe's lights (regions/north/lights.js): over 3000 random frames of an evening by the hearth (now and then the hour, and so the lit windows, changing; the camera
//    near and far so the glow is drawn or not, frames not drawn) the GPU copy of the glow's colours equals the array after every
//    frame it is drawn; once the windows have settled, the hearth's flicker sends a small part of what a whole buffer per change was.
// 2. The furled-sail rolls (ship.js makeBundles): rolls redrawn with new shapes but the same cloth, band and stripe do not send their
//    colours; a new colour does; the GPU copy of the colours equals the array after every drawn frame.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const THREE = await import('three');
const { mockGL } = await import('./mock-gl.mjs');
let fails = 0;
const ok = (name, c, info = '') => { console.log(`${c ? 'PASS' : 'FAIL'}  ${name}${info ? '  ' + info : ''}`); if (!c) fails++; };

function rig() {
  const { gl, canvas } = mockGL(8, 8);
  let bound = null; const io = new Map(), bufOf = new Map(), watch = new Set();
  gl.createBuffer = () => ({ data: null });
  gl.bindBuffer = (t, b) => { bound = b; };
  gl.bufferData = (t, src) => { bound.data = new Uint8Array(src.buffer.slice(src.byteOffset, src.byteOffset + src.byteLength)); for (const a of watch) if (a.array === src) { bufOf.set(a, bound); io.set(a, (io.get(a) || 0) + src.byteLength); } };
  gl.bufferSubData = (t, dst, src, srcOff = 0, len = 0) => {
    const B = src.BYTES_PER_ELEMENT, n = len || (src.length - srcOff), bytes = new Uint8Array(src.buffer, src.byteOffset + srcOff * B, n * B);
    bound.data.set(bytes, dst); for (const [a, b] of bufOf) if (b === bound) io.set(a, (io.get(a) || 0) + bytes.length);
  };
  const renderer = new THREE.WebGLRenderer({ canvas, context: gl });
  const same = (a) => { const B = bufOf.get(a); if (!B) return false; const w = new Uint8Array(a.array.buffer, a.array.byteOffset, a.array.byteLength); return Buffer.compare(Buffer.from(w), Buffer.from(B.data.subarray(0, w.length))) === 0; };
  return { renderer, io, watch, same };
}
let s = 7; const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };

// ---- 1. Ravenhithe's glow
{
  const { SHARED } = await import('../../shared.js');
  const { default: P } = await import('../../regions/north/region.js');
  const FL = await import('../../regions/north/islands/fjordland.js');
  const T = await import('../../regions/north/town.js');
  const LG = await import('../../regions/north/lights.js');
  const LF = P.atlas.islands.find((I) => I.kind === 'fjordland'), H0 = FL.shape(LF).height, H = (x, z) => H0(x, z) ?? P.seabed(x, z);
  const spec = T.lightSpec(T.ravenhithe(), H), L = LG.createLights(spec), R = rig(), scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
  scene.add(L.group); const col = L.glow.geometry.attributes.color; R.watch.add(col);
  if (SHARED.lamp) SHARED.lamp.value = 1;
  let bad = 0, drawn = 0, changes = 0, t = 0, hour = 20, last = -1;
  const near = new THREE.Vector3(spec.hearth.x + 6, spec.hearth.y + 1.6, spec.hearth.z), far = new THREE.Vector3(spec.centre.x + 5000, 10, spec.centre.z);
  let s0 = 0, c0 = 0;
  for (let f = 0; f < 3600; f++) {
    t += 1 / 60;
    if (f === 3000) { s0 = R.io.get(col) || 0; c0 = changes; }   // the last 600 frames: a steady evening, the windows settled
    if (f < 2400 && rnd() < 0.0007) hour = rnd() * 24;   // now and then the lit windows change (each eases over a few seconds)
    if (f < 2400 && SHARED.lamp && rnd() < 0.0004) SHARED.lamp.value = rnd() < 0.5 ? 0.6 : 1;
    const cam = rnd() < 0.05 ? far : near;
    L.update(1 / 60, t, { cam, hour });
    if (col.version !== last) { changes++; last = col.version; }
    if (rnd() < 0.1) continue;   // a frame not drawn
    camera.position.copy(cam); R.renderer.render(scene, camera);
    if (!L.glow.visible) continue;
    drawn++; if (!R.same(col)) bad++;
  }
  const sent = (R.io.get(col) || 0) - s0, n = changes - c0, whole = n * col.array.byteLength;
  ok(`Ravenhithe glow: the GPU holds the colours bit for bit in all ${drawn} drawn frames`, drawn > 1000 && bad === 0, `${bad} wrong`);
  ok(`Ravenhithe glow, settled by the hearth: ${(sent / 1024).toFixed(1)} KB sent in 600 frames for ${n} flickers (a whole buffer each: ${(whole / 1024).toFixed(0)} KB)`, n > 50 && sent < whole / 10);
}

// ---- 2. furled sail rolls
{
  const SHIP = await import('../../ship.js');
  const LOOK = { sailGlow: { value: 0.3 } };
  const B = SHIP.makeBundles(8, 48, LOOK, new THREE.MeshBasicMaterial()), R = rig(), scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
  scene.add(B.mesh, B.ties); B.mesh.frustumCulled = false;
  const g = B.mesh.geometry, col = g.attributes.color, pos = g.attributes.position; R.watch.add(col); R.watch.add(pos);
  const cloth = [new THREE.Color('#f1e7d2'), new THREE.Color('#c9955a')], band = new THREE.Color('#3d5a6c');
  let bad = 0, drawn = 0, colourChanges = 0, rolls = 0, ci = 0;
  const A = new THREE.Vector3(), Bp = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  for (let f = 0; f < 1500; f++) {
    if (rnd() < 0.01) { ci ^= 1; colourChanges++; }   // a refit: new cloth
    B.begin(true, false);
    const n = 1 + Math.floor(rnd() * 3);
    for (let r = 0; r < n; r++) { A.set(r, 1 + rnd() * 0.01 * (f % 7), 0); Bp.set(r, 1, 3 + (f % 5) * 0.01); B.roll(A, Bp, up, 0.1, 0.08, 3, 0.2, cloth[ci], band, r === 1 ? 2 : 0, r); rolls++; }
    if (rnd() < 0.1) continue;
    R.renderer.render(scene, camera); drawn++;
    if (!R.same(col) || !R.same(pos)) bad++;
  }
  const sent = R.io.get(col) || 0;
  ok(`furled rolls: the GPU holds the shapes and colours bit for bit in all ${drawn} drawn frames`, bad === 0, `${bad} wrong`);
  ok(`furled rolls: the colours went to the GPU ${(sent / col.array.byteLength).toFixed(0)} times for ${colourChanges} colour changes over ${rolls} rolls (they used to go with every new shape)`, sent <= (colourChanges * 3 + 3) * col.array.byteLength && sent > 0);
}
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
