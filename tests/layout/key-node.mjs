// Driftwood Key layout (layout wave W2): the plan in keyplan.js checked on the game's own ground, in node.
//   node --import ./tests/zone/on-index.mjs tests/layout/key-node.mjs        prints PASS / FAIL lines, exits 1 on a failure
// 1. every building plot (home.js PLOTS, settlers.js PLOTS at the biggest house it takes) has its terrace (keyplan.js PADS) and stands
//    on it with less than 1 m of plinth on the low side and no buried uphill wall;
// 2. every plot faces the sea or a path, and every door is within reach of a footpath;
// 3. the footpaths run on dry ground at a walkable grade, and they reach the jetty, the hut, the house, the market and both settler rows;
// 4. the jetty keeps its water: at least 2.3 m alongside the head at the lowest spring tide (as before the redesign), and the camp
//    (hut, fire, hammock), the diving stage and the carved stones still have their ground;
// 5. the shape: a headland, a cove, a summit with its outcrop, a narrow weather beach and a broad lee one.
const { W } = await import('./world-node.mjs');
const H = await import('../../home.js'), ST = await import('../../settlers.js'), KP = await import('../../keyplan.js');
const { floorOf } = await import('../../home-look.js'), CD = await import('../../cliffdive.js'), CV = await import('../../carvings.js');
const { smoothPath } = await import('../../trails.js');
const { polyDist } = await import('../../islands/common.js');
let bad = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) bad++; };
const G = (x, z) => W.groundAt(x, z), f1 = (v) => v.toFixed(1), LAT = -1.15;
const at = (p, lx, lz) => { const c = Math.cos(p.ry), s = Math.sin(p.ry); return [p.x + lx * c + lz * s, p.z - lx * s + lz * c]; };
const plots = [
  ...Object.entries(H.PLOTS).map(([id, p]) => ({ id, kind: 'home', ...p, door: p.d / 2 + 1.6 })),
  ...ST.PLOTS.map((p) => ({ ...p, kind: 'settler', w: ST.SIZE_DIM[p.max][0], d: ST.SIZE_DIM[p.max][1], door: ST.SIZE_DIM[p.max][1] / 2 + 1.4 })),
];
const paths = KP.PATHS.map((P) => ({ ...P, line: smoothPath(P.pts, 1.5, 4) }));
const pathD = (x, z) => Math.min(...paths.map((P) => polyDist(x, z, P.line)));

// ── 1. terraces and plinths ──
for (const p of plots) {
  const tag = `${p.kind} ${p.id} (${p.x}, ${p.z})`;
  if (p.shore) continue;   // a shore building: its floor is fixed over the sea (home.js)
  const pad = KP.PADS.find((q) => q.id === p.id);
  ok(pad && pad.x === p.x && pad.z === p.z && Math.abs(pad.ry - p.ry) < 1e-9 && pad.w >= p.w && pad.d >= p.d, `${tag}: has its terrace in keyplan.js PADS`);
  let lo = Infinity, hi = -Infinity;
  for (let u = -1; u <= 1.001; u += 0.25) for (let v = -1; v <= 1.001; v += 0.25) { const [x, z] = at(p, u * p.w / 2, v * p.d / 2), h = G(x, z); lo = Math.min(lo, h); hi = Math.max(hi, h); }
  const floor = p.kind === 'home' ? floorOf(G, p) : G(p.x, p.z);   // home-look.js floorOf; a settler house stands at the ground under its middle
  ok(floor - lo < 1.0, `${tag}: ${f1(floor - lo)} m of plinth on the low side (under 1 m)`);
  ok(hi - floor < 0.3, `${tag}: the ground rises ${f1(Math.max(0, hi - floor))} m above the floor (the uphill wall is not buried)`);
  ok(lo > 1.0, `${tag}: on dry ground above the tide (lowest ${f1(lo)} m)`);
}

