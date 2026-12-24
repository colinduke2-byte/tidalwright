// How a diver carries a spear or a speargun: the look only. character.js poses the body first (and with it the arm the aim is
// worked out from, which this does not touch: player.js reads that hand for every shot), then this puts the right hand, the gun
// and the free hand where a spearfisher has them, in every state, for the local player and for friends.
//   const hold = createHold(rig);  hold.update(dt, t, S, A)  after the arms are posed. S: the animator's state; S.hold: see below;
//   A: what the animator knows { mb, cw, asc, duck, bed, ph, base, land }
//   S.hold = { on, gear: 0 pole | 1 sling | 2 band gun | 3 pneumatic, aim: bool, dir (world, while aiming), snap: the shot is off,
//     recoil 0..1, load -1 | 0..1, work: Vector3 (gun space: what the hands pull at) | null, out: Vector3 (world: the shaft while it is
//     away) | null, haul: bool, tight 0..1 (room: on foot ashore, its own upright hold), away: bool (both hands are busy: slung), floor: (x, z) => y, sea: y | null }
// Results: hold.grip and hold.quat (world: the gun's or the shaft's own space, +z to the point, +y up), hold.dir, hold.w 0..1 (0: the
// hand is where character.js put it), hold.shot (chest space: the hand every shot is worked out from).
// Poses are in chest space: x to the left, y up the spine, z out of the chest. A swimmer lies along y, so there y is ahead and z down.
import * as THREE from 'three';
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), lerp = (a, b, k) => a + (b - a) * k, sstep = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const damp = (r, dt) => 1 - Math.exp(-r * dt);

/** p: the grip; d: along the barrel or shaft (made unit); u: which way its top faces. */
const pose = (p, d, u) => { const l = Math.hypot(...d); return { p, d: d.map((v) => v / l), u }; };
const UP = [0, 1, 0], BACK = [0, 0, -1], OUT = [0, 0, 1];
export const HOLD = {
  gun: {
    stand: pose([-0.27, -0.17, 0.2], [0.07, -0.52, 0.85], UP),        // one hand, muzzle down and ahead
    walk: pose([-0.275, -0.14, 0.2], [0.07, -0.46, 0.88], UP),
    run: pose([-0.27, -0.04, 0.26], [0.12, -0.34, 0.93], UP),
    tight: pose([-0.36, 0.0, 0.3], [-0.06, 0.95, 0.3], BACK),         // beside a cabin or a fitting: muzzle up, clear of the hat
    room: pose([-0.355, -0.27, 0.12], [-0.05, 0.99, -0.05], BACK),        // under a roof or close to a wall: upright at his side, the arm hanging
    wade: pose([-0.26, 0.06, 0.3], [0.08, 0.02, 1], UP),              // held up out of the water
    tread: pose([-0.27, -0.12, 0.25], [0.1, -0.6, 0.79], UP),         // low in front, long and down under the water
    swim: pose([-0.25, 0.58, 0.3], [0.04, 0.97, 0.12], BACK),         // ahead and under the shoulder
    glide: pose([-0.245, 0.72, 0.23], [0.03, 1, 0.02], BACK),          // stretched out ahead
    hover: pose([-0.26, 0.4, 0.36], [0.1, 0.95, 0.27], BACK),
    bed: pose([-0.3, 0.46, 0.16], [0.02, 1, -0.05], BACK),
    up: pose([-0.31, -0.22, 0.06], [-0.12, -0.98, 0.12], OUT),         // on the way up: down along the thigh
    load: pose([-0.02, -0.36, 0.45], [0.02, 0.93, 0.37], BACK),        // the butt at the hip, both hands on the band
    ram: pose([-0.02, -0.58, 0.43], [0.02, 0.965, 0.26], BACK),         // the butt low between the knees, both hands on the shaft
    haul: pose([-0.2, 0.02, 0.36], [0.05, -0.1, 1], UP), haulW: pose([-0.24, 0.48, 0.36], [0.0, 0.95, 0.3], BACK),
  },
  pole: {
    stand: pose([-0.33, -0.1, 0.24], [-0.05, 0.96, 0.27], BACK),      // upright beside him
    walk: pose([-0.34, -0.28, 0.04], [0.07, 0.03, 1], UP),             // at the trail, level at arm's length
    run: pose([-0.36, -0.22, 0.06], [0.09, 0.05, 1], UP),
    tight: pose([-0.36, -0.06, 0.29], [-0.03, 0.99, 0.1], BACK),
    room: pose([-0.355, -0.2, 0.12], [-0.03, 0.99, -0.05], BACK),
    wade: pose([-0.32, 0.02, 0.24], [0.1, 0.3, 0.95], UP),
    tread: pose([-0.3, -0.12, 0.24], [0.2, -0.36, 0.91], UP),
    swim: pose([-0.27, 0.58, 0.29], [0.1, 0.98, 0.06], BACK),
    glide: pose([-0.27, 0.72, 0.22], [0.11, 1, 0], BACK),
    hover: pose([-0.27, 0.46, 0.34], [0.09, 0.98, 0.12], BACK),
    bed: pose([-0.31, 0.5, 0.17], [0.02, 1, -0.04], BACK),
    up: pose([-0.33, -0.16, 0.2], [-0.05, -0.93, 0.36], OUT),
    haul: pose([-0.31, 0.04, 0.32], [0.18, -0.1, 1], UP), haulW: pose([-0.27, 0.5, 0.3], [0.03, 0.98, 0.18], BACK),
  },
};
/** Ahead of the grip to the point of the shaft, and behind it to the butt (m). */
export const REACH = { gun: { tip: 1.42, butt: 0.25 }, pole: { tip: 1.42, butt: 0.75 } };

