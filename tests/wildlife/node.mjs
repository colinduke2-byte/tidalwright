// Wildlife and the ship's pet, the parts with no page: the photo score, the rescue log, the care timer, the aquarium sums,
// the saved records (state.g.wild and state.g.pet). Prints PASS or FAIL per check and exits 1 on a failure.
//   node tests/wildlife/node.mjs
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const W = await import('../../wildlife.js');
const P = await import('../../pet-data.js');
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };

// ---------------------------------------------------------------- the photo score
{
  const base = { cx: 0, cy: 0, size: 0.3, cut: 0, dist: 4, length: 1, under: true, behaviour: 'swimming', rarity: 'common' };
  const s0 = W.scorePhoto(base);
  ok('score: a centred, close, frame-filling picture of a common fish is 3 stars or more', s0.stars >= 3 && s0.framing > 0.9 && s0.distance === 1, JSON.stringify(s0));
  const keys = ['framing', 'distance', 'behaviour', 'rarity'];
  ok('score: every part is between 0 and 1 and the total between 0 and 100', keys.every((k) => s0[k] >= 0 && s0[k] <= 1) && s0.total >= 0 && s0.total <= 100);
  const off = W.scorePhoto({ ...base, cx: 0.95, cy: 0.9 });
  ok('score: an animal in the corner scores lower on framing', off.framing < s0.framing && off.total < s0.total, `${off.framing.toFixed(2)} < ${s0.framing.toFixed(2)}`);
  const third = W.scorePhoto({ ...base, cx: 1 / 3, cy: 1 / 3 });
  ok('score: on a third is as good as the centre, near enough', third.framing > 0.85, third.framing.toFixed(2));
  const small = W.scorePhoto({ ...base, size: 0.03 });
  ok('score: a speck in the frame scores lower', small.framing < s0.framing - 0.3, small.framing.toFixed(2));
  const cut = W.scorePhoto({ ...base, size: 0.9, cut: 0.4 });
  ok('score: half out of the frame scores lower', cut.framing < 0.3 && cut.words.includes('part of it is out of the frame'), JSON.stringify(cut.words));
  const far = W.scorePhoto({ ...base, dist: 23 }), farAir = W.scorePhoto({ ...base, dist: 23, under: false });
  ok('score: far away in the water is worse than the same distance in the air', far.distance < farAir.distance, `${far.distance.toFixed(2)} < ${farAir.distance.toFixed(2)}`);
  const past = W.scorePhoto({ ...base, dist: 30 });
  ok('score: past the clear water distance scores 0 on distance', past.distance === 0, past.distance);
  const leap = W.scorePhoto({ ...base, behaviour: 'leaping' }), rest = W.scorePhoto({ ...base, behaviour: 'resting' });
  ok('score: a leap beats a fish resting', leap.total > rest.total && leap.behaviour === 1);
  const rare = W.scorePhoto({ ...base, rarity: 'rare' }), leg = W.scorePhoto({ ...base, rarity: 'legendary', behaviour: 'leaping' });
  ok('score: a rare animal scores more than a common one, a legendary leap is 5 stars', rare.total > s0.total && leg.stars === 5, `${rare.total} > ${s0.total}, ${leg.total}`);
  let mono = true; for (let d = 2; d < 40; d += 2) { if (W.scorePhoto({ ...base, dist: d + 2 }).distance > W.scorePhoto({ ...base, dist: d }).distance + 1e-9) mono = false; }
  ok('score: farther never scores more on distance (past the best range)', mono);
  ok('score: stars follow the thresholds', W.scorePhoto({ ...base, cx: 0.99, cy: 0.99, size: 0.01, dist: 60, under: false, behaviour: 'resting' }).stars === 1);
  ok('behaviour: a bird diving, a school, a leap, resting', W.behaviourOf({ birdState: 'dive' }) === 'diving' && W.behaviourOf({ schoolN: 8, speed: 1, cruise: 1 }) === 'school'
    && W.behaviourOf({ y: 0.5, family: 'cetacean' }) === 'leaping' && W.behaviourOf({ speed: 0.01, cruise: 1 }) === 'resting' && W.behaviourOf({ y: 0.5, family: 'turtle', speed: 1, cruise: 1 }) === 'swimming');
  ok('pay: a first 4-star picture pays, the same again pays nothing, a better one pays the difference',
    W.photoPay(4, 'common', false, 0) > 0 && W.photoPay(4, 'common', false, 4) === 0 && W.photoPay(5, 'common', false, 4) === W.photoPay(5, 'common', false, 0) - W.photoPay(4, 'common', false, 0));
  ok('pay: rare and protected animals pay more', W.photoPay(4, 'rare', false) > W.photoPay(4, 'common', false) && W.photoPay(4, 'common', true) > W.photoPay(4, 'common', false));
}

