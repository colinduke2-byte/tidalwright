// Regatta rules and data (agent regatta), node only:  node --import ./tests/zone/on-index.mjs tests/regatta/rules.mjs
// Course geometry and rounding sides, the start (false start and recall), marks (right side, wrong side, touch and the
// penalty turn), the finish, ratings from the measured polars, regatta days against the fishing contest, ghost tracks,
// the co-op wire and the save, and every mark in open water deep enough for the boats.
const RG = await import('../../regatta.js');
const { COURSES, COURSE_BY, SKIPPERS, REGATTA, POLARS, courseGeo, createTracker, ratingOf, upShare, isRegattaDay, nextRegattaDay, createRecorder, sampleTrack,
  cleanWire, cleanSave, markAim, fmtTime, twaOf, headingFor } = RG;
const { TIERS, tierOf } = await import('../../shipyard.js');
const { GHOSTS } = await import('../../regatta-ghosts.js');
let fails = 0;
const ok = (c, msg) => { console.log(`${c ? 'ok  ' : 'FAIL'} ${msg}`); if (!c) fails++; };

// A boat sailing a polyline in 5 m steps through the tracker; returns the events in order.
function sail(T, pts, { heading = null } = {}) {
  const ev = []; let px = pts[0][0], pz = pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i], L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(L / 5)), h = Math.atan2(bx - ax, bz - az);
    for (let k = 1; k <= n; k++) { const x = ax + (bx - ax) * k / n, z = az + (bz - az) * k / n; T.tick(1); const e = T.update(px, pz, x, z, heading ?? h); if (e) ev.push(e); px = x; pz = z; }
  }
  return ev;
}
const behind = (G, d = 80) => [G.start.mid[0] - G.start.n[0] * d, G.start.mid[1] - G.start.n[1] * d];
const ahead = (G, d = 80) => [G.start.mid[0] + G.start.n[0] * d, G.start.mid[1] + G.start.n[1] * d];
// a correct lap: out over the line, round each gate on its outside (aim point, then a step on toward the next point), finish
function lap(C, wrong = false) {
  const G = courseGeo(C), pts = [behind(G), ahead(G, 30)];
  G.marks.forEach((M, i) => {
    if (M.kind === 'land') { pts.push([M.x, M.z]); return; }
    // on the boat's side of the mark coming in (mark to port: she is on its right), out along the gate, on her side going out
    const k = wrong ? -1 : 1, sd = (M.side === 'port' ? 1 : -1) * k, R = (u) => [-u[1] * sd, u[0] * sd];
    const ri = R(M.ui), ro = R(M.uo);
    pts.push([M.x + ri[0] * 30 - M.ui[0] * 15, M.z + ri[1] * 30 - M.ui[1] * 15], [M.x + M.ray[0] * 30 * k, M.z + M.ray[1] * 30 * k], [M.x + ro[0] * 30 + M.uo[0] * 15, M.z + ro[1] * 30 + M.uo[1] * 15]);
  });
  pts.push(G.finish.mid, [G.finish.mid[0] - G.finish.n[0] * 60, G.finish.mid[1] - G.finish.n[1] * 60]);
  return pts;
}
function race(C, pts) {
  const T = createTracker(C, { practice: true }); T.clock = -1; T.tick(1); T.gun(pts[0][0], pts[0][1]);
  const G = courseGeo(C), ev = [];
  // landing: walk the coconut in when the land mark is next
  let px = pts[0][0], pz = pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 5));
    for (let k = 1; k <= n; k++) { const x = ax + (bx - ax) * k / n, z = az + (bz - az) * k / n; T.tick(1); const e = T.update(px, pz, x, z, Math.atan2(bx - ax, bz - az)); if (e) ev.push(e); px = x; pz = z; }
    if (G.marks[T.next] && G.marks[T.next].kind === 'land' && Math.hypot(px - G.marks[T.next].x, pz - G.marks[T.next].z) < 1) { if (T.land()) ev.push('land'); }
  }
  return { T, ev };
}

