// Round stems, the wet on leaves, and low plants on slopes: node --import ./tests/zone/on-index.mjs tests/veg/tube-node.mjs
//  1. no palm trunk narrows between its rings (they pinched to a tenth where the trunk passed the upright), and a green shaft closes its top;
//  2. ringOn never makes a tube narrower than it was, over 20,000 random paths, and leaves a gently bent one exactly alone;
//  3. leaves, grass and earth take the wet softly, decks and stone as before;
//  4. a fern on a bank leans out with it, its foot on the ground.
import * as THREE from 'three';
import * as S from '../../shore.js';
import '../../flora.js';
import { ringOn, mulberry } from '../../islands/common.js';
import { WET_APPLY, wetApply } from '../../wet.js';
let bad = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) bad++; };
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

const thin = [];
for (const k of ['palm0', 'palm1', 'palm2', 'palm3']) {
  const p = S.libGeo(k).geo.attributes.position, get = (n) => V().fromBufferAttribute(p, n); let lo = 9;
  for (let s = 0; s < 8; s++) {   // the trunk comes first: eight lengths of six sides, two triangles each
    const A = [], B = []; for (let q = 0; q < 6; q++) { const o = (s * 6 + q) * 6; A.push(get(o)); B.push(get(o + 2)); }
    const mid = (P) => P.reduce((t, v) => t.add(v), V()).divideScalar(6), a = mid(A), b = mid(B), c = a.clone().add(b).multiplyScalar(0.5);
    for (let q = 0; q < 6; q++) lo = Math.min(lo, A[q].clone().add(B[q]).multiplyScalar(0.5).distanceTo(c) / ((A[q].distanceTo(a) + B[q].distanceTo(b)) / 2));
  }
  thin.push(lo);
}
ok(thin.every((v) => v > 0.93), `palm trunks keep their width between the rings: ${thin.map((v) => v.toFixed(2)).join(', ')} of it at the narrowest`);

{
  const rng = mulberry(11), level = (t) => V().crossVectors(Math.abs(t.y) > 0.95 ? V(1, 0, 0) : V(0, 1, 0), t).normalize(); let worse = 0, moved = 0, was = 1, now = 1, gentle = 0;
  const twist = (n0, t0, n1, t1) => { const r = n0.clone().applyQuaternion(new THREE.Quaternion().setFromUnitVectors(t0, t1)); return Math.cos(Math.acos(Math.max(-1, Math.min(1, r.dot(n1)))) / 2); };
  for (let k = 0; k < 20000; k++) {
    const t = V(rng() - 0.5, rng() * (k % 3), rng() - 0.5).normalize(), bend = 0.05 + rng() * 0.5; let n0 = level(t), n1 = n0.clone(), t0 = t.clone(), a = 1, b = 1, touched = false;
    for (let i = 0; i < 6; i++) {
      t.x += (rng() - 0.5) * bend; t.y += (rng() - 0.5) * bend; t.z += (rng() - 0.5) * bend; t.normalize();
      const old = level(t), nu = old.clone(); ringOn(nu, t, n1, t0); if (old.distanceTo(nu) > 1e-9) touched = true;
      a = Math.min(a, twist(n0, t0, old, t)); b = Math.min(b, twist(n1, t0, nu, t)); n0 = old; n1 = nu; t0 = t.clone();
    }
    if (touched) moved++; if (b < Math.min(a, 0.98) - 1e-9) worse++; was = Math.min(was, a); now = Math.min(now, b); if (!touched && Math.abs(a - b) > 1e-12) gentle++;
  }
  ok(!worse && !gentle && moved > 100, `20,000 random tubes: ${moved} changed, ${worse} narrower than before; the narrowest was ${was.toFixed(2)} of its width and is ${now.toFixed(2)}`);
}

ok(wetApply('boat-deck') === WET_APPLY && wetApply('') === WET_APPLY, 'decks and stone take the wet as before');
ok(['isle-leaf', 'isle-sway', 'tw-groundlife', 'tw-terrain', 'tw-town-leaves'].every((k) => { const s = wetApply(k); return s !== WET_APPLY && /twWg \*= mix\(1\.0, 0\.16/.test(s) && /\(1\.0 - twWturf\) \*/.test(s); }), 'leaves, grass and earth hold only a breath of the sky, and no puddle lies on turf');

{
  const sc = new S.Scatter(), G = (x) => 0.7 * x, it = (sc.addOn(G, 'fern', 3, 0, { s: 1, ry: 0.4 }), sc.items.get('fern')), up = V(0, 1, 0).applyEuler(new THREE.Euler(it[8], it[3], it[9], 'YXZ')), n = V(-0.7, 1, 0).normalize();
  const lean = THREE.MathUtils.radToDeg(Math.acos(up.y)), off = THREE.MathUtils.radToDeg(up.angleTo(n)), foot = it[1] - G(3);
  ok(lean > 18 && off < 18 && foot < 0.05 && foot > -0.35, `a fern on a bank of 35 degrees leans ${lean.toFixed(0)} degrees out (${off.toFixed(0)} from square to the ground), its foot ${foot.toFixed(2)} m from the ground`);
}
console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0);
