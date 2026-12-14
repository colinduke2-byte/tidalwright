// Co-op spear and rod hold check (Phase 9, charcrew): a friend's spear and rod, as remote-players.js draws them, against the
// friend's own head, hat and body. The shaft is a segment along the line remote-players.js puts it on (hand + dir * s); the head,
// hat and hair are the skinned mesh's vertices above the neck. A shaft that comes closer than its own radius plus 5 mm to them
// is "through the head". No browser.
//   node --import ./tests/zone/on-index.mjs tests/coop/hold-node.mjs
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const THREE = await import('three');
const { buildCharacter, createAnimator } = await import('../../character.js');
const { HOLD_SIDE, HOLD_DOWN, HOLD_SPLAY, HOLD_ROD_SIDE, holdLean } = await import('../../remote-players.js');

let fail = 0;
const ok = (name, cond, info = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond || !info ? '' : '  ' + (typeof info === 'string' ? info : JSON.stringify(info))}`); if (!cond) fail++; };
const f = (v, d = 3) => +v.toFixed(d);

// remote-players.js: SPEAR_LEN 1.9 (butt at hand - 0.75), ROD_L 2.2, the rod 0.03 m at the grip down to 0.011 at the tip
const SHAFT = { spear: { a: -0.75, b: 1.15 + 0.26, r: 0.022 }, rod: { a: 0, b: 2.2, r: 0.03 } };

function headVerts(rig) {
  // the vertices that belong to the head: hair, face, hat, the face's bones (not the arm that holds the shaft up beside the ear)
  rig.root.updateMatrixWorld(true); rig.mesh.skeleton.update();
  const head = new Set(); rig.head.traverse((o) => { if (o.isBone) head.add(rig.bones.indexOf(o)); });
  const g = rig.mesh.geometry, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, v = new THREE.Vector3(), out = [];
  for (let i = 0; i < g.attributes.position.count; i += 2) {
    let bi = 0, bw = -1; for (let k = 0; k < 4; k++) if (sw.getComponent(i, k) > bw) { bw = sw.getComponent(i, k); bi = si.getComponent(i, k); }
    if (!head.has(bi)) continue;
    rig.mesh.getVertexPosition(i, v); v.applyMatrix4(rig.mesh.matrixWorld); out.push(v.clone());
  }
  return out;
}
function distSeg(p, a, b) { const ab = b.clone().sub(a), t = THREE.MathUtils.clamp(p.clone().sub(a).dot(ab) / ab.lengthSq(), 0, 1); return p.distanceTo(a.clone().addScaledVector(ab, t)); }

// Same numbers as remote-players.js animate() and updateTools()
function holdOf(tool, o) {
  const rig = buildCharacter({ palette: o.palette ?? 'islander' }); rig.autoLOD = false;
  const anim = createAnimator(rig), group = new THREE.Group(); group.add(rig.root);
  const dir = new THREE.Vector3(), S = { mode: 'walk', speed: o.speed ?? 0, grounded: true, vy: 0, yawRate: 0, tool: tool === 'rod' ? 'rod' : 'spear', holding: true, charge: 0, throwT: 0, rod: 0, rodPower: 0, rodT: 0, rodRun: 0, reel: 0, toolDir: null };
  const c = o.c ?? 0, rs = o.rs ?? 0, yaw = 0;
  S.charge = tool === 'spear' ? c : 0; S.rod = tool === 'rod' ? rs : 0; S.rodPower = c; S.rodT = o.rt ?? 0; S.rodRun = o.rf ?? 0; S.reel = rs === 6 || rs === 8 ? 9 : 0;
  let hand = new THREE.Vector3();
  const rPitch = tool === 'rod' ? ({ 0: 0.95, 1: 0.95 + (1.95 - 0.95) * c, 2: 0.3, 3: 0.62, 4: 0.62, 5: 0.6, 6: 0.45 + 0.35 * (1 - Math.min(1, o.rt ?? 0)), 7: 1.3, 8: 0.9 })[rs] : 0;
  for (let i = 0; i < 90; i++) {
    if (tool === 'spear') {
      const dy = c > 0.02 ? -0.12 : 0.9;
      dir.set(Math.sin(yaw), dy, Math.cos(yaw)).normalize();
      S.toolDir = dir;
    } else S.toolDir = null;
    rig.root.position.set(0, 0, i * (o.speed ?? 0) / 30); rig.root.updateMatrixWorld(true);
    anim.update(1 / 30, i / 30, S); rig.root.updateMatrixWorld(true);
  }
  rig.hand.getWorldPosition(hand);
  if (tool === 'rod') dir.set(Math.sin(yaw) * Math.cos(rPitch), Math.sin(rPitch), Math.cos(yaw) * Math.cos(rPitch));
  if (tool === 'rod' && rs === 1) dir.applyAxisAngle(new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)), HOLD_SPLAY * holdLean(c));   // as updateTools() once eased in: leaning out to the right
  const sh = SHAFT[tool];
  // as updateTools(): the spear drawn back, out to the right and a little down
  const draw = tool === 'spear' && c > 0.02 ? -0.4 * c : 0, side = tool === 'spear' && c > 0.02 ? HOLD_SIDE * c : tool === 'rod' && rs === 1 ? HOLD_ROD_SIDE * holdLean(c) : 0;   // (the rod's grip moves out while winding up)
  const off = new THREE.Vector3(-Math.cos(yaw) * side, tool === 'spear' && c > 0.02 ? -HOLD_DOWN * c : 0, Math.sin(yaw) * side);
  const butt = hand.clone().addScaledVector(dir, sh.a + draw).add(off), tip = hand.clone().addScaledVector(dir, sh.b + draw).add(off);
  const verts = headVerts(rig);
  let dmin = 9, vn = null; for (const v of verts) { const d = distSeg(v, butt, tip); if (d < dmin) { dmin = d; vn = v; } }
  if (process.env.HOLDLOG) console.log('   hand', hand.toArray().map((q) => f(q, 2)), 'dir', dir.toArray().map((q) => f(q, 2)), 'nearest', vn.toArray().map((q) => f(q, 2)));
  return { dmin, clear: dmin - sh.r, hand, rig };
}

const cases = [
  ['spear', 'carried at rest', {}],
  ['spear', 'carried walking', { speed: 3.3 }],
  ['spear', 'carried running', { speed: 6 }],
  ['spear', 'drawn (charge 1)', { c: 1 }],
  ['spear', 'drawn halfway', { c: 0.5 }],
  ['spear', 'drawn three quarters', { c: 0.75 }],
  ['rod', 'at rest', { rs: 0 }],
  ['rod', 'winding up (power 1)', { rs: 1, c: 1 }],
  ['rod', 'winding up (power 0.25)', { rs: 1, c: 0.25 }],
  ['rod', 'winding up (power 0.5)', { rs: 1, c: 0.5 }],
  ['rod', 'winding up (power 0.75)', { rs: 1, c: 0.75 }],
  ['rod', 'winding up (power 0.9)', { rs: 1, c: 0.9 }],
  ['rod', 'whip', { rs: 2 }],
  ['rod', 'waiting', { rs: 4 }],
  ['rod', 'bite', { rs: 5 }],
  ['rod', 'fight', { rs: 6, rt: 0.8, rf: 1 }],
  ['rod', 'fight, a run', { rs: 6, rt: 1, rf: 2 }],
  ['rod', 'landed', { rs: 7 }],
  ['rod', 'retract', { rs: 8 }],
];
for (const pal of ['islander', 'moss', 'dusk', 'storm']) {   // hats: straw, wide straw, bandana, cap
  for (const [tool, name, o] of cases) {
    const r = holdOf(tool, { ...o, palette: pal });
    ok(`${pal}: ${tool} ${name}: clear of the head and hat (${f(r.clear * 100, 1)} cm)`, r.clear > 0.005, f(r.clear));
  }
}
console.log(fail ? `${fail} FAILED` : 'ALL PASS');
process.exit(fail ? 1 : 0);
