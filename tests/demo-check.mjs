// One command for the standing rules (docs/VISION.md): sailing feel, boat clipping, performance budget, zero console
// errors, co-op, plus the main feature suites. Prints one table and exits 1 on any failure. See docs/TESTING.md.
//
//   node tests/demo-check.mjs                full run (about 25 to 40 minutes on the shared machine)
//   node tests/demo-check.mjs --quick        standing rules only, a reduced set (about 8 to 12 minutes)
//   node tests/demo-check.mjs --only=clip    run only checks whose name contains the text (comma list allowed)
//   node tests/demo-check.mjs --list         list the checks and exit
//   node tests/demo-check.mjs --log-dir=DIR  where the full output of every check is kept (default: a new folder in the OS temp dir)
//
// Every check is a child process with its own timeout, run one at a time (the machine is shared and memory is short).
// A check passes only when ALL of these hold: it exited 0, it did not time out, the output has no FAIL line, the output
// shows the test's own pass marker (several tests print failures and still exit 0, or print a pass line and never set an
// exit code), the output reports no console errors, and for the budget checks the numbers are inside the limits.
// Nothing here fixes anything: a failing check is reported as found.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const ROOT = new URL('../', import.meta.url).pathname;
const argv = process.argv.slice(2);
const QUICK = argv.includes('--quick');
const arg = (name) => (argv.find((a) => a.startsWith(`--${name}=`)) || '').slice(name.length + 3);
const ONLY = arg('only').split(',').filter(Boolean);
const LOG_DIR = arg('log-dir') || join(tmpdir(), `demo-check-${new Date().toISOString().replace(/[:.]/g, '-')}`);
const HOOK = ['--import', './tests/zone/on-index.mjs'];   // routing hook: serves the repo to Playwright, no web server
const MIN = 60 * 1000;
const LIMITS = { tris: 1.7e6, calls: 400 };               // docs/VISION.md performance budget, every view

// ---- judging helpers -------------------------------------------------------------------------------------------------
const lines = (o) => o.split('\n');
const count = (o, re) => lines(o).filter((l) => re.test(l)).length;
const passN = (o) => count(o, /^\s*PASS\b/), failN = (o) => count(o, /^\s*FAIL\b/);
// Console errors, in the several spellings the tests use.
function consoleErrors(o) {
  const found = [];
  if (/^(CONSOLE ERRORS|ERRORS)\b/m.test(o)) found.push('console errors listed');
  for (const m of o.matchAll(/(?:console )?errors:? (\d+)/gi)) if (Number(m[1]) > 0) found.push(`${m[1]} console errors`);
  if (/^\s*(pageerror|error): /m.test(o) && !/no console errors/.test(o)) found.push('page errors in output');
  if (/Uncaught|UnhandledPromiseRejection/.test(o)) found.push('uncaught exception');
  return found;
}
const CRASH = /Target page, context or browser has been closed|Target crashed|Page crashed|browser has been closed/i;
const lastLine = (o, re) => { const l = lines(o).filter((x) => re.test(x)); return l.length ? l[l.length - 1].trim() : ''; };

// judge(out) -> { problems: [..], key: 'text' }. The generic checks run for every test; `need` are required markers.
function generic(out, { need = [], key }) {
  const problems = [];
  if (failN(out)) problems.push(`${failN(out)} FAIL line(s)`);
  for (const re of need) if (!re.test(out)) problems.push(`missing "${re.source}" in output`);
  if (CRASH.test(out)) problems.unshift('page crashed (likely out of memory)');
  else if (/TimeoutError/.test(out)) problems.unshift(`browser step timed out (${(out.match(/(?:page|locator)\.\w+: Timeout \d+ms|Timeout \d+ms exceeded/) || ['Playwright timeout'])[0]}); machine overloaded?`);
  problems.push(...consoleErrors(out));
  return { problems, key: key ? key(out) : `${passN(out)} pass` };
}

// ---- the checks ------------------------------------------------------------------------------------------------------
const node = (...a) => ['node', ...a];
const hooked = (...a) => ['node', ...HOOK, ...a];
const checks = [];
const add = (c) => checks.push({ group: 'feature', quick: false, ...c, timeout: c.timeout ?? 15 * MIN });

