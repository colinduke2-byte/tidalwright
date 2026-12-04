// Numbers for the ship's new behaviour (headless, node): reefs, anchor, gale, broach, knockdown, drift.
//   node tests/ship/sea.mjs
import { register } from 'node:module';
register('./hooks.mjs', import.meta.url);
const THREE = await import('three');
const { SHARED } = await import('../../shared.js');
const { createOcean, createBoat } = await import('../../ocean.js');
const h = 1 / 30, f = (v, d = 2) => +v.toFixed(d);
function make(depth = 12, heading = 2.2) {
  const scene = new THREE.Scene(), ocean = createOcean(scene);
  ocean.setWeather?.({ windDir: 0.8, windSpeed: 7, wave: 1, chop: 1 }); ocean.setRogue?.(null);
  const boat = createBoat(scene, ocean, { groundAt: () => -depth, spawn: { x: 0, z: 0, heading } });
  boat.autoTrim = true;
  const S = { scene, ocean, boat, t: 0, input: { rudder: 0, trim: 0 } };
  S.run = (sec, each) => { for (let n = 0; n < Math.round(sec / h); n++) { S.t += h; SHARED.time.value = S.t; ocean.update(S.t, boat.position); boat.update(h, S.t, boat.crewed ? S.input : null); if (each) each(S); } };
  return S;
}
const twa = (S) => { const w = S.ocean.wind; let a = w.dir + Math.PI - S.boat.heading; return Math.atan2(Math.sin(a), Math.cos(a)); };
const out = {};

// 1. Reefs on a calm-day beam reach: speed and heel at each reef.
out.reef = [0, 1, 2, 3].map((r) => {
  const S = make(); S.boat.reef = r; S.run(40);
  let sp = 0, heel = 0, n = 0; S.run(30, () => { sp += S.boat.speed; heel += Math.abs(S.boat.heel); n++; });
  return { reef: r, status: S.boat.status, speed: f(sp / n), heel: f(heel / n, 3) };
});
{ const S = make(); const a = S.boat.cycleReef(), b = S.boat.cycleReef(), c = S.boat.cycleReef(), d = S.boat.cycleReef(); out.reefText = [a.text, b.text, c.text, d.text, S.boat.reef]; }

// 2. Anchor in 12 m: let go at 2 m/s, ride for 150 s, then weigh.
{
  const S = make(12); S.run(20);
  S.boat.speed = 6; const fast = S.boat.setAnchor(true); S.boat.speed = 2;
  const r = S.boat.setAnchor(true), A = S.boat.anchorPoint, a0 = { x: A.x, z: A.z };
  const log = []; let maxR = 0;
  for (let k = 0; k < 15; k++) {
    S.run(10, () => { maxR = Math.max(maxR, Math.hypot(S.boat.position.x + Math.sin(S.boat.heading) * 3.88 - a0.x, S.boat.position.z + Math.cos(S.boat.heading) * 3.88 - a0.z)); });
    log.push([f(S.t, 0), S.boat.anchorState, f(S.boat.speed), f(twa(S)), f(Math.hypot(S.boat.position.x - a0.x, S.boat.position.z - a0.z), 1), f(S.boat.hoist)]);
  }
  const p0 = { x: S.boat.position.x, z: S.boat.position.z }; S.run(60); const hold = Math.hypot(S.boat.position.x - p0.x, S.boat.position.z - p0.z);
  const w = S.boat.setAnchor(false); let tUp = 0; while (S.boat.anchorState !== 'up' && tUp < 120) { S.run(0.5); tUp += 0.5; }
  S.run(25);
  out.anchor = { tooFast: fast.text, drop: r.text, depth: A.depth, rode: f(A.rode, 1), scopeAtDrop: f(Math.sqrt(A.rode * A.rode - 169), 1), maxBowToAnchor: f(maxR, 1),
    'every 10 s [t, state, speed, twa, dist, hoist]': log, moved60s: f(hold), weigh: w.text, secondsToRaise: tUp, speedAfter25s: f(S.boat.speed), hoistAfter: f(S.boat.hoist), rattles: S.boat.debug.sound.played };
  const D = make(60); out.anchorDeep = D.boat.setAnchor(true);
}

