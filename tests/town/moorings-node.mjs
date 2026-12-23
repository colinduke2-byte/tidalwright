// The boats that are not the player's in Gullhaven's inlet (moorings.js, npcboats.js), in node on the game's own ground.
//   node --import ./tests/zone/on-index.mjs tests/town/moorings-node.mjs        prints PASS / FAIL lines, exits 1 on a failure
//  1. all five boats have a mooring; round a whole turn of the wind none of them touches another, a channel buoy, the ground, or any of the
//     player's 16 boats made fast on either side of the quay, either way round
//  2. each lies with her bow to the wind and her buoy ahead of her, and rides the sea at her own waterline
//  3. they are solid shapes for the contact code (hullcontact.js), and what is drawn is the same boat
//  4. cost: triangles near, middle and far, draw calls, the longest build step
import '../cputime.mjs';   // step times are this thread's own, not the clock of a shared machine
import * as THREE from 'three';
const { collect } = await import('../layout/collect-node.mjs'); const C = await collect(), W = C.W;
let fails = 0; const ok = (c, m, v = '') => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}${v !== '' ? ' : ' + (typeof v === 'string' ? v : JSON.stringify(v)) : ''}`); if (!c) fails++; };
const stub = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : stub()), apply: () => stub() });
const state = new Proxy({ g: { found: {}, time: 400, day: 1 }, hour: () => 11, addInteractable: (o) => o }, { get: (t, k) => (k in t ? t[k] : stub()) });
const { createTown } = await import('../../town.js'), { updateMoored } = await import('../../moorings.js'), { craftSteps } = await import('../../npcboats.js'), { touch } = await import('../../hullcontact.js');
const D = await import('../../docking.js');
const sea = { wind: { dir: 0.6, speed: 8 }, heightAt: () => 0.2 }, player = { mode: 'walk', position: new THREE.Vector3() }, camera = new THREE.PerspectiveCamera(), { frameBudget } = await import('../../lod.js');
const town = createTown({ scene: new THREE.Scene(), world: W, state, player, boat: { position: new THREE.Vector3(), heading: 0 }, camera, cam: null, net: null, get: (k) => (k === 'ocean' ? sea : null) });
const L = town.computeLayout(), Q = L.quay;
player.position.set(L.spots.quayRoot.x, 0, L.spots.quayRoot.z); camera.position.set(player.position.x, 2, player.position.z);
for (let k = 0; k < 100000 && !town.built; k++) { frameBudget.begin(6); town.update(1 / 60, k / 60); }
const list = town.moored; { const st = Object.entries(town.stats.steps).filter(([k]) => /boats|done/.test(k)); console.log('build steps (ms)', JSON.stringify(st)); }
ok(!!list && list.length === 5, 'five boats at their moorings', list && list.map((q) => [q.kind, +q.bx.toFixed(1), +q.bz.toFixed(1)]));
if (list) {
  const berths = D.dockBerths(D.quaySpec(Q), W.groundAt), eye = new THREE.Vector3(list[0].x, 2, list[0].z), hits = new Set(), low = [], bow = []; let fast = 0;
  const mine = []; for (let t = 0; t < 16; t++) { const H = D.hullFor(t); for (const B of berths) for (const f of [1, -1]) { const am = (B.a0 + B.a1) / 2, th = Math.atan2(B.ax * f, B.az * f), nn = H.bmax + 0.3; for (const a of [am, B.a1 - 3, B.a0 + 3]) mine.push({ t, B: B.id, x: B.ox + B.ax * a + B.nx * nn - Math.sin(th) * H.zm, z: B.oz + B.az * a + B.nz * nn - Math.cos(th) * H.zm, h: th, z0: H.z0, z1: H.z1, half: (z) => H.at(H.b, z) }); fast++; } }
  ok(mine.every((m) => Number.isFinite(m.x) && Number.isFinite(m.half(0))), `the player's boats at the quay: ${fast} ways to lie`, mine.length);
  for (let k = 0; k < 48; k++) { sea.wind.dir = 0.6 + k / 48 * Math.PI * 2; for (let i = 0; i < 40; i++) updateMoored(list, 5, k * 200 + i * 5, sea, eye, 0);
    for (const q of list) {
      const s = Math.sin(q.h), c = Math.cos(q.h); for (const z of [q.z0, 0, q.z1]) if (W.groundAt(q.x + s * z, q.z + c * z) > -0.7) low.push([q.kind, +W.groundAt(q.x + s * z, q.z + c * z).toFixed(2)]);
      if (Math.cos(q.h - sea.wind.dir - Math.PI) < 0.93) bow.push([q.kind, +(q.h - sea.wind.dir).toFixed(2)]); if (Math.abs(Math.hypot(q.bx - q.x - s * q.arm, q.bz - q.z - c * q.arm)) > 1e-6) bow.push('buoy');
      const me = { ...q, cz: 0, mass: 1, ama: 0 }; for (const o of list) if (o !== q && touch(me, o)) hits.add(q.kind + '/' + o.kind);
      for (const m of mine) if (touch(me, m)) hits.add(`${q.kind} / player's boat ${m.t} at ${m.B}`);
      for (let j = 0; j < 4; j++) { const w = L.W(30 + j * 26, (j % 2 ? 1 : -1) * 6); if (touch(me, { x: w.x, z: w.z, r: 0.5 })) hits.add(q.kind + '/channel buoy ' + j); }
    } }
  ok(!hits.size, 'round a whole turn of the wind none touches another boat, a channel buoy or a boat of the player\'s at the quay', [...hits]);
  ok(!low.length, 'none takes the ground at the lowest of the tide allowed for', low.slice(0, 6)); ok(!bow.length, 'each lies bow to the wind, her buoy ahead of her', bow.slice(0, 6));
  ok(list.every((q) => Math.abs(q.m.position.y - 0.2) < 0.02), 'they float at their own waterline', list.map((q) => +q.m.position.y.toFixed(2)));
  ok(list.every((q) => q.m.position.x === q.x && q.m.position.z === q.z && Math.abs(q.m.rotation.y - q.h) < 1e-9 && q.half(0) > 0.5 && q.half(q.z1) < 0.2), 'the solid shape is where the boat is drawn');
  { const far = new THREE.Vector3(list[0].x + 900, 2, list[0].z); updateMoored(list, 0.016, 9e4, sea, far, 1); ok(list.every((q) => q.lod === 2 && !(q.shade && q.shade.visible) && !(q.lamp && q.lamp.visible)), 'far off each is one plain draw'); updateMoored(list, 0.016, 9e4, sea, eye, 1); ok(list.some((q) => q.lod === 0) && list.filter((q) => q.lamp && q.lamp.visible).length >= 1, 'near by at night her lamps are lit'); }
}
{ const T = {}; let worst = 0; for (const k of ['crabber', 'netter', 'punt', 'gig']) for (const l of [0, 1, 2]) for (let n = 0; n < 3; n++) { const g = craftSteps(k, { hull: '#336699', seed: n }, l); let r, m = 0; do { const a = performance.now(); r = g.next(); m = Math.max(m, performance.now() - a); } while (!r.done); if (n === 2) worst = Math.max(worst, m); (T[k] = T[k] || [])[l] = r.value.tris; }
  ok(Object.values(T).every((t) => t[0] <= 12500 && t[1] <= 2700 && t[2] <= 600), 'triangles near, middle and far', T); ok(worst < 16, 'no build step is long (node, warm)', worst.toFixed(1) + ' ms'); }
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
