// Gullhaven's paving and street lamps (town-kit.js buildStreet, buildSquare; town.js layoutGen), in node on the game's own ground.
//   node --import ./tests/zone/on-index.mjs tests/town/streets-node.mjs        prints PASS / FAIL lines, exits 1 on a failure
// Checks: the lamps stand on the verge, clear of paving, doors and garden gates; the paving faces up and lies near the walkers' ground;
// no two layers of setts or flags where streets meet; no kerb or grass inside another street or the square; the triangles.
const { collect } = await import('../layout/collect-node.mjs');
const C = await collect(), W = C.W, L = C.town, H = (x, z) => W.groundAt(x, z);
const TP = await import('../../town-plan.js'), Y = await import('../../town-yards.js'), Kit = await import('../../town-kit.js');
let fails = 0;
const ok = (c, msg, v = '') => { console.log(`${c ? 'PASS' : 'FAIL'} ${msg}${v !== '' ? ' : ' + (typeof v === 'string' ? v : JSON.stringify(v)) : ''}`); if (!c) fails++; };
const f2 = (v) => Math.round(v * 100) / 100, uv = (x, z) => L.toUV(x, z).map(f2).join(','), sq = L.square, Q = L.quay;
const edge = (x, z, ways = L.paving) => Math.min(...ways.map((w) => TP.nearestOnLine(w.pts, x, z).d - w.hw)), inSq = (x, z, pad = 0) => { const [u, v] = L.toUV(x, z); return Math.abs(u - sq.u) < sq.hu + pad && Math.abs(v - sq.v) < sq.hv + pad; };
const onQuay = (x, z) => x > Q.x0 && x < Q.x1 && z > Q.z0 && z < Q.z1;

// 1. the lamps
{
  const gates = Y.planYards(L, H).gardens, bad = [];
  for (const l of L.lamps) {
    if (onQuay(l.x, l.z)) continue;
    if (!inSq(l.x, l.z) && edge(l.x, l.z) < 0.4) bad.push(`paving ${uv(l.x, l.z)}`);
    for (const k in L.doors) { const D = L.doors[k]; if (TP.nearestOnLine([{ x: D.x, z: D.z }, { x: D.fx + D.nx * 2, z: D.fz + D.nz * 2 }], l.x, l.z).d < 1) bad.push(`${k} ${uv(l.x, l.z)}`); }
    for (const g of gates) if (Math.hypot(g.gate.x - l.x, g.gate.z - l.z) < 1.2) bad.push(`gate ${g.id} ${uv(l.x, l.z)}`);
  }
  ok(!bad.length && L.lamps.length >= 19, 'every lamp stands on a verge, a corner of the square or the quay: off the paving, clear of doors and gates', { n: L.lamps.length, bad });
}

