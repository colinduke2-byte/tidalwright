// node tests/traders/swing-node.mjs : the town ketch and the far trading ship each draw their hull and swinging sails as one
// mesh (trader-boat.js swingBatch, swingSync), headless in node. For the ketch (buildTrader) on many winds (trimTrader), and a
// rescue's ketch with her sails hidden, and for every far ship (buildFarTrader) on both tacks and with her sails down:
//   meshes   the ketch is two meshes (hull and sails, lamps), the far ship two (hull and sails, lights); nothing aims at the batch
//   copy     each sail's points in the batch are its own points through its pivot (as three would draw a mesh on that pivot),
//            its normals turned the same way; a hidden sail is all one point
//   facing   each copied triangle faces where three would face it: on a mirrored pivot (scale.x -1) the winding is turned,
//            as three turns the front face of a mirrored mesh, so the double-sided cloth is lit on the same side
//   bounds   the batch's bounding sphere holds every point however the sails swing
//   quiet    a sync with no pivot changed uploads nothing
// Prints PASS or FAIL per check and exits 1 on a failure.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const THREE = await import('three');
const { buildTrader, trimTrader, buildFarTrader, swingSync } = await import('../../trader-boat.js');
const { RIG } = await import('../../ship.js');
const { SHIPS } = await import('../../traders.js');
const Y = await import('../../shipyard.js');
let bad = 0;
const ok = (name, cond, info = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${info !== '' ? '  ' + info : ''}`); if (!cond) bad++; };

const v = new THREE.Vector3(), n = new THREE.Vector3(), nm = new THREE.Matrix3(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), f = new THREE.Vector3(), g0 = new THREE.Vector3();
/** Worst error of the batch against its pivots: [point error m, normal error, triangles facing wrong, points outside the sphere]. */
function check(mesh) {
  const G = mesh.geometry, P = G.attributes.position.array, N = G.attributes.normal.array, I = G.index.array, S = G.boundingSphere;
  let ep = 0, en = 0, face = 0, out = 0;
  for (let i = 0; i < P.length; i += 3) if (v.set(P[i], P[i + 1], P[i + 2]).distanceTo(S.center) > S.radius + 1e-4) out++;
  for (const q of mesh.userData.swing) {
    const M = q.g.matrix, det = M.determinant();
    nm.getNormalMatrix(M);
    for (let k = 0; k < q.n; k++) {
      const j = (q.v0 + k) * 3;
      if (!q.g.visible) { ep = Math.max(ep, v.set(P[j], P[j + 1], P[j + 2]).distanceTo(g0.setFromMatrixPosition(M))); continue; }
      v.fromArray(q.pos, k * 3).applyMatrix4(M); ep = Math.max(ep, v.distanceTo(a.set(P[j], P[j + 1], P[j + 2])));
      n.fromArray(q.nor, k * 3).applyMatrix3(nm).normalize(); en = Math.max(en, n.distanceTo(a.set(N[j], N[j + 1], N[j + 2])));
    }
    if (!q.g.visible) continue;
    for (let t = 0; t < q.ni; t += 3) {
      // the face three would draw: the local triangle through the pivot, its front turned when the pivot mirrors
      const L = (s) => new THREE.Vector3().fromArray(q.pos, (q.idx[t + s] - q.v0) * 3).applyMatrix4(M);
      const want = new THREE.Vector3().subVectors(L(1), L(0)).cross(new THREE.Vector3().subVectors(L(2), L(0))).multiplyScalar(det < 0 ? -1 : 1);
      const at = (s) => I[q.i0 + t + s] * 3;
      a.fromArray(P, at(0)); b.fromArray(P, at(1)); c.fromArray(P, at(2));
      f.subVectors(b, a).cross(c.sub(a));
      if (want.lengthSq() > 1e-10 && f.dot(want) <= 0) face++;
    }
  }
  return [ep, en, face, out];
}
const meshesOf = (root) => { let k = 0; root.traverse((o) => { if (o.isMesh) k++; }); return k; };
const fmt = (r) => `point ${r[0].toExponential(1)} m, normal ${r[1].toExponential(1)}, wrong faces ${r[2]}, outside ${r[3]}`;
const fine = (r) => r[0] < 1e-4 && r[1] < 1e-3 && r[2] === 0 && r[3] === 0;

// ── the town ketch ──
{
  const T = buildTrader('#f1e7d2', '#6a4a36', 31);
  const ray = []; T.hull.raycast(new THREE.Raycaster(new THREE.Vector3(0, 3, -30), new THREE.Vector3(0, 0, 1)), ray);
  ok('the ketch is two meshes (hull and sails in one, lamps), and nothing aims at the batch', meshesOf(T.root) === 2 && T.hull.userData.swing.length === 3 && ray.length === 0, `${meshesOf(T.root)} meshes`);
  let worst = [0, 0, 0, 0], tacks = new Set();
  for (let k = 0; k <= 40; k++) {
    const twa = -Math.PI + (2 * Math.PI * k) / 40; trimTrader(T, twa, 8, k / 40); tacks.add(Math.sign(T.pivots[0].g.scale.x));
    const r = check(T.hull); worst = worst.map((w, i) => Math.max(w, r[i]));
  }
  ok('on every wind each sail is where its pivot puts it, lit on the same side, inside the bounds (both tacks)', fine(worst) && tacks.size === 2, fmt(worst));
  trimTrader(T, 0.4, 8, 0);
  const pv = T.hull.geometry.attributes.position.version, iv = T.hull.geometry.index.version;
  swingSync(T.hull); trimTrader(T, 0.4, 8, 0); swingSync(T.hull);   // the same trim again: nothing moved
  ok('a sync with no pivot moved uploads nothing', T.hull.geometry.attributes.position.version === pv && T.hull.geometry.index.version === iv);
  // a rescue's ketch: sails hidden after building (rescues.js), and shown again
  for (const p of T.pivots) p.g.visible = false; swingSync(T.hull);
  const hid = check(T.hull);
  for (const p of T.pivots) p.g.visible = true; trimTrader(T, 0.9, 8, 0);
  const back = check(T.hull);
  ok('hidden sails are each one point, and come back where their pivots put them', fine(hid) && fine(back), `${fmt(hid)}; ${fmt(back)}`);
}

// ── the far ships ──
{
  let worst = [0, 0, 0, 0], two = true, names = [];
  for (const D of SHIPS) {
    const far = buildFarTrader(RIG[Y.tierOf(D.boat)], D.look, 3);
    if (meshesOf(far.root) !== 2) two = false;
    names.push(D.name);
    for (const [sx, up] of [[1, true], [-1, true], [1, true], [-1, false], [1, true]]) {
      far.sails.scale.x = sx; far.sails.visible = up; swingSync(far.hull);
      const r = check(far.hull); worst = worst.map((w, i) => Math.max(w, r[i]));
    }
  }
  ok('every far ship is two meshes (hull and sails in one, lights)', two, names.join(', '));
  ok('her sails on either tack and lowered are where the pivot puts them, lit on the same side, inside the bounds', fine(worst), fmt(worst));
}
console.log(bad ? `${bad} FAILED` : 'ALL PASS');
process.exit(bad ? 1 : 0);
