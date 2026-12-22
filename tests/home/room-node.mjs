// The rooms in the Key's houses (home-look.js houseInside): you can walk in at the open door to the bed and the hearth, not through a wall;
// the camera stays under the ceiling; the room is a small mesh of its own.   node --import ./tests/zone/on-index.mjs tests/home/room-node.mjs
import { mkHome, mkPlayer } from './stand-in.mjs';
import { W } from '../layout/world-node.mjs';
const L = await import('../../home-look.js'), Kit = await import('../../town-kit.js'), HM = await import('../../home.js');
let bad = 0; const ok = (n, c, x = '') => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${n}${x !== '' ? `  [${x}]` : ''}`); }, G = (x, z) => W.groundAt(x, z);
for (const lv of [2, 3]) {
  const p = { id: 'house', ...HM.PLOTS.house }; p.y = L.floorOf(G, p); const K = Kit.makeKit(G), I = L.drawBuilding(K, p, lv, {}), r = I.room, n = I.inside.pos.length / 9, at = (x, z) => L.toWorld(p, x, z), dm = (r.d0 + r.d1) / 2;
  const hit = (x, z, q = 0.3) => I.boxes.some((b) => { const c = Math.cos(b.rot), s = Math.sin(b.rot), dx = x - b.x, dz = z - b.z; return Math.abs(dx * c - dz * s) < b.hw + q && Math.abs(dx * s + dz * c) < b.hd + q; }) || I.obstacles.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + q);
  ok(`house ${lv}: the room is under 1,100 triangles`, n < 1100, n); let nan = 0; for (const v of I.inside.pos) if (!Number.isFinite(v)) nan++; ok(`house ${lv}: no broken vertices`, nan === 0);
  // a walker's way (radius 0.3) over a 0.1 m grid from outside the door
  const seen = new Set(), key = (i, j) => i * 1000 + j, Q = [[Math.round(dm * 10), Math.round((r.oz1 + 0.6) * 10)]]; seen.add(key(...Q[0])); let deep = false, leak = false; const B = I.spots.bed, near = { bed: 9, hearth: 9 };
  while (Q.length) { const [i, j] = Q.pop(), [x, z] = at(i / 10, j / 10); near.bed = Math.min(near.bed, Math.hypot(x - B.x, z - B.z)); const [hx, hz] = at(r.x0 + 0.9, (r.z0 + r.z1) / 2); near.hearth = Math.min(near.hearth, Math.hypot(x - hx, z - hz)); if (j / 10 < r.z0 + 1.6) deep = true; if (i / 10 < r.x0 || i / 10 > r.x1 || j / 10 < r.z0) leak = true;
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const u = i + a, v = j + b; if (v / 10 > r.oz1 + 0.7 || (v / 10 > r.z1 && Math.abs(u / 10 - dm) > 0.6) || seen.has(key(u, v)) || hit(...at(u / 10, v / 10))) continue; seen.add(key(u, v)); Q.push([u, v]); } }
  ok(`house ${lv}: in at the door, to the bed and the hearth, through no wall`, deep && !leak && near.bed < 0.3 && near.hearth < 0.4, JSON.stringify(near));
  ok(`house ${lv}: a floor all the way`, [[dm, r.oz1 + 0.05], [dm, r.z1 - 0.2], [r.x1 - 1.6, r.z0 + 1.6]].every(([x, z]) => I.walk.some((w) => x >= w.x0 && x <= w.x1 && z >= w.z0 && z <= w.z1)));
  const P = at(dm, (r.z0 + r.z1) / 2), py = p.y + r.y0, S = (x, y, z) => { const [a, b] = at(x, z); return L.roomSolid(r, P[0], py, P[1], a, p.y + y, b); }, cz = (r.z0 + r.z1) / 2;
  ok(`house ${lv}: the camera stops at the ceiling, the walls and the roof, and may look in at the door`, !S(dm, r.y0 + 1.7, cz + 1) && S(dm, r.y1 + 0.2, cz) && S(dm, r.y1 + 1.5, cz) && S(r.ox0 - 0.5, 1.5, cz) && S(dm, 1.5, r.oz0 - 0.4) && !S(dm, 1.6, r.oz1 + 1)); ok(`house ${lv}: nobody inside, nothing held`, !L.roomSolid(r, P[0] + 30, py, P[1], P[0], py + 3, P[1]));
}
{ const pl = mkPlayer(); const M = await mkHome(W, { player: pl }); M.home.claim(); for (const b of ['house', 'workshop', 'house']) M.home.build(b, { free: true, instant: true }); for (let i = 0; i < 6; i++) { M.frame(0.2); await new Promise((r) => setTimeout(r, 5)); } const bed = M.state.interactables.find((i) => i.id === 'home-bed'), s = M.home.spot('house', 'bed');
  M.state.hour = () => 12; const day = bed.enabled(); M.state.hour = () => 21; ok('the bed answers after dark only', !day && bed.enabled() && Math.hypot(bed.x - s.x, bed.z - s.z) < 1e-9); pl.position.set(s.x, s.y, s.z); ok('home.solidAt: under the roof while inside', M.home.solidAt(s.x, s.y + 3, s.z) && !M.home.solidAt(s.x, s.y + 1.5, s.z)); const D = M.home._near.detail, H0 = M.home._plots.house, has = (x) => { M.frame(0.05, 0.05, { x: H0.x + x, z: H0.z }); const g = D.mesh.geometry, i = g.index.array.subarray(0, g.drawRange.count); let n = 0; for (const v of i) if (v >= D.room.at * 3 && v < (D.room.at + D.room.n) * 3) n++; return n / 3; };
  ok('the room is drawn from near by only, in the small parts\' own draw', has(3) === D.room.n && has(60) === 0 && has(3) === D.room.n, [D.room.n, has(60)]); }
console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0);
