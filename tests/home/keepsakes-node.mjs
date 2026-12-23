// The keepsakes people gave you, on the Key (home-look.js KEEPSAKES): the flounder print by the aquarium; the plates, the burgee and the needle in the house.
//   node --import ./tests/zone/on-index.mjs tests/home/keepsakes-node.mjs [--out=a.png]
import { writeFileSync } from 'node:fs';
import { mkHome } from './stand-in.mjs';
import { W } from '../layout/world-node.mjs';
const L = await import('../../home-look.js'), Q = await import('../../quests.js'), Kit = await import('../../town-kit.js'), { render, sheet, groundTris } = await import('./render-lib.mjs');
let bad = 0; const ok = (n, c, x = '') => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${n}${x !== '' ? `  [${x}]` : ''}`); };
const names = new Set(Q.QUESTS.flatMap((q) => Object.values(q.keep || {}))); ok('each is a keepsake some quest gives', Object.values(L.KEEPSAKES).every((k) => names.has(k)));
const { meshSteps } = await import('../../town-rooms.js'), furnished = (q) => { const g = meshSteps(q.kind, q.f, q.box); let s; while (!(s = g.next()).done); const B = s.value, pos = [], c = Math.cos(q.f.ry), n = Math.sin(q.f.ry); for (let i = 0; i < B.n * 3; i += 3) pos.push(q.f.x + B.pos[i] * c + B.pos[i + 2] * n, q.f.y + B.pos[i + 1], q.f.z - B.pos[i] * n + B.pos[i + 2] * c); return { names: B.items.map((t) => t.name), pos, col: Array.from(B.day.subarray(0, B.n * 3)) }; };
const M = await mkHome(W), { state, home } = M, cells = []; home.claim(); for (const b of ['house', 'workshop', 'house', 'aquarium']) home.build(b, { free: true, instant: true }); M.frame(0.1);
const n = () => { M.frame(0.05); return ['home-buildings', 'home-detail'].reduce((a, k) => a + (home._group.getObjectByName(k)?.geometry.attributes.position.count || 0) / 3, 0); }, hung = () => furnished(home._near.room.rooms[0].spec).names.filter((k) => /burgee|needle|bird/.test(k)).sort().join(), n0 = n(), h0 = hung();
state.g.quests = { a: {}, d: {}, keep: ['A flounder recipe'] }; state.emit('quest', 'x', 'a'); ok('a recipe hangs nowhere', n() === n0);
state.g.quests.keep.push('An aquarium print'); state.emit('quest', 'x', 'b'); const n1 = n(); ok('the print stands by the aquarium at once', n1 > n0 && n1 - n0 < 250, `${n1 - n0} triangles`);
state.g.quests.keep.push(...Object.values(L.KEEPSAKES)); state.emit('quest', 'x', 'a'); const n2 = n(); ok('and the rest hang in the house', !h0 && hung() === 'burgee,net needle,plate of a bird,plate of a bird', hung()); state.g = JSON.parse(JSON.stringify(state.g)); state.emit('load'); ok('loaded: still there', n() === n2 && hung().includes('burgee'));
const out = process.argv.find((a) => a.startsWith('--out='));
if (out) { const G = (x, z) => W.groundAt(x, z), P = home._plots, tri = (K) => [{ kind: 'solid', pos: K.solid.pos, col: K.solid.col }, { kind: 'glass', pos: K.glass.pos, col: K.glass.col, lit: K.glass.lit }];
  for (const lv of [1, 2, 3]) { const p = P.aquarium, K = Kit.makeKit(G); L.drawBuilding(K, p, lv, { keep: 'f' }); const a = L.toWorld(p, -0.4, -2.1), b = L.toWorld(p, 4.2, -2.62); cells.push(render({ tris: [...groundTris(G, p.x, p.z, 40, 1), ...tri(K)], w: 520, h: 380, eye: [a[0], p.y + 1.7, a[1]], at: [b[0], p.y + 1.2, b[1]] })); }
  for (const lv of [2, 3]) { const p = P.house, K = Kit.makeKit(G), I = L.drawBuilding(K, p, lv, { keep: 'bnfpc' }), r = I.room, a = L.toWorld(p, r.x1 - 1.3, (r.z0 + r.z1) / 2 + 0.3), b = L.toWorld(p, r.x0, (r.z0 + r.z1) / 2 + 0.3); cells.push(render({ tris: [...tri(K), { kind: 'solid', ...furnished(I.inside) }], w: 520, h: 380, eye: [a[0], p.y + r.y0 + 1.7, a[1]], at: [b[0], p.y + r.y0 + 1.6, b[1]] })); }
  writeFileSync(out.slice(6), sheet(cells, 2)); }
console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0);