// Standing rule: sailing feel. With the cat's-paws off (--no-gust): the paws of a fair breeze change the calm sail on
// purpose (docs/BOATS.md section 7 has by how much); with them off it must match the old code bit for bit.
add({ name: 'sailing feel (trace)', group: 'standing', quick: true, timeout: 10 * MIN, cmd: node('tests/ship/trace.mjs', 'new', '--no-gust'),
  judge: (o) => { const r = generic(o, { need: [/IDENTICAL/], key: (x) => lastLine(x, /IDENTICAL|worst difference/).replace(/^IDENTICAL: /, 'IDENTICAL, ').slice(0, 60) });
    if (/worst difference/.test(o)) r.problems.push(lastLine(o, /worst difference/)); return r; } });
// Standing rule: zero console errors, core loop
const eloopJudge = (o) => generic(o, { need: [/no console errors/], key: (x) => `${count(x, /^\[/)} rows, no errors` });
add({ name: 'core loop (eloop)', group: 'standing', quick: true, timeout: 20 * MIN, cmd: hooked('tests/zone/eloop.mjs'), judge: eloopJudge });
// Same loop with the game muted (?mute=1; eloop.mjs reads PAGE and the harness appends "?<query>", so the trailing "_=" absorbs it).
// If only the unmuted run dies with "page crashed", the crash is audio-only.
add({ name: 'core loop, muted (eloop)', group: 'standing', quick: true, timeout: 20 * MIN, cmd: hooked('tests/zone/eloop.mjs'), env: { PAGE: 'index.html?mute=1&_=' }, judge: eloopJudge });
// Standing rule: boat clipping
add({ name: 'boat clipping (clip)', group: 'standing', quick: true, timeout: 40 * MIN, cmd: hooked('tests/ship/clip.mjs', '0,1,2,3,4,5', '--quick'),
  judge: (o) => { const r = generic(o, { need: [/no clashes/] }); const m = o.match(/(\d+) clashes/); r.key = m ? `${m[1]} clashes` : '0 clashes, tiers 0-5'; return r; } });
// Every boat through a tack and a gybe, both ways, sampled every 2.5 % (node only; about 16 minutes for the 16 boats on the shared
// machine, so full mode only: big-clip-node's standard full run stays without --fine, about 18 minutes on its own). Phase 13 4.1: tier 15
// is the fjord boat (shipyard.js tierOf('fjordboat'); about 20 s on its own, no clashes).
add({ name: 'boat clipping (turns, fine)', group: 'standing', quick: false, timeout: 40 * MIN, cmd: hooked('tests/ship/big-clip-node.mjs', '0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15', '--turns', '--fine'),
  judge: (o) => { const r = generic(o, { need: [/no clashes/] }); const m = o.match(/(\d+) clashes/); r.key = m ? `${m[1]} clashes` : '0 clashes, tiers 0-15'; return r; } });
