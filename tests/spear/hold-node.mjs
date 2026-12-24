// How the spears and the guns are carried (spearhold.js): node only, the real player.js on the game's own ground and sea.
//   node --import ./tests/zone/on-index.mjs tests/spear/hold-node.mjs            (LOG=1: every state's numbers; SHOTS=1: print the shots)
// Every gear goes through every state with real keys. A few times a second what is drawn (barrel and shaft) is measured against
// the skinned body: the head with its hair, hat and snorkel, the trunk, and the legs; and against the ground.
// Then the shots: where each leaves from, along what and how far, against the numbers the game had before the hold was redrawn.
import { register } from 'node:module';
try { register('../ship/hooks.mjs', import.meta.url); } catch (e) { /* the loader has it */ }
{ let n = 20261223; Math.random = () => { n = (Math.imul(n, 1664525) + 1013904223) >>> 0; return n / 4294967296; }; }   // the same run every time
const { playerRig } = await import('../move/node-rig.mjs');
const { GEAR, GUN_GEO } = await import('../../spear.js'); const { SEA } = await import('../../sealevel.js');
const R = await playerRig(), P = R.player, { THREE } = R, W = R.world, kit = P.spearKit, rig = P.debug.anim.rig, V = (x, y, z) => new THREE.Vector3(x, y, z);
rig.autoLOD = false; let bad = 0; const ok = (m, c, i = '') => { console.log((c ? 'PASS  ' : 'FAIL  ') + m + (i !== '' ? '  ' + i : '')); if (!c) bad++; };
{ const st = P.debug.anim.st; st.seed = 1; st.fidNext = 8; st.actOff = 0; st.sitSlump = 0.5; }   // (his idle moves come from the order things were built in, which is not the same every run)
const DT = 1 / 60, f1 = (v) => (v * 100).toFixed(1);
let spear = null; R.scene.traverse((o) => { if (o.name === 'spear') spear = o; });

