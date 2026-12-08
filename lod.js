// Distance LOD for instanced scenery (performance pass, agent P).
// createChunkedInstances splits one big instanced set into square cells, one InstancedMesh per non-empty cell, so:
//  - frustum culling skips cells out of view (in the main pass and in the sun's shadow pass),
//  - each cell thins out with distance from the focus (instances are kept in their random scatter order, so drawing
//    only the first `count` of a cell is an even thinning, not a hole),
//  - beyond `lodD` a cell draws a cheaper geometry (same look from afar), beyond `farD` it is hidden.
// update(x, y, z) is cheap (a few float ops per cell, no allocation); call it every frame with the focus.
import * as THREE from 'three';


/**
 * @param {object} o
 *   geo, material: near geometry and material; lodGeo: cheaper geometry for far cells (optional, same attributes)
 *   matrices: Matrix4[] (one per instance), colors: Color[] | null
 *   cell: cell size in m (default 32); cast / receive: shadows; name: mesh name
 *   fullD: full density up to this distance; farD: hidden beyond; minK: density left at farD (0..1); lodD: switch to lodGeo
 *   yRange: [lo, hi] extra vertical extent added to each cell's box (instances are on the ground; their height)
 */
export function createChunkedInstances(o) {
  const cell = o.cell ?? 32, group = new THREE.Group(); group.name = o.name ?? 'chunked';
  const byKey = new Map();
  o.matrices.forEach((m, i) => {
    const e = m.elements, k = Math.floor(e[12] / cell) + ',' + Math.floor(e[14] / cell);
    let c = byKey.get(k); if (!c) byKey.set(k, c = []); c.push(i);
  });
  const chunks = [];
  for (const ids of byKey.values()) {
    const im = new THREE.InstancedMesh(o.geo, o.material, ids.length);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    ids.forEach((id, j) => {
      const m = o.matrices[id], e = m.elements; im.setMatrixAt(j, m);
      if (o.colors && o.colors[id]) im.setColorAt(j, o.colors[id]);
      x0 = Math.min(x0, e[12]); x1 = Math.max(x1, e[12]); y0 = Math.min(y0, e[13]); y1 = Math.max(y1, e[13]); z0 = Math.min(z0, e[14]); z1 = Math.max(z1, e[14]);
    });
    im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.castShadow = !!o.cast; im.receiveShadow = o.receive ?? true; im.name = group.name;
    im.computeBoundingSphere();   // over all instances with the (larger) near geometry; kept when the geometry swaps
    const yr = o.yRange ?? [0, 2];
    chunks.push({ im, n: ids.length, x0, x1, y0: y0 + yr[0], y1: y1 + yr[1], z0, z1, count: ids.length, lod: false });
    group.add(im);
  }
  const fullD = o.fullD ?? 40, farD = o.farD ?? 150, minK = o.minK ?? 0.2, lodD = o.lodD ?? Infinity;
  const stats = { cells: chunks.length, shown: 0, instances: 0 };
  function update(x, y, z) {
    let shown = 0, inst = 0;
    for (let i = 0; i < chunks.length; i++) {
      const c = chunks[i];
      const dx = x < c.x0 ? c.x0 - x : x > c.x1 ? x - c.x1 : 0;
      const dy = y < c.y0 ? c.y0 - y : y > c.y1 ? y - c.y1 : 0;
      const dz = z < c.z0 ? c.z0 - z : z > c.z1 ? z - c.z1 : 0;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d > farD) { c.im.visible = false; continue; }
      c.im.visible = true; shown++;
      const k = d <= fullD ? 1 : 1 - (1 - minK) * (d - fullD) / (farD - fullD);
      const count = Math.max(1, Math.round(c.n * k));
      if (count !== c.count) { c.count = count; c.im.count = count; }
      const lod = !!o.lodGeo && d > lodD;
      if (lod !== c.lod) { c.lod = lod; c.im.geometry = lod ? o.lodGeo : o.geo; }
      inst += count;
    }
    stats.shown = shown; stats.instances = inst;
  }
  function dispose() { for (const c of chunks) c.im.dispose(); }
  return { group, update, stats, chunks, dispose };
}

/** Matrices and colours out of an existing InstancedMesh (to re-split it with createChunkedInstances). */
export function instancesOf(im) {
  const matrices = [], colors = im.instanceColor ? [] : null;
  for (let i = 0; i < im.count; i++) {
    matrices.push(im.getMatrixAt(i, new THREE.Matrix4()));
    if (colors) colors.push(im.getColorAt(i, new THREE.Color()));
  }
  return { matrices, colors };
}

// ───────────────────────── one frame's building time, shared (Phase 4 performance pass) ─────────────────────────
// Several modules build in time slices (terrain tiles, islands, the town, the coral reefs), each with its own few
// milliseconds per frame; when they all had work in the same frame the slices added up to a hitch. world.js writes here
// how long its own building took this frame, and the modules that run after it take that off their own slice.
export const FRAME_WORK = { ms: 0 };
/** A module's slice this frame: its usual budget, less what world.js already spent (never under 1 ms, so it always advances). */
export const sliceMs = (own, frame = 6) => Math.max(1, Math.min(own, frame - FRAME_WORK.ms));

