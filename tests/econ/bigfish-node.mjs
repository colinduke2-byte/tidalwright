// The big game fish pay for the fight and the hold space, and do not break the economy (open list 6.10).
// Run: node --import ./tests/zone/on-index.mjs tests/econ/bigfish-node.mjs     prints the coins an hour before and after.
import { TODAY, fishStats, catchSeconds, simulate } from './sim.mjs';
import { PROPOSED } from './proposed.mjs';
let bad = 0; const ok = (n, c, x = '') => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${n}${x !== '' ? `  [${x}]` : ''}`); };
const OLD = { tuna: { base: 30, perKg: 1 }, marlin: { base: 40, perKg: 1 }, swordfish: { base: 30, perKg: 1.1 }, stripedmarlin: { base: 30, perKg: 1.2 }, sailfish: { base: 25, perKg: 2 }, opah: { base: 35, perKg: 2 }, spearfish: { base: 25, perKg: 1.5 } };
const before = { ...TODAY, ...OLD }, kg = { tuna: 120, marlin: 189, swordfish: 141, stripedmarlin: 83, sailfish: 47, opah: 69, spearfish: 29 };
console.log('A typical fish, coins before and after');
for (const k in kg) { const v = (p) => Math.round(p[k].base + p[k].perKg * kg[k]); console.log(`  ${k.padEnd(14)} ${String(kg[k]).padStart(4)} kg  ${String(v(before)).padStart(4)} -> ${v(TODAY)}`); }
console.log('Coins an hour with the rod out, by water and lure (reel 1.5)');
const cph = (z, l, p) => { const s = fishStats(z, l, p, { reel: 1.5, maxKg: 500 }); return s ? (3600 * 0.8 * 0.62 / catchSeconds(s, 1.5)) * s.value : 0; };
let worst = 0; for (const z of ['reef', 'open', 'deep']) for (const l of ['bait', 'jig', 'skirt', 'plug']) { const a = cph(z, l, before), b = cph(z, l, TODAY); if (!b) continue; worst = Math.max(worst, b); console.log(`  ${z.padEnd(5)} ${l.padEnd(6)} ${a.toFixed(0).padStart(5)} -> ${b.toFixed(0)}`); }
const run = (p) => simulate({ prices: p, P: PROPOSED.P }), a = run(before), b = run(TODAY);
console.log('A whole game, coins an hour and earned in all, by hours played');
for (const h of [1, 5, 10, 20, 35, 50]) console.log(`  hour ${String(h).padStart(2)}  ${a.snaps[h].coinsPerHour.toFixed(0)} (${a.snaps[h].earned.toFixed(0)}) -> ${b.snaps[h].coinsPerHour.toFixed(0)} (${b.snaps[h].earned.toFixed(0)})`);
const v = (k) => TODAY[k].base + TODAY[k].perKg * kg[k];
ok('a big marlin pays more than a 63 kg bigeye, a big swordfish as much', v('marlin') > 400 && v('swordfish') >= 400, `${v('marlin').toFixed(0)}, ${v('swordfish').toFixed(0)}`);
ok('the biggest fish are still not a gold mine: under 3,200 coins an hour with the rod in any water', worst < 3200, worst.toFixed(0));
ok('the first five hours do not change', [1, 5].every((h) => Math.abs(b.snaps[h].earned / a.snaps[h].earned - 1) < 0.03));
ok('no more than 6% is added to any hour of the whole game', [10, 20, 35, 50].every((h) => b.snaps[h].earned / a.snaps[h].earned < 1.06));
console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0);
