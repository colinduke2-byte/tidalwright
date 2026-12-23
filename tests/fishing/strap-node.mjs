// The creel's strap lies on the sailor's chest and back in every pose (character.js), node only.
//   node --max-old-space-size=1800 --import ./tests/zone/on-index.mjs tests/fishing/strap-node.mjs     (LOG=1: every pose)
// In each fishing pose the drawn (skinned) strap is measured against the drawn shirt, sleeves and all: how far the farthest point of it stands off.
import { register } from 'node:module';
try { register('../ship/hooks.mjs', import.meta.url); } catch (e) { /* the loader has it */ }
const THREE = await import('three'), { buildCharacter, createAnimator, poseSeated } = await import('../../character.js');
let bad = 0; const ok = (m, c, i = '') => { console.log((c ? 'PASS  ' : 'FAIL  ') + m + (i !== '' ? '  ' + i : '')); if (!c) bad++; };
const LIMIT = 0.022;   // m
const V = () => new THREE.Vector3(), STRAP = new THREE.Color('#6b4a32'), tri = new THREE.Triangle(), q = V(), near = V();
function measure(rig, mesh) {
  rig.root.updateMatrixWorld(true); mesh.skeleton.update();
  const g = mesh.geometry, P = g.attributes.position, C = g.attributes.color, I = g.attributes.skinIndex, W = g.attributes.skinWeight, B = mesh.skeleton.bones;
  // (the strap: its brown, however it is shaded, near the slanting plane it is laid in)
  const isStrap = (i) => { const k = C.getX(i) / STRAP.r; return Math.abs((P.getX(i) + 0.012) * 0.7578 + (P.getY(i) - 1.218) * 0.6524) < 0.075 && Math.abs(C.getY(i) / STRAP.g - k) < 0.12 * k && Math.abs(C.getZ(i) / STRAP.b - k) < 0.12 * k; };
  const keep = new Set([rig.chest, rig.pelvis, rig.L.sh, rig.R.sh].map((b) => B.indexOf(b))), S = [], T = [], pos = (i) => mesh.applyBoneTransform(i, V().fromBufferAttribute(P, i));
  const cb = B.indexOf(rig.chest), pb = B.indexOf(rig.pelvis);
  for (let i = 0; i < P.count; i += 3) {
    const b = I.getX(i); if (!keep.has(b)) continue;
    if (isStrap(i) && isStrap(i + 1) && isStrap(i + 2)) { if ((b === cb || b === pb) && P.getY(i) > 1.0 && P.getY(i) < 1.45) for (let k = 0; k < 3; k++) S.push([pos(i + k), P.getX(i + k), P.getY(i + k), P.getZ(i + k)]); continue; }
    T.push([pos(i), pos(i + 1), pos(i + 2)]);
  }
  let worst = 0, at = null, deep = 0;
  for (const [p, x, y, z] of S) { let d = 9; for (const t of T) { tri.set(t[0], t[1], t[2]); tri.closestPointToPoint(p, near); d = Math.min(d, near.distanceTo(p)); } if (d > worst) { worst = d; at = [x, y, z].map((v) => +v.toFixed(2)); } }
  return { worst, at, n: S.length, t: T.length };
}
const base = { mode: 'walk', speed: 0, vx: 0, vz: 0, vy: 0, grounded: true, turn: 0, tool: 'rod', facing: 0, wade: 0, seat: 0, rod: 0, rodPower: 0, rodT: 0, rodRun: 0, rodPitch: null, rodSide: 0, reel: 0 };
const POSES = { 'at rest': { tool: null }, ready: {}, 'wound up': { rod: 1, rodPower: 1 }, whip: { rod: 2, rodPower: 0.85 }, flight: { rod: 3 }, waiting: { rod: 4 }, bite: { rod: 5 }, winding: { rod: 6, rodT: 0.5, reel: 9, rodPitch: 0.3 },
  'winding, rod up': { rod: 6, rodT: 1, reel: 9, rodPitch: 1.2 }, 'a run': { rod: 6, rodT: 1.1, rodRun: 2 }, 'leaning left': { rod: 6, rodT: 1, rodSide: 1 }, 'leaning right': { rod: 6, rodT: 1, rodSide: -1 }, 'reeling in': { rod: 8, reel: 9 }, 'sat on the bench': { rod: 4, seat: 0.45 } };
for (const top of ['camp', 'jersey', 'henley', 'waistcoat', 'jacket', 'coat', 'oilskin', 'smock']) {
  const rig = buildCharacter({ palette: { top, ...(['jacket', 'coat', 'oilskin', 'smock'].includes(top) ? { sleeve: 'long', tuck: false } : {}) } }), anim = createAnimator(rig); let mesh; rig.root.traverse((o) => { if (o.isSkinnedMesh && !mesh) mesh = o; });
  let worst = 0, where = '', n = 0;
  for (const k in POSES) {
    anim.snap(); const st = { ...base, ...POSES[k] }; let t = 0, w = { worst: 0 }; for (let i = 0; i < 60; i++) { anim.update(1 / 30, t += 1 / 30, st); if (k === 'whip' ? i === 3 || i === 7 : i === 59) { const m = measure(rig, mesh); n = m.n; if (m.worst > w.worst) w = m; } }
    if (process.env.LOG) console.log('     ', top, k, w.worst.toFixed(3), JSON.stringify(w.at)); if (w.worst > worst) { worst = w.worst; where = `${k} ${JSON.stringify(w.at)}`; }
  }
  poseSeated(rig); { const m = measure(rig, mesh); if (m.worst > worst) { worst = m.worst; where = 'at the helm ' + JSON.stringify(m.at); } }
  ok(`${top}: the strap lies on him in every pose`, n > 60 && worst < LIMIT, `${worst.toFixed(3)} m at most (${where}), ${n} corners`);
}
console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0);
