// Gullhaven's town plan (layout wave W1, town-plan.js), in node on the game's own ground: footprints, grades and door access.
//   node --import ./tests/zone/on-index.mjs tests/town/plan-node.mjs        prints PASS / FAIL lines, exits 1 on a failure
// Checks:
//  1. every planned building stands, with the old save-safe ids (office, tavern, chandlery, two lofts, slip shed, cottages 0 to 5) and the
//     buildings the game's text names (cannery, fish market, ice house, school, harbour museum, aquarium)
//  2. footprints: on dry ground, never in another (at least 1.2 m between walls), never on a street, the square, the quay, the slip or the
//     lookout trail; nothing buried uphill (ground at most 0.3 m above the floor) and no tall plinth (floor at most 1.6 m over the low side)
//  3. grades: every street leg follows the ground (the quay and combe streets at most 25 %, the steps at most 40 %), all on dry ground
//  4. doors: every door's front step is on a street or the square, a flight of steps above it (0.15 to 3.2 m), and every door, spot and
//     lamp is reachable through the walkers' street network from the quay
//  5. the quay and the slip are where they were, the regatta's Harbour float at (-1413, -2913) is clear of the town, and the stale keep-clear
//     rules for the removed wooden dock and sheds are gone (the flat ground at the head of the inlet is used: the combe street runs up it)
//  6. the townsfolk's stops and homes all resolve to spots and doors, and the villagers' fetch spots exist
import * as THREE from 'three';
import { readFileSync } from 'node:fs';
const { collect } = await import('../layout/collect-node.mjs');
const C = await collect(), W = C.W;   // every island loaded once (the town reads Gullhaven's trail plan)
const TP = await import('../../town-plan.js');
let fails = 0;
const ok = (c, msg, v = '') => { console.log(`${c ? 'PASS' : 'FAIL'} ${msg}${v !== '' ? ' : ' + (typeof v === 'string' ? v : JSON.stringify(v)) : ''}`); if (!c) fails++; };
const stub = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : stub()), apply: () => stub() });
const state = new Proxy({ g: { found: {}, time: 400, day: 1 }, hour: () => 11, addInteractable: (o) => o }, { get: (t, k) => (k in t ? t[k] : stub()) });
const { createTown } = await import('../../town.js');
const town = createTown({ scene: new THREE.Scene(), world: W, state, player: stub(), boat: { position: new THREE.Vector3(), heading: 0 }, camera: new THREE.PerspectiveCamera(), cam: null, net: null, get: () => null });
const L = town.computeLayout(), G = (x, z) => W.groundAt(x, z), f1 = (v) => (Math.round(v * 10) / 10).toFixed(1);

// 1. every building
const all = [...Object.entries(L.B).filter(([, b]) => b), ...L.cottages.map((c, i) => ['cottage' + i, c]).filter(([, c]) => c)];
const keys = all.map(([k]) => k);
ok(all.length === TP.BUILDINGS.length, 'every planned building is placed', { placed: all.length, planned: TP.BUILDINGS.length, missing: TP.BUILDINGS.map((b) => b.key).filter((k) => !keys.includes(k)) });
const OLD = ['office', 'tavern', 'chandlery', 'loft1', 'loft2', 'slipShed', 'cottage0', 'cottage1', 'cottage2', 'cottage3', 'cottage4', 'cottage5'];
ok(OLD.every((k) => keys.includes(k)), 'the old building ids are kept (doors, homes and saves use them)', OLD.filter((k) => !keys.includes(k)));
const NAMED = ['cannery', 'market', 'icehouse', 'school', 'museum', 'aquarium'];
ok(NAMED.every((k) => keys.includes(k)), 'the buildings the text names stand: cannery, fish market, ice house, school, harbour museum, aquarium', NAMED.filter((k) => !keys.includes(k)));
ok(all.length >= 22, 'a real small town: at least 22 buildings (there were 12)', all.length);

