// Before / after table from two measure.mjs result files: node tests/avoid/compare.mjs <off-label> <on-label> [category-regex]
// (p4shots/avoid/<label>.json). Shows, per scene and category, the worst overlap in metres and the frames with more than 2 cm of overlap.
import { readFileSync } from 'fs';
import { join } from 'path';
const dir = new URL('../../p4shots/avoid/', import.meta.url).pathname;
const [a, b, re] = [process.argv[2], process.argv[3], new RegExp(process.argv[4] || '.')];
// A tool, not a pass or fail test: with nothing to do (as when a sweep runs every file) it says how to run it; a wrong call still fails.
if (!a || !b) { console.log('usage: node tests/avoid/compare.mjs <off-label> <on-label> [category-regex]   (the labels are result files of tests/avoid/measure.mjs)'); process.exit(a ? 1 : 0); }
const A = JSON.parse(readFileSync(join(dir, a + '.json'), 'utf8')), B = JSON.parse(readFileSync(join(dir, b + '.json'), 'utf8'));
const TOL = +(process.env.TOL || 0.05);   // m: a category is "worse with avoid on" when its worst overlap grows by more than this
const worse = [];
for (const scene of Object.keys(A)) {
  const x = A[scene].cat, y = B[scene]?.cat || {};
  console.log(`\n${scene}   (off: ${A[scene].frames} frames, on: ${B[scene]?.frames ?? 0})`);
  console.log('  category         before worst  frames>2cm   after worst  frames>2cm');
  const keys = [...new Set([...Object.keys(x), ...Object.keys(y)])].filter((k) => re.test(k)).sort();
  for (const k of keys) {
    const p = x[k] || { pen: 0, frames: 0 }, q = y[k] || { pen: 0, frames: 0 };
    if (p.pen < 0.02 && q.pen < 0.02) continue;
    const bad = q.pen > p.pen + TOL; if (bad) worse.push(`${scene} ${k} ${p.pen.toFixed(2)} -> ${q.pen.toFixed(2)} m (${q.info || ''})`);
    console.log(`  ${k.padEnd(16)} ${p.pen.toFixed(2).padStart(8)} m ${String(p.frames).padStart(10)}   ${q.pen.toFixed(2).padStart(8)} m ${String(q.frames).padStart(10)}${bad ? '   WORSE ON' : ''}`);
  }
}
console.log(`\nworse with avoid on than off by more than ${TOL} m in any category: ${worse.length ? 'YES, ' + worse.length : 'no'}`);
for (const w of worse) console.log('  ' + w);
process.exitCode = worse.length ? 1 : 0;
