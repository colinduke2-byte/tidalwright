// Node test (agent town): the barks' text, situation selection, no repeats until the lines run out, and the 90 second cooldown.
//   node tests/barks/node.mjs        No browser. Prints PASS / FAIL rows; exits 1 on any FAIL.
import fs from 'node:fs';
import { source, parse } from './gen-data.mjs';
const { BARKS, ROLES, SITS } = await import('../../barks-data.js');
const R = await import('../../bark-rules.js');
let fail = 0;
const ok = (name, cond, info = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond || !info ? '' : '  ' + info}`); if (!cond) fail++; };
const seeded = (a) => () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

// ───────── the text ─────────
ok('barks-data.js is what gen-data.mjs writes from the draft', fs.readFileSync(new URL('../../barks-data.js', import.meta.url), 'utf8') === source(), 'run node tests/barks/gen-data.mjs');
ok('10 roles, 12 situations', ROLES.length === 10 && SITS.length === 12 && ROLES.every((r) => SITS.every((s) => BARKS[r][s]?.length)));
const want = { any: 6, dawn: 2, midday: 2, dusk: 2, night: 2, calm: 2, breeze: 2, rain: 2, storm: 2, newboat: 3, bigcatch: 2, rescue: 2 };
ok('each role has the draft\'s count per situation (29 lines)', ROLES.every((r) => SITS.every((s) => BARKS[r][s].length === want[s]) && SITS.reduce((a, s) => a + BARKS[r][s].length, 0) === 29));
const all = ROLES.flatMap((r) => SITS.flatMap((s) => BARKS[r][s]));
ok('290 lines, each 14 words or fewer', all.length === 290 && all.every((l) => l.split(/\s+/).length <= 14), all.filter((l) => l.split(/\s+/).length > 14)[0]);
ok('every line is in the draft, letter for letter', (() => { const md = fs.readFileSync(new URL('../../docs/drafts/phase9-town-barks.md', import.meta.url), 'utf8'); return all.every((l) => md.includes('| ' + l + ' |')); })());
// (the one "her" in Dr Quayle's lines is the boat, "let her pass")
const quayle = Object.values(BARKS.quayle).flat();
ok('Dr Quayle is never he or she: no pronoun for the person', quayle.every((l) => !/\b(he|she|him|his|hers|himself|herself)\b/i.test(l)) && quayle.filter((l) => /\bher\b/i.test(l)).every((l) => /let her pass/.test(l)));

// ───────── which situations hold ─────────
const ids = (ctx) => R.activeSituations(ctx).map((s) => s.id).sort().join();
const base = { hour: 15, kind: 'calm', rain: 0, storm: 0, events: {} };
ok('mid-afternoon in a calm: calm and any time', ids(base) === 'any,calm');
ok('dawn at 6:00', ids({ ...base, hour: 6 }).includes('dawn') && !ids({ ...base, hour: 6 }).includes('night'));
ok('midday at 12:30', ids({ ...base, hour: 12.5 }).includes('midday'));
ok('dusk at 19:00', ids({ ...base, hour: 19 }).includes('dusk'));
ok('night at 23:00 and at 2:00 (past midnight)', ids({ ...base, hour: 23 }).includes('night') && ids({ ...base, hour: 2 }).includes('night'));
ok('a fresh breeze', ids({ ...base, kind: 'breezy' }) === 'any,breeze');
ok('rain beats a calm', ids({ ...base, rain: 0.6 }) === 'any,rain');
ok('a squall or a storm is a storm warning, not rain', ids({ ...base, kind: 'squall', rain: 0.6 }) === 'any,storm' && ids({ ...base, kind: 'storm' }) === 'any,storm');
ok('fog is none of the weather situations', ids({ ...base, kind: 'fog' }) === 'any');
ok('events add their situation', ids({ ...base, events: { newboat: 1, rescue: 2 } }) === 'any,calm,newboat,rescue');

// ───────── no repeats until the lines run out ─────────
{
  const book = R.createBarkBook({ rng: seeded(7) });
  let okRound = true;
  for (const [role, sit] of [['harbourmaster', 'any'], ['child', 'newboat'], ['quayle', 'dawn']]) {
    const n = BARKS[role][sit].length, seen = [];
    for (let round = 0; round < 4; round++) {
      const got = []; for (let i = 0; i < n; i++) got.push(book.next(role, sit));
      if (new Set(got).size !== n) okRound = false;                      // a round says every line once
      seen.push(...got);
    }
    for (let i = 1; i < seen.length; i++) if (seen[i] === seen[i - 1]) okRound = false;   // not even across a round
  }
  ok('every round says each of the situation\'s lines once, then starts again, never the same twice running', okRound);
  const b2 = R.createBarkBook({ rng: seeded(3) });
  ok('lines left counts down', b2.left('boatwright', 'any') === 6 && (b2.next('boatwright', 'any'), b2.left('boatwright', 'any') === 5));
  ok('a role keeps its own bag per situation', (() => { const b = R.createBarkBook({ rng: seeded(1) }); b.next('diver', 'any'); return b.left('diver', 'rain') === 2 && b.left('fishmonger', 'any') === 6; })());
  const b3 = R.createBarkBook({ data: { x: { any: ['only'] } } });
  ok('one line alone may repeat (nothing else to say)', b3.next('x', 'any') === 'only' && b3.next('x', 'any') === 'only');
}

// ───────── the cooldown and the one-voice rule ─────────
{
  const B = R.createBarker({ rng: seeded(11) });
  const ctx = { ...base };
  const a = B.tryBark('morwenna', 'harbourmaster', 100, ctx);
  ok('a person speaks when asked', a && a.line && BARKS.harbourmaster[a.sit].includes(a.line));
  ok('not again for 90 seconds', B.tryBark('morwenna', 'harbourmaster', 100 + R.TUNE.cooldown - 0.1, ctx) === null);
  ok('and then again at 90', !!B.tryBark('morwenna', 'harbourmaster', 100 + R.TUNE.cooldown, ctx));
  ok('two people never speak within the gap', B.tryBark('piran', 'boatwright', 190 + R.TUNE.gap - 0.1, ctx) === null && !!B.tryBark('piran', 'boatwright', 190 + R.TUNE.gap, ctx));
  ok('the cooldown is per person: others are not held up', (() => { const C = R.createBarker({ rng: seeded(2) }); C.tryBark('a', 'diver', 0, ctx); return !!C.tryBark('b', 'child', 10, ctx); })());
  // over a long walk past: no person speaks more than once in any 90 s
  const C = R.createBarker({ rng: seeded(5) }), times = {}; let bad = 0;
  for (let t = 0; t < 3600; t += 0.5) for (const [who, role] of [['a', 'diver'], ['b', 'child'], ['c', 'quayle']]) {
    const r = C.tryBark(who, role, t, { ...base, hour: 6 + (t / 60) % 18 }); if (r) { if (times[who] !== undefined && t - times[who] < R.TUNE.cooldown) bad++; times[who] = t; }
  }
  ok('over an hour, nobody speaks twice within 90 s', bad === 0);
}

// ───────── selection: a situation that holds is the one spoken; events once per person ─────────
{
  const B = R.createBarker({ rng: seeded(9) });
  const sits = new Set(); let t = 0;
  for (let i = 0; i < 400; i++) { t += 100; const r = B.tryBark('p' + i, 'fishmonger', t, { ...base, hour: 6, kind: 'breezy' }); sits.add(r.sit); }
  ok('a breezy dawn: only dawn, breeze or any time lines', [...sits].every((s) => ['dawn', 'breeze', 'any'].includes(s)) && sits.size === 3, [...sits].join());
  const E = R.createBarker({ rng: seeded(4) }); let n = 0, tt = 0;
  for (let i = 0; i < 30; i++) { tt += 100; const r = E.tryBark('same', 'netmender', tt, { ...base, events: { bigcatch: 5 } }); if (r && r.sit === 'bigcatch') n++; }
  ok('a big catch is remarked on once by each person', n === 1, n);
  const E2 = R.createBarker({ rng: seeded(4) }); let m = 0; tt = 0;
  for (let i = 0; i < 30; i++) { tt += 100; const r = E2.tryBark('same', 'netmender', tt, { ...base, events: { bigcatch: i < 15 ? 5 : 6 } }); if (r && r.sit === 'bigcatch') m++; }
  ok('a second big catch is remarked on again', m === 2, m);
  const E3 = R.createBarker({ rng: seeded(1) }); const first = E3.tryBark('x', 'child', 0, { ...base, events: { rescue: 1 } });
  ok('with weight 5 a fresh rescue is most often the pick', (() => { let c = 0; for (let i = 0; i < 200; i++) { const F = R.createBarker({ rng: seeded(i) }); if (F.tryBark('x', 'child', 0, { ...base, events: { rescue: 1 } }).sit === 'rescue') c++; } return c > 80; })() && !!first);
  ok('a role with no lines for a situation never gets it', (() => { const F = R.createBarker({ rng: seeded(1), data: { x: { any: ['hello'] } } }); return F.tryBark('p', 'x', 0, { ...base, events: { rescue: 1 }, hour: 6 }).sit === 'any'; })());
  ok('nothing to say gives null', R.createBarker({ data: {} }).tryBark('p', 'x', 0, base) === null);
}
console.log(fail ? `\n${fail} FAILED` : '\nall passed'); process.exit(fail ? 1 : 0);
