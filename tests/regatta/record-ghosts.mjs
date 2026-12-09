// Records the ghost skippers' runs (agent regatta): each skipper sails her real boat (ocean.js, shipyard.js, the height field
// of the islands for the sea bed) round each course she races, steered by regatta.js skipperHelm (the autopilot rule plus
// her habit) in the prevailing wind, and the run is timed by the same rules as yours (regatta.js createTracker).
//   node --import ./tests/zone/on-index.mjs tests/regatta/record-ghosts.mjs [--write] [--only=course:skipper,...]
// --write saves each run to regatta-ghosts.js as soon as it finishes (runs not recorded this time are kept). Every run must start, round every mark in order and finish, and never touch
// the bottom; the script exits 1 if one does not.
import { writeFileSync } from 'node:fs';
const THREE = await import('three');
const { SHARED } = await import('../../shared.js');
const { createOcean, createBoat } = await import('../../ocean.js');
const { TIERS, tierOf, applyTune, createSailPlan } = await import('../../shipyard.js');
const RG = await import('../../regatta.js');
const { loadField } = await import('../geo/field.mjs');
const { field } = await loadField();
const { COURSES, SKIPPER_BY, REGATTA, courseGeo, createTracker, createRecorder, skipperHelm, markAim, bearingTo } = RG;
const h = 1 / 30, MAX_S = +(process.env.MAXS || 2.5 * 3600), DBG = +(process.env.DBG || 0);
const only = (process.argv.find((a) => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean);

function run(C, sk) {
  const G = courseGeo(C), tier = tierOf(sk.boat);
  const scene = new THREE.Scene(), ocean = createOcean(scene);
  ocean.setWeather({ windDir: REGATTA.windDir, windSpeed: REGATTA.recordWind, wave: 0.6 });
  // start 160 m behind the middle of the line, pointing at it
  const n = G.start.n, sx = G.start.mid[0] - n[0] * 160, sz = G.start.mid[1] - n[1] * 160;
  const boat = createBoat(scene, ocean, { groundAt: field.groundAt, spawn: { x: sx, z: sz, heading: bearingTo(sx, sz, G.start.mid[0], G.start.mid[1]) } });
  applyTune(boat, tier, {});
  const plan = createSailPlan(boat, tier); if (plan) plan.auto = true;
  boat.autoTrim = true;
  const T = createTracker(C, { practice: true }); T.clock = 0; T.phase = 'racing'; T.started = true;   // a flying start: the clock runs from the line
  const me = {}, rec = createRecorder(G.total / 3), wind = { dir: 0, speed: 0 };
  const via = C.via || {};
  let t = 0, raceT = -1, lx = boat.position.x, lz = boat.position.z, minDepth = Infinity, viaI = 0, viaKey = null, legFrom = [sx, sz];
  const draught = TIERS[tier].draught || 1.5;
  for (let step = 0; step < MAX_S / h; step++) {
    t += h; SHARED.time.value = t;
    const W = ocean.windAt(t); wind.dir = W.dir; wind.speed = W.speed;
    ocean.update(t, boat.position);
    // where to steer: via points for this leg first, then the mark's gate (out along it, wider for Celia), then the finish line
    const key = !T.crossed ? 's' : T.next < G.marks.length ? T.next : 'f';
    if (key !== viaKey) { viaKey = key; viaI = 0; legFrom = [boat.position.x, boat.position.z]; }
    const vl = via[key] || [];
    let tgt;
    if (key === 's') tgt = [G.start.mid[0] + n[0] * 40, G.start.mid[1] + n[1] * 40];
    else if (viaI < vl.length) { tgt = vl[viaI]; if (Math.hypot(tgt[0] - boat.position.x, tgt[1] - boat.position.z) < 160) { viaI++; legFrom = [boat.position.x, boat.position.z]; } }
    else if (key === 'f') {   // the finish: line up outside the middle of the line, then sail through it
      const F = G.finish, rx = boat.position.x - F.mid[0], rz = boat.position.z - F.mid[1], out = rx * F.n[0] + rz * F.n[1], lat = Math.abs(rx * F.t[0] + rz * F.t[1]);
      const k = out > 0 && lat > F.len / 2 - 20 ? 60 : -60; tgt = [F.mid[0] + F.n[0] * k, F.mid[1] + F.n[1] * k];
    }
    else {
      tgt = markAim(sk, G.marks[key], boat.position.x, boat.position.z);
    }
    const H = skipperHelm(sk, me, { x: boat.position.x, z: boat.position.z, heading: boat.heading, twa: boat.twa, yawRate: boat.yawRate, speed: boat.speed },
      tgt, { from: legFrom }, wind, t, h);
    if (H.reef != null && boat.reef !== H.reef) boat.reef = H.reef;
    if (plan) plan.dt = h;
    boat.update(h, t, { rudder: H.rudder, trim: 0, crewed: true });
    const x = boat.position.x, z = boat.position.z;
    const ev = T.update(lx, lz, x, z, boat.heading);
    if (ev === 'start') { raceT = 0; T.elapsed = 0; }
    if (raceT >= 0) { raceT += h; T.elapsed = raceT; rec.add(raceT, x, z, boat.heading); minDepth = Math.min(minDepth, -field.groundAt(x, z)); }
    if (ev === 'touch') { T.touched = false; T.penDue = 0; }   // a ghost brushing a mark: no turn (it is a replay)
    lx = x; lz = z;
    if (DBG && step % Math.round(DBG / h) === 0) console.log(`  t ${t.toFixed(0)} at ${x.toFixed(0)},${z.toFixed(0)} hdg ${(boat.heading * 57.3).toFixed(0)} twa ${(boat.twa * 57.3).toFixed(0)} v ${boat.speed.toFixed(2)} key ${key} tgt ${tgt.map((v) => v.toFixed(0))} tack ${me.tack} reef ${boat.reef}`);
    if (ev === 'finish') rec.end(raceT, x, z, boat.heading, boat.speed);
    if (ev === 'finish') return { ok: true, t: Math.round(raceT * 10) / 10, track: rec.track(), minDepth, draught, marks: T.rounded.map((v) => Math.round(v)) };
  }
  return { ok: false, t: raceT, next: T.next, crossed: T.crossed, x: boat.position.x, z: boat.position.z, minDepth };
}

const { GHOSTS } = await import('../../regatta-ghosts.js');
const out = JSON.parse(JSON.stringify(GHOSTS)); let bad = 0;
function save() {
  const body = COURSES.filter((C) => out[C.id]).map((C) => `  ${C.id}: {\n${Object.entries(out[C.id]).map(([k, g]) => `    ${k}: { t: ${g.t}, dt: ${g.dt}, d: [${g.d.join(',')}] },`).join('\n')}\n  },`).join('\n');
  writeFileSync(new URL('../../regatta-ghosts.js', import.meta.url),
    `// Ghost skippers' recorded runs for regatta.js. Generated by tests/regatta/record-ghosts.mjs --write; do not edit by hand.\n// Per course and skipper: t (s, elapsed from the line), dt (s between points), d: [x * 2, z * 2, heading * 100, ...].\nexport const GHOSTS = {\n${body}\n};\n`);
}
for (const C of COURSES) {
  for (const id of C.skippers) {
    if (only.length && !only.includes(`${C.id}:${id}`) && !only.includes(C.id)) continue;
    const sk = SKIPPER_BY[id], t0 = Date.now(), r = run(C, sk);
    const tier = TIERS[tierOf(sk.boat)];
    if (r.ok && r.minDepth > r.draught) {
      (out[C.id] = out[C.id] || {})[id] = { t: r.t, dt: r.track.dt, d: r.track.d };
      if (process.argv.includes('--write')) save();
      console.log(`${C.id.padEnd(10)} ${sk.name.padEnd(18)} ${tier.name.padEnd(20)} ${RG.fmtTime(r.t).padStart(8)}  marks at ${r.marks.map(RG.fmtTime).join(', ')}  shallowest ${r.minDepth.toFixed(1)} m (draught ${r.draught})  ${r.track.d.length / 3} points  (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
    } else { bad++; console.log(`FAIL ${C.id} ${sk.name}: ${JSON.stringify({ ...r, track: undefined })}`); }
  }
}
if (bad) { console.log(`${bad} run(s) failed`); process.exit(1); }
console.log('ALL RUNS FINISHED');
