// Gullhaven's dressing (town-dress.js): the buildings, the quay, the harbour side of the quay street and the chimneys' smoke.
//   node --import ./tests/zone/on-index.mjs tests/town/dress-node.mjs      Node only, about 15 s. Prints PASS / FAIL lines.
// The town is built on the game's own ground, three times over. Checked: the triangles stay in the allowance; every
// circle the dressing brings is clear of the quay's walking line, the streets, the spots, the doors, the berth, the ladders and the stall;
// every thing on the quay's root steps can be climbed; the kit's exports still give other modules the counts they had before; no
// step of the build is over 30 ms; the smoke is one draw, stands on the chimneys and is cold at night.
import '../cputime.mjs';   // step times are this thread's processor time, not the wall clock of a shared machine
import * as THREE from 'three';
const { collect } = await import('../layout/collect-node.mjs');
const C = await collect(), W = C.W;
const { createTown } = await import('../../town.js');
const { frameBudget } = await import('../../lod.js');
const Kit = await import('../../town-kit.js'), Dress = await import('../../town-dress.js'), TP = await import('../../town-plan.js');
let fails = 0;
const ok = (c, msg, v = '') => { console.log(`${c ? 'PASS' : 'FAIL'} ${msg}${v !== '' ? ' : ' + (typeof v === 'string' ? v : JSON.stringify(v)) : ''}`); if (!c) fails++; };
const r2 = (v) => +v.toFixed(2);

// ── the kit as the other modules call it (home-look.js, keeper.js, activities-view.js): the same triangles as before this file came
{
  const count = (fn) => { const K = Kit.makeKit((x, z) => 0.1 * x + 0.05 * z); K.P.at(0, 0, 0, 0); K.G.at(0, 0, 0, 0); K.Wl.at(0, 0, 0, 0); fn(K); let h = 0; for (const T of [K.solid, K.glass, K.glow]) for (const v of T.pos) h = (h * 31 + Math.round(v * 1000)) | 0; return [K.solid.pos.length / 9 + K.glass.pos.length / 9 + K.glow.pos.length / 9, h]; };
  const { lin, ROOFC, PAL } = Kit, f = { x: 3, y: 1.2, z: 4, ry: 0.4, w: 5, d: 4 }, wall = lin('#e6d6b0');
  const calls = {
    house: (K) => Kit.buildHouse(K, { ...f }, { wall, roof: ROOFC.slate, seed: 5, quoins: true, shutters: PAL.trim, chimneys: [-1], dormers: [0] }),
    loft: (K) => Kit.buildHouse(K, { ...f }, { wall, roof: ROOFC.shingle, seed: 6, ridge: 'z', storeys: 2, boards: true, loft: true, hoist: true, chimney: false, leanTo: { w: 2, d: 2.8, h: 1.9, col: wall } }),
    hipped: (K) => Kit.buildHouse(K, { ...f, w: 4, d: 3.6 }, { wall, roof: ROOFC.slateD, seed: 7, hip: true, porch: true, turret: true, chimney: false, blind: true }),
    plot: (K) => Kit.plot(K, { ...f }, { seed: 3 }), roof: (K) => Kit.roof(K.P, 5, 4, 2.4, { col: () => ROOFC.slate, wallCol: wall }), leanTo: (K) => Kit.leanTo(K.P, 2, 1, 2.6, 2.1, ROOFC.slate),
    wall: (K) => { const q = { u0: -0.4, u1: 0.4, v0: 0.9, v1: 2 }; Kit.wallFace(K.P, 4, 0, 2.7, [q], () => wall); Kit.dressOpening(K.P, K.G, q, { shutters: PAL.trim, curtain: wall }); },
    chimney: (K) => Kit.chimney(K.P, 0, 0, 2, 4), stall: (K) => Kit.stall(K.P, K.G, 1), washing: (K) => Kit.washing(K, 0, 0, 3, 1, 2),
    boats: (K) => { for (const k of ['punt', 'gig', 'crabber']) Kit.drawBoat(K.P, k, wall, 3); },
    props: (K) => { for (const k of Object.keys(Kit.prop).sort()) { if (k === 'doorLantern') continue; if (k === 'lantern') Kit.prop.lantern(K.P, K.G); else Kit.prop[k](K.P); } },
  };
  // (house, loft, hipped: ten triangles more since the stone band at the foot of a wall stops at the door instead of crossing it knee-high)
  // (stall, props: barrels have their hoops outside the staves, fish boxes are trays of ice, crates lost the faces nobody can see)
  const PIN = { house: [2401, 1980096947], loft: [2274, 1350233922], hipped: [1510, -1447846418], plot: [994, -334922169], roof: [214, 495924480], leanTo: [44, -1007492420], wall: [148, -195279890], chimney: [180, 1205165824], stall: [1042, 1708761913], washing: [136, -2066152505], boats: [2427, 884190064], props: [2212, 1928869103] };
  const got = Object.fromEntries(Object.entries(calls).map(([k, fn]) => [k, count(fn)]));
  if (process.env.PINS) console.log(JSON.stringify(got));
  const bad = Object.keys(calls).filter((k) => JSON.stringify(got[k]) !== JSON.stringify(PIN[k]));
  ok(!bad.length, `the kit gives other modules the same triangles as before (${Object.keys(calls).length} calls)`, bad.map((k) => `${k} ${got[k]} was ${PIN[k]}`).join('; '));
}

