// Villagers go round the player and round each other (folk-way.js): nobody within arm's length of anybody, no step over an edge, never a push to the player.
//   node --max-old-space-size=1800 --import ./tests/zone/on-index.mjs tests/people/way-node.mjs
import { stepRound, makeRoom, passing, roomAt, WAY } from '../../folk-way.js';
let bad = 0; const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (x !== undefined ? '  ' + JSON.stringify(x) : '')); if (!c) bad++; };
const DT = 1 / 30, free = () => true, line = (z0, dir, v, x = 0) => ({ z0, dir, v, x });
function run(walkers, P, room = free, secs = 14) {
  const V = walkers.map(() => ({ visible: true, inside: false, moving: true, talkT: 0, sit: 0, x: 0, z: 0, yaw: 0 })); let near = 9, you = 9, jump = 0, off = 0; const was = V.map(() => null);
  for (let t = 0; t < secs; t += DT) {
    V.forEach((v, i) => { const w = walkers[i]; v.x = w.x; v.z = w.z0 + w.dir * w.v * t; v.yaw = w.dir > 0 ? 0 : Math.PI; v.moving = w.v > 0; stepRound(v, v, V, P, DT, room); if (was[i]) jump = Math.max(jump, Math.hypot(v.x - was[i].x, v.z - was[i].z) / DT); was[i] = { x: v.x, z: v.z }; off = Math.max(off, Math.abs(v.x - w.x)); });
    for (let i = 0; i < V.length; i++) { if (P) you = Math.min(you, Math.hypot(V[i].x - P.x, V[i].z - P.z)); for (let j = 0; j < i; j++) near = Math.min(near, Math.hypot(V[i].x - V[j].x, V[i].z - V[j].z)); }
  }
  return { near, you, jump, off, V };
}
let r = run([line(-6, 1, 1.1), line(6, -1, 1.1)], null); ok(r.near > 0.5, 'two on one path pass each other', +r.near.toFixed(2)); ok(Math.abs(r.V[0].x) < 0.05 && r.jump < 2, 'and come back to it, without a jump', +r.jump.toFixed(2));
r = run([line(-6, 1, 1.3), line(-3, 1, 0.8)], null); ok(r.near > 0.45, 'the quick one overtakes the slow one', +r.near.toFixed(2)); ok(r.off < 0.96, 'neither far from the path', +r.off.toFixed(2));
r = run([line(-6, 1, 1.1), line(6, -1, 1.1), line(-7.2, 1, 1.1), line(0, 1, 0)], null); ok(r.near > 0.2, 'four of them, two meeting right beside one who stands: shoulders brush, nobody goes through anybody', +r.near.toFixed(2));
r = run([line(-6, 1, 1.1)], { x: 0.1, z: 0 }); ok(r.you > 0.6, 'round the player', +r.you.toFixed(2));
r = run([line(-6, 1, 1.1)], { x: 0, z: 0 }, (x) => x > -0.4); ok(r.you > 0.6 && r.V[0].x >= -0.41, 'by the other side where the near one is a drop', +r.you.toFixed(2));
r = run([line(-6, 1, 1.1)], { x: 0, z: 0 }, () => false); ok(r.off < 1e-6, 'no step where there is no room, whoever stands there');
{ const F = { x: 0, z: 0 }, P = { x: 0.2, z: 0 }; for (let i = 0; i < 60; i++) makeRoom(F, P, DT, free); const d = Math.hypot(F.x - P.x, F.z); ok(Math.abs(d - WAY.aside) < 0.02, 'who stands there makes room', +d.toFixed(2)); for (let i = 0; i < 60; i++) makeRoom(F, null, DT, free); ok(Math.hypot(F.x, F.z) < 0.01, 'and goes back to their place'); }
{ const w = { groundAt: (x) => (x > 0.5 ? -2 : 1), obstaclesNear: () => [{ x: -0.8, z: 0, r: 0.3 }], boxesNear: () => [] }, R = roomAt(w); ok(!R(0.6, 0, 0, 0) && !R(0.45, 0, 0, 0) && !R(-0.7, 0, 0, 0) && R(0, 0.5, 0, 0), 'a quay\'s edge and a barrel are no room'); }
{ const L = Array.from({ length: 14 }, (_, i) => ({ visible: true, inside: false, moving: true, x: i % 4, z: i, yaw: 0 })), t = performance.now(); for (let k = 0; k < 1e4; k++) passing(L[k % 14], L[k % 14].x, L[k % 14].z, 0, L, { x: 1, z: 3 }); ok((performance.now() - t) / 1e4 * 14 < 0.05, 'a whole town of them costs under 0.05 ms', +((performance.now() - t) / 1e4 * 14).toFixed(4)); }
console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0);
