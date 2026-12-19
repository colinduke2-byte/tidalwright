// Workshop crafting and the dive lamps (agent workshop, Phase 7). No browser:
//   node --import ./tests/zone/on-index.mjs tests/craft/recipes.mjs      (or plain node: it resolves 'three' itself)
// Checks the tables (every recipe makes something the game already has, from known materials, cheaper than buying it,
// in sentence case), the stores (stock, beach pocket, kitchen goods, the Key's store; cheapest first, never below zero),
// the rules (workshop step, limits, already owned), the save (old and damaged saves), the lamps' table and save, and
// randomised property checks (crafting never creates or loses materials other than the recipe's own).
import { register } from 'node:module';
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s, c, n) { if (s === 'three') return { url: ${JSON.stringify(new URL('../../vendor/three.module.js', import.meta.url).href)}, shortCircuit: true }; return n(s, c); }`));
const C = await import('../../crafting.js');
const D = await import('../../divelights.js');
const T = await import('../../tackle.js');
const F = await import('../../fly-rules.js');
const A = await import('../../activities.js');
const H = await import('../../home.js');
const { RECIPES, RECIPE_BY, MATS, MAT_IDS, GROUPS, LIMITS } = C;

let fails = 0, passes = 0;
const ok = (c, msg, v = '') => { if (c) passes++; else fails++; if (!c || process.env.V) console.log(`${c ? 'PASS' : 'FAIL'} ${msg}${v !== '' ? ' : ' + JSON.stringify(v) : ''}`); };
let seed = 4242; const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
const fresh = () => ({ day: 3, money: 0, home: H.defaultHome(), activities: A.defaults(), cook: { goods: {} }, tackle: T.normalizeTackle({}), fly: F.normalizeFly({}) });
const rich = () => { const g = fresh(); for (const m of MAT_IDS) { if (MATS[m].sold) (g.craft ??= C.defaultCraft()).stock[m] = 500; } for (const k of H.MATERIAL_IDS) g.home.mat[k] = 500; g.cook.goods = { oil: 50, leather: 50, shell: 50, bone: 50 }; g.activities.pocket = { bluebottlelip: 5, brownseaglass: 5 }; return g; };
const total = (g, m) => C.have(g, m);

// ---- 1. the tables
ok(RECIPES.length >= 20, 'at least twenty recipes', RECIPES.length);
for (const [grp] of GROUPS) ok(RECIPES.some((r) => r.group === grp), `the ${grp} shelf has recipes`);
ok(new Set(RECIPES.map((r) => r.id)).size === RECIPES.length, 'recipe ids are unique');
const SPEAR_TIPS = ['flopper', 'paralyser', 'slip'];   // spear.js TIPS (spear.js needs a browser to import)
for (const R of RECIPES) {
  ok(/^[A-Z][a-z' -]+$/.test(R.name), `${R.id}: name in sentence case`, R.name);
  ok([1, 2, 3].includes(R.lv), `${R.id}: needs a workshop step 1 to 3`);
  ok(Object.keys(R.mats).length > 0 && Object.entries(R.mats).every(([m, n]) => MATS[m] && Number.isInteger(n) && n > 0), `${R.id}: whole units of known materials`, R.mats);
  const G = R.gives, okTarget = G.to === 'tackle' ? !!T.TACKLE_BY[G.id] && T.isLineItem(T.TACKLE_BY[G.id]) : G.to === 'fly' ? !!F.FLY_BY[G.id] : G.to === 'net' ? !!T.NET_BY[G.id]
    : G.to === 'landing' ? G.id === 'net-boat' && T.GEAR.some((x) => x.id === 'net-boat') : G.to === 'pot' ? true : G.to === 'tip' ? SPEAR_TIPS.includes(G.id) && G.id !== 'flopper' : G.to === 'liftbag' ? true : G.to === 'lamp' ? !!D.LAMP_BY[G.id] : false;
  ok(okTarget, `${R.id}: makes something the game already has (${G.to} ${G.id})`);
  const v = C.matValue(R), p = C.shopPrice(R);
  ok(p > 0 && v < p, `${R.id}: the materials (${v} coins) are worth less than buying it (${p} coins)`);
  ok(v >= p * 0.15, `${R.id}: but not next to nothing (${v} of ${p})`);
  ok(/^[A-Z].*\.$/.test(C.givesText(R)), `${R.id}: says where it goes, as a sentence`, C.givesText(R));
  if (R.make) ok(/^[A-Z].*\.$/.test(R.make) && /^[A-Z].*\.$/.test(R.use), `${R.id}: make and use lines are sentences`);
}
for (const m of MAT_IDS) {
  const M = MATS[m];
  ok(/^[A-Z][a-z ]+$/.test(M.name) && /^[A-Z].*\.$/.test(M.from), `${m}: name and where it comes from`);
  ok(M.value > 0 && (M.sold == null || (M.sold > 0 && M.lot > 0)), `${m}: value and price`);
  ok(M.sold || M.key || M.pocket || M.goods, `${m}: can be bought, found, caught or taken from the Key`);
  for (const id of M.pocket || []) ok(A.FIND[id] && A.FIND[id].rarity !== 'rare', `${m}: beach find ${id} exists and is not a rare find`);
  for (const id of M.key || []) ok(H.MATERIALS[id], `${m}: Key material ${id} exists`);
  if (M.goods) ok(['oil', 'leather', 'shell', 'bone', 'compost'].includes(M.goods), `${m}: kitchen good ${M.goods}`);
  ok(RECIPES.some((r) => r.mats[m]), `${m}: some recipe uses it`);
}
// every draft section has its gear: lures, flies, three nets, three pots, two tips, the lift bag, four lamps
for (const id of ['brass-spoon', 'wooden-popper', 'shrimp-fly', 'crab-fly', 'tarpon-streamer', 'cast-net', 'crab-pot', 'lobster-pot', 'cane-trap', 'three-prong', 'slip-tip', 'lift-bag', 'lamp-wide', 'lamp-long', 'lamp-blue', 'lamp-head']) ok(RECIPE_BY[id], `draft item ${id} is on the bench`);
ok(Object.keys(C.LEFT_OUT).length && Object.values(C.LEFT_OUT).every((t) => /^[A-Z].*\.$/.test(t)), 'the draft items left out say why');
ok(C.TIPS.length === 10 && C.tipOf(0) === C.TIPS[0] && C.tipOf(13) === C.TIPS[3] && C.tipOf(-1) === C.TIPS[9], 'ten workshop tips, one a day');

// ---- 2. the stores
{ const g = fresh(); g.craft = { stock: { cork: 1 } }; g.activities.pocket = { corknetfloat: 2, cuttlebone: 1, cockleshell: 1 }; g.cook.goods = { bone: 2, shell: 1 }; g.home.mat = { iron: 4, timber: 2, driftwood: 3 };
  ok(total(g, 'cork') === 3 && total(g, 'bone') === 3 && total(g, 'shell') === 2 && total(g, 'iron') === 4 && total(g, 'wood') === 5, 'have() adds every store', { cork: total(g, 'cork'), bone: total(g, 'bone'), wood: total(g, 'wood') });
  ok(C.take(g, 'cork', 2) && g.craft.stock.cork === undefined && g.activities.pocket.corknetfloat === 1, 'bench stock goes first, then the beach pocket', [g.craft.stock, g.activities.pocket]);
  ok(C.take(g, 'bone', 2) && !g.activities.pocket.cuttlebone && g.cook.goods.bone === 1, 'beach finds before the kitchen goods', g.cook.goods);
  ok(C.take(g, 'wood', 4) && g.home.mat.timber === 0 && g.home.mat.driftwood === 1, 'the Key\'s timber before its driftwood', g.home.mat);
  const before = JSON.stringify(g); ok(!C.take(g, 'iron', 5) && JSON.stringify(g) === before, 'taking more than there is takes nothing');
  ok(C.have({}, 'iron') === 0 && C.have(fresh(), 'nope') === 0, 'an empty save has nothing'); }
{ const g = fresh(); g.activities.pocket = { brassreelspool: 3, gianttritonshell: 2 };
  ok(C.have(g, 'brass') === 0 && C.have(g, 'shell') === 0, 'rare finds are never used up as material'); }

// ---- 3. the rules
{ const g = rich();
  ok(!C.check(g, RECIPE_BY['brass-spoon'], { level: 0 }).ok && /Build the workshop/.test(C.check(g, RECIPE_BY['brass-spoon'], { level: 0 }).reason), 'nothing is made before the workshop stands');
  const r = C.check(g, RECIPE_BY['slip-tip'], { level: 2 }); ok(!r.ok && /needs the fitting workshop\. Your workshop is the tool shop/.test(r.reason), 'the workshop step is named', r.reason);
  const e = fresh(); const r2 = C.check(e, RECIPE_BY['brass-spoon'], { level: 3 }); ok(!r2.ok && /Not enough materials: brass 0 of 1, ironwork 0 of 1/.test(r2.reason) && r2.missing.length === 2, 'missing materials are named with counts', r2.reason);
  // tackle
  const a = C.craft(g, 'brass-spoon', { level: 1 }); ok(a.ok && g.tackle.n.spoon === 1 && g.tackle.own.includes('spoon') && /1 spoon in the tackle box/.test(a.text), 'a brass spoon goes in the tackle box as a spoon', a.text);
  C.craft(g, 'brass-spoon', { level: 1 }); ok(g.tackle.n.spoon === 2, 'a second one adds to the count');
  ok(T.tackleOk(g.tackle) && T.normalizeTackle(JSON.parse(JSON.stringify(g.tackle))).n.spoon === 2, 'the tackle record stays valid');
  // flies
  const f = C.craft(g, 'crab-fly', { level: 1 }); ok(f.ok && g.fly.n['fly-crab'] === 2 && g.fly.cur === 'fly-crab' && /2 wool crab flies/.test(f.text), 'a wool crab fly ties two into the fly box', f.text);
  ok(F.normalizeFly(JSON.parse(JSON.stringify(g.fly))).n['fly-crab'] === 2, 'the fly record stays valid');
  // nets
  ok(C.craft(g, 'cast-net', { level: 1 }).ok && T.gearOf(g.tackle)['cast-net'] === true, 'the cast net goes in the net gear');
  const n2 = C.craft(g, 'cast-net', { level: 1 }); ok(!n2.ok && /already have a cast net/.test(n2.text), 'a second cast net is refused', n2.text);
  ok(C.craft(g, 'ash-net', { level: 2 }).ok && g.tackle.gear.net === 2 && !C.craft(g, 'ash-net', { level: 2 }).ok, 'the ash hand net is the boat net, once');
  ok(T.normalizeTackle(JSON.parse(JSON.stringify(g.tackle))).gear['cast-net'] === true, 'the nets survive a save round trip');
  // pots
  const p0 = g.activities.potsOwned; let made = 0; for (let i = 0; i < 10; i++) if (C.craft(g, i % 2 ? 'crab-pot' : 'cane-trap', { level: 2 }).ok) made++;
  ok(g.activities.potsOwned === LIMITS.potMax && made === LIMITS.potMax - p0, 'pots are made up to the most you can own', [p0, made, g.activities.potsOwned]);
  ok(/as many as you can look after/.test(C.craft(g, 'lobster-pot', { level: 2 }).text), 'then the reason is given');
  ok(A.ensure(JSON.parse(JSON.stringify(g))).potsOwned === LIMITS.potMax, 'activities keeps the crafted pots');
  // spear tips
  ok(C.craft(g, 'three-prong', { level: 2 }).ok && g.spearKit.tips.paralyser === 1 && g.spearKit.tips.flopper === 1, 'the three-prong tip is the paralyser');
  ok(!C.craft(g, 'three-prong', { level: 2 }).ok, 'only one of each tip');
  // lift bags
  for (let i = 0; i < 5; i++) C.craft(g, 'lift-bag', { level: 2 });
  ok(g.wrecks.bags === LIMITS.liftBags, 'lift bags up to the most you can carry', g.wrecks.bags);
  ok(!C.craft(g, 'lift-bag', { level: 2, lim: { potMax: 4, liftBags: 3 } }).ok && C.craft(g, 'lift-bag', { level: 2, lim: { potMax: 4, liftBags: 4 } }).ok, 'the live limit is used when given');
  // lamps
  const l1 = C.craft(g, 'lamp-blue', { level: 3 }); ok(l1.ok && g.lamps.own.blue === 1 && g.lamps.cur === 'blue', 'the blue lamp is made and carried', l1.text);
  ok(g.activities.pocket.bluebottlelip === 4 && g.activities.pocket.brownseaglass === 4, 'it uses a blue bottle lip and brown sea glass from the beach', g.activities.pocket);
  ok(!C.craft(g, 'lamp-blue', { level: 3 }).ok, 'only one of each lamp');
  ok(C.craft(g, 'lamp-head', { level: 2 }).ok && g.lamps.own.head && g.lamps.cur === 'blue', 'the head lamp does not replace the hand lamp');
  ok(g.craft.made['brass-spoon'] === 2 && g.craft.made['lamp-blue'] === 1, 'the bench counts what was made', g.craft.made);
}
// ordering supplies
{ const g = fresh(); g.money = 25;
  const r = C.order(g, 'cork', g.money); ok(r.ok && r.coins === 12 && g.craft.stock.cork === 4, 'four cork for 12 coins', r);
  ok(!C.order(g, 'iron', 1000).ok, 'ironwork is not sold at the bench (it is the Key\'s store)');
  const r2 = C.order(g, 'cloth', 5); ok(!r2.ok && /costs 12 coins and you have 5|cost 12 coins and you have 5/.test(r2.text), 'not enough money is named', r2.text);
  const r3 = C.order(g, 'thread', 100, (m, b) => b * 3); ok(r3.coins === 30, 'a price source changes the price', r3.coins); }

// ---- 4. the save
{ const g = {}; const c = C.normalizeCraft(g); ok(c.v === 1 && JSON.stringify(c.stock) === '{}' && JSON.stringify(c.made) === '{}', 'a new save gets an empty bench');
  const g2 = { craft: { stock: { cork: 3, gold: 9, lead: -2, wool: 2.7 }, made: { 'brass-spoon': 2, nothing: 1 } } }; C.normalizeCraft(g2);
  ok(JSON.stringify(g2.craft.stock) === '{"cork":3,"wool":2}' && JSON.stringify(g2.craft.made) === '{"brass-spoon":2}', 'a damaged save is cleaned', g2.craft);
  const g3 = { craft: 'junk' }; C.normalizeCraft(g3); ok(typeof g3.craft === 'object' && g3.craft.stock, 'a junk record is replaced'); }

// ---- 5. the lamps
{ ok(D.LAMPS.length === 4 && D.HAND_IDS.join() === 'wide,long,blue' && !D.LAMP_BY.head.hand, 'three hand lamps and a head lamp');
  ok(D.LAMP_BY.wide.price === 420 && D.LAMP_BY.long.price === 1480 && D.LAMP_BY.blue.price === 2750 && D.LAMP_BY.head.price === 360, 'the draft\'s prices (Phase 14, D-02: the head lamp is 360, was 960)');
  for (const L of D.LAMPS) ok(/^[A-Z][a-z -]+$/.test(L.name) && [L.works, L.better, L.drawback].every((t) => /^[A-Z].*\.$/.test(t)), `${L.id}: sentence-case name and lines`);
  const w = D.beamOf('wide'), l = D.beamOf('long'), b = D.beamOf('blue');
  ok(w.cos < Math.cos(D.STD.cone) && l.cos > Math.cos(D.STD.cone), 'the wide lamp is wider and the long-throw lamp narrower than the dive light');
  ok(l.reach > D.STD.reach && l.beam > D.STD.beam && w.reach < D.STD.reach, 'the long-throw lamp reaches furthest, the wide one less far');
  ok(b.fl === 1 && w.fl === 0 && l.fl === 0 && b.col[2] > b.col[0] * 3 && (b.col[0] + b.col[1] + b.col[2]) < (w.col[0] + w.col[1] + w.col[2]), 'only the blue lamp fluoresces, and it is blue and dimmer');
  ok(D.beamOf('head') === null && D.beamOf('std') === null && D.beamOf('x') === null, 'no hand beam for the head lamp or the plain dive light');
  for (const id of D.HAND_IDS) { const B = D.beamOf(id); ok(B.max >= Math.acos(B.cos) - 1e-9 && B.core < B.max && B.beam > 0 && B.reach > 0, `${id}: the beam mesh bounds the lit cone`); }
  const g = {}; const L = D.normalizeLamps(g); ok(L.cur === null && JSON.stringify(L.own) === '{}', 'a new save has no lamps');
  ok(D.handChoices(g, true).join() === 'std' && D.nextHand(g, false) === null, 'with only the dive light there is one choice');
  const r = D.buyLamp(g, 'long', 2000); ok(r.ok && r.coins === 1480 && g.lamps.cur === 'long', 'buying the long-throw lamp carries it', r);
  ok(!D.buyLamp(g, 'long', 9999).ok && !D.buyLamp(g, 'wide', 100).ok && /costs 420 coins and you have 100/.test(D.buyLamp(g, 'wide', 100).text), 'no second lamp, and no lamp without the coins');
  D.buyLamp(g, 'wide', 9999); D.buyLamp(g, 'head', 9999);
  ok(D.handChoices(g, true).join() === 'std,wide,long' && g.lamps.cur === 'wide', 'buying a hand lamp carries it; the head lamp is not a hand choice', [D.handChoices(g, true), g.lamps.cur]);
  const seq = []; for (let i = 0; i < 4; i++) { g.lamps.cur = D.nextHand(g, true); seq.push(g.lamps.cur); }
  ok(seq.join() === 'long,std,wide,long', 'Shift and L goes round the hand lamps', seq);
  g.lamps.cur = 'std'; D.normalizeLamps(g); ok(g.lamps.cur === 'std', 'carrying the plain dive light is kept in the save');
  const g2 = { lamps: { own: { blue: 1, sun: 1, wide: 0 }, cur: 'sun' } }; D.normalizeLamps(g2); ok(JSON.stringify(g2.lamps.own) === '{"blue":1}' && g2.lamps.cur === 'blue', 'a damaged lamp save is cleaned', g2.lamps);
  const g3 = { lamps: { own: { head: 1 }, cur: 'head' } }; D.normalizeLamps(g3); ok(g3.lamps.cur === null, 'the head lamp is never the hand lamp'); }

// ---- 6. property checks: crafting moves exactly the recipe's materials, never below zero, and fails without side effects
{ let bad = 0, n = 0;
  for (let k = 0; k < 400; k++) {
    const g = fresh(); g.craft = C.defaultCraft();
    for (const m of MAT_IDS) if (MATS[m].sold && rnd() < 0.7) g.craft.stock[m] = Math.floor(rnd() * 12);
    for (const id of H.MATERIAL_IDS) if (rnd() < 0.7) g.home.mat[id] = Math.floor(rnd() * 12);
    for (const id of ['corknetfloat', 'leadsinker', 'brassswivel', 'cockleshell', 'cuttlebone', 'cedarslat', 'bluebottlelip', 'brownseaglass']) if (rnd() < 0.5) g.activities.pocket[id] = Math.floor(rnd() * 4);
    for (const id of ['oil', 'leather', 'shell', 'bone']) if (rnd() < 0.5) g.cook.goods[id] = Math.floor(rnd() * 4);
    const R = RECIPES[Math.floor(rnd() * RECIPES.length)], lv = 1 + Math.floor(rnd() * 3);
    const before = Object.fromEntries(MAT_IDS.map((m) => [m, C.have(g, m)])), snap = JSON.stringify(g);
    const r = C.craft(g, R.id, { level: lv });
    const after = Object.fromEntries(MAT_IDS.map((m) => [m, C.have(g, m)]));
    n++;
    if (r.ok) { for (const m of MAT_IDS) if (after[m] !== before[m] - (R.mats[m] || 0)) bad++; }
    else if (JSON.stringify(g) !== snap) bad++;
    const neg = JSON.stringify([g.craft.stock, g.home.mat, g.activities.pocket, g.cook.goods]).match(/:-\d/); if (neg) bad++;
  }
  ok(bad === 0, `400 random crafts move exactly the recipe's materials (${n} tried)`, bad); }

console.log(`${fails ? 'FAIL' : 'ALL PASS'}: ${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
