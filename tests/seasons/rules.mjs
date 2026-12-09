// Seasons (Phase 8, agent seasons): the pure rules of seasons-rules.js. No browser:
//   node tests/seasons/rules.mjs        (V=1 prints every check)
// The calendar and its four seasons, old saves (they start on the first of January), the year events, the water
// temperature, the runs and migrations, the fish and event weights, the festivals, the storm season (schedule, eye,
// signs, warning) and the weather hook. Includes randomised property checks.
import * as R from '../../seasons-rules.js';

let fails = 0, passes = 0;
const ok = (c, msg, v = '') => { if (c) passes++; else fails++; if (!c || process.env.V) console.log(`${c ? 'PASS' : 'FAIL'} ${msg}${v !== '' ? ' : ' + JSON.stringify(v) : ''}`); };
let seed = 4242; const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
const ri = (n) => Math.floor(rnd() * n);

// ---- 1. the calendar
{
  const c1 = R.calendar(1, 0, 7);
  ok(c1.month === 11 && c1.season === 'cool' && c1.dom === 1, 'a new game starts on the first of December, in the cooler weeks', c1);
  const c4 = R.calendar(4, 0, 7);
  ok(c4.month === 0 && c4.season === 'dry' && c4.year === 1, 'game day 4 is the first of January of year 1', c4);
  ok(R.YEAR_DAYS === 36, 'a year is 36 game days');
  const counts = {}; for (let d = 4; d < 4 + 36; d++) { const s = R.calendar(d, 0).season; counts[s] = (counts[s] ?? 0) + 1; }
  ok(counts.dry === 9 && counts.rains === 12 && counts.storm === 9 && counts.cool === 6, 'season lengths follow the months (3, 4, 3, 2)', counts);
  // every day maps into one season, the months run in order, and the year counts up
  let bad = null;
  for (let i = 0; i < 2000; i++) {
    const d = 1 + ri(5000), off = ri(36), h = rnd() * 24, a = R.calendar(d, off, h), b = R.calendar(d + 1, off, h);
    if (!R.SEASON_BY_ID[a.season] || !R.SEASON_BY_ID[a.season].months.includes(a.month)) { bad = ['season', d, off, a]; break; }
    if (!(b.month === a.month || b.month === (a.month + 1) % 12)) { bad = ['order', d, off, a.month, b.month]; break; }
    if (b.year < a.year || b.year > a.year + 1) { bad = ['year', d, off]; break; }
    if (a.dom < 1 || a.dom > R.DPM || a.seasonDay < 1 || a.seasonDay > a.seasonDays) { bad = ['dom', a]; break; }
  }
  ok(!bad, 'property: months in order, each day in its season, the year counts up', bad ?? '');
}

// ---- 2. old saves
{
  const g = { day: 37, time: 600 }; const s = R.ensureSave(g);
  const cal = R.calendar(37, s.off, 10);
  ok(cal.month === 0 && cal.dom === 1, 'an old save on day 37 starts on the first of January', cal);
  ok(g.seasons === s && s.v === 1 && Number.isInteger(s.off), 'the record is saved under state.g.seasons', s);
  const n = { day: 1 }; R.ensureSave(n);
  ok(n.seasons.off === 0, 'a new game (day 1) keeps the December calendar', n.seasons);
  const kept = { day: 50, seasons: { v: 1, off: 7, fest: { x: 1 }, seen: {} } }; R.ensureSave(kept);
  ok(kept.seasons.off === 7 && kept.seasons.fest.x === 1, 'a save that has a season record keeps it');
  const broken = { day: 12, seasons: { off: 'x' } }; R.ensureSave(broken);
  ok(broken.seasons.off === 0 && typeof broken.seasons.fest === 'object', 'a broken record is repaired, not thrown away');
  let bad = null;
  for (let i = 0; i < 500; i++) {
    const d = 2 + ri(20000), o = R.oldSaveOffset(d), c = R.calendar(d, o, 6);
    if (c.month !== 0 || c.dom !== 1 || o < 0 || o >= 36) { bad = [d, o, c]; break; }
    // no storm on the day of loading, nor the next three weeks of play (the storm months are seven months off)
    for (let G = (d - 1) * 24; G < (d - 1 + 21) * 24; G += 1) if (R.stormNear(G, o, [-24, 14])) { bad = ['storm', d, G]; break; }
    if (bad) break;
  }
  ok(!bad, 'property: any old save lands on the first of January, with no storm for 21 game days', bad ?? '');
  ok(R.ensureSave(null) === null, 'no save, no record');
}

