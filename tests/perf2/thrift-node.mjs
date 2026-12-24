// thrift-uniforms.js against three's own setters: the same scenes drawn by two renderers, one of them with thriftUniforms. At every draw call each
// uniform of the program in use must hold the same 32-bit numbers in both. Vectors, colours, plain arrays, structs, arrays of each, matrices; values
// that change, stay, change by less than 32 bits, go to NaN and back, and two materials that take turns in one program.
// And lod.js's depth materials by kind: the shadow pass asks three to choose no program anew once it has run, and draws the same casters.
//   node --import ./tests/zone/on-index.mjs tests/perf2/thrift-node.mjs
import * as THREE from 'three';
import { mockGL } from '../perf/mock-gl.mjs';
import { thriftUniforms } from '../../thrift-uniforms.js';
import { hookShadowPass } from '../../lod.js';
let bad = 0; const ok = (c, s) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', s); };
const LIST = [['modelViewMatrix', 0x8b5c, 1], ['projectionMatrix', 0x8b5c, 1], ['modelMatrix', 0x8b5c, 1], ['normalMatrix', 0x8b5b, 1], ['cameraPosition', 0x8b51, 1], ['a1', 0x1406, 1], ['a2', 0x8b50, 1], ['a3', 0x8b51, 1], ['a4', 0x8b52, 1], ['col', 0x8b51, 1], ['flat3', 0x8b51, 1], ['q', 0x8b52, 1],
  ['m3', 0x8b5b, 1], ['m4', 0x8b5c, 1], ['arr2[0]', 0x8b50, 3], ['arr3[0]', 0x8b51, 4], ['arr4[0]', 0x8b52, 2], ['cols[0]', 0x8b51, 2], ['fl3[0]', 0x8b51, 4], ['plain3[0]', 0x8b51, 2], ['mats[0]', 0x8b5c, 2], ['S.dir', 0x8b51, 1], ['S.k', 0x1406, 1], ['L[0].col', 0x8b51, 1], ['L[1].col', 0x8b51, 1], ['L[0].sz', 0x8b50, 1], ['L[1].sz', 0x8b50, 1]];
function rec() {
  const { gl, canvas } = mockGL(8, 8), at = new Map(), draws = [], sent = { n: 0 }; let prog = null;
  const num = (v) => (typeof v === 'number' ? [Math.fround(v)] : Array.from(v, Math.fround)), set = (l, v) => { sent.n++; at.set(l.p + ':' + l.name, num(v)); };
  const own = { getProgramParameter: (p, k) => (k === gl.ACTIVE_UNIFORMS ? LIST.length : k === gl.ACTIVE_ATTRIBUTES ? 0 : true), getActiveUniform: (p, i) => ({ name: LIST[i][0], type: LIST[i][1], size: LIST[i][2] }), getUniformLocation: (p, name) => ({ p: p.id, name }), useProgram: (p) => { prog = p?.id; },
    uniform1f: (l, x) => set(l, x), uniform2f: (l, x, y) => set(l, [x, y]), uniform3f: (l, x, y, z) => set(l, [x, y, z]), uniform4f: (l, x, y, z, w) => set(l, [x, y, z, w]) };
  for (const n of [1, 2, 3, 4]) own[`uniform${n}fv`] = (l, v) => set(l, v); for (const n of [2, 3, 4]) own[`uniformMatrix${n}fv`] = (l, t, v) => set(l, v);
  const snap = (...a) => { draws.push(JSON.stringify([a.length > 3 ? a.slice(0, 5) : a, [...at].filter(([k]) => k.startsWith(prog + ':')).map(([k, v]) => [k, v.map(String)]).sort((x, y) => (x[0] < y[0] ? -1 : 1))])); };
  for (const k of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) own[k] = snap;
  const g2 = new Proxy(gl, { get: (t, k) => own[k] ?? t[k] }); canvas.getContext = () => g2;
  return { gl: g2, canvas, draws, sent };
}
const V2 = THREE.Vector2, V3 = THREE.Vector3, V4 = THREE.Vector4, C = THREE.Color;
function run(thrift) {
  const R = rec(), r = new THREE.WebGLRenderer({ canvas: R.canvas, context: R.gl }); if (thrift && !thriftUniforms(r)) throw new Error('not hooked');
  let s = 7; const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return (s / 4294967296 - 0.5) * 20; }, v2 = () => new V2(rnd(), rnd()), v3 = () => new V3(rnd(), rnd(), rnd()), v4 = () => new V4(rnd(), rnd(), rnd(), rnd()), c = () => new C(rnd(), rnd(), rnd()), m4 = () => new THREE.Matrix4().set(...Array.from({ length: 16 }, rnd));
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(); cam.position.set(1, 2, 9);
  const make = () => new THREE.ShaderMaterial({ vertexShader: 'void main(){}', fragmentShader: 'void main(){}', uniforms: { a1: { value: rnd() }, a2: { value: v2() }, a3: { value: v3() }, a4: { value: v4() }, col: { value: c() }, flat3: { value: [rnd(), rnd(), rnd()] }, q: { value: new THREE.Quaternion(rnd(), rnd(), rnd(), rnd()) },
    m3: { value: new THREE.Matrix3().set(...Array.from({ length: 9 }, rnd)) }, m4: { value: m4() }, arr2: { value: [v2(), v2(), v2()] }, arr3: { value: [v3(), v3(), v3(), v3()] }, arr4: { value: [v4(), v4()] }, cols: { value: [c(), c()] }, fl3: { value: Float32Array.from({ length: 12 }, rnd) }, plain3: { value: [1, 2, 3, 4, 5, rnd()] }, mats: { value: [m4(), m4()] },
    S: { value: { dir: v3(), k: 2 } }, L: { value: [{ col: c(), sz: v2() }, { col: c(), sz: v2() }] } } });
  const A = make(), B = make(); B.uniforms.arr4 = A.uniforms.arr4; const geo = new THREE.BoxGeometry(), all = []; for (let i = 0; i < 6; i++) { const m = new THREE.Mesh(geo, i & 1 ? B : A); m.position.set(i - 3, 0, 0); m.frustumCulled = false; scene.add(m); all.push(m); }
  for (let f = 0; f < 60; f++) {
    const U = (f & 1 ? A : B).uniforms, k = f % 12;
    if (k === 1) U.a3.value.y += 1; if (k === 2) U.a3.value.x += 1e-12; if (k === 3) U.a4.value.w = NaN; if (k === 4) U.a4.value.w = 1; if (k === 5) U.arr3.value[2].z = rnd(); if (k === 6) U.fl3.value[7] = rnd(); if (k === 7) U.fl3.value = Float32Array.from({ length: 12 }, rnd);
    if (k === 8) U.L.value[1].sz.set(rnd(), 0); if (k === 9) { U.col.value = c(); U.plain3.value[4] = rnd(); } if (k === 10) U.mats.value[1].elements[3] = rnd(); if (k === 11) { U.a2.value = v2(); U.m3.value.elements[0] = -0; U.flat3.value[1] = rnd(); }
    cam.position.x += 0.1; all[f % 6].rotation.y += 0.3; r.render(scene, cam);
  }
  return R;
}
const a = run(false), b = run(true); let off = 0; for (let i = 0; i < a.draws.length; i++) if (a.draws[i] !== b.draws[i]) { if (!off++) console.log(a.draws[i].slice(0, 1500), '\n', b.draws[i]?.slice(0, 1500)); }
ok(a.draws.length === 360 && a.draws.length === b.draws.length && !off, `${a.draws.length} draws with the same numbers in every uniform (${off} differ)`);
ok(b.sent.n < a.sent.n, `${a.sent.n} sends by three, ${b.sent.n} here (an array two materials share is not sent twice)`);

