// Tidewright: people aboard, driven by the animator at their station (Phase 9, agent charcrew, problem A3).
//
// The crew a boat carries (co-op friends in crew.js, the rescued crew in villagers.js) used to be posed by hand: a fixed pose
// per station, a two-joint walk, no blinking, no breathing, no hat or scarf swing. Here every one of them runs
// createAnimator (character.js) with their station as the mode, and on top of its pose this file adds what a station needs:
// the stance and lean of the job, the body staying more upright than the heeled deck, and hands that take real points (the
// sheet, the stay, the rail) through a two-bone reach.
//
//   const d = createStationDriver(rig, anim?)    d.S is the animator state, d.anim the animator
//   d.update(dt, t, o)   once a frame, AFTER the rig's root is placed (position and yaw) in its parent (the boat's group):
//     o.kind    'stand' | 'haul' | 'head' | 'look' | 'rod' | 'sails' | 'helm' | 'helmstand' | 'wheel'
//                 stand: walking or standing on deck; haul: standing at a mast's sheet; head: at a headsail's sheet; look: at the
//                 bow; rod: at the stern rod; sails, helm: seated (the animator's seat clips); helmstand: standing at the tiller
//     o.speed (m/s), o.yawRate (rad/s)       standing: how the deck walk is drawn
//     o.pull 0..1      hauling: how hard the sheet is worked
//     o.trim, o.rudder, o.seatHeel, o.tiller (a world Vector3 or null), o.tillerSide, o.tillerLean    seated
//     o.wheelL, o.wheelR (world Vector3s), o.rudder, o.seatHeel    wheel: standing at a ship's wheel (helmseats.js), the animator's own clip
//     o.rs, o.rodT, o.rodRun, o.rodPower       the stern rod's state (fishing.js states, as co-op presence a.rs, a.rt, a.rf, a.c)
//     o.rail   { x, y, z } or null: a rail to take with the nearer hand, in the parent's space (it is used when the boat is
//              heeled and the person stands still; the hand lets go when they walk)
//     o.level  0..1: how much of the deck's heel the body stands against (default 0.5)
//   d.release()   forget the weights (a person put at a new place: no hand flies from the old one)
//
// Boat space is the parent's space: +z to the bow, +x to port, y up. The points inside d.update are in the person's own space
// (root: x to its left, y up, z the way it faces; the shoulders are at y 1.33).
import * as THREE from 'three';
import { createAnimator } from './character.js';
import { makeToonMaterial } from './shared.js';
import { RIG } from './ship.js';

const PI = Math.PI;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (rate, dt) => 1 - Math.exp(-rate * dt);
const sstep = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };

// Points where the hands go, in the person's own space (m). The stations are placed so that the sheet, the stay and the rod
// come to these places (crew.js stationSpot).
const HAND = {
  haulL: [0.13, 1.14, 0.5], haulR: [-0.13, 1.1, 0.46],       // both hands forward on the sheet, a little below the chest
  headL: [0.14, 1.02, 0.46], headR: [-0.12, 0.98, 0.42],      // a headsail's sheet comes up from its lead and is taken at the hip
  lookR: [-0.12, 1.69, 0.3],                                   // the right hand flat above the brows, shading the eyes
  lookL: [0.2, 1.2, 0.42],                                     // the left on the forestay
  tiller: [-0.14, 0.98, 0.5],                                  // standing at the helm: the right hand on the tiller
};
const REACH_SLACK = 0.03;   // m past the full reach before a hand lets go of its point

const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _x = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3();
const _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _q = new THREE.Quaternion();