// 2. the meshes, street by street
const tris = (K, y = 0.6) => { const p = K.solid.pos, out = []; for (let i = 0; i < p.length; i += 9) { const ux = p[i + 3] - p[i], uy = p[i + 4] - p[i + 1], uz = p[i + 5] - p[i + 2], vx = p[i + 6] - p[i], vy = p[i + 7] - p[i + 1], vz = p[i + 8] - p[i + 2], nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz) || 1; if (Math.abs(ny / l) > y) out.push({ p: p.slice(i, i + 9), up: ny > 0, area: l / 2, x: (p[i] + p[i + 3] + p[i + 6]) / 3, y: (p[i + 1] + p[i + 4] + p[i + 7]) / 3, z: (p[i + 2] + p[i + 5] + p[i + 8]) / 3 }); } return out; };
const o = { ways: L.paving, square: sq, quay: Q, doors: Object.values(L.doors) }, built = L.paving.map((w) => { const K = Kit.makeKit(H); Kit.buildStreet(K, w.pts, { ...o, ...w }); return { w, K, t: tris(K) }; });
const Ks = Kit.makeKit(H); Kit.buildSquare(Ks, sq, { ways: L.paving }); const st = tris(Ks);
const all = [...built.flatMap((b) => b.t), ...st], down = all.filter((t) => !t.up);
ok(!down.length, 'setts, treads, kerb tops, grass and flags all face up', down.slice(0, 9).map((t) => uv(t.x, t.z) + ' ' + t.area.toFixed(4)));
{ const off = built.filter((b) => !b.w.steps).concat([{ t: st }]).flatMap((b) => b.t).filter((t) => Math.abs(t.y - H(t.x, t.z)) > 0.2).map((t) => `${uv(t.x, t.z)} ${f2(t.y - H(t.x, t.z))}`); ok(!off.length, 'the level paving and its kerbs lie within 0.2 m (kerbs 0.14) of the ground that carries the walker', off.slice(0, 6)); }
{ // where a street of higher rank or the square lies, the others lay nothing at all
  const over = [];
  for (const b of built) for (const t of b.t) {
    if (inSq(t.x, t.z, -0.1)) over.push(`${b.w.id} in the square ${uv(t.x, t.z)}`);
    for (const w of L.paving) if (w.rank < b.w.rank && edge(t.x, t.z, [w]) < -0.25 && t.area > 0.02) { const n = TP.nearestOnLine(w.pts, t.x, t.z), end = (n.i === 0 && n.t === 0) || (n.i === w.pts.length - 2 && n.t === 1); if (!end) over.push(`${b.w.id} on ${w.id} ${uv(t.x, t.z)} deep ${f2(-edge(t.x, t.z, [w]))} area ${f2(t.area)} up ${f2(t.y - H(t.x, t.z))}`); }
  }
  ok(!over.length, 'one layer of paving where streets meet, and no kerb, verge or setts of a street in the square', over.slice(0, 6));
}
{ // walk each street's middle and edges: always something underfoot
  const at = (x, z) => all.some((t) => { const [ax, , az, bx, , bz, cx, , cz] = t.p; if (Math.abs(t.x - x) > 2.4 || Math.abs(t.z - z) > 2.4) return false; const s = (x0, z0, x1, z1) => (x1 - x0) * (z - z0) - (z1 - z0) * (x - x0), a = s(ax, az, bx, bz), b = s(bx, bz, cx, cz), c = s(cx, cz, ax, az); return (a >= -1e-6 && b >= -1e-6 && c >= -1e-6) || (a <= 1e-6 && b <= 1e-6 && c <= 1e-6); }), gaps = [];
  for (const w of L.paving) for (let i = 0; i + 1 < w.pts.length; i++) { const a = w.pts[i], c = w.pts[i + 1], len = Math.hypot(c.x - a.x, c.z - a.z), ux = (c.x - a.x) / len, uz = (c.z - a.z) / len; for (let s = 0.1; s < len; s += 0.37) for (const v of [-w.hw + 0.1, 0, w.hw - 0.1]) { const x = a.x + ux * s - uz * v, z = a.z + uz * s + ux * v; if (!onQuay(x, z) && ![[0, 0], [0.1, 0], [-0.1, 0], [0, 0.1], [0, -0.1]].some(([dx, dz]) => at(x + dx, z + dz))) gaps.push(`${w.id} ${uv(x, z)}`); } }
  ok(!gaps.length, 'no hole in the paving along any street, at its bends or where streets meet', gaps.slice(0, 8));
}
{ const n = built.map((b) => b.K.solid.pos.length / 9), s = Ks.solid.pos.length / 9; ok(n.reduce((a, b) => a + b, 0) + s < 15500, 'the paving stays in its budget', Object.fromEntries([...built.map((b, i) => [b.w.id, n[i]]), ['square', s]])); }
{ // a steep street: one tread per step, risers equal (what tests/p14/lights-node.mjs asks, read from the mesh)
  const K = Kit.makeKit((x, z) => 0.3 * z); Kit.buildStreet(K, [{ x: 0, z: 0 }, { x: 0, z: 6 }], { hw: 1.2, steps: true });
  const y = [...new Set(tris(K).filter((t) => Math.abs(t.p[1] - t.p[4]) < 1e-6 && Math.abs(t.p[1] - t.p[7]) < 1e-6).map((t) => Math.round(t.p[1] * 1000) / 1000))].sort((a, b) => a - b), r = y.slice(1).map((v, i) => v - y[i]);
  ok(y.length >= 10 && r.every((v) => v > 0.1 && v <= 0.181) && Math.max(...r) - Math.min(...r) < 0.02, 'a steep street climbs in level treads with equal risers of at most 0.18 m', { treads: y.length, rise: [f2(Math.min(...r)), f2(Math.max(...r))] });
}
{ // the square with its rings and the compass star: every flat stone faces up (the moving lamps light by the way a face is wound)
  const K = Kit.makeKit((x, z) => 0.02 * x); Kit.buildSquare(K, { x: 0, z: 0, ax: 1, az: 0, px: 0, pz: 1, hu: 8, hv: 8.5 }, { ways: [], rings: [{ u: 0, v: -4.5, r0: 1.16, r1: 2.3, star: true }, { u: -2.2, v: 4.9, r0: 1.66, r1: 2.2 }] });
  const q = K.solid.pos; let down = 0, n = 0; for (let i = 0; i < q.length; i += 9) { const ny = (q[i + 5] - q[i + 2]) * (q[i + 6] - q[i]) - (q[i + 3] - q[i]) * (q[i + 8] - q[i + 2]), nx = (q[i + 4] - q[i + 1]) * (q[i + 8] - q[i + 2]) - (q[i + 5] - q[i + 2]) * (q[i + 7] - q[i + 1]); if (Math.abs(ny) > 4 * Math.abs(nx)) { n++; if (ny < 0) down++; } }
  ok(n > 300 && !down, 'the square, its rings and its star face up', { flat: n, down });
}
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