// Standing rule: performance budget
function perf(label, extra, quick, title = null, need = [], timeout = 30 * MIN) {
  const file = join(ROOT, 'tests/perf/out', `${label}.json`);
  add({ name: title || `perf budget${extra.length ? ` (yard ${extra[0].replace(/\D/g, '')} full)` : ''}`, group: 'standing', quick, timeout,
    cmd: node('tests/perf/views.mjs', label, ...extra), before: () => rmSync(file, { force: true }), after: () => { /* read in judge */ },
    judge: (o) => {
      const r = generic(o, { need: [/no console errors/] });
      let rows = [];
      try { rows = JSON.parse(readFileSync(file, 'utf8')); } catch { r.problems.push('no JSON output from views.mjs'); }
      for (const v of rows) {
        const lim = { ...LIMITS, ...(v.budget || {}) };   // a region view carries its own (tighter) budget, written by views.mjs --regions
        if (v.tris > lim.tris) r.problems.push(`${v.name}: ${(v.tris / 1e6).toFixed(2)} M triangles (limit ${lim.tris / 1e6} M)`);
        if (v.calls > lim.calls) r.problems.push(`${v.name}: ${v.calls} draw calls (limit ${lim.calls})`);
      }
      for (const n of need) if (!rows.some((v) => v.name === n)) r.problems.push(`${n}: not measured`);   // a view this run must have (Phase 12 3.4: the coral views)
      if (rows.length) { const t = rows.reduce((a, v) => (v.tris > a.tris ? v : a)), c = Math.max(...rows.map((v) => v.calls));
        r.key = `${rows.length} views, max ${(t.tris / 1e6).toFixed(2)} M tris (${t.name}), max ${c} calls`; }
      rmSync(file, { force: true });   // the file is this runner's own output; keep tests/perf/out free of demo-check clutter
      return r;
    } });
}
perf('demo-check', [], true);
perf('demo-check-yard3full', ['--query=yard=3full'], false);
perf('demo-check-yard4full', ['--query=yard=4full'], false);
perf('demo-check-yard5full', ['--query=yard=5full'], false);
// Phase 11 4.3: open sea at noon and dusk, the proving ground's arrival, Tern Cay, Grey Skerry. Phase 12 3.4: the far coral chain's eight views
// (views.mjs --regions, within REGION_BUDGET.coral 1.2 M / 300 and the 1.7 M / 400 of every view), two more crossings of 119 km: 60 minutes.
const CORAL_VIEWS = ['coral-arrival-helm', 'brightwater-noon-walk', 'brightwater-dusk-walk', 'blue-edge-wall-dive', 'manta-rock-dive', 'gate-whaleshark-dive', 'village-boats-near-helm', 'outrigger-lagoon-helm'];
// Phase 13 4.1: the cold north's fifteen views (task 3.6, views.mjs --regions, within REGION_BUDGET.north 1.3 M / 320 and the 1.7 M / 400).
const NORTH_VIEWS = ['north-arrival-helm', 'kelp-sound-dive', 'fjord-walls-helm', 'ice-wall-helm', 'town-boats-near-helm', 'aurora-night-helm', 'snow-squall-helm',
  'ravenhithe-noon-walk', 'ravenhithe-dusk-walk', 'under-berg-dive', 'herring-humpbacks-helm', 'pack-lead-helm', 'voyage-landfall-helm', 'fjordboat-helm-full', 'voyage-signs-helm'];
perf('demo-check-regions', ['--regions'], false, 'perf budget (regions)', [...CORAL_VIEWS, ...NORTH_VIEWS], 60 * MIN);   // 28 views in 33 minutes (Phase 13 4.1)
add({ name: 'perf memory (five crossings)', group: 'standing', quick: false, timeout: 20 * MIN, cmd: hooked('tests/perf/region-memory.mjs'),   // about 8 minutes with the north
  judge: (o) => generic(o, { need: [/ALL PASS/], key: () => 'five round trips (the proving ground, the far coral chain and the cold north), counts return home' }) });
// Phase 12 4.1: the far coral chain. The voyage there (the rumour, the chart, the waypoint, a watch out over the ring; about 4 minutes, the
// default run without --full) and the region gate in the chain (nothing home-bound answers; about 80 s). Browser tests, full mode only.
add({ name: 'voyage to the far coral chain', group: 'standing', quick: false, timeout: 15 * MIN, cmd: hooked('tests/region/voyage-coral.mjs'),
  judge: (o) => generic(o, { need: [/ALL PASS/, /no console errors/], key: () => 'rumour, chart, waypoint and a watch out, no errors' }) });
add({ name: 'region gate in the far coral chain', group: 'standing', quick: false, timeout: 15 * MIN, cmd: hooked('tests/region/coral-gate.mjs'),
  judge: (o) => generic(o, { need: [/ALL PASS/], key: () => 'nothing home-bound answers in the chain' }) });
// Phase 13 4.1: the cold north. The voyage there and back (Tam's rumour on day 10, the World chart's waypoint on Ravenhithe, a watch out,
// landfall, the way home and landfall at home; about 4 minutes) and the region gate over every place in the north (about 2 minutes).
add({ name: 'voyage to the cold north and back', group: 'standing', quick: false, timeout: 20 * MIN, cmd: hooked('tests/region/voyage-north.mjs'),
  judge: (o) => generic(o, { need: [/ALL PASS/, /no console errors/], key: () => 'rumour, waypoint, a watch there and home again, no errors' }) });
