// The other hand on the rod: the right hand has the grip, the left one winds. It takes the knob of the reel's handle and goes round with
// it, exactly where the knob is; lies on the blank ahead of the reel when a fish takes or runs; holds the gaff; has the line when he
// fishes with the fly; and is his own again when he walks, casts or holds up a catch.
//   import { rodHold } from './rodhold.js'
//   rodHold.update(dt, player, rod, away)   once a frame, after the player and the rod (fishing.js or fly.js): rod.debug.state, rod.rodState
//   rodState: linePull (fly: 0 the line held by the rod .. 1 pulled down to the hip, or null), onLine(where, k) draws the line through his fist;
//             hand, reelHandle, reelAxis, fore, dir (world), reel (turns a second), gaffAt (world, or null)
// Only the drawing: nothing here is read by the fishing.
import * as THREE from 'three';
import { armTo } from './spearhold.js';
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), ss = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); }, lerp = (a, b, k) => a + (b - a) * k;
const NEAR = new THREE.Vector3(0.03, -0.01, 0.32), FAR = new THREE.Vector3(0.27, -0.22, 0.13);   // the hand that has the fly line, against his chest: up by the rod, and drawn down to his hip
export const ROD_HOLD = { on: 0.24, off: 0.32, move: 0.2, turn: 1.45, bend: 0.4 };   // s to the rod, off it, and from one hold to the other; rad the forearm rolls, and the wrist bends, at most
/** What the left hand does: '' | 'knob' | 'fore' | 'gaff'. */
export function leftHand(state, reel, run) {
  if (state === 'gaff') return 'gaff';
  if (state === 'fight') return run ? 'fore' : 'knob';
  if (state === 'bite') return 'fore';
  if (state === 'wait' || state === 'flight' || state === 'retract') return 'knob';
  return Math.abs(reel) > 0.05 ? 'knob' : '';
}
export function createRodHold() {
  let w = 0, w0 = 0, sg = 1, k = 1, at = '', was = null; const from = new THREE.Vector3(), T = new THREE.Vector3(), P = new THREE.Vector3(), a = new THREE.Vector3(), q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), h0 = new THREE.Quaternion(), qi = new THREE.Quaternion(), ZAX = new THREE.Vector3(0, 0, 1), YAX = new THREE.Vector3(0, 1, 0), b = new THREE.Vector3(), h2 = new THREE.Quaternion();
  const H = { get w() { return w; }, get at() { return at; }, get k() { return k; }, reset() { w = 0; at = ''; k = 1; },
    update(dt, player, rod, away = false) {
      const m = player && player.mode, on = rod && rod.rodState && rod.rodState.shown && (m === 'walk' || m === 'crew') && player.tool === 'rod' && !player.indoors && !away && !(player.debug.st && player.debug.st.transit), rig = m === 'walk' || m === 'crew' ? player.debug.anim.rig : null;
      if (rig !== was) { was = rig; w = 0; at = ''; } if (!rig) return;
      const R = on ? rod.rodState : null, d = on ? rod.debug : null; let want = on && R.linePull != null ? 'line' : on ? leftHand(R.gaffAt ? 'gaff' : d.state, R.reel, d.phase === 'run') : '';
      if (want === 'knob' && !R.reelHandle) want = 'fore'; if (want === 'fore' && !R.fore) want = '';
      if (want && want !== at) { if (w > 0.01) { from.copy(P); k = 0; } else k = 1; at = want; }
      k = Math.min(1, k + dt / ROD_HOLD.move); w = want ? Math.min(1, w + dt / ROD_HOLD.on) : Math.max(0, w - dt / ROD_HOLD.off); if (w <= 0) { at = ''; w0 = 0; return; }
      rig.chest.updateWorldMatrix(true, false); const L = rig.L;
      if (R && at === 'line') T.lerpVectors(NEAR, FAR, ss(R.linePull ?? 0)); else if (R) { const p = at === 'knob' ? R.reelHandle : at === 'gaff' ? R.gaffAt : R.fore; if (p) T.copy(rig.chest.worldToLocal(a.copy(p))); }
      if (k < 1) { const u = ss(k); P.copy(from).lerp(T, u); P.z += 0.05 * Math.sin(Math.PI * u); P.x += 0.04 * Math.sin(Math.PI * u); } else P.copy(T);
      const u = ss(w), e0 = L.el.rotation.x; q0.copy(L.sh.quaternion); h0.copy(L.hand.quaternion); if (w0 <= 0) { wrist.copy(h0); } w0 = w;
      // the fist closes round it, the knob's axis or the blank through the hollow of the hand; and that hollow, not the wrist, is what is brought to it
      const ax = R ? (at === 'knob' ? R.reelAxis : at === 'line' ? null : R.dir) : null; if (ax) { rig.chest.getWorldQuaternion(qi).invert(); X.copy(ax).applyQuaternion(qi).normalize(); }
      for (let i = 0; i < 3; i++) {
        W.copy(rig.handL.position).applyQuaternion(wrist).applyQuaternion(fa.copy(L.sh.quaternion).multiply(L.el.quaternion)); W.subVectors(P, W); armTo(rig, L, W, rig.dims.fore);
        if (ax && i < 2) { a.copy(X).applyQuaternion(fa.copy(L.sh.quaternion).multiply(L.el.quaternion).invert()); a.multiplyScalar(sg); if (a.z < -0.4) { a.negate(); sg = -sg; } const tw = clamp(Math.atan2(a.x, a.z), -ROD_HOLD.turn, ROD_HOLD.turn);   // (the forearm rolls; the wrist itself bends only a little)
          h1.setFromAxisAngle(YAX, tw); b.copy(ZAX).applyQuaternion(h1); q1.setFromUnitVectors(b, a); const an = 2 * Math.acos(clamp(Math.abs(q1.w), 0, 1)); if (an > ROD_HOLD.bend) { h2.identity().slerp(q1, ROD_HOLD.bend / an); q1.copy(h2); } q1.multiply(h1); wrist.slerp(q1, (1 - Math.exp(-22 * dt)) / 2 + (w0 < 0.2 ? 0.2 : 0)); }
      }
      q1.copy(L.sh.quaternion); L.sh.quaternion.copy(q0).slerp(q1, u); L.el.rotation.x = lerp(e0, L.el.rotation.x, u);
      L.hand.quaternion.copy(h0).slerp(wrist, u); rig.setGrip('L', u);
      if (R && R.onLine && at === 'line') R.onLine(rig.handL.getWorldPosition(a), u * (k < 1 ? ss(k) : 1));
    } };
  const fa = new THREE.Quaternion(), X = new THREE.Vector3(), W = new THREE.Vector3(), h1 = new THREE.Quaternion(), wrist = new THREE.Quaternion();
  return H;
}
export const rodHold = createRodHold();
