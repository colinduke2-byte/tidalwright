// Tidewright: big models sent to the graphics card in pieces, before they are first drawn (performance).
// Three sends a mesh's arrays the first time it is drawn: an island or the town that joins the scene whole sent up to 7 to 11 MB in one frame.
//   hookUploads(renderer)       once (index.html); without it sendSteps does nothing (tests in node)
//   yield* sendSteps(root)      at the end of a build in slices: one piece (an attribute array, about PIECE bytes) a frame, then it returns.
//                               An array over twice that is made empty and filled a part a frame. It yields NEXT_FRAME; a builder's loop stops for this frame when it sees that. Drained in one go it still works.
// How: one stand-in mesh whose material is hidden carries the array through a render of an empty scene: three uploads what a mesh in view needs
// and then lists nothing to draw, so there is no draw call, no program and no pixel. Only shown meshes with arrays of BIG bytes or more go this way.
import * as THREE from 'three';
export const NEXT_FRAME = 'next frame', PIECE = 1.2e6, BIG = 2.5e5;
export const UPLOADS = { pieces: 0, bytes: 0 };
let R = null, scene = null, camera = null, target = null, mesh = null;
export function hookUploads(renderer) {
  R = renderer; if (!R) return;
  scene = new THREE.Scene(); scene.matrixWorldAutoUpdate = false; camera = new THREE.Camera(); target = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
  const g = new THREE.BufferGeometry(); g.boundingSphere = new THREE.Sphere(); mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ visible: false })); mesh.frustumCulled = false; scene.add(mesh);
}
function send(list) {
  const was = R.getRenderTarget(), A = {}; list.forEach((a, i) => { A['a' + i] = a; }); mesh.geometry.attributes = A;
  try { R.setRenderTarget(target); R.render(scene, camera); } finally { mesh.geometry.attributes = {}; R.setRenderTarget(was); }
}
/** One big array: its buffer made at its size without data, then filled part by part (three's own update ranges). */
function* inParts(a) {
  const gl = R.getContext(), step = Math.ceil(PIECE / a.array.BYTES_PER_ELEMENT), own = Object.hasOwn(gl, 'bufferData'), was = gl.bufferData;
  yield NEXT_FRAME;
  gl.bufferData = (target, data, usage) => was.call(gl, target, data === a.array ? data.byteLength : data, usage);
  try { send([a]); } finally { if (own) gl.bufferData = was; else delete gl.bufferData; }
  const keep = a.onUploadCallback; a.onUploadCallback = () => {};
  try { for (let i = 0; i < a.array.length; i += step) { if (i) yield NEXT_FRAME; a.addUpdateRange(i, Math.min(step, a.array.length - i)); a.needsUpdate = true; send([a]); UPLOADS.pieces++; } } finally { a.onUploadCallback = keep; }
  keep.call(a);
  UPLOADS.bytes += a.array.byteLength;
}
export function* sendSteps(root) {
  if (!R || !root) return;
  const seen = new Set(), all = [];
  (function walk(o) { if (!o.visible) return; const g = o.geometry; if (g && g.attributes) for (const k in g.attributes) { const a = g.attributes[k]; if (a.isBufferAttribute && !a.isGLBufferAttribute && a.array && a.array.byteLength >= BIG && !seen.has(a)) { seen.add(a); all.push(a); } } for (const c of o.children) walk(c); })(root);
  let list = [], n = 0;
  for (const a of all) {
    if (a.array.byteLength > 2 * PIECE && !a.updateRanges.length) { if (n) { yield NEXT_FRAME; send(list); list = []; n = 0; } yield* inParts(a); continue; }
    if (n && n + a.array.byteLength > PIECE) { yield NEXT_FRAME; send(list); list = []; n = 0; }
    list.push(a); n += a.array.byteLength; UPLOADS.pieces++; UPLOADS.bytes += a.array.byteLength;
  }
  if (n) { yield NEXT_FRAME; send(list); yield NEXT_FRAME; }
}
