// Docking physics (node): the lines and fenders of docking.js at several frame rates, swell heights and tides, for every boat tier.
//   node --import ./tests/zone/on-index.mjs tests/dock/physics.mjs [--verbose]
// A moored boat is stepped against a synthetic sea (two swell trains, a slow tide, a wind off or on the dock). Checked:
// nothing explodes or jitters, her side never passes the face, the lines never stretch far, she stays at her berth,
// the result does not depend on the frame rate, a boat that starts inside the face is eased out, and casting off works.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const { DOCK, hullFor, dockBerths, fitBerth, makeFast, stepMooring, letGo, quaySpec, shoreDockSpec, homeDockSpec } = await import('../../docking.js');
const { TIERS } = await import('../../shipyard.js');
const { RIG } = await import('../../ship.js');
const THREE = await import('three');
// the boats that lie alongside: docking.js refuses the barque any berth (she anchors off, barque.js NO_MOOR), so she is not moored here
const MOORS = TIERS.map((t, i) => i).filter((i) => !RIG[i].barque);
const verbose = process.argv.includes('--verbose');
let fails = 0, checks = 0;
const ok = (name, cond, detail = '') => { checks++; if (!cond) fails++; if (!cond || verbose) console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${detail ? '  ' + detail : ''}`); };

// The docks: a long quay along +z with the water on both sides, and a jetty with a short head. The seabed is 4 m down.
const deep = () => -4;
const quay = dockBerths(quaySpec({ root: { x: 0, z: 0 }, dv: [0, 1], len: 30, y: 1.35 }), deep);
const jetty = dockBerths(shoreDockSpec('t', 'test jetty', { x0: 40, z0: 0, dx: 1, dz: 0, len: 16, w: 2.2, head: 3.4, headW: 4.2, y: 1.1 }), deep);
const home = dockBerths(homeDockSpec({ x: 0.5, zroot: -24, zend: -51, y: 1.15 }, { y: 1.21 }), deep);
ok('berths: the quay has two, the jetty two, the home jetty two', quay.length === 2 && jetty.length === 2 && home.length === 2, `${quay.length} ${jetty.length} ${home.length}`);
ok('every berth has a side, cleats and fender places', [...quay, ...jetty, ...home].every((b) => b.cleats.length >= 2 && Math.abs(Math.hypot(b.nx, b.nz) - 1) < 1e-9 && b.a1 - b.a0 >= DOCK.minBear && Array.isArray(b.fenders)));

// The sea: height h (m) of two swell trains plus a tide, its slope, and what ocean.js would make of it (heave, roll, pitch).
function sea(H, tide) {
  const tr = [{ a: 0.5 * H * 0.7, kx: 0.16, kz: 0.09, w: 1.25 }, { a: 0.5 * H * 0.3, kx: -0.07, kz: 0.33, w: 1.9 }];
  return (x, z, t) => {
    let h = tide ? 1.15 * Math.sin(t * TAU_ / 160) : 0, sx = 0, sz = 0;
    for (const q of tr) { const ph = q.kx * x + q.kz * z - q.w * t; h += q.a * Math.sin(ph); sx += q.a * q.kx * Math.cos(ph); sz += q.a * q.kz * Math.cos(ph); }
    return { h, sx, sz };
  };
}
const TAU_ = Math.PI * 2;

/** Moor tier `tier` at berth B and run `secs` seconds. dtOf(n) is the frame time of frame n. */
function run({ tier, B, H = 0, tide = false, wind = [0, 0], dtOf, secs = 120, off = 0.8, skew = 0.15, along = 0.6, face = 1, inside = false, cast = 0, hitchAt = -1 }) {
  const hull = hullFor(tier), S = sea(H, tide);
  const th0 = Math.atan2(B.ax * face, B.az * face) + skew;
  const d = inside ? hull.bmax - 0.6 : hull.bmax + off, a = (B.a0 + B.a1) / 2 + along;
  const cx = B.ox + B.ax * a + B.nx * d, cz = B.oz + B.az * a + B.nz * d;
  const pose = { x: cx - Math.sin(th0) * hull.zm, z: cz - Math.cos(th0) * hull.zm, heading: th0, vx: -B.nx * 0.4, vz: -B.nz * 0.4, w: 0 };
  const fit = { ...fitBerth(B, hull, pose.x, pose.z, pose.heading) };
  const M = makeFast(B, hull, fit, pose, { y: 0 });
  const out = { M, fit, okFit: fit.ok, nan: false, lowGap: Infinity, drawnGap: Infinity, maxStretch: 0, maxSpeed: 0, maxOff: 0, maxAlong: 0, maxYaw: 0, minPenStep: 0, penUp: false, surge: 0, n: 0, endSpeed: 0, slack: 0, taut: 0, castGap: 0, sq: 0, sqMax: 0 };
  let t = 0, heave = 0, roll = 0, pitch = 0, pen0 = M.pen, casted = false, gapAtCast = 0;
  for (let n = 0; t < secs; n++) {
    let dt = dtOf(n); if (n === hitchAt) dt = 0.25;
    t += dt;
    const s = S(M.x, M.z, t), fx = Math.sin(M.th), fz = Math.cos(M.th);
    // heave, roll and pitch follow the surface with a short lag, as the boat's springs do
    const k = Math.min(1, dt * 4);
    heave += (s.h - heave) * k; roll += (Math.atan((s.sx * fz - s.sz * fx)) * 1.3 - roll) * k; pitch += (Math.atan(s.sx * fx + s.sz * fz) * 1.5 - pitch) * k;
    const g = -9.81 * DOCK.swell; let ax = g * s.sx, az = g * s.sz; const al = Math.hypot(ax, az); if (al > DOCK.swellMax) { ax *= DOCK.swellMax / al; az *= DOCK.swellMax / al; }
    const wk = DOCK.wind * Math.min(Math.hypot(wind[0], wind[1]), DOCK.windMax);
    if (cast && !casted && t >= cast) { casted = true; gapAtCast = M.minGap; letGo(M); }
    stepMooring(M, dt, { ax: ax + wk * wind[0], az: az + wk * wind[1], y: heave, roll, pitch });
    if (![M.x, M.z, M.th, M.vx, M.vz, M.w].every(Number.isFinite)) { out.nan = true; break; }
    if (M.pen > pen0 + 1e-12) out.penUp = true; pen0 = M.pen;
    out.lowGap = Math.min(out.lowGap, M.minGap + M.pen);               // clearance beyond what she began with
    if (M.phase !== 'gone') out.drawnGap = Math.min(out.drawnGap, drawnGap(M, roll, pitch) + M.pen);
    out.maxSpeed = Math.max(out.maxSpeed, Math.hypot(M.vx, M.vz));
    if (casted) { out.castGap = M.minGap - gapAtCast; continue; }
    if (t > 12) {
      for (const L of M.lines) { out.maxStretch = Math.max(out.maxStretch, (L.hlen - L.paid) / L.paid); if (L.hlen > L.paid) out.taut++; else out.slack++; }
      const da = (M.x - M.xN) * B.ax + (M.z - M.zN) * B.az, dn = (M.x - M.xN) * B.nx + (M.z - M.zN) * B.nz;
      out.maxAlong = Math.max(out.maxAlong, Math.abs(da)); out.maxOff = Math.max(out.maxOff, Math.abs(dn)); out.maxYaw = Math.max(out.maxYaw, Math.abs(M.th - M.thN));
      out.surge += da * da; out.n++;
      for (const f of M.fend) { out.sq += f.c / hull.D; out.sqMax = Math.max(out.sqMax, f.c / hull.D); }
    }
  }
  out.surge = Math.sqrt(out.surge / Math.max(1, out.n)); out.sq /= Math.max(1, out.n * M.fend.length);
  out.endSpeed = Math.hypot(M.vx, M.vz) + Math.abs(M.w);
  out.end = { da: (M.x - M.xN) * B.ax + (M.z - M.zN) * B.az, dn: (M.x - M.xN) * B.nx + (M.z - M.zN) * B.nz, dth: M.th - M.thN };
  return out;
}
// Her side as ocean.js draws her, worked out here on its own with three.js: the group turned (-pitch, heading, roll) in the
// order YXZ about her origin, every station at five heights, and the least distance from the face of the points that lie
// where the face is. The hard rule must hold on this, not only on docking.js's own sums.
const _m = new THREE.Matrix4(), _e = new THREE.Euler(), _v = new THREE.Vector3();
function drawnGap(M, roll, pitch) {
  const H = M.hull, B = M.berth;
  _m.makeRotationFromEuler(_e.set(-pitch, M.th, roll, 'YXZ')).setPosition(M.x - Math.sin(M.th) * H.zm, 0, M.z - Math.cos(M.th) * H.zm);
  let g = Infinity;
  for (let j = 0; j < H.n; j++) for (let k = 1; k <= 5; k++) {
    _v.set(M.side * H.b[j] * Math.pow(0.2 * k, H.p[j]), H.k[j] + (H.s[j] - H.k[j]) * 0.2 * k, H.z[j]).applyMatrix4(_m);
    const a = (_v.x - B.ox) * B.ax + (_v.z - B.oz) * B.az; if (a < B.f0 || a > B.f1) continue;
    const d = (_v.x - B.ox) * B.nx + (_v.z - B.oz) * B.nz; if (d < g) g = d;
  }
  return g;
}
const fixed = (fps) => () => 1 / fps;
let seed = 7; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
const ragged = () => 1 / 144 + rnd() * (0.05 - 1 / 144);   // every frame a different length, 7 to 50 ms
const RATES = [['20 fps', fixed(20)], ['30 fps', fixed(30)], ['60 fps', fixed(60)], ['144 fps', fixed(144)], ['ragged', ragged]];
const SWELLS = [0, 0.4, 1.2, 2.5];
const f3 = (x) => x.toFixed(3);

// 1. Every tier, every swell, every frame rate, at the quay and at the jetty head.
const rows = [];
for (const tier of MOORS) for (const [bn, B] of [['quay', quay[1]], ['jetty', jetty[0]], ['home west', home[0]]]) {
  for (const H of SWELLS) {
    const res = RATES.map(([, dtOf]) => run({ tier, B, H, dtOf, tide: H === 1.2, face: tier % 2 ? -1 : 1 }));
    const tag = `${TIERS[tier].name} at the ${bn}, swell ${H} m`;
    const worst = (k) => Math.max(...res.map((r) => r[k])), least = (k) => Math.min(...res.map((r) => r[k]));
    ok(`${tag}: could be thrown a line`, res.every((r) => r.okFit));
    ok(`${tag}: finite`, res.every((r) => !r.nan));
    ok(`${tag}: her side never passes the face`, least('lowGap') >= DOCK.hull.clear - 1e-9, `least clearance ${f3(least('lowGap'))} m`);
    ok(`${tag}: her side as drawn (heel, pitch, skew) never passes the face`, least('drawnGap') >= DOCK.hull.clear - 1e-9, `least clearance ${f3(least('drawnGap'))} m`);
    ok(`${tag}: lines stretch under 10%`, worst('maxStretch') < 0.10, `${(worst('maxStretch') * 100).toFixed(1)}%`);
    ok(`${tag}: never fast`, worst('maxSpeed') < 2.0, `${f3(worst('maxSpeed'))} m/s`);
    ok(`${tag}: stays at her berth`, worst('maxAlong') < 0.9 + 0.35 * H && worst('maxOff') < 0.5 + 0.3 * H && worst('maxYaw') < 0.25, `along ${f3(worst('maxAlong'))} m, off ${f3(worst('maxOff'))} m, yaw ${f3(worst('maxYaw'))} rad`);
    if (H === 0) {
      ok(`${tag}: at rest in a calm (no jitter)`, worst('endSpeed') < 1e-3, `${worst('endSpeed').toExponential(1)} m/s`);
      const e0 = res[0].end; ok(`${tag}: the same berth at every frame rate`, res.every((r) => Math.abs(r.end.da - e0.da) < 0.02 && Math.abs(r.end.dn - e0.dn) < 0.01 && Math.abs(r.end.dth - e0.dth) < 0.01),
        res.map((r) => `${f3(r.end.da)}/${f3(r.end.dn)}/${f3(r.end.dth)}`).join(' '));
      ok(`${tag}: fenders squeezed at rest, not flat`, res[0].sq > 0.03 && res[0].sq < 0.5, `${(res[0].sq * 100).toFixed(0)}%`);
    } else {
      const s = res.map((r) => r.surge), mean = s.reduce((a, b) => a + b, 0) / s.length;
      ok(`${tag}: the same surge at every frame rate`, Math.max(...s) - Math.min(...s) < 0.03 + 0.2 * mean, s.map(f3).join(' '));
    }
    rows.push([TIERS[tier].name, bn, H, f3(least('lowGap')), (worst('maxStretch') * 100).toFixed(1), f3(worst('maxAlong')), f3(worst('maxOff')), f3(worst('maxYaw')), f3(worst('maxSpeed')), (res[1].sq * 100).toFixed(0), (worst('sqMax') * 100).toFixed(0), res[1].slack, res[1].taut]);
  }
}
// 2. Wind: a gale on the dock, a gale off the dock, a gale along it.
for (const tier of MOORS) for (const [wn, w] of [['on the dock', [-25, 0]], ['off the dock', [25, 0]], ['along the dock', [0, 25]]]) {
  const B = quay[1], r = run({ tier, B, H: 1.2, wind: [w[0] * B.nx + w[1] * B.ax, w[0] * B.nz + w[1] * B.az], dtOf: fixed(30) });
  ok(`${TIERS[tier].name}, a gale ${wn}: holds`, !r.nan && r.lowGap >= DOCK.hull.clear - 1e-9 && r.maxStretch < 0.3 && r.maxOff < 2.5 && r.maxAlong < 2.5 && r.maxSpeed < 2.5, `clearance ${f3(r.lowGap)} m, stretch ${(r.maxStretch * 100).toFixed(0)}%, off ${f3(r.maxOff)} m, along ${f3(r.maxAlong)} m`);
}
// 3. A boat that starts with her side inside the face is eased out, never pushed further in, and never fast.
for (const tier of MOORS) for (const [rn, dtOf] of RATES) {
  const r = run({ tier, B: quay[0], H: 0.4, dtOf, inside: true, secs: 40 });
  ok(`${TIERS[tier].name} thrown a line from inside the face (${rn}): eased out`, !r.nan && r.M.pen === 0 && !r.penUp && r.lowGap >= DOCK.hull.clear - 1e-9 && r.maxSpeed < 1.6, `pen ${f3(r.M.pen)}, speed ${f3(r.maxSpeed)} m/s`);
}
// 4. A long frame (a hitch of a quarter of a second) in a big swell.
for (const tier of MOORS) { const r = run({ tier, B: jetty[1], H: 2.5, dtOf: fixed(60), hitchAt: 1500, secs: 60 }); ok(`${TIERS[tier].name}: a quarter second hitch in a 2.5 m swell`, !r.nan && r.lowGap >= DOCK.hull.clear - 1e-9 && r.maxSpeed < 2.5, `speed ${f3(r.maxSpeed)}`); }
// 5. Casting off: she drifts clear on the shove.
for (const tier of MOORS) { const r = run({ tier, B: quay[1], H: 0.4, dtOf: fixed(30), cast: 30, secs: 30 + DOCK.cast.time }); ok(`${TIERS[tier].name}: cast off, she drifts clear`, !r.nan && r.M.phase === 'adrift' && r.castGap > 0.4 && r.castGap < 4, `${f3(r.castGap)} m in ${DOCK.cast.time} s`); }
// 6. The lines work one way only: slack when she lies in, taut when she is drawn off.
{ const r = run({ tier: 0, B: quay[1], H: 2.5, dtOf: fixed(30) }), c = run({ tier: 0, B: quay[1], H: 0, dtOf: fixed(30) });
  ok('in a calm every line is taut; in a 2.5 m swell they go slack and come taut', c.slack === 0 && r.slack > 50 && r.taut > 50, `calm ${c.slack} slack; swell ${r.slack} slack samples, ${r.taut} taut`); }

console.log('boat, berth, swell m | least clearance m | most stretch % | most along m | off m | yaw rad | speed m/s | mean squeeze % | most squeeze % | slack/taut samples (30 fps)');
for (const r of rows) if (verbose || r[2] === 0 || r[2] === 2.5) console.log('  ' + r.slice(0, 3).join(', ').padEnd(40) + r.slice(3).join('  '));
console.log(`${checks - fails} of ${checks} checks passed.`);
process.exit(fails ? 1 : 0);
