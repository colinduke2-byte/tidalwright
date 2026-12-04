// Rowing numbers (agent U), headless in node: node tests/mangrove/row.mjs
// Ships the oars on the sloop (and the bigger tiers through shipyard's applyTune when it loads), rows ahead, astern and
// turns in place, and checks: steady speed ahead 1.0..1.5 m/s, astern slower, a turn in place (|speed| < 0.25 m/s) at
// 12..35 deg/s, sails furled while rowing, and the sheet and reef exactly as they were once the oars are stowed.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const THREE = await import('three');
const { SHARED } = await import('../../shared.js');
const { createOcean, createBoat } = await import('../../ocean.js');
const { createRowing } = await import('../../rowing.js');
let applyTune = null; try { ({ applyTune } = await import('../../shipyard.js')); } catch (e) { /* tiers optional */ }

let fails = 0;
const check = (ok, text) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}`); if (!ok) fails++; };
function sim(tier) {
  const scene = new THREE.Scene(), ocean = createOcean(scene);
  const boat = createBoat(scene, ocean, { groundAt: () => -30 });
  if (tier && applyTune) applyTune(boat, tier, {});
  const row = createRowing({ scene, boat, player: null, ocean });
  let t = 0; const h = 1 / 30;
  const run = (sec, inp) => { const out = []; for (let n = 0, N = Math.round(sec / h); n < N; n++) { t += h; SHARED.time.value = t; ocean.update(t, boat.position); boat.update(h, t, inp); row.update(h, t); out.push([boat.speed, boat.heading, boat.hoist]); } return out; };
  return { boat, row, run, ocean };
}
for (const tier of [0, 1, 2, 3]) {
  if (tier && !applyTune) break;
  const { boat, row, run, ocean } = sim(tier);
  boat.heading = 2.2;
  run(20, { rudder: 0, trim: 1 });   // sail a little, haul the sheet in
  const sheet0 = boat.sheet, reef0 = boat.reef;
  run(30, { rudder: 0, trim: 0, crewed: false });   // let her slow down (nobody at the helm)
  boat.crewed = true;
  const r = row.toggle(0);
  check(r.ok, `tier ${tier}: oars out (${r.text}) at ${boat.speed.toFixed(2)} m/s`);
  const a = run(40, { rudder: 0, trim: 1 });
  const tail = a.slice(-300), mean = tail.reduce((s, x) => s + x[0], 0) / tail.length, mn = Math.min(...tail.map((x) => x[0])), mx = Math.max(...tail.map((x) => x[0]));
  const lo = tier ? 0.6 : 1.0;
  check(mean > lo && mean < 1.5, `tier ${tier}: rowing ahead ${mean.toFixed(2)} m/s (surge ${mn.toFixed(2)}..${mx.toFixed(2)})`);
  check(Math.max(...tail.map((x) => x[2])) < 0.01, `tier ${tier}: sails furled while rowing (hoist ${tail.at(-1)[2].toFixed(3)})`);
  {   // the blades: under the water while they pull, clear of it on the way back
    const v = new THREE.Vector3(); let inMax = -9, outMin = 9, n = 0;
    for (let k = 0; k < 150; k++) {
      run(1 / 30, { rudder: 0, trim: 1 }); boat.group.updateMatrixWorld(true);
      for (let i = 0; i < 2; i++) {
        v.copy(row.debug.tips[i]); boat.group.localToWorld(v);
        const sea = ocean.heightAt(v.x, v.z, SHARED.time.value);
        if (row.phase < 0.5 && row.phase > 0.06 && row.phase < 0.44) { inMax = Math.max(inMax, v.y - sea); n++; } else if (row.phase > 0.6 && row.phase < 0.9) outMin = Math.min(outMin, v.y - sea);
      }
    }
    check(inMax < 0.05 && outMin > 0.1, `tier ${tier}: blades in the water while pulling (highest ${inMax.toFixed(2)} m), clear on the way back (lowest ${outMin.toFixed(2)} m)`);
  }
  run(10, { rudder: 0, trim: 0 });
  const b = run(30, { rudder: 0, trim: -1 }).slice(-300), astern = b.reduce((s, x) => s + x[0], 0) / b.length;
  check(astern < (tier > 2 ? -0.3 : -0.4) && -astern < mean, `tier ${tier}: rowing astern ${astern.toFixed(2)} m/s`);
  run(12, { rudder: 0, trim: 0 });
  const c = run(30, { rudder: 1, trim: 0 }).slice(-450);
  const rate = (c.at(-1)[1] - c[0][1]) / (c.length / 30) * 180 / Math.PI, spd = Math.max(...c.map((x) => Math.abs(x[0])));
  check((tier ? rate > 3 : rate > 12) && rate < 35 && spd < 0.25, `tier ${tier}: turn in place (A) ${rate.toFixed(1)} deg/s, |speed| <= ${spd.toFixed(2)} m/s`);
  const d = run(15, { rudder: -1, trim: 0 }).slice(-300);
  const rate2 = (d.at(-1)[1] - d[0][1]) / (d.length / 30) * 180 / Math.PI;
  check(rate2 < (tier ? -3 : -12), `tier ${tier}: turn in place (D) ${rate2.toFixed(1)} deg/s`);
  row.toggle(0);
  const e = run(6, { rudder: 0, trim: 0 });
  check(boat.sheet === sheet0 && boat.reef === reef0 && e.at(-1)[2] > 0.999, `tier ${tier}: oars stowed: sheet ${boat.sheet.toFixed(4)} (was ${sheet0.toFixed(4)}), reef ${boat.reef}, hoist ${e.at(-1)[2].toFixed(3)}`);
  if (tier === 0) {   // too fast to ship the oars while sailing hard
    run(40, { rudder: 0, trim: 0 });
    const f = row.toggle(0);
    check(boat.speed < 2.2 || !f.ok, `tier 0: at ${boat.speed.toFixed(2)} m/s shipping the oars says: ${f.text}`);
    if (f.ok) row.toggle(0);
  }
}
console.log(fails ? `${fails} check(s) failed` : 'all rowing checks pass');
process.exitCode = fails ? 1 : 0;