add({ name: 'region gate in the cold north', group: 'standing', quick: false, timeout: 20 * MIN, cmd: hooked('tests/region/north-gate.mjs'),
  judge: (o) => generic(o, { need: [/ALL PASS/, /no console errors/], key: () => 'nothing home-bound or coral answers in the north' }) });
// Phase 14: the proof run. One save played through every system with the player's own keys and clicks, from a new game to the cold
// north and home again, with a friend joining at home (tests/p14/fullrun.mjs; docs/TESTING.md "The full run"). About 15 minutes.
add({ name: 'the full run (one save through every system)', group: 'standing', quick: false, timeout: 40 * MIN, cmd: hooked('tests/p14/fullrun.mjs'),
  judge: (o) => generic(o, { need: [/ALL PASS/], key: (x) => `${count(x, /^PASS /m)} checks over ${count(x, /^== \d+\. /m)} steps` }) });

// Standing rule: co-op
add({ name: 'co-op: host and guest', group: 'standing', quick: true, cmd: node('tests/water/coop-routed.mjs'),
  judge: (o) => generic(o, { need: [/no console errors/], key: (x) => { try { const j = JSON.parse(x.slice(x.indexOf('['), x.lastIndexOf(']') + 1)); return `${j.length} steps, no errors`; } catch { return 'no errors'; } } }) });
add({ name: 'co-op: shipyard boat', group: 'standing', quick: false, cmd: hooked('tests/yard/coop.mjs'),
  judge: (o) => generic(o, { need: [/no console errors/, /^PASS/m] }) });
add({ name: 'co-op: gear', group: 'standing', quick: true, cmd: hooked('tests/coop/gear.mjs'),
  judge: (o) => generic(o, { need: [/ALL PASS/] }) });

// Feature suites (all through the routing hook; a few do not need it but it does no harm)
const suite = (name, file, need, extra = {}) => add({ name, cmd: hooked(file, ...(extra.args || [])), timeout: extra.timeout, quick: !!extra.quick, env: extra.env,
  judge: (o) => generic(o, { need, key: extra.key }) });
suite('water horizon', 'tests/water/horizon.mjs', [/horizon: all scenes pass/, /no console errors/]);
suite('water seam', 'tests/water/seam.mjs', [/seam: all checks pass/, /no console errors/]);
suite('water seabed lines', 'tests/water/seabed-lines.mjs', [/ALL PASS/, /no console errors/]);
suite('water refraction', 'tests/water/refract.mjs', [/ALL PASS/, /no console errors/]);
// star tests: stars.mjs's header suggests TW_KEEP_PAGE=1, but starnav passes through the plain hook (index.html) so none is set
suite('stars', 'tests/stars/stars.mjs', [/ALL PASSED/]);
suite('star navigation', 'tests/stars/starnav.mjs', [/starnav: ALL PASSED/]);
suite('dive gun', 'tests/dive/gun.mjs', [/ALL PASS/]);
suite('dive spear (main)', 'tests/dive/spear-main.mjs', [/ALL PASS/, /^PASS no console errors|no console errors/]);   // prints ALL PASS but sets no exit code
suite('dive light', 'tests/dive/divelight.mjs', [/ALL PASS/]);
suite('anim bend', 'tests/anim/bend.mjs', [/ALL PASS/]);
suite('anim game', 'tests/anim/game.mjs', [/ALL PASS/]);
suite('shark rules', 'tests/shark/checks.mjs', [/all passed/, /no console errors/]);   // prints lower-case "all passed"
suite('HUD', 'tests/zone/hud.mjs', [/hud: ALL PASSED/], { quick: true });
suite('audio music', 'tests/audio/music.mjs', [/ALL PASS/], { timeout: 20 * MIN });   // numbers only, a person must still listen
suite('audio settings','tests/audio/settings.mjs', [/ALL PASS/]);
// Audio render keeps one OfflineAudioContext per module in memory, so it runs in parts (--part=a,b), each its own process.
for (const part of ['dive,sharks', 'encounters,landmarks,weather', 'island-life', 'fishing,spear,ship', 'master', 'sfx'])
  suite(`audio render [${part}]`, 'tests/audio/render.mjs', [/ALL PASS/], { args: [`--part=${part}`], timeout: 20 * MIN,
    key: (x) => `${count(x, /^(\w[\w-]*): .*\s-?\d+\.\d\s+-?\d+\.\d\s+\d+\s+\d+\s/)} cues, no clipping` });
