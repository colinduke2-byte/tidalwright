// The catamaran as built (fleet.js, ship.js RIG[8]), headless in node: node tests/fleet/cat-build.mjs
// Two hulls with freeboard and sheer, each with her own deck; a slatted platform clear of the water on crossbeams; a low pod
// the helmsman sees over; no rail across the stern; the two rudders and the tiller bar one skinned mesh, the bar following
// the helm's tiller and both rudders' tillers following the bar; the sea's own lines (catProfile) as they were.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const THREE = await import('three');
const { createOcean, createBoat } = await import('../../ocean.js');
const { refitBoatModel, RIG } = await import('../../ship.js');
const Y = await import('../../shipyard.js');
const { FLEET, catProfile, catHullLines } = await import('../../fleet.js');
let fails = 0;
const check = (ok, text) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}`); if (!ok) fails++; };
const CAT = Y.tierOf('catamaran'), G = RIG[CAT], T = FLEET.cat;

// the sea's lines (the hull mask, the two wakes) are the old ones: 0.68 m sheer amidships, 0.83 at the stem
{ const pr = catProfile(G, 24); let sMax = 0; for (let i = 0; i < 24; i++) sMax = Math.max(sMax, pr.data[i * 4 + 1]);
  check(Math.abs(sMax - 0.83) < 1e-6 && Math.abs(pr.data[12 * 4 + 1] - 0.68) < 1e-6, `the sea knows her hulls as before (sheer ${pr.data[12 * 4 + 1].toFixed(2)} amidships, ${sMax.toFixed(2)} at the stem)`); }
// her hulls: freeboard and sheer
{ const L = catHullLines(G), mid = L.S[3], stem = L.S[L.S.length - 1];
  check(mid >= 1.0 && stem >= 1.5 && stem - mid > 0.4, `each hull stands ${mid.toFixed(2)} m out of the water amidships and ${stem.toFixed(2)} m at the stem`);
  check(L.P.every((p, i) => p > 0 && p <= 1.0) && L.P.length === L.S.length, 'each station of a hull has its own section power (broad at the waterline as before, flaring above it)'); }
// the platform and the pod
{ const under = T.deck - T.thick, h = G.houses[0], roof = T.deck + h.h + 0.09, eye = 0.78 + 0.303 + 0.72;
  check(under >= 0.6, `the platform's slats are ${T.thick} m thick, their undersides ${under.toFixed(2)} m above the water (the old bridge deck: 0.52, its pod 0.35)`);
  check(T.beams.length >= 3 && T.beams.slice(1).every((b) => T.deck - T.thick - b.d >= 0.38) && T.deck - T.thick - T.beams[0].d >= 0.32, `${T.beams.length} crossbeams under it, the after beam's underside ${(T.deck - T.thick - T.beams[0].d).toFixed(2)} m above the water (it carries the boarding platform), the rest at least ${Math.min(...T.beams.slice(1).map((b) => T.deck - T.thick - b.d)).toFixed(2)} m`);
  check(roof < eye - 0.1, `the pod's roof (${roof.toFixed(2)} m) is under the helmsman's eye (${eye.toFixed(2)} m): he sees over it`); }

// the model
const scene = new THREE.Scene(), ocean = createOcean(scene);
const boat = createBoat(scene, ocean, { groundAt: () => -30, spawn: { x: 0, z: 0, heading: 0 } });
const model = boat.debug.model;
for (const lv of [0, 3]) {
  const up = {}; for (const k of Y.UP_KEYS) up[k] = Math.min(lv, Y.UPGRADES[k].levels.length);
  refitBoatModel(model, ocean.look, Y.specOf(Y.cleanYard({ tier: CAT, owned: [CAT], up, look: {}, name: 'Sea Otter' }), 3));
  const rud = []; model.root.traverse((o) => { if (o.name === 'ship-moving' && o.userData.steer) rud.push(o); });
  check(rud.length === 1 && rud[0].isSkinnedMesh && rud[0].userData.steer.bones.length === 3, `parts at level ${lv}: both rudders, the bar between them and the wheel are in the one skinned mesh of her moving gear (${rud.length} found)`);
  const parts = []; model.root.traverse((o) => { if (o.isMesh && o.userData.parts) parts.push(o); });
  const range = (name) => { for (const m of parts) { const p = m.userData.parts, i = p.findIndex((q) => q[0] === name); if (i >= 0) return [m, p[i][1], i + 1 < p.length ? p[i + 1][1] : m.geometry.attributes.position.count]; } return null; };
  const rails = range('rails');   let nRail = 0; if (rails) nRail = rails[2] - rails[1];
  check(rails && nRail < 1500, `no baluster wall across her stern: one rail on posts (${Math.round(nRail / 3)} triangles; the old taffrail had 16 turned balusters)`);
  for (const n of ['housetrunk', 'catbeam', 'keel', 'cattillerbar', 'catnet', 'catspine']) check(!!range(n), `she has her ${n}`);
  // the steering: the bar follows the helm's tiller, each rudder's tiller end stays on the bar
  const sk = rud[0], st = sk.userData.steer, R = T.rudder, La = R.bar - R.z, Lc = R.bar - R.helm;
  let worst = 0, a0 = 0;
  for (const a of [-0.45, -0.2, 0, 0.3, 0.45]) {
    st.rotation.y = a; sk.updateMatrixWorld(true);
    const bar = st.bones[2].position, dx = Lc * Math.sin(a);
    worst = Math.max(worst, Math.abs(bar.x - dx));
    for (const b of st.bones.slice(0, 2)) { const e = new THREE.Vector3(0, 0, La).applyQuaternion(b.quaternion); worst = Math.max(worst, Math.abs(e.x - bar.x), Math.abs(e.z - La - bar.z)); }
    a0 = Math.max(a0, Math.abs(st.bones[0].rotation.y));
  }
  check(worst < 1e-6 && a0 > 0.12, `the bar slides with the helm's tiller and both rudders follow it (worst gap ${worst.toExponential(1)} m, the rudders turn to ${a0.toFixed(2)} rad)`);
}
console.log(fails ? `${fails} check(s) failed` : 'all catamaran build checks pass');
process.exit(fails ? 1 : 0);
