// Furled-sail roll bundles skip their rebuild and upload when nothing changed (ship.js makeBundles), headless in node:
//   node --import ./tests/zone/on-index.mjs tests/ship/bundles-node.mjs
// A long run of random steps (rolls repeated, one number changed, rolls added or dropped, ties on and off) goes through one
// long-lived bundle set; after every step its drawn bytes (position, normal, colour, tie matrices, counts) must equal those of a
// bundle set that is brand new, and an unchanged step must leave every upload flag off. Exit code 1 on any failure.
import { register } from 'node:module';
register('./hooks.mjs', import.meta.url);
const THREE = await import('three');
const { makeBundles } = await import('../../ship.js');
let bad = 0; const fail = (m) => { bad++; console.log('FAIL', m); };
let s = 12345; const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
const LOOK = { sailGlow: { value: 0.3 } };
const mk = () => makeBundles(8, 48, LOOK, new THREE.MeshBasicMaterial());
const col = () => new THREE.Color(rnd(), rnd(), rnd());
const newRoll = () => ({ A: new THREE.Vector3(rnd() * 3, rnd() * 3, rnd()), B: new THREE.Vector3(3 + rnd() * 3, rnd() * 3, rnd()), up: new THREE.Vector3(0, 1, 0),
  rA: 0.1 + rnd() * 0.1, rB: 0.1 + rnd() * 0.1, nTie: Math.floor(rnd() * 12), flat: rnd() < 0.5 ? 1 : 0, cloth: col(), band: col(), stripe: rnd() < 0.3 ? 4 : 0, seed: Math.floor(rnd() * 99) });
const run = (B, rolls, ties) => { B.begin(ties); for (const r of rolls) B.roll(r.A, r.B, r.up, r.rA, r.rB, r.nTie, r.flat, r.cloth, r.band, r.stripe, r.seed); };
const snap = (B) => { const g = B.mesh.geometry, a = g.attributes, dr = g.drawRange.count, nf = dr / (33 * 8 * 6) * 34 * 8 * 3;
  return { v: B.mesh.visible, dr, tv: B.ties.visible, tc: B.ties.count,
    p: Array.from(a.position.array.subarray(0, nf)), n: Array.from(a.normal.array.subarray(0, nf)), c: Array.from(a.color.array.subarray(0, nf)),
    m: Array.from(B.ties.instanceMatrix.array.subarray(0, B.ties.count * 16)) }; };
const flags = (B) => [B.mesh.geometry.attributes.position, B.mesh.geometry.attributes.normal, B.mesh.geometry.attributes.color, B.ties.instanceMatrix].map((x) => x.version);
const long = mk(); let rolls = [], ties = true, skipped = 0, steps = 0;
for (let step = 0; step < 400; step++) {
  const t = rnd();
  if (t < 0.5 && step) { /* nothing changes */ }
  else if (t < 0.65 && rolls.length < 8) rolls.push(newRoll());
  else if (t < 0.75 && rolls.length) rolls.pop();
  else if (t < 0.85 && rolls.length) { const r = rolls[Math.floor(rnd() * rolls.length)]; const f = ['rA', 'rB', 'nTie', 'seed', 'stripe'][Math.floor(rnd() * 5)]; r[f] += f === 'nTie' ? 1 : 0.01; }
  else if (t < 0.92 && rolls.length) rolls[Math.floor(rnd() * rolls.length)].A.x += 1e-9;
  else if (t < 0.96 && rolls.length) { rolls[Math.floor(rnd() * rolls.length)].cloth.g += 0.001; }
  else ties = !ties;
  const before = flags(long), same = t < 0.5 && step;
  run(long, rolls, ties); steps++;
  const fresh = mk(); run(fresh, rolls, ties);
  if (JSON.stringify(snap(long)) !== JSON.stringify(snap(fresh))) fail('step ' + step + ' differs from a fresh build');
  if (same) { skipped++; if (flags(long).some((v, i) => v !== before[i])) fail('step ' + step + ' unchanged but uploads were flagged'); }
}
console.log(`${steps} steps, ${skipped} unchanged steps with no upload flagged`);
if (!skipped) fail('no unchanged step ran');
console.log(bad ? `${bad} FAILED` : 'ALL OK'); process.exit(bad ? 1 : 0);