// ---------------------------------------------------------------- the research requests come from the drafts
{
  ok('research: there are requests, each for a species in the game, with plain text', W.RESEARCH.length > 50 && W.RESEARCH.every(([id, t]) => typeof id === 'string' && /^[A-Z].*\.$/.test(t) && !/[!]/.test(t)), `${W.RESEARCH.length}`);
  ok('research: the protected animals are wanted too', ['turtle', 'dolphin', 'humpback'].every((id) => W.RESEARCH_EXTRA.some(([s]) => s === id)));
}

// ---------------------------------------------------------------- rescues, the log and the care timer
{
  ok('rescues: eleven from the draft (no sea snake: none in the game)', W.RESCUES.length === 11 && !W.RESCUE_BY_ID.seasnake, W.RESCUES.map((R) => R.id).join(' '));
  ok('rescues: every one has a problem, a way to help, an E prompt and a notebook line', W.RESCUES.every((R) => R.problem && R.how && /^E /.test(R.act) && R.note && ['free', 'carry', 'carer'].includes(R.help)));
  ok('rescues: every animal that goes to the pen has its four care lines', W.RESCUES.filter((R) => R.pen).every((R) => W.CARE_LINES[R.id] && W.CARE_LINES[R.id].length === 4) && W.CARE_LINES.turtle.length === 4);
  ok('rescues: turtles, seals, dolphins and seabirds are only ever freed or cared for (no catch, no sale)', W.RESCUES.every((R) => !('price' in R) && !('catch' in R)));
  const g = { day: 3, time: 600 };
  const D = W.wildData(g);
  ok('save: an old save gets an empty wildlife record', D.cam === 0 && D.res.log.length === 0 && D.res.pen.length === 0 && D.aq.fish.length === 0 && D.rq.open.length === 0);
  W.logRescue(D, { k: 'turtle', d: 3, o: 'freed', n: 'It took a breath beside the boat.' });
  W.logRescue(D, { k: 'pelican', d: 3, o: 'pen', n: 'There was more line than bird.' });
  W.logRescue(D, { k: 'pelican', d: 6, o: 'released', n: 'It swam out past the landing.', r: 3 });
  ok('log: entries are kept in order with day, outcome and note', D.res.log.length === 3 && D.res.log[0].k === 'turtle' && D.res.log[2].o === 'released' && D.res.log[2].r === 3);
  ok('log: a release does not count as a second rescue', D.res.n.turtle === 1 && D.res.n.pelican === 1, JSON.stringify(D.res.n));
  for (let i = 0; i < 100; i++) W.logRescue(D, { k: 'gull', d: 7, o: 'freed', n: 'x' });
  ok('log: it keeps the last 80 entries and the full counts', D.res.log.length === 80 && D.res.n.gull === 100);
  const a = { k: 'seal', in: 10.25, days: 4 };
  ok('care: just in, the arrival note', W.careStage(a, 10.3) === 0 && W.careNote(a, 10.3) === W.CARE_LINES.seal[0]);
  ok('care: a few days later, the middle note', W.careStage(a, 12.0) === 1 && W.careNote(a, 12.0) === W.CARE_LINES.seal[1]);
  ok('care: after its stay, ready to go', W.careStage(a, 14.25) === 2 && W.careLeft(a, 14.25) === 0 && W.careNote(a, 15) === W.CARE_LINES.seal[2]);
  ok('care: days left count down', Math.abs(W.careLeft(a, 11.25) - 3) < 1e-9);
  ok('care: game time as a day number', W.dayNow({ day: 4, time: 600 }) === 4.5);
  // a broken record is cleaned, never trusted
  const g2 = { wild: { cam: 'yes', ph: [], res: { active: { k: 'kraken', x: 1, z: 2 }, carry: [{ k: 'gull' }, null, { k: 'shark' }], pen: [{ k: 'seal', in: 'x' }, { k: 'heron', in: 4 }], log: 'nope' }, aq: { fish: [{ s: 'clownfish' }, { s: 'tuna' }], tk: 1e9 } } };
  const D2 = W.wildData(g2);
  ok('save: a broken wildlife record is cleaned', D2.cam === 1 && !Array.isArray(D2.ph) && D2.res.active === null && D2.res.carry.length === 1 && D2.res.pen.length === 1
    && Array.isArray(D2.res.log) && D2.aq.fish.length === 1 && D2.aq.tk === W.WILD.aquarium.takingsCap, JSON.stringify(D2.res));
  const D3 = W.wildData(JSON.parse(JSON.stringify({ wild: D })));
  ok('save: the record survives a save and load', D3.res.log.length === 80 && D3.res.n.turtle === 1);
}