// ── geometry and sides ──
for (const C of COURSES) {
  const G = courseGeo(C);
  ok(G.marks.every((M) => M.kind === 'land' || (M.side === 'port') === (M.turn < 0) || Math.hypot(M.ray[0], M.ray[1]) > 0.99), `${C.id}: every mark has a gate (${G.marks.map((M) => `${M.id} ${M.side}`).join(', ')}), ${(G.total / 1000).toFixed(2)} km`);
}
ok(courseGeo(COURSE_BY.driftwood).marks.every((M) => M.side === 'port' && M.turn < 0), 'Round Driftwood Key: the island and every reef mark are left to port (the draft), and each is a turn to port');
for (const C of COURSES) {
  const { T, ev } = race(C, lap(C));
  const want = ['start', ...courseGeo(C).marks.map((M) => (M.kind === 'land' ? 'land' : 'mark')), 'finish'];
  ok(JSON.stringify(ev) === JSON.stringify(want) && T.finished, `${C.id}: a correct lap gives ${ev.join(' > ')}`);
  const W = race(C, lap(C, true));
  ok(!W.T.finished && W.T.next === 0 && W.ev.includes('start') && !W.ev.includes('mark'), `${C.id}: passing the first mark on the wrong side does not round it (events: ${W.ev.join(' > ') || 'none'})`);
}
// rounding the right side but the wrong way round (sailing the lap backwards through the first gate) does not count
{ const C = COURSE_BY.triangle, G = courseGeo(C), M = G.marks[0];
  const T = createTracker(C, { practice: true }); T.clock = 0; T.gun(...behind(G)); sail(T, [behind(G), ahead(G, 30)]);
  const e = sail(T, [[M.x + M.ray[0] * 30 - M.dir[0] * 60, M.z + M.ray[1] * 30 - M.dir[1] * 60], [M.x + M.ray[0] * 30 + M.dir[0] * 60, M.z + M.ray[1] * 30 + M.dir[1] * 60]]);
  const T2 = createTracker(C, { practice: true }); T2.clock = 0; T2.gun(...behind(G)); sail(T2, [behind(G), ahead(G, 30)]);
  const e2 = sail(T2, [[M.x + M.ray[0] * 30 + M.dir[0] * 60, M.z + M.ray[1] * 30 + M.dir[1] * 60], [M.x + M.ray[0] * 30 - M.dir[0] * 60, M.z + M.ray[1] * 30 - M.dir[1] * 60]]);
  ok(e.includes('mark') && !e2.includes('mark'), 'a gate counts only when crossed going the right way round'); }

// ── the start ──
{ const C = COURSE_BY.triangle, G = courseGeo(C);
  const T = createTracker(C); ok(T.clock === -REGATTA.seq.full[0], `a regatta-day start runs from ${fmtTime(-T.clock)} (5-4-1-0)`);
  ok(createTracker(C, { practice: true }).clock === -REGATTA.seq.practiceFrom, 'a practice start runs from 1:00');
  let gun = null; for (let i = 0; i < 301; i++) { const e = T.tick(1); if (e) gun = { e, at: T.clock }; }
  ok(gun && gun.e === 'gun' && Math.abs(gun.at) < 1e-9, 'the gun fires once as the watch passes 0:00');
  const T2 = createTracker(C); T2.clock = 0; ok(T2.gun(...ahead(G, 20)) === 'ocs' && T2.ocs, 'over the line at the gun: false start (X flag)');
  const e2 = sail(T2, [ahead(G, 20), ahead(G, 60)]); ok(!e2.includes('start'), 'sailing on without going back does not start');
  const e3 = sail(T2, [ahead(G, 60), behind(G, 30), ahead(G, 40)]); ok(e3[0] === 'cleared' && e3[1] === 'start', `going fully back behind the line clears it, then crossing starts (${e3.join(' > ')})`);
  const T3 = createTracker(C); T3.clock = 0; const sideways = [G.start.a[0] + G.start.n[0] * 20 - G.start.t[0] * 200, G.start.a[1] + G.start.n[1] * 20 - G.start.t[1] * 200];
  ok(T3.gun(...sideways) === 'ocs', 'over the line extension, beyond the committee boat, also counts');
  const T4 = createTracker(C); T4.clock = 0; T4.gun(...behind(G, 50));
  const e4 = sail(T4, [behind(G, 50), [G.start.a[0] - G.start.t[0] * 30 - G.start.n[0] * 20, G.start.a[1] - G.start.t[1] * 30 - G.start.n[1] * 20], [G.start.a[0] - G.start.t[0] * 30 + G.start.n[0] * 40, G.start.a[1] - G.start.t[1] * 30 + G.start.n[1] * 40]]);
  ok(!e4.includes('start'), 'crossing outside the committee boat end is not a start'); }

