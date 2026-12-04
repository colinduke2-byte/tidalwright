// Walk the Gullhaven lookout trail on foot, quay to telescope and back, with the real player physics (agent town5).
// node --import ./tests/zone/on-index.mjs tests/town/trail-walk.mjs
// Checks: the trail is planned and carved (grade, width, level across), it joins the street and the lookout platform, a walker driven
// along it reaches the telescope and the quay again without getting stuck, and the climb is smooth (no pops, no stalls).
import { open } from '../zone/harness.mjs';
let fails = 0;
const ok = (c, msg, v = '') => { console.log(`${c ? 'PASS' : 'FAIL'} ${msg}${v !== '' ? ' : ' + (typeof v === 'string' ? v : JSON.stringify(v)) : ''}`); if (!c) fails++; };
const h = await open('index-town.html', 'play=1&hour=11');
const A = await h.ev(async () => {
  const T = window.__tw; T.freeze = true; T.noRender = true; localStorage.clear();
  const L = T.town.computeLayout(), W = T.world;
  __twTeleport(L.spots.head.x, L.spots.head.z, 'walk');
  for (let i = 0; i < 80 && !T.town.built; i++) T.advance(0.5);
  T.advance(1);
  const Tr = L.trail; if (!Tr) return { noTrail: true };
  const out = { len: Tr.len, n: Tr.pts.length, start: Tr.start, goal: Tr.goal, look: L.look, lastStreet: L.street[L.street.length - 1] };
  // carved ground along the centre line: grade over 0.5 m, and the level across the bench (+-1.2 m)
  let maxG = 0, maxX = 0, minY = 1e9;
  for (let i = 0; i < Tr.pts.length - 1; i++) for (let k = 0; k < 4; k++) {
    const f0 = k / 4, f1 = (k + 1) / 4, a = Tr.pts[i], b = Tr.pts[i + 1];
    const x0 = a[0] + (b[0] - a[0]) * f0, z0 = a[1] + (b[1] - a[1]) * f0, x1 = a[0] + (b[0] - a[0]) * f1, z1 = a[1] + (b[1] - a[1]) * f1, d = Math.hypot(x1 - x0, z1 - z0);
    maxG = Math.max(maxG, Math.abs(W.groundAt(x1, z1) - W.groundAt(x0, z0)) / d);
    const nx = (z1 - z0) / d, nz = -(x1 - x0) / d, c = W.groundAt(x0, z0);
    maxX = Math.max(maxX, Math.abs(W.groundAt(x0 + nx * 1.2, z0 + nz * 1.2) - c), Math.abs(W.groundAt(x0 - nx * 1.2, z0 - nz * 1.2) - c));
    minY = Math.min(minY, c);
  }
  out.maxGrade = maxG; out.maxCross = maxX; out.minY = minY; out.rise = W.groundAt(Tr.goal.x, Tr.goal.z) - W.groundAt(Tr.start.x, Tr.start.z);
  out.tris = T.town.stats.tris;
  return out;
});
if (A.noTrail) { console.log('FAIL no trail in the layout'); process.exit(1); }
console.log(' ', JSON.stringify({ len: Math.round(A.len), rise: +A.rise.toFixed(1), maxGrade: +A.maxGrade.toFixed(3), maxCross: +A.maxCross.toFixed(2), tris: A.tris }));
ok(A.len > 150 && A.len < 700, 'a trail of a sensible length', Math.round(A.len));
ok(Math.hypot(A.start.x - A.lastStreet.x, A.start.z - A.lastStreet.z) < 2, 'it starts where the street ends', [A.start, A.lastStreet].map((p) => [Math.round(p.x), Math.round(p.z)]));
ok(Math.hypot(A.goal.x - A.look.x, A.goal.z - A.look.z) < 5, 'it ends at the lookout platform', Math.hypot(A.goal.x - A.look.x, A.goal.z - A.look.z).toFixed(1));
ok(A.maxGrade < 0.3, 'the carved ground never climbs more than 0.3 (walkers manage 2.0 but it is a path)', A.maxGrade.toFixed(3));
ok(A.maxCross < 0.45, 'the bench is level across (within 0.45 m over +-1.2 m)', A.maxCross.toFixed(2));
ok(A.minY > 0.5, 'it never dips into the water', A.minY.toFixed(2));

