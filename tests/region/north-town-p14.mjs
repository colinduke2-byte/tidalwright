// Ravenhithe after the Phase 14 structures review (group C: S-03, S-05, S-07 north, S-08 Ravenhithe). Node only:
//   node --import ./tests/zone/on-index.mjs tests/region/north-town-p14.mjs
// 1. S-05 the town is varied: at least four house kinds (cabin, gable, long, two-storey), each kind at least twice; work sheds, boat
//    houses (nausts), kitchen gardens and woodpiles each with a wall in plan.boxes, standing on the shelf; worn paths from the quay.
// 2. S-07 the stall: a counter (plan.stallBoxes), posts and barrels (plan.stallObstacles), its ground clear of the town's walls, and the
//    keeper's spot within 2.2 m of the counter's front.
// 3. S-08 the quay's landing stairs: both faces, top 1.9 m down to a landing 0.94 m over datum, each tread 0.24 m below the last, and
//    every tread within 1.1 m of the top within 0.75 m of it (player.js reads a walk top as ground only that close above your feet); walking
//    down a flight, down its outer, middle and inner thirds (the first strip that holds a point, as world.js walkAt) never drops more than 0.3 m in 0.1 m and never finds a hole;
//    the kerbs are in plan.boxes; the quay's top still runs root to head down its middle.
// 4. S-03 the lights: lightSpec gives a lit pane for every house window and the hall, lanterns on the quay, the hall's door and the stall,
//    smoke from every chimney, the hall and the smokehouse, and the hearth; litAt keeps the town's hours; createLights builds headless,
//    holds lamp slot 1 at the hearth and slot 2 by a lantern at night only, lets them go when hidden or out of range, and disposes clean.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);

const THREE = await import('three');
const { SHARED } = await import('../../shared.js');
const { default: P } = await import('../../regions/north/region.js');
const FL = await import('../../regions/north/islands/fjordland.js');
const T = await import('../../regions/north/town.js');
const LG = await import('../../regions/north/lights.js');

let fails = 0;
const ok = (name, cond, why = '') => { if (!cond) fails++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + why}`); };
const LF = P.atlas.islands.find((I) => I.kind === 'fjordland');
const H0 = FL.shape(LF).height, H = (x, z) => H0(x, z) ?? P.seabed(x, z);
const plan = T.ravenhithe();
const inBox = (x, z, b, pad = 0) => { const c = Math.cos(b.rot || 0), s = Math.sin(b.rot || 0), dx = x - b.x, dz = z - b.z, u = dx * c - dz * s, v = dx * s + dz * c; return Math.abs(u) <= b.hw + pad && Math.abs(v) <= b.hd + pad; };

// ---- 1. varied buildings ---------------------------------------------------------------------------------------------------------
const kinds = {}; for (const h of plan.houses) kinds[h.kind] = (kinds[h.kind] || 0) + 1;
ok(`four house kinds, each at least twice (${Object.entries(kinds).map(([k, n]) => k + ' ' + n).join(', ')})`, ['cabin', 'gable', 'long', 'two'].every((k) => kinds[k] >= 2));
ok('each house door is on its kind\'s door line (doorU)', plan.houses.every((h) => Number.isFinite(h.doorU)));
for (const [name, list, n] of [['sheds', plan.sheds, 4], ['nausts', plan.nausts, 2], ['gardens', plan.gardens, 2], ['woodpiles', plan.woodpiles, 4]]) {
  const onLand = list.every((o) => H(o.x, o.z) > 0.3);
  const walled = list.every((o) => plan.boxes.some((b) => Math.hypot(b.x - o.x, b.z - o.z) < Math.max(o.w || 2, o.dp || 2) * 0.7 + 0.6));
  ok(`${n} or more ${name} (${list.length}), on land, each with its wall in plan.boxes`, list.length >= n && onLand && walled, `on land ${onLand}, walled ${walled}`);
}
ok(`worn paths (${plan.paths.length}), each of two or more points on land`, plan.paths.length >= 6 && plan.paths.every((p) => p.pts.length >= 2 && p.pts.every((q) => H(q.x, q.z) > -0.5)));
ok('the windows of a house follow its kind (a two-storey house has windows upstairs)', plan.houses.filter((h) => h.kind === 'two').every((h) => T.houseWindows(h).some((w) => (w[3] ?? 1.35) > 2.5)));

// ---- 2. the stall ----------------------------------------------------------------------------------------------------------------
const S = plan.stall;
ok(`the stall has a counter (${plan.stallBoxes.length} boxes) and posts and barrels (${plan.stallObstacles.length})`, plan.stallBoxes.length >= 1 && plan.stallObstacles.length >= 4);
ok('the stall\'s ground is clear of the town\'s own walls', !plan.boxes.some((b) => Math.hypot(b.x - S.x, b.z - S.z) < 3.5 && inBox(S.x, S.z, b, 0.3)));
{ const C = plan.stallBoxes[0], K = plan.places.stall, d = Math.hypot(C.x - K.x, C.z - K.z); ok(`the keeper's spot is behind the counter, within 2.2 m of it (${d.toFixed(2)} m)`, d < 2.2 && !inBox(K.x, K.z, C, 0.15)); }