// 2. footprints
const rec = (b) => ({ x: b.x, z: b.z, ry: b.ry, w: b.w, d: b.d });
const inQuad = (Q, x, z) => { let s = 0; for (let i = 0; i < Q.length; i++) { const [x0, z0] = Q[i], [x1, z1] = Q[(i + 1) % Q.length], c = (x1 - x0) * (z - z0) - (z1 - z0) * (x - x0); if (c !== 0) { if (s && Math.sign(c) !== s) return false; s = Math.sign(c); } } return true; };
const bad = { wet: [], overlap: [], street: [], quay: [], trail: [], buried: [], plinth: [] };
const Q = L.quay, quayQ = [[Q.x0, Q.z0], [Q.x1, Q.z0], [Q.x1, Q.z1], [Q.x0, Q.z1]];
const sqC = (pad = 0) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, c]) => { const w = L.W(L.square.u + a * (L.square.hu + pad), L.square.v + c * (L.square.hv + pad)); return [w.x, w.z]; });
for (let i = 0; i < all.length; i++) {
  const [k, b] = all[i], C = TP.corners(rec(b)), { lo, hi } = TP.footGround(G, rec(b));
  if (lo < 0.7) bad.wet.push(`${k} ${f1(lo)}`);
  if (hi - b.y > 0.3) bad.buried.push(`${k} ${f1(hi - b.y)}`);
  if (b.y - lo > 1.6) bad.plinth.push(`${k} ${f1(b.y - lo)}`);
  for (let j = i + 1; j < all.length; j++) if (TP.overlap(TP.corners(rec(b), 0.6), TP.corners(rec(all[j][1]), 0.6))) bad.overlap.push(`${k}/${all[j][0]}`);
  for (const id in L.streets) { const S = L.streets[id], Cs = TP.corners(rec(b), S.hw * 0.5); for (let s = 0; s + 1 < S.pts.length; s++) { const a = S.pts[s], c = S.pts[s + 1], n = Math.ceil(Math.hypot(c.x - a.x, c.z - a.z) * 2); for (let q = 0; q <= n; q++) if (inQuad(Cs, a.x + (c.x - a.x) * q / n, a.z + (c.z - a.z) * q / n)) { bad.street.push(`${k} on ${id}`); q = n; s = S.pts.length; } } }
  if (TP.overlap(C, sqC()) && !bad.street.includes(`${k} on square`)) bad.street.push(`${k} on the square`);
  if (TP.overlap(TP.corners(rec(b), 1.0), quayQ)) bad.quay.push(k);
  { const sl = L.slip, len = Math.hypot(sl.x1 - sl.x0, sl.z1 - sl.z0); for (let t = 0; t <= len; t += 0.5) if (inQuad(TP.corners(rec(b), 1.8), sl.x0 + (sl.x1 - sl.x0) * t / len, sl.z0 + (sl.z1 - sl.z0) * t / len)) { bad.quay.push(k + ' on the slip'); break; } }
  if (L.trail) for (const p of L.trail.pts) if (inQuad(TP.corners(rec(b), 2.5), p[0], p[1])) { bad.trail.push(k); break; }
}
ok(!bad.wet.length, 'every footprint is on dry ground (lowest ground at least 0.7 m)', bad.wet);
ok(!bad.overlap.length, 'no footprint in another, at least 1.2 m between walls', bad.overlap);
ok(!bad.street.length, 'no building on a street or the square', bad.street);
ok(!bad.quay.length, 'no building on the quay or the slip', bad.quay);
ok(!bad.trail.length, 'no building on the lookout trail', bad.trail);
{ const src = readFileSync(new URL('../../carvings.js', import.meta.url), 'utf8'), sites = [...src.matchAll(/name: '([^']+)'[^\n]*\n\s*site: \{ x: (-?[\d.]+), z: (-?[\d.]+) \}/g)].map((m) => ({ name: m[1], x: +m[2], z: +m[3] }));
  const hit = sites.flatMap((st) => all.filter(([, b]) => inQuad(TP.corners(rec(b), 1.2), st.x, st.z)).map(([k]) => `${st.name} in ${k}`));
  ok(sites.length >= 5 && !hit.length, 'no building stands on a carved stone (carvings.js sites), with 1.2 m to spare', { stones: sites.length, hit }); }
ok(!bad.buried.length, 'nothing buried uphill: ground at most 0.3 m above any floor', bad.buried);
ok(!bad.plinth.length, 'no tall plinth: floors at most 1.6 m over the low side', bad.plinth);

