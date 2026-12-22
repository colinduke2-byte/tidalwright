// Brightwater's grounds (regions/coral/village-green.js, 22 December 2026), headless, on the chain's own ground.
//   node --import ./tests/zone/on-index.mjs tests/region/coral-green-node.mjs
// 1. Ways: every place (village.js PLACES, the seat under the sea almond and the drum corner with them) and every route between the
//    green and a place is walkable: no box and no obstacle of the island on it, every step up at most 0.45 m, dry all the way; every
//    spot a villager takes at any hour of the day is clear too.
// 2. Colliders: the tree and its seat, the drums, the drying frame, the canoes, the nets, the fence and every lantern are solid where
//    they are drawn, all of them in the island's lists; the fish racks' poles are obstacles where they stand.
// 3. The ground: every piece laid on the ground stands on it (0.45 m under at most, nothing hanging that does not hang from something).
// 4. The night: a light at least every 20 m along the shore path from end to end, all night; every stilt house shows a lit window to
//    the lagoon; a far point for each.
// 5. Cost and sameness: the village's props within their triangles, the far model small; two plans alike to the last digit.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const THREE = await import('three');
const shore = await import('../../shore.js');
const { makeToonMaterial } = await import('../../shared.js');
const { mulberry } = await import('../../islands/common.js');
const { default: P } = await import('../../regions/coral/region.js');
const RA = await import('../../regions/coral/islands/ringatoll.js');
const V = await import('../../regions/coral/village.js');
const VG = await import('../../regions/coral/village-green.js');
const LI = await import('../../regions/coral/village-lights.js');
const { PEOPLE } = await import('../../regions/coral/people.js');

let fails = 0;
const ok = (name, cond, why = '') => { if (!cond) fails++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + why}`); };
const f1 = (v) => v.toFixed(1), f2 = (v) => v.toFixed(2);
const RW = P.atlas.islands.find((I) => I.kind === 'ringatoll'), shp = RA.shape(RW), H = shp.height, plan = V.villagePlan(RW, H), G = plan.grounds;
const ctx = { makeToonMaterial, THREE, rng: mulberry((RW.seed || 1) * 7919 + 13), shore, budget: { ms: 6, farTris: 4000, nearTris: 250000 }, obstacles: null };
const it = RA.build(RW, ctx); let res = null; for (;;) { const s = it.next(); if (s.done) { res = s.value; break; } }
const walkAt = (x, z) => { let y = null; for (const r of res.walk) if (x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1) y = y === null ? r.y : Math.max(y, r.y); return y; };
const stand = (x, z) => { const w = walkAt(x, z), g = H(x, z); return w != null && w > g + 0.02 ? w : g; };
const inBox = (b, x, z, r = 0) => { const dx = x - b.x, dz = z - b.z, c = Math.cos(b.rot || 0), s = Math.sin(b.rot || 0); return Math.abs(dx * c - dz * s) <= b.hw + r && Math.abs(dx * s + dz * c) <= b.hd + r; };
const sd = (x, z) => { const q = plan.frame.loc(x, z); return `s ${f1(q.s)} d ${f1(q.c - plan.shoreC(q.s))}`; };
const PR = 0.35;   // player.js: a person's radius
const hits = (x, z, r) => res.obstacles.filter((o) => Math.hypot(o.x - x, o.z - z) < o.r + r).concat(res.boxes.filter((b) => inBox(b, x, z, r)));

// ---- 1. the ways -----------------------------------------------------------------------------------------------------------------
ok('the green has its seat under the tree and its drum corner as places', !!plan.places.tree && !!plan.places.drums);
for (const p of Object.values(plan.places)) {
  const bad = [], steps = []; let y = null, wet = 0;
  for (const q of V.routePoints(p.route, 0.1)) {
    if (hits(q.x, q.z, p.id === 'stall' ? 0.05 : PR - 0.03).length && !(p.id === 'stall' && Math.hypot(q.x - plan.stall.x, q.z - plan.stall.z) < 2)) bad.push(sd(q.x, q.z));
    const h = stand(q.x, q.z); if (y !== null && h - y > 0.45) steps.push(`${sd(q.x, q.z)} up ${f2(h - y)}`); y = h; if (h < 0.15) wet++;
  }
  ok(`the way from the green to ${p.id}: nothing solid on it, no step over 0.45 m, dry`, !bad.length && !steps.length && !wet, `${bad.slice(0, 3).join(' | ')} ${steps.slice(0, 3).join(' | ')} wet ${wet}`);
}
{ const bad = new Set(); PEOPLE.forEach((Q, i) => { for (let m = 0; m < 24 * 60; m += 5) { const w = V.whereAt(Q, m / 60, plan, i); if (w.inside || w.moving) continue; const own = [...G.obstacles, ...G.boxes].some((o) => (o.hw ? inBox(o, w.x, w.z, 0.2) : Math.hypot(o.x - w.x, o.z - w.z) < o.r + 0.2)); if (own) bad.add(`${Q.id} at ${w.place} ${sd(w.x, w.z)}`); } });
  ok('no villager stands in anything of the grounds, at any hour', !bad.size, [...bad].join(' | ')); }

// ---- 2. the colliders ------------------------------------------------------------------------------------------------------------
const same = (a, b) => Object.keys(a).every((k) => Math.abs(a[k] - b[k]) < 1e-9);
ok(`every collider of the grounds is the island's (${G.obstacles.length} round, ${G.boxes.length} boxes)`, G.obstacles.every((o) => res.obstacles.some((q) => same(o, q))) && G.boxes.every((o) => res.boxes.some((q) => same(o, q))));
const solidAt = (x, z) => hits(x, z, 0.01).length > 0;
ok('the tree, its seat, the drums and every lantern post are solid', solidAt(G.tree.x, G.tree.z) && solidAt(G.tree.x + G.tree.seat, G.tree.z) && G.drums.every((d) => solidAt(d.x, d.z)) && G.lamps.every((l) => solidAt(l.x, l.z)));
ok(`the ${G.canoes.length} canoes on the beach are solid along the hull and at the float`, G.canoes.length >= 3 && G.canoes.every((c) => { const fx = Math.sin(c.ry), fz = Math.cos(c.ry), rx = Math.cos(c.ry), rz = -Math.sin(c.ry); return [-2.4, 0, 2.4].every((v) => solidAt(c.x + fx * v, c.z + fz * v)) && solidAt(c.x + rx * c.side * 1.75, c.z + rz * c.side * 1.75); }));
ok('the drying frame, the nets and the bamboo fence are solid from post to post', [G.frame.posts, G.nets.posts].every((p) => [0.02, 0.3, 0.7, 0.98].every((t) => solidAt(p[0].x + (p[2].x - p[0].x) * t, p[0].z + (p[2].z - p[0].z) * t))) &&
  G.yards.filter((y) => y.kind === 'fence').every((y) => y.runs.every((r) => r.every((q, i) => !i || solidAt((q.x + r[i - 1].x) / 2, (q.z + r[i - 1].z) / 2)))));
