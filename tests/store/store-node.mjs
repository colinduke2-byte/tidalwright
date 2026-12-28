// Store and early-access checks (docs/PHASE10.md waves 1, 3 and 4): node tests/store/store-node.mjs   (node only: no browser)
//   - the "What's new" notes: shown once per version, one entry for the current version, plain text, storage that may be blocked
//   - the first-launch benchmark: the preset chosen from measured frame times, too few frames decide nothing, first launch only
//   - pause when the window loses focus: solo only, never in co-op, never when already stopped
//   - trailer mode: the move table is well formed, every move eases to a stop, the camera never jumps inside a move
//   - the shot list of tests/store/shots.mjs is the one the art doc names
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = new URL('../../', import.meta.url).pathname;
let fails = 0;
const ok = (name, pass, info = '') => { if (!pass) fails++; console.log(`${pass ? 'ok  ' : 'FAIL'} ${name}${info ? `  [${info}]` : ''}`); };
const W = await import(join(ROOT, 'whatsnew.js'));
const B = await import(join(ROOT, 'bench-rules.js'));
const F = await import(join(ROOT, 'focuspause-rules.js'));
const T = await import(join(ROOT, 'trailer-rules.js'));
const R = await import(join(ROOT, 'beta-rules.js'));

// ---- 1. what's new ---------------------------------------------------------------------------------------------------
ok('the notes have an entry for the beta version string', !!W.notesFor(R.VERSION), R.VERSION);
ok('no two entries share a version', new Set(W.NOTES.map((n) => n.version)).size === W.NOTES.length);
ok('every entry has a title and items with a head and a sentence', W.NOTES.every((n) => n.title && n.items.length > 0 && n.items.every((i) => i.head && /[.!?]$/.test(i.text) && i.text.length < 220)));
ok('no entry names a model or a tool', !/claude|gpt|\bai\b/i.test(JSON.stringify(W.NOTES)));
ok('a new player (nothing saved) is shown the current notes', W.notesToShow(null)?.version === R.VERSION);
ok('a player who saw this version is not shown them again', W.notesToShow(R.VERSION) === null);
ok('a player who saw an older version is shown the new one', W.notesToShow('0.9.3-beta.2')?.version === R.VERSION);
ok('a version with no notes shows nothing', W.notesToShow(null, '9.9.9') === null);
{
  const mem = new Map(); const store = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)) };
  ok('nothing is saved at first', W.readSeen(store) === null);
  { const has = (o) => ({ getItem: (k) => o[k] ?? null });
    ok('somebody who has never played is told nothing about changes', W.neverPlayed(has({})) === true);
    ok('a save, a sandbox or notes already read: they have played', ['tidewright.save.v1', 'tidewright.save.creative.v1', W.SEEN_KEY].every((k) => !W.neverPlayed(has({ [k]: 'x' })))); }
  ok('closing the panel saves the version', W.writeSeen(store) && W.readSeen(store) === R.VERSION);
  ok('so the next launch shows nothing', W.notesToShow(W.readSeen(store)) === null);
  ok('a newer version brings the panel back once', W.notesToShow(W.readSeen(store), '99.0.0-beta.1', [{ version: '99.0.0-beta.1', title: 't', items: [] }])?.version === '99.0.0-beta.1');
  const blocked = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  ok('blocked storage does not throw (the panel just shows each run)', W.readSeen(blocked) === null && W.writeSeen(blocked) === false);
}

// ---- 2. the first-launch benchmark ---------------------------------------------------------------------------------------
const run = (ms, n = 150, jitter = 0) => Array.from({ length: n }, (_, i) => ms + (i % 20 === 0 ? jitter : 0));
ok('a steady 60 fps keeps High', B.pickPreset(run(16.7)) === 'high');
ok('a 144 Hz display holding every frame gets Ultra', B.pickPreset(run(6.9)) === 'ultra');
ok('a 144 Hz display with stutter stays at High', B.pickPreset(run(6.9, 150, 20).map((x, i) => (i % 8 === 0 ? 20 : x))) === 'high');
ok('about 30 fps gets Medium', B.pickPreset(run(33)) === 'medium');
ok('about 15 fps gets Low', B.pickPreset(run(66)) === 'low');
ok('a 60 fps run with a few long stalls is still High (the median decides)', B.pickPreset([...run(16.7, 140), ...run(24, 10)]) === 'high');
ok('a run that stalls often is not High', B.pickPreset([...run(16.7, 100), ...run(40, 50)]) !== 'high');
ok('too few frames decide nothing (the default stays)', B.pickPreset(run(16.7, 5)) === null && B.pickPreset([]) === null);
ok('frames from a hidden tab (over 400 ms) are dropped, not counted as slow', B.pickPreset([...run(16.7, 100), 1000, 1500, 2000]) === 'high');
ok('every preset the ladder can return exists in settings.js', (() => { const s = readFileSync(join(ROOT, 'settings.js'), 'utf8'); return [...B.LADDER.map((r) => r.preset), B.FALLBACK].every((p) => new RegExp(`\\b${p}: \\{ scale`).test(s)); })());
ok('the ladder gets stricter going up', B.LADDER.every((r, i) => i === 0 || (B.LADDER[i - 1].median < r.median && B.LADDER[i - 1].p95 < r.p95)));
ok('benchmark: runs on a first launch', B.shouldBench({ saved: false }) === true);
ok('benchmark: not when a choice is saved', B.shouldBench({ saved: true }) === false);
ok('benchmark: not in an automated browser, unless asked', B.shouldBench({ saved: false, webdriver: true }) === false && B.shouldBench({ saved: false, webdriver: true, search: '?bench=1' }) === true);
ok('benchmark: ?bench=0 turns it off', B.shouldBench({ saved: false, search: '?bench=0' }) === false);
{
  const s = readFileSync(join(ROOT, 'settings.js'), 'utf8');
  ok('settings.js tells a first launch from a saved choice and can set a preset', /firstLaunch/.test(s) && /function setPreset/.test(s) && /localStorage\.getItem\(KEY\) === null/.test(s));
}

