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
import { sfx } from './sfx.js';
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

// The bigger hulls (shipyard.js TIERS 1 to 3) ship more oars, then long sweeps, and row like the heavy boats they are: a slower
// stroke, a weaker pull for the weight, little drag so she carries her way between strokes (momentum), and a slow turn.
// Tier 0 is exactly ROW above (the sloop's rowing is unchanged, bit for bit). Per tier:
//   pairs   oars a side            Lo       oar length (m)       inb  how far the handle is inboard of the lock (m)
//   blade   blade and loom size    z        oarlock stations along the hull (m from the boat's origin; the helm is at -2.15)
//   period  s per stroke           reach    fore-and-aft travel of the handle (m)      eff  1/s: how fast an oar answers the helm
//   hull, acc, turn   the TU numbers of the tier (shipyard.js TIERS tune): the rudder and copper upgrades are applied as a ratio
export const ROW_TIERS = [
  { name: 'oars',   pairs: 1, Lo: 3.3, inb: 0.68, blade: 1,    z: [-1.43],                   period: 2.3, reach: 0.42, eff: 6,   thrust: 2.9,  c1: 0.35, c2: 0.25, inertia: 1.6, yaw: 1.5,  yawDamp: 1.25, hull: 1,    acc: 1,    turn: 1 },
  // the cutter's and the schooner's forward stations put each loom forward of the cabin top (tests/row/clear.mjs): the cutter's
  // ahead of her mast and shrouds (house -0.45..2.15, mast 2.6), the schooner's between her masts' shrouds (2.0 and 6.3)
  { name: 'oars',   pairs: 2, Lo: 4.6, inb: 0.86, blade: 1.25, z: [-1.43, 3.9],             period: 2.9, reach: 0.55, eff: 5,   thrust: 1.5,  c1: 0.22, c2: 0.16, inertia: 1.2, yaw: 0.3,  yawDamp: 0.45, hull: 1.16, acc: 0.78, turn: 0.84 },
  { name: 'sweeps', pairs: 3, Lo: 6.2, inb: 1.15, blade: 1.6,  z: [-1.43, 3.3, 5.9],        period: 3.5, reach: 0.7,  eff: 4,   thrust: 0.85,  c1: 0.16, c2: 0.12, inertia: 0.9, yaw: 0.174, yawDamp: 0.45,  hull: 1.36, acc: 0.6,  turn: 0.68 },
  // the classic three-master's own stations (tests/row/clear.mjs): each loom swings in the clear between her houses, aft of
  // the mizzen and main shrouds and clear of the fore shrouds (doghouse -0.45..1.0, deckhouse 2.3..4.6, masts and their shrouds at 1.35, 5.0, 8.5)
  { name: 'sweeps', pairs: 4, Lo: 7.8, inb: 1.45, blade: 2,    z: [-1.43, 2.45, 6.35, 9.4], period: 4.2, reach: 0.85, eff: 3.2, thrust: 0.5, c1: 0.12, c2: 0.1,  inertia: 0.7, yaw: 0.087,  yawDamp: 0.35, hull: 1.47, acc: 0.42, turn: 0.58 },
  // the small open boats (tiers 4 and 5) row like the sloop from their own rowlocks (boat.rowGeom), with her stroke scaled by
  // their tune as before: period x sqrt(hull), thrust x acc, yaw x acc x turn
  { name: 'oars',   pairs: 1, Lo: 2.3, inb: 0.68, blade: 1,    z: [-1.43],                   period: 1.626, reach: 0.42, eff: 6, thrust: 4.35, c1: 0.35, c2: 0.25, inertia: 1.6, yaw: 3.825,  yawDamp: 1.25, hull: 0.5,  acc: 1.5,  turn: 1.7 },
  { name: 'oars',   pairs: 1, Lo: 2.9, inb: 0.68, blade: 1,    z: [-1.43],                   period: 2.158, reach: 0.42, eff: 6, thrust: 3.77, c1: 0.35, c2: 0.25, inertia: 1.6, yaw: 2.4375, yawDamp: 1.25, hull: 0.88, acc: 1.3,  turn: 1.25 },
];
/** Which hull she is: the tier shipyard.js applyTune wrote on boat.tune; without one (no shipyard), the nearest tier by boat.tune.hull. */
export function rowTier(boat) {
  const tt = boat && boat.tune ? boat.tune.tier : undefined; if (Number.isInteger(tt) && tt >= 0 && tt < ROW_TIERS.length) return tt;
  const h = (boat && boat.tune && boat.tune.hull) || 1; let best = 0, bd = 1e9;
  for (let i = 0; i < ROW_TIERS.length; i++) { const d = Math.abs(h - ROW_TIERS[i].hull); if (d < bd) { bd = d; best = i; } }
  return best;
}
const MAXO = 8;   // most oars (four pairs on the classic three-master)

