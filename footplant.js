// Tidewright foot planting (Phase 9, the character wave): two-bone leg IK that puts each foot on whatever is under it,
// the dock, a heeled deck, a step, the sand or a hillside, after the animator has posed the legs by forward kinematics.
//
// createFootPlant(rig) -> fp
//   fp.update(dt, S, on)  call after the pose is written to the bones (character.js createAnimator does it). `on` says
//                         the clip stands or walks on its feet (no swimming, seat, scripted move or flight); the planting
//                         eases in and out over about 0.15 s so a change of clip never pops.
//     S.ground(x, z) -> y   the height of the surface under a world point (decks, docks, terrain). Or:
//     S.frame               the matrix of what the surface rides on (the boat aboard), for the hold; default: the root's parent
//     S.groundN             a world normal (Vector3): the surface is a plane through the root with that normal (a heeled
//                           deck: the boat's up axis). With neither, near the camera, the parent's own level is used.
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
  // the hold: a foot that is down stays where it came down, in place and heading, until its stride lifts it
  ball: 0.115,        // m: held at the ball of the foot, this far ahead of the ankle (the heel comes up over it)
  slack: 0.3,         // m: a held foot this far from where the walk wants it lets itself be drawn along (a leg is only so long)
  stepAt: 0.11, stepYaw: 0.45,   // m, rad: standing, a foot this far from under the body takes a step to it
  stepT: [0.26, 0.15], stepUp: 0.055,   // s: a slow and a hurried step; m: how high it is lifted
  jump: 1.2,          // m: further off than this and the body was put somewhere else: hold afresh
};
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (rate, dt) => 1 - Math.exp(-rate * dt);
const sstep = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const UP = new THREE.Vector3(0, 1, 0);

