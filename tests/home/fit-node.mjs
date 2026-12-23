// Driftwood Key's buildings and the six outposts: nothing floats, no wall can be walked through, doors can be reached, the steps differ,
// and the triangle budget holds. Node only, on the game's own ground.
//   node --import ./tests/zone/on-index.mjs tests/home/fit-node.mjs [--only=house,docks | --only=outposts] [--verbose]     prints PASS / FAIL, exits 1 on a failure
import { looseParts, openWalls } from './fit-lib.mjs';
const { W, ISLANDS } = await import('../layout/world-node.mjs');
const Kit = await import('../../town-kit.js'), L = await import('../../home-look.js'), H = await import('../../home.js'), O = await import('../../outposts.js');
let bad = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) { bad++; process.exitCode = 1; } };
const G = (x, z) => W.groundAt(x, z), f1 = (v) => v.toFixed(1), f2 = (v) => v.toFixed(2), only = (process.argv.find((a) => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean), V = process.argv.includes('--verbose');
const want = (id) => !only.length || only.includes(id), PR = 0.35;
const mounts = [2.2, 1.6, 1.3, 1.1, 0.9, 0.8, 0.6, 0.5].map((len, i) => ({ speciesId: 's' + i, name: 'fish', len, kg: 10 - i, day: 1 }));
const inBox = (b, x, z, r) => { const c = Math.cos(b.rot), s = Math.sin(b.rot), dx = x - b.x, dz = z - b.z; return Math.abs(dx * c - dz * s) < b.hw + r && Math.abs(dx * s + dz * c) < b.hd + r; };
// Triangles: one building at one step; the whole Key at its finest as it is really drawn, by night (panes and spill of light with it): from the
// sea only the big parts (home.js smallParts), ashore those and the small parts in reach of the worst place to stand; one outpost.
const MAX_LEVEL = 6600,   // (6000 before the boats in the dock and the shed were npcboats.js's)
   MAX_SEA = 50000, MAX_ASHORE = 66000, MAX_OUTPOST = 12000, MAX_HUT = 9500;   // (what stands in the hut, hut-inside.js, is added within 45 m of it and counted on its own)
const loc = (p, q) => { const c = Math.cos(p.ry), s = Math.sin(p.ry), dx = q.x - p.x, dz = q.z - p.z; return `(${f1(dx * c - dz * s)}, ${f1(dx * s + dz * c)})`; };
const drawn = [];   // each building at step 3: { p, always, solid, glass (smallParts, the fish behind the panes) }
for (const id of H.IDS) {
  if (!want(id)) continue;
  const p = { id, ...H.PLOTS[id] }; p.y = p.shore ? p.y : L.floorOf(G, p); const sig = [];
  for (const lv of [1, 2, 3]) {
    const K = Kit.makeKit(G), I = L.drawBuilding(K, p, lv, { trophies: mounts.slice(0, H.CAPACITY.trophy.mounts[lv - 1]) }), pos = K.solid.pos, tag = `${id} ${lv}`, tris = pos.length / 9;
    if (lv === 3) { const solid = H.smallParts(pos, p), glass = id === 'aquarium' ? H.smallParts(K.glass.pos, p) : { ends: [K.glass.pos.length / 9] }; drawn.push({ p, solid, glass, all: tris + (K.glass.pos.length + K.glow.pos.length) / 9, always: solid.ends[0] + glass.ends[0] + K.glow.pos.length / 9 }); }
    ok(tris < MAX_LEVEL, `${tag}: ${tris} triangles (under ${MAX_LEVEL})`);
    ok(pos.every(Number.isFinite) && K.solid.col.every(Number.isFinite), `${tag}: every number in the mesh is finite`);
    const loose = looseParts(pos, G); ok(!loose.length, `${tag}: nothing floats${loose.length ? `: ${loose.length} loose parts, e.g. ${loose.slice(0, V ? 20 : 3).map((q) => `${loc(p, q)} ${f2(q.above)} m up, ${q.size.map(f2).join('x')}`).join('; ')}` : ''}`);
    const walk = (x, z) => { const c = Math.cos(p.ry), s = Math.sin(p.ry), dx = x - p.x, dz = z - p.z, lx = dx * c - dz * s, lz = dx * s + dz * c; for (const w of I.walk) if (lx >= w.x0 && lx <= w.x1 && lz >= w.z0 && lz <= w.z1) return w.y; return G(x, z); };
    const open = openWalls(pos, G, I.boxes, I.obstacles, { floor: walk }); ok(!open.length, `${tag}: every wall is solid${open.length ? `: ${open.length} parts you walk through, e.g. ${open.slice(0, V ? 20 : 3).map((q) => `${loc(p, q)} ${f1(q.area)} m2`).join('; ')}` : ''}`);
    for (const k of ['door']) { const s = I.spots[k]; if (s) ok(!I.boxes.some((b) => inBox(b, s.x, s.z, PR)) && !I.obstacles.some((o) => Math.hypot(o.x - s.x, o.z - s.z) < o.r + PR), `${tag}: you can stand at its ${k}`); }
    // the shape from in front and from the side, as a 0.25 m silhouette, to compare the steps
    const S = new Set(), c = Math.cos(p.ry), s = Math.sin(p.ry);
    for (let i = 0; i < pos.length; i += 9) { const P = [0, 3, 6].map((o) => { const dx = pos[i + o] - p.x, dz = pos[i + o + 2] - p.z; return [dx * c - dz * s, pos[i + o + 1] - p.y, dx * s + dz * c]; }); for (let u = 0; u <= 6; u++) for (let v = 0; v <= 6 - u; v++) { const q = [0, 1, 2].map((k) => P[0][k] + (P[1][k] - P[0][k]) * u / 6 + (P[2][k] - P[0][k]) * v / 6); if (q[1] < 0) continue; S.add('f' + Math.floor(q[0] * 4) + ',' + Math.floor(q[1] * 4)); S.add('s' + Math.floor(q[2] * 4) + ',' + Math.floor(q[1] * 4)); } }
    sig.push(S);
  }
  for (const k of [1, 2]) { const A = sig[k - 1], B = sig[k]; let both = 0; for (const x of A) if (B.has(x)) both++; const diff = 1 - both / (A.size + B.size - both); ok(diff > 0.25, `${id}: step ${k + 1} has a different outline from step ${k} (${Math.round(diff * 100)} % of it, 25 % wanted)`); }
}
if (!only.length) {
  const sum = (f) => drawn.reduce((v, q) => v + f(q), 0), sea = sum((q) => q.always); let most = 0, at = '';
  for (let x = -70; x <= 80; x += 2) for (let z = -70; z <= 80; z += 2) { if (W.walkHeight(x, z) < -1) continue;   // (wading, and off the beach in a boat, too; what stays on when you walk away: DETAIL.sizes' farther number)
    const n = sea + sum((q) => { const k = H.detailFrom(q.p, q.solid.box, x, z, 1, 9), G2 = q.glass.ends; return q.solid.ends[k] - q.solid.ends[0] + (q.glass.box ? G2[H.detailFrom(q.p, q.glass.box, x, z, 1, 9)] - G2[0] : 0); }); if (n > most) { most = n; at = `${x}, ${z}`; } }
  ok(sea < MAX_SEA, `the whole Key at its finest from the sea: ${sea} triangles drawn of ${sum((q) => q.all)} (under ${MAX_SEA})`);
  ok(most < MAX_ASHORE, `and ashore at most ${most}, at (${at}) (under ${MAX_ASHORE})`);
  const far = drawn.filter((q) => H.detailFrom(q.p, q.solid.box, q.p.x + 100, q.p.z, 1, 9)).map((q) => q.p.id); ok(!far.length, `no small parts from 80 m and more${far.length ? ': ' + far : ''}`);
}
if (want('outposts')) for (const S of O.SITES) {
  const P = { ...S, ...O.findSite(G, ISLANDS.find((I) => I.id === S.island), S) }, ALL = O.OUTPOST_STEPS.map((s) => s.id), deck = (x, z) => { const dx = x - P.x, dz = z - P.z, a = dx * Math.sin(P.a) + dz * Math.cos(P.a), b = dx * Math.cos(P.a) - dz * Math.sin(P.a); return a > -2 && a < P.len + 0.3 && Math.abs(b) < 1.05 ? Math.max(O.OUTPOST.deckY, G(x, z)) : G(x, z); };
  for (let n = 1; n <= ALL.length; n++) {
    const built = ALL.slice(0, n), geo = O.buildOutpostGeometry(P, built, G), pos = Array.from(geo.attributes.position.array), C = O.outpostColliders(P, built, G), tag = `${S.id} with ${built[n - 1]}`, W2 = O.outpostWalk(P, built, G), stand = (x, z) => W2.reduce((y, q) => (inBox(q, x, z, 0.02) ? Math.max(y, q.y) : y), deck(x, z));   // the hut's porch, floor and steps are floors too
    if (n === ALL.length) { const q = O.buildOutpostGeometry(P, built, G, true), b = q.attributes.position.count / 3, in_ = pos.length / 9 - b; q.dispose(); ok(b < MAX_OUTPOST, `${S.id}: ${b} triangles (under ${MAX_OUTPOST})`); ok(in_ < MAX_HUT, `${S.id}: ${in_} more in the hut (under ${MAX_HUT})`); }
    const loose = looseParts(pos, G); ok(!loose.length, `${tag}: nothing floats${loose.length ? `: ${loose.length}, e.g. ${loose.slice(0, V ? 20 : 3).map((q) => `(${f1(q.x)}, ${f1(q.z)}) ${f2(q.above)} m up, ${q.size.map(f2).join('x')}`).join('; ')}` : ''}`);
    const open = openWalls(pos, G, C.boxes, C.obs, { floor: stand }); ok(!open.length, `${tag}: every wall is solid${open.length ? `: ${open.length}, e.g. ${open.slice(0, V ? 20 : 3).map((q) => `(${f1(q.x)}, ${f1(q.z)}) ${f1(q.area)} m2`).join('; ')}` : ''}`);
    geo.dispose();
  }
}
console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0);
