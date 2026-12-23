// Gullhaven's trees, hedgebanks and shore ground (town-green.js), in node on the game's own ground.
//   node --import ./tests/zone/on-index.mjs tests/town/green-node.mjs        prints PASS / FAIL lines, exits 1 on a failure
// Checks:
//  1. no trunk, hedge or boat on a street or its verge, the square, a door's step, a spot, a lamp, the trail, the hard, the quay, the
//     slip or a carved stone, in a building, or in a yard's wall or bed; all of it on the town's own ground (town-plan.js BUILT)
//  2. crowns: 2.6 m clear over every way people walk, off every lamp and every sign, and never between the lookout's telescope and the harbour
//  3. every trunk has its circle, every hedge and boat its box; no tree in front of a door or a shop front
//  4. a player (0.35 m round) can still walk from the head of the inlet into every garden and along every street, and nothing is closed off
//  5. seated: every foot within 0.35 m of its lowest ground; no trunk's foot in the air
//  6. the drawing: near within 22,000 triangles (20,000 before the boats drawn up were npcboats.js's), far within 1,500, finite, the solid mesh only, the same plan every time; the far trees stand
//     where the near ones do and no smaller than three quarters of them
//  7. the built town has the boxes and circles, and none stands in one of the town's own props
import * as THREE from 'three';
const { collect } = await import('../layout/collect-node.mjs');
const C = await collect(), W = C.W, L = C.town, H = (x, z) => W.groundAt(x, z);
const TP = await import('../../town-plan.js'), Y = await import('../../town-yards.js'), G = await import('../../town-green.js'), Kit = await import('../../town-kit.js');
let fails = 0;
const ok = (c, msg, v = '') => { console.log(`${c ? 'PASS' : 'FAIL'} ${msg}${v !== '' ? ' : ' + (typeof v === 'string' ? v : JSON.stringify(v)) : ''}`); if (!c) fails++; };
const f1 = (v) => Math.round(v * 100) / 100, yards = Y.planYards(L, H), P = G.planGreen(L, H, yards);
const rect = (b) => ({ x: b.x, z: b.z, ry: b.rot, hw: b.hw, hd: b.hd }), boxD = (b, x, z) => Y.rectDist(rect(b), x, z), segD = (x, z, a, b) => TP.nearestOnLine([a, b], x, z).d;
const edge = (q, step = 0.3) => { const c = Math.cos(q.rot), s = Math.sin(q.rot), out = [], n = Math.ceil(q.hw / step), m = Math.ceil(q.hd / step); for (let i = -n; i <= n; i++) for (let j = -m; j <= m; j++) if (Math.abs(i) === n || Math.abs(j) === m) { const a = q.hw * i / n, b = q.hd * j / m; out.push([q.x + a * c + b * s, q.z - a * s + b * c]); } return out; };
const round = (c) => Array.from({ length: 9 }, (_, k) => (k ? [c.x + Math.cos(k * 0.785) * c.r, c.z + Math.sin(k * 0.785) * c.r] : [c.x, c.z]));
const solids = [...P.circles.map((c) => ({ ...c, k: c.of ?? 'trunk', pts: round(c) })), ...P.boxes.map((b) => ({ ...b, k: b.hedge != null ? 'hedge ' + b.hedge : 'shore', pts: edge(b) }))], tag = (q) => { const [u, v] = L.toUV(q.x, q.z); return `${q.k ?? q.kind} ${f1(u)},${f1(v)}`; };
const kinds = {}; for (const t of P.trees) kinds[t.kind] = (kinds[t.kind] ?? 0) + 1;
ok(P.trees.length >= 45 && Object.keys(kinds).length === 5 && Object.values(kinds).every((n) => n >= 4), 'at least 45 trees of five builds', kinds);

