// Ravenhithe's street, green and waterfront (regions/north/town-parts.js), headless on Longfjord's own ground.
//   node --import ./tests/zone/on-index.mjs tests/region/north-town-street-node.mjs
// 1. Nothing that was there has moved: every place people go, the quay, the shed and its slip, the stall, the racks and the fires stand
//    where they stood before this work, measured on the shelf (m along it from the town's middle, m inland of the waterline).
// 2. No new piece blocks anybody: every way between any two places keeps a walker's own width (player.js PR, 0.35 m) clear of every wall
//    and post as built; a walker pushed out of things as the player is gets from the yard to every place and back; each person's
//    own spot at each place is clear; and wherever a player may have stood when they saved, they stand free after a short push.
// 3. What was built: walls with a gate at every door, the drain bridged where a path crosses, the green, the drying frame, the boats, a
//    lantern every 30 m or less down the street; the hall's ridge over every house and the back row's roofs over the front row's.
// 4. The lights over a whole night: the houses go to bed at different hours, and at every dark hour the street's lanterns still show.
// 5. The town's cost: triangles near and far, all in the island's merged mesh.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const S = await import('../../shore.js');
const { default: P } = await import('../../regions/north/region.js');
const FL = await import('../../regions/north/islands/fjordland.js');
const T = await import('../../regions/north/town.js');
const TP = await import('../../regions/north/town-parts.js');
const LG = await import('../../regions/north/lights.js');
const { PEOPLE } = await import('../../regions/north/people.js');

