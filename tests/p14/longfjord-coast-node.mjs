// Phase 14, islands review I-13: Longfjord's bend, side arms, outer coast and headland stack (regions/north/layout.js, islands/fjordland.js).
//   node --import ./tests/zone/on-index.mjs tests/p14/longfjord-coast-node.mjs
// 1. the bend: the inner fjord swings off the straight axis; the mouth, the Sill, Ravenhithe and its anchorage stay where they were;
// 2. the side arms: keel water up each one from the fjord to most of its length, no bar at the mouth, shoaling toward the head;
// 3. the mouth: navigable (over 20 m across the middle half from the open sea to s 300); the way in from the Skerries clear of rocks;
// 4. the outer coast on the approach side: coves (water at their middle, beaches that shelve gently), rocks off it (standing clear
//    in water), sea cliffs on the mouth's south-east headland and a sheer stack off it, out of the fairway;
// 5. Ravenhithe's ground: every height over its plan, its shelf and the anchorage in front is the same as the island without the
//    new coast (so the town's plots, quays and moorings are untouched).
const LY = await import('../../regions/north/layout.js');
const FL = await import('../../regions/north/islands/fjordland.js');
const { fjordPlan } = await import('../../regions/north/islands/plan.js');
const { seabed } = await import('../../regions/north/seabed.js');
const TN = await import('../../regions/north/town.js');
let fails = 0;
const ok = (name, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + extra}`); if (!cond) fails++; };
const deg = (t) => (Math.atan(t) * 180) / Math.PI;

const LF = LY.ISLANDS.find((I) => I.kind === 'fjordland'), shp = FL.shape(LF), H = shp.height, G = shp.plan, P = G.P;
const ground = (x, z) => H(x, z) ?? seabed(x, z), depth = (p) => -ground(p.x, p.z);

// ---- 1. the bend ----
const plain = fjordPlan({ ...LF, fjord: { ...LF.fjord, kink: null } });
const offAxis = Math.abs((P.head.x - plain.head.x) * P.n.x + (P.head.z - plain.head.z) * P.n.z);
ok(`the bend: the Ice Wall stands ${offAxis.toFixed(0)} m off the line the fjord had (450 or more)`, offAxis >= 450);
const same = ['M', 'sill', 'town', 'harbour'].every((k) => P[k].x === plain[k].x && P[k].z === plain[k].z) && [0, 900, 1800, 2399].every((s) => P.at(s, 0).x === plain.at(s, 0).x && P.at(s, 0).z === plain.at(s, 0).z);
ok('the bend: the mouth, the Sill, Ravenhithe, its anchorage and the fjord up to s 2400 are where they were', same);
let turn = 0; { const a = P.at(1500, 0), b = P.at(2400, 0), c = P.at(4800, 0), d = P.at(6800, 0); turn = Math.abs(Math.atan2(c.x - b.x, c.z - b.z) - Math.atan2(b.x - a.x, b.z - a.z)) * 180 / Math.PI; }
ok(`the bend: the reach past s 2400 runs ${turn.toFixed(0)} degrees off the outer reach (10 or more)`, turn >= 10);

// ---- 2. the side arms ----
ok(`three side arms (${G.arms.length})`, G.arms.length === 3);
for (const [i, A] of G.arms.entries()) {
  const along = (u) => { const k = Math.min(A.K - 1, Math.floor(u / A.st)), q = u / A.st - k; return { x: A.xs[k] + (A.xs[k + 1] - A.xs[k]) * q, z: A.zs[k] + (A.zs[k + 1] - A.zs[k]) * q }; };
  const d = []; for (let u = 0; u <= A.Lt; u += 20) d.push({ u, d: depth(along(u)) });
  const body = d.filter((q) => q.u <= 80 + A.len * 0.75), head = d.filter((q) => q.u >= 80 + A.len * 0.9);
  const minBody = Math.min(...body.map((q) => q.d)), mid = d[Math.round(d.length * 0.5)].d, end = Math.max(...head.map((q) => q.d));
  ok(`arm ${i + 1} (s ${A.s}, side ${A.side}, ${A.len} m): over 12 m of water from the fjord to three quarters of its length (least ${minBody.toFixed(1)} m), ${mid.toFixed(0)} m half way`, minBody >= 12 && mid >= 15);
  ok(`arm ${i + 1}: it shoals toward its head (${end.toFixed(1)} m in its last tenth, less than half way)`, end < mid);
  // across: water from wall to wall at half its length, and land on either side
  const c = along(80 + A.len * 0.5), e = along(80 + A.len * 0.5 + 10), l = Math.hypot(e.x - c.x, e.z - c.z), nx = (e.z - c.z) / l, nz = -(e.x - c.x) / l, w = G.armW(A, 80 + A.len * 0.5);
  const wet = depth({ x: c.x + nx * w * 0.5, z: c.z + nz * w * 0.5 }) > 5 && depth({ x: c.x - nx * w * 0.5, z: c.z - nz * w * 0.5 }) > 5;
  const walls = ground(c.x + nx * (w + 120), c.z + nz * (w + 120)) > 60 && ground(c.x - nx * (w + 120), c.z - nz * (w + 120)) > 60;
  ok(`arm ${i + 1}: water across its middle half and walls over 60 m high 120 m back from each shore`, wet && walls);
}

// ---- 3. the mouth and the way in ----
let mouth = 1e9; for (let s = -700; s <= 300; s += 10) for (let u = -P.halfW(s) * 0.5; u <= P.halfW(s) * 0.5; u += 20) mouth = Math.min(mouth, depth(P.at(s, u)));
ok(`the mouth: over 20 m of water across its middle half from 700 m out to s 300 (least ${mouth.toFixed(1)} m)`, mouth > 20);
const from = LY.APPROACHES.find((a) => a.id === 'skerries-south'), to = P.at(-120, 0);
let lane = 1e9; { const L = Math.hypot(to.x - from.x, to.z - from.z), ux = (to.x - from.x) / L, uz = (to.z - from.z) / L;
  for (let t = 0; t <= L; t += 15) for (let w = -200; w <= 200; w += 25) lane = Math.min(lane, depth({ x: from.x + ux * t - uz * w, z: from.z + uz * t + ux * w })); }
ok(`the way in: a lane 400 m wide from the Skerries' approach to the mouth has over 10 m of water (least ${lane.toFixed(1)} m)`, lane > 10);
let fair = 1e9; for (let s = -120; s <= P.town.s; s += 10) for (let u = -200; u <= 200; u += 25) fair = Math.min(fair, depth(P.at(s, u)));
ok(`the fairway from the mouth to Ravenhithe: over 20 m of water 200 m either side of the middle (least ${fair.toFixed(1)} m)`, fair > 20);