const _A = new THREE.Vector3(), _B = new THREE.Vector3(), _C = new THREE.Vector3(), _E = new THREE.Vector3(), _M = new THREE.Matrix4();
/** The arm ar of a rig so that its hand is at T (chest space), the elbow down, out and a little back. l2: from the elbow to what is put there (the palm; D.fore: the wrist). */
/** Is something in the way of a shaft carried by a person at (x, y, z) facing (s, c), as far as `far` ahead: a roof over him, a box or a post of the world, a solid part of a room (solid(x, y, z))? */
export function shaftBlocked(x, y, z, s, c, far, boxes, posts, solid) {
  if (solid && (solid(x, y + 6, z) || solid(x, y + 3, z))) return true;
  const hx = x - 0.27 * c, hz = z + 0.27 * s;
  for (let k = 0.45; k < far; k += 0.3) {
    const qx = hx + s * k, qz = hz + c * k, qy = y + 0.85 - 0.3 * k;
    if (boxes) for (const b of boxes) { if (b.top != null && b.top < qy - 0.05) continue; const bc = Math.cos(b.rot), bs = Math.sin(b.rot), dx = qx - b.x, dz = qz - b.z; if (Math.abs(dx * bc - dz * bs) < b.hw + 0.06 && Math.abs(dx * bs + dz * bc) < b.hd + 0.06) return true; }
    if (posts) for (const o of posts) if (!o.bush && (qx - o.x) ** 2 + (qz - o.z) ** 2 < (o.r + 0.05) ** 2) return true;
    if (solid && solid(qx, qy, qz)) return true;
  }
  return false;
}
export function armTo(rig, ar, T, l2 = rig.dims.fore + 0.07) {
  const D = rig.dims, s = ar.side, l1 = D.upper, a = _A, b = _B, c = _C, e = _E; a.set(T.x - s * D.shX, T.y - D.shY, T.z);
  let r = a.length(); if (r < 1e-4) return; a.divideScalar(r); r = clamp(r, 0.12, l1 + l2 - 0.003);
  const cosA = clamp((l1 * l1 + r * r - l2 * l2) / (2 * l1 * r), -1, 1), sinA = Math.sqrt(1 - cosA * cosA), bend = Math.PI - Math.acos(clamp((l1 * l1 + l2 * l2 - r * r) / (2 * l1 * l2), -1, 1));
  b.set(s * 0.6, -0.8, -0.25); b.addScaledVector(a, -b.dot(a)); if (b.lengthSq() < 1e-6) b.set(s, 0, 0); b.normalize();
  c.copy(a).multiplyScalar(cosA).addScaledVector(b, sinA); e.copy(b).multiplyScalar(-cosA).addScaledVector(a, sinA);
  a.crossVectors(c, e).negate(); _M.makeBasis(a, c.negate(), e); ar.sh.quaternion.setFromRotationMatrix(_M); ar.el.rotation.set(-bend, 0, 0);
}