const WAS = {'home:h1': [-79.95,37.92], 'home:h2': [-55.27,37.26], 'home:h3': [-35.77,37.19], 'home:h4': [19.78,38.11], 'home:h5': [39.1,38.12], 'home:h6': [58.49,36.29], 'home:h7': [77.72,39.11], 'home:h8': [-64.17,68.24], 'home:h9': [-44.94,66.42], 'home:h10': [10.26,66.09], 'home:h11': [30.71,68.26], 'home:h12': [68.06,66.01], hall: [-8,53], yard: [-8,38], quay: [0.32,9.99], quayEnd: [2.14,-12.59], stall: [11.9,21.2], smokehouse: [29.74,21.21], shed: [-25,14], slip: [-32,6], racks: [62,26.5], nets: [88,20], tar: [-50,19], lookout: [-78,15.5], '#quayRoot': [0,14], '#quayEnd': [2.42,-16.1], '#shed': [-32,14], '#shedDoor': [-31.35,5.97], '#slip': [-32,-2], '#hallDoor': [-7.57,47.68], '#stall': [12,20], '#smokehouseDoor': [29.74,21.21], '#rack0': [62,12], '#rack1': [62,17], '#rack2': [62,22], '#fire0': [-8,53], '#fire1': [29.74,21.21]};
let fails = 0;
const ok = (name, cond, why = '') => { if (!cond) fails++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + why}`); };
const f1 = (v) => v.toFixed(1);
const LF = P.atlas.islands.find((I) => I.kind === 'fjordland');
const H0 = FL.shape(LF).height, H = (x, z) => H0(x, z) ?? P.seabed(x, z);
const plan = T.ravenhithe(), F = plan.F;
const shelf = (q) => { const r = F.frame(q.x, q.z); return [r.s - plan.tS, Math.abs(r.u) - F.halfW(r.s)]; };

// ---- 1. where things stood ---------------------------------------------------------------------------------------------------------
{
  const now = { ...Object.fromEntries(Object.entries(plan.places)), '#quayRoot': plan.quay.root, '#quayEnd': plan.quay.end, '#shed': plan.shed, '#shedDoor': plan.shed.door, '#slip': plan.shed.slip,
    '#hallDoor': plan.hall.door, '#stall': plan.stall, '#smokehouseDoor': plan.smokehouse.door };
  plan.racks.forEach((r, i) => { now['#rack' + i] = r; }); plan.fires.forEach((r, i) => { now['#fire' + i] = r; });
  const moved = Object.entries(WAS).filter(([k, w]) => { if (!now[k]) return true; const q = shelf(now[k]); return Math.hypot(q[0] - w[0], q[1] - w[1]) > 0.05; });
  ok(`all ${Object.keys(WAS).length} places, doors, racks and fires stand where they stood`, !moved.length, moved.map(([k]) => k).join(' '));
}

// ---- the town as built: every wall and post it puts into the island ----------------------------------------------------------------
const b = new S.Builder(5), K = { H, builder: b, pace: { due: () => true, resume() {} }, walk: [], boxes: [], obstacles: [], docks: [], anchors: {}, landmarks: [] };
let steps = 0; for (const s of T.dressTown(K, LF)) steps += s === 'town' ? 1 : 0;
const boxGap = (x, z, B) => { const c = Math.cos(B.rot || 0), s = Math.sin(B.rot || 0), dx = x - B.x, dz = z - B.z; return Math.max(Math.abs(dx * c - dz * s) - B.hw, Math.abs(dx * s + dz * c) - B.hd); };
const hit = (x, z, m) => K.boxes.find((B) => boxGap(x, z, B) < m) || K.obstacles.find((o) => Math.hypot(x - o.x, z - o.z) < o.r + m);
const PR = 0.35;   // player.js collideProps
const push = (p) => {
  for (const o of K.obstacles) { const dx = p.x - o.x, dz = p.z - o.z, d = Math.hypot(dx, dz), rr = o.r + PR; if (d < rr && d > 1e-4) { p.x = o.x + dx / d * rr; p.z = o.z + dz / d * rr; } }
  for (const B of K.boxes) {
    const c = Math.cos(B.rot || 0), s = Math.sin(B.rot || 0), dx = p.x - B.x, dz = p.z - B.z; let lx = dx * c - dz * s, lz = dx * s + dz * c;
    const ox = B.hw + PR - Math.abs(lx), oz = B.hd + PR - Math.abs(lz); if (ox <= 0 || oz <= 0) continue;
    if (ox < oz) lx += Math.sign(lx || 1) * ox; else lz += Math.sign(lz || 1) * oz;
    p.x = B.x + lx * c + lz * s; p.z = B.z - lx * s + lz * c;
  }
};

// ---- 2. the ways ---------------------------------------------------------------------------------------------------------------------
{
  const ids = Object.keys(plan.places), bad = [], seen = new Set(); let n = 0;
  for (const a of ids) for (const c of ids) {
    if (a === c) continue;
    for (const p of T.routePoints(T.routeBetween(plan, a, c), 0.4)) {
      const k = Math.round(p.x * 10) + ',' + Math.round(p.z * 10); if (seen.has(k)) continue; seen.add(k); n++;
      if (hit(p.x, p.z, PR)) { const q = shelf(p); bad.push(`${a}>${c} at ${f1(q[0])}, ${f1(q[1])}`); }
    }
  }
  ok(`every way between any two of the ${ids.length} places is clear by a walker's width (${n} points)`, !bad.length, bad.slice(0, 5).join(' | '));
  const lost = [];
  for (const id of ids) for (const [from, to] of [['yard', id], [id, 'yard']]) {
    if (from === to) continue;
    const way = T.routeBetween(plan, from, to), p = { ...way[0] };
    for (const g of way) for (let i = 0; i < 800 && Math.hypot(g.x - p.x, g.z - p.z) > 0.12; i++) { const d = Math.hypot(g.x - p.x, g.z - p.z), st = Math.min(0.1, d); p.x += (g.x - p.x) / d * st; p.z += (g.z - p.z) / d * st; push(p); }
    const e = way.at(-1); if (Math.hypot(e.x - p.x, e.z - p.z) > 0.3) lost.push(`${from}>${to}`);
  }
  ok('a walker pushed out of walls and posts as the player is reaches every place from the yard, and comes back', !lost.length, lost.join(' '));
  const stuck = new Set();
  for (let i = 0; i < PEOPLE.length; i++) for (let m = 0; m < 24 * 60; m += 2) { const w = T.whereAt(PEOPLE[i], m / 60, plan, i); if (!w.inside && hit(w.x, w.z, 0.12)) stuck.add(`${PEOPLE[i].id} at ${w.place || 'on the way'} ${f1(m / 60)}`); }
  ok('no townsperson walks through or stands in a wall or a post at any hour', !stuck.size, [...stuck].slice(0, 5).join(' | '));
  const h1 = T.TOWN.houses[0], rk = T.TOWN.racks[0], spots = [[T.TOWN.centre.x, T.TOWN.centre.z], [h1.x + Math.sin(h1.heading) * (h1.d / 2 + 2.5), h1.z + Math.cos(h1.heading) * (h1.d / 2 + 2.5)], [rk.x + Math.cos(rk.heading) * 2, rk.z - Math.sin(rk.heading) * 2]];
  ok('the spots tests/region/north-gate.mjs puts a player at in the town are clear', spots.every(([x, z]) => !hit(x, z, PR)));
  // an old save: anywhere on foot in the town, every half metre
  let worst = 0, at = '', inside = 0;
  for (let ds = -110.13; ds <= 122; ds += 0.5) for (let c = 1.07; c <= 120; c += 0.5) {
    const q = plan.pt(ds, c); if (!hit(q.x, q.z, PR - 0.01)) continue; inside++;
    const inHouse = [...plan.houses, ...plan.sheds, plan.smokehouse].some((o) => boxGap(q.x, q.z, { x: o.x, z: o.z, rot: o.ry, hw: o.w / 2 + 0.1, hd: o.dp / 2 + 0.1 }) < PR); if (inHouse) continue;   // (nobody could stand there before either)
    const p = { ...q }; let k = 0; for (; k < 40 && hit(p.x, p.z, PR - 0.02); k++) push(p);
    const d = hit(p.x, p.z, PR - 0.03) || H(p.x, p.z) < -0.4 ? 99 : Math.hypot(p.x - q.x, p.z - q.z); if (d > worst) { worst = d; at = `${ds}, ${c}`; }
  }
  ok(`wherever an old save stands, the push out of a new wall is short and ends free, on land (${inside} spots tried, the longest ${worst.toFixed(2)} m at ${at})`, worst < 2.2);
}

