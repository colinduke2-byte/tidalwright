// Land animals, pure rules (agent critters): the table against docs/drafts/phase8-land.md section 1, hours, sites, counts and text.
//   node tests/landlife/rules.mjs
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const L = await import('../../landlife.js');
const { ISLANDS } = await import('../../atlas.js');
const { readFileSync } = await import('node:fs');
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };
const plain = (t) => typeof t === 'string' && /^[A-Z"'].*[.]$/.test(t) && !t.includes('!');
const draft = readFileSync(new URL('../../docs/drafts/phase8-land.md', import.meta.url), 'utf8');
const sec1 = draft.split('## 1. Land animals')[1].split('## 2.')[0];
const rows = sec1.split('\n').filter((l) => l.startsWith('| ') && !l.startsWith('| Animal') && !l.startsWith('|---')).map((l) => l.split('|').slice(1, -1).map((c) => c.trim()));

ok('sixteen animals, the sixteen rows of the draft', L.ANIMALS.length === 16 && rows.length === 16, `${L.ANIMALS.length} / ${rows.length}`);
const clean = (n) => n.replace(/ \(rare\)$/, '');
ok('names match the draft in order', L.ANIMALS.every((A, i) => A.name === clean(rows[i][0])), L.ANIMALS.filter((A, i) => A.name !== clean(rows[i][0])).map((A) => A.id).join());
ok('the two rare animals are the ones the draft marks rare, and are protected', L.ANIMALS.filter((A) => A.rare).map((A) => A.id).join() === 'racer,mountainchicken' && L.ANIMALS.filter((A) => A.rare).every((A) => A.prot && A.rarity === 'rare' && A.research));
ok('the seen and fact lines are the draft\'s, word for word (with a full stop)', L.ANIMALS.every((A, i) => rows[i][3] + '.' === A.seen && rows[i][4] + '.' === A.fact), L.ANIMALS.filter((A, i) => rows[i][3] + '.' !== A.seen || rows[i][4] + '.' !== A.fact).map((A) => A.id).join());
ok('the habitat islands match the draft', L.ANIMALS.every((A, i) => {
  const names = { home: 'Driftwood Key', atoll: 'Palm Ring', volcano: 'Emberpeak', mangrove: 'Tangle Isles', cliffs: 'Gullhaven', cays: 'Lantern Cays', whalebone: 'Whalebone' };
  return A.islands.every((id) => rows[i][1].includes(names[id]));
}));
ok('every island of an animal exists in the atlas', L.ANIMALS.every((A) => A.islands.every((id) => ISLANDS.some((I) => I.id === id))));
const bad = L.ANIMALS.flatMap((A) => ['seen', 'fact', 'handling'].filter((f) => !plain(A[f])).map((f) => `${A.id}.${f}`));
ok('plain sentences: capital first, full stop last, no "!"', bad.length === 0, bad.join(' '));
ok('no real-world names of people or models in the text', !/claude|opus|sonnet/i.test(JSON.stringify(L.ANIMALS)));
ok('every animal has a model, a size in range and a number table', L.ANIMALS.every((A) => A.len > 0.03 && A.len < 1 && A.n[0] <= A.n[1] && A.n[0] >= 1 && L.SITES[A.hab]));
ok('only the four flying animals have wings, and they do not flee', L.ANIMALS.filter((A) => A.wings).map((A) => A.id).join() === 'bat,julia,monarch,bee' && L.ANIMALS.filter((A) => A.wings).every((A) => A.flee === 'none'));

// hours: day, night, dusk and the rain rule
const A = L.ANIMAL_BY_ID;
ok('hours wrap past midnight', L.inHours(23, [19, 5.5]) && L.inHours(2, [19, 5.5]) && !L.inHours(12, [19, 5.5]) && L.inHours(12, [7, 17]) && !L.inHours(18, [7, 17]));
ok('the gecko, mountain chicken frog and stick insect are night animals', [A.gecko, A.mountainchicken, A.stickinsect].every((a) => L.isOut(a, 22, false) && !L.isOut(a, 12, false) && !L.isOut(a, 12, true)));
ok('the iguana, anole, tortoise and butterflies are out by day only', [A.iguana, A.anole, A.tortoise, A.julia, A.monarch, A.bee].every((a) => L.isOut(a, 11, false) && !L.isOut(a, 23, false)));
ok('the land crab and the whistling frog come out by day when it has rained, but not the lizards', L.isOut(A.landcrab, 12, true) && !L.isOut(A.landcrab, 12, false) && L.isOut(A.whistler, 12, true) && !L.isOut(A.iguana, 23, true) && !L.isOut(A.gecko, 12, true));
ok('the bat is out at dusk and leaves by dawn', L.isOut(A.bat, 18.5, false) && L.isOut(A.bat, 3, false) && !L.isOut(A.bat, 9, false));
ok('the ground lizard waits for the ground to warm', !L.isOut(A.groundlizard, 7, false) && L.isOut(A.groundlizard, 10, false));

// sites
ok('the shore is not a place for a scrub animal and the sea is nowhere', !L.SITES.scrub(0.5, 0.1) && !Object.values(L.SITES).some((f) => f(-2, 0)));
ok('damp ground is a thin band above the tide line; beach scrub is above the wash', L.SITES.damp(0.7, 0.1) && !L.SITES.damp(3, 0.1) && L.SITES.beachscrub(1.2, 0.1) && !L.SITES.beachscrub(0.3, 0.1));
ok('a roost needs a high place, however steep', L.SITES.roost(12, 2) && !L.SITES.roost(2, 0.1));

// counts: seeded, and the rare ones turn up on some days only
const same = L.ANIMALS.every((a) => a.islands.every((id) => L.countFor(a, id, 5) === L.countFor(a, id, 5)));
ok('the same island and day always give the same count', same);
ok('the common animals do not change with the day', L.ANIMALS.filter((a) => !a.rare).every((a) => [1, 2, 3, 40].every((d) => L.countFor(a, a.islands[0], d) === L.countFor(a, a.islands[0], 1))));
let out = 0; for (let d = 1; d <= 200; d++) out += L.countFor(A.racer, 'atoll', d);
ok('the racer is out on about half the days (not every day, not never)', out > 70 && out < 150, `${out} of 200 days`);
let outF = 0; for (let d = 1; d <= 200; d++) outF += L.countFor(A.mountainchicken, 'volcano', d) ? 1 : 0;
ok('the mountain chicken frog likewise, and only one of it', outF > 70 && outF < 150 && L.ANIMALS.find((a) => a.id === 'mountainchicken').n[1] === 1, `${outF}`);
ok('no island gets more than the island cap', ISLANDS.every((I) => L.ANIMALS.filter((a) => a.islands.includes(I.id)).reduce((s, a) => s + a.n[1], 0) <= L.LAND.perIsland));
ok('keys and names round-trip for the camera', L.idOfKey(L.KEY('gecko')) === 'gecko' && L.nameOfKey('land:gecko') === 'Turnip-tailed gecko' && L.nameOfKey('bird:tern') === '' && L.idOfKey('bird:tern') === '');
ok('behaviour words for the score are ones wildlife.js knows', ['flying', 'perched', 'hunting', 'swimming'].every((w) => ['leaping', 'diving', 'hunting', 'hovering', 'school', 'landing', 'fast', 'flying', 'tangled', 'resting', 'perched', 'swimming'].includes(w)) && L.behaviourFor(true, false, 'orbit') === 'flying' && L.behaviourFor(false, false, 'wander') === 'perched' && L.behaviourFor(true, true, 'wander') === 'hunting');
// no animal twice: island-life.js leaves out its own iguanas, geckos and hermit crabs where this module has that animal
{ const isl = readFileSync(new URL('../../island-life.js', import.meta.url), 'utf8');
  ok('landHas: the iguana on Emberpeak, the gecko on Driftwood Key, the hermit crab on Palm Ring and the Lantern Cays', L.landHas('iguana', 'volcano') && L.landHas('gecko', 'home') && L.landHas('hermitcrab', 'atoll') && L.landHas('hermitcrab', 'cays') && !L.landHas('hermitcrab', 'home') && !L.landHas('nothing', 'home'));
  const guards = { iguana: /landHas\('iguana', I\.id\) \? \[\] : centres/, gecko: /hb && !landHas\('gecko', 'home'\)/, hermitAtoll: /\*atoll[\s\S]*?if \(!landHas\('hermitcrab', I\.id\)\) C\.crawlers\('hermit'[\s\S]*?\*volcano/, hermitCays: /\*cays[\s\S]*?if \(!landHas\('hermitcrab', I\.id\)\) C\.crawlers\('hermit'[\s\S]*?\*kelprock/ };
  const missing = Object.entries(guards).filter(([, re]) => !re.test(isl)).map(([k]) => k);
  ok('island-life.js steps aside for landlife.js\'s iguanas, geckos and hermit crabs', !missing.length, missing.join(', ')); }
process.exit(fails ? 1 : 0);
