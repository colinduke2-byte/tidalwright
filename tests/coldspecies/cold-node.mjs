// Node check: cold-water species live only in the cold kelp water round Stillwater Rock (Phase 9; Colin, 14 December 2026:
// "the kelp and cold water animals should only be in the cold regions", and "Lobster has a warm and cold water variant, the
// cold species should be limited to the cold regions"). No browser.
// Run from the repo root: node --import ./tests/zone/on-index.mjs tests/coldspecies/cold-node.mjs
//   1. every cold-water species in COLD lives only in the kelp zone; the warm lobster (Caribbean spiny) lives outside it
//   2. the rod, the spear and the pots in the warm sea never meet a cold-water species; the kelp pots catch the American lobster
//   3. warm-sea requests ask for warm-water catches (Demelza's small mackerel, the Gullhaven posters, salt mackerel)
//   4. the lost pots in the kelp hold the cold lobster; old saves still load (ids unchanged, loot priced by its id)
import { readFileSync } from 'node:fs';
const { default: SPECIES } = await import('../../species/index.js');
const A = await import('../../activities.js');
const V = await import('../../villagers.js');
const K = await import('../../cooking.js');
const { KELP_LOOT } = await import('../../kelpforest.js');
const { LOOT_PRICES } = await import('../../catch.js');
let bad = 0; const fail = (m) => { bad++; process.exitCode = 1; console.log('FAIL', m); };
const pass = (m) => console.log('PASS', m);
const by = new Map(SPECIES.map((s) => [s.id, s]));

// Cold or cool-temperate coastal animals that never reach tropical seas (moved here from the open sea, flats, reef, wreck and
// deep zones), plus those that already lived only in the kelp. Deep-sea fish stay in the deep: the deep is cold in every ocean.
export const COLD = ['atlmackerel', 'herring', 'jackmackerel', 'lionsmane', 'dungeness', 'bluemussel', 'pacificoyster', 'bayscallop',
  'cuttlefish', 'europeanbass', 'americanlobster', 'giantpacificoctopus', 'leopardshark', 'thornback', 'electricray', 'conger',
  'graywhale', 'porpoise', 'elephantseal', 'midshipman', 'searobin', 'stargazer', 'californiahalibut', 'commonsole', 'starryflounder',
  'hornshark', 'seal', 'sealion', 'seaotter', 'atlanticcod', 'pollack', 'ballanwrasse', 'lingcod', 'cabezon', 'kelpgreenling',
  'copperrockfish', 'bluerockfish', 'vermilionrockfish', 'yelloweye', 'redabalone', 'redurchin', 'purpleurchin', 'ochrestar'];
const COLD_SET = new Set(COLD);

// 1. zones
{
  let n = 0;
  for (const id of COLD) {
    const s = by.get(id); if (!s) { fail(`species ${id} missing`); continue; }
    if ((s.zones || []).length !== 1 || s.zones[0] !== 'kelp') fail(`${id} lives outside the kelp water: ${s.zones}`); else n++;
    if (s.beh && s.beh.site) fail(`${id} is tied to ${s.beh.site} sites outside the kelp water`);
  }
  if (n === COLD.length) pass(`${n} cold-water species live only in the kelp water`);
  const warm = by.get('spinylobster'), cold = by.get('americanlobster');
  if (!warm || warm.zones.includes('kelp') || !warm.zones.includes('reef')) fail(`the warm lobster (Caribbean spiny) should live on the warm reefs, not the kelp: ${warm && warm.zones}`);
  else if (!cold || !cold.catch.trap || !warm.catch.trap) fail('both lobsters should walk into pots');
  else pass('lobster: Caribbean spiny on the warm reefs and wrecks, American only in the kelp');
}

// 2. pots in every warm zone and depth: no cold-water animal; the kelp pots: the American lobster, never the spiny
{
  let hit = [];
  for (const z of ['reef', 'flats', 'wreck']) for (let d = 1; d <= 40; d += 1) for (const q of A.potTable(z, d)) if (COLD_SET.has(q.sp.id)) hit.push(`${z} ${d} m ${q.sp.id}`);
  if (hit.length) fail(`warm-sea pots catch cold-water animals: ${[...new Set(hit)].slice(0, 8).join(', ')}`); else pass('warm-sea pots (reef, flats, wreck, 1 to 40 m) never catch a cold-water animal');
  const kelp = new Set(); for (let d = 4; d <= 25; d++) for (const q of A.potTable('kelp', d)) kelp.add(q.sp.id);
  if (!kelp.has('americanlobster') || kelp.has('spinylobster')) fail(`kelp pots: ${[...kelp].join(',')}`); else pass(`kelp pots: American lobster, no spiny lobster (${kelp.size} kinds)`);
  // every swimmer, crawler and rod fish of the warm zones: none cold
  const warmZones = ['reef', 'open', 'flats', 'wreck', 'deep'];
  const leaks = SPECIES.filter((s) => COLD_SET.has(s.id) && (s.zones || []).some((z) => warmZones.includes(z))).map((s) => s.id);
  if (leaks.length) fail(`cold-water species in warm zones: ${leaks}`); else pass('no cold-water species in the reef, open sea, flats, wreck or deep zones');
}