// 3. grades
const grades = {};
for (const id in L.streets) {
  const S = L.streets[id], limit = id.startsWith('steps') ? 0.4 : 0.25; let worst = 0, wet = 0;
  for (let i = 0; i + 1 < S.pts.length; i++) {
    const a = S.pts[i], c = S.pts[i + 1], n = Math.max(1, Math.ceil(Math.hypot(c.x - a.x, c.z - a.z) / 2));
    for (let q = 0; q < n; q++) { const x0 = a.x + (c.x - a.x) * q / n, z0 = a.z + (c.z - a.z) * q / n, x1 = a.x + (c.x - a.x) * (q + 1) / n, z1 = a.z + (c.z - a.z) * (q + 1) / n; worst = Math.max(worst, Math.abs(G(x1, z1) - G(x0, z0)) / Math.max(0.1, Math.hypot(x1 - x0, z1 - z0))); if (G(x0, z0) < 0.3) wet++; }
  }
  grades[id] = f1(worst * 100) + '%';
  ok(worst <= limit && !wet, `the ${id} street follows the ground: steepest ${f1(worst * 100)} % (at most ${limit * 100} %), all on dry ground`, { wet });
}
{ const C = sqC(), ys = C.map(([x, z]) => G(x, z)); ok(Math.max(...ys) - Math.min(...ys) < 2.0, 'the square is on nearly level ground (less than 2 m fall corner to corner)', ys.map(f1)); }

// 4. doors and the network
const nearStreet = (x, z) => { let d = Infinity; for (const id in L.streets) { const S = L.streets[id], q = TP.nearestOnLine(S.pts, x, z); d = Math.min(d, q.d - S.hw); } return d; };
const doorBad = [], stepBad = [];
for (const k in L.doors) {
  const D = L.doors[k], onSq = inQuad(sqC(TP.DOOR_REACH), D.fx, D.fz), d = nearStreet(D.fx, D.fz);
  if (!onSq && d > TP.DOOR_REACH) doorBad.push(`${k} ${f1(d)} m from a street`);
  const gap = D.y - G(D.fx, D.fz); if (gap < 0.15 || gap > 3.2) stepBad.push(`${k} ${f1(gap)}`);
}
ok(Object.keys(L.doors).length === all.filter(([, b]) => !b.noDoor).length, 'every building with a door has one in layout.doors', Object.keys(L.doors).length);
ok(!doorBad.length, `every door's front step is on a street or the square (within ${TP.DOOR_REACH} m of its edge)`, doorBad);
ok(!stepBad.length, 'every door stands above its step by a flight of steps, not a pedestal (0.15 to 3.2 m)', stepBad);
const N = L.net.nodes, near = (x, z) => { let bi = 0, bd = Infinity; N.forEach((n, i) => { const d = Math.hypot(n.x - x, n.z - z); if (d < bd) { bd = d; bi = i; } }); return [bi, bd]; };
const seen = new Set([near(L.spots.quayRoot.x, L.spots.quayRoot.z)[0]]), todo = [...seen];
while (todo.length) { const a = todo.pop(); for (const b of L.net.adj[a]) if (!seen.has(b)) { seen.add(b); todo.push(b); } }
ok(seen.size === N.length, 'the street network is connected: every street point can be walked to from the quay', { reached: seen.size, nodes: N.length });
// distance to the network's legs (the walkers go node to node along them), or 0 on the quay's deck or by the square (open paving, walked
// straight across from the combe street's nodes on it)
const sqReach = sqC(TP.DOOR_REACH), legD = (x, z) => { if ((x >= Q.x0 && x <= Q.x1 && z >= Q.z0 && z <= Q.z1) || inQuad(sqReach, x, z)) return 0; let d = Infinity; N.forEach((a, i) => { for (const j of L.net.adj[i]) d = Math.min(d, TP.nearestOnLine([a, N[j]], x, z).d); }); return d; };
const far = [];
for (const k in L.doors) { const D = L.doors[k], d = legD(D.fx, D.fz); if (d > TP.DOOR_REACH + 1.5) far.push(`door ${k} ${f1(d)}`); }
for (const k in L.spots) { const s = L.spots[k], d = legD(s.x, s.z); if (d > 10) far.push(`spot ${k} ${f1(d)}`); }
ok(!far.length, `every door and spot is a short step from the walkers' street network (doors ${TP.DOOR_REACH + 1.5} m, spots 10 m)`, far);
const lampBad = L.lamps.filter((l) => all.some(([, b]) => inQuad(TP.corners(rec(b), 0.3), l.x, l.z)) || (G(l.x, l.z) < 0.2 && !(l.x >= Q.x0 - 0.5 && l.x <= Q.x1 + 0.5 && l.z >= Q.z0 - 0.5 && l.z <= Q.z1 + 0.5)));
{ const edge = (x, z) => { let d = Infinity; for (const k in L.streets) d = Math.min(d, TP.nearestOnLine(L.streets[k].pts, x, z).d - L.streets[k].hw); return d; };
  const hb = [...L.hard.boats.map((b) => ['boat', b, 2.2, -0.6]), ...L.hard.racks.map((r) => ['rack', r, 1.5, 0.3])].filter(([, [u, v], need, low]) => { const w = L.W(u, v); return edge(w.x, w.z) < need || G(w.x, w.z) < low; });
  ok(!hb.length, 'the boats on the hard and the net racks stand clear of the streets (2.2 and 1.5 m from the edge), the racks above the tide', hb.map(([k, p]) => `${k} ${p[0]},${p[1]}`)); }