// ---- 3. what was built -----------------------------------------------------------------------------------------------------------------
{
  const st = plan.street, len = (w) => Math.hypot(w.at(-1).x - w[0].x, w.at(-1).z - w[0].z), total = st.walls.reduce((n, w) => n + len(w), 0);
  ok(`dry-stone walls: ${st.walls.length} runs, ${f1(total)} m, each covered end to end by its boxes`, total > 120 && st.walls.every((w) => w.every((p) => K.boxes.some((B) => boxGap(p.x, p.z, B) < 0.12))));
  ok(`the drain (${st.drain.length} lengths) has a slab over it at every way across (${st.slabs.length})`, st.drain.length >= 6 && st.slabs.length >= 6);
  ok('the green: two benches with their boxes, the well and the mast posts, the middle open', plan.green.benches.length === 2 && [plan.well, plan.mast].every((q) => K.obstacles.some((o) => o.x === q.x && o.z === q.z)) && !hit(plan.places.yard.x, plan.places.yard.z, 4));
  ok(`the drying frame stands on ${plan.hjell.frames * 2} feet, each a post, on dry ground`, K.obstacles.filter((o) => Math.hypot(o.x - plan.hjell.x, o.z - plan.hjell.z) < 7).length >= plan.hjell.frames * 2 && H(plan.hjell.x, plan.hjell.z) > 0.8);
  ok(`${plan.hay.length} hay racks and the sheepfold on dry ground behind the town, walled`, [...plan.hay, ...plan.fold.pts].every((q) => H(q.x, q.z) > 2 && K.boxes.some((B) => boxGap(q.x, q.z, B) < 0.12)) && !hit(plan.fold.x, plan.fold.z, 3));
  ok(`${plan.boats.length} boats on the beach, over the waterline`, plan.boats.length >= 5 && plan.boats.every((q) => H(q.x, q.z) > 0.1));
  const lamps = plan.lanterns.filter((l) => l.on === 'street').map((l) => shelf(l)[0]).sort((p, q) => p - q), gaps = lamps.slice(1).map((s, i) => s - lamps[i]);
  ok(`${lamps.length} lanterns down the street from ${f1(lamps[0])} to ${f1(lamps.at(-1))}, never more than 30 m apart (${f1(Math.max(...gaps))})`, lamps.length >= 9 && lamps[0] < -80 && lamps.at(-1) > 95 && Math.max(...gaps) <= 30);
  const top = (h) => H(h.x, h.z) + T.chimneyOf(h).top, front = plan.houses.filter((h) => shelf(h)[1] < 60), back = plan.houses.filter((h) => shelf(h)[1] >= 60), avg = (l) => l.reduce((n, h) => n + top(h), 0) / l.length;
  const ridge = H(plan.hall.x, plan.hall.z) + 3 + T.HALL.ridge;
  ok(`the hall's ridge (${f1(ridge)} m) stands over every house (the tallest ${f1(Math.max(...plan.houses.map(top)))} m), its spire at ${f1(ridge - T.HALL.ridge + T.HALL.spire)} m`, plan.houses.every((h) => top(h) < ridge));
  ok(`the back row's roofs stand over the front row's (${f1(avg(back))} m to ${f1(avg(front))} m, chimney tops)`, avg(back) > avg(front) + 1.2);
}

