// Brightwater after the Phase 14 structures review (group B: S-02, S-04, S-07, S-08, S-11), headless, on the chain's own ground.
//   node --import ./tests/zone/on-index.mjs tests/region/coral-village-p14-node.mjs
// 1. S-04 houses: three builds among the five shore houses; each has a veranda you can stand on at its floor, a stair down from it
//    whose every step is a step (at most 0.45 m, STEP_UP in player.js) to a foot on the ground, the door spot on the veranda, the
//    walls a box and the veranda posts obstacles; trodden sand paints the village path and the green, not the bush behind.
// 2. S-07 the stall: a counter collider between the keeper and a customer, who can still talk to her across it (2.2 m).
// 3. S-11 the causeway: from the beach beside it every step up to its top is a step; S-08 the jetty: a berth along most of its
//    head each side (12 m or more), in water, at the same deck height as before.
// 4. S-02 lights: a lantern at the jetty, along the causeway, at the meeting house, the stall and every house; the fire pit. The
//    system headless: dark by day; at 21:00 lit, the fire burning, two lamp slots held near the green and given back when you
//    sail away, by day and on dispose; far points shown from 900 m; the region's warm list carries its materials.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const THREE = await import('three');
const shore = await import('../../shore.js');
const { makeToonMaterial, SHARED } = await import('../../shared.js');
const { mulberry } = await import('../../islands/common.js');
const { default: P } = await import('../../regions/coral/region.js');
const RA = await import('../../regions/coral/islands/ringatoll.js');
const { ROOMED } = await import('../../regions/coral/rooms.js');
const V = await import('../../regions/coral/village.js');
const LI = await import('../../regions/coral/village-lights.js');
const { dockBerths, shoreDockSpec } = await import('../../docking.js');

let fails = 0;
const ok = (name, cond, why = '') => { if (!cond) fails++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + why}`); };
const f2 = (v) => v.toFixed(2);
const RW = P.atlas.islands.find((I) => I.kind === 'ringatoll'), shp = RA.shape(RW), H = shp.height, plan = V.villagePlan(RW, H);
const ctx = { makeToonMaterial, THREE, rng: mulberry((RW.seed || 1) * 7919 + 13), shore, budget: { ms: 6, farTris: 4000, nearTris: 250000 }, obstacles: null };
const it = RA.build(RW, ctx); let res = null; for (;;) { const s = it.next(); if (s.done) { res = s.value; break; } }
const walkAt = (x, z) => { for (const r of res.walk) if (x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1) return r.y; return null; };
const stand = (x, z) => { const w = walkAt(x, z), g = H(x, z); return w != null && w > g + 0.02 ? w : g; };
const inBox = (b, x, z) => { const dx = x - b.x, dz = z - b.z, c = Math.cos(b.rot || 0), s = Math.sin(b.rot || 0), u = dx * c - dz * s, v = dx * s + dz * c; return Math.abs(u) <= b.hw && Math.abs(v) <= b.hd; };
/** The highest step up met walking from a to b in 5 cm steps (heights from the island's own walk list and ground). */
const worstStep = (a, b) => { let y = stand(a.x, a.z), worst = 0; const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.05); for (let i = 1; i <= n; i++) { const x = a.x + (b.x - a.x) * i / n, z = a.z + (b.z - a.z) * i / n, y2 = stand(x, z); worst = Math.max(worst, y2 - y); y = y2; } return { worst, end: y }; };

// ---- 1. the houses ---------------------------------------------------------------------------------------------------------------
const shoreH = plan.houses.filter((h) => h.kind === 'shore');
ok(`the shore houses are built three ways (${[...new Set(shoreH.map((h) => h.look))].join(', ')})`, new Set(shoreH.map((h) => h.look)).size === 3);
for (const h of shoreH) {
  const up = worstStep({ x: h.foot.x + (h.foot.x - h.door.x) * 0.3, z: h.foot.z + (h.foot.z - h.door.z) * 0.3 }, h.door);
  ok(`${h.id} (${h.look}): up the stair to the door, no step over 0.45 m (worst ${f2(up.worst)}), ending on the veranda at its floor (${f2(up.end)} of ${f2(h.floor)} m)`, up.worst < 0.45 && Math.abs(up.end - h.floor) < 1e-6);
  ok(`${h.id}: ${h.treads.length} treads, every riser at most 0.3 m (${f2(h.rise)}), the foot on the ground`, h.rise <= 0.3 + 1e-9 && h.treads.length >= 1 && walkAt(h.foot.x, h.foot.z) == null);
  ok(`${h.id}: the door spot is on the veranda and outside the walls; the walls are colliders of the island`, walkAt(h.door.x, h.door.z) === h.floor && !res.boxes.some((b) => inBox(b, h.door.x, h.door.z)) && (ROOMED[h.id] ? [[-0.5, 0], [0.5, 0], [0, -0.5]].every(([u, v]) => res.boxes.some((b) => inBox(b, h.x + Math.cos(h.ry) * u * h.w + Math.sin(h.ry) * v * h.dp, h.z - Math.sin(h.ry) * u * h.w + Math.cos(h.ry) * v * h.dp))) : res.boxes.some((b) => Math.abs(b.x - h.x) < 1e-9 && Math.abs(b.z - h.z) < 1e-9)));   // (a house with a room to walk into has a wall on each side in place of one block)
  ok(`${h.id}: its ${h.posts.length} veranda posts are obstacles, none on the stair`, h.posts.length >= 2 && h.posts.every((p) => res.obstacles.some((o) => Math.abs(o.x - p.x) < 1e-9 && Math.abs(o.z - p.z) < 1e-9)) && h.posts.every((p) => Math.abs(p.u - h.du) > V.TUNE.deckY * 0 + 0.6));
}
const worn = V.villageGround(RW, H);
const onPath = plan.pathAt(30), green = plan.centre, back = plan.pt(0, 60);
ok(`trodden ground: the village path (${f2(worn(onPath.x, onPath.z))}) and the green (${f2(worn(green.x, green.z))}) are worn, the bush behind is not (${f2(worn(back.x, back.z))})`, worn(onPath.x, onPath.z) > 0.6 && worn(green.x, green.z) > 0.6 && worn(back.x, back.z) === 0);
{ const a = shp.color(onPath.x, onPath.z, H(onPath.x, onPath.z), 1, new THREE.Color()), q = plan.pt(30, 17.5), b = shp.color(q.x, q.z, H(q.x, q.z), 1, new THREE.Color());
  ok(`the island's ground colour shows the path: sandier on it (${f2(a.r)} red) than on the grass beside it (${f2(b.r)})`, a.r > b.r + 0.1); }