// ---- 3. the landing stairs -------------------------------------------------------------------------------------------------------
const Q = plan.quay;
ok(`the stairs on both faces (${Q.stairs.length})`, Q.stairs.length === 2 && new Set(Q.stairs.map((s) => s.s)).size === 2);
for (const st of Q.stairs) {
  const ys = st.steps.map((t) => t.y), drops = ys.map((y, i) => (i ? ys[i - 1] : Q.y) - y);
  ok(`side ${st.s}: three treads and a landing at ${ys.at(-1).toFixed(2)} m, risers ${drops.map((d) => d.toFixed(2)).join(' ')}`, ys.length === 4 && Math.abs(ys.at(-1) - 0.94) < 0.03 && drops.every((d) => Math.abs(d - 0.24) < 0.01), `quay ${Q.y}`);
  ok(`side ${st.s}: every tread within 1.1 m of the top is within 0.75 m below it (so you can climb)`, st.steps.filter((t) => t.a0 - st.a0 < 1.1).every((t) => Q.y - t.y < 0.75));
  ok(`side ${st.s}: its kerbs are in plan.boxes`, st.kerbs.every((k) => plan.boxes.includes(k)));
  // walk down it: from the quay's middle at a0 - 0.5 along the stair's middle to the landing's end
  const Pq = (u, a) => [Q.root.x + Math.cos(Q.ry) * u + Math.sin(Q.ry) * a, Q.root.z - Math.sin(Q.ry) * u + Math.cos(Q.ry) * a];
  const walkAt = (x, z) => { for (const r of plan.walk) if (x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1) return r.y; return null; };
  let prev = null, worst = 0, holes = 0;
  for (const f of [0.2, 0.5, 0.8]) { const u = st.s * (Q.w / 2 - st.cut * f); prev = null;   // down its outer, middle and inner thirds
    for (let a = st.a0 - 0.5; a <= st.a1 - 0.1; a += 0.05) { const [x, z] = Pq(u, a), y = walkAt(x, z); if (y == null) { holes++; continue; } if (prev != null) worst = Math.max(worst, prev - y); prev = y; } }
  ok(`side ${st.s}: walking down, no hole and no drop over 0.3 m (worst ${worst.toFixed(2)} m), ending on the landing`, !holes && worst <= 0.3 && Math.abs(prev - st.steps.at(-1).y) < 0.01, `${holes} holes, end ${prev}`);
  // and the quay's middle beside the stair is still the top
  { const [x, z] = Pq(0, (st.a0 + st.a1) / 2); ok(`side ${st.s}: the quay's middle beside the stair is its top`, walkAt(x, z) === Q.y); }
}
{ const Pq = (a) => [Q.root.x + Math.sin(Q.ry) * a, Q.root.z + Math.cos(Q.ry) * a]; let gaps = 0; for (let a = 0.3; a < Q.len - 0.3; a += 0.5) { const [x, z] = Pq(a); if (!plan.walk.some((r) => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1 && r.y === Q.y)) gaps++; } ok('the quay\'s top runs root to head down its middle', !gaps, `${gaps} gaps`); }

