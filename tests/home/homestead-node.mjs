// The homestead (homestead.js): node --import ./tests/zone/on-index.mjs tests/home/homestead-node.mjs [--out=sheet.png] [--only=cays] [--lv=1] [--view=0,1]
import { writeFileSync } from 'node:fs';
import * as THREE from 'three';
import { mkState, mkPlayer, mkHome } from './stand-in.mjs';
import { render, sheet, groundTris, colliderTris } from './render-lib.mjs';
import { W, ISLANDS } from '../layout/world-node.mjs';
const HS = await import('../../homestead.js'), O = await import('../../outposts.js'), Kit = await import('../../town-kit.js'), L = await import('../../home-look.js'), { HOME_PERKS } = await import('../../home-perks.js'), T = await import('../../homestead-text.js');
let bad = 0; const ok = (n, c, x = '') => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${n}${x !== '' ? `  [${x}]` : ''}`); };
const arg = (k, d = '') => { const a = process.argv.find((s) => s.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; };
const G = (x, z) => W.groundAt(x, z), sites = [];
for (const S of O.SITES) { const P = O.placeSite(G, ISLANDS.find((i) => i.id === S.island), S); if (P) sites.push({ ...S, ...P }); }

// ---- words: none ships before the user's yes
ok('the feature is on: its words are approved', T.HOMESTEAD_TEXT_OK === true && T.homesteadOn('') === true);

// ---- the save: rubbish is dropped, what was paid for is kept, twice through changes nothing
{ const x = { sites: { 'lee-berth': { lv: { house: 2, garden: 9, castle: 3 }, at: { house: [4, -3, 1.2], garden: [1, NaN, 0] }, paint: [99, 1, -4], crops: { onion: 5, gold: 9 }, cropDay: 4 } }, orders: [{ site: 'lee-berth', b: 'workshop', lv: 1, day: 5, coins: 900, mats: { timber: 3 } }, { site: 'key', b: 'aquarium', lv: 2, day: 5, coins: 10 }, { site: 'x', b: 'tower', lv: 1 }, null] };
  const c = HS.cleanHomestead(x), s = c.sites['lee-berth'];
  ok('a damaged save loads with everything real in it', s.lv.house === 2 && s.lv.garden === 3 && !s.lv.castle && s.at.house[1] === -3 && !s.at.garden && s.crops.onion === 5 && !s.crops.gold && c.orders.length === 2 && c.orders[0].mats.timber === 3);
  ok('cleaning twice changes nothing', JSON.stringify(HS.cleanHomestead(c)) === JSON.stringify(c)); ok('an old save without it', HS.cleanHomestead(undefined).orders.length === 0); }

// ---- prices
{ let own = true, dear = true; for (const b of HS.AWAY) for (const lv of [1, 2, 3]) { const a = HS.priceOf(b, lv, false, {}), m = HS.priceOf(b, lv, false, { timber: 999, stone: 999, rope: 999, iron: 999, thatch: 999, driftwood: 999, brick: 999, glass: 999 }), k = HS.priceOf(b, lv, true, {}); if (!(m.coins < a.coins) || Object.keys(m.buy).length) own = false; if (!(k.coins < a.coins)) dear = false; if (arg('prices', '') || lv === 1 || lv === 3) console.log(`      ${b} ${lv}: ${a.coins} coins away, ${m.coins} with own materials, ${k.coins} on the Key`); }
  ok('own materials make it cheaper', own); ok('another island costs more than the Key', dear); ok('no fourth step', HS.priceOf('house', 4, true) === null); }

// ---- the order's days
{ const o = { day: 3, lv: 2 }; ok('the boat is in the next morning, then two days of work', HS.progress(o, 4.2).at === 'sea' && HS.progress(o, 4.26).at === 'work' && HS.progress(o, 5.3).left === 1 && HS.progress(o, 6.26).at === 'done'); }

// ---- a plot for each of the three at each landing, level, dry and clear of the landing's own things
for (const s of sites) {
  const h = { at: {}, lv: {} }; let line = [], good = true;
  for (const b of HS.AWAY) {
    const p = HS.plotFor(G, s, h, b); if (!p) { line.push(`${b}: no room`); if (s.id !== 'kelp-steps') good = false; continue; }
    h.at[b] = [p.x - s.x, p.z - s.z, p.ry]; const q = HS.plotFor(G, s, h, b); if (Math.hypot(q.x - p.x, q.z - p.z) > 1e-9) good = false;
    const I = L.drawBuilding(Kit.makeKit(G), p, 3, {}), C = O.outpostColliders(s, O.OUTPOST_STEPS.map((x) => x.id), G);
    if (I.boxes.some((a) => C.boxes.some((c) => hit(a, c)))) { good = false; line.push('IN THE WAY'); }
    line.push(`${b} ${Math.hypot(p.x - s.hut.x, p.z - s.hut.z).toFixed(0)} m`);
  }
  ok(`${s.id}: room for the homestead`, good, line.join(', '));
}
function corners(b) { const c = Math.cos(b.rot), s = Math.sin(b.rot); return [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0], [0, 1], [0, -1], [1, 0], [-1, 0]].map(([i, j]) => [b.x + i * b.hw * c + j * b.hd * s, b.z - i * b.hw * s + j * b.hd * c]); }
function inside(b, x, z) { const c = Math.cos(b.rot), s = Math.sin(b.rot), dx = x - b.x, dz = z - b.z; return Math.abs(dx * c - dz * s) < b.hw && Math.abs(dx * s + dz * c) < b.hd; }
function hit(a, b) { return corners(a).some(([x, z]) => inside(b, x, z)) || corners(b).some(([x, z]) => inside(a, x, z)); }

// ---- played through: order, wait, live in it; on an island and on the Key
{ const M = await mkHome(W, { g: { day: 3, money: 60000 } }), { state, home, player } = M; let hour = 12; state.hour = () => hour; home.claim();
  const built = new Set(), outposts = { sites, byId: Object.fromEntries(sites.map((s) => [s.id, s])), has: (id, k) => built.has(id + k), siteNear: (x, z, r) => sites.find((s) => Math.hypot(x - s.berth.x, z - s.berth.z) < r) || null }, s = sites.find((q) => q.id === 'lee-berth');
  const pantry = {}, hooks = {}, w = { groundAt: G, boxesNear: () => [], obstaclesNear: () => [], walkHeight: G }, boat = { position: new THREE.Vector3(s.berth.x, 0, s.berth.z) }, scene = new THREE.Scene();
  const X = HS.createHomestead({ scene, world: w, state, player, boat, home, outposts, yardHooks: hooks, cooking: { addIngredient: (c, n) => { pantry[c] = (pantry[c] || 0) + n; return true; } } });
  ok('nothing without a landing', !X.quote(s.id, 'garden').ok && X.quote(s.id, 'garden').reason === T.HT.needLanding); built.add(s.id + 'jetty'); built.add(s.id + 'hut');
  ok('the house waits for the storage', X.quote(s.id, 'house').reason === T.HT.needStore); built.add(s.id + 'store');
  home.addMaterial('timber', 10); const m0 = state.g.money, q = X.order(s.id, 'workshop');
  ok('ordered: coins and own timber go', q.ok && state.g.money === m0 - q.coins && home.materials().timber === 0 && q.use.timber === 10, `${q.coins} coins`);
  ok('one order at a time', X.quote(s.id, 'house').reason === T.HT.busy);
  const f = { x: s.hut.x + 6, y: 5, z: s.hut.z }, tick = (n = 8) => { for (let i = 0; i < n; i++) X.update(0.6, i, f); }; tick();
  ok('nothing stands before the boat is in', !X.live.get(s.id).near && !X.live.get(s.id).ship); state.g.day = 4; tick();
  const LV = X.live.get(s.id), n1 = LV.near.geometry.attributes.position.count; ok('then the boat lies at the jetty and the first posts stand', !!LV.ship && n1 > 0, `${n1 / 3} triangles`);
  hour = 23; tick(); const n2 = LV.near.geometry.attributes.position.count; ok('it grows through the day', n2 > n1, `${n2 / 3}`); state.g.day = 5; hour = 7; tick();
  ok('finished, the order closed, the boat gone', X.levelAt(s.id, 'workshop') === 1 && !X.orderAt(s.id) && !X.live.get(s.id).ship);
  ok('repairs cost less there, not elsewhere', hooks.repairK('sloop', 'hull') === 0.85 && (boat.position.set(0, 0, 0), hooks.repairK('sloop', 'hull')) === 1); ok('solid to walk into', w.boxesNear(LV.plots.workshop.x, LV.plots.workshop.z, 6).length > 0);
  X.order(s.id, 'garden'); state.g.day = 7; tick(); state.g.day = 8; tick(); const c = { ...X.save.sites[s.id].crops }; ok('the garden ripens each morning', Object.values(c).reduce((a, b) => a + b, 0) === 2, JSON.stringify(c)); X.pick(s.id); ok('picked into the pantry', pantry.onion > 0 && !Object.keys(X.save.sites[s.id].crops).length);
  X.order(s.id, 'house'); state.g.day = 11; tick(); ok('the store holds more', outposts.moreKg(s.id) === 200 && outposts.moreKg('cay-landing') === 0);
  const AT = () => JSON.stringify(HS.AWAY.map((b) => X.save.sites[s.id].at[b])), at = AT(); state.g = JSON.parse(JSON.stringify(state.g)); state.emit('load'); tick(); ok('saved and loaded: the same homestead in the same place', AT() === at && X.levelAt(s.id, 'house') === 1);
  X.setPaint(s.id, 'roof', 1); ok('painted', HS.paintOf(X.save.sites[s.id].paint).roof === HS.PAINTS.roof[0]);
  const D = X.decode(JSON.parse(JSON.stringify(X.encode()))); ok('a guest reads the same homestead', D.sites[s.id].lv.house === 1 && Math.abs(D.sites[s.id].at.house[0] - X.save.sites[s.id].at.house[0]) < 0.01);
  let meshes = 0, tris = 0; X.group.traverse((o) => { if (o.isMesh && o.visible) { meshes++; tris += o.geometry.attributes.position.count / 3; } }); ok('close by: a handful of meshes', meshes <= 5, `${meshes} meshes, ${tris} triangles`); X.update(0.6, 1, { x: f.x + 500, y: 5, z: f.z }); meshes = tris = 0; X.group.traverse((o) => { if (o.isMesh && o.visible) { meshes++; tris += o.geometry.attributes.position.count / 3; } }); ok('from afar one small mesh', meshes === 1 && tris < 900, `${tris} triangles`);
  const tk = () => { for (let i = 0; i < 8; i++) X.update(0.6, i, { x: 20, y: 3, z: 20 }); };
  // the Key
  const k0 = state.g.money, k = X.order('key', 'house'); ok('the Key: ordered without gathering', k.ok && state.g.money < k0 && home.level('house') === 0, `${k.coins} coins`); state.g.day = 12; hour = 7; tk(); const kn = () => (X.live.get('key').near ? X.live.get('key').near.geometry.attributes.position.count / 3 : 0), k1 = kn(); hour = 15; tk(); const k2 = kn(), gu = X.decode(JSON.parse(JSON.stringify(X.encode()))); hour = 7;
  ok('the Key: it rises through the day too', home.level('house') === 0 && k1 > 0 && k2 > k1 * 1.3, `${k1} to ${k2} triangles`); ok('a friend sees the work', gu.orders.length === 1 && gu.orders[0].site === 'key' && gu.orders[0].b === 'house');
  state.g.day = 14; tk(); ok('and it stands three mornings on', home.level('house') === 1); M.frame(9, 0.5);
  { const H0 = home._group, solid = () => { M.frame(0.05); const m = H0.getObjectByName('home-buildings'); return m ? m.geometry.attributes.position.count : 0; }; home.build('workshop', { free: true, instant: true }); M.frame(0.1); const all = solid(); X.order('key', 'house'); state.g.day = 16; hour = 9; tk(); const less = solid(); for (let i = 0; i < 4; i++) X.update(0.6, i, { x: 2000, y: 3, z: 20 }); ok('from far off the old one is seen again', solid() === all); tk(); ok('a next step: the old house comes down part by part in one place only', less < all && home.level('house') === 1 && kn() > 0); state.g.day = 19; hour = 7; tk(); ok('and the finished one is the Key\'s own again', home.level('house') === 2 && solid() > less && !X.live.get('key').near); }
  const g1 = X.order('key', 'garden'); home.build('garden', { free: true, instant: true }); const b4 = state.g.money; state.g.day = 22; tk(); ok('built by hand meanwhile: the coins come back', state.g.money === b4 + g1.coins && home.level('garden') === 1); }

// ---- on foot from the landing's hut to every bed, bench and garden gate, at each step: up the footings' own steps, past the walls and rails
{ const lost = [], R = 0.3, C = 0.25; let n = 0;
  for (const s of sites) for (const lv of [1, 2, 3]) {
    const h = { at: {}, lv: {} }, I = [], P = []; for (const b of HS.AWAY) { const p = HS.plotFor(G, s, h, b); h.at[b] = [p.x - s.x, p.z - s.z, p.ry]; P.push(p); I.push(L.drawBuilding(Kit.makeKit(G), p, lv, { style: L.ISLAND_STYLES[s.island] })); }
    const floors = I.flatMap((q, i) => q.walk.map((w) => ({ w, p: P[i], c: Math.cos(P[i].ry), s: Math.sin(P[i].ry) }))), boxes = I.flatMap((q) => q.boxes), posts = I.flatMap((q) => q.obstacles);
    const up = (x, z, y) => { let o = G(x, z); for (const f of floors) { const dx = x - f.p.x, dz = z - f.p.z, lx = dx * f.c - dz * f.s, lz = dx * f.s + dz * f.c; if (lx >= f.w.x0 && lx <= f.w.x1 && lz >= f.w.z0 && lz <= f.w.z1 && f.w.y - 0.75 < y) o = Math.max(o, f.w.y); } return o; };
    const free = (x, z) => boxes.every((b) => { const c = Math.cos(b.rot), q = Math.sin(b.rot), dx = x - b.x, dz = z - b.z; return Math.hypot(Math.max(0, Math.abs(dx * c - dz * q) - b.hw), Math.max(0, Math.abs(dx * q + dz * c) - b.hd)) >= R; }) && posts.every((o) => Math.hypot(o.x - x, o.z - z) >= o.r + R);
    const x0 = s.hut.x, z0 = s.hut.z, seen = new Map([['0,0', G(x0, z0)]]), Q = [[0, 0, G(x0, z0)]];
    while (Q.length) { const [i, j, y] = Q.pop(); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const k = `${i + a},${j + b}`, x = x0 + (i + a) * C, z = z0 + (j + b) * C; if (seen.has(k) || Math.hypot(x - x0, z - z0) > 56) continue; const y1 = up(x, z, y); if (y1 < 0.2 || y1 - y > 0.5 || y - y1 > 1.2 || !free(x, z)) continue; seen.set(k, y1); Q.push([i + a, j + b, y1]); } }
    I.forEach((q, i) => { for (const name of ['door', 'bed', 'bench', 'gate']) { const t = q.spots[name]; if (!t || (name === 'bed' && lv === 1)) continue; n++; let d = 9; for (const k of seen.keys()) { const [a, b] = k.split(',').map(Number); d = Math.min(d, Math.hypot(x0 + a * C - t.x, z0 + b * C - t.z)); } if (d > 1.3) lost.push([s.id, P[i].id + lv, name, +d.toFixed(1)]); } }); }
  ok('every door, bed, bench and gate is reached on foot', !lost.length, `${n} places` + (lost.length ? JSON.stringify(lost) : '')); }

// ---- an island built later leaves the plots free
{ const P = [{ x: 10, z: 10, ry: 0.4, w: 7, d: 5 }], it = (x, z) => [x, 1, z, 0, 1, 1, 1, 1, 0, 0, 1, 1, 1], K = { sc: { items: new Map([['bush', [...it(10, 11), ...it(40, 40), ...it(8, 9)]], ['rock', it(10, 10)]]) }, obstacles: [{ x: 10, z: 11, r: 1 }, { x: 40, z: 40, r: 1 }] };
  ok('plants and stones leave the plot, the rest stay', HS.clearPlots(K, P) === 3 && K.sc.items.get('bush').length === 13 && K.sc.items.get('bush')[0] === 40 && !K.sc.items.has('rock') && K.obstacles.length === 1); }

{ const LOD = await import('../../lod.js'), g = new THREE.BoxGeometry(1, 1, 1), im = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial(), 3), m = new THREE.Matrix4(), root = new THREE.Group(); [[10, 11], [40, 40], [300, 0]].forEach(([x, z], i) => im.setMatrixAt(i, m.makeTranslation(x, 1, z))); im.name = 'isle-bush'; const sp = LOD.lodSplit(im, g), other = im.clone(); other.name = 'crabs'; root.add(im, sp.mesh, other); sp.update({ x: 0, z: 0 });
  HS.clearLive(root, [{ x: 10, z: 10, ry: 0.4, w: 7, d: 5 }]); sp.update({ x: 50, z: 0 }); const h = (o) => Array.from({ length: o.count }, (_, i) => +o.instanceMatrix.array[i * 16 + 5].toFixed(3)); ok('ordered on an island that stands: the bush on the plot is gone, and stays gone as you move', JSON.stringify(h(im)) === '[0,1]' && sp.mesh.count === 1 && h(other).every((v) => v === 1), JSON.stringify([h(im), h(other)])); }

// ---- pictures
if (arg('out')) {
  const cells = [], only = arg('only'), lv = +arg('lv', '3'), paint = arg('paint') ? HS.paintOf(arg('paint').split(',').map(Number)) : null;
  for (const s of sites) { if (only && only !== s.island) continue; const h = { at: {}, lv: {} }, K = Kit.makeKit(G), C = Kit.makeKit(G), P = [], B = [];
    for (const b of HS.AWAY) { const p = HS.plotFor(G, s, h, b); if (!p) continue; h.at[b] = [p.x - s.x, p.z - s.z, p.ry]; const I = L.drawBuilding(K, p, lv, { paint, style: L.ISLAND_STYLES[s.island] }); B.push(...I.boxes); P.push(p); if (arg('site')) HS.drawSite(K, p, G, 4, (await import('../../home.js')).costOf(b, lv), 0.3); }
    if (!P.length) continue; const cx = P.reduce((a, p) => a + p.x, s.hut.x) / (P.length + 1), cz = P.reduce((a, p) => a + p.z, s.hut.z) / (P.length + 1), geo = O.buildOutpostGeometry(s, ['jetty', 'hut', 'stall', 'store', 'smoke'], G);
    const wb = HS.supplyBerth(G, s), ship = Kit.makeKit(G), tr = []; if (wb) { HS.drawSupply(ship, 0.2); const c = Math.cos(wb.ry), n = Math.sin(wb.ry), q = ship.solid.pos; for (let i = 0; i < q.length; i += 3) { const x = q[i], z = q[i + 2]; q[i] = wb.x + x * c + z * n; q[i + 2] = wb.z - x * n + z * c; } tr.push({ kind: 'solid', pos: q, col: ship.solid.col }); } else console.log('      no berth for the delivery boat at ' + s.id);
    const T0 = [...groundTris(G, cx, cz, 70, 1), ...tr, { kind: 'solid', pos: K.solid.pos, col: K.solid.col }, { kind: 'glass', pos: K.glass.pos, col: K.glass.col, lit: K.glass.lit }, { kind: 'solid', front: true, pos: geo.attributes.position.array, col: geo.attributes.color.array }, ...(arg('boxes') ? [colliderTris(G, B, [])] : [])];
    for (const [b, d, up] of [[s.a + 0.5, 52, 22], [s.a - 1.2, 40, 20]]) { const e = [cx + Math.sin(b) * d, 0, cz + Math.cos(b) * d]; e[1] = Math.max(G(cx, cz) + up, G(e[0], e[2]) + 2); cells.push(render({ tris: T0, w: 640, h: 420, eye: e, at: [cx, G(cx, cz) + 1.5, cz] })); }
    if (only) for (const p of P) { const e = [p.x + Math.sin(p.ry + 0.55) * 13, 0, p.z + Math.cos(p.ry + 0.55) * 13]; e[1] = Math.max(p.y + 3.5, G(e[0], e[2]) + 1.7); cells.push(render({ tris: T0, w: 640, h: 420, eye: e, at: [p.x, p.y + 1.4, p.z] })); } }
  writeFileSync(arg('out'), sheet(cells, 2));
}
console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0);
