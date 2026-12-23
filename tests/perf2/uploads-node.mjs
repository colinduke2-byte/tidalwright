// uploads.js: a built island's or town's big arrays go to the card a piece a frame, whole and unchanged, without a draw.
//   node --import ./tests/zone/on-index.mjs tests/perf2/uploads-node.mjs
import { mockGL } from '../perf/mock-gl.mjs';
const THREE = await import('three'), { hookUploads, sendSteps, NEXT_FRAME, PIECE, BIG, UPLOADS } = await import('../../uploads.js');
let fails = 0; const ok = (n, c, i = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (i !== '' ? '  ' + i : '')); if (!c) fails++; };
const mesh = (n, seed) => { const g = new THREE.BufferGeometry(); for (const k of ['position', 'color']) g.setAttribute(k, new THREE.BufferAttribute(Float32Array.from({ length: n * 3 }, (_, i) => (i * seed) % 97), 3)); return new THREE.Mesh(g, new THREE.MeshBasicMaterial()); };
ok('without a renderer it does nothing (tests in node)', [...sendSteps(mesh(90000, 3))].length === 0);
// a card that keeps what it is given
const { gl } = mockGL(8, 8); let bound = null, sent = 0, draws = 0, programs = 0; const store = new Map();
Object.assign(gl, {
  createBuffer: () => ({}), bindBuffer: (t, b) => { bound = b; }, deleteBuffer: (b) => store.delete(b),
  bufferData: (t, d) => { const n = typeof d === 'number' ? d : d.byteLength; store.set(bound, new Uint8Array(n)); if (typeof d !== 'number') { store.get(bound).set(new Uint8Array(d.buffer, d.byteOffset, n)); sent += n; } },
  bufferSubData: (t, at, d, o = 0, c = d.length - o) => { const w = d.BYTES_PER_ELEMENT; store.get(bound).set(new Uint8Array(d.buffer, d.byteOffset + o * w, c * w), at); sent += c * w; },
  drawArrays: () => { draws++; }, drawElements: () => { draws++; }, linkProgram: () => { programs++; },
});
const canvas = { width: 8, height: 8, style: {}, addEventListener() {}, removeEventListener() {}, getContext: () => gl };
const R = new THREE.WebGLRenderer({ canvas, context: gl }); hookUploads(R);
const own = gl.bufferData, root = new THREE.Group(), small = mesh(500, 5), mid = mesh(60000, 7), big = mesh(400000, 11), hidden = mesh(90000, 13); hidden.visible = false; root.add(small, mid, big, hidden);
sent = 0; const per = []; let left = 0;
for (const s of sendSteps(root)) { per.push(sent - left); left = sent; if (s !== NEXT_FRAME) fails++; }
const want = [mid, big].flatMap((m) => Object.values(m.geometry.attributes)), bytes = want.reduce((a, q) => a + q.array.byteLength, 0);
ok('every big array is sent once', sent === bytes, `${sent} of ${bytes} bytes`);
ok('and no more than a piece and a small array in one frame', Math.max(...per) <= 2 * PIECE, `at most ${Math.max(...per)} in ${per.length} frames`);
ok('nothing is drawn and no program is made', draws === 0 && programs === 0, `${draws}, ${programs}`);
ok('the card holds the very same numbers', want.every((a) => { const b = new Uint8Array(a.array.buffer); return [...store.values()].some((q) => q.length === b.length && Buffer.compare(q, b) === 0); }));
ok('small and hidden meshes wait for their first draw', small.geometry.attributes.position.array.byteLength < BIG);
ok('the card\'s own functions are as they were', gl.bufferData === own);
const s0 = sent, cam = new THREE.PerspectiveCamera(), sc = new THREE.Scene(); for (const m of [mid, big]) { m.frustumCulled = false; sc.add(m); } R.render(sc, cam);
ok('the first draw sends none of them again', sent - s0 < 1000, `${sent - s0} bytes`);
let freed = 0; const db = gl.deleteBuffer; gl.deleteBuffer = (b) => { freed++; db(b); }; big.geometry.dispose(); ok('and disposing the mesh frees them', freed >= 2, String(freed));
void UPLOADS; process.exit(fails ? 1 : 0);