// ───────────────────────── shadows only near the focus (Phase 4 performance pass) ─────────────────────────
// One InstancedMesh for a whole island (all its gorse, all its rocks) is one draw call, but its bounding sphere covers the
// island, so the sun's shadow pass draws every instance although the shadow map only covers a box around the focus.
// shadowNear(im) stops `im` casting and returns a second InstancedMesh that holds only the instances inside the shadow box
// and is drawn in the shadow pass alone (its instance count is zero while the main pass runs, so it costs no draw call
// and no triangles there). The look does not change: the same instances cast the same shadows as before.
const _sx = new THREE.Vector3(), _sy = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
let _sun = null;
function shadowHalf(obj) {   // half width of the sun's shadow box (the directional light in the scene; 90 m if none is found)
  if (_sun && _sun.parent) return _sun.shadow.camera.right;
  let root = obj; while (root.parent) root = root.parent;
  _sun = null; root.traverse((o) => { if (!_sun && o.isDirectionalLight && o.castShadow) _sun = o; });
  return _sun ? _sun.shadow.camera.right : 90;
}
/** The sun's shadow box half width, for callers that cull their own casters (terrain.js). */
export const sunShadowHalf = shadowHalf;
/**
 * A mesh that is drawn in the sun's shadow pass only: a cheaper stand-in caster for something whose own mesh stops casting.
 * It is an InstancedMesh with one instance whose count is zero while the main pass runs (no draw call, no triangles there).
 */
export function shadowOnly(geometry, material) {
  const m = new THREE.InstancedMesh(geometry, material, 1);
  m.setMatrixAt(0, new THREE.Matrix4()); m.castShadow = true; m.receiveShadow = false; m.frustumCulled = false; m.matrixAutoUpdate = false;
  m.onBeforeRender = () => { m.count = 0; }; m.onAfterRender = () => { m.count = 1; };
  m.raycast = () => {};   // not a thing in the world: rays (aiming, picking) pass through
  return m;
}
/**
 * @param {THREE.InstancedMesh} im  a static instanced set that casts shadows (its matrices are not changed)
 * @param {object} o  pad: extra margin in m (covers the focus moving between refreshes); move: refresh after the focus moved this far
 * @returns {{ mesh, update(focus, sunDir), stats }}  add `mesh` beside `im`; call update every frame (cheap unless it refreshes)
 */
export function shadowNear(im, o = {}) {
  // a copy of the matrices: lodSplit (below) re-packs im's own array into near and far instances
  const n = im.count, src = Float32Array.from(im.instanceMatrix.array.subarray(0, n * 16)), pad = o.pad ?? 10, move = o.move ?? 6;
  im.castShadow = false;
  if (!im.geometry.boundingSphere) im.geometry.computeBoundingSphere();
  const bs = im.geometry.boundingSphere, gr = bs.radius + bs.center.length();
  // per instance: position and reach (the geometry's radius times the largest scale)
  const reach = new Float32Array(n);
  for (let i = 0; i < n; i++) { const q = i * 16; reach[i] = gr * Math.sqrt(Math.max(src[q] ** 2 + src[q + 1] ** 2 + src[q + 2] ** 2, src[q + 4] ** 2 + src[q + 5] ** 2 + src[q + 6] ** 2, src[q + 8] ** 2 + src[q + 9] ** 2 + src[q + 10] ** 2)); }
  const mesh = new THREE.InstancedMesh(im.geometry, im.material, n);
  if (im.customDepthMaterial) mesh.customDepthMaterial = im.customDepthMaterial;
  mesh.name = 'shadow-' + im.name; mesh.castShadow = true; mesh.receiveShadow = false; mesh.frustumCulled = false; mesh.count = 0; mesh.visible = false;
  mesh.matrixAutoUpdate = false; mesh.matrix.copy(im.matrix);
  let live = 0;
  mesh.onBeforeRender = () => { mesh.count = 0; };          // main pass: draw nothing
  mesh.onAfterRender = () => { mesh.count = live; };
  mesh.raycast = () => {};
  const stats = { n, near: 0, refreshes: 0 };
  let lx = Infinity, lz = Infinity, sdx = 0, sdy = 0, sdz = 0;
  function update(focus, sunDir) {
    const dx = focus.x - lx, dz = focus.z - lz;
    if (dx * dx + dz * dz < move * move && sunDir.x * sdx + sunDir.y * sdy + sunDir.z * sdz > 0.9998) return;
    lx = focus.x; lz = focus.z; sdx = sunDir.x; sdy = sunDir.y; sdz = sunDir.z;
    const half = shadowHalf(im) + pad + move;
    // the shadow camera's axes, as three's lookAt builds them (it looks down the sun direction, up = +y)
    _sx.crossVectors(_up, sunDir); if (_sx.lengthSq() < 1e-8) _sx.set(1, 0, 0); _sx.normalize(); _sy.crossVectors(sunDir, _sx);
    const dst = mesh.instanceMatrix.array, ax = _sx.x, az = _sx.z, bx = _sy.x, by = _sy.y, bz = _sy.z;
    let k = 0;
    for (let i = 0; i < n; i++) {
      const q = i * 16, rx = src[q + 12] - lx, ry = src[q + 13], rz = src[q + 14] - lz, r = half + reach[i];
      const u = rx * ax + rz * az; if (u > r || u < -r) continue;
      const v = rx * bx + ry * by + rz * bz; if (v > r || v < -r) continue;
      const d = k * 16; for (let j = 0; j < 16; j++) dst[d + j] = src[q + j];
      k++;
    }
    live = k; mesh.count = k; mesh.visible = k > 0; mesh.instanceMatrix.needsUpdate = true;
    stats.near = k; stats.refreshes++;
  }
  return { mesh, update, stats };
}