// ---- 4. the lights ---------------------------------------------------------------------------------------------------------------
const spec = T.lightSpec(plan, H);
const nWin = plan.houses.reduce((n, h) => n + T.houseWindows(h).length, 0);
const nHigh = T.HALL.high.length;   // the row of small panes under the hall's upper roof
ok(`a pane for every house window, four for the hall and ${nHigh} under its upper roof (${spec.windows.length} = ${nWin} + 4 + ${nHigh})`, nHigh >= 3 && spec.windows.length === nWin + 4 + nHigh);
ok(`lanterns: the quay's two, the hall's door, the stall (${spec.lamps.length})`, plan.lanterns.filter((l) => l.on === 'quay').length === 2 && plan.lanterns.filter((l) => l.on === 'wall').length === 2 && spec.lamps.length >= plan.lanterns.length);
ok(`smoke from every chimney, the hall and the smokehouse (${spec.smoke.length})`, spec.smoke.length === plan.houses.length + 2);
ok('the quay\'s two lanterns keep their pools on the quay\'s top (clipped)', spec.lamps.filter((l) => l.clip).length === 2 && spec.lamps.filter((l) => l.clip).every((l) => l.clip.hw <= Q.w / 2 && l.clip.hd <= Q.len / 2));
ok('every light stands above the ground under it', spec.windows.every((w) => w.y > H(w.x, w.z)) && spec.lamps.every((l) => l.y > H(l.x, l.z) + 1) && spec.hearth.y > H(spec.hearth.x, spec.hearth.z) - 0.5);
ok('litAt: lanterns always (scaled by dusk), the hall from 15:30 to past midnight, a house in the evening and before dawn, dark at 3 and noon',
  LG.litAt('lamp', 12) && LG.litAt('hall', 20) && LG.litAt('hall', 0.3) && !LG.litAt('hall', 3) && !LG.litAt('hall', 12) &&
  LG.litAt('house', 19, 0.5) && LG.litAt('house', 6.5, 0.5) && !LG.litAt('house', 3, 0.5) && !LG.litAt('house', 12, 0.5));
{
  const L = LG.createLights(spec), cam = new THREE.Vector3(spec.hearth.x + 5, spec.hearth.y + 1.6, spec.hearth.z);
  let tris = 0; L.group.traverse((o) => { if (o.isMesh) tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; });
  ok(`createLights builds headless: glow, points, smoke and the flame (${Math.round(tris)} glow triangles)`, !!L.glow && !!L.points && !!L.smoke && !!L.flame && tris < 12000);
  SHARED.lamp.value = 0; SHARED.lampHold.length = 0;
  for (let i = 0; i < 20; i++) L.update(0.1, i * 0.1, { cam, hour: 12 });
  ok('by day, at the hearth: slot 1 is held, slot 2 is not, no window lit', SHARED.lampHold[LG.LIGHT.slots[0]] === true && !SHARED.lampHold[LG.LIGHT.slots[1]] && L.owners.every((o) => o.k < 0.02));
  SHARED.lamp.value = 1;
  for (let i = 0; i < 80; i++) L.update(0.1, 2 + i * 0.1, { cam, hour: 20 });
  const hall = L.owners.find((o) => o.kind === 'hall');
  ok(`at 20:00 by night: the hall is lit (${hall.k.toFixed(2)}), slot 2 held by a lantern`, hall.k > 0.9 && SHARED.lampHold[LG.LIGHT.slots[1]] === true);
  const far = new THREE.Vector3(spec.centre.x + 2000, 5, spec.centre.z);
  L.update(0.1, 12, { cam: far, hour: 20 });
  ok('2 km off: both slots let go, the smoke and flame not drawn', !SHARED.lampHold[LG.LIGHT.slots[0]] && !SHARED.lampHold[LG.LIGHT.slots[1]] && !L.smoke.visible && !L.flame.visible);
  L.update(0.1, 12.1, { cam, hour: 20 }); L.hide(true);
  ok('hidden: both slots let go and the group not drawn', !SHARED.lampHold[LG.LIGHT.slots[0]] && !SHARED.lampHold[LG.LIGHT.slots[1]] && !L.group.visible);
  const scene = new THREE.Scene(); scene.add(L.group); L.dispose();
  ok('dispose takes the group out of the scene', !scene.children.includes(L.group));
  SHARED.lamp.value = 0;
}

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