// ---- 3. pause when the window loses focus --------------------------------------------------------------------------------
ok('solo, playing: the window losing focus pauses', F.shouldPauseOnBlur({ netMode: 'solo' }) === true);
ok('hosting a co-op game: never', F.shouldPauseOnBlur({ netMode: 'host' }) === false);
ok('a guest in a co-op game: never', F.shouldPauseOnBlur({ netMode: 'guest' }) === false);
ok('an unknown mode counts as co-op (the safe side)', F.shouldPauseOnBlur({ netMode: 'join' }) === false && F.shouldPauseOnBlur({ netMode: undefined }) === true);
ok('already paused, in a menu or on the title: nothing to do', !F.shouldPauseOnBlur({ paused: true }) && !F.shouldPauseOnBlur({ menuOpen: true }) && !F.shouldPauseOnBlur({ onTitle: true }));
ok('photo mode, a panel or a fight in hand: left alone', !F.shouldPauseOnBlur({ photoMode: true }) && !F.shouldPauseOnBlur({ panelOpen: true }) && !F.shouldPauseOnBlur({ busy: true }));
ok('only when focus is really lost', F.shouldPauseOnBlur({ hidden: false }) === false);
ok('focus pause: on for a person, off in automated browsers unless asked, ?focuspause=0 turns it off', F.focusPauseWanted({}) && !F.focusPauseWanted({ webdriver: true }) && F.focusPauseWanted({ webdriver: true, search: '?focuspause=1' }) && !F.focusPauseWanted({ search: '?focuspause=0' }));
{
  const net = readFileSync(join(ROOT, 'net.js'), 'utf8');
  ok("net.js's modes are solo, host and guest-like: only 'solo' is solo", /let mode = 'solo'/.test(net) && /setMode\('solo'\)/.test(net));
}