// ───────────────────────── a cheaper geometry far from the focus (Phase 6 performance pass) ─────────────────────────
// The island scatter (gorse, heath, tussock...) is one InstancedMesh per kind for the whole island, drawn with its full
// geometry however far away the instance is. From the Gullhaven harbour most of the cliffs' bushes are 250 m and more away,
// where a 400-triangle bush covers a few pixels. lodSplit(im, lodGeo) keeps in `im` only the instances within nearD of the
// focus and draws the others in a second InstancedMesh with lodGeo (same attributes and material, fewer leaf cards).
// It re-packs when the focus has moved `move` metres: a copy of at most a few thousand matrices, no allocation.
/**
 * @param {THREE.InstancedMesh} im  a static instanced set (its matrices are not changed elsewhere; shadowNear copies them first)
 * @param {THREE.BufferGeometry} lodGeo  the far geometry
 * @param {object} o  nearD: full geometry within this distance (m, on the ground plane); move: re-pack after the focus moved this far
 * @returns {{ mesh, update(focus), hide(bool), stats }}  add `mesh` beside `im`; hide() replaces setting im.visible
 */
export function lodSplit(im, lodGeo, o = {}) {
  const n = im.count, nearD = o.nearD ?? 170, move = o.move ?? 12, D2 = nearD * nearD;
  const srcM = Float32Array.from(im.instanceMatrix.array.subarray(0, n * 16));
  const srcC = im.instanceColor ? Float32Array.from(im.instanceColor.array.subarray(0, n * 3)) : null;
  const mesh = new THREE.InstancedMesh(lodGeo, im.material, n);
  if (srcC) mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
  if (im.customDepthMaterial) mesh.customDepthMaterial = im.customDepthMaterial;
  mesh.name = im.name + '-far'; mesh.castShadow = im.castShadow; mesh.receiveShadow = im.receiveShadow;
  mesh.matrixAutoUpdate = false; mesh.matrix.copy(im.matrix);
  if (!im.boundingSphere) im.computeBoundingSphere();
  mesh.boundingSphere = im.boundingSphere.clone();   // over every instance: the sets only re-pack, so it still holds both
  mesh.count = 0; mesh.visible = false;
  const nm = im.instanceMatrix.array, nc = srcC ? im.instanceColor.array : null, fm = mesh.instanceMatrix.array, fc = srcC ? mesh.instanceColor.array : null;
  const stats = { n, near: n, far: 0, refreshes: 0 };
  let lx = Infinity, lz = Infinity, hidden = false, nNear = n, nFar = 0;
  const show = () => { im.visible = !hidden && nNear > 0; mesh.visible = !hidden && nFar > 0; };
  function update(focus) {
    const dx = focus.x - lx, dz = focus.z - lz;
    if (dx * dx + dz * dz < move * move) return;
    lx = focus.x; lz = focus.z;
    let a = 0, b = 0;
    for (let i = 0; i < n; i++) {
      const q = i * 16, rx = srcM[q + 12] - lx, rz = srcM[q + 14] - lz, near = rx * rx + rz * rz < D2;
      const dm = near ? nm : fm, d = (near ? a : b) * 16;
      for (let j = 0; j < 16; j++) dm[d + j] = srcM[q + j];
      if (srcC) { const dc = near ? nc : fc, e = (near ? a : b) * 3, c = i * 3; dc[e] = srcC[c]; dc[e + 1] = srcC[c + 1]; dc[e + 2] = srcC[c + 2]; }
      if (near) a++; else b++;
    }
    nNear = a; nFar = b; im.count = a; mesh.count = b;
    im.instanceMatrix.needsUpdate = mesh.instanceMatrix.needsUpdate = true;
    if (srcC) im.instanceColor.needsUpdate = mesh.instanceColor.needsUpdate = true;
    stats.near = a; stats.far = b; stats.refreshes++;
    show();
  }
  function hide(h) { hidden = !!h; show(); }
  return { mesh, update, hide, stats };
}