// two-bone reach, as character.js reach(): the shoulder (a child of the chest) and the elbow put the wrist on T (chest space)
function reach(rig, ar, T, w) {
  if (w < 0.004) return;
  const D = rig.dims, s = ar.side, l1 = D.upper, l2 = D.fore + 0.07;
  _v.set(T.x - s * D.shX, T.y - D.shY, T.z);
  let d = _v.length(); if (d < 1e-4) return;
  _v.divideScalar(d); d = clamp(d, 0.1, l1 + l2 - 0.004);
  const cosA = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1), sinA = Math.sqrt(1 - cosA * cosA);
  const bend = PI - Math.acos(clamp((l1 * l1 + l2 * l2 - d * d) / (2 * l1 * l2), -1, 1));
  _a.set(s * 0.55, -0.8, -0.3);                                   // the elbow points down, out and a little back
  _a.addScaledVector(_v, -_a.dot(_v)); if (_a.lengthSq() < 1e-6) _a.set(s, 0, 0); _a.normalize();
  _w.copy(_v).multiplyScalar(cosA).addScaledVector(_a, sinA);     // along the upper arm
  _b.copy(_a).multiplyScalar(-cosA).addScaledVector(_v, sinA);    // the way the elbow folds (bone z)
  _x.crossVectors(_w, _b).negate();                               // bone x = y cross z with y = -upper
  _m.makeBasis(_x, _w.negate(), _b); _q.setFromRotationMatrix(_m);
  ar.sh.quaternion.slerp(_q, w);
  ar.el.rotation.x += (-bend - ar.el.rotation.x) * w;
}

