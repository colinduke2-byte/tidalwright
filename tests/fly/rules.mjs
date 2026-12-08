// Node test of the fly fishing rules (fly-rules.js): no browser, no network.
//   node --import ./tests/zone/on-index.mjs tests/fly/rules.mjs
// 1. every fly is matched to the fish it was tied for, and every fish of the flats has a fly; 2. the numbers hang together;
// 3. the cast: release timing, carried line, reach; 4. the spook rules (on its head, lined, splash, false casts, wading) and the
// lead; 5. the strip retrieve and the strip strike; 6. keep or release, from the data; 7. every fly fish can be landed on fly
// tackle (fight.js) inside the backing; 8. the save record and the income model.
import { register } from 'node:module';
import { pathToFileURL } from 'node:url';
const ROOT = new URL('../../', import.meta.url).pathname;
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s, c, n) { if (s === 'three') return { url: ${JSON.stringify(pathToFileURL(ROOT + 'vendor/three.module.js').href)}, shortCircuit: true }; return n(s, c); }`));
const R = await import(pathToFileURL(ROOT + 'fly-rules.js').href);
const { ALL_SPECIES, weightOf } = await import(pathToFileURL(ROOT + 'sealife.js').href);
const { newFight, stepFight, profileOf, ruleOf, rodCatchable, BEHAVIOUR, TUNE, FIGHT } = await import(pathToFileURL(ROOT + 'fight.js').href);
const { FLY, FLIES, FLY_BY, FLY_SPECIES } = R;
let fails = 0; const ok = (n, c, i = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (i ? '  ' + i : '')); if (!c) fails++; };
const byId = (id) => ALL_SPECIES.find((s) => s.id === id);
const rng = (seed) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const near = (a, b, e = 1e-9) => Math.abs(a - b) <= e;

// ---------------------------------------------------------------- 1. flies and fish
const tied = { 'fly-shrimp': 'bonefish', 'fly-crab': 'permit', 'fly-minnow': 'tarpon', 'fly-worm': 'blackdrum' };
for (const [fly, sp] of Object.entries(tied)) ok(`${FLY_BY[fly].name} is tied for ${sp}`, R.flyMatch(sp, fly) === FLY.match.target && R.bestFlyFor(sp).id === fly);
ok('snook and needlefish take the minnow fly best', R.bestFlyFor('snook').id === 'fly-minnow' && R.bestFlyFor('needlefish').id === 'fly-minnow');
for (const id of FLY_SPECIES) {
  const sp = byId(id);
  ok(`${id}: a real species, caught on a rod`, !!sp && rodCatchable(sp));
  ok(`${id}: one fly is made for it`, FLIES.some((f) => f.targets.includes(id)) || R.bestFlyFor(id) && R.flyMatch(id, R.bestFlyFor(id).id) >= FLY.match.also, R.bestFlyFor(id)?.id);
}
for (const f of FLIES) {
  ok(`${f.id}: every fish it names is on the flats`, [...f.targets, ...f.also].every((id) => FLY.species[id]));
  ok(`${f.id}: sentence-case name and a description`, /^[A-Z][a-z ]+$/.test(f.name) && f.name.endsWith(' fly') && /\.$/.test(f.desc));
}
ok('a fly not tied for a fish matches it poorly', R.flyMatch('tarpon', 'fly-worm') === FLY.match.other && R.flyMatch('bonefish', 'nope') === 0);
ok('the match order is target > also > other', FLY.match.target > FLY.match.also && FLY.match.also > FLY.match.other && FLY.match.other > 0);

// ---------------------------------------------------------------- 2. the numbers
ok('fly prices follow PROGRESSION.md (50 for 2)', FLY.kit.flyPrice === 50 && FLY.kit.flyPack === 2);
ok('the rod costs between the fibreglass (120) and carbon (400) rods', FLY.kit.rod > 120 && FLY.kit.rod < 400);
ok('the good release window sits in the forward stroke', FLY.timing.early >= 0.5 && FLY.timing.good[0] > FLY.timing.early && FLY.timing.good[1] < 1);
ok('a full carry shoots nearly all the fly line, never more', FLY.line.carry * (1 + FLY.line.shoot) >= FLY.line.len * 0.95 && FLY.line.carry < FLY.line.len);
ok('the strip gap window is ordered', FLY.strip.gap[0] < FLY.strip.gap[1] && FLY.strip.give < FLY.strip.eatAt);
ok('the strike sweet spot is inside the take window', FLY.take.sweet[0] >= 0 && FLY.take.sweet[1] < FLY.take.window && FLY.take.hold < FLY.take.window);
for (const [id, S] of Object.entries(FLY.species)) ok(`${id}: depth band inside wading water`, S.depth[0] > 0 && S.depth[0] < S.depth[1] && S.depth[1] <= 2.6 && S.wary > 0 && S.wary < 1);
ok('a fish notices a fly further off than a cast lands on its head', Object.values(FLY.see).every((r) => r > FLY.spook.hitR * 5));

// ---------------------------------------------------------------- 3. the cast
ok('stroke phase wraps', near(R.strokePhase(0), 0) && near(R.strokePhase(FLY.stroke * 2.25), 0.25, 1e-9));
ok('the rod goes back on the back cast and forward on the forward cast', R.rodElevation(0.4) > R.rodElevation(0.05) && R.rodElevation(0.9) < R.rodElevation(0.55));
ok('a release on the back cast piles up', R.releaseKind(0.3).kind === 'pile');
ok('a release early in the forward stroke is wide', R.releaseKind(0.55).kind === 'early');
ok('a release in the good window is clean', R.releaseKind(0.7).kind === 'clean' && R.releaseKind(FLY.timing.good[0]).kind === 'clean');
ok('a release after the stop slaps down', R.releaseKind(0.95).kind === 'late');
const splashes = ['clean', 'early', 'pile', 'late'].map((k) => FLY.release[k].splash);
ok('a clean release is the quietest', splashes[0] === Math.min(...splashes), splashes.join(' '));
let mono = true; for (let n = 1; n < 12; n++) if (R.carriedAfter(n) < R.carriedAfter(n - 1)) mono = false;
ok('each false cast carries more line, up to the most a cast holds', mono && R.carriedAfter(0) === FLY.line.start && R.carriedAfter(50) === FLY.line.carry);
ok('the reach is never past the fly line', R.castReach(FLY.line.carry) <= FLY.line.len && R.castReach(10) > 10);
{ const c = R.presentCast(12, R.carriedAfter(3), 0.7); ok('a clean cast in reach lands at the aim', c.kind === 'clean' && near(c.dist, 12) && !c.short && near(c.splash, FLY.release.clean.splash), JSON.stringify(c)); }
{ const c = R.presentCast(25, R.carriedAfter(1), 0.7); ok('too little line carried falls short', c.short && c.dist < 25); }
{ const c = R.presentCast(15, R.carriedAfter(3), 0.3); ok('a piled cast falls short of the aim', c.kind === 'pile' && c.short); }
{ const a = R.presentCast(R.castReach(R.carriedAfter(3)), R.carriedAfter(3), 0.7), b = R.presentCast(8, R.carriedAfter(3), 0.7); ok('shooting all the line out splashes more', a.splash > b.splash); }
ok('a flick is at least the shortest cast', R.presentCast(1, 5, 0.7).dist === FLY.line.minCast);

// ---------------------------------------------------------------- 4. spooking and the lead
const fish = (o = {}) => ({ x: 0, z: 0, hx: 0, hz: 1, show: 'tail', wary: 0.6, lead: 1.6, ...o });   // heading +z
const J = (f, x, z, splash = FLY.release.clean.splash, ax = 12, az = 0) => R.judgeCast(f, x, z, splash, ax, az, {});
ok('a fly on its head spooks it', J(fish(), 0, 0.3).res === 'spooked');
ok('the line across its back lines it', J(fish(), -3, 0.5, 0.12, 6, 0).res === 'lined');
ok('a fly well short of the fish does not line it', J(fish(), 4, 1.6, 0.12, 12, 0).res !== 'lined');
{ const q = J(fish(), 0, 1.6); ok('a fly a lead ahead on its path is seen well', q.res === 'seen' && q.q > 0.9, JSON.stringify(q)); }
{ const q = J(fish(), 0, -2); ok('a fly behind it is not seen', q.res === 'unseen'); }
{ const q = J(fish(), 0, 12); ok('a fly out of sight is not seen', q.res === 'unseen'); }
{ const a = J(fish(), 0, 1.6).q, b = J(fish(), 1.2, 1.6).q, c = J(fish(), 0, 4).q; ok('the lead quality falls off the path and far ahead', a > b && a > c, `${a.toFixed(2)} ${b.toFixed(2)} ${c.toFixed(2)}`); }
ok('a slap spooks a fish a clean cast would not', J(fish(), 0, 1.6, FLY.release.late.splash).res === 'spooked' && J(fish(), 0, 1.6).res === 'seen');
ok('a wary permit spooks at a splash a redfish ignores', J(fish({ wary: 0.92 }), 0, 2.2, 0.35).res === 'spooked' && J(fish({ wary: 0.3 }), 0, 2.2, 0.35).res !== 'spooked');
ok('a rolling tarpon sees a fly further than a tailing bonefish', J(fish({ show: 'roll', lead: 3 }), 0, 9).res === 'seen' && J(fish(), 0, 9).res === 'unseen');
ok('false casting far off never spooks', R.falseCastSpook(fish(), 0, -20, 0, 1) === 0);
ok('false casting close in front spooks more than to the side', R.falseCastSpook(fish(), 0, -6, 0, 1) > R.falseCastSpook(fish(), 0, -6, 1, 0));
ok('a wary fish spooks at false casts more', R.falseCastSpook(fish({ wary: 0.9 }), 0, -6, 0, 1) > R.falseCastSpook(fish({ wary: 0.3 }), 0, -6, 0, 1));
ok('a false-cast spook chance is small', R.falseCastSpook(fish({ wary: 0.95 }), 0, -1, 0, 1) < 0.1);
ok('wading slowly never spooks', R.wadeSpook(fish(), 3, FLY.wade.push) === 0);
ok('wading fast spooks close fish, not far ones', R.wadeSpook(fish(), 3, 3) > 0 && R.wadeSpook(fish(), FLY.wade.pushR + 1, 3) === 0);
ok('segDist', near(R.segDist(0, 1, -1, 0, 1, 0), 1) && near(R.segDist(3, 0, -1, 0, 1, 0), 2));

// ---------------------------------------------------------------- 5. the retrieve and the strike
const [lo, hi] = FLY.strip.gap;
ok('a well-timed strip adds interest', R.interestOnStrip(0.4, (lo + hi) / 2, 1) > 0.4);
ok('a hurried strip loses it', R.interestOnStrip(0.4, lo * 0.3, 1) < 0.4);
ok('the right fly gains faster than a wrong one', R.interestOnStrip(0.4, 0.8, 1) > R.interestOnStrip(0.4, 0.8, FLY.match.other));
ok('a minnow fly left sitting loses the fish', R.interestSitting(0.5, hi + 1, 1, 1, FLY_BY['fly-minnow'].still) < 0.5);
ok('a crab fly may sit: a permit keeps interest', R.interestSitting(0.5, hi + 1, 1, 1, FLY_BY['fly-crab'].still) >= 0.5);
{ let I = FLY.strip.seen, n = 0; while (I < FLY.strip.eatAt && n < 40) { I = R.interestOnStrip(I, 0.9, 1); n++; } ok('a seen fish eats after a handful of good strips', n >= 2 && n <= 8, `${n} strips`); }
ok('a strike in the sweet spot holds solidly', R.strikeHold(0.2, 0.3) === 1);
ok('a twitch, not a strip strike, pulls the fly away', R.strikeHold(0.2, FLY.take.hold * 0.5) === 0);
ok('a strike after it spat the fly is nothing', R.strikeHold(FLY.take.window + 0.1, 0.5) === 0);
ok('an early or late strike holds less', R.strikeHold(0.02, 0.3) > 0 && R.strikeHold(0.02, 0.3) < 1 && R.strikeHold(0.7, 0.3) < 1);

// ---------------------------------------------------------------- 6. keep or release
ok('tarpon is let go for the register (not eaten)', R.flyRule('tarpon') === 'release');
ok('bonefish and permit may be kept or let go', R.flyRule('bonefish') === 'choice' && R.flyRule('permit') === 'choice');
let bad = []; for (const sp of ALL_SPECIES) if (ruleOf(sp) !== 'keep' && R.flyRule(sp) !== 'release') bad.push(sp.id);
ok('every release-only species is released', bad.length === 0, bad.join(' '));
for (const id of FLY_SPECIES) ok(`${id}: rule ${R.flyRule(id)}`, ['release', 'choice'].includes(R.flyRule(id)));

// ---------------------------------------------------------------- 7. landing on fly tackle
function flyFight(sp, seed) {
  const rnd = rng(seed), f = {}, wt = weightOf(sp, sp.length);
  const env = { ox: 0, oz: 0, rnd, lineStrength: FLY.fight.strength, reelSpeed: FLY.fight.reel, depthAt: () => 1.2, landR: FLY.fight.landR, drag: FLY.fight.drag,
    jumper: false, awayV: 0, maxLine: FLY.line.len + FLY.line.backing, cover: '', coverDist: TUNE.coverDist, landStam: FIGHT.tired };
  newFight(f, wt, 0, 14, 0, 0, rnd, profileOf(sp), { hook: 1, dep: 0.5 });
  let t = 0, held = false, maxL = 0;
  while (t < 600) {
    const want = f.phase !== 'run' && f.jump < 0 && f.T < 0.7;
    held = want; const ev = stepFight(f, held, 1 / 30, env); t += 1 / 30; maxL = Math.max(maxL, f.L);
    if (ev === 'land' || ev === 'snap' || ev === 'cut' || ev === 'thrown' || ev === 'pulled') return { ev, t, maxL };
  }
  return { ev: 'time', t, maxL };
}
for (const id of FLY_SPECIES) {
  const sp = byId(id); const res = []; for (let s = 1; s <= 6; s++) res.push(flyFight(sp, s * 977));
  const landed = res.filter((r) => r.ev === 'land').length;
  ok(`${id}: landed on fly tackle by a careful angler`, landed >= 4, res.map((r) => `${r.ev}:${r.t.toFixed(0)}s:${r.maxL.toFixed(0)}m`).join(' '));
}
{ const r = []; for (let s = 1; s <= 6; s++) r.push(flyFight(byId('tarpon'), s * 131)); ok('a tarpon takes line into the backing', r.some((x) => x.maxL > FLY.line.len), r.map((x) => x.maxL.toFixed(0)).join(' ')); }

// ---------------------------------------------------------------- 8. the save and the income
{ const g = R.normalizeFly(undefined); ok('a new save has an empty kit', g.rod === false && g.line === false && g.cur === null && Object.keys(g.n).length === 0 && g.landed === 0); }
{ const g = R.normalizeFly({ rod: 1, line: true, n: { 'fly-crab': 3, 'bogus': 4, 'fly-worm': 0 }, cur: 'fly-worm', landed: 'x' }); ok('an old or damaged save is cleaned', g.rod === true && g.n['fly-crab'] === 3 && !('bogus' in g.n) && !('fly-worm' in g.n) && g.cur === 'fly-crab' && g.landed === 0); }
ok('kitReady names what is missing', /no fly rod/.test(R.kitReady({})) && /no line/.test(R.kitReady({ rod: true })) && /no flies/.test(R.kitReady({ rod: true, line: true })) && R.kitReady({ rod: true, line: true, cur: 'fly-crab' }) === '');
{ const g = R.normalizeFly({ rod: true, line: true, n: { 'fly-crab': 1, 'fly-shrimp': 2 }, cur: 'fly-shrimp' }); ok('next fly cycles the box', R.nextFly(g) === 'fly-crab' && R.nextFly(R.normalizeFly({ n: { 'fly-crab': 1 } })) === null); }
ok('stand: waist deep is the limit, the sand by the water is fine', R.standCheck(0.8, 0) === '' && /Too deep/.test(R.standCheck(1.2, 0)) && R.standCheck(0, 2) === '' && /Walk down/.test(R.standCheck(0, 9)));
ok('tarpon show at dusk more than at noon', R.showWeight('tarpon', 18.5, false) > R.showWeight('tarpon', 12, false) && R.showWeight('tarpon', 12, true) > R.showWeight('tarpon', 12, false));
ok('bonefish are the commonest fish of the flat by day', FLY_SPECIES.every((id) => R.showWeight('bonefish', 12, false) >= R.showWeight(id, 12, false)));
{ const seen = new Set(); for (let i = 0; i < 200; i++) seen.add(R.pickShow(12, false, i / 200)); ok('every fly species can show by day', FLY_SPECIES.every((id) => seen.has(id)), [...seen].join(' ')); }
{ const inc = R.flyIncome(() => 20, (id) => (id === 'tarpon' ? 60 : 0)); ok('fly fishing earns a modest income', inc.coinsPerH > 0 && inc.fishPerH > 5 && inc.fishPerH < 20, JSON.stringify(inc)); }
ok('fly fish in BEHAVIOUR', FLY_SPECIES.every((id) => BEHAVIOUR[id] || byId(id)));

// ---------------------------------------------------------------- 9. the old "Flats fly" lure is retired (tackle.js), its stock goes to the fly box
{
  const T = await import(pathToFileURL(ROOT + 'tackle.js').href);
  ok('the old Flats fly lure is gone from the tackle table', !T.TACKLE_BY.fly);
  const old = T.normalizeTackle({ v: 2, own: ['bait', 'spoon', 'fly'], n: { spoon: 1, fly: 3 }, cur: 'fly' });
  ok('an old save with flats flies loads: the lure is dropped, the count kept for the fly box, the rod falls back to bait', !old.own.includes('fly') && !('fly' in old.n) && old.flyCarry === 3 && old.cur === 'bait' && old.own.includes('spoon'), JSON.stringify(old));
  const again = T.normalizeTackle(old); ok('normalising again does not count them twice', again.flyCarry === 3);
  ok('an old save that owned one but has no count carries a pack of two', T.normalizeTackle({ v: 1, own: ['bait', 'fly'] }).flyCarry === 2);
  ok('a save without them has nothing to carry', !T.normalizeTackle({ v: 2, own: ['bait'], n: {} }).flyCarry);
}
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
