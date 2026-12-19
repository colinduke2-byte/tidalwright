// People aboard run the animator at their station (Phase 9, charcrew, A3): the station driver of crew-stations.js on a real rig,
// under a heeled boat group. No browser.
//   node --import ./tests/zone/on-index.mjs tests/crew/pose-node.mjs
// Prints PASS / FAIL rows; exits 1 on any FAIL.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const THREE = await import('three');
const { buildCharacter, createAnimator } = await import('../../character.js');
const { createStationDriver, driveCrewman, railPoint } = await import('../../crew-stations.js');

let fail = 0;
const ok = (name, cond, info = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond || !info ? '' : '  ' + (typeof info === 'string' ? info : JSON.stringify(info))}`); if (!cond) fail++; };
const f = (v, d = 3) => +v.toFixed(d);

// a boat group heeled by `heel` about its own z axis (port down is positive), a deck group in it, a person on the deck
function scene(heel) {
  const boat = new THREE.Group(); boat.rotation.z = heel; boat.position.set(0, 0.3, 0);
  const deck = new THREE.Group(); boat.add(deck);
  const rig = buildCharacter({ palette: 'islander' }); rig.autoLOD = false;
  const drv = createStationDriver(rig);
  deck.add(rig.root);
  return { boat, deck, rig, drv };
}
const place = (s, x, z, f2) => { s.rig.root.position.set(x, 0.65, z); s.rig.root.rotation.set(0, f2, 0); };
const run = (s, secs, o, f2 = null) => {
  for (let i = 0; i < secs * 30; i++) {
    if (f2) place(s, f2.x, f2.z, f2.f);
    s.boat.updateMatrixWorld(true); s.drv.update(1 / 30, i / 30, o);
  }
  s.boat.updateMatrixWorld(true);
};
const handWorld = (rig, side) => { rig.root.updateWorldMatrix(true, true); const o = side === 'L' ? rig.handL : rig.hand; return o.getWorldPosition(new THREE.Vector3()); };
const palm = (rig, side) => { rig.root.updateWorldMatrix(true, true); return (side === 'L' ? rig.L : rig.R).hand.getWorldPosition(new THREE.Vector3()); };
const toWorld = (s, p) => s.deck.localToWorld(p.clone());
const upOf = (s) => { s.rig.root.updateWorldMatrix(true, false); return new THREE.Vector3(0, 1, 0).applyQuaternion(s.rig.root.getWorldQuaternion(new THREE.Quaternion())); };

// ---- 1. standing on a heeled deck: the body stands against the heel, and takes the rail when it stands still ----
{
  const s0 = scene(0), s1 = scene(0.3);
  place(s0, 0.95, 0.5, 0); place(s1, 0.95, 0.5, 0);
  const rows = [[-2, 1.1, 1.1], [0, 1.1, 1.15], [2, 1.1, 1.2]];
  const rail = railPoint(rows, 0.5, 1, { x: 0, y: 0, z: 0 });
  ok('railPoint reads the table', rail && Math.abs(rail.x - 1.1) < 1e-9 && rail.z === 0.5, rail);
  run(s0, 2, { kind: 'stand', rail }, { x: 0.95, z: 0.5, f: 0 });
  run(s1, 2, { kind: 'stand', rail }, { x: 0.95, z: 0.5, f: 0 });
  const tilt0 = Math.acos(Math.min(1, upOf(s0).y)), tilt1 = Math.acos(Math.min(1, upOf(s1).y));
  ok('level deck: the person stands straight', tilt0 < 0.02, f(tilt0));
  ok('heeled 0.3: the body is about half as tilted as the deck', tilt1 > 0.1 && tilt1 < 0.22, f(tilt1));
  const dl = handWorld(s1.rig, 'L').distanceTo(toWorld(s1, new THREE.Vector3(rail.x, rail.y, rail.z)));
  ok('heeled and still: the left hand is on the rail', dl < 0.12, f(dl));
  const dl0 = handWorld(s0.rig, 'L').distanceTo(toWorld(s0, new THREE.Vector3(rail.x, rail.y, rail.z)));
  ok('level deck: no hand on the rail', dl0 > 0.15, f(dl0));
  // walking: the hand lets go
  run(s1, 1.5, { kind: 'stand', rail, speed: 1.5 }, { x: 0.95, z: 0.5, f: 0 });
  const dw = handWorld(s1.rig, 'L').distanceTo(toWorld(s1, new THREE.Vector3(rail.x, rail.y, rail.z)));
  ok('walking: the hand lets go of the rail', dw > 0.2, f(dw));
}

// ---- 2. the sheet: both hands on the rope, hauling hand over hand ----
{
  const s = scene(0.2); place(s, 0.75, -0.6, Math.PI);
  const pos = { x: 0.75, z: -0.6, f: Math.PI };
  run(s, 1.5, { kind: 'haul', pull: 0 }, pos);
  const r0 = s.rig.root;
  const want = (a) => toWorld(s, r0.localToWorld(new THREE.Vector3(...a)).clone().applyMatrix4(new THREE.Matrix4().copy(s.deck.matrixWorld).invert()));
  void want;
  const hl0 = palm(s.rig, 'L').clone(), hr0 = palm(s.rig, 'R').clone();
  // both hands forward of the chest and below the shoulders
  const ch = s.rig.chest.getWorldPosition(new THREE.Vector3());
  const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(r0.getWorldQuaternion(new THREE.Quaternion()));
  ok('hauling: both hands are ahead of the chest', hl0.clone().sub(ch).dot(fwd) > 0.3 && hr0.clone().sub(ch).dot(fwd) > 0.3, [f(hl0.clone().sub(ch).dot(fwd)), f(hr0.clone().sub(ch).dot(fwd))]);
  // hauling moves the hands (hand over hand) and leans the body back
  const zs = [];
  for (let i = 0; i < 40; i++) { s.boat.updateMatrixWorld(true); s.drv.update(1 / 30, 2 + i / 30, { kind: 'haul', pull: 1 }); zs.push(palm(s.rig, 'L').clone().sub(ch).dot(fwd)); }
  ok('hauling: the hands work back and forth', Math.max(...zs) - Math.min(...zs) > 0.05, f(Math.max(...zs) - Math.min(...zs)));
  const pitch1 = s.rig.pelvis.rotation.x;
  run(s, 1, { kind: 'haul', pull: 0 }, pos);
  ok('hauling: she leans back on the sheet', pitch1 < s.rig.pelvis.rotation.x - 0.1, [f(pitch1), f(s.rig.pelvis.rotation.x)]);
  // a headsail's sheet is taken lower, at the hip
  const sh = scene(0); place(sh, 0.4, 3, 0); run(sh, 1.5, { kind: 'head', pull: 0 }, { x: 0.4, z: 3, f: 0 });
  const hh = palm(sh.rig, 'L').y, sh0 = scene(0); place(sh0, 0.4, 3, 0); run(sh0, 1.5, { kind: 'haul', pull: 0 }, { x: 0.4, z: 3, f: 0 });
  ok('a headsail sheet is taken lower than a mast sheet', hh < palm(sh0.rig, 'L').y - 0.02, [f(hh), f(palm(sh0.rig, 'L').y)]);
}

// ---- 3. the lookout: a hand over the eyes, the other on the stay, the head sweeping ----
{
  const s = scene(0.1); place(s, 0, 3, 0);
  const pos = { x: 0, z: 3, f: 0 };
  const ys = [];
  for (let i = 0; i < 400; i++) { place(s, pos.x, pos.z, pos.f); s.boat.updateMatrixWorld(true); s.drv.update(1 / 30, i / 30, { kind: "look" }); ys.push(s.rig.head.rotation.y); }
  const hand = palm(s.rig, 'R'), head = s.rig.head.getWorldPosition(new THREE.Vector3());
  ok('lookout: the right hand is up at the brow', hand.y > head.y - 0.12 && hand.distanceTo(head) < 0.35, [f(hand.y - head.y), f(hand.distanceTo(head))]);
  ok('lookout: the head sweeps the horizon', Math.max(...ys) - Math.min(...ys) > 0.5, f(Math.max(...ys) - Math.min(...ys)));
}

// ---- 4. the rod: the animator holds it (cast, wait, fight, landed) ----
{
  const s = scene(0); place(s, -0.65, -2.35, Math.PI);
  const pos = { x: -0.65, z: -2.35, f: Math.PI };
  const stateOf = (o) => { run(s, 1.2, { kind: 'rod', ...o }, pos); return s.drv.anim.state; };
  ok('rod at rest', /^idle\+?/.test(stateOf({ rs: 0 })), s.drv.anim.state);
  ok('rod in the fight: the animator reels', /reel/.test(stateOf({ rs: 6, rodT: 0.8, rodRun: 1 })), s.drv.anim.state);
  const kneeFight = s.rig.LL.knee.rotation.x;
  ok('rod in the fight: knees bend against the pull', kneeFight > 0.3, f(kneeFight));
  ok('rod landed', /landed/.test(stateOf({ rs: 7 })), s.drv.anim.state);
  ok('rod: the right hand is in front of the body', (() => { const h = palm(s.rig, 'R'), c = s.rig.chest.getWorldPosition(new THREE.Vector3()); return h.clone().sub(c).dot(new THREE.Vector3(0, 0, -1)) > 0.1; })());
}

// ---- 5. seated: the animator's seat clips, heel in the back, the hand on the tiller ----
{
  const s = scene(0); s.rig.root.position.set(0, 0.2, 0);
  s.boat.updateMatrixWorld(true);
  for (let i = 0; i < 30; i++) s.drv.update(1 / 30, i / 30, { kind: 'helm' });   // (where the hand rests; the tiller is a little way from it)
  const tw = palm(s.rig, 'R').clone().add(new THREE.Vector3(-0.04, -0.08, 0.1));
  for (let i = 0; i < 60; i++) s.drv.update(1 / 30, i / 30, { kind: 'helm', rudder: 0, seatHeel: 0, tiller: tw, tillerSide: -1, tillerLean: 0.26 });
  ok('helm: the animator is in its helm clip', /^helm/.test(s.drv.anim.state), s.drv.anim.state);
  const dR = handWorld(s.rig, 'R').distanceTo(tw);
  ok('helm: the steering hand reaches the tiller', dR < 0.1, f(dR));
  const c0 = s.rig.chest.rotation.z;
  for (let i = 0; i < 60; i++) s.drv.update(1 / 30, 2 + i / 30, { kind: 'helm', rudder: 0, seatHeel: 0.2, tiller: tw, tillerSide: -1, tillerLean: 0.26 });
  ok('helm: the back leans with the heel', Math.abs(s.rig.chest.rotation.z - c0) > 0.05, [f(c0), f(s.rig.chest.rotation.z)]);
  const s2 = scene(0);
  for (let i = 0; i < 30; i++) s2.drv.update(1 / 30, i / 30, { kind: 'sails', trim: 1 });
  ok('sails: the animator is in its sails clip', /^sails/.test(s2.drv.anim.state), s2.drv.anim.state);
}

// ---- 5b. standing at a ship's wheel (helmseats.js, Phase 14 B2-07): the animator's wheel clip, both hands on the rim ----
{
  const s = scene(0); s.rig.root.position.set(0, 0.2, 0); s.boat.updateMatrixWorld(true);
  const hub = new THREE.Vector3(0, 0.2 + 1.0, 0.4).applyMatrix4(s.deck.matrixWorld), r = 0.55, a = 0.95;
  const wL = hub.clone().add(new THREE.Vector3(r * Math.sin(a), r * Math.cos(a), -0.035)), wR = hub.clone().add(new THREE.Vector3(-r * Math.sin(a), r * Math.cos(a), -0.035));
  for (let i = 0; i < 60; i++) s.drv.update(1 / 30, i / 30, { kind: 'wheel', rudder: 0, seatHeel: 0, wheelL: wL, wheelR: wR });
  ok('wheel: the animator is in its wheel clip', /^wheel/.test(s.drv.anim.state), s.drv.anim.state);
  const dL = handWorld(s.rig, 'L').distanceTo(wL), dR2 = handWorld(s.rig, 'R').distanceTo(wR);
  ok('wheel: both hands reach the rim', dL < 0.1 && dR2 < 0.1, [f(dL), f(dR2)]);
  const pv = s.rig.pelvis.getWorldPosition(new THREE.Vector3());
  ok('wheel: he stands (the hips at standing height over his feet)', pv.y - s.rig.root.getWorldPosition(new THREE.Vector3()).y > 0.75, f(pv.y));
  const c0 = s.rig.chest.rotation.z;
  for (let i = 0; i < 60; i++) s.drv.update(1 / 30, 2 + i / 30, { kind: 'wheel', rudder: 0, seatHeel: 0.2, wheelL: wL, wheelR: wR });
  ok('wheel: he stands against the heel', Math.abs(s.rig.chest.rotation.z - c0) > 0.05, [f(c0), f(s.rig.chest.rotation.z)]);
}

// ---- 6. alive: they breathe, look about and their hat and scarf move ----
{
  const s = scene(0); place(s, 0.3, 0.5, 0);
  const seen = { neck: new Set(), blink: new Set(), chest: new Set() };
  for (let i = 0; i < 30 * 12; i++) {
    place(s, 0.3, 0.5, 0); s.boat.updateMatrixWorld(true); s.drv.update(1 / 30, i / 30, { kind: 'stand' });
    seen.neck.add(Math.round(s.rig.neck.rotation.y * 50)); seen.chest.add(Math.round(s.rig.chest.rotation.x * 500)); seen.blink.add(Math.round(s.rig.face.gazeX * 10));
  }
  ok('standing: the head turns about', seen.neck.size > 3, seen.neck.size);
  ok('standing: the chest breathes', seen.chest.size > 3, seen.chest.size);
  ok('standing: the eyes wander', seen.blink.size > 1, seen.blink.size);
}

// ---- 7. the rescued crew (villagers.js): driveCrewman on a { rig, anim, S } ----
{
  const s = scene(0.2); place(s, 0, 4.2, 0);
  const pr = { rig: s.rig, anim: createAnimator(s.rig), S: {} };
  for (let i = 0; i < 60; i++) { place(s, 0, 4.2, 0); s.boat.updateMatrixWorld(true); driveCrewman(pr, 1 / 30, i / 30, 'look'); }
  const hand = palm(s.rig, 'R'), head = s.rig.head.getWorldPosition(new THREE.Vector3());
  ok('crewman at the lookout: a hand up at the brow', hand.distanceTo(head) < 0.35, f(hand.distanceTo(head)));
  const pr2 = { rig: scene(0).rig, anim: null, S: {} }; pr2.anim = createAnimator(pr2.rig);
  for (let i = 0; i < 30; i++) driveCrewman(pr2, 1 / 30, i / 30, null);
  ok('crewman on deck with no station: standing in the idle', /^idle/.test(pr2.anim.state), pr2.anim.state);
}

// ---- 8. numbers stay finite everywhere ----
{
  const s = scene(0.35); let bad = 0;
  for (const kind of ['stand', 'haul', 'head', 'look', 'rod', 'sails', 'helm', 'helmstand', 'wheel']) {
    place(s, 0.3, 0.5, 1); run(s, 1, { kind, pull: 1, trim: -1, rudder: 1, speed: 1.6, rs: 6, rodT: 1.1, rodRun: 2 }, { x: 0.3, z: 0.5, f: 1 });
    s.rig.root.traverse((o) => { if (o.isBone && !(Number.isFinite(o.position.x + o.quaternion.x + o.quaternion.w))) bad++; });
  }
  ok('no NaN in any bone for any station', bad === 0, bad);
}
function lerp(a, b, t) { return a + (b - a) * t; }
console.log(fail ? `${fail} FAILED` : 'ALL PASS');
process.exit(fail ? 1 : 0);
