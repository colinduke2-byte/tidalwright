// The probe of tests/region/shift-scene.mjs (runs in the page; not a test by itself). It finds every stored world position
// the page can reach and reads it back after a shift of the moving origin (origin.js):
//   collect(roots, focus, R)  every position within R m of the focus (x, z): Vector3s and { x, z } objects, numeric pairs in
//                             typed and plain arrays (x then z one or two slots on), reached from roots (the module handles
//                             of window.__tw) by their own properties and getters; and every object in the scene (its world
//                             position) and every vertex or instance of a drawn buffer (in world metres). A record keeps a
//                             way back to its value (a path, or the object and slot), so `check` reads it again afterwards.
//   the check: `check` lists the records that did not move by exactly (-dx, -dz). Float64 values must move exactly (to 1e-9 m);
//                             a float32 slot must hold exactly fround(old - d) (the value a subtraction stores).
// Hidden objects are not looked at: one is placed again when it is shown, and the home sea's are hidden by the region gate.
// Positions far from the focus (more than R) are not looked at: they are directions, offsets, speeds and sizes (the focus
// is kilometres from local zero), or things of the home sea that the region gate and loader own (tasks 2.1 and 2.2).
export function createProbe(THREE) {
  const SKIP_CTOR = new Set(['Object3D', 'Scene', 'Mesh', 'Group', 'Points', 'Line', 'LineSegments', 'InstancedMesh', 'SkinnedMesh', 'Sprite', 'Camera',
    'PerspectiveCamera', 'OrthographicCamera', 'WebGLRenderer', 'WebGLRenderTarget', 'Bone', 'Skeleton', 'LOD', 'DirectionalLight', 'PointLight', 'SpotLight',
    'HemisphereLight', 'AmbientLight', 'AudioContext', 'BroadcastChannel', 'Promise', 'WeakMap', 'WeakSet', 'Window', 'AudioListener']);
  const skip = (v) => {
    if (v.isObject3D || v.isMaterial || v.isTexture || v.isBufferGeometry || v.isBufferAttribute || v.isInterleavedBuffer || v.isWebGLRenderTarget) return true;
    if (typeof Node !== 'undefined' && v instanceof Node) return true;
    if (typeof AudioNode !== 'undefined' && v instanceof AudioNode) return true;
    if (typeof Event !== 'undefined' && v instanceof Event) return true;
    const c = v.constructor && v.constructor.name;
    return !!c && SKIP_CTOR.has(c);
  };
  const near = (x, z, F, R) => Number.isFinite(x) && Number.isFinite(z) && Math.abs(x - F.x) < R && Math.abs(z - F.z) < R;

  function collect(roots, F, R, { maxNodes = 4e5, maxDepth = 9 } = {}) {
    const recs = [], seen = new Set();
    let nodes = 0;
    const arr = (a, path, owner, kind) => {   // numeric pairs: (i, i + 2) for xyz, (i, i + 1) for xz
      const n = a.length;
      for (let i = 0; i < n; i++) {
        const x = a[i];
        if (!(Math.abs(x - F.x) < R)) continue;
        for (const s of [2, 1]) if (i + s < n && near(x, a[i + s], F, R)) { recs.push({ kind, path, a, i, s, x, z: a[i + s], f32: a instanceof Float32Array, owner }); break; }
      }
    };
    const walk = (v, path, d) => {
      if (v === null || typeof v !== 'object' || seen.has(v) || ++nodes > maxNodes) return;
      seen.add(v);
      if (ArrayBuffer.isView(v)) { if (v instanceof Float32Array || v instanceof Float64Array) arr(v, path, null, 'typed'); return; }
      if (skip(v)) return;
      if (typeof v.x === 'number' && typeof v.z === 'number' && near(v.x, v.z, F, R)) recs.push({ kind: 'xz', path, o: v, x: v.x, z: v.z });
      if (d >= maxDepth) return;
      if (Array.isArray(v)) {
        if (v.length && typeof v[0] === 'number') { arr(v, path, null, 'array'); return; }
        for (let i = 0; i < v.length && i < 20000; i++) walk(v[i], path + '[' + i + ']', d + 1);
        return;
      }
      if (v instanceof Map) { let i = 0; for (const [k, x] of v) { if (i++ > 20000) break; walk(x, path + '.get(' + String(k).slice(0, 20) + ')', d + 1); } return; }
      if (v instanceof Set) { let i = 0; for (const x of v) { if (i > 20000) break; walk(x, path + '{' + i++ + '}', d + 1); } return; }
      // own data properties, and getters on the object or its class
      const keys = new Set(Object.keys(v));
      let p = Object.getPrototypeOf(v);
      while (p && p !== Object.prototype && p !== Array.prototype) {
        for (const k of Object.getOwnPropertyNames(p)) { const ds = Object.getOwnPropertyDescriptor(p, k); if (ds && ds.get) keys.add(k); }
        p = Object.getPrototypeOf(p);
      }
      for (const k of Object.getOwnPropertyNames(v)) { const ds = Object.getOwnPropertyDescriptor(v, k); if (ds && ds.get) keys.add(k); }
      for (const k of keys) {
        let x; try { x = v[k]; } catch { continue; }
        if (x && typeof x === 'object') walk(x, path + '.' + k, d + 1);
      }
    };
    for (const [name, r] of Object.entries(roots)) { try { walk(r, name, 0); } catch (e) { recs.push({ kind: 'error', path: name, msg: e.message }); } }
    return { recs, nodes };
  }

  // Every object in the scene by its world position, and every drawn buffer's vertices and instances in world metres.
  const _m = new THREE.Matrix4(), _v = new THREE.Vector3(), _e = new THREE.Matrix4();
  const label = (o) => { const p = []; for (let q = o; q && !q.isScene; q = q.parent) p.unshift((q.name || q.type) + (q.userData && q.userData.twShift ? '<' + q.userData.twShift + '>' : '')); return p.join('/'); };
  function collectScene(scene, F, R) {
    scene.updateMatrixWorld(true);
    const recs = [];
    // Drawn things only (a hidden object is placed again when it is shown; the home sea's hidden groups are the region gate's).
    scene.traverseVisible((o) => {
      const e = o.matrixWorld.elements;
      if (near(e[12], e[14], F, R)) recs.push({ kind: 'object', path: label(o), o, x: e[12], z: e[14] });
      const g = o.geometry;
      if (!g || !g.attributes || !g.attributes.position) return;
      const P = g.attributes.position, n = Math.min(P.count, 300000);
      if (P.isInterleavedBufferAttribute) return;
      // Look only at buffers drawn in world metres: some vertex near the focus once the object's matrix is applied, while the
      // object itself is far (an object near the focus moves with its own position, and its buffer is its own business).
      if (near(e[12], e[14], F, R)) return;
      let hit = 0;
      for (let i = 0; i < n; i += Math.max(1, (n / 256) | 0)) { _v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld); if (near(_v.x, _v.z, F, R)) { hit++; break; } }
      if (hit) {
        const a = P.array, s = P.itemSize, ident = o.matrixWorld.equals(_e.identity());
        for (let i = 0; i < n; i++) {
          _v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld);
          if (near(_v.x, _v.z, F, R)) recs.push({ kind: 'vertex', path: label(o) + ' vertex ' + i, attr: P, mw: o, i, ident, x: _v.x, z: _v.z, a, s, f32: a instanceof Float32Array });
        }
      }
      if (o.isInstancedMesh && o.count) {
        for (let i = 0; i < o.count; i++) {
          o.getMatrixAt(i, _m); _m.premultiply(o.matrixWorld);
          const me = _m.elements;
          if (near(me[12], me[14], F, R)) recs.push({ kind: 'instance', path: label(o) + ' instance ' + i, im: o, i, x: me[12], z: me[14] });
        }
      }
    });
    return recs;
  }

  const resolve = (roots, path) => {
    // path: name.a.b[3].get(k){2} ...
    const toks = path.match(/^[^.[{]+|\.[^.[{]+|\[\d+\]|\{\d+\}/g);
    let v = roots[toks[0]];
    for (const t of toks.slice(1)) {
      if (v == null) return undefined;
      if (t[0] === '.') { const k = t.slice(1); if (k.startsWith('get(')) { const key = k.slice(4, -1); let f; for (const [kk, x] of v) if (String(kk).slice(0, 20) === key) { f = x; break; } v = f; } else v = v[k]; }
      else if (t[0] === '[') v = v[+t.slice(1, -1)];
      else { const i = +t.slice(1, -1); v = [...v][i]; }
    }
    return v;
  };
  // Reads a record's value now.
  function now(rec, roots, scene) {
    switch (rec.kind) {
      case 'xz': { const o = resolve(roots, rec.path) ?? rec.o; return [o.x, o.z, o === rec.o]; }
      case 'typed': case 'array': { const a = resolve(roots, rec.path) ?? rec.a; return [a[rec.i], a[rec.i + rec.s], a === rec.a]; }
      case 'object': { rec.o.updateMatrixWorld(true); const e = rec.o.matrixWorld.elements; return [e[12], e[14], true]; }
      case 'vertex': { rec.mw.updateMatrixWorld(true); _v.fromBufferAttribute(rec.attr, rec.i).applyMatrix4(rec.mw.matrixWorld); return [_v.x, _v.z, true]; }
      case 'instance': { rec.im.updateMatrixWorld(true); rec.im.getMatrixAt(rec.i, _m); _m.premultiply(rec.im.matrixWorld); return [_m.elements[12], _m.elements[14], true]; }
    }
    return [NaN, NaN, false];
  }
  function check(recs, dx, dz, roots, scene) {
    scene.updateMatrixWorld(true);
    const bad = [];
    for (const r of recs) {
      if (r.kind === 'error') { bad.push({ path: r.path, why: r.msg }); continue; }
      const [x, z] = now(r, roots, scene);
      const f32 = r.f32 || r.kind === 'vertex' || r.kind === 'instance';
      const wantX = r.x - dx, wantZ = r.z - dz;
      // float32 storage: a subtraction stores fround(old - d); world positions through a float32 matrix or buffer round the same way
      const tol = (w) => (f32 ? Math.max(1e-9, 2 * Math.abs(w - Math.fround(w)) + Math.abs(w) * 2 ** -23 * 2) : 1e-9);
      const okX = Math.abs(x - wantX) <= tol(wantX), okZ = Math.abs(z - wantZ) <= tol(wantZ);
      if (!okX || !okZ) bad.push({ path: r.path, kind: r.kind, before: [r.x, r.z], after: [x, z], moved: [x - r.x, z - r.z] });
    }
    return bad;
  }
  return { collect, collectScene, check, resolve };
}
