// Node test of the Phase 6 fight model (fight.js): no browser, no network.
//   node --import ./tests/zone/on-index.mjs tests/fishing/fight-model.mjs [--table]
// 1. the model is the same at every frame rate; 2. every rod species can be landed with the right gear;
// 3. a locked drag breaks the line; 4. release-only and aquarium species never enter the bag; 5. hooks, cover and the cast.
import { register } from 'node:module';
import { pathToFileURL } from 'node:url';
const ROOT = new URL('../../', import.meta.url).pathname;
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s, c, n) { if (s === 'three') return { url: ${JSON.stringify(pathToFileURL(ROOT + 'vendor/three.module.js').href)}, shortCircuit: true }; return n(s, c); }`));
const FM = await import(pathToFileURL(ROOT + 'fight.js').href);
const { ALL_SPECIES, weightOf } = await import(pathToFileURL(ROOT + 'sealife.js').href);
const { BEHAVIOUR, FIGHT, TUNE, newFight, stepFight, profileOf, behaviourOf, ruleOf, canBag, rodCatchable, netCatchable, landingFor, biteProfile, hookQuality, castSolve } = FM;
const TABLE = process.argv.includes('--table');
let fails = 0; const ok = (n, c, i = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (i ? '  ' + i : '')); if (!c) fails++; };
const rng = (seed) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
// Phase 8: the Indo-Pacific species left the home sea (species/farcoral.js) but keep their fight rows, so look in that list too.
const FAR = (await import(pathToFileURL(ROOT + 'fishrig.js').href)).resolveAll((await import(pathToFileURL(ROOT + 'species/index.js').href)).FAR_CORAL);
const byId = (id) => ALL_SPECIES.find((s) => s.id === id) ?? FAR.find((s) => s.id === id);

/** One fight. bot: 'expert' | 'plain' (the old test bot: hold under 0.62 unless it runs) | 'hold' | 'never'. */
function fight(sp, o = {}) {
  const wt = o.wt ?? weightOf(sp, sp.length), rnd = rng(o.seed ?? 7), f = {};
  const env = { ox: 0, oz: 0, rnd, lineStrength: o.ls ?? 1, reelSpeed: o.rs ?? 1, depthAt: () => o.water ?? 30, landR: 3.2, drag: o.drag ?? TUNE.dragDefault, awayV: 0, maxLine: o.maxLine ?? 150,
    cover: o.cover ?? 'reef', coverDist: o.coverDist ?? 10, landStam: o.landStam };
  newFight(f, wt, 0, o.d0 ?? 20, 0, 0, rnd, profileOf(sp), { hook: o.hook ?? 1 });
  const dt = o.dt ?? 1 / 30, q = []; let t = 0, held = false; const seen = {};
  while (t < (o.maxT ?? 1500)) {
    const air = f.jump >= 0, run = f.phase === 'run' || f.phase === 'tell';
    let want;
    if (o.bot === 'hold') want = true; else if (o.bot === 'never') want = false;
    else if (o.bot === 'plain') want = f.T < 0.62 && !run && !air;
    else if (o.bot === 'haul') want = f.inCover || (f.T < 0.62 && !run && !air);   // lets it reach its hole, then heaves
    else {   // expert: bows to a leap, gives line on a run, turns a fish from cover when the line can take it, gives slack to a holed fish
      const pull = (0.35 + 0.65 * f.k) * f.runPow / env.lineStrength;
      if (air) want = false;
      else if (f.inCover) want = false;
      else if (f.phase === 'run' && f.act === 'cover') want = 0.55 + 0.75 * pull < 0.98 && f.T < 0.9;
      else if (run) want = false;
      else if (f.sulk > 0) want = t % 1.7 > 0.6;   // down and sulking: eases off and heaves again
      else want = f.T < 0.7;
    }
    q.push([t + (o.react ?? 0.2), want]); while (q.length && q[0][0] <= t) held = q.shift()[1];
    const ev = stepFight(f, held, dt, env); t += dt;
    if (ev) seen[ev] = (seen[ev] ?? 0) + 1;
    if (ev === 'land' || ev === 'snap' || ev === 'thrown' || ev === 'pulled' || ev === 'cut') return { ev, t, seen, f };
  }
  return { ev: 'timeout', t, seen, f };
}

// ---- 1. frame rate
{
  // with the same input the model is bit for bit the same at any frame time: compare the state after the same number of fixed steps
  const sp = byId('tuna'); const states = [];
  for (const held of [true, false]) for (const fps of [20, 30, 60, 144]) {
    const rnd = rng(11), f = {}, env = { ox: 0, oz: 0, rnd, lineStrength: 1, reelSpeed: 1, depthAt: () => 40, landR: 3.2, drag: TUNE.dragMin, maxLine: 400, cover: '' };
    newFight(f, 40, 0, 25, 0, 0, rnd, profileOf(sp), { hook: 1 });
    const steps = Math.round((held ? 12 : 1.5) / TUNE.step); let guard = 0;
    while (Math.round(f.t / TUNE.step) < steps && guard++ < 1e5) {
      const left = steps - Math.round(f.t / TUNE.step), dt = Math.min(1 / fps, left * TUNE.step - f.acc + 1e-7);
      stepFight(f, held, Math.max(1e-6, dt), env);
    }
    states.push([fps, Math.round(f.t / TUNE.step), f.x, f.z, f.T, f.stam, f.dep, held]);
  }
  const same = states.every((s) => { const ref = states.find((r) => r[7] === s[7]); return s.slice(1, 7).every((v, i) => Math.abs(v - ref[i + 1]) < 1e-9); });
  ok('same input gives the same fight at 20, 30, 60 and 144 frames a second', same, states.map((s) => `${s[0]} fps: x ${s[2].toFixed(4)} T ${s[4].toFixed(4)} stam ${s[5].toFixed(4)}`).join(' | '));
  // with a bot that reacts per frame, the result stays the same kind of fight: landing rate and time within a band
  const stats = [];
  for (const fps of [20, 30, 60, 144]) {
    const res = []; for (let i = 0; i < 40; i++) res.push(fight(byId('snapper'), { seed: 100 + i, dt: 1 / fps, cover: '' }));
    const land = res.filter((r) => r.ev === 'land').map((r) => r.t).sort((a, b) => a - b);
    stats.push({ fps, landed: land.length, med: land[land.length >> 1] ?? 0 });
  }
  const meds = stats.map((s) => s.med), lands = stats.map((s) => s.landed);
  ok('a bot lands the same share of snapper at every frame rate', Math.max(...lands) - Math.min(...lands) <= 4 && Math.min(...lands) >= 34, stats.map((s) => `${s.fps} fps ${s.landed}/40 in ${s.med.toFixed(0)} s`).join(', '));
  ok('and takes the same time, within 15%', Math.max(...meds) / Math.min(...meds) < 1.15);
  const big = fight(byId('marlin'), { seed: 5, dt: 0.05, cover: '' }), big2 = fight(byId('marlin'), { seed: 5, dt: 1 / 240, cover: '' });
  ok('a marlin fight runs to an ending at 20 and at 240 frames a second', big.ev !== 'timeout' && big2.ev !== 'timeout', `${big.ev} ${big.t.toFixed(0)} s, ${big2.ev} ${big2.t.toFixed(0)} s`);
}

// ---- 2. every species landable with the right gear (the best line and reel, an expert at the rod)
{
  const rod = ALL_SPECIES.filter((s) => rodCatchable(s) && !behaviourOf(s).instant);
  const N = 24; let worst = null; const rows = [];
  for (const sp of rod) {
    let land = 0; const ends = {}, times = [];
    for (let i = 0; i < N; i++) { const r = fight(sp, { seed: 31 + i * 7, ls: 1.9, rs: 1.5, maxLine: 60 + 2.5 * 46 }); ends[r.ev] = (ends[r.ev] ?? 0) + 1; if (r.ev === 'land') { land++; times.push(r.t); } }
    times.sort((a, b) => a - b);
    const row = { id: sp.id, kg: weightOf(sp, sp.length), land, med: times[times.length >> 1] ?? 0, ends };
    rows.push(row); if (!worst || land < worst.land) worst = row;
  }
  if (TABLE) for (const r of rows.sort((a, b) => a.land - b.land)) console.log(`  ${r.id.padEnd(20)} ${r.kg.toFixed(1).padStart(7)} kg  landed ${String(r.land).padStart(2)}/${N}  median ${r.med.toFixed(0).padStart(4)} s  ${JSON.stringify(r.ends)}`);
  ok(`all ${rod.length} rod species can be landed with the best gear`, rows.every((r) => r.land > 0), rows.filter((r) => r.land === 0).map((r) => r.id).join(' '));
  ok('each is landed in at least a third of expert fights', worst.land >= N / 3, `worst: ${worst.id} ${worst.land}/${N} ${JSON.stringify(worst.ends)}`);
  const long = rows.filter((r) => r.med > 600).map((r) => `${r.id} ${r.med.toFixed(0)} s`);
  ok('no fight takes more than ten minutes at the median', long.length === 0, long.join(', '));
  const m = (id) => rows.find((r) => r.id === id)?.med ?? 0;
  ok('a marlin takes far longer than a snapper, a snapper longer than a sardine', m('marlin') > 4 * m('snapper') && m('snapper') > m('sardine'), `marlin ${m('marlin').toFixed(0)} s, snapper ${m('snapper').toFixed(0)} s, sardine ${m('sardine').toFixed(0)} s`);
}

// ---- 3. the line
{
  const tuna = byId('tuna'); let snap = 0, snapDef = 0, landed = 0; const N = 30;
  for (let i = 0; i < N; i++) {
    if (fight(tuna, { seed: 50 + i, bot: 'hold', drag: TUNE.dragMax, cover: '' }).ev === 'snap') snap++;
    const r = fight(tuna, { seed: 50 + i, cover: '', ls: 1.9, rs: 1.5 }); if (r.ev === 'snap') snapDef++; if (r.ev === 'land') landed++;
  }
  ok('a locked drag held through the run breaks the line on a bluefin tuna every time', snap === N, `${snap}/${N}`);
  ok('the same fish on a fair drag, played well, does not break it', snapDef === 0 && landed >= N * 0.6, `snapped ${snapDef}, landed ${landed}/${N}`);
  let slip = false; { const rnd = rng(3), f = {}, env = { ox: 0, oz: 0, rnd, lineStrength: 1, reelSpeed: 1, depthAt: () => 40, landR: 3, drag: TUNE.dragMin, maxLine: 200, cover: '' };
    newFight(f, 40, 0, 25, 0, 0, rnd, profileOf(tuna), { hook: 1 }); let maxT = 0; for (let i = 0; i < 30 * 12; i++) { stepFight(f, true, 1 / 30, env); if (f.slip > 0) slip = true; maxT = Math.max(maxT, f.T); } slip = slip && maxT < FIGHT.snapT; }
  ok('a light drag slips and keeps the tension under the breaking strain', slip);
  const never = fight(byId('snapper'), { bot: 'never', cover: '' });
  ok('a slack line loses the fish', never.ev === 'thrown', never.ev);
  // hooks: a poor strike loses more fish than a solid one
  const lost = (hook) => { let n = 0; for (let i = 0; i < 60; i++) { const r = fight(byId('europeanbass'), { seed: 200 + i, hook, bot: 'plain', cover: '' }); if (r.ev === 'pulled' || r.ev === 'thrown') n++; } return n; };
  const lSolid = lost(1), lPoor = lost(0.3);
  ok('a barely hooked fish comes off far more often than a solidly hooked one', lPoor > lSolid + 10, `solid ${lSolid}/60, barely ${lPoor}/60`);
  let thrownHeld = 0, thrownBow = 0; for (let i = 0; i < 40; i++) { if (fight(byId('tarpon'), { seed: 300 + i, bot: 'hold', drag: 0.6, cover: '', ls: 1.9 }).ev === 'thrown') thrownHeld++; if (fight(byId('tarpon'), { seed: 300 + i, cover: '', ls: 1.9 }).ev === 'thrown') thrownBow++; }
  ok('holding hard through a tarpon\'s leaps throws the hook; bowing to them does not', thrownHeld > 20 && thrownBow < thrownHeld / 3, `held ${thrownHeld}/40, bowed ${thrownBow}/40`);
}

// ---- 4. cover, sounding, jumps: each species fights as the drafts say
{
  const tally = (id, o = {}) => { const s = {}; let n = 0; for (let i = 0; i < 20; i++) { const r = fight(byId(id), { seed: 400 + i, ...o }); for (const k in r.seen) s[k] = (s[k] ?? 0) + r.seen[k]; s[r.ev + 'End'] = (s[r.ev + 'End'] ?? 0) + 1; n++; } return s; };
  const cal = tally('calicobass', { bot: 'plain', coverDist: 4 }), tu = tally('tuna', { ls: 1.9 }), ta = tally('tarpon', { ls: 1.9 }), sn = tally('sardine');
  ok('a calico bass dives for the kelp; a tuna never does', (cal.cover ?? 0) > 10 && (cal.incover ?? 0) > 3 && !(tu.cover > 0), `calico cover dives ${cal.cover}, holed ${cal.incover ?? 0}, tuna ${tu.cover ?? 0}`);
  ok('a tuna sounds; a tarpon jumps again and again; a sardine does neither', (tu.sound ?? 0) > 15 && (ta.jump ?? 0) > 60 && !(sn.jump > 0) && !(sn.sound > 0), `tuna sounds ${tu.sound}, tarpon jumps ${ta.jump}`);
  let cut = 0, cutSlack = 0; for (let i = 0; i < 30; i++) { if (fight(byId('conger'), { seed: 500 + i, bot: 'haul', coverDist: 3 }).ev === 'cut') cut++; if (fight(byId('conger'), { seed: 500 + i, coverDist: 3 }).ev === 'cut') cutSlack++; }
  ok('hauling on a conger in its hole cuts the line; giving it slack does not', cut > 8 && cutSlack === 0, `hauled ${cut}/30, slack ${cutSlack}/30`);
  ok('open water has no cover to reach', !(tally('calicobass', { cover: '' }).cover > 0));
}

// ---- 5. catch rules: release-only and aquarium fish never enter the bag
{
  const rel = ['goliath', 'napoleonwrasse', 'guitarfish', 'nassaugrouper', 'yelloweye', 'tigershark', 'greatwhite', 'mola', 'giantseabass', 'electricray', 'sandtiger', 'eagleray', 'wobbegong', 'whitetip', 'zebrashark', 'moray', 'stargazer', 'banggai', 'garibaldi', 'flyingfish'];
  ok('the protected and release-only species of the drafts are release-only', rel.every((id) => ruleOf(id) !== 'keep' && !canBag(id)), rel.filter((id) => canBag(id)).join(' '));
  const all = Object.keys(BEHAVIOUR).filter((id) => BEHAVIOUR[id].rule !== 'keep');
  ok(`none of the ${all.length} release or aquarium species can be bagged, whatever the tool`, all.every((id) => !canBag(id) && !landingFor(byId(id), 30, 1.5, { net: 2, gaff: true }, { nearBoat: true }).keep && landingFor(byId(id), 30, 1.5, { net: 2, gaff: true }, { nearBoat: true }).tool !== 'gaff'));
  ok('a release-only giant is freed on the leader, a keeper is gaffed', landingFor(byId('goliath'), 150, 2, { net: 1, gaff: true }, { nearBoat: true }).tool === 'leader' && landingFor(byId('tuna'), 150, 2, { net: 1, gaff: true }, { nearBoat: true }).tool === 'gaff');
  ok('keepers still go in the bag', ['snapper', 'tuna', 'sardine', 'mahi', 'marlin', 'cuttlefish', 'stripedmullet'].every((id) => canBag(id)));
  ok('mammals, turtles and the crater lake fish are not rod fish', !rodCatchable(byId('dolphin')) && !rodCatchable(byId('turtle')) && !rodCatchable(byId('cratercichlid')) && !rodCatchable(byId('whaleshark')));
  ok('cuttlefish, flounders and the stargazer are rod fish now', ['cuttlefish', 'southernflounder', 'californiahalibut', 'commonsole', 'starryflounder', 'stargazer'].every((id) => rodCatchable(byId(id))));
  ok('nets: sardine and mullet in the cast net, flying fish and reef squid in the dip net, clownfish in the hand net', netCatchable(byId('sardine'), 'c') && netCatchable(byId('stripedmullet'), 'c') && netCatchable(byId('flyingfish'), 'd') && netCatchable(byId('reefsquid'), 'd') && netCatchable(byId('clownfish'), 'h') && !netCatchable(byId('tuna'), 'c'));
  ok('the net is sized to the fish', landingFor(byId('snapper'), 3, 0.5).tool === 'net' && landingFor(byId('amberjack'), 9, 0.9).stam === TUNE.greenLift && landingFor(byId('amberjack'), 9, 0.9, { net: 2 }).tool === 'net' && landingFor(byId('amberjack'), 9, 0.9, { net: 2 }).stam === FIGHT.tired);
}

// ---- 6. bites and the cast
{
  const st = (id) => biteProfile(byId(id)).style;
  ok('bites differ by species as the drafts describe', st('pinfish') === 'peck' && st('bonefish') === 'run' && st('atlbonito') === 'hit' && st('kingmackerel') === 'slash' && st('goliath') === 'gulp' && st('blackdrum') === 'mouth' && st('swordfish') === 'bill' && st('cuttlefish') === 'grab',
    ['pinfish', 'bonefish', 'atlbonito', 'kingmackerel', 'goliath', 'blackdrum', 'swordfish', 'cuttlefish'].map((id) => id + ':' + st(id)).join(' '));
  const run = biteProfile(byId('bonefish')), hit = biteProfile(byId('atlbonito'));
  ok('hooking needs timing: a running fish is struck late, a hard hit at once', hookQuality(run, 0.1) < 0.5 && hookQuality(run, 1.0) === 1 && hookQuality(hit, 0.1) === 1 && hookQuality(hit, 0.55) < 1);
  const r = rng(9), a = castSolve(0.9, 0, 30, 0, { speed: 8, dir: Math.PI / 2 }, 1, r), b = castSolve(0.9, 0, 30, 0, { speed: 8, dir: Math.PI / 2 }, 0.1, r), c = castSolve(0.9, 0, 30, 0, { speed: 0, dir: 0 }, 1, r), d = castSolve(0.3, 2.5, 30, 0, { speed: 0, dir: 0 }, 0.5, r);
  ok('the wind carries a light lure farther off line than a heavy one, and not at all in a calm', a.drift > 2 * b.drift && a.wx > 0 && c.drift === 0, `fly ${a.drift.toFixed(1)} m, jig ${b.drift.toFixed(1)} m in 8 m/s`);
  ok('a clean cast lands close; a weak, over-held one scatters', c.scatter < 0.5 && d.scatter > 2 * c.scatter && c.clean === 1 && d.clean < 0.6, `clean ${c.scatter.toFixed(2)} m, poor ${d.scatter.toFixed(2)} m at 30 m`);
  ok('a hard cast flies flatter and faster than a soft one', castSolve(1, 0, 30, 0, null, 0.5, r).apex < castSolve(0.4, 0, 30, 0, null, 0.5, r).apex && castSolve(1, 0, 30, 0, null, 0.5, r).dur < castSolve(0.4, 0, 30, 0, null, 0.5, r).dur);
}
console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
process.exit(fails ? 1 : 0);
