// Gullhaven's yards (town-yards.js), in node on the game's own ground: the gardens, lane walls and terraces between the buildings.
//   node --import ./tests/zone/on-index.mjs tests/town/yards-node.mjs        prints PASS / FAIL lines, exits 1 on a failure
// Checks:
//  1. nothing solid on a street or its paving, the square, a door's step, a spot, a lamp, the trail, the hard, the quay, the slip or a
//     carved stone, and none of it in a building; everything stays in the town's own ground (town-plan.js BUILT)
//  2. every wall, hedge, terrace and solid thing has its box or circle, and the boxes cover the walls they stand for
//  3. each garden has a way in at least 1.4 m wide, and a player (0.35 m round) can walk from the street through it to the garden and
//     back; nothing bigger than a nook between two garden walls is closed off; no gap between 0.25 and 1.2 m between a wall and a house
//  4. seated: every piece's foot within 0.35 m of the lowest ground under it, and never swallowed
//  5. the walkers' ways (every leg of the network, the lanes either side of it, the step to every door and spot) stay 0.45 m clear
//  6. the drawing: near triangles within 34,000 and far within 1,500, all numbers finite, the same plan every time
//  7. the built town carries the yards' boxes and circles, and no prop built before them stands in one
import * as THREE from 'three';
const { collect } = await import('../layout/collect-node.mjs');
const C = await collect(), W = C.W, L = C.town, H = (x, z) => W.groundAt(x, z);
const TP = await import('../../town-plan.js'), Y = await import('../../town-yards.js'), Kit = await import('../../town-kit.js');
let fails = 0;
const ok = (c, msg, v = '') => { console.log(`${c ? 'PASS' : 'FAIL'} ${msg}${v !== '' ? ' : ' + (typeof v === 'string' ? v : JSON.stringify(v)) : ''}`); if (!c) fails++; };
const f1 = (v) => (Math.round(v * 100) / 100), P = Y.planYards(L, H), solids = P.items.filter((q) => q.solid);
const boxD = (b, x, z) => Y.rectDist({ x: b.x, z: b.z, ry: b.rot, hw: b.hw, hd: b.hd }, x, z);
const edge = (q, step = 0.25) => { const c = Math.cos(q.rot), s = Math.sin(q.rot), out = [], n = Math.ceil(q.hw / step), m = Math.ceil(q.hd / step); for (let i = -n; i <= n; i++) for (let j = -m; j <= m; j++) if (Math.abs(i) === n || Math.abs(j) === m) { const a = q.hw * i / n, b = q.hd * j / m; out.push([q.x + a * c + b * s, q.z - a * s + b * c]); } return out; };
const segD = (x, z, a, b) => TP.nearestOnLine([a, b], x, z).d, tag = (q) => { const [u, v] = L.toUV(q.x, q.z); return `${q.k}${q.own ? '/' + q.own : ''} ${f1(u)},${f1(v)}`; };