// ---- 4. the outer coast ----
ok(`coves on the approach side (${G.coves.length}), rocks off it (${G.rocks.length})`, G.coves.length >= 3 && G.rocks.length >= 4);
for (const [i, C] of G.coves.entries()) {
  const d0 = depth(C);
  let beach = null;
  if (C.beach >= 0.9) {   // walk in from the middle: the first dry ground, and the next 30 m of it
    let best = 0;
    for (let a = 0; a < 6.28; a += 0.2) {
      let x = C.x, z = C.z, k = 0; while (ground(x, z) < 0.05 && k < 400) { x += Math.sin(a); z += Math.cos(a); k++; }
      if (k >= 400) continue;
      const h1 = ground(x + Math.sin(a) * 30, z + Math.cos(a) * 30); if (h1 > 0 && h1 / 30 < 0.12) best++;
    }
    beach = best;
  }
  ok(`cove ${i + 1}: water at its middle (${d0.toFixed(1)} m)${beach != null ? `, a beach that rises under 1 in 8 for its first 30 m on ${beach} bearings` : ''}`, d0 > 1 && (beach == null || beach >= 4));
}
const line = (p) => { const L = Math.hypot(to.x - from.x, to.z - from.z); return Math.abs(((p.x - from.x) * (to.z - from.z) - (p.z - from.z) * (to.x - from.x)) / L); };
for (const [i, R] of G.rocks.entries()) {
  const top = ground(R.x, R.z); let wet = 0; for (let a = 0; a < 6.28; a += 0.4) if (depth({ x: R.x + Math.sin(a) * R.r * 2.5, z: R.z + Math.cos(a) * R.r * 2.5 }) > 3) wet++;
  ok(`rock ${i + 1}: ${top.toFixed(1)} m above the water, in water all round (${wet} of 16 bearings over 3 m at 2.5 radii), ${line(R).toFixed(0)} m off the way in`, top > 1.5 && wet >= 12 && line(R) > 400);
}
const st = G.stack;
{
  const top = ground(st.x, st.z); let steep = 0; for (let a = 0; a < 6.28; a += 0.1) for (let r = st.r * 0.6; r < st.r * 1.3; r += 1) { const x = st.x + Math.sin(a) * r, z = st.z + Math.cos(a) * r, t = (ground(x - Math.sin(a), z - Math.cos(a)) - ground(x + Math.sin(a), z + Math.cos(a))) / 2; steep = Math.max(steep, t); }
  let foot = 0; for (let a = 0; a < 6.28; a += 0.4) if (depth({ x: st.x + Math.sin(a) * st.r * 1.7, z: st.z + Math.cos(a) * st.r * 1.7 }) > 2) foot++;
  const f = P.frame(st.x, st.z);
  ok(`the stack: ${top.toFixed(0)} m high, sheer (${deg(steep).toFixed(0)} degrees), standing in the sea (${foot} of 16 bearings), ${(Math.abs(f.u) - P.halfW(0)).toFixed(0)} m outside the mouth's line`, top > 55 && deg(steep) > 70 && foot >= 12 && Math.abs(f.u) > P.halfW(0) + 150);
}
{   // the mouth's south-east headland: the outer face is a cliff (some stretch over 60 degrees) within 500 m of the mouth
  let best = 0;
  for (let at = 0; at <= 500; at += 25) {
    const w = G.onCoast(at);
    for (let c = 2; c < 200; c += 4) { const a = ground(w.x - w.ox * c, w.z - w.oz * c), b = ground(w.x - w.ox * (c + 8), w.z - w.oz * (c + 8)); best = Math.max(best, (b - a) / 8); }
  }
  ok(`the mouth's south-east headland: sea cliffs (the steepest stretch ${deg(best).toFixed(0)} degrees)`, deg(best) > 60);
}

// ---- 5. Ravenhithe's ground ----
{
  const bare = FL.shape({ ...LF, fjord: { ...LF.fjord, kink: null, arms: [] }, coast: undefined }).height, g0 = (x, z) => bare(x, z) ?? seabed(x, z);
  const plan = TN.townPlan(LF), pts = [];
  const walk = (o) => { if (!o || typeof o !== 'object') return; if (typeof o.x === 'number' && typeof o.z === 'number') pts.push(o); for (const [k, v] of Object.entries(o)) if (typeof v === 'object' && k !== 'I' && k !== 'F') walk(v); };
  walk(plan);
  let diff = 0, n = 0; for (const p of pts) { n++; if (ground(p.x, p.z) !== g0(p.x, p.z)) diff++; }
  for (let s = 450; s <= 1700; s += 5) for (let u = P.halfW(s) - 320; u <= P.halfW(s) + 520; u += 5) { const p = P.at(s, u); n++; if (ground(p.x, p.z) !== g0(p.x, p.z)) diff++; }
  ok(`Ravenhithe: the ground at ${pts.length} places of its plan and over its shelf and anchorage (s 450 to 1700) is unchanged (${n} points)`, pts.length > 100 && diff === 0, `${diff} differ`);
}
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
