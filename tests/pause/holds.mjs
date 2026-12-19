// The counted pause (Phase 14; pause.js). Node only, no browser:
//   node --import ./tests/zone/on-index.mjs tests/pause/holds.mjs
// 1. the rules of a hold: taken by name, given back by name, the game runs when none is left;
// 2. the stuck pause of the audit (C1): Esc on the "slept until morning" card. The old save-and-restore way is run beside
//    the holds with the same order of events, to show the order that froze the game and that the holds do not care;
// 3. any order of opening and closing among eight holders: paused exactly while one is open, never afterwards;
// 4. a holder that never releases cannot freeze the game once it says it is gone;
// 5. tests and the console can still write state.paused;
// 6. no game source writes state.paused any more (so no new save-and-restore site can come back unseen).
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pauseHold, pauseRelease, pauseHeld, pauseHolders } from '../../pause.js';

let fail = 0;
const ok = (name, cond, info = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond || !info ? '' : '  ' + (typeof info === 'string' ? info : JSON.stringify(info))}`); if (!cond) fail++; };

// ---- 1. the rules ----
{
  const s = { paused: false };
  ok('a state nobody holds is not paused', s.paused === false && pauseHolders(s).length === 0);
  pauseHold(s, 'a');
  ok('one hold pauses', s.paused === true && pauseHeld(s, 'a'));
  pauseHold(s, 'a');
  pauseRelease(s, 'a');
  ok('taking a hold twice is one hold', s.paused === false);
  pauseHold(s, 'a'); pauseHold(s, 'b'); pauseRelease(s, 'a');
  ok('the other holder keeps it paused', s.paused === true && !pauseHeld(s, 'a') && pauseHeld(s, 'b'), pauseHolders(s));
  pauseRelease(s, 'a'); pauseRelease(s, 'nobody');
  ok('giving back a hold you do not have changes nothing', s.paused === true);
  pauseRelease(s, 'b');
  ok('the last hold given back: running', s.paused === false);
  pauseHold(null, 'a'); pauseRelease(undefined, 'a');
  ok('no state: no throw', pauseHolders(null).length === 0);
}

// ---- 2. the audit's stuck pause (C1) ----
{
  // the old way, as travel.js and menu.js had it
  const o = { paused: false };
  const cardWas = o.paused; o.paused = true;          // the sleep card goes up
  const resumeTo = o.paused; o.paused = true;         // Esc: the menu opens over it and remembers "paused"
  o.paused = cardWas;                                 // the card's timer ends under the open menu
  o.paused = resumeTo;                                // the menu closes and puts "paused" back
  ok('the old save-and-restore order leaves the game frozen (the bug this replaces)', o.paused === true);

  const s = { paused: false };
  let busy = true, open = false;
  pauseHold(s, 'travel-card', () => busy);
  open = true; pauseHold(s, 'menu', () => open);
  busy = false; pauseRelease(s, 'travel-card');
  ok('holds: still paused while the menu is open over the finished card', s.paused === true, pauseHolders(s));
  open = false; pauseRelease(s, 'menu');
  ok('holds: the same order of events ends running', s.paused === false, pauseHolders(s));
  // the market bed and the load cover are the same shape; and the menu first, then the card's end, then the menu again
  pauseHold(s, 'world-load'); pauseHold(s, 'menu'); pauseRelease(s, 'menu'); pauseHold(s, 'menu'); pauseRelease(s, 'world-load'); pauseRelease(s, 'menu');
  ok('holds: menu, menu again and the load cover in any order end running', s.paused === false);
}

// ---- 3. any order (a seeded search over 20 000 random runs) ----
{
  let seed = 12345; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  const names = ['menu', 'market-sleep', 'travel-card', 'world-load', 'journal', 'town-panel', 'photomode', 'cooking'];
  let wrong = 0, stuck = 0;
  for (let run = 0; run < 20000 && !wrong && !stuck; run++) {
    const s = { paused: false }, open = new Set();
    for (let i = 0; i < 24; i++) {
      const n = names[Math.floor(rnd() * names.length)];
      if (open.has(n)) { open.delete(n); pauseRelease(s, n); } else { open.add(n); pauseHold(s, n); }
      if (s.paused !== (open.size > 0)) wrong++;
    }
    for (const n of [...open].sort(() => rnd() - 0.5)) { open.delete(n); pauseRelease(s, n); if (s.paused !== (open.size > 0)) wrong++; }
    if (s.paused) stuck++;
  }
  ok('20 000 random orders of eight holders: paused exactly while one is open', wrong === 0, { wrong });
  ok('20 000 random orders: never paused once all are closed', stuck === 0, { stuck });
}

// ---- 4. a holder that forgets ----
{
  const s = { paused: false };
  let up = true;
  pauseHold(s, 'card', () => up);
  ok('a live holder holds', s.paused === true);
  up = false;   // torn down without a release (a load, an exception in its close)
  ok('a holder that is gone cannot hold the pause', s.paused === false && pauseHolders(s).length === 0);
  pauseHold(s, 'bad', () => { throw new Error('gone'); });
  ok('a holder whose check throws is gone too', s.paused === false);
}

// ---- 5. writing the flag (tests, the console) ----
{
  const s = { paused: true };
  pauseHold(s, 'menu'); pauseRelease(s, 'menu');
  ok('a plain "paused = true" from before the first hold stays', s.paused === true, pauseHolders(s));
  s.paused = false;
  ok('"paused = false" runs the game', s.paused === false);
  s.paused = true; pauseHold(s, 'menu'); s.paused = false;
  ok('"paused = false" drops every hold (a test forcing the game to run behind a panel)', s.paused === false && pauseHolders(s).length === 0);
  s.paused = true; ok('"paused = true" pauses', s.paused === true);
  s.paused = false;
  ok('the field still lists as a boolean', Object.keys(s).includes('paused') && typeof s.paused === 'boolean');
}
{
  // a stand-in whose `paused` is its own getter and setter (tests/photo/mode-rules.mjs): the count is written through it
  const back = { paused: false };
  const s = { get paused() { return back.paused; }, set paused(v) { back.paused = v; } };
  pauseHold(s, 'a'); pauseHold(s, 'b'); pauseRelease(s, 'a');
  const mid = back.paused; pauseRelease(s, 'b');
  ok('a stand-in with its own accessor is written through', mid === true && back.paused === false && s.paused === false);
}
{
  const { createGameState } = await import('../../state.js');
  const S = createGameState();
  ok('the real game state: not paused at first', S.paused === false);
  pauseHold(S, 'menu'); const a = S.paused; pauseRelease(S, 'menu');
  ok('the real game state takes and gives back a hold', a === true && S.paused === false);
}

// ---- 6. the source: nobody writes state.paused ----
{
  const ROOT = new URL('../../', import.meta.url).pathname;
  const files = readdirSync(ROOT).filter((f) => /\.(js|html)$/.test(f) && f !== 'pause.js').map((f) => join(ROOT, f));
  const walk = (d) => { for (const e of readdirSync(d, { withFileTypes: true })) { const p = join(d, e.name); if (e.isDirectory()) walk(p); else if (/\.js$/.test(e.name)) files.push(p); } };
  walk(join(ROOT, 'regions'));
  const hits = [];
  for (const p of files) {
    readFileSync(p, 'utf8').split('\n').forEach((line, i) => {
      const code = line.replace(/\/\/.*$/, '');
      if (/\.paused\s*=(?!=)/.test(code) || /\b(wasPaused|resumePaused)\s*=\s*(!!)?\s*state\.paused\s*;\s*state\.paused/.test(code)) hits.push(`${p.slice(ROOT.length)}:${i + 1}`);
    });
  }
  ok(`no game source writes state.paused (${files.length} files read)`, hits.length === 0 && files.length > 200, hits.slice(0, 12));
  const users = files.filter((p) => /from '\.\/pause\.js'/.test(readFileSync(p, 'utf8'))).length;
  ok('the panels, the cards, the menu and the load cover take holds', users >= 23, { users });
}

console.log(fail ? `${fail} FAILED` : 'ALL PASS');
process.exit(fail ? 1 : 0);