// tests/yard/*.mjs: the ones with a verdict. Skipped on purpose (no verdict, they only write screenshots/JSON or diagnose a load
// failure): shots.mjs, shots5.mjs, loaderr.mjs, polars.mjs.
suite('yard fleet', 'tests/yard/fleet.mjs', [/^PASS/m]);
suite('cabins walk', 'tests/cabin/walk.mjs', [/all passed/, /no console errors/]);
suite('oars and sweeps clear (every boat)', 'tests/row/clear.mjs', [/all oars clear/, /no console errors/]);
add({ name: 'mangrove canals (every boat)', cmd: node('tests/row/canals-node.mjs', '0,1,2,3,4,5'), judge: (o) => generic(o, { need: [/all canal checks pass/] }) });
suite('yard holdwear', 'tests/yard/holdwear.mjs', [/^PASS/m]);
suite('yard func', 'tests/yard/func.mjs', [/^PASS/m, /console errors: 0/]);     // prints rows, never sets an exit code
suite('yard ui', 'tests/yard/ui.mjs', [/^PASS/m, /console errors: 0/]);
// Part tiers and customising (docs/BOATS.md 1d): node-only checks of the data and the builders, the game checks, and the panel on every boat.
add({ name: 'part tiers (node)', cmd: node('tests/yard/custom-node.mjs'), judge: (o) => generic(o, { need: [/ALL PASS/], key: (x) => `${count(x, /^ok /)} checks` }) });
add({ name: 'refit every part (node)', cmd: node('tests/ship/refit-node.mjs'), judge: (o) => generic(o, { need: [/every build ran/] }) });
suite('yard part tiers and looks', 'tests/yard/custom.mjs', [/ALL PASS/]);
suite('yard panel, every boat', 'tests/yard/panel-all.mjs', [/ALL PASS/], { args: ['--noshots'], timeout: 25 * MIN });
add({ name: 'yard smoke (every tier)', cmd: hooked('tests/yard/smoke.mjs'),
  judge: (o) => { const r = generic(o, { need: [/errors: 0/] });
    const rows = lines(o).filter((l) => l.startsWith('{')).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
    const tiers = rows.filter((x) => 'tier' in x);
    // every boat in the table, bare and with every upgrade (smoke.mjs reports the table's size first, so new boats need no edit here)
    const boats = rows.find((x) => 'boats' in x)?.boats, want = boats * 2;
    if (!(boats > 0)) r.problems.push('smoke.mjs did not report how many boats there are');
    else if (tiers.length !== want) r.problems.push(`${tiers.length} of ${want} tier runs reported`);
    for (const x of rows) if (x.err) r.problems.push(`tier ${x.tier}${x.full ? ' full' : ''}: ${x.err.split('\n')[0]}`);
    if (tiers.some((x) => !(x.kn > 0))) r.problems.push('a tier did not move under sail');
    r.key = `${tiers.length}/${want} tier runs${tiers.length ? `, max ${Math.max(...tiers.map((x) => x.near))} tris` : ''}`; return r; } });

// ---- running ---------------------------------------------------------------------------------------------------------
const selected = checks.filter((c) => (!QUICK || c.quick) && (!ONLY.length || ONLY.some((t) => c.name.includes(t))));
if (argv.includes('--list')) { for (const c of checks) console.log(`${c.quick ? 'quick' : 'full '}  ${c.group.padEnd(8)} ${c.name.padEnd(34)} ${c.cmd.join(' ')}`); process.exit(0); }
if (!selected.length) { console.log('No check matches.'); process.exit(2); }
mkdirSync(LOG_DIR, { recursive: true });

