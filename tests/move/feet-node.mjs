// The body as it moves, on the real player and ground: the feet stay where they are put, the cold pose, lying down (on the
// catamaran's netting too), an upright spear clear of the hat, hair and ends blown by the wind. No browser.
//   node --import ./tests/zone/on-index.mjs tests/move/feet-node.mjs
import * as THREE from 'three';
const { playerRig } = await import('./node-rig.mjs'), { makeTracker } = await import('./track.mjs'), CH = await import('../../character.js');
let fails = 0; const ok = (m, c, i = '') => { if (!c) fails++; console.log(`${c ? 'ok  ' : 'FAIL'} ${m} ${i}`); };
const R = await playerRig(), K = makeTracker(R), W = R.world, P = R.player, FT = 0.06;
// a straight, clear stretch of the home island whose ground rises lo..hi a metre
const find = (lo, hi, len) => { for (let x = -120; x < 120; x += 4) for (let z = -120; z < 120; z += 4) for (let a = 0; a < 6; a++) {
  const y = a * Math.PI / 3, s = Math.sin(y), c = Math.cos(y); let p = W.groundAt(x, z), good = p > 1;
  for (let d = 1; good && d <= len; d++) { const g = W.groundAt(x + s * d, z + c * d); good = g - p > lo && g - p < hi && g > 0.8; p = g; }
  if (good && W.obstaclesNear) for (const o of W.obstaclesNear(x, z, 16)) { const dx = o.x - x, dz = o.z - z, u = dx * s + dz * c; if (u > -2 && u < len + 2 && Math.abs(dx * c - dz * s) < o.r + 0.8) { good = false; break; } }
  if (good) return [x, z, y]; } return null; };
// how fast the feet that are on the ground move over it (mean, m/s)
const slide = (T) => { let s = 0, n = 0; for (let i = 1; i < T.length; i++) for (const k of ['fl', 'fr']) { const a = T[i][k], b = T[i - 1][k];
  if (a[1] - W.groundAt(a[0], a[2]) - FT < 0.03 && b[1] - W.groundAt(b[0], b[2]) - FT < 0.03) { s += Math.hypot(a[0] - b[0], a[2] - b[2]) / R.H; n++; } } return s / Math.max(1, n); };
for (const [name, spot] of [['level ground', find(-0.05, 0.05, 14)], ['up a slope', find(0.18, 0.45, 9)], ['down a slope', find(-0.45, -0.18, 9)]]) {
  if (!spot) { ok(`${name}: a place to walk`, false); continue; }
  for (const run of [0, 1]) {
    R.place('walk', ...spot); K.rec(0.5); R.keysTo(run ? ['KeyW', 'ShiftLeft'] : ['KeyW']);
    const a = slide(K.rec(0.4)), b = slide(K.rec(run ? 0.9 : 1.6)); R.keysTo(); K.rec(0.8); const d = slide(K.rec(1)), w = run ? 'running' : 'walking';
    ok(`${name}, ${w}: the foot on the ground stays put (under 0.35 m/s; it was 3.9 to 6.2)`, b < 0.35, b.toFixed(2)); ok(`${name}, ${w}: and in the first steps (under 0.8)`, a < 0.8, a.toFixed(2)); ok(`${name}, ${w}: still when stopped`, d < 0.03, d.toFixed(3));
  }
}

const body = (S, sec, pal = 'islander') => { const rig = CH.buildCharacter({ palette: pal }), an = CH.createAnimator(rig), par = new THREE.Group(); par.add(rig.root); let t = 0; for (let i = 0; i < sec * 60; i++) an.update(1 / 60, (t += 1 / 60), S); par.updateMatrixWorld(true); return { rig, an, at: (o) => o.getWorldPosition(new THREE.Vector3()) }; };
{ const c = body({ mode: 'walk', speed: 0, chill: 1 }, 4), n = body({ mode: 'walk', speed: 0 }, 4), hl = c.at(c.rig.L.hand), hr = c.at(c.rig.R.hand);
  ok('cold: both hands across the chest, each on the other side of where it hangs', hl.x < 0.05 && hr.x > -0.05 && hl.y > 1.05 && hr.y > 1.05, [hl.x, hr.x, hl.y].map((v) => v.toFixed(2)));
  ok('cold: hunched, the back bent forward', c.rig.chest.rotation.x > n.rig.chest.rotation.x + 0.06, (c.rig.chest.rotation.x - n.rig.chest.rotation.x).toFixed(3)); }
{ const l = body({ mode: 'walk', speed: 0, lie: 0.45 }, 5), h = l.at(l.rig.head), p = l.at(l.rig.pelvis);
  ok('lying: the head level with the hips, stretched out behind them', Math.abs(h.y - p.y) < 0.15 && h.z < p.z - 0.5 && p.y > 0.5 && p.y < 0.75, [h.y, p.y, h.z].map((v) => v.toFixed(2))); }
