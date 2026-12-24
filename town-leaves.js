// Tidewright: the leaves of Gullhaven. The town's trees, hedges and garden plants were turned and twenty-sided lumps in the town's one solid
// mesh: beside the cut-out leaves of every other wood in the game they read as stones on sticks. Here the same crowns, standing where
// town-green.js and town-yards.js put them, get the game's own leaf cards (foliage.js), without a shadow of their own (the town's shadow
// proxy throws it, as before). The crowns are one mesh. What is small (garden plants, growth on the terraces, tufts) is a mesh for each of
// three parts of the town, drawn only within SMALL m, where it is more than a speck.
//
//   leafTarget()                      a target to hang on the near kit's pen (P.leaves). Without one the lumps are drawn as they were: the far
//                                     town, the shadow proxy and the tests that measure the plan do so.
//   mass(P, x, y, z, r, ry, n, col, o)   a leaf mass at a point of the pen's frame: a dark core and n cards
//   herb(P, x, y, z, r, h, col, o)       a small plant: cards standing round its middle
//   leafMeshes(B, frame, over)        generator: { meshes, tris, update(camera), dispose() }; frame: { toUV(x, z) -> [u, v] }
import * as THREE from 'three';
import * as S from './shore.js';
import { foliageMaterial, core, cluster } from './foliage.js';

const SMALL = 105, PARTS = 3, partOf = ([u, v]) => (u < -9 ? 0 : v > 0 ? 1 : 2);   // the combe, the east bank, the west bank
export const leafTarget = () => ({ big: new S.Builder(4711), small: Array.from({ length: PARTS }, (_, i) => new S.Builder(4712 + i)), part: null });
const CORE = new THREE.OctahedronGeometry(1, 0), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _k = new THREE.Color();
const at = (P, x, y, z) => new THREE.Vector3(x, y, z).applyMatrix4(P.m);
const into = (P, c, small) => (small ? P.leaves.small[P.leaves.toUV ? partOf(P.leaves.toUV(c.x, c.z)) : 0] : P.leaves.big);
/** col: [r, g, b] in linear light, the lump's own colour; the cards run from a little under it to a sunlit yellower green. */
export function mass(P, x, y, z, r, ry, n, col, o = {}) {
  const c = at(P, x, y, z), b = into(P, c, o.small ?? r < 0.62), g = new THREE.Color(col[0], col[1], col[2]), h = new THREE.Color(col[0] * 1.7, col[1] * 1.52, col[2] * 1.25), y0 = c.y - ry, w = o.sway ?? 0.03, ck = o.core ?? 0.3;
  const sway = (p) => w * Math.min(1, Math.max(0, (p.y - y0) / (2 * ry) + 0.3)), k01 = (p) => Math.min(1, Math.max(0, (p.y - y0) / (2 * ry)));
  if (ck) core(b, CORE, _m.compose(c, _q.setFromAxisAngle(_up, b.rng() * 6), _s.set(r * ck, ry * ck, r * ck)), (p) => _k.copy(g).multiplyScalar(0.62 + 0.3 * k01(p)), { sway });
  cluster(b, { c, rx: r, ry, rz: r, n, size: o.size ?? [r * 0.72, r * 1.08], cells: o.cells ?? ['bushy', 'twig'], belly: o.belly ?? 0.55, hole: 0.2, sway, col: (p, t) => _k.copy(g).lerp(h, Math.min(1, Math.max(0, k01(p) * 0.75 + t * 0.35 - 0.1))) });
}
export function herb(P, x, y, z, r, h, col, o = {}) {
  const c = at(P, x, y + h * 0.5, z), b = into(P, c, true), g = new THREE.Color(col[0], col[1], col[2]), hi = new THREE.Color(col[0] * 1.45, col[1] * 1.4, col[2] * 1.1), s = Math.max(r, h * 0.55), y0 = c.y - h * 0.5;
  cluster(b, { c, rx: r * 0.7, ry: h * 0.42, rz: r * 0.7, n: o.n ?? 3, size: [s * 1.25, s * 1.7], cells: o.cells ?? ['rosette'], belly: 1, hole: 0, sway: (p) => 0.012 * Math.max(0, (p.y - y0) / h), col: (p, t) => _k.copy(g).lerp(hi, Math.min(1, Math.max(0, (p.y - y0) / h * 0.7 + t * 0.3))) });
}
/** The steps of `it`, giving way only when over() says so. */
function* gently(it, over) { for (;;) { const r = it.next(); if (r.done) return r.value; if (over()) yield 'mesh:leaves'; } }
export function* leafMeshes(B, over = () => false) {
  const { mat } = foliageMaterial('tw-town-leaves'), meshes = []; let tris = 0;
  for (const [i, b] of [B.big, ...B.small].entries()) {
    if (!b.pos.length) continue; if (over()) yield 'mesh:leaves';
    const g = yield* gently(b.geometrySteps(true), over); g.computeBoundingSphere(); tris += b.tris;
    const m = new THREE.Mesh(g, mat); m.name = i ? 'town-leaves-low' : 'town-leaves'; m.castShadow = false; m.receiveShadow = false; m.userData.small = i > 0; meshes.push(m);
    b.pos = []; b.col = []; b.sway = []; b.lf = []; b.nrm = [];
  }
  const p = new THREE.Vector3();
  return {
    meshes, tris,
    /** The small growth of a part goes out with distance (a longer lens sees it from farther). */
    update(camera) { camera.getWorldPosition(p); const reach = SMALL * Math.tan(19 * Math.PI / 180) / Math.tan(Math.min(38, camera.fov || 38) * Math.PI / 360); for (const m of meshes) if (m.userData.small) { const s = m.geometry.boundingSphere, d = p.distanceTo(s.center) - s.radius; m.visible = d < reach * (m.visible ? 1.03 : 0.97); } },
    dispose() { for (const m of meshes) m.geometry.dispose(); },
  };
}
/** The leaves of a small place (a homestead, the Key's buildings) as one mesh, made at once from what mass() and herb() wrote on leafTarget()s: the crowns
 *  first and what is small after them, so that far off only the crowns are drawn. null when nothing grows. { mesh, tris, update(camera), dispose() } */
export function leavesNow(targets, name) {
  const b = new S.Builder(4711), put = (q) => {
    const n = q.pos.length; if (!n) return; for (const k of ['lf', 'nrm']) { while (b[k].length < b.pos.length) b[k].push(0); while (q[k].length < n) q[k].push(0); }
    for (const k of ['pos', 'col', 'lf', 'nrm', 'sway']) { const A = b[k], Q = q[k]; for (let i = 0; i < Q.length; i++) A.push(Q[i]); }
  };
  for (const t of targets) put(t.big); const big = b.pos.length / 3; for (const t of targets) for (const q of t.small) put(q); const all = b.pos.length / 3; if (!all) return null;
  const g = b.geometry(true); g.computeBoundingSphere(); const mesh = new THREE.Mesh(g, foliageMaterial('tw-town-leaves').mat), p = new THREE.Vector3(); mesh.name = name; mesh.castShadow = mesh.receiveShadow = false; let near = true;
  return {
    mesh, tris: all / 3,
    update(camera) { camera.getWorldPosition(p); const s = g.boundingSphere, d = p.distanceTo(s.center) - s.radius, to = d < SMALL * (near ? 1.03 : 0.97) * Math.tan(19 * Math.PI / 180) / Math.tan(Math.min(38, camera.fov || 38) * Math.PI / 360); if (to !== near) { near = to; g.setDrawRange(0, near ? all : big); } if (!near && !big) mesh.visible = false; },
    dispose() { g.dispose(); },
  };
}
