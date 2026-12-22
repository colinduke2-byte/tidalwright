// Look at the Key's buildings and the outposts without a browser: a PNG contact sheet from the node renderer (render-lib.mjs).
//   node --import ./tests/zone/on-index.mjs tests/home/look-node.mjs --what=house [--lv=1,2,3] [--views=front,side,back,eye,far] [--night] [--boxes] [--shell] [--out=/tmp/house.png]
//   --what=key            the whole Key at --lv (one level) from the sea and the air
//   --what=tour           the whole Key at --lv (one level) as a walker sees it: from the sea, the jetty and along the paths (TOUR); --only=3,5 picks views
//   --what=op:lee-berth   an outpost (op:cay-landing, op:cinder-shelter, op:root-landing, op:kelp-steps, op:reef-edge-hut); --steps=jetty,hut  --focus=hut|stall|store|smoke|beacon|jetty
// Columns are levels, rows are views. --boxes draws the colliders in red; --shell draws the far shell instead.
import { writeFileSync } from 'node:fs';
import { render, sheet, groundTris, colliderTris } from './render-lib.mjs';
const { W, ISLANDS } = await import('../layout/world-node.mjs');
const Kit = await import('../../town-kit.js'), L = await import('../../home-look.js'), HM = await import('../../home.js');
const arg = (k, d) => { const a = process.argv.find((s) => s.startsWith('--' + k + '=')); return a ? a.slice(k.length + 3) : d; }, flag = (k) => process.argv.includes('--' + k);
const G = (x, z) => W.groundAt(x, z), what = arg('what', 'house'), night = flag('night'), lvs = arg('lv', what === 'key' || what === 'tour' ? '3' : '1,2,3').split(',').map(Number), out = arg('out', `/tmp/${what.replace(':', '-')}.png`);
const w = +arg('w', 520), h = +arg('h', 360);
const mounts = [2.2, 1.6, 1.3, 1.1, 0.9, 0.8, 0.6, 0.5].map((len, i) => ({ speciesId: 's' + i, name: 'fish', len, kg: 10 - i, day: 1 }));
const plotOf = (id) => { const p = { id, ...HM.PLOTS[id] }; p.y = p.shore ? p.y : L.floorOf(G, p); return p; };
function building(id, lv) {
  const K = Kit.makeKit(G), p = plotOf(id); if (flag('shell')) { L.farShell(K, p, lv); return { p, tris: [{ kind: 'solid', pos: K.solid.pos, col: K.solid.col }], I: { boxes: [], obstacles: [], top: p.y + 4 } }; }
  const I = L.drawBuilding(K, p, lv, { trophies: mounts.slice(0, HM.CAPACITY.trophy.mounts[lv - 1]) });
  return { p, I, tris: [{ kind: 'solid', pos: K.solid.pos, col: K.solid.col }, { kind: 'glass', pos: K.glass.pos, col: K.glass.col, lit: K.glass.lit }, { kind: 'glow', pos: K.glow.pos, col: K.glow.col, lit: K.glow.lit }] };
}
const cells = [];
const orbit = (c, dist, bearing, up) => [c[0] + Math.sin(bearing) * dist, c[1] + up, c[2] + Math.cos(bearing) * dist];
if (what.startsWith('op:')) {
  const O = await import('../../outposts.js'), id = what.slice(3), S = O.SITES.find((s) => s.id === id), P = { ...S, ...O.findSite(G, ISLANDS.find((I) => I.id === S.island), S) };
  const steps = arg('steps', 'jetty,hut,stall,store,smoke,beacon').split(','), geo = O.buildOutpostGeometry(P, steps, G), C = O.outpostColliders(P, steps, G);
  const T = [{ kind: 'solid', front: true, pos: geo.attributes.position.array, col: geo.attributes.color.array }], foc = arg('focus', ''), q = foc === 'jetty' ? P.end : P[foc] || P.hut, d = +arg('dist', foc ? 8 : 20);
  if (O.buildOutpostLights) { const g = O.buildOutpostLights(P, steps, G); if (g) for (const k of ['glass', 'glow']) if (g[k]) T.push({ kind: k, ...g[k] }); }
  console.log(`${id}: ${geo.attributes.position.count / 3} triangles, ${C.boxes.length} boxes, ${C.obs.length} posts`);
  const all = [...groundTris(G, q.x, q.z, 45, 0.6), ...T, ...(flag('boxes') ? [colliderTris(G, C.boxes, C.obs)] : [])], c = [q.x, (q.y ?? G(q.x, q.z)) + 1.2, q.z];
  for (const v of arg('views', 'sea,left,right,back').split(',')) { const b = P.a + { sea: 0.25, left: 1.3, right: -1.2, back: 2.9, eye: 0.3 }[v], e = orbit(c, d, b, v === 'eye' ? 0.6 : d * 0.38); e[1] = Math.max(e[1], G(e[0], e[2]) + 1.5); cells.push(render({ tris: all, w, h, eye: e, at: c, night })); }
  writeFileSync(out, sheet(cells, 2));
} else if (what === 'key') {
  const T = HM.IDS.flatMap((id) => building(id, lvs[0]).tris), all = [...groundTris(G, 12, 14, 75, 1), ...T];
  for (const [e, a] of [[[95, 22, 95], [25, 2, 18]], [[40, 60, 95], [15, 0, 12]], [[-60, 25, 80], [0, 2, 15]], [[45, 14, -55], [10, 3, 0]]]) cells.push(render({ tris: all, w: 760, h: 480, eye: e, at: a, night }));
  writeFileSync(out, sheet(cells, 2));
} else if (what === 'tour') {
  const { pathDist } = await import('../../keyplan.js'), T = HM.IDS.flatMap((id) => building(id, lvs[0]).tris), gr = groundTris(G, 14, 10, 62, 0.8), g = gr[0];
  for (let i = 0; i < g.pos.length; i += 3) if (g.pos[i + 1] > 0.3 && pathDist(g.pos[i], g.pos[i + 2]) < 1.1) { g.col[i] = 0.62; g.col[i + 1] = 0.5; g.col[i + 2] = 0.32; }   // the trodden paths
  const pick = arg('only', '').split(',').filter(Boolean).map(Number);
  const TOUR = [   // eye [x, z, height over what is stood on or the sea], looking at [x, height over the ground, z]
    [[84, 66, 3], [40, 3, 20]], [[8, 78, 3], [16, 2.5, 34]], [[43.4, 35.2, 2.85], [34, 2, 20]],
    [[41.8, 4, 1.65], [37, 1.8, 12]], [[33, 25, 1.65], [25, 1.8, 26]], [[27.5, 14, 1.65], [36, 2, 15]],
    [[33, 13.2, 1.65], [25, 1.6, 4]], [[27, 34, 1.65], [18, 1.6, 41]], [[2, 30.6, 1.65], [-13, 1.2, 40]],
    [[-3, 7, 1.65], [-11, 1.2, 15]], [[1, -21, 1.65], [4, 2.6, -8]], [[7.6, -5.6, 1.65], [10, 1.8, -12]],
    [[18, -20, 1.65], [9, 2, -11.5]], [[-15, -20.5, 1.65], [-7, 1.6, -13]], [[45, 14, 1.65], [53, 2, 24]],
  ];
  for (const [i, [e, a]] of TOUR.entries()) if (!pick.length || pick.includes(i + 1)) cells.push(render({ tris: [...gr, ...T], w, h, fov: 60, eye: [e[0], Math.max(0, G(e[0], e[1])) + e[2], e[1]], at: [a[0], Math.max(0, G(a[0], a[2])) + a[1], a[2]], night }));
  writeFileSync(out, sheet(cells, Math.min(3, cells.length)));
} else {
  const V = arg('views', 'front,side,back').split(','), B = lvs.map((lv) => building(what, lv)), p = B[0].p, gr = groundTris(G, p.x, p.z, 34, 0.5);
  for (const v of V) for (const [i, b] of B.entries()) {
    const dd = +arg('dist', Math.max(p.w, p.d) * 1.35 + 5), d = v === 'far' ? 70 : v === 'eye' ? dd * 0.7 : dd, up = v === 'eye' ? 0.5 : v === 'far' ? 14 : d * 0.42, c = [p.x, p.y + 1.4, p.z], e = orbit(c, d, p.ry + { front: 0.5, side: 1.9, back: 3.6, left: -1.2, eye: 0.35, far: 0.5 }[v], up);
    e[1] = Math.max(e[1], G(e[0], e[2]) + 1.6, 1.6);
    if (v === V[0]) console.log(`${what} ${lvs[i]}: ${b.tris[0].pos.length / 9} solid triangles, ${b.I.boxes.length} boxes, ${(b.I.obstacles || []).length} posts`);
    cells.push(render({ tris: [...gr, ...b.tris, ...(flag('boxes') ? [colliderTris(G, b.I.boxes, b.I.obstacles || [])] : [])], w, h, eye: e, at: c, night }));
  }
  writeFileSync(out, sheet(cells, lvs.length));
}
console.log('wrote ' + out); process.exit(0);