// ---- 4. trailer mode -------------------------------------------------------------------------------------------------------
ok('the move table has moves, each with an id, a length and a lens', T.MOVES.length >= 4 && T.MOVES.every((m) => m.id && m.secs > 0 && m.fov.length === 2 && m.fov.every((f) => f > 10 && f < 120)));
ok('move ids are unique', new Set(T.MOVES.map((m) => m.id)).size === T.MOVES.length);
ok('each move is either a straight run or an orbit', T.MOVES.every((m) => (m.orbit ? !!m.at : !!(m.from && m.to))));
ok('the ease starts and ends at rest', T.ease(0) === 0 && T.ease(1) === 1 && T.ease(0.001) < 1e-6 && 1 - T.ease(0.999) < 1e-6 && T.ease(0.5) === 0.5);
{
  let worst = 0, monotone = true;
  for (const m of T.MOVES) {
    let prev = T.poseAt(m, 0), prevU = 0;
    for (let i = 1; i <= 600; i++) {
      const u = T.ease(i / 600), p = T.poseAt(m, u);
      worst = Math.max(worst, Math.hypot(p.p[0] - prev.p[0], p.p[1] - prev.p[1], p.p[2] - prev.p[2]) / m.secs * 600 / 60);   // metres per second at 60 steps a second
      if (u < prevU) monotone = false; prevU = u; prev = p;
    }
  }
  ok('inside a move the camera never jumps (peak speed under 12 m/s at sloop size)', worst < 12, worst.toFixed(1) + ' m/s');
  ok('the eased progress only goes forward', monotone);
}
{
  const m = T.MOVES.find((x) => x.orbit);
  const a = T.poseAt(m, 0).p, b = T.poseAt(m, 0.5).p;
  ok('an orbit keeps its radius', Math.abs(Math.hypot(a[0], a[2]) - m.orbit.r) < 1e-9 && Math.abs(Math.hypot(b[0], b[2]) - m.orbit.r) < 1e-9);
  const w = T.toWorld([2, 3, 5], { x: 100, y: 0, z: -40, h: 0 });
  ok('toWorld: heading 0 puts +z north-ish and +x as the game does', Math.abs(w[0] - 102) < 1e-9 && w[1] === 3 && Math.abs(w[2] - (-35)) < 1e-9);
  const q = T.toWorld([0, 1, 10], { x: 0, y: 0, z: 0, h: Math.PI / 2 }, 2);
  ok('toWorld: heading and scale', Math.abs(q[0] - 20) < 1e-9 && q[1] === 2 && Math.abs(q[2]) < 1e-9);
}
{
  const dt = 1 / 30, seq = T.createSequence({ moves: T.MOVES, delay: 2, loop: false });
  let waited = 0, last = null, maxJump = 0, cuts = 0, idx = 0, n = 0, ended = false;
  while (n++ < 30 * 400) {
    const r = seq.step(dt);
    if (r.wait) { waited++; if (r.pose) { ok('no pose before the start delay is over', false); break; } continue; }
    if (r.ended) { ended = true; break; }
    if (r.index !== idx) { cuts++; idx = r.index; last = null; }
    if (last) maxJump = Math.max(maxJump, Math.hypot(r.pose.p[0] - last[0], r.pose.p[1] - last[1], r.pose.p[2] - last[2]));
    last = r.pose.p;
  }
  ok('the sequence waits out the start delay', Math.abs(waited * dt - 2) < 0.1, (waited * dt).toFixed(2) + ' s');
  ok('it plays every move once and ends when asked not to loop', ended && cuts === T.MOVES.length - 1, `cuts ${cuts}`);
  ok('it takes the table\'s total length', Math.abs((n - waited) * dt - T.totalSecs()) < 0.2, ((n - waited) * dt).toFixed(1) + ' s vs ' + T.totalSecs() + ' s');
  ok('a step never moves the camera more than 1 m inside a move', maxJump < 1, maxJump.toFixed(2) + ' m');
  const lp = T.createSequence({ moves: T.MOVES, delay: 0, loop: true });
  let r; for (let i = 0; i < 30 * (T.totalSecs() + 3); i++) r = lp.step(dt);
  ok('with loop on it starts over after the last move', !r.ended && r.index === 0);
  lp.restart(); ok('restart goes back to the start delay', lp.step(0.01).index === 0);
}
ok('trailer mode is only on with ?trailer=1', T.trailerWanted('?trailer=1') && !T.trailerWanted('') && !T.trailerWanted('?trailer=0') && !T.trailerWanted('?play=1'));
{
  const html = readFileSync(join(ROOT, 'index.html'), 'utf8'), tr = readFileSync(join(ROOT, 'trailer.js'), 'utf8');
  ok('index.html: the trailer only places the camera after the normal views', html.indexOf('photoMode.place(dt)') < html.indexOf('trailer.place(dt)') && html.indexOf('trailer.place(dt)') < html.indexOf('sky.update(dt, focus)'));
  ok('trailer.js does nothing unless started, and puts the camera back on stop', /if \(!api\.on\) return;\s*const r = seq\.step/.test(tr) && /camera\.fov = was\.fov/.test(tr));
  ok('the game wires the panel, the focus pause and the benchmark', /createWhatsNew\(\{ state, menu, net \}\)/.test(html) && /whatsNew\.update\(dt\)/.test(html) && /createFocusPause\(\{ menu, net/.test(html) && /bench\.sample\(now\)/.test(html));
  ok('the panel and the trailer load before the menu (their keys run first)', html.indexOf("from './whatsnew-ui.js'") < html.indexOf("from './menu.js'") && html.indexOf("from './trailer.js'") < html.indexOf("from './menu.js'"));
}

// ---- 5. the screenshot script and its doc --------------------------------------------------------------------------------------
{
  const shots = readFileSync(join(ROOT, 'tests/store/shots.mjs'), 'utf8'), doc = readFileSync(join(ROOT, 'docs/STEAM-ART.md'), 'utf8');
  const names = [...shots.matchAll(/^\s*\['([a-z0-9-]+)'/gm)].map((m) => m[1]);
  ok('the script has the seven store shots', names.length === 7, names.join(' '));
  ok('1920 x 1080 is the full size', /1920/.test(shots) && /1080/.test(shots));
  ok('the art doc names every shot and how to run the script on a PC', names.every((n) => doc.includes(n)) && /tests\/store\/shots\.mjs/.test(doc) && /FULL=1/.test(doc));
}

console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
process.exit(fails ? 1 : 0);
