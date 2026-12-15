// The crow's nest sits round its mast: node tests/ship/nest-node.mjs (no browser, a few seconds).
// For every boat the nest fits and every level of it, the nest is built (ship.js refitBoatModel) and its floor's centre is read
// from the drawn geometry (the vertex its floor's fan of triangles shares, on the centre plane). That centre must lie on the axis
// of the spar standing there (ship.js sparAxisZ: on a gaff rig above the iron cap, the topmast fidded before the lower mast's
// line), within TOL, and that axis must match the spar as drawn: the middle of the mast's own triangles at the floor's height.
// A level 2 or 3 nest on the ketch stood 0.7 m before her topmast (it was placed on the mast's foot line, not its rake).
import { register } from 'node:module';
register('./hooks.mjs', import.meta.url);
const THREE = await import('three');
const { createOcean, createBoat } = await import('../../ocean.js');
const S = await import('../../ship.js');
const Y = await import('../../shipyard.js');
const TOL = 0.07;   // m (the basic nest on a gaff rig stands 6 cm before the lower masthead, round the topmast's heel)
const scene = new THREE.Scene(), ocean = createOcean(scene);
const boat = createBoat(scene, ocean, { groundAt: () => -60, spawn: { x: 0, z: 0, heading: 0 } }), model = boat.debug.model;
// The vertices of the triangles tagged name (boat frame: the batches are built in it).
const inv = new THREE.Matrix4(), rel = new THREE.Matrix4(), v = new THREE.Vector3();
const verts = (name) => {
  const out = []; model.root.updateMatrixWorld(true); inv.copy(model.root.matrixWorld).invert();
  model.root.traverse((c) => {
    if (!c.isMesh || !c.userData.parts) return;
    rel.multiplyMatrices(inv, c.matrixWorld);
    const ps = c.userData.parts, P = c.geometry.attributes.position, I = c.geometry.index, n = I ? I.count : P.count;
    ps.forEach(([nm, s], i) => { if (nm !== name) return; const e = i + 1 < ps.length ? ps[i + 1][1] : n;
      for (let k = s; k < e; k++) { v.fromBufferAttribute(P, I ? I.getX(k) : k).applyMatrix4(rel); out.push([v.x, v.y, v.z]); } });
  });
  return out;
};
let bad = 0, n = 0;
for (let tier = 0; tier < S.RIG.length; tier++) for (let lv = 1; lv <= 3; lv++) {
  if (!Y.partFits(tier, 'nest')) continue;
  S.refitBoatModel(model, ocean.look, { tier, up: { nest: lv } });
  const G = S.RIG[tier]; let m = G.masts[0]; for (const q of G.masts) if (q.top > m.top) m = q;
  const mi = G.masts.indexOf(m), V = verts('nest');
  // the floor's centre: the point on the centre plane that most nest triangles share (each floor arc's two caps fan from it)
  const count = new Map(); for (const [x, y, z] of V) if (Math.abs(x) < 1e-4) { const k = y.toFixed(3) + ',' + z.toFixed(3); count.set(k, (count.get(k) || 0) + 1); }
  let best = null; for (const [k, c] of count) if (!best || c > best[1]) best = [k, c];
  const tag = `tier ${tier} nest ${lv}`;
  if (!best || best[1] < 8) { bad++; console.log(`FAIL ${tag}: no floor centre found in ${V.length} nest vertices`); continue; }
  const [cy, cz] = best[0].split(',').map(Number), az = S.sparAxisZ(G, m, cy);
  // the spar as drawn at that height: the middle (z) of where the mast's triangles cross that height, inside its own radius across.
  // (Not where a gaff mast is doubled, at the basic nest: there the lower masthead and the topmast's heel stand side by side.)
  const doubled = G.gaff && !m.pole && (cy - m.y) / Math.cos(m.rake) <= m.hounds + 0.7 + 0.05;
  const sl = [], W = verts('mast' + mi), rx = (m.r || 0.09 * (m.s || 1)) * 1.05;
  for (let i = 0; i + 2 < W.length && !doubled; i += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) {   // where each edge of its triangles crosses height cy
    const p = W[i + a], q = W[i + b]; if ((p[1] - cy) * (q[1] - cy) >= 0) continue;
    const u = (cy - p[1]) / (q[1] - p[1]), x = p[0] + u * (q[0] - p[0]); if (Math.abs(x) < rx) sl.push([x, cy, p[2] + u * (q[2] - p[2])]);
  }
  const dz = sl.length ? (Math.min(...sl.map((p) => p[2])) + Math.max(...sl.map((p) => p[2]))) / 2 : NaN;
  const off = cz - az, drawn = sl.length ? dz - az : 0; n++;
  const ok = Math.abs(off) <= TOL && Math.abs(drawn) <= TOL;
  if (!ok) bad++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${tag}: floor centre y ${cy.toFixed(2)} z ${cz.toFixed(3)}, spar axis z ${az.toFixed(3)} (off ${(off * 100).toFixed(1)} cm), spar as drawn ${sl.length ? (drawn * 100).toFixed(1) + ' cm' : (doubled ? 'not measured (doubled)' : 'none in the slice')}`);
}
console.log(bad ? `${bad} of ${n} FAIL` : `ALL PASS (${n} nests)`);
process.exit(bad ? 1 : 0);