ok(!lampBad.length && L.lamps.length >= 16, 'lamps along the streets, the square and the quay, none in a house or the sea', { n: L.lamps.length, bad: lampBad.length });

// 5. the quay, the slip, the regatta float, the stale keep-clear rules
ok(Math.hypot(Q.root.x + 1543.0, Q.root.z + 3056.5) < 0.6 && Math.abs(Q.len - 29) < 1, 'the quay is where it was: root (-1543.0, -3056.5), 29 m long', { root: [f1(Q.root.x), f1(Q.root.z)], len: Q.len });
ok(Math.hypot(L.slip.x0 + 1479.8, L.slip.z0 + 3146) < 0.6 && Math.hypot(L.slip.x1 + 1496.9, L.slip.z1 + 3137.7) < 0.6, 'the slip is where it was: (-1479.8, -3146) to (-1496.9, -3137.7)', { top: [f1(L.slip.x0), f1(L.slip.z0)], bottom: [f1(L.slip.x1), f1(L.slip.z1)] });
{ const fx = -1413, fz = -2913; let dmin = Infinity; for (const [, b] of all) dmin = Math.min(dmin, Math.hypot(b.x - fx, b.z - fz)); for (const l of L.lamps) dmin = Math.min(dmin, Math.hypot(l.x - fx, l.z - fz));
  ok(dmin > 150, "the regatta's Harbour float at (-1413, -2913) is clear of every building and lamp", f1(dmin) + ' m'); }
{ const src = readFileSync(new URL('../../town.js', import.meta.url), 'utf8'), lay = src.slice(src.indexOf('function* layoutGen'), src.indexOf('// ───────────────────────── geometry'));
  ok(!/dockLine|fishermen's sheds|dockV\b|\[\[-14, 14\], \[13, 18\]\]/.test(lay), 'the stale keep-clear rules for the removed wooden dock and sheds are gone from the layout'); }
{ const used = all.filter(([, b]) => { const [u, v] = L.toUV(b.x, b.z); return u > -60 && u < 0 && Math.abs(v) < 30; }).length; ok(used >= 5, 'the flat ground at the head of the inlet and up the combe is built on', used); }

// 6. the townsfolk and the villagers
const missing = [];
for (const F of town.folk) { for (const s of F.d.stops) if (!L.spots[s]) missing.push(`${F.d.id} stop ${s}`); if (!L.doors[F.d.home]) missing.push(`${F.d.id} home ${F.d.home}`); }
ok(!missing.length, "every townsperson's stops and home resolve to spots and doors", missing);
{ const src = readFileSync(new URL('../../villagers.js', import.meta.url), 'utf8'), at = [...src.matchAll(/k: 'fetch', at: '([a-zA-Z]+)'/g)].map((m) => m[1]);
  const gone = [...new Set(at)].filter((k) => !L.spots[k]); ok(at.length > 0 && !gone.length, "the villagers' fetch spots exist in the town", { spots: [...new Set(at)], gone }); }
for (const k of ['office', 'tavern', 'chandlery']) ok(!!(L.B[k] && L.B[k].front), `layout.B.${k} has a front (regatta, discs and the character panel read it)`);
console.log('grades', JSON.stringify(grades));
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