// ── the town
const stub = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : stub()), apply: () => stub() });
let hour = 11; const scene = new THREE.Scene();
const state = new Proxy({ g: { found: {}, time: 400, day: 1 }, hour: () => hour, paused: false, addInteractable: (o) => o }, { get: (t, k) => (k in t ? t[k] : stub()) });
const player = { mode: 'walk', position: new THREE.Vector3() }, camera = new THREE.PerspectiveCamera();
const make = (sc = new THREE.Scene()) => createTown({ scene: sc, world: W, state, player, boat: { position: new THREE.Vector3(), heading: 0 }, camera, cam: null, net: null, get: () => null });
{ const q = make().computeLayout().spots.quayRoot; player.position.set(q.x, 0, q.z); camera.position.set(q.x, 5, q.z); }
const least = {}; let T = null;
for (let run = 0; run < 3; run++) { T = make(run === 2 ? scene : undefined); let n = 0; while (!T.built && n < 3000) { frameBudget.begin(6); T.update(1 / 60); n++; } for (const [k, v] of Object.entries(T.stats.steps)) least[k] = Math.min(least[k] ?? Infinity, v); }
const L = T.layout, B = T.parts, Q = L.quay;
{ // the steps the dressing adds to (the ones it leaves alone are tests/region/town-steps.mjs's business)
  const top = Object.entries(least).filter(([k]) => /^(quay:dress|front|office|tavern|chandlery|loft|cottage|cannery|civic2?|icehouse|school|museum|slip|mesh:.*)$/.test(k)).sort((a, b) => b[1] - a[1]); ok(top.length >= 12 && top[0][1] <= 30, 'no dressed build step over 30 ms (least of three runs)', top.slice(0, 5).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(', ')); }

