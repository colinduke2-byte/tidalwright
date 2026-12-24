// The helmsman sits on something on every boat (helmseats.js). Headless, no browser:
//   node --import ./tests/zone/on-index.mjs tests/helmseat/helmseat-node.mjs [boat ids, default all]
// For each boat (shipyard.js tierOf), the sloop also as built (no refit), she is sailed with the real ocean.js in a strong
// breeze on six headings (both tacks close-hauled, beam reach, broad reach, a tack between them) so she heels and the
// helmsman slides to windward as in play; every 0.5 s the seated character (skinned mesh, every vertex) is measured
// against the boat's own meshes along the boat's vertical:
//   hips  the lowest point of the seat of the shorts and the thighs over the surface under it: fails above 3 cm
//   feet  each foot's lowest point over the surface under it: fails above 3 cm
//   clip  any vertex of hips, thighs or feet inside the boat (under a top face, more than 3 mm): fails (an open boat's helmsman is
//         measured once he has slid across after a tack: on the dinghy and the skiff he crosses over the tiller)
//   palm  the bar (tiller or rim) through the hollow of the closed palm: fails above 2 cm, or 30 degrees across it
//   hand  the steering hand to its point on the tiller, once he has slid up to windward after a tack: fails above 8 cm
//   tiller the tiller swung hard over both ways stays 2 cm under the seat board (room for a dressed tiller's grip)
// Both the local helmsman (player.js: the animator with the tiller hand) and a friend at the helm (crew.js: poseSeated and
// poseRemoteHelm) are measured. Exit code 1 on any failure.
// The ships (RIG[].wheel: the brigantine, the barque) are steered standing at a wheel (Phase 14, B2-07): there the feet are
// measured on the grating (gap and clip, the hips for clip only), both hands against their points on the rim (wheelGrips) as
// the animator's mode 'wheel' and crew-stations.js's kind 'wheel' hold them, and the wheel must turn with the rudder.
import * as THREE from 'three';
const { SHARED } = await import('../../shared.js');
const { createOcean, createBoat } = await import('../../ocean.js');
const Y = await import('../../shipyard.js');
const { refitBoatModel, RIG, drawExtraRig } = await import('../../ship.js');
const { buildCharacter, poseSeated, createAnimator, GRASP } = await import('../../character.js');
const { helmLean, tillerLean, poseRemoteHelm, seatBox, HELM, WHEEL, wheelGrips, tillerHold, WHEEL_ROOT_Y } = await import('../../helmseats.js');
const { createStationDriver } = await import('../../crew-stations.js');

const LIM = { gap: 0.03, clip: 0.003, hand: 0.08, palm: 0.02, turn: 30 };
// The hold itself: the bar's middle line through the hollow of the palm (character.js GRASP, for a bar of model.helmR), and the bar lying across the
// fingers (the hand's own z along it). p: a point on the bar, dir: along it, drop: how far its middle line is under p.
const _q = new THREE.Quaternion(), _g = new THREE.Vector3(), _z = new THREE.Vector3();
function holdOf(rig, left, p, dir, drop) {
  const h = (left ? rig.L : rig.R).hand; h.updateWorldMatrix(true, false); h.localToWorld(_g.set((left ? -1 : 1) * (GRASP.x + model.helmR), GRASP.y, 0)); h.getWorldQuaternion(_q); _z.set(0, 0, 1).applyQuaternion(_q);
  _g.sub(p); _g.y += drop; const d = _g.addScaledVector(dir, -_g.dot(dir)).length();
  return [d, Math.acos(Math.min(1, Math.abs(_z.dot(dir)))) * 57.3];
}
const CLEAR = 0.02;   // m the bare tiller keeps under the seat board, for the grips and knots ownership.js dresses it with
const want = process.argv[2] ? process.argv[2].split(',') : null;
const scene = new THREE.Scene(), ocean = createOcean(scene);
const boat = createBoat(scene, ocean, { groundAt: () => -40, spawn: { x: 0, z: 0, heading: 0 } });
const model = boat.debug.model, st = boat.debug.st, cap = model.captain;
const h = 1 / 30;
let t = 0;
function step(rudder = 0) { t += h; SHARED.time.value = t; ocean.update(t, boat.position); boat.crewed = true; boat.update(h, t, { rudder, trim: 0, crewed: true }); }