// 3. warm-sea requests
{
  const inP = () => true, w = () => null, steps = [V.FAVOURS.demelza];
  const tryCatch = (sp, kg) => { const q = { s: 0, p: 0 }; return V.advance(q, steps, { k: 'catch', sp, kg }, w, inP).length === 1; };
  if (!tryCatch('spanishmackerel', 0.4)) fail('Demelza\'s favour: a small Spanish mackerel from the warm sea does not count');
  else if (!tryCatch('atlmackerel', 0.4)) fail('Demelza\'s favour: a small Atlantic mackerel no longer counts');
  else if (tryCatch('kingmackerel', 4) || tryCatch('spanishmackerel', 2)) fail('Demelza\'s favour: a big mackerel counts');
  else if (tryCatch('lanesnapper', 0.3)) fail('Demelza\'s favour: a snapper counts as a mackerel');
  else pass('Demelza\'s small mackerel: a Spanish one from the warm sea or an Atlantic one, never a big one');
  const hint = V.partHint(V.FAVOURS.demelza[0]);
  if (!/small mackerel/.test(hint) || /Atlantic/.test(hint)) fail(`Demelza's hint: ${hint}`); else pass(`Demelza's hint reads: ${hint}`);
  const coldPosters = K.POSTERS.filter((P) => P.want.fish && COLD_SET.has(P.want.fish));
  if (coldPosters.length) fail(`Gullhaven posters want cold-water catches: ${coldPosters.map((P) => P.id + ' ' + P.want.fish)}`);
  else pass('no Gullhaven poster asks for a cold-water catch');
  for (const P of K.POSTERS) if (P.want.fish) { const s = by.get(P.want.fish); if (!s || !(s.zones || []).some((z) => z !== 'kelp')) fail(`poster ${P.id} wants ${P.want.fish}, not found in the warm sea`); }
  if (K.POSTER_BY.tamsin.want.fish !== 'queenconch' || K.POSTER_BY.dunstan.want.fish !== 'lanesnapper') fail('Tamsin and Dunstan were switched to queen conch and lane snapper');
  const sm = K.RECIPE_BY.saltmackerel;
  if (!sm || !sm.fish.includes('spanishmackerel') || !sm.fish.includes('atlmackerel')) fail('salt mackerel takes a Spanish (warm) or an Atlantic (cold) mackerel');
  else pass('salt mackerel: Spanish mackerel from the warm sea, or Atlantic from the kelp');
  // every recipe has at least one main fish that lives in the warm sea, or says where it comes from (cold-only seconds are listed)
  const coldOnly = K.RECIPES.filter((R) => (R.fish || []).length && R.fish.every((id) => COLD_SET.has(id))).map((R) => R.id);
  if (coldOnly.length) fail(`recipes whose main fish lives only in the cold water: ${coldOnly}`); else pass('every recipe\'s main fish can be caught in the warm sea');
  const seconds = K.RECIPES.filter((R) => (R.fish2 || []).length && R.fish2.every((id) => COLD_SET.has(id))).map((R) => R.id).sort();
  if (seconds.join() !== 'squidmussel,troutscallop') fail(`recipes with a cold-water second catch changed: ${seconds}`);
  else pass(`two recipes keep a cold-water second catch (mussels, scallops from Stillwater Rock): ${seconds.join(', ')}`);
}

// 4. the kelp's lost pots and old saves
{
  if (KELP_LOOT.lobster.name !== 'American lobster') fail(`the kelp's lost pots hold a ${KELP_LOOT.lobster.name}`);
  else if (!(LOOT_PRICES['loot-lobster'] && LOOT_PRICES['loot-lobster'].base > 0)) fail('kelp lobster loot has no price');
  else pass('the kelp\'s lost pots hold an American lobster; the loot keeps its id, so an old "Spiny lobster" item still sells');
  const src = readFileSync(new URL('../../kelpforest.js', import.meta.url), 'utf8');
  if (/A spiny lobster in a lost pot/.test(src)) fail('the kelp toast still says spiny lobster');
  const legacy = readFileSync(new URL('../../species/legacy.js', import.meta.url), 'utf8');
  for (const id of COLD) if (new RegExp(`['"]${id}['"]\\s*:`).test(legacy)) fail(`${id} is remapped by species/legacy.js, so old saves would change`);
  pass('species ids unchanged, so a save holding any of them loads and shows as before');
}
console.log(bad ? `${bad} FAILED` : 'ALL PASS');
