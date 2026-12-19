// Phase 14, the proof run: ONE save played through every system, from a new game to a voyage north and home, with a short
// co-op leg, in the real page with the real keys, clicks and prompts.
//   node --import ./tests/zone/on-index.mjs tests/p14/fullrun.mjs [--from=<step>] [--to=<step>] [--only=<step>] [--seed=N] [--dir=DIR] [--list]
// Run it under the browser lock, one leg at a time (a leg is 10 to 30 minutes on the shared machine):
//   flock $S/browser.lock node --import ./tests/zone/on-index.mjs tests/p14/fullrun.mjs --to=save
// What is real and what is not: every system is worked through what a player uses (E at the prompt the game shows, the
// panel's own buttons with the real mouse, the keys from the Controls card). The __tw hooks only skip waiting: the long
// sails and walks are placed (the boat is put alongside, the player is stood by the thing), the game clock is moved to the
// hour a thing needs, and the wait for a bite is shortened with the fishing module's own switch. Nothing is bought, cooked,
// sold, saved or loaded by a hook. Two exceptions, both printed as notes: the guest's fish in the co-op step is given (catching
// one is waiting), and where a real control fails the step fails that check and then goes on by a hook, so the later steps run.
// The game is frozen and undrawn from its first frame and moves only in its own fixed steps, and Math.random is seeded
// (--seed, default 14), so a run does not depend on the machine's speed (fullrun-lib.mjs has the details).
// After every step the run checks that no panel or pause is left up, counts console errors, and records the longest
// simulation step (drawing is off: a software frame here says nothing about a PC), the steps over 50 ms and the heap. It
// then writes the browser's saved files to DIR (default: tw-fullrun in the OS temp dir) as after-<step>.json, so
// --from=<step> starts again from the step before it through the title screen's Continue, as a player would.
// Prints PASS or FAIL per check, a table of the steps, and ALL PASS or "n FAILED"; exits 1 on any failure.
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { writeFileSync } from 'node:fs';
import { newContext, openGame, closeBrowser, checkpoints } from './fullrun-lib.mjs';
import { STEPS } from './fullrun-steps.mjs';

const argv = process.argv.slice(2);
const arg = (name, def = '') => { const a = argv.find((x) => x.startsWith(`--${name}=`)); return a ? a.slice(name.length + 3) : def; };
const SEED = Number(arg('seed', '14')) || 14;
const CP = checkpoints(arg('dir', join(tmpdir(), 'tw-fullrun')));
const ids = STEPS.map((s) => s.id);
if (argv.includes('--list')) { for (const s of STEPS) console.log(`${s.id.padEnd(12)} ${s.title}`); process.exit(0); }
const only = arg('only'), from = only || arg('from', ids[0]), to = only || arg('to', ids[ids.length - 1]);
if (!ids.includes(from) || !ids.includes(to)) { console.log(`FAIL unknown step: --from=${from} --to=${to}. Steps: ${ids.join(', ')}`); process.exit(1); }
const i0 = ids.indexOf(from), i1 = ids.indexOf(to);
if (i0 > 0 && !CP.has(ids[i0 - 1])) { console.log(`FAIL no checkpoint to start "${from}" from: ${CP.dir}/after-${ids[i0 - 1]}.json is missing. Run the steps before it first.`); process.exit(1); }

let fails = 0, checks = 0;
const failed = [];
const t0 = Date.now();
const C = {
  seed: SEED, G: null, ctx: null, cur: null, notes: [],
  ok(name, cond, info = '') { checks++; const pass = !!cond; if (!pass) { fails++; failed.push(`${C.cur ? C.cur.id : '-'}: ${name}`); }
    console.log(`${pass ? 'PASS' : 'FAIL'} ${C.cur ? C.cur.id : '-'}: ${name}${info ? '  ' + String(info).slice(0, 400) : ''}`); return pass; },
  note(s) { console.log(`  note: ${s}`); if (C.cur) C.cur.notes.push(s); },
  /** Opens the game on the saved files `store` and comes in through the title screen's Continue (a real click). */
  /** Adds this page's record (steps, the longest, the errors) to the step's, before the page goes away or the step ends. */
  async collect() {
    const G = C.G, cur = C.cur; if (!G || !cur) return;
    const F = await G.ev(() => { const s = window.__fr.stats(), h = window.__fr.heap(); window.__fr.reset(window.__fr.F.label); return { ...s, ...h, t: window.__tw.clock.t, objects: (() => { let n = 0; window.__tw.scene.traverse(() => { n++; }); return n; })() }; }).catch(() => null);
    if (!F) return;
    const a = cur.acc || (cur.acc = { steps: 0, sum: 0, max: 0, over50: 0, worst: [], errors: [], gameS: 0 });
    a.steps += F.steps; a.sum += F.mean * F.steps; a.max = Math.max(a.max, F.max); a.over50 += F.over50; a.worst = [...a.worst, ...F.worst].sort((x, y) => y.ms - x.ms).slice(0, 5);
    a.gameS += F.t - (cur.t0 ?? F.t); cur.t0 = F.t; a.heap = F.heap; a.objects = F.objects;
    a.errors.push(...G.errors.slice(cur.e0 || 0)); cur.e0 = G.errors.length;
  },
  async open(store, { query = 'mute=1', cont = true } = {}) {
    if (C.G) { await C.collect(); await C.G.page.close().catch(() => {}); C.G = null; }
    if (!C.ctx) C.ctx = await newContext();
    const tl = Date.now();
    const G = C.G = await openGame(C.ctx, { tag: 'game', query, seed: SEED + (C.cur ? C.cur.n : 0), store });
    C.loads.push(Date.now() - tl);
    if (C.cur) { C.cur.e0 = 0; C.cur.t0 = await G.ev((id) => { window.__fr.reset(id); return window.__tw.clock.t; }, C.cur.id); }
    if (store && cont) {
      const onTitle = await G.ev(() => !!window.__tw.menu.onTitle);
      const clicked = await G.clickText('.twm', /^Continue/);
      // a save made in a far sea waits behind "Loading the sea where you saved." until that sea is fetched: real time, as for a player
      const w0 = Date.now();
      while (Date.now() - w0 < 120000 && await G.ev(() => (window.__tw.pauseHolders ? window.__tw.pauseHolders() : []).includes('world-load'))) await G.page.waitForTimeout(100);
      if (Date.now() - w0 > 1500) C.note(`Continue waited ${((Date.now() - w0) / 1000).toFixed(1)} s behind the loading cover`);
      await G.tick(0.5);
      const st = await G.ev(() => ({ title: window.__tw.menu.onTitle, open: window.__tw.menu.isOpen, day: window.__tw.state.g.day }));
      C.ok('the title screen offers Continue and a real click loads the save', onTitle && clicked && !st.title && !st.open, JSON.stringify(st));
    }
    return G;
  },
  loads: [],
};

