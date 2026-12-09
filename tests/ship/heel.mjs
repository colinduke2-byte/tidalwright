// How far every boat leans and how dry she stays: node tests/ship/heel.mjs [--tier=0,8] [--json=file] [--check]   (headless)
// For each boat and each case (wind, sea, true wind angle; gusts on, as in play) she is sailed for SETTLE + MEASURE seconds
// with the sheet trimmed by autoTrim and the helm holding the angle. Printed per case:
//   press   the wind's pressure on the rig as an angle (boat.heel, deg): what the speed and broach rules read
//   lean    what is drawn: mean and peak |roll| (deg), the waves' roll included
//   pitch   mean and lowest pitch (deg, + = bow up)
//   rail    lowest height of her sheer above the sea beside it, any station, either side (m; < 0: the rail is under), and
//           the share of the time it is under at all
//   bow     the same for the forward tenth of her sheer
//   knots   mean boat speed
// --check: fails unless every monohull's drawn lean is her heel.js "look" times the pressure (within the waves' roll) and
// never more than the pressure, and the catamaran stays under CAT_MAX degrees of mean lean and CAT_PEAK at her worst in
// every fair-weather case, with her bows up on average on a reach.
import { register } from 'node:module';
import fs from 'node:fs';
register('./hooks.mjs', import.meta.url);
const THREE = await import('three');
const { SHARED } = await import('../../shared.js');
const O = await import('../../ocean.js');
const { createOcean, createBoat } = O;
const { hullMaskProfile, HULL_MASK_N, refitBoatModel } = await import('../../ship.js');
const { TIERS, applyTune, createSailPlan } = await import('../../shipyard.js');
const arg = (k) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || '').slice(k.length + 3);
const ONLY = arg('tier'), JSON_OUT = arg('json'), CHECK = process.argv.includes('--check');
const TAU = Math.PI * 2, DEG = 180 / Math.PI, h = 1 / 30, SETTLE = 50, MEASURE = 60, CAT_MAX = 4, CAT_PEAK = 6;
const wrapPi = (a) => a - TAU * Math.round(a / TAU), clamp = (x, a, b) => Math.max(a, Math.min(b, x));
// weather.js numbers (WIND_K, WAVE_K): a fair breeze, a fresh breeze, 22 knots, a squall under one reef
export const CASES = [
  { name: 'fair 14 kn, close', wind: 7, wave: 1, chop: 1, twa: 52, reef: 0, fair: true },
  { name: 'fair 14 kn, beam', wind: 7, wave: 1, chop: 1, twa: 90, reef: 0, fair: true },
  { name: 'fair 14 kn, broad', wind: 7, wave: 1, chop: 1, twa: 135, reef: 0, fair: true },
  { name: '16 kn, broad', wind: 8.2, wave: 1.2, chop: 1.15, twa: 135, reef: 0, fair: true },
  { name: '22 kn, close', wind: 11.3, wave: 1.75, chop: 1.55, twa: 52, reef: 0 },
  { name: '22 kn, beam', wind: 11.3, wave: 1.75, chop: 1.55, twa: 90, reef: 0 },
  { name: '22 kn, broad', wind: 11.3, wave: 1.75, chop: 1.55, twa: 135, reef: 0 },
  { name: 'squall 31 kn, beam, 2 reefs', wind: 16, wave: 3.1, chop: 2.3, twa: 90, reef: 2 },
  { name: 'squall 31 kn, beam, full sail', wind: 16, wave: 3.1, chop: 2.3, twa: 90, reef: 0 },
];
function run(tier, c) {
  const scene = new THREE.Scene(), ocean = createOcean(scene);
  ocean.setWeather({ windSpeed: c.wind, wave: c.wave, chop: c.chop }); ocean.setRogue?.(null);
  const boat = createBoat(scene, ocean, { groundAt: () => -60, spawn: { x: 0, z: 0, heading: 0 } });
  if (tier) refitBoatModel(boat.debug.model, ocean.look, { tier });
  applyTune(boat, tier, {}); const plan = createSailPlan(boat, tier); if (plan) { plan.auto = true; plan.followReef?.(c.reef); }
  boat.autoTrim = true; boat.reef = c.reef;
  const mask = new Float32Array(HULL_MASK_N * 4), Z = hullMaskProfile(tier, mask), v = new THREE.Vector3();
  const twa = c.twa / DEG; boat.heading = ocean.windAt(0).dir + Math.PI - twa;
  let t = 0;
  const R = { press: 0, lean: 0, leanMax: 0, pitch: 0, pitchMin: 9, rail: 9, railUnder: 0, bow: 9, bowUnder: 0, knots: 0, broach: 0, n: 0 };
  for (let n = 0; n < (SETTLE + MEASURE) / h; n++) {
    t += h; SHARED.time.value = t; ocean.update(t, boat.position); if (plan) plan.dt = h;
    const e = wrapPi(boat.twa - twa);
    boat.update(h, t, { rudder: clamp(3 * e - 1.5 * boat.yawRate, -1, 1), trim: 0, crewed: true });
    if (t < SETTLE) continue;
    const g = boat.group, d = boat.debug.st; g.updateMatrix();
    let rail = 9, bow = 9;
    for (let i = 0; i < HULL_MASK_N; i++) for (let s = -1; s <= 1; s += 2) {
      v.set(s * mask[i * 4], mask[i * 4 + 1], Z.z0 + (Z.z1 - Z.z0) * i / (HULL_MASK_N - 1)).applyMatrix4(g.matrix);
      const f = v.y - ocean.heightAt(v.x, v.z, t);
      if (i >= 2 && i < HULL_MASK_N - 1) rail = Math.min(rail, f);
      if (i >= HULL_MASK_N - 3) bow = Math.min(bow, f);
    }
    R.n++; R.press += Math.abs(boat.press ?? boat.heel) * DEG; R.lean += Math.abs(g.rotation.z) * DEG; R.leanMax = Math.max(R.leanMax, Math.abs(g.rotation.z) * DEG);
    R.pitch += -g.rotation.x * DEG; R.pitchMin = Math.min(R.pitchMin, -g.rotation.x * DEG);
    R.rail = Math.min(R.rail, rail); R.bow = Math.min(R.bow, bow); if (rail < 0) R.railUnder++; if (bow < 0) R.bowUnder++;
    R.knots += boat.speed * 1.943844; if (d.broach > 0.5) R.broach++;
  }
  for (const k of ['press', 'lean', 'pitch', 'knots', 'railUnder', 'bowUnder', 'broach']) R[k] /= R.n;
  return R;
}
const f = (x, d = 1, w = 5) => x.toFixed(d).padStart(w);
const out = {}; let bad = 0;
const H = await import('../../heel.js').catch(() => null);   // (absent before the heel pass: the same script measures the old code)
const LOOKS = H ? Object.fromEntries(Object.entries(H.HEEL_TABLE).map(([k, r]) => [k, r[0]])) : null;
for (let tier = 0; tier < TIERS.length; tier++) {
  if (ONLY && !ONLY.split(',').includes(String(tier))) continue;
  const T = TIERS[tier]; out[T.id] = {};
  console.log(`\n== ${T.name} ==`);
  for (const c of CASES) {
    const R = run(tier, c); out[T.id][c.name] = R;
    console.log(`${c.name.padEnd(30)} press ${f(R.press)}  lean ${f(R.lean)} peak ${f(R.leanMax)}  pitch ${f(R.pitch)} low ${f(R.pitchMin)}  rail ${f(R.rail, 2, 6)} m under ${f(R.railUnder * 100, 0, 3)} %  bow ${f(R.bow, 2, 6)} m under ${f(R.bowUnder * 100, 0, 3)} %  ${f(R.knots)} kn${R.broach > 0.02 ? `  broached ${f(R.broach * 100, 0, 3)} %` : ''}`);
    if (CHECK) {
      const fail = (m) => { bad++; console.log(`   FAIL: ${m}`); };
      if (T.id === 'catamaran') {
        if (c.fair && R.leanMax > CAT_PEAK) fail(`the catamaran leans ${R.leanMax.toFixed(1)} degrees at her worst, more than ${CAT_PEAK}`);
        if (c.fair && R.lean > CAT_MAX) fail(`the catamaran leans ${R.lean.toFixed(1)} degrees on average, more than ${CAT_MAX}`);
        if (c.fair && c.twa >= 90 && R.pitch < 0) fail(`the catamaran's bows are down ${(-R.pitch).toFixed(1)} degrees on average at ${R.knots.toFixed(1)} knots`);
      } else if (R.lean > R.press + 0.5 && R.press > 4) fail(`drawn lean ${R.lean.toFixed(1)} is more than the wind's pressure ${R.press.toFixed(1)}`);
      if (LOOKS && T.id !== 'catamaran' && c.fair && R.press > 10 && Math.abs(R.lean / R.press - (LOOKS[T.id] ?? LOOKS.default)) > 0.12) fail(`lean / pressure is ${(R.lean / R.press).toFixed(2)}, the table says ${LOOKS[T.id] ?? LOOKS.default}`);
    }
  }
}
if (JSON_OUT) fs.writeFileSync(JSON_OUT, JSON.stringify(out, null, 1));
if (CHECK) { console.log(bad ? `\n${bad} check(s) failed` : '\nheel: every check passed'); process.exitCode = bad ? 1 : 0; }
