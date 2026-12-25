// The freight round's pay, coins an hour for every hull: node --import ./tests/zone/on-index.mjs tests/voyage/fee-table.mjs
// The same rounds for every ship, her hold full (all three hold upgrades), at the speed she makes on a reach in 7 m/s of wind (voyage-rules.js cruise). The way
// is 1.15 times the straight line, and each leg has 3 minutes at the harbour (sim.mjs gives a landing one, ASSUME.sellS; two more to bring her to and away again).
import { readFileSync } from 'node:fs';
import { makeCards, legsOf, share, STOPS, RV } from '../../returnvoyage.js';
import { TIERS } from '../../shipyard.js';
import { cruise } from '../../voyage-rules.js';
let fails = 0; const ok = (n, c, i = '') => { console.log(`${c ? 'PASS' : 'FAIL'}  ${n}${i ? '  ' + i : ''}`); if (!c) fails++; };
const P = JSON.parse(readFileSync(new URL('../../voyage-polars.json', import.meta.url))), been = new Set(Object.values(STOPS).flatMap((S) => [S.been, S.found]).filter(Boolean)), rounds = [];
for (let seed = 1; seed <= 300; seed++) for (const board of ['gull', 'home']) { const c = makeCards({ seed, n: seed % 7, board, been }).find((q) => q.k === 'freight'); if (c) rounds.push(c); }
const rate = (T, lots) => { const v = cruise(P, T.id, 7); let coins = 0, s = 0, kms = 0; for (const c of rounds) for (const L of legsOf({ ...c, lots: share(lots, c.s.length) })) { coins += L.pay + L.fee; s += L.km * 1000 * 1.15 / v + 180; kms += L.km; } return { v, perH: coins / s * 3600, coins: coins / rounds.length, min: s / rounds.length / 60, km: kms / rounds.length }; };
const out = TIERS.map((T) => { const lots = Math.floor(1000 * T.holdK / RV.lotKg + 1e-9), q = rate(T, lots), e = rate(T, 0); return { id: T.id, price: T.price, lots, ...q, bare: e.perH }; });
console.log(`${rounds.length} rounds, ${out[0].km.toFixed(1)} km on average; ${RV.lotKm} coins for each lot and km\nship         price    lots  m/s   round coins  minutes  coins/h  (legs alone)`);
for (const o of out) console.log(`${o.id.padEnd(11)}${String(o.price).padStart(7)}${String(o.lots).padStart(7)}${o.v.toFixed(2).padStart(6)}${o.coins.toFixed(0).padStart(12)}${o.min.toFixed(0).padStart(9)}${o.perH.toFixed(0).padStart(9)}${o.bare.toFixed(0).padStart(10)}`);
const by = Object.fromEntries(out.map((o) => [o.id, o])), rest = Math.max(...out.filter((o) => o.id !== 'barque').map((o) => o.perH));
ok('the barque with a full hold makes 5,000 to 6,000 coins an hour', by.barque.perH >= 5000 && by.barque.perH <= 6000, by.barque.perH.toFixed(0));
ok('clearly more than any smaller ship', by.barque.perH > rest * 1.5, rest.toFixed(0)); ok('the smack makes no more than 2,500', by.smack.perH <= 2500, by.smack.perH.toFixed(0));
ok('a bigger hold always pays more of a round', out.every((o) => out.every((q) => q.lots <= o.lots || q.coins >= o.coins)));
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