// what the dressing adds: run its own calls on a bare kit and count (the same calls town.js makes)
const H = (x, z) => W.groundAt(x, z), D = Kit.makeKit(H), added = [], steps = [];
let tris = 0, houseObs = 0;
{
  for (const { key, f, s } of B.specs) {
    if (s.market) continue; const kit = (o) => { const K = Kit.makeKit(H), box = Kit.buildHouse(K, { ...f }, { ...s, ...o }); return [K.solid.pos.length / 9, box]; };
    const [n0] = kit(null), [n1, box] = kit(Dress.kitOptions(key)), v0 = D.solid.pos.length, o0 = added.length;
    Dress.dressHouse(D, f, { key, s }, box, added); tris += n1 - n0 + (D.solid.pos.length - v0) / 9; houseObs += added.length - o0;
  }
  const v0 = D.solid.pos.length; Dress.dressQuay(D, Q, added, steps); const q1 = (D.solid.pos.length - v0) / 9, near = B.obstacles.filter((o) => !o.front && !added.some((a) => Math.hypot(a.x - o.x, a.z - o.z) < 1e-6));
  Dress.dressFront(D, L, near.slice()); const q2 = (D.solid.pos.length - v0) / 9 - q1; tris += q1 + q2;
  ok(tris <= 24000, 'the dressing is inside its allowance (24000 triangles in the near mesh)', `${Math.round(tris)} (houses ${Math.round(tris - q1 - q2)}, quay ${q1}, quay street ${q2})`);
  ok(D.glass.pos.length === 0 && D.glow.pos.length === 0 && D.spr.pos.length === 0, 'it writes to the solid mesh alone (no glass, glow or light)');
  ok(D.solid.pos.every(Number.isFinite) && D.solid.col.every((c) => Number.isFinite(c) && c >= 0), 'every vertex and colour is a number');
}
// all the circles of the built town that the undressed town did not have: the ones above, and the front's from the built town itself
const S0 = L.streets.quay.pts, along = (x, z) => [(x - Q.root.x) * Q.dv[0] + (z - Q.root.z) * Q.dv[1], (x - Q.root.x) * -Q.dv[1] + (z - Q.root.z) * Q.dv[0]];
const bt = Math.sign(along(Q.moor.x, Q.moor.z)[1]), onQuay = (o) => { const [a, l] = along(o.x, o.z); return a > -0.2 && a < Q.len && Math.abs(l) < 2.1; };
const front = B.obstacles.filter((o) => o.front);
const mine = [...added, ...front]; ok(front.length > 12, 'the harbour side of the quay street is dressed', front.length);
ok(added.every((a) => B.obstacles.some((o) => Math.hypot(a.x - o.x, a.z - o.z) < 1e-6)), 'the built town has the same circles', added.length);
{ const q = mine.filter(onQuay), w = Math.min(...q.map((o) => Math.abs(along(o.x, o.z)[1]) - o.r)); ok(q.length > 10 && w >= 0.8, 'a lane 1.6 m wide stays free down the middle of the quay', `${q.length} circles, nearest ${r2(w)} m from the middle`); }
{ const q = mine.filter(onQuay).filter((o) => { const [a, l] = along(o.x, o.z); return l * bt > 0 && a > 11.2; }); ok(!q.length, 'the berth side is open for boarding from 11 m out', q.length);
  const lad = [[Q.len - 5.5, 1], [Q.len - 9.5, -1]].map(([a, s]) => { const m = mine.filter(onQuay).map((o) => { const [oa, ol] = along(o.x, o.z); return Math.hypot(oa - a, ol - s * 1.7) - o.r; }); return Math.min(...m); }); ok(Math.min(...lad) > 0.5, 'the ladders are clear', lad.map(r2)); }
{ const d = Math.min(...mine.map((o) => Math.hypot(o.x - L.stallAt.x, o.z - L.stallAt.z) - o.r)); ok(d > 1.5, 'the stall is clear', r2(d)); }
{ let worst = [Infinity, '']; for (const id in L.streets) for (const o of mine) { if (onQuay(o)) continue; const d = TP.nearestOnLine(L.streets[id].pts, o.x, o.z).d - o.r - L.streets[id].hw; if (d < worst[0]) worst = [d, id]; } ok(worst[0] >= 0.45, 'everything is 0.45 m clear of the streets', `${r2(worst[0])} m (${worst[1]})`); }
{ let worst = [Infinity, '']; for (const k in L.spots) for (const o of mine) { const d = Math.hypot(o.x - L.spots[k].x, o.z - L.spots[k].z) - o.r; if (d < worst[0]) worst = [d, k]; } ok(worst[0] >= 0.9, 'the spots are clear', `${r2(worst[0])} m (${worst[1]})`);
  const use = [['the job board', L.boardAt], ['the chandlery', L.spots.chandlery], ['the tavern', L.spots.tavern], ['the slip', L.spots.slip]].map(([n, p]) => [n, Math.min(...mine.map((o) => Math.hypot(o.x - p.x, o.z - p.z) - o.r))]).sort((a, b) => a[1] - b[1]);
  ok(use[0][1] >= 3, 'nothing within 3 m of the places a player uses', `${r2(use[0][1])} m (${use[0][0]})`); }
{ let worst = [Infinity, '']; for (const k in L.doors) { const d0 = L.doors[k]; for (const o of mine) for (const t of [0.4, 1, 1.6]) { const d = Math.hypot(o.x - d0.x - d0.nx * t, o.z - d0.z - d0.nz * t) - o.r; if (d < worst[0]) worst = [d, k]; } } ok(worst[0] >= 0.6, 'the doors and their steps are clear', `${r2(worst[0])} m (${worst[1]})`); }
{ const p = TP.STANDING[0], w = mine.map((o) => [Math.hypot(o.x - p.x, o.z - p.z) - o.r, o]).sort((a, b) => a[0] - b[0])[0]; ok(w[0] > p.r, 'the Scorpion stone stands clear', `${r2(w[0])} m`); }
{ const m = Math.min(...mine.filter((o) => !onQuay(o)).map((o) => H(o.x, o.z))); ok(m > 0.4, 'what stands on the shore stands above the tide', r2(m)); }
{ let g = Infinity; for (let i = 0; i < front.length; i++) for (const o of B.obstacles) if (!front.includes(o) && Math.hypot(o.x - front[i].x, o.z - front[i].z) - o.r - front[i].r < g) g = Math.hypot(o.x - front[i].x, o.z - front[i].z) - o.r - front[i].r; ok(g > 0, 'nothing on the quay street stands in anything else', r2(g)); }
{ // a circle may lean on the wall it belongs to, never stand inside a building or on another house's plot
  let g = Infinity; for (const o of front) for (const b of B.boxes) { const c = Math.cos(b.rot || 0), s = Math.sin(b.rot || 0), dx = o.x - b.x, dz = o.z - b.z, lx = Math.abs(dx * c - dz * s) - b.hw, lz = Math.abs(dx * s + dz * c) - b.hd; g = Math.min(g, Math.max(lx, lz) - o.r); }
  ok(g > -0.35, 'nothing on the quay street stands inside a building', r2(g)); }