// the body's vertices by part, once: a few hundred of each
const part = (() => {
  const g = rig.mesh.geometry, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, sets = { head: new Set(), trunk: new Set(), legs: new Set() }, skip = new Set();
  const add = (o, s) => o.traverse((b) => { if (b.isBone) s.add(rig.bones.indexOf(b)); });
  for (const l of [rig.LL, rig.RL]) add(l.hip, sets.legs); for (const a of [rig.L, rig.R]) add(a.sh, skip); add(rig.neck, sets.head);
  add(rig.pelvis, sets.trunk); for (const s of [sets.head, sets.legs, skip]) for (const i of s) sets.trunk.delete(i);
  const out = { head: [], trunk: [], legs: [] };
  for (let i = 0; i < g.attributes.position.count; i += 2) { let bi = 0, bw = -1; for (let k = 0; k < 4; k++) if (sw.getComponent(i, k) > bw) { bw = sw.getComponent(i, k); bi = si.getComponent(i, k); } for (const k in out) if (sets[k].has(bi)) out[k].push(i); }
  for (const k in out) { const n = Math.ceil(out[k].length / 700); out[k] = out[k].filter((_, i) => i % n === 0); }
  return out;
})();
const v = V(), ab = V(), seg = (p, a, b) => { ab.copy(b).sub(a); const t = Math.min(1, Math.max(0, v.copy(p).sub(a).dot(ab) / ab.lengthSq())); return Math.hypot(p.x - a.x - ab.x * t, p.y - a.y - ab.y * t, p.z - a.z - ab.z * t); };
// what is drawn in the hand: [from, to, radius] in the world
function drawn() {
  const g = kit.debug.gun, gun = kit.gear.mode === 'gun', L = [];
  if (gun) { const G = kit.gear.id === 'pneu' ? GUN_GEO.pneu : GUN_GEO.gun, y = kit.gear.id === 'pneu' ? G.track : 0.076; const at = (z) => V(0, y, z).applyQuaternion(g.quaternion).add(g.position); L.push([at(-0.24), at(G.muzzle), 0.034]); if (P.debug.spear.state === 'hand') { const s = (z) => V(0, 0, z).applyQuaternion(spear.quaternion).add(spear.position); L.push([s(0.9), s(1.4), 0.012]); } }
  else if (P.debug.spear.state === 'hand') { const s = (z) => V(0, 0, z).applyQuaternion(spear.quaternion).add(spear.position); L.push([s(-0.75), s(1.4), 0.022]); }
  return L;
}
const seen = () => (kit.gear.mode === 'gun' ? kit.debug.gun.visible : spear.visible);
function measure() {
  rig.root.updateMatrixWorld(true); rig.mesh.skeleton.update(); const L = drawn(), out = {}, p = V();
  for (const k in part) { let m = 9; for (const i of part[k]) { rig.mesh.getVertexPosition(i, p); p.applyMatrix4(rig.mesh.matrixWorld); for (const [a, b, r] of L) { const d = seg(p, a, b) - r; if (d < m) m = d; } } out[k] = m; }
  let gnd = 9; for (const [a, b, r] of L) for (const q of [a, b]) gnd = Math.min(gnd, q.y - r - W.groundAt(q.x, q.z)); out.ground = gnd;
  const h = V(); rig.hand.getWorldPosition(h); out.fist = kit.gear.mode === 'gun' ? h.distanceTo(kit.debug.gun.position) : L.length ? seg(h, L[0][0], L[0][1]) : 0;
  return out;
}
const TAB = {}; let gear = 0, prev = null, runs = 0;
const chestOf = (p, d) => { const q = V().copy(p ?? d); if (p) rig.chest.worldToLocal(q); else q.transformDirection(rig.chest.matrixWorld.clone().invert()); return q.toArray().map((n) => n.toFixed(2)).join(','); };
const dirOf = () => V(0, 0, 1).applyQuaternion(kit.gear.mode === 'gun' ? kit.debug.gun.quaternion : spear.quaternion);
/** run s seconds, measuring n times a second under the state's name (from: seconds in, when the state is settled); every frame checks the turn from one to the next */
function run(name, s, { from = 0.4, every = 6, ids = null } = {}) {
  const T = TAB[GEAR[gear].id] ??= {}, o = T[name] ??= { head: 9, trunk: 9, legs: 9, ground: 9, fist: 0, turn: 0 }; runs++;
  for (let i = 0; i < s / DT; i++) { P.breath = 1; R.step(DT); if (!seen()) { prev = null; continue; }
    const d = dirOf(); if (prev) o.turn = Math.max(o.turn, Math.acos(Math.min(1, d.dot(prev)))); prev = P.debug.spear.state === 'hand' || gear >= 2 ? d : null;
    if (i * DT >= from && i % every === 0) { const m = measure(); for (const k of ['head', 'trunk', 'legs', 'ground']) if (m[k] < o[k]) { o[k] = m[k]; if (process.env.LOG && m[k] < 0.015) (o.at ??= {})[k] = `${k} @${(i * DT).toFixed(2)} run ${runs} h ${chestOf(kit.gear.mode === 'gun' ? kit.debug.gun.position : spear.position)} d ${chestOf(null, d)}`; } if (kit.loadPhase < 0 && !((P.debug.anim.hold?.work ?? 0) > 0.03)) o.fist = Math.max(o.fist, m.fist); o.d = d; o.hand = kit.gear.mode === 'gun' ? kit.debug.gun.position.clone() : spear.position.clone(); o.yaw = P.facing; o.py = P.position.y; } }
  return o;
}
// places: flat sand, a wade, deep water
const spots = (() => { let land, wade, deep; for (let r = 5; r < 900 && !(land && wade && deep); r += 6) for (let a = 0; a < 6.28; a += 0.25) { const x = Math.cos(a) * r, z = Math.sin(a) * r, g = W.groundAt(x, z), fl = Math.max(...[0, 1, 2, 3].map((i) => Math.abs(W.groundAt(x + Math.cos(i * 1.57) * 4, z + Math.sin(i * 1.57) * 4) - g)));
  if (!land && g > 1 && g < 4 && fl < 0.6) land = [x, z]; if (!wade && g < -0.75 && g > -0.95 && fl < 0.45) wade = [x, z]; if (!deep && g < -7 && g > -14 && fl < 2.5) deep = [x, z]; } return { land, wade, deep }; })();
