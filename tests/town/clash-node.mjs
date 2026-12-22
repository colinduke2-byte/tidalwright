// Gullhaven, everything against everything: what one hand built through what another did (town.js, town-yards.js, town-green.js, town-dress.js).
//   node --import ./tests/zone/on-index.mjs tests/town/clash-node.mjs        Node only, about 15 s. Prints PASS / FAIL lines, exits 1 on a failure.
// The town is built on the game's own ground. Checked, from the plans' records and the built mesh:
//  1. no leaf, limb or trunk of any tree inside a house or its roof, before a door, a window or a sign
//  2. no two solid props through each other by more than 5 cm, and none in a house's walls
//  3. nothing over 0.25 m tall on the streets' paving; on the square only what stands there on purpose (its props have their circles)
//  4. a player (0.35 m round, the game's own boxesNear, obstaclesNear and walkHeight) walks from the quay to every place with a use, every door,
//     every garden, the benches and up to the lookout, and down the quay's stone steps to the shore and back
import * as THREE from 'three';
const { collect } = await import('../layout/collect-node.mjs');
const C = await collect(), W = C.W, H = (x, z) => W.groundAt(x, z);
const { createTown } = await import('../../town.js'), { frameBudget } = await import('../../lod.js');
const Kit = await import('../../town-kit.js'), TP = await import('../../town-plan.js'), Y = await import('../../town-yards.js'), G = await import('../../town-green.js'), Dress = await import('../../town-dress.js');
let fails = 0; const ok = (c, msg, v = '') => { console.log(`${c ? 'PASS' : 'FAIL'} ${msg}${v !== '' ? ' : ' + (typeof v === 'string' ? v : JSON.stringify(v)) : ''}`); if (!c) fails++; };
const stub = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : stub()), apply: () => stub() });
const state = new Proxy({ g: { found: {}, time: 400, day: 1 }, hour: () => 11, addInteractable: (o) => o }, { get: (t, k) => (k in t ? t[k] : stub()) }), player = { mode: 'walk', position: new THREE.Vector3() };
const T = createTown({ scene: new THREE.Scene(), world: W, state, player, boat: { position: new THREE.Vector3(), heading: 0 }, camera: new THREE.PerspectiveCamera(), cam: null, net: null, get: () => null });
{ const q = T.computeLayout().spots.quayRoot; player.position.set(q.x, 0, q.z); } T.install?.();
for (let n = 0; !T.built && n < 4000; n++) { frameBudget.begin(6); T.update(1 / 60); }
const L = T.layout, B = T.parts, yards = L.yards, green = L.green, f1 = (v) => Math.round(v * 10) / 10, uv = (x, z) => L.toUV(x, z).map(f1).join(','), u1 = (a) => [...new Set(a)];
ok(!!T.built && !!yards && !!green, 'the town is built', { obstacles: B.obstacles.length, boxes: B.boxes.length });
const local = (b, x, z) => { const c = Math.cos(b.ry), s = Math.sin(b.ry), dx = x - b.x, dz = z - b.z; return [dx * c - dz * s, dx * s + dz * c]; };