export function createStationDriver(rig, anim = null) {
  anim = anim || createAnimator(rig);
  const S = { mode: 'walk', speed: 0, grounded: true, vy: 0, yawRate: 0, tool: null };
  const d = { rig, anim, S, wL: 0, wR: 0, ph: 0, pull: 0, lx: 0, lz: 0, kind: '', lean: 0, ready: false,
    tL: new THREE.Vector3(), tR: new THREE.Vector3(), held: 0 };
  const toChest = new THREE.Matrix4(), toRoot = new THREE.Matrix4(), up = new THREE.Vector3(), tq = new THREE.Quaternion();

  d.release = () => { d.wL = d.wR = 0; d.ph = 0; d.pull = 0; d.lean = 0; d.ready = false; anim.snap(); };

  // The body stands against the deck's heel: the root (its feet stay on the deck) tilts toward the true vertical by `level`.
  function standUpright(root, level) {
    const par = root.parent;
    if (!par || level <= 0) { root.rotation.x = root.rotation.z = 0; return; }
    par.updateWorldMatrix(true, false);
    par.getWorldQuaternion(tq).invert();
    up.set(0, 1, 0).applyQuaternion(tq);                        // the world's up, in the parent's space
    const c = Math.cos(root.rotation.y), s = Math.sin(root.rotation.y);   // ... and in the person's yawed frame
    const ux = up.x * c - up.z * s, uz = up.x * s + up.z * c, uy = Math.max(0.2, up.y);
    const ax = Math.atan2(uz, uy), az = -Math.atan2(ux, uy);
    d.lean += (Math.hypot(ax, az) - d.lean) * 0.2;           // how far the deck is tilted from the vertical
    root.rotation.x = ax * level; root.rotation.z = az * level;
  }

  // a point in the person's space -> chest space (the arms are reached in chest space)
  function relMatrices() {
    rig.chest.updateWorldMatrix(true, false);
    toRoot.copy(rig.root.matrixWorld).invert().multiply(rig.chest.matrixWorld);   // the chest in the person's space
    toChest.copy(toRoot).invert();
  }

  d.update = function update(dt, t, o) {
    const kind = o.kind || 'stand', root = rig.root, seated = kind === 'sails' || kind === 'helm' || kind === 'wheel';
    if (kind !== d.kind) { d.kind = kind; if (!d.ready) anim.snap(); }
    d.ready = true;
    // ---- the animator ----
    S.tool = null; S.tiller = null; S.wheelL = S.wheelR = null; S.heel = 0; S.trim = 0; S.rudder = 0; S.rod = 0; S.rodPower = 0; S.rodT = 0; S.rodRun = 0; S.reel = 0;
    S.yawRate = o.yawRate || 0; S.speed = 0; S.grounded = true;
    if (kind === 'sails') { S.mode = 'sails'; S.trim = o.trim || 0; S.heel = o.seatHeel || 0; }
    else if (kind === 'helm') {
      S.mode = 'helm'; S.rudder = o.rudder || 0; S.trim = 0; S.heel = o.seatHeel || 0;
      S.tiller = o.tiller || null; S.tillerDir = o.tillerDir || null; S.barR = o.barR; S.tillerSide = o.tillerSide ?? -1; S.tillerLean = o.tillerLean ?? 0.26;
    } else if (kind === 'wheel') {
      S.mode = 'wheel'; S.rudder = o.rudder || 0; S.heel = o.seatHeel || 0; S.wheelL = o.wheelL || null; S.wheelR = o.wheelR || null; S.barR = o.barR; S.wheelDL = o.wheelDL || null; S.wheelDR = o.wheelDR || null;
    } else {
      S.mode = 'walk'; S.speed = o.speed || 0; S.lie = kind === 'stand' && o.lie != null ? o.lie : null; S.lieProp = o.lieProp || 0; S.chill = o.chill || 0; S.seat = kind === 'stand' ? o.seat || 0 : 0;   // (sat on the catamaran's stern bench: crew.js)
      if (kind === 'rod') { S.tool = 'rod'; S.rod = o.rs | 0; S.rodPower = o.rodPower || 0; S.rodT = o.rodT || 0; S.rodRun = o.rodRun | 0; S.reel = (S.rod === 6 || S.rod === 8) ? 9 : 0; }
    }
    if (!seated) standUpright(root, o.level ?? 0.5); else root.rotation.x = root.rotation.z = 0;
    anim.update(dt, t, S);
    if (seated || S.seat > 0 || S.lie != null) return;

    // ---- the job: stance and lean on top of the animator's pose ----
    const pull = o.pull || 0, L = rig.LL, R = rig.RL, moving = (o.speed || 0) > 0.25;
    d.pull += (pull - d.pull) * damp(8, dt);
    let gL = null, gR = null, wL = 0, wR = 0, grL = 1, grR = 1;   // hand points (person's space), their weights, how tight the fists close
    if (kind === 'haul' || kind === 'head') {
      const head = kind === 'head', p = d.pull;
      d.ph += p * dt * 7;
      const h = Math.sin(d.ph), hh = Math.sin(d.ph + PI);
      rig.pelvis.rotation.x -= head ? 0.08 + 0.2 * p : 0.05 + 0.16 * p;        // lean back on the sheet as it comes in
      rig.chest.rotation.x -= 0.04 * p;
      L.hip.rotation.x -= head ? 0.3 : 0.25; L.knee.rotation.x += head ? 0.4 : 0.35;   // one foot forward, braced
      L.hip.rotation.z += 0.04; R.hip.rotation.z -= 0.04; R.knee.rotation.x += 0.08;
      rig.neck.rotation.x -= 0.05;
      const A = head ? HAND.headL : HAND.haulL, B = head ? HAND.headR : HAND.haulR;
      gL = d.tL.set(A[0], A[1] + 0.07 * h * p, A[2] - 0.09 * h * p); gR = d.tR.set(B[0], B[1] + 0.07 * hh * p, B[2] - 0.09 * hh * p);   // hand over hand
      wL = wR = 1; grL = grR = 1;
    } else if (kind === 'look') {
      rig.chest.rotation.x += 0.06; rig.head.rotation.y += 0.5 * Math.sin(t * 0.5) + 0.15 * Math.sin(t * 1.1 + 1);   // sweeping the horizon
      rig.head.rotation.x -= 0.05;
      if (rig.face && 'squint' in rig.face) rig.face.squint = 0.55;
      gR = d.tR.set(...HAND.lookR); gL = d.tL.set(...HAND.lookL); wR = wL = 1; grR = 0.15; grL = 0.8;
    } else if (kind === 'helmstand') {
      rig.chest.rotation.x += 0.05;
      gR = d.tR.set(...HAND.tiller); wR = 1; grR = 0.9;
    }
    // heeled and standing still: they crouch and take the rail on that side with the nearer hand (the lifelines are knee-high to
    // a sailor's shoulder, so the reach needs the knees and the back)
    let slack = kind === 'haul' || kind === 'head' ? 0.4 : REACH_SLACK;     // the sheet is at arm's length: they stretch for it and never let go (an idle gesture took the hand to the brow, the sheet with it)
    const heeled = d.lean > 0.09 && !moving;
    if (o.rail && kind === 'stand' && heeled) {
      root.updateMatrix(); _m2.copy(root.matrix).invert();
      _w.set(o.rail.x, o.rail.y, o.rail.z).applyMatrix4(_m2);
      const w = clamp((d.lean - 0.09) / 0.07, 0, 1), left = _w.x > 0, k = 1.0 * w;
      rig.pelvis.rotation.x += 0.4 * w; rig.chest.rotation.z += (left ? -0.35 : 0.35) * w; rig.pelvis.position.y -= 0.8 * (1 - Math.cos(k / 2));
      L.knee.rotation.x += k; R.knee.rotation.x += k; L.hip.rotation.x -= k / 2; R.hip.rotation.x -= k / 2; L.foot.rotation.x -= k / 2; R.foot.rotation.x -= k / 2;
      slack = 0.2;
      if (left) { gL = d.tL.copy(_w); wL = w; grL = 0.7; } else { gR = d.tR.copy(_w); wR = w; grR = 0.7; }
    }
    // ---- the hands ----
    d.wL += (wL - d.wL) * damp(wL > d.wL ? 9 : 7, dt); d.wR += (wR - d.wR) * damp(wR > d.wR ? 9 : 7, dt);
    if (d.wL > 0.004 || d.wR > 0.004) {
      relMatrices();
      const Dm = rig.dims, full = Dm.upper + Dm.fore + 0.07;
      for (const [ar, g, key, gr] of [[rig.L, gL, 'wL', grL], [rig.R, gR, 'wR', grR]]) {
        if (!g) continue;
        _v.copy(g).applyMatrix4(toChest);
        const dist = Math.hypot(_v.x - ar.side * Dm.shX, _v.y - Dm.shY, _v.z);
        const w = d[key] * (1 - sstep((dist - full) / slack));   // out of reach: the hand lets go of the point
        reach(rig, ar, _v, w);
        if (w > 0.5) rig.setGrip(ar === rig.L ? 'L' : 'R', gr);
      }
    }
  };
  return d;
}