Math.random = () => 0.37;   // (what the look draws must not change the idle moves the land shots start from)
const SHOTS = {}, r4 = (q) => q.toArray().map((n) => +n.toFixed(4));
/** the shot as it leaves: from where (against the diver, his way round), along what, how far and how fast */
function shoot(name, raise) {
  const gun = gear >= 2, S = P.debug.spear; let n = 0; if (gun && raise) { R.mouse('down', 2); run(name + ' aim', 0.7, { from: 0.35 }); R.mouse('down', 0); } else { R.mouse('down', 0); if (!gun) { run(name + ' aim', 1.0, { from: 0.35 }); R.mouse('up', 0); } }
  const c0 = kit.counts.throws; do { R.step(DT); n++; } while (kit.counts.throws === c0 && n < 20);
  const a = P.facing, o = V().copy(S.start).sub(P.position).applyAxisAngle(V(0, 1, 0), -a);
  SHOTS[GEAR[gear].id + ' ' + name + (raise ? ' raised' : '')] = [...r4(o), ...r4(V().copy(S.dir).applyAxisAngle(V(0, 1, 0), -a)), +S.range.toFixed(3), +S.v0.toFixed(3)];
  R.mouse('up', 0); if (raise) R.mouse('up', 2);
  prev = null; let k = 0; while (S.state !== 'hand' && k++ < 300) run(name + ' hauling', DT * 2, { from: 0, every: 1 }); SHOTS[GEAR[gear].id + ' ' + name + (raise ? ' raised' : '')].push(k);
}
for (let i = 0; i < (+process.env.WAIT || 0); i++) R.step(DT);   // (WAIT=n: the same run at another moment of the sea and the stroke)
for (gear = 0; gear < 4; gear++) {
  const K = kit.K; K.gear = GEAR[gear]; K.bands = GEAR[gear].bands ?? 1; K.loading = false; const gun = gear >= 2; P.tool = 'spear'; kit.craft = false; const keys = (...k) => R.keysTo(k);
  prev = null; R.place('walk', ...spots.land, 0.7); run('standing', 2, { from: 0.8 }); keys('KeyW'); run('walking', 1.2); keys('KeyW', 'ShiftLeft'); run('running', 1.2); keys(); run('stopping', 0.8, { from: 0 });
  if (gun) shoot('land', true); else shoot('land'); run('land reload', 2.4, { from: 0.3 });
  prev = null; R.place('walk', ...spots.wade, 0.7); run('wading', 1.6, { from: 0.8 });
  prev = null; R.place('swim', ...spots.deep, 0.7); run('treading', 2.6, { from: 0.8 }); keys('KeyW'); run('swimming', 2.2); keys('KeyW', 'ShiftLeft'); run('swimming fast', 2); keys(); run('gliding', 0.9, { from: 0 }); run('treading', 1.5, { from: 0.6 });
  keys('KeyD'); run('turning', 0.8, { from: 0 }); keys(); run('treading', 1.2, { from: 0.6 });
  shoot('surface'); run('surface reload', 2.6, { from: 0.35 }); if (gun) { shoot('surface', true); run('surface reload', 2.6, { from: 0.35 }); }
  keys('KeyC'); run('going down', 1.5, { from: 0 }); keys('KeyW'); run('under water', 2); keys('KeyW', 'KeyD'); run('turning under water', 0.9, { from: 0 }); keys(); run('hovering', 2, { from: 0 });
  shoot('dive'); run('dive reload', 2.6, { from: 0.35 }); if (gun) { shoot('dive', true); run('dive reload', 2.6, { from: 0.35 }); }
  keys('Space'); run('going up', 0.8, { from: 0.25 }); keys();
  // slung on the back, up a ladder
  R.setTier('sloop'); R.moor(200, -300, 0.7); const Pt = R.boat.boarding.points[0]; const q = V(Pt.approach[0] + Pt.out[0] * 2, 0, Pt.approach[2] + Pt.out[1] * 2).applyQuaternion(R.boat.group.quaternion).add(R.boat.group.position);
  prev = null; R.place('swim', q.x, q.z, Math.atan2(R.boat.position.x - q.x, R.boat.position.z - q.z)); run('treading', 0.5); R.press('KeyE'); R.step(DT); prev = null; let n = 0; while (P.debug.st.transit && n++ < 900) { const o = P.back.w >= 1; run(o ? 'slung' : 'slinging', DT * 6, { from: 0 }); if (P.mode === 'helm') break; }
  { prev = null; P.setMode('crew'); run('on deck', 1.5, { from: 0.7 }); keys('KeyW'); run('on deck walking', 0.6, { from: 0.2 }); keys(); } R.hold = null;
}
// ---- close quarters: under a roof, and up to a wall
const { HOLD, REACH } = await import('../../spearhold.js');
for (gear = 0; gear < 4; gear++) {
  const K = kit.K; K.gear = GEAR[gear]; K.bands = GEAR[gear].bands ?? 1; K.loading = false; P.tool = 'spear'; const keys = (...k) => R.keysTo(k), H = P.debug.anim.hold, rc = gear >= 2 ? REACH.gun : REACH.pole, ahead = () => Math.hypot(H.dir.x, H.dir.z) * rc.tip;
  prev = null; P.solidAt = null; R.place('walk', ...spots.land, 0.7); run('standing', 1.2, { from: 0.8 }); keys('KeyW'); run('walking', 0.8); P.solidAt = (x, y) => y > P.position.y + 2.4; run('going in', 0.5, { from: 0 }); run('indoors walking', 0.8); const a1 = ahead(); keys(); run('indoors standing', 0.8); const a2 = ahead(); P.solidAt = null; run('coming out', 0.8, { from: 0 });
  ok(GEAR[gear].id + ' indoors: upright and out of the way', a1 < 0.35 && a2 < 0.35, `${a1.toFixed(2)} ${a2.toFixed(2)} m ahead`);
  // a wall 1 m high enough, across his way: walked up to, the point is never in it
  const was = W.boxesNear, s = Math.sin(0.7), c = Math.cos(0.7); R.place('walk', ...spots.land, 0.7); for (let i = 0; i < 40; i++) R.step(DT); const wx = P.position.x + s * 3.2, wz = P.position.z + c * 3.2; W.boxesNear = () => [{ x: wx, z: wz, hw: 3, hd: 0.1, rot: 0.7, top: 99 }];
  prev = null; keys('KeyW'); let in_ = 0; for (let i = 0; i < 150; i++) { R.step(DT); if (process.env.WL && i % 6 === 0) console.log(i, (P.debug.st.close||0).toFixed(2), H.dir.y.toFixed(2), (((P.position.x - wx) * s + (P.position.z - wz) * c)).toFixed(2)); const g = H.grip, p = V().copy(g).addScaledVector(H.dir, rc.tip), f = (p.x - wx) * s + (p.z - wz) * c; in_ = Math.max(in_, f + 0.1); } keys(); run('at a wall', 0.6); W.boxesNear = was;
  ok(GEAR[gear].id + ' at a wall: the point never goes into it', in_ < 0.02, `${in_.toFixed(2)} m`);
}
// (hauling on land: the shaft comes out of the sand it was shot into)
// (reloading: the butt rests on the hip, so it may touch)
const LIM = { head: 0.01, trunk: 0.008, legs: 0.008 };
for (const id in TAB) for (const s in TAB[id]) { const o = TAB[id][s]; if (o.head === 9) continue; if (process.env.LOG) console.log(`      ${id.padEnd(6)}${s.padEnd(22)}head ${f1(o.head)}  trunk ${f1(o.trunk)}  legs ${f1(o.legs)}  ground ${f1(o.ground)}  fist ${f1(o.fist)}  turn ${(o.turn * 57.3).toFixed(1)}${o.at ? '   ' + Object.values(o.at).join('; ') : ''}`);
  const w = []; for (const k in LIM) if (o[k] < (k === 'legs' && /reload/.test(s) ? -0.004 : LIM[k])) w.push(`${k} ${f1(o[k])}`); if (!/deck|sl[iu]ng|land hauling/.test(s) && o.ground < (/going down|under water/.test(s) ? -0.05 : 0)) w.push(`ground ${f1(o.ground)}`); if (o.fist > 0.03 && !/slinging|slung|hauling|reload/.test(s)) w.push(`fist ${f1(o.fist)}`); if (o.turn > 0.42 && !/aim/.test(s)) w.push(`turns ${(o.turn * 57.3).toFixed(0)} degrees in a frame`);
  ok(`${id} ${s}: clear of head, trunk, legs and ground, in the fist, no jump`, !w.length, w.join(', ')); }
