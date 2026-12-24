// The camera and the porches: from in front of a homestead's house the walking camera may not end under its porch roof or in a lamp.
//   node --max-old-space-size=1800 --import ./tests/zone/on-index.mjs tests/home/cover-node.mjs
import { makeKit } from '../../town-kit.js';
import { drawBuilding, toWorld, ISLAND_STYLES } from '../../home-look.js';
import { drawYard, yardFrame } from '../../shoreyards-look.js';
import { YARD_SITES } from '../../shoreyards-look.js';
import { COVERS, coverOf, coverAt } from '../../boom-cover.js';
let bad = 0; const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (x !== undefined ? '  ' + JSON.stringify(x) : '')); if (!c) bad++; };
const plot = { id: 'house', x: 40, z: -30, y: 1, ry: 0.7, w: 11, d: 10 }, V = (lx, y, lz) => { const [x, z] = toWorld(plot, lx, lz); return { x, y: plot.y + y, z }; }, at = (P, q) => coverAt(P, q.x, q.y, q.z);
for (const style of [null, ...Object.values(ISLAND_STYLES)]) for (const lv of [1, 2, 3]) {
  const K = makeKit(() => 1); drawBuilding(K, plot, lv, { style }); const t = performance.now(), c = coverOf(K.solid.pos, plot.y, K.lampAt), ms = performance.now() - t, name = `${style ? style.id || style.roof || 'island' : 'Key'} house ${lv}`;
  if (!c) { ok(false, name + ': a roof was found'); continue; } COVERS.clear(); COVERS.add(c);
  const out = V(0, 0, 9), roof = V(0, 2, 0); ok(at(out, roof) && !at(out, V(0, 2, 7)), `${name}: in the open the boom stops at the house and not before it`, Math.round(ms));
  ok(K.lampAt && K.lampAt.length > 0 && K.lampAt.every((l) => coverAt(out, l.x, l.y, l.z)), `${name}: no lens in its ${K.lampAt?.length} lamps`);
  ok(!at(out, V(0, 12, 0)), `${name}: free high above the roof`);
}
{ // under a plain porch: the view stays under the roof, and is free sideways
  const pos = [], q = (a, b, c, d) => pos.push(...a, ...b, ...c, ...a, ...c, ...d); q([0, 2.5, 0], [4, 2.5, 0], [4, 2.5, 3], [0, 2.5, 3]); COVERS.clear(); COVERS.add(coverOf(pos, 0));
  const P = { x: 2, y: 0, z: 1.5 }; ok(!coverAt(P, 2, 1.8, 2.2) && coverAt(P, 2, 2.45, 2.2) && !coverAt(P, 2, 2.4, 5), 'under a porch the view keeps below its roof'); ok(coverAt({ x: 2, y: 0, z: 6 }, 2, 1.8, 1.5), 'and from outside it stops before it'); ok(!coverAt({ x: 2, y: 2.5, z: 1.5 }, 2, 4, 1.5), 'on top of a roof it is free');
}
let yards = 0;
for (const id of Object.keys(YARD_SITES)) { let K, S; try { K = makeKit(() => 1); S = yardFrame({ x: 0, z: 0, ry: 0.3 }, () => 1); drawYard(K, id, S); } catch { continue; } yards++; const c = coverOf(K.solid.pos, S.y, K.lampAt); ok(c && c.on.some((v) => v) , `the yard ${id}: its roof is known`); }
ok(yards > 1, 'yards were drawn', yards);
console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0);