// ---- 3. year events and water temperature
{
  let s = 0, h = 0; for (let y = 0; y < 400; y++) { const e = R.yearEvents(y); if (e.sargassum) s++; if (e.hotReef) h++; }
  ok(s > 100 && s < 180 && h > 80 && h < 160, 'year events roll per year at about their chances', { sargassum: s, hotReef: h });
  ok(JSON.stringify(R.yearEvents(9)) === JSON.stringify(R.yearEvents(9)), 'year events are the same every time for a year');
  let lo = 99, hi = 0, jump = 0;
  for (let d = 1; d < 1 + 36 * 6; d++) for (let hh = 0; hh < 24; hh += 2) {
    const t = R.waterTemp(d, 0, hh), t2 = R.waterTemp(d, 0, hh + 2); lo = Math.min(lo, t); hi = Math.max(hi, t); jump = Math.max(jump, Math.abs(t2 - t));
  }
  ok(lo >= 26 && hi <= 30.5, 'water stays between 26 and 30.5 °C', { lo: +lo.toFixed(2), hi: +hi.toFixed(2) });
  ok(jump < 0.1, 'the water warms and cools smoothly (under 0.1 °C in two hours)', +jump.toFixed(3));
  const feb = R.waterTemp(R.dayOfCal(36 * 2 + 4, 0), 0), sep = R.waterTemp(R.dayOfCal(36 * 2 + 25, 0), 0);
  ok(sep - feb > 2.5, 'the storm months are much warmer than the dry months', { feb: +feb.toFixed(2), sep: +sep.toFixed(2) });
  // a hot year is warmer late in the storm months than an ordinary one
  let hot = -1, cold = -1; for (let y = 1; y < 60 && (hot < 0 || cold < 0); y++) { if (R.yearEvents(y).hotReef) { if (hot < 0) hot = y; } else if (cold < 0) cold = y; }
  const tHot = R.waterTemp(R.dayOfCal(hot * 36 + 25, 0), 0), tCold = R.waterTemp(R.dayOfCal(cold * 36 + 25, 0), 0);
  ok(tHot - tCold > 0.6, 'a hot year on the reef is warmer in September', { hot, cold, tHot: +tHot.toFixed(2), tCold: +tCold.toFixed(2) });
}

