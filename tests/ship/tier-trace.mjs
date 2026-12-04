// Sailing-feel A/B for every boat tier: the trace.mjs input script (reach, haul in, tack, bear away, run, gybe, leave the
// helm) run through createBoat with each tier's tune and sail plan, in the working tree and in a git revision.
//   node tests/ship/tier-trace.mjs [rev=HEAD] [--tiers=0,1,2,3]
// Prints per tier the largest difference of every traced value and whether the tier is bit-identical, and a summary of
// each run (top speed, heel, where she ends up). Headless, no browser.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execSync, execFileSync } from 'node:child_process';
const here = new URL('.', import.meta.url), ROOT = new URL('../..', here).pathname;
const arg = (k) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || '').slice(k.length + 3);
const TIERS = (arg('tiers') || '0,1,2,3').split(',').map(Number);

if (arg('root')) {   // child: run every tier against the modules under --root, print JSON
  const { register } = await import('node:module');
  register(new URL('tests/ship/hooks.mjs', 'file://' + arg('root') + '/').href, import.meta.url);
  const R = (f) => 'file://' + path.join(arg('root'), f);
  const THREE = await import('three');
  const { SHARED } = await import(R('shared.js'));
  const { createOcean, createBoat } = await import(R('ocean.js'));
  const Y = await import(R('shipyard.js'));
  const script = (t) => {
    const i = { rudder: 0, trim: 0, crewed: true };
    if (t >= 12 && t < 16) i.rudder = 1; if (t >= 22 && t < 25) i.trim = 1; if (t >= 30 && t < 39) i.rudder = -1; if (t >= 39 && t < 43) i.trim = -1;
    if (t >= 50 && t < 62) i.rudder = 1; if (t >= 62 && t < 64) i.trim = 1; if (t >= 75 && t < 81) i.rudder = -0.5; if (t >= 81 && t < 86) i.trim = -1;
    if (t >= 95 && t < 104) i.rudder = -1; if (t >= 112 && t < 118) i.crewed = false; if (t >= 125 && t < 131) i.rudder = 1; if (t >= 131 && t < 134) i.trim = 1;
    return i;
  };
  const out = {};
  for (const tier of TIERS) for (const autoTrim of [false, true]) {
    const scene = new THREE.Scene(), ocean = createOcean(scene);
    const boat = createBoat(scene, ocean, { groundAt: () => -30, spawn: { x: 0, z: 0, heading: 2.2 } });
    if (tier) Y.applyTune(boat, tier, {});
    const plan = tier ? Y.createSailPlan(boat, tier) : null;
    boat.autoTrim = autoTrim;
    const rows = [], h = 1 / 30; let t = 0;
    for (let n = 0; n < 150 * 30; n++) {
      t += h; SHARED.time.value = t; const inp = script(t); boat.crewed = inp.crewed;
      ocean.update(t, boat.position); if (plan) plan.dt = h; boat.update(h, t, inp.crewed ? inp : null);
      if (n % 15 === 14) rows.push([t, boat.position.x, boat.position.z, boat.heading, boat.speed, boat.heel, boat.group.rotation.x, boat.group.rotation.z,
        boat.position.y, boat.sheet, boat.boomAngle, boat.hoist, boat.luffing, boat.trimQuality]);
    }
    out[`${tier}${autoTrim ? 'a' : 'm'}`] = rows;
  }
  process.stdout.write(JSON.stringify(out));
} else {
  const rev = process.argv.slice(2).find((a) => !a.startsWith('--')) || 'HEAD';
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tw-trace-'));
  execSync(`git archive ${rev} | tar -x -C ${dir}`, { cwd: ROOT, shell: '/bin/bash' });
  const run = (root) => JSON.parse(execFileSync(process.execPath, [new URL(import.meta.url).pathname, `--root=${root}`, `--tiers=${TIERS.join(',')}`], { maxBuffer: 1 << 28 }).toString());
  const A = run(dir), B = run(ROOT.replace(/\/$/, ''));
  fs.rmSync(dir, { recursive: true, force: true });
  const NAMES = ['x', 'z', 'heading', 'speed', 'heel', 'pitch', 'roll', 'heave', 'sheet', 'boom', 'hoist', 'luff', 'quality'];
  const sum = (r) => `top speed ${(Math.max(...r.map((x) => x[4])) * 1.943844).toFixed(2)} kn, max heel ${(Math.max(...r.map((x) => Math.abs(x[5]))) * 57.296).toFixed(1)} deg, ends at x ${r.at(-1)[1].toFixed(1)} z ${r.at(-1)[2].toFixed(1)} doing ${(r.at(-1)[4] * 1.943844).toFixed(2)} kn`;
  let bad = 0;
  for (const k of Object.keys(B)) {
    const a = A[k], b = B[k], mx = NAMES.map((_, c) => Math.max(...a.map((row, i) => Math.abs(row[c + 1] - b[i][c + 1]))));
    const same = Math.max(...mx) === 0;
    console.log(`tier ${k[0]} ${k[1] === 'a' ? 'autoTrim' : 'manual  '}: ${same ? 'IDENTICAL' : 'differs  '}  ` + (same ? '' : NAMES.map((n, c) => `${n} ${mx[c].toExponential(1)}`).join(' ')));
    if (!same) { console.log(`    ${rev}: ${sum(a)}`); console.log(`    now: ${sum(b)}`); bad++; }
  }
  console.log(bad ? `${bad} run(s) differ from ${rev}` : `every tier is bit-identical to ${rev}`);
}
