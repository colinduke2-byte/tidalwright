// Sailing-feel A/B: runs a fixed input script through createBoat (headless, in node) and prints or compares traces.
//   node tests/ship/trace.mjs old   -> writes tests/ship/trace-old.json from the ocean.js of git HEAD (Phase 2 boat)
//   node tests/ship/trace.mjs new   -> runs the working-tree ocean.js, compares with trace-old.json, prints the differences
//   node tests/ship/trace.mjs new --no-gust   -> the same with the cat's-paws of gusts.js switched off: must be IDENTICAL
//   (with them on, the fair breeze's paws move the trace on purpose: tests/ship/seaway-check.mjs calm prints by how much)
import { register } from 'node:module';
import fs from 'node:fs';
import { execSync } from 'node:child_process';
register('./hooks.mjs', import.meta.url);
const which = process.argv[2] || 'new', here = new URL('.', import.meta.url);
let modUrl = new URL('../../ocean.js', here).href;
if (which === 'old') {
  const src = execSync(`git show ${process.argv[3] || 'HEAD'}:ocean.js`, { cwd: new URL('../..', here).pathname, maxBuffer: 1 << 26 }).toString()
    .replaceAll("from './", "from '../../");
  fs.writeFileSync(new URL('.old-ocean.mjs', here), src);
  modUrl = new URL('.old-ocean.mjs', here).href;
}
const THREE = await import('three');
const { SHARED } = await import('../../shared.js');
const { createOcean, createBoat } = await import(modUrl);

// The input script: seconds -> { rudder, trim, crewed }. Covers reaching, hauling in, tacking, bearing away, running,
// a gybe, leaving the helm and coming back.
function script(t) {
  const i = { rudder: 0, trim: 0, crewed: true };
  if (t >= 12 && t < 16) i.rudder = 1;
  if (t >= 22 && t < 25) i.trim = 1;
  if (t >= 30 && t < 39) i.rudder = -1;
  if (t >= 39 && t < 43) i.trim = -1;
  if (t >= 50 && t < 62) i.rudder = 1;        // through the wind
  if (t >= 62 && t < 64) i.trim = 1;
  if (t >= 75 && t < 81) i.rudder = -0.5;
  if (t >= 81 && t < 86) i.trim = -1;
  if (t >= 95 && t < 104) i.rudder = -1;      // bear away to a run, gybe
  if (t >= 112 && t < 118) i.crewed = false;  // nobody at the helm
  if (t >= 125 && t < 131) i.rudder = 1;
  if (t >= 131 && t < 134) i.trim = 1;
  return i;
}
function run(autoTrim, driveMult) {
  const scene = new THREE.Scene();
  const ocean = createOcean(scene);
  if (process.argv.includes('--no-gust')) ocean.setWeather({ gust: 0 });   // seaway: no cat's-paws (the old code has none)
  const world = { groundAt: () => -30, spawn: { x: 0, z: 0, heading: 2.2 } };
  const boat = createBoat(scene, ocean, world);
  boat.autoTrim = autoTrim; boat.driveMult = driveMult;
  const rows = [], h = 1 / 30;
  let t = 0;
  for (let n = 0; n < 150 * 30; n++) {
    t += h; SHARED.time.value = t;
    const inp = script(t);
    boat.crewed = inp.crewed;
    ocean.update(t, boat.position);
    boat.update(h, t, inp.crewed ? inp : null);
    if (n % 15 === 14) rows.push([+t.toFixed(3), boat.position.x, boat.position.z, boat.heading, boat.speed, boat.heel,
      boat.group.rotation.x, boat.group.rotation.z, boat.position.y, boat.sheet, boat.boomAngle, boat.hoist, boat.luffing, boat.trimQuality]);
  }
  return rows;
}
const NAMES = ['t', 'x (m)', 'z (m)', 'heading (rad)', 'speed (m/s)', 'heel (rad)', 'pitch (rad)', 'roll (rad)', 'heave (m)', 'sheet (rad)', 'boom (rad)', 'hoist', 'luff', 'trim quality'];
const out = { manual: run(false, 1), autoTrim: run(true, 1), upgraded: run(true, 1.3) };
if (which === 'old') {
  fs.writeFileSync(new URL('trace-old.json', here), JSON.stringify(out));
  fs.unlinkSync(new URL('.old-ocean.mjs', here));
  const r = out.manual;
  console.log('baseline written:', Object.keys(out).map((k) => `${k} ${out[k].length} rows`).join(', '));
  console.log('manual run: max speed', Math.max(...r.map((x) => x[4])).toFixed(3), 'max |heel|', Math.max(...r.map((x) => Math.abs(x[5]))).toFixed(3),
    'end', r.at(-1).slice(1, 5).map((v) => v.toFixed(3)).join(' '));
} else {
  const old = JSON.parse(fs.readFileSync(new URL('trace-old.json', here)));
  let worst = 0;
  for (const k of Object.keys(old)) {
    const a = old[k], b = out[k], mx = NAMES.map(() => 0);
    for (let i = 0; i < a.length; i++) for (let c = 1; c < NAMES.length; c++) mx[c] = Math.max(mx[c], Math.abs(a[i][c] - b[i][c]));
    console.log(`${k}: ${a.length} samples over 150 s. max |new - old|: ` + NAMES.slice(1).map((n, c) => `${n} ${mx[c + 1].toExponential(2)}`).join(', '));
    const r = b; console.log(`   new run: max speed ${Math.max(...r.map((x) => x[4])).toFixed(3)} m/s, max |heel| ${Math.max(...r.map((x) => Math.abs(x[5]))).toFixed(3)} rad, end x z heading speed ${r.at(-1).slice(1, 5).map((v) => v.toFixed(3)).join(' ')}`);
    worst = Math.max(worst, ...mx.slice(1));
  }
  console.log(worst === 0 ? 'IDENTICAL: every sample matches the old code bit for bit.' : `worst difference ${worst.toExponential(3)}`);
  process.exitCode = worst < 1e-9 ? 0 : 1;
}
