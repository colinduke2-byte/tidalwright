// What stands in an outpost's hut (hut-inside.js), node only:
//   node --import ./tests/zone/on-index.mjs tests/travel/hut-inside-node.mjs [--verbose]     prints PASS / FAIL, exits 1 on a failure
// Everything lies inside the walls and on the floor, nothing stands in the way from the door, it stays inside its triangle limit, and the
// game adds it to the site's own mesh only when you come near, in small steps and without another draw.
import * as THREE from 'three';
const { W, ISLANDS } = await import('../layout/world-node.mjs'), O = await import('../../outposts.js'), { SHARED } = await import('../../shared.js'), { frameBudget } = await import('../../lod.js'), { grainOf } = await import('../../grain.js');
let bad = 0; const V = process.argv.includes('--verbose'), ok = (c, m, why = '') => { if (!c) bad++; if (!c || V) console.log(`${c ? 'PASS' : 'FAIL'}  ${m}${c || !why ? '' : '  ' + why}`); };
const G = (x, z) => W.groundAt(x, z), B = ['jetty', 'hut']; let most = 0;
for (const S of O.SITES) {
  const P = { ...S, ...O.placeSite(G, ISLANDS.find((I) => I.id === S.island), S) }, bare = O.buildOutpostGeometry(P, B, G, true), full = O.buildOutpostGeometry(P, B, G), r = O.hutRoom(P, G), fy = O.outpostWalk(P, B, G)[0].y, c = Math.cos(r.rot), s = Math.sin(r.rot);
  // the goods: the full mesh's triangles the bare one does not have
  const key = (a, i) => { let k = ''; for (let q = 0; q < 9; q++) k += a[i + q].toFixed(3) + ','; return k; }, had = new Set(), b = bare.attributes.position.array, a = full.attributes.position.array; for (let i = 0; i < b.length; i += 9) had.add(key(b, i));
  let n = 0, out = 0, way = 0; for (let i = 0; i < a.length; i += 9) { if (had.has(key(a, i))) continue; n++; for (let q = 0; q < 9; q += 3) { const dx = a[i + q] - r.x, dz = a[i + q + 2] - r.z, y = a[i + q + 1] - fy, x = dx * c - dz * s, z = dx * s + dz * c; if (Math.abs(x) > 1.8 || Math.abs(z) > 1.5 || y < -0.02) out++; if (Math.abs(x) < 0.55 && z < 0.4 && y > 0.05 && y < 1.9) way++; } }
  most = Math.max(most, n); ok(n > 3000 && n < 9500, `${S.id}: ${n} triangles of goods`); ok(out === 0, `${S.id}: all of it inside the walls and over the floor`, `${out} corners`); ok(way === 0, `${S.id}: the way in from the door is clear`, `${way} corners`); ok(a.every(Number.isFinite) && full.attributes.normal.array.every(Number.isFinite), `${S.id}: sound numbers`);
  { // the grain: on the site's boards and posts, and on nothing that is iron, cloth or an oilskin
    const st = O.outpostStyle(S), one = (c) => { const p = new Float32Array([0, 0, 0, 1, 0, 0, 1, 0.1, 0]), q = grainOf(p, 0, 0, Float32Array.from([1, 2, 3].flatMap(() => [c.r, c.g, c.b])), O.outpostPalette(S)); return q[1] !== 32767; };
    ok(['wood', 'woodL', 'dark', 'deck'].every((k) => one(st[k])) && !['cloth', 'iron', 'stripe', 'rope'].some((k) => one(st[k])) && !one(new THREE.Color('#d9a62e')), `${S.id}: grain on what is wood, and on that alone`); }
  bare.dispose(); full.dispose();
}
{ // the game: bare from further off, furnished near by, one draw all the way
  globalThis.document = { createElement: () => ({ getContext: () => ({ createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} }) }) };
  const scene = new THREE.Scene(), at = { x: 0, y: 0, z: 0 }, state = { g: { outposts: O.cleanOutposts({ sites: { 'lee-berth': { built: B } } }), money: 0 }, on() {}, emit() {}, addInteractable() {}, hour: () => 12 }; SHARED.night.value = 0;
  const ops = O.createOutposts({ scene, world: { groundAt: G }, state, player: { position: at }, boat: { position: at }, market: null, camera: null }), S = ops.byId['lee-berth'], n = () => S.mesh.geometry.attributes.position.count / 3;
  const go = (d, t = 1) => { frameBudget.begin(); ops.update(t, 0, { x: S.hut.x + d, y: 0, z: S.hut.z }); };
  go(200); const far = n(); for (let i = 0; i < 30; i++) go(60, 0.02); ok(n() === far && !S.goods, 'from 60 m the hut is a shell');
  let worst = 0, k = 0; go(30); while (!S.goods && k < 400) { const t = process.cpuUsage(); go(30, 0.02); const u = process.cpuUsage(t); worst = Math.max(worst, (u.user + u.system) / 1000); k++; }
  ok(S.goods && n() > far + 3000, `from 30 m it is furnished, over ${k} frames (worst ${worst.toFixed(1)} ms CPU)`); let draws = 0; scene.traverseVisible((o) => { if (o.isMesh || o.isPoints || o.isSprite) draws++; }); ok(draws === 1, 'and it is still one draw', String(draws)); 
  // the lamp slot it borrows: held inside, given back outside
  const V = SHARED.lampPos.vec[2]; state.g.x = 0; const pl = { mode: 'walk', position: at }; ops2(); function ops2() { const o2 = O.createOutposts({ scene: new THREE.Scene(), world: { groundAt: G }, state, player: pl, boat: { position: at }, market: null, camera: null }), T = o2.byId['lee-berth']; const step = (d, n = 30) => { at.x = T.hut.x + d; at.z = T.hut.z; for (let i = 0; i < n; i++) { frameBudget.begin(); o2.update(0.05, 0, at); } }; step(0.3); ok(SHARED.lampHold[2] === true && V.w > 0 && SHARED.lampCol.vec[2].x > 1, 'inside, the hut is lit by day'); step(8); ok(!SHARED.lampHold[2] && V.w === 0, 'and the lamp slot is given back outside'); SHARED.night.value = 1; step(0.3); ok(SHARED.lampHold[2] === true && SHARED.lampCol.vec[2].z < SHARED.lampCol.vec[2].x * 0.4, 'after dark by its lamp'); step(80); ok(!SHARED.lampHold[2] && V.w === 0, 'and dark again when you go'); SHARED.night.value = 0; }
  console.log(`hut goods: at most ${most} triangles; added over ${k} frames, worst ${worst.toFixed(1)} ms CPU`);
}
console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0);