// the two sailors: the boat's own (player.js animates it) and a friend's (crew.js), both children of the captain group
const local = cap.children[0].userData.rig, anim = createAnimator(local);
const friend = poseSeated(buildCharacter()); friend.root.position.set(0, -0.42, 0);
const HS = { mode: 'helm', rudder: 0, trim: 0, tiller: null, tillerSide: -1, wheelL: new THREE.Vector3(), wheelR: new THREE.Vector3(), tillerDir: new THREE.Vector3(), wheelDL: new THREE.Vector3(), wheelDR: new THREE.Vector3() }, _till = new THREE.Vector3();
const friendDrv = createStationDriver(friend), FO = { kind: 'wheel', rudder: 0, seatHeel: 0, wheelL: new THREE.Vector3(), wheelR: new THREE.Vector3(), wheelDL: new THREE.Vector3(), wheelDR: new THREE.Vector3() };
let friendStood = false;   // (crew.js seats a friend again with poseSeated when he leaves a ship's wheel)
const atWheel = () => !!(model.helmWheel && model.helmWheel.obj);
function poseLocal(dt) {   // player.js animateHelm, without the keys
  if (atWheel()) { HS.mode = 'wheel'; HS.tiller = null; HS.barR = FO.barR = model.helmR; wheelGrips(model, HS.wheelL, HS.wheelR, HS.wheelDL, HS.wheelDR); HS.heel = helmLean(boat); anim.update(dt, t, HS); return; }
  HS.mode = 'helm';
  { const dx = model.tiller.position.x - cap.position.x; HS.tillerSide = dx > 0.06 ? 1 : dx < -0.06 ? -1 : HS.tillerSide; }   // (player.js animateHelm)
  HS.tiller = tillerHold(model, _till, HS.tillerDir);
  HS.barR = model.helmR; HS.heel = helmLean(boat); HS.tillerLean = tillerLean(model);
  anim.update(dt, t, HS);
}