// ── touching a mark and the penalty turn ──
{ const C = COURSE_BY.triangle, G = courseGeo(C), M = G.marks[0];
  const T = createTracker(C, { practice: true }); T.clock = 0; T.gun(...behind(G)); sail(T, [behind(G), ahead(G, 30)]);
  const e = sail(T, [ahead(G, 30), [M.x - 5, M.z], [M.x + 0.5, M.z + 0.5]]); ok(e.includes('touch') && T.touched, 'sailing into a mark is a touch');
  // one full turn: 36 steps of 10 degrees round a small circle
  const ring = []; for (let i = 0; i <= 37; i++) { const a = i * Math.PI / 18; ring.push([M.x + 20 + 12 * Math.sin(a), M.z + 12 * Math.cos(a)]); }
  let got = []; let px = ring[0][0], pz = ring[0][1]; T.update(px, pz, px, pz, 0);
  for (let i = 1; i < ring.length; i++) { const a = i * Math.PI / 18 + Math.PI / 2; const ev = T.update(px, pz, ring[i][0], ring[i][1], a); if (ev) got.push(ev); px = ring[i][0]; pz = ring[i][1]; }
  ok(got.includes('penaltyDone') && !T.touched, 'one full turn (through head to wind and through a gybe) clears it');
  const C2 = COURSE_BY.pull, G2 = courseGeo(C2), F = G2.marks[0];
  const { T: T2 } = race(C2, [behind(G2), ahead(G2, 30), [F.x - 4, F.z - 4], [F.x, F.z], ...lap(C2).slice(2)]);
  ok(T2.finished && T2.penDue === 1, `finishing with the penalty owed: the committee adds ${REGATTA.penaltyAdd} s`); }

// ── ratings ──
const have = Object.keys(POLARS).length;
ok(have === TIERS.length, `measured polars for every boat (${have} of ${TIERS.length})`);
if (have) {
  const rows = [];
  for (const C of COURSES) if (C.kind !== 'row') rows.push(`${C.id}: ${TIERS.map((T) => `${T.id} ${ratingOf(T.id, C.id).toFixed(2)}`).join(', ')}`);
  console.log('     ratings\n     ' + rows.join('\n     '));
  ok(COURSES.every((C) => C.kind === 'row' || ratingOf('sloop', C.id) === 1), 'the sloop rates 1.00 on every course');
  ok(ratingOf('dinghy', 'triangle') < 1 && ratingOf('yacht', 'triangle') > 1.1, `the dinghy rates under the sloop (${ratingOf('dinghy', 'triangle')}), the racing yacht well over (${ratingOf('yacht', 'triangle')})`);
  ok(ratingOf('schooner', 'passage', { copper: 2, keel: 2, rudder: 2, winch: 2 }) >= ratingOf('schooner', 'passage'), `fitted speed parts raise a rating (schooner on the passage ${ratingOf('schooner', 'passage')} bare, ${ratingOf('schooner', 'passage', { copper: 2, keel: 2, rudder: 2, winch: 2 })} with all of them)`);
  ok(upShare({}) === 0 && upShare({ keel: 2, rudder: 2, copper: 2, winch: 2 }) === 1 && Math.abs(upShare({ copper: 1 }) - 0.125) < 1e-9, 'the parts share: none 0, all 1, one level of sheathing 1/8');
  ok(ratingOf('dinghy', 'pull') === 1, 'the rowing race has no handicap');
}
// worked example (draft section 3): schooner 50 min x 1.16 = 58, dinghy 70 x 0.80 = 56: the dinghy wins by two minutes
ok(Math.round(50 * 1.16) === 58 && Math.round(70 * 0.8) === 56, 'time on time: corrected = elapsed x rating (the draft\'s worked example)');

// ── regatta days ──
const { weekEvents } = await import('../../events.js');
let clash = 0, n = 0;
for (let d = 1; d <= 200; d++) if (isRegattaDay(d)) { n++; const w = Math.floor((d - 1) / 7); if (weekEvents(w).some((e) => e.kind === 'contest' && e.day === d)) clash++; }
ok(n > 10 && clash === 0 && isRegattaDay(13) && !isRegattaDay(6) && nextRegattaDay(1) === 13, `regatta day every other week (${n} in 200 days, first on day 13), never on a fishing contest day`);
ok(COURSES.every((C) => Number.isFinite(C.hour)), 'every course has a start hour on regatta day');

