// Weighing anchor in a fresh breeze (headless, node): she stays held until the anchor is up, then gathers way at the normal rate.
//   node tests/ship/weigh.mjs
import { register } from 'node:module';
register('./hooks.mjs', import.meta.url);
const THREE = await import('three');
const { SHARED } = await import('../../shared.js');
const { createOcean, createBoat } = await import('../../ocean.js');
const h = 1 / 30, KN = 1.9438;
const fails = [], ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails.push(m); };
function make(heading, windDir) {
  const scene = new THREE.Scene(), ocean = createOcean(scene);
  ocean.setWeather?.({ windDir, windSpeed: 5.14, wave: 1, chop: 1, gust: 0 }); ocean.setRogue?.(null);   // about 10 kn
  const boat = createBoat(scene, ocean, { groundAt: () => -12, spawn: { x: 0, z: 0, heading } });
  boat.autoTrim = true;
  const S = { boat, ocean, t: 0 };
  S.run = (sec, each) => { for (let n = 0; n < Math.round(sec / h); n++) { S.t += h; SHARED.time.value = S.t; ocean.update(S.t, boat.position); boat.update(h, S.t, boat.crewed ? { rudder: 0, trim: 0 } : null); if (each) each(S); } };
  return S;
}
// the wind comes from windDir (it blows toward windDir + pi); heading: bow to wind, abeam, and running before it
for (const [name, rel] of [['head to wind', 0], ['abeam', Math.PI / 2], ['downwind', Math.PI]]) {
  const windDir = 0.8, S = make(windDir + rel, windDir);
  S.boat.crewed = true; S.run(3);
  S.boat.setAnchor(true); S.run(30);
  ok(S.boat.anchorState === 'set', `${name}: anchor is set (${S.boat.anchorState})`);
  S.run(10); const settled = Math.abs(S.boat.speed) * KN;
  S.boat.setAnchor(false);
  let maxDown = 0, tUp = null, vUp = null, n = 0;
  const tr = [];
  S.run(40, (s) => { n++; if (s.boat.anchorState !== 'up') maxDown = Math.max(maxDown, Math.abs(s.boat.speed) * KN); else { if (tUp === null) { tUp = n * h; vUp = s.boat.speed * KN; } tr.push(s.boat.speed * KN); } });
  ok(tUp !== null, `${name}: anchor comes up after ${tUp?.toFixed(1)} s`);
  ok(maxDown < 2.0, `${name}: speed while the anchor is down stays low: peak ${maxDown.toFixed(2)} kn (settled ${settled.toFixed(2)} kn at anchor)`);
  // after it is up: gathers way at a sailing boat's normal rate, not a leap
  const at = (sec) => tr[Math.min(tr.length - 1, Math.round(sec / h))];
  console.log(`   ${name}: speed when the anchor clears ${vUp?.toFixed(2)} kn, then 1 s ${at(1).toFixed(2)}, 3 s ${at(3).toFixed(2)}, 8 s ${at(8).toFixed(2)}, 20 s ${at(20).toFixed(2)} kn`);
  ok(Math.abs(vUp) < 2.0, `${name}: speed as the anchor clears is low (${vUp?.toFixed(2)} kn)`);
  let maxRise = 0; for (let i = 1; i < tr.length; i++) maxRise = Math.max(maxRise, (tr[i] - tr[i - 1]) / h);
  ok(maxRise < 1.6, `${name}: no sudden surge after: peak acceleration ${maxRise.toFixed(2)} kn/s`);
}
console.log(fails.length ? 'FAILED ' + fails.length : 'ALL OK'); process.exit(fails.length ? 1 : 0);
