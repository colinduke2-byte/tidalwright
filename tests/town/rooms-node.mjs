// The rooms you can walk into at Gullhaven (town-rooms.js): the inn, the chandlery and two homes.
//   node --import ./tests/zone/on-index.mjs tests/town/rooms-node.mjs      Node only, about 20 s. Prints PASS / FAIL lines.
import * as THREE from 'three';
const { collect } = await import('../layout/collect-node.mjs');
const C = await collect(), W = C.W;
const { createTown } = await import('../../town.js');
const { frameBudget } = await import('../../lod.js');
const { SHARED } = await import('../../shared.js');
const R0 = await import('../../town-rooms.js');
let fails = 0;
const ok = (c, msg, v = '') => { console.log(`${c ? 'PASS' : 'FAIL'} ${msg}${v !== '' ? ' : ' + (typeof v === 'string' ? v : JSON.stringify(v)) : ''}`); if (!c) fails++; };

const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.2, 9000), cam = { isFree: () => false };
const ISLANDS = (await import('../../atlas.js')).ISLANDS, I = ISLANDS.find((q) => q.id === 'cliffs');
const its = [], mk = { position: new THREE.Vector3(I.x, 40, I.z), velocity: new THREE.Vector3(), mode: 'walk' };
const g = { day: 1, time: 600, money: 0 }, any = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : any()), apply: () => any() });
const state = { g, paused: false, on() {}, addInteractable: (o) => { its.push(o); return o; }, removeInteractable() {}, clockText: () => '', hour: () => 12, prefs: {} };
SHARED.night.value = 0;
W.__townInstalled = false;   // (the layout collector has made a town of its own over this world)
const town = createTown({ scene, world: W, state, player: mk, boat: { position: new THREE.Vector3(0, 0, 0), heading: 0 }, camera, cam, missions: null });
town.install(); camera.position.set(I.x, 60, I.z);
for (let i = 0; i < 4000 && !town.built; i++) { frameBudget.begin?.(i); town.update(1 / 60, i / 60); }
const B = town.parts, rooms = B && B.rooms; ok(!!rooms && rooms.rooms.length === Object.keys(R0.ROOMS).length, 'the town has its rooms', rooms ? rooms.rooms.map((r) => `${r.key}: ${r.kind}, ${r.tris} triangles`) : 'none');

// a walker as player.js moves one: circles and boxes push it out (0.35 m), a step up of 0.45 m at most
const PR = 0.35;
function push(p) {
  for (const o of W.obstaclesNear(p.x, p.z, 1.5)) { if (o.bush) continue; const dx = p.x - o.x, dz = p.z - o.z, rr = o.r + PR, d = Math.hypot(dx, dz); if (d < rr && d > 1e-5) { p.x = o.x + dx / d * rr; p.z = o.z + dz / d * rr; } }
  for (const b of W.boxesNear(p.x, p.z, 1.5)) { const c = Math.cos(b.rot || 0), s = Math.sin(b.rot || 0), dx = p.x - b.x, dz = p.z - b.z; let lx = dx * c - dz * s, lz = dx * s + dz * c; const ox = b.hw + PR - Math.abs(lx), oz = b.hd + PR - Math.abs(lz); if (ox <= 0 || oz <= 0) continue; if (ox < oz) lx += Math.sign(lx || 1) * ox; else lz += Math.sign(lz || 1) * oz; p.x = b.x + lx * c + lz * s; p.z = b.z - lx * s + lz * c; }
}
const surf = (x, z, y) => { const gr = W.groundAt(x, z), w = W.walkHeight(x, z); return w > gr + 0.02 && y > w - 0.75 ? w : gr; };
function walkTo(p, to, n = 400) { let up = 0; for (let i = 0; i < n; i++) { const dx = to.x - p.x, dz = to.z - p.z, d = Math.hypot(dx, dz); if (d < 0.12) break; const q = { x: p.x + dx / d * Math.min(d, 0.05), z: p.z + dz / d * Math.min(d, 0.05) }, h = surf(q.x, q.z, p.y); if (h - p.y > 0.45) return { d, up: h - p.y }; up = Math.max(up, h - p.y); q.y = h; push(q); q.y = surf(q.x, q.z, p.y); p.x = q.x; p.z = q.z; p.y = q.y; } return { d: Math.hypot(to.x - p.x, to.z - p.z), up }; }

