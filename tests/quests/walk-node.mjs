// node --import ./tests/zone/on-index.mjs tests/quests/walk-node.mjs
// Every side quest of quests-more.js, both ways, from its offer to its reward, with the real state, trade goods and rescues (rig.mjs):
// once straight through, and once with the game saved and loaded again before every step. No browser.
import { readFileSync } from 'node:fs';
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
{ // the draft's words, letter for letter; and the house style of the rest
  const D = readFileSync(new URL('../../docs/drafts/phase7-side-quests.md', import.meta.url), 'utf8').replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"');
  for (const Q of ALL) { for (const t of [Q.title, Q.start, Q.close.a, Q.close.b]) ok(`${Q.id}: in the draft`, D.includes(t), t);
    const L = [Q.learn, ...Object.values(Q.choice), ...Object.values(Q.keep), ...Q.steps.flatMap((s) => (s.k === 'branch' ? [s.a, s.b] : [s])).flatMap((s) => [s.text, s.label])].filter(Boolean); for (const t of L) ok(`${Q.id}: plain`, !/[!;\u2013\u2014]|\bcolor\b|\bgray\b/.test(t) && t.length < 175, t); } }
{ // a side quest's boat gives no skipper's parcel (char-ui.js counts those for the skippers you find yourself), and its card says what you chose
  const { incidentInfo } = await import('../../rescues.js'), { QUEST_BOATS } = await import('../../quests-more.js');
  for (const id of ['q04', 'q21', 'q32']) for (const c of ['a', 'b']) { const Q = ALL.find((q) => q.id === id), R = rig(), got = []; before(R, Q); R.state.on('rescue', (e) => got.push(e)); const r = walk(R, Q, c);
    ok(`${id} ${c}: its boat is marked as the quest's`, r.ok && got.filter((e) => e.kind === 'ship').every((e) => e.quest === true) && got.length === 1, JSON.stringify(got));
    const own = Q.steps.map((s) => s[c]).find((s) => s && s.k === 'rescue'), info = incidentInfo('ship', id + c); ok(`${id} ${c}: the card says what was chosen`, !!own && info.helpText === own.text && info.arrival === QUEST_BOATS[id].arrival, info.helpText); }
  for (const id of ['q04', 'q21', 'q32']) ok(`${id}: and asks while it is still open`, incidentInfo('ship', id).helpText === QUEST_BOATS[id].help);
  const src = readFileSync(new URL('../../char-ui.js', import.meta.url), 'utf8'); ok('char-ui.js gives no parcel for it', /state\.on\('rescue', \(e\) => \{\s*if \(!e \|\| e\.kind !== 'ship' \|\| e\.quest\) return;/.test(src)); }
{ // the fish a quest wants cooked goes into the pan before a fresher or bigger one of the same kind
  const { pickFish, RECIPES_ALL, fishFit } = await import('../../cooking.js'), { fish } = await import('./rig.mjs'); let tried = 0;
  for (const Q of ALL) Q.steps.forEach((S0, i) => { for (const c of S0.k === 'branch' ? ['a', 'b'] : ['a']) { const S = S0.k === 'branch' ? S0[c] : S0; if (S.k !== 'cook') continue; tried++;
    const R = rig(), I = ISL[Q.island]; R.quests.data().a[Q.id] = { s: i, c, n: 0, day: 1 }; R.at(I.x, I.z, 'land'); if (S.take) for (const [good, n] of S.take.cargo || []) R.economy.addCargo(good, n); if (S.take) for (const [id, n] of Object.entries(S.take.pantry || {})) R.state.g.cook.pantry[id] = n; R.tick(1);
    ok(`${Q.id}: the cook is told which fish`, R.state.questCook(S.where[0]) === S.sp, R.state.questCook(S.where[0])); ok(`${Q.id}: and not elsewhere`, R.state.questCook('nowhere') === '');
    for (const r of RECIPES_ALL.filter((r) => S.where.includes(r.where) && fishFit(r, fish(S.sp)) > 0)) for (const o of ['yellowtail', 'lionfish', 'mutton', 'sergeant', 'greysnapper'].filter((o) => o !== S.sp)) { const A = fish(S.sp), B = fish(o), fresh = (f) => (f === B ? 1 : 0.4), p = pickFish(r, [B, A], fresh, S.sp); ok(`${Q.id}: ${r.id} takes it`, p && p.a === A); }
  } });
  ok('some quests cook', tried >= 3, String(tried)); }
console.log(`${n - bad} of ${n} checks`); if (bad) process.exit(1); console.log('ALL PASS');