// ---- 4. runs and migrations
{
  const day = (month, dom = 1, year = 2) => R.dayOfCal(year * 36 + month * 3 + dom - 1, 0);
  ok(R.runOn('humpbacks', day(1), 0, 11) && !R.runOn('humpbacks', day(5), 0, 11), 'humpbacks in the dry months only');
  ok(R.runOn('tarpon', day(4), 0, 7) && !R.runOn('tarpon', day(8), 0, 7), 'tarpon in the first rains');
  ok(R.runOn('flyingfish', day(11), 0, 9) && R.runOn('flyingfish', day(5), 0, 9) && !R.runOn('flyingfish', day(8), 0, 9), 'flyingfish from the cooler weeks through the first rains');
  ok(R.runOn('frigatebirds', day(0), 0, 9) && !R.runOn('frigatebirds', day(6), 0, 9), 'frigatebirds in the cooler weeks into the dry months');
  ok(R.runOn('turtles', day(5), 0, 6) && !R.runOn('turtles', day(5), 0, 13) && !R.runOn('turtles', day(1), 0, 6), 'turtle tracks at dawn, from the first rains into the storm months');
  ok(R.runOn('landcrabs', day(4), 0, 19, { wet: 0.8 }) && !R.runOn('landcrabs', day(4), 0, 12, { wet: 0.8 }) && !R.runOn('landcrabs', day(9), 0, 19, { wet: 0.8 }), 'land crabs on damp evenings of the first rains');
  // grouper: the nights around a full moon in the dry months
  let g = 0, gOut = 0; for (let d = day(0, 1); d < day(3, 1); d++) if (R.runOn('grouper', d, 0, 22)) g++;
  for (let d = day(4, 1); d < day(7, 1); d++) if (R.runOn('grouper', d, 0, 22)) gOut++;
  ok(g >= 2 && gOut === 0, 'Nassau grouper gather around the full moons of the dry months only', { g, gOut });
  // coral spawn: settled nights after a full moon in the storm months, never in a storm
  let cs = 0, csStorm = 0; for (let d = day(7, 1); d < day(10, 1); d++) { if (R.runOn('coralspawn', d, 0, 21.5)) cs++; if (R.runOn('coralspawn', d, 0, 21.5, { storm: 0.8 })) csStorm++; }
  ok(cs >= 1 && csStorm === 0, 'coral spawn after a full moon in the storm months, not in a storm', { cs, csStorm });
  // year events show only in their year
  let sy = -1, ny = -1; for (let y = 1; y < 60 && (sy < 0 || ny < 0); y++) { if (R.yearEvents(y).sargassum) { if (sy < 0) sy = y; } else if (ny < 0) ny = y; }
  ok(R.runOn('sargassum', day(5, 1, sy), 0, 12) && !R.runOn('sargassum', day(5, 1, ny), 0, 12), 'the heavy sargassum year comes only in its year', { sy, ny });
  ok(R.runsOfSeason(day(1)).includes('humpbacks') && !R.runsOfSeason(day(1)).includes('tarpon'), 'runsOfSeason lists the season\'s runs');
  ok(R.runPlaceK(R.RUN_BY_ID.humpbacks, 700, 6700) === 1 && R.runPlaceK(R.RUN_BY_ID.humpbacks, 0, 0) === 0, 'run places: inside and outside');
  // every run is on at some hour of its season, and never outside its months
  let bad = null;
  for (const Rn of R.RUNS) {
    let any = false;
    for (let y = 1; y < 40 && !any; y++) for (const m of Rn.months) for (let dd = 1; dd <= 3 && !any; dd++) for (let h = 0; h < 24; h += 0.5) if (R.runOn(Rn, day(m, dd, y), 0, h, { wet: 1 })) { any = true; break; }
    if (!any) { bad = ['never', Rn.id]; break; }
    for (let i = 0; i < 300; i++) { const d = 1 + ri(3000), h = rnd() * 24; if (R.runOn(Rn, d, 0, h, { wet: 1 }) && !Rn.months.includes(R.calendar(d, 0, h).month)) { bad = ['out', Rn.id, d]; break; } }
    if (bad) break;
  }
  ok(!bad, 'property: every run shows in its months and never outside them', bad ?? '');
}

// ---- 5. fish, events and encounters
{
  const day = (month) => R.dayOfCal(2 * 36 + month * 3, 0);
  ok(R.fishMul('flyingfish', day(1)) > 1.5 && R.fishMul('flyingfish', day(8)) < 0.5, 'flyingfish: many in the dry months, few in the storm months');
  ok(R.fishMul('mahi', day(5)) > 1.5, 'mahi-mahi under the weed in the first rains');
  ok(R.fishMul('nassaugrouper', day(1), 0, 12, 2210, -1530) > 2 && R.fishMul('nassaugrouper', day(1), 0, 12, 0, 0) === 1, 'Nassau grouper gather at the Palm Ring drop only');
  ok(R.fishMul('calicobass', day(1)) > R.fishMul('calicobass', day(8)), 'kelp fish do better in cool water');
  ok(R.fishMul('yellowfin', day(8)) > R.fishMul('yellowfin', day(1)), 'tuna do better in warm water');
  ok(R.fishMul('nosuchfish', day(3)) === 1 && R.fishMul('', day(3)) === 1, 'other fish are unchanged');
  let bad = null;
  for (let i = 0; i < 3000; i++) { const id = ['flyingfish', 'mahi', 'tarpon', 'snook', 'nassaugrouper', 'calicobass', 'yellowfin', 'snapper'][ri(8)], m = R.fishMul(id, 1 + ri(4000), ri(36), rnd() * 24, rnd() * 9000 - 4500, rnd() * 9000 - 4500); if (!(m > 0.1 && m < 4)) { bad = [id, m]; break; } }
  ok(!bad, 'property: fish factors stay between 0.1 and 4', bad ?? '');
  ok(R.eventMul('tarpon', day(4)) > 2 && R.eventMul('tarpon', day(1)) < 0.5, 'the tarpon migration comes with the first rains');
  ok(R.eventMul('squidnight', day(4)) === 1, 'squid nights are not seasonal');
  ok(R.spawningPick(day(1))?.spot === 'coral-heads' && R.spawningPick(day(5)) === null, 'the dry months\' full moon brings the groupers to the Palm Ring drop');
  ok(R.encounterMul('whale', day(1), 0, 12, 700, 6700) === 5 && R.encounterMul('whale', day(1), 0, 12, 0, 0) === 2.5 && R.encounterMul('whale', day(6)) === 0, 'humpbacks: likelier on the winter banks, none in the summer');
  ok(R.encounterMul('whale', day(11)) > 0 && R.encounterMul('whale', day(11)) < 1, 'a few early humpbacks in December');
  ok(R.encounterMul('nesting', day(5)) > 2 && R.encounterMul('nesting', day(1)) < 0.5, 'turtles nest from the first rains into the storm months');
  ok(R.encounterMul('dolphins', day(5)) === 1, 'other encounters are unchanged');
}

