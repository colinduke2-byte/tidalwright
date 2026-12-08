// Node tests (agent living, Phase 7): the whale fall's stages and timing, and the settlers' needs, moods, arrivals and save.
//   node tests/living/node.mjs        (or: node --import ./tests/zone/on-index.mjs tests/living/node.mjs)
// No browser. Prints PASS / FAIL rows; exits 1 on any FAIL.
import { register } from 'node:module';
import fs from 'node:fs';
register('../ship/hooks.mjs', import.meta.url);
const ROOT = new URL('../../', import.meta.url);
const W = await import('../../whalefall.js');
const S = await import('../../settlers.js');
const H = await import('../../home.js');

let fail = 0;
const ok = (name, cond, info = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond || !info ? '' : '  ' + (typeof info === 'string' ? info : JSON.stringify(info))}`); if (!cond) fail++; };
const draft = (f) => fs.readFileSync(new URL('docs/drafts/' + f, ROOT), 'utf8');

// ═════════════ the whale fall ═════════════
const D = draft('phase7-dives-nests-whalefall.md');
// stage timing: the draft's day ranges
const want = [[1, 'drift'], [3, 'drift'], [4, 'mobile'], [10, 'mobile'], [11, 'enrich'], [20, 'enrich'], [21, 'sulphide'], [35, 'sulphide'], [36, 'reef'], [56, 'reef'], [80, 'reef']];
ok('stage by day number follows the draft (1-3, 4-10, 11-20, 21-35, 36-56, then the reef remains)', want.every(([n, id]) => W.stageOf(n).id === id), want.map(([n]) => n + ':' + W.stageOf(n).id).join(' '));
ok('no stage before day 1', W.stageOf(0) === null && W.stageOf(NaN) === null);
ok('day number from age: day 1 is the day she died', W.dayNumber(0) === 1 && W.dayNumber(0.99) === 1 && W.dayNumber(1) === 2 && W.dayNumber(35.5) === 36);
ok('the stages are contiguous and cover days 1 to 56', W.STAGES.every((s, i) => i === 0 ? s.from === 1 : s.from === W.STAGES[i - 1].to + 1) && W.STAGES.at(-1).to === 56);
ok('every stage text is the draft\'s, letter for letter (the shelf reads "the deep slope below Whalebone")',
  W.STAGES.every((s) => D.includes(s.arrivals) && D.includes(s.fact)) && W.STAGES.slice(2).every((s) => D.includes(s.seen)), W.STAGES.filter((s) => !D.includes(s.arrivals) || !D.includes(s.fact)).map((s) => s.id).join());
ok('Old Tam, Jory, Dr Quayle\'s jobs and the notebook are the draft\'s lines', [...W.TAM_LINES, ...W.JORY_LINES].every(([l]) => D.includes(l)) && Object.values(W.JOBS).every((l) => D.includes(l)) && D.includes(W.NOTEBOOK.text));
// floating, sinking
const L = (a) => W.life(a);
ok('she floats on days 1 to 3 and is on the bottom from day 4', W.sunk(0) === 0 && W.sunk(2.99) === 0 && W.sunk(3.3) === 1 && W.sunk(4) === 1 && W.stageOf(W.dayNumber(3.3)).id === 'mobile');
ok('gulls and tiger sharks only while she floats', L(1).gulls === 1 && L(1).tigers === 1 && L(3.5).gulls === 0 && L(3.5).tigers === 0 && L(10).gulls === 0);
ok('the slick only while she floats (and a little after)', L(1).slick === 1 && L(4).slick === 0);
// the bottom stages, in order, overlapping
ok('sleeper sharks and hagfish arrive after she settles, peak in stage 2, gone by stage 4', L(3).bigScav === 0 && L(6).bigScav === 1 && L(14).bigScav > 0 && L(14).bigScav < 0.3 && L(22).bigScav === 0);
ok('soft tissue goes in stage 2 and is gone before the small animals peak', L(3).tissue === 1 && L(8).tissue < 0.5 && L(13).tissue === 0 && L(13).small > 0.9);
ok('bristle worms and amphipods in stage 3 (enriched sand)', L(9).small < 0.3 && L(15).small === 1 && L(15).dark === 1);
ok('pale mats, snails and Osedax in stage 4, not before stage 3 ends', L(17).mats === 0 && L(28).mats === 1 && L(28).snails === 1 && L(28).osedax === 1);
ok('the stages overlap: the end of stage 3 already has mats starting and small animals left', L(20).mats > 0 && L(20).small > 0.5);
ok('the bone reef: sponges, fish and conger in stage 5, young corals last', L(30).fish === 0 && L(45).fish === 1 && L(45).sponges === 1 && L(45).conger === 1 && L(45).corals > 0 && L(45).corals < L(56).corals && L(56).corals === 1);
ok('the large scavengers are gone before the fish hold in the ribs', L(40).bigScav === 0 && L(40).fish === 1);
ok('the reef remains after day 56', L(120).fish === 1 && L(120).corals === 1 && L(120).mats > 0 && W.stageOf(W.dayNumber(120)).id === 'reef');
ok('curve(): rises, holds, falls to what is left', W.curve([1, 2, 3, 4, 0.5], 0.5) === 0 && W.curve([1, 2, 3, 4, 0.5], 1.5) === 0.5 && W.curve([1, 2, 3, 4, 0.5], 2.5) === 1 && W.curve([1, 2, 3, 4, 0.5], 3.5) === 0.75 && W.curve([1, 2, 3, 4, 0.5], 9) === 0.5);
// placement
const wb = W.FALL.whalebone, site = W.FALL.site, dWb = Math.hypot(site.x - wb.x, site.z - wb.z);
ok('the fall lies off Whalebone, beyond the Whalebone Wall (seafloor.js R0 585 m + 150 m of face): deep water', dWb > 585 + 150 && dWb < 1500, Math.round(dWb));
ok('the camera reach and the gull count ranges make sense', W.FALL.camReach > 20 && W.FALL.countR[0] > W.FALL.slickR && W.FALL.countR[1] > W.FALL.countR[0]);
// town lines
ok('Old Tam talks about the gulls while she floats, then the camera, then the fish', W.townLineFor('tam', 1).line.includes('gulls') && W.townLineFor('tam', 1, ['tam0']).line.includes('slick') && W.townLineFor('tam', 5).line.includes('camera') && W.townLineFor('tam', 40).line.includes('small fish'));
ok('each line is said once; nothing before she dies; others say nothing', W.townLineFor('tam', 1, ['tam0', 'tam1']) === null && W.townLineFor('tam', null) === null && W.townLineFor('elowen', 1) === null && W.townLineFor('jory', 10) === null);
// save
const c0 = W.cleanFallSave(null), c1 = W.cleanFallSave({ d0: 5, h0: 13.5, jobs: { gulls: 6, rib0: 0.2, ribA: 22 }, seen: { drift: 5, bogus: 2 }, said: ['tam0', 7] });
ok('an old save without the fall loads as not started', c0.d0 === null && c0.jobs.gulls === 0 && c0.jobs.rib0 === null);
ok('a saved fall keeps its day, hour, jobs and lines; junk is dropped', c1.d0 === 5 && c1.h0 === 13.5 && c1.jobs.gulls === 6 && c1.jobs.rib0 === 0.2 && c1.jobs.ribA === 22 && c1.seen.drift === 5 && !('bogus' in c1.seen) && c1.said.length === 1);
ok('a broken d0 (0, a fraction, a string) is not started', W.cleanFallSave({ d0: 0 }).d0 === null && W.cleanFallSave({ d0: 2.5 }).d0 === null && W.cleanFallSave({ d0: '3' }).d0 === null);

// ═════════════ the settlers ═════════════
const SD = draft('phase7-settlers.md');
const lines = S.SETTLERS.flatMap((s) => [s.why, s.jobText, s.arriving, s.atWork, s.evening, s.request, s.gift, s.job]);
ok('ten settlers, every line from the draft letter for letter', S.SETTLERS.length === 10 && lines.every((l) => SD.includes(l)), lines.filter((l) => !SD.includes(l)).slice(0, 3).join(' / '));
ok('names, ages and where they come from are the draft\'s', S.SETTLERS.every((s) => SD.includes(`${s.name}, ${s.age} — ${s.from.charAt(0).toUpperCase() + s.from.slice(1)}`)), S.SETTLERS.filter((s) => !SD.includes(`${s.name}, ${s.age} — ${s.from.charAt(0).toUpperCase() + s.from.slice(1)}`)).map((s) => s.id).join());
ok('every settler asks for a size and a feature the draft gives', S.SETTLERS.every((s) => S.SIZES.includes(s.size) && S.FEATURES[s.feature]) && S.SETTLERS.filter((s) => s.size === 'large').map((s) => s.id).join() === 'wilmet,esther');
ok('every house style and size name is the draft\'s', S.STYLE_IDS.every((k) => S.SIZES.every((z) => SD.includes(`${S.STYLES[k][z][0]}. ${S.STYLES[k][z][1]}`))));
ok('every job has a real effect', S.SETTLERS.every((s) => ['potter', 'patchKit', 'lesson', 'baker', 'rope', 'curer', 'smith', 'garden', 'stores', 'carer'].includes(s.effect)) && new Set(S.SETTLERS.map((s) => s.effect)).size === 10);
ok('every request has a place to fetch it', S.SETTLERS.every((s) => S.FETCH_PLACES[s.fetch.at] && s.fetch.what));
// plots
const tags = S.PLOTS.map((p) => S.plotTags(p));
ok('every plot feature can be met somewhere on the Key (slip, landing, smokehouse, level path, docks to store, quiet)', ['slip', 'landing', 'smoke', 'level', 'path', 'quiet'].every((k) => tags.some((t) => t[k])), JSON.stringify(tags));
ok('the plots keep clear of home.js\'s plots and of each other', S.PLOTS.every((p, i) => Object.values(H.PLOTS).every((q) => Math.hypot(p.x - q.x, p.z - q.z) > Math.max(q.w, q.d) / 2 + 3.5) && S.PLOTS.every((q, j) => i === j || Math.hypot(p.x - q.x, p.z - q.z) >= 9.4)));
ok('there are plots for the two large houses and the four medium ones', S.PLOTS.filter((p) => p.max === 'large').length >= 2 && S.PLOTS.filter((p) => p.max !== 'small').length >= 6);
// every settler can be housed to their liking at once on some plot (a perfect village exists)
const fits = (s, p) => ['small', 'medium', 'large'].indexOf(p.max) >= ['small', 'medium', 'large'].indexOf(s.size) && S.featureMet(s, { plot: p.id, size: s.size, addon: true });
const assign = (i, used) => { if (i === S.SETTLERS.length) return true; for (const p of S.PLOTS) if (!used.has(p.id) && fits(S.SETTLERS[i], p)) { used.add(p.id); if (assign(i + 1, used)) return true; used.delete(p.id); } return false; };
ok('all ten can live on the Key at once, each in the size and with the feature they asked for', assign(0, new Set()));
// costs
const c = S.houseCost('stone', 'large', true);
ok('a house costs coins and materials by style and size, the feature on top', c.coins === S.TUNE.house.coins.large + S.TUNE.house.addon.coins && c.mats.stone === 56 && c.mats.timber === 16 + 6 && S.houseCost('palm', 'small').coins < S.houseCost('palm', 'medium').coins);
ok('every material is one home.js knows', S.STYLE_IDS.every((k) => S.SIZES.every((z) => Object.keys(S.houseCost(k, z, true).mats).every((m) => H.MATERIALS[m]))));
// moods
const E = S.BY_ID.endellion, Se = S.BY_ID.sennen, Os = S.BY_ID.osei;
const hasAll = () => true, hasNone = (id) => id === 'house';
const rec = (o = {}) => ({ ...S.newRec(10), ...o });
const plotWith = (tag) => S.PLOTS.find((p) => S.plotTags(p)[tag]);
let m = S.moodOf(E, rec(), { day: 10, has: hasAll, house: null });
ok('no home: unhappy, and the reason says the size', !m.happy && /no home/.test(m.reasons[0]) && /medium/.test(m.reasons[0]), m);
m = S.moodOf(E, rec(), { day: 10, has: hasAll, house: { plot: 'p1', size: 'medium', addon: true } });
ok('the right size with the feature: happy', m.happy && m.reasons.length === 0, m);
m = S.moodOf(E, rec(), { day: 10, has: hasAll, house: { plot: 'p1', size: 'small', addon: true } });
ok('too small: unhappy, says so', !m.happy && /too small/.test(m.reasons.join(' ')), m);
m = S.moodOf(E, rec(), { day: 10, has: hasAll, house: { plot: 'p1', size: 'large', addon: false } });
ok('bigger but without the feature: the reason names the feature', /drying pots/.test(m.reasons.join(' ')), m);
m = S.moodOf(Se, rec(), { day: 10, has: hasNone, house: { plot: plotWith('slip').id, size: 'small', addon: false } });
ok('no work (the boat shed is not built): named in the reason', /boat shed is not built/.test(m.reasons.join(' ')), m);
m = S.moodOf(Os, rec(), { day: 10, has: hasAll, house: { plot: 'p1', size: 'small' } });
ok('a plot feature (the ropewalk\'s level path) needs the right plot', /level path/.test(m.reasons.join(' ')) && S.moodOf(Os, rec(), { day: 10, has: hasAll, house: { plot: 'p4', size: 'small' } }).reasons.length === 0);
m = S.moodOf(E, rec({ talk: 2, day: 2 }), { day: 10, has: hasAll, house: { plot: 'p1', size: 'medium', addon: true } });
ok('not talked to for days: it weighs on them', /talk/.test(m.reasons.join(' ')) && m.mood < S.moodOf(E, rec(), { day: 10, has: hasAll, house: { plot: 'p1', size: 'medium', addon: true } }).mood);
ok('a done request and Esther the midwife on the Key lift the mood', S.moodOf(E, rec({ req: 3 }), { day: 10, has: hasAll, house: null, carer: true }).mood === S.moodOf(E, rec(), { day: 10, has: hasAll, house: null }).mood + S.TUNE.mood.request + S.TUNE.mood.carer);
// arrivals
const sv0 = () => S.defaultSettlers();
const ctx = (o = {}) => ({ day: 10, claimed: true, has: (id) => id === 'house', houseDay: 1, ...o });
ok('nobody comes before the Key is claimed and your house stands', S.nextArrival(sv0(), ctx({ claimed: false })) === null && S.nextArrival(sv0(), ctx({ has: () => false })) === null);
ok('nobody comes on the day the house goes up', S.nextArrival(sv0(), ctx({ houseDay: 10 })) === null && S.nextArrival(sv0(), ctx({ houseDay: 9 })) === 'endellion');
ok('the first is Endellion (the draft\'s order); settlers whose work is missing wait', S.nextArrival(sv0(), ctx()) === 'endellion' && S.nextArrival({ ...sv0(), s: { endellion: { st: 'home' } } }, ctx()) === 'wilmet');
ok('a settler whose building stands comes in order', S.nextArrival({ ...sv0(), s: { endellion: { st: 'home' } } }, ctx({ has: () => true })) === 'sennen');
ok('one at a time: nobody while someone waits for a home', S.nextArrival({ ...sv0(), s: { endellion: { st: 'waiting' } } }, ctx()) === null);
ok('a gap of days between arrivals', S.nextArrival({ ...sv0(), last: 9, s: { endellion: { st: 'home' } } }, ctx()) === null && S.nextArrival({ ...sv0(), last: 10 - S.TUNE.gapDays, s: { endellion: { st: 'home' } } }, ctx()) === 'wilmet');
ok('one who left comes back only after returnDays', S.nextArrival({ ...sv0(), s: { endellion: { st: 'left', left: 5 } } }, ctx()) === 'wilmet' && S.nextArrival({ ...sv0(), s: { endellion: { st: 'left', left: 10 - S.TUNE.returnDays } } }, ctx()) === 'endellion');
// mornings: arriving, waiting too long, leaving, working
let sv = sv0(), ev = S.morning(sv, ctx({ day: 3 }));
ok('a morning brings the first settler, waiting for a home', ev.length === 1 && ev[0].k === 'arrive' && sv.s.endellion.st === 'waiting' && sv.last === 3);
let left = null; for (let d = 4; d < 4 + S.TUNE.waitDays + 1 && !left; d++) { const e = S.morning(sv, ctx({ day: d })); if (e.some((x) => x.k === 'leave')) left = d; }
ok(`with no home she sails on after ${S.TUNE.waitDays} unhappy days, with the reason`, left === 3 + S.TUNE.waitDays && sv.s.endellion.st === 'left', left);
sv = sv0(); S.morning(sv, ctx({ day: 3 }));
sv.h.p1 = { style: 'palm', size: 'medium', addon: true, who: 'endellion' }; Object.assign(sv.s.endellion, { st: 'home', plot: 'p1', talk: 3 });
ev = S.morning(sv, ctx({ day: 4 }));
ok('housed as she asked: happy, works, and the next one can come later', sv.s.endellion.mood >= S.TUNE.unhappy && ev.some((e) => e.k === 'work' && e.id === 'endellion'));
sv = sv0(); sv.s.endellion = { ...S.newRec(3), st: 'home', plot: 'p1', talk: 3 }; sv.h.p1 = { style: 'palm', size: 'small', addon: false, who: 'endellion' }; sv.last = 3;
const evs = []; for (let d = 4; d < 4 + S.TUNE.leaveDays; d++) evs.push(...S.morning(sv, ctx({ day: d })));
ok(`housed badly (too small, no yard), she warns you, then leaves after ${S.TUNE.leaveDays} unhappy days; the house stands empty`, evs.some((e) => e.k === 'warn' && e.id === 'endellion') && sv.s.endellion.st === 'left' && sv.h.p1 && sv.h.p1.who === null, evs.map((e) => e.k).join());
// talk lines
ok('talking: the arriving line first, then why, then the request, then work and evening lines', S.talkLine(E, { n: 0, status: 'waiting', hour: 10 }).line === E.arriving && S.talkLine(E, { n: 1, status: 'waiting', hour: 10 }).line === E.why
  && S.talkLine(E, { n: 1, status: 'home', req: 0, hour: 10 }).ask && S.talkLine(E, { n: 2, status: 'home', req: 1, atWork: true, hour: 10 }).line === E.atWork && S.talkLine(E, { n: 2, status: 'home', req: 1, hour: 19 }).line === E.evening
  && S.talkLine(E, { n: 3, status: 'home', req: 2, carrying: true }).give);
// save
const cs = S.cleanSettlersSave({ day: 5, last: 4, s: { endellion: { st: 'home', plot: 'p1', mood: 70, n: 3, req: 2 }, sennen: { st: 'home', plot: 'p2' }, bogus: { st: 'home' } }, h: { p1: { style: 'stone', size: 'medium', addon: 1, who: 'endellion' }, p9: { style: 'stone', size: 'large', who: null }, p99: { style: 'palm', size: 'small' } }, keep: [E.gift, 'junk'] });
ok('a save keeps the houses and settlers; a house too big for its plot, an unknown plot and unknown people are dropped', cs.h.p1 && cs.h.p1.who === 'endellion' && !cs.h.p9 && !cs.h.p99 && cs.s.endellion.st === 'home' && cs.s.endellion.req === 2 && !cs.s.bogus && cs.keep.length === 1);
ok('a settler "at home" with no house goes back to waiting', cs.s.sennen.st === 'waiting' && cs.s.sennen.plot === null);
ok('an old save without settlers loads empty', JSON.stringify(S.cleanSettlersSave(undefined)) === JSON.stringify(S.defaultSettlers()));

console.log(fail ? `${fail} FAILED` : 'all passed');
process.exit(fail ? 1 : 0);