ok('a ringatoll record that is not Brightwater\'s has no trodden ground', V.villageGround({ ...RW, id: 'x', motu: RW.motu.map((m) => ({ ...m, id: m.id + '-x' })) }, H) === null);

// ---- 2. the stall ----------------------------------------------------------------------------------------------------------------
{ const T = plan.stall, fx = Math.sin(T.ry), fz = Math.cos(T.ry), keeper = plan.places.stall, cust = { x: T.x + fx * 0.25, z: T.z + fz * 0.25 }, mid = { x: T.x - fx * 0.36, z: T.z - fz * 0.36 };
  const counter = plan.stallBuild.boxes[0], same = (a, b) => Object.keys(a).every((k) => Math.abs(a[k] - b[k]) < 1e-9);
  ok('the stall has a counter: a collider of the island across the middle of the stall', res.boxes.some((b) => same(counter, b)) && inBox(counter, mid.x, mid.z));
  ok('the keeper stands behind it and the customer in front, both clear of it', !inBox(counter, keeper.x, keeper.z) && !inBox(counter, cust.x, cust.z));
  ok(`a customer at the counter is within talking reach of the keeper (${f2(Math.hypot(cust.x - keeper.x, cust.z - keeper.z))} of 2.2 m)`, Math.hypot(cust.x - keeper.x, cust.z - keeper.z) < 2.2);
  ok('its posts are obstacles of the island, and STALL still reads { x, z, ry, r }', plan.stallBuild.obstacles.length === 4 && plan.stallBuild.obstacles.every((o) => res.obstacles.some((q) => same(o, q))) && Object.keys({ ...V.STALL }).join() === 'x,z,ry,r'); }

// ---- 3. the causeway and the jetty -----------------------------------------------------------------------------------------------
{ const J = plan.jetty, A = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] }[J.dir], px = -A[1], pz = A[0], rx = J.root.x + A[0] * 3, rz = J.root.z + A[1] * 3;
  for (const s of [-1, 1]) for (const a of [0, 2, 4]) {
    const from = { x: rx + A[0] * a + px * s * 3.4, z: rz + A[1] * a + pz * s * 3.4 }, to = { x: rx + A[0] * a, z: rz + A[1] * a };
    const up = worstStep(from, to), wet = H(from.x, from.z) < 0.15, lim = wet ? 0.7 : 0.45;   // player.js STEP_UP, and STEP_UP_WADE in the water
    ok(`from the ${wet ? 'shallows' : 'beach'} on ${s < 0 ? 'one' : 'the other'} side of the causeway, ${a} m out: up onto it with no step over ${lim} m (worst ${f2(up.worst)}, top ${f2(up.end)} m)`, up.worst < lim && Math.abs(up.end - J.y) < 1e-6);
  }
  const dock = res.docks[0], B = dockBerths(shoreDockSpec('coral-ringwater', 'Ringwater jetty', dock.berth), H);
  ok(`the jetty berths along its head on both sides (${B.map((b) => f2(b.a1 - b.a0)).join(' and ')} m of a ${J.len} m jetty)`, B.length === 2 && B.every((b) => b.a1 - b.a0 >= 12));
  ok(`the deck stands where it stood (${f2(dock.y)} m), the dock's point at the head's far end`, Math.abs(dock.y - 1.16) < 1e-6 && Math.hypot(dock.x - J.end.x, dock.z - J.end.z) < 0.01);
  ok('the jetty\'s walk is the addDock walk with the long head', plan.jettyWalk.every((r) => res.walk.some((w) => Math.abs(w.x0 - r.x0) < 1e-6 && Math.abs(w.z1 - r.z1) < 1e-6))); }

