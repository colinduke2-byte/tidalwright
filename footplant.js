// Tidewright foot planting (Phase 9, the character wave): two-bone leg IK that puts each foot on whatever is under it,
// the dock, a heeled deck, a step, the sand or a hillside, after the animator has posed the legs by forward kinematics.
//
// createFootPlant(rig) -> fp
//   fp.update(dt, S, on)  call after the pose is written to the bones (character.js createAnimator does it). `on` says
//                         the clip stands or walks on its feet (no swimming, seat, scripted move or flight); the planting
//                         eases in and out over about 0.15 s so a change of clip never pops.
//     S.ground(x, z) -> y   the height of the surface under a world point (decks, docks, terrain). Or:
//     S.groundN             a world normal (Vector3): the surface is a plane through the root with that normal (a heeled
//                           deck: the boat's up axis). With neither, nothing happens.
//   fp.stance[0|1], fp.heel[0|1]  set before update (left, right): how far each foot is in its stance (0..1) by the clip's
//                         phase, and how high its ankle is lifted off the surface by the heel coming up (m). A stance foot is
//                         put on the surface and the hips come down as far as its straight leg needs to reach it.
//   fp.state  { w, drop, dL, dR, nL, nR } for tests: the blend, how far the hips went down, each foot's surface offset
//             from the root (m) and the surface normal under it.
// What it does: the hips go down to the lower foot (never up by more than a few centimetres), each leg is solved by two-bone
// IK to keep its forward-kinematic lift above the surface under it, and the planted foot is tilted to the surface normal
// (pitch and roll), so on a deck that heels the body stays upright and the legs take the slope. The ankle sits ANKLE above
// the sole (the bind pose: pelvis 0.86 - thigh 0.4 - shin 0.4). No allocations per frame.
import * as THREE from 'three';

export const FOOT_TUNE = {
  ankle: 0.06,        // m: ankle above the sole at the bind pose
  dropMin: -0.38,     // m: the hips go down at most this far for the lower foot
  dropMax: 0.04,      // m: and up at most this far (the root is already on the surface at the centre)
  maxTilt: 0.42,      // rad: a foot tilts to the surface at most this far (beyond it, a step edge, not a slope)
  probe: 0.14,        // m: the surface normal is taken over this far around the foot
  liftFree: 0.03,
  soft: 0.04,         // m: a lift under 2 x soft is eased toward the surface (the planted foot sits on it)     // m: a foot higher than this above the surface is in its swing (tilt fades out by liftFree + 0.08)
  easeIn: 9, easeOut: 12,
};
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const damp = (rate, dt) => 1 - Math.exp(-rate * dt);
const sstep = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const UP = new THREE.Vector3(0, 1, 0);