// ---- 6. festivals
{
  const seen = {};
  for (let d = 1; d < 1 + 36 * 3; d++) { const F = R.festivalOn(d, 0); if (F) { seen[F.id] = (seen[F.id] ?? 0) + 1; const s = R.calendar(d, 0).season; if (s !== F.season) ok(false, 'festival in its season', [F.id, s]); } }
  ok(R.FESTIVALS.every((F) => seen[F.id] >= 2 && seen[F.id] <= 3), 'each festival comes once a year', seen);
  ok(R.festivalOn(3, 0)?.id === 'lamps', 'a new game sees Lamps on the landing on day 3');
  ok(R.festivalNow(3, 0, 5) === null && R.festivalNow(3, 0, 18)?.id === 'lamps' && R.festivalNow(3, 0, 23.5) === null, 'the festival runs from 06:00 to 23:00');
  const o = R.oldSaveOffset(40); ok(R.festivalOn(41, o)?.id === 'crossing', 'an old save has First crossing the day after it loads');
  const nx = R.nextFestival(1, 0, 8); ok(nx && nx.F.id === 'lamps' && nx.inDays === 2, 'next festival from day 1', nx && { id: nx.F.id, inDays: nx.inDays });
  const nx2 = R.nextFestival(3, 0, 23.5); ok(nx2 && nx2.F.id === 'crossing', 'a festival that is over is not next', nx2 && nx2.F.id);
  const names = ['morwenna', 'tam', 'demelza', 'lamp'];
  ok(R.FESTIVALS.every((F) => names.every((k) => typeof F.lines[k] === 'string' && F.lines[k].length > 10) && F.does.length === 3 && F.about), 'each festival has its four lines and three things to do');
  // Mooring day comes before the year's first storm
  let bad = null; for (let y = 1; y < 200; y++) { const md = R.festDay(R.FEST_BY_ID.mooring, y, 0); const E = R.gameHourOfCal(R.stormsOfYear(y)[0], 0); if (E + R.SIGNS[0].at < (md - 1) * 24 + 23) { bad = [y, md, E]; break; } }
  ok(!bad, 'property: Mooring day is over before the first storm\'s first sign', bad ?? '');
}