// ---- 4. the lights ---------------------------------------------------------------------------------------------------------------
const L = plan.lights, kinds = (k) => L.filter((l) => l.kind === k);
ok(`lanterns: ${kinds('lantern').length} (the jetty and causeway 4, the meeting house 2, the stall 1, one a house ${plan.houses.length}), the fire pit and the oven`, kinds('lantern').length === 4 + 2 + 1 + plan.houses.length && kinds('fire').length === 1 && kinds('ember').length === 1);
ok('every house has a lit door and window', plan.houses.every((h) => h.glow && h.glow.length === 2));
ok('the fire pit is an obstacle off every person\'s route', res.obstacles.some((o) => o.x === plan.fire.x && o.r > 0.5) && Object.values(plan.places).every((p) => (p.route || []).every((q, i, r) => i === 0 || (() => { const a = r[i - 1], dx = q.x - a.x, dz = q.z - a.z, L2 = dx * dx + dz * dz, t = L2 ? Math.max(0, Math.min(1, ((plan.fire.x - a.x) * dx + (plan.fire.z - a.z) * dz) / L2)) : 0; return Math.hypot(plan.fire.x - a.x - dx * t, plan.fire.z - a.z - dz * t) > 1.5; })())));
{ const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(); camera.position.set(plan.centre.x + 4, 3, plan.centre.z);
  let h = 12; const state = { hour: () => h };
  const S = LI.installLights({ scene, camera, state }), run = (n = 60) => { for (let i = 0; i < n; i++) S.update(0.1); };
  for (let i = 0; i < 2000 && !S.stats.ready; i++) S.update(0);   // (22 Dec: the lights are prepared in slices from update(), not on arrival)
  const grp = scene.getObjectByName('village-lights-brightwater'), glow = scene.getObjectByName('brightwater-glow'), fire = scene.getObjectByName('brightwater-fire'), far = scene.getObjectByName('brightwater-far-lights');
  SHARED.night.value = 0; run();
  ok('by day nothing is lit or drawn, no lamp slot taken', !!grp && !glow.visible && !fire.visible && !far.visible && S.stats.slots === 0);
  SHARED.night.value = 1; h = 21; run();
  ok(`at 21:00 the village is lit (glow ${S.stats.glowK}), the fire burns, the houses' windows are lit (${S.stats.lit.filter(Boolean).length} of ${plan.houses.length})`, glow.visible && fire.visible && S.stats.fire && S.stats.lit.filter(Boolean).length >= plan.houses.length - 1);
  ok('two shared lamp slots light the ground near the green, held while used', S.stats.slots === 2 && SHARED.lampHold[1] && SHARED.lampHold[2] && SHARED.lampPos.vec[1].w > 0);
  ok(`the far points are not drawn on the green (${S.stats.farVisible})`, !far.visible);
  h = 3; run(80);
  ok('at 3 in the morning the houses are dark, the fire is out, the jetty lanterns still burn', S.stats.lit.every((v) => !v) && !fire.visible && glow.visible);
  h = 21; run(80);
  camera.position.set(plan.centre.x + 100, 3, plan.centre.z + 900); run(5);
  ok(`from 900 m on the lagoon the far points show (size ${f2(far.material.size)} m, opacity ${f2(far.material.opacity)}) and the lamp slots are given back`, far.visible && far.material.size > 4 && far.material.opacity > 0.9 && S.stats.slots === 0 && !SHARED.lampHold[1] && !SHARED.lampHold[2]);
  camera.position.set(plan.centre.x + 4, 3, plan.centre.z); run(5);
  S.hide(true); ok('hidden: nothing drawn, the slots given back', !grp.visible && !SHARED.lampHold[1] && !SHARED.lampHold[2]);
  S.hide(false); run(5); S.dispose();
  ok('dispose: the lights leave the scene and the slots are free', !scene.getObjectByName('village-lights-brightwater') && !SHARED.lampHold[1] && SHARED.lampPos.vec[1].w === 0);
  ok('with no scene the system draws nothing and answers', (() => { const B = LI.installLights({}); B.update(0.1); B.hide(true); B.dispose(); return true; })()); }
{ const names = new Set(P.warm().map((o) => o.material && o.material.name).filter(Boolean));
  ok('the region\'s warm list carries the lights\' three materials', ['brightwater-glow', 'brightwater-flame', 'brightwater-far'].every((n) => names.has(n))); }
res.dispose();
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