for (const seat of [0.3, 0.45, 0.6]) {      // sitting idle: each palm just off the upper side of its thigh
  const b = body({ mode: 'walk', speed: 0, seat }, 2), h = b.at(b.rig.LL.hip), k = b.at(b.rig.LL.knee), l = new THREE.Vector3(), g = b.at(b.rig.L.el).lerp(b.at(b.rig.L.hand), (b.rig.dims.fore + 0.07) / b.rig.dims.fore);
  new THREE.Line3(h, k).closestPointToPoint(g, true, l); const d = l.distanceTo(g); ok(`sitting on a seat ${seat} m high: the hand rests on the thigh`, d > 0.08 && d < 0.15 && g.y > l.y, d.toFixed(3)); }
for (const [name, dy, gun] of [['spear', 7.9, 0], ['speargun', 2.24, 1]]) {      // held upright beside a cabin side: player.js spearDir with tight 1
  const d = new THREE.Vector3(0, dy, 1).normalize(), S = { mode: 'crew', speed: 0, tight: 1, tool: 'spear', toolDir: d.clone(), holding: true }; if (gun) S.gun = { dir: d.clone(), aim: false, load: -1 };
  const b = body(S, 2), inv = b.rig.hat.children[0].matrixWorld.clone().invert(), a = b.at(b.rig.hand), q = new THREE.Vector3(); let m = 9;
  for (let s = 0; s <= 2; s += 0.02) { q.copy(a).addScaledVector(d, s).applyMatrix4(inv); m = Math.min(m, Math.hypot(Math.max(0, Math.hypot(q.x, q.z) - 0.375), Math.max(0, Math.abs(q.y - 0.13) - 0.03))); }
  ok(`an upright ${name} stays 5 cm or more off the hat's brim`, m > 0.05, m.toFixed(3)); }
{ const tail = (x, z, S = {}) => { Object.assign(CH.AIR, { x, z, ax: x, az: z }); const b = body({ mode: 'walk', speed: 0, ...S }, 3, 'coral'); return b.rig.parts.pony1.rotation.clone(); };
  const still = tail(0, 0), ahead = tail(0, -13), left = tail(13, 0), inside = tail(0, -13, { indoors: true }); Object.assign(CH.AIR, { x: 0, z: 0, ax: 0, az: 0 });
  ok('wind from ahead lifts the ponytail back, one from the side blows it aside, none indoors', ahead.x > still.x + 0.25 && left.z > still.z + 0.25 && Math.abs(inside.x - still.x) < 0.02, [still.x, ahead.x, left.z].map((v) => v.toFixed(2))); }

{ R.setTier('catamaran'); R.moor(400, -500, 0.7); P.setMode('crew'); P.tool = 'spear'; R.crew.standAt(1.0, 5.6); let t = 0; for (; t < 5; t += R.H) R.step();
  ok('on the netting: still on his feet after 5 s', !P.lie); for (; t < 9; t += R.H) R.step(); const D = R.crew.debug.my;
  const rig = P.debug.anim.rig, h = rig.head.getWorldPosition(new THREE.Vector3()), p = rig.pelvis.getWorldPosition(new THREE.Vector3());
  ok('on the netting: lies down when left standing', !!P.lie && Math.abs(h.y - p.y) < 0.25, `${D.lx.toFixed(2)} ${D.lz.toFixed(2)} ${(h.y - p.y).toFixed(2)}`); ok('on the netting: the spear is laid by', P.debug.anim.S ? P.debug.anim.S.tool !== 'spear' : true);
  R.keysTo(['KeyW']); for (let i = 0; i < 30; i++) R.step(); ok('on the netting: a step and he is up', !P.lie);
  R.keysTo(); for (let i = 0; i < 40; i++) R.step(); P.lie = { h: 0.02, prop: 0 }; for (let i = 0; i < 30; i++) R.step(); ok('lying where he is put', !!P.lie); R.crew.standAt(0, -1.5); R.step(); ok('put somewhere else aboard, he is on his feet', !P.lie);
  R.crew.standAt(0, -1.5); for (let i = 0; i < 600; i++) R.step(); ok('elsewhere aboard he does not lie down', !P.lie); }
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
