// Regatta ratings source (agent regatta): boat speed by true wind angle for every shipyard tier, bare and with the speed parts
// (keel 2, rudder 2, copper 1, winches 2), measured with the real boat (ocean.js, shipyard.js) the way tests/yard/polars.mjs does.
//   node --import ./tests/zone/on-index.mjs tests/regatta/polars-all.mjs [--write]
// --write puts the numbers into the generated block of regatta.js (POLARS), from which regatta.js derives every rating.
import { readFileSync, writeFileSync } from 'node:fs';
const THREE = await import('three');
const { SHARED } = await import('../../shared.js');
const { createOcean, createBoat } = await import('../../ocean.js');
const { TIERS, applyTune, createSailPlan } = await import('../../shipyard.js');
const { POLAR_ANGLES, POLAR_WINDS, SPEED_UP } = await import('../../regatta.js');
const wrapPi = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
const h = 1 / 30;
function speedAt(tier, wind, twaDeg, up) {
  const scene = new THREE.Scene(), ocean = createOcean(scene);
  ocean.setWeather({ windSpeed: wind, wave: 0.3 });
  const boat = createBoat(scene, ocean, { groundAt: () => -60, spawn: { x: 0, z: 0, heading: 0 } });
  applyTune(boat, tier, up);
  const plan = createSailPlan(boat, tier); if (plan) plan.auto = true;
  boat.autoTrim = true;
  let t = 0; const a = twaDeg * Math.PI / 180;
  boat.heading = ocean.windAt(0).dir + Math.PI - a;
  const step = () => { const e = wrapPi(boat.twa - a); t += h; SHARED.time.value = t; ocean.update(t, boat.position); if (plan) plan.dt = h; boat.update(h, t, { rudder: Math.max(-1, Math.min(1, 3 * e - 1.5 * boat.yawRate)), trim: 0, crewed: true }); };
  for (let n = 0; n < 80 / h; n++) step();
  let sum = 0, k = 0; for (let n = 0; n < 40 / h; n++) { step(); sum += boat.speed; k++; }
  return Math.round(sum / k * 1000) / 1000;   // m/s
}
const out = {};
for (let tier = 0; tier < TIERS.length; tier++) {
  const id = TIERS[tier].id; out[id] = { bare: [], up: [] };
  for (const [key, up] of [['bare', {}], ['up', SPEED_UP]]) for (const w of POLAR_WINDS) out[id][key].push(POLAR_ANGLES.map((a) => speedAt(tier, w, a, up)));
  console.log(id.padEnd(10), 'bare', out[id].bare.map((r) => r.map((v) => v.toFixed(2)).join(' ')).join(' | '));
  console.log(''.padEnd(10), 'up  ', out[id].up.map((r) => r.map((v) => v.toFixed(2)).join(' ')).join(' | '));
}
if (process.argv.includes('--write')) {
  const f = new URL('../../regatta.js', import.meta.url), src = readFileSync(f, 'utf8');
  const body = Object.entries(out).map(([id, v]) => `  ${id}: { bare: ${JSON.stringify(v.bare)}, up: ${JSON.stringify(v.up)} },`).join('\n');
  const next = src.replace(/(\/\/ BEGIN POLARS[^\n]*\n)[\s\S]*?(\n\/\/ END POLARS)/, `$1export const POLARS = {\n${body}\n};$2`);
  if (next === src) throw new Error('POLARS block not found in regatta.js');
  writeFileSync(f, next); console.log('wrote POLARS into regatta.js');
}