export function createHold(rig) {
  const D = rig.dims, R = rig.R, L = rig.L, chest = rig.chest;
  const H = { grip: new THREE.Vector3(), quat: new THREE.Quaternion(), dir: new THREE.Vector3(0, 0, 1), w: 0, shot: new THREE.Vector3(), gripC: new THREE.Vector3(), fresh: true, snap: true, gun: false, work: 0 };
  const p = new THREE.Vector3(), d = new THREE.Vector3(), u = new THREE.Vector3(), tp = new THREE.Vector3(), td = new THREE.Vector3(), tu = new THREE.Vector3();   // as shown, and where they are going (chest space)
  const work = new THREE.Vector3(), side = new THREE.Vector3(1, 0, 0), last = new THREE.Vector3(0, 0, 1), wd = new THREE.Vector3(), lp = new THREE.Vector3();
  let aimK = 0, workK = 0, leftK = 0, gripK = 1, still = 0, ph2 = 0, haulK = 0, near = 0, loadT = 0;
  const qC = new THREE.Quaternion(), qCi = new THREE.Quaternion(), qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), qe = new THREE.Quaternion(), qg = new THREE.Quaternion(), m = new THREE.Matrix4();
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), e = new THREE.Vector3(), G = new THREE.Vector3(), W = new THREE.Vector3(), LT = new THREE.Vector3();
  const pose0 = { shR: new THREE.Quaternion(), hR: new THREE.Quaternion(), eR: 0 };
  // a gun's grip in the fist: the knuckles' axis (hand z) runs up the raked grip, the forearm (hand y) back along the barrel
  const inGun = new THREE.Quaternion().setFromRotationMatrix(m.makeBasis(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0.296, -0.955), new THREE.Vector3(0, 0.955, 0.296)));

  function mix(P, k) { if (k <= 0) return; k = Math.min(1, k); tp.x += (P.p[0] - tp.x) * k; tp.y += (P.p[1] - tp.y) * k; tp.z += (P.p[2] - tp.z) * k; td.x += (P.d[0] - td.x) * k; td.y += (P.d[1] - td.y) * k; td.z += (P.d[2] - td.z) * k; tu.x += (P.u[0] - tu.x) * k; tu.y += (P.u[1] - tu.y) * k; tu.z += (P.u[2] - tu.z) * k; }
  /** dir ahead, up as near as it goes; where the two run together the side it had before is kept, and it never rolls over in one frame. */
  function basis(dir, up, out, mx) {
    a.crossVectors(up, dir); const l = a.length(); b.copy(side).addScaledVector(dir, -side.dot(dir)); if (b.lengthSq() < 1e-6) b.set(dir.z, 0, -dir.x).addScaledVector(dir, 0); if (b.lengthSq() < 1e-6) b.set(1, 0, 0); b.normalize();
    if (H.fresh && l > 0.02) b.copy(a).divideScalar(l); else if (l > 0.02) { a.divideScalar(l); c.crossVectors(b, a); const an = Math.atan2(c.dot(dir), a.dot(b)), st = clamp(an, -mx, mx) * sstep(l / 0.3); c.crossVectors(dir, b); b.multiplyScalar(Math.cos(st)).addScaledVector(c, Math.sin(st)); }
    side.copy(b).normalize(); a.copy(side); b.crossVectors(dir, a); m.makeBasis(a, b, dir); return out.setFromRotationMatrix(m);
  }

  const arm = (ar, T, l2) => armTo(rig, ar, T, l2);
  // the right hand on the grip point g (chest space): a pistol grip turned as the gun is, or a fist round a shaft along dir, its back
  // to the shoulder and its palm in
  function take(g, gun, dir) {
    if (gun) qb.copy(qCi).multiply(H.quat).multiply(inGun);
    else {
      e.copy(dir).applyQuaternion(qCi).normalize(); b.set(-D.shX - g.x, D.shY - g.y, -g.z - 0.06).addScaledVector(e, 0); b.addScaledVector(e, -b.dot(e)); if (b.lengthSq() < 1e-5) b.set(0, 0, -1); b.normalize();
      a.crossVectors(b, e); if (a.x < -0.05) { a.negate(); e.negate(); } m.makeBasis(a, b, e); qb.setFromRotationMatrix(m);
    }
    W.copy(g).sub(a.copy(rig.hand.position).applyQuaternion(qb)); arm(R, W, D.fore);             // the wrist that puts the fist's hollow on the grip
    qe.copy(R.sh.quaternion).multiply(R.el.quaternion); qa.copy(qe).invert().multiply(qb); if (qa.w < 0) qa.set(-qa.x, -qa.y, -qa.z, -qa.w);
    const ang = 2 * Math.acos(clamp(qa.w, 0, 1)), lim = 1.75; if (ang > lim) { qb.identity().slerp(qa, lim / ang); qa.copy(qb); }
    R.hand.quaternion.copy(qa);
  }

  H.update = function (dt, t, S, A) {
    const O = S.hold, on = !!(O && O.on), water = S.mode === 'swim' || S.mode === 'dive', gun = on ? O.gear >= 2 : H.gun, T = gun ? HOLD.gun : HOLD.pole;
    chest.updateWorldMatrix(true, false); chest.getWorldQuaternion(qC); qCi.copy(qC).invert();
    rig.R.hand.updateWorldMatrix(true, false); rig.hand.updateWorldMatrix(false, false);
    rig.hand.getWorldPosition(H.shot); chest.worldToLocal(H.shot);
    pose0.shR.copy(R.sh.quaternion); pose0.hR.copy(R.hand.quaternion); pose0.eR = R.el.rotation.x;
    if (!on) H.fresh = true;
    const throwing = on && !gun && !water && O.aim;   // the throw on land is the whole body's (character.js): the hand goes with it, held a little wider
    const want = on && !O.away && A.free ? 1 : 0;
    H.w = H.snap ? want : want > H.w ? Math.min(1, H.w + dt / 0.22) : want < H.w ? Math.max(0, H.w - dt / 0.2) : want; H.snap = false;
    if (!on || H.gun !== gun) { aimK = workK = leftK = haulK = 0; gripK = 1; }
    H.gun = gun; if (!on) { H.w = 0; return; }
    // ---- where it belongs
    const hs = S.speed ?? 0; still = hs < 0.3 ? still + dt : 0; ph2 += dt * (water ? 1.7 : 2.1);
    let bob = 0, sway = 0;
    if (!water) {
      const mv = sstep((hs - 0.2) / 0.9), rn = sstep((hs - 3.6) / 1.6), tight = O.deck && !gun ? 1 : clamp(O.tight ?? 0, 0, 1), wade = sstep(((S.wade ?? 0) - 0.12) / 0.45);
      tp.set(...T.stand.p); td.set(...T.stand.d); tu.set(...T.stand.u);
      mix(T.walk, gun ? mv : mv * (1 - tight)); mix(T.run, rn * (gun ? 1 : 1 - tight)); mix(T.wade, wade); mix(O.room ? T.room : T.tight, tight * (gun ? 1 : lerp(0.35, 1, O.tight ?? 0)));
      bob = Math.sin(A.ph * 2) * 0.012 * A.mb; sway = Math.sin(A.ph) * A.mb;
      tp.z -= sway * lerp(0.055, 0.03, rn) * (1 - tight); tp.y += bob; td.y += sway * 0.025 + Math.sin(ph2) * 0.006;
      if (O.room && tight > 0) td.lerp(a.set(0, 1, 0).applyQuaternion(qCi).addScaledVector(side, -0.115), tight);   // (plumb, whichever way he leans, the top a little out from the hat)
      if (S.act === 'peer' || S.act === 'tend' || S.act === 'reach') { mix(T.tight, 1); }
    } else {
      const lie = sstep(A.mb), dive = S.mode === 'dive', gl = S.glide ?? 0;
      if (dive) { tp.set(...T.hover.p); td.set(...T.hover.d); tu.set(...T.hover.u); } else { tp.set(...T.tread.p); td.set(...T.tread.d); tu.set(...T.tread.u); }
      mix(T.swim, lie); mix(T.glide, sstep(gl) * lie); mix(T.bed, sstep(A.bed) * (1 - lie)); mix(T.up, sstep(A.asc * 1.3)); mix(T.glide, sstep(A.duck));
      // head down with the bottom coming up: the long end is brought back along the thigh in good time
      if (dive && O.floor) { a.set(0, 1, 0).applyQuaternion(qC); if (a.y < -0.3) { chest.getWorldPosition(b); const far = (b.y - O.floor(b.x + a.x, b.z + a.z)) / -a.y; near += (sstep((3.6 - far) / 1.2) * sstep((-a.y - 0.3) / 0.25) - near) * damp(6, dt); } else near += (0 - near) * damp(4, dt); mix(T.up, near); }
      // the stroke and the swell work the arm a little
      const s = Math.sin(A.ph), slow = Math.sin(ph2);
      tp.y += 0.02 * s * lie; tp.z += 0.012 * slow + 0.015 * s * lie; td.x += 0.02 * Math.sin(ph2 * 0.7); td.z += 0.018 * slow; td.y += 0.02 * slow * (1 - lie);
    }
    const prone = water ? sstep(A.mb * 1.4) * (S.mode === 'dive' ? 1 : 1) : 0, lying = water && (S.mode === 'dive' || prone > 0.5);
    loadT = (O.load ?? -1) >= 0 ? 0.25 : loadT - dt; const loading = loadT > 0 && !O.aim && !O.out;   // (a moment longer than the load: from one band to the next the gun stays put)
    if (loading) { mix(O.gear === 3 ? T.ram : T.load, 1); if (A.bed > 0.01) { mix(T.bed, sstep(A.bed) * 0.7); } }
    const out = !!O.out && !O.aim;
    haulK += ((out ? 1 : 0) - haulK) * damp(12, dt);
    if (out) mix(lying ? T.haulW : T.haul, 1);
    td.normalize();
    if (out && gun) {   // the gun follows the line to the shaft, as far as the arm can turn
      chest.worldToLocal(a.copy(O.out)).sub(tp); if (a.lengthSq() > 0.25) { a.normalize(); const k = a.dot(td), lim = 0.55; if (k < lim) { b.copy(a).addScaledVector(td, -k); if (b.lengthSq() > 1e-6) a.copy(td).multiplyScalar(lim).addScaledVector(b.normalize(), Math.sqrt(1 - lim * lim)); } td.copy(a).normalize(); }
    }
    if (O.haul) tp.addScaledVector(td, -0.06 * Math.max(0, Math.sin(t * 9)));
    // ---- aiming: the arm straight along the aim, the eye behind the gun
    aimK = O.aim ? Math.min(1, aimK + dt / (O.snap ? 0.06 : 0.16)) : Math.max(0, aimK - dt / 0.28);
    const ak = sstep(aimK);
    // ---- the shown pose follows it: quick on land, with some weight and drag in the water
    const r = H.fresh ? 1e3 : loading || out ? 12 : water ? 7.5 : 11;
    if (H.fresh) { p.copy(tp); d.copy(td); u.copy(tu); }
    p.lerp(tp, damp(loading ? 9 : r, dt)); if (!H.fresh && !loading) { const op = 0.3 - d.dot(td); if (op > 0) { td.z += op * 3; td.x += op * 0.6; td.normalize(); } }   // (end for end it swings through in front of him)
    e.copy(d); d.lerp(td, damp(loading ? 15 : r, dt)); if (d.lengthSq() < 1e-4) d.copy(td); d.normalize(); if (!H.fresh && dt > 0) turnTo(e, d, 8 * dt); u.lerp(tu, damp(r, dt));
    // (the water holds the long end back as the body turns)
    a.copy(d).applyQuaternion(qC); if (H.fresh) wd.copy(a); wd.lerp(a, damp(water ? 8 : 18, dt)).normalize();
    { const k = wd.dot(a), cl = Math.cos(water ? 0.22 : 0.12); if (k < cl) { b.copy(wd).addScaledVector(a, -k); if (b.lengthSq() > 1e-8) wd.copy(a).multiplyScalar(cl).addScaledVector(b.normalize(), Math.sqrt(1 - cl * cl)); } }
    H.dir.copy(wd); a.copy(u).applyQuaternion(qC); LT.copy(a);
    G.copy(p); chest.localToWorld(G);
    if (ak > 0 && O.dir) {
      const rc = O.recoil ?? 0;
      R.sh.getWorldPosition(c); a.set(1, 0, 0).applyQuaternion(qC);
      if (gun) {   // under the eye when it points out of the chest; out beside the head when he lies along it
        const f = sstep(b.copy(O.dir).applyQuaternion(qCi).z / 0.4 - 1.4); c.addScaledVector(a, lerp(-0.05, water ? 0.04 : 0.055, f)).addScaledVector(O.dir, 0.5 - 0.08 * rc); c.y += lerp(-0.06, water ? 0.1 : 0.15, f) + 0.03 * rc;
      }
      else if (throwing) chest.localToWorld(c.copy(H.shot).add(a.set(-0.18, 0, 0.05)));
      else { c.addScaledVector(a, -0.15).addScaledVector(O.dir, 0.46); c.y += 0.03; }   // a pole spear is held out at the length of the arm and the shaft slides back through the hand as the rubber is stretched
      G.lerp(c, ak); H.dir.lerp(O.dir, ak); if (H.dir.lengthSq() < 1e-4) H.dir.copy(O.dir); H.dir.normalize();
      LT.lerp(a.set(0, 1, 0).addScaledVector(b.set(0, 0, -1).applyQuaternion(qC), 0.15), ak);
    }
    // ---- clear of the ground, and under the surface while swimming on it
    const rch = gun ? REACH.gun : REACH.pole, tip = rch.tip + (O.slide ?? 0);
    let need = -1; if (O.floor) {
      const gy = O.floor(G.x, G.z) + 0.12; if (G.y < gy && ak < 0.5 && !loading) G.y = gy;
      for (const l of [tip, tip * 0.5]) need = Math.max(need, (O.floor(G.x + H.dir.x * l, G.z + H.dir.z * l) + 0.1 - G.y) / l);
      if (H.dir.y < need) {
        if (ak > 0) G.y += Math.min(0.3, (need - H.dir.y) * tip) * ak;                    // aiming down at something close: held higher, the aim itself does not move
        lift(need, O.aim ? 1 - ak : 1);
        a.copy(H.dir).applyQuaternion(qCi); if (water && a.z < -0.45) { const n = Math.sqrt((1 - 0.2025) / Math.max(1e-6, a.x * a.x + a.y * a.y)); H.dir.set(a.x * n, a.y * n, -0.45).applyQuaternion(qC); }   // (never back up past the face)
      }
      if (H.dir.y > 0.05 && !loading) { const l = rch.butt + (O.back ?? 0), f = O.floor(G.x - H.dir.x * l, G.z - H.dir.z * l) + 0.06, over = f - (G.y - H.dir.y * l); if (over > 0) G.y += Math.min(0.3, over) * (1 - ak); }
    }
    if (O.sea != null && S.mode === 'swim' && !loading && ak < 1) { const top = (O.sea - 0.1 - G.y) / rch.tip; if (H.dir.y > top && G.y < O.sea) lift(top, (1 - ak) * (1 - haulK)); }
    if (!H.fresh && dt > 0) {   // nothing whips round: a gun goes from one hold to the next at the speed of an arm
      turnTo(last, H.dir, (O.aim ? 22 : 9) * dt);
      if (water && H.dir.y < need && !O.aim) G.y += Math.min(0.32, (need - H.dir.y) * tip);   // (still coming round: the hand goes up with it, the point does not plough the sand)
    }
    last.copy(H.dir);
    // ---- nor does it swing through the trunk or the thighs on its way from one hold to the next
    if (ak < 1) {
      chest.worldToLocal(c.copy(G)); e.copy(H.dir).applyQuaternion(qCi); let px = 0, pz = 0; const lo = gun && (loading || workK > 0.02);
      for (let l = 0.25; l <= (gun ? 0.25 : 0.75); l += 0.25) {
        const x = c.x - e.x * l, y = c.y - e.y * l, z = c.z - e.z * l - (gun ? 0.05 * Math.abs(e.y) : 0); if (y < -0.95 || y > 0.46) continue;
        if (lo) { if (Math.abs(x) < 0.3) pz = Math.max(pz, 0.37 - z); }
        else if (z > -0.22 && z < (y < -0.25 ? 0.3 : 0.2)) px = Math.max(px, x + 0.28);
      }
      if (px > 0 || pz > 0) { c.x -= Math.min(0.32, px) * (1 - ak); c.z += pz * (1 - ak); G.copy(chest.localToWorld(c)); }
    }
    basis(H.dir, LT, H.quat, dt > 0 ? (O.aim ? 22 : 10) * dt : 0);
    // ---- the hands
    const busy = loading && !!O.work || loading && workK > 0.3;   // (between two bands the hands stay at it)
    if (O.work && loading) { if (workK < 0.01) work.copy(O.work); else work.lerp(O.work, damp(16, dt)); }
    workK += ((busy ? 1 : 0) - workK) * damp(busy ? 12 : 9, dt); if (!busy && workK < 0.004) workK = 0;
    chest.worldToLocal(c.copy(G)); lp.copy(c);
    if (workK > 0.004) {   // both hands at the band, one each side; or one behind the other on the shaft
      a.copy(work); if (O.gear === 3) { a.z -= 0.07; } else a.x -= 0.05;
      a.applyQuaternion(H.quat).add(G); chest.worldToLocal(a); lp.lerp(a, workK);
    }
    take(lp, gun && workK < 0.5, H.dir);
    if (H.w < 1) { const k = sstep(H.w); qa.copy(R.sh.quaternion); R.sh.quaternion.copy(pose0.shR).slerp(qa, k); qa.copy(R.hand.quaternion); R.hand.quaternion.copy(pose0.hR).slerp(qa, k); R.el.rotation.x = lerp(pose0.eR, R.el.rotation.x, k); }
    let lw = 0;
    if (O.show) lw = 0;   // (the free hand holds up a catch: catchshow.js)
    else if (workK > 0.004) { lw = workK; LT.copy(work); if (O.gear === 3) LT.z += 0.07; else LT.x += 0.05; LT.applyQuaternion(H.quat).add(G); chest.worldToLocal(LT); }
    else if (O.haul) {   // the free hand takes the line in, pull after pull
      const q = (t * 9 / (2 * Math.PI)) % 1, s = q < 0.55 ? lerp(0.36, 0.05, sstep(q / 0.55)) : lerp(0.05, 0.36, sstep((q - 0.55) / 0.45));
      const from = gun ? 0.3 : 0.06; LT.copy(H.dir).multiplyScalar(from + s).add(G); chest.worldToLocal(LT); LT.x += q < 0.55 ? 0.02 : 0.02 + 0.06 * Math.sin(Math.PI * (q - 0.55) / 0.45); lw = 1;
    }
    leftK += (lw * H.w - leftK) * damp(14, dt);
    if (leftK > 0.004 && lw > 0) { qa.copy(L.sh.quaternion); const e0 = L.el.rotation.x; arm(L, LT); const k = sstep(leftK); qb.copy(L.sh.quaternion); L.sh.quaternion.copy(qa).slerp(qb, k); L.el.rotation.x = lerp(e0, L.el.rotation.x, k); rig.setGrip('L', Math.max(0.2, k)); }
    rig.setGrip('R', 1);
    // ---- the gun is in the hand: what is drawn sits in the fist while it holds the grip
    gripK += ((loading || workK > 0.02 ? 0 : 1) - gripK) * damp(10, dt);
    if (gripK > 0.004 || H.w < 1) { R.hand.updateWorldMatrix(true, false); rig.hand.updateWorldMatrix(false, false); rig.hand.getWorldPosition(a); H.grip.copy(G).lerp(a, H.w < 1 ? 1 : gripK); } else H.grip.copy(G);
    chest.worldToLocal(H.gripC.copy(H.grip));   // (the body may be moved on after this, in the same frame)
    H.fresh = false; H.work = workK;
  };
  /** `to` no further round from `from` than mx (rad). */
  function turnTo(from, to, mx) { const an = Math.acos(clamp(from.dot(to), -1, 1)); if (an <= mx) return; const k = mx / an, q = Math.sin(an) || 1; to.copy(a.copy(from).multiplyScalar(Math.sin((1 - k) * an) / q).addScaledVector(to, Math.sin(k * an) / q)).normalize(); }
  function lift(y, k) { y = clamp(y, -0.95, 0.95); y = lerp(H.dir.y, y, k); const h = Math.hypot(H.dir.x, H.dir.z) || 1e-6, n = Math.sqrt(1 - y * y) / h; H.dir.set(H.dir.x * n, y, H.dir.z * n); }
  H.restore = () => { if (H.w > 0) R.hand.quaternion.copy(pose0.hR); };
  H.reset = () => { H.fresh = true; H.snap = true; };
  return H;
}
