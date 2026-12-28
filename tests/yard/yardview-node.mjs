// The camera beside the shipyard's panel (yardview.js), the pure parts: far enough to show every boat whole, and from the water side.
//   node --import ./tests/zone/on-index.mjs tests/yard/yardview-node.mjs
import assert from 'node:assert';
const { viewDistance, viewSide, YARD_VIEW } = await import('../../yardview.js');
let n = 0; const ok = (m, c, i = '') => { assert.ok(c, `${m} ${i}`); n++; console.log('PASS  ' + m); };
for (const [L, H] of [[4, 5], [10, 9.7], [20, 15], [60, 45]]) for (const free of [0.35, 0.58, 1]) {
  const d = viewDistance(L, H, 55, 16 / 9, free), tv = Math.tan(55 * Math.PI / 360);
  ok(`a boat ${L} m long and ${H} m high fits in ${free} of the view`, L / 2 / d <= tv * 16 / 9 * free && H / 2 / d <= tv, d.toFixed(1));
}
const shore = (x) => (x < 0 ? 3 : -4), a = viewSide({ x: 4, z: 0 }, 0, 20, shore);
ok('with land to one side she is seen from the water', Math.sin(a) > 0);
const b = viewSide({ x: 0, z: 0 }, 1, 20, () => -5, { x: Math.sin(1 - 1), z: Math.cos(1 - 1) });
ok('in open water the sunlit side wins', Math.cos(b) > 0.5, b);
ok('the angles are off the bow, the beam and the quarter, never from right astern', YARD_VIEW.angles.every((q) => Math.abs(q) <= 130));
console.log(`${n} passed`);
