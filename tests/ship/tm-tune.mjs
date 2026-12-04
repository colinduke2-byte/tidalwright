// Quick polar of one tier with trial numbers: node tests/ship/tm-tune.mjs '{"tune":{"hull":1.5},"polar":{"close":0.9}}' [winds]
import { register } from 'node:module';
register('./hooks.mjs', import.meta.url);
const THREE = await import('three');
const { SHARED } = await import('../../shared.js');
const { createOcean, createBoat } = await import('../../ocean.js');
const { TIERS, applyTune, createSailPlan } = await import('../../shipyard.js');
const tier = +(process.env.TIER ?? 3), ov = JSON.parse(process.argv[2] || '{}'), winds = (process.argv[3] || '7').split(',').map(Number);
Object.assign(TIERS[tier].tune, ov.tune || {}); if (ov.polar) TIERS[tier].polar = { ...TIERS[tier].polar, ...ov.polar };
const wrapPi = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI)), h = 1 / 30;
function make(wind) {
  const scene = new THREE.Scene(), ocean = createOcean(scene); ocean.setWeather({ windSpeed: wind, wave: 0.3 });
  const boat = createBoat(scene, ocean, { groundAt: () => -60, spawn: { x: 0, z: 0, heading: 0 } });
  applyTune(boat, tier, {}); const plan = createSailPlan(boat, tier); boat.autoTrim = true;
  let t = 0;
  const step = (rudder) => { t += h; SHARED.time.value = t; ocean.update(t, boat.position); if (plan) plan.dt = h; boat.update(h, t, { rudder, trim: 0, crewed: true }); };
  const hold = (twa, secs, rec) => { for (let n = 0; n < secs / h; n++) { const e = wrapPi(boat.twa - twa); step(Math.max(-1, Math.min(1, 3 * e - 1.5 * boat.yawRate))); if (rec) rec(); } };
  return { boat, ocean, hold };
}
for (const wind of winds) {
  const row = [];
  for (const a of [38, 45, 52, 60, 75, 90, 105, 120, 135, 150, 165, 175]) {
    const S = make(wind); S.boat.heading = S.ocean.windAt(0).dir + Math.PI - a * Math.PI / 180;
    S.hold(a * Math.PI / 180, 60); let sum = 0, n = 0, hl = 0; S.hold(a * Math.PI / 180, 20, () => { sum += S.boat.speed; hl += Math.abs(S.boat.heel); n++; });
    row.push(`${a}:${(sum / n * 1.943844).toFixed(1)}${a === 52 ? `(heel ${(hl / n * 57.3).toFixed(0)})` : ''}${a <= 52 ? `[vmg ${(sum / n * 1.943844 * Math.cos(a * Math.PI / 180)).toFixed(1)}]` : ''}`);
  }
  console.log(`wind ${wind}: ${row.join('  ')}`);
}