for (const r of rooms ? rooms.rooms : []) {
  const D = r.f.door, st = { x: D.fx, z: D.fz, y: surf(D.fx, D.fz, 99) }, L = (x, z) => ({ x: r.f.x + x * r.c + z * r.s, z: r.f.z - x * r.s + z * r.c });
  st.y = Math.max(W.groundAt(st.x, st.z), W.walkHeight(st.x, st.z));
  const p = { ...st }, inn = walkTo(p, L(r.door, r.room.z1 - 0.9)), at = rooms.roomAt(p.x, p.y, p.z); ok(at === r && inn.d < 0.3, `${r.key}: from the street through the door and in`, { left: +inn.d.toFixed(2), step: +inn.up.toFixed(2) });
  ok(Math.abs(p.y - r.f.y - R0.FLOOR) < 0.01, `${r.key}: stands on its floor`, +(p.y - r.f.y).toFixed(3));
  let hi = -9; for (let x = r.room.x0; x <= r.room.x1; x += 0.25) for (let z = r.room.z0; z <= r.room.z1 + 0.2; z += 0.25) { const w = L(x, z); hi = Math.max(hi, W.groundAt(w.x, w.z) - r.f.y); } ok(hi < R0.FLOOR - 0.02, `${r.key}: the hill does not come up through the floor`, +hi.toFixed(2));
  // walk at the four walls: never out except by the door
  let out = 0; for (let a = 0; a < 24; a++) { const q = { ...p }, w = L(Math.cos(a * 0.2618) * 9, -Math.abs(Math.sin(a * 0.2618)) * 9); walkTo(q, w, 260); if (rooms.roomAt(q.x, q.y, q.z) !== r) out++; } ok(!out, `${r.key}: the walls hold`, out);
  // how much of the floor can be reached
  const seen = new Set(), key = (x, z) => Math.round(x / 0.25) + ',' + Math.round(z / 0.25), Q = [[r.door, r.room.z1 - 0.9]]; let n = 0, tot = 0; for (let x = r.room.x0; x <= r.room.x1; x += 0.25) for (let z = r.room.z0; z <= r.room.z1; z += 0.25) tot++;
  while (Q.length) { const [x, z] = Q.pop(), k = key(x, z); if (seen.has(k) || x < r.room.x0 || x > r.room.x1 || z < r.room.z0 || z > r.room.z1) continue; seen.add(k); const w = L(x, z), q = { ...w }; push(q); if (Math.hypot(q.x - w.x, q.z - w.z) > 0.13) continue; n++; Q.push([x + 0.25, z], [x - 0.25, z], [x, z + 0.25], [x, z - 0.25]); }
  ok(n > tot * 0.22, `${r.key}: room to move about`, { free: +(n / tot).toFixed(2) });
  if (r.at) { const q = { ...p }, e = walkTo(q, r.at, 300); ok(e.d < 1.2, `${r.key}: up to the counter`, +e.d.toFixed(2)); }
  // back out again
  const b = walkTo(p, st); ok(b.d < 0.35 && !rooms.roomAt(p.x, p.y, p.z), `${r.key}: and out to the street`, +b.d.toFixed(2));
  // the camera: under the ceiling and off the walls while in the room, no say while outside
  const c = L(0, 0.3); mk.position.set(c.x, r.f.y + R0.FLOOR, c.z); town.update(1 / 60, 100);
  const over = L(0, 0), wall = L(r.room.x1 + 0.3, 0), doorway = L(r.door, r.f.d / 2 + 0.3);
  ok(town.solidAt(over.x, r.f.y + 3, over.z) && town.solidAt(wall.x, r.f.y + 1.4, wall.z) && !town.solidAt(over.x, r.f.y + 1.6, over.z) && !town.solidAt(doorway.x, r.f.y + 1.4, doorway.z), `${r.key}: the camera stays under the ceiling and inside the walls`);
  ok(r.mesh.visible && SHARED.indoors.value === 1 && D.want, `${r.key}: drawn, dry and its door open while you are in it`);
  const bad = []; const A = r.geo.attributes.position.array; for (let i = 0; i < A.length; i += 3) if (!Number.isFinite(A[i] + A[i + 1] + A[i + 2]) || Math.abs(A[i]) > r.f.w / 2 + 0.02 || Math.abs(A[i + 2]) > r.f.d / 2 + 0.02 || A[i + 1] < 0 || A[i + 1] > 2.7) bad.push([A[i], A[i + 1], A[i + 2]].map((v) => +v.toFixed(2)));
  ok(!bad.length, `${r.key}: nothing pokes out through the walls`, bad.slice(0, 4)); ok(r.tris < 36000, `${r.key}: under 36,000 triangles`, r.tris);   // (one draw, unlit; 14,000 before the goods were round)
  mk.position.set(st.x + D.nx * 40, st.y, st.z + D.nz * 40); town.update(1 / 60, 101); ok(!r.mesh.visible && SHARED.indoors.value === 0, `${r.key}: not drawn from 40 m`);
}
ok(its.some((o) => o.id === 'chandlery-in'), 'the chandlery opens at its counter too');
{ // the keepers and the guests (town-indoors.js)
  const IN = await import('../../town-indoors.js'), inn = rooms.rooms.find((r) => r.kind === 'inn'), q = its.find((o) => o.id === 'tavern'); ok(q && Math.hypot(q.x - inn.at.x, q.z - inn.at.z) < 0.01 && rooms.roomAt(q.x, inn.f.y + 0.1, q.z) === inn, 'the inn opens at its bar, not at its door');
  for (const r of rooms.rooms) { const who = B.indoors.people.filter((p) => p.r === r); if (!who.length) continue;
    mk.position.set(r.at.x, r.f.y + R0.FLOOR, r.at.z); camera.position.copy(mk.position); for (let i = 0; i < 90; i++) { frameBudget.begin(20); town.update(1 / 60, 200 + i / 60); }
    const see = who.filter((p) => p.rig && p.rig.root.visible); ok(see.length === who.filter((p) => IN.hereAt(p.w, 12)).length && see.length > 0, `${r.key}: its people are in at noon`, see.map((p) => p.w.id));
    ok(!who.some((p) => rooms.roomAt(p.x, p.y, p.z) !== r), `${r.key}: they stand in the room`);
    ok(!who.some((p) => !p.w.seat && r.solid.some((b) => { const dx = p.x - b.x, dz = p.z - b.z, c = Math.cos(b.rot), s = Math.sin(b.rot); return Math.abs(dx * c - dz * s) < b.hw + 0.16 && Math.abs(dx * s + dz * c) < b.hd + 0.16; })), `${r.key}: the keeper stands clear of the furniture`);
    mk.position.set(r.f.door.fx + r.f.door.nx * 40, r.f.y, r.f.door.fz + r.f.door.nz * 40); town.update(1 / 60, 300); ok(!who.some((p) => p.rig.root.visible), `${r.key}: nobody drawn from 40 m`); }
  ok(!IN.hereAt(IN.PEOPLE.inn[0], 4) && IN.hereAt(IN.PEOPLE.inn[0], 1) && IN.hereAt(IN.PEOPLE.inn[2], 20), 'they keep their hours, past midnight too');
}
console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
