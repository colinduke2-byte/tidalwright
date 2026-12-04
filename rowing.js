// Tidewright rowing (Phase 4, agent U). At slow speed the helm can ship a pair of oars (sweeps on the bigger hulls): the
// sails come down, W/S row ahead or astern, A/D turn (the two oars pull against each other, so she turns in place), at a
// believable 1 to 1.5 m/s with a stroke rhythm, oar splashes and the helm sailor rowing. O ships or stows the oars.
//
//   const rowing = createRowing({ scene, boat, player, net, state })
//   rowing.toggle(t)        ship or stow the oars (the O key at the helm); returns { ok, text }
//   rowing.update(dt, t)    once per frame AFTER player.update (it poses the helm sailor over the animator's pose)
//   rowing.out              true while the oars are out (or being shipped)
//   rowing.hint(K)          the helm hint fragment: 'O oars' or the rowing keys
//   rowing.status           'Rowing' while the oars are out, '' otherwise (for the HUD line under the compass)
//
// How it reaches the boat: it sets boat.oars = { out, step(dt, input, st, boat, TU) }. ocean.js calls step() in place of
// the sailing force model while boat.oars.out is true (input is the helm's { rudder, trim }, null when nobody steers);
// with boat.oars absent or out = false ocean.js runs exactly as before (tests/ship/trace.mjs checks it bit for bit).
// The sheet, reef and anchor are left as they were, so stowing the oars gives back the same sail trim.
import * as THREE from 'three';
import { makeToonMaterial } from './shared.js';

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const sstep = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const damp = (k, dt) => 1 - Math.exp(-k * dt);

// Stroke model (sloop). Thrust comes only while a blade is in the water (the first DRIVE of each stroke), so she surges
// a little with every stroke. Mean thrust A * 0.29 against drag c1 v + c2 v|v| gives about 1.3 m/s ahead.
export const ROW = {
  period: 2.3,            // s per stroke at full effort
  drive: 0.5,             // fraction of the stroke with the blades in the water
  thrust: 2.9,            // m/s² at the peak of a drive, both oars pulling
  astern: 0.62,           // backing water is weaker
  c1: 0.35, c2: 0.25,     // hull drag ahead (astern x1.6)
  yaw: 1.5,               // rad/s² at the peak of a drive, the oars pulling against each other
  yawDamp: 1.25,          // 1/s
  maxShip: 2.2,           // fastest the oars can be shipped, m/s
  deploy: 1.1,            // s to ship or stow the oars
  inertia: 1.6,           // 1/s: how fast a stroke's pull reaches the hull
};