// 1. trees and houses. Each tree is drawn alone and its triangles' corners and middles are put to every house near it
{
  const houses = B.specs.filter((q) => !q.s.market).map(({ key, f, s }) => { const K = Kit.makeKit(H), box = Kit.buildHouse(K, { ...f }, { ...s, ...Dress.kitOptions(key) }); return { key, f, s, rf: box.rf, faces: box.faces }; });
  const pts = (fn) => { const K = Kit.makeKit(H); fn(K); const p = K.solid.pos, out = []; for (let i = 0; i < p.length; i += 9) { for (let k = 0; k < 9; k += 3) out.push([p[i + k], p[i + k + 1], p[i + k + 2]]); out.push([(p[i] + p[i + 3] + p[i + 6]) / 3, (p[i + 1] + p[i + 4] + p[i + 7]) / 3, (p[i + 2] + p[i + 5] + p[i + 8]) / 3]); } return out; };
  const run = (it) => { while (!it.next().done); }, none = { hedges: [], shore: [], tufts: [], ivy: [], boxes: [], circles: [] };
  const trees = [...green.trees.map((t) => ({ t, name: t.kind, P: pts((K) => run(G.buildGreenSteps(K, { trees: [t], ...none }, { obstacles: [], boxes: [] }))) })),
    ...yards.items.filter((q) => q.k === 'tree').map((t) => ({ t, name: 'fruit tree', P: pts((K) => run(Y.buildYardsSteps(K, { ...yards, items: [t], drapes: [], boxes: [], circles: [] }, { obstacles: [], boxes: [] }))) }))];
  const inside = [], before = [];
  for (const { t, name, P } of trees) for (const h of houses) {
    if (Math.hypot(t.x - h.f.x, t.z - h.f.z) > 16) continue; const { f, s, rf } = h, turn = s.ridge === 'z';
    for (const [x, y, z] of P) {
      const [lx, lz] = local(f, x, z), ly = y - f.y, a = Math.abs(turn ? lx : lz), e = Math.abs(turn ? lz : lx), W2 = (turn ? f.w : f.d) / 2 + 0.3, E2 = (turn ? f.d : f.w) / 2 + 0.3;
      if (a < W2 && e < E2 && ly > -0.5 && ly < rf.y1 - a * rf.slope - (s.hip ? Math.max(0, e - rf.Lr) * rf.slope : 0) + 0.05) inside.push(`${name} ${uv(t.x, t.z)} in ${h.key}`);
      if (!s.noDoor && Math.abs(lx - (s.doorX ?? 0)) < 0.8 && lz > f.d / 2 && lz < f.d / 2 + 2 && ly < 2.4) before.push(`${name} ${uv(t.x, t.z)} at the door of ${h.key}`);
      if (s.sign && Math.abs(lx - s.sign.u) < s.sign.w && lz > f.d / 2 && lz < f.d / 2 + 3 && ly > s.sign.y - 1 && ly < s.sign.y + 1) before.push(`${name} ${uv(t.x, t.z)} at the sign of ${h.key}`);
      for (const k in h.faces) { const [px, pz, pr, , ops] = h.faces[k], c = Math.cos(pr), n = Math.sin(pr), dx = lx - px, dz = lz - pz, u = dx * c - dz * n, d = dx * n + dz * c; if (d > 0 && d < 1.1 && ops.some((q) => u > q.u0 && u < q.u1 && ly > q.v0 && ly < q.v1)) before.push(`${name} ${uv(t.x, t.z)} at a window of ${h.key}`); }
    }
  }
  ok(!inside.length, 'no part of a tree inside a house or its roof', u1(inside)); ok(!before.length, 'no part of a tree before a door, a window or a sign', u1(before));
}