// the boat's own meshes (not the sailors), as triangles in boat space near the helm
let LIFT = 0;   // m the helm stands higher on this boat (RIG[].lift: the brigantine's deck, brig.js)
function boatTris() {
  const out = [], inv = new THREE.Matrix4().copy(model.root.matrixWorld).invert(), m = new THREE.Matrix4(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
  model.root.updateMatrixWorld(true);
  model.root.traverse((o) => {
    if (!o.isMesh || o.isSkinnedMesh || !o.geometry.attributes.position) return;
    for (let p = o; p; p = p.parent) { if (p === cap || !p.visible) return; if (p === model.root) break; }
    const P = o.geometry.attributes.position, I = o.geometry.index, nt = (I ? I.count : P.count) / 3;
    m.multiplyMatrices(inv, o.matrixWorld);
    const det = m.determinant() < 0;
    for (let i = 0; i < nt; i++) {
      const i0 = I ? I.getX(3 * i) : 3 * i, i1 = I ? I.getX(3 * i + 1) : 3 * i + 1, i2 = I ? I.getX(3 * i + 2) : 3 * i + 2;
      a.fromBufferAttribute(P, i0).applyMatrix4(m); b.fromBufferAttribute(P, i1).applyMatrix4(m); c.fromBufferAttribute(P, i2).applyMatrix4(m);
      if (Math.max(a.x, b.x, c.x) < -1.6 || Math.min(a.x, b.x, c.x) > 1.6 || Math.max(a.z, b.z, c.z) < -3.0 || Math.min(a.z, b.z, c.z) > -1.2 || Math.min(a.y, b.y, c.y) > 1.9 + LIFT || Math.max(a.y, b.y, c.y) < -0.4) continue;
      n.crossVectors(e1.subVectors(b, a), e2.subVectors(c, a)); if (det) n.negate();
      const l = n.length(); if (l < 1e-12) continue; n.divideScalar(l);
      if (Math.abs(n.y) < 0.05) continue;     // a vertical face: never under or over anything
      out.push({ ax: a.x, az: a.z, bx: b.x, bz: b.z, cx: c.x, cz: c.z, a: a.clone(), n: n.clone(), up: n.y > 0, x0: Math.min(a.x, b.x, c.x), x1: Math.max(a.x, b.x, c.x), z0: Math.min(a.z, b.z, c.z), z1: Math.max(a.z, b.z, c.z), name: o.name });
    }
  });
  return out;
}
// the height of triangle T over (x, z), or NaN outside it
function yAt(T, x, z) {
  if (x < T.x0 || x > T.x1 || z < T.z0 || z > T.z1) return NaN;
  const d = (T.bz - T.cz) * (T.ax - T.cx) + (T.cx - T.bx) * (T.az - T.cz);
  if (Math.abs(d) < 1e-14) return NaN;
  const l1 = ((T.bz - T.cz) * (x - T.cx) + (T.cx - T.bx) * (z - T.cz)) / d, l2 = ((T.cz - T.az) * (x - T.cx) + (T.ax - T.cx) * (z - T.cz)) / d, l3 = 1 - l1 - l2;
  if (l1 < -1e-9 || l2 < -1e-9 || l3 < -1e-9) return NaN;
  return T.a.y - (T.n.x * (x - T.a.x) + T.n.z * (z - T.a.z)) / T.n.y;
}
// gap to the top face under the point, and how far it is inside (the first face above it faces up: we are under a top, in a solid)
function probe(tris, v) {
  let below = -Infinity, above = Infinity, aboveUp = false, what = '';
  for (const T of tris) {
    const y = yAt(T, v.x, v.z); if (Number.isNaN(y)) continue;
    if (y <= v.y) { if (T.up && y > below) below = y; }
    else if (y < above) { above = y; aboveUp = T.up; what = T.name; }
  }
  return { gap: v.y - below, inside: aboveUp && above - v.y < 0.4 ? above - v.y : 0, what };
}

// the measured vertices of a rig: { hips: [i], footL: [i], footR: [i] } by each vertex's strongest bone
function regions(rig) {
  const g = rig.mesh.geometry, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, R = { hips: [], footL: [], footR: [] };
  for (let i = 0; i < si.count; i++) {
    let bi = 0, bw = -1; for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k); if (w > bw) { bw = w; bi = si.getComponent(i, k); } }
    const bone = rig.bones[bi];
    if (bone === rig.pelvis || bone === rig.LL.hip || bone === rig.RL.hip) R.hips.push(i);
    else if (bone === rig.LL.foot) R.footL.push(i); else if (bone === rig.RL.foot) R.footR.push(i);
  }
  return R;
}
const toBoat = new THREE.Matrix4(), v = new THREE.Vector3();
function measure(rig, R, tris) {
  model.root.updateMatrixWorld(true); rig.root.updateMatrixWorld(true);
  const m = rig.mesh; m.skeleton.update();
  toBoat.copy(model.root.matrixWorld).invert().multiply(m.matrixWorld);
  const out = {};
  for (const key of ['hips', 'footL', 'footR']) {
    let gap = Infinity, clip = 0, at = null;
    for (const i of R[key]) {
      m.getVertexPosition(i, v); v.applyMatrix4(toBoat);
      const p = probe(tris, v);
      if (p.inside > clip) { clip = p.inside; at = [v.x, v.y, v.z].map((q) => +q.toFixed(3)).concat(p.what); }
      if (!p.inside && p.gap < gap) gap = p.gap;
    }
    out[key] = { gap, clip, at };
  }
  return out;
}