// ---- 7. the storm season
{
  let one = 0, two = 0, bad = null;
  for (let y = 0; y < 300; y++) {
    const S = R.stormsOfYear(y); if (S.length === 1) one++; else if (S.length === 2) two++; else { bad = ['count', y, S]; break; }
    for (const ch of S) { const c = Math.floor(ch / 24), m = Math.floor((c % 36) / 3); if (!R.SEASON_BY_ID.storm.months.includes(m)) { bad = ['month', y, m]; break; } }
    if (S.length === 2 && S[1] - S[0] < 4 * 24 - 24) { bad = ['gap', y]; break; }
    if (bad) break;
  }
  ok(!bad, 'property: one or two storms a year, all in the storm months', bad ?? '');
  ok(two > 50 && two < 160, 'a second storm in about a third of years', { one, two });
  ok(R.stormSigma(-20) === 0 && R.stormSigma(-1.5) > 0.55 && R.stormSigma(0) < 0.1 && R.stormSigma(1.5) > 0.55 && R.stormSigma(12) === 0, 'build, eye, back side, gone', [R.stormSigma(-1.5), R.stormSigma(0), R.stormSigma(1.5)].map((v) => +v.toFixed(2)));
  let jmp = 0; for (let t = -10; t < 10; t += 0.05) jmp = Math.max(jmp, Math.abs(R.stormSigma(t + 0.05) - R.stormSigma(t)));
  ok(jmp < 0.25, 'the storm builds and eases without a jump (step under 0.25 in 3 minutes of game time)', +jmp.toFixed(3));
  ok(Math.abs(R.stormVeer(-7)) > 0.3 && R.stormVeer(-7) * R.stormVeer(1.2) < 0, 'the wind shifts ahead of it and comes round behind the eye', [R.stormVeer(-7), R.stormVeer(1.2)].map((v) => +v.toFixed(2)));
  ok(R.stormPhase(-17) === 'signs' && R.stormPhase(-4) === 'approach' && R.stormPhase(0) === 'eye' && R.stormPhase(2) === 'storm' && R.stormPhase(6) === 'away' && R.stormPhase(20) === null, 'phases');
  ok(!R.warnDue(-16, true) && !R.warnDue(-15, false) && R.warnDue(-14, false) && R.warnDue(-12, true), 'the warning needs three signs, one of them strong (no single sign)');
  ok(R.signsBy(-12, false).every((S) => !S.glass) && R.signsBy(-12, true).some((S) => S.glass), 'the barometer sign needs a barometer');
  ok(R.SIGNS.length === 8 && new Set(R.SIGNS.map((S) => S.n)).size === 8, 'all eight signs of the draft');
  // the storm is found from any hour near it, for any offset
  bad = null;
  for (let i = 0; i < 300; i++) {
    const off = ri(36), y = 1 + ri(50), ch = R.stormsOfYear(y)[0], E = R.gameHourOfCal(ch, off), dt = -20 + rnd() * 30;
    const S = R.stormNear(E + dt, off); if (!S || Math.abs(S.E - E) > 1e-6 || Math.abs(S.dt - dt) > 1e-6) { bad = [off, y, dt, S]; break; }
  }
  ok(!bad, 'property: stormNear finds the storm from 20 hours before to 10 after', bad ?? '');
}

// ---- 8. the weather hook
{
  const day = (month, y = 2) => R.dayOfCal(y * 36 + month * 3 + 1, 0);
  const T = (d, h) => (d - 1) * 1200 + h * 50;
  const calm = R.adjustWeather(T(day(1), 12), 0, { sigma: 0, fog: 0.3, veer: 0 });
  ok(calm.sigma === 0 && calm.fog === 0.3 && calm.veer === 0, 'a calm day in the dry months stays exactly calm');
  const dry = R.adjustWeather(T(day(1), 12), 0, { sigma: 0.4, fog: 0, veer: 0 }), wet = R.adjustWeather(T(day(4), 12), 0, { sigma: 0.4, fog: 0, veer: 0 });
  ok(dry.sigma < 0.4 && wet.sigma > dry.sigma, 'fronts bite less in the dry months than in the first rains', [dry.sigma, wet.sigma]);
  const y = 3, E = R.gameHourOfCal(R.stormsOfYear(y)[0], 0);
  const atArm = R.adjustWeather((E - 1.5) * 50, 0, { sigma: 0, fog: 0, veer: 0 }), atEye = R.adjustWeather(E * 50, 0, { sigma: 0.5, fog: 0, veer: 0 });
  ok(atArm.sigma > 0.55 && atEye.sigma < 0.1, 'the storm overrides the fronts, and the eye is calm', [atArm.sigma, atEye.sigma].map((v) => +v.toFixed(2)));
  // a new game's first 20 days: no storm and never a season boost above the first rains'
  let bad = null; for (let t = 0; t < 20 * 1200; t += 300) { const o = R.adjustWeather(t, 0, { sigma: 0.3, fog: 0, veer: 0 }); if (o.sigma > 0.3 * 1.06 || R.stormNear(t / 50, 0, [-24, 14])) { bad = [t, o]; break; } }
  ok(!bad, 'a new game has no storm and no storm-month weather in its first 20 days', bad ?? '');
  // weatherMul eases across season turns
  let jmp = 0; for (let t = 0; t < 72 * 1200; t += 25) jmp = Math.max(jmp, Math.abs(R.weatherMul(t + 25) - R.weatherMul(t)));
  ok(jmp < 0.015, 'the season\'s weather eases from one season to the next (under 0.015 in 25 game seconds)', +jmp.toFixed(4));
}

console.log(`${fails ? 'FAIL' : 'ALL PASS'}: ${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
