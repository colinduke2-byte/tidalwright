// A fish resting on the floor (sealife.js garibaldi guarding its rock in the kelp, as avoid.js draws it) stays at rest: the
// drawn fish does not shiver sideways. avoid.js used to switch between pushing a fish off the floor and pulling it back onto
// its script, so a fish held at the edge of the push flickered between the two (0.3-0.9 m/s sideways while its script hovered).
//   node --import ./tests/zone/on-index.mjs tests/anim/fishrest.mjs [--secs=12]
// Diving the kelp forest (the kelp scene of tests/anim/survey.mjs, which this reuses): the share of moving samples (over
// 0.25 m/s) that move more than 60 degrees off the way the fish faces. The old code: garibaldi 40-46%.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const args = process.argv.slice(2), SECS = +((args.find((a) => a.startsWith('--secs=')) || '').slice(7)) || 12;
const out = join(tmpdir(), `fishrest-${process.pid}.json`);
const r = spawnSync(process.execPath, ['--import', './tests/zone/on-index.mjs', 'tests/anim/survey.mjs', 'kelp', `--secs=${SECS}`, `--json=${out}`], { encoding: 'utf8' });
if (r.status !== 0) { console.log(r.stdout, r.stderr); console.log('FAIL the survey did not run'); process.exit(1); }
const rows = JSON.parse(readFileSync(out, 'utf8')).kelp.rows;
let fails = 0;
const ok = (name, cond, info) => { console.log((cond ? 'PASS ' : 'FAIL ') + name + '  ' + info); if (!cond) fails++; };
const x = rows.find((q) => q.name === 'sealife-garibaldi');
if (!x) ok('garibaldi: seen', false, 'not drawn in the scene');
else {
  const info = `${x.n} samples: snap ${x.snap.toFixed(0)} rad/s^2, pop ${x.pop.toFixed(0)} m/s^2, sideways ${x.crab == null ? '-' : (x.crab * 100).toFixed(1) + '%'}`;
  ok('garibaldi: tracked', x.n > 1000, info);
  ok('garibaldi: no sideways shiver at rest (under 12% of moving samples)', x.crab == null || x.crab < 0.12, info);
}
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
