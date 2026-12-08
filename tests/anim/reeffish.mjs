// Small reef fish (reef-life.js clownfish in their anemones, cleaner wrasse at the manta station, parrotfish grazing the
// coral heads) swim like fish: no snap round, no jump to full speed at a new target, no sliding sideways or backwards.
//   node --import ./tests/zone/on-index.mjs tests/anim/reeffish.mjs [--secs=12]
// On foot by the Palm Ring lagoon (the atoll scene of tests/anim/survey.mjs, which this reuses). Per mesh, from the drawn
// matrices: the worst change of turn rate in one 1/30 s step (rad/s^2), the worst change of velocity (m/s^2), and the share
// of moving samples (over 0.25 m/s) that move more than 60 degrees off the way the fish faces. The old code: clownfish
// 1921 rad/s^2 and 19.5% sideways, cleaners 2581 rad/s^2, 269 m/s^2 and 8.9% sideways, parrotfish 89 rad/s^2, 35 m/s^2 and
// 31% sideways (the bite jerk shoved it backwards a fixed step each frame, and it climbed nose down).
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const args = process.argv.slice(2), SECS = +((args.find((a) => a.startsWith('--secs=')) || '').slice(7)) || 12;
const out = join(tmpdir(), `reeffish-${process.pid}.json`);
const r = spawnSync(process.execPath, ['--import', './tests/zone/on-index.mjs', 'tests/anim/survey.mjs', 'atoll', `--secs=${SECS}`, `--json=${out}`], { encoding: 'utf8' });
if (r.status !== 0) { console.log(r.stdout, r.stderr); console.log('FAIL the survey did not run'); process.exit(1); }
const rows = JSON.parse(readFileSync(out, 'utf8')).atoll.rows;
let fails = 0;
const ok = (name, cond, info) => { console.log((cond ? 'PASS ' : 'FAIL ') + name + '  ' + info); if (!cond) fails++; };
for (const [name, snapMax, popMax, nMin] of [['reeflife-clownfish', 300, 120, 500], ['reeflife-cleaner', 300, 120, 500], ['reeflife-parrotfish', 60, 30, 200]]) {
  const x = rows.find((q) => q.name === name);
  if (!x) { ok(`${name}: seen`, false, 'not drawn in the scene'); continue; }
  const info = `${x.n} samples: turn ${x.p99.toFixed(2)}/${x.max.toFixed(2)} rad/s, snap ${x.snap.toFixed(0)} rad/s^2, pop ${x.pop.toFixed(0)} m/s^2, sideways ${x.crab == null ? '-' : (x.crab * 100).toFixed(1) + '%'}`;
  ok(`${name}: tracked`, x.n > nMin, info);
  ok(`${name}: no snap round (under ${snapMax} rad/s^2)`, x.snap < snapMax, info);
  ok(`${name}: no jump to full speed (under ${popMax} m/s^2)`, x.pop < popMax, info);
  ok(`${name}: swims where it faces (under 8% sideways)`, x.crab == null || x.crab < 0.08, info);
}
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
