// Driftwood Key building rules and the save (agent home). No browser:
//   node --import ./tests/zone/on-index.mjs tests/home/rules.mjs      (or plain node: it resolves 'three' itself)
// Checks the data tables, the build rules (order, cost, prerequisites, the third step is the last), the save migration
// (old saves, damaged saves, round trips), gathering yields, the garden, the trophy record, and the layout facts
// (smokehouse downwind of the house, the jetty and boat shed on the sheltered side). Includes randomised property checks.
import { register } from 'node:module';
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s, c, n) { if (s === 'three') return { url: ${JSON.stringify(new URL('../../vendor/three.module.js', import.meta.url).href)}, shortCircuit: true }; return n(s, c); }`));
const M = await import('../../home.js');
const { BUILDINGS, IDS, MATERIALS, MATERIAL_IDS, PLOTS, CAPACITY, CROPS, JOBS, GATHER } = M;

let fails = 0, passes = 0;
const ok = (c, msg, v = '') => { if (c) passes++; else fails++; if (!c || process.env.V) console.log(`${c ? 'PASS' : 'FAIL'} ${msg}${v !== '' ? ' : ' + JSON.stringify(v) : ''}`); };
let seed = 12345; const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
const rich = () => { const h = M.defaultHome(); h.claimed = true; for (const m of MATERIAL_IDS) h.mat[m] = 100000; return h; };

// ---- 1. the tables
ok(IDS.length === 12, 'twelve buildings', IDS);
for (const id of ['house', 'smokehouse', 'workshop', 'boatshed', 'docks', 'garden', 'aquarium', 'carepen', 'trophy', 'lookout', 'icehouse', 'netloft']) ok(BUILDINGS[id], `building ${id} exists`);
for (const id of IDS) {
  const B = BUILDINGS[id];
  ok(B.levels.length === 3, `${id} has three steps`);
  ok(B.levels.every((L, i) => i === 0 || L.coins > B.levels[i - 1].coins), `${id} steps cost more each time`);
  ok(B.levels.every((L) => Number.isInteger(L.coins) && L.coins > 0 && Object.keys(L.mats).length && Object.entries(L.mats).every(([m, n]) => MATERIALS[m] && Number.isInteger(n) && n > 0)), `${id} costs are whole coins and known materials`);
  ok(B.levels.every((L) => L.name && /^[A-Z][a-z' -]+$/.test(L.name) && /^[A-Z].*\.$/.test(L.text)), `${id} names in sentence case, texts are sentences`);
  ok(B.levels.every((L) => Object.keys(L.needs || {}).every((k) => BUILDINGS[k] && k !== id)), `${id} prerequisites name other buildings`);
  ok(PLOTS[id] && Number.isFinite(PLOTS[id].x) && Number.isFinite(PLOTS[id].ry) && PLOTS[id].w > 0, `${id} has a plot`);
  ok(CAPACITY[id] && Object.values(CAPACITY[id]).every((a) => a.length === 3), `${id} has capacity for each step`);
}
ok(BUILDINGS.house.levels.map((L) => L.coins)[0] === 1200 && BUILDINGS.docks.levels[0].coins === 600 && BUILDINGS.boatshed.levels[0].coins === 3500 && BUILDINGS.garden.levels[0].coins === 250, 'first-step coins follow PROGRESSION 3.3');
ok(MATERIAL_IDS.every((m) => MATERIALS[m].from && (MATERIALS[m].price == null || MATERIALS[m].price > 0 && MATERIALS[m].lot > 0)), 'every material says where it comes from');
ok(MATERIAL_IDS.every((m) => MATERIALS[m].price || GATHER[m] || GATHER.salvage[m]), 'every material can be bought, gathered or salvaged');
ok(JOBS.every((j) => BUILDINGS[j.building] && j.slots.length === 3), 'jobs belong to buildings');
ok(CROPS.every((c) => c.level >= 1 && c.level <= 3 && c.perDay > 0 && c.cap >= c.perDay), 'crops have a level, a daily yield and a cap');
// prerequisites can always be met: building everything in some order reaches level 3 everywhere
{ const h = rich(); let progress = true, rounds = 0;
  while (progress && rounds++ < 50) { progress = false; for (const id of IDS) if (M.checkBuild(h, id, 1e9).ok) { M.applyBuild(h, id, 1e9); progress = true; } }
  ok(IDS.every((id) => M.levelOf(h, id) === 3), 'every building can reach its third step', h.lv); }

// ---- 2. the build rules
{ const h = M.defaultHome();
  const c = M.checkBuild(h, 'house', 1e9); ok(!c.ok && /Claim Driftwood Key/.test(c.reason), 'nothing is built before the Key is claimed', c.reason);
  h.claimed = true;
  const c2 = M.checkBuild(h, 'house', 1e9); ok(!c2.ok && /Not enough materials: driftwood 0 of 10/.test(c2.reason), 'missing materials are named', c2.reason);
  h.mat = { driftwood: 10, thatch: 12, rope: 4 };
  const c3 = M.checkBuild(h, 'house', 100); ok(!c3.ok && /costs 1200 coins and you have 100/.test(c3.reason), 'missing money is named', c3.reason);
  const c4 = M.checkBuild(h, 'smokehouse', 1e9); ok(!c4.ok && /Build the shore hut first/.test(c4.reason), 'prerequisite named first', c4.reason);
  const r = M.applyBuild(h, 'house', 5000); ok(r.ok && r.level === 1 && r.coins === 1200, 'house first step paid', r);
  ok(Object.keys(h.mat).length === 0, 'materials spent exactly', h.mat);
  const r2 = M.applyBuild(h, 'house', 5000); ok(!r2.ok && M.levelOf(h, 'house') === 1, 'a failed build changes nothing');
  for (let i = 0; i < 3; i++) M.applyBuild(h, 'workshop', 0, true);
  M.applyBuild(h, 'house', 0, true); M.applyBuild(h, 'house', 0, true);
  const c5 = M.checkBuild(h, 'house', 1e9); ok(!c5.ok && c5.level === 3 && /finest/.test(c5.reason), 'the third step is the last', c5.reason);
  ok(!M.applyBuild(h, 'house', 0, true).ok && M.levelOf(h, 'house') === 3, 'no fourth step even for free');
  ok(!M.checkBuild(h, 'castle', 1e9).ok, 'unknown building refused');
}
// property: random play never makes a level skip, money or materials go negative, or materials appear from nowhere
for (let trial = 0; trial < 300; trial++) {
  const h = M.defaultHome(); h.claimed = true; let money = Math.floor(rnd() * 40000);
  for (const m of MATERIAL_IDS) if (rnd() < 0.7) h.mat[m] = 1 + Math.floor(rnd() * 200);
  let good = true;
  for (let k = 0; k < 40; k++) {
    const id = IDS[Math.floor(rnd() * IDS.length)], before = JSON.stringify(h), lv = M.levelOf(h, id), c = M.checkBuild(h, id, money);
    const matsBefore = { ...h.mat }, r = M.applyBuild(h, id, money);
    if (r.ok !== c.ok) good = false;
    if (r.ok) {
      money -= r.coins; if (money < 0 || M.levelOf(h, id) !== lv + 1) good = false;
      const cost = M.costOf(id, lv + 1); for (const m of MATERIAL_IDS) if ((h.mat[m] | 0) !== (matsBefore[m] | 0) - (cost.mats[m] | 0)) good = false;
      for (const k2 in BUILDINGS[id].levels[lv].needs || {}) if (M.levelOf(h, k2) < BUILDINGS[id].levels[lv].needs[k2]) good = false;
    } else if (JSON.stringify(h) !== before) good = false;
    if (Object.values(h.mat).some((n) => !(n > 0))) good = false;
  }
  if (!good) { ok(false, 'random build sequence keeps the rules', trial); break; }
  if (trial === 299) ok(true, 'random build sequences keep the rules (300 runs)');   // lint-allow always-true: a property loop reports ok(false) on the first violation, this row is its pass
}

// ---- 3. the save
{ const d = M.migrateHome(undefined); ok(JSON.stringify(d) === JSON.stringify(M.defaultHome()), 'an old save with no home gets the defaults');
  ok(JSON.stringify(M.migrateHome({})) === JSON.stringify(M.defaultHome()), 'an empty home gets the defaults');
  const junk = M.migrateHome({ claimed: 1, lv: { house: 9, smokehouse: -2, castle: 3, garden: 2.4, docks: 'x' }, mat: { timber: -5, stone: 12.6, gold: 3 }, crops: { herbs: 999, mint: -1 }, trophies: [null, { speciesId: 'tuna', kg: 'heavy' }, { speciesId: 'bass', name: 'Sea bass', kg: 4.2, len: 0.7, day: 3 }], taken: { day: 4, ids: ['stone-1', 7] } });
  ok(junk.claimed === true && junk.lv.house === 3 && !('smokehouse' in junk.lv) && !('castle' in junk.lv) && junk.lv.garden === 2 && !('docks' in junk.lv), 'damaged levels are clamped or dropped', junk.lv);
  ok(!('timber' in junk.mat) && junk.mat.stone === 13 && !('gold' in junk.mat), 'damaged materials are cleaned', junk.mat);
  ok(junk.crops.herbs === CROPS.find((c) => c.id === 'herbs').cap && !('mint' in junk.crops), 'crops are capped', junk.crops);
  ok(junk.trophies.length === 1 && junk.trophies[0].speciesId === 'bass', 'bad trophies are dropped', junk.trophies);
  ok(junk.taken.ids.length === 1, 'gather record cleaned', junk.taken);
  ok(Object.keys(M.migrateHome({ claimed: false, lv: { house: 2 } }).lv).length === 0, 'nothing stands on an unclaimed Key');
  // round trip through JSON, as the save does, for random homes
  let rt = true;
  for (let i = 0; i < 200; i++) {
    const h = M.defaultHome(); h.claimed = rnd() < 0.8; h.claimDay = Math.floor(rnd() * 50);
    if (h.claimed) for (const id of IDS) if (rnd() < 0.5) h.lv[id] = 1 + Math.floor(rnd() * 3);
    for (const m of MATERIAL_IDS) if (rnd() < 0.5) h.mat[m] = 1 + Math.floor(rnd() * 500);
    for (const c of CROPS) if (rnd() < 0.3) h.crops[c.id] = 1 + Math.floor(rnd() * c.cap);
    for (let k = 0; k < 5; k++) M.addTrophy(h, { speciesId: 's' + Math.floor(rnd() * 4), name: 'Fish', weight: rnd() * 40, length: rnd() * 2, caughtDay: k });
    const back = M.migrateHome(JSON.parse(JSON.stringify(h)));
    if (JSON.stringify(back) !== JSON.stringify(h)) { rt = false; console.log(JSON.stringify(h), JSON.stringify(back)); break; }
    if (JSON.stringify(M.migrateHome(back)) !== JSON.stringify(back)) { rt = false; break; }
  }
  ok(rt, 'save round trip keeps every home exactly, and migrating twice changes nothing (200 random homes)');
}

// ---- 4. gathering, the garden, trophies
{ let inRange = true, same = true;
  for (const k of ['driftwood', 'stone', 'thatch']) for (let i = 0; i < GATHER[k].spots; i++) for (let d = 1; d < 60; d++) {
    const n = M.gatherYield(k, i, d); if (!(Number.isInteger(n) && n >= GATHER[k].yield[0] && n <= GATHER[k].yield[1])) inRange = false; if (n !== M.gatherYield(k, i, d)) same = false; }
  ok(inRange && same, 'gather yields are whole, in range and the same for everyone on a day'); }
{ const h = M.defaultHome(); h.claimed = true; h.cropDay = 1;
  ok(!M.growCrops(h, 3) && Object.keys(h.crops).length === 0, 'no garden, no crops');
  h.lv.garden = 1; h.cropDay = 3;
  ok(M.growCrops(h, 4) && h.crops.herbs === 3 && h.crops.onion === 2 && !h.crops.tomato, 'kitchen beds grow herbs and onions', h.crops);
  ok(!M.growCrops(h, 4), 'once a day only');
  M.growCrops(h, 40); ok(CROPS.filter((c) => c.level === 1).every((c) => h.crops[c.id] === c.cap), 'crops stop at the cap', h.crops);
  h.lv.garden = 3; M.growCrops(h, 41); ok(h.crops.lime === 3 && h.crops.tomato === 2, 'orchard garden adds fruit', h.crops);
  ok(M.cropsAt(1).length === 4 && M.cropsAt(3).length === CROPS.length, 'crops by level'); }
{ const h = M.defaultHome();
  ok(M.addTrophy(h, { speciesId: 'grouper', name: 'Grouper', weight: 12.3, length: 0.9, caughtDay: 3 }), 'first grouper mounted');
  ok(!M.addTrophy(h, { speciesId: 'grouper', name: 'Grouper', weight: 11, length: 0.85, caughtDay: 4 }), 'a smaller grouper is not');
  ok(M.addTrophy(h, { speciesId: 'grouper', name: 'Grouper', weight: 20.5, length: 1.1, caughtDay: 5 }) && h.trophies.length === 1 && h.trophies[0].kg === 20.5 && h.trophies[0].day === 5, 'a bigger grouper replaces it');
  ok(!M.addTrophy(h, { speciesId: 'boot', loot: true, weight: 1 }), 'loot is not a trophy');
  M.addTrophy(h, { speciesId: 'tuna', name: 'Tuna', weight: 60, length: 1.6, caughtDay: 6 });
  ok(h.trophies[0].speciesId === 'tuna', 'heaviest first', h.trophies.map((t) => t.speciesId));
  ok(M.plaque(h.trophies[1]) === 'Grouper: 110 cm, 20.5 kg. Caught on day 5.', 'plaque gives size, weight and date', M.plaque(h.trophies[1]));
  for (let i = 0; i < 40; i++) M.addTrophy(h, { speciesId: 'sp' + i, name: 'Fish', weight: 0.5 + i, length: 0.4, caughtDay: 7 });
  ok(h.trophies.length === M.TROPHY_KEEP && h.trophies.every((t, i) => i === 0 || h.trophies[i - 1].kg >= t.kg), 'the record keeps the heaviest, in order'); }

// ---- 5. the layout facts (the browser test checks the terrain under each plot)
{ const F = M.layoutFacts();
  ok(F.smokeDownwind > 0.9 && F.smokeGap > 15, 'the smokehouse stands downwind of the house, well apart', F);
  ok(F.docksLee > 0.6 && F.boatshedLee > 0.6, 'the jetty and boat shed are on the sheltered (downwind) side', F);
  ok(F.jettyHeadingDownwind > 0.9, 'the jetty runs out into the lee, not into the wind', F);
  ok(F.lookoutR < 6, 'the lookout stands on the summit', F);
  let apart = true; for (const a of IDS) for (const b of IDS) if (a < b) { const d = Math.hypot(PLOTS[a].x - PLOTS[b].x, PLOTS[a].z - PLOTS[b].z); if (d < (Math.hypot(PLOTS[a].w, PLOTS[a].d) + Math.hypot(PLOTS[b].w, PLOTS[b].d)) / 2 * 0.9) { apart = false; console.log('close', a, b, d); } }
  ok(apart, 'the plots do not overlap'); }

console.log(`${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
