// Birding rules with no page (agent birding): the field notes, names, poses, sets, surveys and the rare visitors.
// Prints PASS or FAIL per check and exits 1 on a failure.
//   node tests/birding/rules.mjs
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const { BIRDS, BIRD_LIST, BIRD_BY_ID } = await import('../../birds.js');
const { BIRD_NOTES, NOTE_RUMOURS } = await import('../../bird-notes.js');
const BD = await import('../../birding.js');
const { readFileSync } = await import('node:fs');
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };
const plain = (t) => typeof t === 'string' && /^[A-Z0-9"'].*[.]$/.test(t) && !t.includes('!');

// ---------------------------------------------------------------- the species and the field notes
const ids = BIRD_LIST.map((B) => B.id);
ok('64 species on the list, every one with field notes', ids.length === 64 && ids.every((id) => BIRD_NOTES[id]), `${ids.length}; missing ${ids.filter((id) => !BIRD_NOTES[id])}`);
ok('every field-notes species is a bird in birds.js', Object.keys(BIRD_NOTES).every((id) => BIRD_BY_ID[id] && !BIRD_BY_ID[id].hidden));
const badFacts = BIRD_LIST.flatMap((B) => B.facts.filter((f) => !plain(f) || f.length > 170).map((f) => `${B.id}: ${f}`));
ok('facts: plain sentences, capital first, full stop last, no "!", at most 170 characters (species/validate.mjs rule)', badFacts.length === 0, badFacts.slice(0, 3).join(' | '));
ok('every bird has at least one fact', BIRD_LIST.every((B) => B.facts.length > 0));
const fields = ['where', 'tell', 'call', 'when', 'perch', 'flight', 'feed', 'quayle', 'survey'];
const badText = Object.entries(BIRD_NOTES).flatMap(([id, N]) => fields.filter((f) => !N[f] || /!/.test(N[f])).map((f) => `${id}.${f}`));
ok('every species has where, how to tell, call, best time, three poses, Dr Quayle\'s note and a survey, with no "!"', badText.length === 0, badText.join(' '));
ok('the names and Latin names come from the notes', BIRD_LIST.every((B) => B.name === BIRD_NOTES[B.id].name && B.latin === BIRD_NOTES[B.id].latin));
ok('the whimbrel is the Hudsonian whimbrel, the warbler the mangrove yellow warbler', BIRD_BY_ID.whimbrel.latin === 'Numenius hudsonicus' && BIRD_BY_ID.warbler.latin === 'Setophaga petechia');
const noNest = Object.keys(BIRD_NOTES).filter((id) => !BIRD_NOTES[id].nest).sort();
ok('fifteen birds do not nest here, and have no nest picture', noNest.length === 15 && noNest.every((id) => BD.posesFor(id).length === 3 && !BD.posesFor(id).some((p) => p[0] === 'nest')), noNest.join(' '));
ok('a nesting bird has all four poses', BD.posesFor('booby').length === 4 && BD.posesFor('blacknoddy').length === 4);
ok('the north\'s eider and eagle have a group, a place and facts for their pages, no nest picture, and stay off the list', BD.groupOf(BIRD_BY_ID.eider) === 'sea' && BD.groupOf(BIRD_BY_ID.seaeagle) === 'prey' && ['eider', 'seaeagle'].every((id) => BIRD_BY_ID[id].where && BIRD_BY_ID[id].facts.length && BD.posesFor(id).length === 3 && !ids.includes(id)));

// ---------------------------------------------------------------- groups and rarity
const count = (g) => BIRD_LIST.filter((B) => BD.groupOf(B) === g).length;
ok('the five journal groups of the notes: 16 sea, 17 shore, 13 land, 5 prey, 13 rare visitors', count('sea') === 16 && count('shore') === 17 && count('land') === 13 && count('prey') === 5 && count('rare') === 13,
  BD.GROUPS.map((g) => `${g} ${count(g)}`).join(', '));
const rare = BIRD_LIST.filter((B) => BD.groupOf(B) === 'rare').map((B) => B.id).sort();
ok('the rare visitors are the herring gull, the cold-water and out-of-range birds and the macaw', rare.join() === ['albatross', 'cormorant', 'gannet', 'guillemot', 'gull', 'kingfisher', 'kittiwake', 'macaw', 'petrel', 'puffin', 'shearwater', 'skua', 'whitetern'].sort().join(), rare.join(' '));
ok('every rare visitor is a vagrant in birds.js, and no resident is', BIRD_LIST.every((B) => !!B.vagrant === (BD.groupOf(B) === 'rare')));
ok('the laughing gull is a common bird; the herring gull rare', BIRD_BY_ID.laughing.rarity === 'common' && BIRD_BY_ID.gull.rarity === 'rare');
ok('every rare visitor has a place, a way to fly and a rumour', BD.VAGRANT_IDS.sort().join() === rare.join() && BD.VAGRANT_IDS.every((id) => plain(BD.VAGRANTS[id].rumour) && ['dip', 'plunge', 'soar', 'wheel', 'surf', 'patter', 'hover'].includes(BD.VAGRANTS[id].how)));
ok('the three rumours of the notes are used for the kittiwake, the storm petrel and the macaw', BD.VAGRANTS.kittiwake.rumour === NOTE_RUMOURS.kittiwake && BD.VAGRANTS.petrel.rumour === NOTE_RUMOURS.petrel && BD.VAGRANTS.macaw.rumour.startsWith(NOTE_RUMOURS.macaw));
ok('the macaw is said to be an escaped Gullhaven trader\'s bird', /Gullhaven trader/.test(BD.VAGRANTS.macaw.rumour));

// ---------------------------------------------------------------- the regular flocks place no rare visitor
{
  const src = readFileSync(new URL('../../birds.js', import.meta.url), 'utf8');
  const recipes = src.slice(src.indexOf('const RECIPES = {'), src.indexOf('// 6. Sea birds'));
  const seaMix = src.slice(src.indexOf('const MIX = {'), src.indexOf('const regionAt'));
  const flight = src.slice(src.indexOf('const HOME_FLIGHT'), src.indexOf('\n', src.indexOf('const HOME_FLIGHT')));
  const placed = (id) => new RegExp(`'${id}'`).test(recipes + seaMix + flight);
  const bad = rare.filter(placed);
  ok('no rare visitor in the island recipes, the sea mixes or the dusk flights', bad.length === 0, bad.join(' '));
  const residents = BIRD_LIST.filter((B) => !B.vagrant).map((B) => B.id), missing = residents.filter((id) => !placed(id));
  ok('every resident bird is placed somewhere (an island, the sea mixes or the dusk flights)', missing.length === 0, missing.join(' '));
}

// ---------------------------------------------------------------- names, poses, compass, time of day
ok('an unseen bird is "an unknown <family>"', BD.nameFor('tern', false) === 'An unknown tern' && BD.nameFor('osprey', false) === 'An unknown hawk' && BD.nameFor('tern', true) === 'Common tern');
ok('every species has a family word', BIRD_LIST.every((B) => BD.FAMILY[B.id]), BIRD_LIST.filter((B) => !BD.FAMILY[B.id]).map((B) => B.id).join(' '));
ok('withArticle picks a or an', BD.withArticle('osprey') === 'an osprey' && BD.withArticle('tern') === 'a tern');
ok('poses from bird states', BD.poseOf('dive') === 'feed' && BD.poseOf('fly') === 'flight' && BD.poseOf('idle') === 'perch' && BD.poseOf('idle', true) === 'nest' && BD.poseOf('probe') === 'feed');
ok('compass words (north is -z)', BD.compassWord(0, -1) === 'north' && BD.compassWord(1, 0) === 'east' && BD.compassWord(-1, 1) === 'south-west' && BD.compassWord(1, -1) === 'north-east');
ok('parts of the day', BD.partOfDay(6) === 'dawn' && BD.partOfDay(12) === 'day' && BD.partOfDay(18) === 'dusk' && BD.partOfDay(23) === 'night' && BD.partOfDay(3) === 'night');
ok('best time from the notes', BD.whenFor(BIRD_BY_ID.nightheron) === BIRD_NOTES.nightheron.when);

// ---------------------------------------------------------------- the rare visitor of a day
{
  const a = [], b = [];
  for (let d = 1; d <= 400; d++) { a.push(JSON.stringify(BD.vagrantFor(d, false))); b.push(JSON.stringify(BD.vagrantFor(d, false))); }
  ok('vagrantFor is the same for every player on the same day', a.join() === b.join());
  let calm = 0, storm = 0; const seen = new Set();
  for (let d = 1; d <= 4000; d++) { const v = BD.vagrantFor(d, false), w = BD.vagrantFor(d, true); if (v) calm++; if (w) { storm++; seen.add(w.id); } }
  ok('visitors are rare on calm days and common after a storm', calm / 4000 < 0.09 && storm / 4000 > 0.4, `calm ${(calm / 40).toFixed(1)}%, storm ${(storm / 40).toFixed(1)}%`);
  ok('every rare visitor can turn up', seen.size === 13, [...seen].join(' '));
  const v = (() => { for (let d = 1; ; d++) { const w = BD.vagrantFor(d, true); if (w) return w; } })();
  ok('a visitor stays a day or two', v.until - v.day >= 1 && v.until - v.day <= 2, JSON.stringify(v));
}

// ---------------------------------------------------------------- surveys
{
  const S = BD.SURVEYS;
  ok('one survey per species from the notes', S.length === 64 && S.every((q) => q.text === BIRD_NOTES[q.bird].survey));
  const kinds = { count: 0, photo: 0, watch: 0 }; for (const q of S) kinds[q.kind]++;
  ok('surveys are counts, photographs and finds', kinds.count > 10 && kinds.photo > 30 && kinds.watch > 3, JSON.stringify(kinds));
  ok('a count survey names its island', S.filter((q) => q.kind === 'count').every((q) => q.isle), S.filter((q) => q.kind === 'count' && !q.isle).map((q) => q.bird).join(' '));
  ok('no survey asks for a nest picture of a bird that does not nest here', S.every((q) => q.pose !== 'nest' || BIRD_NOTES[q.bird].nest));
  const osp = S.find((q) => q.bird === 'osprey'), kes = S.find((q) => q.bird === 'kestrel'), tropic = S.find((q) => q.bird === 'tropicbird');
  ok('poses read from the survey line', osp.pose === 'feed' && kes.pose === 'flight' && tropic.pose === 'flight', `${osp.pose} ${kes.pose} ${tropic.pose}`);
  ok('a photo survey needs the right bird, pose and stars', BD.surveyMet(osp, 'osprey', 'feed', 3) && !BD.surveyMet(osp, 'osprey', 'flight', 5) && !BD.surveyMet(osp, 'kestrel', 'feed', 5) && !BD.surveyMet(osp, 'osprey', 'feed', 1));
  const gull = S.find((q) => q.bird === 'gull');
  ok('a rare visitor\'s survey asks two stars and pays more', gull.rare && gull.stars === 2 && gull.pay > S.find((q) => q.bird === 'laughing').pay);
  const total = S.reduce((a, q) => a + q.pay, 0);
  ok('all the bird surveys together pay less than the whole-sea journal set', total < 6000 && total > 3000, `${total} coins`);
}

// ---------------------------------------------------------------- the journal sets
{
  const sets = BD.birdSets([], {});
  ok('seven bird sets: five groups, the whole list and the photographer', sets.map((s) => s.id).join() === 'b-sea,b-shore,b-land,b-prey,b-rare,b-all,b-photo');
  ok('set sizes match the groups', sets[0].need === 16 && sets[1].need === 17 && sets[2].need === 13 && sets[3].need === 5 && sets[4].need === 13 && sets[5].need === 64);
  ok('set rewards stay inside the journal\'s range (400 to 3,000)', sets.every((s) => s.money >= 400 && s.money <= 3000), sets.map((s) => s.money).join(' '));
  const all = BD.birdSets(ids, Object.fromEntries(ids.map((id) => [id, 3])));
  ok('a full life list completes every set', all.every((s) => s.have === s.need));
  ok('names of sets are plain', sets.every((s) => plain(s.desc)));
}

// ---------------------------------------------------------------- the saved record
{
  const g = { birding: 'junk' }, D = BD.birdingData(g);
  ok('a broken birding record is cleaned', D === g.birding && D.opt.bino === 0 && Array.isArray(D.sv.open) && D.storm === -99 && D.paid === 0);
  const g2 = { birding: { opt: { bino: 1, scope: 0 }, life: { tern: [3, 'home', 6.2] }, ph: { tern: [2, 0, 3, 0] }, sv: { open: ['sv-tern'], done: [] }, storm: 5, paid: 60, heard: [5] } };
  ok('a good record is kept', JSON.stringify(BD.birdingData(g2)) === JSON.stringify(g2.birding));
  ok('places and first-seen text', BD.placeAt(0, 0) === 'home' && BD.placeAt(9000, 9000) === 'sea' && BD.firstSeenText([3, 'home', 6.2]) === 'First seen on day 3, Driftwood Key, at dawn' && BD.firstSeenText([2, '', -1]) === 'First seen on day 2, place not noted');
}
ok('the optics prices and numbers are in the one table', BD.BIRDING.optics.bino.price > 0 && BD.BIRDING.optics.scope.zoom[1] > BD.BIRDING.optics.bino.zoom[1]);
console.log(fails ? `\n${fails} check(s) failed` : '\nall birding rules pass');
process.exit(fails ? 1 : 0);