export function createFootPlant(rig) {
  const D = rig.dims, l1 = D.thigh, l2 = D.shin, T = FOOT_TUNE;
  const legs = [rig.LL, rig.RL];
  const state = { w: 0, drop: 0, dL: 0, dR: 0, nL: new THREE.Vector3(0, 1, 0), nR: new THREE.Vector3(0, 1, 0) };
  const A = [new THREE.Vector3(), new THREE.Vector3()], lift = [0, 0], off = [0, 0], tl = [0, 0], N = [state.nL, state.nR];
  const stance = [0, 0], heel = [0, 0], keep = [0, 0];     // the animator's hints per foot: 0 swing .. 1 stance, the heel's lift (m) in the stance, and how much of the clip's sole pitch a planted foot keeps (the walk's share)
  const qFoot = [new THREE.Quaternion(), new THREE.Quaternion()];
  const rp = new THREE.Vector3(), H = new THREE.Vector3(), tgt = new THREE.Vector3(), v0 = new THREE.Vector3(), v1 = new THREE.Vector3();
  const qH = new THREE.Quaternion(), qPar = new THREE.Quaternion(), qD = new THREE.Quaternion(), qT = new THREE.Quaternion(), qI = new THREE.Quaternion();

  function surface(S, x, z) {
    if (S.ground) return S.ground(x, z);
    const n = S.groundN;
    return rp.y - (n.x * (x - rp.x) + n.z * (z - rp.z)) / Math.max(0.25, n.y);
  }
  function normalAt(S, x, z, y0, out) {
    if (!S.ground) { out.copy(S.groundN).normalize(); if (out.y < 0) out.negate(); }
    else {
      const p = T.probe, hx = S.ground(x + p, z) - S.ground(x - p, z), hz = S.ground(x, z + p) - S.ground(x, z - p);
      // a step edge under the foot (one side much higher) is not a slope: keep the foot level
      out.set(Math.abs(hx) > p * 1.6 ? 0 : -hx / (2 * p), 1, Math.abs(hz) > p * 1.6 ? 0 : -hz / (2 * p)).normalize();
    }
    // at most maxTilt from straight up
    const c = out.y, cMin = Math.cos(T.maxTilt);
    if (c < cMin) { const h = Math.hypot(out.x, out.z) || 1, s = Math.sin(T.maxTilt) / h; out.set(out.x * s, cMin, out.z * s); }
    return out;
  }
  // two-bone IK: the hip (ZXY Euler, child of the pelvis) and the knee (rotation.x, positive bends the shin back) put the
  // ankle on `tg` (world). The knee keeps the plane the animator gave it (the hip turns by the shortest arc).
  function solve(leg, tg) {
    leg.hip.getWorldPosition(H);
    v1.subVectors(tg, H);
    const d = clamp(v1.length(), 0.12, l1 + l2 - 0.002);
    if (d < 1e-4) return;
    const k = Math.acos(clamp((d * d - l1 * l1 - l2 * l2) / (2 * l1 * l2), -1, 1));
    leg.knee.rotation.x = k;
    v0.set(0, -l1 - l2 * Math.cos(k), -l2 * Math.sin(k));              // hip to ankle in the hip's frame, with that knee
    leg.hip.getWorldQuaternion(qH);
    v0.applyQuaternion(qH).normalize(); v1.normalize();
    qD.setFromUnitVectors(v0, v1);
    qH.premultiply(qD);
    leg.hip.parent.getWorldQuaternion(qPar).invert();
    leg.hip.quaternion.copy(qPar.multiply(qH));
    leg.hip.updateWorldMatrix(false, true);
  }

  function update(dt, S, on) {
    const want = on && (S.ground || S.groundN) ? 1 : 0;
    state.w += (want - state.w) * damp(want ? T.easeIn : T.easeOut, dt);
    if (state.w < 0.004 || !(S.ground || S.groundN)) { state.w = want ? state.w : 0; state.drop = 0; state.dL = state.dR = 0; return; }
    const w = state.w, root = rig.root;
    root.updateWorldMatrix(true, true);
    root.getWorldPosition(rp);
    let need = 0;
    for (let i = 0; i < 2; i++) {
      const leg = legs[i];
      leg.foot.getWorldPosition(A[i]); leg.foot.getWorldQuaternion(qFoot[i]);
      lift[i] = A[i].y - rp.y - T.ankle;                                  // the clip's own lift of this foot above the root's plane
      const gy = surface(S, A[i].x, A[i].z);
      off[i] = clamp(gy - rp.y, -0.6, 0.6);
      normalAt(S, A[i].x, A[i].z, gy, N[i]);
      // the lift to keep: a foot in its swing keeps the clip's (eased near the surface, so the contact is soft); a foot the
      // clip says is in its stance (fp.stance, from the walk's phase) goes onto the surface, the heel up by fp.heel
      const l = lift[i], fl = l <= 0 ? 0 : l < 2 * T.soft ? l * l / (4 * T.soft) : l - T.soft;
      tl[i] = fl + (heel[i] - fl) * clamp(stance[i], 0, 1);
      // a planted foot the straight leg cannot reach from where the hips are brings the hips down
      leg.hip.getWorldPosition(H);
      const dh = Math.hypot(A[i].x - H.x, A[i].z - H.z), reach = Math.sqrt(Math.max(0, (l1 + l2 - 0.012) ** 2 - dh * dh));
      need = Math.max(need, (H.y - (rp.y + off[i] + T.ankle + tl[i]) - reach) * clamp(stance[i], 0, 1));
    }
    state.dL = off[0]; state.dR = off[1];
    const dropT = clamp(Math.min(Math.min(off[0], off[1]), -need), T.dropMin, T.dropMax);
    state.drop += (dropT - state.drop) * (dt > 0 ? damp(dropT < state.drop ? 40 : 16, dt) : 1);
    rig.pelvis.position.y += state.drop * w;
    rig.pelvis.updateWorldMatrix(false, true);
    for (let i = 0; i < 2; i++) {
      const leg = legs[i];
      leg.foot.getWorldPosition(tgt);
      tgt.y += (rp.y + off[i] + T.ankle + tl[i] - tgt.y) * w;
      solve(leg, tgt);
      // the planted foot lies on the surface. In a walk (fp.keep) the clip's own sole pitch is kept and only
      // tilted from straight up to the normal; a foot standing still (a bent resting knee, the idles) is laid flat on it.
      const plant = w * (1 - sstep((tl[i] - T.liftFree) / 0.08)), sk = clamp(keep[i], 0, 1);
      v0.set(0, 1, 0).applyQuaternion(qFoot[i]).lerp(UP, sk).normalize();
      qT.setFromUnitVectors(v0, N[i]);
      qI.identity().slerp(qT, plant);
      qT.copy(qFoot[i]).premultiply(qI);
      leg.foot.parent.getWorldQuaternion(qPar).invert();
      leg.foot.quaternion.copy(qPar.multiply(qT));
      leg.foot.updateWorldMatrix(false, true);
    }
    stance[0] = stance[1] = 0; heel[0] = heel[1] = 0; keep[0] = keep[1] = 0;      // the animator sets them again each frame
  }
  return { update, state, stance, heel, keep };
}