export function createFootPlant(rig) {
  const D = rig.dims, T = FOOT_TUNE; let l1 = D.thigh, l2 = D.shin, ank = T.ankle, ball = T.ball, k0 = 1;   // (times the figure's height, update)
  const legs = [rig.LL, rig.RL];
  const state = { w: 0, drop: 0, dv: 0, dL: 0, dR: 0, nL: new THREE.Vector3(0, 1, 0), nR: new THREE.Vector3(0, 1, 0) };
  const A = [new THREE.Vector3(), new THREE.Vector3()], lift = [0, 0], off = [0, 0], tl = [0, 0], N = [state.nL, state.nR];
  // the hold: on, the ball's place and the foot's heading there (world, or the deck's frame S.frame), the way it still has to go to
  // the clip's place after it is let go (off), and a step under way (st: seconds left of T, from where)
  const hold = [0, 1].map(() => ({ on: false, x: 0, z: 0, yaw: 0, ox: 0, oz: 0, oy: 0, st: 0, T: 0, sx: 0, sz: 0, sy: 0, gy: 0, off: 0, kept: false }));
  const last = { x: 0, z: 0, ok: false }, bx = [0, 0], bz = [0, 0], fy = [0, 0], mI = new THREE.Matrix4(), fwd = new THREE.Vector3(), qY = new THREE.Quaternion();
  let framed = false; const UPV = new THREE.Vector3(0, 1, 0), own = new THREE.Vector3(0, 1, 0), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const stance = [0, 0], heel = [0, 0], keep = [0, 0];     // the animator's hints per foot: 0 swing .. 1 stance, the heel's lift (m) in the stance, and how much of the clip's sole pitch a planted foot keeps (the walk's share)
  const fp = { update, state, stance, heel, keep, hold, gait: false, speed: 0 };     // gait: walking (the clip's phase says when a foot is down), else standing
  const qFoot = [new THREE.Quaternion(), new THREE.Quaternion()];
  const rp = new THREE.Vector3(), H = new THREE.Vector3(), tgt = new THREE.Vector3(), v0 = new THREE.Vector3(), v1 = new THREE.Vector3();
  const qH = new THREE.Quaternion(), qPar = new THREE.Quaternion(), qD = new THREE.Quaternion(), qT = new THREE.Quaternion(), qI = new THREE.Quaternion();

  // only what the legs need, from matrices already up to date (three's own getters walk to the scene and back for every one)
  const up1 = (o) => { o.updateMatrix(); o.matrixWorld.multiplyMatrices(o.parent.matrixWorld, o.matrix); };
  const legUp = (leg) => { up1(leg.hip); up1(leg.knee); up1(leg.foot); };
  const posOf = (o, out) => out.setFromMatrixPosition(o.matrixWorld), mR = new THREE.Matrix4(), quatOf = (o, q) => q.setFromRotationMatrix(mR.extractRotation(o.matrixWorld));
  function surface(S, x, z) {
    if (S.ground) return S.ground(x, z);
    const n = S.groundN ?? own;
    return rp.y - (n.x * (x - rp.x) + n.z * (z - rp.z)) / Math.max(0.25, n.y);
  }
  function normalAt(S, x, z, y0, out) {
    if (!S.ground) { out.copy(S.groundN ?? own).normalize(); if (out.y < 0) out.negate(); }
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
    posOf(leg.hip, H);
    v1.subVectors(tg, H);
    const d = clamp(v1.length(), 0.12, l1 + l2 - 0.002);
    if (d < 1e-4) return;
    const k = Math.acos(clamp((d * d - l1 * l1 - l2 * l2) / (2 * l1 * l2), -1, 1));
    leg.knee.rotation.x = k;
    v0.set(0, -l1 - l2 * Math.cos(k), -l2 * Math.sin(k));              // hip to ankle in the hip's frame, with that knee
    quatOf(leg.hip, qH);
    v0.applyQuaternion(qH).normalize(); v1.normalize();
    qD.setFromUnitVectors(v0, v1);
    qH.premultiply(qD);
    quatOf(leg.hip.parent, qPar).invert();
    leg.hip.quaternion.copy(qPar.multiply(qH));
    legUp(leg);
  }

  // hold the foot where it is drawn now (the ball's place and the heading, in the deck's frame aboard)
  function store(h, i, F, fa) {
    h.x = bx[i] + h.ox; h.z = bz[i] + h.oz; h.yaw = fy[i] + h.oy; h.kept = false;
    if (F) { v1.set(h.x, A[i].y - ank, h.z).applyMatrix4(mI); h.x = v1.x; h.gy = v1.y; h.z = v1.z; h.yaw -= fa; }
  }

  function update(dt, S, on) {
    // nobody said what is underfoot (townsfolk, friends, the crew): close to the camera, the level of whatever they stand in (the
    // town, the deck of the boat they are aboard), so their feet hold still too
    const par = rig.root.parent, up = !!(S.ground || S.groundN), auto = !up && !rig.lod && par;
    if (auto) own.setFromMatrixColumn(par.matrixWorld, 1);
    const want = on && (up || auto) ? 1 : 0;
    state.w += (want - state.w) * damp(want ? T.easeIn : T.easeOut, dt);
    if (state.w < 0.004 || !(up || auto)) { state.w = want ? state.w : 0; state.drop = state.dv = 0; state.dL = state.dR = 0; last.ok = false; hold[0].on = hold[1].on = false; hold[0].st = hold[1].st = 0; return; }
    const w = state.w, root = rig.root;
    if (root.scale.y !== k0) { k0 = root.scale.y || 1; l1 = D.thigh * k0; l2 = D.shin * k0; ank = T.ankle * k0; ball = T.ball * k0; }
    root.updateWorldMatrix(true, false); up1(rig.pelvis); legUp(legs[0]); legUp(legs[1]);
    posOf(root, rp);
    // does the root really go at the speed the clip was told (a treadmill in a test or a portrait does not)? In the deck's frame aboard
    const F = S.frame ?? (par && !par.isScene && !S.ground ? par.matrixWorld : null); let px = rp.x, pz = rp.z, fa = 0;
    if (F) { mI.copy(F); mI.invert(); v0.copy(rp).applyMatrix4(mI); px = v0.x; pz = v0.z; fa = Math.atan2(F.elements[8], F.elements[10]); }
    const mv = last.ok && dt > 0 ? Math.hypot(px - last.x, pz - last.z) : 0, sp = fp.speed * dt;
    const real = last.ok && framed === !!F && mv < T.jump && (sp < 0.004 ? mv < 0.02 : mv > 0.4 * sp);
    const vx = real && !F ? px - last.x : 0, vz = real && !F ? pz - last.z : 0;     // (m this frame: where the feet are going)
    last.x = px; last.z = pz; last.ok = true; framed = !!F;
    for (let i = 0; i < 2; i++) {      // where the clip has each foot: the ball, and its heading
      const leg = legs[i], h = hold[i], other = hold[1 - i];
      posOf(leg.foot, A[i]); quatOf(leg.foot, qFoot[i]);
      v0.set(0, -ank, ball).applyQuaternion(qFoot[i]); fwd.set(0, 0, 1).applyQuaternion(qFoot[i]);
      if (fwd.y < -0.9 || fwd.y > 0.9) fwd.set(0, fwd.y < 0 ? 1 : -1, 0).applyQuaternion(qFoot[i]);   // (a foot stood on end: the heading is its top's)
      bx[i] = A[i].x + v0.x; bz[i] = A[i].z + v0.z; fy[i] = Math.atan2(fwd.x, fwd.z);
      if (!real) { h.on = false; h.st = 0; h.ox = h.oz = h.oy = 0; continue; }
      if (h.on) {                      // held: the ball where it came down
        v1.set(h.x, 0, h.z); let yw = h.yaw; if (F) { v1.set(h.x, h.gy, h.z).applyMatrix4(F); yw += fa; }
        h.ox = v1.x - bx[i]; h.oz = v1.z - bz[i]; h.oy = wrap(yw - fy[i]);
        const e = Math.hypot(h.ox, h.oz);
        if (e > T.jump) { h.on = false; h.ox = h.oz = h.oy = 0; }
        else if (fp.gait) {
          if (stance[i] < 0.5) h.on = false;
          else if (e > T.slack || Math.abs(h.oy) > 0.8) { const k = e > T.slack ? T.slack / e : 1; h.ox *= k; h.oz *= k; h.oy = clamp(h.oy, -0.8, 0.8); store(h, i, F, fa); }
        } else if ((e > T.stepAt || Math.abs(h.oy) > T.stepYaw) && !other.st) {   // standing: a step to where it wants to be, one foot at a time, quicker the further off
          const far = clamp(Math.max((e - T.stepAt) / 0.3, (Math.abs(h.oy) - T.stepYaw) / 0.9), 0, 1);
          h.on = false; h.T = h.st = T.stepT[0] + (T.stepT[1] - T.stepT[0]) * far; h.sx = h.ox; h.sz = h.oz; h.sy = h.oy;
        } else if (e > 0.55) { const k = 0.55 / e; h.ox *= k; h.oz *= k; store(h, i, F, fa); }
      }
      if (!h.on) {
        if (h.st > 0 && !fp.gait) {
          h.st = Math.max(0, h.st - dt); const k = 1 - sstep(1 - h.st / h.T); h.ox = h.sx * k; h.oz = h.sz * k; h.oy = h.sy * k;
          if (h.st === 0) { h.ox = h.oz = h.oy = 0; h.on = true; store(h, i, F, fa); }
        } else {
          h.st = 0;
          if (stance[i] > 0.5 && w > 0.9 && (fp.gait || A[i].y - rp.y - ank < 0.03)) { h.on = true; store(h, i, F, fa); }        // down: hold it here
          else { const k = damp(16, dt); h.ox -= h.ox * k; h.oz -= h.oz * k; h.oy -= h.oy * k; }
        }
      }
    }
    let need = 0;
    for (let i = 0; i < 2; i++) {
      const leg = legs[i], h = hold[i];
      if (h.oy) {      // turned to the held heading about the ball
        qY.setFromAxisAngle(UPV, h.oy); v0.set(bx[i] - A[i].x, 0, bz[i] - A[i].z); v1.copy(v0).applyQuaternion(qY); A[i].x += v0.x - v1.x; A[i].z += v0.z - v1.z; qFoot[i].premultiply(qY);
      }
      A[i].x += h.ox; A[i].z += h.oz;
      lift[i] = A[i].y - rp.y - ank;                                  // the clip's own lift of this foot above the root's plane
      if (h.st > 0) lift[i] = Math.max(0, lift[i]) + T.stepUp * Math.sin(Math.PI * h.st / h.T);
      if (h.on && S.ground && !F) {      // held on the land: what is under it was looked up when it came down
        if (!h.kept) { h.gy = surface(S, A[i].x, A[i].z); normalAt(S, A[i].x, A[i].z, h.gy, N[i]); h.kept = true; }
        h.off = off[i] = clamp(h.gy - rp.y, -0.6, 0.6);
      } else {
        const gy = surface(S, A[i].x, A[i].z); normalAt(S, A[i].x, A[i].z, gy, N[i]);
        let o = gy - rp.y; if (S.ground && fp.gait && !h.on && (vx || vz)) o = Math.max(o, surface(S, A[i].x + vx * 5, A[i].z + vz * 5) - rp.y);   // (coming through, it lifts for the step ahead of it)
        o = clamp(o, -0.6, 0.6); h.off = !real || Math.abs(o - h.off) < 0.01 || !S.ground ? o : h.off + (o - h.off) * damp(28, dt); off[i] = h.off;
      }
      // the lift to keep: a foot in its swing keeps the clip's (standing about, eased near the surface so the contact is soft); a
      // foot the clip says is in its stance (fp.stance, from the walk's phase) goes onto the surface, the heel up by fp.heel
      const l = lift[i], fl = l <= 0 ? 0 : h.st > 0 ? l : lerp(l < 2 * T.soft ? l * l / (4 * T.soft) : l - T.soft, l, clamp(keep[i], 0, 1)), down = h.st > 0 ? 0 : fp.gait || h.on ? clamp(stance[i], 0, 1) : 1 - sstep((lift[i] - 0.02) / 0.06);   // (stopping, a foot still in the air comes down, it is not put down)
      tl[i] = fl + (heel[i] * k0 - fl) * down;
      // a planted foot the straight leg cannot reach from where the hips are brings the hips down
      posOf(leg.hip, H);
      const dh = Math.hypot(A[i].x - H.x, A[i].z - H.z), reach = Math.sqrt(Math.max(0, (l1 + l2 - 0.012) ** 2 - dh * dh));
      need = Math.max(need, (H.y - (rp.y + off[i] + ank + tl[i]) - reach) * down);
    }
    state.dL = off[0]; state.dR = off[1];
    const dropT = clamp(Math.min(Math.min(off[0], off[1]), -need), T.dropMin, T.dropMax);
    // (a critically damped spring: the hips sink and rise with weight, no jolt as a foot comes down lower)
    if (dt > 0 && real) { const o = dropT < state.drop ? 30 : 17, e = Math.exp(-o * dt), d = state.drop - dropT, c = state.dv + o * d; state.drop = dropT + (d + c * dt) * e; state.dv = (state.dv - o * c * dt) * e; }
    else { state.drop += (dropT - state.drop) * (dt > 0 ? damp(dropT < state.drop ? 40 : 16, dt) : 1); state.dv = 0; }
    rig.pelvis.position.y += state.drop * w / k0;
    up1(rig.pelvis); legUp(legs[0]); legUp(legs[1]);
    for (let i = 0; i < 2; i++) {
      const leg = legs[i];
      posOf(leg.foot, tgt); tgt.x += (A[i].x - tgt.x) * w; tgt.z += (A[i].z - tgt.z) * w;
      tgt.y += (rp.y + off[i] + ank + tl[i] - tgt.y) * w;
      solve(leg, tgt);
      // the planted foot lies on the surface. In a walk (fp.keep) the clip's own sole pitch is kept and only
      // tilted from straight up to the normal; a foot standing still (a bent resting knee, the idles) is laid flat on it.
      const plant = w * (1 - sstep((tl[i] - T.liftFree) / 0.08)), sk = clamp(keep[i], 0, 1);
      v0.set(0, 1, 0).applyQuaternion(qFoot[i]).lerp(UP, sk).normalize();
      qT.setFromUnitVectors(v0, N[i]);
      qI.identity().slerp(qT, plant);
      qT.copy(qFoot[i]).premultiply(qI);
      quatOf(leg.foot.parent, qPar).invert();
      leg.foot.quaternion.copy(qPar.multiply(qT));
    }
    stance[0] = stance[1] = 0; heel[0] = heel[1] = 0; keep[0] = keep[1] = 0;      // the animator sets them again each frame
  }
  return fp;
}