// the steps from the quay's root: each a walk surface within a step's height of the next, the first of the quay, the last of the ground
{ const y = steps.map((s) => s.y), l = steps[steps.length - 1], gl = H((l.x0 + l.x1) / 2 + Q.dv[0] * 0.34, (l.z0 + l.z1) / 2 + Q.dv[1] * 0.34); ok(steps.length >= 3 && Q.y - y[0] < 0.2 && y.every((v, i) => !i || y[i - 1] - v < 0.2) && l.y - gl < 0.25 && steps.every((s) => B.walk.some((w) => w.y === s.y && w.x0 === s.x0)), 'the stone steps climb from the shore to the quay', { treads: steps.length, last: r2(l.y - gl) }); }
// ── the smoke
{
  const up = (h) => { hour = h; for (let i = 0; i < 900; i++) T.update(0.25); let m = null; scene.traverse((o) => { if (o.name === 'town-smoke') m = o; }); return m; };
  let n = 0; const m = up(18.5); scene.traverse((o) => { if (o.name === 'town-smoke') n++; });
  ok(n === 1 && m.isPoints && m.visible && !m.castShadow, 'the smoke is one draw, drawn in the evening', { points: m.geometry.attributes.position.count });
  const U = m.material.uniforms.uUp.value; ok(U.some((v) => v > 0.9), 'the fires are lit'); ok(up(3.5).visible === false, 'no smoke in the small hours');
  // it rises from the top of a real chimney: under every start there is brick within half a metre
  const p = B.mesh.geometry.attributes.position.array, tops = new Set(), a = m.geometry.attributes.position.array; for (let i = 0; i < a.length; i += 3) tops.add([a[i], a[i + 1], a[i + 2]].join());
  let far = 0, at = ''; for (const t of tops) { const [x, y, z] = t.split(',').map(Number); let d = Infinity; for (let i = 0; i < p.length; i += 3) { const e = Math.hypot(p[i] - x, p[i + 2] - z); if (e < 0.9 && y - p[i + 1] > -0.05 && y - p[i + 1] < d) d = y - p[i + 1]; } if (d > far) { far = d; at = B.specs.map(({ key, f }) => [Math.hypot(f.x - x, f.z - z), key]).sort((q, w) => q[0] - w[0])[0][1]; } } ok(tops.size >= 16 && far < 0.5, 'it leaves the pots of every chimney', { chimneys: tops.size, gap: r2(far), at });
  hour = 18.5; const t0 = performance.now(); for (let i = 0; i < 20000; i++) Dress.fireAt('cottage3', i % 24); ok((performance.now() - t0) / 20000 < 0.01, 'a fire costs next to nothing');
}
console.log(`${fails ? 'FAIL' : 'ALL PASS'}`);
process.exit(fails ? 1 : 0);