export function createRowing({ scene, boat, player, ocean = null, net = null, state = null }) {
  const S = { out: false, k: 0, ph: 0, effort: 0, eP: 0, eS: 0, lastIn: new Array(MAXO).fill(false), drive: 0, thrust: 0, tier: 0 };
  const wood = makeToonMaterial({ color: '#a07a4c', key: 'boat' }), blade = makeToonMaterial({ color: '#c9a36e', key: 'boat' });
  function oarMesh() {
    const g = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.034, 1, 6).rotateX(Math.PI / 2).translate(0, 0, 0.5), wood);
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.22, 6).rotateX(Math.PI / 2).translate(0, 0, 0.11), blade);
    const bl = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.025, 0.62).translate(0, 0, -0.31), blade);
    shaft.castShadow = bl.castShadow = true;
    g.add(shaft, grip, bl); g.userData = { shaft, bl, grip, bladeLen: 0.62, tier: -1 }; g.visible = false;
    return g;
  }
  const oars = Array.from({ length: MAXO }, oarMesh);   // [pair 0 port, pair 0 starboard, pair 1 port, ...]; pair 0 is the helm's
  for (const o of oars) boat.group.add(o);
  const mk = () => Array.from({ length: MAXO }, () => new THREE.Vector3());
  const locks = mk(), handles = mk(), tips = mk();
  const fit = new Float32Array(MAXO), tuck = new Float32Array(MAXO);   // per oar: swept fore-and-aft / lying along the rail, to clear the roots
  const dir = new THREE.Vector3(), tmp = new THREE.Vector3(), wp = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), m4 = new THREE.Matrix4();

  // ── physics: called by ocean.js in place of the sail force model while the oars are out ──
  function step(dt, input, st, b, TU) {
    const P = ROW_TIERS[S.tier = rowTier(b)], k = sstep(S.k);   // oars half out pull half as hard
    const fwd = input ? clamp(input.trim || 0, -1, 1) : 0, turn = input ? clamp(input.rudder || 0, -1, 1) : 0;
    // port and starboard effort: ahead together, and against each other to turn (A: heading increases, as at the tiller)
    let eP = fwd + turn, eS = fwd - turn;
    const m = Math.max(1, Math.abs(eP), Math.abs(eS)); eP /= m; eS /= m;
    S.eP += (eP * k - S.eP) * damp(P.eff, dt); S.eS += (eS * k - S.eS) * damp(P.eff, dt);
    const work = Math.max(Math.abs(S.eP), Math.abs(S.eS));
    S.effort = work;
    const per = P.period * Math.sqrt((TU.hull || 1) / P.hull); // the big sweeps swing slower (the copper bottom's hull number as a ratio)
    if (work > 0.05) S.ph = (S.ph + dt / per) % 1;
    else if (S.ph > 0 && S.ph < ROW.drive) S.ph = Math.min(ROW.drive, S.ph + dt / per);   // finish the stroke, then rest
    const u = S.ph, pulse = u < ROW.drive && work > 0.05 ? Math.sin(Math.PI * u / ROW.drive) : 0;
    S.drive = pulse;
    const v = b.speed, acc = (TU.acc || 1) / P.acc;           // the copper bottom, as a ratio to the tier's own number
    // together they drive her (backing water is weaker); against each other they only turn her
    const common = 0.5 * (S.eP + S.eS), diff = 0.5 * (S.eP - S.eS);
    const want = P.thrust * pulse * (common >= 0 ? common : common * ROW.astern) * acc;
    S.thrust += (want - S.thrust) * damp(P.inertia, dt);   // the hull and the water smooth each stroke into a surge
    const drag = v * (P.c1 + P.c2 * Math.abs(v)) * (v < 0 ? 1.6 : 1);
    b.speed += (S.thrust - drag) * dt;
    const yawAcc = P.yaw * pulse * diff * acc * ((TU.turn || 1) / P.turn);   // (the rudder upgrade, as a ratio)
    st.yawRate += (yawAcc - P.yawDamp * st.yawRate) * dt;
    b.heading += st.yawRate * dt;
    st.lee *= Math.exp(-2 * dt);                             // the keel holds her; the wind barely moves bare poles
  }
  const hook = { out: false, step };
  boat.oars = hook;

  const cap1 = (w) => w[0].toUpperCase() + w.slice(1);
  const say = (text, t) => { if (text && player && player.say) player.say(text, t ?? player._t ?? 0); };
  function toggle(t) {
    if (net && net.mode === 'guest') { const r = { ok: false, text: 'The skipper ships the oars on this boat.' }; say(r.text, t); return r; }
    let r;
    if (S.out) { S.out = false; hook.out = false; r = { ok: true, text: `${cap1(ROW_TIERS[rowTier(boat)].name)} in. Sails up.` }; }
    else if (boat.anchored) r = { ok: false, text: 'The anchor is down. Raise it first (X).' };
    else if (Math.abs(boat.speed) > ROW.maxShip) r = { ok: false, text: 'Too fast to ship the oars. Ease the sail and slow down first.' };
    else { S.out = true; hook.out = true; S.ph = 0; r = { ok: true, text: `${cap1(ROW_TIERS[rowTier(boat)].name)} out. W and S to row, A and D to turn.` }; }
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
  // Where the oarlocks go: on the rail at each station (the deck's half width and height at z, boat.deck from shipyard.js; the
  // sloop has no deck table and keeps her own numbers).
  const interp = (D, arr, z) => {
    const Z = D.Z; if (z <= Z[0]) return arr[0]; const n = Z.length - 1; if (z >= Z[n]) return arr[n];
    let i = 0; while (i < n - 1 && Z[i + 1] < z) i++;
    return arr[i] + (arr[i + 1] - arr[i]) * (z - Z[i]) / Math.max(1e-6, Z[i + 1] - Z[i]);
  };
  const rootNear = () => boat.rootNear || null;   // (x, z, pad) -> true where the tip is among mangrove roots (mangroves.js)
  let guestPh = 0;
  function update(dt, t) {
    const atHelm = player && player.mode === 'helm';
    const pup = boat.puppet;
    // a guest sees the host's oars when her sails are down, she is under way and not at anchor
    const want = pup ? (boat.hoist < 0.15 && !boat.anchored && boat.crewed) : S.out;
    if (!pup && S.out && !boat.crewed && !atHelm) { /* nobody at the helm: the oars stay out, she drifts */ }
    S.k = clamp(S.k + (want ? dt : -dt) / ROW.deploy, 0, 1);
    const k = sstep(S.k);
    const tier = S.tier = rowTier(boat), P = ROW_TIERS[tier], nO = P.pairs * 2;
    for (let i = 0; i < MAXO; i++) oars[i].visible = k > 0.001 && i < nO;
    if (k <= 0.001) return;
    for (let i = 0; i < nO; i++) { const u = oars[i].userData; if (u.tier !== tier) fitOar(oars[i], P, tier); }
    if (pup) { guestPh = (guestPh + dt / P.period * clamp(Math.abs(boat.speed) / 1.2, 0, 1)) % 1; }
    const ph = pup ? guestPh : S.ph;
    // the hull she is: oarlocks just ahead of the helm, at the gunwale
    const cap = boat.debug?.model?.captain, hb = boat.hullShape ? boat.hullShape.b : 1.0;
    const cz = cap ? cap.position.z : -2.15, cy = cap ? cap.position.y : 0.78;
    const RG = boat.rowGeom || null;   // a small boat's own rowlocks and oars (shipyard.js): { x, y, z, len }
    const Lo = RG ? RG.len : P.Lo, D = !RG && boat.deck && boat.deck.Z && boat.deck.W && boat.deck.Y ? boat.deck : null, near = rootNear();
    const wide = tier && !RG;   // a decked hull's rail; the small open boats row from their own rowlocks like the sloop
    const effP = pup ? 1 : S.eP, effS = pup ? 1 : S.eS;
    boat.group.updateWorldMatrix(true, false);
    for (let i = 0; i < nO; i++) {
      const s = (i & 1) === 0 ? 1 : -1, e = (i & 1) === 0 ? effP : effS, back = e < -0.05, pr = i >> 1;
      // travel 0 = catch (handle back by the hip), 1 = finish (handle pushed forward); backing water runs it the other way
      const u = ph, Dr = ROW.drive;
      let tr = u < Dr ? u / Dr : 1 - (u - Dr) / (1 - Dr);
      if (back) tr = 1 - tr;
      tr = sstep(tr);
      const inWater = u < Dr && Math.abs(e) > 0.05;
      const sweep = Math.abs(e) > 0.05 ? 1 : 0.25;            // a light hand keeps them just moving
      let lz = cz + 0.72 + (P.z[pr] - P.z[0]);              // this oarlock's station
      let lx = s * (hb - 0.02), ly = cy + 0.27;
      if (RG) { lx = s * RG.x; ly = RG.y; lz = RG.z; }
      if (tier && D) { lx = s * (interp(D, D.W, lz) - 0.02); ly = cy + 0.27 + interp(D, D.Y, lz) - interp(D, D.Y, cz + 0.72); }
      locks[i].set(lx, ly, lz);
      // fore-and-aft swing (fit) in a tight canal: the handle goes forward of the lock, so the blade lies further aft and reaches
      // less far out to the side; a blade that still touches roots is lifted and the oar lies along the rail (tuck)
      const swing = fit[i] * 1.7 * P.inb;
      // folded: the oar lies along the gunwale, blade forward
      const hx = wide ? s * Math.max(0.3, Math.abs(lx) - P.inb) : s * 0.3;
      const hz = lz - (wide ? 0.62 * P.inb : 0.42) + P.reach * (tr - 0.5) * sweep - swing;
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
      if (RG) hy = Math.max(hy, locks[i].y - 0.06);   // a small boat: the handle stays over the rower's knees, clear of the stern sheets (the blade lifts higher)
      handles[i].set(hx, hy, hz);
      // stowed pose blended in and out (and a tucked oar lies along the rail)
      const ki = k * (1 - sstep(tuck[i])), shelf = pr * 0.05;
      const sx = s * (Math.abs(lx) - 0.1 - 0.12 * pr), sy = ly + 0.05 + shelf, sz = lz - 0.12;
      handles[i].set(sx + (handles[i].x - sx) * ki, sy + (handles[i].y - sy) * ki, sz - 0.9 * (1 - ki) + (handles[i].z - sz + 0.9 * (1 - ki)) * ki);
      dir.subVectors(locks[i], handles[i]).normalize();
      if (ki < 1) { tmp.set(s * 0.15, 0.02, 1).normalize(); dir.lerp(tmp, 1 - ki).normalize(); }
      tips[i].copy(handles[i]).addScaledVector(dir, Lo);
      const o = oars[i], bl = o.userData.bladeLen;
      o.position.copy(handles[i]);
      m4.lookAt(tips[i], handles[i], up); o.quaternion.setFromRotationMatrix(m4);   // +z from the handle to the blade
      o.userData.shaft.scale.z = Lo - bl; o.userData.bl.position.z = Lo;
      // roots: a blade that reaches among them swings further fore and aft, then is lifted clear (not in the sloop's open water)
      if (near && !pup && k > 0.5) {
        let hit = false;   // the blade and two points along the shaft (it passes low over the roots at the bank)
        for (let q = 0; q < 3 && !hit; q++) { wp.copy(locks[i]).lerp(tips[i], 0.5 + 0.25 * q); boat.group.localToWorld(wp); hit = near(wp.x, wp.z, 1.5); }
        if (hit) { { fit[i] = Math.min(1, fit[i] + dt * 3); if (fit[i] > 0.6) tuck[i] = Math.min(1, tuck[i] + dt * 3); } }
        else { tuck[i] = Math.max(0, tuck[i] - dt * 0.5); if (tuck[i] <= 0) fit[i] = Math.max(0, fit[i] - dt * 0.15); }
      } else if (!near || pup) { fit[i] = Math.max(0, fit[i] - dt * 0.5); tuck[i] = Math.max(0, tuck[i] - dt * 0.5); }
      // splash when a blade goes in, a few drips when it comes out
      const wasIn = S.lastIn[i], wet = inWater && tuck[i] < 0.5;
      if (wet !== wasIn && ki > 0.9) {
        wp.copy(tips[i]); boat.group.localToWorld(wp);
        const sp = boat.debug?.spray;
        if (sp) {
          const fx = Math.sin(boat.heading), fz = Math.cos(boat.heading);
          if (wet) sp.burst(7, wp.x, Math.max(wp.y, boat.position.y - 0.05), wp.z, fz * 0.2, -fx * 0.2, -fx * 0.6 * (back ? -1 : 1), -fz * 0.6 * (back ? -1 : 1), 1.0, 0.55);
          else sp.burst(3, wp.x, wp.y, wp.z, 0.05, 0.05, 0, 0, 0.5, 0.35);
        }
        if (atHelm && i < 2) sfx.oar(wet, back);   // (was the anchor chain's splash on ship.js's own context; now on the master bus)
      }
      S.lastIn[i] = wet;
    }
    boat.group.updateWorldMatrix(true, false);
    if (atHelm && !pup) {
      const travel = (handles[0].z + handles[1].z) * 0.5 - (cz + 0.3);
      poseSailor(k, clamp(travel / 0.42 + 0.5, 0, 1));
    }
  }
  // one oar's size for this hull: the loom thickens and the blade grows with the length (sweeps are heavy timber)
  function fitOar(o, P, tier) {
    const th = Math.pow(P.Lo / 3.3, 0.9), bw = P.blade, bl = 0.62 * Math.pow(P.blade, 0.8);
    o.userData.shaft.scale.x = o.userData.shaft.scale.y = th; o.userData.grip.scale.set(th, th, 1);
    o.userData.bl.scale.set(bw, 1, bl / 0.62); o.userData.bladeLen = bl; o.userData.tier = tier;
  }

  return {
    toggle, update,
    get out() { return S.out; },
    get shown() { return S.k; },
    get tier() { return rowTier(boat); },
    get phase() { return S.ph; },
    get pulling() { return S.drive; },
    get status() { return S.out ? 'Rowing' : ''; },
    hint(K) { return S.out ? `${K('W')} ${K('S')} row · ${K('A')} ${K('D')} turn · ${K('O')} stow the ${ROW_TIERS[rowTier(boat)].name}` : `${K('O')} ${ROW_TIERS[rowTier(boat)].name}`; },
    debug: { S, oars, locks, handles, tips, fit, tuck },
  };
}
