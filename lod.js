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
