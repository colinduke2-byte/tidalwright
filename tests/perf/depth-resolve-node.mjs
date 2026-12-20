// The scene buffer's depth is resolved only for photo mode (perf review 2, P2-10 a), node only:
//   node --import ./tests/zone/on-index.mjs tests/perf/depth-resolve-node.mjs
// post.js draws the scene into a 4x multisampled buffer that three resolves after the pass, colour and depth. Only keepDepth()
// (photo mode's depth of field) reads the resolved depth, so the depth is resolved only while photo mode asks for it. On three's
// real WebGLRenderer over a context that draws nothing (mock-gl.mjs, with antialias and half-float targets) every GL call of a
// frame is logged. Passes when: in play the resolve blit carries colour only and three tells the driver the depth is not needed
// (invalidateFramebuffer), and nothing else in the frame changes (the same calls with the same arguments otherwise); with
// photo mode's depth asked for, or post.depthResolve on, the frame is the old one call for call (colour and depth resolved).
import * as THREE from 'three';
import { mockGL } from './mock-gl.mjs';
import { createPost } from '../../post.js';
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };
const { gl: base, canvas } = mockGL(64, 36);
let log = null;
const gl = new Proxy(base, { get(t, k) {
  if (k === 'getContextAttributes') return () => ({ alpha: true, antialias: true, depth: true, stencil: false, premultipliedAlpha: true, preserveDrawingBuffer: false });
  if (k === 'getExtension') return (n) => (/multisampled_render_to_texture/i.test(n) ? null : t.getExtension(n));   // (as on a desktop browser: a resolve blit)
  if (k === 'getSupportedExtensions') return () => ['EXT_color_buffer_float', 'EXT_color_buffer_half_float'];
  const v = t[k];
  if (typeof v === 'function' && log && typeof k === 'string' && /^[a-z]/.test(k)) return (...a) => { log.push(k + '(' + a.map((x) => (x && typeof x === 'object' ? (Array.isArray(x) ? '[' + x.join(',') + ']' : 'o') : String(x))).join(',') + ')'); return v(...a); };
  return v;
} });
canvas.getContext = () => gl;
const renderer = new THREE.WebGLRenderer({ canvas, context: gl });
const post = createPost(renderer);
ok('control: the post passes are on and the scene buffer is multisampled', post.enabled && post.sceneTarget.samples >= 0);
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 100);
scene.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial()));
camera.position.set(0, 0, 4);
post.bloom = false;   // (fewer calls to compare; the bloom chain is not touched)
const frame = () => { log = []; post.render(scene, camera); const l = log; log = null; return l; };
for (let i = 0; i < 3; i++) frame();
ok('control: the scene buffer is multisampled once sized', post.sceneTarget.samples === 4, `${post.sceneTarget.samples} samples`);
const C = base.COLOR_BUFFER_BIT, D = base.DEPTH_BUFFER_BIT, N = base.NEAREST;
const blits = (l) => l.filter((s) => s.startsWith('blitFramebuffer('));
const now = frame();
post.depthResolve = true; const old = frame(); post.depthResolve = false;
ok('in play the resolve carries colour only', blits(now).length === 1 && blits(now)[0].endsWith(`,${C},${N})`), blits(now).join(' '));
ok('before (post.depthResolve) it carried colour and depth', blits(old).length === 1 && blits(old)[0].endsWith(`,${C | D},${N})`), blits(old).join(' '));
const inv = (l) => l.filter((s) => s.startsWith('invalidateFramebuffer('));
ok('three tells the driver the depth is not needed', inv(now).length === inv(old).length + 2, `${inv(now).length} against ${inv(old).length}`);
{
  const a = now.filter((s) => !s.startsWith('blitFramebuffer(') && !s.startsWith('invalidateFramebuffer('));
  const b = old.filter((s) => !s.startsWith('blitFramebuffer(') && !s.startsWith('invalidateFramebuffer('));
  ok('nothing else in the frame changes (every other GL call the same, in the same order)', a.length === b.length && a.every((s, i) => s === b[i]), `${a.length} and ${b.length} calls`);
}
{
  let asked = 0; post.photo = { on: true, depth: true, target: null, finish(r, depthOk) { asked += depthOk ? 1 : 0; } };
  const ph = frame(); post.photo = null;
  ok('photo mode asking for depth: colour and depth resolved, and keepDepth() copies it', blits(ph).some((s) => s.endsWith(`,${C | D},${N})`)) && blits(ph).some((s) => s.endsWith(`,${D},${N})`)) && asked === 1, blits(ph).join(' '));
}
console.log(fails ? `${fails} check(s) failed` : 'ALL PASS'); process.exit(fails ? 1 : 0);
