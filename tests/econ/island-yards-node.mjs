// The boat work each island sells (island-yards.js): node --import ./tests/zone/on-index.mjs tests/econ/island-yards-node.mjs
import { ISLAND_YARDS, yardAt } from '../../island-yards.js';
const SY = await import('../../shipyard.js'), E = await import('../../economy.js');
let bad = 0; const ok = (n, c, x = '') => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${n}${x !== '' ? `  [${x}]` : ''}`); };
const ids = Object.keys(ISLAND_YARDS);
ok('the five islands with a trade counter each do boat work', ids.length === 5 && ids.every((i) => E.MARKET_NAMES[i]), ids.join(' '));
for (const i of ids) for (const [k, lv] of Object.entries(ISLAND_YARDS[i])) { const U = SY.UPGRADES[k]; if (!U || lv < 1 || lv > U.levels.length || U.levels[lv - 1].rare) ok(`${i} ${k} ${lv} is a part for sale`, false); }
const basic = Object.keys(ISLAND_YARDS.atoll).filter((k) => ids.every((i) => ISLAND_YARDS[i][k])); ok('every landing keeps the same few simple fittings', basic.length >= 5, basic.join(' '));
for (const i of ids) { const own = Object.entries(ISLAND_YARDS[i]).filter(([k, l]) => l >= 2 && !ids.some((j) => j !== i && (ISLAND_YARDS[j][k] | 0) >= l)); ok(`${i} sells something the others do not`, own.length >= 2, own.map(([k, l]) => SY.UPGRADES[k].levels[l - 1].name).join(', ')); }
for (const i of ids) { const cheap = Object.entries(ISLAND_YARDS[i]).map(([k]) => SY.UPGRADES[k].levels[0].price).sort((a, b) => a - b); ok(`${i}: something for a new player's purse`, cheap[0] <= 500, cheap.slice(0, 3).join(', ')); }
ok('no boat is sold at an island counter', SY.TIERS.every((T) => !SY.listedAt(T, yardAt('cays', [1, 2, 1, 2], 60, 'x').yard)));
ok('no boat work at the Key\'s tab or Gullhaven\'s counter (they have their own shipyards)', yardAt('home', [0, 0], 1, '') === null && yardAt('cliffs', [0, 0], 1, '') === null);
console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0);
