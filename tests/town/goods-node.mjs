// The goods and the furniture of the rooms at Gullhaven (town-rooms.js, room-goods.js, room-kit.js): nothing cuts into its neighbour, a shelf's
// upright or a board, nothing floats; the light is a colour everywhere; the walker's dry lay-out is the same as the furnished one; built in steps.
//   node --import ./tests/zone/on-index.mjs tests/town/goods-node.mjs      Node only, about 10 s. (The regions' rooms: coral-rooms-node.mjs, north-rooms-node.mjs)
import * as Kit from '../../town-kit.js';
const { ROOMS, meshSteps, roomSteps } = await import('../../town-rooms.js'), { check } = await import('./goods-lib.mjs');
let fails = 0; const ok = (c, msg, v = '') => { console.log(`${c ? 'PASS' : 'FAIL'} ${msg}${v !== '' ? ' : ' + (typeof v === 'string' ? v : JSON.stringify(v)) : ''}`); if (!c) fails++; };
const DIM = { chandlery: [6, 5, { storeys: 1, ridge: 'z' }], tavern: [9, 7, { storeys: 2, ridge: 'x', bayAt: -3 }], cottage1: [5.6, 4.4, { storeys: 2, ridge: 'x' }], cottage7: [6.2, 4.4, { storeys: 1, ridge: 'x' }],
  slipShed: [7, 6, { storeys: 1, ridge: 'z', boards: true, big: { u: 2.2, half: true }, show: true, chimney: false }],
  office: [5.6, 5.5, { storeys: 2, ridge: 'x', hip: true, porch: true, turret: true, show: true }],
  museum: [9, 6, { storeys: 2, ridge: 'x', hip: true, porch: true, show: true }] }, run = (g) => { for (;;) { const s = g.next(); if (s.done) return s.value; } };
for (const [key, [w, d, s]] of Object.entries(DIM)) {
  const f = { x: 0, y: 0.25, z: 0, ry: 0, w, d, front: { x: 0, y: 0, z: d / 2 + 1 } }, box = Kit.buildHouse(Kit.makeKit(() => 0), f, { seed: 3, wall: Kit.lin('#fff'), roof: Kit.ROOFC.slate, room: 1, ...s });
  run(meshSteps(ROOMS[key], f, box)); let end = 0, steps = 0, cpu = 0, q, worst = 0; const g = meshSteps(ROOMS[key], f, box, () => performance.now() > end); for (;;) { const c = process.cpuUsage(); end = performance.now() + 1.5; const r = g.next(), u = process.cpuUsage(c), ms = (u.user + u.system) / 1000; cpu += ms; worst = Math.max(worst, ms); steps++; if (r.done) { q = r.value; break; } }
  const c = check(q); ok(q.items.length > 30, `${key}: ${q.items.length} things in it, ${q.n / 3} triangles`); ok(!c.cuts.length, `${key}: no thing cuts into another`, c.cuts.join('; ')); ok(!c.shelf.length, `${key}: none into an upright, a shelf or a board`, c.shelf.join('; ')); ok(!c.floats.length, `${key}: none floats`, c.floats.join('; '));
  let bad = 0, dark = 0; for (let i = 0; i < q.n * 3; i++) { if (!Number.isFinite(q.day[i] + q.night[i]) || q.day[i] < 0 || q.night[i] < 0) bad++; } for (let i = 0; i < q.n; i++) if (q.day[i * 3] + q.day[i * 3 + 1] + q.day[i * 3 + 2] < 1e-4) dark++; ok(!bad && dark < q.n * 0.02, `${key}: lit everywhere`, { bad, dark });
  const dry = run(roomSteps(ROOMS[key], f, box)); ok(dry.boxes.length > dry.walls && dry.lamps.length > 1 && !('geo' in dry), `${key}: the walker's lay-out needs no shape`, { boxes: dry.boxes.length - dry.walls, lamps: dry.lamps.length });
  ok(steps > 12, `${key}: furnished in steps`, { steps, cpu: +cpu.toFixed(0), worst: +worst.toFixed(1) });
}
console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
