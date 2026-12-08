// The autopilot in a node sim: the real boat (ocean.js createBoat, headless, as tests/ship/trace.mjs runs it) steered by
// travel.js's vaneRudder (what shipyard.js's wind vane now asks for its tiller) and by a hired helmsman (handHelm).
//   node --import ./tests/zone/on-index.mjs tests/travel/autopilot.mjs     (or plain node)
// Checks: the vane holds the angle to the wind, follows a wind shift with the bow, the course keeper holds a compass
// course through the same shift, the vane hangs slack in no wind, and a helmsman holds a course and stops her short of
// a shoal. Prints PASS / FAIL rows and ALL PASS (exit 1 on a failure).
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const THREE = await import('three');
const { SHARED } = await import('../../shared.js');
const { createOcean, createBoat } = await import('../../ocean.js');
const { vaneRudder, handHelm, helmRudder, TRAVEL } = await import('../../travel.js');

let fails = 0;
const ok = (name, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra ? ': ' + extra : ''}`); if (!cond) fails++; };
const TAU = Math.PI * 2, wrapPi = (a) => a - TAU * Math.round(a / TAU), deg = (r) => (r * 180 / Math.PI).toFixed(1);

function sim(ground = () => -30) {
  const scene = new THREE.Scene(), ocean = createOcean(scene);
  ocean.setWeather({ gust: 0, windDir: 0.8, windSpeed: 7 });   // ocean.js's fair breeze (its weather is shared by every sim here)
  const world = { groundAt: ground, spawn: { x: 0, z: 0, heading: 2.2 } };
  const boat = createBoat(scene, ocean, world);
  boat.autoTrim = true; boat.crewed = true;
  let t = 0; const h = 1 / 30, input = { rudder: 0, trim: 0, crewed: true };
  return {
    boat, ocean, input,
    run(sec, steer, each) { for (let n = Math.round(sec / h); n > 0; n--) { t += h; SHARED.time.value = t; ocean.update(t, boat.position); input.rudder = steer ? steer() : 0; boat.update(h, t, input); if (each) each(t); } },
  };
}

// 1. The wind vane holds her angle to the wind, and takes the bow round with a wind shift.
{
  const S = sim(), b = S.boat;
  S.run(25);   // a reach, settling
  const pilot = { on: true, twa: b.twa, compass: false, hdg: 0 };
  let worst = 0, sum = 0, n = 0;
  S.run(10, () => vaneRudder(b, pilot));
  S.run(90, () => vaneRudder(b, pilot), () => { const e = Math.abs(wrapPi(b.twa - pilot.twa)); worst = Math.max(worst, e); sum += e; n++; });
  ok('vane holds the wind angle over 90 s', worst < 0.12 && b.speed > 1.5, `target ${deg(pilot.twa)} deg, worst ${deg(worst)} deg, mean ${deg(sum / n)} deg, ${b.speed.toFixed(2)} m/s`);
  const h0 = b.heading;
  S.ocean.setWeather({ windDir: S.ocean.wind.dir + 0.5 });   // the wind backs 0.5 rad (about 29 degrees)
  S.run(40, () => vaneRudder(b, pilot));
  worst = 0; S.run(30, () => vaneRudder(b, pilot), () => { worst = Math.max(worst, Math.abs(wrapPi(b.twa - pilot.twa))); });
  const turned = wrapPi(b.heading - h0);
  ok('vane follows a wind shift: the bow turns with the wind', Math.abs(Math.abs(turned) - 0.5) < 0.15 && worst < 0.12, `heading moved ${deg(turned)} deg for a 28.6 deg shift, wind angle worst ${deg(worst)} deg`);
  // With no steering the same boat wanders off the wind angle (the vane is what holds it)
  const S2 = sim(), b2 = S2.boat; S2.run(25); const tw = b2.twa; S2.ocean.setWeather({ windDir: S2.ocean.wind.dir + 0.5 }); S2.run(70);
  ok('without the vane the wind angle is not held (control)', Math.abs(wrapPi(b2.twa - tw)) > 0.25, `off by ${deg(Math.abs(wrapPi(b2.twa - tw)))} deg`);
}

// 2. The course keeper holds a compass course through the same shift.
{
  const S = sim(), b = S.boat;
  S.run(25);
  const pilot = { on: true, twa: 0, compass: true, hdg: b.heading };
  S.run(10, () => vaneRudder(b, pilot));
  S.ocean.setWeather({ windDir: S.ocean.wind.dir + 0.4 });
  let worst = 0; S.run(80, () => vaneRudder(b, pilot), (t) => { worst = Math.max(worst, Math.abs(wrapPi(b.heading - pilot.hdg))); });
  ok('course keeper holds the compass course through a 23 degree shift', worst < 0.07, `worst ${deg(worst)} deg`);
}

// 3. No wind: the vane hangs slack (tiller amidships); the course keeper still steers.
{
  const S = sim(), b = S.boat;
  S.ocean.setWeather({ windSpeed: 0.3 });
  S.run(30);
  const r = vaneRudder(b, { on: true, twa: b.twa + 0.5, compass: false, hdg: 0 }), rc = vaneRudder(b, { on: true, twa: 0, compass: true, hdg: b.heading + 0.5 });
  ok('in no wind the vane hangs slack', r === 0 && b.aws < TRAVEL.vane.slackAws, `apparent wind ${b.aws.toFixed(2)} m/s, tiller ${r}`);
  ok('the course keeper still answers', rc !== 0, `tiller ${rc.toFixed(2)}`);
}

// 4. A hired helmsman holds the course you left her on, and brings her head to wind short of a shoal.
{
  const S0 = sim(), b0 = S0.boat; S0.run(20);
  const H0 = { hdg: b0.heading, stopping: false };
  let worst = 0; S0.run(60, () => handHelm(b0, H0, () => -30, 1.2), () => { worst = Math.max(worst, Math.abs(wrapPi(b0.heading - H0.hdg))); });
  ok('helmsman holds the course in open water', worst < 0.06 && !H0.stopping, `worst ${deg(worst)} deg`);
  // a shoal ahead: find where she is heading after 20 s and put a sand bar 150 m on
  const S = sim(), b = S.boat; S.run(20);
  const hx = Math.sin(b.heading), hz = Math.cos(b.heading), bx = b.position.x + hx * 150, bz = b.position.z + hz * 150;
  const ground = (x, z) => ((x - bx) * hx + (z - bz) * hz > 0 ? -0.5 : -30);   // everything beyond the line is 0.5 m deep
  const S2 = sim(ground), b2 = S2.boat; S2.run(20);
  const H = { hdg: b2.heading, stopping: false };
  let minDepth = 99, stopT = -1;
  S2.run(90, () => handHelm(b2, H, ground, 1.2), (t) => { minDepth = Math.min(minDepth, -ground(b2.position.x, b2.position.z)); if (H.stopping && stopT < 0) stopT = t; });
  const gap = -((b2.position.x - bx) * hx + (b2.position.z - bz) * hz);
  ok('helmsman stops her short of the shoal', H.stopping && minDepth > 1.2 && gap > 3 && Math.abs(b2.speed) < 1.2, `rounded up at t=${stopT.toFixed(1)} s, ${gap.toFixed(1)} m short, ${b2.speed.toFixed(2)} m/s, shallowest water under her ${minDepth} m`);
}

// 5. helmRudder is a plain P-D steer: zero error, zero yaw -> amidships
{
  ok('helmsman amidships on course', helmRudder({ heading: 1, yawRate: 0 }, 1) === 0);
}

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