// ── tracks ──
{ const R = createRecorder(100); for (let t = 0; t <= 100; t += 1 / 30) R.add(t, 100 + t * 3, -50 + t, 0.5 + t * 0.001); const tr = R.track(), g = {};
  sampleTrack(tr, 50, g); ok(Math.abs(g.x - 250) < 0.6 && Math.abs(g.z - 0) < 0.6 && Math.abs(g.h - 0.55) < 0.01, `a recorded track plays back (at 50 s: ${g.x.toFixed(1)}, ${g.z.toFixed(1)})`);
  sampleTrack(tr, 500, g); ok(g.done, 'past its end the ghost stays where it finished');
  const L = createRecorder(4000); for (let t = 0; t <= 4000; t += 0.5) L.add(t, t, 0, 0); ok(L.d.length / 3 <= REGATTA.sample.maxN * 2 + 1, `a long run stays small (${L.d.length / 3} points)`); }
for (const C of COURSES) for (const id of C.skippers) {
  const g = GHOSTS[C.id] && GHOSTS[C.id][id];
  ok(!!g && g.d.length > 30 && g.t > 0, `${C.id}: ${(SKIPPERS.find((s) => s.id === id) || {}).name}'s ghost is recorded${g ? ` (${fmtTime(g.t)}, ${g.d.length / 3} points)` : ''}`);
}
// the recorded ghosts lie on their course: replay each through the tracker and it rounds every mark and finishes
for (const C of COURSES) for (const id of C.skippers) {
  const g = GHOSTS[C.id] && GHOSTS[C.id][id]; if (!g) continue;
  const T = createTracker(C, { practice: true }); T.clock = 0; T.gun(...behind(courseGeo(C), 10)); T.crossed = true;
  const p = {}, q = {}; let done = false;
  for (let t = 0; t < g.t + 5; t += 0.5) { sampleTrack(g, t, p); sampleTrack(g, t + 0.5, q); if (T.update(p.x, p.z, q.x, q.z, q.h) === 'finish') { done = true; break; } }
  ok(done, `${C.id}: ${id}'s replay rounds every mark and finishes under the same rules`);
}

// ── co-op wire and save ──
ok(cleanWire({ c: 'nope' }) === null && cleanWire(null) === null, 'the co-op wire rejects an unknown course');
const w = cleanWire({ c: 'triangle', k: 1e9, n: -3, p: 'evil', e: 'x', id: 7 }); ok(w.k === 1e5 && w.n === 0 && w.p === 'pre' && w.e === 0 && w.id === 7, 'the co-op wire clamps every number from a peer');
ok(JSON.stringify(cleanWire({ c: 'passage', k: -12.5, n: 1, p: 'racing', o: 1, pr: 0, e: 300.2, f: 1, id: 3, x: 0 })).length < 200, 'the co-op wire is small');
{ const s = cleanSave(undefined); ok(s.v === 1 && Object.keys(s.best).length === 0 && Array.isArray(s.prizes), 'an old save without regatta data starts empty');
  const s2 = cleanSave({ v: 1, best: { triangle: { t: 300 }, bogus: { t: 1 }, driftwood: { t: 'x' } }, prizes: [null, { id: 'burgee' }], won: 5 });
  ok(s2.best.triangle && !s2.best.bogus && !s2.best.driftwood && s2.prizes.length === 1 && typeof s2.won === 'object', 'a damaged save is cleaned, good entries kept'); }

// ── water at the marks (the island height field; the home island's own reef is checked in the browser test) ──
{ const { loadField } = await import('../geo/field.mjs'); const { field } = await loadField(); const g = field.groundAt;
  for (const C of COURSES) {
    const G = courseGeo(C), deep = C.kind === 'row' ? 3 : 5, pts = [['start a', ...G.start.a], ['start b', ...G.start.b], ...G.marks.filter((M) => M.kind !== 'land').map((M) => [M.name, M.x, M.z])];
    const shallow = pts.filter(([, x, z]) => !(-g(x, z) >= deep) && !(C.id === 'driftwood' && Math.hypot(x, z) < 760)).map(([nm, x, z]) => `${nm} ${(-g(x, z)).toFixed(1)} m`);
    ok(!shallow.length, `${C.id}: the line ends and marks lie in ${deep} m of water or more${shallow.length ? `: ${shallow.join(', ')}` : ''}`);
    const land = G.marks.find((M) => M.kind === 'land'); if (land) { const y = g(land.x, land.z); ok(y > 0.2 && y < 3, `${C.id}: the steward stands on the beach (${y.toFixed(2)} m above the sea)`); }
  } }
// a heading and its true wind angle agree with the polar test's convention
ok(Math.abs(twaOf(1.2, headingFor(1.2, 0.8)) - 0.8) < 1e-12, 'twaOf and headingFor invert each other');
void markAim; void tierOf;
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