// ---------------------------------------------------------------- the aquarium
{
  ok('aquarium: the release-only aquarium fish, without the two kept out of tanks', W.AQUARIUM_SPECIES.length >= 30 && !W.AQUARIUM_SPECIES.includes('banggai') && !W.AQUARIUM_SPECIES.includes('garibaldi') && W.AQUARIUM_SPECIES.includes('seahorse'), String(W.AQUARIUM_SPECIES.length));
  const g = { day: 5, time: 600 };
  ok('aquarium: a fish caught on a line an hour ago is live', W.isLive({ speciesId: 'clownfish', method: 'rod', caughtDay: 5, caughtTime: 550 }, g));
  ok('aquarium: a speared fish, an old fish, a tuna and a find are not', !W.isLive({ speciesId: 'clownfish', method: 'spear', caughtDay: 5, caughtTime: 550 }, g)
    && !W.isLive({ speciesId: 'clownfish', method: 'rod', caughtDay: 4, caughtTime: 100 }, g) && !W.isLive({ speciesId: 'tuna', method: 'rod', caughtDay: 5, caughtTime: 590 }, g)
    && !W.isLive({ speciesId: 'clownfish', loot: true, caughtDay: 5, caughtTime: 590 }, g));
  ok('aquarium: no fish, no visitors', W.visitorsPerDay([]) === 0);
  const one = W.visitorsPerDay([{ s: 'clownfish' }]), more = W.visitorsPerDay([{ s: 'clownfish' }, { s: 'seahorse' }, { s: 'seahorse' }]);
  ok('aquarium: more kinds bring more visitors, up to the cap', more > one && W.visitorsPerDay(Array.from({ length: 60 }, (_, i) => ({ s: W.AQUARIUM_SPECIES[i % 30] }))) === W.WILD.aquarium.maxVisitors, `${one} < ${more}`);
  const lines = W.visitorLinesFor([{ s: 'clownfish' }, { s: 'seahorse' }]);
  ok('aquarium: visitors only talk about what is in the tank', lines.length === 2 && lines.some(([, l]) => /orange fish/.test(l)) && lines.some(([, l]) => /seahorse/.test(l)), JSON.stringify(lines));
  ok('aquarium: a school of five makes the sailor watch it turn', W.visitorLinesFor(Array.from({ length: 5 }, () => ({ s: 'greenchromis' }))).some(([w]) => w === 'Passing sailor'));
}

// ---------------------------------------------------------------- the pet's save and words
{
  ok('pet: no record, no pet', P.cleanRec(undefined) === null && P.cleanRec({ type: 'dog' }) === null && P.cleanRec('cat') === null);
  const r = P.cleanRec({ type: 'cat', coat: 9, name: '<b>Tam</b> & co', mood: 7, fed: -2, day: 'x' });
  ok('pet: a broken record is cleaned (coat, name, mood, fed, day)', r.coat === 2 && r.name === 'Tam co' && r.mood === 1 && r.fed === 0 && r.day === 1, JSON.stringify(r));
  const p = P.cleanRec({ type: 'parrot', coat: 1, name: 'Captain', mood: 0.77, fed: 0.33, day: 4 });
  const back = P.cleanRec(JSON.parse(JSON.stringify(p)));
  ok('pet: the record survives a save and load unchanged', JSON.stringify(back) === JSON.stringify(p), JSON.stringify(back));
  ok('pet: a name is cut to 14 letters with a capital first', P.cleanName('bartholomew the third') === 'Bartholomew th' && P.cleanName('   ') === '');
  const a = { ...p, fed: 1, mood: 0.9 }; P.ageRec(a, 1);
  ok('pet: a day goes by: hungrier, a little less happy', a.fed < 1 && a.mood < 0.9 && a.mood >= P.PET.moodFloor, JSON.stringify(a));
  const n = { ...p, fed: 0, mood: 0.1 }; for (let i = 0; i < 100; i++) P.ageRec(n, 0.1);
  ok('pet: neglect only makes it quieter (mood comes back to its floor)', n.mood === P.PET.moodFloorHungry, n.mood);
  ok('pet: the reactions from the draft, with its name', /^Pepper sniffs the fish/.test(P.petLine({ type: 'cat', name: 'Pepper' }, 'catch')) && /"Birds ahead\."$/.test(P.petLine({ type: 'parrot', name: 'Polly' }, 'birds'))
    && /^The ship's cat wedges itself/.test(P.petLine({ type: 'cat', name: '' }, 'storm')) && /eats the sardine/.test(P.petLine({ type: 'cat', name: 'Pepper' }, 'fed', 'Sardine')));
  ok('pet: every reaction exists for both pets', ['catch', 'birds', 'storm', 'fed', 'named'].every((k) => P.petLine({ type: 'cat' }, k) && P.petLine({ type: 'parrot' }, k)));
}

console.log(fails ? `FAIL (${fails} checks)` : 'PASS (all checks)');
process.exit(fails ? 1 : 0);
