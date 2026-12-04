// node tests/swim/compare.mjs : the key swim numbers before (Demo 3) and after, from tests/swim/out/{before,after}.json
import { readFileSync } from 'fs';
const R = (n) => JSON.parse(readFileSync(new URL(`./out/${n}.json`, import.meta.url)));
const b = R('before'), a = R('after');
const rows = [
  ['surface cruise speed, m/s', (m) => m.surface.cruise.top], ['surface sprint speed, m/s', (m) => m.surface.sprint.top],
  ['speed 0.5 s after pressing W, m/s', (m) => m.surface.cruise.v05], ['time to 90% of cruise, s', (m) => m.surface.cruise.t90],
  ['stroke surge (max - min) / mean', (m) => +((m.surface.cruise.surgeMax - m.surface.cruise.surgeMin) / m.surface.cruise.top).toFixed(2)],
  ['glide: time for speed to halve, s', (m) => m.surface.cruise.glideHalf], ['glide distance from a cruise, m', (m) => m.surface.cruise.glideDist], ['glide distance from a sprint, m', (m) => m.surface.sprint.glideDist],
  ['breath left after 6 s of surface sprint', (m) => m.surface.sprint.breathAfter],
  ['turn 90: peak turn rate, rad/s', (m) => m.turn.t90.peakRate], ['turn 90: body round, s', (m) => m.turn.t90.yaw10], ['turn 90: motion round, s', (m) => m.turn.t90.vel10],
  ['turn 180: peak turn rate, rad/s', (m) => m.turn.t180.peakRate], ['turn 180: body round, s', (m) => m.turn.t180.yaw10], ['turn 180: lowest speed, m/s', (m) => m.turn.t180.minSpeed], ['turn 180: worst sideways slide, deg', (m) => m.turn.t180.slipDeg],
  ['wave riding error, calm, swimming, m rms', (m) => m.ride_calm.swim.rideRms], ['wave riding error, rough, treading, m rms', (m) => m.ride_storm.idle.rideRms], ['share of time head under, rough, treading', (m) => m.ride_storm.idle.under],
  ['camera pitch jolt, rough sea, low camera, deg/frame', (m) => m.ride_storm.swimLow.camPitchStep], ['swimmer wander on screen, rough, low camera (ndc std)', (m) => m.ride_storm.swimLow.playerNdcYstd],
  ['walk to swim: hip movement in one frame, m', (m) => m.wade.in.hipStep], ['walk to swim: body pitch change in one frame, rad', (m) => m.wade.in.pitchStep],
  ['swim to walk: hip movement in one frame, m', (m) => m.wade.out.hipStep], ['swim to walk: body pitch change in one frame, rad', (m) => m.wade.out.pitchStep],
  ['duck-dive: time to 1 m, s', (m) => m.dive.duck.d1], ['duck-dive: time to 3 m, s', (m) => m.dive.duck.d3], ['duck-dive: body pitch at 0.5 s, rad (1.57 = level)', (m) => m.dive.duck.pitch05],
  ['tap C: depth after 5 s, m', (m) => m.dive.duckTap?.depth5s], ['surfacing: breach above float level, m', (m) => m.dive.surface.popMax], ['surfacing: breath 0.5 to full, s', (m) => m.dive.surface.breathFull],
  ['under water cruise, m/s', (m) => m.under.cruise.top], ['under water sprint, m/s', (m) => m.under.sprint.top], ['under water: time to 90%, s', (m) => m.under.cruise.t90],
  ['under water: kick surge (max - min) / mean', (m) => +((m.under.cruise.surgeMax - m.under.cruise.surgeMin) / m.under.cruise.top).toFixed(2)], ['under water: glide distance, m', (m) => m.under.cruise.glideDist], ['under water: time to stop, s', (m) => m.under.cruise.glideStop],
  ['hover: bob over 6 s, m', (m) => m.under.hover.bob], ['look 45 deg down + W: path angle, deg', (m) => m.under.lookDown45.angle], ['under water turn 90: body round, s', (m) => m.under.turn90.yaw10],
  ['dock climbs that work', (m) => m.dock.ok], ['dock climb time, s', (m) => m.dock.spots[0].t], ['boat boardings that work', (m) => m.boat.ok], ['boat boarding time, abeam / from the bow, s', (m) => `${m.boat.spots[2].t} / ${m.boat.spots[0].t}`],
  ['over the side: biggest jump of the body in one frame, m', (m) => m.boat.overboard.yStep], ['over the side: plunge depth, m', (m) => m.boat.overboard.plunge],
  ['run and jump off the dock: plunge depth, m', (m) => m.jump.runJump.plunge], ['run and jump off the dock: back at the surface, s', (m) => m.jump.runJump.settle],
];
const get = (f, m) => { try { const v = f(m); return v == null ? '-' : String(v); } catch (e) { return '-'; } };
console.log('measure'.padEnd(58) + 'before'.padStart(12) + 'after'.padStart(12));
for (const [name, f] of rows) console.log(name.padEnd(58) + get(f, b).padStart(12) + get(f, a).padStart(12));