function run(c) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const child = spawn(c.cmd[0], c.cmd.slice(1), { cwd: ROOT, env: { ...process.env, ...(c.env || {}) }, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
    let out = '', timedOut = false;
    const take = (d) => { out += d; if (out.length > 8e6) out = out.slice(-4e6); };
    child.stdout.on('data', take); child.stderr.on('data', take);
    const timer = setTimeout(() => { timedOut = true; try { process.kill(-child.pid, 'SIGKILL'); } catch { /* gone */ } }, c.timeout);
    const done = (code, signal) => { clearTimeout(timer); try { process.kill(-child.pid, 'SIGKILL'); } catch { /* none left */ } resolve({ out, code, signal, timedOut, ms: Date.now() - t0 }); };
    child.on('error', (e) => { out += `spawn error: ${e.message}\n`; done(-1, null); });
    child.on('close', done);
  });
}
const fmtT = (ms) => { if (ms < 60000) return `${(ms / 1000).toFixed(1)}s`; const t = Math.round(ms / 1000); return `${Math.floor(t / 60)}m${String(t % 60).padStart(2, '0')}s`; };
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const T0 = Date.now(), results = [];
console.log(`demo-check${QUICK ? ' --quick' : ''}: ${selected.length} checks, one at a time. Full output in ${LOG_DIR}`);
for (const [i, c] of selected.entries()) {
  process.stdout.write(`[${i + 1}/${selected.length}] ${c.name} ... `);
  c.before?.();
  const r = await run(c);
  writeFileSync(join(LOG_DIR, `${String(i + 1).padStart(2, '0')}-${slug(c.name)}.log`), `$ ${c.cmd.join(' ')}\n(exit ${r.code}${r.signal ? ' signal ' + r.signal : ''}${r.timedOut ? ', TIMED OUT' : ''}, ${fmtT(r.ms)})\n\n${r.out}`);
  let j;
  try { j = c.judge(r.out); } catch (e) { j = { problems: [`judge crashed: ${e.message}`], key: '' }; }
  const problems = [...j.problems];
  if (r.timedOut) problems.unshift(`timed out after ${fmtT(c.timeout)}`);
  else if (r.code !== 0) problems.unshift(`exit code ${r.code}${r.signal ? ' (' + r.signal + ')' : ''}`);
  const ci = problems.findIndex((p) => p.startsWith('page crashed')); if (ci > 0) problems.unshift(...problems.splice(ci, 1));   // name the cause first
  const ok = problems.length === 0;
  results.push({ c, ok, problems, key: j.key, ms: r.ms, out: r.out });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${fmtT(r.ms)}`);
}

// ---- report ----------------------------------------------------------------------------------------------------------
const W = Math.max(...results.map((r) => r.c.name.length));
const K = Math.min(70, Math.max(10, ...results.map((r) => (r.ok ? r.key : r.problems[0]).length)));
const rule = `${'-'.repeat(W + 2)}+--------+${'-'.repeat(K + 2)}+--------`;
console.log(`\n${' check'.padEnd(W + 2)}| result | ${'key number'.padEnd(K)} | time`);
console.log(rule);
let lastGroup = '';
for (const r of results) {
  if (r.c.group !== lastGroup) { lastGroup = r.c.group; console.log(`${lastGroup === 'standing' ? 'STANDING RULES' : 'FEATURE SUITES'}`); }
  const k = (r.ok ? r.key : r.problems[0]) || '';
  console.log(` ${r.c.name.padEnd(W + 1)}| ${(r.ok ? 'PASS' : 'FAIL').padEnd(6)} | ${k.slice(0, 70).padEnd(K)} | ${fmtT(r.ms)}`);
}
console.log(rule);
const failed = results.filter((r) => !r.ok);
if (failed.length) {
  console.log('\nFAILURES');
  for (const r of failed) {
    console.log(`\n* ${r.c.name}   (${r.c.cmd.join(' ')})`);
    for (const p of r.problems) console.log(`    - ${p}`);
    const bad = lines(r.out).filter((l) => /^\s*FAIL\b|^(CONSOLE ERRORS|ERRORS)|pageerror|^\s*error: |clash|float|hides|PROBLEMS/.test(l)).slice(0, 8);
    const show = bad.length ? bad : lines(r.out).filter(Boolean).slice(-6);
    for (const l of show) console.log(`      | ${l.slice(0, 240)}`);
  }
}
console.log(`\n${results.length - failed.length}/${results.length} checks passed in ${fmtT(Date.now() - T0)}.${failed.length ? ` ${failed.length} FAILED.` : ' All standing rules hold.'}`);
process.exit(failed.length ? 1 : 0);