// ── 2. facing the sea or a path; doors on a path ──
for (const p of plots) {
  const tag = `${p.kind} ${p.id}`, fx = Math.sin(p.ry), fz = Math.cos(p.ry);
  let sea = Infinity; for (let d = 0; d < 80; d += 1) if (G(p.x + fx * d, p.z + fz * d) < 0) { sea = d; break; }
  const [dx, dz] = at(p, 0, p.door), front = pathD(dx + fx * 2, dz + fz * 2);
  ok(sea < 70 || front < 6, `${tag}: faces the sea (${sea === Infinity ? 'none' : sea + ' m'} ahead) or a path (${f1(front)} m in front)`);
  if (p.shore) { const [bx, bz] = at(p, 0, -(p.d / 2 + 1)); ok(pathD(bx, bz) < 4, `${tag}: a shore building, open to the sea; its landward end is ${f1(pathD(bx, bz))} m from a footpath`); }
  else ok(pathD(dx, dz) < 4, `${tag}: its door is ${f1(pathD(dx, dz))} m from a footpath`);
}

// ── 3. the footpaths ──
for (const P of paths) {
  let wet = 0, steep = 0;
  for (let i = 0; i < P.line.length; i++) { const [x, z] = P.line[i]; if (G(x, z) < 0.5) wet++; if (i) { const [x0, z0] = P.line[i - 1], gr = Math.abs(G(x, z) - G(x0, z0)) / Math.max(0.1, Math.hypot(x - x0, z - z0)); if (gr > 1.0) steep++; } }
  ok(wet === 0 && steep === 0, `footpath ${P.id}: on dry ground (${wet} wet points) and walkable (${steep} legs steeper than 1 in 1; trails.js cuts steps where it climbs more than 17 %)`);
}
const D = W.dock, reach = (x, z, r = 4) => pathD(x, z) < r;
ok(reach(D.x, D.zroot), 'a path starts at the jetty root');
ok(reach(W.hut.x + Math.sin(W.hut.ry ?? 0) * 6.5, W.hut.z + Math.cos(W.hut.ry ?? 0) * 6.5, 5) || reach(W.hut.x, W.hut.z, 7), 'a path reaches the hut');
ok(reach(...at({ ...H.PLOTS.house }, 0, H.PLOTS.house.d / 2 + 1.6)), 'a path reaches the house door');
const store = KP.PADS.find((q) => q.id === 'market'); ok(reach(store.x, store.z, 5), 'a path reaches the market stall\'s terrace');
for (const row of [['p1', 'p2', 'p9', 'p11'], ['p3', 'p4', 'p5', 'p10'], ['p6', 'p7', 'p8']]) ok(row.every((id) => { const p = plots.find((q) => q.id === id); return reach(...at(p, 0, p.door)); }), `the settler row ${row.join(', ')} is on a path`);

// ── 4. the jetty, the camp, the diving stage and the stones ──
{ const head = [-1, 1].map((sd) => G(D.x + sd * (1.1 + 2.2), D.zend + 1.5)), water = Math.max(...head.map((h) => -h + LAT));
  ok(water >= 2.3, `the jetty head has ${f1(water)} m of water alongside at the lowest spring tide (2.3 m before)`);
  ok(Math.abs(D.zroot - -23.8) < 0.6 && Math.abs(D.zroot - D.zend - 27) < 1e-9, `the jetty still runs 27 m from the cove's beach (root ${f1(D.zroot)})`); }
ok(G(W.hut.x, W.hut.z) > 1.7 && G(W.fire.x, W.fire.z) > 0.7, `the hut (${f1(W.hut.x)}, ${f1(W.hut.z)}) and the fire (${f1(W.fire.x)}, ${f1(W.fire.z)}) on dry ground`);
ok(!!W.hammock, 'the hammock still has a palm near the hut');
{ const s = CD.DIVE.spots.find((q) => q.id === 'ladder'), L = CD.landingOf(s), dep = -G(L.x, L.z);
  ok(dep >= CD.needDepth(s.h) && G(s.foot.x, s.foot.z) > 0.2 && G(s.x, s.z) > 0.3, `The Ladder stands on the rocky point (${f1(G(s.x, s.z))} m) with ${f1(dep)} m of water below it`); }
