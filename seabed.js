// The diver's body against the seabed: shared by the local player (player.js) and remote divers (remote-players.js).
// createBedSettle(rig, world) -> { w, slope, lift, groundClear(x, y, z, r), update(dt, yaw, x, y, z, active, still) -> {bed, slope}, settle(root, water, dt) }
//   update():  lying-on-the-bottom weight (0..1) and the seabed's rise along the body (radians), for the animator's S.bed / S.bedSlope.
//   settle():  after the pose: lift the model (the rig root) so no joint is in the ground and, lying still, lower it until the lowest joint is a few cm clear.
// Every joint is measured against the ground under it: head, chest, hips, hands, knees, ankles, the fin blade's middle and tips; seabed within the
// joint's radius, and world.reefCollide (rock heads, wreck decks and hulls, arches) up to the reach. The lift is visual only.
import * as THREE from 'three';

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const damp = (rate, dt) => 1 - Math.exp(-rate * dt);

export function createBedSettle(ch, world) {
  const B = { w: 0, slope: 0, lift: 0, margin: 0.03, reach: 0.35, maxLift: 0.8, maxLiftRock: 0.5, soft: 0 };   // (soft, s: just off the feet from wading, a fin in the sand eases the body up instead of jolting it)
  const _bp = new THREE.Vector3(), _bq = new THREE.Vector3();
  let pts = null;
  // [bone, offset in the bone's frame, radius of flesh or gear around it]; the fin: the blade's middle and the middle and corners of its end (foot frame: y up the shin, z toes-ward)
  function bedPoints() {
    const P = [[ch.head, 0, 0, 0, 0.14], [ch.chest, 0, 0, 0, 0.13], [ch.pelvis, 0, 0, 0, 0.13], [ch.L.hand, 0, -0.05, 0, 0.05], [ch.R.hand, 0, -0.05, 0, 0.05]];
    for (const lg of [ch.LL, ch.RL]) {
      P.push([lg.knee, 0, 0, 0, 0.08], [lg.foot, 0, 0, 0, 0.07], [lg.foot, 0, 0.06, 0.3, 0.03], [lg.foot, 0, 0.06, 0.585, 0.02], [lg.foot, 0.15, 0.06, 0.66, 0.02], [lg.foot, -0.15, 0.06, 0.66, 0.02]);
    }
    return P;
  }
  // clearance of a point's sphere: above the highest seabed within its radius (.t), and from reef rock, wreck decks and hulls, arches (world.reefCollide:
  // the reach (35 cm) minus how far a sphere that much bigger is pushed out: a distance to the rock, good to 35 cm) (.s). Negative = in it.
  const CL = { t: 0, s: 0 };
  function groundClear(x, y, z, r) {
    let g = world.groundAt(x, z);
    g = Math.max(g, world.groundAt(x + r, z), world.groundAt(x - r, z), world.groundAt(x, z + r), world.groundAt(x, z - r));
    CL.t = y - r - g; CL.s = 9;
    if (world.reefCollide) { _bq.set(x, y, z); if (world.reefCollide(_bq, r + B.reach)) CL.s = B.reach - Math.hypot(_bq.x - x, _bq.y - y, _bq.z - z); }
    return Math.min(CL.t, CL.s);
  }
  // The lowest clearance of any joint of the posed body (each at most the reach), seabed and solids apart, with the lift taken out.
  function lowest() {
    if (!pts) pts = bedPoints();
    let t = B.reach, s = B.reach;
    for (const [b, ox, oy, oz, r] of pts) { _bp.set(ox, oy, oz); b.localToWorld(_bp); groundClear(_bp.x, _bp.y, _bp.z, r); t = Math.min(t, CL.t); s = Math.min(s, CL.s); }   // (rock is only seen within the reach: never lower the body by more than is known to be free)
    LO.t = t - B.lift; LO.s = s - B.lift;
  }
  const LO = { t: 0, s: 0 };
  /** Lying on the bottom: how much (diving, slow, near the ground) and the seabed's slope along the body (a body length either side). */
  B.update = (dt, yaw, x, y, z, diving, still) => {
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    const above = diving ? groundClear(x, y, z, 0.3) + 0.3 : 9;   // the root's height over the seabed, or over a deck or rock head within reach
    const want = diving && still ? clamp((1.2 - above) / 0.5, 0, 1) : 0;
    B.w += (want - B.w) * damp(3, dt);
    const sl = Math.atan2(world.groundAt(x + fx * 0.9, z + fz * 0.9) - world.groundAt(x - fx * 0.9, z - fz * 0.9), 1.8);
    B.slope += (sl - B.slope) * damp(4, dt);
  };
  /** After the pose (rig root matrices up to date): lift the model out of the ground, and lying still lower it until the lowest joint is 3 cm clear. */
  B.settle = (water, dt) => {
    let target = 0, hard = false;
    if (water) {
      lowest();
      // the lift that puts the lowest joint at the margin; what the seabed asks for may be up to 80 cm, what rock asks for only 50 (a body pressed
      // against a hull from the side cannot be cleared by lifting it: it must not float off)
      const need = Math.max(Math.min(B.margin - LO.t, B.maxLift), Math.min(B.margin - LO.s, B.maxLiftRock));
      hard = need - B.lift > 0.005;       // something is in the ground right now
      target = clamp(B.w * need + (1 - B.w) * Math.max(0, need), -0.45, B.maxLift);
      if (hard) target = Math.max(target, need);
    }
    const before = B.lift;
    if (B.soft > 0) { B.soft -= dt; if (hard) hard = false; }
    if (hard) B.lift = target;   // out of it at once
    else if (target > B.lift) B.lift += (target - B.lift) * damp(14, dt);
    else B.lift += (target - B.lift) * damp(target < 0.001 ? 3 : 6, dt);
    if (Math.abs(B.lift - before) > 1e-5) { ch.root.position.y += B.lift - before; ch.root.updateMatrixWorld(true); }
  };
  B.groundClear = groundClear;
  return B;
}
