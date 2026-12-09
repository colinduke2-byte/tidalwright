// Phase 8 species batch: the Caribbean species are in, the Indo-Pacific ones are out of the home sea, old saves are mapped,
// the field journal entries are attached, sharks are rod catch-and-release, no dolphin or whale can be caught.
//   node --import ./tests/zone/on-index.mjs tests/species/caribbean.mjs
// Pure data: no browser, no network.
import { register } from 'node:module';
import { pathToFileURL } from 'node:url';
const ROOT = new URL('../../', import.meta.url).pathname;
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s, c, n) { if (s === 'three') return { url: ${JSON.stringify(pathToFileURL(ROOT + 'vendor/three.module.js').href)}, shortCircuit: true }; return n(s, c); }`));
const imp = (f) => import(pathToFileURL(ROOT + f).href);
const R = await imp('fishrig.js'), F = await imp('fight.js');
const { default: DATA, FAR_CORAL } = await imp('species/index.js');
const { RENAMED_SPECIES, migrateSpeciesIds } = await imp('species/legacy.js');
const { JOURNAL_NOTES } = await imp('species/journal-notes.js');
const ALL = R.resolveAll(DATA), by = (id) => ALL.find((s) => s.id === id);
let fails = 0; const ok = (n, c, i = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (i ? '  ' + i : '')); if (!c) fails++; };

// 1. The new species exist, with their real names.
const NEW = { blueparrot: 'Scarus coeruleus', rockbeauty: 'Holacanthus tricolor', graysby: 'Cephalopholis cruentata', bluestripedgrunt: 'Haemulon sciurus',
  whitegrunt: 'Haemulon plumierii', lanesnapper: 'Lutjanus synagris', greysnapper: 'Lutjanus griseus', schoolmaster: 'Lutjanus apodus',
  hogfish: 'Lachnolaimus maximus', redhind: 'Epinephelus guttatus', coney: 'Cephalopholis fulva', frenchangel: 'Pomacanthus paru',
  spanishmackerel: 'Scomberomorus maculatus', blacktip: 'Carcharhinus limbatus' };
for (const [id, latin] of Object.entries(NEW)) ok(`${id} is in the home sea as ${latin}`, by(id)?.latin === latin);
ok('the blacktip shark took the old id and has its pale-finned name', by('blacktip').name === 'Blacktip shark' && by('blacktip').family === 'shark');
ok('ids are unique across the home sea and the far coral list', new Set([...DATA, ...FAR_CORAL].map((e) => e.id)).size === DATA.length + FAR_CORAL.length);

// 2. The Indo-Pacific species left the home sea but are kept.
const OUT = ['blacktipreef', 'napoleonwrasse', 'emperorangel', 'regalangel', 'peacockgrouper', 'bluestripesnapper'];
ok('the six Indo-Pacific species are not in the home sea list', OUT.every((id) => !DATA.some((e) => e.id === id)));
ok('but they are kept in the far coral list and still resolve', OUT.every((id) => FAR_CORAL.some((e) => e.id === id)) && R.resolveAll([...DATA, ...FAR_CORAL]).length === DATA.length + FAR_CORAL.length);
ok('every moved species has a replacement that exists', Object.values(RENAMED_SPECIES).every((r) => !!by(r.to)));

// 3. Catch rule: blue parrotfish is protected; other new fish are taken; sharks are rod catch-and-release; no dolphin or whale is caught.
const none = (s) => !s.catch.spear && !s.catch.rod && !s.catch.hand && !s.catch.trap;
ok('the blue parrotfish is photograph only (protected, no price)', none(by('blueparrot')) && !!by('blueparrot').protected && by('blueparrot').price === null);
ok('the other new fish can be taken and are priced', Object.keys(NEW).filter((id) => id !== 'blueparrot').every((id) => !by(id).catch ? false : (by(id).catch.spear || by(id).catch.rod) && by(id).price));
const sharks = ALL.filter((s) => s.family === 'shark' && !s.protected);
ok(`all ${sharks.length} unprotected sharks take a rod and are let go`, sharks.every((s) => s.catch.rod && F.rodCatchable(s) && F.ruleOf(s) === 'release' && !F.canBag(s)), sharks.filter((s) => !(s.catch.rod && F.rodCatchable(s) && F.ruleOf(s) === 'release')).map((s) => s.id).join(' '));
ok('the nurse shark and the blacktip shark are rod catch-and-release', ['reef-nurse', 'blacktip'].every((id) => by(id).catch.rod && F.ruleOf(by(id)) === 'release' && !F.canBag(by(id))));
const mammals = ALL.filter((s) => s.family === 'cetacean');
ok(`none of the ${mammals.length} dolphins, whales and sirenians can be caught`, mammals.length > 5 && mammals.every((s) => none(s) && !!s.protected && s.price === null && !F.rodCatchable(s)));
ok('dolphin, humpback, orca and sperm whale are among them', ['dolphin', 'humpback', 'orca', 'spermwhale'].every((id) => mammals.some((s) => s.id === id)));
ok('every new catchable species has a fight row of its own', Object.keys(NEW).filter((id) => id !== 'blacktip' && id !== 'blueparrot').every((id) => !!F.BEHAVIOUR[id]));
ok('the new angelfish are hand-net aquarium fish like the queen angelfish; the hogfish is a spear fish', F.ruleOf(by('frenchangel')) === 'aquarium' && F.ruleOf(by('rockbeauty')) === 'aquarium' && !F.rodCatchable(by('hogfish')) && by('hogfish').catch.spear);

// 4. Field journal entries.
const JOURNAL30 = ['whitegrunt', 'lanesnapper', 'yellowtail', 'muttonsnapper', 'greysnapper', 'schoolmaster', 'hogfish', 'nassaugrouper', 'redhind', 'coney', 'barracuda',
  'bonefish', 'permit', 'tarpon', 'mahi', 'wahoo', 'blackfin', 'kingmackerel', 'spanishmackerel', 'sailfish', 'queentrigger', 'stoplightparrot', 'frenchangel',
  'spinylobster', 'queenconch', 'reef-nurse', 'blacktip', 'stingray', 'eagleray', 'turtle'];
ok('all 30 field journal species exist and carry an entry', JOURNAL30.length === 30 && JOURNAL30.every((id) => by(id)?.journal?.recognise && by(id).journal.does && by(id).journal.note));
ok('the four stand-ins have entries too', ['blueparrot', 'rockbeauty', 'graysby', 'bluestripedgrunt'].every((id) => by(id)?.journal?.note));
ok('every entry is for a real species, in plain sentences with no exclamation marks', Object.entries(JOURNAL_NOTES).every(([id, r]) => !!by(id) && r.length === 3 && r.every((x) => /[.]$/.test(x) && !/!/.test(x))));
ok('new species facts are short sentences (at most 170 characters)', Object.keys(NEW).every((id) => by(id).facts.length >= 2 && by(id).facts.every((f) => f.length <= 170 && /[.]$/.test(f))));

// 5. Old saves.
const save = { bag: [{ id: 1, speciesId: 'bluestripesnapper', name: 'Bluestripe snapper', weight: 0.4 }, { id: 2, speciesId: 'napoleonwrasse', name: 'My wrasse', weight: 9 }, { id: 3, speciesId: 'snapper', name: 'Red snapper' }],
  hold: [{ id: 4, speciesId: 'emperorangel', name: 'Emperor angelfish' }], stats: { best: { bluestripesnapper: 0.5, bluestripedgrunt: 0.3, regalangel: 0.2 } },
  journal: { s: ['peacockgrouper', 'snapper'], p: { regalangel: [1, 2, 3, 100, 20, 4], rockbeauty: [0, 5, 9, 10, 5, 2] }, e: { emperorangel: 3 } },
  wild: { ph: { emperorangel: [10, 2, 3, 1] }, aq: { fish: [{ s: 'regalangel' }, { s: 'clownfish' }] }, rq: { open: ['q-peacockgrouper', 'q-snapper'], done: ['q-regalangel'] } } };
const g = migrateSpeciesIds(JSON.parse(JSON.stringify(save)));
ok('bag and hold items move to the stand-in; a name only changes when it was the old one', g.bag[0].speciesId === 'bluestripedgrunt' && g.bag[0].name === 'Bluestriped grunt' && g.bag[1].speciesId === 'blueparrot' && g.bag[1].name === 'My wrasse' && g.bag[2].speciesId === 'snapper' && g.hold[0].speciesId === 'queenangel' && g.hold[0].name === 'Queen angelfish');
ok('heaviest-catch records keep the larger of the two', g.stats.best.bluestripedgrunt === 0.5 && !('bluestripesnapper' in g.stats.best) && g.stats.best.rockbeauty === 0.2);
ok('journal pages, counts and the seen list move', g.journal.s.join() === 'graysby,snapper' && g.journal.p.rockbeauty.join() === '1,5,9,100,20,4' && g.journal.e.queenangel === 3 && !g.journal.p.regalangel);
ok('photos, the aquarium and the scientist\'s requests move', g.wild.ph.queenangel[0] === 10 && g.wild.aq.fish[0].s === 'rockbeauty' && g.wild.aq.fish[1].s === 'clownfish' && g.wild.rq.open.join() === 'q-graysby,q-snapper' && g.wild.rq.done[0] === 'q-rockbeauty');
ok('a save with nothing to move, or no save, is left alone', migrateSpeciesIds({ bag: [] }).bag.length === 0 && migrateSpeciesIds(null) === null && migrateSpeciesIds(undefined) === undefined);

console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