// 2. solid against solid. The town's own props (town.js, town-dress.js) are known by their circles: circles that touch and were made one after another are one prop
{
  const same = (a, b) => Math.abs(a.x - b.x) < 1e-6 && Math.abs(a.z - b.z) < 1e-6, mine = new Set([...yards.circles, ...green.circles].map((c) => c.x.toFixed(3) + c.z.toFixed(3))), Q = L.quay;
  const props = B.obstacles.map((o, i) => ({ ...o, i })).filter((o) => !o.room && !mine.has(o.x.toFixed(3) + o.z.toFixed(3)) && !(o.x > Q.x0 - 3.5 && o.x < Q.x1 + 3.5 && o.z > Q.z0 - 3.5 && o.z < Q.z1 + 3.5) && Math.hypot(o.x - L.centre.x, o.z - L.centre.z) < 150);   // (o.room: the furniture of the rooms you can walk into, town-rooms.js; tests/town/rooms-node.mjs has those)
  const g = []; props.forEach((o, k) => { const p = props[k - 1]; g[k] = p && o.i - p.i <= 2 && Math.hypot(p.x - o.x, p.z - o.z) < p.r + o.r + 0.75 ? g[k - 1] : k; });
  props.forEach((o, k) => { for (let j = Math.max(0, k - 4); j < k; j++) if (o.i - props[j].i <= 4 && Math.min(o.r, props[j].r) > 0.2 && Math.hypot(props[j].x - o.x, props[j].z - o.z) < props[j].r + o.r) { const a = g[k], b = g[j]; for (let q = 0; q <= k; q++) if (g[q] === a) g[q] = b; } });
  const deep = [], pp = (o) => uv(o.x, o.z), rect = (b) => ({ x: b.x, z: b.z, ry: b.rot, hw: b.hw, hd: b.hd });
  for (let i = 0; i < props.length; i++) for (let j = i + 1; j < props.length; j++) if (g[i] !== g[j] && Math.hypot(props[i].x - props[j].x, props[i].z - props[j].z) < props[i].r + props[j].r - 0.05) deep.push(`prop ${pp(props[i])} r${props[i].r} and ${pp(props[j])} r${props[j].r}`);
  const boxes = [...yards.boxes.map((b) => ['yard', b]), ...green.boxes.map((b) => ['green', b])], round = [...yards.circles.map((c) => ['yard', c]), ...green.circles.map((c) => ['tree', c])];
  for (const o of props) { for (const [n, b] of boxes) if (Y.rectDist(rect(b), o.x, o.z) < o.r - 0.05) deep.push(`prop ${pp(o)} r${o.r} in ${n} box ${pp(b)}`); for (const [n, c] of round) if (Math.hypot(c.x - o.x, c.z - o.z) < c.r + o.r - 0.05) deep.push(`prop ${pp(o)} in ${n} ${pp(c)}`); }
  for (const [n, c] of round) { for (const [m, b] of boxes) if (Y.rectDist(rect(b), c.x, c.z) < c.r - 0.05) deep.push(`${n} ${pp(c)} in ${m} box ${pp(b)}`); for (const [m, d] of round) if (d !== c && Math.hypot(c.x - d.x, c.z - d.z) < c.r + d.r - 0.05) deep.push(`${n} ${pp(c)} and ${m} ${pp(d)}`); }
  for (const [, b] of boxes.slice(yards.boxes.length)) for (const c of yards.boxes) if (TP.overlap(TP.corners({ x: b.x, z: b.z, ry: b.rot, w: b.hw * 2 - 0.1, d: b.hd * 2 - 0.1 }), TP.corners({ x: c.x, z: c.z, ry: c.rot, w: c.hw * 2, d: c.hd * 2 }))) deep.push(`green box ${pp(b)} in yard box ${pp(c)}`);
  ok(!deep.length, 'no two solid props through each other by more than 5 cm', u1(deep));
  const wall = []; for (const p of yards.plats) { const R = p.key.includes(':') ? p : { x: p.b.x, z: p.b.z, ry: p.b.ry, hw: p.b.w / 2, hd: p.b.d / 2 }; for (const o of props) if (!same(o, p) && Y.rectDist(R, o.x, o.z) < Math.min(o.r - 0.05, 0.12)) wall.push(`prop ${pp(o)} r${o.r} in ${p.key}`); }
  ok(!wall.length, "no prop in a house's walls or its lean-to", u1(wall));
}