ok('nothing solid of the grounds stands in a house, a palm, the stall\'s clear ground or another\'s walls', G.obstacles.every((o) => ![...plan.boxes].some((b) => inBox(b, o.x, o.z, o.r)) && plan.palmTrees.every((q) => Math.hypot(q.x - o.x, q.z - o.z) > o.r + q.r) && Math.hypot(o.x - plan.stall.x, o.z - plan.stall.z) > 3));
{ const R = plan.racks, rx = Math.cos(plan.faceL), rz = -Math.sin(plan.faceL); ok('the fish racks\' poles are obstacles where they are drawn', [-4.5, -1.5, 1.5, 4.5].every((u) => solidAt(R.x + rx * u, R.z + rz * u))); }
ok('five shore houses, five yards, each its own kind', G.yards.length === 5 && new Set(G.yards.map((y) => y.kind)).size === 5 && G.yards.every((y) => y.runs.length >= 3));

// ---- 3. on the ground ------------------------------------------------------------------------------------------------------------
{ const b = new shore.Builder(3); for (const _ of VG.dressGrounds(b, plan, function* () {})) { /* run through */ }
  const p = b.pos, n = p.length / 3, id = new Map(), par = []; const find = (a) => { while (par[a] !== a) a = par[a] = par[par[a]]; return a; };
  const key = (i) => `${Math.round(p[i * 3] * 500)},${Math.round(p[i * 3 + 1] * 500)},${Math.round(p[i * 3 + 2] * 500)}`, vid = new Int32Array(n);
  for (let i = 0; i < n; i++) { const k = key(i); let v = id.get(k); if (v === undefined) { v = par.length; par.push(v); id.set(k, v); } vid[i] = v; }
  for (let i = 0; i < n; i += 3) { const a = find(vid[i]); par[find(vid[i + 1])] = a; par[find(vid[i + 2])] = a; }
  const low = new Map(); let deep = 0, deepAt = '', bad = p.some((v) => !Number.isFinite(v));
  for (let i = 0; i < n; i++) { const x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2], g = H(x, z), h = y - g, r = find(vid[i]), q = low.get(r); if (!q || h < q.h) low.set(r, { h, x, z }); if (h < deep) { deep = h; deepAt = sd(x, z); } }
  // what may hang: the tree's leaves, the frame's strips, the nets, lantern heads, a canoe's gear, plants on their stems, a fence's rails, mats and litter lie a hand high
  const hangs = [[G.tree, 5.6], [G.frame, 2.2], [G.nets, 3.6], ...G.lamps.map((l) => [l, 0.8]), ...G.canoes.map((c) => [c, 3.8]), ...G.beds.map((q) => [q, 2.2]), [G.bench, 1.6], ...G.drums.map((d) => [d, 0.5]), ...G.yards.flatMap((y) => y.runs.flat().map((q) => [q, 0.75]))];
  const loose = [...low.values()].filter((q) => q.h > 0.16 && !hangs.some(([c, r]) => Math.hypot(c.x - q.x, c.z - q.z) < r));
  ok(`every piece stands on the ground (${low.size} pieces, ${b.tris} triangles)`, !bad && !loose.length, loose.slice(0, 5).map((q) => `${sd(q.x, q.z)} ${f2(q.h)} m up`).join(' | '));
  ok(`nothing goes deeper than a post's foot (${f2(-deep)} m)`, deep > -0.55, deepAt);
  ok('stones, tufts, turf and mats are laid at the ground\'s height', [...G.stones, ...G.tufts, ...G.turf].every((q) => q.y >= H(q.x, q.z) - 1e-9 && q.y - H(q.x, q.z) < 0.12));
  ok('no stone, tuft or turf lies in the sea or in a house', [...G.stones, ...G.tufts, ...G.turf].every((q) => H(q.x, q.z) > 0.4 && !plan.boxes.some((w) => inBox(w, q.x, q.z)))); }
{ const near = (q, r) => G.turf.concat(G.tufts, G.stones).filter((t) => Math.hypot(t.x - q.x, t.z - q.z) < r).length; ok(`the green is laid with turf, tufts and stones (${near(plan.centre, 14)} within 14 m of its middle)`, near(plan.centre, 14) >= 120); }