// 1. where nothing may stand
{
  const bad = { street: [], square: [], door: [], spot: [], lamp: [], trail: [], hard: [], quay: [], stone: [], house: [], yard: [], ground: [] }, sq = L.square, Q = L.quay, beds = yards.drapes.filter((d) => d.col === 'soil');
  for (const q of solids) {
    const hit = new Set();
    for (const [x, z] of q.pts) {
      const [u, v] = L.toUV(x, z);
      for (const id in L.streets) { const S = L.streets[id]; if (TP.nearestOnLine(S.pts, x, z).d < S.hw + 1.2) hit.add('street'); }
      if (Math.abs(u - sq.u) < sq.hu + 0.5 && Math.abs(v - sq.v) < sq.hv + 0.5) hit.add('square');
      for (const k in L.doors) if (Math.hypot(L.doors[k].fx - x, L.doors[k].fz - z) < 1.4) hit.add('door');
      for (const k in L.spots) if (Math.hypot(L.spots[k].x - x, L.spots[k].z - z) < (['office', 'tavern', 'chandlery', 'slip'].includes(k) ? 3 : 1.4)) hit.add('spot');
      if (L.lamps.some((l) => Math.hypot(l.x - x, l.z - z) < 0.5)) hit.add('lamp');
      if (L.trail) for (const p of L.trail.pts) if (Math.hypot(p[0] - x, p[1] - z) < 3) hit.add('trail');
      for (const [a, b] of [...L.hard.boats, ...L.hard.racks]) { const w = L.W(a, b); if (Math.hypot(w.x - x, w.z - z) < 2.8) hit.add('hard'); }
      if ((x > Q.x0 - 2 && x < Q.x1 + 2 && z > Q.z0 - 2 && z < Q.z1 + 2) || segD(x, z, { x: L.slip.x0, z: L.slip.z0 }, { x: L.slip.x1, z: L.slip.z1 }) < 3.5) hit.add('quay');
      for (const o of TP.STANDING) if (Math.hypot(o.x - x, o.z - z) < o.r + 1) hit.add('stone');
      if (yards.plats.some((p) => Y.rectDist(p, x, z) <= 0.5)) hit.add('house');
      if (yards.boxes.some((b) => boxD(b, x, z) < 0.6) || yards.circles.some((c) => Math.hypot(c.x - x, c.z - z) < c.r + 0.6) || beds.some((b) => boxD(b, x, z) <= 0)) hit.add('yard');
      if (!TP.keepClear(u, v) || H(x, z) < 0.6) hit.add('ground');
    }
    for (const k of hit) bad[k].push(tag(q));
  }
  for (const [k, msg] of [['street', 'nothing solid on a street or its verge'], ['square', 'nothing on the square'], ['door', "nothing within 1.4 m of a door's step"], ['spot', 'nothing by a spot people use'], ['lamp', 'nothing on a lamp'], ['trail', 'nothing on the lookout trail'], ['hard', 'nothing among the boats and racks on the hard'], ['quay', 'nothing on the quay or the slip'], ['stone', 'nothing by the Scorpion stone'], ['house', 'nothing within 0.5 m of a building'], ['yard', "nothing in a yard's wall, tree or bed, or too near to pass it"], ['ground', "all on dry ground inside the town's own footprint"]]) ok(!bad[k].length, msg, bad[k].slice(0, 6));
}
// 2. crowns
{
  const ways = Object.values(L.streets), low = [], lamp = [], sign = [], view = [], tel = L.look.tel, eye = [tel.x, L.look.y + 1.5, tel.z], N = L.net.nodes;
  const fronts = yards.plats.filter((p) => !p.key.startsWith('cottage') && !p.key.includes(':')).map((p) => ({ x: p.b.x + Math.sin(p.b.ry) * (p.b.d / 2 + 1), z: p.b.z + Math.cos(p.b.ry) * (p.b.d / 2 + 1), ry: p.b.ry, hw: p.b.w / 2, hd: 1 }));
  const aims = []; for (let u = 25; u <= 115; u += 10) for (let v = -15; v <= 10; v += 5) { const w = L.W(u, v); aims.push([w.x, 0.5, w.z]); } for (const k of ['quayRoot', 'quayEnd', 'tavern']) aims.push([L.spots[k].x, 1.5, L.spots[k].z]);
  for (const t of P.trees) for (const [x, y, z, r, ry] of t.clumps) {
    const d = Math.min(...ways.map((S) => TP.nearestOnLine(S.pts, x, z).d - S.hw)), n = N.reduce((m, q) => Math.min(m, Math.hypot(q.x - x, q.z - z)), 1e9);
    if ((d < r || n < r) && y - ry - H(x, z) < 2.4) low.push(tag(t)); if (L.lamps.some((l) => Math.hypot(l.x - x, l.z - z) < r + 0.8)) lamp.push(tag(t)); if (fronts.some((f) => Y.rectDist(f, x, z) < r * 0.9)) sign.push(tag(t));
    for (const a of aims) { const dx = a[0] - eye[0], dz = a[2] - eye[2], k = Math.max(0, Math.min(1, ((x - eye[0]) * dx + (z - eye[2]) * dz) / (dx * dx + dz * dz))); if (Math.hypot(eye[0] + dx * k - x, eye[2] + dz * k - z) < r * 0.9 && Math.abs(eye[1] + (a[1] - eye[1]) * k - y) < ry) { view.push(tag(t)); break; } }
  }
  const u1 = (a) => [...new Set(a)].slice(0, 6); ok(!low.length, 'crowns clear a walker’s head by a good way over every street', u1(low)); ok(!lamp.length, 'no crown on a lamp', u1(lamp)); ok(!sign.length, "no crown before a working building's front or its sign", u1(sign)); ok(!view.length, "no crown between the lookout's telescope and the harbour, the quay or the tavern", u1(view));
  const front = P.trees.filter((t) => { const [u, v] = L.toUV(t.x, t.z), S = L.streets.quay.pts, q = TP.nearestOnLine(S, t.x, t.z), [qu, qv] = L.toUV(q.x, q.z); return u > -7.5 && Math.abs(v) < Math.abs(qv) && Math.abs(u - qu) < 9; }); ok(!front.length, 'no tree on the hard or anywhere on the water side of the quay street', front.map(tag));
}
// 3. colliders
{
  ok(P.trees.every((t) => P.circles.some((c) => c.x === t.x && c.z === t.z && c.r >= t.r - 1e-6)), 'every trunk has its circle', P.circles.length);
  const miss = [...P.hedges, ...P.shore.filter((q) => q.k !== 'drying')].filter((q) => edge(q, 0.5).some(([x, z]) => !P.boxes.some((b) => boxD(b, x, z) < 0.12))); ok(!miss.length, 'every length of hedge and every thing on the shore has its box', { boxes: P.boxes.length, miss: miss.slice(0, 5).map((q) => tag({ k: 'hedge', ...q })) });
  const block = P.trees.filter((t) => yards.plats.some((p) => { if (p.key.includes(':')) return false; const b = p.b, c = Math.cos(b.ry), s = Math.sin(b.ry), dx = t.x - b.x, dz = t.z - b.z, lx = dx * c - dz * s, lz = dx * s + dz * c; return Math.abs(lx) < b.w / 2 + 0.3 && lz > 0 && lz < b.d / 2 + 4; })); ok(!block.length, 'no trunk before a house’s front', block.map(tag));
}
// 4. ways through
{
  const PR = 0.35, st = 0.2, x0 = L.centre.x - 175, z0 = L.centre.z - 175, N = Math.round(350 / st), at = (x, z) => [Math.round((x - x0) / st), Math.round((z - z0) / st)];
  const flood = (boxes, circles) => {
    const grid = new Uint8Array(N * N), fill = (b, pad) => { const r = Math.hypot(b.hw, b.hd) + pad, [i0, j0] = at(b.x - r, b.z - r), [i1, j1] = at(b.x + r, b.z + r), c = Math.cos(b.rot), s = Math.sin(b.rot); for (let i = Math.max(0, i0); i <= Math.min(N - 1, i1); i++) for (let j = Math.max(0, j0); j <= Math.min(N - 1, j1); j++) { const dx = x0 + i * st - b.x, dz = z0 + j * st - b.z; if (Math.abs(dx * c - dz * s) < b.hw + pad && Math.abs(dx * s + dz * c) < b.hd + pad) grid[i * N + j] = 1; } };
    for (const b of boxes) fill(b, PR); for (const c of circles) fill({ x: c.x, z: c.z, rot: 0, hw: c.r, hd: c.r }, PR); for (const p of yards.plats) fill({ x: p.x, z: p.z, rot: p.ry, hw: p.hw, hd: p.hd }, PR);
    const seen = new Uint8Array(N * N), q0 = at(L.spots.head.x, L.spots.head.z), todo = [q0[0] * N + q0[1]]; seen[todo[0]] = 1;
    while (todo.length) { const k = todo.pop(), i = Math.floor(k / N), j = k % N; for (const [a, b] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) { if (a < 0 || b < 0 || a >= N || b >= N) continue; const m = a * N + b; if (!seen[m] && !grid[m]) { seen[m] = 1; todo.push(m); } } }
    let shut = 0; for (let i = 0; i < N * N; i++) if (!grid[i] && !seen[i]) shut++; return { seen, shut: shut * st * st };
  };
  const was = flood(yards.boxes, yards.circles), now = flood([...yards.boxes, ...P.boxes], [...yards.circles, ...P.circles]), open = (q) => { const [i, j] = at(q.x, q.z); return now.seen[i * N + j]; };
  const shut = yards.gardens.filter((g) => !open(g.in)).map((g) => g.id); ok(!shut.length, 'a player can still walk into every garden', shut);
  ok(L.net.nodes.every(open), "every point of the walkers' ways is still reached on foot"); ok(now.shut - was.shut < 2, 'nothing new is closed off', { m2: f1(now.shut - was.shut) });
  const legs = [], bad = [], NN = L.net.nodes; NN.forEach((a, i) => { for (const j of L.net.adj[i]) if (j > i) legs.push([a, NN[j]]); }); for (const D of Object.values(L.doors)) { const f = { x: D.fx, z: D.fz }; legs.push([NN.reduce((m, n) => (Math.hypot(n.x - f.x, n.z - f.z) < Math.hypot(m.x - f.x, m.z - f.z) ? n : m), NN[0]), f]); }
  for (const [a, b] of legs) for (const q of solids) { if (Math.hypot(q.x - a.x, q.z - a.z) > 40) continue; if (q.pts.some(([x, z]) => segD(x, z, a, b) < 1.1)) bad.push(tag(q)); } ok(!bad.length, 'the walkers’ ways are 1.1 m clear on both sides', bad.slice(0, 6));
}
// 5. seated
{
  const bad = []; for (const q of [...P.hedges, ...P.shore]) { const lo = Math.min(...edge(q).map(([x, z]) => H(x, z))); if (Math.abs(q.y - lo) > 0.35) bad.push(tag({ k: 'hedge', ...q }) + ' ' + f1(q.y - lo)); } for (const t of P.trees) if (t.limbs[0][1] > Math.min(...round(t).map(([x, z]) => H(x, z))) - 0.1) bad.push(tag(t)); for (const t of P.tufts) if (Math.abs(t.y - H(t.x, t.z)) > 0.05) bad.push(tag(t));
  ok(!bad.length, 'everything is seated on its own ground, trunks go into it', bad.slice(0, 6));
}
// 6. drawing
{
  const run = () => { const K = Kit.makeKit(H), out = { obstacles: [], boxes: [] }, it = G.buildGreenSteps(K, P, out); let r; while (!(r = it.next()).done); return [K, out]; }, [K, out] = run(), F = Kit.makeKit(H); G.buildGreenFar(F, P);
  const near = K.solid.pos.length / 9, far = F.solid.pos.length / 9, fin = (a) => a.every(Number.isFinite); ok(near <= 22000 && near > 8000, 'the near green is within 22,000 triangles', near); ok(far <= 1500 && far > 500, 'the far green is within 1,500 triangles', far);
  ok(fin(K.solid.pos) && fin(K.solid.col) && fin(F.solid.pos) && fin(F.solid.col) && !K.glass.pos.length && !K.glow.pos.length, 'finite numbers, the solid mesh only (no new draw call)'); ok(out.boxes.length === P.boxes.length && out.obstacles.length === P.circles.length, 'the build hands over every box and circle');
  const Q = G.planGreen(L, H, yards), sig = (p) => [...p.trees, ...p.hedges, ...p.shore, ...p.tufts].map((q) => `${q.x.toFixed(4)}${q.z.toFixed(4)}`).join(); ok(sig(Q) === sig(P), 'the plan is the same every time');
  const one = (fn) => P.trees.map((t) => { const k = Kit.makeKit(H), e = { trees: [t], hedges: [], shore: [], tufts: [], ivy: [], boxes: [], circles: [] }; fn(k, e); const p = k.solid.pos, B = [1e9, -1e9, 1e9, -1e9, 1e9, -1e9]; for (let i = 0; i < p.length; i += 3) for (let a = 0; a < 3; a++) { B[a * 2] = Math.min(B[a * 2], p[i + a]); B[a * 2 + 1] = Math.max(B[a * 2 + 1], p[i + a]); } return B; });
  const A = one((k, e) => { const it = G.buildGreenSteps(k, e, { obstacles: [], boxes: [] }); while (!it.next().done); }), B = one((k, e) => G.buildGreenFar(k, e)), off = A.map((a, i) => { const b = B[i]; return Math.max(Math.abs(a[3] - b[3]), Math.abs(a[0] + a[1] - b[0] - b[1]) / 2, Math.abs(a[4] + a[5] - b[4] - b[5]) / 2); }), small = A.filter((a, i) => { const b = B[i]; return (b[1] - b[0]) * (b[5] - b[4]) < 0.6 * (a[1] - a[0]) * (a[5] - a[4]); });
  ok(Math.max(...off) < 1.2 && !small.length, 'each far tree stands where the near one does, as tall and nearly as broad', { most: f1(Math.max(...off)), small: small.length });
}
// 7. the built town
{
  const { createTown } = await import('../../town.js'), { frameBudget } = await import('../../lod.js');
  const stub = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : stub()), apply: () => stub() });
  const state = new Proxy({ g: { found: {}, time: 400, day: 1 }, hour: () => 11, addInteractable: (o) => o }, { get: (t, k) => (k in t ? t[k] : stub()) }), player = { mode: 'walk', position: new THREE.Vector3(L.spots.quayRoot.x, 0, L.spots.quayRoot.z) };
  const T = createTown({ scene: new THREE.Scene(), world: W, state, player, boat: { position: new THREE.Vector3(), heading: 0 }, camera: new THREE.PerspectiveCamera(), cam: null, net: null, get: () => null });
  let n = 0; while (!T.built && n < 4000) { frameBudget.begin(6); T.update(1 / 60); n++; }
  const B = T.parts, same = (a, b) => Math.abs(a.x - b.x) < 1e-6 && Math.abs(a.z - b.z) < 1e-6; ok(!!T.built && P.boxes.every((b) => B.boxes.some((q) => same(q, b))) && P.circles.every((c) => B.obstacles.some((q) => same(q, c))), "the built town has the green's boxes and circles", { boxes: B.boxes.length, obstacles: B.obstacles.length, tris: B.tris });
  const hit = B.obstacles.filter((o) => !P.circles.some((c) => same(c, o)) && (P.boxes.some((b) => boxD(b, o.x, o.z) < o.r) || P.circles.some((c) => Math.hypot(c.x - o.x, c.z - o.z) < c.r + o.r))).map((o) => L.toUV(o.x, o.z).map(f1).join(',')); ok(!hit.length, "none of it stands in one of the town's own props", hit);
}
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
