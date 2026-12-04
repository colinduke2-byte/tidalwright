// Agent T: every boat tier through each Gullhaven arch, both ways.
//  - physics: ship.js with the tier's keel probes (shipyard.applyTune), driven at 4 m/s along the passage: must pass
//    the arch with no grounding hit
//  - clearance: the lane (offsets from the centre line) where the hull (beam, draught, bow..stern) has water under it
//    and the mast top, heeled to the tier's heel angle plus 0.5 m of swell, stays under the arch opening.
import { open } from '../zone/harness.mjs';
const T = await open('index-isle4.html', 'play=1');
await T.page.waitForTimeout(1500);
const res = await T.ev(async () => {
  const tw = __tw, G = tw.isle.gull, boat = tw.boat, SY = await import('./shipyard.js'), GH = await import('./islands-extra/gullhaven.js');
  tw.freeze = true; tw.player.setMode('helm');
  const out = [];
  const gAt = (x, z) => tw.world.groundAt(x, z);
  for (const A of G.plan.arches) for (let ti = 0; ti < SY.TIERS.length; ti++) {
    const TR = SY.TIERS[ti]; SY.applyTune(boat, ti);
    const heel = (TR.stats.heel + 4) * Math.PI / 180;   // worst heel plus a little
    // clearance lane
    let lane = [null, null], mastMin = 1e9, hullMinDepth = 1e9;
    for (let u = -A.W; u <= A.W; u += 0.25) {
      let ok = true;
      for (let s = -TR.stern; s <= TR.bow + 0.01 && ok; s += 0.5) for (const b of [-TR.beam / 2, 0, TR.beam / 2]) {
        const x = A.x + A.rx * (u + b) + A.tx * s, z = A.z + A.rz * (u + b) + A.tz * s;
        if (gAt(x, z) > -TR.draught - 0.3) { ok = false; break; }
      }
      for (const sg of [-1, 1]) {
        const mu = u + sg * TR.mastH * Math.sin(heel), mh = TR.mastH * Math.cos(heel) + 0.5;
        if (!(mh < GH.archClear(A, mu))) ok = false;
      }
      if (ok) { if (lane[0] == null) lane[0] = u; lane[1] = u; }
    }
    { const mh = TR.mastH + 0.5; mastMin = GH.archClear(A, 0) - mh; }
    for (let s = -20; s <= 20; s += 1) hullMinDepth = Math.min(hullMinDepth, -gAt(A.x + A.tx * s, A.z + A.tz * s));
    // physics, both directions
    const runs = [];
    for (const dir of [1, -1]) {
      const sx = A.x - A.tx * 70 * dir, sz = A.z - A.tz * 70 * dir;
      boat.position.set(sx, 0, sz); boat.heading = Math.atan2(A.tx * dir, A.tz * dir); boat.speed = 4;
      if (boat.velocity) boat.velocity.set?.(0, 0, 0);
      tw.player.setMode('helm');
      let maxLat = 0, minSpeed = 9, passed = false, t = 0;
      for (; t < 60; t += 0.1) {
        boat.speed = 4; tw.advance(0.1);
        const dx = boat.position.x - A.x, dz = boat.position.z - A.z, along = (dx * A.tx + dz * A.tz) * dir, lat = dx * A.rx + dz * A.rz;
        if (Math.abs(along) < 25) maxLat = Math.max(maxLat, Math.abs(lat));
        minSpeed = Math.min(minSpeed, boat.speed);
        if (along > 60) { passed = true; break; }
      }
      runs.push({ dir, passed, secs: +t.toFixed(1), maxLat: +maxLat.toFixed(2), minSpeedAfterStep: +minSpeed.toFixed(2) });
    }
    out.push({ arch: A.id, tier: TR.id, mastH: TR.mastH, beam: TR.beam, draught: TR.draught, heelDeg: TR.stats.heel + 4,
      lane: lane.map((v) => v == null ? null : +v.toFixed(2)), laneWidth: lane[0] == null ? 0 : +(lane[1] - lane[0]).toFixed(2),
      uprightMastMargin: +mastMin.toFixed(1), passageDepth: +hullMinDepth.toFixed(1), runs });
  }
  SY.applyTune(boat, 0);
  return out;
});
for (const r of res) console.log(JSON.stringify(r));
console.log('errors', T.errors.length, T.errors.slice(0, 5));
await T.close();