export function createRowing({ scene, boat, player, ocean = null, net = null, state = null }) {
  const S = { out: false, k: 0, ph: 0, effort: 0, eP: 0, eS: 0, lastIn: [false, false], drive: 0, thrust: 0 };
  const wood = makeToonMaterial({ color: '#a07a4c', key: 'boat' }), blade = makeToonMaterial({ color: '#c9a36e', key: 'boat' });
  function oarMesh() {
    const g = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.034, 1, 6).rotateX(Math.PI / 2).translate(0, 0, 0.5), wood);
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.22, 6).rotateX(Math.PI / 2).translate(0, 0, 0.11), blade);
    const bl = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.025, 0.62).translate(0, 0, -0.31), blade);
    shaft.castShadow = bl.castShadow = true;
    g.add(shaft, grip, bl); g.userData = { shaft, bl }; g.visible = false;
    return g;
  }
  const oars = [oarMesh(), oarMesh()];   // [port, starboard]
  boat.group.add(oars[0], oars[1]);
  const locks = [new THREE.Vector3(), new THREE.Vector3()], handles = [new THREE.Vector3(), new THREE.Vector3()], tips = [new THREE.Vector3(), new THREE.Vector3()];
  const dir = new THREE.Vector3(), tmp = new THREE.Vector3(), wp = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), m4 = new THREE.Matrix4();

  // ── physics: called by ocean.js in place of the sail force model while the oars are out ──
  function step(dt, input, st, b, TU) {
    const k = sstep(S.k);                                    // oars half out pull half as hard
    const fwd = input ? clamp(input.trim || 0, -1, 1) : 0, turn = input ? clamp(input.rudder || 0, -1, 1) : 0;
    // port and starboard effort: ahead together, and against each other to turn (A: heading increases, as at the tiller)
    let eP = fwd + turn, eS = fwd - turn;
    const m = Math.max(1, Math.abs(eP), Math.abs(eS)); eP /= m; eS /= m;
    S.eP += (eP * k - S.eP) * damp(6, dt); S.eS += (eS * k - S.eS) * damp(6, dt);
    const work = Math.max(Math.abs(S.eP), Math.abs(S.eS));
    S.effort = work;
    const per = ROW.period * Math.sqrt(TU.hull || 1);        // the big sweeps swing slower
    if (work > 0.05) S.ph = (S.ph + dt / per) % 1;
    else if (S.ph > 0 && S.ph < ROW.drive) S.ph = Math.min(ROW.drive, S.ph + dt / per);   // finish the stroke, then rest
    const u = S.ph, pulse = u < ROW.drive && work > 0.05 ? Math.sin(Math.PI * u / ROW.drive) : 0;
    S.drive = pulse;
    const v = b.speed, acc = TU.acc || 1;
    // together they drive her (backing water is weaker); against each other they only turn her
    const common = 0.5 * (S.eP + S.eS), diff = 0.5 * (S.eP - S.eS);
    const want = ROW.thrust * pulse * (common >= 0 ? common : common * ROW.astern) * acc;
    S.thrust += (want - S.thrust) * damp(ROW.inertia, dt);   // the hull and the water smooth each stroke into a surge
    const drag = v * (ROW.c1 + ROW.c2 * Math.abs(v)) * (v < 0 ? 1.6 : 1);
    b.speed += (S.thrust - drag) * dt;
    const yawAcc = ROW.yaw * pulse * diff * acc * (TU.turn || 1);
    st.yawRate += (yawAcc - ROW.yawDamp * st.yawRate) * dt;
    b.heading += st.yawRate * dt;
    st.lee *= Math.exp(-2 * dt);                             // the keel holds her; the wind barely moves bare poles
  }
  const hook = { out: false, step };
  boat.oars = hook;

  const say = (text, t) => { if (text && player && player.say) player.say(text, t ?? player._t ?? 0); };
  function toggle(t) {
    if (net && net.mode === 'guest') { const r = { ok: false, text: 'The skipper ships the oars on this boat.' }; say(r.text, t); return r; }
    let r;
    if (S.out) { S.out = false; hook.out = false; r = { ok: true, text: 'Oars in. Sails up.' }; }
    else if (boat.anchored) r = { ok: false, text: 'The anchor is down. Raise it first (X).' };
    else if (Math.abs(boat.speed) > ROW.maxShip) r = { ok: false, text: 'Too fast to ship the oars. Ease the sail and slow down first.' };
    else { S.out = true; hook.out = true; S.ph = 0; r = { ok: true, text: 'Oars out. W and S to row, A and D to turn.' }; }
    say(r.text, t);
    return r;
  }

  // ── helm sailor: lean into each stroke, both hands on the looms (two-bone reach like character.js) ──
  const v0 = new THREE.Vector3(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), vx = new THREE.Vector3();
  const mB = new THREE.Matrix4(), qIK = new THREE.Quaternion();
  function reach(rig, ar, T) {
    const D = rig.dims; if (!D) return;
    const s = ar.side, l1 = D.upper, l2 = D.fore + 0.07;
    v0.set(T.x - s * D.shX, T.y - D.shY, T.z);
    let d = v0.length(); if (d < 1e-4) return;
    v0.divideScalar(d); d = clamp(d, 0.1, l1 + l2 - 0.004);
    const cosA = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1), sinA = Math.sqrt(1 - cosA * cosA);
    const bend = Math.PI - Math.acos(clamp((l1 * l1 + l2 * l2 - d * d) / (2 * l1 * l2), -1, 1));
    v1.set(s * 0.7, -0.6, -0.2);                             // elbows out and down, as on a pair of oars
    v1.addScaledVector(v0, -v1.dot(v0)); if (v1.lengthSq() < 1e-6) v1.set(s, 0, 0); v1.normalize();
    v2.copy(v0).multiplyScalar(cosA).addScaledVector(v1, sinA);
    v3.copy(v1).multiplyScalar(-cosA).addScaledVector(v0, sinA);
    vx.crossVectors(v2, v3).negate();
    mB.makeBasis(vx, v2.negate(), v3); qIK.setFromRotationMatrix(mB);
    ar.sh.quaternion.copy(qIK); ar.el.rotation.x = -bend;
  }
  function poseSailor(w, travel) {
    const cap = boat.debug?.model?.captain, rig = cap?.children?.[0]?.userData?.rig;
    if (!rig || !cap.visible || !rig.root || !rig.root.visible || w < 0.01) return;
    const lean = travel - 0.5;                               // forward at the end of the drive
    rig.pelvis.rotation.x += (lean * 0.22 - rig.pelvis.rotation.x * 0.3) * w;
    rig.chest.rotation.x += (0.2 + lean * 0.35 - rig.chest.rotation.x) * w;
    rig.chest.rotation.z *= 1 - w; rig.chest.rotation.y *= 1 - w;
    rig.chest.updateWorldMatrix(true, false);
    const arms = [rig.L, rig.R];
    for (let i = 0; i < 2; i++) {
      const ar = arms[i], sideIsPort = ar.side > 0 ? 0 : 1;   // side +1 = the character's left = the boat's port (+x)
      wp.copy(handles[sideIsPort]); boat.group.localToWorld(wp);
      rig.chest.worldToLocal(wp);
      const e0 = ar.el.rotation.x;
      _q0.copy(ar.sh.quaternion);                            // the animator's pose, blended toward the reach by w
      reach(rig, ar, wp);
      ar.sh.quaternion.copy(_q0.slerp(ar.sh.quaternion, w));
      ar.el.rotation.x = e0 + (ar.el.rotation.x - e0) * w;
      if (rig.setGrip) rig.setGrip(ar.side > 0 ? 'L' : 'R', 1);
    }
  }
  const _q0 = new THREE.Quaternion();

  // ── per frame: oars in, out and stroking; splashes; the sailor ──
  let guestPh = 0;
  function update(dt, t) {
    const atHelm = player && player.mode === 'helm';
    const pup = boat.puppet;
    // a guest sees the host's oars when her sails are down, she is under way and not at anchor
    const want = pup ? (boat.hoist < 0.15 && !boat.anchored && boat.crewed) : S.out;
    if (!pup && S.out && !boat.crewed && !atHelm) { /* nobody at the helm: the oars stay out, she drifts */ }
    S.k = clamp(S.k + (want ? dt : -dt) / ROW.deploy, 0, 1);
    const k = sstep(S.k);
    oars[0].visible = oars[1].visible = k > 0.001;
    if (k <= 0.001) return;
    if (pup) { guestPh = (guestPh + dt / ROW.period * clamp(Math.abs(boat.speed) / 1.2, 0, 1)) % 1; }
    const ph = pup ? guestPh : S.ph;
    // the hull she is: oarlocks just ahead of the helm, at the gunwale
    const cap = boat.debug?.model?.captain, hb = boat.hullShape ? boat.hullShape.b : 1.0;
    const cz = cap ? cap.position.z : -2.15, cy = cap ? cap.position.y : 0.78;
    const Lo = 3.3 * Math.max(1, hb / 1.0) ** 0.8, inb = 0.95;
    const effP = pup ? 1 : S.eP, effS = pup ? 1 : S.eS;
    const eff = [effP, effS];
    boat.group.updateWorldMatrix(true, false);
    for (let i = 0; i < 2; i++) {
      const s = i === 0 ? 1 : -1, e = eff[i], back = e < -0.05;
      // travel 0 = catch (handle back by the hip), 1 = finish (handle pushed forward); backing water runs it the other way
      const u = ph, D = ROW.drive;
      let tr = u < D ? u / D : 1 - (u - D) / (1 - D);
      if (back) tr = 1 - tr;
      tr = sstep(tr);
      const inWater = u < D && Math.abs(e) > 0.05;
      const sweep = Math.abs(e) > 0.05 ? 1 : 0.25;            // a light hand keeps them just moving
      locks[i].set(s * (hb - 0.02), cy + 0.27, cz + 0.72);
      // folded: the oar lies along the gunwale, blade forward
      const hx = s * 0.3, hz = cz + 0.05 + 0.42 * (tr - 0.5) * sweep + 0.25;
      const lift = inWater ? 0 : 0.11;
      // handle height that puts the blade a hand under water (or just clear of it): blade.y = hy + (lock.y - hy) * Lo / dist
      // the sea surface under the blade, in the boat's frame (she heaves and rolls on the swell; the blades follow the water)
      wp.copy(tips[i]); boat.group.localToWorld(wp);
      const sea = ocean && ocean.heightAt ? ocean.heightAt(wp.x, wp.z, t) : boat.position.y;
      wp.y = sea; boat.group.worldToLocal(wp);
      const by = wp.y + (inWater ? -0.22 : 0.3 + lift);
      // handle height that puts the blade tip at by: tip.y = hy + (lock.y - hy) * Lo / |lock - handle| (a few fixed-point steps)
      const hd = Math.hypot(locks[i].x - hx, locks[i].z - hz);
      let hy = locks[i].y + 0.4;
      for (let it = 0; it < 4; it++) { const dy = locks[i].y - hy, kk = Lo / Math.max(0.3, Math.hypot(hd, dy)); hy = (by - locks[i].y * kk) / (1 - kk); }
      handles[i].set(hx, hy, hz);
      // stowed pose blended in and out
      const sx = s * (hb - 0.12), sy = cy + 0.32, sz = cz + 0.6;
      handles[i].set(sx + (handles[i].x - sx) * k, sy + (handles[i].y - sy) * k, sz - 0.9 * (1 - k) + (handles[i].z - sz + 0.9 * (1 - k)) * k);
      dir.subVectors(locks[i], handles[i]).normalize();
      if (k < 1) { tmp.set(s * 0.15, 0.02, 1).normalize(); dir.lerp(tmp, 1 - k).normalize(); }
      tips[i].copy(handles[i]).addScaledVector(dir, Lo);
      const o = oars[i];
      o.position.copy(handles[i]);
      m4.lookAt(tips[i], handles[i], up); o.quaternion.setFromRotationMatrix(m4);   // +z from the handle to the blade
      o.userData.shaft.scale.z = Lo - 0.62; o.userData.bl.position.z = Lo;
      // splash when a blade goes in, a few drips when it comes out
      const wasIn = S.lastIn[i];
      if (inWater !== wasIn && k > 0.9) {
        wp.copy(tips[i]); boat.group.localToWorld(wp);
        const sp = boat.debug?.spray;
        if (sp) {
          const fx = Math.sin(boat.heading), fz = Math.cos(boat.heading);
          if (inWater) sp.burst(7, wp.x, Math.max(wp.y, boat.position.y - 0.05), wp.z, fz * 0.2, -fx * 0.2, -fx * 0.6 * (back ? -1 : 1), -fz * 0.6 * (back ? -1 : 1), 1.0, 0.55);
          else sp.burst(3, wp.x, wp.y, wp.z, 0.05, 0.05, 0, 0, 0.5, 0.35);
        }
        if (inWater && atHelm && boat.debug?.sound?.splash) boat.debug.sound.splash(0.07);
      }
      S.lastIn[i] = inWater;
    }
    boat.group.updateWorldMatrix(true, false);
    if (atHelm && !pup) {
      const travel = (handles[0].z + handles[1].z) * 0.5 - (cz + 0.3);
      poseSailor(k, clamp(travel / 0.42 + 0.5, 0, 1));
    }
  }

  return {
    toggle, update,
    get out() { return S.out; },
    get shown() { return S.k; },
    get phase() { return S.ph; },
    get pulling() { return S.drive; },
    get status() { return S.out ? 'Rowing' : ''; },
    hint(K) { return S.out ? `${K('W')} ${K('S')} row · ${K('A')} ${K('D')} turn · ${K('O')} stow the oars` : `${K('O')} oars`; },
    debug: { S, oars, locks, handles, tips },
  };
}
