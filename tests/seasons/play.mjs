// Seasons (Phase 8, agent seasons): the year in the real game. Browser, no web server:
//   node --import ./tests/zone/on-index.mjs tests/seasons/play.mjs
// Checks the hooks are in, a new game starts in December, an old save loads on the first of January, the festivals
// (dressing, E, prize once, the townsfolk's lines), the humpbacks and the nesting turtles following the season, the dry
// months' grouper aggregation, a storm (signs, warning, the build, the eye), the coral spawn, the land crabs, the turtle
// tracks and the sargassum mats, the journal page, and zero console errors.
import { open } from '../zone/harness.mjs';

let fails = 0, passes = 0;
const ok = (c, msg, v = '') => { if (c) passes++; else fails++; console.log(`${c ? 'PASS' : 'FAIL'} ${msg}${v !== '' ? ' : ' + JSON.stringify(v) : ''}`); };
const T = await open('index.html', 'play=1');
try {
  await T.page.waitForFunction(() => window.__tw && window.__tw.seasons && window.__tw.town, null, { timeout: 180000 });
  await T.ev(() => { window.__tw.noRender = true; });
  const st0 = await T.ev(() => window.__tw.seasons.status());
  ok(Object.entries(st0.hooks).every(([k, v]) => (k === 'encounters' ? v.length === 2 : v === true)), 'every hook is in', st0.hooks);
  const n0 = await T.ev(() => window.__tw.seasons.now());
  ok(n0.month === 11 && n0.season === 'cool' && n0.off === 0, 'a new game starts in December, in the cooler weeks', n0);

  // ---- an old save
  const old = await T.ev(() => {
    const S = window.__tw.state, g = JSON.parse(JSON.stringify(S.g)); delete g.seasons; g.day = 37; g.time = 9 / 24 * 1200;
    localStorage.setItem(S.saveKey, JSON.stringify(g)); S.load();
    return { now: window.__tw.seasons.now(), rec: S.g.seasons };
  });
  ok(old.now.month === 0 && old.now.dom === 1 && old.now.season === 'dry' && old.rec && Number.isInteger(old.rec.off), 'an old save on day 37 loads on the first of January', old.now);
  const saved = await T.ev(() => { const S = window.__tw.state; S.save(); const g = JSON.parse(localStorage.getItem(S.saveKey)); S.load(); return { off: g.seasons?.off, now: window.__tw.seasons.now() }; });
  ok(saved.off === old.rec.off && saved.now.month === 0, 'the calendar is saved and loads again the same', saved);

  // ---- festival at Gullhaven: First crossing
  const step = (s) => T.ev((s) => window.__tw.advance(s), s);
  await T.ev(() => { const tw = window.__tw; tw.seasons.goTo(0, 2); tw.state.g.time = 10 / 24 * 1200; const L = tw.town; window.__twTeleport(-1600, -3300 + 0, 'walk'); });
  for (let i = 0; i < 40; i++) { const r = await T.ev(() => !!window.__tw.town.layout); if (r) break; await step(1); }
  const q = await T.ev(() => { const S = window.__tw.town.layout.spots.quayRoot; window.__twTeleport(S.x + 1, S.z + 1, 'walk'); return S; });
  await step(1.5);
  const f1 = await T.ev(() => ({ st: window.__tw.seasons.status(), now: window.__tw.seasons.now(), line: window.__tw.seasons.townLine('morwenna'), tam: window.__tw.seasons.townLine('tam'), other: window.__tw.seasons.townLine('jory') }));
  ok(f1.now.festival === 'crossing' && f1.st.fest === 'crossing' && f1.st.dressing, 'First crossing is on at the Gullhaven quay, with bunting', f1.st);
  ok(f1.line === 'Register at the harbour office before you leave the berth.' && /little flags/.test(f1.tam) && f1.other === null, 'Morwenna and Old Tam say their festival lines', [f1.line, f1.tam]);
  const use = await T.ev(() => {
    const tw = window.__tw, S = tw.state, it = S.interactables.find((i) => i.id === 'seasons-festival'), m0 = S.g.money;
    it.use(); const m1 = S.g.money; it.use(); const m2 = S.g.money;
    return { label: it.label, paid: m1 - m0, again: m2 - m1, msg: tw.player.message };
  });
  ok(use.label === 'E join First crossing' && use.paid === 60 && use.again === 0, 'E joins the festival: the race prize once a year', use);
  const night = await T.ev(() => { const tw = window.__tw; tw.state.g.time = 23.5 / 24 * 1200; tw.advance(1); return tw.seasons.status(); });
  ok(night.fest === null && !night.dressing, 'the festival is over at 23:00', night);

  // ---- festival at Driftwood Key: First rain supper
  await T.ev(() => { const tw = window.__tw; tw.seasons.goTo(4, 2); tw.state.g.time = 17 / 24 * 1200; window.__twTeleport(2, -10, 'walk'); });
  await step(1.5);
  const f2 = await T.ev(() => ({ st: window.__tw.seasons.status(), dock: window.__tw.world.dock }));
  ok(f2.st.fest === 'rainsupper' && f2.st.dressing && Math.abs(f2.st.festPlace.x - f2.dock.x) < 2, 'First rain supper on the Driftwood Key landing, with bunting and lanterns', f2.st);

  // ---- humpbacks and turtles follow the season
  const enc = await T.ev(() => {
    const tw = window.__tw, K = tw.encounters.kinds, out = {};
    tw.seasons.goTo(1, 1); window.__twTeleport(700, 6700, 'swim'); tw.advance(1); out.dryBanks = K.whale.chance; out.dryNest = K.nesting.chance;
    window.__twTeleport(0, -300, 'swim'); tw.advance(1); out.dryHome = K.whale.chance;
    tw.seasons.goTo(5, 1); tw.advance(1); out.rainsWhale = K.whale.chance; out.rainsNest = K.nesting.chance;
    return out;
  });
  ok(enc.dryBanks > enc.dryHome && enc.dryHome > 0.012 && enc.rainsWhale === 0, 'humpbacks: most on the winter banks in the dry months, none in the first rains', enc);
  ok(enc.rainsNest > enc.dryNest * 4, 'turtles nest in the first rains, rarely in the dry months', enc);

  // ---- the dry months' full moon: Nassau groupers at the drop beyond Palm Ring
  const grp = await T.ev(async () => {
    const tw = window.__tw, E = await import('./events.js'), R = await import('./seasons-rules.js'), o = tw.seasons.now().off;
    const d0 = tw.state.g.day, out = { dry: [], other: [] };
    for (const e of E.fishEventsBetween((d0 - 1) * 24, (d0 + 120) * 24, false, [])) if (e.kind === 'spawning') (R.seasonOf(e.day, o).id === 'dry' ? out.dry : out.other).push(e.spot);
    const tar = { rains: 0, dry: 0 }; for (const e of E.fishEventsBetween((d0 - 1) * 24, (d0 + 360) * 24, false, [])) if (e.kind === 'tarpon') { const s = R.seasonOf(e.day, o).id; if (tar[s] != null) tar[s]++; }
    return { ...out, tar };
  });
  ok(grp.dry.length > 0 && grp.dry.every((s) => s === 'coral-heads'), 'every dry-month full moon gathers the groupers at the Palm Ring drop', grp.dry);
  ok(grp.tar.rains > grp.tar.dry, 'the tarpon come mostly with the first rains', grp.tar);

  // ---- a storm: signs, warning, the build and the eye
  const stm = await T.ev(async () => {
    const tw = window.__tw, R = await import('./seasons-rules.js'), S = tw.state, now = tw.seasons.now();
    const y = now.year + 1, ch = R.stormsOfYear(y)[0], E = R.gameHourOfCal(ch, now.off), out = { E };
    const setG = (G) => { S.g.day = Math.floor(G / 24) + 1; S.g.time = (G - (S.g.day - 1) * 24) * 50; };
    window.__twTeleport(-200, -400, 'helm');
    setG(E - 14.2); tw.advance(1); setG(E - 13.9); tw.advance(1.2);
    out.st = tw.seasons.status(); out.storm = tw.seasons.now().storm; out.queue = out.st.queue;
    out.line = tw.seasons.townLine('morwenna');
    const T0 = (E - 1.5) * 1200 / 24; out.armSigma = tw.weather.at(-200, -400, T0).sigma; out.eyeSigma = tw.weather.at(-200, -400, E * 50).sigma;
    out.glassText = null;
    setG(E - 1.5); tw.advance(40); out.stateStorm = tw.weather.state.storm; out.kind = tw.weather.state.kind;
    setG(E); tw.advance(2); out.phase = tw.seasons.now().storm.phase;
    setG(E + 4.2); tw.advance(2); out.queue2 = tw.seasons.status().queue;
    setG(E + 30); tw.advance(1); out.after = tw.seasons.now().storm;
    return out;
  });
  ok(stm.storm && stm.storm.phase === 'signs' && stm.queue.includes('Storm warning'), 'the harbour master calls boats in once the signs combine', { storm: stm.storm, queue: stm.queue });
  ok(stm.queue.includes('The swell is building') && !stm.queue.includes('The barometer keeps falling'), 'signs show as they come; the barometer sign needs a barometer', stm.queue);
  ok(typeof stm.line === 'string' && /storm berth|lines|anchorage|Pad lines|ashore/.test(stm.line), 'Morwenna gives a rule for securing the boat', stm.line);
  ok(stm.armSigma > 0.55 && stm.eyeSigma < 0.1, 'the weather has the storm, and a calm eye', [stm.armSigma, stm.eyeSigma]);
  ok(stm.stateStorm > 0.35, 'the storm builds at sea', [stm.stateStorm, stm.kind]);
  ok(stm.phase === 'eye', 'the eye passes over', stm.phase);
  ok(stm.queue2.includes('The storm is moving away') || stm.queue2.includes('The eye'), 'the eye and the storm moving away are told', stm.queue2);
  ok(stm.after === null, 'and then it is gone', stm.after);

  // ---- the visuals: coral spawn, land crabs, turtle tracks, sargassum
  const vis = await T.ev(async () => {
    const tw = window.__tw, R = await import('./seasons-rules.js'), S = tw.state, o = tw.seasons.now().off, out = {};
    const find = (id, hour, opts = {}, from = S.g.day) => { for (let d = from; d < from + 400; d++) if (R.runOn(id, d, o, hour, opts)) return d; return -1; };
    tw.weather.force('calm', { instant: true });
    let d = find('coralspawn', 21.5); S.g.day = d; S.g.time = 21.5 * 50; window.__twTeleport(1900 + 560, -1300, 'helm'); tw.advance(8);
    out.coral = tw.seasons.status().coral; out.coralDay = d;
    d = find('landcrabs', 19, { wet: 0 }); S.g.day = d; S.g.time = 19 * 50; window.__twTeleport(-2700 + 420, 1500, 'walk'); tw.advance(4);
    out.crabs = tw.seasons.status().crabs; out.crabDay = d;
    d = find('turtles', 6.5); S.g.day = d; S.g.time = 6.5 * 50; window.__twTeleport(1900, -1300 - 480, 'helm'); tw.advance(2);
    out.tracks = tw.seasons.status().tracks;
    let yd = -1; for (let dd = S.g.day; dd < S.g.day + 2000; dd++) if (R.runOn('sargassum', dd, o, 12)) { yd = dd; break; }
    S.g.day = yd; S.g.time = 12 * 50; window.__twTeleport(1300, 5600, 'helm'); tw.advance(2);
    out.weed = tw.seasons.status().weed; out.draws = tw.seasons.status().draws;
    tw.weather.force(null);
    return out;
  });
  ok(vis.coral, 'coral spawn rises at Palm Ring on a settled night after the full moon', vis.coralDay);
  ok(vis.crabs, 'black land crabs cross to the sea at Emberpeak on a damp evening', vis.crabDay);
  ok(vis.tracks, 'turtle tracks on the beach at Palm Ring at dawn');
  ok(vis.weed > 5, 'sargassum mats off windward Whalebone in a heavy sargassum year', vis.weed);
  ok(vis.draws <= 6, 'at most a few draw calls', vis.draws);

  // ---- the journal page
  const pg = await T.ev(() => window.__tw.seasons.pageHtml());
  ok(/The storm season/.test(pg) && /Eight signs to watch/.test(pg) && /Five rules/.test(pg) && /Festivals/.test(pg) && /Migrations and runs/.test(pg) && /°C/.test(pg), 'the journal\'s Year page has the date, water, runs, festivals and storm season');
  ok(!/undefined|NaN/.test(pg), 'the page has no undefined or NaN');
  const tw0 = await T.ev(() => window.__tw.town.rumours ? window.__tw.town.rumours().filter((r) => r.src === 'seasons').map((r) => r.text) : []);
  ok(tw0.length >= 1, 'the tavern talks about the season', tw0);
  ok(T.errors.length === 0, 'no console errors', T.errors.slice(0, 5));
} finally { await T.close(); }
console.log(`${fails ? 'FAIL' : 'ALL PASS'}: ${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
