// node --import ./tests/zone/on-index.mjs tests/quests/walk-node.mjs
// Every side quest of quests-more.js, both ways, from its offer to its reward, with the real state, trade goods and rescues (rig.mjs):
// once straight through, and once with the game saved and loaded again before every step. No browser.
import assert from 'node:assert/strict';
import { rig, walk, ALL, ISL, doStep } from './rig.mjs';
import { WHEN } from '../../quests-more.js';
import { stepOf } from '../../quests.js';

let n = 0, bad = 0; const ok = (name, c, why = '') => { n++; if (!c) { bad++; console.log('FAIL  ' + name + (why ? ': ' + why : '')); } };
const before = (R, Q) => { const d = R.quests.data().d; if (WHEN[Q.id].after) d[WHEN[Q.id].after] = { c: 'a', day: 1 }; R.season = WHEN[Q.id].need === 'dry' ? 'dry' : 'rains'; };
for (const Q of ALL) for (const c of ['a', 'b']) for (const again of [false, true]) for (const prev of Q.id === 'q02' ? ['a', 'b'] : ['a']) {
  const R = rig(), name = `${Q.id} ${c}${again ? ', loaded again before each step' : ''}`; before(R, Q); if (WHEN[Q.id].after) R.quests.data().d[WHEN[Q.id].after].c = prev;
  const g = R.state.g, m0 = g.money;
  let r; try { r = walk(R, Q, c, { each: again ? (R) => R.reload() : null }); } catch (e) { r = { ok: false, why: e.stack.split('\n').slice(0, 3).join(' ') }; }
  ok(name, r.ok, r.why); if (!r.ok) continue;
  const G = R.state.g; ok(name + ': pays its coins once', G.money === m0 + Q.coins, `${G.money - m0} not ${Q.coins}`);
  ok(name + ': its closing line is said', R.quests.lines.join(' ').includes(Q.close[c]));
  ok(name + ': keepsake kept', JSON.stringify(G).includes(Q.keep[c]) || !!R.quests.data().d[Q.id]);
  ok(name + ': nothing left over', R.economy.cargoCount('planks') + R.economy.cargoCount('coffee') + R.economy.cargoCount('ginger') + R.economy.cargoCount('saltfish') === 0 && !(R.rescues.incident && /^q\d/.test(R.rescues.incident.ref)) && !(R.state.interactables || []).some?.((i) => String(i.id).startsWith('quest-')), 'cargo, boat or E left');
  const gi = Q.gift && Q.gift[c]; if (gi) ok(name + ': its gift', gi.kit ? G.dmg.kits[gi.kit] === 1 : gi.pots ? G.activities.potsOwned === 3 : Object.entries(gi.pantry).every(([k, v]) => (G.cook.pantry[k] || 0) >= v), JSON.stringify(gi));
  R.reload(); ok(name + ': done after a load', !!R.quests.data().d[Q.id] && !R.quests.data().a[Q.id]);
}
console.log(`${n - bad} of ${n} checks`); if (bad) process.exit(1); console.log('ALL PASS');
