// Unit checks of the light-damage rules (damage-rules.js), no browser: node tests/damage/rules.mjs
import * as R from '../../damage-rules.js';
const rows = []; const ok = (n, p, i = '') => rows.push(`${p ? 'PASS' : 'FAIL'}  ${n}${i ? '  ' + (typeof i === 'string' ? i : JSON.stringify(i)) : ''}`);
// gentle bumps do nothing; harder ones scale and are capped
ok('under 2.9 knots does nothing', R.groundHit(1.4) === null && R.groundHit(0) === null && R.groundHit(-1.49) === null && R.boatHit(1.0) === null);
const g4 = R.groundHit(2.06, 'reef'); ok('4 knots scrapes and holes the hull a little', g4 && g4.knots === 4 && g4.holes === 1 && g4.hull > 2 && g4.hull < 5, g4);
const gMax = R.groundHit(30); ok('damage is capped (a boat is never wrecked)', gMax.hull <= 14 && gMax.holes <= 2);
ok('reversing onto rock counts', R.groundHit(-2.5) && R.groundHit(-2.5).hull === R.groundHit(2.5).hull);
ok('monotonic in speed', [1.6, 2, 2.5, 3, 4, 5].every((v, i, a) => i === 0 || R.groundHit(v).hull >= R.groundHit(a[i - 1]).hull));
ok('storm: spray does nothing, a knockdown does', R.stormHit(0.3) === null && R.stormHit(0.5) && R.stormHit(1.2).sail > R.stormHit(0.5).sail && R.stormHit(9).sail <= 11);
ok('boats: scrape only above 2.9 knots, hull only', R.boatHit(2).hull > 0 && R.boatHit(2).sail === 0 && R.boatHit(20).hull <= 8);
// effects stay light
ok('dry bilge and sound sheet change nothing (exactly 1)', R.waterSpeedK(0) === 1 && R.frayTrimK(0) === 1);
ok('a full bilge costs at most 8%, a rotten sheet half the trim rate', Math.abs(R.waterSpeedK(100) - 0.92) < 1e-9 && R.waterSpeedK(500) === R.waterSpeedK(100) && R.frayTrimK(100) === 0.5 && R.frayTrimK(999) === 0.5);
// bilge
let rec = { water: 0, holes: 1, fray: 0 };
for (let i = 0; i < 100; i++) rec = R.bilgeStep(rec, 0.1, 20, false);
ok('a hole adds water slowly (fractions are kept)', Math.abs(rec.water - 2.2) < 1e-9, rec);
for (let i = 0; i < 20000; i++) rec = R.bilgeStep(rec, 0.1, 20, false);
ok('water caps at 100', rec.water === 100);
for (let i = 0; i < 100; i++) rec = R.bilgeStep(rec, 0.1, 20, true);
ok('the pump empties the bilge even with a hole (pump beats one leak)', rec.water < 100 && R.PUMP_RATE > R.LEAK_RATE * 3, rec);
ok('a hole closes by itself once the hull is sound (wear 0)', R.bilgeStep({ water: 5, holes: 2, fray: 0 }, 1, 0, false).holes === 0 && R.bilgeStep({ water: 5, holes: 2, fray: 0 }, 1, 4, false).holes === 2);
ok('pump never goes negative', R.bilgeStep({ water: 1, holes: 0, fray: 0 }, 10, 0, true).water === 0);
// kits
const w = { hull: 40, sail: 40 };
const p = R.useKit('patch', { water: 3, holes: 2, fray: 0 }, w); ok('patch: -35 hull wear, leak stopped, water left to pump', p.hull === 5 && p.rec.holes === 0 && p.rec.water === 3 && p.sail === 40, p);
ok('patch snaps small wear to 0', R.useKit('patch', { holes: 0 }, { hull: 38, sail: 0 }).hull === 0);
const s = R.useKit('sail', { holes: 0 }, w); ok('sail kit: -35 sail wear only', s.sail === 5 && s.hull === 40);
ok('rope kit clears fray', R.useKit('rope', { fray: 80, holes: 0, water: 0 }, w).rec.fray === 0);
ok('kits refuse when nothing to mend', R.useKit('patch', { holes: 0 }, { hull: 0, sail: 9 }) === null && R.useKit('sail', {}, { hull: 9, sail: 0 }) === null && R.useKit('rope', { fray: 0 }, w) === null && R.useKit('nope', {}, w) === null);
ok('pickKit chooses the worst thing you have a kit for', R.pickKit({ patch: 1, sail: 1, rope: 1 }, { holes: 0, fray: 10 }, { hull: 10, sail: 60 }).id === 'sail' && R.pickKit({ patch: 1, sail: 0, rope: 0 }, { holes: 0, fray: 90 }, { hull: 10, sail: 60 }).id === 'patch' && R.pickKit({ patch: 0, sail: 0, rope: 0 }, { holes: 1, fray: 0 }, { hull: 0, sail: 0 }).id === null);
ok('prices are a few coins, rope cheapest', R.KITS.rope.price < R.KITS.sail.price && R.KITS.sail.price < R.KITS.patch.price && R.KITS.patch.price <= 60);
// draft and shallow water
ok('draft: deep keel counts in full, less without; small boats use their board-up draft', R.draftOf({ draught: 1.95 }, true) === 1.95 && Math.abs(R.draftOf({ draught: 1.95 }, false) - 1.56) < 1e-9 && R.draftOf({ draught: 0.8, tune: { ground: 0.3 } }, true) === 0.3);
ok('shallow warning: none with room, plain words as it gets shallow, none when stopped or already touching', R.shallowWarning(1.5, 5) === null && R.shallowWarning(1.1, 5).level === 1 && R.squat(6.2) > 0.5 && R.squat(0) === 0 && /shallow: 0\.8 m under the keel\.$/.test(R.shallowWarning(0.8, 5).text) && R.shallowWarning(0.2, 5).level === 2 && R.shallowWarning(0.5, 0.2) === null && R.shallowWarning(-0.1, 5) === null);
const b = R.groundHit(3, 'bottom'), rk = R.groundHit(3, 'reef'); ok('the keel on the bottom is kinder than rock, one hole at most', b.hull < rk.hull && b.holes <= 1 && /^The keel touched the bottom at 6 knots\./.test(R.hitText(b, 'bottom')), b);
// save
const c = R.cleanSave({ boats: { 0: { water: 'x', holes: 99, fray: -5 }, 2: { water: 50.4, holes: 1, fray: 20 }, 'bad': { water: 5 }, 99: { water: 5 } }, kits: { patch: 999, sail: -3, rope: 2.6, hax: 1 } });
ok("save is cleaned: ranges, junk, unknown keys", c.boats[0].holes === 3 && c.boats[0].water === 0 && c.boats[0].fray === 0 && c.boats[2].water === 50 && c.boats[2].holes === 1 && !c.boats.bad && !c.boats[99] && c.kits.patch === R.KIT_CAP && c.kits.sail === 0 && c.kits.rope === 3 && !('hax' in c.kits), c);
ok('null and old saves give an empty record', JSON.stringify(R.cleanSave(null)) === JSON.stringify({ boats: {}, kits: { patch: 0, sail: 0, rope: 0 } }) && R.cleanSave(undefined).kits.rope === 0 && R.cleanSave('x').kits.sail === 0);
// text
const t1 = R.hitText(R.groundHit(2.06, 'reef'), 'reef'); ok('message names the cause, speed and result', t1 === 'You hit the reef at 4 knots. The hull is scraped and taking a little water.', t1);
ok('message without a hole', R.hitText(R.groundHit(1.8), 'aground') === 'You ran aground at 3 knots. The hull is scuffed.' && /dock hard/.test(R.hitText(R.groundHit(1.8), 'dock')));
ok('boat and storm messages', /scraped alongside the Marlin at/.test(R.hitText(R.boatHit(2.2), 'x', 'the Marlin')) && /breaking wave knocked her down/.test(R.hitText(R.stormHit(1))));
ok('every message is sentence case and ends with a full stop', [R.hitText(g4, 'reef'), R.hitText(R.stormHit(0.6)), R.hitText(R.boatHit(3), '', 'the Wren')].every((m) => /^[A-Z]/.test(m) && m.endsWith('.')));
// the jetty: only a hull against the walkway or its head counts; the sand beside it is the seabed (wip/p10-firsthour2)
{ const D = { x: 0.5, zroot: -27, zend: -54 }, at = (x, z) => R.jettyTouch(D, [{ x, z }], 1.3);
  ok('jetty: alongside the walkway and the wider head counts', at(2.6, -40) && at(-1.9, -40) && at(4.4, -52) && at(0.5, -55.5));
  ok('jetty: the sand beside its root and open water off it do not', !at(-6, -28) && !at(6, -30) && !at(-4, -45) && !at(4.9, -40) && !at(0.5, -60) && !R.jettyTouch(null, [{ x: 0, z: 0 }]));
}
console.log(rows.join('\n')); const f = rows.filter((r) => r.startsWith('FAIL')).length; console.log(f ? `${f} FAILED` : 'all passed'); process.exit(f ? 1 : 0);
