// What the game costs to draw, view by view, compared with a saved run. Counts only, never a frame rate.
//   TW_LANE=<blane.sh> node tests/perf/cost.mjs --ref=<cost-v67.json>            measure everything and compare (exit 1 on a change)
//   TW_LANE=<blane.sh> node tests/perf/cost.mjs --save=<file.json>              measure everything and save
//     --sets=home,special,boats,regions   which view sets (default all four)
//     --only=text[,text]                  only views whose name contains one of these (compares just those)
//     --resume                            with --save: keep the views already in that file, measure the rest
// Every page runs with the Ultra setting saved (tests/perf/cost-init.mjs), 1280x720, software GL. Per view: draw calls and
// triangles of the scene pass plus shadow, mirror and far shadow passes (tests/perf/views.mjs; the post-processing passes are
// not counted), geometries and textures on the graphics side, shader programs linked, JS heap after a garbage collection.
// Geometries, textures, programs and heap accumulate along the views that share a page, so views are always run in the same
// groups. TW_LANE, if set, is a lane script each browser group is run through.
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs';
const ROOT = new URL('../../', import.meta.url).pathname;
const args = process.argv.slice(2), arg = (k) => (args.find((a) => a.startsWith(`--${k}=`)) || '').slice(k.length + 3);
const REF = arg('ref'), SAVE = arg('save'), ONLY = arg('only').split(',').filter(Boolean), SETS = (arg('sets') || 'home,special,boats,regions').split(',');
if (!REF && !SAVE) { console.log('Give --ref=<file.json> to compare with, or --save=<file.json>.'); process.exit(2); }
const KEYS = ['calls', 'tris', 'geometries', 'textures', 'programs', 'heapMB'];
// How far a number may move between two runs of the same source before it is called a change: [absolute, share of the old value].
const NOISE = { calls: [4, 0.02], tris: [3000, 0.015], geometries: [8, 0.02], textures: [4, 0.02], programs: [3, 0.02], heapMB: [25, 0.12] };

const list = (regions) => {
  const r = spawnSync('node', ['tests/perf/views.mjs', '--list', '--cost', ...(regions ? ['--regions'] : [])], { cwd: ROOT, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`views.mjs --list failed: ${r.stderr}`);
  return JSON.parse(r.stdout.trim().split('\n').pop()).map(([name, q]) => ({ name, q, regions }));
};
const SPECIAL = /^(palmring-|storm-|home-helm-night|gullhaven-.*-night)/;
const home = list(false), setOf = (v) => (v.regions ? 'regions' : /^boat-/.test(v.name) ? 'boats' : SPECIAL.test(v.name) ? 'special' : 'home');
const all = [...home, ...(SETS.includes('regions') ? list(true) : [])];
// fixed groups, each one browser run: six views (three boats), the coral chain together, the north in two halves
const groups = [];
for (const set of ['home', 'special', 'boats']) {
  const v = all.filter((x) => setOf(x) === set);
  for (let i = 0; i < v.length; i += 6) groups.push(v.slice(i, i + 6));
}
const reg = all.filter((v) => v.regions), coral = reg.slice(reg.findIndex((v) => v.name === 'coral-arrival-helm'), reg.findIndex((v) => v.name === 'north-arrival-helm'));
const north = reg.slice(reg.findIndex((v) => v.name === 'north-arrival-helm'));
for (const g of [reg.filter((v) => !coral.includes(v) && !north.includes(v)), coral, north.slice(0, 7), north.slice(7)]) if (g.length) groups.push(g);

const out = SAVE && args.includes('--resume') && existsSync(SAVE) ? JSON.parse(readFileSync(SAVE, 'utf8')) : { keys: KEYS, views: {} };
const stepMs = {}, problems = [];
const want = (v) => SETS.includes(setOf(v)) && (!ONLY.length || ONLY.some((t) => v.name.includes(t)));
let n = 0;
for (const g0 of groups) {
  n++;
  // a whole group runs even when --only asks for one of its views: the accumulated counts depend on the views before it
  if (!g0.some(want) || g0.every((v) => !want(v) || out.views[v.name])) continue;
  const label = `cost-${process.pid}-${n}`, file = `${ROOT}tests/perf/out/${label}.json`;
  const cmd = ['timeout', '1500', 'node', '--import', './tests/perf/cost-init.mjs', 'tests/perf/views.mjs', label, '--cost', `--only=${g0.map((v) => v.name).join(',')}`, ...(g0[0].regions ? ['--regions'] : [])];
  if (process.env.TW_LANE) cmd.unshift('bash', process.env.TW_LANE);
  let rows = null, log = '';
  for (let t = 0; t < 2 && !rows; t++) {
    const t0 = Date.now(), r = spawnSync(cmd[0], cmd.slice(1), { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 });
    log = (r.stdout || '') + (r.stderr || '');
    try { rows = JSON.parse(readFileSync(file, 'utf8')); } catch { /* crashed or timed out */ }
    console.log(`group ${n}/${groups.length} (${g0[0].name} ...): ${rows ? rows.length + ' views' : 'FAILED, exit ' + r.status} in ${Math.round((Date.now() - t0) / 1000)} s`);
  }
  rmSync(file, { force: true });
  if (!rows) { problems.push(`group ${g0.map((v) => v.name).join(', ')} did not finish: ${log.trim().split('\n').slice(-4).join(' | ').slice(0, 500)}`); continue; }
  const errs = log.split('\n').filter((l) => /^(error|pageerror):/.test(l));
  if (errs.length) problems.push(`console errors in the group starting ${g0[0].name}: ${errs[0].slice(0, 200)}`);
  for (const row of rows) { out.views[row.name] = KEYS.map((k) => row[k]); stepMs[row.name] = row.stepMs; }
  if (SAVE) writeFileSync(SAVE, JSON.stringify(out).replace(/\],"/g, '],\n"') + '\n');
}
let changed = 0;
if (REF) {
  const ref = JSON.parse(readFileSync(REF, 'utf8'));
  for (const v of all.filter(want)) {
    const a = ref.views[v.name], b = out.views[v.name];
    if (!b) continue;
    if (!a) { console.log(`new view (not in the reference): ${v.name}`); continue; }
    const d = KEYS.map((k, i) => { const x = a[ref.keys.indexOf(k)], y = b[i], lim = Math.max(NOISE[k][0], NOISE[k][1] * x); return Math.abs(y - x) > lim ? `${k} ${x} -> ${y} (${y > x ? '+' : ''}${+(y - x).toFixed(1)})` : null; }).filter(Boolean);
    if (d.length) { changed++; console.log(`${v.name}: ${d.join(', ')}`); }
  }
  for (const name of Object.keys(ref.views)) if (all.some((v) => v.name === name && want(v)) && !out.views[name]) problems.push(`${name}: in the reference, not measured`);
  console.log(changed ? `${changed} view(s) changed beyond noise` : 'no difference beyond noise');
}
for (const p of problems) console.log('PROBLEM ' + p);
console.log(`${Object.keys(out.views).length} views measured`);
process.exitCode = changed || problems.length ? 1 : 0;