const table = [];
try {
  for (let i = i0; i <= i1; i++) {
    const S = STEPS[i];
    const cur = C.cur = { n: i + 1, id: S.id, title: S.title, notes: [], w0: Date.now() };
    console.log(`\n== ${i + 1}. ${S.id}: ${S.title}`);
    try {
      if (!C.G && !S.boots) await C.open(i > 0 ? CP.read(ids[i - 1]) : null, { cont: i > 0 });
      if (C.G) { cur.e0 = C.G.errors.length; cur.t0 = await C.G.ev((id) => { window.__fr.reset(id); return window.__tw.clock.t; }, S.id); }
      await S.run(C);
    } catch (e) { C.ok('the step ran to its end without an exception', false, (e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : String(e))); }
    const G = C.G;
    if (G) {
      try {
        await G.keys([]); await G.page.mouse.up().catch(() => {});
        const st = await G.stuck();
        if (!S.endsOnTitle) C.ok('nothing is left open or paused at the end of the step', st.open.length === 0 && !st.paused, JSON.stringify(st));
        if (st.open.length || st.paused) await G.ev(() => { const T = window.__tw; for (let k = 0; k < 6 && T.state.paused; k++) { window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', key: 'Escape', bubbles: true })); window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Escape', key: 'Escape', bubbles: true })); T.advance(0.2); } });
        await C.collect();
        const a = cur.acc || { steps: 0, sum: 0, max: 0, over50: 0, worst: [], errors: [], gameS: 0, heap: 0, objects: 0 };
        C.ok('no console errors', a.errors.length === 0, a.errors.slice(0, 4).join(' | '));
        Object.assign(cur, { gameS: Math.round(a.gameS), maxMs: Math.round(a.max), meanMs: a.steps ? +(a.sum / a.steps).toFixed(2) : 0, over50: a.over50, worst: a.worst, heapMB: Math.round(a.heap / 1048576), objects: a.objects, errors: a.errors.length, steps: a.steps, errorText: a.errors.slice(0, 6) });
        if (!S.noCheckpoint) { if (!S.endsOnTitle) await G.ev(() => window.__tw.state.save({ now: true })); CP.write(S.id, await G.storage()); }
      } catch (e) { C.ok('the step could be closed and its checkpoint written', false, String(e && e.message)); }
    }
    cur.wallS = Math.round((Date.now() - cur.w0) / 1000);
    table.push(cur);
    if (S.endsOnTitle && C.G) { await C.G.page.close().catch(() => {}); C.G = null; }
  }
} finally {
  await closeBrowser();
}

console.log('\nstep          wall s  game s  longest step   mean  over 50 ms   heap MB  scene objects  errors');
for (const r of table) console.log(`${String(r.n).padStart(2)} ${r.id.padEnd(11)} ${String(r.wallS ?? '-').padStart(6)}  ${String(r.gameS ?? '-').padStart(6)}  ${String(r.maxMs ?? '-').padStart(9)} ms  ${String(r.meanMs ?? '-').padStart(5)}  ${String(r.over50 ?? '-').padStart(10)}  ${String(r.heapMB ?? '-').padStart(8)}  ${String(r.objects ?? '-').padStart(13)}  ${String(r.errors ?? '-').padStart(6)}`);
for (const r of table) for (const w of r.worst || []) console.log(`  slow step: ${w.ms} ms in ${r.id}${w.at && w.at !== r.id ? ' (' + w.at + ')' : ''}, day ${w.day} ${w.clock}`);
for (const r of table) for (const n of r.notes) console.log(`  note (${r.id}): ${n}`);
console.log(`page loads: ${C.loads.map((m) => (m / 1000).toFixed(1) + ' s').join(', ') || 'none'}; ${checks} checks in ${((Date.now() - t0) / 60000).toFixed(1)} min; seed ${SEED}`);
try { writeFileSync(join(CP.dir, `record-${from}-${to}.json`), JSON.stringify({ seed: SEED, from, to, fails, failed, steps: table }, null, 1)); } catch (e) { /* the record is a convenience */ }
if (fails) { console.log('\nFAILED checks:'); for (const f of failed) console.log('  ' + f); }
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