// 3. the paving, from the mesh: every triangle cut to 0.3 m pieces
{
  const p = B.mesh.geometry.attributes.position, ix = B.mesh.geometry.index, n = ix ? ix.count : p.count, V = (i) => { const k = ix ? ix.getX(i) : i; return [p.getX(k), p.getY(k), p.getZ(k)]; }, bad = new Map(), sq = L.square;
  const ways = Object.values(L.streets).map((S) => ({ ...S, id: Object.keys(L.streets).find((k) => L.streets[k] === S) })), near = (x, z, d) => B.obstacles.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + d);
  const fronts = B.specs.map((q) => q.f), stoop = (x, z) => fronts.some((f) => { const [a, b] = local(f, x, z); return b > f.d / 2 && b < f.d / 2 + 4.2 && Math.abs(a) < (f.noDoor ? f.w / 2 : 1.1); });   // a house's own steps may end on the first 0.45 m of the paving
  const look = (x, y, z) => {
    const h = y - H(x, z); if (h < 0.25 || h > 2.1) return; const [u, v] = L.toUV(x, z);
    if (Math.abs(u - sq.u) < sq.hu - 0.1 && Math.abs(v - sq.v) < sq.hv - 0.1) { if (Math.abs(v - sq.v) > 1.5 && near(x, z, 0.9)) return; bad.set('square ' + uv(x, z), f1(h)); return; }
    for (const S of ways) { const q = TP.nearestOnLine(S.pts, x, z); if ((q.i === 0 && q.t === 0) || (q.i === S.pts.length - 2 && q.t === 1)) continue; if (stoop(x, z) && Math.hypot(S.pts[S.pts.length - 1].x - x, S.pts[S.pts.length - 1].z - z) < 1.6) continue;   // (the school's steps come down onto the end of its street)
      if (q.d > S.hw - (stoop(x, z) ? 0.45 : 0.12)) continue; if (S.steps && h < 0.45) continue; bad.set(S.id + ' ' + uv(x, z), f1(h)); }
  };
  const box = [Infinity, -Infinity, Infinity, -Infinity]; for (const S of ways) for (const q of S.pts) { box[0] = Math.min(box[0], q.x - 12); box[1] = Math.max(box[1], q.x + 12); box[2] = Math.min(box[2], q.z - 12); box[3] = Math.max(box[3], q.z + 12); }
  for (let i = 0; i < n; i += 3) {
    const a = V(i), b = V(i + 1), c = V(i + 2); if (a[0] < box[0] || a[0] > box[1] || a[2] < box[2] || a[2] > box[3]) continue; const lo = Math.min(a[1], b[1], c[1]); if (lo > 22) continue;
    const m = Math.min(40, Math.ceil(Math.max(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), Math.hypot(a[0] - c[0], a[1] - c[1], a[2] - c[2]), Math.hypot(c[0] - b[0], c[1] - b[1], c[2] - b[2])) / 0.3));
    for (let j = 0; j <= m; j++) for (let k = 0; j + k <= m; k++) { const s = j / m, t = k / m; look(a[0] + (b[0] - a[0]) * s + (c[0] - a[0]) * t, a[1] + (b[1] - a[1]) * s + (c[1] - a[1]) * t, a[2] + (b[2] - a[2]) * s + (c[2] - a[2]) * t); }
  }
  ok(!bad.size, 'nothing over 0.25 m tall on the paving but what stands on the square (and the foot of a doorstep)', bad.size ? { places: bad.size, first: [...bad].slice(0, 24).map((q) => q.join(' h')) } : '');
  const on = B.obstacles.filter((o) => { const [u, v] = L.toUV(o.x, o.z); return Math.abs(u - sq.u) < sq.hu + 1 && Math.abs(v - sq.v) < sq.hv + 1 ? Math.abs(v - sq.v) < 1.5 + o.r : ways.some((S) => TP.nearestOnLine(S.pts, o.x, o.z).d < S.hw + o.r - 0.1); }).map((o) => `${uv(o.x, o.z)} r${o.r}`); ok(!on.length, 'nothing a walker bumps into reaches over the paving of a street', on);
}