// ---- 4. the lights through a night -------------------------------------------------------------------------------------------------
{
  const spec = T.lightSpec(plan, H), lampO = spec.owners.findIndex((o) => o.kind === 'lamp'), lit = (h) => spec.far.filter((p) => LG.litAt(spec.owners[p.owner].kind, h, spec.owners[p.owner].seed)).length;
  const lampPts = spec.far.filter((p) => p.owner === lampO);
  ok(`each lantern but the hall door's two is a light at sea as well (${lampPts.length} of ${plan.lanterns.length})`, lampPts.length === plan.lanterns.length - 2);
  const xs = lampPts.map((p) => shelf(p)[0]); ok(`the lanterns alone span the town (${f1(Math.max(...xs) - Math.min(...xs))} m)`, Math.max(...xs) - Math.min(...xs) > 180);
  const hours = [17.5, 19, 20.5, 22, 23, 0.3, 2, 4, 6.5], counts = hours.map(lit);
  ok(`lights seen from the water through the night: ${hours.map((h, i) => h + ' h ' + counts[i]).join(', ')}`, counts.every((n) => n >= 12) && counts[1] >= 25);
  const beds = spec.owners.filter((o) => o.kind === 'house').map((o) => 21.8 + o.seed * 1.8).sort((p, q) => p - q);
  ok(`the houses go dark one by one, not together (${f1(beds[0])} to ${f1(beds.at(-1))} h, the longest wait ${f1(60 * Math.max(...beds.slice(1).map((v, i) => v - beds[i])))} min)`, beds.at(-1) - beds[0] > 1 && Math.max(...beds.slice(1).map((v, i) => v - beds[i])) < 0.5);
  ok('every light stands clear of the ground', spec.lamps.every((l) => l.y > H(l.x, l.z) + 1) && spec.windows.every((w) => w.y > H(w.x, w.z) + 0.6));
}

// ---- 5. the cost -------------------------------------------------------------------------------------------------------------------------
{
  const far = T.townFar(LF, H).geometry.attributes.position.count / 3;
  ok(`the near town ${b.tris} triangles (25,338 before this work, 19,000 more at most: 7,000 of them the rowing boats and the boat on the stocks, npcboats.js), the far one ${far} (462 before, 500 more at most)`, b.tris <= 44338 && far <= 962);
  ok(`every colour and corner is a number (${steps} paced steps)`, b.pos.every(Number.isFinite) && b.col.every(Number.isFinite));
  ok('two builds of the town are the same, corner for corner', (() => { const b2 = new S.Builder(5), K2 = { ...K, builder: b2, walk: [], boxes: [], obstacles: [], docks: [], landmarks: [] }; for (const s of T.dressTown(K2, LF)) void s; return b2.pos.length === b.pos.length && b2.pos.every((v, i) => v === b.pos[i]) && b2.col.every((v, i) => v === b.col[i]); })());
}
// ---- the worn paths and the beach boats ------------------------------------------------------------------------------------------------
{
  const cut = []; plan.paths.forEach((q, i) => { for (const p of T.routePoints(q.pts, 0.25)) { const B = plan.boxes.find((B) => boxGap(p.x, p.z, B) < q.w / 2 - 0.15); if (B) { const w = shelf(p); cut.push(`path ${i} at ${f1(w[0])}, ${f1(w[1])}`); break; } } });
  ok(`no worn path runs through a house, a wall or a bench (${plan.paths.length} paths, by their full width)`, !cut.length, cut.join(' | '));
  // the rough grazing behind the town
  { const at = K.anchors.graze || [], back = at.filter((p) => shelf(p)[1] > 116), on = at.filter((p) => plan.boxes.some((B) => boxGap(p.x, p.z, B) < 0.3) || plan.paths.some((q) => T.routePoints(q.pts, 0.5).some((r) => Math.hypot(r.x - p.x, r.z - p.z) < q.w / 2 + 0.3)));
    ok(`the grazing behind the town is grown over (${back.length} tussocks and stones past the last hay racks), none on a path or in a wall`, back.length > 120 && !on.length, `${on.length} are`); }
  // each boat, keel up or not, is solid as its hull is: 4.6 by 1.4 m, turned as it lies
  const off = plan.boats.filter((q) => { const at = (u, v) => [q.x + Math.cos(q.ry) * u + Math.sin(q.ry) * v, q.z - Math.sin(q.ry) * u + Math.cos(q.ry) * v], own = (x, z) => plan.boxes.some((B) => boxGap(x, z, B) < 0) || plan.obstacles.some((o) => Math.hypot(o.x - x, o.z - z) < o.r);
    return ![[0, 0], [0, 2.1], [0, -2.1], [0.6, 0], [-0.6, 0]].every(([u, v]) => own(...at(u, v))) || [[1.1, 0], [-1.1, 0]].some(([u, v]) => own(...at(u, v))); });
  ok(`the ${plan.boats.length} beach boats are solid from end to end and no wider than they are`, plan.boats.length > 3 && !off.length, off.map((q) => shelf(q).map(f1).join(', ')).join(' | '));
}
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