// The sheet in the hands of whoever works the sails: from a block on the deck through the left fist and the right one, and its tail
// on the planks. One small mesh (3 lengths of one cylinder, one draw call), carried by the person, so it goes where they go.
const LINE = { r: 0.011, block: [0.02, 0.03, 0.66], tail: [-0.24, 0.015, 0.3] };
let lineGeo = null, lineMat = null;
const _up = new THREE.Vector3(0, 1, 0), _ls = new THREE.Vector3(), _lq = new THREE.Quaternion(), _lm = new THREE.Matrix4(), _p0 = new THREE.Vector3(), _p1 = new THREE.Vector3(), _p2 = new THREE.Vector3(), _p3 = new THREE.Vector3(), _d = new THREE.Vector3();
function sheetLine(d, rig, on) {
  if (!on) { if (d.line) d.line.visible = false; return; }
  if (!d.line) {
    lineGeo ??= new THREE.CylinderGeometry(LINE.r, LINE.r, 1, 5, 1, true).translate(0, 0.5, 0);
    lineMat ??= makeToonMaterial({ color: '#d2bf8a', key: 'crew-sheet' });
    d.line = new THREE.InstancedMesh(lineGeo, lineMat, 3); d.line.name = 'crew-sheet'; d.line.castShadow = d.line.receiveShadow = false; d.line.frustumCulled = false;
    d.line.instanceMatrix.setUsage(THREE.DynamicDrawUsage); rig.root.add(d.line);
  }
  d.line.visible = true;
  rig.root.updateWorldMatrix(false, true); _lm.copy(rig.root.matrixWorld).invert();      // the fists as they are now, in the person's space
  _p1.setFromMatrixPosition(rig.handL.matrixWorld).applyMatrix4(_lm); _p2.setFromMatrixPosition(rig.hand.matrixWorld).applyMatrix4(_lm);
  _p0.fromArray(LINE.block); _p3.fromArray(LINE.tail);
  seg(d.line, 0, _p0, _p1); seg(d.line, 1, _p1, _p2); seg(d.line, 2, _p2, _p3);
  d.line.instanceMatrix.needsUpdate = true;
}
// The mainsheet in the helmsman's free fist while he trims it: from a block on the sole ahead of him to the fist, its end hanging down beside him.
export function helmSheet(d, rig, left, on) {
  if (!on) { if (d.line) d.line.visible = false; return; }
  sheetLine(d, rig, true);
  _lm.copy(rig.root.matrixWorld).invert(); const s = left ? 1 : -1; _p1.setFromMatrixPosition((left ? rig.handL : rig.hand).matrixWorld).applyMatrix4(_lm); _p0.set(-0.1 * s, 0.37, 1.05); _p2.set(0.3 * s, 0.62, 0.42); _p3.set(0.31 * s, 0.36, 0.6);
  seg(d.line, 0, _p0, _p1); seg(d.line, 1, _p1, _p2); seg(d.line, 2, _p2, _p3); d.line.instanceMatrix.needsUpdate = true;
}
function seg(im, i, a, b) { const l = Math.max(1e-4, _d.subVectors(b, a).length()); im.setMatrixAt(i, _lm.compose(a, _lq.setFromUnitVectors(_up, _d.divideScalar(l)), _ls.set(1, l, 1))); }