// 4. on foot. The game's own colliders painted on a 0.2 m grid, then flooded from the quay; a step up or down of 0.5 m or more is no way through
{
  const PR = 0.35, st = 0.2, xs = [L.look.x, L.centre.x - 160, L.centre.x + 160], zs = [L.look.z, L.centre.z - 160, L.centre.z + 160], x0 = Math.min(...xs) - 15, z0 = Math.min(...zs) - 15, NX = Math.ceil((Math.max(...xs) + 15 - x0) / st), NZ = Math.ceil((Math.max(...zs) + 15 - z0) / st), grid = new Uint8Array(NX * NZ), at = (x, z) => [Math.round((x - x0) / st), Math.round((z - z0) / st)];
  const fill = (x, z, r, hit) => { const [i0, j0] = at(x - r, z - r), [i1, j1] = at(x + r, z + r); for (let i = Math.max(0, i0); i <= Math.min(NX - 1, i1); i++) for (let j = Math.max(0, j0); j <= Math.min(NZ - 1, j1); j++) if (hit(x0 + i * st, z0 + j * st)) grid[i * NZ + j] = 1; };
  const mx = x0 + NX * st / 2, mz = z0 + NZ * st / 2, obs = W.obstaclesNear(mx, mz, 420).slice(), box = W.boxesNear(mx, mz, 420).slice(); ok(B.obstacles.every((o) => obs.includes(o)) && B.boxes.every((b) => box.includes(b)), "the world hands a walker every one of the town's colliders", { circles: obs.length, boxes: box.length });
  for (const o of obs) if (!o.bush) fill(o.x, o.z, o.r + PR, (x, z) => (x - o.x) ** 2 + (z - o.z) ** 2 < (o.r + PR - 0.01) ** 2);
  for (const b of box) { const c = Math.cos(b.rot), s = Math.sin(b.rot); fill(b.x, b.z, Math.hypot(b.hw, b.hd) + PR * 1.5, (x, z) => { const dx = x - b.x, dz = z - b.z; return Math.abs(dx * c - dz * s) < b.hw + PR - 0.01 && Math.abs(dx * s + dz * c) < b.hd + PR - 0.01; }); }
  const tr = L.trail.pts.map((p) => ({ x: p[0], z: p[1] })), hgt = new Float32Array(NX * NZ).fill(NaN), hAt = (k) => (Number.isNaN(hgt[k]) ? (hgt[k] = W.walkHeight(x0 + Math.floor(k / NZ) * st, z0 + (k % NZ) * st)) : hgt[k]);
  const far = new Uint8Array(NX * NZ); { const mark = (x, z, r) => { const [i0, j0] = at(x - r, z - r), [i1, j1] = at(x + r, z + r); for (let i = Math.max(0, i0); i <= Math.min(NX - 1, i1); i++) far.fill(1, i * NZ + Math.max(0, j0), i * NZ + Math.min(NZ, j1)); }; mark(L.centre.x, L.centre.z, 155); for (const p of tr) mark(p.x, p.z, 4); mark(L.look.x, L.look.z, 7); }   // the town, and a strip along the trail
  const q0 = at(L.spots.quayRoot.x, L.spots.quayRoot.z), seen = new Uint8Array(NX * NZ), todo = [q0[0] * NZ + q0[1]]; seen[todo[0]] = 1;
  while (todo.length) { const k = todo.pop(), i = Math.floor(k / NZ), j = k % NZ, h = hAt(k); for (const [a, b] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) { if (a < 0 || b < 0 || a >= NX || b >= NZ) continue; const m = a * NZ + b; if (seen[m] || grid[m] || !far[m]) continue; const g = hAt(m); if (g < -0.6 || Math.abs(g - h) > 0.5) continue; seen[m] = 1; todo.push(m); } }
  const got = (x, z, r = 0.3) => { const [i, j] = at(x, z), n = Math.ceil(r / st); for (let a = -n; a <= n; a++) for (let b = -n; b <= n; b++) if (Math.hypot(a, b) * st <= r + 1e-6 && seen[(i + a) * NZ + j + b]) return true; return false; };
  const miss = (list) => list.filter(([, x, z, r]) => !got(x, z, r)).map(([n, x, z]) => `${n} ${uv(x, z)}`), show = (m, msg, n) => ok(!m.length, msg, m.length ? m : n);
  const spots = [...Object.entries(L.spots).map(([k, s]) => [k, s.x, s.z]), ['job board', L.boardAt.x, L.boardAt.z], ['stall', L.stallAt.x, L.stallAt.z, 0.9]]; show(miss(spots), 'every place with a use is reached on foot from the quay', spots.length);
  const doors = Object.entries(L.doors).map(([k, d]) => [k, d.fx, d.fz]); show(miss(doors), 'every door', doors.length);
  const gates = yards.gardens.flatMap((g) => [[g.id + ' gate', g.gate.x, g.gate.z, 0.4], [g.id, g.in.x, g.in.z]]); show(miss(gates), 'every gate and garden', gates.length);
  const seats = B.benches.filter((b) => b.face != null).map((b, i) => ['bench ' + i, b.x + Math.sin(b.face) * 1.35, b.z + Math.cos(b.face) * 1.35, 0.4]); show(miss(seats), 'the open side of every bench that stands alone', seats.length);
  show(miss([['the lookout', L.look.x, L.look.z, 1], ['the telescope', L.look.tel.x, L.look.tel.z, 1.6], ...tr.filter((_, i) => i % 6 === 0).map((p, i) => ['trail ' + i * 6, p.x, p.z, 0.6])]), 'the whole trail, the lookout and its telescope');
  { const S = B.walk.filter((s) => s.y < L.quay.y - 0.05).sort((a, b) => b.y - a.y), mid = S.map((s) => [(s.x0 + s.x1) / 2, (s.z0 + s.z1) / 2]), end = S.length && mid[S.length - 1], up = S.map((s, i) => (i ? S[i - 1].y : L.quay.y) - s.y);
    show(S.length < 3 ? ['no steps'] : [...miss(mid.map(([x, z], i) => ['step ' + i, x, z, 0.3])), ...up.filter((d) => d > 0.3 || d < 0).map((d) => 'rise ' + f1(d)), ...(S[S.length - 1].y - H(...end) > 0.35 ? ['the last step hangs ' + f1(S[S.length - 1].y - H(...end))] : [])], "down the quay's stone steps to the shore, and back up", { steps: S.length, last: S.length ? f1(S[S.length - 1].y - H(...end)) : 0 }); }
}
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