// 3. Gale: wind 19 m/s, sea 3. Close reach, each reef: heel, roll, time spent broaching, speed.
out.gale = [0, 1, 2, 3].map((r) => {
  const S = make(30, 2.2); S.boat.reef = r; S.run(15);
  S.ocean.setWeather({ windSpeed: 19, wave: 3, chop: 2 }); S.run(20);
  let maxRoll = 0, heel = 0, br = 0, sp = 0, n = 0, maxPitch = 0, hint = '', spin = 0, h0 = S.boat.heading;
  S.run(120, () => { maxRoll = Math.max(maxRoll, Math.abs(S.boat.group.rotation.z)); maxPitch = Math.max(maxPitch, Math.abs(S.boat.group.rotation.x)); heel += Math.abs(S.boat.heel); br += S.boat.broaching ? 1 : 0; sp += S.boat.speed; n++; if (S.boat.sailHint.startsWith('Broach') || S.boat.sailHint.startsWith('Over')) hint = S.boat.sailHint; });
  return { reef: r, meanHeel: f(heel / n), maxRoll: f(maxRoll), maxPitch: f(maxPitch), broachingPct: f(100 * br / n, 0), meanSpeed: f(sp / n), headingChange: f(S.boat.heading - h0), hint, finite: Number.isFinite(S.boat.position.x + S.boat.heading + S.boat.speed) };
});
// The same gale steered: hold a beam reach with the rudder (a simple helmsman). Full sail and three reefs.
out.galeSteered = [0, 3].map((r) => {
  const S = make(30, 2.2); S.boat.reef = r; S.ocean.setWeather({ windSpeed: 19, wave: 3, chop: 2 }); S.run(15);
  let br = 0, n = 0, err = 0, maxRoll = 0;
  S.run(120, () => { const e = twa(S) - 1.5; S.input.rudder = Math.max(-1, Math.min(1, e * 3)); br += S.boat.broaching ? 1 : 0; err += Math.abs(e); maxRoll = Math.max(maxRoll, Math.abs(S.boat.group.rotation.z)); n++; });
  return { reef: r, broachingPct: f(100 * br / n, 0), meanCourseError: f(err / n), maxRoll: f(maxRoll) };
});

// 4. Knockdown on a calm day: a wave on the beam, strength 1 and 1.5, full sail and reefed.
out.knock = [[1, 0], [1.5, 0], [1, 3]].map(([k, r]) => {
  const S = make(30, 2.2); S.boat.reef = r; S.run(40);
  const v0 = S.boat.speed, h0 = S.boat.heading, lx = Math.cos(h0), lz = -Math.sin(h0);
  S.boat.knock(-lx, -lz, k);     // travelling to starboard: hits the port (windward) side
  let peak = 0, tPeak = 0, tUp = -1, vMin = 9, t0 = S.t;
  S.run(20, () => { const a = Math.abs(S.boat.group.rotation.z); if (a > peak) { peak = a; tPeak = S.t - t0; } vMin = Math.min(vMin, S.boat.speed); if (tUp < 0 && S.t - t0 > tPeak + 0.3 && a < 0.35 && peak > 0.5) tUp = S.t - t0; });
  return { strength: k, reef: r, peakRoll: f(peak), atSec: f(tPeak), uprightAgainSec: f(tUp), speedBefore: f(v0), speedMin: f(vMin), speedAfter20s: f(S.boat.speed), slew: f(S.boat.heading - h0), wetAtPeak: S.boat.wetness >= 0 };
});
// 5. Left alone in a gale without the anchor she is blown downwind; on a calm day she stops.
out.drift = [7, 19].map((ws) => { const S = make(30); S.ocean.setWeather({ windSpeed: ws }); S.boat.crewed = false; S.run(30); const p = S.boat.position.clone(); S.run(60); return { wind: ws, driftedIn60s: f(p.distanceTo(S.boat.position), 1) }; });
// 6. Rig fade for the camera: a swimmer beyond the sail from the camera, and one with a clear view.
{ const S = make(30, 0); S.run(5); const B = S.boat, p = B.position;
  const cam = new THREE.Vector3(p.x + 8, 4, p.z + 0.5), tgt = new THREE.Vector3(p.x - 4, 0.3, p.z + 0.5);
  for (let i = 0; i < 60; i++) B.viewFade(cam, tgt, true, h); const hidden = B.rigFade;
  const clear = new THREE.Vector3(p.x + 6, 0.3, p.z - 9); for (let i = 0; i < 60; i++) B.viewFade(cam, clear, true, h); const open = B.rigFade;
  for (let i = 0; i < 60; i++) B.viewFade(cam, tgt, true, h); for (let i = 0; i < 60; i++) B.viewFade(cam, tgt, false, h);
  out.fade = { behindRig: f(hidden), clearView: f(open), atHelm: f(B.rigFade) }; }
out.triangles = make().boat.triangles;
console.log(JSON.stringify(out, null, 1).replace(/\n\s+(?=[-\d"\]])/g, ' '));
