// Node check: the regions' own pots and nets, away-made goods, the home cold rule and warm-water turtles (Phase 14, regionfish).
// Run from the repo root: node --import ./tests/zone/on-index.mjs tests/p14/regionfish-node.mjs
import { readFileSync } from 'node:fs';
const R = await import('../../region.js');
const A = await import('../../activities.js');
const F = await import('../../fight.js');
const SL = await import('../../sealife.js');
const CK = await import('../../cooking.js');
const W = await import('../../wildlife.js');
let bad = 0; const ck = (ok, m, x = '') => { console.log(ok ? 'PASS' : 'FAIL', m, ok ? '' : x); if (!ok) { bad++; process.exitCode = 1; } };
const north = (await import('../../regions/north/region.js')).default, coral = (await import('../../regions/coral/region.js')).default;
const ids = (zone, depth) => A.potTable(zone, depth).map((q) => q.sp.id);
const nets = (k) => SL.regionSpecies().filter((sp) => F.netCatchable(sp, k)).map((sp) => sp.id);

// C-01 pots
let t = ids('reef', 10);
ck(t.includes('spinylobster') && t.includes('octopus') && !t.includes('bluestripesnapper'), 'home reef pot: spiny lobster and octopus, no coral snapper', t.join());
R.setRegion(coral);
t = ids('reef', 10);
ck(t.includes('paintedcrayfish') && t.includes('bluestripesnapper') && !t.includes('spinylobster') && !t.includes('octopus'), 'coral reef pot: the coral chain\'s own species only', t.join());
ck(ids('flats', 3).includes('tigerprawn') && !ids('flats', 3).includes('bluecrab'), 'coral flats pot: tiger prawn, not the blue crab', ids('flats', 3).join());
R.setRegion(north);
t = ids('kelp', 20);
ck(t.includes('kingcrab') && t.includes('wolffish') && t.includes('lumpfish') && !t.includes('americanlobster') && !t.includes('dungeness') && !t.includes('cuttlefish'), 'north kelp pot: red king crab, wolffish, lumpfish; no home lobster or Dungeness', t.join());
ck(A.trapSpecies().includes('kingcrab'), 'trapSpecies follows the region');
const pot = { zone: 'kelp', depth: 20 };
const got = new Set(); for (let i = 0; i < 60; i++) for (const c of A.rollPot({ ...pot, id: i + 1, setAbs: 600 * (i + 1) }, 2)) got.add(c.speciesId);
ck(got.size >= 2 && [...got].every((id) => t.includes(id)), 'north pots roll only north species', [...got].join());
ck(A.potSpot(() => -20, 5000, 5000).ok !== undefined, 'potSpot still answers in the north');
R.setRegion(R.home());
t = ids('kelp', 20);
ck(t.includes('americanlobster') && !t.includes('kingcrab') && !t.includes('wolffish'), 'home kelp pot unchanged: American lobster, no northern animals', t.join());

// C-02 nets
R.setRegion(north);
ck(nets('c').includes('herring') && nets('d').includes('herring') && nets('h').includes('lumpfish'), 'north: cast, dip and hand nets each have a catch', `${nets('c')} | ${nets('d')} | ${nets('h')}`);
ck(['c', 'd', 'h'].every((k) => nets(k).every((id) => SL.listedHere(id))), 'north net catches are all north species');
ck(F.rodCatchable(F.BEHAVIOUR.herring && SL.speciesById('herring')) && F.rodCatchable(SL.speciesById('lumpfish')), 'herring and lumpfish still take the rod');
R.setRegion(coral);
ck(nets('c').some((id) => F.ruleOf(id) === 'keep' && !['flyingfish'].includes(id)) && nets('c').includes('bluestripesnapper'), 'coral: the cast net takes a keepable school fish', nets('c').join());
R.setRegion(R.home());

// A-06 goods made away from home
const fish = (w) => CK.preserveItem({ speciesId: 'atlanticcod', name: 'Atlantic cod', weight: 3, id: 'f' + w }, 'smoke', 100, w);
const away = fish('north'), homeMade = fish('home');
ck(away.presWhere === 'north', 'preserveItem keeps the place made');
ck(CK.presMult(away, 'home') > CK.presMult(homeMade, 'home') && CK.presMult(away, 'gull') > CK.presMult(homeMade, 'gull') * 0.99, 'made in the north: the away bonus at Driftwood Key and Gullhaven');
const src = readFileSync(new URL('../../cooking.js', import.meta.url), 'utf8');
ck(/preserveItem\(f, how, now\(\), madeAt\(\)\)/.test(src) && /const madeAt = \(\) => \(!isHome\(\) \? REGION\.id/.test(src), 'the preserve action stamps madeAt()');

// A-09 the home latitude rule is for home only
ck(/\(isHome\(\) && \(p\.z > 3600 \|\| Math\.hypot\(p\.x - 700, p\.z - 5700\) < 2400\)\)/.test(src), 'inCold: the home z rule is gated to the home sea');

// Turtles
R.setRegion(north);
const O1 = await import('../../oneworld.js'), HERE = O1.ONE ? { x: -1245, z: -8900 } : { x: 0, z: 0 }; O1.setNow(HERE.x, HERE.z);   // in the one sea the water is judged where the player is: off Ravenhithe
ck(!W.rescuesFor(HERE.x, HERE.z).some((K) => K.id === 'turtle'), 'north: no turtle in a net');
R.setRegion(coral); if (O1.ONE) O1.setNow(8000, 700);
ck(W.rescuesFor(0, 0).some((K) => K.id === 'turtle'), 'coral: turtles are still found in trouble');
R.setRegion(R.home()); O1.setNow(0, 0);
ck(W.rescuesFor(0, 0).some((K) => K.id === 'turtle'), 'home: turtles are still found in trouble');
const enc = readFileSync(new URL('../../encounters.js', import.meta.url), 'utf8');
ck(/nesting: \{[^\n]*cond: \(c\) => warmWater\(\) &&/.test(enc) && /barnacle: \{[^\n]*cond: \(c\) => warmWater\(\) &&/.test(enc), 'the nesting turtle and Old Barnacle need warm water');
const pel = readFileSync(new URL('../../pelagic.js', import.meta.url), 'utf8');
ck(/key === 'turtles'\) && !warmWater\(\)\) return null/.test(pel) && /h < 0\.19\) \{ if \(!warm\) return null;/.test(pel) && /if \(!warmWater\(\) \|\| shallowTurtles >= S\.maxTurtles\) return null/.test(pel), 'pelagic.js: open-water, landmark and shallow turtles need warm water');
process.exit(bad ? 1 : 0);
