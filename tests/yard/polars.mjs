// Handling numbers per boat tier (agent K): node tests/yard/polars.mjs [--up]   (headless, no browser)
// For each tier: boat speed by true wind angle at 4, 7 and 11 m/s of wind (the sheet trimmed by autoTrim, the helm
// holding the angle), time to turn through 90 and 180 degrees from a beam reach, steady yaw rate, time from rest to
// 3 m/s and to 90 % of full speed on a beam reach, and steady heel close-hauled. --up: with keel, rudder, copper, winches.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const THREE = await import('three');
const { SHARED } = await import('../../shared.js');
const { createOcean, createBoat } = await import('../../ocean.js');
const { TIERS, applyTune, createSailPlan } = await import('../../shipyard.js');
const UP = process.argv.includes('--up') ? { keel: 2, rudder: 2, copper: 1, winch: 2 } : {};
const wrapPi = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
const h = 1 / 30;
function make(tier, wind, opts = {}) {
  const scene = new THREE.Scene(), ocean = createOcean(scene);
  ocean.setWeather({ windSpeed: wind, wave: opts.wave ?? 0.3 });
  const boat = createBoat(scene, ocean, { groundAt: () => -60, spawn: { x: 0, z: 0, heading: 0 } });
  applyTune(boat, tier, UP);
  const plan = createSailPlan(boat, tier);
  if (plan) plan.auto = opts.auto ?? !!UP.winch;
  boat.autoTrim = true;
  let t = 0;
  const step = (rudder) => { t += h; SHARED.time.value = t; ocean.update(t, boat.position); if (plan) plan.dt = h; boat.update(h, t, { rudder, trim: 0, crewed: true }); };
  // hold a true wind angle with the helm
  const hold = (twa, secs, rec) => { for (let n = 0; n < secs / h; n++) { const e = wrapPi(boat.twa - twa); step(Math.max(-1, Math.min(1, 3 * e - 1.5 * boat.yawRate))); if (rec) rec(t); } };
  return { boat, ocean, plan, step, hold, get t() { return t; } };
}
const fmt = (v, d = 1) => v.toFixed(d).padStart(5);
const ANG = [45, 60, 90, 120, 150, 175];
const out = {};
const ONLY = (process.argv.find((a) => a.startsWith('--tier=')) || '').slice(7);   // --tier=3 or --tier=2,3: only these
for (let tier = 0; tier < TIERS.length; tier++) {
  if (ONLY && !ONLY.split(',').includes(String(tier))) continue;
  const T = TIERS[tier]; out[T.id] = {};
  console.log(`\n== ${T.name} ==`);
  for (const wind of [4, 7, 11]) {
    const row = [];
    for (const a of ANG) {
      const S = make(tier, wind); S.boat.heading = S.ocean.windAt(0).dir + Math.PI - a * Math.PI / 180;
      S.hold(a * Math.PI / 180, 80); let sum = 0, n = 0; S.hold(a * Math.PI / 180, 40, () => { sum += S.boat.speed; n++; });
      row.push(sum / n * 1.943844);
    }
    out[T.id]['polar' + wind] = row;
    console.log(`wind ${String(wind).padStart(2)} m/s (${(wind * 1.944).toFixed(0)} kn): boat knots at TWA ${ANG.join('/')} = ${row.map((v) => fmt(v)).join(' ')}   best ${fmt(Math.max(...row))}`);
  }
  // turning from a steady beam reach, full helm away from the wind then toward
  { const S = make(tier, 7); S.boat.heading = S.ocean.windAt(0).dir + Math.PI / 2; S.hold(Math.PI / 2, 90);
    const h0 = S.boat.heading, t0 = S.t; let t90 = 0, t180 = 0, yr = 0;
    for (let n = 0; n < 60 / h && !t180; n++) { S.step(1); const d = Math.abs(S.boat.heading - h0); yr = Math.max(yr, Math.abs(S.boat.yawRate)); if (!t90 && d >= Math.PI / 2) t90 = S.t - t0; if (d >= Math.PI) t180 = S.t - t0; }
    out[T.id].turn = { t90, t180, yr };
    console.log(`turn from a beam reach (full helm): 90 deg in ${fmt(t90)} s, 180 deg in ${fmt(t180)} s, peak yaw ${fmt(yr * 180 / Math.PI)} deg/s`); }
  // acceleration from rest on a beam reach
  { const S = make(tier, 7); S.boat.heading = S.ocean.windAt(0).dir + Math.PI / 2; const top = out[T.id].polar7[2] / 1.943844;
    let t3 = 0, t90 = 0; S.hold(Math.PI / 2, 120, (t) => { if (!t3 && S.boat.speed >= 3) t3 = t; if (!t90 && S.boat.speed >= 0.9 * top) t90 = t; });
    out[T.id].accel = { t3, t90 };
    console.log(`from rest on a beam reach: 3 m/s after ${fmt(t3)} s, 90 % of full speed (${fmt(top * 1.944)} kn) after ${fmt(t90)} s`); }
  // coasting: sails down (nobody at the helm) from full speed, time to fall to 1 m/s
  // heel close-hauled
  { const hl = [];
    for (const wind of [7, 11, 16]) { const S = make(tier, wind); S.boat.heading = S.ocean.windAt(0).dir + Math.PI - 0.9; S.hold(0.9, 60); let m = 0, n = 0; S.hold(0.9, 30, () => { m += Math.abs(S.boat.heel); n++; }); hl.push(m / n * 180 / Math.PI); }
    out[T.id].heel = hl;
    console.log(`heel close-hauled (TWA 52) at 7 / 11 / 16 m/s: ${hl.map((v) => fmt(v)).join(' / ')} deg`); }
  // ganged sheets against trimmed sheets (larger rigs)
  if (tier) { const sp = [];
    for (const auto of [false, true]) { const S = make(tier, 7, { auto }); S.boat.heading = S.ocean.windAt(0).dir + Math.PI / 2; S.hold(Math.PI / 2, 90); let sum = 0, n = 0; S.hold(Math.PI / 2, 30, () => { sum += S.boat.speed; n++; }); sp.push(sum / n * 1.944); }
    console.log(`beam reach at 7 m/s: every sheet ganged to the main ${fmt(sp[0], 2)} kn, each sail trimmed ${fmt(sp[1], 2)} kn`); }
}
const { writeFileSync, mkdirSync } = await import('node:fs');
mkdirSync(new URL('./out/', import.meta.url), { recursive: true });
if (!ONLY) writeFileSync(new URL(`./out/polars${process.argv.includes('--up') ? '-up' : ''}.json`, import.meta.url), JSON.stringify(out, null, 1));