const tiers = Y.TIERS.map((T, i) => ({ id: T.id, tier: i })).filter((b) => !want || want.includes(b.id));
const rows = []; let bad = 0;
const runs = [];
if (!want || want.includes('sloop')) runs.push({ id: 'sloop (as built)', tier: 0, built: true });
for (const b of tiers) runs.push(b);
const rL = regions(local), rF = regions(friend);
for (const run of runs) {
  if (!run.built) { refitBoatModel(model, ocean.look, { tier: run.tier, up: {}, look: {} }); Y.applyTune(boat, run.tier, {}); }
  LIFT = run.built ? 0 : RIG[run.tier].lift || 0;
  anim.snap(); friendDrv.release();   // (a new boat: no blend from the last one's pose)
  const plan = Y.createSailPlan(boat, run.tier); if (plan) plan.followReef(0);
  const capY = cap.position.y;
  // a strong breeze (heel), on six headings
  ocean.wind.speed = 9; const wd = ocean.wind.dir ?? 0;
  const worst = { hips: 0, foot: 0, clip: 0, hand: 0, palm: 0, turn: 0, heel: 0, clipAt: null, who: '' };
  const fails = [];
  const headings = [0.8, -0.8, 1.6, -1.6, 2.4, -2.4];   // true wind angle, both tacks
  boat.position.set(0, 0, 0); boat.speed = 3; st.capX = 0;
  for (const twa of headings) {
    boat.heading = wd + Math.PI + twa;
    for (let k = 0; k < 9 * 30; k++) {
      step(0);
      if (k % 15) continue;
      boat.position.set(0, boat.position.y, 0);   // keep her in open water
      poseLocal(0.5);
      cap.add(friend.root); local.root.visible = true;
      const tris = boatTris();
      const surfaceSet = [['local', local, rL], ['friend', friend, rF]];
      // an open boat's helmsman crosses over the tiller when he changes sides after a tack: only measured once he is across
      const wheel = atWheel(), small = !!RIG[run.tier].small, across = Math.abs(cap.position.x) > 0.8 * (model.capMin ?? 0.25) * (model.capMax ?? 0.38);
      if (small && !across) { cap.remove(friend.root); continue; }
      for (const [who, rig, R] of surfaceSet) {
        if (who === 'friend' && wheel) { friend.root.position.set(0, WHEEL_ROOT_Y, 0); wheelGrips(model, FO.wheelL, FO.wheelR, FO.wheelDL, FO.wheelDR); FO.seatHeel = helmLean(boat); friendDrv.update(0.5, t, FO); friendStood = true; }
        else if (who === 'friend') { if (friendStood) { poseSeated(friend); friendStood = false; } friend.root.position.set(model.helmAt || 0, -0.42, 0); poseRemoteHelm(friend, boat); }
        const M = measure(rig, R, tris), heel = Math.abs(st.roll) * 57.3;
        worst.heel = Math.max(worst.heel, heel);
        const f = Math.max(M.footL.gap, M.footR.gap), c = Math.max(M.hips.clip, M.footL.clip, M.footR.clip);
        if (wheel) M.hips.gap = 0;   // (standing: the hips are over nothing; they are measured for clip)
        if (M.hips.gap > worst.hips) worst.hips = M.hips.gap;
        if (f > worst.foot) worst.foot = f;
        if (c > worst.clip) { worst.clip = c; worst.clipAt = M.hips.clip >= c ? ['hips', M.hips.at] : M.footL.clip >= c ? ['footL', M.footL.at] : ['footR', M.footR.at]; worst.who = who; }
        if (M.hips.gap > LIM.gap || f > LIM.gap || c > LIM.clip) fails.push(`${who} twa ${twa} heel ${heel.toFixed(1)} capX ${cap.position.x.toFixed(2)}: hips ${(M.hips.gap * 100).toFixed(1)} cm, feet ${(M.footL.gap * 100).toFixed(1)}/${(M.footR.gap * 100).toFixed(1)} cm, clip ${(c * 100).toFixed(1)} cm`);
      }
      cap.remove(friend.root);
      // the steering hand (at a wheel: both hands, the local helmsman's and the friend's)
      local.root.updateMatrixWorld(true);
      if (wheel) {
        const D = local.dims;
        for (const [who, rig, GL, GR] of [['local', local, HS.wheelL, HS.wheelR], ['friend', friend, FO.wheelL, FO.wheelR]]) {
          if (who === 'friend') { cap.add(friend.root); friendDrv.update(0.5, t, FO); }
          rig.root.updateMatrixWorld(true);
          for (const [ar, g] of [[rig.L, GL], [rig.R, GR]]) {
            const el = ar.el.getWorldPosition(new THREE.Vector3()), wr = ar.hand.getWorldPosition(new THREE.Vector3());
            const d = el.lerp(wr, (D.fore + 0.07) / D.fore).distanceTo(g);
            const W = who === 'local' ? HS : FO, lf = ar === rig.L, [pm, tn] = holdOf(rig, lf, g, lf ? W.wheelDL : W.wheelDR, 0);
            if (pm > worst.palm) worst.palm = pm; if (tn > worst.turn) worst.turn = tn;
            if (pm > LIM.palm || tn > LIM.turn) fails.push(`${who} ${lf ? 'left' : 'right'} palm ${(pm * 100).toFixed(1)} cm off the rim, turned ${tn.toFixed(0)} deg from it at twa ${twa}`);
            if (d > worst.hand) worst.hand = d;
            if (d > LIM.hand) fails.push(`${who} hand ${(d * 100).toFixed(1)} cm off the wheel at twa ${twa}`);
          }
          if (who === 'friend') cap.remove(friend.root);
        }
        continue;
      }
      const ar = HS.tillerSide > 0 ? local.L : local.R, D = local.dims;   // the grip in the palm, as character.js reach() aims it
      const d = ar.hand.localToWorld(new THREE.Vector3(0, -0.07, 0)).distanceTo(HS.tiller);   // (the middle of the hand 7 cm past the wrist, as before, but along the hand itself: the wrist bends now)
      const settled = Math.abs(cap.position.x) > 0.8 * (model.capMin ?? 0.25) * (model.capMax ?? 0.38);   // (not while he slides across after a tack: the hands change over then)
      if (settled) { const [pm, tn] = holdOf(local, HS.tillerSide > 0, HS.tiller, HS.tillerDir, 0.0225); if (pm > worst.palm) worst.palm = pm; if (tn > worst.turn) worst.turn = tn;
        if (pm > LIM.palm || tn > LIM.turn) fails.push(`palm ${(pm * 100).toFixed(1)} cm off the tiller, turned ${tn.toFixed(0)} deg from it at twa ${twa}`); }
      if (settled && d > worst.hand) worst.hand = d;
      if (settled && d > LIM.hand) fails.push(`hand ${(d * 100).toFixed(1)} cm off the tiller at twa ${twa}`);
    }
  }
  // the tiller hard over both ways stays under the seat
  let tillerHit = 0;
  if (atWheel()) {   // the wheel turns with the rudder (ship.js shapeExtraRig), the hands go round with it
    for (const r of [-0.45, 0.45]) { model.tiller.rotation.y = r;
      drawExtraRig(model, st, null, null, 0, t);   // (as shipyard.js does every frame after the boat's own update)
      model.root.updateMatrixWorld(true);   // the wheel's bone, in the boat's frame: turned about z only, by the ratio times the rudder
      const bq = model.helmWheel.bone.getWorldQuaternion(new THREE.Quaternion()).premultiply(model.root.getWorldQuaternion(new THREE.Quaternion()).invert());
      const ax = new THREE.Vector3(0, 0, 1).applyQuaternion(bq), wz = 2 * Math.atan2(bq.z, bq.w), want2 = model.tiller.rotation.y * WHEEL.ratio;
      if (ax.z < 0.9999) fails.push(`the wheel's axle leans off fore and aft (${ax.toArray().map((q) => q.toFixed(3))})`);
      if (Math.abs(wz - want2) > 1e-6) fails.push(`the wheel stands at ${wz.toFixed(3)} rad with the tiller at ${model.tiller.rotation.y.toFixed(3)} (want ${want2.toFixed(3)})`);
      if (Math.abs(wz) < 0.3) fails.push(`the wheel hardly turns (${wz.toFixed(3)} rad) with the rudder hard over`); }
    model.tiller.rotation.y = 0;
  } else if (!RIG[run.tier].small) {
    const sb = seatBox(capY), P = new THREE.Vector3();
    for (const r of [-0.45, 0, 0.45]) {
      model.tiller.rotation.y = r; model.root.updateMatrixWorld(true);
      const inv = new THREE.Matrix4().copy(model.root.matrixWorld).invert();
      model.tiller.traverse((o) => { if (!o.isMesh) return; const pa = o.geometry.attributes.position; const m = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
        for (let i = 0; i < pa.count; i++) { P.fromBufferAttribute(pa, i).applyMatrix4(m); if (P.x > sb.x0 && P.x < sb.x1 && P.z > sb.z0 && P.z < sb.z1 && P.y > sb.under - CLEAR) tillerHit = Math.max(tillerHit, P.y - (sb.under - CLEAR)); } });
    }
    model.tiller.rotation.y = 0;
    if (tillerHit > 0.002) fails.push(`the tiller comes ${(tillerHit * 100).toFixed(1)} cm too close under the seat`);
  }
  if (fails.length) bad++;
  const r = (x) => +(x * 100).toFixed(1);
  console.log(`${fails.length ? 'FAIL' : 'ok  '} ${run.id.padEnd(17)} heel to ${worst.heel.toFixed(1)} deg: hips ${r(worst.hips)} cm, feet ${r(worst.foot)} cm, palm ${r(worst.palm)} cm and ${worst.turn.toFixed(0)} deg off the bar, clip ${r(worst.clip)} cm${worst.clipAt ? ` (${worst.who} ${worst.clipAt[0]} at ${worst.clipAt[1]})` : ''}, hand ${r(worst.hand)} cm, tiller too close under the seat ${r(tillerHit)} cm`);
  for (const f of fails.slice(0, 4)) console.log('       ' + f);
  if (fails.length > 4) console.log(`       ... ${fails.length - 4} more`);
  rows.push({ id: run.id, fails: fails.length });
}
console.log(bad ? `${bad} boats fail` : `all ${rows.length} boats: the helmsman sits on his seat with his feet down (limits: ${LIM.gap * 100} cm gap, ${LIM.clip * 100} cm clip, ${LIM.hand * 100} cm hand)`);
process.exit(bad ? 1 : 0);
void HELM;