// the shadow pass
function shadows(hook) {
  const R = rec(), r = new THREE.WebGLRenderer({ canvas: R.canvas, context: R.gl }); r.shadowMap.enabled = true; if (hook) hookShadowPass(r);
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(), sun = new THREE.DirectionalLight(); cam.position.z = 9; sun.castShadow = true; sun.position.set(3, 5, 2); scene.add(sun, sun.target);
  const geo = new THREE.BoxGeometry(); { const n = geo.attributes.position.count; geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(n * 4), 4)); geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(new Float32Array(n * 4).fill(0.25), 4)); } const M = () => new THREE.MeshLambertMaterial(), leaf = new THREE.MeshLambertMaterial({ map: new THREE.Texture(), alphaTest: 0.5 });
  for (let i = 0; i < 4; i++) { const inst = new THREE.InstancedMesh(geo, M(), 2), skin = new THREE.SkinnedMesh(geo, M()), one = new THREE.Mesh(geo, i === 2 ? leaf : M()); if (i & 1) inst.setColorAt(0, new C(1, 0, 0)); const bone = new THREE.Bone(); skin.add(bone); skin.bind(new THREE.Skeleton([bone])); for (const m of [inst, skin, one]) { m.castShadow = true; m.frustumCulled = false; scene.add(m); } }
  let n = 0, asked = 0, seen = null; const f = THREE.Material.prototype.customProgramCacheKey, sm = r.shadowMap.render; let on = false; r.shadowMap.render = function (...q) { on = true; sm.apply(this, q); on = false; }; const rb = r.renderBufferDirect; r.renderBufferDirect = function (...q) { if (on) n++; return rb.apply(this, q); };
  THREE.Material.prototype.customProgramCacheKey = function () { if (on) asked++; return f.call(this); };
  r.render(scene, cam); r.render(scene, cam); n = asked = 0; r.render(scene, cam); seen = scene.children.find((o) => o.isMesh).customDepthMaterial; THREE.Material.prototype.customProgramCacheKey = f; return { n, asked, seen, programs: r.info.programs.length, leaf: !!leaf };
}
const s0 = shadows(false), s1 = shadows(true);
ok(s0.n === 12 && s1.n === 12, `the pass draws ${s0.n} casters without the hook, ${s1.n} with it`); ok(s0.asked > 4 && s1.asked === 0, `programs chosen anew in a settled pass: ${s0.asked} without, ${s1.asked} with`);
ok(s1.seen === undefined && s1.programs <= s0.programs, `outside the pass a mesh has no depth material of its own; ${s0.programs} and ${s1.programs} programs`);
console.log(bad ? `${bad} FAIL` : 'ALL PASS'); process.exit(bad ? 1 : 0);