// The rescued crew (villagers.js updateAboard): `pr` is { rig, anim, S }. One call per frame, after the person is placed.
export function driveCrewman(pr, dt, t, station, o = {}) {
  let d = pr.drv;
  if (!d) d = pr.drv = createStationDriver(pr.rig, pr.anim);
  const kind = station === 'look' ? 'look' : station === 'sails' ? 'haul' : station === 'helm' ? 'helmstand' : 'stand';
  d.update(dt, t, { kind, speed: 0, yawRate: 0, pull: station === 'sails' ? (o.pull ?? 0.3) : 0, rail: o.rail || null, level: 0.5 });
  sheetLine(d, pr.rig, kind === 'haul' && d.wL > 0.9 && d.wR > 0.9);
  return d;
}

// The rail of a boat (ship.js boat.deck.rail: rows [z, x, y] on the port side), at z, on side sign (+1 port): { x, y, z } or null.
export function railPoint(rows, z, sign, out = { x: 0, y: 0, z: 0 }) {
  if (!rows || rows.length < 2) return null;
  let i = 1;
  while (i < rows.length - 1 && z > rows[i][0]) i++;
  const a = rows[i - 1], b = rows[i], u = clamp((z - a[0]) / Math.max(1e-6, b[0] - a[0]), 0, 1);
  out.x = sign * lerp(a[1], b[1], u); out.y = lerp(a[2], b[2], u); out.z = z;
  return out;
}

/** The rail of this boat (boat.deck.rail, or the sloop's) at z on side sign: for o.rail. */
export function boatRail(boat, z, sign, out) { return railPoint((boat && boat.deck && boat.deck.rail) || RIG[0].deck.rail, z, sign, out); }