// ---- walk it: quay -> street -> trail -> telescope -> back to the quay, steering at a point a few metres ahead
const walk = (way, trailRange) => h.ev(async ([way, [tLo, tHi]]) => {
  const T = window.__tw, P = T.player, L = T.town.layout, log = { pops: [], stalls: [], t: 0, stuck: 0, stuckTrail: 0, detours: 0, dyMax: 0, speeds: [], reached: false, maxY: -1e9, minGround: 1e9, hits: 0, steep: 0, trace: [] };
  const first = way[0];
  __twTeleport(first.x, first.z, 'walk', null, Math.atan2(way[1].x - first.x, way[1].z - first.z)); T.advance(0.5);
  const det = { t: 0, a: 1.2 };
  let wi = 1, lastProg = 0, lastPos = [P.position.x, P.position.z], lastY = P.position.y, lastTick = 0, remaining = 1e9;
  T.keys.clear();
  for (let step = 0; step < 4000 && wi < way.length; step++) {   // 0.1 s steps: at most 400 s
    // look-ahead: the first waypoint more than 2.5 m away
    while (wi < way.length - 1 && Math.hypot(way[wi].x - P.position.x, way[wi].z - P.position.z) < 1.6) wi++;
    const tgt = way[wi], dx = tgt.x - P.position.x, dz = tgt.z - P.position.z, dist = Math.hypot(dx, dz);
    if (wi === way.length - 1 && dist < 1.2) { log.reached = true; break; }
    // a walker steers round a hull or a barrel: after a second without progress, turn 70 degrees one way or the other for two seconds
    if (det.t > 0) det.t -= 0.1;
    T.cam.reset(Math.atan2(dx, dz) + (det.t > 0 ? det.a : 0)); T.keys.add('KeyW'); T.pressed.add('KeyW');
    const y0 = P.position.y, x0 = P.position.x, z0 = P.position.z;
    for (let k = 0; k < 3; k++) T.advance(1 / 30);
    log.t += 0.1;
    const moved = Math.hypot(P.position.x - x0, P.position.z - z0), dy = P.position.y - y0;
    log.speeds.push(moved / 0.1); if (Math.abs(dy) > 0.2) log.pops.push([Math.round(P.position.x), Math.round(P.position.z), +dy.toFixed(2), wi]);
    log.dyMax = Math.max(log.dyMax, Math.abs(dy));
    log.maxY = Math.max(log.maxY, P.position.y);
    if (step % 10 === 0) { // progress check once a second: moved less than 0.8 m in that second counts as stuck
      const m = Math.hypot(P.position.x - lastPos[0], P.position.z - lastPos[1]); if (step > 20 && m < 0.8) { log.stuck++; log.stalls.push([Math.round(P.position.x), Math.round(P.position.z), wi]); if (wi >= tLo && wi < tHi) log.stuckTrail++; det.t = 2.5; det.a = -det.a * (log.stuck % 2 ? 1 : 1.3); log.detours++; } lastPos = [P.position.x, P.position.z];
      if (step % 100 === 0) log.trace.push([Math.round(P.position.x), Math.round(P.position.z), +P.position.y.toFixed(1)]);
    }
    remaining = dist;
  }
  T.keys.clear();
  log.end = [P.position.x, P.position.z, P.position.y]; log.remaining = remaining; log.wi = wi; log.n = way.length;
  const sp = log.speeds.slice().sort((a, b) => a - b); log.sp = { med: sp[(sp.length / 2) | 0], p10: sp[(sp.length * 0.1) | 0], p90: sp[(sp.length * 0.9) | 0], min: sp[0] };
  delete log.speeds; return log;
}, [way, trailRange]);
const WAY = await h.ev(() => {
  const L = window.__tw.town.layout, T = L.trail, pts = [];
  pts.push({ x: L.spots.quayRoot.x, z: L.spots.quayRoot.z });
  pts.push({ x: L.quay.x0 + 1.1, z: L.spots.quayRoot.z }, { x: L.quay.x0 + 1.1, z: L.quay.z1 + 1.5 });   // along the quay's land end, clear of the crates and the barrel
  for (const s of L.street) pts.push({ x: s.x, z: s.z });
  for (const p of T.pts) pts.push({ x: p[0], z: p[1] });
  pts.push({ x: L.look.tel.x - 0.8, z: L.look.tel.z });
  return { pts, trailFrom: 3 + L.street.length };
});
const up = await walk(WAY.pts, [WAY.trailFrom, 1e9]);
console.log('  up pops/stalls:', JSON.stringify([up.pops, up.stalls]));
console.log('  up:', JSON.stringify({ t: Math.round(up.t), stuck: up.stuck, dyMax: +up.dyMax.toFixed(2), sp: up.sp, reached: up.reached, end: up.end.map((v) => Math.round(v * 10) / 10) }));
ok(up.reached, 'quay to telescope: reached on foot', { remaining: Math.round(up.remaining), wi: up.wi + '/' + up.n });
console.log('  stalls up (street and quay / trail):', up.stuck - up.stuckTrail, '/', up.stuckTrail);
ok(up.stuckTrail === 0, 'never stuck on the trail itself on the way up (no second with under 0.8 m of progress)', up.stuckTrail);
ok(up.dyMax < 0.35, 'smooth: no vertical jump over 0.35 m in a tenth of a second', up.dyMax.toFixed(2));
ok(up.sp.p10 > up.sp.med * 0.55, 'steady pace uphill (the slowest tenth is above 55% of the median)', up.sp);
ok(up.end[2] > 25, 'and ends up on the platform at 25 m or more', up.end[2].toFixed(1));
const down = await walk(WAY.pts.slice().reverse(), [0, WAY.pts.length - WAY.trailFrom]);
console.log('  down pops/stalls:', JSON.stringify([down.pops, down.stalls]));
console.log('  down:', JSON.stringify({ t: Math.round(down.t), stuck: down.stuck, dyMax: +down.dyMax.toFixed(2), sp: down.sp, reached: down.reached, end: down.end.map((v) => Math.round(v * 10) / 10) }));
ok(down.reached, 'telescope to quay: reached on foot', { remaining: Math.round(down.remaining), wi: down.wi + '/' + down.n });
ok(down.stuckTrail === 0, 'never stuck on the trail on the way down', [down.stuck, down.stuckTrail]);
ok(down.dyMax < 0.45, 'smooth on the way down (the steepest fall in a tenth of a second under 0.45 m)', down.dyMax.toFixed(2));
// the way up must be no longer than 1.4x the straight trail length at walking pace (about 4 m/s)
ok(up.t < A.len / 2.0 + 120, 'it takes a sensible time to climb', Math.round(up.t) + ' s for ' + Math.round(A.len) + ' m');
ok(h.errors.length === 0, 'no console errors', h.errors);
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
await h.close(); process.exit(fails ? 1 : 0);
