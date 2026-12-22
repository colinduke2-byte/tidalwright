// Look at the Key's buildings and the outposts without a browser: a PNG contact sheet from the node renderer (render-lib.mjs).
//   node --import ./tests/zone/on-index.mjs tests/home/look-node.mjs --what=house [--lv=1,2,3] [--views=front,side,back,eye,far] [--night] [--boxes] [--shell] [--out=/tmp/house.png]
//   --what=key            the whole Key at --lv (one level) from the sea and the air
//   --what=op:lee-berth   an outpost (op:cay-landing, op:cinder-shelter, op:root-landing, op:kelp-steps, op:reef-edge-hut); --steps=jetty,hut  --focus=hut|stall|store|smoke|beacon|jetty
// Columns are levels, rows are views. --boxes draws the colliders in red; --shell draws the far shell instead.
import { writeFileSync } from 'node:fs';
import { render, sheet, groundTris, colliderTris } from './render-lib.mjs';
const { W, ISLANDS } = await import('../layout/world-node.mjs');
const Kit = await import('../../town-kit.js'), L = await import('../../home-look.js'), HM = await import('../../home.js');
const arg = (k, d) => { const a = process.argv.find((s) => s.startsWith('--' + k + '=')); return a ? a.slice(k.length + 3) : d; }, flag = (k) => process.argv.includes('--' + k);
const G = (x, z) => W.groundAt(x, z), what = arg('what', 'house'), night = flag('night'), lvs = arg('lv', what === 'key' ? '3' : '1,2,3').split(',').map(Number), out = arg('out', `/tmp/${what.replace(':', '-')}.png`);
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