// 1. where nothing may stand
{
  const bad = { street: [], square: [], door: [], spot: [], lamp: [], trail: [], hard: [], quay: [], stone: [], house: [], ground: [] }, sq = L.square, Q = L.quay;
  for (const q of solids) {
    const hit = new Set();
    for (const [x, z] of edge(q)) {
      const [u, v] = L.toUV(x, z);
      for (const id in L.streets) { const S = L.streets[id], d = TP.nearestOnLine(S.pts, x, z).d; if (d < S.hw + (q.k === 'rail' ? 0.3 : 1.2)) hit.add('street'); }
      if (Math.abs(u - sq.u) < sq.hu + 0.5 && Math.abs(v - sq.v) < sq.hv + 0.5) hit.add('square');
      for (const k in L.doors) if (Math.hypot(L.doors[k].fx - x, L.doors[k].fz - z) < 1.4) hit.add('door');
      for (const k in L.spots) if (Math.hypot(L.spots[k].x - x, L.spots[k].z - z) < (['office', 'tavern', 'chandlery', 'slip'].includes(k) ? 3 : 1.4)) hit.add('spot');
      for (const l of L.lamps) if (Math.hypot(l.x - x, l.z - z) < 0.4) hit.add('lamp');
      if (L.trail) for (const p of L.trail.pts) if (Math.hypot(p[0] - x, p[1] - z) < 3) hit.add('trail');
      for (const [a, b] of [...L.hard.boats, ...L.hard.racks]) { const w = L.W(a, b); if (Math.hypot(w.x - x, w.z - z) < 2.8) hit.add('hard'); }
      if (x > Q.x0 - 2 && x < Q.x1 + 2 && z > Q.z0 - 2 && z < Q.z1 + 2) hit.add('quay');
      if (segD(x, z, { x: L.slip.x0, z: L.slip.z0 }, { x: L.slip.x1, z: L.slip.z1 }) < 3.5) hit.add('quay');
      for (const o of TP.STANDING) if (Math.hypot(o.x - x, o.z - z) < o.r + 1) hit.add('stone');
      for (const p of P.plats) if (Y.rectDist(p, x, z) <= 0) hit.add('house');
      if (!TP.keepClear(u, v) || H(x, z) < 0.6) hit.add('ground');
    }
    for (const k of hit) bad[k].push(tag(q));
  }
  for (const [k, msg] of [['street', 'no solid piece on a street or its verge'], ['square', 'none on the square'], ['door', "none within 1.4 m of a door's step"], ['spot', 'none by a spot people use'], ['lamp', 'none on a lamp'], ['trail', 'none on the lookout trail'], ['hard', 'none among the boats and racks on the hard'], ['quay', 'none on the quay or the slip'], ['stone', 'none by the Scorpion stone'], ['house', 'none in a building, its plot or its lean-to'], ['ground', "all on dry ground inside the town's own footprint"]]) ok(!bad[k].length, msg, bad[k].slice(0, 6));
}
// 2. colliders
{
  const miss = []; for (const q of solids) if (q.solid === 'circle') { if (!P.circles.some((c) => c.x === q.x && c.z === q.z && c.r >= q.r - 1e-6)) miss.push(tag(q)); } else for (const [x, z] of edge(q, 0.5)) if (!P.boxes.some((b) => boxD(b, x, z) < 0.03)) { miss.push(tag(q)); break; }
  ok(!miss.length, 'every solid piece is covered by a box or a circle', { solids: solids.length, boxes: P.boxes.length, circles: P.circles.length, miss: miss.slice(0, 5) });
  const soft = P.items.filter((q) => !q.solid && !['row', 'flowers', 'rhubarb', 'rose', 'espalier'].includes(q.k) && !q.on); ok(!soft.length, 'what has no collider is only low plants and climbers', soft.map(tag));
  ok(P.boxes.every((b) => b.top > H(b.x, b.z) && b.top < H(b.x, b.z) + 3.2), 'box tops are the pieces’ own (the camera reads them)');
}
// 3. ways in, pockets
{
  const PR = 0.35, st = 0.2, x0 = L.centre.x - 175, z0 = L.centre.z - 175, N = Math.round(350 / st), grid = new Uint8Array(N * N), at = (x, z) => [Math.round((x - x0) / st), Math.round((z - z0) / st)];
  const fill = (b, pad) => { const r = Math.hypot(b.hw, b.hd) + pad, [i0, j0] = at(b.x - r, b.z - r), [i1, j1] = at(b.x + r, b.z + r), c = Math.cos(b.rot), s = Math.sin(b.rot); for (let i = Math.max(0, i0); i <= Math.min(N - 1, i1); i++) for (let j = Math.max(0, j0); j <= Math.min(N - 1, j1); j++) { const dx = x0 + i * st - b.x, dz = z0 + j * st - b.z; if (Math.abs(dx * c - dz * s) < b.hw + pad && Math.abs(dx * s + dz * c) < b.hd + pad) grid[i * N + j] = 1; } };
  for (const b of P.boxes) fill(b, PR); for (const c of P.circles) fill({ x: c.x, z: c.z, rot: 0, hw: c.r, hd: c.r }, PR); for (const p of P.plats) fill({ x: p.x, z: p.z, rot: p.ry, hw: p.hw, hd: p.hd }, PR);
  const seen = new Uint8Array(N * N), q0 = at(L.spots.head.x, L.spots.head.z), todo = [q0[0] * N + q0[1]]; seen[todo[0]] = 1;
  while (todo.length) { const k = todo.pop(), i = Math.floor(k / N), j = k % N; for (const [a, b] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) { if (a < 0 || b < 0 || a >= N || b >= N) continue; const m = a * N + b; if (!seen[m] && !grid[m]) { seen[m] = 1; todo.push(m); } } }
  const shut = P.gardens.filter((g) => { const [i, j] = at(g.in.x, g.in.z); return !seen[i * N + j]; }).map((g) => g.id);
  ok(P.gardens.length >= 15 && !shut.length, 'a player can walk from the street into every garden', { gardens: P.gardens.length, shut });
  // Take each garden's gate on its own: the clear width along the wall line at the gate
  const narrow = P.gardens.filter((g) => !g.open).map((g) => { const l = Math.hypot(g.gate.nx, g.gate.nz), tx = -g.gate.nz / l, tz = g.gate.nx / l; let w = 0; for (const sd of [1, -1]) for (let a = 0; a < 1.5; a += 0.02) { const x = g.gate.x + tx * a * sd, z = g.gate.z + tz * a * sd; if (P.boxes.some((b) => boxD(b, x, z) <= 0) || P.plats.some((p) => Y.rectDist(p, x, z) <= 0)) break; w += 0.02; } return [g.id, f1(w)]; }).filter(([, w]) => w < 1.4);
  ok(!narrow.length, 'every gate is at least 1.4 m wide', narrow);
  const pocket = {}; let n = 0; for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) if (!grid[i * N + j] && !seen[i * N + j]) { const [u, v] = L.toUV(x0 + i * st, z0 + j * st); pocket[`${Math.round(u / 4) * 4},${Math.round(v / 4) * 4}`] = (pocket[`${Math.round(u / 4) * 4},${Math.round(v / 4) * 4}`] ?? 0) + 1; n++; }
  const most = Math.max(0, ...Object.values(pocket)) * st * st; ok(most < 1.5, 'no pocket bigger than a nook between two garden walls is closed off (nobody can get into one)', { m2: f1(most), nooks: Object.keys(pocket).length });
  const slit = []; for (const q of solids) for (const p of P.plats) { if (Math.hypot(p.x - q.x, p.z - q.z) > 14) continue; let d = 1e9; for (const [x, z] of edge(q)) d = Math.min(d, Y.rectDist(p, x, z)); if (d > (q.k === 'rail' ? 0.7 : 0.27) && d < 1.2) slit.push(`${tag(q)} ${f1(d)} from ${p.key}`); }
  ok(!slit.length, 'no slit between a wall and a house: they touch, or leave 1.2 m (a handrail beside a plot: too narrow to enter, or 1.2 m)', slit.slice(0, 6));
}
// 4. seated on the ground
{
  const bad = []; for (const q of P.items) { if (q.on) continue; let lo = 1e9, hi = -1e9; for (const [x, z] of q.solid === 'circle' ? [[q.x, q.z]] : edge(q)) { const h = H(x, z); lo = Math.min(lo, h); hi = Math.max(hi, h); } if (Math.abs(q.y - lo) > 0.35) bad.push(`${tag(q)} foot ${f1(q.y - lo)}`); if (q.k !== 'row' && q.k !== 'flowers' && q.top - hi < 0.05) bad.push(`${tag(q)} swallowed`); if (q.k === 'wall' && q.hw > 0.76) bad.push(`${tag(q)} longer than 1.5 m`); }
  ok(!bad.length, 'every piece is seated within 0.35 m of its lowest ground, none swallowed, wall pieces at most 1.5 m', bad.slice(0, 6));
}
// 5. the walkers
{
  const N = L.net.nodes, legs = [], bad = []; N.forEach((a, i) => { for (const j of L.net.adj[i]) if (j > i) { const b = N[j], l = Math.hypot(b.x - a.x, b.z - a.z) || 1, nx = -(b.z - a.z) / l, nz = (b.x - a.x) / l; for (const o of [-0.7, 0, 0.7]) legs.push([{ x: a.x + nx * o, z: a.z + nz * o }, { x: b.x + nx * o, z: b.z + nz * o }, 'street']); } });
  const near = (q) => N.reduce((m, n) => (Math.hypot(n.x - q.x, n.z - q.z) < Math.hypot(m.x - q.x, m.z - q.z) ? n : m), N[0]);
  for (const k in L.spots) legs.push([near(L.spots[k]), L.spots[k], 'spot ' + k]); for (const k in L.doors) { const D = L.doors[k], f = { x: D.fx, z: D.fz }; legs.push([near(f), f, 'door ' + k], [f, { x: D.x, z: D.z }, 'door ' + k]); }
  for (const [a, b, what] of legs) { const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.25); for (let i = 0; i <= n; i++) { const x = a.x + (b.x - a.x) * i / Math.max(1, n), z = a.z + (b.z - a.z) * i / Math.max(1, n); const h = P.boxes.find((q) => boxD(q, x, z) < 0.45) || P.circles.find((c) => Math.hypot(c.x - x, c.z - z) < c.r + 0.45); if (h) { const [u, v] = L.toUV(h.x, h.z); bad.push(`${what} by ${f1(u)},${f1(v)}`); break; } } }
  ok(!bad.length, "the walkers' ways, their lanes and the steps to every door and spot are 0.45 m clear", bad.slice(0, 6));
}
// 6. drawing
{
  const run = () => { const K = Kit.makeKit(H), out = { obstacles: [], boxes: [] }; let r; const it = Y.buildYardsSteps(K, P, out); while (!(r = it.next()).done); return [K, out]; }, [K, out] = run(), F = Kit.makeKit(H); Y.buildYardsFar(F, P);
  const near = K.solid.pos.length / 9, far = F.solid.pos.length / 9, fin = (a) => a.every((v) => Number.isFinite(v));
  ok(near <= 34000 && near > 15000, 'the near yards are within 34,000 triangles', near); ok(far <= 1500 && far > 300, 'the far yards are within 1,500 triangles', far);
  ok(fin(K.solid.pos) && fin(K.solid.col) && fin(F.solid.pos) && fin(F.solid.col) && !K.glass.pos.length && !K.glow.pos.length, 'finite numbers, the solid mesh only (no new draw call)');
  ok(out.boxes.length === P.boxes.length && out.obstacles.length === P.circles.length, 'the build hands over every box and circle');
  const Q = Y.planYards(L, H), sig = (p) => p.items.map((q) => `${q.k}${q.x.toFixed(4)}${q.z.toFixed(4)}${q.top.toFixed(4)}`).join(); ok(sig(Q) === sig(P), 'the plan is the same every time');
}
// 7. the built town
{
  const { createTown } = await import('../../town.js'), { frameBudget } = await import('../../lod.js');
  const stub = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : stub()), apply: () => stub() });
  const state = new Proxy({ g: { found: {}, time: 400, day: 1 }, hour: () => 11, addInteractable: (o) => o }, { get: (t, k) => (k in t ? t[k] : stub()) }), player = { mode: 'walk', position: new THREE.Vector3(L.spots.quayRoot.x, 0, L.spots.quayRoot.z) };
  const T = createTown({ scene: new THREE.Scene(), world: W, state, player, boat: { position: new THREE.Vector3(), heading: 0 }, camera: new THREE.PerspectiveCamera(), cam: null, net: null, get: () => null });
  let n = 0; while (!T.built && n < 4000) { frameBudget.begin(6); T.update(1 / 60); n++; }
  const B = T.parts; ok(!!T.built && P.boxes.every((b) => B.boxes.some((q) => Math.abs(q.x - b.x) < 1e-6 && Math.abs(q.z - b.z) < 1e-6)), "the built town has the yards' boxes", { boxes: B.boxes.length, tris: B.tris });
  const mine = (o) => P.circles.some((c) => Math.abs(c.x - o.x) < 1e-6 && Math.abs(c.z - o.z) < 1e-6), hit = B.obstacles.filter((o) => !mine(o) && (P.boxes.some((b) => boxD(b, o.x, o.z) < o.r) || P.circles.some((c) => Math.hypot(c.x - o.x, c.z - o.z) < c.r + o.r))).map((o) => L.toUV(o.x, o.z).map(f1).join(','));
  ok(!hit.length, "no yard piece stands in one of the town's own props", hit);
}
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