// the shots of the game before (0e9b18a): start, direction, range, speed, frames until the spear is back in the hand. The look must not move them.
const WAS = {"pole land":[-0.1554,1.421,-0.4042,0.0179,-0.675,0.7376,6,17,14],"pole surface":[-0.2038,0.1673,0.2685,0.0347,-0.2177,0.9754,5.6,17,37],"pole dive":[-0.1998,-0.1725,0.6041,0.037,0.0316,0.9988,6.8,17,42],"sling land":[-0.1529,1.4156,-0.4101,0.0176,-0.6743,0.7382,6,17,14],"sling surface":[-0.2071,0.163,0.2692,0.0351,-0.1944,0.9803,5.6,17,37],"sling dive":[-0.2045,-0.198,0.5995,0.0376,0.0365,0.9986,6.8,17,42],"gun land raised":[-0.0849,1.1145,0.3319,0.0081,-0.6999,0.7142,6,17,14],"gun surface":[-0.1596,0.0762,0.9047,0.0222,-0.1637,0.9863,5.6,17,41],"gun surface raised":[-0.0636,0.0767,0.5729,0.0081,-0.1493,0.9888,5.6,17,41],"gun dive":[-0.1636,0.2957,0.8486,0.0229,-0.0586,0.998,6.8,17,44],"gun dive raised":[-0.0685,0.0802,0.5672,0.0087,-0.1588,0.9873,5.6,17,41],"pneu land raised":[-0.0895,1.1007,0.3502,0.0085,-0.7001,0.714,6,17,14],"pneu surface":[-0.1602,0.0854,0.9023,0.0221,-0.2018,0.9792,5.6,17,39],"pneu surface raised":[-0.0621,0.0671,0.5759,0.0078,-0.1775,0.9841,5.6,17,39],"pneu dive":[-0.1649,0.3009,0.8454,0.0231,-0.0596,0.998,6.8,17,42],"pneu dive raised":[-0.0676,0.0878,0.5663,0.0086,-0.1602,0.987,5.6,17,39]};
if (!process.env.WAIT) for (const k in WAS) { const d = Math.max(...WAS[k].map((x, i) => Math.abs(x - SHOTS[k][i]))); ok(k + ': the shot leaves as it always did', d < 1e-3, 'off by ' + d.toFixed(4)); }
if (process.env.SHOTS) console.log('const WAS = ' + JSON.stringify(SHOTS));
if (process.env.OUT) (await import('node:fs')).writeFileSync(process.env.OUT, JSON.stringify(SHOTS));
console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0);