// ---- 4. the night ----------------------------------------------------------------------------------------------------------------
{ const all = plan.lights.filter((l) => !l.owner && (l.kind === 'lamp' || l.kind === 'lantern')); let worst = 0, at = '';
  for (let s = -88; s <= 90; s += 2) { const p = plan.pathAt(s), d = Math.min(...all.map((l) => Math.hypot(l.x - p.x, l.z - p.z))); if (d > worst) { worst = d; at = s; } }
  ok(`along the shore path you are never more than 11 m from a light that burns all night (${f1(worst)} m at s ${at})`, worst <= 11);
  ok('a lantern on the far beach and at the slip', all.some((l) => Math.hypot(l.x - plan.places.lookout.x, l.z - plan.places.lookout.z) < 8) && all.some((l) => Math.hypot(l.x - plan.shed.slip.x, l.z - plan.shed.slip.z) < 9));
  { const LG = LI.lightGeometry(plan), G3 = LG.pos; let n = 0, under = 0; for (const l of G.lamps) { const lx = l.x + Math.sin(l.ry) * VG.PLAMP.arm, lz = l.z + Math.cos(l.ry) * VG.PLAMP.arm; for (let i = 0; i < G3.length; i += 3) if (Math.hypot(G3[i] - lx, G3[i + 2] - lz) < LI.LIGHTS.path + 0.01 && G3[i + 1] < G.ground(G3[i], G3[i + 2]) + 0.4) { n++; if (G3[i + 1] < G.ground(G3[i], G3[i + 2]) + 0.058) under++; } }
    ok(`the lanterns' pools lie over the paths, not under them (${n} points, ${under} under)`, n > 1000 && under < n * 0.01); }
  ok('the meeting house\'s back panels are lit of an evening', plan.meeting.glow.length === 4);
  ok('every stilt house shows a window to the lagoon', plan.houses.filter((h) => h.kind === 'stilt').every((h) => h.glowSea && h.glowSea.length === 1 && Math.abs(Math.cos(h.glowSea[0].ry - h.ry) + 1) < 1e-9));
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(); camera.position.set(plan.centre.x + 100, 3, plan.centre.z + 900);
  const S = LI.installLights({ scene, camera, state: { hour: () => 21 } }), far = scene.getObjectByName('brightwater-far-lights'), n = far.geometry.attributes.position.count;
  ok(`a far point for every light and lit window (${n}), the glow ${S.stats.tris} triangles`, n === plan.lights.filter((l) => l.kind !== 'ember').length + plan.houses.length + 3 && S.stats.tris < 11000); S.dispose(); }

// ---- 5. cost and sameness ----------------------------------------------------------------------------------------------------------
{ let props = 0, calls = 0; res.group.traverse((o) => { if (o.isMesh) { calls++; if (o.name === 'isle-props') props = o.geometry.attributes.position.count / 3; } });
  ok(`the village's merged props: ${props} triangles (under 26,500), one mesh`, props > 15000 && props < 26500);
  const far = V.villageFar(RW, H), t = far.geometry.attributes.position.count / 3; ok(`the far model: ${t} triangles (192 before, at most 300 more)`, t <= 492); }
{ const strip = (g) => JSON.stringify({ ...g, ground: null }), RW2 = { ...RW }, p2 = V.villagePlan(RW2, RA.shape(RW2).height); ok('two plans of the same record are the same to the last digit', p2 !== plan && strip(p2.grounds) === strip(G)); }
{ const on = VG.ribbonClear(plan); let n = 0; const m = new THREE.Matrix4(); res.group.traverse((o) => { if (o.isInstancedMesh && /^isle-(grass|dunegrass|flowers|shrubA|shrubB)$/.test(o.name)) for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); if (on(m.elements[12], m.elements[14])) n++; } }); ok(`no grass or scrub of the motu on the paths (${n})`, n === 0); }
res.dispose();
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
