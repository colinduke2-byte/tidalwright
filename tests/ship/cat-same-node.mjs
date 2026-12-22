// The catamaran is the boat the player finds right as she is: she sails as in version 69, whatever is done for the others (node only, a minute).
//   node tests/ship/cat-same-node.mjs
import { flat, sea } from './feel-bench.mjs';
const V69 = { flat: { kn: 13.4, to90: 7.5, coast: 1.4, half: 10.1, loss: 32, dia: 32, skid: 0.69, yaw63: 0.57, tack: 6.3, low: 3.24, back: 21.1 }, breeze: { roll: 0.92, rollMax: 2.2, pitch: 0.44, heave: 0.34, run: 11.2, swing: 1.46, top: 13.7 } };   // (measured on version 69 by feel-bench.mjs --tier=8)
let fails = 0; const cmp = (what, a, b) => { for (const k in b) { const ok = Math.abs(a[k] - b[k]) <= 0.03 * b[k] + 0.06; if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${what} ${k}  ${a[k].toFixed(2)} (version 69: ${b[k]})`); } };
cmp('flat water,', flat(8), V69.flat); cmp('a breeze,', sea(8, 1), V69.breeze);
process.exit(fails ? 1 : 0);