for (const c of CV.CARVINGS) if (c.from === 'home') ok(G(c.site.x, c.site.z) > 1, `${c.name} on dry ground`);

// ── 5. the shape ──
{ const r = (th) => { for (let d = 90; d > 0; d -= 0.5) if (G(Math.sin(th) * d, Math.cos(th) * d) > 0) return d; return 0; };
  const radii = []; for (let k = 0; k < 72; k++) radii.push(r(k / 72 * Math.PI * 2 - Math.PI));
  const mean = radii.reduce((a, b) => a + b) / radii.length, sd = Math.sqrt(radii.reduce((a, b) => a + (b - mean) ** 2, 0) / radii.length);
  ok(sd / mean > 0.15, `the outline is not round: the coast's distance from the middle varies by ${Math.round(sd / mean * 100)} % (headland ${f1(Math.max(...radii))} m, cove ${f1(Math.min(...radii))} m)`);
  const top = Math.max(...[...Array(41)].flatMap((_, i) => [...Array(41)].map((__, j) => G(-20 + i, -20 + j))));
  ok(top - G(-1, -4) < 5 && G(-1, -4) > 7, `the lookout stands on the summit knoll (${f1(G(-1, -4))} m; the outcrop beside it tops out at ${f1(top)} m)`);
  const beach = (th) => { const ux = Math.sin(th), uz = Math.cos(th); let d0 = null; for (let d = 90; d > 0; d -= 0.25) { const h = G(ux * d, uz * d); if (h > 0 && d0 == null) d0 = d; if (d0 != null && h > 2) return d0 - d; } return 0; };
  const avg = (a) => a.reduce((s, th) => s + beach(th), 0) / a.length;
  const wb = avg([-2.5, -2.3, -2.1, -1.5, -1.3, -1.1]), lb = avg([-0.3, 0.1, 0.5, 0.9, 1.3, 1.7]);
  // no step at the waterline: walking out from the middle, the land never drops more than 0.4 m in 0.25 m into the sea
  // (a terrace's fill used to run out over the beach and stop in a bank of bare sand: brown cut faces from the west), except by the
  // pads marked quay (the landing by the jetty root and the camp keep their bank)
  const quays = KP.PADS.filter((p) => p.quay), nearQuay = (x, z) => quays.some((p) => { const c = Math.cos(p.ry), sn = Math.sin(p.ry), dx = x - p.x, dz = z - p.z;
    return Math.hypot(Math.max(0, Math.abs(dx * c - dz * sn) - p.w / 2 - p.pad), Math.max(0, Math.abs(dx * sn + dz * c) - p.d / 2 - p.pad)) < p.ease; });
  const steps = [];
  const M = (x, z) => W.field.meshHeight(x, z);   // the terrain itself (the reef's rock heads off the point are not the beach)
  for (let k = 0; k < 240; k++) { const th = k / 240 * Math.PI * 2, ux = Math.sin(th), uz = Math.cos(th); let prev = M(ux * 10, uz * 10);
    for (let d = 10.25; d < 90; d += 0.25) { const x = ux * d, z = uz * d, h = M(x, z); if (prev - h > 0.4 && h < 1.5 && prev > 0.1 && !nearQuay(x, z)) { steps.push(`(${f1(x)}, ${f1(z)}) ${f1(prev - h)} m`); break; } prev = h; } }
  ok(steps.length === 0, `no step in the ground at the waterline outside the landing and the camp${steps.length ? ': ' + steps.slice(0, 6).join(', ') : ''}`);
  ok(lb > wb * 2, `a broad beach on the lee side (on average ${f1(lb)} m from the water to 2 m of height) and a narrow one on the weather side (${f1(wb)} m)`); }

console.log(bad ? `${bad} FAILED` : 'ALL PASS');
process.exit(bad ? 1 : 0);
