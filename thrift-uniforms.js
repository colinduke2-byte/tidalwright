// The numbers three.js sends to the graphics card, sent without garbage. Its own setters read a vector's x, y and z one by one and hand
// them over as single numbers: for the browser each of those is a small object, about 100 kB of them a frame in town and at the helm.
// Here the same values go through one typed array: written into it, compared with what the program was last given, and sent in one piece
// only when they differ, as three does. The card gets the same 32-bit numbers (a change too small for 32 bits is not sent again).
// Arrays of vectors (three's light probe, the lamps, the fog) are compared as well; three sends those every time.
//   thriftUniforms(renderer)   once, right after the renderer is made and before anything is drawn
// tests/perf2/thrift-node.mjs checks it call by call against three's own.
const T = [null, null, new Float32Array(2), new Float32Array(3), new Float32Array(4)];
const M = [];
/** What is in `t` against what was sent; copies it over and says whether anything is new. */
function fresh(t, c, n) { let d = false; for (let i = 0; i < n; i++) if (t[i] !== c[i]) { c[i] = t[i]; d = true; } return d; }
function take(v, t, n) {
  // (each class in a line of its own: a line that meets ten kinds of object, or a toArray that is given ten kinds of array, hands every number over as an object)
  if (v.isVector3 === true) { t[0] = v.x; t[1] = v.y; t[2] = v.z; return; }
  if (v.isColor === true) { t[0] = v.r; t[1] = v.g; t[2] = v.b; return; }
  if (v.isVector4 === true) { t[0] = v.x; t[1] = v.y; t[2] = v.z; t[3] = v.w; return; }
  if (v.isVector2 === true) { t[0] = v.x; t[1] = v.y; return; }
  if (v.toArray !== undefined) { v.toArray(t, 0); return; }
  if (v.x !== undefined) { t[0] = v.x; t[1] = v.y; if (n > 2) t[2] = v.z; if (n > 3) t[3] = v.w; } else if (v.r !== undefined) { t[0] = v.r; t[1] = v.g; t[2] = v.b; } else for (let i = 0; i < n; i++) t[i] = v[i];
}
function v2(gl, v) { const t = T[2]; take(v, t, 2); if (fresh(t, this.cache, 2)) gl.uniform2fv(this.addr, this.cache); }
function v3(gl, v) { const t = T[3]; take(v, t, 3); if (fresh(t, this.cache, 3)) gl.uniform3fv(this.addr, this.cache); }
function v4(gl, v) { const t = T[4]; take(v, t, 4); if (fresh(t, this.cache, 4)) gl.uniform4fv(this.addr, this.cache); }
const mat = (n) => { const t = M[n] = new Float32Array(n); return (v) => { t.set(v.elements === undefined ? v : v.elements); return t; }; };
const t3 = mat(9), t4 = mat(16);
function m3(gl, v) { if (fresh(t3(v), this.cache, 9)) gl.uniformMatrix3fv(this.addr, false, this.cache); }
function m4(gl, v) { if (fresh(t4(v), this.cache, 16)) gl.uniformMatrix4fv(this.addr, false, this.cache); }
// arrays: a flat Float32Array as it is, or one vector after the other
function gather(u, v, n) {
  if (v instanceof Float32Array) return v.length === u.cache.length ? v : null;
  const t = M[u.cache.length] ??= new Float32Array(u.cache.length);
  if (typeof v[0] === 'number') return null;
  for (let i = 0, o = 0; i < u.size; i++, o += n) {
    const q = v[i];
    if (q.isVector3 === true) { t[o] = q.x; t[o + 1] = q.y; t[o + 2] = q.z; } else if (q.isColor === true) { t[o] = q.r; t[o + 1] = q.g; t[o + 2] = q.b; } else if (q.isVector4 === true) { t[o] = q.x; t[o + 1] = q.y; t[o + 2] = q.z; t[o + 3] = q.w; }
    else if (q.elements !== undefined) t.set(q.elements, o); else q.toArray(t, o);
  }
  return t;
}
const arr = (n, send, own) => function (gl, v, textures) { const t = gather(this, v, n); if (t === null) { own.call(this, gl, v, textures); this.cache.fill(NaN); } else if (fresh(t, this.cache, t.length)) send(gl, this.addr, this.cache); };
const SEND = { 2: (gl, a, c) => gl.uniform2fv(a, c), 3: (gl, a, c) => gl.uniform3fv(a, c), 4: (gl, a, c) => gl.uniform4fv(a, c), 9: (gl, a, c) => gl.uniformMatrix3fv(a, false, c), 16: (gl, a, c) => gl.uniformMatrix4fv(a, false, c) };
const ONE = { 0x8b50: [2, v2], 0x8b51: [3, v3], 0x8b52: [4, v4], 0x8b5b: [9, m3], 0x8b5c: [16, m4] }, ARR = new Map();   // the types: vec2, vec3, vec4, mat3, mat4
function swap(U) {
  for (const u of U.seq) {
    if (u.seq) { swap(u); continue; }   // (a struct, or an array of them)
    const k = ONE[u.type]; if (!k) continue;
    if (u.size === undefined) { u.setValue = k[1]; u.cache = new Float32Array(k[0]).fill(NaN); }   // (NaN: nothing sent yet)
    else { let f = ARR.get(u.type); if (!f) ARR.set(u.type, f = arr(k[0], SEND[k[0]], u.setValue)); u.setValue = f; u.cache = new Float32Array(k[0] * u.size).fill(NaN); }
  }
}
export function thriftUniforms(renderer) {
  const L = renderer.info?.programs; if (!L || L.thrift) return false;
  // three makes a program's list of uniforms when it is first drawn with: that one call is where the setters are changed
  const add = (p) => { const get = p.getUniforms; p.getUniforms = function () { const U = get.call(p); p.getUniforms = get; swap(U); return U; }; };
  L.thrift = true; L.push = function (p) { if (p?.getUniforms) add(p); return Array.prototype.push.call(this, p); };
  return true;
}
