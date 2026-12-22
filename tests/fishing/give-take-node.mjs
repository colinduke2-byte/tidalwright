// Node test: a big fish has to be given line and moved off the bottom. One button held all the time does not bring it in, whatever the drag; a marlin on a
// beginner's line is a real chance and never a sure thing; weed gives way to a steady heave where rock cuts.
//   node --max-old-space-size=1800 --import ./tests/zone/on-index.mjs tests/fishing/give-take-node.mjs
const { newFight, stepFight, profileOf, TUNE, FIGHT } = await import('../../fight.js'), { rodSpecies } = await import('../../fishing.js'), { weightOf } = await import('../../sealife.js');
let fails = 0; const ok = (n, c, i = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (i ? '  ' + i : '')); if (!c) fails++; };
let s = 1; const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
const END = new Set(['land', 'snap', 'thrown', 'pulled', 'cut']);
function fight(id, seed, o = {}) {
  const sp = rodSpecies().find((q) => q.id === id), wt = o.wt ?? weightOf(sp, sp.length), f = {}; s = seed * 7919 + 3;
  newFight(f, wt, 12, 0, 0, 0, rnd, profileOf(sp), { hook: 0.85, dep: 3 });
  const env = { ox: 0, oz: 0, rnd, lineStrength: o.line ?? 1, reelSpeed: o.line > 1 ? 1.5 : 1, depthAt: () => 40, landR: 3, drag: o.drag ?? TUNE.dragDefault, awayV: 0, maxLine: 130, cover: o.cover ?? '', coverDist: 6, landStam: FIGHT.tired, side: 0, lift: 0, chafe: 0 };
  let t = 0, sulked = 0, lifted = 0; const h = [];
  while (t < 500) {
    const air = f.jump >= 0, run = f.phase === 'run'; let w = true;
    if (o.bot !== 'always') w = air || run ? false : f.sulk > 0 ? t % 1.6 > 0.6 : f.T < 0.7;
    if (o.chase && f.d > 14) { const k = Math.min(1, o.chase / 30 / f.d); env.ox += (f.x - env.ox) * k; env.oz += (f.z - env.oz) * k; }
    if (o.bot === 'angler') { env.side = f.phase === 'tell' ? 0 : (f.face || 0) * -0.9; env.lift = f.sulk > 0 ? Math.sin(t * 2.4) : 0; }
    h.push(w); const e = stepFight(f, h.length > 6 ? h[h.length - 7] : false, 1 / 30, env); t += 1 / 30;
    if (e === 'sulk') sulked++; if (e === 'lifted') lifted++;
    if (END.has(e)) return { e, t, sulked, lifted };
  }
  return { e: 'timeout', t, sulked, lifted };
}
const many = (id, n, o) => { const r = []; for (let i = 0; i < n; i++) r.push(fight(id, i + 1, o)); return { land: r.filter((q) => q.e === 'land').length / n, ends: r.reduce((a, q) => (a[q.e] = (a[q.e] || 0) + 1, a), {}), sulked: r.reduce((a, q) => a + q.sulked, 0), lifted: r.reduce((a, q) => a + q.lifted, 0) }; };
const BIG = ['yellowfin', 'amberjack', 'stingray', 'tuna', 'goliath', 'swordfish'];
for (const drag of [0.45, 0.65, 0.8]) { const r = BIG.map((id) => [id, many(id, 10, { bot: 'always', drag, line: 1.9 })]); ok(`the button never let go, drag ${drag}, the best line: big fish are nearly all lost`, r.reduce((a, [, q]) => a + q.land, 0) / BIG.length <= 0.15, r.map(([id, q]) => id + ' ' + Math.round(q.land * 100) + '%').join(' ')); }
{ const r = BIG.map((id) => [id, many(id, 10, { line: 1.9 })]); ok('give and take with the button alone lands them on good gear', r.every(([, q]) => q.land >= 0.7), r.map(([id, q]) => id + ' ' + Math.round(q.land * 100) + '%').join(' ')); ok('they sulk, and are moved', r.reduce((a, [, q]) => a + q.sulked, 0) > 30 && r.reduce((a, [, q]) => a + q.lifted, 0) > 20, r.map(([id, q]) => `${id} ${q.sulked}/${q.lifted}`).join(' ')); }
{ const a = many('marlin', 24, { bot: 'always', drag: 0.65 }), b = many('marlin', 40, { chase: 2.5 }), c = many('marlin', 40, { chase: 2.5, bot: 'angler' });
  ok('a marlin on a beginner\'s line: never by holding on', a.land === 0, JSON.stringify(a.ends));
  ok('following it with the boat gives a real chance, not a sure thing', c.land >= 0.1 && c.land <= 0.6 && b.land <= 0.4, `button only ${Math.round(b.land * 100)}%, with the rod ${Math.round(c.land * 100)}%`); }
{ // the same hole, rock and weed, held hard from the moment it is in: seconds to drag it out, and the wear it cost
  const inHole = (cover) => { const f = {}; s = 7; newFight(f, 9, 8, 0, 0, 0, rnd, profileOf(rodSpecies().find((q) => q.id === 'nassaugrouper')), { hook: 1, dep: 3 }); f.inCover = true; f.phase = 'rest'; f.act = 'hole'; f.pt = 99; f.covOut = 5; f.covStay = 30;
    const env = { ox: 0, oz: 0, rnd, lineStrength: 1, reelSpeed: 1, depthAt: () => 12, landR: 3, drag: 0.8, awayV: 0, maxLine: 130, cover, coverDist: 6, landStam: FIGHT.tired, side: 0, lift: 0, chafe: 0 }; let t = 0;
    for (; t < 30 && f.inCover; t += 1 / 30) stepFight(f, true, 1 / 30, env); return { t, wear: f.fray }; };
  const rock = inHole('reef'), weed = inHole('kelp'); ok('a steady heave tears it out of the weed, and saws the line on rock', weed.t < rock.t * 0.6 && weed.wear < rock.wear * 0.25 && rock.wear > 0.3, `rock ${rock.t.toFixed(1)} s, wear ${rock.wear.toFixed(2)}; weed ${weed.t.toFixed(1)} s, wear ${weed.wear.toFixed(2)}`); }
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
